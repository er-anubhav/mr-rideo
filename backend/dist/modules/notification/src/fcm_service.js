"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.FcmService = void 0;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const app_1 = require("firebase-admin/app");
const messaging_1 = require("firebase-admin/messaging");
const config_1 = require("../../../shared/config");
const logger_1 = require("../../../shared/logger");
const prisma_1 = require("../../../shared/prisma");
const trace_context_1 = require("../../../shared/trace_context");
let isInitialized = false;
try {
    let rawJson = null;
    const defaultKeyPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH || path_1.default.join(process.cwd(), 'firebase-service-account.json');
    if (fs_1.default.existsSync(defaultKeyPath)) {
        try {
            rawJson = JSON.parse(fs_1.default.readFileSync(defaultKeyPath, 'utf8'));
        }
        catch (e) {
            logger_1.logger.error({ err: e }, 'Failed to parse firebase-service-account.json file');
        }
    }
    if (!rawJson && process.env.FIREBASE_SERVICE_ACCOUNT_BASE64) {
        const jsonStr = Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_BASE64.trim(), 'base64').toString('utf8');
        rawJson = JSON.parse(jsonStr);
    }
    else if (!rawJson && process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
        rawJson = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    }
    else if (!rawJson &&
        config_1.config.FIREBASE_PROJECT_ID &&
        config_1.config.FIREBASE_CLIENT_EMAIL &&
        config_1.config.FIREBASE_PRIVATE_KEY) {
        rawJson = {
            project_id: config_1.config.FIREBASE_PROJECT_ID,
            client_email: config_1.config.FIREBASE_CLIENT_EMAIL,
            private_key: config_1.config.FIREBASE_PRIVATE_KEY,
        };
    }
    if (rawJson) {
        (0, app_1.initializeApp)({
            credential: (0, app_1.cert)(rawJson),
        });
        isInitialized = true;
        logger_1.logger.info(`Firebase Admin initialized successfully for project: ${rawJson.project_id || rawJson.projectId}`);
    }
    else {
        logger_1.logger.warn('Firebase Admin credentials missing. Push notifications are disabled.');
    }
}
catch (err) {
    logger_1.logger.error(err, 'Failed to initialize Firebase Admin');
}
class FcmService {
    static isConfigured() {
        return isInitialized;
    }
    /**
     * Sends a push notification to all active devices of a user.
     */
    static async sendPushNotification(userId, title, body, data) {
        if (!isInitialized) {
            return { success: false, sentCount: 0, reason: 'Firebase Admin SDK not initialized on server' };
        }
        try {
            const devices = await prisma_1.prisma.userDevice.findMany({
                where: { userId, isActive: true },
            });
            if (devices.length === 0) {
                return { success: false, sentCount: 0, reason: 'No active device registered for user' };
            }
            const validDevices = devices.filter((d) => d.fcmToken && !d.fcmToken.startsWith('fcm_dev_'));
            logger_1.logger.info({ userId, totalDevices: devices.length, validCount: validDevices.length, tokens: validDevices.map(d => d.fcmToken) }, '[FCM Debug] Found active devices');
            if (validDevices.length === 0) {
                logger_1.logger.info({ userId }, '[FCM] User has no valid Google FCM registration token (placeholder fcm_dev_ tokens filtered).');
                return {
                    success: false,
                    sentCount: 0,
                    reason: 'Device uses placeholder fcm_dev_ token (runs on emulator/dev without Google Play Services FCM token)',
                };
            }
            const tokens = validDevices.map((d) => d.fcmToken);
            const activeTrace = (0, trace_context_1.getTraceContext)();
            const traceData = {};
            if (activeTrace) {
                if (activeTrace.traceId)
                    traceData.trace_id = activeTrace.traceId;
                if (activeTrace.commandId)
                    traceData.command_id = activeTrace.commandId;
                if (activeTrace.eventId)
                    traceData.event_id = activeTrace.eventId;
                if (activeTrace.tripId)
                    traceData.trip_id = activeTrace.tripId;
            }
            const mergedData = {
                ...(data || {}),
                ...traceData,
            };
            const message = {
                tokens,
                notification: {
                    title,
                    body,
                },
                android: {
                    priority: 'high',
                    notification: {
                        sound: 'default',
                        channelId: 'high_importance_channel',
                        priority: 'high',
                    },
                },
                apns: {
                    payload: {
                        aps: {
                            sound: 'default',
                            contentAvailable: true,
                        },
                    },
                },
                data: mergedData,
            };
            const response = await (0, messaging_1.getMessaging)().sendEachForMulticast(message);
            logger_1.logger.info({ userId, successCount: response.successCount, failureCount: response.failureCount, responses: response.responses }, '[FCM Debug] Multicast response received');
            // Cleanup stale tokens
            const staleTokenIds = [];
            response.responses.forEach((res, idx) => {
                if (!res.success) {
                    const error = res.error?.code;
                    if (error === 'messaging/invalid-registration-token' ||
                        error === 'messaging/registration-token-not-registered') {
                        staleTokenIds.push(devices[idx].id);
                    }
                }
            });
            if (staleTokenIds.length > 0) {
                await prisma_1.prisma.userDevice.updateMany({
                    where: { id: { in: staleTokenIds } },
                    data: { isActive: false },
                });
                logger_1.logger.info(`Cleaned up ${staleTokenIds.length} stale FCM tokens for user ${userId}`);
            }
            return { success: true, sentCount: response.successCount };
        }
        catch (err) {
            logger_1.logger.error({ err, userId }, 'Failed to send FCM push notification');
            return { success: false, sentCount: 0, reason: err.message };
        }
    }
}
exports.FcmService = FcmService;
