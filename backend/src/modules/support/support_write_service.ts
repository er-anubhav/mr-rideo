import { prisma } from '../../shared/prisma';
import { logger } from '../../shared/logger';
import { DomainEvent, IntegrationEvent } from '../../shared/domain_events';
import { BadRequestError, NotFoundError, ForbiddenError } from '../../shared/errors';

export interface CreateTicketDTO {
  userId: string;
  userRole: string;
  subject: string;
  category: string;
  description: string;
  priority?: string;
  attachments?: Array<{
    url: string;
    mimeType: string;
    size: number;
  }>;
  correlationId?: string;
}

export interface AddReplyDTO {
  ticketId: string;
  senderId: string;
  senderRole: string;
  message: string;
  attachments?: Array<{
    url: string;
    mimeType: string;
    size: number;
  }>;
  correlationId?: string;
}

export class SupportWriteService {
  /**
   * Create a new support ticket with optional attachments.
   * Transactional: Inserts Ticket, Attachments, Participants, OutboxEvent, and AuditLog.
   */
  static async createTicket(dto: CreateTicketDTO) {
    const { userId, userRole, subject, category, description, priority = 'NORMAL', attachments = [], correlationId } = dto;

    if (!subject || !description) {
      throw new BadRequestError('Subject and description are required');
    }

    return await prisma.$transaction(async (tx) => {
      const ticket = await tx.supportTicket.create({
        data: {
          userId,
          subject,
          category,
          description,
          status: 'OPEN',
          priority,
        },
      });

      // Add user as participant
      await tx.supportParticipant.create({
        data: {
          ticketId: ticket.id,
          userId,
          role: userRole,
        },
      });

      // Add initial message
      await tx.supportMessage.create({
        data: {
          ticketId: ticket.id,
          senderId: userId,
          senderRole: userRole,
          message: description,
        },
      });

      // Add attachments if provided
      if (attachments.length > 0) {
        await tx.supportAttachment.createMany({
          data: attachments.map((att) => ({
            ticketId: ticket.id,
            url: att.url,
            mimeType: att.mimeType,
            size: att.size,
            uploadedBy: userId,
          })),
        });
      }

      // Create Audit Log
      await tx.auditLog.create({
        data: {
          entityType: 'SupportTicket',
          entityId: ticket.id,
          actorId: userId,
          action: 'CREATED',
          newValue: { subject, category, priority, status: 'OPEN' },
          correlationId,
        },
      });

      // Outbox Event for Notification
      await tx.outboxEvent.create({
        data: {
          eventType: DomainEvent.TicketCreated,
          userId,
          correlationId,
          payload: {
            ticketId: ticket.id,
            subject,
            category,
            priority,
            userRole,
          },
        },
      });

      logger.info({ ticketId: ticket.id, userId, category }, 'Support ticket created successfully');
      return ticket;
    });
  }

  /**
   * Add reply message to an existing support ticket.
   */
  static async addReply(dto: AddReplyDTO) {
    const { ticketId, senderId, senderRole, message, attachments = [], correlationId } = dto;

    const ticket = await prisma.supportTicket.findUnique({
      where: { id: ticketId },
      include: { user: true },
    });

    if (!ticket) {
      throw new NotFoundError('Support ticket not found');
    }

    // Allow replies for assigned admin, ticket owner, or driver/rider role
    if (senderRole !== 'ADMIN' && senderRole !== 'SUPPORT_AGENT' && senderRole !== 'DRIVER' && senderRole !== 'RIDER' && ticket.userId !== senderId) {
      throw new ForbiddenError('You can only reply to your own support tickets');
    }

    return await prisma.$transaction(async (tx) => {
      const chatMsg = await tx.supportMessage.create({
        data: {
          ticketId,
          senderId,
          senderRole,
          message,
        },
      });

      // Attachments if provided
      if (attachments.length > 0) {
        await tx.supportAttachment.createMany({
          data: attachments.map((att) => ({
            ticketId,
            url: att.url,
            mimeType: att.mimeType,
            size: att.size,
            uploadedBy: senderId,
          })),
        });
      }

      // Ensure participant record exists
      await tx.supportParticipant.upsert({
        where: {
          ticketId_userId: { ticketId, userId: senderId },
        },
        create: {
          ticketId,
          userId: senderId,
          role: senderRole,
        },
        update: {},
      });

      // Update ticket status (Keep ticket open on replies)
      const newStatus = ticket.status === 'RESOLVED' || ticket.status === 'CLOSED' ? 'RESOLVED' : 'OPEN';
      await tx.supportTicket.update({
        where: { id: ticketId },
        data: { status: newStatus, updatedAt: new Date() },
      });

      // Audit Log
      await tx.auditLog.create({
        data: {
          entityType: 'SupportTicket',
          entityId: ticketId,
          actorId: senderId,
          action: 'REPLIED',
          newValue: { messageLength: message.length, senderRole },
          correlationId,
        },
      });

      // Outbox event for push/WhatsApp notification to recipient
      await tx.outboxEvent.create({
        data: {
          eventType: DomainEvent.TicketReplied,
          userId: ticket.userId,
          correlationId,
          payload: {
            ticketId,
            senderId,
            senderRole,
            subject: ticket.subject,
            messageSnippet: message.substring(0, 100),
            recipientPhone: ticket.user.phone,
          },
        },
      });

      // Emit real-time WebSocket chat message to recipient and admin
      const { PubSubService } = await import('../notification/src/pubsub_service');
      const wsPayload = {
        type: 'support_message',
        ticketId,
        message: chatMsg,
        senderId,
        senderRole,
      };

      if (senderRole === 'ADMIN' || senderRole === 'SUPPORT_AGENT') {
        // Send real-time chat update to Rider/Driver
        await PubSubService.publishToUser(ticket.userId, wsPayload).catch(() => {});
      } else if (ticket.assignedAdminId) {
        // Send real-time chat update to assigned Admin/Support Agent
        await PubSubService.publishToUser(ticket.assignedAdminId, wsPayload).catch(() => {});
      }

      return chatMsg;
    });
  }

