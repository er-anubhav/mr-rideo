import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { verifyJwtMiddleware } from '../auth';
import { SupportWriteService } from './support_write_service';
import { SupportReadService } from './support_read_service';
import { idempotencyGuard } from '../../shared/idempotency';
import { getCorrelationId } from '../../shared/observability';
import { logger } from '../../shared/logger';
import { config } from '../../shared/config';
import { prisma } from '../../shared/prisma';

export async function supportRoutes(server: FastifyInstance): Promise<void> {
  /**
   * GET /api/support/faqs
   * Categorized FAQs for Drivers or Riders.
   */
  server.get('/api/support/faqs', async (request: FastifyRequest, reply: FastifyReply) => {
    const { role = 'RIDER', category } = request.query as { role?: string; category?: string };
    const faqs = await SupportReadService.getFaqs(role, category);
    return reply.code(200).send({ status: 'success', faqs });
  });

  /**
   * GET /api/support/tickets
   * Fetch tickets for logged in user (Rider/Driver).
   */
  server.get(
    '/api/support/tickets',
    { preValidation: [verifyJwtMiddleware] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = (request as any).user;
      const { status, page, limit } = request.query as { status?: string; page?: string; limit?: string };

      const result = await SupportReadService.getTicketsForUser(user.userId, {
        status,
        page: page ? parseInt(page, 10) : 1,
        limit: limit ? parseInt(limit, 10) : 20,
      });

      return reply.code(200).send(result);
    },
  );

  /**
   * GET /api/support/ticket/:ticketId
   * Fetch ticket details and full message history.
   */
  server.get(
    '/api/support/ticket/:ticketId',
    { preValidation: [verifyJwtMiddleware] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = (request as any).user;
      const { ticketId } = request.params as { ticketId: string };

      const ticket = await SupportReadService.getTicketDetails(ticketId, user.userId, user.role);
      return reply.code(200).send({ status: 'success', ticket });
    },
  );

  /**
   * POST /api/support/ticket
   * Create a new support ticket (protected by idempotency key).
   */
  server.post(
    '/api/support/ticket',
    {
      preValidation: [verifyJwtMiddleware],
      preHandler: [idempotencyGuard],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = (request as any).user;
      const body = (request.body as any) || {};
      const correlationId = getCorrelationId(request);

      const ticket = await SupportWriteService.createTicket({
        userId: user.userId,
        userRole: user.role || 'RIDER',
        subject: body.subject || body.category || 'Support Request',
        category: body.category || 'GENERAL',
        description: body.description || body.message || '',
        priority: body.priority || 'NORMAL',
        attachments: body.attachments || [],
        correlationId,
      });

      return reply.code(201).send({
        status: 'success',
        id: ticket.id,
        ticket,
      });
    },
  );

  /**
   * POST /api/support/ticket/:ticketId/reply
   * Add a message reply to a support ticket.
   */
  server.post(
    '/api/support/ticket/:ticketId/reply',
    { preValidation: [verifyJwtMiddleware] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = (request as any).user;
      const { ticketId } = request.params as { ticketId: string };
      const { message, attachments } = (request.body as any) || {};
      const correlationId = getCorrelationId(request);

      if (!message) {
        return reply.code(400).send({ error: 'Message text is required' });
      }

      const chatMsg = await SupportWriteService.addReply({
        ticketId,
        senderId: user.userId,
        senderRole: user.role || 'RIDER',
        message,
        attachments: attachments || [],
        correlationId,
      });

      return reply.code(201).send({ status: 'success', chatMsg });
    },
  );

  /**
   * POST /api/support/ticket/:ticketId/close
   * Close a support ticket (user or admin).
   */
  server.post(
    '/api/support/ticket/:ticketId/close',
    { preValidation: [verifyJwtMiddleware] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = (request as any).user;
      const { ticketId } = request.params as { ticketId: string };
      const correlationId = getCorrelationId(request);

      const ticket = await SupportWriteService.closeTicket(ticketId, user.userId, user.role || 'RIDER', correlationId);
      return reply.code(200).send({ status: 'success', ticket });
    },
  );

  /**
   * POST /api/support/upload
   * Mock object storage upload endpoint (returns public metadata URL for attachments).
   */
  server.post(
    '/api/support/upload',
    { preValidation: [verifyJwtMiddleware] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const body = (request.body as any) || {};
      const fileName = body.fileName || `attachment_${Date.now()}.jpg`;
      const mimeType = body.mimeType || 'image/jpeg';
      const size = body.size || 1024;

      // Cloudflare R2 or direct public URL
      const publicUrl = config.CLOUDFLARE_R2_PUBLIC_URL
        ? `${config.CLOUDFLARE_R2_PUBLIC_URL}/support/${fileName}`
        : `https://storage.mrrideo.com/support/${fileName}`;

      logger.info({ fileName, size, publicUrl }, 'Support attachment upload processed');

      return reply.code(200).send({
        status: 'success',
        url: publicUrl,
        mimeType,
        size,
      });
    },
  );

  // ─── ADMIN OPS SUPPORT ENDPOINTS ───

  /**
   * GET /api/admin/support/tickets & GET /api/admin/tickets
   */
  const getAdminTicketsHandler = async (request: FastifyRequest, reply: FastifyReply) => {
    const { status, category, priority, page, limit } = request.query as any;

    const queue = await SupportReadService.getAdminTicketQueue({
      status,
      category,
      priority,
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 100,
    });

    return reply.code(200).send({ status: 'success', ...queue });
  };

  server.get('/api/admin/support/tickets', { preValidation: [verifyJwtMiddleware] }, getAdminTicketsHandler);
  server.get('/api/admin/tickets', { preValidation: [verifyJwtMiddleware] }, getAdminTicketsHandler);

  /**
   * Admin Reply Handler for /api/admin/tickets/:ticketId/reply & aliases
   */
  const adminReplyHandler = async (request: FastifyRequest, reply: FastifyReply) => {
    const user = (request as any).user;
    const { ticketId } = request.params as { ticketId: string };
    const body = (request.body as any) || {};
    const replyMessage = body.replyMessage || body.message || '';
    const status = body.status;
    const correlationId = getCorrelationId(request);

    let chatMsg = null;
    if (replyMessage && replyMessage.trim().length > 0) {
      chatMsg = await SupportWriteService.addReply({
        ticketId,
        senderId: user.userId,
        senderRole: user.role || 'ADMIN',
        message: replyMessage.trim(),
        attachments: body.attachments || [],
        correlationId,
      });
    }

    if (status) {
      await prisma.supportTicket.update({
        where: { id: ticketId },
        data: { status: status.toUpperCase(), updatedAt: new Date() },
      });
    }

    const ticket = await prisma.supportTicket.findUnique({
      where: { id: ticketId },
      include: {
        user: { select: { id: true, name: true, phone: true, role: true } },
        messages: { orderBy: { createdAt: 'asc' } },
        attachments: true,
      },
    });

    return reply.code(200).send({ status: 'success', ticket, chatMsg });
  };

  server.post('/api/admin/tickets/:ticketId/reply', { preValidation: [verifyJwtMiddleware] }, adminReplyHandler);
  server.patch('/api/admin/tickets/:ticketId/reply', { preValidation: [verifyJwtMiddleware] }, adminReplyHandler);
  server.post('/api/admin/support/ticket/:ticketId/reply', { preValidation: [verifyJwtMiddleware] }, adminReplyHandler);
  server.patch('/api/admin/tickets/:ticketId', { preValidation: [verifyJwtMiddleware] }, adminReplyHandler);

  /**
   * POST /api/admin/support/ticket/:ticketId/assign
   */
  server.post(
    '/api/admin/support/ticket/:ticketId/assign',
    { preValidation: [verifyJwtMiddleware] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = (request as any).user;
      const { ticketId } = request.params as { ticketId: string };
      const { adminId } = (request.body as any) || {};
      const correlationId = getCorrelationId(request);

      const ticket = await SupportWriteService.assignTicket(ticketId, adminId || user.userId, correlationId);
      return reply.code(200).send({ status: 'success', ticket });
    },
  );

  /**
   * POST /api/admin/support/ticket/:ticketId/close
   */
  server.post(
    '/api/admin/support/ticket/:ticketId/close',
    { preValidation: [verifyJwtMiddleware] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = (request as any).user;
      const { ticketId } = request.params as { ticketId: string };
      const correlationId = getCorrelationId(request);

      const ticket = await SupportWriteService.closeTicket(ticketId, user.userId, user.role || 'ADMIN', correlationId);
      return reply.code(200).send({ status: 'success', ticket });
    },
  );

  /**
   * POST /api/admin/support/ticket/:ticketId/note
   */
  server.post(
    '/api/admin/support/ticket/:ticketId/note',
    { preValidation: [verifyJwtMiddleware] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const user = (request as any).user;
      const { ticketId } = request.params as { ticketId: string };
      const { note } = (request.body as any) || {};
      const correlationId = getCorrelationId(request);

      if (!note) {
        return reply.code(400).send({ error: 'Note content is required' });
      }

      const ticket = await SupportWriteService.addInternalNote(ticketId, user.userId, note, correlationId);
      return reply.code(200).send({ status: 'success', ticket });
    },
  );

  /**
   * GET /api/admin/support/metrics
   */
  server.get(
    '/api/admin/support/metrics',
    { preValidation: [verifyJwtMiddleware] },
    async (_request: FastifyRequest, reply: FastifyReply) => {
      const metrics = await SupportReadService.getAdminMetrics();
      return reply.code(200).send({ status: 'success', metrics });
    },
  );

  logger.info('Support REST API routes registered');
}
