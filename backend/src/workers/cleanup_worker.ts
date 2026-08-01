import { Worker, Job, Queue } from 'bullmq';
import { prisma } from '../shared/prisma';
import { logger } from '../shared/logger';
import { redisClient } from '../shared/redis';

/**
 * Cleanup Worker — Self-healing background cron.
 *
 * Runs every 5 minutes via BullMQ repeatable job. Responsibilities:
 *   1. Expire stale Redis dispatch offers (dispatch_offer:* keys past expiresAt)
 *   2. Recover trips stuck in REQUESTED status for >2 minutes without active dispatch
 *   3. Clean up expired idempotency keys (handled by Redis TTL, but this is a safety net)
 *   4. Log operational metrics (pending outbox events, stuck trips)
 */

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
const connection = { url: redisUrl };

export const cleanupQueue = new Queue('cleanup-worker', {
  connection,
  defaultJobOptions: {
    removeOnComplete: true,
    removeOnFail: false,
  },
});

/**
 * Schedule the repeatable cleanup job. Call once at startup.
 */
export async function startCleanupWorker(): Promise<void> {
  // Remove any existing repeatable jobs
  const existing = await cleanupQueue.getRepeatableJobs();
  for (const job of existing) {
    await cleanupQueue.removeRepeatableByKey(job.key);
  }

  // Schedule cleanup every 5 minutes
  await cleanupQueue.add(
    'cleanup-cycle',
    {},
    {
      repeat: { every: 5 * 60 * 1000 }, // 5 minutes
      jobId: 'cleanup-repeatable',
    },
  );

  logger.info('BullMQ Cleanup Worker scheduled (every 5 minutes)');
}

export const cleanupWorker = new Worker(
  'cleanup-worker',
  async (job: Job) => {
    if (job.name !== 'cleanup-cycle') return;
    await runCleanupCycle();
  },
  {
    connection,
    concurrency: 1,
  },
);

cleanupWorker.on('failed', (job, err) => {
  logger.error({ jobId: job?.id, err }, 'Cleanup worker job failed');
});

async function runCleanupCycle(): Promise<void> {
  const cycleStart = Date.now();
  logger.info('Starting cleanup cycle...');

  try {
    // 1. Expire stale Redis dispatch offers
    await expireStaleDispatchOffers();

    // 2. Recover stuck trips
    await recoverStuckTrips();

    // 3. Log operational metrics
    await logOperationalMetrics();

    logger.info({ durationMs: Date.now() - cycleStart }, 'Cleanup cycle completed');
  } catch (err) {
    logger.error({ err }, 'Cleanup cycle failed');
  }
}

/**
 * Remove Redis dispatch_offer:* keys that have expired but weren't cleaned up.
 * This handles the case where the dispatch timeout worker failed to fire.
 */
async function expireStaleDispatchOffers(): Promise<void> {
  try {
    const keys = await redisClient.keys('dispatch_offer:*');
    let expiredCount = 0;

    for (const key of keys) {
      const offer = await redisClient.hgetall(key);
      if (offer.expiresAt) {
        const expiresAt = new Date(offer.expiresAt).getTime();
        if (Date.now() > expiresAt + 30000) { // 30s grace period
          await redisClient.del(key);
          expiredCount++;
        }
      }
    }

    if (expiredCount > 0) {
      logger.warn({ count: expiredCount }, 'Cleaned up stale dispatch offer Redis keys');
    }
  } catch (err) {
    logger.error({ err }, 'Error cleaning up stale dispatch offers');
  }
}

/**
 * Recover trips stuck in REQUESTED status for >2 minutes.
 * These may be trips where the matching process crashed or no drivers were found.
 */
async function recoverStuckTrips(): Promise<void> {
  try {
    const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000);

    const stuckTrips = await prisma.trip.findMany({
      where: {
        status: 'REQUESTED',
        driverId: null,
        createdAt: { lt: twoMinutesAgo },
      },
      select: { id: true, createdAt: true, status: true, driverId: true },
      take: 50,
    });

    if (stuckTrips.length > 0) {
      const { MatchingService } = await import('../modules/matching');

      for (const trip of stuckTrips) {
        // Double-check no active Redis offer key exists
        const hasActiveOffer = await redisClient.exists(`dispatch_offer:${trip.id}`);
        if (hasActiveOffer === 1) continue;

        // Check if trip reached max dispatch attempts
        const attemptCount = await prisma.dispatchAttempt.count({ where: { tripId: trip.id } });
        if (attemptCount >= 10) {
          logger.warn({ tripId: trip.id, attemptCount }, 'Stuck trip reached max attempts, skipping auto-rematch');
          continue;
        }

        logger.warn({ tripId: trip.id, attemptCount }, 'Recovering stuck REQUESTED trip via auto-rematch...');
        await MatchingService.dispatchTrip(trip.id, attemptCount + 1).catch((err) =>
          logger.error({ err, tripId: trip.id }, 'Re-dispatch recovery failed for stuck trip')
        );
      }
    }
  } catch (err) {
    logger.error({ err }, 'Error recovering stuck trips');
  }
}

/**
 * Log operational KPIs for monitoring dashboards.
 */
async function logOperationalMetrics(): Promise<void> {
  try {
    const [pendingOutbox, failedOutbox, deadLettered, activeTrips] = await Promise.all([
      prisma.outboxEvent.count({ where: { status: 'PENDING' } }),
      prisma.outboxEvent.count({ where: { status: 'FAILED' } }),
      prisma.outboxEvent.count({ where: { status: 'DEAD_LETTERED' } }),
      prisma.trip.count({ where: { status: { in: ['REQUESTED', 'ASSIGNED', 'ARRIVED', 'IN_PROGRESS'] } } }),
    ]);

    logger.info(
      {
        metrics: {
          outbox: { pending: pendingOutbox, failed: failedOutbox, deadLettered },
          trips: { active: activeTrips },
        },
      },
      'Operational metrics snapshot',
    );
  } catch (err) {
    logger.error({ err }, 'Error collecting operational metrics');
  }
}
