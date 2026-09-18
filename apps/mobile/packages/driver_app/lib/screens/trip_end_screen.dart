import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:shared/shared.dart';

import '../providers/driver_state_providers.dart';
import '../providers/theme_provider.dart';

class TripEndScreen extends ConsumerStatefulWidget {
  const TripEndScreen({super.key});

  @override
  ConsumerState<TripEndScreen> createState() => _TripEndScreenState();
}

class _TripEndScreenState extends ConsumerState<TripEndScreen> {
  Timer? _pollingTimer;
  bool _isLoadingQr = true;
  String? _qrErrorMessage;
  String? _qrDataUrl;
  String? _qrImageUrl;
  bool _isPaid = false;
  String _paymentMethod = 'UPI';
  bool _isCheckingStatus = false;
  bool _isSettlingCash = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _initPaymentFlow();
    });
  }

  @override
  void dispose() {
    _pollingTimer?.cancel();
    super.dispose();
  }

  void _initPaymentFlow() {
    _fetchQrCode();
    _startStatusPolling();
  }

  Future<void> _fetchQrCode() async {
    final state = ref.read(driverStateProvider);
    final tripId = state.activeTripId;

    if (tripId == null || tripId.isEmpty) {
      setState(() {
        _isLoadingQr = false;
        _qrErrorMessage = "Active trip not detected. Please collect cash.";
      });
      return;
    }

    setState(() {
      _isLoadingQr = true;
      _qrErrorMessage = null;
    });

    try {
      final res = await ApiClient().post('/v1/payment/trip/$tripId/qr', {});

      if (!mounted) return;

      if (res != null && res['success'] == true && res['qr'] != null) {
        final qr = res['qr'];
        if (qr['status'] == 'completed') {
          setState(() {
            _isLoadingQr = false;
            _isPaid = true;
            _paymentMethod = 'UPI';
          });
          _pollingTimer?.cancel();
          return;
        }

        setState(() {
          _isLoadingQr = false;
          _qrDataUrl = qr['qrDataUrl'];
          _qrImageUrl = qr['qrImageUrl'];
        });
      } else {
        setState(() {
          _isLoadingQr = false;
          _qrErrorMessage = res?['error'] ?? "Failed to generate UPI QR code";
        });
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _isLoadingQr = false;
        _qrErrorMessage = "Network error connecting to payment gateway: $e";
      });
    }
  }

  void _startStatusPolling() {
    _pollingTimer?.cancel();
    _pollingTimer = Timer.periodic(const Duration(seconds: 3), (_) async {
      if (_isPaid || !mounted) {
        _pollingTimer?.cancel();
        return;
      }
      await _checkPaymentStatus(silent: true);
    });
  }

  Future<void> _checkPaymentStatus({bool silent = false}) async {
    final state = ref.read(driverStateProvider);
    final tripId = state.activeTripId;
    if (tripId == null || tripId.isEmpty) return;

    if (!silent) {
      setState(() => _isCheckingStatus = true);
    }

    try {
      final res = await ApiClient().get('/v1/payment/trip/$tripId/status');
      if (!mounted) return;

      if (res != null && res['payment'] != null) {
        final payment = res['payment'];
        if (payment['status'] == 'COMPLETED') {
          _pollingTimer?.cancel();
          setState(() {
            _isPaid = true;
            _paymentMethod = payment['method'] ?? 'UPI';
          });
          if (!silent) {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(
                content: const Text("Payment Verified & Received!"),
                backgroundColor: AppColors.success,
              ),
            );
          }
        } else if (!silent) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text("Payment still pending from rider..."),
              duration: Duration(seconds: 2),
            ),
          );
        }
      }
    } catch (e) {
      if (!silent && mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text("Status check failed: $e")),
        );
      }
    } finally {
      if (!silent && mounted) {
        setState(() => _isCheckingStatus = false);
      }
    }
  }

  Future<void> _settleCash() async {
    final state = ref.read(driverStateProvider);
    final tripId = state.activeTripId;
    if (tripId == null || tripId.isEmpty) return;

    setState(() => _isSettlingCash = true);

    try {
      final res = await ApiClient().post('/v1/payment/trip/$tripId/cash', {});

      if (!mounted) return;

      if (res != null && res['success'] == true) {
        _pollingTimer?.cancel();
        setState(() {
          _isPaid = true;
          _paymentMethod = 'CASH';
        });
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: const Text("Cash payment confirmed & recorded."),
            backgroundColor: AppColors.success,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text("Error settling cash payment: $e")),
        );
      }
    } finally {
      if (mounted) {
        setState(() => _isSettlingCash = false);
      }
    }
  }


  @override
  Widget build(BuildContext context) {
    ref.watch(themeProvider);
    final state = ref.watch(driverStateProvider);
    final notifier = ref.read(driverStateProvider.notifier);

    final double price = state.price ?? 0.0;
    final double commission = price * 0.18;
    final double payout = price * 0.82;

    return Scaffold(
      backgroundColor: AppColors.background,
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 20.0, vertical: 16.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SizedBox(height: 8),

              // Header Status Circle & Title
              Center(
                child: Container(
                  width: 72,
                  height: 72,
                  decoration: BoxDecoration(
                    color: (_isPaid ? AppColors.success : AppColors.primary).withValues(alpha: 0.12),
                    shape: BoxShape.circle,
                  ),
                  child: Icon(
                    _isPaid ? LucideIcons.checkCircle2 : LucideIcons.qrCode,
                    color: _isPaid ? AppColors.success : AppColors.primary,
                    size: 38,
                  ),
                ),
              ),
              const SizedBox(height: 16),
              Center(
                child: Text(
                  _isPaid ? "Payment Received!" : "Collect Payment",
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 22,
                    fontWeight: FontWeight.w600,
                    color: AppColors.textPrimary,
                  ),
                ),
              ),
              const SizedBox(height: 4),
              Center(
                child: Text(
                  _isPaid
                      ? "₹${price.toStringAsFixed(2)} settled via ${_paymentMethod == 'CASH' ? 'Cash Collection' : 'Online UPI'}"
                      : "Show Dynamic UPI QR to Passenger or Collect Cash",
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 13,
                    color: AppColors.textSecondary,
                  ),
                  textAlign: TextAlign.center,
                ),
              ),
              const SizedBox(height: 16),

              // Main Dynamic QR or Payment Success Section
              if (!_isPaid) _buildQrPaymentSection(price) else _buildSuccessFareSection(price, commission, payout),

              const SizedBox(height: 16),

              // Passenger Details Card
              GlassCard(
                borderRadius: 16,
                padding: const EdgeInsets.all(12.0),
                child: Row(
                  children: [
                    CircleAvatar(
                      radius: 18,
                      backgroundColor: AppColors.primary.withValues(alpha: 0.12),
                      child: Text(
                        (state.riderName ?? "R")[0].toUpperCase(),
                        style: GoogleFonts.plusJakartaSans(
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                          color: AppColors.primary,
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            state.riderName ?? "Rider",
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 14,
                              fontWeight: FontWeight.w500,
                              color: AppColors.textPrimary,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Row(
                            children: [
                              const Icon(LucideIcons.mapPin, size: 12, color: AppColors.primary),
                              const SizedBox(width: 4),
                              Expanded(
                                child: Text(
                                  state.dropoffAddress ?? "Dropoff Location",
                                  style: GoogleFonts.plusJakartaSans(
                                    fontSize: 11.5,
                                    color: AppColors.textSecondary,
                                  ),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 24),

              // Primary Action Buttons
              if (!_isPaid) ...[
                ElevatedButton.icon(
                  onPressed: _isSettlingCash ? null : _settleCash,
                  icon: _isSettlingCash
                      ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                      : const Icon(LucideIcons.banknote, size: 18),
                  label: Text("RECEIVED CASH INSTEAD (₹${price.toStringAsFixed(0)})"),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF1E293B),
                    foregroundColor: Colors.white,
                    side: BorderSide(color: AppColors.border),
                    minimumSize: const Size.fromHeight(52),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                ),

              ] else ...[
                ElevatedButton(
                  onPressed: () {
                    notifier.resetToOnline();
                    context.go('/home');
                  },
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppColors.primary,
                    minimumSize: const Size.fromHeight(56),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  ),
                  child: Text(
                    "READY FOR NEXT RIDE",
                    style: GoogleFonts.plusJakartaSans(fontSize: 15, fontWeight: FontWeight.w600, color: Colors.white),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildQrPaymentSection(double price) {
    if (_isLoadingQr) {
      return Container(
        height: 280,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: AppColors.surfaceCard,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: AppColors.border),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const CircularProgressIndicator(color: AppColors.primary),
            const SizedBox(height: 16),
            Text(
              "Generating UPI QR Code...",
              style: GoogleFonts.plusJakartaSans(color: AppColors.textSecondary, fontSize: 13),
            ),
          ],
        ),
      );
    }

    if (_qrErrorMessage != null) {
      return Container(
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(
          color: AppColors.surfaceCard,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: AppColors.error.withValues(alpha: 0.4)),
        ),
        child: Column(
          children: [
            Icon(LucideIcons.alertCircle, color: AppColors.error, size: 36),
            const SizedBox(height: 12),
            Text(
              "UPI QR Generation Failed",
              style: GoogleFonts.plusJakartaSans(fontWeight: FontWeight.w600, color: AppColors.textPrimary),
            ),
            const SizedBox(height: 6),
            Text(
              _qrErrorMessage!,
              style: GoogleFonts.plusJakartaSans(fontSize: 12, color: AppColors.textSecondary),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 16),
            ElevatedButton.icon(
              onPressed: _fetchQrCode,
              icon: const Icon(LucideIcons.rotateCw, size: 16),
              label: const Text("Retry QR Generation"),
              style: ElevatedButton.styleFrom(
                backgroundColor: AppColors.primary,
                foregroundColor: Colors.white,
              ),
            ),
          ],
        ),
      );
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 20),
      decoration: BoxDecoration(
        color: AppColors.surfaceCard,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: AppColors.border),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.15),
            blurRadius: 16,
            offset: const Offset(0, 6),
          ),
        ],
      ),
      child: Column(
        children: [
          // Amount Banner
          Text(
            "TOTAL FARE",
            style: GoogleFonts.plusJakartaSans(
              fontSize: 11,
              fontWeight: FontWeight.w600,
              color: AppColors.primary,
              letterSpacing: 1.2,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            "₹${price.toStringAsFixed(2)}",
            style: GoogleFonts.plusJakartaSans(
              fontSize: 32,
              fontWeight: FontWeight.w700,
              color: AppColors.textPrimary,
            ),
          ),
          const SizedBox(height: 16),

          // High-Contrast White Background for Camera Scanning
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(16),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.1),
                  blurRadius: 10,
                ),
              ],
            ),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: _qrDataUrl != null && _qrDataUrl!.contains(',')
                  ? Image.memory(
                      base64Decode(_qrDataUrl!.split(',').last),
                      width: 180,
                      height: 180,
                      fit: BoxFit.contain,
                    )
                  : (_qrImageUrl != null
                      ? Image.network(
                          _qrImageUrl!,
                          width: 180,
                          height: 180,
                          fit: BoxFit.contain,
                          errorBuilder: (_, __, ___) => const Icon(LucideIcons.qrCode, size: 80, color: Colors.black),
                        )
                      : const Icon(LucideIcons.qrCode, size: 120, color: Colors.black)),
            ),
          ),
          const SizedBox(height: 12),

          // Supported UPI Apps Row
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              _buildUpiBadge("GPay"),
              const SizedBox(width: 8),
              _buildUpiBadge("PhonePe"),
              const SizedBox(width: 8),
              _buildUpiBadge("Paytm"),
              const SizedBox(width: 8),
              _buildUpiBadge("BHIM"),
              const SizedBox(width: 8),
              _buildUpiBadge("CRED"),
            ],
          ),
          const SizedBox(height: 16),

          // Pulsing Waiting Indicator & Manual Check Button
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const SizedBox(
                width: 14,
                height: 14,
                child: CircularProgressIndicator(strokeWidth: 2, color: AppColors.primary),
              ),
              const SizedBox(width: 8),
              Text(
                "Waiting for passenger to scan & pay...",
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 12,
                  color: AppColors.textSecondary,
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),

          OutlinedButton.icon(
            onPressed: _isCheckingStatus ? null : () => _checkPaymentStatus(silent: false),
            icon: _isCheckingStatus
                ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(LucideIcons.refreshCw, size: 14),
            label: const Text("Check Payment Status"),
            style: OutlinedButton.styleFrom(
              foregroundColor: AppColors.primary,
              side: const BorderSide(color: AppColors.primary),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildUpiBadge(String name) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: AppColors.border),
      ),
      child: Text(
        name,
        style: GoogleFonts.plusJakartaSans(
          fontSize: 9.5,
          fontWeight: FontWeight.w600,
          color: AppColors.textSecondary,
        ),
      ),
    );
  }

  Widget _buildSuccessFareSection(double price, double commission, double payout) {
    return GlassCard(
      borderRadius: 24,
      padding: const EdgeInsets.all(20.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                "SETTLEMENT SUMMARY",
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w600,
                  color: AppColors.success,
                  letterSpacing: 1.2,
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: AppColors.success.withValues(alpha: 0.15),
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  _paymentMethod == 'CASH' ? "CASH COLLECTED" : "ONLINE UPI",
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 10.5,
                    fontWeight: FontWeight.w600,
                    color: AppColors.success,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 20),
          _buildFareRow("Total Fare Charged", "₹${price.toStringAsFixed(2)}"),
          const SizedBox(height: 10),
          _buildFareRow("Platform Fee (18%)", "- ₹${commission.toStringAsFixed(2)}"),
          Divider(color: AppColors.border, height: 28),
          _buildFareRow(
            "Your Net Earnings (82%)",
            "₹${payout.toStringAsFixed(2)}",
            isBold: true,
            valueColor: AppColors.success,
          ),
        ],
      ),
    );
  }

  Widget _buildFareRow(String label, String value, {bool isBold = false, Color? valueColor}) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          label,
          style: GoogleFonts.plusJakartaSans(
            fontSize: 13.5,
            fontWeight: isBold ? FontWeight.w600 : FontWeight.w400,
            color: isBold ? AppColors.textPrimary : AppColors.textSecondary,
          ),
        ),
        Text(
          value,
          style: GoogleFonts.plusJakartaSans(
            fontSize: 13.5,
            fontWeight: isBold ? FontWeight.w600 : FontWeight.w400,
            color: valueColor ?? AppColors.textPrimary,
          ),
        ),
      ],
    );
  }
}
