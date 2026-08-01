import { DriverState } from '../../../state/memory_store';
export declare function normalizeVehicleType(rawType?: string): 'bike' | 'auto' | 'cab' | 'cab_xl';
export interface ScoredDriver {
    id: string;
    lat: number;
    lng: number;
    score: number;
    distance: number;
    eta: number;
}
export declare class MatchingService {
    /**
     * Configurable scoring weights (can be updated via Redis or config).
     */
    private static getScoringWeights;
    /**
     * Find available, eligible candidate drivers for a trip request.
     * Checks GPS freshness, status ONLINE/IDLE, and 30-min rejection cooldowns.
     */
    static findDrivers(pickupLat: number, pickupLng: number, vehicleType: string, tripId?: string): Promise<ScoredDriver[]>;
    /**
     * Dispatch a trip to candidate drivers sequentially.
     * Offers 1 driver at a time for `MATCH_DISPATCH_TIMEOUT_MS` (15s).
     */
    static dispatchTrip(tripId: string, attempt?: number): Promise<boolean>;
    static updateDriverLocation(driverId: string, lat: number, lng: number, heading?: number): Promise<void>;
    static setDriverAvailability(driverId: string, status: DriverState['status']): Promise<void>;
    /**
     * Background polling loop fallback for pending requested trips.
     */
    static dispatchPendingTrips(): Promise<void>;
}
