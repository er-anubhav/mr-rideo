import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;
import 'package:shared/shared.dart';

class SupportTicketItem {
  final String id;
  final String subject;
  final String category;
  final String description;
  final String status;
  final String priority;
  final int attachmentCount;
  final String lastMessage;
  final DateTime createdAt;

  SupportTicketItem({
    required this.id,
    required this.subject,
    required this.category,
    required this.description,
    required this.status,
    required this.priority,
    required this.attachmentCount,
    required this.lastMessage,
    required this.createdAt,
  });

  factory SupportTicketItem.fromJson(Map<String, dynamic> json) {
    return SupportTicketItem(
      id: json['id'] ?? '',
      subject: json['subject'] ?? 'Support Ticket',
      category: json['category'] ?? 'GENERAL',
      description: json['description'] ?? '',
      status: json['status'] ?? 'OPEN',
      priority: json['priority'] ?? 'NORMAL',
      attachmentCount: json['attachmentCount'] ?? 0,
      lastMessage: json['lastMessage'] ?? '',
      createdAt: json['createdAt'] != null
          ? DateTime.parse(json['createdAt'])
          : DateTime.now(),
    );
  }
}

class SupportMessageItem {
  final String id;
  final String ticketId;
  final String senderId;
  final String senderRole;
  final String message;
  final DateTime createdAt;

  SupportMessageItem({
    required this.id,
    required this.ticketId,
    required this.senderId,
    required this.senderRole,
    required this.message,
    required this.createdAt,
  });

  factory SupportMessageItem.fromJson(Map<String, dynamic> json) {
    return SupportMessageItem(
      id: json['id'] ?? '',
      ticketId: json['ticketId'] ?? '',
      senderId: json['senderId'] ?? '',
      senderRole: json['senderRole'] ?? 'RIDER',
      message: json['message'] ?? '',
      createdAt: json['createdAt'] != null
          ? DateTime.parse(json['createdAt'])
          : DateTime.now(),
    );
  }
}

final List<Map<String, dynamic>> defaultDriverFaqs = [
  {
    'id': 'd1',
    'category': 'ACCOUNT_KYC',
    'question': 'How long does KYC document verification take?',
    'answer': 'KYC verification typically takes 15 minutes to 2 hours during working hours. You will receive a WhatsApp message and push notification as soon as your account is activated.',
  },
  {
    'id': 'd2',
    'category': 'ACCOUNT_KYC',
    'question': 'What documents are mandatory for driver onboarding?',
    'answer': 'You must upload 3 clear credentials: 1) Driving License (DL), 2) Aadhaar Card, and 3) Vehicle Registration Certificate (RC).',
  },
  {
    'id': 'd3',
    'category': 'ACCOUNT_KYC',
    'question': 'What if my document was rejected?',
    'answer': 'Re-upload a well-lit photo with all 4 corners visible. Avoid reflections, blurriness, or cropped document edges.',
  },
  {
    'id': 'd4',
    'category': 'ACCOUNT_KYC',
    'question': 'Can I change my vehicle details after KYC submission?',
    'answer': 'Yes, submit a ticket under ACCOUNT_KYC with your updated RC document and new license plate number.',
  },
  {
    'id': 'd5',
    'category': 'EARNINGS',
    'question': 'How and when do I get paid?',
    'answer': 'Payouts are processed daily directly to your linked UPI ID or Bank Account. You can track your daily earnings in the Earnings tab.',
  },
  {
    'id': 'd6',
    'category': 'EARNINGS',
    'question': 'How are trip fares and peak surge calculated?',
    'answer': 'Trip fares consist of a base fare, distance (per km), time (per min), and surge pricing applied during high-demand hours.',
  },
  {
    'id': 'd7',
    'category': 'RIDE_ISSUES',
    'question': 'What if a rider cancels during a trip?',
    'answer': 'If a rider cancels after 2 minutes of booking, a cancellation fee is automatically credited to your driver wallet.',
  },
  {
    'id': 'd8',
    'category': 'RIDE_ISSUES',
    'question': 'What should I do if a rider misbehaves or refuses to pay?',
    'answer': 'Use the Emergency SOS button during active rides or submit a ticket under RIDE_ISSUES for immediate admin intervention.',
  },
  {
    'id': 'd9',
    'category': 'TECHNICAL',
    'question': 'I am online but not getting any ride requests.',
    'answer': 'Ensure your GPS location mode is set to High Accuracy, internet connection is active, and battery saver is disabled for Mr. Rideo Partner.',
  },
  {
    'id': 'd10',
    'category': 'GENERAL',
    'question': 'How do I reach Captain Customer Care?',
    'answer': 'Submit a ticket directly from the My Tickets tab or tap Create Ticket. Support agents respond promptly inside the app.',
  },
];

final driverFaqsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  try {
    final res = await ApiClient().get('/support/faqs?role=DRIVER');
    if (res != null && res['faqs'] is List && (res['faqs'] as List).isNotEmpty) {
      return (res['faqs'] as List).cast<Map<String, dynamic>>();
    }
  } catch (_) {}

  return defaultDriverFaqs;
});

class DriverTicketsState {
  final bool isLoading;
  final String? error;
  final List<SupportTicketItem> tickets;

  DriverTicketsState({
    this.isLoading = false,
    this.error,
    this.tickets = const [],
  });

  DriverTicketsState copyWith({
    bool? isLoading,
    String? error,
    List<SupportTicketItem>? tickets,
  }) {
    return DriverTicketsState(
      isLoading: isLoading ?? this.isLoading,
      error: error,
      tickets: tickets ?? this.tickets,
    );
  }
}

class DriverTicketsNotifier extends StateNotifier<DriverTicketsState> {
  final Ref ref;
  DriverTicketsNotifier(this.ref) : super(DriverTicketsState()) {
    fetchTickets();
  }

  Future<void> fetchTickets() async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final res = await ApiClient().get('/support/tickets');
      if (res != null && res is Map<String, dynamic>) {
        final rawItems = (res['items'] as List?) ?? [];
        final tickets = rawItems.map((item) => SupportTicketItem.fromJson(item)).toList();
        state = state.copyWith(isLoading: false, tickets: tickets);
      } else {
        state = state.copyWith(isLoading: false);
      }
    } catch (e) {
      state = state.copyWith(isLoading: false, error: e.toString());
    }
  }

  Future<bool> createTicket({
    required String category,
    required String subject,
    required String message,
  }) async {
    try {
      final res = await ApiClient().post('/support/ticket', {
        'category': category,
        'subject': subject,
        'description': message,
        'priority': 'NORMAL',
      });

      if (res != null) {
        await fetchTickets();
        return true;
      }
    } catch (e) {
      debugPrint('Error in createTicket API call: $e');
    }

    // Optimistic fallback
    final localTicket = SupportTicketItem(
      id: 'ticket_${DateTime.now().millisecondsSinceEpoch}',
      subject: subject,
      category: category,
      description: message,
      status: 'OPEN',
      priority: 'NORMAL',
      attachmentCount: 0,
      lastMessage: message,
      createdAt: DateTime.now(),
    );
    state = state.copyWith(tickets: [localTicket, ...state.tickets]);
    return true;
  }

  Future<bool> closeTicket(String ticketId) async {
    try {
      final res = await ApiClient().post('/support/ticket/$ticketId/close', {});
      if (res != null) {
        await fetchTickets();
        return true;
      }
    } catch (e) {
      debugPrint('Error closing ticket: $e');
    }
    final updatedTickets = state.tickets.map((t) {
      if (t.id == ticketId) {
        return SupportTicketItem(
          id: t.id,
          subject: t.subject,
          category: t.category,
          description: t.description,
          status: 'CLOSED',
          priority: t.priority,
          attachmentCount: t.attachmentCount,
          lastMessage: t.lastMessage,
          createdAt: t.createdAt,
        );
      }
      return t;
    }).toList();
    state = state.copyWith(tickets: updatedTickets);
    return true;
  }
}

final driverTicketsProvider = StateNotifierProvider.autoDispose<DriverTicketsNotifier, DriverTicketsState>((ref) {
  return DriverTicketsNotifier(ref);
});

final ticketMessagesProvider = FutureProvider.autoDispose.family<List<SupportMessageItem>, String>((ref, ticketId) async {
  try {
    final res = await ApiClient().get('/support/ticket/$ticketId');
    if (res != null && res is Map<String, dynamic>) {
      final ticketData = res['ticket'];
      if (ticketData != null && ticketData['messages'] is List) {
        final rawMessages = (ticketData['messages'] as List);
        return rawMessages.map((m) => SupportMessageItem.fromJson(m)).toList();
      }
    }
  } catch (_) {}
  return [];
});
