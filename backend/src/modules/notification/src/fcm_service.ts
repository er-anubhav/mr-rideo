import fs from 'fs';
import path from 'path';
import { initializeApp, cert } from 'firebase-admin/app';
import { getMessaging, MulticastMessage } from 'firebase-admin/messaging';
import { config } from '../../../shared/config';
import { logger } from '../../../shared/logger';
import { prisma } from '../../../shared/prisma';

let isInitialized = false;

try {
  let rawJson: any = null;

  const defaultKeyPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH || path.join(process.cwd(), 'firebase-service-account.json');
  if (fs.existsSync(defaultKeyPath)) {
    try {
      rawJson = JSON.parse(fs.readFileSync(defaultKeyPath, 'utf8'));
    } catch (e) {
      logger.error({ err: e }, 'Failed to parse firebase-service-account.json file');
    }
  }

  if (!rawJson && process.env.FIREBASE_SERVICE_ACCOUNT_BASE64) {
    const jsonStr = Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_BASE64.trim(), 'base64').toString('utf8');
    rawJson = JSON.parse(jsonStr);
  } else if (!rawJson && process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    rawJson = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
  } else if (
    !rawJson &&
    config.FIREBASE_PROJECT_ID &&
    config.FIREBASE_CLIENT_EMAIL &&
    config.FIREBASE_PRIVATE_KEY
  ) {
    rawJson = {
      project_id: config.FIREBASE_PROJECT_ID,
      client_email: config.FIREBASE_CLIENT_EMAIL,
      private_key: config.FIREBASE_PRIVATE_KEY,
    };
  }

  if (rawJson) {
    initializeApp({
      credential: cert(rawJson),
    });
    isInitialized = true;
    logger.info(`Firebase Admin initialized successfully for project: ${rawJson.project_id || rawJson.projectId}`);
  } else {
    logger.warn('Firebase Admin credentials missing. Push notifications are disabled.');
  }
} catch (err: any) {
  logger.error(err, 'Failed to initialize Firebase Admin');
}

export class FcmService {
  public static isConfigured(): boolean {
    return isInitialized;
  }

  /**
   * Sends a push notification to all active devices of a user.
   */
  public static async sendPushNotification(
    userId: string,
    title: string,
    body: string,
    data?: Record<string, string>
  ): Promise<void> {
    if (!isInitialized) return;

    try {
      const devices = await prisma.userDevice.findMany({
        where: { userId, isActive: true },
      });

      const validDevices = devices.filter((d: any) => d.fcmToken && !d.fcmToken.startsWith('fcm_dev_'));
      if (validDevices.length === 0) {
        logger.info({ userId }, '[FCM] User has no valid Google FCM registration token (placeholder fcm_dev_ tokens filtered).');
        return;
      }

      const tokens = validDevices.map((d: any) => d.fcmToken);

      const message: MulticastMessage = {
        tokens,
        notification: {
          title,
          body,
        },
        android: {
          priority: 'high',
          notification: {
            sound: 'default',
            channelId: 'high_importance_channel',
            priority: 'high',
          },
        },
        apns: {
          payload: {
            aps: {
              sound: 'default',
              contentAvailable: true,
            },
          },
        },
        data: data || {},
      };

      const response = await getMessaging().sendEachForMulticast(message);
      
      // Cleanup stale tokens
      const staleTokenIds: string[] = [];
      response.responses.forEach((res: any, idx: number) => {
        if (!res.success) {
          const error = res.error?.code;
          if (
            error === 'messaging/invalid-registration-token' ||
            error === 'messaging/registration-token-not-registered'
          ) {
            staleTokenIds.push(devices[idx].id);
          }
        }
      });

      if (staleTokenIds.length > 0) {
        await prisma.userDevice.updateMany({
          where: { id: { in: staleTokenIds } },
          data: { isActive: false },
        });
        logger.info(`Cleaned up ${staleTokenIds.length} stale FCM tokens for user ${userId}`);
      }

    } catch (err: any) {
      logger.error({ err, userId }, 'Failed to send FCM push notification');
    }
  }
}
