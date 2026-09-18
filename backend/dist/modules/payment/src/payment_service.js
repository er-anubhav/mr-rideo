"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PaymentService = exports.CashPaymentProvider = void 0;
const prisma_1 = require("../../../shared/prisma");
const logger_1 = require("../../../shared/logger");
const event_bus_1 = require("../../../shared/event_bus");
const razorpay_client_1 = require("./razorpay_client");
const pubsub_service_1 = require("../../notification/src/pubsub_service");
const fcm_service_1 = require("../../notification/src/fcm_service");
class CashPaymentProvider {
    static instance = new CashPaymentProvider();
    constructor() { }
    async createPayment(tripId, amount, paymentType = 'CASH', riderId) {
        const now = new Date();
        const isValidUuid = riderId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(riderId);
        const payment = await prisma_1.prisma.payment.upsert({
            where: { tripId },
            create: {
                tripId,
                riderId: isValidUuid ? riderId : '00000000-0000-0000-0000-000000000000',
                amount,
                method: paymentType,
                status: 'PENDING',
                createdAt: now,
                updatedAt: now,
            },
            update: {
                amount,
                method: paymentType,
                updatedAt: now,
            },
        });
        event_bus_1.eventBus.emit('payment.created', { paymentId: payment.id, tripId, amount, paymentMethod: paymentType });
        return payment.id;
    }
    async completePayment(paymentId) {
        const payment = await prisma_1.prisma.payment.findUnique({ where: { id: paymentId } });
        if (!payment) {
            throw new Error(`Payment not found: ${paymentId}`);
        }
        if (payment.status === 'COMPLETED') {
            return;
        }
        const now = new Date();
        await prisma_1.prisma.payment.update({
            where: { id: paymentId },
            data: {
                status: 'COMPLETED',
                collectedBy: 'DRIVER',
                collectedAt: now,
                settledAt: now,
                updatedAt: now,
            },
        });
        event_bus_1.eventBus.emit('payment.completed', { paymentId, tripId: payment.tripId, amount: Number(payment.amount), method: payment.method });
    }
    async cancelPayment(paymentId) {
        const payment = await prisma_1.prisma.payment.findUnique({ where: { id: paymentId } });
        if (!payment) {
            throw new Error(`Payment not found: ${paymentId}`);
        }
        if (payment.status === 'COMPLETED') {
            throw new Error(`Cannot cancel completed payment: ${paymentId}`);
        }
        const now = new Date();
        await prisma_1.prisma.payment.update({
            where: { id: paymentId },
            data: {
                status: 'CANCELLED',
                updatedAt: now,
            },
        });
        event_bus_1.eventBus.emit('payment.cancelled', { paymentId, tripId: payment.tripId });
    }
    async getPayment(paymentId) {
        const payment = await prisma_1.prisma.payment.findUnique({ where: { id: paymentId } });
        return payment;
    }
}
exports.CashPaymentProvider = CashPaymentProvider;
class PaymentService {
    /**
     * Generates or retrieves a dynamic Razorpay single-use UPI QR code for an ended trip.
     */
    static async generateTripPaymentQr(tripId, driverId) {
        const trip = await prisma_1.prisma.trip.findUnique({
            where: { id: tripId },
            include: { rider: true, driver: true },
        });
        if (!trip) {
            throw new Error(`Trip with ID ${tripId} not found`);
        }
        const fare = Number(trip.finalFare || trip.estimatedFare || 50);
        const riderId = trip.riderId;
        const assignedDriverId = driverId || trip.driverId || 'unknown';
        // Check existing payment record
        const existingPayment = await prisma_1.prisma.payment.findUnique({
            where: { tripId },
        });
        if (existingPayment && existingPayment.status === 'COMPLETED') {
            return {
                qrId: existingPayment.gatewayOrderId || 'paid',
                qrImageUrl: '',
                qrDataUrl: '',
                upiPayload: '',
                amount: Number(existingPayment.amount),
                currency: 'INR',
                status: 'completed',
            };
        }
        // Generate dynamic QR from Razorpay Client
        const qrResult = await razorpay_client_1.razorpayClient.createDynamicTripQr({
            tripId,
            amount: fare,
            riderId,
            driverId: assignedDriverId,
        });
        // Upsert payment record with gatewayOrderId
        await prisma_1.prisma.payment.upsert({
            where: { tripId },
            create: {
                tripId,
                riderId,
                amount: fare,
                currency: 'INR',
                method: 'UPI',
                status: 'PENDING',
                gateway: 'RAZORPAY',
                gatewayOrderId: qrResult.qrId,
                createdAt: new Date(),
                updatedAt: new Date(),
            },
            update: {
                amount: fare,
                method: 'UPI',
                gateway: 'RAZORPAY',
                gatewayOrderId: qrResult.qrId,
                updatedAt: new Date(),
            },
        });
        logger_1.logger.info({ tripId, qrId: qrResult.qrId, amount: fare }, 'Dynamic Razorpay UPI QR generated for trip');
        return qrResult;
    }
    /**
     * Idempotently settles payment after online capture (webhook or verified polling).
     */
    static async settleOnlinePayment(params) {
        const { tripId, gatewayOrderId, gatewayPaymentId, amount, method = 'UPI' } = params;
        const payment = await prisma_1.prisma.payment.findFirst({
            where: {
                OR: [
                    ...(tripId ? [{ tripId }] : []),
                    ...(gatewayOrderId ? [{ gatewayOrderId }] : []),
                ],
            },
            include: { trip: true },
        });
        if (!payment) {
            throw new Error(`No payment record found for tripId: ${tripId} or orderId: ${gatewayOrderId}`);
        }
        // Idempotent return if already completed
        if (payment.status === 'COMPLETED') {
            logger_1.logger.info({ paymentId: payment.id, tripId: payment.tripId }, 'Payment already COMPLETED. Idempotent skip.');
            return { status: 'COMPLETED', tripId: payment.tripId, amount: Number(payment.amount) };
        }
        const settledFare = amount ? amount : Number(payment.amount);
        const now = new Date();
        const netPayout = Math.round(settledFare * 0.82 * 100) / 100; // 82% to driver
        // Transaction to update payment and driver wallet atomically
        await prisma_1.prisma.$transaction(async (tx) => {
            await tx.payment.update({
                where: { id: payment.id },
                data: {
                    status: 'COMPLETED',
                    gatewayPaymentId,
                    method: method.toUpperCase(),
                    collectedBy: 'RAZORPAY',
                    collectedAt: now,
                    settledAt: now,
                    updatedAt: now,
                },
            });
            if (payment.trip.driverId) {
                // Upsert driver wallet
                const wallet = await tx.wallet.upsert({
                    where: { userId: payment.trip.driverId },
                    create: {
                        userId: payment.trip.driverId,
                        balance: netPayout,
                        updatedAt: now,
                    },
                    update: {
                        balance: { increment: netPayout },
                        updatedAt: now,
                    },
                });
                // Insert wallet credit transaction
                await tx.walletTransaction.create({
                    data: {
                        walletId: wallet.id,
                        type: 'CREDIT',
                        amount: netPayout,
                        balanceAfter: wallet.balance,
                        description: `Trip Earnings (82%) for ${payment.tripId.substring(0, 8)}`,
                        referenceId: payment.id,
                        createdAt: now,
                    },
                });
            }
            // Outbox Event for ledger / receipt
            await tx.outboxEvent.create({
                data: {
                    eventType: 'PaymentCompleted',
                    eventVersion: 'v1',
                    rideId: payment.tripId,
                    userId: payment.riderId,
                    payload: {
                        paymentId: payment.id,
                        tripId: payment.tripId,
                        amount: settledFare,
                        netPayout,
                        method: method.toUpperCase(),
                        gateway: 'RAZORPAY',
                        gatewayPaymentId,
                    },
                },
            });
        });
        event_bus_1.eventBus.emit('payment.completed', {
            paymentId: payment.id,
            tripId: payment.tripId,
            amount: settledFare,
            method: method.toUpperCase(),
        });
        // Real-time notification to driver and rider via PubSub & WebSocket
        if (payment.trip.driverId) {
            await pubsub_service_1.PubSubService.publishToUser(payment.trip.driverId, {
                type: 'payment_received',
                tripId: payment.tripId,
                amount: settledFare,
                method: method.toUpperCase(),
                status: 'COMPLETED',
                payout: netPayout,
            });
            fcm_service_1.FcmService.sendPushNotification(payment.trip.driverId, 'Payment Received!', `₹${settledFare.toFixed(2)} received via UPI for your completed ride.`, { tripId: payment.tripId, amount: settledFare.toString() }).catch((e) => logger_1.logger.error({ e }, 'Failed to send driver payment push notification'));
        }
        await pubsub_service_1.PubSubService.publishToUser(payment.riderId, {
            type: 'payment_received',
            tripId: payment.tripId,
            amount: settledFare,
            method: method.toUpperCase(),
            status: 'COMPLETED',
        });
        logger_1.logger.info({ tripId: payment.tripId, paymentId: payment.id, amount: settledFare }, 'Trip payment settled successfully');
        return { status: 'COMPLETED', tripId: payment.tripId, amount: settledFare };
    }
    /**
     * Settle as Cash payment when driver collects physical cash notes from rider.
     */
    static async settleCashPayment(tripId, driverId) {
        const trip = await prisma_1.prisma.trip.findUnique({
            where: { id: tripId },
        });
        if (!trip) {
            throw new Error(`Trip ${tripId} not found`);
        }
        const fare = Number(trip.finalFare || trip.estimatedFare || 50);
        const platformCommission = Math.round(fare * 0.18 * 100) / 100; // 18% platform fee
        const now = new Date();
        const payment = await prisma_1.prisma.payment.upsert({
            where: { tripId },
            create: {
                tripId,
                riderId: trip.riderId,
                amount: fare,
                currency: 'INR',
                method: 'CASH',
                status: 'COMPLETED',
                collectedBy: 'DRIVER',
                collectedAt: now,
                settledAt: now,
                createdAt: now,
                updatedAt: now,
            },
            update: {
                method: 'CASH',
                status: 'COMPLETED',
                collectedBy: 'DRIVER',
                collectedAt: now,
                settledAt: now,
                updatedAt: now,
            },
        });
        // Debit commission from driver wallet
        await prisma_1.prisma.$transaction(async (tx) => {
            const wallet = await tx.wallet.upsert({
                where: { userId: driverId },
                create: {
                    userId: driverId,
                    balance: -platformCommission,
                    updatedAt: now,
                },
                update: {
                    balance: { decrement: platformCommission },
                    updatedAt: now,
                },
            });
            await tx.walletTransaction.create({
                data: {
                    walletId: wallet.id,
                    type: 'DEBIT',
                    amount: platformCommission,
                    balanceAfter: wallet.balance,
                    description: `Platform Commission (18%) for Cash Trip ${tripId.substring(0, 8)}`,
                    referenceId: payment.id,
                    createdAt: now,
                },
            });
        });
        event_bus_1.eventBus.emit('payment.completed', {
            paymentId: payment.id,
            tripId,
            amount: fare,
            method: 'CASH',
        });
        // Real-time broadcast
        await pubsub_service_1.PubSubService.publishToUser(driverId, {
            type: 'payment_received',
            tripId,
            amount: fare,
            method: 'CASH',
            status: 'COMPLETED',
        });
        await pubsub_service_1.PubSubService.publishToUser(trip.riderId, {
            type: 'payment_received',
            tripId,
            amount: fare,
            method: 'CASH',
            status: 'COMPLETED',
        });
        logger_1.logger.info({ tripId, fare, commission: platformCommission }, 'Cash payment settled by driver');
        return { status: 'COMPLETED', tripId, amount: fare };
    }
    /**
     * Check current payment status for trip (called by driver app polling).
     */
    static async checkTripPaymentStatus(tripId) {
        const payment = await prisma_1.prisma.payment.findUnique({
            where: { tripId },
        });
        if (!payment) {
            return { status: 'UNPAID' };
        }
        if (payment.status === 'COMPLETED') {
            return {
                status: 'COMPLETED',
                method: payment.method,
                amount: Number(payment.amount),
                paymentId: payment.id,
            };
        }
        // If pending and has gatewayOrderId, check with Razorpay directly
        if (payment.gatewayOrderId && razorpay_client_1.razorpayClient.isConfigured()) {
            try {
                const qrStatus = await razorpay_client_1.razorpayClient.fetchQrStatus(payment.gatewayOrderId);
                if (qrStatus && (qrStatus.status === 'closed' || qrStatus.payments_amount_received > 0)) {
                    return await PaymentService.settleOnlinePayment({
                        tripId,
                        gatewayOrderId: payment.gatewayOrderId,
                        gatewayPaymentId: qrStatus.payment_id || `pay_${payment.gatewayOrderId}`,
                        amount: Number(payment.amount),
                        method: 'UPI',
                    });
                }
            }
            catch (err) {
                logger_1.logger.debug({ err, tripId }, 'Active check to Razorpay returned without status change');
            }
        }
        return {
            status: payment.status,
            method: payment.method,
            amount: Number(payment.amount),
            paymentId: payment.id,
        };
    }
    /**
     * Development / Test simulation of user completing payment via Razorpay.
     */
    static async simulateTestPayment(tripId) {
        const payment = await prisma_1.prisma.payment.findUnique({
            where: { tripId },
        });
        const amount = payment ? Number(payment.amount) : 120.0;
        return await PaymentService.settleOnlinePayment({
            tripId,
            gatewayOrderId: payment?.gatewayOrderId || `qr_test_${tripId.substring(0, 8)}`,
            gatewayPaymentId: `pay_test_${Date.now()}`,
            amount,
            method: 'UPI',
        });
    }
    /**
     * Generates a completed test trip with a dynamic UPI QR code ready for instant testing.
     */
    static async createTestTripAndQr(params) {
        const fare = params?.fare && params.fare > 0 ? Number(params.fare) : 150.0;
        const cityId = params?.cityId || 'LKO';
        const vehicleType = params?.vehicleType || 'MOTO';
        const existingRider = await prisma_1.prisma.user.findFirst({ where: { role: 'RIDER' } });
        const existingDriver = await prisma_1.prisma.user.findFirst({ where: { role: 'DRIVER' } });
        const testRiderId = existingRider?.id || '00000000-0000-0000-0000-000000000001';
        const testDriverId = existingDriver?.id || '00000000-0000-0000-0000-000000000002';
        const testTrip = await prisma_1.prisma.trip.create({
            data: {
                riderId: testRiderId,
                driverId: testDriverId,
                cityId,
                vehicleType,
                status: 'COMPLETED',
                pickupAddress: 'Hazratganj, Lucknow',
                dropoffAddress: 'Gomti Nagar, Lucknow',
                pickupLat: 26.85,
                pickupLng: 80.94,
                dropoffLat: 26.86,
                dropoffLng: 80.95,
                estimatedFare: fare,
                finalFare: fare,
                distanceKm: 4.8,
                durationMinutes: 14,
                completedAt: new Date(),
            },
        });
        const qr = await PaymentService.generateTripPaymentQr(testTrip.id, testDriverId);
        return {
            tripId: testTrip.id,
            fare,
            qr,
        };
    }
    // Backward compatibility shim
    static async processTripPayment(tripId, amount, riderId) {
        const paymentId = await CashPaymentProvider.instance.createPayment(tripId, amount, 'CASH', riderId);
        await CashPaymentProvider.instance.completePayment(paymentId);
        return true;
    }
}
exports.PaymentService = PaymentService;
