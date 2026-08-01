"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MapsService = void 0;
const config_1 = require("../../../shared/config");
const logger_1 = require("../../../shared/logger");
const pricing_service_1 = require("./pricing_service");
const feature_flags_1 = require("../../../shared/feature_flags");
class MapsService {
    /**
     * Fetches route data from Ola Maps. Falls back to Haversine straight-line distance if it fails or if feature flag is disabled.
     */
    static async getRoute(originLat, originLng, destLat, destLng, cityId) {
        const fallbackEstimate = this.getFallbackEstimate(originLat, originLng, destLat, destLng, cityId);
        const isRoutingEnabled = await feature_flags_1.FeatureFlags.isEnabled('SERVICE_ROUTING_ENGINE_ENABLE');
        if (!isRoutingEnabled) {
            logger_1.logger.info({ cityId }, '[FEATURE_FLAG] SERVICE_ROUTING_ENGINE_ENABLE is OFF — using Haversine distance fallback');
            return fallbackEstimate;
        }
        if (!config_1.config.OLA_MAPS_API_KEY) {
            logger_1.logger.warn({ cityId, reason: 'MISSING_API_KEY' }, 'Route estimation fallback triggered');
            return fallbackEstimate;
        }
        try {
            const url = `https://api.olamaps.io/routing/v1/directions?origin=${originLat},${originLng}&destination=${destLat},${destLng}&api_key=${config_1.config.OLA_MAPS_API_KEY}`;
            // Use AbortController for 3-second timeout
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 3000);
            const response = await fetch(url, { signal: controller.signal });
            clearTimeout(timeoutId);
            if (!response.ok) {
                logger_1.logger.warn({ cityId, status: response.status, reason: 'OLA_MAPS_API_ERROR' }, 'Route estimation fallback triggered');
                return fallbackEstimate;
            }
            const data = await response.json();
            // Basic Ola Maps response parsing (assumes typical OSRM/Google Maps style structure)
            if (data.routes && data.routes.length > 0) {
                const route = data.routes[0];
                // Ensure properties exist, sometimes it's under legs[0]
                const distanceMeters = route.distance || (route.legs?.[0]?.distance) || 0;
                const durationSeconds = route.duration || (route.legs?.[0]?.duration) || 0;
                if (distanceMeters > 0) {
                    return {
                        distanceKm: distanceMeters / 1000,
                        durationMin: Math.ceil(durationSeconds / 60),
                        estimated: false,
                        routeSource: 'OLA_MAPS'
                    };
                }
            }
            logger_1.logger.warn({ cityId, reason: 'INVALID_OLA_MAPS_RESPONSE' }, 'Route estimation fallback triggered');
            return fallbackEstimate;
        }
        catch (err) {
            const reason = err.name === 'AbortError' ? 'OLA_MAPS_TIMEOUT' : 'OLA_MAPS_EXCEPTION';
            logger_1.logger.warn({ cityId, reason, err: err.message }, 'Route estimation fallback triggered');
            return fallbackEstimate;
        }
    }
    static getFallbackEstimate(originLat, originLng, destLat, destLng, cityId) {
        const distanceKm = (0, pricing_service_1.getDistanceKm)(originLat, originLng, destLat, destLng);
        // Read configurable speed or fallback to 30 km/h
        const envVar = `AVG_SPEED_KMPH_${cityId.toUpperCase()}`;
        const configuredSpeed = process.env[envVar] ? parseInt(process.env[envVar], 10) : 30;
        const avgSpeedKmph = isNaN(configuredSpeed) ? 30 : configuredSpeed;
        // Time = Distance / Speed
        const durationHours = distanceKm / avgSpeedKmph;
        const durationMin = Math.ceil(durationHours * 60);
        return {
            distanceKm: parseFloat(distanceKm.toFixed(2)),
            durationMin: durationMin > 0 ? durationMin : 1, // Minimum 1 minute
            estimated: true,
            routeSource: 'HAVERSINE_FALLBACK'
        };
    }
}
exports.MapsService = MapsService;
