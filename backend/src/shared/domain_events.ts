/**
 * Domain Events — Internal business state transitions.
 *
 * These represent facts that have occurred within the bounded context.
 * Domain event handlers may emit IntegrationEvents as side-effects.
 * NEVER publish Domain Events to external systems directly.
 */
export enum DomainEvent {
  // Trip Lifecycle
  TripRequested       = 'trip.requested',
  TripMatched         = 'trip.matched',
  TripCancelled       = 'trip.cancelled',
  TripStarted         = 'trip.started',
  TripCompleted       = 'trip.completed',

  // Dispatch Lifecycle
  DispatchCreated     = 'dispatch.created',
  DispatchExpired     = 'dispatch.expired',
  DispatchExhausted   = 'dispatch.exhausted',

  // Driver Actions
  DriverAccepted      = 'driver.accepted',
  DriverRejected      = 'driver.rejected',
  DriverArrived       = 'driver.arrived',

  // Support Lifecycle
  TicketCreated       = 'ticket.created',
  TicketAssigned      = 'ticket.assigned',
  TicketEscalated     = 'ticket.escalated',
  TicketReplied       = 'ticket.replied',
  TicketClosed        = 'ticket.closed',

  // KYC Lifecycle
  KycSubmitted        = 'kyc.submitted',
  KycApproved         = 'kyc.approved',
  KycRejected         = 'kyc.rejected',

  // Account Lifecycle
  AccountSuspended    = 'account.suspended',
  AccountReactivated  = 'account.reactivated',
}

/**
 * Integration Events — External side-effects triggered by domain events.
 *
 * These represent actions that affect external systems (FCM, SMS, WebSocket,
 * analytics, email). Changing notification providers or analytics platforms
 * NEVER touches business logic — only integration event handlers change.
 */
export enum IntegrationEvent {
  // Rider Notifications
  RiderMatchedNotificationRequested   = 'integration.rider_matched_notification',
  RiderArrivalNotificationRequested   = 'integration.rider_arrival_notification',
  RiderCompletionNotificationRequested = 'integration.rider_completion_notification',

  // Dispatch Notifications
  DispatchOfferCreated                = 'integration.dispatch_offer_created',
  DispatchOfferExpired                = 'integration.dispatch_offer_expired',

  // Push / Channel Notifications
  PushNotificationRequested           = 'integration.push_notification',
  SmsNotificationRequested            = 'integration.sms_notification',
  EmailNotificationRequested          = 'integration.email_notification',
  WhatsAppNotificationRequested       = 'integration.whatsapp_notification',

  // Support Notifications
  SupportReplyNotificationRequested   = 'integration.support_reply_notification',
  TicketEscalationRequested           = 'integration.ticket_escalation',

  // Analytics
  AnalyticsDispatchRecorded           = 'integration.analytics_dispatch',
  AnalyticsTripCompleted              = 'integration.analytics_trip_completed',
  AnalyticsMetricsAggregated          = 'integration.analytics_metrics_aggregated',
}

/**
 * Typed payload interfaces for domain events.
 * Provides compile-time safety when emitting or handling events.
 */
export interface DomainEventPayloads {
  [DomainEvent.TripRequested]: {
    tripId: string;
    riderId: string;
    pickupLat: number;
    pickupLng: number;
    dropoffLat: number;
    dropoffLng: number;
    vehicleType: string;
    cityId: string;
    correlationId: string;
  };
  [DomainEvent.TripMatched]: {
    tripId: string;
    riderId: string;
    driverId: string;
    correlationId: string;
  };
  [DomainEvent.TripCancelled]: {
    tripId: string;
    cancelledBy: string;
    reason: string;
    correlationId: string;
  };
  [DomainEvent.TripStarted]: {
    tripId: string;
    driverId: string;
    correlationId: string;
  };
  [DomainEvent.TripCompleted]: {
    tripId: string;
    riderId: string;
    driverId: string;
    finalFare: number;
    correlationId: string;
  };
  [DomainEvent.DispatchCreated]: {
    tripId: string;
    driverId: string;
    attempt: number;
    expiresAt: string;
    correlationId: string;
  };
  [DomainEvent.DispatchExpired]: {
    tripId: string;
    driverId: string;
    attempt: number;
    correlationId: string;
  };
  [DomainEvent.DispatchExhausted]: {
    tripId: string;
    totalAttempts: number;
    correlationId: string;
  };
  [DomainEvent.DriverAccepted]: {
    tripId: string;
    driverId: string;
    correlationId: string;
  };
  [DomainEvent.DriverRejected]: {
    tripId: string;
    driverId: string;
    correlationId: string;
  };
  [DomainEvent.DriverArrived]: {
    tripId: string;
    driverId: string;
    correlationId: string;
  };
  [DomainEvent.TicketCreated]: {
    ticketId: string;
    userId: string;
    category: string;
    priority: string;
    correlationId: string;
  };
  [DomainEvent.TicketAssigned]: {
    ticketId: string;
    assignedAdminId: string;
    correlationId: string;
  };
  [DomainEvent.TicketEscalated]: {
    ticketId: string;
    oldPriority: string;
    newPriority: string;
    correlationId: string;
  };
  [DomainEvent.TicketReplied]: {
    ticketId: string;
    senderId: string;
    senderRole: string;
    correlationId: string;
  };
  [DomainEvent.TicketClosed]: {
    ticketId: string;
    closedBy: string;
    correlationId: string;
  };
  [DomainEvent.KycSubmitted]: {
    driverId: string;
    correlationId: string;
  };
  [DomainEvent.KycApproved]: {
    driverId: string;
    approvedBy: string;
    correlationId: string;
  };
  [DomainEvent.KycRejected]: {
    driverId: string;
    reason: string;
    correlationId: string;
  };
  [DomainEvent.AccountSuspended]: {
    userId: string;
    reason: string;
    correlationId: string;
  };
  [DomainEvent.AccountReactivated]: {
    userId: string;
    correlationId: string;
  };
}
