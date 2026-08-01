import Fastify from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import { logger } from './shared/logger';
import { authRoutes } from './modules/auth';
import { tripRoutes } from './modules/trip';
import { handleWebSocketConnection, activeRiderSubscriptions, PubSubService } from './modules/notification';
import { MatchingService } from './modules/matching';
import { AppError, TooManyRequestsError } from './shared/errors';
import { normalizeError } from './shared/error_normalizer';
import { config } from './shared/config';
import { redisClient } from './shared/redis';
import { prisma } from './shared/prisma';
import { verifyJwtMiddleware } from './modules/auth';

import { OutboxRelayWorker } from './modules/notification/outbox/outbox_relay';
import { WhatsAppConnectionManager } from './modules/notification/whatsapp/connection_manager';
import { registerWhatsAppAdminRoutes } from './modules/notification/routes/whatsapp_admin_routes';

export async function createServer() {
  PubSubService.initialize();

  // Initialize WhatsApp Baileys connection and Outbox Relay Worker
  WhatsAppConnectionManager.getInstance().initialize().catch((err) => {
    logger.error({ err }, 'Failed to initialize WhatsApp ConnectionManager on boot');
  });
  OutboxRelayWorker.start(3000);

  // Start background matching worker (every 3 seconds)
  const matchingInterval = setInterval(() => {
    MatchingService.dispatchPendingTrips().catch((err) => {
      logger.error({ err }, 'Error in background dispatchPendingTrips');
    });
  }, 3000);
  matchingInterval.unref();

  // On startup, clear any stale driver Redis data from before this process started.
  // This prevents ghost drivers (in Redis but no socket in memoryStore) from receiving dispatches.
  try {
    const staleKeys = await redisClient.keys('driver:data:*');
    if (staleKeys.length > 0) {
      await redisClient.del(...staleKeys);
    }
    await redisClient.del('drivers:geo');
    logger.info({ cleared: staleKeys.length }, 'Cleared stale driver Redis data on startup');
  } catch (e) {
    logger.warn({ e }, 'Could not clear stale driver data on startup');
  }

  const server = Fastify({
    logger: false, // Use our custom Pino logger
    bodyLimit: 25 * 1024 * 1024, // 25MB body limit for image uploads
    keepAliveTimeout: 60000, // 60s keep-alive
    connectionTimeout: 60000,
  });

  server.server.headersTimeout = 65000; // 65s (headersTimeout > keepAliveTimeout)
  server.server.requestTimeout = 60000;

  server.addHook('onClose', async () => {
    clearInterval(matchingInterval);
    OutboxRelayWorker.stop();
    await prisma.$disconnect().catch(() => {});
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
    const userId = (req as any).user?.userId || 'anonymous';
    logger.info({
      requestId: req.id,
      userId,
      method: req.method,
      url: req.url,
      ip: req.ip,
    }, 'Incoming HTTP request');
  });

  // Response completion hook
  server.addHook('onResponse', async (req, reply) => {
    const userId = (req as any).user?.userId || 'anonymous';
    logger.info({
      requestId: req.id,
      userId,
      method: req.method,
      url: req.url,
      status: reply.statusCode,
      responseTime: reply.elapsedTime,
    }, 'HTTP response sent');
  });

  // Enable CORS with full preflight and header support
  await server.register(cors, {
    origin: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin', 'x-request-id', 'x-client-version'],
    exposedHeaders: ['Content-Type', 'Authorization', 'x-ratelimit-limit', 'x-ratelimit-remaining', 'x-ratelimit-reset', 'retry-after'],
    credentials: true,
  });

  // Enable Rate Limiting with route-specific policies and health exemptions
  if (config.ENABLE_RATE_LIMIT) {
    await server.register(import('@fastify/rate-limit'), {
      global: true,
      redis: redisClient,
      allowList: (req) => {
        const url = req.url;
        return url === '/health' || url === '/api/health' || url.startsWith('/health?') || url.startsWith('/api/health?');
      },
      max: (req) => {
        const url = req.url;
        if (url.startsWith('/api/admin/')) return 1000;
        if (url.startsWith('/api/auth/login') || url.startsWith('/api/auth/otp')) return 20;
        return 100;
      },
      timeWindow: '1 minute',
      errorResponseBuilder: (request, context) => {
        return new TooManyRequestsError(
          `Rate limit exceeded, retry in ${context.after} time units`,
          request.url
        );
      },
    });
  }

  // Enable WebSockets
  await server.register(websocket, {
    options: {
      maxPayload: 1048576, // 1MB
    },
  });

  // Global Error Handler following RFC 7807 problem details specifications
  server.setErrorHandler((error: any, request, reply) => {
    const problem = normalizeError(error, request.url);
    const userId = (request as any).user?.userId || 'anonymous';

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
      logger.error({ ...logPayload, err: error, stack: error.stack }, `Server error handling ${request.url}`);
    } else {
      logger.warn(logPayload, `Client operational error handling ${request.url}`);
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
  } catch (_) {}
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
    const locations: any[] = [];
    for (const [riderId, sub] of activeRiderSubscriptions.entries()) {
      locations.push({
        riderId,
        lat: sub.lat,
        lng: sub.lng,
      });
    }
    return locations;
  });

  // Register REST routes
  await server.register(authRoutes);
  await server.register(tripRoutes);
  await server.register((await import('./modules/kyc')).kycRoutes);
  await server.register((await import('./modules/user_api')).userApiRoutes);
  await server.register((await import('./modules/driver_api')).driverApiRoutes);
  await server.register((await import('./modules/admin_ops_routes')).adminOpsRoutes);
  await registerWhatsAppAdminRoutes(server);

  // Register Ride Tracking WebSocket handler
  server.route({
    method: 'GET',
    url: '/ride-tracking',
    preValidation: [verifyJwtMiddleware],
    handler: async (req, reply) => {
      // Return 400 if client requests HTTP on WebSocket route
      reply.code(400).send({ error: 'WebSocket connection expected' });
    },
    wsHandler: handleWebSocketConnection,
  });

  return server;
}
