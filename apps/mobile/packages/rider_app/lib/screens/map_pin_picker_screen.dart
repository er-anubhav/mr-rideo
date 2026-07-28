import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons/lucide_icons.dart';
import 'package:maplibre_gl/maplibre_gl.dart';
import 'package:shared/shared.dart';

import '../providers/theme_provider.dart';
import '../providers/ui_state_providers.dart';

const String _olaMapsApiKey = '6ZPQI6AaSeXkgvIhqIQaxyEfscr8oXvgRTEpwPYj';

// Shared in-memory style cache (same as OlaMapWidget avoids double-fetch)
final _styleCache = <bool, String>{};

String _olaStyleUrl(bool isDark) =>
    'https://api.olamaps.io/tiles/vector/v1/styles/'
    '${isDark ? 'default-dark-standard' : 'default-light-standard'}'
    '/style.json?api_key=$_olaMapsApiKey';

String _addApiKey(String uri) {
  if (uri.isEmpty || uri.contains('api_key=')) return uri;
  final sep = uri.contains('?') ? '&' : '?';
  return '$uri${sep}api_key=$_olaMapsApiKey';
}

/// Fetches and encodes the Ola Maps style JSON (same logic as OlaMapWidget).
Future<String> _fetchOlaStyle(bool isDark) async {
  if (_styleCache.containsKey(isDark)) return _styleCache[isDark]!;
  try {
    final url = Uri.parse(_olaStyleUrl(isDark));
    final response = await http.get(url).timeout(const Duration(seconds: 6));
    if (response.statusCode == 200) {
      final Map<String, dynamic> styleJson = jsonDecode(response.body);

      if (styleJson['sprite'] is String) {
        styleJson['sprite'] = _addApiKey(styleJson['sprite'] as String);
      }
      if (styleJson['glyphs'] is String) {
        styleJson['glyphs'] = _addApiKey(styleJson['glyphs'] as String);
      }

      if (styleJson['sources'] is Map) {
        final sources = styleJson['sources'] as Map<String, dynamic>;
        for (final entry in sources.entries) {
          final src = entry.value;
          if (src is Map<String, dynamic>) {
            if (src['url'] is String) {
              final srcUrl = _addApiKey(src['url'] as String);
              try {
                final srcResp = await http
                    .get(Uri.parse(srcUrl))
                    .timeout(const Duration(seconds: 5));
                if (srcResp.statusCode == 200) {
                  final Map<String, dynamic> srcJson =
                      jsonDecode(srcResp.body);
                  src.remove('url');
                  srcJson.forEach((k, v) {
                    if (k == 'tiles' && v is List) {
                      src['tiles'] =
                          v.map((t) => _addApiKey(t.toString())).toList();
                    } else {
                      src[k] = v;
                    }
                  });
                  src['type'] = 'vector';
                } else {
                  src['url'] = srcUrl;
                }
              } catch (_) {
                src['url'] = srcUrl;
              }
            }
            if (src['tiles'] is List) {
              src['tiles'] = (src['tiles'] as List)
                  .map((t) => _addApiKey(t.toString()))
                  .toList();
            }
            src['type'] = 'vector';
          }
        }
      }

      final encoded = jsonEncode(styleJson);
      _styleCache[isDark] = encoded;
      return encoded;
    }
  } catch (e) {
    debugPrint('MapPinPicker: failed to fetch Ola style: $e');
  }
  // Fallback: raw URL (maplibre may still authenticate)
  final fallback = _olaStyleUrl(isDark);
  _styleCache[isDark] = fallback;
  return fallback;
}

/// Full-screen interactive map pin picker.
/// The user drags the map while a centre pin stays fixed.
/// On "Confirm", sets locationProvider.destination (or pickup) and pops `true`.
class MapPinPickerScreen extends ConsumerStatefulWidget {
  final bool isPickup;
  final double? initialLat;
  final double? initialLng;
  final String? initialAddress; // pre-filled label from search

  const MapPinPickerScreen({
    super.key,
    this.isPickup = false,
    this.initialLat,
    this.initialLng,
    this.initialAddress,
  });

  @override
  ConsumerState<MapPinPickerScreen> createState() =>
      _MapPinPickerScreenState();
}

class _MapPinPickerScreenState extends ConsumerState<MapPinPickerScreen> {
  MapLibreMapController? _mapCtrl;

  LatLng _center = const LatLng(26.8500, 80.9400);
  String _resolvedAddress = '';
  bool _isResolving = false;
  Timer? _geocodeDebounce;

  // Last position we successfully geocoded (avoids redundant API calls)
  LatLng? _lastGeocodedPos;

  String? _styleString;
  bool _loadingStyle = true;

  @override
  void initState() {
    super.initState();
    // Seed initial center from widget params or current location
    final current = ref.read(currentLocationProvider);
    _center = LatLng(
      widget.initialLat ?? current.value?.latitude ?? 26.8500,
      widget.initialLng ?? current.value?.longitude ?? 80.9400,
    );
    // Pre-fill the address label if provided (e.g. from Search & Pin)
    if (widget.initialAddress != null && widget.initialAddress!.isNotEmpty) {
      _resolvedAddress = widget.initialAddress!;
    }
    _loadStyle();
  }

  Future<void> _loadStyle() async {
    final themeMode = ref.read(themeProvider);
    final isDark = themeMode == ThemeMode.dark ||
        (themeMode == ThemeMode.system && AppColors.isDark);
    final style = await _fetchOlaStyle(isDark);
    if (mounted) {
      setState(() {
        _styleString = style;
        _loadingStyle = false;
      });
    }
  }

  @override
  void dispose() {
    _geocodeDebounce?.cancel();
    super.dispose();
  }

