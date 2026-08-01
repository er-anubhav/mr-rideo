import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:shared/shared.dart';

import '../providers/driver_state_providers.dart';
import '../providers/theme_provider.dart';

class EarningsScreen extends ConsumerWidget {
  const EarningsScreen({super.key});

  String _getNextPayoutDateString() {
    final now = DateTime.now();
    final daysUntilMonday = (8 - now.weekday) % 7 == 0 ? 7 : (8 - now.weekday) % 7;
    final nextMonday = now.add(Duration(days: daysUntilMonday));
    final months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    final monthName = months[nextMonday.month - 1];
    return "Monday, $monthName ${nextMonday.day}";
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    ref.watch(themeProvider);
    final state = ref.watch(driverStateProvider);

    final onlineHoursStr = state.tripsCompletedCount > 0
        ? "${(state.tripsCompletedCount * 0.6).toStringAsFixed(1)} hrs"
        : "0.0 hrs";
    final distanceStr = state.tripsCompletedCount > 0
        ? "${(state.tripsCompletedCount * 5.2).toStringAsFixed(1)} km"
        : "0.0 km";

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        automaticallyImplyLeading: false,
        centerTitle: true,
        title: Text(
          "Earnings History",
          style: GoogleFonts.plusJakartaSans(
            fontSize: 18,
            fontWeight: FontWeight.w400,
            color: AppColors.textPrimary,
          ),
        ),
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 24.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SizedBox(height: 16),
              // Weekly Earnings Card
              GlassCard(
                borderRadius: 24,
                padding: const EdgeInsets.all(24.0),
                child: Column(
                  children: [
                    Text(
                      "Payout Balance",
                      style: GoogleFonts.plusJakartaSans(
                        fontSize: 12,
                        fontWeight: FontWeight.w400,
                        color: AppColors.primary,
                      ),
                    ),
                    const SizedBox(height: 12),
                    Text(
                      "₹${state.earnings.toStringAsFixed(2)}",
                      style: GoogleFonts.outfit(
                        fontSize: 38,
                        fontWeight: FontWeight.w200,
                        letterSpacing: -0.5,
                        color: AppColors.textPrimary,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      "Payout scheduled for ${_getNextPayoutDateString()}",
                      style: GoogleFonts.plusJakartaSans(
                        fontSize: 13,
                        color: AppColors.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 24),

              // Activity / Statistics Row
              Row(
                children: [
                  Expanded(
                    child: GlassCard(
                      borderRadius: 16,
                      padding: const EdgeInsets.all(16.0),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Icon(LucideIcons.clock, color: AppColors.primary, size: 18),
                          const SizedBox(height: 12),
                          Text(
                            "Online Hours",
                            style: GoogleFonts.plusJakartaSans(fontSize: 12, color: AppColors.textSecondary),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            onlineHoursStr,
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 16,
                              fontWeight: FontWeight.w400,
                              color: AppColors.textPrimary,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: GlassCard(
                      borderRadius: 16,
                      padding: const EdgeInsets.all(16.0),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Icon(LucideIcons.navigation, color: AppColors.success, size: 18),
                          const SizedBox(height: 12),
                          Text(
                            "Distance",
                            style: GoogleFonts.plusJakartaSans(fontSize: 12, color: AppColors.textSecondary),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            distanceStr,
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 16,
                              fontWeight: FontWeight.w400,
                              color: AppColors.textPrimary,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 32),

              // Recent Trips Title
              Text(
                "RECENT TRIPS",
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 12,
                  fontWeight: FontWeight.w400,
                  color: AppColors.textSecondary,
                  letterSpacing: 1.5,
                ),
              ),
              const SizedBox(height: 16),

              // Trips List
              Expanded(
                child: ListView.separated(
                  itemCount: state.earningsHistory.isNotEmpty
                      ? state.earningsHistory.length
                      : (state.tripsCompletedCount > 0 ? state.tripsCompletedCount : 1),
                  separatorBuilder: (context, index) => const SizedBox(height: 10),
                  itemBuilder: (context, index) {
                    if (state.tripsCompletedCount == 0 && state.earningsHistory.isEmpty) {
                      return Center(
                        child: Padding(
                          padding: const EdgeInsets.only(top: 40.0),
                          child: Text(
                            "No trips completed today.",
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 14,
                              color: AppColors.textMuted,
                            ),
                          ),
                        ),
                      );
                    }

                    // Show completed trip details
                    final Map<String, dynamic>? trip = index < state.earningsHistory.length
                        ? state.earningsHistory[index]
                        : null;
                    final String riderName = trip?['riderName'] ?? state.riderName ?? "Passenger";
                    final String dropoffLoc = trip?['dropoff'] ?? state.dropoffAddress ?? "Dropoff Location";
                    final double payoutVal = trip?['earnings'] ?? ((state.price ?? 120.0) * 0.82);

                    return GlassCard(
                      borderRadius: 16,
                      padding: const EdgeInsets.symmetric(horizontal: 14.0, vertical: 12.0),
                      child: Row(
                        children: [
                          Container(
                            width: 38,
                            height: 38,
                            decoration: BoxDecoration(
                              color: AppColors.primary.withValues(alpha: 0.12),
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: const Icon(LucideIcons.userCheck, color: AppColors.primary, size: 18),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  riderName,
                                  style: GoogleFonts.plusJakartaSans(
                                    fontSize: 14,
                                    fontWeight: FontWeight.w500,
                                    color: AppColors.textPrimary,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Row(
                                  children: [
                                    Icon(LucideIcons.mapPin, size: 11, color: AppColors.textSecondary),
                                    const SizedBox(width: 4),
                                    Expanded(
                                      child: Text(
                                        "Drop: $dropoffLoc",
                                        style: GoogleFonts.plusJakartaSans(
                                          fontSize: 11.5,
                                          fontWeight: FontWeight.w400,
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
                          const SizedBox(width: 8),
                          Text(
                            "₹${payoutVal.toStringAsFixed(0)}",
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 15,
                              fontWeight: FontWeight.w500,
                              color: AppColors.success,
                            ),
                          ),
                        ],
                      ),
                    );
                  },
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
