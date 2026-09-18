import { prisma } from '../../../shared/prisma';
import { logger } from '../../../shared/logger';
import { eventBus } from '../../../shared/event_bus';
import { razorpayClient, DynamicTripQrResult } from './razorpay_client';
import { PubSubService } from '../../notification/src/pubsub_service';
import { FcmService } from '../../notification/src/fcm_service';

export interface PaymentCreateInput {
  tripId: string;
  amount: number;
  paymentMethod?: 'CASH' | 'UPI' | 'CARD';
  riderId?: string;
  gateway?: string;
  gatewayOrderId?: string;
}

export interface PaymentUpdateInput {
  status?: 'PENDING' | 'COMPLETED' | 'CANCELLED' | 'FAILED';
  collectedBy?: 'DRIVER' | 'RAZORPAY' | null;
  collectedAt?: Date | null;
  settledAt?: Date | null;
  gatewayPaymentId?: string;
}

export interface Payment {
  id: string;
  tripId: string;
  riderId: string;
  amount: number;
  paymentMethod: 'CASH' | 'CARD' | 'UPI';
  status: 'PENDING' | 'COMPLETED' | 'CANCELLED' | 'FAILED';
  gateway?: string | null;
  gatewayPaymentId?: string | null;
  gatewayOrderId?: string | null;
  collectedBy?: string | null;
  collectedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  settledAt?: Date | null;
}

export interface PaymentProvider {
  createPayment(tripId: string, amount: number, paymentType: 'CASH' | 'UPI', riderId?: string): Promise<string>;
  completePayment(paymentId: string): Promise<void>;
  cancelPayment(paymentId: string): Promise<void>;
}

export class CashPaymentProvider implements PaymentProvider {
  public static instance: CashPaymentProvider = new CashPaymentProvider();

  private constructor() {}

  public async createPayment(tripId: string, amount: number, paymentType: 'CASH' | 'UPI' = 'CASH', riderId?: string): Promise<string> {
    const now = new Date();
    const isValidUuid = riderId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(riderId);

    const payment = await prisma.payment.upsert({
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

    eventBus.emit('payment.created', { paymentId: payment.id, tripId, amount, paymentMethod: paymentType });
    return payment.id;
  }

  public async completePayment(paymentId: string): Promise<void> {
    const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment) {
      throw new Error(`Payment not found: ${paymentId}`);
    }

    if (payment.status === 'COMPLETED') {
      return;
    }

    const now = new Date();
    await prisma.payment.update({
      where: { id: paymentId },
      data: {
        status: 'COMPLETED',
        collectedBy: 'DRIVER',
        collectedAt: now,
        settledAt: now,
        updatedAt: now,
      },
    });

    eventBus.emit('payment.completed', { paymentId, tripId: payment.tripId, amount: Number(payment.amount), method: payment.method });
  }

  public async cancelPayment(paymentId: string): Promise<void> {
    const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment) {
      throw new Error(`Payment not found: ${paymentId}`);
    }

    if (payment.status === 'COMPLETED') {
      throw new Error(`Cannot cancel completed payment: ${paymentId}`);
    }

    const now = new Date();
    await prisma.payment.update({
      where: { id: paymentId },
      data: {
        status: 'CANCELLED',
        updatedAt: now,
      },
    });

    eventBus.emit('payment.cancelled', { paymentId, tripId: payment.tripId });
  }

  public async getPayment(paymentId: string): Promise<Payment | null> {
    const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
    return payment as unknown as Payment | null;
  }
}

