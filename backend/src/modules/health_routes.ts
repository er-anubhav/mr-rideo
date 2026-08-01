import { FastifyInstance } from 'fastify';
import { prisma } from '../shared/prisma';
import { redisClient } from '../shared/redis';
import { logger } from '../shared/logger';
import { FeatureFlags } from '../shared/feature_flags';

/**
 * Health Check Routes.
 *
 * GET /health        — Lightweight liveness check (no external calls)
 * GET /health/deep   — Deep readiness check verifying all subsystems
 *
 * Response shape follows standard health check patterns:
 * {
 *   "status": "healthy" | "degraded" | "unhealthy",
 *   "uptime": <seconds>,
 *   "checks": { "<subsystem>": { "status": "up" | "down", "latencyMs": <ms> } }
 * }
 */

interface SubsystemCheck {
  status: 'up' | 'down';
  latencyMs?: number;
  error?: string;
  details?: Record<string, any>;
}

const startTime = Date.now();

function getGitCommitInfo() {
  let commit = process.env.GIT_COMMIT || 'unknown';
  let branch = process.env.GIT_BRANCH || 'unknown';
  try {
    const { execSync } = require('child_process');
    commit = execSync('git rev-parse --short HEAD').toString().trim();
    branch = execSync('git rev-parse --abbrev-ref HEAD').toString().trim();
  } catch (_) {}
  return { commit, branch };
}

async function checkDatabase(): Promise<SubsystemCheck> {
  const start = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { status: 'up', latencyMs: Date.now() - start };
  } catch (err: any) {
    return { status: 'down', latencyMs: Date.now() - start, error: err.message };
  }
}

async function checkRedis(): Promise<SubsystemCheck> {
  const start = Date.now();
  try {
    const pong = await redisClient.ping();
    return {
      status: pong === 'PONG' ? 'up' : 'down',
      latencyMs: Date.now() - start,
    };
  } catch (err: any) {
    return { status: 'down', latencyMs: Date.now() - start, error: err.message };
  }
}

async function checkQueues(): Promise<SubsystemCheck> {
  const start = Date.now();
  try {
    // Check BullMQ queue backlogs by inspecting Redis keys
    const queues = ['receipt-queue', 'trip-timeout-queue'];
    const backlogs: Record<string, number> = {};
    let totalBacklog = 0;

    for (const queueName of queues) {
      try {
        const waiting = await redisClient.llen(`bull:${queueName}:wait`);
        const active = await redisClient.llen(`bull:${queueName}:active`);
        backlogs[queueName] = waiting + active;
        totalBacklog += waiting + active;
      } catch (_) {
        backlogs[queueName] = -1; // Unknown
      }
    }

    return {
      status: 'up',
      latencyMs: Date.now() - start,
      details: { backlogs, totalBacklog },
    };
  } catch (err: any) {
    return { status: 'down', latencyMs: Date.now() - start, error: err.message };
  }
}

async function checkFcm(): Promise<SubsystemCheck> {
  const start = Date.now();
  try {
    const hasProjectId = !!process.env.FIREBASE_PROJECT_ID;
    const hasClientEmail = !!process.env.FIREBASE_CLIENT_EMAIL;
    const hasPrivateKey = !!process.env.FIREBASE_PRIVATE_KEY;
    const configured = hasProjectId && hasClientEmail && hasPrivateKey;

    return {
      status: configured ? 'up' : 'down',
      latencyMs: Date.now() - start,
      details: {
        projectId: hasProjectId,
        clientEmail: hasClientEmail,
        privateKey: hasPrivateKey,
      },
    };
  } catch (err: any) {
    return { status: 'down', latencyMs: Date.now() - start, error: err.message };
  }
}

export async function healthRoutes(server: FastifyInstance): Promise<void> {
  const gitInfo = getGitCommitInfo();

  // Lightweight liveness probe (no external calls)
  const livenessHandler = async () => {
    return {
      status: 'healthy',
      uptime: Math.floor((Date.now() - startTime) / 1000),
      environment: process.env.NODE_ENV || 'production',
      service: 'mr-rideo-backend',
      version: '2.0.0-pr0-infra',
      apiVersion: 'v1',
      gitCommit: gitInfo.commit,
      branch: gitInfo.branch,
      timestamp: new Date().toISOString(),
    };
  };

  server.get('/health', livenessHandler);
  server.get('/api/health', livenessHandler);

  // Deep readiness probe (verifies all subsystems)
  server.get('/health/deep', async (_req, reply) => {
    const deepEnabled = await FeatureFlags.isEnabled('DEEP_HEALTH_CHECK');
    if (!deepEnabled) {
      return reply.code(200).send({ status: 'healthy', message: 'Deep health check disabled via feature flag' });
    }

    const [database, redis, queues, fcm] = await Promise.all([
      checkDatabase(),
      checkRedis(),
      checkQueues(),
      checkFcm(),
    ]);

    const checks = { database, redis, queues, fcm };

    // Determine overall status
    const allUp = Object.values(checks).every((c) => c.status === 'up');
    const anyDown = Object.values(checks).some((c) => c.status === 'down');
    let overallStatus: 'healthy' | 'degraded' | 'unhealthy';

    if (allUp) {
      overallStatus = 'healthy';
    } else if (anyDown) {
      // If only FCM is down, degraded. If DB or Redis is down, unhealthy.
      const criticalDown = checks.database.status === 'down' || checks.redis.status === 'down';
      overallStatus = criticalDown ? 'unhealthy' : 'degraded';
    } else {
      overallStatus = 'degraded';
    }

    const statusCode = overallStatus === 'unhealthy' ? 503 : 200;

    return reply.code(statusCode).send({
      status: overallStatus,
      uptime: Math.floor((Date.now() - startTime) / 1000),
      environment: process.env.NODE_ENV || 'production',
      service: 'mr-rideo-backend',
      version: '2.0.0-pr0-infra',
      gitCommit: gitInfo.commit,
      branch: gitInfo.branch,
      checks,
      timestamp: new Date().toISOString(),
    });
  });

  // Feature flags introspection endpoint (admin only)
  server.get('/api/admin/feature-flags', async (_req, reply) => {
    const flags = await FeatureFlags.getAll();
    return reply.send({ flags });
  });

  logger.info('Health check routes registered (/health, /health/deep, /api/admin/feature-flags)');
}
