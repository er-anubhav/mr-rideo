import { spawn } from 'child_process';
import path from 'path';
import { logger } from '../../../shared/logger';
import { DriverState, memoryStore } from '../../../state/memory_store';
import { getDistanceKm } from '../../pricing';
import { redisClient } from '../../../shared/redis';
import { prisma } from '../../../shared/prisma';
import { config } from '../../../shared/config';
import { DomainEvent } from '../../../shared/domain_events';
import { eventBus } from '../../../shared/event_bus';

export function normalizeVehicleType(rawType?: string): 'bike' | 'auto' | 'cab' | 'cab_xl' {
  if (!rawType) return 'cab';
  const str = rawType.toLowerCase();
  if (str.includes('bike') || str.includes('motorcycle') || str.includes('scooter') || str.includes('two')) return 'bike';
  if (str.includes('auto') || str.includes('rickshaw') || str.includes('3-wheel')) return 'auto';
  if (str.includes('xl') || str.includes('7-seater') || str.includes('suv') || str.includes('large')) return 'cab_xl';
  return 'cab';
}

export interface ScoredDriver {
  id: string;
  lat: number;
  lng: number;
  score: number;
  distance: number;
  eta: number;
}

export class MatchingService {
  /**
   * Configurable scoring weights (can be updated via Redis or config).
   */
  private static async getScoringWeights() {
    try {
      const redisWeights = await redisClient.hgetall('matching_config:weights');
      if (redisWeights && redisWeights.distance_weight) {
        return {
          distanceWeight: parseFloat(redisWeights.distance_weight),
          ratingWeight: parseFloat(redisWeights.rating_weight),
          acceptanceWeight: parseFloat(redisWeights.acceptance_weight),
          cancellationWeight: parseFloat(redisWeights.cancellation_weight),
        };
      }
    } catch (_) {}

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
  public static async findDrivers(
    pickupLat: number,
    pickupLng: number,
    vehicleType: string,
    tripId?: string
  ): Promise<ScoredDriver[]> {
    const radiusKm = 5;
    const targetNormalized = normalizeVehicleType(vehicleType);

    const nearbyDriverIds = await redisClient.georadius(
      'drivers:geo',
      pickupLng,
      pickupLat,
      radiusKm,
      'km'
    );

    if (nearbyDriverIds.length === 0) {
      logger.info(`No nearby drivers found for vehicleType: ${vehicleType}`);
      return [];
    }

    const availableDrivers: DriverState[] = [];
    const now = Date.now();

    const pipeline = redisClient.pipeline();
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
          const driver = dataResult[1] as unknown as Record<string, string>;
          const isOnCooldown = cooldownResult ? cooldownResult[1] === 1 : false;

          const lastSeen = parseInt(driver.lastSeen || '0', 10);
          const isGpsFresh = now - lastSeen <= 180000; // 3-min freshness window

          if (
            (driver.status === 'ONLINE' || driver.status === 'IDLE') &&
            normalizeVehicleType(driver.vehicleType) === targetNormalized &&
            isGpsFresh &&
            !isOnCooldown
          ) {
            availableDrivers.push({
              driverId: (driver.driverId as string) || (driverId as string),
              name: driver.name,
              phone: driver.phone,
              vehicleNumber: driver.vehicleNumber,
              vehicleName: driver.vehicleName,
              vehicleType: driver.vehicleType,
              lat: parseFloat(driver.lat),
              lng: parseFloat(driver.lng),
              status: driver.status as any,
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
      logger.info({ vehicleType, tripId }, 'No active, eligible online drivers available');
      return [];
    }

    // Score candidates
    const weights = await this.getScoringWeights();
    const scoredDrivers = availableDrivers.map((d) => {
      const distance = getDistanceKm(pickupLat, pickupLng, d.lat, d.lng);
      let etaMinutes = distance * 2.0;
      if (etaMinutes < 1.0) etaMinutes = 1.0;

      const etaScore = 1.0 / (1.0 + etaMinutes);
      const ratingScore = d.rating / 5.0;
      const acceptanceScore = d.acceptanceRate;
      const cancellationScore = 1.0 - d.cancellationRate;

      const score =
        weights.distanceWeight * etaScore +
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
  public static async dispatchTrip(tripId: string, attempt: number = 1): Promise<boolean> {
    const maxAttempts = config.MATCH_MAX_ATTEMPTS;

    if (attempt > maxAttempts) {
      logger.warn({ tripId, attempt, maxAttempts }, 'Trip dispatch reached max attempts');
      eventBus.emit(DomainEvent.DispatchExhausted, { tripId, totalAttempts: attempt - 1 });
      return false;
    }

    const trip = await prisma.trip.findUnique({
      where: { id: tripId },
      include: { rider: true },
    });

    if (!trip || trip.status !== 'REQUESTED') {
      logger.info({ tripId, status: trip?.status }, 'Trip is no longer in REQUESTED status, skipping dispatch');
      return false;
    }

    const pickupLat = Number(trip.pickupLat);
    const pickupLng = Number(trip.pickupLng);

    const candidates = await this.findDrivers(pickupLat, pickupLng, trip.vehicleType, tripId);
    if (candidates.length === 0) {
      logger.info({ tripId, attempt }, 'No candidate drivers found for trip');
      return false;
    }

    // Select candidate corresponding to attempt index (or best available)
    const candidateIndex = (attempt - 1) % candidates.length;
    const selectedDriver = candidates[candidateIndex];

    const timeoutMs = config.MATCH_DISPATCH_TIMEOUT_MS;
    const expiresAt = new Date(Date.now() + timeoutMs).toISOString();

    // 1. Create append-only DispatchAttempt record in Prisma
    const dispatchAttempt = await prisma.dispatchAttempt.create({
      data: {
        tripId,
        driverId: selectedDriver.id,
        attempt,
        result: 'PENDING',
      },
    });

    // 2. Save active offer in Redis
    const offerKey = `dispatch_offer:${tripId}`;
    await redisClient.hset(offerKey, {
      driverId: selectedDriver.id,
      attempt: attempt.toString(),
      dispatchAttemptId: dispatchAttempt.id,
      offeredAt: new Date().toISOString(),
      expiresAt,
    });
    await redisClient.pexpire(offerKey, timeoutMs + 2000);

    // 3. Notify Driver via WebSocket & FCM
    const { PubSubService } = await import('../../notification/src/pubsub_service');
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

    const { FcmService } = await import('../../notification/src/fcm_service');
    FcmService.sendPushNotification(
      selectedDriver.id,
      '🚖 New Ride Request',
      `Pickup at ${trip.pickupAddress || 'Pickup Point'} (₹${trip.estimatedFare})`,
      { tripId, attempt: attempt.toString() }
    ).catch((e: any) => logger.error(e));

    // 4. Queue 15s BullMQ timeout job for auto-advancement
    const { tripTimeoutQueue } = await import('../../../shared/queues');
    await tripTimeoutQueue.add(
      'dispatch-timeout',
      { tripId, driverId: selectedDriver.id, attempt, dispatchAttemptId: dispatchAttempt.id },
      { delay: timeoutMs, jobId: `timeout_${tripId}_${attempt}` }
    );

    // Emit domain event
    eventBus.emit(DomainEvent.DispatchCreated, {
      tripId,
      driverId: selectedDriver.id,
      attempt,
      expiresAt,
    });

    logger.info(
      { tripId, driverId: selectedDriver.id, attempt, timeoutMs },
      'Successfully created dispatch offer to driver',
    );
    return true;
  }

  public static async updateDriverLocation(
    driverId: string,
    lat: number,
    lng: number,
    heading?: number
  ): Promise<void> {
    const pipeline = redisClient.pipeline();
    pipeline.geoadd('drivers:geo', lng, lat, driverId);
    pipeline.hset(`driver:data:${driverId}`, {
      lat: lat.toString(),
      lng: lng.toString(),
      heading: heading ? heading.toString() : '0',
      lastSeen: Date.now().toString(),
    });
    
    await pipeline.exec();
  }

  public static async setDriverAvailability(
    driverId: string,
    status: DriverState['status']
  ): Promise<void> {
    await redisClient.hset(`driver:data:${driverId}`, {
      status,
      lastSeen: Date.now().toString(),
    });
  }

  /**
   * Background polling loop fallback for pending requested trips.
   */
  public static async dispatchPendingTrips(): Promise<void> {
    try {
      const fiveMinsAgo = new Date(Date.now() - 5 * 60 * 1000);
      const pendingTrips = await prisma.trip.findMany({
        where: {
          status: 'REQUESTED',
          createdAt: { gte: fiveMinsAgo },
        },
      });

      for (const trip of pendingTrips) {
        const hasActiveOffer = await redisClient.exists(`dispatch_offer:${trip.id}`);
        if (!hasActiveOffer) {
          await this.dispatchTrip(trip.id, 1);
        }
      }
    } catch (err) {
      logger.error({ err }, 'Error in dispatchPendingTrips');
    }
  }
}
