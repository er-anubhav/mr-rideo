import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons/lucide_icons.dart';
import 'package:maplibre_gl/maplibre_gl.dart';
import 'package:shared/shared.dart';

// ─── Style URLs ────────────────────────────────────────────────────────────────
const String _apiKey = '6ZPQI6AaSeXkgvIhqIQaxyEfscr8oXvgRTEpwPYj';

String _styleUrl(bool isDark) =>
    'https://api.olamaps.io/tiles/vector/v1/styles/'
    '${isDark ? 'default-dark-standard' : 'default-light-standard'}'
    '/style.json?api_key=$_apiKey';

// ─── Widget ────────────────────────────────────────────────────────────────────
class OlaMapWidget extends StatefulWidget {
  final double? centerLat;
  final double? centerLng;
  final double? pickupLat;
  final double? pickupLng;
  final double? destLat;
  final double? destLng;
  final double? driverLat;
  final double? driverLng;
  final double zoom;
  final bool isDark;
  final bool showUserLocation;
  final bool showLocationButton;
  final double? locationButtonBottom;
  final double? locationButtonTop;
  final bool showPickupMarker;
  final bool showDestMarker;
  final bool showDriverMarker;
  final bool autoFitBounds;
  final bool lockMap;
  final bool showRoute;
  final bool isSearchingRide;
  final double bearing;
  final double tilt;
  final List<List<double>>? routePoints;

  const OlaMapWidget({
    super.key,
    this.centerLat,
    this.centerLng,
    this.pickupLat,
    this.pickupLng,
    this.destLat,
    this.destLng,
    this.driverLat,
    this.driverLng,
    this.zoom = 16.0,
    this.bearing = 0.0,
    this.tilt = 0.0,
    this.isDark = false,
    this.showUserLocation = true,
    this.showPickupMarker = true,
    this.showDestMarker = true,
    this.showDriverMarker = true,
    this.autoFitBounds = false,
    this.lockMap = false,
    this.showRoute = true,
    this.isSearchingRide = false,
    this.showLocationButton = true,
    this.locationButtonBottom,
    this.locationButtonTop,
    this.routePoints,
  });

  @override
  State<OlaMapWidget> createState() => _OlaMapWidgetState();
}

class _OlaMapWidgetState extends State<OlaMapWidget> {
  MapLibreMapController? _controller;
  Symbol? _userSymbol;
  Symbol? _driverSymbol;
  Symbol? _pickupSymbol;
  Symbol? _destSymbol;
  Line? _routeLine;
  bool _styleLoaded = false;
  bool _hasFittedBounds = false;

  String? _resolvedStyleString;
  bool _loadingStyle = true;

  static final Map<bool, String> _styleCache = {};

  // ── Derived helpers ──────────────────────────────────────────────────────────
  LatLng get _initialCenter {
    final lat = widget.driverLat ?? widget.centerLat ?? widget.pickupLat;
    final lng = widget.driverLng ?? widget.centerLng ?? widget.pickupLng;
    return LatLng(lat ?? 0, lng ?? 0);
  }

  // ── Lifecycle ────────────────────────────────────────────────────────────────
  @override
  void initState() {
    super.initState();
    _loadStyle();
  }