export class PaymentService {
  /**
   * Generates or retrieves a dynamic Razorpay single-use UPI QR code for an ended trip.
   */
  public static async generateTripPaymentQr(tripId: string, driverId?: string): Promise<DynamicTripQrResult> {
    const trip = await prisma.trip.findUnique({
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
    const existingPayment = await prisma.payment.findUnique({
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
    const qrResult = await razorpayClient.createDynamicTripQr({
      tripId,
      amount: fare,
      riderId,
      driverId: assignedDriverId,
    });

    // Upsert payment record with gatewayOrderId
    await prisma.payment.upsert({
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

    logger.info({ tripId, qrId: qrResult.qrId, amount: fare }, 'Dynamic Razorpay UPI QR generated for trip');
    return qrResult;
  }

  /**
   * Idempotently settles payment after online capture (webhook or verified polling).
   */
  public static async settleOnlinePayment(params: {
    tripId?: string;
    gatewayOrderId?: string;
    gatewayPaymentId: string;
    amount?: number;
    method?: string;
  }): Promise<{ status: string; tripId: string; amount: number }> {
    const { tripId, gatewayOrderId, gatewayPaymentId, amount, method = 'UPI' } = params;

    const payment = await prisma.payment.findFirst({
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
      logger.info({ paymentId: payment.id, tripId: payment.tripId }, 'Payment already COMPLETED. Idempotent skip.');
      return { status: 'COMPLETED', tripId: payment.tripId, amount: Number(payment.amount) };
    }

    const settledFare = amount ? amount : Number(payment.amount);
    const now = new Date();
    const netPayout = Math.round(settledFare * 0.82 * 100) / 100; // 82% to driver

    // Transaction to update payment and driver wallet atomically
    await prisma.$transaction(async (tx) => {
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

    eventBus.emit('payment.completed', {
      paymentId: payment.id,
      tripId: payment.tripId,
      amount: settledFare,
      method: method.toUpperCase(),
    });

    // Real-time notification to driver and rider via PubSub & WebSocket
    if (payment.trip.driverId) {
      await PubSubService.publishToUser(payment.trip.driverId, {
        type: 'payment_received',
        tripId: payment.tripId,
        amount: settledFare,
        method: method.toUpperCase(),
        status: 'COMPLETED',
        payout: netPayout,
      });

      FcmService.sendPushNotification(
        payment.trip.driverId,
        'Payment Received!',
        `₹${settledFare.toFixed(2)} received via UPI for your completed ride.`,
        { tripId: payment.tripId, amount: settledFare.toString() }
      ).catch((e) => logger.error({ e }, 'Failed to send driver payment push notification'));
    }

    await PubSubService.publishToUser(payment.riderId, {
      type: 'payment_received',
      tripId: payment.tripId,
      amount: settledFare,
      method: method.toUpperCase(),
      status: 'COMPLETED',
    });

    logger.info({ tripId: payment.tripId, paymentId: payment.id, amount: settledFare }, 'Trip payment settled successfully');
    return { status: 'COMPLETED', tripId: payment.tripId, amount: settledFare };
  }

  /**
   * Settle as Cash payment when driver collects physical cash notes from rider.
   */
  public static async settleCashPayment(tripId: string, driverId: string): Promise<{ status: string; tripId: string; amount: number }> {
    const trip = await prisma.trip.findUnique({
      where: { id: tripId },
    });

    if (!trip) {
      throw new Error(`Trip ${tripId} not found`);
    }

    const fare = Number(trip.finalFare || trip.estimatedFare || 50);
    const platformCommission = Math.round(fare * 0.18 * 100) / 100; // 18% platform fee
    const now = new Date();

    const payment = await prisma.payment.upsert({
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
    await prisma.$transaction(async (tx) => {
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

    eventBus.emit('payment.completed', {
      paymentId: payment.id,
      tripId,
      amount: fare,
      method: 'CASH',
    });

    // Real-time broadcast
    await PubSubService.publishToUser(driverId, {
      type: 'payment_received',
      tripId,
      amount: fare,
      method: 'CASH',
      status: 'COMPLETED',
    });

    await PubSubService.publishToUser(trip.riderId, {
      type: 'payment_received',
      tripId,
      amount: fare,
      method: 'CASH',
      status: 'COMPLETED',
    });

    logger.info({ tripId, fare, commission: platformCommission }, 'Cash payment settled by driver');
    return { status: 'COMPLETED', tripId, amount: fare };
  }

  /**
   * Check current payment status for trip (called by driver app polling).
   */
  public static async checkTripPaymentStatus(tripId: string): Promise<{
    status: string;
    method?: string;
    amount?: number;
    paymentId?: string;
  }> {
    const payment = await prisma.payment.findUnique({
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
    if (payment.gatewayOrderId && razorpayClient.isConfigured()) {
      try {
        const qrStatus = await razorpayClient.fetchQrStatus(payment.gatewayOrderId);
        if (qrStatus && (qrStatus.status === 'closed' || qrStatus.payments_amount_received > 0)) {
          return await PaymentService.settleOnlinePayment({
            tripId,
            gatewayOrderId: payment.gatewayOrderId,
            gatewayPaymentId: qrStatus.payment_id || `pay_${payment.gatewayOrderId}`,
            amount: Number(payment.amount),
            method: 'UPI',
          });
        }
      } catch (err) {
        logger.debug({ err, tripId }, 'Active check to Razorpay returned without status change');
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
  public static async simulateTestPayment(tripId: string): Promise<{ status: string; tripId: string; amount: number }> {
    const payment = await prisma.payment.findUnique({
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
  public static async createTestTripAndQr(params?: {
    fare?: number;
    cityId?: string;
    vehicleType?: string;
  }): Promise<{
    tripId: string;
    fare: number;
    qr: DynamicTripQrResult;
  }> {
    const fare = params?.fare && params.fare > 0 ? Number(params.fare) : 150.0;
    const cityId = params?.cityId || 'LKO';
    const vehicleType = params?.vehicleType || 'MOTO';
    const existingRider = await prisma.user.findFirst({ where: { role: 'RIDER' } });
    const existingDriver = await prisma.user.findFirst({ where: { role: 'DRIVER' } });
    const testRiderId = existingRider?.id || '00000000-0000-0000-0000-000000000001';
    const testDriverId = existingDriver?.id || '00000000-0000-0000-0000-000000000002';

    const testTrip = await prisma.trip.create({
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
  public static async processTripPayment(tripId: string, amount: number, riderId?: string): Promise<boolean> {
    const paymentId = await CashPaymentProvider.instance.createPayment(tripId, amount, 'CASH', riderId);
    await CashPaymentProvider.instance.completePayment(paymentId);
    return true;
  }
}