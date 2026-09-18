"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.TripService = void 0;
const client_1 = require("@prisma/client");
const prisma_1 = require("../../../shared/prisma");
const logger_1 = require("../../../shared/logger");
const event_bus_1 = require("../../../shared/event_bus");
const errors_1 = require("../../../shared/errors");
const redis_1 = require("../../../shared/redis");
const redis_lock_1 = require("../../../shared/redis_lock");
const queues_1 = require("../../../shared/queues");
const notification_1 = require("../../notification");
const payment_service_1 = require("../../payment/src/payment_service");
const domain_events_1 = require("../../../shared/domain_events");
const config_1 = require("../../../shared/config");
function mapTripToState(dbTrip, rider) {
    return {
        id: dbTrip.id,
        riderId: dbTrip.riderId,
        riderName: rider?.name || 'Rider Name',
        riderPhone: rider?.phone || '+919999999999',
        driverId: dbTrip.driverId || undefined,
        status: dbTrip.status,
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
class TripService {
    static async createTrip(params) {
        const rider = await prisma_1.prisma.user.findUnique({ where: { id: params.riderId } });
        if (!rider) {
            throw new errors_1.NotFoundError(`Rider not found: ${params.riderId}`);
        }
        let fixedOtp = params.fixedOtp;
        if (!fixedOtp) {
            if (rider.phone && rider.phone.replace(/\D/g, '').length >= 4) {
                fixedOtp = rider.phone.replace(/\D/g, '').slice(-4);
            }
            else {
                fixedOtp = Math.floor(1000 + Math.random() * 9000).toString();
            }
        }
        const dbTrip = await prisma_1.prisma.$transaction(async (tx) => {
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
                    eventType: domain_events_1.DomainEvent.TripRequested,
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
        logger_1.logger.info({ tripId: dbTrip.id, riderOtp: fixedOtp }, 'Trip created successfully');
        const trip = mapTripToState(dbTrip, rider);
        event_bus_1.eventBus.emit(domain_events_1.DomainEvent.TripRequested, {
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
        const { MatchingService } = await Promise.resolve().then(() => __importStar(require('../../matching')));
        MatchingService.dispatchTrip(dbTrip.id, 1).catch((err) => logger_1.logger.error({ err, tripId: dbTrip.id }, 'Initial matching dispatch failed'));
        return trip;
    }
    /**
     * Atomic Double-Lock Accept Trip Flow (SETNX + Prisma Transaction).
     * Prevents race conditions when multiple drivers tap accept simultaneously.
     */
    static async acceptTrip(tripId, driverId, correlationId) {
        const lockKey = `lock:trip:accept:${tripId}`;
        const lockToken = await redis_lock_1.RedisLock.acquire(lockKey, 5000);
        if (!lockToken) {
            throw new errors_1.BadRequestError('Ride accept in progress by another captain. Please try again.');
        }
        try {
            const result = await prisma_1.prisma.$transaction(async (tx) => {
                const currentTrip = await tx.trip.findUnique({ where: { id: tripId } });
                if (!currentTrip) {
                    throw new errors_1.NotFoundError(`Trip not found: ${tripId}`);
                }
                if (currentTrip.status !== 'REQUESTED') {
                    throw new errors_1.BadRequestError(`Ride is no longer available. Status: ${currentTrip.status}`);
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
            await redis_1.redisClient.del(`dispatch_offer:${tripId}`);
            // Set driver IN_TRIP in Redis
            await redis_1.redisClient.hset(`driver:data:${driverId}`, { status: 'IN_TRIP' });
            const trip = mapTripToState(result.updatedTrip, result.rider);
            // Emit domain events
            event_bus_1.eventBus.emit(domain_events_1.DomainEvent.DriverAccepted, { tripId, driverId, correlationId: correlationId || '' });
            event_bus_1.eventBus.emit(domain_events_1.DomainEvent.TripMatched, { tripId, riderId: trip.riderId, driverId, correlationId: correlationId || '' });
            logger_1.logger.info({ tripId, driverId }, 'Trip accepted successfully via atomic lock transaction');
            return trip;
        }
        finally {
            await redis_lock_1.RedisLock.release(lockKey, lockToken);
        }
    }
    /**
     * Driver Rejection Flow.
     * Records REJECTED in DispatchAttempt, sets 30-min rejection cooldown key in Redis, and re-dispatches.
     */
    static async rejectTrip(tripId, driverId, correlationId) {
        const dbTrip = await prisma_1.prisma.trip.findUnique({ where: { id: tripId } });
        if (!dbTrip)
            throw new errors_1.NotFoundError('Trip not found');
        if (dbTrip.status !== 'REQUESTED') {
            throw new errors_1.BadRequestError(`Trip is already ${dbTrip.status}`);
        }
        // 1. Mark DispatchAttempt as REJECTED
        await prisma_1.prisma.dispatchAttempt.updateMany({
            where: { tripId, driverId, result: 'PENDING' },
            data: {
                respondedAt: new Date(),
                result: 'REJECTED',
            },
        });
        // 2. Set 30-minute rejection cooldown TTL key in Redis
        const cooldownSeconds = config_1.config.DRIVER_REJECTION_COOLDOWN_MIN * 60;
        await redis_1.redisClient.set(`driver_cooldown:${driverId}:${tripId}`, '1', 'EX', cooldownSeconds);
        // 3. Clear active offer in Redis
        await redis_1.redisClient.del(`dispatch_offer:${tripId}`);
        // Audit log
        await prisma_1.prisma.auditLog.create({
            data: {
                entityType: 'Trip',
                entityId: tripId,
                actorId: driverId,
                action: 'REJECTED',
                newValue: { driverId, cooldownMinutes: config_1.config.DRIVER_REJECTION_COOLDOWN_MIN },
                correlationId,
            },
        });
        event_bus_1.eventBus.emit(domain_events_1.DomainEvent.DriverRejected, { tripId, driverId, correlationId: correlationId || '' });
        logger_1.logger.info({ tripId, driverId, cooldownSeconds }, 'Driver rejected trip. Cooldown applied & re-dispatch triggered.');
        // 4. Re-trigger dispatch for next candidate driver
        const { MatchingService } = await Promise.resolve().then(() => __importStar(require('../../matching')));
        MatchingService.dispatchTrip(tripId, 2).catch((err) => logger_1.logger.error({ err, tripId }, 'Re-dispatch after rejection failed'));
    }
    static async driverArrived(tripId, driverId) {
        const currentTrip = await prisma_1.prisma.trip.findUnique({ where: { id: tripId } });
        if (!currentTrip)
            throw new errors_1.NotFoundError(`Trip not found: ${tripId}`);
        if (currentTrip.driverId !== driverId)
            throw new errors_1.BadRequestError('Unauthorized to update this trip');
        if (currentTrip.status !== 'ASSIGNED')
            throw new errors_1.BadRequestError(`Invalid transition from ${currentTrip.status} to ARRIVED`);
        const dbTrip = await prisma_1.prisma.trip.update({
            where: { id: tripId },
            data: {
                status: 'ARRIVED',
                rideVersion: { increment: 1 },
            },
        });
        const rider = await prisma_1.prisma.user.findUnique({ where: { id: dbTrip.riderId } });
        const trip = mapTripToState(dbTrip, rider);
        event_bus_1.eventBus.emit('trip.arrived', trip);
        notification_1.FcmService.sendPushNotification(trip.riderId, 'Driver Arrived', 'Your driver has arrived at the pickup location.', { tripId }).catch(e => logger_1.logger.error(e));
        await prisma_1.prisma.outboxEvent.create({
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
        }).catch(err => logger_1.logger.error({ err }, 'Failed to insert DriverArrived outbox event'));
        return trip;
    }
    static async startTrip(tripId, driverId, otp) {
        const dbTrip = await prisma_1.prisma.trip.findUnique({ where: { id: tripId } });
        if (!dbTrip)
            throw new errors_1.NotFoundError(`Trip not found: ${tripId}`);
        if (dbTrip.driverId !== driverId)
            throw new errors_1.BadRequestError('Unauthorized to update this trip');
        if (dbTrip.status !== 'ARRIVED')
            throw new errors_1.BadRequestError(`Invalid transition from ${dbTrip.status} to IN_PROGRESS`);
        if (dbTrip.riderOtp !== otp)
            throw new errors_1.BadRequestError('Invalid OTP code entered by driver');
        const updatedTrip = await prisma_1.prisma.trip.update({
            where: { id: tripId },
            data: {
                status: 'IN_PROGRESS',
                startedAt: new Date(),
                rideVersion: { increment: 1 },
            },
        });
        const rider = await prisma_1.prisma.user.findUnique({ where: { id: updatedTrip.riderId } });
        const trip = mapTripToState(updatedTrip, rider);
        event_bus_1.eventBus.emit('trip.started', trip);
        notification_1.FcmService.sendPushNotification(trip.riderId, 'Trip Started', 'Have a safe journey!', { tripId }).catch(e => logger_1.logger.error(e));
        return trip;
    }
    static async completeTrip(tripId, driverId) {
        const dbTrip = await prisma_1.prisma.trip.findUnique({ where: { id: tripId } });
        if (!dbTrip)
            throw new errors_1.NotFoundError(`Trip not found: ${tripId}`);
        if (dbTrip.driverId !== driverId)
            throw new errors_1.BadRequestError('Unauthorized to update this trip');
        if (dbTrip.status !== 'IN_PROGRESS')
            throw new errors_1.BadRequestError(`Invalid transition from ${dbTrip.status} to COMPLETED`);
        const updatedTrip = await prisma_1.prisma.trip.update({
            where: { id: tripId },
            data: {
                status: 'COMPLETED',
                completedAt: new Date(),
                finalFare: dbTrip.estimatedFare,
                rideVersion: { increment: 1 },
            },
        });
        const rider = await prisma_1.prisma.user.findUnique({ where: { id: updatedTrip.riderId } });
        const trip = mapTripToState(updatedTrip, rider);
        const paymentId = await payment_service_1.CashPaymentProvider.instance.createPayment(tripId, Number(dbTrip.estimatedFare), 'CASH', dbTrip.riderId);
        event_bus_1.eventBus.emit('trip.completed', trip);
        const driverData = await redis_1.redisClient.hgetall(`driver:data:${driverId}`);
        if (driverData && driverData.lat && driverData.lng) {
            const dLat = parseFloat(driverData.lat);
            const dLng = parseFloat(driverData.lng);
            if (!isNaN(dLat) && !isNaN(dLng) && dLat !== 0 && dLng !== 0) {
                await redis_1.redisClient.geoadd('drivers:geo', dLng, dLat, driverId);
            }
        }
        await redis_1.redisClient.hset(`driver:data:${driverId}`, { status: 'ONLINE', lastSeen: Date.now().toString() });
        const { MatchingService } = await Promise.resolve().then(() => __importStar(require('../../matching')));
        MatchingService.dispatchPendingTrips().catch((err) => logger_1.logger.error({ err }, 'Error dispatching pending trips on trip completion'));
        await queues_1.receiptQueue.add('generate-receipt', { tripId, paymentId });
        notification_1.FcmService.sendPushNotification(trip.riderId, 'Trip Completed', 'Your trip has ended. Thank you for riding with Mr. Rideo!', { tripId }).catch(e => logger_1.logger.error(e));
        await prisma_1.prisma.outboxEvent.create({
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
        }).catch(err => logger_1.logger.error({ err }, 'Failed to insert RideCompleted outbox event'));
        return trip;
    }
    static async cancelTrip(tripId, reason, actorId) {
        const isValidUuid = actorId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(actorId);
        let dbTrip;
        try {
            dbTrip = await prisma_1.prisma.trip.update({
                where: { id: tripId },
                data: {
                    status: 'CANCELLED',
                    cancelledBy: isValidUuid ? actorId : null,
                    cancellationReason: reason,
                    rideVersion: { increment: 1 },
                },
            });
            // Clear active offer key in Redis if any
            await redis_1.redisClient.del(`dispatch_offer:${tripId}`);
            // Mark any pending DispatchAttempts as CANCELLED
            await prisma_1.prisma.dispatchAttempt.updateMany({
                where: { tripId, result: 'PENDING' },
                data: { result: 'CANCELLED', expiredAt: new Date() },
            });
        }
        catch (err) {
            if (err instanceof client_1.Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
                throw new errors_1.NotFoundError(`Trip not found: ${tripId}`);
            }
            throw err;
        }
        const rider = await prisma_1.prisma.user.findUnique({ where: { id: dbTrip.riderId } });
        const trip = mapTripToState(dbTrip, rider);
        event_bus_1.eventBus.emit('trip.cancelled', { tripId, reason, actorId });
        return trip;
    }
}
exports.TripService = TripService;
