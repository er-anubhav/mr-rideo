import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:http/http.dart' as http;
import 'package:lucide_icons/lucide_icons.dart';
import 'package:shared/shared.dart';

import '../providers/theme_provider.dart';
import '../providers/ui_state_providers.dart';
import 'map_pin_picker_screen.dart';

class OlaPrediction {
  final String description;
  final String title;
  final String subtitle;
  final double latitude;
  final double longitude;

  OlaPrediction({
    required this.description,
    required this.title,
    required this.subtitle,
    required this.latitude,
    required this.longitude,
  });

  factory OlaPrediction.fromJson(Map<String, dynamic> json) {
    final structured = json['structured_formatting'] ?? {};
    final geometry = json['geometry'] ?? {};
    final location = geometry['location'] ?? {};
    return OlaPrediction(
      description: json['description'] ?? '',
      title: structured['main_text'] ?? '',
      subtitle: structured['secondary_text'] ?? '',
      latitude: (location['lat'] as num?)?.toDouble() ?? 0.0,
      longitude: (location['lng'] as num?)?.toDouble() ?? 0.0,
    );
  }
}

class DestinationPickerScreen extends ConsumerStatefulWidget {
  final String? saveTag;
  const DestinationPickerScreen({super.key, this.saveTag});

  @override
  ConsumerState<DestinationPickerScreen> createState() => _DestinationPickerScreenState();
}

class _DestinationPickerScreenState extends ConsumerState<DestinationPickerScreen> {
  final TextEditingController _pickupController = TextEditingController(text: "My Current Location");
  final TextEditingController _destController = TextEditingController();

  List<OlaPrediction> _suggestions = [];
  bool _isLoading = false;
  Timer? _debounceTimer;

  void _handleLocationSelected(String address, double lat, double lng) {
    FocusScope.of(context).unfocus();
    final tag = widget.saveTag;

    if (tag != null && tag.isNotEmpty) {
      if (tag == 'Other') {
        _showAddBookmarkDialog(context, address, lat, lng);
      } else {
        ref.read(bookmarksProvider.notifier).addBookmark(tag, address, lat, lng);
        context.pop();
      }
    } else {
      ref.read(locationProvider.notifier).setDestination(address, lat, lng);
      ref.read(searchHistoryProvider.notifier).addHistory(address, lat, lng);
      context.push('/ride-summary');
    }
  }


  @override
  void initState() {
    super.initState();
    _destController.addListener(() {
      _onSearchChanged(_destController.text);
    });
  }

  @override
  void dispose() {
    _debounceTimer?.cancel();
    _pickupController.dispose();
    _destController.dispose();
    super.dispose();
  }

  void _onSearchChanged(String text) {
    if (_debounceTimer?.isActive ?? false) _debounceTimer!.cancel();
    _debounceTimer = Timer(const Duration(milliseconds: 300), () {
      _fetchSuggestions(text.trim());
    });
  }

  Future<void> _fetchSuggestions(String query) async {
    if (query.length < 4) {
      setState(() {
        _suggestions = [];
        _isLoading = false;
      });
      return;
    }

    setState(() {
      _isLoading = true;
    });

    try {
      const apiKey = '6ZPQI6AaSeXkgvIhqIQaxyEfscr8oXvgRTEpwPYj';

      final currentLoc = ref.read(currentLocationProvider);
      final lat = currentLoc.value?.latitude;
      final lng = currentLoc.value?.longitude;
      final locationParam = (lat != null && lng != null) ? '&location=$lat,$lng' : '';

      final url = 'https://api.olamaps.io/places/v1/autocomplete'
          '?input=${Uri.encodeComponent(query)}'
          '$locationParam'
          '&radius=60000'
          '&api_key=$apiKey';
      final response = await http.get(Uri.parse(url)).timeout(const Duration(seconds: 5));

      if (response.statusCode == 200) {
        final decoded = jsonDecode(response.body);
        final predictions = decoded['predictions'] as List?;
        if (predictions != null) {
          final fetched = predictions
              .map((p) => OlaPrediction.fromJson(p as Map<String, dynamic>))
              // Restrict to Delhi, Noida, Ghaziabad region
              .where((p) {
                final d = p.description.toLowerCase();
                return d.contains('delhi') ||
                       d.contains('noida') ||
                       d.contains('ghaziabad') ||
                       d.contains('new delhi') ||
                       d.contains('delhi ncr');
              })
              .toList();
          setState(() {
            _suggestions = fetched;
            _isLoading = false;
          });
          return;
        }
      }
      _useFallback(query);
    } catch (e) {
      debugPrint("Error fetching autocomplete: $e");
      _useFallback(query);
    }
  }