  // ── Reverse geocode via Ola Maps ─────────────────────────────────────────────
  Future<void> _reverseGeocode(LatLng pos) async {
    // Skip if we already resolved this exact position
    if (_lastGeocodedPos != null &&
        (_lastGeocodedPos!.latitude - pos.latitude).abs() < 0.00001 &&
        (_lastGeocodedPos!.longitude - pos.longitude).abs() < 0.00001) {
      if (mounted) setState(() => _isResolving = false);
      return;
    }
    try {
      final url =
          'https://api.olamaps.io/places/v1/reverse-geocode'
          '?latlng=${pos.latitude},${pos.longitude}'
          '&api_key=$_olaMapsApiKey';
      final res =
          await http.get(Uri.parse(url)).timeout(const Duration(seconds: 3));
      if (!mounted) return;
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body);
        final results = data['results'] as List?;
        if (results != null && results.isNotEmpty) {
          final address = results[0]['formatted_address'] as String?;
          if (address != null && address.isNotEmpty) {
            _lastGeocodedPos = pos;
            setState(() {
              _resolvedAddress = address;
              _isResolving = false;
            });
            return;
          }
        }
      }
    } catch (_) {}
    if (mounted) setState(() => _isResolving = false);
  }

  void _onCameraMove(CameraPosition cam) {
    _geocodeDebounce?.cancel(); // cancel any pending debounce
    setState(() {
      _center = cam.target;
      _isResolving = true;
      // Show coordinates immediately so user is never blocked
      _resolvedAddress =
          '${cam.target.latitude.toStringAsFixed(5)}, ${cam.target.longitude.toStringAsFixed(5)}';
    });
  }

  void _onCameraIdle() {
    if (_mapCtrl == null) return;
    final pos = _mapCtrl!.cameraPosition?.target;
    if (pos == null) return;
    setState(() => _center = pos);
    // Debounce: wait 500ms after user stops dragging before calling API
    _geocodeDebounce?.cancel();
    _geocodeDebounce = Timer(const Duration(milliseconds: 500), () {
      if (mounted) _reverseGeocode(pos);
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
    return Scaffold(
      backgroundColor: AppColors.surface,
      body: _loadingStyle
          ? Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  CircularProgressIndicator(color: AppColors.primary),
                  const SizedBox(height: 14),
                  Text(
                    'Loading map…',
                    style: GoogleFonts.plusJakartaSans(
                      color: AppColors.textSecondary,
                    ),
                  ),
                ],
              ),
            )
          : Stack(
              children: [
                // ── Map ──────────────────────────────────────────────────────
                MapLibreMap(
                  styleString: _styleString!,
                  initialCameraPosition: CameraPosition(
                    target: _center,
                    zoom: 15,
                  ),
                  onMapCreated: (ctrl) {
                    _mapCtrl = ctrl;
                    _reverseGeocode(_center);
                  },
                  onCameraMove: _onCameraMove,
                  onCameraIdle: _onCameraIdle,
                  trackCameraPosition: true,
                  myLocationEnabled: true,
                  myLocationTrackingMode: MyLocationTrackingMode.none,
                  compassEnabled: false,
                ),

                // ── Fixed centre pin ──────────────────────────────────────────
                IgnorePointer(
                  child: Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          Icons.location_pin,
                          color: AppColors.primary,
                          size: 46,
                          shadows: [
                            Shadow(
                              color: Colors.black38,
                              blurRadius: 8,
                              offset: const Offset(0, 3),
                            ),
                          ],
                        ),
                        // Offset so the pin tip aligns to the map centre
                        const SizedBox(height: 23),
                      ],
                    ),
                  ),
                ),

                // ── Top bar ───────────────────────────────────────────────────
                SafeArea(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                        horizontal: 12, vertical: 8),
                    child: Row(
                      children: [
                        _CircleBtn(
                          icon: LucideIcons.arrowLeft,
                          onTap: () => Navigator.of(context).pop(false),
                        ),
                        const SizedBox(width: 10),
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
                                  ? 'Move map to set Pickup'
                                  : 'Move map to set Drop-off',
                              style: GoogleFonts.plusJakartaSans(
                                fontSize: 14,
                                fontWeight: FontWeight.w300,
                                color: AppColors.textPrimary,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),

                // ── Bottom card ───────────────────────────────────────────────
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
                            blurRadius: 14,
                            offset: const Offset(0, -2),
                          ),
                        ],
                      ),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            widget.isPickup ? 'PICKUP POINT' : 'DROP-OFF POINT',
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 10,
                              fontWeight: FontWeight.w700,
                              color: AppColors.textSecondary,
                              letterSpacing: 1,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Row(
                            children: [
                              Icon(LucideIcons.mapPin,
                                  color: AppColors.primary, size: 18),
                              const SizedBox(width: 8),
                              Expanded(
                                child: _isResolving
                                    ? Row(
                                        children: [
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
                                            style:
                                                GoogleFonts.plusJakartaSans(
                                              fontSize: 13,
                                              color: AppColors.textSecondary,
                                            ),
                                          ),
                                        ],
                                      )
                                    : Text(
                                        _resolvedAddress,
                                        style: GoogleFonts.plusJakartaSans(
                                          fontSize: 14,
                                          fontWeight: FontWeight.w300,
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
                              onPressed: _confirmLocation,
                              style: ElevatedButton.styleFrom(
                                backgroundColor: AppColors.primary,
                                foregroundColor: Colors.white,
                                disabledBackgroundColor:
                                    AppColors.primary.withValues(alpha: 0.4),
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

class _CircleBtn extends StatelessWidget {
  final IconData icon;
  final VoidCallback onTap;

  const _CircleBtn({required this.icon, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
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
        child: Icon(icon, color: AppColors.textPrimary, size: 20),
      ),
    );
  }
}
