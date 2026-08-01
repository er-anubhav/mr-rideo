import crypto from 'crypto';
import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { logger } from './logger';

/**
 * Correlation ID Middleware.
 *
 * Every inbound HTTP request is assigned a correlation ID that flows through:
 *   - All log entries via `req.correlationId`
 *   - All event emissions (DomainEvent payloads include correlationId)
 *   - Redis operations (dispatch offers, lock keys)
 *   - Outbox events (stored in payload)
 *   - Push / WebSocket notifications
 *   - Response headers (`x-correlation-id`)
 *
 * Clients can send their own `x-correlation-id` header to link
 * frontend-initiated requests to backend processing chains.
 */

const CORRELATION_HEADER = 'x-correlation-id';

/**
 * Generate a new correlation ID with an optional contextual prefix.
 * Format: `<prefix>_<random>` or just `<random>` if no prefix.
 */
export function generateCorrelationId(prefix?: string): string {
  const random = crypto.randomUUID().replace(/-/g, '').substring(0, 12);
  return prefix ? `${prefix}_${random}` : `req_${random}`;
}

/**
 * Extract or generate a correlation ID from a Fastify request.
 */
export function getCorrelationId(req: FastifyRequest): string {
  return (req as any).correlationId || generateCorrelationId();
}

/**
 * Register the correlation ID Fastify plugin.
 * Attaches correlationId to every request and includes it in the response.
 */
export async function registerObservability(server: FastifyInstance): Promise<void> {
  // Decorate request with correlationId property
  server.decorateRequest('correlationId', '');

  // onRequest: extract from header or generate a new one
  server.addHook('onRequest', async (req: FastifyRequest, _reply: FastifyReply) => {
    const incomingId = req.headers[CORRELATION_HEADER] as string | undefined;
    const correlationId = incomingId || generateCorrelationId();
    (req as any).correlationId = correlationId;
  });

  // onSend: attach correlation ID to response headers
  server.addHook('onSend', async (req: FastifyRequest, reply: FastifyReply, _payload) => {
    const correlationId = (req as any).correlationId;
    if (correlationId) {
      reply.header(CORRELATION_HEADER, correlationId);
    }
    return _payload;
  });

  logger.info('Correlation ID observability middleware registered');
}
