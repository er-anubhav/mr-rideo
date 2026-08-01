import { TripState } from '../../../state/memory_store';
export declare class TripService {
    static createTrip(params: {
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
    }): Promise<TripState>;
    /**
     * Atomic Double-Lock Accept Trip Flow (SETNX + Prisma Transaction).
     * Prevents race conditions when multiple drivers tap accept simultaneously.
     */
    static acceptTrip(tripId: string, driverId: string, correlationId?: string): Promise<TripState>;
    /**
     * Driver Rejection Flow.
     * Records REJECTED in DispatchAttempt, sets 30-min rejection cooldown key in Redis, and re-dispatches.
     */
    static rejectTrip(tripId: string, driverId: string, correlationId?: string): Promise<void>;
    static driverArrived(tripId: string, driverId: string): Promise<TripState>;
    static startTrip(tripId: string, driverId: string, otp: string): Promise<TripState>;
    static completeTrip(tripId: string, driverId: string): Promise<TripState>;
    static cancelTrip(tripId: string, reason: string, actorId?: string): Promise<TripState>;
}
