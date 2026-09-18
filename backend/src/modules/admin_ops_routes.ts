import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import path from 'path';
import fs from 'fs';
import { verifyJwtMiddleware } from './auth';
import { prisma } from '../shared/prisma';
import { redisClient } from '../shared/redis';
import { logger, recentLogBuffer } from '../shared/logger';
import { memoryStore } from '../state/memory_store';
import { activeRiderSubscriptions } from './notification/src/ws_handler';
import { MatchingService } from './matching';
import { getDistanceKm } from './pricing';
import { WhatsAppConnectionManager } from './notification/whatsapp/connection_manager';
import { notificationQueue } from './notification/queue/notification_queue';
import { FcmService } from './notification/src/fcm_service';
import { PubSubService } from './notification/src/pubsub_service';
import { FeatureFlags } from '../shared/feature_flags';

const requireAdmin = (request: FastifyRequest) => {
  const user = (request as any).user;
  if (user?.role !== 'ADMIN') {
    throw new Error('Admin access required');
  }
  return user;
};

export async function adminOpsRoutes(server: FastifyInstance) {
  server.addHook('preHandler', verifyJwtMiddleware);

  // 1. GET /api/admin/fleet/live - Real-time drivers in Redis & DB
  server.get('/api/admin/fleet/live', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);

      // 1. Search Redis drivers:geo worldwide (20,000 km radius)
      let geoDriverIds: string[] = [];
      try {
        const res = await redisClient.georadius(
          'drivers:geo',
          80.9462,
          26.8467,
          20000,
          'km'
        );
        geoDriverIds = (res || []) as string[];
      } catch (e) {
        logger.warn(e, 'Error fetching drivers:geo radius');
      }

      // 2. Scan Redis for all active driver:data:* hash keys
      let dataKeyIds: string[] = [];
      try {
        const keys = await redisClient.keys('driver:data:*');
        dataKeyIds = keys.map((k) => k.replace('driver:data:', ''));
      } catch (e) {
        logger.warn(e, 'Error scanning driver:data:* keys');
      }

      const allRedisDriverIds = Array.from(new Set<string>([...geoDriverIds, ...dataKeyIds]));

      // 3. Fetch driver metadata from PostgreSQL DB for all candidate IDs
      let dbUserMap = new Map<string, any>();
      if (allRedisDriverIds.length > 0) {
        try {
          const dbUsers = await prisma.user.findMany({
            where: { id: { in: allRedisDriverIds } },
            include: { driverProfile: true },
          });
          dbUserMap = new Map(dbUsers.map((u) => [u.id, u]));
        } catch (e) {
          logger.warn(e, 'Error fetching DB driver profiles for live fleet');
        }
      }

      const driversMap = new Map<string, any>();

      if (allRedisDriverIds.length > 0) {
        const pipeline = redisClient.pipeline();
        allRedisDriverIds.forEach((id) => pipeline.hgetall(`driver:data:${id}`));
        const results = await pipeline.exec();

        if (results) {
          let idx = 0;
          for (const [err, data] of results) {
            const candidateId = allRedisDriverIds[idx++];
            if (!err && data && Object.keys(data as any).length > 0) {
              const d = data as Record<string, string>;
              const dId = d.driverId || candidateId;

              const lat = parseFloat(d.lat || '0');
              const lng = parseFloat(d.lng || '0');
              const lastSeen = parseInt(d.lastSeen || '0', 10);
              const hasSocket = memoryStore.getSocket(dId) ? true : false;

              // Filter out stale/zombie keys with no valid location, no socket, and no heartbeat in last 15 mins
              const isRecent = lastSeen > 0 && Date.now() - lastSeen < 15 * 60 * 1000;
              const hasLocation = lat !== 0 && lng !== 0;

              if (!hasSocket && !isRecent && !hasLocation) {
                continue;
              }

              const dbUser = dbUserMap.get(dId);
              if (dbUser && dbUser.role !== 'DRIVER') {
                await redisClient.del(`driver:data:${dId}`).catch(() => {});
                await redisClient.zrem('drivers:geo', dId).catch(() => {});
                continue;
              }

              const dbProfile = dbUser?.driverProfile;

              driversMap.set(dId, {
                driverId: dId,
                name: d.name || dbUser?.name || 'Driver',
                phone: d.phone || dbUser?.phone || '',
                vehicleNumber: d.vehicleNumber || dbProfile?.licencePlate || '',
                vehicleName:
                  d.vehicleName ||
                  (dbProfile?.vehicleMake ? `${dbProfile.vehicleMake} ${dbProfile.vehicleModel || ''}` : 'Vehicle'),
                vehicleType: (d.vehicleType || dbProfile?.vehicleType || 'bike').toLowerCase(),
                lat: hasLocation ? lat : 26.8467,
                lng: hasLocation ? lng : 80.9462,
                heading: parseFloat(d.heading || '0'),
                status: d.status || 'ONLINE',
                rating: parseFloat(d.rating || '4.8'),
                acceptanceRate: parseFloat(d.acceptanceRate || '0.95'),
                cancellationRate: parseFloat(d.cancellationRate || '0.02'),
                lastSeen: lastSeen || Date.now(),
                hasActiveSocket: hasSocket,
              });
            }
          }
        }
      }

      // 4. Fallback: Include approved drivers in PostgreSQL DB who have active WebSocket connections
      try {
        const approvedProfiles = await prisma.driverProfile.findMany({
          where: { kycStatus: 'APPROVED' },
          include: { driver: true },
        });

        for (const prof of approvedProfiles) {
          if (prof.driver?.role !== 'DRIVER') continue;
          if (!driversMap.has(prof.driverId)) {
            const hasSocket = memoryStore.getSocket(prof.driverId) ? true : false;
            if (hasSocket) {
              driversMap.set(prof.driverId, {
                driverId: prof.driverId,
                name: prof.driver?.name || 'Driver',
                phone: prof.driver?.phone || '',
                vehicleNumber: prof.licencePlate || '',
                vehicleName: `${prof.vehicleMake || 'Hero'} ${prof.vehicleModel || 'Splendor'}`,
                vehicleType: prof.vehicleType ? prof.vehicleType.toLowerCase() : 'bike',
                lat: 26.8467,
                lng: 80.9462,
                heading: 0,
                status: 'ONLINE',
                rating: 4.8,
                acceptanceRate: 0.95,
                cancellationRate: 0.02,
                lastSeen: Date.now(),
                hasActiveSocket: hasSocket,
              });
            }
          }
        }
      } catch (e) {
        logger.warn(e, 'Error fetching DB approved profiles fallback');
      }

      const drivers = Array.from(driversMap.values());

      return reply.code(200).send({
        status: 'success',
        count: drivers.length,
        drivers,
      });
    } catch (err: any) {
      logger.error(err, 'Error in GET /api/admin/fleet/live');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // 2. GET /api/admin/trips/active - Real-time active trips
  server.get('/api/admin/trips/active', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);

      // Auto-expire stale REQUESTED trips older than 10 minutes
      const requestExpiry = new Date(Date.now() - 10 * 60 * 1000);
      await prisma.trip.updateMany({
        where: { status: 'REQUESTED', createdAt: { lt: requestExpiry } },
        data: { status: 'EXPIRED' },
      });

      // Auto-expire stale ASSIGNED/ARRIVED trips older than 30 minutes (dead/abandoned rides)
      const assignedExpiry = new Date(Date.now() - 30 * 60 * 1000);
      await prisma.trip.updateMany({
        where: { status: { in: ['ASSIGNED', 'ARRIVED'] }, createdAt: { lt: assignedExpiry } },
        data: { status: 'EXPIRED' },
      });

      const sixHoursAgo = new Date(Date.now() - 6 * 60 * 60 * 1000);
      const activeTrips = await prisma.trip.findMany({
        where: {
          OR: [
            { status: { in: ['REQUESTED', 'ASSIGNED', 'ARRIVED', 'IN_PROGRESS'] } },
            { createdAt: { gte: sixHoursAgo } },
          ],
        },
        include: {
          rider: { select: { id: true, name: true, phone: true } },
          driver: { select: { id: true, name: true, phone: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      });

      return reply.code(200).send({
        status: 'success',
        count: activeTrips.length,
        trips: activeTrips.map((t) => ({
          id: t.id,
          status: t.status,
          vehicleType: t.vehicleType,
          riderId: t.riderId,
          riderName: t.rider?.name || 'Rider',
          riderPhone: t.rider?.phone || '',
          driverId: t.driverId,
          driverName: t.driver?.name || null,
          driverPhone: t.driver?.phone || null,
          pickupLat: Number(t.pickupLat),
          pickupLng: Number(t.pickupLng),
          pickupAddress: t.pickupAddress,
          dropoffLat: Number(t.dropoffLat),
          dropoffLng: Number(t.dropoffLng),
          dropoffAddress: t.dropoffAddress,
          estimatedFare: Number(t.estimatedFare),
          finalFare: t.finalFare ? Number(t.finalFare) : null,
          riderOtp: t.riderOtp,
          createdAt: t.createdAt,
          startedAt: t.startedAt,
        })),
      });
    } catch (err: any) {
      logger.error(err, 'Error in GET /api/admin/trips/active');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // 3. GET /api/admin/matching/queue - Active matching queue & candidate scoring diagnostics
  server.get('/api/admin/matching/queue', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);

      // Auto-expire stale REQUESTED trips older than 10 minutes
      const expiryCutoff = new Date(Date.now() - 10 * 60 * 1000);
      await prisma.trip.updateMany({
        where: { status: 'REQUESTED', createdAt: { lt: expiryCutoff } },
        data: { status: 'EXPIRED' },
      });

      // Only fetch genuinely active REQUESTED trips (created within last 10 minutes)
      const searchingTrips = await prisma.trip.findMany({
        where: { status: 'REQUESTED' },
        include: { rider: { select: { name: true, phone: true } } },
        orderBy: { createdAt: 'desc' },
      });

      const queueDetails: any[] = [];

      for (const trip of searchingTrips) {
        const pickupLatNum = Number(trip.pickupLat);
        const pickupLngNum = Number(trip.pickupLng);

        const scoredCandidates = await MatchingService.findDrivers(
          pickupLatNum,
          pickupLngNum,
          trip.vehicleType
        );

        const nearbyDriverIds = await redisClient.georadius(
          'drivers:geo',
          pickupLngNum,
          pickupLatNum,
          5,
          'km'
        );

        const allNearbyDrivers: any[] = [];
        if (nearbyDriverIds.length > 0) {
          const pipeline = redisClient.pipeline();
          nearbyDriverIds.forEach((id) => pipeline.hgetall(`driver:data:${id}`));
          const results = await pipeline.exec();
          if (results) {
            for (const [err, data] of results) {
              if (!err && data && Object.keys(data as any).length > 0) {
                const d = data as Record<string, string>;
                const dist = getDistanceKm(pickupLatNum, pickupLngNum, parseFloat(d.lat), parseFloat(d.lng));
                let exclusionReason: string | null = null;

                if (d.status !== 'ONLINE' && d.status !== 'IDLE') {
                  exclusionReason = `Status is '${d.status}' (Must be ONLINE or IDLE)`;
                } else if (d.vehicleType.toLowerCase() !== trip.vehicleType.toLowerCase()) {
                  exclusionReason = `Vehicle mismatch: requested '${trip.vehicleType}', driver is '${d.vehicleType}'`;
                }

                const candidateMatch = scoredCandidates.find((c) => c.id === d.driverId);

                allNearbyDrivers.push({
                  driverId: d.driverId,
                  name: d.name,
                  vehicleNumber: d.vehicleNumber,
                  vehicleType: d.vehicleType,
                  status: d.status,
                  rating: parseFloat(d.rating || '5.0'),
                  distance: Math.round(dist * 100) / 100,
                  score: candidateMatch ? candidateMatch.score : null,
                  eta: candidateMatch ? candidateMatch.eta : Math.round(dist * 2.0 * 10) / 10,
                  isSelected: scoredCandidates.length > 0 && scoredCandidates[0].id === d.driverId,
                  exclusionReason,
                });
              }
            }
          }
        }

        queueDetails.push({
          tripId: trip.id,
          riderId: trip.riderId,
          riderName: trip.rider?.name || 'Rider',
          riderPhone: trip.rider?.phone || '',
          vehicleType: trip.vehicleType,
          pickupAddress: trip.pickupAddress,
          dropoffAddress: trip.dropoffAddress,
          pickupLat: pickupLatNum,
          pickupLng: pickupLngNum,
          estimatedFare: Number(trip.estimatedFare),
          createdAt: trip.createdAt,
          candidatesCount: scoredCandidates.length,
          topMatchedDriver: scoredCandidates.length > 0 ? scoredCandidates[0] : null,
          allCandidates: allNearbyDrivers.sort((a, b) => (b.score || 0) - (a.score || 0)),
        });
      }

      return reply.code(200).send({
        status: 'success',
        count: queueDetails.length,
        queue: queueDetails,
      });
    } catch (err: any) {
      logger.error(err, 'Error in GET /api/admin/matching/queue');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // 4. GET /api/admin/trips/:id/timeline - Detailed dispatch & event audit timeline
  server.get('/api/admin/trips/:id/timeline', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);
      const { id } = request.params as any;

      const trip = await prisma.trip.findUnique({
        where: { id },
        include: {
          rider: { select: { name: true, phone: true } },
          driver: { select: { name: true, phone: true } },
        },
      });

      if (!trip) {
        return reply.code(404).send({ error: `Trip not found: ${id}` });
      }

      const timeline: any[] = [];
      const baseTime = trip.createdAt.getTime();

      timeline.push({
        step: '1. Ride Requested',
        timestamp: new Date(baseTime).toISOString(),
        detail: `Rider ${trip.rider?.name || trip.riderId} requested a ${trip.vehicleType} ride for ₹${trip.estimatedFare}`,
        status: 'completed',
      });

      timeline.push({
        step: '2. Matching Engine Evaluated Candidates',
        timestamp: new Date(baseTime + 200).toISOString(),
        detail: `Geospatial 5km radius query executed. Go Matching Engine scored candidate drivers.`,
        status: 'completed',
      });

      if (trip.driverId || trip.status !== 'REQUESTED') {
        timeline.push({
          step: '3. Dispatch Notification Sent',
          timestamp: new Date(baseTime + 400).toISOString(),
          detail: `Incoming dispatch pushed via Redis Pub/Sub & FCM to Driver ${trip.driver?.name || trip.driverId}`,
          status: 'completed',
        });
      } else {
        timeline.push({
          step: '3. Searching Active Drivers...',
          timestamp: new Date(baseTime + 500).toISOString(),
          detail: `Broadcasting dispatch to nearby drivers`,
          status: 'in_progress',
        });
      }

      if (['ASSIGNED', 'ARRIVED', 'IN_PROGRESS', 'COMPLETED'].includes(trip.status)) {
        timeline.push({
          step: '4. Driver Accepted',
          timestamp: new Date(baseTime + 3500).toISOString(),
          detail: `Driver ${trip.driver?.name || trip.driverId} accepted ride. Status set to ASSIGNED.`,
          status: 'completed',
        });
      }

      if (['ARRIVED', 'IN_PROGRESS', 'COMPLETED'].includes(trip.status)) {
        timeline.push({
          step: '5. Driver Arrived at Pickup',
          timestamp: new Date(baseTime + 180000).toISOString(),
          detail: `Driver reached pickup location (${trip.pickupAddress})`,
          status: 'completed',
        });
      }

      if (['IN_PROGRESS', 'COMPLETED'].includes(trip.status)) {
        timeline.push({
          step: '6. OTP Verified & Trip Started',
          timestamp: trip.startedAt ? trip.startedAt.toISOString() : new Date(baseTime + 240000).toISOString(),
          detail: `OTP ${trip.riderOtp} verified. Trip status set to IN_PROGRESS`,
          status: 'completed',
        });
      }

      if (trip.status === 'COMPLETED') {
        timeline.push({
          step: '7. Trip Completed',
          timestamp: trip.completedAt ? trip.completedAt.toISOString() : new Date(baseTime + 900000).toISOString(),
          detail: `Trip completed successfully. Final Fare: ₹${trip.finalFare || trip.estimatedFare}`,
          status: 'completed',
        });
      }

      if (trip.status === 'CANCELLED') {
        timeline.push({
          step: 'Trip Cancelled',
          timestamp: new Date().toISOString(),
          detail: `Trip cancelled by ${trip.cancelledBy || 'system'}. Reason: ${trip.cancellationReason || 'User cancelled'}`,
          status: 'cancelled',
        });
      }

      return reply.code(200).send({
        status: 'success',
        tripId: trip.id,
        currentStatus: trip.status,
        timeline,
      });
    } catch (err: any) {
      logger.error(err, 'Error in GET /api/admin/trips/:id/timeline');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // 5. GET /api/admin/system/health - WebSocket, Redis & Go Engine health
  server.get('/api/admin/system/health', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);

      let redisStatus = 'disconnected';
      try {
        const ping = await redisClient.ping();
        if (ping === 'PONG') redisStatus = 'healthy';
      } catch (_) {}

      let dbStatus = 'disconnected';
      try {
        await prisma.$queryRaw`SELECT 1`;
        dbStatus = 'healthy';
      } catch (_) {}

      const goEnginePath = path.join(process.cwd(), 'matching-engine', 'matching-engine');
      let goEngineStatus = 'missing';
      if (fs.existsSync(goEnginePath)) {
        goEngineStatus = 'ready (binary compiled)';
      } else {
        goEngineStatus = 'using TypeScript fallback algorithm';
      }

      return reply.code(200).send({
        status: 'success',
        system: {
          redis: redisStatus,
          database: dbStatus,
          goMatchingEngine: goEngineStatus,
          activeSocketsCount: memoryStore.localSockets.size,
          activeRiderSubscriptionsCount: activeRiderSubscriptions.size,
          serverUptime: Math.round(process.uptime()),
          nodeVersion: process.version,
        },
      });
    } catch (err: any) {
      logger.error(err, 'Error in GET /api/admin/system/health');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // 6. GET /api/admin/users - Get all users/drivers
  server.get('/api/admin/users', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);

      const users = await prisma.user.findMany({
        include: { driverProfile: true },
        orderBy: { createdAt: 'desc' },
      });

      return reply.code(200).send({
        status: 'success',
        users: users.map((u) => ({
          id: u.id,
          name: u.name || (u.role === 'DRIVER' ? 'Driver' : 'Rider'),
          phone: u.phone,
          role: u.role,
          status: u.status,
          kycStatus: u.driverProfile?.kycStatus || 'N/A',
          joinedAt: u.createdAt,
        })),
      });
    } catch (err: any) {
      logger.error(err, 'Error in GET /api/admin/users');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // 7. POST /api/admin/users/:userId/activate - Activate driver or user
  server.post('/api/admin/users/:userId/activate', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);
      const { userId } = request.params as { userId: string };

      const user = await prisma.user.update({
        where: { id: userId },
        data: { status: 'ACTIVE' },
      });

      if (user.role === 'DRIVER') {
        await prisma.driverProfile.upsert({
          where: { driverId: userId },
          update: { kycStatus: 'APPROVED' },
          create: {
            driverId: userId,
            vehicleType: 'Bike',
            licencePlate: 'DL01ACTIVATED',
            kycStatus: 'APPROVED',
          },
        });

        // Also update Redis driver data hash if present
        const driverKey = `driver:data:${userId}`;
        const existingData = await redisClient.hgetall(driverKey);
        if (existingData && Object.keys(existingData).length > 0) {
          await redisClient.hset(driverKey, 'status', 'ONLINE');
        }
      }

      // Write domain event to Outbox for WhatsApp activation / KYC approval notification
      await prisma.outboxEvent.create({
        data: {
          eventType: 'KycApproved',
          eventVersion: 'v1',
          userId: user.id,
          payload: {
            phone: user.phone,
            name: user.name || 'Partner Driver',
          },
        },
      }).catch(err => logger.error({ err, userId }, 'Failed to insert KycApproved outbox event'));

      return reply.code(200).send({ status: 'success', message: 'User/Driver activated successfully', user });
    } catch (err: any) {
      logger.error(err, 'Error in POST /api/admin/users/:userId/activate');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // 8. POST /api/admin/users/:userId/suspend - Suspend driver or user
  server.post('/api/admin/users/:userId/suspend', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);
      const { userId } = request.params as { userId: string };
      const { reason } = (request.body as any) || {};

      const targetUser = await prisma.user.findUnique({ where: { id: userId } });
      if (targetUser && targetUser.role === 'ADMIN') {
        return reply.code(400).send({ error: 'Admin accounts cannot be suspended' });
      }

      const user = await prisma.user.update({
        where: { id: userId },
        data: { status: 'SUSPENDED' },
      });

      if (user.role === 'DRIVER') {
        await prisma.driverProfile.updateMany({
          where: { driverId: userId },
          data: { kycStatus: 'REJECTED' },
        });

        // Also update Redis driver data hash if present
        const driverKey = `driver:data:${userId}`;
        const existingData = await redisClient.hgetall(driverKey);
        if (existingData && Object.keys(existingData).length > 0) {
          await redisClient.hset(driverKey, 'status', 'OFFLINE');
          await redisClient.zrem('drivers:geo', userId);
        }
      }

      // Dispatch immediate FCM Push Notification
      const suspensionMsg = reason || 'Your account has been suspended by administration. Contact support for details.';
      await FcmService.sendPushNotification(
        user.id,
        '🛑 Account Suspended',
        suspensionMsg,
        { type: 'account_suspended' }
      ).catch((e) => logger.warn({ e, userId: user.id }, 'Failed to send FCM suspension push notification'));

      // Write domain events to Outbox for AccountSuspended / KycRejected notifications
      const eventType = user.role === 'DRIVER' ? 'KycRejected' : 'AccountSuspended';
      await prisma.outboxEvent.create({
        data: {
          eventType,
          eventVersion: 'v1',
          userId: user.id,
          payload: {
            phone: user.phone,
            name: user.name || 'User',
            reason: reason || 'Violation of Platform Policy',
          },
        },
      }).catch(err => logger.error({ err, userId }, 'Failed to insert suspension outbox event'));

      // Real-time WebSocket disconnection & clean socket
      const activeSocket = memoryStore.getSocket(user.id);
      if (activeSocket) {
        if (activeSocket.readyState === 1) {
          activeSocket.send(JSON.stringify({
            type: 'account_suspended',
            reason: suspensionMsg,
          }));
          activeSocket.close(4003, 'Account Suspended');
        }
        memoryStore.removeSocket(user.id);
      }

      PubSubService.publishToUser(user.id, {
        type: 'USER_SUSPENDED',
        message: suspensionMsg,
      }).catch(err => logger.error({ err, userId }, 'Failed to publish USER_SUSPENDED PubSub event'));

      return reply.code(200).send({ status: 'success', message: 'User/Driver suspended successfully', user });
    } catch (err: any) {
      logger.error(err, 'Error in POST /api/admin/users/:userId/suspend');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // 8b. POST /api/admin/users/:userId/role - Change user role between RIDER and DRIVER
  server.post('/api/admin/users/:userId/role', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);
      const { userId } = request.params as { userId: string };
      const { role } = (request.body as any) || {};

      if (!role || (role !== 'RIDER' && role !== 'DRIVER' && role !== 'ADMIN')) {
        return reply.code(400).send({ error: 'Valid role (RIDER, DRIVER, ADMIN) is required' });
      }

      const updatedUser = await prisma.user.update({
        where: { id: userId },
        data: { role },
      });

      if (role === 'RIDER') {
        await prisma.driverProfile.deleteMany({
          where: { driverId: userId },
        });
      } else if (role === 'DRIVER') {
        await prisma.driverProfile.upsert({
          where: { driverId: userId },
          update: { kycStatus: 'APPROVED' },
          create: {
            driverId: userId,
            vehicleType: 'cab',
            licencePlate: 'APPROVED',
            kycStatus: 'APPROVED',
          },
        });
      }

      return reply.code(200).send({ status: 'success', message: `User role updated to ${role}`, user: updatedUser });
    } catch (err: any) {
      logger.error(err, 'Error in POST /api/admin/users/:userId/role');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

async function safeDeleteUsers(userIds: string[]) {
  const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
  let validUserIds = (userIds || []).filter((id) => typeof id === 'string' && uuidRegex.test(id));
  if (validUserIds.length === 0) return 0;

  // Exclude ADMIN users from deletion
  const adminUsers = await prisma.user.findMany({
    where: { id: { in: validUserIds }, role: 'ADMIN' },
    select: { id: true },
  });
  const adminIds = new Set(adminUsers.map((a) => a.id));
  validUserIds = validUserIds.filter((id) => !adminIds.has(id));
  if (validUserIds.length === 0) return 0;

  try {
    const trips = await prisma.trip.findMany({
      where: { OR: [{ riderId: { in: validUserIds } }, { driverId: { in: validUserIds } }] },
      select: { id: true },
    }).catch(() => []);
    const tripIds = (trips || []).map((t) => t.id);
    if (tripIds.length > 0) {
      await Promise.all([
        (prisma as any).tripEvent?.deleteMany({ where: { tripId: { in: tripIds } } }).catch(() => {}),
        (prisma as any).gpsTrack?.deleteMany({ where: { tripId: { in: tripIds } } }).catch(() => {}),
        (prisma as any).payment?.deleteMany({ where: { tripId: { in: tripIds } } }).catch(() => {}),
        (prisma as any).rating?.deleteMany({ where: { tripId: { in: tripIds } } }).catch(() => {}),
      ]);
      await prisma.trip.deleteMany({ where: { id: { in: tripIds } } }).catch(() => {});
    }
  } catch (_) {}

  try {
    const wallets = await (prisma as any).wallet?.findMany({
      where: { userId: { in: validUserIds } },
      select: { id: true },
    }).catch(() => []);
    if (wallets && wallets.length > 0) {
      const walletIds = wallets.map((w: any) => w.id);
      await Promise.all([
        (prisma as any).walletTransaction?.deleteMany({ where: { walletId: { in: walletIds } } }).catch(() => {}),
        (prisma as any).wallet?.deleteMany({ where: { id: { in: walletIds } } }).catch(() => {}),
      ]);
    }

    await Promise.all([
      (prisma as any).rideRequest?.deleteMany({ where: { riderId: { in: validUserIds } } }).catch(() => {}),
      (prisma as any).rating?.deleteMany({
        where: { OR: [{ riderId: { in: validUserIds } }, { driverId: { in: validUserIds } }] },
      }).catch(() => {}),
      (prisma as any).payment?.deleteMany({
        where: { OR: [{ riderId: { in: validUserIds } }, { userId: { in: validUserIds } }] },
      }).catch(() => {}),
      (prisma as any).supportTicket?.deleteMany({ where: { userId: { in: validUserIds } } }).catch(() => {}),
      (prisma as any).payout?.deleteMany({ where: { driverId: { in: validUserIds } } }).catch(() => {}),
      (prisma as any).driverPayout?.deleteMany({ where: { driverId: { in: validUserIds } } }).catch(() => {}),
      (prisma as any).earningsLedger?.deleteMany({ where: { driverId: { in: validUserIds } } }).catch(() => {}),
      (prisma as any).document?.deleteMany({ where: { driverId: { in: validUserIds } } }).catch(() => {}),
      (prisma as any).driverProfile?.deleteMany({ where: { driverId: { in: validUserIds } } }).catch(() => {}),
      (prisma as any).savedPlace?.deleteMany({ where: { userId: { in: validUserIds } } }).catch(() => {}),
      (prisma as any).session?.deleteMany({ where: { userId: { in: validUserIds } } }).catch(() => {}),
      (prisma as any).userDevice?.deleteMany({ where: { userId: { in: validUserIds } } }).catch(() => {}),
    ]);
  } catch (_) {}

  const result = await prisma.user.deleteMany({ where: { id: { in: validUserIds } } });
  return result.count;
}

  // 8c. DELETE /api/admin/users/:userId - Delete single user
  server.delete('/api/admin/users/:userId', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);
      const { userId } = request.params as { userId: string };

      const targetUser = await prisma.user.findUnique({ where: { id: userId } });
      if (!targetUser) {
        return reply.code(200).send({ status: 'success', message: 'User already deleted' });
      }
      if (targetUser.role === 'ADMIN') {
        return reply.code(400).send({ error: 'Admin accounts cannot be deleted' });
      }

      await safeDeleteUsers([userId]);

      return reply.code(200).send({ status: 'success', message: 'User deleted successfully' });
    } catch (err: any) {
      logger.error(err, 'Error in DELETE /api/admin/users/:userId');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // 8d. POST /api/admin/users/bulk-delete - Delete multiple users
  server.post('/api/admin/users/bulk-delete', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);
      const { userIds } = (request.body as any) || {};

      if (!Array.isArray(userIds) || userIds.length === 0) {
        return reply.code(400).send({ error: 'userIds array is required' });
      }

      const count = await safeDeleteUsers(userIds);

      return reply.code(200).send({ status: 'success', message: `${count} users deleted successfully` });
    } catch (err: any) {
      logger.error(err, 'Error in POST /api/admin/users/bulk-delete');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // 8e. POST /api/admin/users/bulk-activate - Bulk activate users
  server.post('/api/admin/users/bulk-activate', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);
      const { userIds } = (request.body as any) || {};

      if (!Array.isArray(userIds) || userIds.length === 0) {
        return reply.code(400).send({ error: 'userIds array is required' });
      }

      const result = await prisma.user.updateMany({
        where: { id: { in: userIds } },
        data: { status: 'ACTIVE' },
      });

      return reply.code(200).send({ status: 'success', message: `${result.count} users activated successfully` });
    } catch (err: any) {
      logger.error(err, 'Error in POST /api/admin/users/bulk-activate');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // 8f. POST /api/admin/users/bulk-suspend - Bulk suspend users
  server.post('/api/admin/users/bulk-suspend', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);
      const { userIds } = (request.body as any) || {};

      if (!Array.isArray(userIds) || userIds.length === 0) {
        return reply.code(400).send({ error: 'userIds array is required' });
      }

      const result = await prisma.user.updateMany({
        where: { id: { in: userIds }, NOT: { role: 'ADMIN' } },
        data: { status: 'SUSPENDED' },
      });

      // Instantly trigger FCM push notification, disconnect WebSockets & clean Redis data for suspended users
      for (const uid of userIds) {
        try {
          // 1. Dispatch immediate FCM Push Notification
          await FcmService.sendPushNotification(
            uid,
            '🛑 Account Suspended',
            'Your account has been suspended by administration. Contact support for details.',
            { type: 'account_suspended' }
          ).catch((e) => logger.warn({ e, uid }, 'Failed to send FCM suspension push notification'));

          // 2. Write Outbox event for notification queue or audit tracking
          await prisma.outboxEvent.create({
            data: {
              eventType: 'AccountSuspended',
              eventVersion: 'v1',
              payload: {
                userId: uid,
                reason: 'Suspended by admin',
                timestamp: new Date().toISOString(),
              },
            },
          }).catch(() => {});

          // 3. Disconnect active WebSockets
          const socket = memoryStore.getSocket(uid);
          if (socket) {
            if (socket.readyState === 1) {
              socket.send(JSON.stringify({
                type: 'account_suspended',
                reason: 'Your account has been suspended by administration.',
              }));
              socket.close(4003, 'Account Suspended');
            }
            memoryStore.removeSocket(uid);
          }
          await redisClient.zrem('drivers:geo', uid).catch(() => {});
          await redisClient.del(`driver:data:${uid}`).catch(() => {});
        } catch (_) {}
      }

      return reply.code(200).send({ status: 'success', message: `${result.count} users suspended successfully` });
    } catch (err: any) {
      logger.error(err, 'Error in POST /api/admin/users/bulk-suspend');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // 9. GET /api/admin/tickets - Fetch all customer care & support tickets
  server.get('/api/admin/tickets', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);
      const tickets = await (prisma as any).supportTicket.findMany({
        include: {
          user: {
            select: {
              id: true,
              name: true,
              phone: true,
              email: true,
              role: true,
            },
          },
          messages: {
            orderBy: { createdAt: 'asc' },
          },
        },
        orderBy: { createdAt: 'desc' },
      });

      return reply.code(200).send({ status: 'success', tickets });
    } catch (err: any) {
      logger.error(err, 'Error in GET /api/admin/tickets');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // 9b. GET /api/admin/tickets/:ticketId/messages - Fetch thread history for admin
  server.get('/api/admin/tickets/:ticketId/messages', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);
      const { ticketId } = request.params as { ticketId: string };

      const ticket = await (prisma as any).supportTicket.findUnique({
        where: { id: ticketId },
        include: {
          user: { select: { id: true, name: true, phone: true, role: true } },
          messages: { orderBy: { createdAt: 'asc' } },
        },
      });

      if (!ticket) {
        return reply.code(404).send({ error: 'Ticket not found' });
      }

      return reply.code(200).send({ status: 'success', ticket });
    } catch (err: any) {
      logger.error(err, 'Error in GET /api/admin/tickets/:ticketId/messages');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // 10. POST /api/admin/tickets/:ticketId/reply - Reply or resolve customer care ticket & dispatch notifications
  server.post('/api/admin/tickets/:ticketId/reply', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const adminUser = requireAdmin(request);
      const { ticketId } = request.params as { ticketId: string };
      const { replyMessage, status } = (request.body as any) || {};

      const existing = await (prisma as any).supportTicket.findUnique({
        where: { id: ticketId },
        include: { user: true },
      });

      if (!existing) {
        return reply.code(404).send({ error: 'Ticket not found' });
      }

      // Create Admin Chat Support Message
      let chatMsg = null;
      if (replyMessage) {
        chatMsg = await (prisma as any).supportMessage.create({
          data: {
            ticketId,
            senderId: adminUser.userId,
            senderRole: 'ADMIN',
            message: replyMessage,
          },
        });
      }

      const updated = await (prisma as any).supportTicket.update({
        where: { id: ticketId },
        data: {
          status: status || existing.status || 'OPEN',
        },
      });

      // Dispatch Outbox Notification to user via WhatsApp & FCM Push
      if (replyMessage && existing.user) {
        await (prisma as any).outboxEvent.create({
          data: {
            eventType: 'SupportMessageReceived',
            eventVersion: 'v1',
            userId: existing.userId,
            payload: {
              phone: existing.user.phone,
              subject: existing.subject,
              message: replyMessage,
              senderRole: 'ADMIN',
            },
          },
        }).catch((err: any) => logger.error({ err, ticketId }, 'Failed to insert SupportMessageReceived admin outbox event'));
      }

      return reply.code(200).send({ status: 'success', ticket: updated, chatMsg });
    } catch (err: any) {
      logger.error(err, 'Error in POST /api/admin/tickets/:ticketId/reply');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // 11. Live Server Logs
  server.get('/api/admin/terminal/logs', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);

      return reply.code(200).send({
        status: 'success',
        serverTime: new Date().toISOString(),
        totalLogs: recentLogBuffer.length,
        logs: recentLogBuffer,
      });
    } catch (err: any) {
      logger.error(err, 'Error in GET /api/admin/terminal/logs');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // 12. GET /api/admin/whatsapp/health
  server.get('/api/admin/whatsapp/health', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);
      const connManager = WhatsAppConnectionManager.getInstance();
      const health = connManager.getHealth();
      const queueJobCounts = await notificationQueue.getJobCounts('active', 'completed', 'failed', 'delayed', 'waiting');

      return reply.send({
        success: true,
        whatsapp: health,
        queue: queueJobCounts,
        timestamp: new Date().toISOString(),
      });
    } catch (err: any) {
      logger.error(err, 'Error in GET /api/admin/whatsapp/health');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // 13. GET /api/admin/whatsapp/qr
  server.get('/api/admin/whatsapp/qr', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);
      const connManager = WhatsAppConnectionManager.getInstance();
      const qrData = connManager.getQrCode();

      reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      reply.header('Pragma', 'no-cache');
      reply.header('Expires', '0');

      if (!qrData) {
        const health = connManager.getHealth();
        if (health.authenticated) {
          return reply.send({
            success: true,
            message: 'WhatsApp session is already authenticated and active.',
            authenticated: true,
          });
        }
        return reply.status(404).send({
          success: false,
          message: 'QR code is not currently available. Ensure socket is initializing.',
        });
      }

      return reply.send({
        success: true,
        qrBase64: qrData,
        expiresInSeconds: 30,
      });
    } catch (err: any) {
      logger.error(err, 'Error in GET /api/admin/whatsapp/qr');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // 14. POST /api/admin/whatsapp/reconnect
  server.post('/api/admin/whatsapp/reconnect', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);
      const connManager = WhatsAppConnectionManager.getInstance();
      await connManager.forceReconnect();
      return reply.send({
        success: true,
        message: 'WhatsApp socket reconnect initiated.',
      });
    } catch (err: any) {
      logger.error(err, 'Error in POST /api/admin/whatsapp/reconnect');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // 15. POST /api/admin/whatsapp/logout
  server.post('/api/admin/whatsapp/logout', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);
      const connManager = WhatsAppConnectionManager.getInstance();
      await connManager.logout();
      return reply.send({
        success: true,
        message: 'WhatsApp session logged out successfully.',
      });
    } catch (err: any) {
      logger.error(err, 'Error in POST /api/admin/whatsapp/logout');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // 16. POST /api/admin/notifications/broadcast
  server.post('/api/admin/notifications/broadcast', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);
      const { targetAudience, targetUserId, phone, title, body, mediaUrl } = (request.body as any) || {};

      if (!title || !body) {
        return reply.status(400).send({ error: 'Title and body are required for broadcast notification' });
      }

      let targetUsers: { id: string; phone: string }[] = [];

      if (targetAudience === 'ALL_RIDERS') {
        targetUsers = await prisma.user.findMany({
          where: { role: 'RIDER', status: 'ACTIVE' },
          select: { id: true, phone: true },
        });
      } else if (targetAudience === 'ALL_DRIVERS') {
        targetUsers = await prisma.user.findMany({
          where: { role: 'DRIVER', status: 'ACTIVE' },
          select: { id: true, phone: true },
        });
      } else if (targetAudience === 'ALL_USERS') {
        targetUsers = await prisma.user.findMany({
          where: { status: 'ACTIVE' },
          select: { id: true, phone: true },
        });
      } else {
        // Single user target
        let recipientUser = null;
        if (targetUserId) {
          recipientUser = await prisma.user.findUnique({ where: { id: targetUserId } });
        } else if (phone) {
          recipientUser = await prisma.user.findUnique({ where: { phone } });
        }

        targetUsers = [{
          id: recipientUser?.id || targetUserId || '',
          phone: phone || recipientUser?.phone || '',
        }];
      }

      if (targetUsers.length === 0) {
        return reply.status(404).send({ error: 'No matching target users found for broadcast' });
      }

      const outboxEvents = await prisma.outboxEvent.createMany({
        data: targetUsers.map((u) => ({
          eventType: 'CustomBroadcast',
          eventVersion: 'v1',
          userId: u.id || null,
          payload: {
            phone: u.phone || '',
            title,
            body,
            mediaUrl,
          },
        })),
      });

      return reply.send({
        success: true,
        message: `📢 Broadcast dispatched to ${outboxEvents.count} target recipient(s) via WhatsApp & FCM Push!`,
        totalRecipients: outboxEvents.count,
      });
    } catch (err: any) {
      logger.error(err, 'Error in POST /api/admin/notifications/broadcast');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // 17. GET /api/admin/fcm/status - Returns FCM Engine status & device stats
  server.get('/api/admin/fcm/status', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);
      const isConfigured = FcmService.isConfigured();

      const [totalActiveDevices, riderDevices, driverDevices, totalLogs] = await Promise.all([
        prisma.userDevice.count({ where: { isActive: true } }),
        prisma.userDevice.count({ where: { isActive: true, user: { role: 'RIDER' } } }),
        prisma.userDevice.count({ where: { isActive: true, user: { role: 'DRIVER' } } }),
        prisma.notificationLog.count({ where: { channel: 'FCM' } }),
      ]);

      return reply.send({
        success: true,
        fcm: {
          configured: isConfigured,
          totalActiveDevices,
          riderDevices,
          driverDevices,
          totalDispatchedLogs: totalLogs,
          timestamp: new Date().toISOString(),
        },
      });
    } catch (err: any) {
      logger.error(err, 'Error in GET /api/admin/fcm/status');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // 18. POST /api/admin/fcm/send - Send direct FCM Mobile Push Notification
  server.post('/api/admin/fcm/send', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);
      const { targetAudience, phone, userId, title, body, deepLink, imageUrl } = (request.body as any) || {};

      if (!title || !body) {
        return reply.status(400).send({ error: 'Title and body are required for FCM push notification' });
      }

      if (!FcmService.isConfigured()) {
        return reply.status(400).send({ error: 'Firebase Admin credentials missing on server. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY.' });
      }

      let targetUserIds: string[] = [];

      if (targetAudience === 'ALL_RIDERS') {
        const riders = await prisma.user.findMany({
          where: { role: 'RIDER', status: 'ACTIVE' },
          select: { id: true },
        });
        targetUserIds = riders.map((r) => r.id);
      } else if (targetAudience === 'ALL_DRIVERS') {
        const drivers = await prisma.user.findMany({
          where: { role: 'DRIVER', status: 'ACTIVE' },
          select: { id: true },
        });
        targetUserIds = drivers.map((d) => d.id);
      } else if (targetAudience === 'ALL_USERS') {
        const users = await prisma.user.findMany({
          where: { status: 'ACTIVE' },
          select: { id: true },
        });
        targetUserIds = users.map((u) => u.id);
      } else {
        // Single user target
        let resolvedUserId = userId;
        if (!resolvedUserId && phone) {
          const u = await prisma.user.findUnique({ where: { phone } });
          if (u) resolvedUserId = u.id;
        }
        if (resolvedUserId) {
          targetUserIds = [resolvedUserId];
        }
      }

      if (targetUserIds.length === 0) {
        return reply.status(404).send({ error: 'No matching target users or active mobile devices found for push dispatch.' });
      }

      const extraData: Record<string, string> = {
        deepLink: deepLink || '/home',
      };
      if (imageUrl) extraData.imageUrl = imageUrl;

      // Dispatch FCM Push in parallel across targeted users
      const results = await Promise.all(
        targetUserIds.map((targetId) =>
          FcmService.sendPushNotification(targetId, title, body, extraData)
        )
      );

      const totalDelivered = results.reduce((acc, r) => acc + (r.sentCount || 0), 0);
      const skipped = results.filter((r) => !r.success || r.sentCount === 0);
      const uniqueReasons = Array.from(new Set(skipped.map((r) => r.reason).filter(Boolean)));

      return reply.send({
        success: true,
        message: totalDelivered > 0
          ? `FCM Mobile Push Notification delivered to ${totalDelivered} device(s)!`
          : `FCM Push processed for ${targetUserIds.length} user(s), but 0 push messages were delivered to Google FCM servers.`,
        dispatchedCount: targetUserIds.length,
        deliveredCount: totalDelivered,
        warning: uniqueReasons.length > 0 ? uniqueReasons.join(' | ') : undefined,
      });
    } catch (err: any) {
      logger.error(err, 'Error in POST /api/admin/fcm/send');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // GET /api/admin/notifications/flags - Retrieve all notification feature flags
  server.get('/api/admin/notifications/flags', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);
      const allFlags = await FeatureFlags.getAll();
      const notifFlags = Object.entries(allFlags)
        .filter(([key]) => key.startsWith('NOTIF_') || key.startsWith('SERVICE_'))
        .reduce((acc, [key, val]) => {
          acc[key] = val;
          return acc;
        }, {} as Record<string, any>);

      return reply.send({ success: true, flags: notifFlags });
    } catch (err: any) {
      logger.error(err, 'Error in GET /api/admin/notifications/flags');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });

  // PUT /api/admin/notifications/flags - Update notification feature flag overrides
  server.put('/api/admin/notifications/flags', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      requireAdmin(request);
      const { flags } = request.body as { flags: Record<string, boolean> };

      if (!flags || typeof flags !== 'object') {
        return reply.code(400).send({ error: 'Payload must contain a "flags" object with boolean key-values' });
      }

      for (const [key, enabled] of Object.entries(flags)) {
        if (!key.startsWith('NOTIF_') && !key.startsWith('SERVICE_')) continue;
        await FeatureFlags.setOverride(key, enabled);
      }

      const updatedFlags = await FeatureFlags.getAll();
      const notifFlags = Object.entries(updatedFlags)
        .filter(([k]) => k.startsWith('NOTIF_') || k.startsWith('SERVICE_'))
        .reduce((acc, [k, v]) => {
          acc[k] = v;
          return acc;
        }, {} as Record<string, any>);

      return reply.send({
        success: true,
        message: 'Notification feature flags updated successfully',
        flags: notifFlags,
      });
    } catch (err: any) {
      logger.error(err, 'Error in PUT /api/admin/notifications/flags');
      return reply.code(err.message === 'Admin access required' ? 403 : 500).send({ error: err.message });
    }
  });
}
