import { FastifyRequest } from 'fastify';
import { logger } from '../../../shared/logger';
import { memoryStore } from '../../../state/memory_store';
import { TripService } from '../../trip';
import { MatchingService, normalizeVehicleType } from '../../matching';
import { getDistanceKm } from '../../pricing';
import { prisma } from '../../../shared/prisma';
import { redisClient } from '../../../shared/redis';
import { PubSubService } from './pubsub_service';

export const activeRiderSubscriptions = new Map<string, { socket: any, lat: number, lng: number }>();

function broadcastNearbyDriversToRiders() {
  for (const [riderId, sub] of activeRiderSubscriptions.entries()) {
    if (sub.socket.readyState === 1) {
      sendNearbyDrivers(riderId, sub.lat, sub.lng, sub.socket);
    } else {
      activeRiderSubscriptions.delete(riderId);
    }
  }
}

async function sendNearbyDrivers(riderId: string, riderLat: number, riderLng: number, socket: any) {
  try {
    const nearbyDriverIds = await redisClient.georadius(
      'drivers:geo',
      riderLng,
      riderLat,
      3.0,
      'km'
    );

    if (nearbyDriverIds.length === 0) return;

    const nearby: any[] = [];
    const pipeline = redisClient.pipeline();
    nearbyDriverIds.forEach(id => {
      pipeline.hgetall(`driver:data:${id}`);
    });
    
    const results = await pipeline.exec();
    if (results) {
      for (const [err, data] of results) {
        if (!err && data && Object.keys(data).length > 0) {
          const driver = data as Record<string, string>;
          if (driver.status === 'ONLINE' || driver.status === 'IDLE') {
            nearby.push({
              id: driver.driverId,
              name: driver.name,
              lat: parseFloat(driver.lat),
              lng: parseFloat(driver.lng),
              vehicleType: driver.vehicleType,
              heading: parseFloat(driver.heading || '0'),
            });
          }
        }
      }
    }

    socket.send(JSON.stringify({
      type: 'nearby_drivers',
      drivers: nearby
    }));
  } catch (e) {
    logger.error({ e, riderId }, 'Failed to send nearby drivers to rider socket');
  }
}

