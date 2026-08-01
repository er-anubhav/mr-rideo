import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:http/http.dart' as http;
import 'package:shared/shared.dart';
import '../providers/driver_support_providers.dart';
import '../providers/driver_state_providers.dart';

class DriverSupportScreen extends ConsumerStatefulWidget {
  final String? initialCategory;
  final String? initialSubject;

  const DriverSupportScreen({
    super.key,
    this.initialCategory,
    this.initialSubject,
  });

  @override
  ConsumerState<DriverSupportScreen> createState() => _DriverSupportScreenState();
}

class _DriverSupportScreenState extends ConsumerState<DriverSupportScreen> with SingleTickerProviderStateMixin {
  late TabController _tabController;
  final _formKey = GlobalKey<FormState>();
  String _selectedCategory = 'ACCOUNT_KYC';
  final _subjectController = TextEditingController();
  final _messageController = TextEditingController();
  bool _isSubmitting = false;
  Timer? _ticketListTimer;

  final List<String> _categories = [
    'ACCOUNT_KYC',
    'EARNINGS',
    'RIDE_ISSUES',
    'TECHNICAL',
    'GENERAL',
  ];

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
    if (widget.initialCategory != null && widget.initialCategory!.isNotEmpty) {
      _selectedCategory = widget.initialCategory!;
    }
    if (widget.initialSubject != null && widget.initialSubject!.isNotEmpty) {
      _subjectController.text = widget.initialSubject!;
    } else {
      _subjectController.text = 'KYC Verification Assistance';
    }

