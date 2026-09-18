import crypto from 'crypto';
import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { logger } from './logger';
import { traceStorage, generateTraceId, generateCommandId, TraceContext } from './trace_context';

const CORRELATION_HEADER = 'x-correlation-id';
const TRACE_HEADER = 'x-trace-id';
const COMMAND_HEADER = 'x-command-id';

export function generateCorrelationId(prefix?: string): string {
  const random = crypto.randomUUID().replace(/-/g, '').substring(0, 12);
  return prefix ? `${prefix}_${random}` : `req_${random}`;
}

export function getCorrelationId(req: FastifyRequest): string {
  return (req as any).traceId || (req as any).correlationId || generateCorrelationId();
}

export async function registerObservability(server: FastifyInstance): Promise<void> {
  server.decorateRequest('correlationId', '');
  server.decorateRequest('traceId', '');
  server.decorateRequest('commandId', '');

  server.addHook('onRequest', async (req: FastifyRequest, _reply: FastifyReply) => {
    const incomingTrace = (req.headers[TRACE_HEADER] || req.headers[CORRELATION_HEADER]) as string | undefined;
    const incomingCommand = req.headers[COMMAND_HEADER] as string | undefined;

    const traceId = incomingTrace || generateTraceId();
    const serverCommandId = generateCommandId();

    (req as any).correlationId = traceId;
    (req as any).traceId = traceId;
    (req as any).commandId = serverCommandId;
    if (incomingCommand) {
      (req as any).clientCommandId = incomingCommand;
    }

    const traceCtx: TraceContext = {
      traceId,
      commandId: serverCommandId,
    };

    // Store in AsyncLocalStorage for downstream logging and database outbox lineage
    traceStorage.enterWith(traceCtx);
  });

  server.addHook('onSend', async (req: FastifyRequest, reply: FastifyReply, _payload) => {
    const traceId = (req as any).traceId || (req as any).correlationId;
    const commandId = (req as any).commandId;

    if (traceId) {
      reply.header(TRACE_HEADER, traceId);
      reply.header(CORRELATION_HEADER, traceId);
    }
    if (commandId) {
      reply.header(COMMAND_HEADER, commandId);
    }
    return _payload;
  });

  logger.info('Distributed Tracing & Correlation ID observability middleware registered');
}
