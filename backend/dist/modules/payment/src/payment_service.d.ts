import { DynamicTripQrResult } from './razorpay_client';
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
export declare class CashPaymentProvider implements PaymentProvider {
    static instance: CashPaymentProvider;
    private constructor();
    createPayment(tripId: string, amount: number, paymentType?: 'CASH' | 'UPI', riderId?: string): Promise<string>;
    completePayment(paymentId: string): Promise<void>;
    cancelPayment(paymentId: string): Promise<void>;
    getPayment(paymentId: string): Promise<Payment | null>;
}
export declare class PaymentService {
    /**
     * Generates or retrieves a dynamic Razorpay single-use UPI QR code for an ended trip.
     */
    static generateTripPaymentQr(tripId: string, driverId?: string): Promise<DynamicTripQrResult>;
    /**
     * Idempotently settles payment after online capture (webhook or verified polling).
     */
    static settleOnlinePayment(params: {
        tripId?: string;
        gatewayOrderId?: string;
        gatewayPaymentId: string;
        amount?: number;
        method?: string;
    }): Promise<{
        status: string;
        tripId: string;
        amount: number;
    }>;
    /**
     * Settle as Cash payment when driver collects physical cash notes from rider.
     */
    static settleCashPayment(tripId: string, driverId: string): Promise<{
        status: string;
        tripId: string;
        amount: number;
    }>;
    /**
     * Check current payment status for trip (called by driver app polling).
     */
    static checkTripPaymentStatus(tripId: string): Promise<{
        status: string;
        method?: string;
        amount?: number;
        paymentId?: string;
    }>;
    /**
     * Development / Test simulation of user completing payment via Razorpay.
     */
    static simulateTestPayment(tripId: string): Promise<{
        status: string;
        tripId: string;
        amount: number;
    }>;
    /**
     * Generates a completed test trip with a dynamic UPI QR code ready for instant testing.
     */
    static createTestTripAndQr(params?: {
        fare?: number;
        cityId?: string;
        vehicleType?: string;
    }): Promise<{
        tripId: string;
        fare: number;
        qr: DynamicTripQrResult;
    }>;
    static processTripPayment(tripId: string, amount: number, riderId?: string): Promise<boolean>;
}