  void _useFallback(String query) {
    setState(() {
      _suggestions = [];
      _isLoading = false;
    });
  }

  void _showAddBookmarkDialog(BuildContext context, String address, double lat, double lng) {
    final controller = TextEditingController(text: address.split(',')[0]);
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: AppColors.surface,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: Text(
          "Pin Location",
          style: GoogleFonts.plusJakartaSans(
            color: AppColors.textPrimary,
            fontSize: 16,
            fontWeight: FontWeight.bold,
          ),
        ),
        content: TextField(
          controller: controller,
          style: GoogleFonts.plusJakartaSans(color: AppColors.textPrimary),
          decoration: InputDecoration(
            labelText: "Label (e.g., Home, Work, Gym)",
            labelStyle: GoogleFonts.plusJakartaSans(color: AppColors.textSecondary),
            enabledBorder: const UnderlineInputBorder(
              borderSide: BorderSide(color: AppColors.primary),
            ),
            focusedBorder: const UnderlineInputBorder(
              borderSide: BorderSide(color: AppColors.primary),
            ),
          ),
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
            style: ElevatedButton.styleFrom(
              backgroundColor: AppColors.primary,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
            ),
            onPressed: () {
              ref.read(bookmarksProvider.notifier).addBookmark(controller.text, address, lat, lng);
              Navigator.pop(context);
            },
            child: Text(
              "Save",
              style: GoogleFonts.plusJakartaSans(color: Colors.white),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    ref.watch(themeProvider);
    final history = ref.watch(searchHistoryProvider);
    final bookmarks = ref.watch(bookmarksProvider);

    return Scaffold(
      backgroundColor: AppColors.surface,
      appBar: AppBar(
        backgroundColor: AppColors.surface,
        elevation: 0,
        leading: IconButton(
          icon: Icon(LucideIcons.arrowLeft, color: AppColors.textPrimary),
          onPressed: () => context.pop(),
        ),
        title: Text(
          "Plan Your Route",
          style: GoogleFonts.plusJakartaSans(
            fontSize: 18,
            fontWeight: FontWeight.w500,
            color: AppColors.textPrimary,
          ),
        ),
      ),
      body: SafeArea(
        child: Column(
          children: [
            // Dual Input Card (Pickup / Destination)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              color: AppColors.surface,
              child: Row(
                children: [
                  // Left side dot/line visual indicator
                  Column(
                    children: [
                      Icon(LucideIcons.circle, color: AppColors.success, size: 14),
                      Container(
                        width: 2,
                        height: 28,
                        color: AppColors.textMuted.withValues(alpha: 0.5),
                      ),
                      Icon(LucideIcons.mapPin, color: AppColors.success, size: 16),
                    ],
                  ),
                  const SizedBox(width: 12),
                  // Inputs
                  Expanded(
                    child: Column(
                      children: [
                        // Pickup Input
                        SizedBox(
                          height: 40,
                          child: TextField(
                            controller: _pickupController,
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 14,
                              fontWeight: FontWeight.w500,
                            ),
                            decoration: InputDecoration(
                              contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                              hintText: "Enter Pickup Location",
                              fillColor: AppColors.surface,
                              border: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(8),
                                borderSide: BorderSide(color: AppColors.textPrimary, width: 1),
                              ),
                              enabledBorder: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(8),
                                borderSide: BorderSide(color: AppColors.textPrimary, width: 1),
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 8),
                        SizedBox(
                          height: 40,
                          child: TextField(
                            controller: _destController,
                            autofocus: true,
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 14,
                              fontWeight: FontWeight.w500,
                            ),
                            onChanged: _onSearchChanged,
                            onSubmitted: (value) {
                              if (value.trim().length >= 4) {
                                final address = value.trim();
                                double lat = 26.8500;
                                double lng = 80.9400;
                                if (_suggestions.isNotEmpty) {
                                  lat = _suggestions.first.latitude;
                                  lng = _suggestions.first.longitude;
                                }
                                _handleLocationSelected(address, lat, lng);
                              }
                            },
                            decoration: InputDecoration(
                              contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                              hintText: widget.saveTag != null && widget.saveTag!.isNotEmpty
                                  ? "Search address for ${widget.saveTag}..."
                                  : "Where to?",
                              fillColor: AppColors.surface,
                              border: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(8),
                                borderSide: BorderSide(color: AppColors.border, width: 1),
                              ),
                              enabledBorder: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(8),
                                borderSide: BorderSide(color: AppColors.border, width: 1),
                              ),
                              focusedBorder: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(8),
                                borderSide: BorderSide(color: AppColors.primary, width: 1.5),
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),

            // Suggestions List
            Expanded(
              child: _destController.text.trim().length < 4
                  ? _buildEmptyState(history, bookmarks)
                  : _isLoading
                      ? const Center(
                          child: CircularProgressIndicator(
                            color: AppColors.primary,
                          ),
                        )
                      : _suggestions.isEmpty
                          ? ListView(
                              children: [
                                ListTile(
                                  horizontalTitleGap: 10,
                                  minLeadingWidth: 0,
                                  leading: Container(
                                    padding: const EdgeInsets.all(6),
                                    decoration: BoxDecoration(
                                      color: AppColors.surfaceCard,
                                      shape: BoxShape.circle,
                                    ),
                                    child: Icon(LucideIcons.mapPin, color: AppColors.primary, size: 14),
                                  ),
                                  title: Text(
                                    _destController.text.trim(),
                                    style: GoogleFonts.plusJakartaSans(
                                      fontSize: 14,
                                      color: AppColors.textPrimary,
                                      fontWeight: FontWeight.w500,
                                    ),
                                  ),
                                  subtitle: Text(
                                    "Use custom location",
                                    style: GoogleFonts.plusJakartaSans(
                                      fontSize: 12,
                                      color: AppColors.textSecondary,
                                    ),
                                  ),
                                  trailing: Icon(LucideIcons.chevronRight, color: AppColors.textMuted, size: 16),
                                  onTap: () {
                                    final text = _destController.text.trim();
                                    FocusScope.of(context).unfocus();
                                    ref.read(locationProvider.notifier).setDestination(text, 26.8500, 80.9400);
                                    ref.read(searchHistoryProvider.notifier).addHistory(text, 26.8500, 80.9400);
                                    context.push('/ride-summary');
                                  },
                                ),
                              ],
                            )
                          : ListView.builder(
                              itemCount: _suggestions.length,
                              itemBuilder: (context, index) {
                                final suggestion = _suggestions[index];
                                return _buildSuggestionTile(suggestion);
                              },
                            ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildEmptyState(List<SearchHistoryItem> history, List<BookmarkItem> bookmarks) {
    final recentHistory = history.take(2).toList();
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 12.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (bookmarks.isNotEmpty) ...[
            SizedBox(
              height: 38,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: bookmarks.length,
                separatorBuilder: (context, index) => const SizedBox(width: 8),
                itemBuilder: (context, index) {
                  final bookmark = bookmarks[index];
                  final labelLower = bookmark.label.toLowerCase();
                  IconData iconData = LucideIcons.bookmark;
                  if (labelLower == 'home') iconData = LucideIcons.home;
                  if (labelLower == 'work') iconData = LucideIcons.briefcase;
                  if (labelLower == 'gym') iconData = LucideIcons.dumbbell;

                  return Container(
                    padding: const EdgeInsets.only(left: 10, right: 4, top: 4, bottom: 4),
                    decoration: BoxDecoration(
                      color: AppColors.surfaceCard,
                      borderRadius: BorderRadius.circular(18),
                      border: Border.all(color: AppColors.border),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        GestureDetector(
                          onTap: () {
                            FocusScope.of(context).unfocus();
                            ref.read(locationProvider.notifier).setDestination(
                                  bookmark.address,
                                  bookmark.latitude,
                                  bookmark.longitude,
                                );
                            ref.read(searchHistoryProvider.notifier).addHistory(
                                  bookmark.address,
                                  bookmark.latitude,
                                  bookmark.longitude,
                                );
                            context.push('/ride-summary');
                          },
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(iconData, size: 13, color: AppColors.primary),
                              const SizedBox(width: 6),
                              Text(
                                bookmark.label,
                                style: GoogleFonts.plusJakartaSans(
                                  fontSize: 12,
                                  color: AppColors.textPrimary,
                                  fontWeight: FontWeight.w500,
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 4),
                        GestureDetector(
                          onTap: () {
                            ref.read(bookmarksProvider.notifier).removeBookmark(bookmark.id ?? bookmark.address);
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(
                                content: Text("Removed ${bookmark.label} from saved places"),
                                backgroundColor: AppColors.textSecondary,
                                duration: const Duration(seconds: 2),
                              ),
                            );
                          },
                          child: Padding(
                            padding: const EdgeInsets.all(4.0),
                            child: Icon(LucideIcons.x, size: 14, color: AppColors.textMuted),
                          ),
                        ),
                      ],
                    ),
                  );
                },
              ),
            ),
            const SizedBox(height: 16),
          ],

          Expanded(
            child: recentHistory.isEmpty
                ? const SizedBox.shrink()
                : ListView.separated(
                    itemCount: recentHistory.length,
                     separatorBuilder: (context, index) => Divider(color: AppColors.border, height: 1),
                    itemBuilder: (context, index) {
                      final item = recentHistory[index];
                      return ListTile(
                        onTap: () {
                          _handleLocationSelected(item.address, item.latitude, item.longitude);
                        },
                        dense: true,
                        contentPadding: const EdgeInsets.symmetric(vertical: 2, horizontal: 4),
                        leading: Container(
                          padding: const EdgeInsets.all(6),
                          decoration: BoxDecoration(
                            color: AppColors.surfaceCard,
                            shape: BoxShape.circle,
                          ),
                          child: Icon(LucideIcons.history, color: AppColors.textSecondary, size: 14),
                        ),
                        title: Text(
                          item.address.split(',')[0],
                          style: GoogleFonts.plusJakartaSans(
                            fontSize: 14,
                            fontWeight: FontWeight.w500,
                            color: AppColors.textPrimary,
                          ),
                        ),
                        subtitle: Text(
                          item.address.contains(',')
                              ? item.address.substring(item.address.indexOf(',') + 1).trim()
                              : item.address,
                          style: GoogleFonts.plusJakartaSans(
                            fontSize: 12,
                            color: AppColors.textSecondary,
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        trailing: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            IconButton(
                              icon: Icon(LucideIcons.bookmark, color: AppColors.textMuted, size: 16),
                              onPressed: () => _showAddBookmarkDialog(
                                context,
                                item.address,
                                item.latitude,
                                item.longitude,
                              ),
                              tooltip: "Bookmark place",
                            ),
                            IconButton(
                              icon: Icon(LucideIcons.trash2, color: AppColors.textSecondary, size: 16),
                              onPressed: () {
                                ref.read(searchHistoryProvider.notifier).removeHistory(item.address);
                              },
                              tooltip: "Remove from history",
                            ),
                          ],
                        ),
                      );
                    },
                  ),
          ),
          const SizedBox(height: 12),
          // Choose on Map Button
          SecondaryButton(
            text: "Choose on Map",
            height: 36,
            icon: const Icon(LucideIcons.map, size: 16, color: AppColors.primary),
            onPressed: () => _showChooseOnMapSheet(context),
          ),
        ],
      ),
    );
  }

  // ── Choose on Map bottom-sheet ──────────────────────────────────────────────
  void _showChooseOnMapSheet(BuildContext context) {
    showModalBottomSheet(
      context: context,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) {
        return SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // handle bar
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: AppColors.border,
                      borderRadius: BorderRadius.circular(4),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  'How do you want to pin?',
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 16,
                    fontWeight: FontWeight.w500,
                    color: AppColors.textPrimary,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'Move the map to drop a pin, or search first.',
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 13,
                    color: AppColors.textSecondary,
                  ),
                ),
                const SizedBox(height: 20),

                // Option 1 – Pin on Map
                _MapOptionTile(
                  icon: LucideIcons.mapPin,
                  title: 'Pin on Map',
                  subtitle: 'Drag the map to choose any location',
                  onTap: () async {
                    Navigator.of(ctx).pop();
                    final confirmed = await Navigator.of(context).push<bool>(
                      MaterialPageRoute(
                        builder: (_) => const MapPinPickerScreen(isPickup: false),
                        fullscreenDialog: true,
                      ),
                    );
                    if (confirmed == true && context.mounted) {
                      final loc = ref.read(locationProvider);
                      if (loc.destinationAddress != null) {
                        ref.read(searchHistoryProvider.notifier)
                            .addHistory(
                              loc.destinationAddress!,
                              loc.destLat!,
                              loc.destLng!,
                            );
                        if (context.mounted) context.push('/ride-summary');
                      }
                    }
                  },
                ),
                const SizedBox(height: 12),

                // Option 2 – Search & Pin
                _MapOptionTile(
                  icon: LucideIcons.search,
                  title: 'Search & Pin',
                  subtitle: 'Type an address, then confirm on map',
                  onTap: () {
                    Navigator.of(ctx).pop();
                    _openSearchAndPinSheet(context);
                  },
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  /// Opens a search-first sheet that, on selection, navigates to MapPinPickerScreen
  /// with the map centered on the searched location.
  void _openSearchAndPinSheet(BuildContext context) {
    final ctrl = TextEditingController();
    List<OlaPrediction> results = [];
    bool loading = false;
    Timer? timer;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx2, setSheetState) {
            void search(String q) {
              timer?.cancel();
              timer = Timer(const Duration(milliseconds: 350), () async {
                if (q.length < 3) {
                  setSheetState(() { results = []; loading = false; });
                  return;
                }
                setSheetState(() => loading = true);
                try {
                  const apiKey = '6ZPQI6AaSeXkgvIhqIQaxyEfscr8oXvgRTEpwPYj';
                  final curLoc = ref.read(currentLocationProvider);
                  final curLat = curLoc.value?.latitude;
                  final curLng = curLoc.value?.longitude;
                  final locParam = (curLat != null && curLng != null) ? '&location=$curLat,$curLng' : '';
                  final res = await http.get(
                    Uri.parse('https://api.olamaps.io/places/v1/autocomplete'
                        '?input=${Uri.encodeComponent(q)}'
                        '$locParam&radius=60000'
                        '&api_key=$apiKey'),
                  ).timeout(const Duration(seconds: 5));
                  if (res.statusCode == 200) {
                    final data = jsonDecode(res.body);
                    final preds = (data['predictions'] as List? ?? [])
                        .map((p) => OlaPrediction.fromJson(p as Map<String, dynamic>))
                        .toList();
                    setSheetState(() { results = preds; loading = false; });
                    return;
                  }
                } catch (_) {}
                setSheetState(() => loading = false);
              });
            }

            return Padding(
              padding: EdgeInsets.only(
                left: 20, right: 20, top: 16,
                bottom: MediaQuery.of(ctx2).viewInsets.bottom + 20,
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Center(
                    child: Container(
                      width: 40, height: 4,
                      decoration: BoxDecoration(
                        color: AppColors.border,
                        borderRadius: BorderRadius.circular(4),
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  TextField(
                    controller: ctrl,
                    autofocus: true,
                    onChanged: search,
                    style: GoogleFonts.plusJakartaSans(color: AppColors.textPrimary),
                    decoration: InputDecoration(
                      hintText: 'Search for a place…',
                      hintStyle: GoogleFonts.plusJakartaSans(color: AppColors.textSecondary),
                      prefixIcon: Icon(LucideIcons.search, color: AppColors.textSecondary, size: 18),
                      filled: true,
                      fillColor: AppColors.surfaceCard,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                        borderSide: BorderSide.none,
                      ),
                      contentPadding: const EdgeInsets.symmetric(vertical: 12),
                    ),
                  ),
                  const SizedBox(height: 8),
                  if (loading)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 16),
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  else
                    ListView.separated(
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      itemCount: results.length,
                      separatorBuilder: (_, __) => Divider(height: 1, color: AppColors.border),
                      itemBuilder: (_, i) {
                        final p = results[i];
                        return ListTile(
                          dense: true,
                          contentPadding: EdgeInsets.zero,
                          leading: Icon(LucideIcons.mapPin, color: AppColors.textSecondary, size: 18),
                          title: Text(
                            p.title.isNotEmpty ? p.title : p.description,
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 13,
                              fontWeight: FontWeight.w500,
                              color: AppColors.textPrimary,
                            ),
                          ),
                          subtitle: Text(
                            p.subtitle,
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 12,
                              color: AppColors.textSecondary,
                            ),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          onTap: () async {
                            Navigator.of(ctx2).pop();
                            // Pre-set destination so map starts centered there
                            ref.read(locationProvider.notifier)
                                .setDestination(p.description, p.latitude, p.longitude);
                            // Open map for final fine-tune
                            final confirmed = await Navigator.of(context).push<bool>(
                              MaterialPageRoute(
                                builder: (_) => MapPinPickerScreen(
                                  isPickup: false,
                                  initialLat: p.latitude,
                                  initialLng: p.longitude,
                                  initialAddress: p.description,
                                ),
                                fullscreenDialog: true,
                              ),
                            );
                            if (confirmed == true && context.mounted) {
                              final loc = ref.read(locationProvider);
                              if (loc.destinationAddress != null) {
                                ref.read(searchHistoryProvider.notifier)
                                    .addHistory(
                                      loc.destinationAddress!,
                                      loc.destLat!,
                                      loc.destLng!,
                                    );
                                if (context.mounted) context.push('/ride-summary');
                              }
                            }
                          },
                        );
                      },
                    ),
                ],
              ),
            );
          },
        );
      },
    );
  }

  Widget _buildSuggestionTile(OlaPrediction prediction) {
    return ListTile(
      onTap: () {
        _handleLocationSelected(
          prediction.description,
          prediction.latitude,
          prediction.longitude,
        );
      },
      dense: true,
      horizontalTitleGap: 10,
      minLeadingWidth: 0,
      contentPadding: const EdgeInsets.symmetric(vertical: 2, horizontal: 8),
      leading: Container(
        padding: const EdgeInsets.all(6),
        decoration: BoxDecoration(
          color: AppColors.surfaceCard,
          shape: BoxShape.circle,
        ),
        child: Icon(LucideIcons.mapPin, color: AppColors.textSecondary, size: 14),
      ),
      title: Text(
        prediction.title.isNotEmpty ? prediction.title : prediction.description,
        style: GoogleFonts.plusJakartaSans(
          fontSize: 14,
          fontWeight: FontWeight.w500,
          color: AppColors.textPrimary,
        ),
      ),
      subtitle: Text(
        prediction.subtitle,
        style: GoogleFonts.plusJakartaSans(
          fontSize: 12,
          color: AppColors.textSecondary,
        ),
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
      ),
      trailing: Icon(LucideIcons.chevronRight, color: AppColors.textMuted, size: 16),
    );
  }
}

/// Reusable option tile for the "Choose on Map" bottom sheet.
class _MapOptionTile extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  const _MapOptionTile({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
        decoration: BoxDecoration(
          color: AppColors.surfaceCard,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: AppColors.border),
        ),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: AppColors.primary.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(icon, color: AppColors.primary, size: 20),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: GoogleFonts.plusJakartaSans(
                      fontSize: 14,
                      fontWeight: FontWeight.w500,
                      color: AppColors.textPrimary,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    subtitle,
                    style: GoogleFonts.plusJakartaSans(
                      fontSize: 12,
                      color: AppColors.textSecondary,
                    ),
                  ),
                ],
              ),
            ),
            Icon(LucideIcons.chevronRight, color: AppColors.textMuted, size: 18),
          ],
        ),
      ),
    );
  }
}
