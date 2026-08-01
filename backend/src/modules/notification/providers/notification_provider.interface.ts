import { GenericNotification, ProviderSendResult } from '../model/generic_notification';

export interface ProviderCapabilities {
  supportsText: boolean;
  supportsLocation: boolean;
  supportsImage: boolean;
  supportsDocument: boolean;
}

export interface NotificationProvider {
  name: string;
  capabilities(): ProviderCapabilities;
  send(notification: GenericNotification): Promise<ProviderSendResult>;
}
