import { Prisma } from '@prisma/client';
import { prisma } from '../../../shared/prisma';
import { logger } from '../../../shared/logger';
import { eventBus } from '../../../shared/event_bus';
import { TripState } from '../../../state/memory_store';
import { BadRequestError, NotFoundError } from '../../../shared/errors';
import { redisClient } from '../../../shared/redis';
import { RedisLock } from '../../../shared/redis_lock';
import { receiptQueue, tripTimeoutQueue } from '../../../shared/queues';
import { FcmService } from '../../notification';
import { CashPaymentProvider } from '../../payment/src/payment_service';
import { DomainEvent, IntegrationEvent } from '../../../shared/domain_events';
import { config } from '../../../shared/config';

function mapTripToState(dbTrip: any, rider: any): TripState {
  return {
    id: dbTrip.id,
    riderId: dbTrip.riderId,
    riderName: rider?.name || 'Rider Name',
    riderPhone: rider?.phone || '+919999999999',
    driverId: dbTrip.driverId || undefined,
    status: dbTrip.status as any,
    pickupLat: dbTrip.pickupLat,
    pickupLng: dbTrip.pickupLng,
    pickupAddress: dbTrip.pickupAddress,
    dropoffLat: dbTrip.dropoffLat,
    dropoffLng: dbTrip.dropoffLng,
    dropoffAddress: dbTrip.dropoffAddress,
    price: Number(dbTrip.estimatedFare),
    otp: dbTrip.riderOtp,
    rideVersion: dbTrip.rideVersion ? dbTrip.rideVersion.toString() : '1',
    createdAt: dbTrip.createdAt.getTime(),
    startedAt: dbTrip.startedAt?.getTime(),
    completedAt: dbTrip.completedAt?.getTime(),
  };
}

export class TripService {
  public static async createTrip(params: {
    riderId: string;
    pickupLat: number;
    pickupLng: number;
    pickupAddress: string;
    dropoffLat: number;
    dropoffLng: number;
    dropoffAddress: string;
    price: number;
    vehicleType: string;
    fixedOtp?: string;
    correlationId?: string;
  }): Promise<TripState> {
    const rider = await prisma.user.findUnique({ where: { id: params.riderId } });
    if (!rider) {
      throw new NotFoundError(`Rider not found: ${params.riderId}`);
    }

    let fixedOtp = params.fixedOtp;
    if (!fixedOtp) {
      if (rider.phone && rider.phone.replace(/\D/g, '').length >= 4) {
        fixedOtp = rider.phone.replace(/\D/g, '').slice(-4);
      } else {
        fixedOtp = Math.floor(1000 + Math.random() * 9000).toString();
      }
    }

    const dbTrip = await prisma.$transaction(async (tx) => {
      const trip = await tx.trip.create({
        data: {
          riderId: params.riderId,
          cityId: 'Lucknow',
          vehicleType: params.vehicleType,
          status: 'REQUESTED',
          pickupLat: params.pickupLat,
          pickupLng: params.pickupLng,
          pickupAddress: params.pickupAddress,
          dropoffLat: params.dropoffLat,
          dropoffLng: params.dropoffLng,
          dropoffAddress: params.dropoffAddress,
          estimatedFare: params.price,
          riderOtp: fixedOtp,
        },
      });

      // Outbox event for guaranteed event bus delivery
      await tx.outboxEvent.create({
        data: {
          eventType: DomainEvent.TripRequested,
          eventVersion: 'v1',
          rideId: trip.id,
          userId: params.riderId,
          correlationId: params.correlationId,
          payload: {
            tripId: trip.id,
            riderId: params.riderId,
            vehicleType: params.vehicleType,
            pickupAddress: params.pickupAddress,
            estimatedFare: params.price,
          },
        },
      });

      // Audit Log
      await tx.auditLog.create({
        data: {
          entityType: 'Trip',
          entityId: trip.id,
          actorId: params.riderId,
          action: 'CREATED',
          newValue: { status: 'REQUESTED', fare: params.price },
          correlationId: params.correlationId,
        },
      });

      return trip;
    });

    logger.info({ tripId: dbTrip.id, riderOtp: fixedOtp }, 'Trip created successfully');

    const trip = mapTripToState(dbTrip, rider);
    eventBus.emit(DomainEvent.TripRequested, {
      tripId: dbTrip.id,
      riderId: params.riderId,
      pickupLat: params.pickupLat,
      pickupLng: params.pickupLng,
      dropoffLat: params.dropoffLat,
      dropoffLng: params.dropoffLng,
      vehicleType: params.vehicleType,
      cityId: 'Lucknow',
      correlationId: params.correlationId || '',
    });

    // Trigger initial matching dispatch immediately
    const { MatchingService } = await import('../../matching');
    MatchingService.dispatchTrip(dbTrip.id, 1).catch((err) =>
      logger.error({ err, tripId: dbTrip.id }, 'Initial matching dispatch failed')
    );

    return trip;
  }

