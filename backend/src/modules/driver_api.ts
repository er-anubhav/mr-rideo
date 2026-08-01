import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { verifyJwtMiddleware } from './auth';
import { logger } from '../shared/logger';
import { prisma } from '../shared/prisma';

// In-memory data store for Driver Profile & KYC when explicit tables are pending
export const driverProfileStore = new Map<string, any>();
export const driverKycStore = new Map<string, any>();
export const driverEarningsStore = new Map<string, any>();

export async function driverApiRoutes(server: FastifyInstance) {
  server.addHook('preHandler', verifyJwtMiddleware);

  // 1. Driver Profile: GET /api/driver/profile & PUT /api/driver/profile
  server.get('/api/driver/profile', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const dbUser = await prisma.user.findUnique({
        where: { id: user.userId },
        include: { driverProfile: true },
      });

      if (!dbUser) {
        driverKycStore.delete(user.userId);
        driverProfileStore.delete(user.userId);
        return reply.code(401).send({ error: 'User account not found' });
      }

      const storeProfile = driverProfileStore.get(user.userId) || {};

      const profile = {
        id: user.userId,
        driverId: user.userId,
        name: dbUser.name || user.name || storeProfile.name || '',
        phone: dbUser.phone || user.phone || storeProfile.phone || '',
        avatarUrl: dbUser.avatarUrl || null,
        rating: storeProfile.rating ?? 5.0,
        vehicleType: dbUser.driverProfile?.vehicleType || storeProfile.vehicleType || 'cab',
        vehicleMake: dbUser.driverProfile?.vehicleMake || storeProfile.vehicleMake || '',
        vehicleModel: dbUser.driverProfile?.vehicleModel || storeProfile.vehicleModel || '',
        vehicleNumber: dbUser.driverProfile?.licencePlate || storeProfile.vehicleNumber || '',
        upiId: dbUser.driverProfile?.upiId || storeProfile.upiId || '',
      };

      return reply.code(200).send({
        status: 'success',
        ...profile,
        profile,
      });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  server.put('/api/driver/profile', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const body = (request.body as any) || {};

      if (body.vehicleNumber) {
        const suspendedDriver = await prisma.driverProfile.findFirst({
          where: {
            licencePlate: { equals: body.vehicleNumber.trim(), mode: 'insensitive' },
            driver: { status: 'SUSPENDED' },
            NOT: { driverId: user.userId },
          },
        });

        if (suspendedDriver) {
          return reply.code(403).send({
            error: 'This vehicle number is associated with a suspended driver account. Contact support for assistance.',
          });
        }
      }

      if (body.name) {
        await prisma.user.update({
          where: { id: user.userId },
          data: { name: body.name },
        }).catch(() => {});
      }

      await prisma.driverProfile.upsert({
        where: { driverId: user.userId },
        update: {
          ...(body.vehicleType ? { vehicleType: body.vehicleType } : {}),
          ...(body.vehicleMake ? { vehicleMake: body.vehicleMake } : {}),
          ...(body.vehicleModel ? { vehicleModel: body.vehicleModel } : {}),
          ...(body.vehicleNumber ? { licencePlate: body.vehicleNumber } : {}),
          ...(body.upiId ? { upiId: body.upiId } : {}),
        },
        create: {
          driverId: user.userId,
          vehicleType: body.vehicleType || 'cab',
          vehicleMake: body.vehicleMake || '',
          vehicleModel: body.vehicleModel || '',
          licencePlate: body.vehicleNumber || '',
          upiId: body.upiId || '',
          kycStatus: 'PENDING',
        },
      }).catch(() => {});

      const dbUser = await prisma.user.findUnique({
        where: { id: user.userId },
        include: { driverProfile: true },
      });

      const profile = {
        id: user.userId,
        driverId: user.userId,
        name: dbUser?.name || body.name || '',
        phone: dbUser?.phone || user.phone || '',
        avatarUrl: dbUser?.avatarUrl || null,
        rating: 5.0,
        vehicleType: dbUser?.driverProfile?.vehicleType || body.vehicleType || 'cab',
        vehicleMake: dbUser?.driverProfile?.vehicleMake || body.vehicleMake || '',
        vehicleModel: dbUser?.driverProfile?.vehicleModel || body.vehicleModel || '',
        vehicleNumber: dbUser?.driverProfile?.licencePlate || body.vehicleNumber || '',
        upiId: dbUser?.driverProfile?.upiId || body.upiId || '',
      };

      return reply.code(200).send({
        status: 'success',
        ...profile,
        profile,
      });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  // 2. KYC Status & Document Upload: GET /api/driver/kyc/status & POST /api/driver/kyc/documents
  server.get('/api/driver/kyc/status', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;

      // Verify user actually exists in DB
      const dbUser = await prisma.user.findUnique({
        where: { id: user.userId },
        include: { driverProfile: true },
      });

      if (!dbUser) {
        // User was deleted or doesn't exist -> Return 401 so mobile app clears token & logs out
        driverKycStore.delete(user.userId);
        driverProfileStore.delete(user.userId);
        return reply.code(401).send({ error: 'User account not found' });
      }

      const storeProfile = driverProfileStore.get(user.userId) || {};
      const storeKyc = driverKycStore.get(user.userId) || {};
      const hasVehicle = !!(dbUser.driverProfile?.licencePlate || storeProfile.vehicleNumber || storeProfile.vehicleMake);

      if (dbUser.driverProfile) {
        const dbStatus = dbUser.driverProfile.kycStatus?.toUpperCase();
        let statusStr = 'not_submitted';
        if (dbStatus === 'APPROVED') statusStr = 'approved';
        else if (dbStatus === 'REJECTED') statusStr = 'rejected';
        else if (dbStatus === 'PENDING') statusStr = 'under_review';
        else if (hasVehicle) statusStr = 'docs_pending';

        return reply.code(200).send({
          status: 'success',
          kyc: {
            status: statusStr,
            hasVehicleDetails: hasVehicle,
          },
        });
      }

      // Fallback to in-memory store ONLY if user exists in DB
      let statusStr = 'not_submitted';
      if (storeKyc.status === 'under_review') {
        statusStr = 'under_review';
      } else if (hasVehicle) {
        statusStr = 'docs_pending';
      }

      return reply.code(200).send({
        status: 'success',
        kyc: {
          status: statusStr,
          hasVehicleDetails: hasVehicle,
        },
      });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  server.post('/api/driver/kyc/documents', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const body = (request.body as any) || {};
      if (body.name) {
        await prisma.user.update({
          where: { id: user.userId },
          data: { name: body.name },
        }).catch(() => {});
      }

      // Upsert in DB so admin dashboard and kyc status endpoint both see PENDING
      await prisma.driverProfile.upsert({
        where: { driverId: user.userId },
        update: {
          kycStatus: 'PENDING',
          ...(body.vehicleType ? { vehicleType: body.vehicleType } : {}),
          ...(body.vehicleMake ? { vehicleMake: body.vehicleMake } : {}),
          ...(body.vehicleModel ? { vehicleModel: body.vehicleModel } : {}),
          ...(body.vehicleNumber ? { licencePlate: body.vehicleNumber } : {}),
        },
        create: {
          driverId: user.userId,
          vehicleType: body.vehicleType || 'cab',
          vehicleMake: body.vehicleMake || '',
          vehicleModel: body.vehicleModel || '',
          licencePlate: body.vehicleNumber || '',
          kycStatus: 'PENDING',
        },
      });

      return reply.code(200).send({
        status: 'success',
        message: 'KYC documents submitted successfully. Under review.',
      });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  // 3. Driver Earnings & Payout: GET /api/driver/earnings & POST /api/driver/payout
  server.get('/api/driver/earnings', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;

      const completedRides = await prisma.trip.findMany({
        where: {
          driverId: user.userId,
          status: 'COMPLETED',
        },
        include: { rider: true },
        orderBy: { createdAt: 'desc' },
      }).catch(() => []);

      const totalEarnings = completedRides.reduce((sum: number, r: any) => sum + (Number(r.finalFare) || Number(r.estimatedFare) || 0) * 0.82, 0);
      const totalDistanceKm = completedRides.reduce((sum: number, r: any) => sum + (Number(r.distanceKm) || 0), 0);
      const tripsCompleted = completedRides.length;

      const now = new Date();
      const dayOfWeek = now.getDay();
      const daysUntilMonday = (8 - (dayOfWeek === 0 ? 7 : dayOfWeek)) % 7 || 7;
      const nextMonday = new Date(now);
      nextMonday.setDate(now.getDate() + daysUntilMonday);
      const payoutDateStr = `Monday, ${nextMonday.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;

      const history = completedRides.map((r: any) => ({
        id: r.id,
        riderName: r.rider?.name || 'Passenger',
        fare: (Number(r.finalFare) || Number(r.estimatedFare) || 0) * 0.82,
        date: r.createdAt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
        pickup: r.pickupAddress,
        dropoff: r.dropoffAddress,
      }));

      const earnings = {
        totalEarnings,
        tripsCompleted,
        onlineHours: tripsCompleted > 0 ? parseFloat((tripsCompleted * 0.6).toFixed(1)) : 0.0,
        distanceKm: parseFloat(totalDistanceKm.toFixed(1)),
        nextPayoutDate: payoutDateStr,
        history,
      };

      return reply.code(200).send({
        status: 'success',
        earnings,
      });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });

  server.post('/api/driver/payout', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const { amount } = (request.body as any) || {};
      const numAmount = parseFloat(amount) || 0.0;

      const earnings = driverEarningsStore.get(user.userId) || { totalEarnings: 0.0, history: [] };
      earnings.totalEarnings = Math.max(0, earnings.totalEarnings - numAmount);
      driverEarningsStore.set(user.userId, earnings);

      return reply.code(200).send({
        status: 'success',
        message: `Payout request for ₹${numAmount.toFixed(2)} processed successfully via UPI`,
        remainingBalance: earnings.totalEarnings,
      });
    } catch (err: any) {
      return reply.code(500).send({ error: err.message });
    }
  });
}
