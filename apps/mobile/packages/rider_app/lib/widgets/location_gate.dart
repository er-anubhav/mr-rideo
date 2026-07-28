import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:shared/shared.dart';

import '../providers/ui_state_providers.dart';

/// Full-screen gate enforcing location services (GPS) and permissions.
/// Blocks app usage entirely until location is turned on and granted.
class LocationGate extends ConsumerStatefulWidget {
  final Widget child;

  const LocationGate({super.key, required this.child});

  @override
  ConsumerState<LocationGate> createState() => _LocationGateState();
}

class _LocationGateState extends ConsumerState<LocationGate>
    with WidgetsBindingObserver {
  bool _serviceEnabled = true;
  LocationPermission _permission = LocationPermission.always;
  bool _checking = true;
  StreamSubscription<ServiceStatus>? _serviceStatusSub;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _checkLocationState();

    // Listen to GPS hardware toggle events on device
    _serviceStatusSub = Geolocator.getServiceStatusStream().listen((status) {
      if (mounted) {
        _checkLocationState();
      }
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _serviceStatusSub?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Re-check when app returns from background / Settings page
    if (state == AppLifecycleState.resumed) {
      _checkLocationState();
    }
  }

  Future<void> _checkLocationState() async {
    final serviceEnabled = await Geolocator.isLocationServiceEnabled();
    LocationPermission permission = await Geolocator.checkPermission();

    if (mounted) {
      setState(() {
        _serviceEnabled = serviceEnabled;
        _permission = permission;
        _checking = false;
      });

      if (serviceEnabled &&
          (permission == LocationPermission.always ||
              permission == LocationPermission.whileInUse)) {
        ref.read(currentLocationProvider.notifier).refresh();
      }
    }
  }

  Future<void> _requestPermission() async {
    if (_permission == LocationPermission.deniedForever) {
      await Geolocator.openAppSettings();
    } else {
      await Geolocator.requestPermission();
    }
    await _checkLocationState();
  }

  Future<void> _openLocationSettings() async {
    await Geolocator.openLocationSettings();
    await _checkLocationState();
  }

  @override
  Widget build(BuildContext context) {
    Widget? blocker;

    if (!_checking) {
      if (!_serviceEnabled) {
        blocker = _buildBlockerScreen(
          icon: LucideIcons.mapPinOff,
          title: 'Enable Location Services',
          subtitle:
              'Location / GPS services are turned off. Please turn on GPS to continue using Mr. Rideo.',
          buttonText: 'Turn On GPS',
          onPressed: _openLocationSettings,
        );
      } else if (_permission == LocationPermission.denied ||
          _permission == LocationPermission.deniedForever) {
        blocker = _buildBlockerScreen(
          icon: LucideIcons.shieldAlert,
          title: 'Location Permission Required',
          subtitle:
              'Mr. Rideo needs location access to find nearby rides and pick you up. Please grant location permission.',
          buttonText: _permission == LocationPermission.deniedForever
              ? 'Open App Settings'
              : 'Allow Access',
          onPressed: _requestPermission,
        );
      }
    }

    return Stack(
      fit: StackFit.expand,
      children: [
        widget.child,
        if (blocker != null) blocker,
      ],
    );
  }

  Widget _buildBlockerScreen({
    required IconData icon,
    required String title,
    required String subtitle,
    required String buttonText,
    required VoidCallback onPressed,
  }) {
    return Scaffold(
      backgroundColor: AppColors.surface,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 24),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const Spacer(),
              Container(
                width: 96,
                height: 96,
                decoration: BoxDecoration(
                  color: AppColors.primary.withValues(alpha: 0.12),
                  shape: BoxShape.circle,
                ),
                child: Icon(
                  icon,
                  size: 48,
                  color: AppColors.primary,
                ),
              ),
              const SizedBox(height: 28),
              Text(
                title,
                textAlign: TextAlign.center,
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 20,
                  fontWeight: FontWeight.w400,
                  color: AppColors.textPrimary,
                ),
              ),
              const SizedBox(height: 12),
              Text(
                subtitle,
                textAlign: TextAlign.center,
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 14,
                  height: 1.5,
                  color: AppColors.textSecondary,
                ),
              ),
              const Spacer(),
              SizedBox(
                width: double.infinity,
                height: 52,
                child: ElevatedButton(
                  onPressed: onPressed,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppColors.primary,
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14),
                    ),
                    elevation: 0,
                  ),
                  child: Text(
                    buttonText,
                    style: GoogleFonts.plusJakartaSans(
                      fontSize: 16,
                      fontWeight: FontWeight.w400,
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 12),
              TextButton(
                onPressed: _checkLocationState,
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(LucideIcons.refreshCw,
                        size: 14, color: AppColors.textSecondary),
                    const SizedBox(width: 6),
                    Text(
                      'I turned it on (Re-check)',
                      style: GoogleFonts.plusJakartaSans(
                        fontSize: 13,
                        color: AppColors.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
            ],
          ),
        ),
      ),
    );
  }
}
