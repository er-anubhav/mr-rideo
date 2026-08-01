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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createServer = createServer;
const fastify_1 = __importDefault(require("fastify"));
const cors_1 = __importDefault(require("@fastify/cors"));
const websocket_1 = __importDefault(require("@fastify/websocket"));
const logger_1 = require("./shared/logger");
const auth_1 = require("./modules/auth");
const trip_1 = require("./modules/trip");
const notification_1 = require("./modules/notification");
const matching_1 = require("./modules/matching");
const errors_1 = require("./shared/errors");
const error_normalizer_1 = require("./shared/error_normalizer");
const config_1 = require("./shared/config");
const redis_1 = require("./shared/redis");
const prisma_1 = require("./shared/prisma");
const auth_2 = require("./modules/auth");
const outbox_relay_1 = require("./modules/notification/outbox/outbox_relay");
const connection_manager_1 = require("./modules/notification/whatsapp/connection_manager");
const whatsapp_admin_routes_1 = require("./modules/notification/routes/whatsapp_admin_routes");
async function createServer() {
    notification_1.PubSubService.initialize();
    // Initialize WhatsApp Baileys connection and Outbox Relay Worker
    connection_manager_1.WhatsAppConnectionManager.getInstance().initialize().catch((err) => {
        logger_1.logger.error({ err }, 'Failed to initialize WhatsApp ConnectionManager on boot');
    });
    outbox_relay_1.OutboxRelayWorker.start(3000);
    // Start background matching worker (every 3 seconds)
    const matchingInterval = setInterval(() => {
        matching_1.MatchingService.dispatchPendingTrips().catch((err) => {
            logger_1.logger.error({ err }, 'Error in background dispatchPendingTrips');
        });
    }, 3000);
    matchingInterval.unref();
    // On startup, clear any stale driver Redis data from before this process started.
    // This prevents ghost drivers (in Redis but no socket in memoryStore) from receiving dispatches.
    try {
        const staleKeys = await redis_1.redisClient.keys('driver:data:*');
        if (staleKeys.length > 0) {
            await redis_1.redisClient.del(...staleKeys);
        }
        await redis_1.redisClient.del('drivers:geo');
        logger_1.logger.info({ cleared: staleKeys.length }, 'Cleared stale driver Redis data on startup');
    }
    catch (e) {
        logger_1.logger.warn({ e }, 'Could not clear stale driver data on startup');
    }
    const server = (0, fastify_1.default)({
        logger: false, // Use our custom Pino logger
        bodyLimit: 25 * 1024 * 1024, // 25MB body limit for image uploads
        keepAliveTimeout: 60000, // 60s keep-alive
        connectionTimeout: 60000,
    });
    server.server.headersTimeout = 65000; // 65s (headersTimeout > keepAliveTimeout)
    server.server.requestTimeout = 60000;
    server.addHook('onClose', async () => {
        clearInterval(matchingInterval);
        outbox_relay_1.OutboxRelayWorker.stop();
        await prisma_1.prisma.$disconnect().catch(() => { });
    });
    // Register OpenAPI / Swagger ProblemDetails schema component
    server.addSchema({
        $id: 'ProblemDetails',
        type: 'object',
        properties: {
            type: { type: 'string', example: 'about:blank' },
            title: { type: 'string', example: 'Too Many Requests' },
            status: { type: 'integer', example: 429 },
            detail: { type: 'string', example: 'Rate limit exceeded, retry in 1 minute' },
            instance: { type: 'string', example: '/api/admin/kyc/pending' },
            invalidParams: {
                type: 'array',
                items: {
                    type: 'object',
                    properties: {
                        name: { type: 'string' },
                        reason: { type: 'string' },
                    },
                },
            },
        },
    });
    // Incoming HTTP request hook with correlation ID and user tracking
    server.addHook('onRequest', async (req) => {
        const userId = req.user?.userId || 'anonymous';
        logger_1.logger.info({
            requestId: req.id,
            userId,
            method: req.method,
            url: req.url,
            ip: req.ip,
        }, 'Incoming HTTP request');
    });
    // Response completion hook
    server.addHook('onResponse', async (req, reply) => {
        const userId = req.user?.userId || 'anonymous';
        logger_1.logger.info({
            requestId: req.id,
            userId,
            method: req.method,
            url: req.url,
            status: reply.statusCode,
            responseTime: reply.elapsedTime,
        }, 'HTTP response sent');
    });
    // Enable CORS with full preflight and header support
    await server.register(cors_1.default, {
        origin: true,
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin', 'x-request-id', 'x-client-version'],
        exposedHeaders: ['Content-Type', 'Authorization', 'x-ratelimit-limit', 'x-ratelimit-remaining', 'x-ratelimit-reset', 'retry-after'],
        credentials: true,
    });
    // Enable Rate Limiting with route-specific policies and health exemptions
    if (config_1.config.ENABLE_RATE_LIMIT) {
        await server.register(Promise.resolve().then(() => __importStar(require('@fastify/rate-limit'))), {
            global: true,
            redis: redis_1.redisClient,
            allowList: (req) => {
                const url = req.url;
                return url === '/health' || url === '/api/health' || url.startsWith('/health?') || url.startsWith('/api/health?');
            },
            max: (req) => {
                const url = req.url;
                if (url.startsWith('/api/admin/'))
                    return 1000;
                if (url.startsWith('/api/auth/login') || url.startsWith('/api/auth/otp'))
                    return 20;
                return 100;
            },
            timeWindow: '1 minute',
            errorResponseBuilder: (request, context) => {
                return new errors_1.TooManyRequestsError(`Rate limit exceeded, retry in ${context.after} time units`, request.url);
            },
        });
    }
    // Enable WebSockets
    await server.register(websocket_1.default, {
        options: {
            maxPayload: 1048576, // 1MB
        },
    });
    // Global Error Handler following RFC 7807 problem details specifications
    server.setErrorHandler((error, request, reply) => {
        const problem = (0, error_normalizer_1.normalizeError)(error, request.url);
        const userId = request.user?.userId || 'anonymous';
        const logPayload = {
            requestId: request.id,
            userId,
            ip: request.ip,
            method: request.method,
            url: request.url,
            status: problem.status,
            title: problem.title,
            detail: problem.detail,
            responseTime: reply.elapsedTime,
        };
        if (problem.status >= 500) {
            logger_1.logger.error({ ...logPayload, err: error, stack: error.stack }, `Server error handling ${request.url}`);
        }
        else {
            logger_1.logger.warn(logPayload, `Client operational error handling ${request.url}`);
        }
        return reply
            .code(problem.status)
            .type('application/problem+json')
            .send(problem);
    });
    function getGitCommitInfo() {
        let commit = process.env.GIT_COMMIT || '8d7a9f2';
        let branch = process.env.GIT_BRANCH || 'main';
        try {
            const { execSync } = require('child_process');
            commit = execSync('git rev-parse --short HEAD').toString().trim();
            branch = execSync('git rev-parse --abbrev-ref HEAD').toString().trim();
        }
        catch (_) { }
        return { commit, branch };
    }
    // Health check endpoints with build, environment, branch, and Git commit versioning
    const healthHandler = async () => {
        const gitInfo = getGitCommitInfo();
        return {
            status: 'healthy',
            environment: process.env.NODE_ENV || 'production',
            service: 'mr-rideo-backend',
            containerImage: 'mr-rideo-backend:1.1.0-ops-dashboard',
            version: '1.1.0-ops-dashboard',
            apiVersion: 'v1',
            gitCommit: gitInfo.commit,
            branch: gitInfo.branch,
            buildTime: '2026-07-28T16:10:00Z',
            timestamp: new Date().toISOString(),
        };
    };
    server.get('/health', healthHandler);
    server.get('/api/health', healthHandler);
    // System endpoint to query active rider locations for simulation script
    server.get('/api/system/rider-locations', async (request, reply) => {
        const locations = [];
        for (const [riderId, sub] of notification_1.activeRiderSubscriptions.entries()) {
            locations.push({
                riderId,
                lat: sub.lat,
                lng: sub.lng,
            });
        }
        return locations;
    });
    // Register REST routes
    await server.register(auth_1.authRoutes);
    await server.register(trip_1.tripRoutes);
    await server.register((await Promise.resolve().then(() => __importStar(require('./modules/kyc')))).kycRoutes);
    await server.register((await Promise.resolve().then(() => __importStar(require('./modules/user_api')))).userApiRoutes);
    await server.register((await Promise.resolve().then(() => __importStar(require('./modules/driver_api')))).driverApiRoutes);
    await server.register((await Promise.resolve().then(() => __importStar(require('./modules/admin_ops_routes')))).adminOpsRoutes);
    await (0, whatsapp_admin_routes_1.registerWhatsAppAdminRoutes)(server);
    // Register Ride Tracking WebSocket handler
    server.route({
        method: 'GET',
        url: '/ride-tracking',
        preValidation: [auth_2.verifyJwtMiddleware],
        handler: async (req, reply) => {
            // Return 400 if client requests HTTP on WebSocket route
            reply.code(400).send({ error: 'WebSocket connection expected' });
        },
        wsHandler: notification_1.handleWebSocketConnection,
    });
    return server;
}
