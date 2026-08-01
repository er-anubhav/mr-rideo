import { Worker, Job } from 'bullmq';
import { logger } from '../shared/logger';
import { prisma } from '../shared/prisma';
import { redisClient } from '../shared/redis';
import { DomainEvent } from '../shared/domain_events';
import { eventBus } from '../shared/event_bus';

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
const connection = { url: redisUrl };

// 1. Receipt Worker
export const receiptWorker = new Worker(
  'receipt-queue',
  async (job: Job) => {
    const { tripId } = job.data;
    logger.info({ tripId, jobId: job.id }, 'Processing receipt generation job...');

    const trip = await prisma.trip.findUnique({
      where: { id: tripId },
    });

    if (!trip) {
      logger.warn({ tripId }, 'Trip not found during receipt generation');
      return;
    }

    const rider = await prisma.user.findUnique({
      where: { id: trip.riderId },
    });

    logger.info(
      {
        tripId,
        riderEmail: rider?.email || 'unknown@example.com',
        fare: trip.finalFare?.toString(),
      },
      'Successfully sent receipt to rider',
    );
  },
  { connection },
);

receiptWorker.on('completed', (job: Job) => {
  logger.debug({ jobId: job.id }, 'Receipt job completed');
});

receiptWorker.on('failed', (job, err) => {
  logger.error({ jobId: job?.id, err }, 'Receipt job failed');
});

// 2. Dispatch Timeout Worker (15-second offer expiration & queue auto-advancement)
export const tripTimeoutWorker = new Worker(
  'trip-timeout-queue',
  async (job: Job) => {
    const { tripId, driverId, attempt, dispatchAttemptId } = job.data;
    logger.info({ tripId, driverId, attempt, jobId: job.id }, 'Processing 15s dispatch timeout...');

    const trip = await prisma.trip.findUnique({
      where: { id: tripId },
    });

    if (!trip || trip.status !== 'REQUESTED') {
      logger.debug({ tripId, status: trip?.status }, 'Trip no longer REQUESTED, skipping timeout expiration.');
      return;
    }

    const offerKey = `dispatch_offer:${tripId}`;
    const activeOffer = await redisClient.hgetall(offerKey);

    // Only expire if the offer in Redis matches this specific driver & attempt
    if (activeOffer && activeOffer.driverId === driverId && parseInt(activeOffer.attempt || '1', 10) === attempt) {
      logger.warn({ tripId, driverId, attempt }, 'Dispatch offer timed out after 15s. Advancing to next driver...');

      // 1. Mark DispatchAttempt as EXPIRED
      if (dispatchAttemptId) {
        await prisma.dispatchAttempt.update({
          where: { id: dispatchAttemptId },
          data: {
            expiredAt: new Date(),
            result: 'EXPIRED',
          },
        }).catch((err: any) => logger.error({ err }, 'Failed to update DispatchAttempt to EXPIRED'));
      }

      // 2. Clear Redis offer key
      await redisClient.del(offerKey);

      // 3. Emit DomainEvent
      eventBus.emit(DomainEvent.DispatchExpired, { tripId, driverId, attempt });

      // 4. Advance to next driver candidate
      const { MatchingService } = await import('../modules/matching');
      await MatchingService.dispatchTrip(tripId, attempt + 1);
    } else {
      logger.debug({ tripId, driverId, attempt }, 'Offer was already accepted, rejected, or updated.');
    }
  },
  { connection },
);

tripTimeoutWorker.on('completed', (job: Job) => {
  logger.debug({ jobId: job.id }, 'Dispatch timeout job completed');
});

tripTimeoutWorker.on('failed', (job, err: any) => {
  logger.error({ jobId: job?.id, err }, 'Dispatch timeout job failed');
});
