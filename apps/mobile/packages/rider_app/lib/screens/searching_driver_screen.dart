import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:shared/shared.dart';

import '../providers/theme_provider.dart';
import '../providers/ui_state_providers.dart';
import '../widgets/ride_matched_modal.dart';

class SearchingDriverScreen extends ConsumerStatefulWidget {
  const SearchingDriverScreen({super.key});

  @override
  ConsumerState<SearchingDriverScreen> createState() => _SearchingDriverScreenState();
}

class _SearchingDriverScreenState extends ConsumerState<SearchingDriverScreen>
    with SingleTickerProviderStateMixin {
  late AnimationController _pulseController;

  @override
  void initState() {
    super.initState();
    _pulseController = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 2),
    )..repeat();
  }

  @override
  void dispose() {
    _pulseController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    // Listen for state change to matched or in progress
    ref.listen<BookingState>(bookingProvider, (previous, next) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        if (previous?.status != RideBookingStatus.driverArriving &&
            next.status == RideBookingStatus.driverArriving) {
          RideMatchedModal.show(
            context,
            driverName: (next.driverName != null && next.driverName!.isNotEmpty) ? next.driverName! : 'Captain',
            driverPhone: next.driverPhone ?? '',
            vehicleModel: next.vehicleModel ?? 'Vehicle',
            vehiclePlate: next.vehicleNumber ?? '',
            otp: next.otp ?? '',
            onProceedToTracking: () {
              if (mounted) context.go('/tracking');
            },
          );
        } else if (next.status == RideBookingStatus.inProgress) {
          context.go('/tracking');
        }
      });
    });

    final themeMode = ref.watch(themeProvider);
    final isDark = themeMode == ThemeMode.dark ||
        (themeMode == ThemeMode.system && AppColors.isDark);
    final booking = ref.watch(bookingProvider);

    return Scaffold(
      backgroundColor: AppColors.surface,
      body: SafeArea(
        child: Column(
          children: [
            const Spacer(),

            // Static container for Pulsing Radar Animation (prevents layout shift)
            SizedBox(
              width: 260,
              height: 260,
              child: Center(
                child: AnimatedBuilder(
                  animation: _pulseController,
                  builder: (context, child) {
                    return Stack(
                      alignment: Alignment.center,
                      clipBehavior: Clip.none,
                      children: [
                        _buildPulseRing(1.0 * _pulseController.value),
                        _buildPulseRing(0.6 * _pulseController.value),
                        _buildPulseRing(0.2 * _pulseController.value),
                        // Brand Logo center node (zoomed-in prominent branding)
                        Container(
                          width: 96,
                          height: 96,
                          padding: const EdgeInsets.all(6),
                          decoration: BoxDecoration(
                            color: isDark ? const Color(0xFF0F172A) : Colors.white,
                            shape: BoxShape.circle,
                            border: Border.all(
                              color: AppColors.primary.withValues(alpha: 0.6),
                              width: 2.5,
                            ),
                            boxShadow: [
                              BoxShadow(
                                color: AppColors.primary.withValues(alpha: 0.25),
                                blurRadius: 16,
                                spreadRadius: 2,
                              ),
                            ],
                          ),
                          child: Image.asset(
                            isDark ? 'assets/Logo-Dark.png' : 'assets/Logo-Light.png',
                            fit: BoxFit.contain,
                          ),
                        ),
                      ],
                    );
                  },
                ),
              ),
            ),
            const SizedBox(height: 24),

            Text(
              "Finding your ride...",
              style: GoogleFonts.plusJakartaSans(
                fontSize: 22,
                
                letterSpacing: -0.5,
                color: AppColors.textPrimary,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              "Matching you with the nearest Mr. Rideo captains",
              style: GoogleFonts.plusJakartaSans(
                fontSize: 14,
                color: AppColors.textSecondary,
              ),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 16),

            // Drivers notified badge
            AnimatedSwitcher(
              duration: const Duration(milliseconds: 400),
              transitionBuilder: (child, animation) => ScaleTransition(scale: animation, child: child),
              child: booking.driversNotified > 0
                  ? Container(
                      key: ValueKey(booking.driversNotified),
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                      decoration: BoxDecoration(
                        color: AppColors.success.withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(
                          color: AppColors.success.withValues(alpha: 0.4),
                          width: 1,
                        ),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(LucideIcons.users, color: AppColors.success, size: 14),
                          const SizedBox(width: 6),
                          Text(
                            "${booking.driversNotified} captain${booking.driversNotified > 1 ? 's' : ''} notified",
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 13,
                              fontWeight: FontWeight.w300,
                              color: AppColors.success,
                            ),
                          ),
                        ],
                      ),
                    )
                  : const SizedBox.shrink(),
            ),

            const Spacer(),

            // Cancellation Box Drawer
            Container(
              margin: const EdgeInsets.symmetric(horizontal: 24, vertical: 16),
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: AppColors.surface,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: AppColors.border),
              ),
              child: Column(
                children: [
                  Row(
                    children: [
                      Icon(LucideIcons.shieldCheck, color: AppColors.success, size: 20),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          "Your price is locked. No surge will be applied.",
                          style: GoogleFonts.plusJakartaSans(
                            fontSize: 13,
                            
                            color: AppColors.textPrimary,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 20),
                  SecondaryButton(
                    text: "Cancel Ride Request",
                    height: 40,
                    onPressed: () {
                      ref.read(bookingProvider.notifier).cancelTrip();
                      if (context.canPop()) {
                        context.pop();
                      } else {
                        context.go('/home');
                      }
                    },
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
          ],
        ),
      ),
    );
  }

  Widget _buildPulseRing(double scale) {
    return Container(
      width: 88 + (160 * scale),
      height: 88 + (160 * scale),
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: AppColors.primary.withValues(alpha: 0.12 * (1.0 - scale)),
        border: Border.all(
          color: AppColors.primary.withValues(alpha: 0.24 * (1.0 - scale)),
          width: 1.5,
        ),
      ),
    );
  }
}