  /**
   * Atomic Double-Lock Accept Trip Flow (SETNX + Prisma Transaction).
   * Prevents race conditions when multiple drivers tap accept simultaneously.
   */
  public static async acceptTrip(tripId: string, driverId: string, correlationId?: string): Promise<TripState> {
    const lockKey = `lock:trip:accept:${tripId}`;
    const lockToken = await RedisLock.acquire(lockKey, 5000);

    if (!lockToken) {
      throw new BadRequestError('Ride accept in progress by another captain. Please try again.');
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        const currentTrip = await tx.trip.findUnique({ where: { id: tripId } });
        if (!currentTrip) {
          throw new NotFoundError(`Trip not found: ${tripId}`);
        }

        if (currentTrip.status !== 'REQUESTED') {
          throw new BadRequestError(`Ride is no longer available. Status: ${currentTrip.status}`);
        }

        // 1. Update trip status atomically
        const updatedTrip = await tx.trip.update({
          where: { id: tripId },
          data: {
            status: 'ASSIGNED',
            driverId,
            rideVersion: { increment: 1 },
          },
        });

        // 2. Mark DispatchAttempt as ACCEPTED
        await tx.dispatchAttempt.updateMany({
          where: { tripId, driverId, result: 'PENDING' },
          data: {
            respondedAt: new Date(),
            result: 'ACCEPTED',
          },
        });

        const rider = await tx.user.findUnique({ where: { id: updatedTrip.riderId } });

        // Fetch driver profile info
        const driverUser = await tx.user.findUnique({ where: { id: driverId } });

        // 3. Insert OutboxEvent inside the same transaction
        await tx.outboxEvent.create({
          data: {
            eventType: 'DriverAssigned',
            eventVersion: 'v1',
            rideId: tripId,
            userId: updatedTrip.riderId,
            correlationId,
            payload: {
              riderPhone: rider?.phone,
              driverName: driverUser?.name || 'Captain',
              vehicleModel: 'Cab',
              licencePlate: 'UP32-AB-9999',
              otp: updatedTrip.riderOtp,
            },
          },
        });

        // 4. Create Audit Log
        await tx.auditLog.create({
          data: {
            entityType: 'Trip',
            entityId: tripId,
            actorId: driverId,
            action: 'ACCEPTED',
            oldValue: { status: 'REQUESTED' },
            newValue: { status: 'ASSIGNED', driverId },
            correlationId,
          },
        });

        return { updatedTrip, rider, driverUser };
      });

      // Clear active offer in Redis
      await redisClient.del(`dispatch_offer:${tripId}`);

      // Set driver IN_TRIP in Redis
      await redisClient.hset(`driver:data:${driverId}`, { status: 'IN_TRIP' });

      const trip = mapTripToState(result.updatedTrip, result.rider);

      // Emit domain events
      eventBus.emit(DomainEvent.DriverAccepted, { tripId, driverId, correlationId: correlationId || '' });
      eventBus.emit(DomainEvent.TripMatched, { tripId, riderId: trip.riderId, driverId, correlationId: correlationId || '' });

