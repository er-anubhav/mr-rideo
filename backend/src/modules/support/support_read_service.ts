import { prisma } from '../../shared/prisma';
import { NotFoundError } from '../../shared/errors';

export interface TicketFilterOptions {
  status?: string;
  category?: string;
  priority?: string;
  page?: number;
  limit?: number;
}

export class SupportReadService {
  /**
   * Fetch tickets for a specific user (Rider/Driver) with optional status filter.
   */
  static async getTicketsForUser(userId: string, options: TicketFilterOptions = {}) {
    const { status, page = 1, limit = 20 } = options;
    const skip = (page - 1) * limit;

    const whereClause: any = { userId };
    if (status) {
      whereClause.status = status;
    }

    const [tickets, total] = await Promise.all([
      prisma.supportTicket.findMany({
        where: whereClause,
        include: {
          messages: {
            orderBy: { createdAt: 'desc' },
            take: 1, // latest message preview
          },
          attachments: true,
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.supportTicket.count({ where: whereClause }),
    ]);

    const items = tickets.map((t) => ({
      id: t.id,
      subject: t.subject,
      category: t.category,
      description: t.description,
      status: t.status,
      priority: t.priority,
      attachmentCount: t.attachments.length,
      lastMessage: t.messages[0]?.message || t.description,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
    }));

    return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  /**
   * Fetch complete ticket details including full message history and attachments.
   */
  static async getTicketDetails(ticketId: string, userId?: string, role?: string) {
    const ticket = await prisma.supportTicket.findUnique({
      where: { id: ticketId },
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
        attachments: true,
        participants: true,
        user: {
          select: { id: true, name: true, phone: true, role: true, avatarUrl: true },
        },
      },
    });

    if (!ticket) {
      throw new NotFoundError('Support ticket not found');
    }

    // Security check: regular users can only read their own tickets
    if (role !== 'ADMIN' && role !== 'SUPPORT_AGENT' && userId && ticket.userId !== userId) {
      throw new NotFoundError('Support ticket not found');
    }

    return {
      id: ticket.id,
      subject: ticket.subject,
      category: ticket.category,
      description: ticket.description,
      status: ticket.status,
      priority: ticket.priority,
      assignedAdminId: ticket.assignedAdminId,
      internalNotes: (role === 'ADMIN' || role === 'SUPPORT_AGENT') ? ticket.internalNotes : undefined,
      user: ticket.user,
      messages: ticket.messages,
      attachments: ticket.attachments,
      createdAt: ticket.createdAt,
      updatedAt: ticket.updatedAt,
    };
  }

  /**
   * Categorized FAQs for Drivers and Riders.
   */
  static async getFaqs(role: string = 'RIDER', category?: string) {
    const driverFaqs = [
      {
        id: 'd1',
        category: 'EARNINGS',
        question: 'How and when do I get paid?',
        answer: 'Payouts are processed daily or weekly directly to your linked UPI/Bank Account. Check the Earnings tab in your Partner App to track daily earnings.',
      },
      {
        id: 'd2',
        category: 'RIDE_ISSUES',
        question: 'What if a rider cancels during a trip?',
        answer: 'If a rider cancels after 2 minutes, a cancellation fee is automatically credited to your wallet balance.',
      },
      {
        id: 'd3',
        category: 'ACCOUNT_KYC',
        question: 'How do I update my Driving License or RC?',
        answer: 'Go to Settings > Document Upload in your Partner App. Re-upload clear photos of your updated documents for admin re-verification.',
      },
      {
        id: 'd4',
        category: 'TECHNICAL',
        question: 'I am not getting ride requests.',
        answer: 'Make sure your GPS is set to High Accuracy, your status is set to ONLINE, and battery saver mode is disabled for Mr. Rideo Partner.',
      },
    ];

    const riderFaqs = [
      {
        id: 'r1',
        category: 'BOOKING',
        question: 'How does ride matching work?',
        answer: 'When you request a ride, Mr. Rideo matches you with the nearest top-rated captain in your area within seconds.',
      },
      {
        id: 'r2',
        category: 'PAYMENTS',
        question: 'What payment methods are supported?',
        answer: 'We support UPI, Cash, Credit/Debit Cards, and Mr. Rideo Wallet for seamless payments.',
      },
      {
        id: 'r3',
        category: 'SAFETY',
        question: 'How do I use the Emergency SOS feature?',
        answer: 'Tap the SOS button on the active trip screen to immediately broadcast your live location to your emergency contacts and police.',
      },
      {
        id: 'r4',
        category: 'SAFETY',
        question: 'What is the Ride OTP?',
        answer: 'Before starting a ride, share your 4-digit PIN/OTP with your driver to ensure you are entering the correct vehicle.',
      },
    ];

    const allFaqs = role.toUpperCase() === 'DRIVER' ? driverFaqs : riderFaqs;

    if (category) {
      return allFaqs.filter((faq) => faq.category.toUpperCase() === category.toUpperCase());
    }

    return allFaqs;
  }

  /**
   * Admin: Query live support ticket queue with filters.
   */
  static async getAdminTicketQueue(options: TicketFilterOptions = {}) {
    const { status, category, priority, page = 1, limit = 20 } = options;
    const skip = (page - 1) * limit;

    const whereClause: any = {};
    if (status) whereClause.status = status;
    if (category) whereClause.category = category;
    if (priority) whereClause.priority = priority;

    const [tickets, total] = await Promise.all([
      prisma.supportTicket.findMany({
        where: whereClause,
        include: {
          user: { select: { id: true, name: true, phone: true, role: true } },
          attachments: true,
          messages: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
        orderBy: [
          { priority: 'desc' },
          { createdAt: 'desc' },
        ],
        skip,
        take: limit,
      }),
      prisma.supportTicket.count({ where: whereClause }),
    ]);

    return { tickets, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  /**
   * Admin: Compute Support Metrics & Agent KPIs.
   */
  static async getAdminMetrics() {
    const [openCount, inProgressCount, waitingCount, resolvedCount, urgentCount] = await Promise.all([
      prisma.supportTicket.count({ where: { status: 'OPEN' } }),
      prisma.supportTicket.count({ where: { status: 'IN_PROGRESS' } }),
      prisma.supportTicket.count({ where: { status: 'WAITING' } }),
      prisma.supportTicket.count({ where: { status: 'RESOLVED' } }),
      prisma.supportTicket.count({ where: { priority: 'URGENT', status: { in: ['OPEN', 'IN_PROGRESS'] } } }),
    ]);

    return {
      openTickets: openCount,
      inProgressTickets: inProgressCount,
      waitingTickets: waitingCount,
      resolvedTickets: resolvedCount,
      urgentEscalatedTickets: urgentCount,
      totalActive: openCount + inProgressCount + waitingCount,
    };
  }
}