  @override
  void didUpdateWidget(OlaMapWidget oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.isDark != widget.isDark) {
      _loadStyle();
    } else if (_styleLoaded && _controller != null) {
      final oldLat = oldWidget.driverLat ?? oldWidget.centerLat;
      final oldLng = oldWidget.driverLng ?? oldWidget.centerLng;
      final newLat = widget.driverLat ?? widget.centerLat;
      final newLng = widget.driverLng ?? widget.centerLng;
      if (newLat != null && newLng != null && (oldLat != newLat || oldLng != newLng)) {
        _controller?.animateCamera(CameraUpdate.newLatLngZoom(
          LatLng(newLat, newLng),
          widget.zoom,
        ));
      }
      _syncMarkersAndRoute();
      if (widget.tilt != oldWidget.tilt || widget.bearing != oldWidget.bearing) {
        _controller?.animateCamera(CameraUpdate.newCameraPosition(
          CameraPosition(
            target: _initialCenter,
            zoom: widget.zoom,
            tilt: widget.tilt,
            bearing: widget.bearing,
          ),
        ));
      }
    }
  }

  // ── Fetch & Parse Style ───────────────────────────────────────────────────────
  Future<void> _loadStyle() async {
    final isDark = widget.isDark;

    if (_styleCache.containsKey(isDark)) {
      if (mounted) {
        setState(() {
          _resolvedStyleString = _styleCache[isDark];
          _loadingStyle = false;
          _styleLoaded = false;
        });
      }
      return;
    }

    try {
      final url = Uri.parse(_styleUrl(isDark));
      final response = await http.get(url).timeout(const Duration(seconds: 8));

      if (response.statusCode == 200) {
        final Map<String, dynamic> styleJson = jsonDecode(response.body);

        String addApiKey(String uri) {
          if (uri.isEmpty || uri.contains('api_key=')) return uri;
          final sep = uri.contains('?') ? '&' : '?';
          return '$uri${sep}api_key=$_apiKey';
        }

        if (styleJson.containsKey('sprite') && styleJson['sprite'] is String) {
          styleJson['sprite'] = addApiKey(styleJson['sprite'] as String);
        }

        if (styleJson.containsKey('glyphs') && styleJson['glyphs'] is String) {
          styleJson['glyphs'] = addApiKey(styleJson['glyphs'] as String);
        }

        if (styleJson.containsKey('sources') && styleJson['sources'] is Map) {
          final sources = styleJson['sources'] as Map<String, dynamic>;

          for (final entry in sources.entries) {
            final src = entry.value;
            if (src is Map<String, dynamic>) {
              if (src.containsKey('url') && src['url'] is String) {
                final srcUrl = addApiKey(src['url'] as String);
                try {
                  final srcResp = await http.get(Uri.parse(srcUrl)).timeout(const Duration(seconds: 5));
                  if (srcResp.statusCode == 200) {
                    final Map<String, dynamic> srcJson = jsonDecode(srcResp.body);
                    src.remove('url');
                    srcJson.forEach((k, v) {
                      if (k == 'type') {
                        src['type'] = 'vector';
                      } else if (k == 'tiles' && v is List) {
                        src['tiles'] = v.map((t) => addApiKey(t.toString())).toList();
                      } else {
                        src[k] = v;
                      }
                    });
                    src['type'] = 'vector';
                  } else {
                    src['url'] = srcUrl;
                  }
                } catch (e) {
                  src['url'] = srcUrl;
                  debugPrint('Error fetching inner source tile JSON for key ${entry.key}: $e');
                }
              }
              if (src.containsKey('tiles') && src['tiles'] is List) {
                src['tiles'] = (src['tiles'] as List).map((t) => addApiKey(t.toString())).toList();
              }
              src['type'] = 'vector';
            }
          }
        }

        final encodedStyle = jsonEncode(styleJson);
        _styleCache[isDark] = encodedStyle;

        if (mounted) {
          setState(() {
            _resolvedStyleString = encodedStyle;
            _loadingStyle = false;
            _styleLoaded = false;
          });
        }
        return;
      }
    } catch (e) {
      debugPrint('Error fetching OlaMaps style: $e');
    }

    final fallbackUrl = _styleUrl(isDark);
    _styleCache[isDark] = fallbackUrl;
    if (mounted) {
      setState(() {
        _resolvedStyleString = fallbackUrl;
        _loadingStyle = false;
        _styleLoaded = false;
      });
    }
  }

  @override
  void dispose() {
    _styleLoaded = false;
    final ctrl = _controller;
    _controller = null;
    _pickupSymbol = null;
    _destSymbol = null;
    _userSymbol = null;
    _driverSymbol = null;
    _routeLine = null;
    try {
      ctrl?.dispose();
    } catch (_) {}
    super.dispose();
  }

  // ── Map callbacks ────────────────────────────────────────────────────────────
  void _onMapCreated(MapLibreMapController controller) {
    _controller = controller;
  }

  void _onStyleLoaded() {
    if (!mounted || _controller == null) return;
    setState(() => _styleLoaded = true);
    _syncMarkersAndRoute();
  }

  // ── Sync state → map ─────────────────────────────────────────────────────────
  Future<void> _syncMarkersAndRoute() async {
    final ctrl = _controller;
    if (ctrl == null || !mounted || !_styleLoaded) return;

    try {
      await _ensureMarkerImages(ctrl);
      if (!mounted || !_styleLoaded || _controller == null) return;
      await _syncPickupMarker(ctrl);
      if (!mounted || !_styleLoaded || _controller == null) return;
      await _syncDestMarker(ctrl);
      if (!mounted || !_styleLoaded || _controller == null) return;
      await _syncUserMarker(ctrl);
      if (!mounted || !_styleLoaded || _controller == null) return;
      await _syncDriverMarker(ctrl);
      if (!mounted || !_styleLoaded || _controller == null) return;
      await _syncRoute(ctrl);
    } catch (e) {
      debugPrint('Map sync exception caught safely: $e');
    }
  }

  Future<void> _ensureMarkerImages(MapLibreMapController ctrl) async {
    try {
      final pickupBytes = await _createCustomMarkerBitmap(
        label: 'PICKUP',
        color: const Color(0xFF10B981), // Emerald Green
        isSquare: false,
      );
      await ctrl.addImage('custom_pickup_img', pickupBytes);

      final destBytes = await _createCustomMarkerBitmap(
        label: 'DROP-OFF',
        color: const Color(0xFFEF4444), // Crimson Red
        isSquare: true,
      );
      await ctrl.addImage('custom_dest_img', destBytes);

      final driverBytes = await _createDriverVehicleMarkerBitmap();
      await ctrl.addImage('custom_driver_img', driverBytes);

      final userBytes = await _createUserMarkerBitmap();
      await ctrl.addImage('custom_user_img', userBytes);
    } catch (e) {
      debugPrint('Error adding custom marker images: $e');
    }
  }

  Future<Uint8List> _createDriverVehicleMarkerBitmap() async {
    final pictureRecorder = ui.PictureRecorder();
    final canvas = Canvas(pictureRecorder);
    const size = Size(60, 60);

    final shadowPaint = Paint()
      ..color = const Color(0x556D0FA5)
      ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 6);
    canvas.drawCircle(const Offset(30, 30), 24, shadowPaint);

    final outerRing = Paint()
      ..color = const Color(0xFF6D0FA5)
      ..style = PaintingStyle.fill;
    canvas.drawCircle(const Offset(30, 30), 20, outerRing);

    final innerCircle = Paint()
      ..color = Colors.white
      ..style = PaintingStyle.fill;
    canvas.drawCircle(const Offset(30, 30), 14, innerCircle);

    final centerDot = Paint()
      ..color = const Color(0xFF6D0FA5)
      ..style = PaintingStyle.fill;
    canvas.drawCircle(const Offset(30, 30), 8, centerDot);

    final picture = pictureRecorder.endRecording();
    final image = await picture.toImage(size.width.toInt(), size.height.toInt());
    final byteData = await image.toByteData(format: ui.ImageByteFormat.png);
    return byteData!.buffer.asUint8List();
  }

  Future<Uint8List> _createUserMarkerBitmap() async {
    final pictureRecorder = ui.PictureRecorder();
    final canvas = Canvas(pictureRecorder);
    const size = Size(50, 50);

    final outerPulse = Paint()
      ..color = const Color(0x332563EB)
      ..style = PaintingStyle.fill;
    canvas.drawCircle(const Offset(25, 25), 20, outerPulse);

    final whiteBorder = Paint()
      ..color = Colors.white
      ..style = PaintingStyle.fill;
    canvas.drawCircle(const Offset(25, 25), 12, whiteBorder);

    final blueDot = Paint()
      ..color = const Color(0xFF2563EB)
      ..style = PaintingStyle.fill;
    canvas.drawCircle(const Offset(25, 25), 8, blueDot);

    final picture = pictureRecorder.endRecording();
    final image = await picture.toImage(size.width.toInt(), size.height.toInt());
    final byteData = await image.toByteData(format: ui.ImageByteFormat.png);
    return byteData!.buffer.asUint8List();
  }

  Future<Uint8List> _createCustomMarkerBitmap({
    required String label,
    required Color color,
    bool isSquare = false,
  }) async {
    final pictureRecorder = ui.PictureRecorder();
    final canvas = Canvas(pictureRecorder);
    const size = Size(160, 68);

    final shadowPaint = Paint()
      ..color = Colors.black.withValues(alpha: 0.22)
      ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 5);

    final bgPaint = Paint()
      ..color = const Color(0xFFFFFFFF)
      ..style = PaintingStyle.fill;

    final borderPaint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.5;

    final badgeRect = RRect.fromRectAndRadius(
      Rect.fromLTWH(6, 4, size.width - 12, 42),
      const Radius.circular(12),
    );

    canvas.drawRRect(badgeRect.shift(const Offset(0, 3)), shadowPaint);
    canvas.drawRRect(badgeRect, bgPaint);
    canvas.drawRRect(badgeRect, borderPaint);

    final indicatorPaint = Paint()
      ..color = color
      ..style = PaintingStyle.fill;

    const indicatorCenter = Offset(24, 25);
    if (isSquare) {
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromCenter(center: indicatorCenter, width: 18, height: 18),
          const Radius.circular(4),
        ),
        indicatorPaint,
      );
    } else {
      canvas.drawCircle(indicatorCenter, 10, indicatorPaint);
    }

    final innerDotPaint = Paint()
      ..color = Colors.white
      ..style = PaintingStyle.fill;

    canvas.drawCircle(indicatorCenter, 4, innerDotPaint);

    final textPainter = TextPainter(
      textDirection: TextDirection.ltr,
      text: TextSpan(
        text: label,
        style: const TextStyle(
          color: Color(0xFF0F172A),
          fontSize: 13,
          fontWeight: FontWeight.w300,
          letterSpacing: 0.5,
        ),
      ),
    );
    textPainter.layout();
    textPainter.paint(canvas, Offset(42, 25 - textPainter.height / 2));

    final pointerPath = Path()
      ..moveTo(size.width / 2 - 8, 46)
      ..lineTo(size.width / 2 + 8, 46)
      ..lineTo(size.width / 2, 60)
      ..close();

    final pointerShadow = Paint()
      ..color = Colors.black.withValues(alpha: 0.2)
      ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 2);

    canvas.drawPath(pointerPath.shift(const Offset(0, 1)), pointerShadow);
    canvas.drawPath(pointerPath, indicatorPaint);

    final picture = pictureRecorder.endRecording();
    final image = await picture.toImage(size.width.toInt(), size.height.toInt());
    final byteData = await image.toByteData(format: ui.ImageByteFormat.png);
    return byteData!.buffer.asUint8List();
  }

  Future<void> _syncPickupMarker(MapLibreMapController ctrl) async {
    if (!widget.showPickupMarker) {
      if (_pickupSymbol != null) {
        await ctrl.removeSymbol(_pickupSymbol!);
        _pickupSymbol = null;
      }
      return;
    }
    final lat = widget.pickupLat;
    final lng = widget.pickupLng;
    if (lat == null || lng == null) return;
    final pos = LatLng(lat, lng);

    if (_pickupSymbol == null) {
      _pickupSymbol = await ctrl.addSymbol(SymbolOptions(
        geometry: pos,
        iconImage: 'custom_pickup_img',
        iconSize: 1.5,
        iconAnchor: 'bottom',
      ));
    } else {
      try {
        await ctrl.updateSymbol(_pickupSymbol!, SymbolOptions(geometry: pos));
      } catch (_) {
        _pickupSymbol = await ctrl.addSymbol(SymbolOptions(
          geometry: pos,
          iconImage: 'custom_pickup_img',
          iconSize: 1.5,
          iconAnchor: 'bottom',
        ));
      }
    }
  }

  Future<void> _syncDestMarker(MapLibreMapController ctrl) async {
    if (!widget.showDestMarker) {
      if (_destSymbol != null) {
        try {
          await ctrl.removeSymbol(_destSymbol!);
        } catch (_) {}
        _destSymbol = null;
      }
      return;
    }
    final lat = widget.destLat;
    final lng = widget.destLng;
    if (lat == null || lng == null) return;
    final pos = LatLng(lat, lng);

    if (_destSymbol == null) {
      _destSymbol = await ctrl.addSymbol(SymbolOptions(
        geometry: pos,
        iconImage: 'custom_dest_img',
        iconSize: 1.5,
        iconAnchor: 'bottom',
      ));
    } else {
      try {
        await ctrl.updateSymbol(_destSymbol!, SymbolOptions(geometry: pos));
      } catch (_) {
        _destSymbol = await ctrl.addSymbol(SymbolOptions(
          geometry: pos,
          iconImage: 'custom_dest_img',
          iconSize: 1.5,
          iconAnchor: 'bottom',
        ));
      }
    }
  }

  Future<void> _syncUserMarker(MapLibreMapController ctrl) async {
    if (!widget.showUserLocation) {
      if (_userSymbol != null) {
        try {
          await ctrl.removeSymbol(_userSymbol!);
        } catch (_) {}
        _userSymbol = null;
      }
      return;
    }

    final lat = widget.centerLat;
    final lng = widget.centerLng;
    if (lat == null || lng == null) return;
    final pos = LatLng(lat, lng);

    if (_userSymbol == null) {
      _userSymbol = await ctrl.addSymbol(SymbolOptions(
        geometry: pos,
        iconImage: 'custom_user_img',
        iconSize: 1.0,
        iconAnchor: 'center',
      ));
    } else {
      try {
        await ctrl.updateSymbol(_userSymbol!, SymbolOptions(
          geometry: pos,
          iconImage: 'custom_user_img',
        ));
      } catch (_) {
        _userSymbol = await ctrl.addSymbol(SymbolOptions(
          geometry: pos,
          iconImage: 'custom_user_img',
          iconSize: 1.0,
          iconAnchor: 'center',
        ));
      }
    }
  }

  Future<void> _syncDriverMarker(MapLibreMapController ctrl) async {
    if (!widget.showDriverMarker) {
      if (_driverSymbol != null) {
        try {
          await ctrl.removeSymbol(_driverSymbol!);
        } catch (_) {}
        _driverSymbol = null;
      }
      return;
    }

    final lat = widget.driverLat ?? widget.centerLat;
    final lng = widget.driverLng ?? widget.centerLng;
    if (lat == null || lng == null) return;
    final pos = LatLng(lat, lng);

    if (_driverSymbol == null) {
      _driverSymbol = await ctrl.addSymbol(SymbolOptions(
        geometry: pos,
        iconImage: 'custom_driver_img',
        iconSize: 1.0,
        iconAnchor: 'center',
      ));
    } else {
      try {
        await ctrl.updateSymbol(_driverSymbol!, SymbolOptions(
          geometry: pos,
          iconImage: 'custom_driver_img',
        ));
      } catch (_) {
        _driverSymbol = await ctrl.addSymbol(SymbolOptions(
          geometry: pos,
          iconImage: 'custom_driver_img',
          iconSize: 1.0,
          iconAnchor: 'center',
        ));
      }
    }
  }

  Future<void> _syncRoute(MapLibreMapController ctrl) async {
    if (!widget.showRoute) {
      if (_routeLine != null) {
        await ctrl.removeLine(_routeLine!);
        _routeLine = null;
      }
      return;
    }

    final pLat = widget.pickupLat;
    final pLng = widget.pickupLng;
    final dLat = widget.destLat;
    final dLng = widget.destLng;
    if (pLat == null || pLng == null || dLat == null || dLng == null) return;

    final latDiff = (pLat - dLat).abs();
    final lngDiff = (pLng - dLng).abs();
    if (latDiff < 0.0005 && lngDiff < 0.0005) {
      if (_routeLine != null) {
        await ctrl.removeLine(_routeLine!);
        _routeLine = null;
      }
      return;
    }

    if (widget.routePoints != null && widget.routePoints!.length >= 2) {
      final coords = widget.routePoints!.map((pt) => LatLng(pt[0], pt[1])).toList();
      await _drawRoute(ctrl, coords);
      return;
    }

    try {
      final url = Uri.parse(
          'https://api.olamaps.io/routing/v1/directions'
          '?origin=$pLat,$pLng&destination=$dLat,$dLng&api_key=$_apiKey');
      final resp = await http.post(url, headers: {
        'X-Request-Id': 'mr-rideo-${Random().nextInt(1000000)}',
      });
      if (resp.statusCode == 200) {
        final data = jsonDecode(resp.body);
        final polyline = data['routes']?[0]?['overview_polyline'];
        if (polyline != null) {
          final points = _decodePolyline(polyline);
          await _drawRoute(ctrl, points);
          return;
        }
      }
    } catch (_) {}

    await _drawRoute(ctrl, [LatLng(pLat, pLng), LatLng(dLat, dLng)]);
  }

  Future<void> _drawRoute(MapLibreMapController ctrl, List<LatLng> coords) async {
    if (_routeLine != null) {
      await ctrl.removeLine(_routeLine!);
    }
    _routeLine = await ctrl.addLine(LineOptions(
      geometry: coords,
      lineColor: '#6D0FA5',
      lineWidth: 2,
      lineOpacity: 0.9,
    ));

    if (widget.autoFitBounds && !_hasFittedBounds && coords.length >= 2) {
      _hasFittedBounds = true;
      double minLat = coords.map((c) => c.latitude).reduce(min);
      double maxLat = coords.map((c) => c.latitude).reduce(max);
      double minLng = coords.map((c) => c.longitude).reduce(min);
      double maxLng = coords.map((c) => c.longitude).reduce(max);

      const minExtent = 0.018;
      final latDiff = maxLat - minLat;
      final lngDiff = maxLng - minLng;

      if (latDiff < minExtent) {
        final centerLat = (minLat + maxLat) / 2;
        minLat = centerLat - minExtent / 2;
        maxLat = centerLat + minExtent / 2;
      }
      if (lngDiff < minExtent) {
        final centerLng = (minLng + maxLng) / 2;
        minLng = centerLng - minExtent / 2;
        maxLng = centerLng + minExtent / 2;
      }

      await ctrl.animateCamera(CameraUpdate.newLatLngBounds(
        LatLngBounds(
          southwest: LatLng(minLat, minLng),
          northeast: LatLng(maxLat, maxLng),
        ),
        left: 60, top: 80, right: 60, bottom: 140,
      ));
    }
  }

  List<LatLng> _decodePolyline(String encoded) {
    final points = <LatLng>[];
    int index = 0;
    final len = encoded.length;
    int lat = 0, lng = 0;

    while (index < len) {
      int b, shift = 0, result = 0;
      do {
        b = encoded.codeUnitAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      final dlat = (result & 1) != 0 ? ~(result >> 1) : (result >> 1);
      lat += dlat;

      shift = 0;
      result = 0;
      do {
        b = encoded.codeUnitAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      final dlng = (result & 1) != 0 ? ~(result >> 1) : (result >> 1);
      lng += dlng;

      points.add(LatLng(lat / 1E5, lng / 1E5));
    }
    return points;
  }

  @override
  Widget build(BuildContext context) {
    if (_loadingStyle || _resolvedStyleString == null) {
      return Container(
        color: AppColors.background,
        child: const Center(
          child: CircularProgressIndicator(color: AppColors.primary),
        ),
      );
    }

    return Stack(
      children: [
        MapLibreMap(
          styleString: _resolvedStyleString!,
          initialCameraPosition: CameraPosition(
            target: _initialCenter,
            zoom: widget.zoom,
            bearing: widget.bearing,
            tilt: widget.tilt,
          ),
          onMapCreated: _onMapCreated,
          onStyleLoadedCallback: _onStyleLoaded,
          myLocationEnabled: false,
          myLocationRenderMode: MyLocationRenderMode.normal,
          myLocationTrackingMode: MyLocationTrackingMode.none,
          trackCameraPosition: false,
          compassEnabled: false,
          scrollGesturesEnabled: !widget.lockMap,
          zoomGesturesEnabled: !widget.lockMap,
          rotateGesturesEnabled: false,
          tiltGesturesEnabled: false,
          logoViewMargins: const Point(-200, -200),
          attributionButtonMargins: const Point(-200, -200),
        ),
        if (widget.isSearchingRide)
          Positioned.fill(
            child: RadarPulseOverlay(active: widget.isSearchingRide),
          ),
        if (widget.showLocationButton)
          Positioned(
            right: 16,
            top: widget.locationButtonTop,
            bottom: widget.locationButtonTop == null ? (widget.locationButtonBottom ?? 140) : null,
            child: Material(
              color: AppColors.surface,
              elevation: 4,
              shape: const CircleBorder(),
              child: InkWell(
                customBorder: const CircleBorder(),
                onTap: () {
                  final target = _initialCenter;
                  _controller?.animateCamera(
                    CameraUpdate.newCameraPosition(
                      CameraPosition(
                        target: target,
                        zoom: widget.zoom,
                        bearing: widget.bearing,
                        tilt: widget.tilt,
                      ),
                    ),
                  );
                },
                child: const Padding(
                  padding: EdgeInsets.all(12),
                  child: Icon(
                    LucideIcons.crosshair,
                    color: AppColors.primary,
                    size: 20,
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}

class RadarPulseOverlay extends StatefulWidget {
  final bool active;
  const RadarPulseOverlay({super.key, required this.active});

  @override
  State<RadarPulseOverlay> createState() => _RadarPulseOverlayState();
}

class _RadarPulseOverlayState extends State<RadarPulseOverlay>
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
      _controller.repeat();
    }
  }

  @override
  void didUpdateWidget(RadarPulseOverlay oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.active && !_controller.isAnimating) {
      _controller.repeat();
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
    if (!widget.active) return const SizedBox.shrink();

    return IgnorePointer(
      child: Center(
        child: AnimatedBuilder(
          animation: _controller,
          builder: (context, child) {
            final progress1 = _controller.value;
            final progress2 = (_controller.value + 0.5) % 1.0;

            return CustomPaint(
              size: const Size(280, 280),
              painter: _RadarPulsePainter(
                progress1: progress1,
                progress2: progress2,
              ),
            );
          },
        ),
      ),
    );
  }
}

class _RadarPulsePainter extends CustomPainter {
  final double progress1;
  final double progress2;

  _RadarPulsePainter({required this.progress1, required this.progress2});

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final maxRadius = size.width / 2;

    // Ring 1
    final radius1 = progress1 * maxRadius;
    final opacity1 = (1.0 - progress1).clamp(0.0, 1.0);
    final paint1 = Paint()
      ..color = const Color(0xFF10B981).withValues(alpha: opacity1 * 0.35)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.5;

    canvas.drawCircle(center, radius1, paint1);

    final fillPaint1 = Paint()
      ..color = const Color(0xFF10B981).withValues(alpha: opacity1 * 0.06)
      ..style = PaintingStyle.fill;
    canvas.drawCircle(center, radius1, fillPaint1);

    // Ring 2
    final radius2 = progress2 * maxRadius;
    final opacity2 = (1.0 - progress2).clamp(0.0, 1.0);
    final paint2 = Paint()
      ..color = const Color(0xFF10B981).withValues(alpha: opacity2 * 0.25)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.0;

    canvas.drawCircle(center, radius2, paint2);
  }

  @override
  bool shouldRepaint(_RadarPulsePainter oldDelegate) =>
      oldDelegate.progress1 != progress1 || oldDelegate.progress2 != progress2;
}
