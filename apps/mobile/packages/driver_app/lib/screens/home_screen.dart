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
              zoom: 18.0,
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
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      borderRadius: 16,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Text(
            "Dashboard",
            style: GoogleFonts.plusJakartaSans(
              fontSize: 16,
              fontWeight: FontWeight.w300,
              color: AppColors.textPrimary,
            ),
          ),
          const SizedBox(height: 16),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceEvenly,
            children: [
          _buildMetricColumn("Earnings", "₹${state.earnings.toStringAsFixed(0)}", LucideIcons.indianRupee),
          SizedBox(
            height: 32,
            child: VerticalDivider(color: AppColors.border, width: 1),
          ),
          _buildMetricColumn("Trips", "${state.tripsCompletedCount}", LucideIcons.car),
          SizedBox(
            height: 32,
            child: VerticalDivider(color: AppColors.border, width: 1),
          ),
          _buildMetricColumn(
            "Rating",
            state.rating != null ? "${state.rating!.toStringAsFixed(1)} ★" : "5.0 ★",
            LucideIcons.star,
          ),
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

    return GlassCard(
      borderRadius: 24,
      padding: const EdgeInsets.all(20.0),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              Container(
                width: 12,
                height: 12,
                decoration: BoxDecoration(
                  color: isOffline ? AppColors.textMuted : AppColors.success,
                  shape: BoxShape.circle,
                ),
              ),
              const SizedBox(width: 12),
              Text(
                state.isSuspended
                    ? "Account Suspended"
                    : (isOffline ? "You are Offline" : "You are Online & Active"),
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 16,
                  fontWeight: FontWeight.w400,
                  color: state.isSuspended ? AppColors.error : AppColors.textPrimary,
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            state.isSuspended
                ? "Your driver account has been suspended by administration."
                : (isOffline
                    ? "Go online to receive customer ride dispatches."
                    : "Awaiting incoming passenger pickups in your area."),
            style: GoogleFonts.plusJakartaSans(
              fontSize: 12,
              color: AppColors.textSecondary,
            ),
          ),
          const SizedBox(height: 16),
          ElevatedButton(
            onPressed: state.isSuspended ? null : () async => await notifier.toggleDutyStatus(),
            style: ElevatedButton.styleFrom(
              backgroundColor: state.isSuspended
                  ? AppColors.surfaceCard
                  : (isOffline ? AppColors.primary : AppColors.error),
              minimumSize: const Size.fromHeight(36),
            ),
            child: Text(state.isSuspended
                ? "ACCOUNT SUSPENDED"
                : (isOffline ? "GO ONLINE" : "GO OFFLINE")),
          ),
        ],
      ),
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
                    onPressed: () => notifier.acceptRide(),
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
