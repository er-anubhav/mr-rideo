import { logger } from '../shared/logger';
import { FeatureFlags } from '../shared/feature_flags';
import './trip_workers';

// BullMQ-based workers (imported for side-effect registration)
import { startOutboxWorker } from './outbox_worker';
import { startCleanupWorker } from './cleanup_worker';

/**
 * Initialize all background workers.
 * Feature flags control which workers are active.
 */
export async function initializeWorkers(): Promise<void> {
  logger.info('Initializing BullMQ workers...');

  // Always start cleanup worker (operational health)
  await startCleanupWorker();

  // Outbox BullMQ worker — gated by feature flag
  const outboxBullMQ = await FeatureFlags.isEnabled('OUTBOX_BULLMQ');
  if (outboxBullMQ) {
    await startOutboxWorker();
    logger.info('BullMQ Outbox Worker ENABLED (OUTBOX_BULLMQ=true)');
  } else {
    logger.info('BullMQ Outbox Worker DISABLED — using setInterval-based OutboxRelayWorker');
  }

  logger.info('BullMQ workers successfully initialized and listening for jobs.');
}
