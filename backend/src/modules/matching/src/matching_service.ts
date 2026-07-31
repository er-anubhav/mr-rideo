import { spawn } from 'child_process';
import path from 'path';
import { logger } from '../../../shared/logger';
import { DriverState, memoryStore } from '../../../state/memory_store';
import { getDistanceKm } from '../../pricing';
import { redisClient } from '../../../shared/redis';
import { prisma } from '../../../shared/prisma';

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
   * Spawns Go matching-engine binary or performs local TS fallback scoring
   */
  public static async findDrivers(
    pickupLat: number,
    pickupLng: number,
    vehicleType: string
  ): Promise<ScoredDriver[]> {
    // 1. Gather all online/idle drivers of the matching vehicle type from Redis within 5km
    const radiusKm = 5;
    const targetNormalized = normalizeVehicleType(vehicleType);
    
    // Format: georadius drivers:geo <lng> <lat> 5 km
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
    
    // Pipelining to fetch all driver metadata efficiently
    const pipeline = redisClient.pipeline();
    nearbyDriverIds.forEach(driverId => {
      pipeline.hgetall(`driver:data:${driverId}`);
    });
    
    const results = await pipeline.exec();
    if (results) {
      for (const [err, data] of results) {
        if (!err && data && Object.keys(data as any).length > 0) {
          const driver = data as unknown as Record<string, string>;
          // Reconstruct types from Redis string representations
          if (
            (driver.status === 'ONLINE' || driver.status === 'IDLE') &&
            normalizeVehicleType(driver.vehicleType) === targetNormalized
          ) {
            availableDrivers.push({
              driverId: driver.driverId,
              name: driver.name,
              phone: driver.phone,
              vehicleNumber: driver.vehicleNumber,
              vehicleName: driver.vehicleName,
              vehicleType: driver.vehicleType,
              lat: parseFloat(driver.lat),
              lng: parseFloat(driver.lng),
              status: driver.status as any,
              rating: parseFloat(driver.rating),
              acceptanceRate: parseFloat(driver.acceptanceRate),
              cancellationRate: parseFloat(driver.cancellationRate),
              lastSeen: parseInt(driver.lastSeen, 10),
            });
          }
        }
      }
    }

    if (availableDrivers.length === 0) {
      logger.info(`No active online drivers available for vehicleType: ${vehicleType}`);
      return [];
    }

    // 2. Try running through the Go core binary via Stdin IPC
    const goBinaryPath = path.join(__dirname, '../../../../matching-engine/matching-engine');
    
    try {
      const matchResults = await this.queryGoEngine(goBinaryPath, pickupLat, pickupLng, availableDrivers);
      logger.info({ resultsCount: matchResults.length }, 'Successfully matched drivers using Go binary');
      return matchResults;
    } catch (err) {
      logger.warn('Go matching engine unavailable, falling back to TypeScript matching core logic');
      // 3. Fallback: Pure TypeScript implementation of the exact same algorithm
      const fallbackResults = availableDrivers.map((d) => {
        const distance = getDistanceKm(pickupLat, pickupLng, d.lat, d.lng);
        let etaMinutes = distance * 2.0;
        if (etaMinutes < 1.0) etaMinutes = 1.0;

        const etaScore = 1.0 / (1.0 + etaMinutes);
        const ratingScore = d.rating / 5.0;
        const acceptanceScore = d.acceptanceRate;
        const cancellationScore = 1.0 - d.cancellationRate;

        // PRD Driver Scoring: score = (0.40 * eta) + (0.25 * rating) + (0.20 * accept) + (0.15 * cancel)
        const score =
          0.4 * etaScore +
          0.25 * ratingScore +
          0.2 * acceptanceScore +
          0.15 * cancellationScore;

        return {
          id: d.driverId,
          lat: d.lat,
          lng: d.lng,
          score: Math.round(score * 1000) / 1000,
          distance: Math.round(distance * 100) / 100,
          eta: Math.round(etaMinutes * 10) / 10,
        };
      });

      // Sort descending by score
      fallbackResults.sort((a, b) => b.score - a.score);

      // Return top 3
      return fallbackResults.slice(0, 3);
    }
  }

  private static queryGoEngine(
    binaryPath: string,
    pickupLat: number,
    pickupLng: number,
    drivers: DriverState[]
  ): Promise<ScoredDriver[]> {
    return new Promise((resolve, reject) => {
      const child = spawn(binaryPath);

      let stdoutData = '';
      let stderrData = '';

      child.stdout.on('data', (data) => {
        stdoutData += data.toString();
      });

      child.stderr.on('data', (data) => {
        stderrData += data.toString();
      });

      child.on('close', (code) => {
        if (code !== 0) {
          reject(new Error(`Go binary exited with code ${code}. Stderr: ${stderrData}`));
          return;
        }

        try {
          const parsed = JSON.parse(stdoutData.trim());
          if (parsed.status === 'error') {
            reject(new Error(parsed.error));
            return;
          }
          resolve(parsed.results || []);
        } catch (e) {
          reject(new Error(`Failed to parse Go binary output: ${stdoutData}. Error: ${e}`));
        }
      });

      child.on('error', (err) => {
        reject(err);
      });

      // Write payload input line to stdin
      const payload = {
        action: 'score_drivers',
        pickupLat,
        pickupLng,
        drivers: drivers.map((d) => ({
          id: d.driverId,
          lat: d.lat,
          lng: d.lng,
          rating: d.rating,
          acceptanceRate: d.acceptanceRate,
          cancellationRate: d.cancellationRate,
          vehicleType: d.vehicleType,
        })),
      };

      child.stdin.write(JSON.stringify(payload) + '\n');
      child.stdin.end();
    });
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
    logger.debug({ driverId, lat, lng, heading }, 'Driver location updated in Redis');
  }

  public static async setDriverAvailability(
    driverId: string,
    status: DriverState['status']
  ): Promise<void> {
    await redisClient.hset(`driver:data:${driverId}`, {
      status,
      lastSeen: Date.now().toString(),
    });
    logger.info({ driverId, status }, 'Driver availability status updated in Redis');
  }

  public static async dispatchPendingTrips(): Promise<void> {
    try {
      const fiveMinsAgo = new Date(Date.now() - 5 * 60 * 1000);
      const pendingTrips = await prisma.trip.findMany({
        where: {
          status: 'REQUESTED',
          createdAt: { gte: fiveMinsAgo },
        },
        include: { rider: true },
      });

      for (const trip of pendingTrips) {
        const pickupLat = Number(trip.pickupLat);
        const pickupLng = Number(trip.pickupLng);
        const matchedDrivers = await this.findDrivers(pickupLat, pickupLng, trip.vehicleType);
        if (matchedDrivers.length > 0) {
          const bestDriver = matchedDrivers[0];

          const { PubSubService } = await import('../../notification/src/pubsub_service');
          await PubSubService.publishToUser(bestDriver.id, {
            type: 'incoming_dispatch',
            tripId: trip.id,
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

          // FCM Push
          const { FcmService } = await import('../../notification/src/fcm_service');
          FcmService.sendPushNotification(
            bestDriver.id,
            'New Ride Request',
            `Pickup at ${trip.pickupAddress} for ₹${trip.estimatedFare}`,
            { tripId: trip.id }
          ).catch((e: any) => logger.error(e));

          // Also notify rider if rider socket is connected
          const riderSocket = memoryStore.getSocket(trip.riderId);
          if (riderSocket && riderSocket.readyState === 1) {
            riderSocket.send(JSON.stringify({
              type: 'drivers_notified',
              count: matchedDrivers.length,
            }));
          }

          logger.info({ driverId: bestDriver.id, tripId: trip.id }, 'Dispatched pending trip to online driver');
        }
      }
    } catch (err) {
      logger.error({ err }, 'Error in dispatchPendingTrips');
    }
  }
}