  /**
   * Admin: Assign support ticket to an agent.
   */
  static async assignTicket(ticketId: string, adminId: string, correlationId?: string) {
    return await prisma.$transaction(async (tx) => {
      const ticket = await tx.supportTicket.update({
        where: { id: ticketId },
        data: { assignedAdminId: adminId, status: 'IN_PROGRESS' },
      });

      await tx.auditLog.create({
        data: {
          entityType: 'SupportTicket',
          entityId: ticketId,
          actorId: adminId,
          action: 'ASSIGNED',
          newValue: { assignedAdminId: adminId },
          correlationId,
        },
      });

      await tx.outboxEvent.create({
        data: {
          eventType: DomainEvent.TicketAssigned,
          userId: ticket.userId,
          correlationId,
          payload: { ticketId, assignedAdminId: adminId },
        },
      });

      return ticket;
    });
  }

  /**
   * Admin/User: Update ticket status (RESOLVED/CLOSED).
   */
  static async closeTicket(ticketId: string, actorId: string, role: string, correlationId?: string) {
    const ticket = await prisma.supportTicket.findUnique({ where: { id: ticketId } });
    if (!ticket) throw new NotFoundError('Ticket not found');

    if (role !== 'ADMIN' && role !== 'SUPPORT_AGENT' && ticket.userId !== actorId) {
      throw new ForbiddenError('Cannot close another user ticket');
    }

    return await prisma.$transaction(async (tx) => {
      const updated = await tx.supportTicket.update({
        where: { id: ticketId },
        data: { status: 'RESOLVED', updatedAt: new Date() },
      });

      await tx.auditLog.create({
        data: {
          entityType: 'SupportTicket',
          entityId: ticketId,
          actorId,
          action: 'CLOSED',
          oldValue: { status: ticket.status },
          newValue: { status: 'RESOLVED' },
          correlationId,
        },
      });

      await tx.outboxEvent.create({
        data: {
          eventType: DomainEvent.TicketClosed,
          userId: ticket.userId,
          correlationId,
          payload: { ticketId, closedBy: actorId },
        },
      });

      return updated;
    });
  }

  /**
   * Admin: Add internal note (invisible to user).
   */
  static async addInternalNote(ticketId: string, adminId: string, note: string, correlationId?: string) {
    const ticket = await prisma.supportTicket.findUnique({ where: { id: ticketId } });
    if (!ticket) throw new NotFoundError('Ticket not found');

    const updatedNotes = ticket.internalNotes
      ? `${ticket.internalNotes}\n\n[${new Date().toISOString()}] Agent ${adminId}:\n${note}`
      : `[${new Date().toISOString()}] Agent ${adminId}:\n${note}`;

    return await prisma.$transaction(async (tx) => {
      const updated = await tx.supportTicket.update({
        where: { id: ticketId },
        data: { internalNotes: updatedNotes },
      });

      await tx.auditLog.create({
        data: {
          entityType: 'SupportTicket',
          entityId: ticketId,
          actorId: adminId,
          action: 'STATUS_CHANGED',
          newValue: { noteAdded: true },
          correlationId,
        },
      });

      return updated;
    });
  }
}
