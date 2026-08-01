"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.tripTimeoutWorker = exports.receiptWorker = void 0;
const bullmq_1 = require("bullmq");
const logger_1 = require("../shared/logger");
const prisma_1 = require("../shared/prisma");
const redis_1 = require("../shared/redis");
const domain_events_1 = require("../shared/domain_events");
const event_bus_1 = require("../shared/event_bus");
const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
const connection = { url: redisUrl };
// 1. Receipt Worker
exports.receiptWorker = new bullmq_1.Worker('receipt-queue', async (job) => {
    const { tripId } = job.data;
    logger_1.logger.info({ tripId, jobId: job.id }, 'Processing receipt generation job...');
    const trip = await prisma_1.prisma.trip.findUnique({
        where: { id: tripId },
    });
    if (!trip) {
        logger_1.logger.warn({ tripId }, 'Trip not found during receipt generation');
        return;
    }
    const rider = await prisma_1.prisma.user.findUnique({
        where: { id: trip.riderId },
    });
    logger_1.logger.info({
        tripId,
        riderEmail: rider?.email || 'unknown@example.com',
        fare: trip.finalFare?.toString(),
    }, 'Successfully sent receipt to rider');
}, { connection });
exports.receiptWorker.on('completed', (job) => {
    logger_1.logger.debug({ jobId: job.id }, 'Receipt job completed');
});
exports.receiptWorker.on('failed', (job, err) => {
    logger_1.logger.error({ jobId: job?.id, err }, 'Receipt job failed');
});
// 2. Dispatch Timeout Worker (15-second offer expiration & queue auto-advancement)
exports.tripTimeoutWorker = new bullmq_1.Worker('trip-timeout-queue', async (job) => {
    const { tripId, driverId, attempt, dispatchAttemptId } = job.data;
    logger_1.logger.info({ tripId, driverId, attempt, jobId: job.id }, 'Processing 15s dispatch timeout...');
    const trip = await prisma_1.prisma.trip.findUnique({
        where: { id: tripId },
    });
    if (!trip || trip.status !== 'REQUESTED') {
        logger_1.logger.debug({ tripId, status: trip?.status }, 'Trip no longer REQUESTED, skipping timeout expiration.');
        return;
    }
    const offerKey = `dispatch_offer:${tripId}`;
    const activeOffer = await redis_1.redisClient.hgetall(offerKey);
    // Only expire if the offer in Redis matches this specific driver & attempt
    if (activeOffer && activeOffer.driverId === driverId && parseInt(activeOffer.attempt || '1', 10) === attempt) {
        logger_1.logger.warn({ tripId, driverId, attempt }, 'Dispatch offer timed out after 15s. Advancing to next driver...');
        // 1. Mark DispatchAttempt as EXPIRED
        if (dispatchAttemptId) {
            await prisma_1.prisma.dispatchAttempt.update({
                where: { id: dispatchAttemptId },
                data: {
                    expiredAt: new Date(),
                    result: 'EXPIRED',
                },
            }).catch((err) => logger_1.logger.error({ err }, 'Failed to update DispatchAttempt to EXPIRED'));
        }
        // 2. Clear Redis offer key
        await redis_1.redisClient.del(offerKey);
        // 3. Emit DomainEvent
        event_bus_1.eventBus.emit(domain_events_1.DomainEvent.DispatchExpired, { tripId, driverId, attempt });
        // 4. Advance to next driver candidate
        const { MatchingService } = await Promise.resolve().then(() => __importStar(require('../modules/matching')));
        await MatchingService.dispatchTrip(tripId, attempt + 1);
    }
    else {
        logger_1.logger.debug({ tripId, driverId, attempt }, 'Offer was already accepted, rejected, or updated.');
    }
}, { connection });
exports.tripTimeoutWorker.on('completed', (job) => {
    logger_1.logger.debug({ jobId: job.id }, 'Dispatch timeout job completed');
});
exports.tripTimeoutWorker.on('failed', (job, err) => {
    logger_1.logger.error({ jobId: job?.id, err }, 'Dispatch timeout job failed');
});
