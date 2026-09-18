import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:shared/shared.dart';

import '../providers/ui_state_providers.dart';

class TripSummaryScreen extends ConsumerStatefulWidget {
  const TripSummaryScreen({super.key});

  @override
  ConsumerState<TripSummaryScreen> createState() => _TripSummaryScreenState();
}

class _TripSummaryScreenState extends ConsumerState<TripSummaryScreen> {
  int _selectedRating = 5;
  final TextEditingController _commentController = TextEditingController();
  Timer? _paymentPollTimer;
  bool _isPaid = false;
  String _paymentMethod = 'UPI';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _startPaymentPolling();
    });
  }

  @override
  void dispose() {
    _paymentPollTimer?.cancel();
    _commentController.dispose();
    super.dispose();
  }

  void _startPaymentPolling() {
    final booking = ref.read(bookingProvider);
    final tripId = booking.tripId;
    if (tripId == null || tripId.isEmpty) return;

    _paymentPollTimer?.cancel();
    _paymentPollTimer = Timer.periodic(const Duration(seconds: 3), (_) async {
      if (_isPaid || !mounted) {
        _paymentPollTimer?.cancel();
        return;
      }

      try {
        final res = await ApiClient().get('/v1/payment/trip/$tripId/status');
        if (!mounted) return;
        if (res != null && res['payment'] != null) {
          final payment = res['payment'];
          if (payment['status'] == 'COMPLETED') {
            _paymentPollTimer?.cancel();
            setState(() {
              _isPaid = true;
              _paymentMethod = payment['method'] ?? 'UPI';
            });
          }
        }
      } catch (_) {}
    });
  }

  @override
  Widget build(BuildContext context) {
    final booking = ref.watch(bookingProvider);
    final location = ref.watch(locationProvider);

    // Dynamic fare breakdown from booking price
    final double totalPrice = booking.price ?? 120.0;
    final double baseFare = (totalPrice / 1.08).roundToDouble(); // reverse 8% tax
    final double taxes = double.parse((totalPrice - baseFare).toStringAsFixed(2));
    const double platformFee = 5.0;
    final double grandTotal = totalPrice + platformFee;

    final String vehicleLabel = booking.vehicleName ?? "Mr. Rideo Ride";
    final String destination = location.destinationAddress.isNotEmpty
        ? location.destinationAddress
        : "Destination";

    return Scaffold(
      backgroundColor: AppColors.surface,
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 24.0, vertical: 12.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const SizedBox(height: 12),
              // Success check circle
              Center(
                child: Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: AppColors.success,
                    shape: BoxShape.circle,
                  ),
                  child: const Icon(
                    LucideIcons.check,
                    color: Colors.white,
                    size: 40,
                  ),
                ),
              ),
              const SizedBox(height: 16),
              Center(
                child: Text(
                  "You Have Arrived",
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 22,
                    fontWeight: FontWeight.w600,
                    letterSpacing: -0.5,
                    color: AppColors.textPrimary,
                  ),
                ),
              ),
              Center(
                child: Text(
                  "Destination: $destination",
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 13,
                    color: AppColors.textSecondary,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              const SizedBox(height: 20),

              // Dynamic Payment Status Banner
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: (_isPaid ? AppColors.success : AppColors.primary).withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(
                    color: (_isPaid ? AppColors.success : AppColors.primary).withValues(alpha: 0.3),
                  ),
                ),
                child: Row(
                  children: [
                    Icon(
                      _isPaid ? LucideIcons.checkCircle2 : LucideIcons.qrCode,
                      color: _isPaid ? AppColors.success : AppColors.primary,
                      size: 22,
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            _isPaid ? "Payment Received" : "Payment Pending",
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
                              color: AppColors.textPrimary,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            _isPaid
                                ? "₹${grandTotal.toStringAsFixed(2)} confirmed via $_paymentMethod"
                                : "Please scan the Dynamic UPI QR on your driver's screen or pay cash.",
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 11.5,
                              color: AppColors.textSecondary,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 20),

              // 1. Receipt Breakdown Card
              GlassCard(
                padding: const EdgeInsets.all(18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          "Trip Receipt",
                          style: GoogleFonts.plusJakartaSans(
                            fontSize: 15,
                            fontWeight: FontWeight.w600,
                            color: AppColors.textPrimary,
                          ),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                          decoration: BoxDecoration(
                            color: AppColors.primary.withValues(alpha: 0.15),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Text(
                            vehicleLabel,
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 11,
                              fontWeight: FontWeight.w500,
                              color: AppColors.primary,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    _buildReceiptRow("Base Fare", "₹${baseFare.toStringAsFixed(2)}"),
                    const SizedBox(height: 8),
                    _buildReceiptRow("Taxes & GST", "₹${taxes.toStringAsFixed(2)}"),
                    const SizedBox(height: 8),
                    _buildReceiptRow("Platform Fee", "₹${platformFee.toStringAsFixed(2)}"),
                    const SizedBox(height: 12),
                    Divider(color: AppColors.border),
                    const SizedBox(height: 12),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          "Total Amount",
                          style: GoogleFonts.plusJakartaSans(
                            fontSize: 14,
                            fontWeight: FontWeight.w600,
                            color: AppColors.textPrimary,
                          ),
                        ),
                        Text(
                          "₹${grandTotal.toStringAsFixed(2)}",
                          style: GoogleFonts.plusJakartaSans(
                            fontSize: 20,
                            fontWeight: FontWeight.w700,
                            color: AppColors.textPrimary,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 24),

              // 2. Interactive Star Rating Picker
              Center(
                child: Text(
                  "Rate Your Ride Experience",
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 14.5,
                    fontWeight: FontWeight.w600,
                    color: AppColors.textPrimary,
                  ),
                ),
              ),
              const SizedBox(height: 10),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: List.generate(5, (index) {
                  final starVal = index + 1;
                  final isLit = starVal <= _selectedRating;
                  return IconButton(
                    iconSize: 34,
                    icon: Icon(
                      isLit ? Icons.star : Icons.star_border,
                      color: isLit ? AppColors.primary : AppColors.textMuted,
                    ),
                    onPressed: () {
                      setState(() {
                        _selectedRating = starVal;
                      });
                    },
                  );
                }),
              ),
              const SizedBox(height: 14),

              // Feedback Comments Box
              TextField(
                controller: _commentController,
                maxLines: 2,
                style: GoogleFonts.plusJakartaSans(fontSize: 13, color: AppColors.textPrimary),
                decoration: const InputDecoration(
                  hintText: "Add your review (optional)...",
                  contentPadding: EdgeInsets.all(12),
                ),
              ),

              const SizedBox(height: 24),

              // Submit & Done Button
              PrimaryButton(
                text: "Done",
                onPressed: () {
                  final trips = ref.read(tripHistoryProvider);
                  if (trips.isNotEmpty) {
                    final latestTripId = trips.first["id"] as String;
                    ref.read(tripHistoryProvider.notifier).updateTripRating(latestTripId, _selectedRating);
                  }
                  ref.read(bookingProvider.notifier).reset();
                  ref.read(locationProvider.notifier).clearDestination();
                  context.go('/home');
                },
              ),
              const SizedBox(height: 16),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildReceiptRow(String label, String value, {bool isPromo = false}) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          label,
          style: GoogleFonts.plusJakartaSans(
            fontSize: 13,
            color: AppColors.textSecondary,
          ),
        ),
        Text(
          value,
          style: GoogleFonts.plusJakartaSans(
            fontSize: 13,
            fontWeight: FontWeight.w500,
            color: isPromo ? AppColors.success : AppColors.textPrimary,
          ),
        ),
      ],
    );
  }
}