      logger.info({ tripId, driverId }, 'Trip accepted successfully via atomic lock transaction');
      return trip;
    } finally {
      await RedisLock.release(lockKey, lockToken);
    }
  }

  /**
   * Driver Rejection Flow.
   * Records REJECTED in DispatchAttempt, sets 30-min rejection cooldown key in Redis, and re-dispatches.
   */
  public static async rejectTrip(tripId: string, driverId: string, correlationId?: string): Promise<void> {
    const dbTrip = await prisma.trip.findUnique({ where: { id: tripId } });
    if (!dbTrip) throw new NotFoundError('Trip not found');

    if (dbTrip.status !== 'REQUESTED') {
      throw new BadRequestError(`Trip is already ${dbTrip.status}`);
    }

    // 1. Mark DispatchAttempt as REJECTED
    await prisma.dispatchAttempt.updateMany({
      where: { tripId, driverId, result: 'PENDING' },
      data: {
        respondedAt: new Date(),
        result: 'REJECTED',
      },
    });

    // 2. Set 30-minute rejection cooldown TTL key in Redis
    const cooldownSeconds = config.DRIVER_REJECTION_COOLDOWN_MIN * 60;
    await redisClient.set(`driver_cooldown:${driverId}:${tripId}`, '1', 'EX', cooldownSeconds);

    // 3. Clear active offer in Redis
    await redisClient.del(`dispatch_offer:${tripId}`);

    // Audit log
    await prisma.auditLog.create({
      data: {
        entityType: 'Trip',
        entityId: tripId,
        actorId: driverId,
        action: 'REJECTED',
        newValue: { driverId, cooldownMinutes: config.DRIVER_REJECTION_COOLDOWN_MIN },
        correlationId,
      },
    });

    eventBus.emit(DomainEvent.DriverRejected, { tripId, driverId, correlationId: correlationId || '' });
    logger.info({ tripId, driverId, cooldownSeconds }, 'Driver rejected trip. Cooldown applied & re-dispatch triggered.');

    // 4. Re-trigger dispatch for next candidate driver
    const { MatchingService } = await import('../../matching');
    MatchingService.dispatchTrip(tripId, 2).catch((err) =>
      logger.error({ err, tripId }, 'Re-dispatch after rejection failed')
    );
  }

  public static async driverArrived(tripId: string, driverId: string): Promise<TripState> {
    const currentTrip = await prisma.trip.findUnique({ where: { id: tripId } });
    if (!currentTrip) throw new NotFoundError(`Trip not found: ${tripId}`);
    
    if (currentTrip.driverId !== driverId) throw new BadRequestError('Unauthorized to update this trip');
    if (currentTrip.status !== 'ASSIGNED') throw new BadRequestError(`Invalid transition from ${currentTrip.status} to ARRIVED`);

    const dbTrip = await prisma.trip.update({
      where: { id: tripId },
      data: {
        status: 'ARRIVED',
        rideVersion: { increment: 1 },
      },
    });

    const rider = await prisma.user.findUnique({ where: { id: dbTrip.riderId } });
    const trip = mapTripToState(dbTrip, rider);
    eventBus.emit('trip.arrived', trip);

    FcmService.sendPushNotification(
      trip.riderId,
      'Driver Arrived',
      'Your driver has arrived at the pickup location.',
      { tripId }
    ).catch(e => logger.error(e));

    await prisma.outboxEvent.create({
      data: {
        eventType: 'DriverArrived',
        eventVersion: 'v1',
        rideId: tripId,
        userId: trip.riderId,
        payload: {
          riderPhone: rider?.phone,
          driverName: 'Assigned Driver',
          vehicleModel: 'Cab',
          licencePlate: 'UP32-AB-9999',
        },
      },
    }).catch(err => logger.error({ err }, 'Failed to insert DriverArrived outbox event'));

    return trip;
  }

  public static async startTrip(tripId: string, driverId: string, otp: string): Promise<TripState> {
    const dbTrip = await prisma.trip.findUnique({ where: { id: tripId } });
    if (!dbTrip) throw new NotFoundError(`Trip not found: ${tripId}`);

    if (dbTrip.driverId !== driverId) throw new BadRequestError('Unauthorized to update this trip');
    if (dbTrip.status !== 'ARRIVED') throw new BadRequestError(`Invalid transition from ${dbTrip.status} to IN_PROGRESS`);
    if (dbTrip.riderOtp !== otp) throw new BadRequestError('Invalid OTP code entered by driver');

    const updatedTrip = await prisma.trip.update({
      where: { id: tripId },
      data: {
        status: 'IN_PROGRESS',
        startedAt: new Date(),
        rideVersion: { increment: 1 },
      },
    });

    const rider = await prisma.user.findUnique({ where: { id: updatedTrip.riderId } });
    const trip = mapTripToState(updatedTrip, rider);
    eventBus.emit('trip.started', trip);

    FcmService.sendPushNotification(
      trip.riderId,
      'Trip Started',
      'Have a safe journey!',
      { tripId }
    ).catch(e => logger.error(e));

    return trip;
  }

  public static async completeTrip(tripId: string, driverId: string): Promise<TripState> {
    const dbTrip = await prisma.trip.findUnique({ where: { id: tripId } });
    if (!dbTrip) throw new NotFoundError(`Trip not found: ${tripId}`);

    if (dbTrip.driverId !== driverId) throw new BadRequestError('Unauthorized to update this trip');
    if (dbTrip.status !== 'IN_PROGRESS') throw new BadRequestError(`Invalid transition from ${dbTrip.status} to COMPLETED`);

    const updatedTrip = await prisma.trip.update({
      where: { id: tripId },
      data: {
        status: 'COMPLETED',
        completedAt: new Date(),
        finalFare: dbTrip.estimatedFare,
        rideVersion: { increment: 1 },
      },
    });

    const rider = await prisma.user.findUnique({ where: { id: updatedTrip.riderId } });
    const trip = mapTripToState(updatedTrip, rider);

    const paymentId = await CashPaymentProvider.instance.createPayment(
      tripId,
      Number(dbTrip.estimatedFare),
      'CASH',
      dbTrip.riderId
    );

    eventBus.emit('trip.completed', trip);

    const driverData = await redisClient.hgetall(`driver:data:${driverId}`);
    if (driverData && driverData.lat && driverData.lng) {
      const dLat = parseFloat(driverData.lat);
      const dLng = parseFloat(driverData.lng);
      if (!isNaN(dLat) && !isNaN(dLng) && dLat !== 0 && dLng !== 0) {
        await redisClient.geoadd('drivers:geo', dLng, dLat, driverId);
      }
    }
    await redisClient.hset(`driver:data:${driverId}`, { status: 'ONLINE', lastSeen: Date.now().toString() });

    const { MatchingService } = await import('../../matching');
    MatchingService.dispatchPendingTrips().catch((err: any) => logger.error({ err }, 'Error dispatching pending trips on trip completion'));

    await receiptQueue.add('generate-receipt', { tripId, paymentId });

    FcmService.sendPushNotification(
      trip.riderId,
      'Trip Completed',
      'Your trip has ended. Thank you for riding with Mr. Rideo!',
      { tripId }
    ).catch(e => logger.error(e));

    await prisma.outboxEvent.create({
      data: {
        eventType: 'RideCompleted',
        eventVersion: 'v1',
        rideId: tripId,
        userId: trip.riderId,
        payload: {
          riderPhone: rider?.phone,
          finalFare: Number(dbTrip.estimatedFare),
          pickupAddress: dbTrip.pickupAddress || 'Pickup Point',
          dropoffAddress: dbTrip.dropoffAddress || 'Dropoff Point',
        },
      },
    }).catch(err => logger.error({ err }, 'Failed to insert RideCompleted outbox event'));

    return trip;
  }

  public static async cancelTrip(tripId: string, reason: string, actorId?: string): Promise<TripState> {
    const isValidUuid = actorId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(actorId);
    let dbTrip;
    try {
      dbTrip = await prisma.trip.update({
        where: { id: tripId },
        data: {
          status: 'CANCELLED',
          cancelledBy: isValidUuid ? actorId : null,
          cancellationReason: reason,
          rideVersion: { increment: 1 },
        },
      });

      // Clear active offer key in Redis if any
      await redisClient.del(`dispatch_offer:${tripId}`);

      // Mark any pending DispatchAttempts as CANCELLED
      await prisma.dispatchAttempt.updateMany({
        where: { tripId, result: 'PENDING' },
        data: { result: 'CANCELLED', expiredAt: new Date() },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
        throw new NotFoundError(`Trip not found: ${tripId}`);
      }
      throw err;
    }

    const rider = await prisma.user.findUnique({ where: { id: dbTrip.riderId } });
    const trip = mapTripToState(dbTrip, rider);
    eventBus.emit('trip.cancelled', { tripId, reason, actorId });
    return trip;
  }
}
