"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.initializeWorkers = initializeWorkers;
const logger_1 = require("../shared/logger");
const feature_flags_1 = require("../shared/feature_flags");
require("./trip_workers");
// BullMQ-based workers (imported for side-effect registration)
const outbox_worker_1 = require("./outbox_worker");
const cleanup_worker_1 = require("./cleanup_worker");
/**
 * Initialize all background workers.
 * Feature flags control which workers are active.
 */
async function initializeWorkers() {
    logger_1.logger.info('Initializing BullMQ workers...');
    // Always start cleanup worker (operational health)
    await (0, cleanup_worker_1.startCleanupWorker)();
    // Outbox BullMQ worker — gated by feature flag
    const outboxBullMQ = await feature_flags_1.FeatureFlags.isEnabled('OUTBOX_BULLMQ');
    if (outboxBullMQ) {
        await (0, outbox_worker_1.startOutboxWorker)();
        logger_1.logger.info('BullMQ Outbox Worker ENABLED (OUTBOX_BULLMQ=true)');
    }
    else {
        logger_1.logger.info('BullMQ Outbox Worker DISABLED — using setInterval-based OutboxRelayWorker');
    }
    logger_1.logger.info('BullMQ workers successfully initialized and listening for jobs.');
}
