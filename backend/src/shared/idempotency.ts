import { FastifyRequest, FastifyReply, HookHandlerDoneFunction } from 'fastify';
import { redisClient } from './redis';
import { logger } from './logger';

/**
 * Idempotency Key Middleware.
 *
 * Clients send `x-idempotency-key` header on write requests (POST/PUT/PATCH).
 * If a response for that key already exists in Redis, the cached response is returned
 * immediately without re-executing the handler. This protects against:
 *   - Network retries causing duplicate ticket creation
 *   - Double-tapping "Accept Ride" creating two assignments
 *   - Retry storms after timeout
 *
 * Cache TTL: 24 hours (configurable).
 * Storage: Redis hash per key with `statusCode`, `body`, `contentType`.
 */

const IDEMPOTENCY_HEADER = 'x-idempotency-key';
const REDIS_PREFIX = 'idempotency:';
const DEFAULT_TTL_SECONDS = 86400; // 24 hours

interface CachedResponse {
  statusCode: number;
  body: string;
  contentType: string;
}

/**
 * Fastify preHandler hook for idempotency.
 * Attach to routes that need duplicate request protection.
 *
 * Usage (route-level):
 *   server.post('/api/support/ticket', {
 *     preHandler: [idempotencyGuard],
 *     handler: createTicketHandler,
 *   });
 */
export async function idempotencyGuard(
  req: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const idempotencyKey = req.headers[IDEMPOTENCY_HEADER] as string | undefined;

  // No idempotency key provided — skip (non-idempotent request)
  if (!idempotencyKey) {
    return;
  }

  const redisKey = `${REDIS_PREFIX}${idempotencyKey}`;

  try {
    const cached = await redisClient.hgetall(redisKey);

    if (cached && cached.statusCode) {
      // Cache hit — return the stored response
      const cachedResponse: CachedResponse = {
        statusCode: parseInt(cached.statusCode, 10),
        body: cached.body,
        contentType: cached.contentType || 'application/json',
      };

      logger.info(
        { idempotencyKey, statusCode: cachedResponse.statusCode },
        'Idempotency cache hit — returning cached response',
      );

      reply
        .code(cachedResponse.statusCode)
        .type(cachedResponse.contentType)
        .header('x-idempotent-replayed', 'true')
        .send(JSON.parse(cachedResponse.body));
      return;
    }

    // Cache miss — store a "processing" sentinel to prevent races
    await redisClient.hset(redisKey, 'statusCode', '0', 'body', '', 'contentType', '');
    await redisClient.expire(redisKey, DEFAULT_TTL_SECONDS);

    // Attach a hook to cache the response after handler completes
    (req as any).__idempotencyKey = redisKey;
  } catch (err) {
    // Redis failure — let the request proceed without idempotency protection
    logger.warn({ err, idempotencyKey }, 'Idempotency check failed — proceeding without cache');
  }
}

/**
 * Fastify onSend hook to cache the response for idempotent requests.
 * Should be registered globally via `server.addHook('onSend', idempotencyCacheResponse)`.
 */
export async function idempotencyCacheResponse(
  req: FastifyRequest,
  reply: FastifyReply,
  payload: any,
): Promise<any> {
  const redisKey = (req as any).__idempotencyKey;
  if (!redisKey) return payload;

  try {
    const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
    const statusCode = reply.statusCode;
    const contentType = reply.getHeader('content-type') as string || 'application/json';

    // Only cache successful responses (2xx/3xx). Don't cache errors — let them retry.
    if (statusCode >= 200 && statusCode < 400) {
      await redisClient.hset(
        redisKey,
        'statusCode', String(statusCode),
        'body', body,
        'contentType', contentType,
      );
      await redisClient.expire(redisKey, DEFAULT_TTL_SECONDS);

      logger.debug({ redisKey, statusCode }, 'Idempotency response cached');
    } else {
      // Failed response — remove the processing sentinel so client can retry
      await redisClient.del(redisKey);
    }
  } catch (err) {
    logger.warn({ err }, 'Failed to cache idempotent response');
  }

  return payload;
}
