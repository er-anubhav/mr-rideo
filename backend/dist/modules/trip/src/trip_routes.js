"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.tripRoutes = tripRoutes;
const zod_1 = require("zod");
const trip_service_1 = require("./trip_service");
const pricing_1 = require("../../pricing");
const auth_1 = require("../../auth");
const logger_1 = require("../../../shared/logger");
const prisma_1 = require("../../../shared/prisma");
const errors_1 = require("../../../shared/errors");
const notification_1 = require("../../notification");
const redis_1 = require("../../../shared/redis");
const config_1 = require("../../../shared/config");
const estimateSchema = zod_1.z.object({
    pickupLat: zod_1.z.number(),
    pickupLng: zod_1.z.number(),
    dropoffLat: zod_1.z.number(),
    dropoffLng: zod_1.z.number(),
    cityId: zod_1.z.string().optional(),
});
const requestTripSchema = zod_1.z.object({
    pickupLat: zod_1.z.number(),
    pickupLng: zod_1.z.number(),
    pickupAddress: zod_1.z.string(),
    dropoffLat: zod_1.z.number(),
    dropoffLng: zod_1.z.number(),
    dropoffAddress: zod_1.z.string(),
    vehicleType: zod_1.z.enum(['bike', 'auto', 'cab', 'cab_xl']),
    cityId: zod_1.z.string().optional(),
});
async function tripRoutes(server) {
    // Public Endpoint: Fare Estimation
    server.post('/api/trips/estimate', async (request, reply) => {
        try {
            const parsed = estimateSchema.safeParse(request.body);
            if (!parsed.success) {
                return reply.code(400).send({ error: 'Invalid input fields' });
            }
            let { pickupLat, pickupLng, dropoffLat, dropoffLng, cityId } = parsed.data;
            if (!cityId) {
                cityId = config_1.config.DEFAULT_CITY_ID || 'CITY_DELHI';
            }
            // Estimate prices for all vehicle types
            const bikeEstimate = await pricing_1.PricingService.calculateFare(pickupLat, pickupLng, dropoffLat, dropoffLng, 'bike', cityId);
            const autoEstimate = await pricing_1.PricingService.calculateFare(pickupLat, pickupLng, dropoffLat, dropoffLng, 'auto', cityId);
            const cabEstimate = await pricing_1.PricingService.calculateFare(pickupLat, pickupLng, dropoffLat, dropoffLng, 'cab', cityId);
            const cabXlEstimate = await pricing_1.PricingService.calculateFare(pickupLat, pickupLng, dropoffLat, dropoffLng, 'cab_xl', cityId);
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
        }
        catch (err) {
            logger_1.logger.error(err, 'Error calculating fare estimates');
            return reply.code(500).send({ error: err.message });
        }
    });
    // Apply JWT verification middleware to protected endpoints below
    server.addHook('preHandler', auth_1.verifyJwtMiddleware);
    server.post('/api/trips/request', {
        config: {
            rateLimit: {
                max: 5,
                timeWindow: '1 minute',
            }
        }
    }, async (request, reply) => {
        try {
            const parsed = requestTripSchema.safeParse(request.body);
            if (!parsed.success) {
                return reply.code(400).send({ error: 'Invalid trip request fields' });
            }
            let { pickupLat, pickupLng, pickupAddress, dropoffLat, dropoffLng, dropoffAddress, vehicleType, cityId, } = parsed.data;
            if (!cityId) {
                cityId = config_1.config.DEFAULT_CITY_ID || 'CITY_DELHI';
            }
            const user = request.user;
            // Calculate final estimated fare
            const fare = await pricing_1.PricingService.calculateFare(pickupLat, pickupLng, dropoffLat, dropoffLng, vehicleType, cityId);
            const trip = await trip_service_1.TripService.createTrip({
                riderId: user.userId,
                pickupLat,
                pickupLng,
                pickupAddress,
                dropoffLat,
                dropoffLng,
                dropoffAddress,
                price: fare.estimatedFare,
                vehicleType,
                fixedOtp: request.body?.fixedOtp || request.body?.otp,
            });
            return reply.code(201).send({
                status: 'success',
                trip,
            });
        }
        catch (err) {
            logger_1.logger.error(err, 'Error requesting trip');
            return reply.code(500).send({ error: err.message });
        }
    });
    server.get('/api/user/active-trip', { preValidation: [auth_1.verifyJwtMiddleware] }, async (request, reply) => {
        try {
            const user = request.user;
            if (!user || !user.userId) {
                return reply.code(200).send({ status: 'success', trip: null });
            }
            const activeTrip = await prisma_1.prisma.trip.findFirst({
                where: {
                    riderId: user.userId,
                    status: { in: ['REQUESTED', 'ASSIGNED', 'ARRIVED', 'IN_PROGRESS'] },
                },
                orderBy: { createdAt: 'desc' },
            });
            if (!activeTrip) {
                return reply.code(200).send({ status: 'success', trip: null });
            }
            let driverData = null;
            let driverUser = null;
            let driverProfile = null;
            if (activeTrip.driverId) {
                driverData = await redis_1.redisClient.hgetall(`driver:data:${activeTrip.driverId}`);
                driverUser = await prisma_1.prisma.user.findUnique({ where: { id: activeTrip.driverId } });
                driverProfile = await prisma_1.prisma.driverProfile.findUnique({ where: { driverId: activeTrip.driverId } });
            }
            const riderUser = await prisma_1.prisma.user.findUnique({ where: { id: user.userId } });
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
        }
        catch (err) {
            logger_1.logger.error(err, 'Error fetching active trip for user');
            return reply.code(500).send({ error: err.message });
        }
    });
    server.get('/api/trips/:id', async (request, reply) => {
        try {
            const { id } = request.params;
            const trip = await prisma_1.prisma.trip.findUnique({ where: { id } });
            if (!trip) {
                throw new errors_1.NotFoundError(`Trip not found for ID: ${id}`);
            }
            return reply.code(200).send({
                status: 'success',
                trip,
            });
        }
        catch (err) {
            if (err.statusCode) {
                return reply.code(err.statusCode).send(err.toRFC7807(request.url));
            }
            return reply.code(500).send({ error: err.message });
        }
    });
    server.post('/api/trips/:id/cancel', async (request, reply) => {
        try {
            const user = request.user;
            const { id } = request.params;
            const body = request.body || {};
            const trip = await trip_service_1.TripService.cancelTrip(id, body.reason || 'Rider cancelled', user?.userId);
            if (trip.driverId) {
                notification_1.PubSubService.publishToUser(trip.driverId, {
                    type: 'trip_cancelled',
                    tripId: id,
                    reason: body.reason || 'Rider cancelled',
                }).catch(e => logger_1.logger.error(e, 'Failed to notify driver of cancellation'));
            }
            return reply.code(200).send({ status: 'success', trip });
        }
        catch (err) {
            if (err.statusCode)
                return reply.code(err.statusCode).send(err.toRFC7807(request.url));
            return reply.code(500).send({ error: err.message });
        }
    });
    // --- Driver Trip Interaction Endpoints ---
    const requireDriver = (request) => {
        const user = request.user;
        if (user.role !== 'DRIVER' && user.role !== 'ADMIN') {
            throw new Error('Only drivers or admins can perform this action');
        }
        return user;
    };
    server.post('/api/trips/:id/accept', async (request, reply) => {
        try {
            const driver = requireDriver(request);
            const { id } = request.params;
            const trip = await trip_service_1.TripService.acceptTrip(id, driver.userId);
            // Notify rider via WebSocket that their driver has been matched
            try {
                const driverData = await redis_1.redisClient.hgetall(`driver:data:${driver.userId}`);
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
                }
                else {
                    const mins = Math.max(1, Math.round((distKm / 25) * 60));
                    calculatedEta = `${mins} min${mins > 1 ? 's' : ''}`;
                }
                await notification_1.PubSubService.publishToUser(trip.riderId, {
                    type: 'driver_matched',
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
                logger_1.logger.info({ tripId: id, riderId: trip.riderId }, 'Sent driver_matched to rider');
            }
            catch (notifyErr) {
                logger_1.logger.error({ notifyErr }, 'Failed to notify rider of driver acceptance');
            }
            return reply.code(200).send({ status: 'success', trip });
        }
        catch (err) {
            if (err.statusCode)
                return reply.code(err.statusCode).send(err.toRFC7807(request.url));
            return reply.code(500).send({ error: err.message });
        }
    });
    server.post('/api/trips/:id/reject', async (request, reply) => {
        try {
            const driver = requireDriver(request);
            const { id } = request.params;
            await trip_service_1.TripService.rejectTrip(id, driver.userId);
            return reply.code(200).send({ status: 'success', message: 'Trip rejected and re-dispatch triggered' });
        }
        catch (err) {
            if (err.statusCode)
                return reply.code(err.statusCode).send(err.toRFC7807(request.url));
            return reply.code(500).send({ error: err.message });
        }
    });
    server.post('/api/trips/:id/arrive', async (request, reply) => {
        try {
            const driver = requireDriver(request);
            const { id } = request.params;
            const trip = await trip_service_1.TripService.driverArrived(id, driver.userId);
            // Notify rider: driver has arrived
            notification_1.PubSubService.publishToUser(trip.riderId, {
                type: 'driver_arrived',
            }).catch(e => logger_1.logger.error(e, 'Failed to notify rider of driver arrival'));
            return reply.code(200).send({ status: 'success', trip });
        }
        catch (err) {
            if (err.statusCode)
                return reply.code(err.statusCode).send(err.toRFC7807(request.url));
            return reply.code(500).send({ error: err.message });
        }
    });
    const startTripSchema = zod_1.z.object({
        otp: zod_1.z.string().length(4),
    });
    server.post('/api/trips/:id/start', async (request, reply) => {
        try {
            const driver = requireDriver(request);
            const { id } = request.params;
            const parsed = startTripSchema.safeParse(request.body);
            if (!parsed.success) {
                return reply.code(400).send({ error: 'Invalid OTP' });
            }
            const trip = await trip_service_1.TripService.startTrip(id, driver.userId, parsed.data.otp);
            // Notify rider: trip has started
            notification_1.PubSubService.publishToUser(trip.riderId, {
                type: 'ride_started',
            }).catch(e => logger_1.logger.error(e, 'Failed to notify rider of trip start'));
            return reply.code(200).send({ status: 'success', trip });
        }
        catch (err) {
            if (err.statusCode)
                return reply.code(err.statusCode).send(err.toRFC7807(request.url));
            return reply.code(500).send({ error: err.message });
        }
    });
    server.post('/api/trips/:id/complete', async (request, reply) => {
        try {
            const driver = requireDriver(request);
            const { id } = request.params;
            const trip = await trip_service_1.TripService.completeTrip(id, driver.userId);
            // Notify rider: trip completed
            notification_1.PubSubService.publishToUser(trip.riderId, {
                type: 'ride_completed',
                finalFare: trip.price,
            }).catch(e => logger_1.logger.error(e, 'Failed to notify rider of trip completion'));
            return reply.code(200).send({ status: 'success', trip });
        }
        catch (err) {
            if (err.statusCode)
                return reply.code(err.statusCode).send(err.toRFC7807(request.url));
            return reply.code(500).send({ error: err.message });
        }
    });
}
