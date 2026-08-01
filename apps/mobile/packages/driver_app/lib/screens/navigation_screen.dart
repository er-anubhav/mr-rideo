import 'dart:math';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:shared/shared.dart';
import 'package:url_launcher/url_launcher.dart';

import '../providers/driver_state_providers.dart';
import '../providers/theme_provider.dart';
import '../widgets/ola_map_widget.dart';

class NavigationScreen extends ConsumerWidget {
  const NavigationScreen({super.key});

  double _calculateCompassBearing(double startLat, double startLng, double endLat, double endLng) {
    final lat1 = startLat * pi / 180;
    final lat2 = endLat * pi / 180;
    final dLng = (endLng - startLng) * pi / 180;

    final y = sin(dLng) * cos(lat2);
    final x = cos(lat1) * sin(lat2) - sin(lat1) * cos(lat2) * cos(dLng);

    final brng = atan2(y, x);
    return (brng * 180 / pi + 360) % 360;
  }

  Future<void> _openGoogleMapsNavigation(double originLat, double originLng, double destLat, double destLng) async {
    final String url = 'https://www.google.com/maps/dir/?api=1&origin=$originLat,$originLng&destination=$destLat,$destLng&travelmode=driving';
    final Uri uri = Uri.parse(url);
    if (await canLaunchUrl(uri)) {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    } else {
      await launchUrl(uri);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final themeMode = ref.watch(themeProvider);
    final isDark = themeMode == ThemeMode.dark ||
        (themeMode == ThemeMode.system && AppColors.isDark);
    final state = ref.watch(driverStateProvider);
    final notifier = ref.read(driverStateProvider.notifier);

    // Watch status changes to route properly
    ref.listen<DriverState>(driverStateProvider, (previous, next) {
      if (next.dutyStatus == DriverDutyStatus.tripInProgress) {
        context.go('/trip-active');
      } else if (next.dutyStatus == DriverDutyStatus.online) {
        context.go('/home');
      }
    });

    final double dLat = state.driverLat;
    final double dLng = state.driverLng;
    final double pLat = state.pickupLat ?? (dLat + 0.01);
    final double pLng = state.pickupLng ?? (dLng + 0.01);

    final bool hasSignaledArrival = state.dutyStatus == DriverDutyStatus.arrivedAtPickup;
    double distanceMeters = double.infinity;
    if (dLat != 0.0 && dLng != 0.0 && pLat != 0.0 && pLng != 0.0) {
      distanceMeters = Geolocator.distanceBetween(dLat, dLng, pLat, pLng);
    }
    final bool isNearRider = distanceMeters <= 100;
    final bool hasArrivedAtPickup = hasSignaledArrival || isNearRider;

    final String statusDetail = hasSignaledArrival
        ? "Wait for passenger to board"
        : (isNearRider
            ? "You are at rider location. Slide to signal arrival."
            : (distanceMeters < 1000
                ? "Arriving at pickup location (${distanceMeters.round()}m away)"
                : "Arriving at pickup location in 3 mins"));
    final Color statusColor = hasArrivedAtPickup ? AppColors.success : AppColors.primary;

    return Scaffold(
      backgroundColor: AppColors.background,
      body: Stack(
        children: [
          // 1. Navigation Route Map
          Positioned.fill(
            child: OlaMapWidget(
              centerLat: dLat,
              centerLng: dLng,
              driverLat: dLat,
              driverLng: dLng,
              pickupLat: pLat,
              pickupLng: pLng,
              showPickupMarker: true,
              showDriverMarker: true,
              showRoute: true,
              bearing: _calculateCompassBearing(dLat, dLng, pLat, pLng),
              tilt: 45.0,
              zoom: 17.0,
              isDark: isDark,
            ),
          ),

          // 2. Top Navigation Guideline Panel (Clean small message)
          Positioned(
            top: 56,
            left: 20,
            right: 20,
            child: GlassCard(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              borderRadius: 16,
              borderColor: statusColor.withValues(alpha: 0.3),
              child: Text(
                statusDetail,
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





          // 5. Rider Details & Slide to Arrive Bottom Sheet (Minimalistic & Compact)
          Positioned(
            bottom: 16,
            left: 14,
            right: 14,
            child: GlassCard(
              borderRadius: 20,
              padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 12.0),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  // Top Drag Handle Indicator
                  Container(
                    width: 32,
                    height: 4,
                    decoration: BoxDecoration(
                      color: AppColors.textSecondary.withValues(alpha: 0.25),
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                  const SizedBox(height: 10),

                  // Rider Profile & Contact Row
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
                              state.riderName ?? "Rider Name",
                              style: GoogleFonts.plusJakartaSans(
                                fontSize: 14.5,
                                fontWeight: FontWeight.w500,
                                color: AppColors.textPrimary,
                              ),
                            ),
                            const SizedBox(height: 1),
                            Row(
                              children: [
                                const Icon(LucideIcons.star, color: Colors.amber, size: 11),
                                const SizedBox(width: 3),
                                Text(
                                  "4.8 Rating",
                                  style: GoogleFonts.plusJakartaSans(
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w400,
                                    color: AppColors.textSecondary,
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                      // Quick Action Buttons: Google Maps, Phone, Message
                      _buildQuickIconButton(
                        icon: LucideIcons.map,
                        tooltip: "Google Maps",
                        onTap: () => _openGoogleMapsNavigation(dLat, dLng, pLat, pLng),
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
                      const SizedBox(width: 6),
                      _buildQuickIconButton(
                        icon: LucideIcons.messageSquare,
                        tooltip: "Message Rider",
                        onTap: () {},
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),

                  // Minimal Rider Pickup Location Card (Tap to Navigate via Google Maps)
                  InkWell(
                    onTap: () => _openGoogleMapsNavigation(dLat, dLng, pLat, pLng),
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
                                  state.pickupAddress ?? "Pickup Location",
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
                                      "Tap to Navigate via Google Maps",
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
                  const SizedBox(height: 10),

                  // Primary Action Button (Slide to Signal Arrival / Verify OTP)
                  if (!hasSignaledArrival)
                    ElevatedButton(
                      onPressed: () => notifier.arriveAtPickup(),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: isNearRider ? AppColors.success : AppColors.primary,
                        minimumSize: const Size.fromHeight(46),
                        elevation: 0,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(14),
                        ),
                      ),
                      child: Text(
                        "SLIDE TO SIGNAL ARRIVAL",
                        style: GoogleFonts.plusJakartaSans(
                          fontSize: 13,
                          fontWeight: FontWeight.w500,
                          letterSpacing: 0.6,
                        ),
                      ),
                    )
                  else
                    ElevatedButton(
                      onPressed: () => context.go('/trip-active'),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppColors.success,
                        minimumSize: const Size.fromHeight(46),
                        elevation: 0,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(14),
                        ),
                      ),
                      child: Text(
                        "VERIFY PASSENGER OTP",
                        style: GoogleFonts.plusJakartaSans(
                          fontSize: 13,
                          fontWeight: FontWeight.w500,
                          letterSpacing: 0.6,
                        ),
                      ),
                    ),
                  const SizedBox(height: 8),

                  // Press & Hold 3s to Cancel
                  _HoldToCancelButton(
                    onCancelled: () {
                      notifier.declineRide();
                      context.go('/home');
                    },
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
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
            height: 46,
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
