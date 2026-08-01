import 'dart:math';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:shared/shared.dart';
import 'package:url_launcher/url_launcher.dart';

import '../providers/driver_state_providers.dart';
import '../providers/theme_provider.dart';
import '../widgets/ola_map_widget.dart';

class TripActiveScreen extends ConsumerStatefulWidget {
  const TripActiveScreen({super.key});

  @override
  ConsumerState<TripActiveScreen> createState() => _TripActiveScreenState();
}

class _TripActiveScreenState extends ConsumerState<TripActiveScreen> {
  final List<TextEditingController> _controllers = List.generate(4, (_) => TextEditingController());
  final List<FocusNode> _focusNodes = List.generate(4, (_) => FocusNode());
  String _errorMessage = '';

  double _calculateCompassBearing(double startLat, double startLng, double endLat, double endLng) {
    final lat1 = startLat * pi / 180;
    final lat2 = endLat * pi / 180;
    final dLng = (endLng - startLng) * pi / 180;

    final y = sin(dLng) * cos(lat2);
    final x = cos(lat1) * sin(lat2) - sin(lat1) * cos(lat2) * cos(dLng);

    final brng = atan2(y, x);
    return (brng * 180 / pi + 360) % 360;
  }

  @override
  void dispose() {
    for (var controller in _controllers) {
      controller.dispose();
    }
    for (var node in _focusNodes) {
      node.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final themeMode = ref.watch(themeProvider);
    final isDark = themeMode == ThemeMode.dark ||
        (themeMode == ThemeMode.system && AppColors.isDark);
    final state = ref.watch(driverStateProvider);
    final notifier = ref.read(driverStateProvider.notifier);

    // If completed, go to trip completed screen
    ref.listen<DriverState>(driverStateProvider, (previous, next) {
      if (next.dutyStatus == DriverDutyStatus.tripCompleted) {
        context.go('/trip-end');
      } else if (next.dutyStatus == DriverDutyStatus.online) {
        context.go('/home');
      }
    });

    final double dLat = state.driverLat;
    final double dLng = state.driverLng;
    final double destLat = state.dropoffLat ?? (dLat - 0.01);
    final double destLng = state.dropoffLng ?? (dLng - 0.01);

    final bool isTripStarted = state.dutyStatus == DriverDutyStatus.tripInProgress;

    final double targetLat = isTripStarted ? destLat : (state.pickupLat ?? dLat);
    final double targetLng = isTripStarted ? destLng : (state.pickupLng ?? dLng);
    final String targetAddress = isTripStarted
        ? (state.dropoffAddress ?? "Dropoff Location")
        : (state.pickupAddress ?? "Pickup Location");
    final String navSubtext = isTripStarted
        ? "Tap to Navigate to Dropoff via Google Maps"
        : "Tap to Navigate to Pickup via Google Maps";

    return Scaffold(
      backgroundColor: AppColors.background,
      body: Stack(
        children: [
          // 1. Map Navigation
          Positioned.fill(
            child: OlaMapWidget(
              centerLat: dLat,
              centerLng: dLng,
              pickupLat: dLat,
              pickupLng: dLng,
              destLat: destLat,
              destLng: destLng,
              bearing: _calculateCompassBearing(dLat, dLng, destLat, destLng),
              tilt: 45.0,
              zoom: 17.5,
              isDark: isDark,
            ),
          ),

          // 2. Top Banner Card (Clean small message)
          Positioned(
            top: 56,
            left: 20,
            right: 20,
            child: GlassCard(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              borderRadius: 16,
              borderColor: AppColors.primary.withValues(alpha: 0.3),
              child: Text(
                isTripStarted
                    ? "Navigating to dropoff destination"
                    : "Verify passenger OTP code to start ride",
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 12.5,
                  fontWeight: FontWeight.w400,
                  color: AppColors.textPrimary,
                  height: 1.25,
                ),
                textAlign: TextAlign.center,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ),

          // 3. Bottom Ride Management Panel
          Positioned(
            bottom: 20,
            left: 16,
            right: 16,
            child: GlassCard(
              borderRadius: 20,
              padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 14.0),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  Row(
                    children: [
                      CircleAvatar(
                        radius: 18,
                        backgroundColor: AppColors.primary.withValues(alpha: 0.12),
                        child: Text(
                          (state.riderName ?? "R")[0].toUpperCase(),
                          style: GoogleFonts.plusJakartaSans(
                            fontSize: 14,
                            fontWeight: FontWeight.w500,
                            color: AppColors.primary,
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              state.riderName ?? "Passenger Name",
                              style: GoogleFonts.plusJakartaSans(
                                fontSize: 14.5,
                                fontWeight: FontWeight.w500,
                                color: AppColors.textPrimary,
                              ),
                            ),
                            const SizedBox(height: 1),
                            Text(
                              isTripStarted ? "Dropoff Destination" : "Pickup point boarding",
                              style: GoogleFonts.plusJakartaSans(
                                fontSize: 11.5,
                                color: AppColors.textSecondary,
                              ),
                            ),
                          ],
                        ),
                      ),
                      // Quick Action Buttons: Google Maps & Phone Call
                      _buildQuickIconButton(
                        icon: LucideIcons.map,
                        tooltip: "Google Maps Navigation",
                        onTap: () => _openGoogleMapsNavigation(dLat, dLng, targetLat, targetLng),
                      ),
                      const SizedBox(width: 6),
                      _buildQuickIconButton(
                        icon: LucideIcons.phone,
                        tooltip: "Call Rider",
                        onTap: () async {
                          final phone = state.riderPhone ?? "9876543210";
                          final uri = Uri.parse('tel:$phone');
                          if (await canLaunchUrl(uri)) {
                            await launchUrl(uri);
                          }
                        },
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  InkWell(
                    onTap: () => _openGoogleMapsNavigation(dLat, dLng, targetLat, targetLng),
                    borderRadius: BorderRadius.circular(12),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                      decoration: BoxDecoration(
                        color: AppColors.surfaceCard.withValues(alpha: 0.4),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: AppColors.border.withValues(alpha: 0.3)),
                      ),
                      child: Row(
                        children: [
                          Container(
                            width: 7,
                            height: 7,
                            decoration: const BoxDecoration(
                              color: AppColors.primary,
                              shape: BoxShape.circle,
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  targetAddress,
                                  style: GoogleFonts.plusJakartaSans(
                                    fontSize: 12.5,
                                    fontWeight: FontWeight.w400,
                                    color: AppColors.textPrimary,
                                  ),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                                const SizedBox(height: 1),
                                Row(
                                  children: [
                                    Text(
                                      navSubtext,
                                      style: GoogleFonts.plusJakartaSans(
                                        fontSize: 10.5,
                                        fontWeight: FontWeight.w400,
                                        color: AppColors.primary,
                                      ),
                                    ),
                                    const SizedBox(width: 3),
                                    const Icon(
                                      LucideIcons.externalLink,
                                      size: 10,
                                      color: AppColors.primary,
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  if (isTripStarted)
                    ElevatedButton(
                      onPressed: () => notifier.endTrip(),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppColors.error,
                        minimumSize: const Size.fromHeight(46),
                        elevation: 0,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(14),
                        ),
                      ),
                      child: Text(
                        "SLIDE TO END TRIP",
                        style: GoogleFonts.plusJakartaSans(
                          fontSize: 13,
                          fontWeight: FontWeight.w500,
                          letterSpacing: 0.6,
                        ),
                      ),
                    )
                  else ...[
                    ElevatedButton(
                      onPressed: () {
                        _showOtpBottomSheet(context, state.otp ?? "1234", notifier);
                      },
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppColors.primary,
                        minimumSize: const Size.fromHeight(46),
                        elevation: 0,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(14),
                        ),
                      ),
                      child: Text(
                        "ENTER PASSENGER OTP",
                        style: GoogleFonts.plusJakartaSans(
                          fontSize: 13,
                          fontWeight: FontWeight.w500,
                          letterSpacing: 0.6,
                        ),
                      ),
                    ),
                    const SizedBox(height: 8),
                    _HoldToCancelButton(
                      onCancelled: () {
                        notifier.declineRide();
                        context.go('/home');
                      },
                    ),
                  ],
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _openGoogleMapsNavigation(
      double originLat, double originLng, double destLat, double destLng) async {
    final url = Uri.parse(
      'https://www.google.com/maps/dir/?api=1&origin=$originLat,$originLng&destination=$destLat,$destLng&travelmode=driving',
    );
    if (await canLaunchUrl(url)) {
      await launchUrl(url, mode: LaunchMode.externalApplication);
    }
  }

  Widget _buildQuickIconButton({
    required IconData icon,
    required String tooltip,
    required VoidCallback onTap,
  }) {
    return Material(
      color: AppColors.surfaceCard.withValues(alpha: 0.6),
      shape: const CircleBorder(),
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: onTap,
        child: Tooltip(
          message: tooltip,
          child: Padding(
            padding: const EdgeInsets.all(9.0),
            child: Icon(icon, color: AppColors.primary, size: 16),
          ),
        ),
      ),
    );
  }

  void _showOtpBottomSheet(BuildContext context, String expectedOtp, DriverStateNotifier notifier) {
    showModalBottomSheet(
      context: context,
      backgroundColor: AppColors.background,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (context) {
        return StatefulBuilder(
          builder: (context, setModalState) {
            return Padding(
              padding: EdgeInsets.only(
                bottom: MediaQuery.of(context).viewInsets.bottom + 24,
                top: 24,
                left: 24,
                right: 24,
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Center(
                    child: Container(
                      width: 48,
                      height: 5,
                      decoration: BoxDecoration(
                        color: AppColors.border,
                        borderRadius: BorderRadius.circular(10),
                      ),
                    ),
                  ),
                  const SizedBox(height: 24),
                  Text(
                    "Start Trip OTP",
                    style: GoogleFonts.plusJakartaSans(
                      fontSize: 20,
                      fontWeight: FontWeight.w400,
                      color: AppColors.textPrimary,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    "Ask the passenger for the 4-digit code shown on their application to begin the journey.",
                    style: GoogleFonts.plusJakartaSans(
                      fontSize: 14,
                      color: AppColors.textSecondary,
                    ),
                  ),
                  const SizedBox(height: 12),

                  const SizedBox(height: 24),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                    children: List.generate(4, (index) {
                      return SizedBox(
                        width: 56,
                        height: 56,
                        child: TextField(
                          controller: _controllers[index],
                          focusNode: _focusNodes[index],
                          keyboardType: TextInputType.number,
                          textAlign: TextAlign.center,
                          style: GoogleFonts.plusJakartaSans(
                            fontSize: 20,
                            fontWeight: FontWeight.w400,
                            color: AppColors.textPrimary,
                          ),
                          inputFormatters: [
                            LengthLimitingTextInputFormatter(1),
                            FilteringTextInputFormatter.digitsOnly,
                          ],
                          decoration: InputDecoration(
                            contentPadding: EdgeInsets.zero,
                            enabledBorder: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(12),
                              borderSide: BorderSide(color: AppColors.border),
                            ),
                            focusedBorder: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(12),
                              borderSide: const BorderSide(color: AppColors.primary, width: 2),
                            ),
                          ),
                          onChanged: (value) {
                            if (value.isNotEmpty && index < 3) {
                              _focusNodes[index + 1].requestFocus();
                            } else if (value.isEmpty && index > 0) {
                              _focusNodes[index - 1].requestFocus();
                            }
                          },
                        ),
                      );
                    }),
                  ),
                  if (_errorMessage.isNotEmpty) ...[
                    const SizedBox(height: 16),
                    Text(
                      _errorMessage,
                      style: GoogleFonts.plusJakartaSans(color: AppColors.error, fontSize: 13),
                    ),
                  ],
                  const SizedBox(height: 24),
                  ElevatedButton(
                    onPressed: () async {
                      final otpString = _controllers.map((c) => c.text).join();
                      if (otpString.length < 4) {
                        setModalState(() {
                          _errorMessage = "Please enter all 4 digits";
                        });
                        return;
                      }
                      final success = await notifier.startTrip(otpString);
                      if (success) {
                        if (context.mounted) {
                          Navigator.pop(context);
                        }
                      } else {
                        setModalState(() {
                          _errorMessage = "Invalid OTP code";
                        });
                      }
                    },
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppColors.primary,
                      minimumSize: const Size.fromHeight(56),
                    ),
                    child: const Text("START RIDE"),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }
}

class _HoldToCancelButton extends StatefulWidget {
  final VoidCallback onCancelled;

  const _HoldToCancelButton({required this.onCancelled});

  @override
  State<_HoldToCancelButton> createState() => _HoldToCancelButtonState();
}

class _HoldToCancelButtonState extends State<_HoldToCancelButton>
    with SingleTickerProviderStateMixin {
  late AnimationController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 3),
    );
    _controller.addStatusListener((status) {
      if (status == AnimationStatus.completed) {
        widget.onCancelled();
      }
    });
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _onPressDown() {
    if (!_controller.isAnimating && _controller.status != AnimationStatus.completed) {
      _controller.forward(from: 0.0);
    }
  }

  void _onPressUp() {
    if (_controller.status != AnimationStatus.completed) {
      _controller.reset();
    }
  }

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTapDown: (_) => _onPressDown(),
      onTapUp: (_) => _onPressUp(),
      onTapCancel: _onPressUp,
      child: AnimatedBuilder(
        animation: _controller,
        builder: (context, child) {
          final progress = _controller.value;
          final isHolding = progress > 0;
          final remainingSecs = max(1, (3 - (progress * 3)).ceil());

          return Container(
            height: 42,
            clipBehavior: Clip.antiAlias,
            decoration: BoxDecoration(
              color: AppColors.error.withValues(alpha: isHolding ? 0.15 : 0.08),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(
                color: AppColors.error.withValues(alpha: isHolding ? 0.6 : 0.25),
              ),
            ),
            child: Stack(
              children: [
                // Animated Progress Fill
                FractionallySizedBox(
                  widthFactor: progress,
                  child: Container(
                    color: AppColors.error.withValues(alpha: 0.35),
                  ),
                ),
                Center(
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(
                        LucideIcons.xCircle,
                        size: 16,
                        color: AppColors.error,
                      ),
                      const SizedBox(width: 8),
                      Text(
                        isHolding
                            ? "Hold for ${remainingSecs}s to Cancel Ride"
                            : "Press & Hold 3s to Cancel Ride",
                        style: GoogleFonts.plusJakartaSans(
                          fontSize: 13,
                          fontWeight: FontWeight.w400,
                          color: AppColors.error,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}
