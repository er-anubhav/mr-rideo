import { redisClient } from './redis';
import { logger } from './logger';

/**
 * Feature Flag Registry.
 *
 * Resolution order:
 *   1. Redis override (`feature_flag:<name>`) — allows runtime toggling without redeployment
 *   2. Environment variable (`FEATURE_<NAME>`)
 *   3. Compile-time default defined below
 *
 * Usage:
 *   if (await FeatureFlags.isEnabled('DRIVER_SUPPORT')) { ... }
 *   if (await FeatureFlags.isEnabled('NEW_MATCHING')) { ... }
 */

export interface FeatureFlagDefinition {
  description: string;
  defaultValue: boolean;
}

const FLAG_REGISTRY: Record<string, FeatureFlagDefinition> = {
  DRIVER_SUPPORT: {
    description: 'Enable driver-side support center (PR 1)',
    defaultValue: false,
  },
  RIDER_SUPPORT: {
    description: 'Enable rider-side support center (PR 1)',
    defaultValue: false,
  },
  NEW_MATCHING: {
    description: 'Enable production matching engine with dispatch history (PR 2)',
    defaultValue: false,
  },
  RIDE_MATCH_MODAL: {
    description: 'Enable ride-matched popup modal for riders (PR 3)',
    defaultValue: false,
  },
  OUTBOX_BULLMQ: {
    description: 'Route outbox processing through BullMQ workers instead of setInterval',
    defaultValue: false,
  },
  DEEP_HEALTH_CHECK: {
    description: 'Enable deep health check endpoint with subsystem verification',
    defaultValue: true,
  },
  IDEMPOTENCY: {
    description: 'Enable idempotency key middleware on write endpoints',
    defaultValue: true,
  },
  DISPATCH_TIMEOUT: {
    description: 'Enable BullMQ-based 15s dispatch timeout worker',
    defaultValue: false,
  },
  NOTIF_MASTER_ENABLE: {
    description: 'Master switch to enable/disable all system notifications globally',
    defaultValue: true,
  },
  NOTIF_FCM_GLOBAL_ENABLE: {
    description: 'Global switch to enable/disable FCM Mobile Push notifications',
    defaultValue: true,
  },
  NOTIF_WHATSAPP_GLOBAL_ENABLE: {
    description: 'Global switch to enable/disable WhatsApp Baileys messages',
    defaultValue: true,
  },
  NOTIF_EVENT_DRIVER_ASSIGNED: {
    description: 'Dispatch notifications for Driver Assigned events',
    defaultValue: true,
  },
  NOTIF_EVENT_DRIVER_ARRIVED: {
    description: 'Dispatch notifications for Driver Arrived events',
    defaultValue: true,
  },
  NOTIF_EVENT_RIDE_COMPLETED: {
    description: 'Dispatch notifications for Ride Completed events',
    defaultValue: true,
  },
  NOTIF_EVENT_SOS_ALERT: {
    description: 'Dispatch notifications for Emergency SOS Alerts',
    defaultValue: true,
  },
  NOTIF_EVENT_OTP_VERIFICATION: {
    description: 'Dispatch notifications for OTP verification codes',
    defaultValue: true,
  },
  NOTIF_EVENT_ACCOUNT_SUSPENDED: {
    description: 'Dispatch notifications for Account Suspensions',
    defaultValue: true,
  },
  NOTIF_EVENT_KYC_STATUS: {
    description: 'Dispatch notifications for Driver KYC Approval & Rejection',
    defaultValue: true,
  },
  NOTIF_EVENT_SUPPORT_MESSAGE: {
    description: 'Dispatch notifications for Customer Support replies',
    defaultValue: true,
  },
  NOTIF_EVENT_CUSTOM_BROADCAST: {
    description: 'Dispatch notifications for Custom Admin Announcements',
    defaultValue: true,
  },
  SERVICE_OTP_SMS_ENABLE: {
    description: 'Master switch for Fast2SMS OTP SMS Delivery Service',
    defaultValue: true,
  },
  SERVICE_WHATSAPP_BAILEYS_ENABLE: {
    description: 'Master switch for WhatsApp Baileys Automated Messaging Engine',
    defaultValue: true,
  },
  SERVICE_FCM_PUSH_ENABLE: {
    description: 'Master switch for Firebase Cloud Messaging (FCM) Push Service',
    defaultValue: true,
  },
  SERVICE_R2_STORAGE_ENABLE: {
    description: 'Master switch for Cloudflare R2 / AWS S3 Document & Photo Storage',
    defaultValue: true,
  },
  SERVICE_ROUTING_ENGINE_ENABLE: {
    description: 'Master switch for OSRM / Google Maps Routing & Fare Engine',
    defaultValue: true,
  },
  SERVICE_PAYMENT_GATEWAY_ENABLE: {
    description: 'Master switch for Payment Gateway & Online Transactions',
    defaultValue: true,
  },
};

