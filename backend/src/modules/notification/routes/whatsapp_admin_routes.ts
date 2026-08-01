import { FastifyInstance } from 'fastify';
import { WhatsAppConnectionManager } from '../whatsapp/connection_manager';
import { notificationQueue } from '../queue/notification_queue';

import { verifyJwtMiddleware } from '../../auth';
import { prisma } from '../../../shared/prisma';

export async function registerWhatsAppAdminRoutes(server: FastifyInstance): Promise<void> {
  server.addHook('preHandler', verifyJwtMiddleware);
  const connManager = WhatsAppConnectionManager.getInstance();

  // GET /api/admin/whatsapp/health
  server.get('/api/admin/whatsapp/health', async (request, reply) => {
    const health = connManager.getHealth();
    const queueJobCounts = await notificationQueue.getJobCounts('active', 'completed', 'failed', 'delayed', 'waiting');

    return reply.send({
      success: true,
      whatsapp: health,
      queue: queueJobCounts,
      timestamp: new Date().toISOString(),
    });
  });

  // GET /api/admin/whatsapp/qr (Short-lived signed/un-cached QR display)
  server.get('/api/admin/whatsapp/qr', async (request, reply) => {
    const qrData = connManager.getQrCode();

    reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    reply.header('Pragma', 'no-cache');
    reply.header('Expires', '0');

    if (!qrData) {
      const health = connManager.getHealth();
      if (health.authenticated) {
        return reply.send({
          success: true,
          message: 'WhatsApp session is already authenticated and active.',
          authenticated: true,
        });
      }
      return reply.status(404).send({
        success: false,
        message: 'QR code is not currently available. Ensure socket is initializing.',
      });
    }

    return reply.send({
      success: true,
      qrBase64: qrData,
      expiresInSeconds: 30,
    });
  });

  // POST /api/admin/whatsapp/reconnect
  server.post('/api/admin/whatsapp/reconnect', async (request, reply) => {
    await connManager.forceReconnect();
    return reply.send({
      success: true,
      message: 'WhatsApp socket reconnect initiated.',
    });
  });

  // POST /api/admin/whatsapp/logout
  server.post('/api/admin/whatsapp/logout', async (request, reply) => {
    await connManager.logout();
    return reply.send({
      success: true,
      message: 'WhatsApp session logged out successfully.',
    });
  });

  // POST /api/admin/notifications/broadcast (Personalized notifications & Admin Announcements)
  server.post('/api/admin/notifications/broadcast', async (request, reply) => {
    const { targetUserId, phone, title, body, mediaUrl } = (request.body as any) || {};

    if (!title || !body) {
      return reply.status(400).send({ error: 'Title and body are required for broadcast notification' });
    }

    let recipientUser = null;
    if (targetUserId) {
      recipientUser = await prisma.user.findUnique({ where: { id: targetUserId } });
    }

    const outboxEvent = await prisma.outboxEvent.create({
      data: {
        eventType: 'CustomBroadcast',
        eventVersion: 'v1',
        userId: targetUserId || null,
        payload: {
          phone: phone || recipientUser?.phone || '',
          title,
          body,
          mediaUrl,
        },
      },
    });

    return reply.send({
      success: true,
      message: 'Personalized broadcast event created in Outbox for dispatch.',
      eventId: outboxEvent.id,
    });
  });
}
