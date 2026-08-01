export interface NotificationLocation {
  lat: number;
  lng: number;
  name: string;
  address?: string;
}

export interface GenericNotification {
  id: string;
  eventId: string;
  recipientPhone: string;
  recipientUserId?: string;
  tripId?: string;
  template: 'DRIVER_ASSIGNED' | 'DRIVER_ARRIVED' | 'RIDE_COMPLETED' | 'SOS_ALERT' | string;
  title: string;
  body: string;
  location?: NotificationLocation;
  mediaUrl?: string;
  metadata?: Record<string, any>;
}

export interface ProviderSendResult {
  success: boolean;
  provider: string;
  providerMessageId?: string;
  error?: string;
}
