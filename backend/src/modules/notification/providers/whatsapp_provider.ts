import { NotificationProvider, ProviderCapabilities } from './notification_provider.interface';
import { GenericNotification, ProviderSendResult } from '../model/generic_notification';
import { WhatsAppConnectionManager } from '../whatsapp/connection_manager';
import { PhoneUtils } from '../../../shared/utils/phone_utils';
import { logger } from '../../../shared/logger';

export class WhatsAppProvider implements NotificationProvider {
  public readonly name = 'whatsapp_baileys';

  public capabilities(): ProviderCapabilities {
    return {
      supportsText: true,
      supportsLocation: true,
      supportsImage: true,
      supportsDocument: true,
    };
  }

  public async send(notification: GenericNotification): Promise<ProviderSendResult> {
    const connManager = WhatsAppConnectionManager.getInstance();
    const socket = connManager.getSocket();

    if (!socket) {
      return {
        success: false,
        provider: this.name,
        error: 'WhatsApp socket is not connected or authenticated',
      };
    }

    const jid = PhoneUtils.toJid(notification.recipientPhone);
    if (!jid) {
      return {
        success: false,
        provider: this.name,
        error: `Invalid recipient phone format: ${notification.recipientPhone}`,
      };
    }

    try {
      let sentMsg: any = null;

      // 1. If notification has GPS location, send native location pin
      if (notification.location) {
        const fullText = `${notification.title}\n\n${notification.body}`;
        sentMsg = await socket.sendMessage(jid, {
          location: {
            degreesLatitude: notification.location.lat,
            degreesLongitude: notification.location.lng,
            name: notification.location.name || notification.title,
            address: notification.location.address || '',
          },
          caption: fullText,
        });

        // Follow up with text summary for complete context
        await socket.sendMessage(jid, { text: fullText });
      } else {
        // 2. Standard text message
        const formattedText = `*${notification.title}*\n\n${notification.body}`;
        sentMsg = await socket.sendMessage(jid, { text: formattedText });
      }

      return {
        success: true,
        provider: this.name,
        providerMessageId: sentMsg?.key?.id || undefined,
      };
    } catch (err: any) {
      logger.error({ err, recipientPhone: notification.recipientPhone }, 'Failed to send WhatsApp message via Baileys');
      return {
        success: false,
        provider: this.name,
        error: err.message || 'Unknown WhatsApp Baileys send failure',
      };
    }
  }
}
