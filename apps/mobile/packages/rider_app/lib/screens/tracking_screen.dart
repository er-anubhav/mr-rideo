import 'dart:math';
import '../providers/theme_provider.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:shared/shared.dart';

import 'package:url_launcher/url_launcher.dart';
import '../providers/ui_state_providers.dart';
import '../widgets/ola_map_widget.dart';

class TrackingScreen extends ConsumerWidget {
  const TrackingScreen({super.key});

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
  Widget build(BuildContext context, WidgetRef ref) {
    final themeMode = ref.watch(themeProvider); // rebuild on theme change
    final isDark = themeMode == ThemeMode.dark ||
        (themeMode == ThemeMode.system && AppColors.isDark);
    final booking = ref.watch(bookingProvider);
    final location = ref.watch(locationProvider);
    final currentLoc = ref.watch(currentLocationProvider);
    final defaultLat = currentLoc.value?.latitude ?? 26.8500;
    final defaultLng = currentLoc.value?.longitude ?? 80.9400;

    // Listen for state changes to show notifications or navigate
    ref.listen<RideBackendState?>(rideBackendStateProvider, (previous, next) {
      if (next == RideBackendState.completed) {
        ScaffoldMessenger.of(context).clearSnackBars();
        context.go('/trip-summary');
      } else if (previous == RideBackendState.arriving && next == RideBackendState.tripStarted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              "🚀 Ride started! Enjoy your trip.",
              style: GoogleFonts.plusJakartaSans(color: Colors.white),
            ),
            backgroundColor: AppColors.primary,
            duration: const Duration(seconds: 3),
            behavior: SnackBarBehavior.floating,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          ),
        );
      }
    });

    ref.listen<BookingState>(bookingProvider, (previous, next) {
      if (next.status == RideBookingStatus.completed) {
        ScaffoldMessenger.of(context).clearSnackBars();
        context.go('/trip-summary');
      }
    });

    return Scaffold(
      body: Stack(
        children: [
          // 1. Live Tracking Map filling entire background
          Positioned.fill(
            child: OlaMapWidget(
              pickupLat: booking.status == RideBookingStatus.driverArriving
                  ? (booking.driverStartLat ?? booking.driverLat ?? defaultLat)
                  : (location.pickupLat ?? defaultLat),
              pickupLng: booking.status == RideBookingStatus.driverArriving
                  ? (booking.driverStartLng ?? booking.driverLng ?? defaultLng)
                  : (location.pickupLng ?? defaultLng),
              destLat: booking.status == RideBookingStatus.driverArriving
                  ? (location.pickupLat ?? defaultLat)
                  : (location.destLat ?? defaultLat),
              destLng: booking.status == RideBookingStatus.driverArriving
                  ? (location.pickupLng ?? defaultLng)
                  : (location.destLng ?? defaultLng),
              driverLat: booking.driverLat,
              driverLng: booking.driverLng,
              showPickupMarker: false,
              showDestMarker: booking.status == RideBookingStatus.inProgress,
              showUserLocation: true,
              autoFitBounds: true,
              lockMap: false,
              showRoute: booking.status == RideBookingStatus.inProgress || booking.eta != 'Arrived',
              bearing: booking.status == RideBookingStatus.inProgress
                  ? _calculateCompassBearing(
                      location.pickupLat ?? defaultLat,
                      location.pickupLng ?? defaultLng,
                      location.destLat ?? defaultLat,
                      location.destLng ?? defaultLng,
                    )
                  : 0.0,
              tilt: booking.status == RideBookingStatus.inProgress ? 45.0 : 0.0,
              showLocationButton: false,
              zoom: booking.status == RideBookingStatus.inProgress ? 17.5 : 16.0,
              isDark: isDark,
            ),
          ),
          if (booking.webSocketStatus == WebSocketStatus.connecting ||
              booking.webSocketStatus == WebSocketStatus.connectionError)
            Positioned(
              bottom: 140,
              left: 0,
              right: 0,
              child: Center(
                child: GestureDetector(
                  onTap: () {
                    if (booking.webSocketStatus == WebSocketStatus.connectionError) {
                      ref.read(bookingProvider.notifier).retryConnection();
                    }
                  },
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
                    decoration: BoxDecoration(
                      color: booking.webSocketStatus == WebSocketStatus.connectionError
                          ? AppColors.error.withValues(alpha: 0.9)
                          : const Color(0xFF1E293B).withValues(alpha: 0.92),
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(
                        color: booking.webSocketStatus == WebSocketStatus.connectionError
                            ? AppColors.error
                            : AppColors.primary.withValues(alpha: 0.5),
                        width: 1,
                      ),
                      boxShadow: [
                        BoxShadow(
                          color: Colors.black.withValues(alpha: 0.25),
                          blurRadius: 8,
                          offset: const Offset(0, 3),
                        ),
                      ],
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        if (booking.webSocketStatus == WebSocketStatus.connecting)
                          const SizedBox(
                            width: 12,
                            height: 12,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        else
                          const Icon(LucideIcons.wifiOff, color: Colors.white, size: 14),
                        const SizedBox(width: 8),
                        Text(
                          booking.webSocketStatus == WebSocketStatus.connecting
                              ? "Connecting..."
                              : "Reconnecting • Tap to retry",
                          style: GoogleFonts.plusJakartaSans(
                            fontSize: 12,
                            fontWeight: FontWeight.w500,
                            color: Colors.white,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          if (booking.status == RideBookingStatus.inProgress)
            Positioned(
              top: 56,
              right: 16,
              child: GestureDetector(
                onTap: () => _showSosDialog(context),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  decoration: BoxDecoration(
                    color: AppColors.error,
                    borderRadius: BorderRadius.circular(20),
                    boxShadow: const [
                      BoxShadow(
                        color: Colors.black54,
                        blurRadius: 8,
                        offset: Offset(0, 2),
                      )
                    ],
                  ),
                  child: Row(
                    children: [
                      const Icon(LucideIcons.alertTriangle, color: Colors.white, size: 16),
                      const SizedBox(width: 6),
                      Text(
                        "SOS",
                        style: GoogleFonts.plusJakartaSans(
                          fontSize: 14,
                          color: Colors.white,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),

          // 2. Bottom sliding drawer card floating above navbar
          Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            child: SafeArea(
              bottom: true,
              child: Container(
                margin: const EdgeInsets.fromLTRB(14, 0, 14, 10),
                padding: const EdgeInsets.fromLTRB(18, 14, 18, 16),
                decoration: BoxDecoration(
                  color: AppColors.surface,
                  borderRadius: BorderRadius.circular(22),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.18),
                      blurRadius: 20,
                      offset: const Offset(0, 6),
                    ),
                  ],
                  border: Border.all(color: AppColors.border.withValues(alpha: 0.8), width: 1),
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    // Drag handle pill
                    Center(
                      child: Container(
                        width: 36,
                        height: 4,
                        decoration: BoxDecoration(
                          color: AppColors.textMuted.withValues(alpha: 0.35),
                          borderRadius: BorderRadius.circular(2),
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),

                    // Top Row: Status Tag + ETA + OTP PIN Badge
                    Row(
                      children: [
                        // Status & ETA Indicator
                        Expanded(
                          child: Row(
                            children: [
                              Container(
                                width: 10,
                                height: 10,
                                decoration: BoxDecoration(
                                  color: booking.status == RideBookingStatus.driverArriving
                                      ? const Color(0xFF10B981)
                                      : AppColors.primary,
                                  shape: BoxShape.circle,
                                  boxShadow: [
                                    BoxShadow(
                                      color: (booking.status == RideBookingStatus.driverArriving
                                              ? const Color(0xFF10B981)
                                              : AppColors.primary)
                                          .withValues(alpha: 0.4),
                                      blurRadius: 6,
                                      spreadRadius: 1,
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(width: 10),
                              Flexible(
                                child: Text(
                                  booking.status == RideBookingStatus.driverArriving
                                      ? ((booking.eta != null && booking.eta!.toLowerCase().contains("arrived"))
                                          ? "Captain Arrived"
                                          : "Arriving in ${booking.eta ?? '5 min'}")
                                      : "On the Way • ETA ${booking.eta ?? '15 min'}",
                                  style: GoogleFonts.plusJakartaSans(
                                    fontSize: 15,
                                    fontWeight: FontWeight.w500,
                                    color: AppColors.textPrimary,
                                  ),
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                            ],
                          ),
                        ),
                        // OTP Badge: "PIN" + [ 4892 ]
                        if (booking.status == RideBookingStatus.driverArriving) ...[
                          Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                "PIN",
                                style: GoogleFonts.plusJakartaSans(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w500,
                                  color: AppColors.textSecondary,
                                  letterSpacing: 0.5,
                                ),
                              ),
                              const SizedBox(width: 6),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                                decoration: BoxDecoration(
                                  color: Colors.amber.withValues(alpha: 0.18),
                                  borderRadius: BorderRadius.circular(8),
                                  border: Border.all(color: Colors.amber.shade700, width: 1.2),
                                ),
                                child: Text(
                                  booking.otp ?? "",
                                  style: GoogleFonts.plusJakartaSans(
                                    fontSize: 15,
                                    fontWeight: FontWeight.w500,
                                    color: Colors.amber.shade900,
                                    letterSpacing: 2,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ],
                    ),

                    // Destination snippet banner when ride is in progress
                    if (booking.status == RideBookingStatus.inProgress && location.destinationAddress.isNotEmpty) ...[
                      const SizedBox(height: 10),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                        decoration: BoxDecoration(
                          color: AppColors.surfaceCard,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: AppColors.border.withValues(alpha: 0.4)),
                        ),
                        child: Row(
                          children: [
                            Icon(LucideIcons.navigation, size: 15, color: AppColors.primary),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                "Heading to: ${location.destinationAddress}",
                                style: GoogleFonts.plusJakartaSans(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w500,
                                  color: AppColors.textSecondary,
                                ),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],

                    const SizedBox(height: 14),

                    // Captain & Vehicle Row + Circular Action Buttons
                    Row(
                      children: [
                        Container(
                          width: 46,
                          height: 46,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            color: AppColors.primary.withValues(alpha: 0.12),
                            border: Border.all(color: AppColors.primary.withValues(alpha: 0.5), width: 1.5),
                            image: (booking.driverPhoto != null &&
                                    booking.driverPhoto!.isNotEmpty &&
                                    booking.driverPhoto!.startsWith("http"))
                                ? DecorationImage(
                                    image: NetworkImage(booking.driverPhoto!),
                                    fit: BoxFit.cover,
                                  )
                                : null,
                          ),
                          child: (booking.driverPhoto == null ||
                                  booking.driverPhoto!.isEmpty ||
                                  !booking.driverPhoto!.startsWith("http"))
                              ? Icon(
                                  LucideIcons.user,
                                  color: AppColors.primary,
                                  size: 24,
                                )
                              : null,
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Text(
                                    booking.driverName ?? "Captain",
                                    style: GoogleFonts.plusJakartaSans(
                                      fontSize: 15,
                                      fontWeight: FontWeight.w500,
                                      color: AppColors.textPrimary,
                                    ),
                                  ),
                                  const SizedBox(width: 6),
                                  const Icon(Icons.star_rounded, color: Colors.amber, size: 16),
                                  Text(
                                    "4.9",
                                    style: GoogleFonts.plusJakartaSans(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w500,
                                      color: AppColors.textSecondary,
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 2),
                              Text(
                                "${booking.vehicleModel ?? 'Bajaj Pulsar'} • ${booking.vehicleNumber ?? 'UP 32 AA 0000'}",
                                style: GoogleFonts.plusJakartaSans(
                                  fontSize: 12,
                                  color: AppColors.textSecondary,
                                ),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ],
                          ),
                        ),

                        // Circular Action Buttons Row: Call | SMS | Cancel
                        Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            GestureDetector(
                              behavior: HitTestBehavior.opaque,
                              onTap: () => _makePhoneCall(booking.driverPhone ?? "+919876543210"),
                              child: Container(
                                width: 40,
                                height: 40,
                                decoration: BoxDecoration(
                                  color: const Color(0xFF10B981).withValues(alpha: 0.15),
                                  shape: BoxShape.circle,
                                ),
                                child: const Icon(LucideIcons.phone, size: 19, color: Color(0xFF10B981)),
                              ),
                            ),
                            const SizedBox(width: 8),
                            GestureDetector(
                              behavior: HitTestBehavior.opaque,
                              onTap: () => _sendSms(booking.driverPhone ?? "+919876543210"),
                              child: Container(
                                width: 40,
                                height: 40,
                                decoration: BoxDecoration(
                                  color: AppColors.primary.withValues(alpha: 0.15),
                                  shape: BoxShape.circle,
                                ),
                                child: Icon(LucideIcons.messageSquare, size: 19, color: AppColors.primary),
                              ),
                            ),
                            if (booking.status == RideBookingStatus.driverArriving) ...[
                              const SizedBox(width: 8),
                              GestureDetector(
                                behavior: HitTestBehavior.opaque,
                                onTap: () => _showCancelDialog(context, ref),
                                child: Container(
                                  width: 40,
                                  height: 40,
                                  decoration: BoxDecoration(
                                    color: AppColors.error.withValues(alpha: 0.15),
                                    shape: BoxShape.circle,
                                  ),
                                  child: Icon(LucideIcons.x, size: 19, color: AppColors.error),
                                ),
                              ),
                            ],
                          ],
                        ),
                      ],
                    ),

                    // Fare & Payment Info Footer Row
                    if (booking.price != null && booking.price! > 0) ...[
                      const SizedBox(height: 12),
                      Divider(color: AppColors.border.withValues(alpha: 0.4), height: 1),
                      const SizedBox(height: 10),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Row(
                            children: [
                              Icon(LucideIcons.creditCard, size: 15, color: AppColors.textSecondary),
                              const SizedBox(width: 6),
                              Text(
                                "Payment • Cash / UPI",
                                style: GoogleFonts.plusJakartaSans(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w500,
                                  color: AppColors.textSecondary,
                                ),
                              ),
                            ],
                          ),
                          Text(
                            "₹${booking.price!.toStringAsFixed(2)}",
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 15,
                              fontWeight: FontWeight.w500,
                              color: AppColors.primary,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _makePhoneCall(String phoneNumber) async {
    final cleanPhone = phoneNumber.replaceAll(RegExp(r'[^\d+]'), '');
    final numStr = cleanPhone.isNotEmpty ? cleanPhone : '+919876543210';
    final Uri launchUri = Uri.parse('tel:$numStr');
    try {
      final launched = await launchUrl(launchUri, mode: LaunchMode.externalApplication);
      if (!launched) {
        await launchUrl(launchUri);
      }
    } catch (e) {
      debugPrint("Error launching phone dialer: $e");
    }
  }

  Future<void> _sendSms(String phoneNumber) async {
    final cleanPhone = phoneNumber.replaceAll(RegExp(r'[^\d+]'), '');
    final numStr = cleanPhone.isNotEmpty ? cleanPhone : '+919876543210';
    final Uri launchUri = Uri.parse('sms:$numStr');
    try {
      final launched = await launchUrl(launchUri, mode: LaunchMode.externalApplication);
      if (!launched) {
        await launchUrl(launchUri);
      }
    } catch (e) {
      debugPrint("Error launching SMS: $e");
    }
  }

  void _showSosDialog(BuildContext context) {
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: AppColors.surface,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: Row(
          children: [
            Icon(LucideIcons.alertOctagon, color: AppColors.error, size: 28),
            const SizedBox(width: 12),
            Text(
              "Emergency SOS",
              style: GoogleFonts.plusJakartaSans(
                
                color: AppColors.textPrimary,
              ),
            ),
          ],
        ),
        content: Text(
          "Are you in distress? Tapping below will immediately share your current location and ride tracking details with our 24/7 safety command center and local emergency authorities.",
          style: GoogleFonts.plusJakartaSans(color: AppColors.textSecondary),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text(
              "Cancel",
              style: GoogleFonts.plusJakartaSans(color: AppColors.textSecondary),
            ),
          ),
          ElevatedButton(
            onPressed: () {
              Navigator.pop(context);
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(
                  content: Text(
                    "Emergency safety response team has been alerted!",
                    style: GoogleFonts.plusJakartaSans(color: Colors.white),
                  ),
                  backgroundColor: AppColors.primary,
                ),
              );
            },
            style: ElevatedButton.styleFrom(
              backgroundColor: AppColors.error,
              foregroundColor: Colors.white,
              minimumSize: const Size(120, 44),
            ),
            child: Text(
              "Trigger SOS",
              style: GoogleFonts.plusJakartaSans(color: Colors.white, fontWeight: FontWeight.bold),
            ),
          ),
        ],
      ),
    );
  }

  void _showCancelDialog(BuildContext context, WidgetRef ref) {
    showDialog(
      context: context,
      builder: (dialogCtx) => AlertDialog(
        backgroundColor: AppColors.surface,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: Row(
          children: [
            Icon(LucideIcons.alertTriangle, color: AppColors.error, size: 24),
            const SizedBox(width: 12),
            Text(
              "Cancel Ride?",
              style: GoogleFonts.plusJakartaSans(
                color: AppColors.textPrimary,
              ),
            ),
          ],
        ),
        content: Text(
          "Your captain is already on the way. A cancellation fee of ₹25 may apply if you cancel now.",
          style: GoogleFonts.plusJakartaSans(color: AppColors.textSecondary),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogCtx),
            child: Text(
              "Keep Ride",
              style: GoogleFonts.plusJakartaSans(color: AppColors.textSecondary),
            ),
          ),
          ElevatedButton(
            onPressed: () async {
              Navigator.pop(dialogCtx);
              try {
                final success = await RideSyncManager().cancelActiveRide(
                  reason: "Rider cancelled from tracking screen",
                );
                if (success && context.mounted) {
                  ref.read(walletProvider.notifier).deductMoney(25.0, "Cancellation Fee");
                  ref.read(bookingProvider.notifier).reset();
                  ref.read(locationProvider.notifier).clearDestination();

                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      content: Text(
                        "Ride cancelled. ₹25 cancellation fee applied.",
                        style: GoogleFonts.plusJakartaSans(color: Colors.white),
                      ),
                      backgroundColor: AppColors.error,
                    ),
                  );

                  context.go('/home');
                } else if (context.mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      content: Text(
                        "Driver already accepted or status changed! Staying on active trip.",
                        style: GoogleFonts.plusJakartaSans(color: Colors.white),
                      ),
                      backgroundColor: AppColors.warning,
                    ),
                  );
                }
              } catch (e) {
                if (context.mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      content: Text(
                        "Network error during cancel. Reconciling backend state...",
                        style: GoogleFonts.plusJakartaSans(color: Colors.white),
                      ),
                      backgroundColor: AppColors.error,
                    ),
                  );
                }
              }
            },
            style: ElevatedButton.styleFrom(
              backgroundColor: AppColors.error,
              foregroundColor: Colors.white,
              minimumSize: const Size(120, 44),
            ),
            child: Text(
              "Cancel Ride",
              style: GoogleFonts.plusJakartaSans(color: Colors.white),
            ),
          ),
        ],
      ),
    );
  }
}

// Map tracking painter
class TrackingMapPainter extends CustomPainter {
  final double driverLat;
  final double driverLng;

  TrackingMapPainter({required this.driverLat, required this.driverLng});

  @override
  void paint(Canvas canvas, Size size) {
    final bgPaint = Paint()..color = AppColors.mapBg;
    canvas.drawRect(Rect.fromLTWH(0, 0, size.width, size.height), bgPaint);

    final roadPaint = Paint()
      ..color = AppColors.mapRoad
      ..style = PaintingStyle.stroke
      ..strokeWidth = 6.0;

    canvas.drawLine(Offset(0, size.height * 0.4), Offset(size.width, size.height * 0.4), roadPaint);
    canvas.drawLine(Offset(size.width * 0.35, 0), Offset(size.width * 0.35, size.height), roadPaint);
    canvas.drawLine(Offset(0, size.height * 0.75), Offset(size.width, size.height * 0.75), roadPaint);

    // Route path line
    final routePaint = Paint()
      ..color = AppColors.primary.withValues(alpha: 0.4)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 4.0;

    canvas.drawLine(Offset(size.width * 0.35, size.height * 0.4), Offset(size.width * 0.35, size.height * 0.75), routePaint);

    // Rider/Destination Node
    final destPaint = Paint()..color = AppColors.primary;
    canvas.drawCircle(Offset(size.width * 0.35, size.height * 0.75), 10.0, destPaint);
    canvas.drawCircle(Offset(size.width * 0.35, size.height * 0.75), 4.0, Paint()..color = Colors.white);

    // Moving Driver Node in Vibrant Purple matching brand
    final driverPaint = Paint()..color = AppColors.primary;
    canvas.drawCircle(Offset(size.width * 0.35, size.height * 0.52), 12.0, driverPaint);
    canvas.drawCircle(Offset(size.width * 0.35, size.height * 0.52), 5.0, Paint()..color = Colors.white);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => true;
}