export async function handleWebSocketConnection(connection: any, request: FastifyRequest) {
  logger.info({ 
    connectionType: typeof connection,
    hasSocket: !!(connection && connection.socket),
    keys: connection ? Object.keys(connection) : [],
    requestType: typeof request
  }, 'handleWebSocketConnection arguments check');

  const socket = connection?.socket || connection;
  const socketId = `socket-${Math.random().toString(36).substr(2, 9)}`;
  const user = (request as any).user;
  
  if (!user) {
    logger.error('No authenticated user found for WebSocket connection');
    socket.close(1008, 'Unauthorized');
    return;
  }

  let registeredId: string = user.userId;
  let registeredRole: 'RIDER' | 'DRIVER' | null = user.role;

  // Store socket in memoryStore immediately upon connection
  memoryStore.setSocket(registeredId, socket);

  logger.info({ socketId, userId: registeredId, role: registeredRole }, 'New WebSocket connection established');

  socket.on('message', async (rawMessage: any) => {
    try {
      const message = JSON.parse(rawMessage.toString());
      logger.info({ socketId, message }, 'Received WebSocket message');

      const { type } = message;

      if (type === 'register_driver') {
        if (registeredRole !== 'DRIVER') {
           socket.send(JSON.stringify({ error: 'Unauthorized role' }));
           return;
        }
        
        // Fetch actual user & profile from DB
        const dbUser = await prisma.user.findUnique({
          where: { id: registeredId },
          include: { driverProfile: true },
        }).catch(() => null);

        const driverName = message.driverName || dbUser?.name || 'Driver Partner';
        const driverPhone = message.driverPhone || dbUser?.phone || '';
        const licencePlate = message.vehicleNumber || dbUser?.driverProfile?.licencePlate || '';
        const vMake = dbUser?.driverProfile?.vehicleMake || '';
        const vModel = dbUser?.driverProfile?.vehicleModel || '';
        const vehicleName = message.vehicleName || (vMake ? `${vMake} ${vModel}`.trim() : 'Vehicle');
        const vehicleType = normalizeVehicleType(dbUser?.driverProfile?.vehicleType || message.vehicleType || 'cab');

        const lat = message.driverLat || 26.8467;
        const lng = message.driverLng || 80.9462;

        const pipeline = redisClient.pipeline();
        pipeline.geoadd('drivers:geo', lng, lat, registeredId);
        pipeline.hset(`driver:data:${registeredId}`, {
          driverId: registeredId,
          name: driverName,
          phone: driverPhone,
          vehicleNumber: licencePlate,
          vehicleName: vehicleName,
          vehicleType: vehicleType,
          lat: lat.toString(),
          lng: lng.toString(),
          status: 'ONLINE',
          rating: '5.0',
          acceptanceRate: '0.95',
          cancellationRate: '0.00',
          lastSeen: Date.now().toString(),
        });
        await pipeline.exec();

        memoryStore.setSocket(registeredId, socket);
        logger.info({ driverId: registeredId, vehicleType }, 'Driver registered successfully in Redis');
        
        socket.send(JSON.stringify({ type: 'registered', status: 'success', driverId: registeredId }));
        
        // Immediately trigger pending trip dispatch in case a rider is waiting!
        MatchingService.dispatchPendingTrips().catch((err) => logger.error({ err }, 'Error dispatching pending trips on driver register'));
        return;
      }

      if (type === 'request_ride') {
        if (registeredRole !== 'RIDER') {
           socket.send(JSON.stringify({ error: 'Unauthorized role' }));
           return;
        }
        memoryStore.setSocket(registeredId, socket);

        const { pickupLat, pickupLng, destLat, destLng, vehicleName, price } = message;
        
        const targetType = normalizeVehicleType(vehicleName || message.vehicleType);

        logger.info({ riderId: registeredId, targetType }, 'Rider requesting a ride');

        // Cancel any prior pending REQUESTED trips for this rider so ghost trips don't linger
        await prisma.trip.updateMany({
          where: { riderId: registeredId, status: 'REQUESTED' },
          data: { status: 'CANCELLED', cancellationReason: 'Superceded by new ride request' },
        }).catch((err) => logger.warn({ err }, 'Error superceding prior pending trips'));

        // Create the trip in status REQUESTED
        const trip = await TripService.createTrip({
          riderId: registeredId,
          pickupLat,
          pickupLng,
          pickupAddress: message.pickupAddress || 'Hazratganj, Lucknow',
          dropoffLat: destLat,
          dropoffLng: destLng,
          dropoffAddress: message.dropoffAddress || 'Lucknow Airport (LKO)',
          price: price || 150.0,
          vehicleType: targetType,
          fixedOtp: message.fixedOtp || message.otp,
        });

        // Query matching engine for available drivers
        const matchedDrivers = await MatchingService.findDrivers(pickupLat, pickupLng, targetType);
        const nearbyCount = matchedDrivers.length;

        // Immediately tell rider how many drivers are being notified
        socket.send(JSON.stringify({
          type: 'drivers_notified',
          count: nearbyCount,
        }));

        if (nearbyCount > 0) {
          const bestDriver = matchedDrivers[0];

          // Use Pub/Sub to send dispatch request to driver across instances
          await PubSubService.publishToUser(bestDriver.id, {
            type: 'incoming_dispatch',
            tripId: trip.id,
            riderName: trip.riderName,
            riderPhone: trip.riderPhone,
            pickupAddress: trip.pickupAddress,
            dropoffAddress: trip.dropoffAddress,
            pickupLat: trip.pickupLat,
            pickupLng: trip.pickupLng,
            dropoffLat: trip.dropoffLat,
            dropoffLng: trip.dropoffLng,
            price: trip.price,
            otp: trip.otp,
          });

          // FCM Push
          const { FcmService } = await import('./fcm_service');
          FcmService.sendPushNotification(
            bestDriver.id,
            'New Ride Request',
            `Pickup at ${trip.pickupAddress} for ₹${trip.price}`,
            { tripId: trip.id }
          ).catch(e => logger.error(e));

          logger.info({ driverId: bestDriver.id, tripId: trip.id }, 'Dispatched trip to online driver via Redis PubSub and FCM');
        } else {
          logger.warn('No active drivers connected immediately. Trip stored as REQUESTED for background matching.');
        }
        return;
      }

      if (type === 'cancel_ride') {
        const { tripId, reason } = message;
        if (tripId) {
          await TripService.cancelTrip(tripId, reason || 'Rider cancelled', registeredId).catch(() => {});
        } else {
          // Cancel any active REQUESTED trip for this rider
          const activeTrip = await prisma.trip.findFirst({
            where: { riderId: registeredId, status: 'REQUESTED' },
          });
          if (activeTrip) {
            await TripService.cancelTrip(activeTrip.id, reason || 'Rider cancelled', registeredId).catch(() => {});
          }
        }
        socket.send(JSON.stringify({ type: 'ride_cancelled', status: 'success' }));
        return;
      }

      if (type === 'subscribe_nearby') {
        if (registeredRole !== 'RIDER') {
           socket.send(JSON.stringify({ error: 'Unauthorized role' }));
           return;
        }
        memoryStore.setSocket(registeredId, socket);
        
        const { latitude, longitude } = message;
        activeRiderSubscriptions.set(registeredId, { socket, lat: latitude, lng: longitude });
        sendNearbyDrivers(registeredId, latitude, longitude, socket);
        return;
      }

      if (type === 'PING' || type === 'ping') {
        if (registeredRole === 'DRIVER' && registeredId) {
          await redisClient.hset(`driver:data:${registeredId}`, 'lastSeen', Date.now().toString()).catch(() => {});
        }
        socket.send(JSON.stringify({ type: 'PONG' }));
        return;
      }

      if (type === 'driver_location_update' || type === 'LOCATION_UPDATE' || type === 'location_update') {
        const latitude = message.latitude ?? message.lat;
        const longitude = message.longitude ?? message.lng;
        const heading = message.heading;
        if (registeredId !== '' && latitude !== undefined && longitude !== undefined) {
          await MatchingService.updateDriverLocation(registeredId, Number(latitude), Number(longitude), heading !== undefined ? Number(heading) : undefined);
          
          // Broadcast to all subscribed riders since a driver location has changed!
          broadcastNearbyDriversToRiders();

          // Check if any riders are waiting for a ride in this area!
          MatchingService.dispatchPendingTrips().catch((err) => logger.error({ err }, 'Error dispatching pending trips on driver location update'));

          // Find active trip to notify rider of ETA updates
          const activeTrip = await prisma.trip.findFirst({
            where: {
              driverId: registeredId,
              status: { in: ['ASSIGNED', 'ARRIVED', 'IN_PROGRESS'] },
            },
          });

          if (activeTrip) {
            // Use Pub/Sub to send location update to rider across instances
            await PubSubService.publishToUser(activeTrip.riderId, {
              type: 'location_update',
              lat: Number(latitude),
              lng: Number(longitude),
              eta: activeTrip.status === 'IN_PROGRESS' ? '8 mins' : '2 mins',
            });
          }
        }
        return;
      }
    } catch (e) {
      logger.error({ e, rawMessage: rawMessage.toString() }, 'Failed to parse WebSocket message');
    }
  });

  socket.on('error', (err: any) => {
    logger.error({ socketId, err }, 'WebSocket error encountered');
  });

  return new Promise<void>((resolve) => {
    socket.on('close', () => {
      logger.info({ socketId, registeredId, registeredRole }, 'WebSocket connection closed');
      if (registeredId !== '') {
        memoryStore.removeSocket(registeredId);
        activeRiderSubscriptions.delete(registeredId);
        if (registeredRole === 'DRIVER') {
          MatchingService.setDriverAvailability(registeredId, 'OFFLINE');
          redisClient.zrem('drivers:geo', registeredId).catch(() => {});
        }
      }
      resolve();
    });
  });
}