const REDIS_PREFIX = 'feature_flag:';

export class FeatureFlags {
  /**
   * Check if a feature flag is enabled.
   * Resolution: Redis override → env var → compile-time default.
   */
  static async isEnabled(flagName: string): Promise<boolean> {
    // 1. Check Redis override (allows runtime toggling)
    try {
      const redisValue = await redisClient.get(`${REDIS_PREFIX}${flagName}`);
      if (redisValue !== null) {
        return redisValue === 'true' || redisValue === '1';
      }
    } catch (err) {
      // Redis down — fall through to env/default
      logger.warn({ err, flag: flagName }, 'Redis unavailable for feature flag check, falling back to env/default');
    }

    // 2. Check environment variable (FEATURE_<NAME>)
    const envValue = process.env[`FEATURE_${flagName}`];
    if (envValue !== undefined) {
      return envValue === 'true' || envValue === '1';
    }

    // 3. Fall back to compile-time default
    const definition = FLAG_REGISTRY[flagName];
    if (definition) {
      return definition.defaultValue;
    }

    // Unknown flag — default disabled
    logger.warn({ flag: flagName }, 'Unknown feature flag requested, defaulting to disabled');
    return false;
  }

  /**
   * Set a feature flag override in Redis (runtime toggle without redeployment).
   */
  static async setOverride(flagName: string, enabled: boolean): Promise<void> {
    await redisClient.set(`${REDIS_PREFIX}${flagName}`, enabled ? 'true' : 'false');
    logger.info({ flag: flagName, enabled }, 'Feature flag override set in Redis');
  }

  /**
   * Remove a Redis override, reverting to env/default resolution.
   */
  static async clearOverride(flagName: string): Promise<void> {
    await redisClient.del(`${REDIS_PREFIX}${flagName}`);
    logger.info({ flag: flagName }, 'Feature flag Redis override cleared');
  }

  /**
   * Get all registered flags with their current effective values.
   * Useful for admin dashboard / debugging.
   */
  static async getAll(): Promise<Record<string, { description: string; enabled: boolean; source: string }>> {
    const result: Record<string, { description: string; enabled: boolean; source: string }> = {};

    for (const [name, definition] of Object.entries(FLAG_REGISTRY)) {
      let enabled = definition.defaultValue;
      let source = 'default';

      // Check Redis override
      try {
        const redisValue = await redisClient.get(`${REDIS_PREFIX}${name}`);
        if (redisValue !== null) {
          enabled = redisValue === 'true' || redisValue === '1';
          source = 'redis';
        }
      } catch (_) {
        // Redis unavailable — skip
      }

      // Check env override (only if Redis didn't have it)
      if (source === 'default') {
        const envValue = process.env[`FEATURE_${name}`];
        if (envValue !== undefined) {
          enabled = envValue === 'true' || envValue === '1';
          source = 'env';
        }
      }

      result[name] = { description: definition.description, enabled, source };
    }

    return result;
  }
}
