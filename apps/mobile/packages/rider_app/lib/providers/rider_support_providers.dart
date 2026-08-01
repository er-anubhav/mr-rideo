import 'dart:convert';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;
import 'package:shared/shared.dart';

class RiderTicketItem {
  final String id;
  final String subject;
  final String category;
  final String description;
  final String status;
  final String priority;
  final int attachmentCount;
  final String lastMessage;
  final DateTime createdAt;

  RiderTicketItem({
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

  factory RiderTicketItem.fromJson(Map<String, dynamic> json) {
    return RiderTicketItem(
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

class RiderMessageItem {
  final String id;
  final String ticketId;
  final String senderId;
  final String senderRole;
  final String message;
  final DateTime createdAt;

  RiderMessageItem({
    required this.id,
    required this.ticketId,
    required this.senderId,
    required this.senderRole,
    required this.message,
    required this.createdAt,
  });

  factory RiderMessageItem.fromJson(Map<String, dynamic> json) {
    return RiderMessageItem(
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

final riderFaqsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final baseUrl = ApiClient().baseUrl;
  final response = await http.get(Uri.parse('$baseUrl/api/support/faqs?role=RIDER'));
  if (response.statusCode == 200) {
    final data = jsonDecode(response.body);
    final faqs = (data['faqs'] as List).cast<Map<String, dynamic>>();
    return faqs;
  }
  return [];
});

class RiderTicketsState {
  final bool isLoading;
  final String? error;
  final List<RiderTicketItem> tickets;

  RiderTicketsState({
    this.isLoading = false,
    this.error,
    this.tickets = const [],
  });

  RiderTicketsState copyWith({
    bool? isLoading,
    String? error,
    List<RiderTicketItem>? tickets,
  }) {
    return RiderTicketsState(
      isLoading: isLoading ?? this.isLoading,
      error: error,
      tickets: tickets ?? this.tickets,
    );
  }
}

class RiderTicketsNotifier extends StateNotifier<RiderTicketsState> {
  RiderTicketsNotifier() : super(RiderTicketsState()) {
    fetchTickets();
  }

  Future<void> fetchTickets() async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final token = await ApiClient().getToken();
      final baseUrl = ApiClient().baseUrl;
      final response = await http.get(
        Uri.parse('$baseUrl/api/support/tickets'),
        headers: {
          if (token != null) 'Authorization': 'Bearer $token',
          'Content-Type': 'application/json',
        },
      );

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        final rawItems = (data['items'] as List?) ?? [];
        final tickets = rawItems.map((item) => RiderTicketItem.fromJson(item)).toList();
        state = state.copyWith(isLoading: false, tickets: tickets);
      } else {
        state = state.copyWith(isLoading: false, error: 'Failed to load tickets');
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
      final token = await ApiClient().getToken();
      final baseUrl = ApiClient().baseUrl;
      final response = await http.post(
        Uri.parse('$baseUrl/api/support/ticket'),
        headers: {
          if (token != null) 'Authorization': 'Bearer $token',
          'Content-Type': 'application/json',
          'x-idempotency-key': 'ticket_rider_${DateTime.now().millisecondsSinceEpoch}',
        },
        body: jsonEncode({
          'category': category,
          'subject': subject,
          'description': message,
          'priority': 'NORMAL',
        }),
      );

      if (response.statusCode == 201 || response.statusCode == 200) {
        await fetchTickets();
        return true;
      }
      return false;
    } catch (e) {
      return false;
    }
  }
}

final riderTicketsProvider = StateNotifierProvider.autoDispose<RiderTicketsNotifier, RiderTicketsState>((ref) {
  return RiderTicketsNotifier();
});

final riderTicketMessagesProvider = FutureProvider.autoDispose.family<List<RiderMessageItem>, String>((ref, ticketId) async {
  final token = await ApiClient().getToken();
  final baseUrl = ApiClient().baseUrl;
  final response = await http.get(
    Uri.parse('$baseUrl/api/support/ticket/$ticketId'),
    headers: {
      if (token != null) 'Authorization': 'Bearer $token',
      'Content-Type': 'application/json',
    },
  );

  if (response.statusCode == 200) {
    final data = jsonDecode(response.body);
    final ticketData = data['ticket'];
    final rawMessages = (ticketData['messages'] as List?) ?? [];
    return rawMessages.map((m) => RiderMessageItem.fromJson(m)).toList();
  }
  return [];
});
