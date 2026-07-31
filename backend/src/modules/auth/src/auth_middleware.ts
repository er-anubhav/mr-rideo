import { FastifyReply, FastifyRequest } from 'fastify';
import { AuthService } from './auth_service';
import { UnauthorizedError } from '../../../shared/errors';
import { prisma } from '../../../shared/prisma';

export async function verifyJwtMiddleware(request: FastifyRequest, reply: FastifyReply) {
  const reqId = Math.random().toString(36).substring(7);
  console.log(`[TRACE-AUTH-${reqId}-1] verifyJwtMiddleware start - URL: ${request.url}`);
  console.time(`[TRACE-AUTH-${reqId}] verifyJwtMiddleware TOTAL`);

  try {
    // Allow document view routes to load in <img> tags or preview links
    if (request.url.startsWith('/api/admin/documents/view') || request.url.startsWith('/api/documents/file')) {
      const queryToken = (request.query as any)?.token;
      const authHeader = request.headers.authorization;
      const token = (authHeader && authHeader.startsWith('Bearer ')) ? authHeader.substring(7) : queryToken;
      if (token) {
        try {
          const decoded = AuthService.verifyToken(token);
          (request as any).user = decoded;
        } catch (_) {}
      }
      console.timeEnd(`[TRACE-AUTH-${reqId}] verifyJwtMiddleware TOTAL`);
      return;
    }

    let token: string | undefined;
    const authHeader = request.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7);
    } else if ((request.query as any)?.token) {
      token = (request.query as any).token;
    }

    if (!token) {
      console.log(`[TRACE-AUTH-${reqId}-ERR] Missing token header`);
      console.timeEnd(`[TRACE-AUTH-${reqId}] verifyJwtMiddleware TOTAL`);
      throw new UnauthorizedError('Missing or malformed Authorization header');
    }

    console.log(`[TRACE-AUTH-${reqId}-2] Decoding JWT token...`);
    const decoded = AuthService.verifyToken(token);

    // Verify user exists and is not suspended in database
    if (decoded && decoded.userId) {
      console.log(`[TRACE-AUTH-${reqId}-3] Querying DB for user status: ${decoded.userId}`);
      console.time(`[TRACE-AUTH-${reqId}-DB] prisma.user.findUnique`);
      const dbUser = await prisma.user.findUnique({
        where: { id: decoded.userId },
        select: { id: true, status: true, role: true },
      });
      console.timeEnd(`[TRACE-AUTH-${reqId}-DB] prisma.user.findUnique`);
      console.log(`[TRACE-AUTH-${reqId}-4] DB user query result:`, dbUser ? `Found (role: ${dbUser.role}, status: ${dbUser.status})` : 'Not found');

      if (!dbUser) {
        console.timeEnd(`[TRACE-AUTH-${reqId}] verifyJwtMiddleware TOTAL`);
        return reply.code(401).send({ status: 'error', code: 'USER_DELETED', message: 'User account has been deleted' });
      }

      if (dbUser.status === 'SUSPENDED') {
        console.timeEnd(`[TRACE-AUTH-${reqId}] verifyJwtMiddleware TOTAL`);
        return reply.code(403).send({ status: 'error', code: 'ACCOUNT_SUSPENDED', message: 'Account is suspended by administrator' });
      }
    }

    (request as any).user = decoded;
    console.log(`[TRACE-AUTH-${reqId}-5] verifyJwtMiddleware success for user ${decoded?.userId}`);
    console.timeEnd(`[TRACE-AUTH-${reqId}] verifyJwtMiddleware TOTAL`);
  } catch (err: any) {
    console.timeEnd(`[TRACE-AUTH-${reqId}] verifyJwtMiddleware TOTAL`);
    if (err instanceof UnauthorizedError) {
      return reply.code(err.statusCode).send(err.toRFC7807(request.url));
    }
    return reply.code(401).send({ error: 'Unauthorized' });
  }
}
