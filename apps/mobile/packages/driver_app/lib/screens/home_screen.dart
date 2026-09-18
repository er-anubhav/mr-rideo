import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:shared/shared.dart';

import '../providers/driver_state_providers.dart';
import '../providers/theme_provider.dart';
import '../widgets/ola_map_widget.dart';

class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final themeMode = ref.watch(themeProvider);
    final isDark = themeMode == ThemeMode.dark ||
        (themeMode == ThemeMode.system && AppColors.isDark);
    final state = ref.watch(driverStateProvider);
    final notifier = ref.read(driverStateProvider.notifier);

    // Watch for state changes that redirect to navigation screens
    ref.listen<DriverState>(driverStateProvider, (previous, next) {
      if (next.dutyStatus == DriverDutyStatus.arrivingToPickup ||
          next.dutyStatus == DriverDutyStatus.arrivedAtPickup) {
        context.go('/navigation');
      } else if (next.dutyStatus == DriverDutyStatus.tripInProgress) {
        context.go('/trip-active');
      } else if (next.dutyStatus == DriverDutyStatus.tripCompleted) {
        context.go('/trip-end');
      }
    });

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!context.mounted) return;
      if (state.dutyStatus == DriverDutyStatus.arrivingToPickup ||
          state.dutyStatus == DriverDutyStatus.arrivedAtPickup) {
        context.go('/navigation');
      } else if (state.dutyStatus == DriverDutyStatus.tripInProgress) {
        context.go('/trip-active');
      } else if (state.dutyStatus == DriverDutyStatus.tripCompleted) {
        context.go('/trip-end');
      }
    });

    return Scaffold(
      backgroundColor: AppColors.background,
      body: Stack(
        children: [
          // 1. Map View Background
          Positioned.fill(
            child: OlaMapWidget(
              centerLat: state.driverLat,
              centerLng: state.driverLng,
              driverLat: state.driverLat,
              driverLng: state.driverLng,
              showDriverMarker: true,
              showLocationButton: false,
              isSearchingRide: state.dutyStatus == DriverDutyStatus.online,
              zoom: 14.5,
              lockMap: true,
              isDark: isDark,
            ),
          ),

          // 4. Top Metrics Panel & Header
          Positioned(
            top: MediaQuery.of(context).padding.top + 8,
            left: 20,
            right: 20,
            child: _buildTopMetricsPanel(state),
          ),

          // 6. Bottom Controls Sheet
          Positioned(
            bottom: 24,
            left: 20,
            right: 20,
            child: _buildBottomControlsSheet(context, state, notifier),
          ),

          // 7. Incoming Dispatch Request Modal Overlay
          if (state.dutyStatus == DriverDutyStatus.incomingRequest)
            Positioned.fill(
              child: Container(
                color: Colors.black54,
                alignment: Alignment.bottomCenter,
                child: _buildIncomingRequestOverlay(context, state, notifier),
              ),
            ),

          // 8. Account Suspended Full-Screen Overlay
          if (state.isSuspended)
            Positioned.fill(
              child: _buildAccountSuspendedOverlay(context, state),
            ),
        ],
      ),
    );
  }



  Widget _buildTopMetricsPanel(DriverState state) {
    return GlassCard(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      borderRadius: 14,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                "Driver Dashboard",
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 14,
                  fontWeight: FontWeight.w500,
                  color: AppColors.textPrimary,
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                decoration: BoxDecoration(
                  color: AppColors.primary.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: AppColors.primary.withValues(alpha: 0.3)),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(LucideIcons.zap, size: 11, color: AppColors.primary),
                    const SizedBox(width: 4),
                    Text(
                      "${state.vehicleMake ?? 'EV'} ${state.vehicleNumber ?? 'UP32'}",
                      style: GoogleFonts.plusJakartaSans(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w500,
                        color: AppColors.primary,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceEvenly,
            children: [
              _buildMetricColumn("Earnings", "₹${state.earnings.toStringAsFixed(0)}", LucideIcons.indianRupee),
              SizedBox(
                height: 28,
                child: VerticalDivider(color: AppColors.border, width: 1),
              ),
              _buildMetricColumn("Trips", "${state.tripsCompletedCount}", LucideIcons.car),
              SizedBox(
                height: 28,
                child: VerticalDivider(color: AppColors.border, width: 1),
              ),
              _buildMetricColumn(
                "Rating",
                state.rating != null ? "${state.rating!.toStringAsFixed(1)} ★" : "4.9 ★",
                LucideIcons.star,
              ),
              SizedBox(
                height: 28,
                child: VerticalDivider(color: AppColors.border, width: 1),
              ),
              _buildMetricColumn("Online", "4.5h", LucideIcons.clock),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildMetricColumn(String label, String value, IconData icon) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 14, color: AppColors.textSecondary),
            const SizedBox(width: 4),
            Text(
              label,
              style: GoogleFonts.plusJakartaSans(
                fontSize: 12,
                color: AppColors.textSecondary,
              ),
            ),
          ],
        ),
        const SizedBox(height: 4),
        Text(
          value,
          style: GoogleFonts.plusJakartaSans(
            fontSize: 18,
            fontWeight: FontWeight.w400,
            color: AppColors.textPrimary,
          ),
        ),
      ],
    );
  }

  Widget _buildBottomControlsSheet(BuildContext context, DriverState state, DriverStateNotifier notifier) {
    final bool isOffline = state.dutyStatus == DriverDutyStatus.offline;
    final bool isSearching = !isOffline && state.dutyStatus == DriverDutyStatus.online;

    return GlassCard(
      borderRadius: 16,
      padding: const EdgeInsets.all(14.0),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          // 1. Status Title & Mode Chip Row
          Row(
            children: [
              _PulsingStatusDot(
                active: isSearching,
                color: isOffline ? AppColors.textMuted : AppColors.success,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  state.isSuspended
                      ? "Account Suspended"
                      : (isOffline ? "You are Offline" : "Online & Scanning for Rides"),
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 14.5,
                    fontWeight: FontWeight.w500,
                    color: state.isSuspended ? AppColors.error : AppColors.textPrimary,
                  ),
                ),
              ),
              if (isOffline && !state.isSuspended)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                  decoration: BoxDecoration(
                    color: AppColors.textMuted.withValues(alpha: 0.15),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Text(
                    "OFFLINE",
                    style: GoogleFonts.plusJakartaSans(
                      fontSize: 10,
                      fontWeight: FontWeight.w500,
                      color: AppColors.textMuted,
                    ),
                  ),
                ),
              if (!isOffline && !state.isSuspended)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                  decoration: BoxDecoration(
                    color: Colors.orange.withValues(alpha: 0.15),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(LucideIcons.flame, size: 12, color: Colors.orange),
                      const SizedBox(width: 3),
                      Text(
                        "1.2x Surge",
                        style: GoogleFonts.plusJakartaSans(
                          fontSize: 10.5,
                          fontWeight: FontWeight.w500,
                          color: Colors.orange,
                        ),
                      ),
                    ],
                  ),
                ),
            ],
          ),
          const SizedBox(height: 4),

          // 2. Subtitle Description
          Row(
            children: [
              Expanded(
                child: Text(
                  state.isSuspended
                      ? "Your driver account has been suspended by administration."
                      : (isOffline
                          ? "Go online to receive passenger ride dispatches in your area."
                          : "📍 High Demand Zone: ${state.locationLabel}"),
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 11.5,
                    color: AppColors.textSecondary,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),

          // 3. Quick Readiness & Diagnostic Details Grid
          if (!state.isSuspended)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              decoration: BoxDecoration(
                color: AppColors.surface,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: AppColors.border),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Top Row: Left -> Battery, Right -> GPS & Signal
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      _buildDetailChip(
                        isOffline ? LucideIcons.car : LucideIcons.radar,
                        isOffline ? "My Vehicle" : "Search Radar",
                        isOffline ? (state.vehicleModel ?? "Tata Nexon EV") : "Active 3km",
                        AppColors.success,
                      ),
                      _buildDetailChip(
                        isOffline ? LucideIcons.wifi : LucideIcons.timer,
                        isOffline ? "GPS & Signal" : "Avg Match",
                        isOffline ? "Strong" : "< 2 mins",
                        AppColors.primary,
                        crossAxisAlignment: CrossAxisAlignment.end,
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Divider(color: AppColors.border, height: 1),
                  const SizedBox(height: 6),
                  // Bottom Row: Location separately below
                  Row(
                    children: [
                      const Icon(LucideIcons.mapPin, size: 13, color: AppColors.primary),
                      const SizedBox(width: 6),
                      Text(
                        "Location: ",
                        style: GoogleFonts.plusJakartaSans(
                          fontSize: 11,
                          fontWeight: FontWeight.w500,
                          color: AppColors.textMuted,
                        ),
                      ),
                      Expanded(
                        child: Text(
                          state.locationLabel,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: GoogleFonts.plusJakartaSans(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w500,
                            color: AppColors.textPrimary,
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          const SizedBox(height: 10),

          // 4. Action Toggle Button
          ElevatedButton(
            onPressed: state.isSuspended ? null : () async => await notifier.toggleDutyStatus(),
            style: ElevatedButton.styleFrom(
              backgroundColor: state.isSuspended
                  ? AppColors.surfaceCard
                  : (isOffline ? AppColors.primary : AppColors.error),
              minimumSize: const Size.fromHeight(38),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
            ),
            child: Text(
              state.isSuspended
                  ? "ACCOUNT SUSPENDED"
                  : (isOffline ? "GO ONLINE" : "GO OFFLINE"),
              style: GoogleFonts.plusJakartaSans(
                fontSize: 13.5,
                fontWeight: FontWeight.w500,
                color: Colors.white,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildDetailChip(IconData icon, String label, String value, Color color, {CrossAxisAlignment crossAxisAlignment = CrossAxisAlignment.start}) {
    return Column(
      crossAxisAlignment: crossAxisAlignment,
      children: [
        Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 12, color: color),
            const SizedBox(width: 4),
            Text(
              label,
              style: GoogleFonts.plusJakartaSans(
                fontSize: 9.5,
                fontWeight: FontWeight.w500,
                color: AppColors.textMuted,
              ),
            ),
          ],
        ),
        const SizedBox(height: 2),
        Text(
          value,
          style: GoogleFonts.plusJakartaSans(
            fontSize: 11,
            fontWeight: FontWeight.w500,
            color: AppColors.textPrimary,
          ),
        ),
      ],
    );
  }

  Widget _buildIncomingRequestOverlay(BuildContext context, DriverState state, DriverStateNotifier notifier) {
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 12.0),
      child: GlassCard(
        borderRadius: 20,
        padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 16.0),
        borderColor: AppColors.primary,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Timer & Title Row
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      "RIDE REQUEST",
                      style: GoogleFonts.plusJakartaSans(
                        fontSize: 11,
                        fontWeight: FontWeight.w400,
                        color: AppColors.primary,
                        letterSpacing: 1.5,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      "Incoming Dispatch",
                      style: GoogleFonts.plusJakartaSans(
                        fontSize: 18,
                        fontWeight: FontWeight.w400,
                        color: AppColors.textPrimary,
                      ),
                    ),
                  ],
                ),
                Stack(
                  alignment: Alignment.center,
                  children: [
                    SizedBox(
                      width: 38,
                      height: 38,
                      child: CircularProgressIndicator(
                        value: state.requestCountdown / 15,
                        backgroundColor: AppColors.surfaceCard,
                        color: AppColors.primary,
                        strokeWidth: 3,
                      ),
                    ),
                    Text(
                      "${state.requestCountdown}s",
                      style: GoogleFonts.plusJakartaSans(
                        fontSize: 12,
                        fontWeight: FontWeight.w400,
                        color: AppColors.textPrimary,
                      ),
                    ),
                  ],
                ),
              ],
            ),
            Divider(color: AppColors.border, height: 20),

            // Ride Fare
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  "Estimated Net Earnings",
                  style: GoogleFonts.plusJakartaSans(fontSize: 13, color: AppColors.textSecondary),
                ),
                Text(
                  "₹${((state.price ?? 0.0) * 0.82).toStringAsFixed(0)}",
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 22,
                    fontWeight: FontWeight.w400,
                    color: AppColors.success,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),

            // Pickup & Dropoff Address
            Row(
              children: [
                Icon(LucideIcons.mapPin, size: 15, color: AppColors.success),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    state.pickupAddress ?? "Pickup Address",
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: GoogleFonts.plusJakartaSans(fontSize: 13, color: AppColors.textPrimary),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                const Icon(LucideIcons.mapPin, size: 15, color: AppColors.primary),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    state.dropoffAddress ?? "Dropoff Address",
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: GoogleFonts.plusJakartaSans(fontSize: 13, color: AppColors.textPrimary),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),

            // Action Buttons
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: () => notifier.declineRide(),
                    style: OutlinedButton.styleFrom(
                      side: BorderSide(color: AppColors.border),
                      minimumSize: const Size.fromHeight(46),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      foregroundColor: AppColors.textPrimary,
                    ),
                    child: const Text("Decline"),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: ElevatedButton(
                    onPressed: () {
                      notifier.acceptRide();
                      context.go('/navigation');
                    },
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppColors.primary,
                      minimumSize: const Size.fromHeight(46),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    child: const Text("Accept"),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildAccountSuspendedOverlay(BuildContext context, DriverState state) {
    return Container(
      color: Colors.black.withOpacity(0.80),
      padding: const EdgeInsets.all(24),
      alignment: Alignment.center,
      child: GlassCard(
        padding: const EdgeInsets.all(24),
        borderRadius: 24,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: Colors.red.withOpacity(0.15),
                shape: BoxShape.circle,
              ),
              child: const Icon(
                LucideIcons.shieldAlert,
                color: Colors.redAccent,
                size: 48,
              ),
            ),
            const SizedBox(height: 16),
            Text(
              "Account Suspended",
              style: GoogleFonts.plusJakartaSans(
                fontSize: 22,
                fontWeight: FontWeight.bold,
                color: AppColors.textPrimary,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              "Your driver account has been suspended by administration. You are currently restricted from going online or receiving ride dispatches.",
              textAlign: TextAlign.center,
              style: GoogleFonts.plusJakartaSans(
                fontSize: 13,
                color: AppColors.textSecondary,
                height: 1.4,
              ),
            ),
            const SizedBox(height: 24),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () {
                      context.push('/driver-support');
                    },
                    icon: const Icon(LucideIcons.headphones, size: 16),
                    label: const Text("Support"),
                    style: OutlinedButton.styleFrom(
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12),
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: ElevatedButton.icon(
                    onPressed: () async {
                      await ApiClient().clearToken();
                      if (context.mounted) context.go('/auth/phone');
                    },
                    icon: const Icon(LucideIcons.logOut, size: 16),
                    label: const Text("Log Out"),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: Colors.redAccent,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _PulsingStatusDot extends StatefulWidget {
  final bool active;
  final Color color;

  const _PulsingStatusDot({
    required this.active,
    required this.color,
  });

  @override
  State<_PulsingStatusDot> createState() => _PulsingStatusDotState();
}

class _PulsingStatusDotState extends State<_PulsingStatusDot>
    with SingleTickerProviderStateMixin {
  late AnimationController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 3),
    );
    if (widget.active) {
      _controller.repeat(reverse: true);
    }
  }

  @override
  void didUpdateWidget(_PulsingStatusDot oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.active && !_controller.isAnimating) {
      _controller.repeat(reverse: true);
    } else if (!widget.active && _controller.isAnimating) {
      _controller.stop();
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!widget.active) {
      return Container(
        width: 12,
        height: 12,
        decoration: BoxDecoration(
          color: widget.color,
          shape: BoxShape.circle,
        ),
      );
    }

    return AnimatedBuilder(
      animation: _controller,
      builder: (context, child) {
        final scale = 1.0 + (_controller.value * 0.35);
        final opacity = 0.4 + (_controller.value * 0.6);

        return Stack(
          alignment: Alignment.center,
          children: [
            Transform.scale(
              scale: scale,
              child: Container(
                width: 14,
                height: 14,
                decoration: BoxDecoration(
                  color: widget.color.withValues(alpha: 0.3 * (1.0 - _controller.value)),
                  shape: BoxShape.circle,
                ),
              ),
            ),
            Container(
              width: 12,
              height: 12,
              decoration: BoxDecoration(
                color: widget.color.withValues(alpha: opacity),
                shape: BoxShape.circle,
                boxShadow: [
                  BoxShadow(
                    color: widget.color.withValues(alpha: 0.5),
                    blurRadius: 6,
                    spreadRadius: 1,
                  ),
                ],
              ),
            ),
          ],
        );
      },
    );
  }
}
