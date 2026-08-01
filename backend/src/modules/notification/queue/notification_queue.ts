import { Queue, Worker, Job } from 'bullmq';
import { Redis } from 'ioredis';
import { GenericNotification, ProviderSendResult } from '../model/generic_notification';
import { WhatsAppProvider } from '../providers/whatsapp_provider';
import { FcmProvider } from '../providers/fcm_provider';
import { IdempotencyService } from '../services/idempotency_service';
import { logger } from '../../../shared/logger';
import { prisma } from '../../../shared/prisma';

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });

export const notificationQueue = new Queue<GenericNotification>('notifications', {
  connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 3000,
    },
    removeOnComplete: { age: 86400, count: 100 },
    removeOnFail: { age: 604800, count: 500 },
  },
});

const whatsappProvider = new WhatsAppProvider();
const fcmProvider = new FcmProvider();

export const notificationWorker = new Worker<GenericNotification>(
  'notifications',
  async (job: Job<GenericNotification>) => {
    const notification = job.data;
    logger.info(
      { jobId: job.id, eventId: notification.eventId, template: notification.template },
      'Processing notification job'
    );

    // 1. WhatsApp Channel Idempotency Check
    const waIdempotencyKey = IdempotencyService.generateKey(notification.eventId, 'WHATSAPP');
    const isWaDelivered = await IdempotencyService.isDelivered(waIdempotencyKey);

    if (isWaDelivered) {
      logger.info({ eventId: notification.eventId }, 'Notification already delivered via WhatsApp. Skipping.');
      return;
    }

    // 2. Check User Notification Preferences (Opt-Out enforcement)
    let isWaEnabled = true;
    if (notification.recipientUserId) {
      const pref = await prisma.notificationPreference.findUnique({
        where: { userId: notification.recipientUserId },
      });
      if (pref && pref.whatsappEnabled === false && notification.template !== 'SOS_ALERT') {
        isWaEnabled = false;
        logger.info({ userId: notification.recipientUserId }, 'User opted out of WhatsApp pings. Skipping WhatsApp channel.');
        await IdempotencyService.recordLog({
          idempotencyKey: waIdempotencyKey,
          tripId: notification.tripId,
          userId: notification.recipientUserId,
          channel: 'WHATSAPP',
          recipient: notification.recipientPhone,
          template: notification.template,
          status: 'SKIPPED',
          provider: whatsappProvider.name,
          error: 'User opted out of WhatsApp notifications in preferences',
        });
      }
    }

    // 3. Primary Dispatch: WhatsApp Baileys Provider (Only if enabled)
    let waResult: ProviderSendResult = { success: false, error: 'WhatsApp disabled by user preference', provider: whatsappProvider.name };
    if (isWaEnabled) {
      waResult = await whatsappProvider.send(notification);

      if (waResult.success) {
        await IdempotencyService.recordLog({
          idempotencyKey: waIdempotencyKey,
          tripId: notification.tripId,
          userId: notification.recipientUserId,
          channel: 'WHATSAPP',
          recipient: notification.recipientPhone,
          template: notification.template,
          status: 'DELIVERED',
          provider: whatsappProvider.name,
          providerMessageId: (waResult as any).providerMessageId,
        });
        logger.info({ eventId: notification.eventId, phone: notification.recipientPhone }, 'WhatsApp notification delivered successfully');
      } else {
        logger.warn({ error: waResult.error, eventId: notification.eventId }, 'WhatsApp provider dispatch failed.');
        await IdempotencyService.recordLog({
          idempotencyKey: waIdempotencyKey,
          tripId: notification.tripId,
          userId: notification.recipientUserId,
          channel: 'WHATSAPP',
          recipient: notification.recipientPhone,
          template: notification.template,
          status: 'FAILED',
          provider: whatsappProvider.name,
          error: waResult.error,
        });
      }
    }

    // 4. Dual / Fallback Dispatch: FCM Mobile Push Notification
    let fcmResult: ProviderSendResult = { success: false, provider: fcmProvider.name, error: 'No recipient userId' };
    if (notification.recipientUserId) {
      const fcmIdempotencyKey = IdempotencyService.generateKey(notification.eventId, 'FCM');
      const isFcmDelivered = await IdempotencyService.isDelivered(fcmIdempotencyKey);

      if (!isFcmDelivered) {
        fcmResult = await fcmProvider.send(notification);

        if (fcmResult.success) {
          await IdempotencyService.recordLog({
            idempotencyKey: fcmIdempotencyKey,
            tripId: notification.tripId,
            userId: notification.recipientUserId,
            channel: 'FCM',
            recipient: notification.recipientUserId,
            template: notification.template,
            status: 'DELIVERED',
            provider: fcmProvider.name,
          });
          logger.info({ eventId: notification.eventId, userId: notification.recipientUserId }, 'FCM push notification delivered successfully');
        } else {
          await IdempotencyService.recordLog({
            idempotencyKey: fcmIdempotencyKey,
            tripId: notification.tripId,
            userId: notification.recipientUserId,
            channel: 'FCM',
            recipient: notification.recipientUserId,
            template: notification.template,
            status: 'FAILED',
            provider: fcmProvider.name,
            error: fcmResult.error,
          });
        }
      }
    }

    if (!waResult.success && !fcmResult.success) {
      throw new Error(`Notification dispatch failed across all available channels: WA (${waResult.error}), FCM (${fcmResult.error})`);
    }
  },
  {
    connection,
    concurrency: 5,
  }
);

notificationWorker.on('failed', (job, err) => {
  logger.error({ jobId: job?.id, err }, 'Notification worker job failed');
});
