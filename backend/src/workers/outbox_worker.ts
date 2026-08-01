import { Worker, Job, Queue } from 'bullmq';
import { prisma } from '../shared/prisma';
import { logger } from '../shared/logger';
import { eventBus } from '../shared/event_bus';

/**
 * Outbox Worker — BullMQ-based guaranteed delivery processor.
 *
 * This replaces polling-based outbox relay with a scheduled repeatable job.
 * Every 2 seconds, it:
 *   1. SELECT pending OutboxEvent rows (FOR UPDATE SKIP LOCKED)
 *   2. Routes each event to the appropriate handler (event bus / notification queue)
 *   3. Marks events as PROCESSED or increments retry count
 *   4. Dead-letters events exceeding maxAttempts
 *
 * The existing OutboxRelayWorker (setInterval-based) remains as fallback.
 * Feature flag OUTBOX_BULLMQ controls which one is active.
 */

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
const connection = { url: redisUrl };

// Queue for outbox processing
export const outboxQueue = new Queue('outbox-processor', {
  connection,
  defaultJobOptions: {
    removeOnComplete: true,
    removeOnFail: false,
  },
});

/**
 * Schedule the repeatable outbox poll job.
 * Call this once at startup.
 */
export async function startOutboxWorker(): Promise<void> {
  // Remove any existing repeatable jobs to prevent duplicates
  const existing = await outboxQueue.getRepeatableJobs();
  for (const job of existing) {
    await outboxQueue.removeRepeatableByKey(job.key);
  }

  // Schedule outbox poll every 2 seconds
  await outboxQueue.add(
    'outbox-poll',
    {},
    {
      repeat: { every: 2000 },
      jobId: 'outbox-poll-repeatable',
    },
  );

  logger.info('BullMQ Outbox Worker scheduled (polling every 2s)');
}

/**
 * The actual BullMQ worker that processes the outbox poll job.
 */
export const outboxWorker = new Worker(
  'outbox-processor',
  async (job: Job) => {
    if (job.name !== 'outbox-poll') return;
    await pollAndProcessOutbox();
  },
  {
    connection,
    concurrency: 1, // Single-threaded polling to avoid races
    limiter: {
      max: 1,
      duration: 1000,
    },
  },
);

outboxWorker.on('failed', (job, err) => {
  logger.error({ jobId: job?.id, err }, 'Outbox poll job failed');
});

/**
 * Core outbox processing logic.
 * Uses FOR UPDATE SKIP LOCKED for multi-replica safety.
 */
async function pollAndProcessOutbox(): Promise<void> {
  try {
    // Recovery: reset stuck PROCESSING events (older than 5 min)
    await recoverStuckEvents();

    // Fetch pending events with row-level locking
    const pendingEvents: any[] = await prisma.$queryRaw`
      SELECT id, event_type AS "eventType", event_version AS "eventVersion",
             ride_id AS "rideId", user_id AS "userId", correlation_id AS "correlationId",
             payload, attempts, max_attempts AS "maxAttempts"
      FROM notification.outbox_events
      WHERE status = 'PENDING' AND attempts < max_attempts
      ORDER BY created_at ASC
      LIMIT 20
      FOR UPDATE SKIP LOCKED;
    `;

    if (!pendingEvents || pendingEvents.length === 0) return;

    const eventIds = pendingEvents.map((e: any) => e.id);

    // Mark as PROCESSING atomically
    await prisma.outboxEvent.updateMany({
      where: { id: { in: eventIds } },
      data: {
        status: 'PROCESSING',
        processingStartedAt: new Date(),
      },
    });

    for (const event of pendingEvents) {
      try {
        // Emit to the event bus for downstream handlers
        eventBus.emit(`outbox.${event.eventType}`, {
          eventId: event.id,
          eventType: event.eventType,
          rideId: event.rideId,
          userId: event.userId,
          correlationId: event.correlationId,
          payload: event.payload,
        });

        // Mark as PROCESSED
        await prisma.outboxEvent.update({
          where: { id: event.id },
          data: {
            status: 'PROCESSED',
            processedAt: new Date(),
          },
        });
      } catch (err: any) {
        logger.error({ err, eventId: event.id, eventType: event.eventType }, 'Failed to process outbox event');
        const newAttempts = (event.attempts || 0) + 1;
        const isExhausted = newAttempts >= (event.maxAttempts || 5);

        await prisma.outboxEvent.update({
          where: { id: event.id },
          data: {
            status: isExhausted ? 'DEAD_LETTERED' : 'PENDING',
            lastError: err.message || 'Unknown processing error',
            attempts: { increment: 1 },
            ...(isExhausted ? { deadLetteredAt: new Date() } : {}),
          },
        });

        if (isExhausted) {
          logger.error(
            { eventId: event.id, eventType: event.eventType, attempts: newAttempts },
            'Outbox event dead-lettered after exhausting max attempts',
          );
        }
      }
    }
  } catch (err) {
    logger.error({ err }, 'Outbox worker poll cycle encountered error');
  }
}

/**
 * Recover events stuck in PROCESSING for more than 5 minutes.
 */
async function recoverStuckEvents(): Promise<void> {
  try {
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);

    // Recover retryable stuck events
    const recovered = await prisma.outboxEvent.updateMany({
      where: {
        status: 'PROCESSING',
        processingStartedAt: { lt: fiveMinutesAgo },
        attempts: { lt: 5 },
      },
      data: {
        status: 'PENDING',
        attempts: { increment: 1 },
        lastError: `Auto-recovered from stuck PROCESSING at ${new Date().toISOString()}`,
      },
    });

    if (recovered.count > 0) {
      logger.warn({ count: recovered.count }, 'Auto-recovered stuck PROCESSING outbox events');
    }

    // Dead-letter exhausted stuck events
    const exhausted = await prisma.outboxEvent.updateMany({
      where: {
        status: 'PROCESSING',
        processingStartedAt: { lt: fiveMinutesAgo },
        attempts: { gte: 5 },
      },
      data: {
        status: 'DEAD_LETTERED',
        deadLetteredAt: new Date(),
        lastError: `Dead-lettered after stuck PROCESSING at ${new Date().toISOString()}`,
      },
    });

    if (exhausted.count > 0) {
      logger.error({ count: exhausted.count }, 'Outbox events dead-lettered after exhausting retries while stuck');
    }
  } catch (err) {
    logger.error({ err }, 'Error during outbox stuck event recovery');
  }
}
