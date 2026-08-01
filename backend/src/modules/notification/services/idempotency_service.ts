import crypto from 'crypto';
import { prisma } from '../../../shared/prisma';
import { logger } from '../../../shared/logger';

export class IdempotencyService {
  /**
   * Generates a stable sha256 idempotency key from eventId and channel.
   */
  public static generateKey(eventId: string, channel: string): string {
    return crypto
      .createHash('sha256')
      .update(`${eventId}:${channel}`)
      .digest('hex');
  }

  /**
   * Checks if a notification with this idempotency key has already been delivered.
   */
  public static async isDelivered(idempotencyKey: string): Promise<boolean> {
    try {
      const existing = await prisma.notificationLog.findUnique({
        where: { idempotencyKey },
      });
      return existing?.status === 'DELIVERED';
    } catch (err) {
      logger.error({ err, idempotencyKey }, 'Error checking notification idempotency status');
      return false;
    }
  }

  /**
   * Records a notification attempt in the NotificationLog table.
   */
  public static async recordLog(data: {
    idempotencyKey: string;
    tripId?: string;
    userId?: string;
    channel: string;
    recipient: string;
    template: string;
    status: 'DELIVERED' | 'FAILED' | 'SKIPPED';
    provider: string;
    providerMessageId?: string;
    error?: string;
  }): Promise<void> {
    try {
      await prisma.notificationLog.upsert({
        where: { idempotencyKey: data.idempotencyKey },
        update: {
          status: data.status,
          providerMessageId: data.providerMessageId,
          error: data.error,
        },
        create: {
          idempotencyKey: data.idempotencyKey,
          tripId: data.tripId,
          userId: data.userId,
          channel: data.channel,
          recipient: data.recipient,
          template: data.template,
          status: data.status,
          provider: data.provider,
          providerMessageId: data.providerMessageId,
          error: data.error,
        },
      });
    } catch (err) {
      logger.error({ err, idempotencyKey: data.idempotencyKey }, 'Failed to record NotificationLog');
    }
  }
}
