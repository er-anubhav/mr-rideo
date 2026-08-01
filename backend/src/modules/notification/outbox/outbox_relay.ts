import { prisma } from '../../../shared/prisma';
import { logger } from '../../../shared/logger';
import { notificationQueue } from '../queue/notification_queue';
import { GenericNotification } from '../model/generic_notification';

export class OutboxRelayWorker {
  private static isRunning = false;
  private static timer: NodeJS.Timeout | null = null;

  public static start(intervalMs = 3000): void {
    if (this.isRunning) return;
    this.isRunning = true;

    logger.info(`🚀 Starting Outbox Relay Worker (polling every ${intervalMs}ms with SKIP LOCKED)...`);
    this.timer = setInterval(() => this.pollAndProcess(), intervalMs);
  }

  public static stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.isRunning = false;
    logger.info('Outbox Relay Worker stopped.');
  }

  private static lastRecoveryCheck = 0;

  private static async pollAndProcess(): Promise<void> {
    try {
      // Run stuck event recovery every 30 seconds
      if (Date.now() - this.lastRecoveryCheck > 30000) {
        this.lastRecoveryCheck = Date.now();
        await this.recoverStuckEvents();
      }

      // Use FOR UPDATE SKIP LOCKED via raw query for multi-replica concurrency safety
      const pendingEvents: any[] = await prisma.$queryRaw`
        SELECT id, event_type AS "eventType", event_version AS "eventVersion", ride_id AS "rideId", user_id AS "userId", payload, attempts
        FROM notification.outbox_events
        WHERE status = 'PENDING' AND attempts < 5
        ORDER BY created_at ASC
        LIMIT 20
        FOR UPDATE SKIP LOCKED;
      `;

      if (!pendingEvents || pendingEvents.length === 0) return;

      const eventIds = pendingEvents.map((e: any) => e.id);

      // Immediately set status = PROCESSING and record processingStartedAt timestamp
      await prisma.outboxEvent.updateMany({
        where: { id: { in: eventIds } },
        data: {
          status: 'PROCESSING',
          processingStartedAt: new Date(),
        },
      });

      for (const event of pendingEvents) {
        try {
          await this.processEvent(event);

          // Mark event as PROCESSED
          await prisma.outboxEvent.update({
            where: { id: event.id },
            data: {
              status: 'PROCESSED',
              processedAt: new Date(),
            },
          });
        } catch (err: any) {
          logger.error({ err, eventId: event.id }, 'Failed to process outbox event');
          const isMaxAttempts = (event.attempts || 0) + 1 >= 5;
          await prisma.outboxEvent.update({
            where: { id: event.id },
            data: {
              status: isMaxAttempts ? 'FAILED' : 'PENDING',
              lastError: err.message || 'Unknown processing error',
              attempts: { increment: 1 },
            },
          });
        }
      }
    } catch (err) {
      logger.error({ err }, 'Outbox relay poll cycle encountered error');
    }
  }

  private static async processEvent(event: any): Promise<void> {
    const { id: eventId, eventType, rideId, userId, payload } = event;

    // 1. DRIVER_ASSIGNED Domain Event
    if (eventType === 'DriverAssigned') {
      const { riderPhone, driverName, vehicleModel, licencePlate, otp } = payload;
      if (!riderPhone) return;

      const notification: GenericNotification = {
        id: eventId,
        eventId,
        recipientPhone: riderPhone,
        recipientUserId: userId,
        tripId: rideId,
        template: 'DRIVER_ASSIGNED',
        title: '🚕 Driver Assigned!',
        body: `Your driver *${driverName}* is on the way!\nVehicle: *${vehicleModel}* (${licencePlate})\nPIN/OTP: *${otp}*`,
      };

      await notificationQueue.add(`driver_assigned_${eventId}`, notification);
    }

    // 2. DRIVER_ARRIVED Domain Event
    else if (eventType === 'DriverArrived') {
      const { riderPhone, driverName, vehicleModel, licencePlate } = payload;
      if (!riderPhone) return;

      const notification: GenericNotification = {
        id: eventId,
        eventId,
        recipientPhone: riderPhone,
        recipientUserId: userId,
        tripId: rideId,
        template: 'DRIVER_ARRIVED',
        title: '📍 Driver Has Arrived!',
        body: `Your driver *${driverName}* (${vehicleModel} - ${licencePlate}) has arrived at your pickup location.`,
      };

      await notificationQueue.add(`driver_arrived_${eventId}`, notification);
    }

    // 3. RIDE_COMPLETED Domain Event
    else if (eventType === 'RideCompleted') {
      const { riderPhone, finalFare, pickupAddress, dropoffAddress } = payload;
      if (!riderPhone) return;

      const notification: GenericNotification = {
        id: eventId,
        eventId,
        recipientPhone: riderPhone,
        recipientUserId: userId,
        tripId: rideId,
        template: 'RIDE_COMPLETED',
        title: '✅ Ride Completed!',
        body: `Thank you for riding with Mr. Rideo!\nFinal Fare: *₹${finalFare}*\nFrom: ${pickupAddress}\nTo: ${dropoffAddress}`,
      };

      await notificationQueue.add(`ride_completed_${eventId}`, notification);
    }

    // 4. SOS_ACTIVATED Domain Event (Emergency Location & Details Sharing)
    else if (eventType === 'SOSActivated') {
      const { riderName, riderPhone, currentLat, currentLng, pickupAddress, driverName, vehiclePlate, trackingUrl } = payload;

      // Query active emergency contacts for the rider
      const emergencyContacts = await prisma.emergencyContact.findMany({
        where: { userId, isNotifyWhatsapp: true },
      });

      if (emergencyContacts.length === 0) {
        logger.warn({ userId }, 'SOS activated but no active WhatsApp emergency contacts found for rider.');
        return;
      }

      for (const contact of emergencyContacts) {
        const contactEventId = `${eventId}_${contact.id}`;
        const notification: GenericNotification = {
          id: contactEventId,
          eventId: contactEventId,
          recipientPhone: contact.phone,
          tripId: rideId,
          template: 'SOS_ALERT',
          title: '🚨 EMERGENCY SOS ALERT 🚨',
          body: `*${riderName}* has triggered an SOS alert on Mr. Rideo!\n\nDriver: ${driverName} (${vehiclePlate})\nLive Tracking: ${trackingUrl}\nPickup: ${pickupAddress}`,
          location: currentLat && currentLng ? {
            lat: Number(currentLat),
            lng: Number(currentLng),
            name: `SOS Location of ${riderName}`,
            address: pickupAddress,
          } : undefined,
        };

        await notificationQueue.add(`sos_contact_${contactEventId}`, notification, {
          priority: 1, // Highest priority in BullMQ
        });
      }
    }

    // 5. OTP_VERIFICATION Domain Event
    else if (eventType === 'OtpVerification') {
      const { phone, otp } = payload;
      if (!phone || !otp) return;

      const notification: GenericNotification = {
        id: eventId,
        eventId,
        recipientPhone: phone,
        recipientUserId: userId,
        template: 'OTP_VERIFICATION',
        title: '🔐 Verification Code',
        body: `Your Mr. Rideo verification code is: *${otp}*\nValid for 5 minutes. Do not share this code with anyone.`,
      };

      await notificationQueue.add(`otp_${eventId}`, notification, { priority: 1 });
    }

    // 6. ACCOUNT_SUSPENDED Domain Event
    else if (eventType === 'AccountSuspended') {
      const { phone, name, reason } = payload;
      if (!phone) return;

      const notification: GenericNotification = {
        id: eventId,
        eventId,
        recipientPhone: phone,
        recipientUserId: userId,
        template: 'ACCOUNT_SUSPENDED',
        title: '⚠️ Account Suspended',
        body: `Hello *${name || 'User'}*,\nYour Mr. Rideo account has been suspended by administration.\nReason: ${reason || 'Policy Violation'}\nIf you believe this is an error, please contact support.`,
      };

      await notificationQueue.add(`account_suspended_${eventId}`, notification);
    }

    // 7. KYC_APPROVED Domain Event
    else if (eventType === 'KycApproved') {
      const { phone, name } = payload;
      if (!phone) return;

      const notification: GenericNotification = {
        id: eventId,
        eventId,
        recipientPhone: phone,
        recipientUserId: userId,
        template: 'KYC_APPROVED',
        title: '🎉 Partner Account Approved!',
        body: `Congratulations *${name || 'Partner'}*! Your driver profile & KYC documents have been approved by Mr. Rideo admin. You can now go ONLINE and start accepting ride requests!`,
      };

      await notificationQueue.add(`kyc_approved_${eventId}`, notification);
    }

    // 8. KYC_REJECTED Domain Event
    else if (eventType === 'KycRejected') {
      const { phone, name, reason } = payload;
      if (!phone) return;

      const notification: GenericNotification = {
        id: eventId,
        eventId,
        recipientPhone: phone,
        recipientUserId: userId,
        template: 'KYC_REJECTED',
        title: '❌ KYC Verification Status',
        body: `Hello *${name || 'Partner'}*,\nYour driver profile/KYC document verification was not approved.\nReason: ${reason || 'Document re-upload required'}\nPlease log in to your app to re-upload clear document photos.`,
      };

      await notificationQueue.add(`kyc_rejected_${eventId}`, notification);
    }

    // 9. SUPPORT_MESSAGE_RECEIVED Domain Event
    else if (eventType === 'SupportMessageReceived') {
      const { phone, subject, message, senderRole } = payload;

      const notification: GenericNotification = {
        id: eventId,
        eventId,
        recipientPhone: phone || '',
        recipientUserId: userId,
        template: 'SUPPORT_MESSAGE',
        title: `💬 New Support Reply (${subject || 'Ticket'})`,
        body: `Support (${senderRole}): ${message}`,
      };

      await notificationQueue.add(`support_msg_${eventId}`, notification);
    }

    // 10. CUSTOM_BROADCAST Domain Event (Personalized Admin Pushes & Announcements)
    else if (eventType === 'CustomBroadcast') {
      const { phone, title, body, mediaUrl } = payload;
      let targetUserId = userId;
      if (!targetUserId && phone) {
        const u = await prisma.user.findUnique({ where: { phone } });
        if (u) targetUserId = u.id;
      }

      const notification: GenericNotification = {
        id: eventId,
        eventId,
        recipientPhone: phone || '',
        recipientUserId: targetUserId || undefined,
        template: 'CUSTOM_BROADCAST',
        title: title || '📢 Announcement from Mr. Rideo',
        body: body || '',
        mediaUrl,
      };

      await notificationQueue.add(`custom_broadcast_${eventId}`, notification);
    }
  }

  private static async recoverStuckEvents(): Promise<void> {
    try {
      const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
      const recovered = await prisma.outboxEvent.updateMany({
        where: {
          status: 'PROCESSING',
          processingStartedAt: { lt: fiveMinutesAgo },
          attempts: { lt: 5 },
        },
        data: {
          status: 'PENDING',
          attempts: { increment: 1 },
          lastError: `Auto-recovered at ${new Date().toISOString()} from stuck PROCESSING state after 5m timeout`,
        },
      });

      if (recovered.count > 0) {
        logger.warn({ count: recovered.count, timestamp: new Date().toISOString() }, '⚠️ Auto-recovered stuck PROCESSING outbox events back to PENDING');
      }

      // Mark exhausted events (attempts >= 5) stuck in PROCESSING as FAILED
      const exhausted = await prisma.outboxEvent.updateMany({
        where: {
          status: 'PROCESSING',
          processingStartedAt: { lt: fiveMinutesAgo },
          attempts: { gte: 5 },
        },
        data: {
          status: 'FAILED',
          lastError: `Exhausted max recovery attempts (>= 5) at ${new Date().toISOString()}`,
        },
      });

      if (exhausted.count > 0) {
        logger.error({ count: exhausted.count }, '❌ Outbox events marked as FAILED after exhausting max recovery attempts');
      }
    } catch (err) {
      logger.error({ err }, 'Error during stuck outbox event recovery cycle');
    }
  }
}