    // Auto-poll support tickets every 4 seconds to get real-time admin replies/updates
    _ticketListTimer = Timer.periodic(const Duration(seconds: 4), (_) {
      ref.read(driverTicketsProvider.notifier).fetchTickets();
    });
  }

  @override
  void dispose() {
    _ticketListTimer?.cancel();
    _tabController.dispose();
    _subjectController.dispose();
    _messageController.dispose();
    super.dispose();
  }

  void _showNewTicketModal(BuildContext context, bool isUnapproved) {
    final availableCategories = isUnapproved ? ['ACCOUNT_KYC'] : _categories;
    if (!_selectedCategory.contains('ACCOUNT_KYC') && isUnapproved) {
      _selectedCategory = 'ACCOUNT_KYC';
    }

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (modalCtx, setModalState) {
            return Padding(
              padding: EdgeInsets.only(
                top: 20,
                left: 20,
                right: 20,
                bottom: MediaQuery.of(modalCtx).viewInsets.bottom + 20,
              ),
              child: Form(
                key: _formKey,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text(
                          'Create Support Ticket',
                          style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                        ),
                        IconButton(
                          icon: const Icon(Icons.close),
                          onPressed: () => Navigator.pop(modalCtx),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      value: _selectedCategory,
                      decoration: const InputDecoration(
                        labelText: 'Category',
                        border: OutlineInputBorder(),
                      ),
                      items: availableCategories.map((c) {
                        final label = c == 'ACCOUNT_KYC' ? 'Verification & Document Support' : c.replaceAll('_', ' ');
                        return DropdownMenuItem(
                          value: c,
                          child: Text(label),
                        );
                      }).toList(),
                      onChanged: (val) {
                        if (val != null) {
                          setModalState(() => _selectedCategory = val);
                        }
                      },
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _subjectController,
                      decoration: const InputDecoration(
                        labelText: 'Subject',
                        hintText: 'Brief description of your verification issue',
                        border: OutlineInputBorder(),
                      ),
                      validator: (val) => val == null || val.trim().isEmpty ? 'Please enter a subject' : null,
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _messageController,
                      maxLines: 4,
                      decoration: const InputDecoration(
                        labelText: 'Message Detail',
                        hintText: 'Provide details about your query or problem...',
                        border: OutlineInputBorder(),
                      ),
                      validator: (val) => val == null || val.trim().isEmpty ? 'Please enter details' : null,
                    ),
                    const SizedBox(height: 16),
                    SizedBox(
                      width: double.infinity,
                      height: 48,
                      child: ElevatedButton(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppColors.primary,
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                        onPressed: _isSubmitting
                            ? null
                            : () async {
                                if (_formKey.currentState!.validate()) {
                                  setModalState(() => _isSubmitting = true);
                                  await ref
                                      .read(driverTicketsProvider.notifier)
                                      .createTicket(
                                        category: _selectedCategory,
                                        subject: _subjectController.text.trim(),
                                        message: _messageController.text.trim(),
                                      );
                                  setModalState(() => _isSubmitting = false);
                                  if (modalCtx.mounted) {
                                    Navigator.pop(modalCtx);
                                    _subjectController.clear();
                                    _messageController.clear();
                                    _tabController.animateTo(1);
                                    ScaffoldMessenger.of(context).showSnackBar(
                                      const SnackBar(content: Text('Support ticket submitted successfully')),
                                    );
                                  }
                                }
                              },
                        child: _isSubmitting
                            ? const CircularProgressIndicator(color: Colors.white)
                            : Text(
                                'Submit Ticket',
                                style: GoogleFonts.plusJakartaSans(
                                  color: Colors.white,
                                  fontSize: 15,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                      ),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }

  void _openTicketChatScreen(BuildContext context, SupportTicketItem ticket) {
    Navigator.push(
      context,
      MaterialPageRoute(builder: (context) => DriverTicketChatScreen(ticket: ticket)),
    );
  }

  Widget _buildStatusChip(String status) {
    Color bg;
    Color fg;

    switch (status.toUpperCase()) {
      case 'OPEN':
        bg = Colors.orange.shade50;
        fg = Colors.orange.shade800;
        break;
      case 'IN_PROGRESS':
        bg = Colors.blue.shade50;
        fg = Colors.blue.shade800;
        break;
      case 'RESOLVED':
      case 'CLOSED':
        bg = Colors.green.shade50;
        fg = Colors.green.shade800;
        break;
      default:
        bg = Colors.grey.shade100;
        fg = Colors.grey.shade700;
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Text(
        status.replaceAll('_', ' '),
        style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: fg),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final driverState = ref.watch(driverStateProvider);
    final isUnapproved = driverState.kycStatus != KycStatus.approved;
    final faqsAsync = ref.watch(driverFaqsProvider);
    final ticketsState = ref.watch(driverTicketsProvider);

    return Scaffold(
      appBar: AppBar(
        title: Text(isUnapproved ? 'KYC & Verification Support' : 'Captain Help & Support'),
        backgroundColor: Colors.white,
        foregroundColor: Colors.black,
        elevation: 1,
        bottom: TabBar(
          controller: _tabController,
          labelColor: AppColors.primary,
          unselectedLabelColor: Colors.grey,
          indicatorColor: AppColors.primary,
          tabs: const [
            Tab(text: 'Help FAQs'),
            Tab(text: 'My Tickets'),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          // ── Tab 1: FAQs ──
          faqsAsync.when(
            data: (faqsList) {
              final rawFaqs = faqsList.isNotEmpty ? faqsList : defaultDriverFaqs;
              final faqs = isUnapproved
                  ? rawFaqs.where((f) => f['category'] == 'ACCOUNT_KYC' || f['category'] == 'GENERAL').toList()
                  : rawFaqs;
              return ListView.builder(
                padding: const EdgeInsets.all(16),
                itemCount: faqs.length,
                itemBuilder: (context, index) {
                  final faq = faqs[index];
                  return Card(
                    margin: const EdgeInsets.only(bottom: 12),
                    elevation: 1,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    child: ExpansionTile(
                      initiallyExpanded: true,
                      leading: Icon(LucideIcons.helpCircle, color: AppColors.primary),
                      title: Text(
                        faq['question'] ?? '',
                        style: GoogleFonts.plusJakartaSans(fontWeight: FontWeight.w400, fontSize: 13.5, color: AppColors.textPrimary),
                      ),
                      children: [
                        Padding(
                          padding: const EdgeInsets.fromLTRB(16.0, 0, 16.0, 16.0),
                          child: Text(
                            faq['answer'] ?? '',
                            style: GoogleFonts.plusJakartaSans(fontWeight: FontWeight.w400, fontSize: 12.5, color: AppColors.textSecondary, height: 1.5),
                          ),
                        ),
                      ],
                    ),
                  );
                },
              );
            },
            loading: () {
              final faqs = isUnapproved
                  ? defaultDriverFaqs.where((f) => f['category'] == 'ACCOUNT_KYC').toList()
                  : defaultDriverFaqs;
              return ListView.builder(
                padding: const EdgeInsets.all(16),
                itemCount: faqs.length,
                itemBuilder: (context, index) {
                  final faq = faqs[index];
                  return Card(
                    margin: const EdgeInsets.only(bottom: 12),
                    elevation: 1,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    child: ExpansionTile(
                      initiallyExpanded: true,
                      leading: Icon(LucideIcons.helpCircle, color: AppColors.primary),
                      title: Text(
                        faq['question'] ?? '',
                        style: GoogleFonts.plusJakartaSans(fontWeight: FontWeight.w400, fontSize: 13.5, color: AppColors.textPrimary),
                      ),
                      children: [
                        Padding(
                          padding: const EdgeInsets.fromLTRB(16.0, 0, 16.0, 16.0),
                          child: Text(
                            faq['answer'] ?? '',
                            style: GoogleFonts.plusJakartaSans(fontWeight: FontWeight.w400, fontSize: 12.5, color: AppColors.textSecondary, height: 1.5),
                          ),
                        ),
                      ],
                    ),
                  );
                },
              );
            },
            error: (_, __) {
              final faqs = isUnapproved
                  ? defaultDriverFaqs.where((f) => f['category'] == 'ACCOUNT_KYC').toList()
                  : defaultDriverFaqs;
              return ListView.builder(
                padding: const EdgeInsets.all(16),
                itemCount: faqs.length,
                itemBuilder: (context, index) {
                  final faq = faqs[index];
                  return Card(
                    margin: const EdgeInsets.only(bottom: 12),
                    elevation: 1,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    child: ExpansionTile(
                      initiallyExpanded: true,
                      leading: Icon(LucideIcons.helpCircle, color: AppColors.primary),
                      title: Text(
                        faq['question'] ?? '',
                        style: GoogleFonts.plusJakartaSans(fontWeight: FontWeight.w400, fontSize: 13.5, color: AppColors.textPrimary),
                      ),
                      children: [
                        Padding(
                          padding: const EdgeInsets.fromLTRB(16.0, 0, 16.0, 16.0),
                          child: Text(
                            faq['answer'] ?? '',
                            style: GoogleFonts.plusJakartaSans(fontWeight: FontWeight.w400, fontSize: 12.5, color: AppColors.textSecondary, height: 1.5),
                          ),
                        ),
                      ],
                    ),
                  );
                },
              );
            },
          ),

          // ── Tab 2: My Tickets ──
          ticketsState.isLoading
              ? const Center(child: CircularProgressIndicator())
              : ticketsState.tickets.isEmpty
                  ? Center(
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(Icons.support_agent, size: 64, color: Colors.grey.shade400),
                          const SizedBox(height: 12),
                          const Text('No support tickets yet', style: TextStyle(fontSize: 16, color: Colors.grey)),
                          const SizedBox(height: 8),
                          ElevatedButton.icon(
                            style: ElevatedButton.styleFrom(
                              backgroundColor: AppColors.primary,
                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                              minimumSize: Size.zero,
                              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
                            ),
                            onPressed: () => _showNewTicketModal(context, isUnapproved),
                            icon: const Icon(LucideIcons.plus, color: Colors.white, size: 14),
                            label: Text('Create Ticket', style: GoogleFonts.plusJakartaSans(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w400)),
                          ),
                        ],
                      ),
                    )
                  : RefreshIndicator(
                      onRefresh: () async {
                        await ref.read(driverTicketsProvider.notifier).fetchTickets();
                      },
                      child: ListView.builder(
                        padding: const EdgeInsets.all(16),
                        itemCount: ticketsState.tickets.length,
                        itemBuilder: (context, index) {
                        final ticket = ticketsState.tickets[index];
                        return Card(
                          margin: const EdgeInsets.only(bottom: 12),
                          elevation: 2,
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          child: ListTile(
                            contentPadding: const EdgeInsets.all(16),
                            title: Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Expanded(
                                  child: Text(
                                    ticket.subject,
                                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                                _buildStatusChip(ticket.status),
                              ],
                            ),
                            subtitle: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const SizedBox(height: 8),
                                Text(
                                  ticket.lastMessage,
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(color: Colors.grey.shade600, fontSize: 13),
                                ),
                                const SizedBox(height: 8),
                                Row(
                                  children: [
                                    Icon(Icons.category_outlined, size: 14, color: Colors.grey.shade500),
                                    const SizedBox(width: 4),
                                    Text(
                                      ticket.category,
                                      style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                            onTap: () => _openTicketChatScreen(context, ticket),
                          ),
                        );
                      },
                    ),
                  ),
        ],
      ),
      floatingActionButton: FloatingActionButton.small(
        onPressed: () => _showNewTicketModal(context, isUnapproved),
        backgroundColor: AppColors.primary,
        tooltip: "Create Ticket",
        child: const Icon(LucideIcons.plus, color: Colors.white, size: 18),
      ),
    );
  }
}

class DriverTicketChatScreen extends ConsumerStatefulWidget {
  final SupportTicketItem ticket;
  const DriverTicketChatScreen({super.key, required this.ticket});

  @override
  ConsumerState<DriverTicketChatScreen> createState() => _DriverTicketChatScreenState();
}

class _DriverTicketChatScreenState extends ConsumerState<DriverTicketChatScreen> {
  final _replyController = TextEditingController();
  bool _isSending = false;
  Timer? _chatPollTimer;

  @override
  void initState() {
    super.initState();
    // Auto-poll support thread messages every 3 seconds for live replies
    _chatPollTimer = Timer.periodic(const Duration(seconds: 3), (_) {
      if (mounted) {
        ref.invalidate(ticketMessagesProvider(widget.ticket.id));
      }
    });
  }

  @override
  void dispose() {
    _chatPollTimer?.cancel();
    _replyController.dispose();
    super.dispose();
  }

  Future<void> _sendReply() async {
    final text = _replyController.text.trim();
    if (text.isEmpty) return;

    setState(() => _isSending = true);
    try {
      final res = await ApiClient().post('/support/ticket/${widget.ticket.id}/reply', {'message': text});
      if (res != null && mounted) {
        _replyController.clear();
        ref.invalidate(ticketMessagesProvider(widget.ticket.id));
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not send reply: $e')),
        );
      }
    }
    if (mounted) setState(() => _isSending = false);
  }

  @override
  Widget build(BuildContext context) {
    final messagesAsync = ref.watch(ticketMessagesProvider(widget.ticket.id));

    return Scaffold(
      appBar: AppBar(
        toolbarHeight: 60,
        titleSpacing: 0,
        title: Text(
          widget.ticket.subject,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: GoogleFonts.plusJakartaSans(
            fontSize: 16,
            fontWeight: FontWeight.w400,
            height: 1.2,
            color: Colors.black87,
          ),
        ),
        backgroundColor: Colors.white,
        foregroundColor: Colors.black,
        elevation: 0.5,
        actions: [
          if (widget.ticket.status != 'CLOSED' && widget.ticket.status != 'RESOLVED')
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: IconButton(
                tooltip: 'Close Ticket',
                onPressed: () async {
                  final confirm = await showDialog<bool>(
                    context: context,
                    builder: (ctx) => AlertDialog(
                      title: const Text('Close Support Ticket?'),
                      content: const Text('Are you sure you want to mark this support ticket as resolved and close it?'),
                      actions: [
                        TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
                        TextButton(
                          onPressed: () => Navigator.pop(ctx, true),
                          child: const Text('Close Ticket', style: TextStyle(color: Colors.red)),
                        ),
                      ],
                    ),
                  );

                  if (confirm == true && mounted) {
                    await ref.read(driverTicketsProvider.notifier).closeTicket(widget.ticket.id);
                    if (mounted) {
                      Navigator.pop(context);
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(content: Text('Ticket closed successfully.')),
                      );
                    }
                  }
                },
                icon: const Icon(LucideIcons.checkCircle2, size: 22, color: Colors.red),
              ),
            ),
        ],
      ),
      body: Column(
        children: [
          Expanded(
            child: messagesAsync.when(
              data: (messages) {
                if (messages.isEmpty) {
                  return const Center(child: Text('No messages in thread yet.'));
                }
                return RefreshIndicator(
                  onRefresh: () async {
                    ref.invalidate(ticketMessagesProvider(widget.ticket.id));
                  },
                  child: ListView.builder(
                    padding: const EdgeInsets.all(16),
                    itemCount: messages.length,
                    itemBuilder: (context, index) {
                    final msg = messages[index];
                    final isDriver = msg.senderRole == 'DRIVER';

                    return Align(
                      alignment: isDriver ? Alignment.centerRight : Alignment.centerLeft,
                      child: Container(
                        margin: const EdgeInsets.only(bottom: 12),
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                        decoration: BoxDecoration(
                          color: isDriver ? AppColors.primary : Colors.grey.shade200,
                          borderRadius: BorderRadius.circular(16).copyWith(
                            bottomRight: isDriver ? const Radius.circular(0) : const Radius.circular(16),
                            bottomLeft: !isDriver ? const Radius.circular(0) : const Radius.circular(16),
                          ),
                        ),
                        constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.75),
                        child: Column(
                          crossAxisAlignment: isDriver ? CrossAxisAlignment.end : CrossAxisAlignment.start,
                          children: [
                            Text(
                              isDriver ? 'You (Captain)' : 'Support Agent (${msg.senderRole})',
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.bold,
                                color: isDriver ? Colors.amber : Colors.blue.shade800,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              msg.message,
                              style: TextStyle(
                                fontSize: 14,
                                color: isDriver ? Colors.white : Colors.black87,
                              ),
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              );
              },
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (err, _) => Center(child: Text('Error loading messages: $err')),
            ),
          ),
          Container(
            padding: const EdgeInsets.all(12),
            color: Colors.white,
            child: SafeArea(
              child: Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _replyController,
                      decoration: InputDecoration(
                        hintText: 'Type your message...',
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(24)),
                        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  IconButton(
                    icon: _isSending
                        ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))
                        : const Icon(Icons.send, color: AppColors.primary),
                    onPressed: _isSending ? null : _sendReply,
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
