import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons/lucide_icons.dart';
import 'package:maplibre_gl/maplibre_gl.dart';
import 'package:shared/shared.dart';

import '../providers/ui_state_providers.dart';

/// Full-screen map where the user drags a pin to choose a location.
/// Returns by calling [Navigator.pop] — push this with `context.push('/map-pin-picker')`
/// and then listen to locationProvider for the result, OR use the callback approach.
class MapPinPickerScreen extends ConsumerStatefulWidget {
  final bool isPickup; // true = setting pickup, false = setting destination
  const MapPinPickerScreen({super.key, this.isPickup = false});

  @override
  ConsumerState<MapPinPickerScreen> createState() => _MapPinPickerScreenState();
}

class _MapPinPickerScreenState extends ConsumerState<MapPinPickerScreen> {
  MapLibreMapController? _mapCtrl;
  LatLng _center = const LatLng(26.8500, 80.9400);
  String _resolvedAddress = 'Locating…';
  bool _isResolving = false;

  // --- Reverse Geocode ---------------------------------------------------------
  Future<void> _reverseGeocode(LatLng pos) async {
    setState(() => _isResolving = true);
    try {
      const apiKey = '6ZPQI6AaSeXkgvIhqIQaxyEfscr8oXvgRTEpwPYj';
      final url =
          'https://api.olamaps.io/places/v1/reverse-geocode?latlng=${pos.latitude},${pos.longitude}&api_key=$apiKey';
      final res = await http.get(Uri.parse(url)).timeout(const Duration(seconds: 5));
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        final results = data['results'] as List?;
        if (results != null && results.isNotEmpty) {
          final address = results[0]['formatted_address'] as String? ??
              '${pos.latitude.toStringAsFixed(5)}, ${pos.longitude.toStringAsFixed(5)}';
          if (mounted) setState(() => _resolvedAddress = address);
          return;
        }
      }
    } catch (_) {}
    if (mounted) {
      setState(() =>
          _resolvedAddress = '${pos.latitude.toStringAsFixed(5)}, ${pos.longitude.toStringAsFixed(5)}');
    }
  }

  void _onCameraIdle() {
    if (_mapCtrl == null) return;
    final pos = _mapCtrl!.cameraPosition?.target;
    if (pos == null) return;
    setState(() => _center = pos);
    _reverseGeocode(pos);
    setState(() => _isResolving = false);
  }

  void _onCameraMove(CameraPosition cam) {
    setState(() {
      _center = cam.target;
      _isResolving = true;
      _resolvedAddress = 'Locating…';
    });
  }

  void _confirmLocation() {
    final loc = ref.read(locationProvider.notifier);
    if (widget.isPickup) {
      loc.setPickup(_resolvedAddress, _center.latitude, _center.longitude);
    } else {
      loc.setDestination(_resolvedAddress, _center.latitude, _center.longitude);
    }
    Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    final currentLoc = ref.watch(currentLocationProvider);
    final initLat = currentLoc.value?.latitude ?? 26.8500;
    final initLng = currentLoc.value?.longitude ?? 80.9400;

    return Scaffold(
      backgroundColor: AppColors.surface,
      body: Stack(
        children: [
          // ── Map ──────────────────────────────────────────────────────────────
          MapLibreMap(
            styleString:
                'https://tiles.stadiamaps.com/styles/alidade_smooth_dark.json',
            initialCameraPosition: CameraPosition(
              target: LatLng(initLat, initLng),
              zoom: 15,
            ),
            onMapCreated: (ctrl) {
              _mapCtrl = ctrl;
              setState(() {
                _center = LatLng(initLat, initLng);
              });
              _reverseGeocode(_center);
            },
            onCameraMove: _onCameraMove,
            onCameraIdle: _onCameraIdle,
            trackCameraPosition: true,
            myLocationEnabled: true,
            myLocationTrackingMode: MyLocationTrackingMode.none,
            compassEnabled: false,
          ),

          // ── Fixed center pin ─────────────────────────────────────────────────
          const Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.location_pin, color: Color(0xFF7C3AED), size: 44),
                SizedBox(height: 0), // shadow dot offset
              ],
            ),
          ),

          // ── Top AppBar ───────────────────────────────────────────────────────
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              child: Row(
                children: [
                  GestureDetector(
                    onTap: () => Navigator.of(context).pop(false),
                    child: Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: AppColors.surface,
                        shape: BoxShape.circle,
                        boxShadow: [
                          BoxShadow(
                            color: Colors.black.withValues(alpha: 0.15),
                            blurRadius: 6,
                          ),
                        ],
                      ),
                      child: Icon(LucideIcons.arrowLeft,
                          color: AppColors.textPrimary, size: 20),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 14, vertical: 10),
                      decoration: BoxDecoration(
                        color: AppColors.surface,
                        borderRadius: BorderRadius.circular(12),
                        boxShadow: [
                          BoxShadow(
                            color: Colors.black.withValues(alpha: 0.15),
                            blurRadius: 6,
                          ),
                        ],
                      ),
                      child: Text(
                        widget.isPickup
                            ? 'Select Pickup Location'
                            : 'Select Drop-off Location',
                        style: GoogleFonts.plusJakartaSans(
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                          color: AppColors.textPrimary,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),

          // ── Bottom address card + Confirm button ─────────────────────────────
          Align(
            alignment: Alignment.bottomCenter,
            child: SafeArea(
              top: false,
              child: Container(
                margin: const EdgeInsets.all(16),
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: AppColors.surface,
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: AppColors.border),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.15),
                      blurRadius: 12,
                      offset: const Offset(0, -2),
                    ),
                  ],
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      widget.isPickup ? 'Pickup Point' : 'Drop-off Point',
                      style: GoogleFonts.plusJakartaSans(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: AppColors.textSecondary,
                        letterSpacing: 0.8,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Row(
                      children: [
                        Icon(
                          LucideIcons.mapPin,
                          color: AppColors.primary,
                          size: 18,
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: _isResolving
                              ? Row(children: [
                                  SizedBox(
                                    width: 14,
                                    height: 14,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 1.5,
                                      color: AppColors.primary,
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Text(
                                    'Locating…',
                                    style: GoogleFonts.plusJakartaSans(
                                      fontSize: 13,
                                      color: AppColors.textSecondary,
                                    ),
                                  ),
                                ])
                              : Text(
                                  _resolvedAddress,
                                  style: GoogleFonts.plusJakartaSans(
                                    fontSize: 14,
                                    fontWeight: FontWeight.w600,
                                    color: AppColors.textPrimary,
                                  ),
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    SizedBox(
                      width: double.infinity,
                      height: 44,
                      child: ElevatedButton(
                        onPressed: _isResolving ? null : _confirmLocation,
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppColors.primary,
                          foregroundColor: Colors.white,
                          shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12)),
                        ),
                        child: Text(
                          'Confirm Location',
                          style: GoogleFonts.plusJakartaSans(
                            fontWeight: FontWeight.w700,
                            fontSize: 14,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
