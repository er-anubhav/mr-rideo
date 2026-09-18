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
exports.MatchingService = void 0;
exports.normalizeVehicleType = normalizeVehicleType;
const logger_1 = require("../../../shared/logger");
const pricing_1 = require("../../pricing");
const redis_1 = require("../../../shared/redis");
const prisma_1 = require("../../../shared/prisma");
const config_1 = require("../../../shared/config");
const domain_events_1 = require("../../../shared/domain_events");
const event_bus_1 = require("../../../shared/event_bus");
function normalizeVehicleType(rawType) {
    if (!rawType)
        return 'cab';
    const str = rawType.toLowerCase();
    if (str.includes('bike') || str.includes('motorcycle') || str.includes('scooter') || str.includes('two'))
        return 'bike';
    if (str.includes('auto') || str.includes('rickshaw') || str.includes('3-wheel'))
        return 'auto';
    if (str.includes('xl') || str.includes('7-seater') || str.includes('suv') || str.includes('large'))
        return 'cab_xl';
    return 'cab';
}
class MatchingService {
    /**
     * Configurable scoring weights (can be updated via Redis or config).
     */
    static async getScoringWeights() {
        try {
            const redisWeights = await redis_1.redisClient.hgetall('matching_config:weights');
            if (redisWeights && redisWeights.distance_weight) {
                return {
                    distanceWeight: parseFloat(redisWeights.distance_weight),
                    ratingWeight: parseFloat(redisWeights.rating_weight),
                    acceptanceWeight: parseFloat(redisWeights.acceptance_weight),
                    cancellationWeight: parseFloat(redisWeights.cancellation_weight),
                };
            }
        }
        catch (_) { }
        return {
            distanceWeight: 0.40,
            ratingWeight: 0.25,
            acceptanceWeight: 0.20,
            cancellationWeight: 0.15,
        };
    }
    /**
     * Find available, eligible candidate drivers for a trip request.
     * Checks GPS freshness, status ONLINE/IDLE, and 30-min rejection cooldowns.
     */
    static async findDrivers(pickupLat, pickupLng, vehicleType, tripId) {
        const radiusKm = 5;
        const targetNormalized = normalizeVehicleType(vehicleType);
        const nearbyDriverIds = await redis_1.redisClient.georadius('drivers:geo', pickupLng, pickupLat, radiusKm, 'km');
        if (nearbyDriverIds.length === 0) {
            logger_1.logger.info(`No nearby drivers found for vehicleType: ${vehicleType}`);
            return [];
        }
        const availableDrivers = [];
        const now = Date.now();
        const pipeline = redis_1.redisClient.pipeline();
        nearbyDriverIds.forEach((driverId) => {
            pipeline.hgetall(`driver:data:${driverId}`);
            if (tripId) {
                pipeline.exists(`driver_cooldown:${driverId}:${tripId}`);
            }
        });
        const results = await pipeline.exec();
        if (results) {
            const step = tripId ? 2 : 1;
            for (let i = 0; i < nearbyDriverIds.length; i++) {
                const driverId = nearbyDriverIds[i];
                const dataResult = results[i * step];
                const cooldownResult = tripId ? results[i * step + 1] : null;
                if (!dataResult[0] && dataResult[1]) {
                    const driver = dataResult[1];
                    const isOnCooldown = cooldownResult ? cooldownResult[1] === 1 : false;
                    const lastSeen = parseInt(driver.lastSeen || '0', 10);
                    const isGpsFresh = now - lastSeen <= 180000; // 3-min freshness window
                    if ((driver.status === 'ONLINE' || driver.status === 'IDLE') &&
                        normalizeVehicleType(driver.vehicleType) === targetNormalized &&
                        isGpsFresh &&
                        !isOnCooldown) {
                        availableDrivers.push({
                            driverId: driver.driverId || driverId,
                            name: driver.name,
                            phone: driver.phone,
                            vehicleNumber: driver.vehicleNumber,
                            vehicleName: driver.vehicleName,
                            vehicleType: driver.vehicleType,
                            lat: parseFloat(driver.lat),
                            lng: parseFloat(driver.lng),
                            status: driver.status,
                            rating: parseFloat(driver.rating || '4.8'),
                            acceptanceRate: parseFloat(driver.acceptanceRate || '0.9'),
                            cancellationRate: parseFloat(driver.cancellationRate || '0.05'),
                            lastSeen,
                        });
                    }
                }
            }
        }
        if (availableDrivers.length === 0) {
            logger_1.logger.info({ vehicleType, tripId }, 'No active, eligible online drivers available');
            return [];
        }
        // Score candidates
        const weights = await this.getScoringWeights();
        const scoredDrivers = availableDrivers.map((d) => {
            const distance = (0, pricing_1.getDistanceKm)(pickupLat, pickupLng, d.lat, d.lng);
            let etaMinutes = distance * 2.0;
            if (etaMinutes < 1.0)
                etaMinutes = 1.0;
            const etaScore = 1.0 / (1.0 + etaMinutes);
            const ratingScore = d.rating / 5.0;
            const acceptanceScore = d.acceptanceRate;
            const cancellationScore = 1.0 - d.cancellationRate;
            const score = weights.distanceWeight * etaScore +
                weights.ratingWeight * ratingScore +
                weights.acceptanceWeight * acceptanceScore +
                weights.cancellationWeight * cancellationScore;
            return {
                id: d.driverId,
                lat: d.lat,
                lng: d.lng,
                score: Math.round(score * 1000) / 1000,
                distance: Math.round(distance * 100) / 100,
                eta: Math.round(etaMinutes * 10) / 10,
            };
        });
        scoredDrivers.sort((a, b) => b.score - a.score);
        return scoredDrivers;
    }
    /**
     * Dispatch a trip to candidate drivers sequentially.
     * Offers 1 driver at a time for `MATCH_DISPATCH_TIMEOUT_MS` (15s).
     */
    static async dispatchTrip(tripId, attempt = 1) {
        const maxAttempts = config_1.config.MATCH_MAX_ATTEMPTS;
        if (attempt > maxAttempts) {
            logger_1.logger.warn({ tripId, attempt, maxAttempts }, 'Trip dispatch reached max attempts');
            event_bus_1.eventBus.emit(domain_events_1.DomainEvent.DispatchExhausted, { tripId, totalAttempts: attempt - 1 });
            return false;
        }
        const trip = await prisma_1.prisma.trip.findUnique({
            where: { id: tripId },
            include: { rider: true },
        });
        if (!trip || trip.status !== 'REQUESTED') {
            logger_1.logger.info({ tripId, status: trip?.status }, 'Trip is no longer in REQUESTED status, skipping dispatch');
            return false;
        }
        const pickupLat = Number(trip.pickupLat);
        const pickupLng = Number(trip.pickupLng);
        const candidates = await this.findDrivers(pickupLat, pickupLng, trip.vehicleType, tripId);
        if (candidates.length === 0) {
            logger_1.logger.info({ tripId, attempt }, 'No candidate drivers found for trip');
            return false;
        }
        // Select candidate corresponding to attempt index (or best available)
        const candidateIndex = (attempt - 1) % candidates.length;
        const selectedDriver = candidates[candidateIndex];
        const timeoutMs = config_1.config.MATCH_DISPATCH_TIMEOUT_MS;
        const expiresAt = new Date(Date.now() + timeoutMs).toISOString();
        // 1. Create append-only DispatchAttempt record in Prisma
        const dispatchAttempt = await prisma_1.prisma.dispatchAttempt.create({
            data: {
                tripId,
                driverId: selectedDriver.id,
                attempt,
                result: 'PENDING',
            },
        });
        // 2. Save active offer in Redis
        const offerKey = `dispatch_offer:${tripId}`;
        await redis_1.redisClient.hset(offerKey, {
            driverId: selectedDriver.id,
            attempt: attempt.toString(),
            dispatchAttemptId: dispatchAttempt.id,
            offeredAt: new Date().toISOString(),
            expiresAt,
        });
        await redis_1.redisClient.pexpire(offerKey, timeoutMs + 2000);
        // 3. Notify Driver via WebSocket & FCM
        const { PubSubService } = await Promise.resolve().then(() => __importStar(require('../../notification/src/pubsub_service')));
        await PubSubService.publishToUser(selectedDriver.id, {
            type: 'incoming_dispatch',
            tripId: trip.id,
            attempt,
            expiresInSeconds: Math.floor(timeoutMs / 1000),
            riderName: trip.rider?.name || 'Rider',
            riderPhone: trip.rider?.phone || '',
            pickupAddress: trip.pickupAddress || '',
            dropoffAddress: trip.dropoffAddress || '',
            pickupLat: Number(trip.pickupLat),
            pickupLng: Number(trip.pickupLng),
            dropoffLat: Number(trip.dropoffLat),
            dropoffLng: Number(trip.dropoffLng),
            price: Number(trip.estimatedFare || 150),
            otp: trip.riderOtp || '1234',
        });
        const { FcmService } = await Promise.resolve().then(() => __importStar(require('../../notification/src/fcm_service')));
        FcmService.sendPushNotification(selectedDriver.id, '🚖 New Ride Request', `Pickup at ${trip.pickupAddress || 'Pickup Point'} (₹${trip.estimatedFare})`, { tripId, attempt: attempt.toString() }).catch((e) => logger_1.logger.error(e));
        // 4. Queue 15s BullMQ timeout job for auto-advancement
        const { tripTimeoutQueue } = await Promise.resolve().then(() => __importStar(require('../../../shared/queues')));
        await tripTimeoutQueue.add('dispatch-timeout', { tripId, driverId: selectedDriver.id, attempt, dispatchAttemptId: dispatchAttempt.id }, { delay: timeoutMs, jobId: `timeout_${tripId}_${attempt}` });
        // Emit domain event
        event_bus_1.eventBus.emit(domain_events_1.DomainEvent.DispatchCreated, {
            tripId,
            driverId: selectedDriver.id,
            attempt,
            expiresAt,
        });
        logger_1.logger.info({ tripId, driverId: selectedDriver.id, attempt, timeoutMs }, 'Successfully created dispatch offer to driver');
        return true;
    }
    static async updateDriverLocation(driverId, lat, lng, heading) {
        const pipeline = redis_1.redisClient.pipeline();
        pipeline.geoadd('drivers:geo', lng, lat, driverId);
        pipeline.hset(`driver:data:${driverId}`, {
            lat: lat.toString(),
            lng: lng.toString(),
            heading: heading ? heading.toString() : '0',
            lastSeen: Date.now().toString(),
        });
        await pipeline.exec();
    }
    static async setDriverAvailability(driverId, status) {
        await redis_1.redisClient.hset(`driver:data:${driverId}`, {
            status,
            lastSeen: Date.now().toString(),
        });
    }
    /**
     * Background polling loop fallback for pending requested trips.
     */
    static async dispatchPendingTrips() {
        try {
            const fiveMinsAgo = new Date(Date.now() - 5 * 60 * 1000);
            const pendingTrips = await prisma_1.prisma.trip.findMany({
                where: {
                    status: 'REQUESTED',
                    createdAt: { gte: fiveMinsAgo },
                },
            });
            for (const trip of pendingTrips) {
                const hasActiveOffer = await redis_1.redisClient.exists(`dispatch_offer:${trip.id}`);
                if (!hasActiveOffer) {
                    await this.dispatchTrip(trip.id, 1);
                }
            }
        }
        catch (err) {
            logger_1.logger.error({ err }, 'Error in dispatchPendingTrips');
        }
    }
}
exports.MatchingService = MatchingService;
