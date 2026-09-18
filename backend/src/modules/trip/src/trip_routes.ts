import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { TripService } from './trip_service';
import { PricingService } from '../../pricing';
import { verifyJwtMiddleware } from '../../auth';
import { logger } from '../../../shared/logger';
import { prisma } from '../../../shared/prisma';
import { NotFoundError } from '../../../shared/errors';
import { PubSubService } from '../../notification';
import { redisClient } from '../../../shared/redis';

import { config } from '../../../shared/config';

const estimateSchema = z.object({
  pickupLat: z.number(),
  pickupLng: z.number(),
  dropoffLat: z.number(),
  dropoffLng: z.number(),
  cityId: z.string().optional(),
});

const requestTripSchema = z.object({
  pickupLat: z.number(),
  pickupLng: z.number(),
  pickupAddress: z.string(),
  dropoffLat: z.number(),
  dropoffLng: z.number(),
  dropoffAddress: z.string(),
  vehicleType: z.enum(['bike', 'auto', 'cab', 'cab_xl']),
  cityId: z.string().optional(),
});

export async function tripRoutes(server: FastifyInstance) {
  // Public Endpoint: Fare Estimation
  server.post('/api/trips/estimate', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const parsed = estimateSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Invalid input fields' });
      }

      let { pickupLat, pickupLng, dropoffLat, dropoffLng, cityId } = parsed.data;

      if (!cityId) {
        cityId = config.DEFAULT_CITY_ID || 'CITY_DELHI';
      }

      // Estimate prices for all vehicle types
      const bikeEstimate = await PricingService.calculateFare(pickupLat, pickupLng, dropoffLat, dropoffLng, 'bike', cityId);
      const autoEstimate = await PricingService.calculateFare(pickupLat, pickupLng, dropoffLat, dropoffLng, 'auto', cityId);
      const cabEstimate = await PricingService.calculateFare(pickupLat, pickupLng, dropoffLat, dropoffLng, 'cab', cityId);
      const cabXlEstimate = await PricingService.calculateFare(pickupLat, pickupLng, dropoffLat, dropoffLng, 'cab_xl', cityId);

      return reply.code(200).send({
        status: 'success',
        estimates: {
          bike: bikeEstimate.estimatedFare,
          auto: autoEstimate.estimatedFare,
          cab: cabEstimate.estimatedFare,
          cab_xl: cabXlEstimate.estimatedFare,
          distance: bikeEstimate.distanceKm,
          durationMin: bikeEstimate.durationMin,
          estimated: bikeEstimate.estimated,
          routeSource: bikeEstimate.routeSource
        },
      });
    } catch (err: any) {
      logger.error(err, 'Error calculating fare estimates');
      return reply.code(500).send({ error: err.message });
    }
  });

  // Apply JWT verification middleware to protected endpoints below
  server.addHook('preHandler', verifyJwtMiddleware);

  server.post('/api/trips/request', {
    config: {
      rateLimit: {
        max: 5,
        timeWindow: '1 minute',
      }
    }
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const parsed = requestTripSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Invalid trip request fields' });
      }

      let {
        pickupLat,
        pickupLng,
        pickupAddress,
        dropoffLat,
        dropoffLng,
        dropoffAddress,
        vehicleType,
        cityId,
      } = parsed.data;

      if (!cityId) {
        cityId = config.DEFAULT_CITY_ID || 'CITY_DELHI';
      }

      const user = (request as any).user;

      // Calculate final estimated fare
      const fare = await PricingService.calculateFare(pickupLat, pickupLng, dropoffLat, dropoffLng, vehicleType, cityId);

      const trip = await TripService.createTrip({
        riderId: user.userId,
        pickupLat,
        pickupLng,
        pickupAddress,
        dropoffLat,
        dropoffLng,
        dropoffAddress,
        price: fare.estimatedFare,
        vehicleType,
        fixedOtp: (request.body as any)?.fixedOtp || (request.body as any)?.otp,
      });

      return reply.code(201).send({
        status: 'success',
        trip,
      });
    } catch (err: any) {
      logger.error(err, 'Error requesting trip');
      return reply.code(500).send({ error: err.message });
    }
  });

  server.get('/api/user/active-trip', { preValidation: [verifyJwtMiddleware] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      if (!user || !user.userId) {
        return reply.code(200).send({ status: 'success', trip: null });
      }

      const activeTrip = await prisma.trip.findFirst({
        where: {
          riderId: user.userId,
          status: { in: ['REQUESTED', 'ASSIGNED', 'ARRIVED', 'IN_PROGRESS'] },
        },
        orderBy: { createdAt: 'desc' },
      });

      if (!activeTrip) {
        return reply.code(200).send({ status: 'success', trip: null });
      }

      // Auto-expire stale REQUESTED trips older than 2 minutes
      if (activeTrip.status === 'REQUESTED') {
        const ageMs = Date.now() - new Date(activeTrip.createdAt).getTime();
        if (ageMs > 2 * 60 * 1000) {
          await prisma.trip.update({
            where: { id: activeTrip.id },
            data: { status: 'CANCELLED' },
          }).catch(() => {});
          return reply.code(200).send({ status: 'success', trip: null });
        }
      }

      let driverData: any = null;
      let driverUser: any = null;
      let driverProfile: any = null;

      if (activeTrip.driverId) {
        driverData = await redisClient.hgetall(`driver:data:${activeTrip.driverId}`);
        driverUser = await prisma.user.findUnique({ where: { id: activeTrip.driverId } });
        driverProfile = await prisma.driverProfile.findUnique({ where: { driverId: activeTrip.driverId } });
      }

      const riderUser = await prisma.user.findUnique({ where: { id: user.userId } });
      let computedOtp = activeTrip.riderOtp;
      if (riderUser && riderUser.phone) {
        const digits = riderUser.phone.replace(/\D/g, '');
        if (digits.length >= 4) {
          computedOtp = digits.slice(-4);
        }
      }

      const driverName = driverData?.name || driverUser?.name || 'Captain Vikram';
      const driverPhone = driverData?.phone || driverUser?.phone || '+918888888888';
      const vehicleModel = driverData?.vehicleName || driverProfile?.vehicleModel || 'Maruti Swift Dzire';
      const vehiclePlate = driverData?.vehicleNumber || driverProfile?.licencePlate || 'UP32-CB-4321';
      const vehicleType = activeTrip.vehicleType || driverProfile?.vehicleType || 'cab';
      const driverLat = driverData?.lat ? parseFloat(driverData.lat) : Number(activeTrip.pickupLat);
      const driverLng = driverData?.lng ? parseFloat(driverData.lng) : Number(activeTrip.pickupLng);

      return reply.code(200).send({
        status: 'success',
        trip: {
          ...activeTrip,
          rideVersion: activeTrip.rideVersion ? activeTrip.rideVersion.toString() : '1',
          riderOtp: computedOtp,
          driverName,
          driverPhone,
          vehicleNumber: vehiclePlate,
          vehicleModel,
          driverLat,
          driverLng,
        },
        driver: activeTrip.driverId ? {
          id: activeTrip.driverId,
          name: driverName,
          phone: driverPhone,
          photo: driverUser?.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb',
          rating: 4.85,
          lat: driverLat,
          lng: driverLng,
        } : null,
        vehicle: activeTrip.driverId ? {
          model: vehicleModel,
          plate: vehiclePlate,
          type: vehicleType,
        } : null,
        otp: computedOtp,
        eta: '3 mins',
      });
    } catch (err: any) {
      logger.error(err, 'Error fetching active trip for user');
      return reply.code(500).send({ error: err.message });
    }
  });

  server.get('/api/trips/:id', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const { id } = request.params as any;
      const trip = await prisma.trip.findUnique({ where: { id } });
      if (!trip) {
        throw new NotFoundError(`Trip not found for ID: ${id}`);
      }

      let driverName = 'Captain';
      let driverPhone = '';
      let vehicleNumber = '';
      let vehicleModel = '';
      let driverLat: number | null = null;
      let driverLng: number | null = null;

      if (trip.driverId) {
        const driverData = await redisClient.hgetall(`driver:data:${trip.driverId}`);
        const driverUser = await prisma.user.findUnique({ where: { id: trip.driverId } });
        const driverProfile = await prisma.driverProfile.findUnique({ where: { driverId: trip.driverId } });

        driverName = driverData?.name || driverUser?.name || 'Captain';
        driverPhone = driverData?.phone || driverUser?.phone || '';
        vehicleNumber = driverData?.vehicleNumber || '';
        vehicleModel = driverData?.vehicleName || driverProfile?.vehicleModel || '';
        driverLat = driverData?.lat ? parseFloat(driverData.lat) : null;
        driverLng = driverData?.lng ? parseFloat(driverData.lng) : null;
      }

      return reply.code(200).send({
        status: 'success',
        trip: {
          ...trip,
          rideVersion: trip.rideVersion ? trip.rideVersion.toString() : '1',
          driverName,
          driverPhone,
          vehicleNumber,
          vehicleModel,
          driverLat,
          driverLng,
        },
      });
    } catch (err: any) {
      if (err.statusCode) {
        return reply.code(err.statusCode).send(err.toRFC7807(request.url));
      }
      return reply.code(500).send({ error: err.message });
    }
  });

  server.post('/api/trips/:id/cancel', { preValidation: [verifyJwtMiddleware] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      const { id } = request.params as any;
      const body = (request.body as any) || {};
      const trip = await TripService.cancelTrip(id, body.reason || 'Rider cancelled', user?.userId);

      if (trip.driverId) {
          PubSubService.publishToUser(trip.driverId, {
            type: 'trip_cancelled',
            tripId: trip.id,
            rideVersion: trip.rideVersion ? trip.rideVersion.toString() : '1',
            timestamp: Date.now(),
            reason: body.reason || 'Rider cancelled',
          }).catch(e => logger.error(e, 'Failed to notify driver of cancellation'));
      }

      return reply.code(200).send({ status: 'success', trip });
    } catch (err: any) {
      if (err.statusCode) return reply.code(err.statusCode).send(err.toRFC7807(request.url));
      return reply.code(500).send({ error: err.message });
    }
  });

  server.post('/api/user/active-trip/cancel', { preValidation: [verifyJwtMiddleware] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const user = (request as any).user;
      if (!user || !user.userId) {
        return reply.code(200).send({ status: 'success', message: 'No active user' });
      }

      const activeTrip = await prisma.trip.findFirst({
        where: {
          riderId: user.userId,
          status: { in: ['REQUESTED', 'ASSIGNED', 'ARRIVED', 'IN_PROGRESS'] },
        },
        orderBy: { createdAt: 'desc' },
      });

      if (activeTrip) {
        const body = (request.body as any) || {};
        const trip = await TripService.cancelTrip(activeTrip.id, body.reason || 'Rider cancelled active trip', user.userId);
        if (trip.driverId) {
          PubSubService.publishToUser(trip.driverId, {
            type: 'trip_cancelled',
            tripId: activeTrip.id,
            reason: body.reason || 'Rider cancelled active trip',
          }).catch(e => logger.error(e, 'Failed to notify driver of cancellation'));
        }
        return reply.code(200).send({ status: 'success', trip });
      }

      return reply.code(200).send({ status: 'success', message: 'No active trip found to cancel' });
    } catch (err: any) {
      if (err.statusCode) return reply.code(err.statusCode).send(err.toRFC7807(request.url));
      return reply.code(500).send({ error: err.message });
    }
  });

  // --- Driver Trip Interaction Endpoints ---

  const requireDriver = (request: FastifyRequest) => {
    const user = (request as any).user;
    if (user.role !== 'DRIVER' && user.role !== 'ADMIN') {
      throw new Error('Only drivers or admins can perform this action');
    }
    return user;
  };

  server.get('/api/driver/active-trip', { preValidation: [verifyJwtMiddleware] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const driver = requireDriver(request);
      if (!driver || !driver.userId) {
        return reply.code(200).send({ status: 'success', trip: null });
      }

      // 1. Query active assigned trip for driver (ASSIGNED, ARRIVED, IN_PROGRESS)
      const activeTrip = await prisma.trip.findFirst({
        where: {
          driverId: driver.userId,
          status: { in: ['ASSIGNED', 'ARRIVED', 'IN_PROGRESS'] },
        },
        orderBy: { updatedAt: 'desc' },
      });

      if (!activeTrip) {
        // 2. Fallback: Check if there is an active dispatch offer for this driver
        const activeOffer = await prisma.dispatchOffer.findFirst({
          where: {
            driverId: driver.userId,
            status: 'OFFERED',
            expiresAt: { gt: new Date() },
          },
          orderBy: { createdAt: 'desc' },
          include: { trip: true },
        });

        if (activeOffer && activeOffer.trip && activeOffer.trip.status === 'REQUESTED') {
          const trip = activeOffer.trip;
          const riderUser = await prisma.user.findUnique({ where: { id: trip.riderId } });
          return reply.code(200).send({
            status: 'success',
            offer: {
              offerId: activeOffer.id,
              expiresAt: activeOffer.expiresAt.toISOString(),
            },
            trip: {
              ...trip,
              rideVersion: trip.rideVersion ? trip.rideVersion.toString() : '1',
              riderName: riderUser?.name || 'Passenger',
              riderPhone: riderUser?.phone || '',
              pickupAddress: trip.pickupAddress || 'Pickup Location',
              dropoffAddress: trip.dropoffAddress || 'Dropoff Location',
              pickupLat: Number(trip.pickupLat),
              pickupLng: Number(trip.pickupLng),
              dropoffLat: Number(trip.dropoffLat),
              dropoffLng: Number(trip.dropoffLng),
              price: Number(trip.estimatedFare || 0),
              otp: trip.riderOtp,
            },
          });
        }

        return reply.code(200).send({ status: 'success', trip: null });
      }

      const riderUser = await prisma.user.findUnique({ where: { id: activeTrip.riderId } });
      let computedOtp = activeTrip.riderOtp;
      if (riderUser && riderUser.phone) {
        const digits = riderUser.phone.replace(/\D/g, '');
        if (digits.length >= 4) {
          computedOtp = digits.slice(-4);
        }
      }

      return reply.code(200).send({
        status: 'success',
        trip: {
          ...activeTrip,
          rideVersion: activeTrip.rideVersion ? activeTrip.rideVersion.toString() : '1',
          riderName: riderUser?.name || 'Passenger',
          riderPhone: riderUser?.phone || '',
          pickupAddress: activeTrip.pickupAddress || 'Pickup Location',
          dropoffAddress: activeTrip.dropoffAddress || 'Dropoff Location',
          pickupLat: Number(activeTrip.pickupLat),
          pickupLng: Number(activeTrip.pickupLng),
          dropoffLat: Number(activeTrip.dropoffLat),
          dropoffLng: Number(activeTrip.dropoffLng),
          price: Number(activeTrip.estimatedFare || 0),
          riderOtp: computedOtp,
          otp: computedOtp,
        },
        rider: riderUser ? {
          id: riderUser.id,
          name: riderUser.name || 'Passenger',
          phone: riderUser.phone || '',
        } : null,
      });
    } catch (err: any) {
      logger.error(err, 'Error fetching active trip for driver');
      return reply.code(500).send({ error: err.message });
    }
  });

  server.post('/api/trips/:id/accept', { preValidation: [verifyJwtMiddleware] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const driver = requireDriver(request);
      const { id } = request.params as any;
      const trip = await TripService.acceptTrip(id, driver.userId);

      // Notify rider via WebSocket that their driver has been matched
      try {
        const driverData = await redisClient.hgetall(`driver:data:${driver.userId}`);
        const dLat = driverData?.lat ? parseFloat(driverData.lat) : trip.pickupLat;
        const dLng = driverData?.lng ? parseFloat(driverData.lng) : trip.pickupLng;

        // Haversine distance calculation in km
        const R = 6371;
        const dLatRad = (trip.pickupLat - dLat) * (Math.PI / 180);
        const dLngRad = (trip.pickupLng - dLng) * (Math.PI / 180);
        const a = Math.sin(dLatRad / 2) * Math.sin(dLatRad / 2) +
          Math.cos(dLat * (Math.PI / 180)) * Math.cos(trip.pickupLat * (Math.PI / 180)) *
          Math.sin(dLngRad / 2) * Math.sin(dLngRad / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        const distKm = R * c;

        let calculatedEta = "3 mins";
        if (distKm <= 0.05) {
          calculatedEta = "Arrived";
        } else {
          const mins = Math.max(1, Math.round((distKm / 25) * 60));
          calculatedEta = `${mins} min${mins > 1 ? 's' : ''}`;
        }

        await PubSubService.publishToUser(trip.riderId, {
          type: 'driver_matched',
          tripId: trip.id,
          rideVersion: trip.rideVersion ? trip.rideVersion.toString() : '1',
          timestamp: Date.now(),
          driverName: driverData?.name || 'Samvar',
          driverPhone: driverData?.phone || '',
          driverPhoto: driverData?.photo || driverData?.avatarUrl,
          vehicleNumber: driverData?.vehicleNumber || '',
          vehicleModel: driverData?.vehicleName || '',
          otp: trip.otp,
          eta: calculatedEta,
          driverLat: dLat,
          driverLng: dLng,
        });
        logger.info({ tripId: id, riderId: trip.riderId }, 'Sent driver_matched to rider');
      } catch (notifyErr) {
        logger.error({ notifyErr }, 'Failed to notify rider of driver acceptance');
      }

      return reply.code(200).send({ status: 'success', trip });
    } catch (err: any) {
      if (err.statusCode) return reply.code(err.statusCode).send(err.toRFC7807(request.url));
      return reply.code(500).send({ error: err.message });
    }
  });

  server.post('/api/trips/:id/reject', { preValidation: [verifyJwtMiddleware] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const driver = requireDriver(request);
      const { id } = request.params as any;
      await TripService.rejectTrip(id, driver.userId);
      return reply.code(200).send({ status: 'success', message: 'Trip rejected and re-dispatch triggered' });
    } catch (err: any) {
      if (err.statusCode) return reply.code(err.statusCode).send(err.toRFC7807(request.url));
      return reply.code(500).send({ error: err.message });
    }
  });

  server.post('/api/trips/:id/arrive', { preValidation: [verifyJwtMiddleware] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const driver = requireDriver(request);
      const { id } = request.params as any;
      const trip = await TripService.driverArrived(id, driver.userId);

      // Notify rider: driver has arrived
      PubSubService.publishToUser(trip.riderId, {
        type: 'driver_arrived',
        tripId: trip.id,
        rideVersion: trip.rideVersion ? trip.rideVersion.toString() : '1',
        timestamp: Date.now(),
      }).catch(e => logger.error(e, 'Failed to notify rider of driver arrival'));

      return reply.code(200).send({ status: 'success', trip });
    } catch (err: any) {
      if (err.statusCode) return reply.code(err.statusCode).send(err.toRFC7807(request.url));
      return reply.code(500).send({ error: err.message });
    }
  });

  const startTripSchema = z.object({
    otp: z.string().length(4),
  });

  server.post('/api/trips/:id/start', { preValidation: [verifyJwtMiddleware] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const driver = requireDriver(request);
      const { id } = request.params as any;
      const parsed = startTripSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Invalid OTP' });
      }
      const trip = await TripService.startTrip(id, driver.userId, parsed.data.otp);

      // Notify rider: trip has started
      PubSubService.publishToUser(trip.riderId, {
        type: 'ride_started',
        tripId: trip.id,
        rideVersion: trip.rideVersion ? trip.rideVersion.toString() : '1',
        timestamp: Date.now(),
      }).catch(e => logger.error(e, 'Failed to notify rider of trip start'));

      return reply.code(200).send({ status: 'success', trip });
    } catch (err: any) {
      if (err.statusCode) return reply.code(err.statusCode).send(err.toRFC7807(request.url));
      return reply.code(500).send({ error: err.message });
    }
  });

  server.post('/api/trips/:id/complete', { preValidation: [verifyJwtMiddleware] }, async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const driver = requireDriver(request);
      const { id } = request.params as any;
      const trip = await TripService.completeTrip(id, driver.userId);

      // Notify rider: trip completed
      PubSubService.publishToUser(trip.riderId, {
        type: 'ride_completed',
        tripId: trip.id,
        rideVersion: trip.rideVersion ? trip.rideVersion.toString() : '1',
        timestamp: Date.now(),
        finalFare: trip.price,
      }).catch(e => logger.error(e, 'Failed to notify rider of trip completion'));

      return reply.code(200).send({ status: 'success', trip });
    } catch (err: any) {
      if (err.statusCode) return reply.code(err.statusCode).send(err.toRFC7807(request.url));
      return reply.code(500).send({ error: err.message });
    }
  });
}
