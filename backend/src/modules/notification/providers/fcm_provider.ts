import { NotificationProvider, ProviderCapabilities } from './notification_provider.interface';
import { GenericNotification, ProviderSendResult } from '../model/generic_notification';
import { FcmService } from '../src/fcm_service';
import { logger } from '../../../shared/logger';

export class FcmProvider implements NotificationProvider {
  public readonly name = 'fcm_push';

  public capabilities(): ProviderCapabilities {
    return {
      supportsText: true,
      supportsLocation: false,
      supportsImage: true,
      supportsDocument: false,
    };
  }

  public async send(notification: GenericNotification): Promise<ProviderSendResult> {
    if (!notification.recipientUserId) {
      return {
        success: false,
        provider: this.name,
        error: 'Recipient userId missing for FCM push notification',
      };
    }

    try {
      await FcmService.sendPushNotification(
        notification.recipientUserId,
        notification.title,
        notification.body,
        {
          eventId: notification.eventId,
          tripId: notification.tripId || '',
          template: notification.template,
        }
      );

      return {
        success: true,
        provider: this.name,
      };
    } catch (err: any) {
      logger.error({ err, userId: notification.recipientUserId }, 'Failed to send FCM push notification');
      return {
        success: false,
        provider: this.name,
        error: err.message || 'FCM push dispatch failed',
      };
    }
  }
}
