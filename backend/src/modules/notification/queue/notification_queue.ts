import { Queue, Worker, Job } from 'bullmq';
import { Redis } from 'ioredis';
import { GenericNotification, ProviderSendResult } from '../model/generic_notification';
import { WhatsAppProvider } from '../providers/whatsapp_provider';
import { FcmProvider } from '../providers/fcm_provider';
import { IdempotencyService } from '../services/idempotency_service';
import { logger } from '../../../shared/logger';
import { prisma } from '../../../shared/prisma';
import { FeatureFlags } from '../../../shared/feature_flags';

function getEventFlagForTemplate(template: string): string {
  switch (template) {
    case 'DRIVER_ASSIGNED': return 'NOTIF_EVENT_DRIVER_ASSIGNED';
    case 'DRIVER_ARRIVED': return 'NOTIF_EVENT_DRIVER_ARRIVED';
    case 'RIDE_COMPLETED': return 'NOTIF_EVENT_RIDE_COMPLETED';
    case 'SOS_ALERT': return 'NOTIF_EVENT_SOS_ALERT';
    case 'OTP_VERIFICATION': return 'NOTIF_EVENT_OTP_VERIFICATION';
    case 'ACCOUNT_SUSPENDED': return 'NOTIF_EVENT_ACCOUNT_SUSPENDED';
    case 'KYC_APPROVED':
    case 'KYC_REJECTED': return 'NOTIF_EVENT_KYC_STATUS';
    case 'SUPPORT_MESSAGE': return 'NOTIF_EVENT_SUPPORT_MESSAGE';
    case 'CUSTOM_BROADCAST': return 'NOTIF_EVENT_CUSTOM_BROADCAST';
    default: return '';
  }
}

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

    // 0. Notification Master Switch & Per-Event Feature Flag Verification
    const masterEnabled = await FeatureFlags.isEnabled('NOTIF_MASTER_ENABLE');
    if (!masterEnabled) {
      logger.warn({ eventId: notification.eventId, template: notification.template }, 'Notification Master Switch is OFF. Skipping notification dispatch.');
      return;
    }

    const eventFlagName = getEventFlagForTemplate(notification.template);
    const eventEnabled = eventFlagName ? await FeatureFlags.isEnabled(eventFlagName) : true;
    if (!eventEnabled) {
      logger.info({ eventId: notification.eventId, template: notification.template, flag: eventFlagName }, 'Notification event type disabled by feature flag. Skipping.');
      return;
    }

    // 1. WhatsApp Channel Idempotency Check
    const waIdempotencyKey = IdempotencyService.generateKey(notification.eventId, 'WHATSAPP');
    const isWaDelivered = await IdempotencyService.isDelivered(waIdempotencyKey);

    if (isWaDelivered) {
      logger.info({ eventId: notification.eventId }, 'Notification already delivered via WhatsApp. Skipping.');
      return;
    }

    // 2. Check Global WhatsApp Feature Flag & User Notification Preferences
    let isWaEnabled = await FeatureFlags.isEnabled('NOTIF_WHATSAPP_GLOBAL_ENABLE');
    if (!isWaEnabled) {
      logger.info({ eventId: notification.eventId }, 'WhatsApp global dispatch disabled by feature flag.');
      await IdempotencyService.recordLog({
        idempotencyKey: waIdempotencyKey,
        tripId: notification.tripId,
        userId: notification.recipientUserId,
        channel: 'WHATSAPP',
        recipient: notification.recipientPhone,
        template: notification.template,
        status: 'SKIPPED',
        provider: whatsappProvider.name,
        error: 'WhatsApp global dispatch disabled by admin feature flag (NOTIF_WHATSAPP_GLOBAL_ENABLE)',
      });
    } else if (notification.recipientUserId) {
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
    const globalFcmEnabled = await FeatureFlags.isEnabled('NOTIF_FCM_GLOBAL_ENABLE');

    if (!globalFcmEnabled) {
      logger.info({ eventId: notification.eventId }, 'FCM global push dispatch disabled by feature flag.');
      if (notification.recipientUserId) {
        const fcmIdempotencyKey = IdempotencyService.generateKey(notification.eventId, 'FCM');
        await IdempotencyService.recordLog({
          idempotencyKey: fcmIdempotencyKey,
          tripId: notification.tripId,
          userId: notification.recipientUserId,
          channel: 'FCM',
          recipient: notification.recipientUserId,
          template: notification.template,
          status: 'SKIPPED',
          provider: fcmProvider.name,
          error: 'FCM push dispatch disabled by admin feature flag (NOTIF_FCM_GLOBAL_ENABLE)',
        });
      }
    } else if (notification.recipientUserId) {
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
