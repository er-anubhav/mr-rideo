import 'dart:async';
import 'dart:convert';
import 'dart:math';
import 'package:shared/shared.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'dart:io';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';

class RouteMetrics {
  final double durationSeconds;
  final double distanceMeters;
  final String? overviewPolyline;

  RouteMetrics({
    required this.durationSeconds,
    required this.distanceMeters,
    this.overviewPolyline,
  });
}

// Phase 4 State Synchronization Providers
final rideStateStoreProvider = ChangeNotifierProvider<RideStateStore>((ref) {
  return RideStateStore();
});

final rideProjectionProvider = Provider<RideProjection?>((ref) {
  return ref.watch(rideStateStoreProvider).value;
});

final rideBackendStateProvider = Provider<RideBackendState?>((ref) {
  return ref.watch(rideProjectionProvider)?.backendState;
});

final rideSyncStatusProvider = Provider<RideSyncStatus>((ref) {
  return ref.watch(rideProjectionProvider)?.syncStatus ?? RideSyncStatus.synced;
});

enum RiderScreenState {
  home,
  searchingDriver,
  tracking,
  tripSummary,
}

RiderScreenState mapBackendStateToScreen(RideBackendState? state, RideSyncStatus syncStatus, {RideBookingStatus? bookingStatus}) {
  if (bookingStatus == RideBookingStatus.searching && (state == null || state == RideBackendState.requested || state == RideBackendState.matching || state == RideBackendState.offered)) {
    return RiderScreenState.searchingDriver;
  }
  if (state == null) return RiderScreenState.home;
  switch (state) {
    case RideBackendState.requested:
    case RideBackendState.matching:
    case RideBackendState.offered:
      return RiderScreenState.searchingDriver;

    case RideBackendState.assigned:
    case RideBackendState.arriving:
    case RideBackendState.driverArrived:
    case RideBackendState.tripStarted:
      return RiderScreenState.tracking;

    case RideBackendState.completed:
      return RiderScreenState.tripSummary;

    case RideBackendState.cancelled:
    case RideBackendState.failed:
      return RiderScreenState.home;
  }
}

final routeMetricsProvider = FutureProvider<RouteMetrics?>((ref) async {
  final location = ref.watch(locationProvider);
  final currentLoc = ref.watch(currentLocationProvider);
  
  final pLat = location.pickupLat ?? currentLoc.value?.latitude;
  final pLng = location.pickupLng ?? currentLoc.value?.longitude;
  final dLat = location.destLat;
  final dLng = location.destLng;

  if (pLat == null || pLng == null || dLat == null || dLng == null || (pLat == dLat && pLng == dLng)) {
    return null;
  }

  try {
    const apiKey = '6ZPQI6AaSeXkgvIhqIQaxyEfscr8oXvgRTEpwPYj';
    final directionsUrl = 'https://api.olamaps.io/routing/v1/directions?origin=$pLat,$pLng&destination=$dLat,$dLng&api_key=$apiKey';
    
    final response = await http.post(
      Uri.parse(directionsUrl),
      headers: {
        'X-Request-Id': 'mr-rideo-${DateTime.now().millisecondsSinceEpoch}',
      },
    ).timeout(const Duration(seconds: 5));

    if (response.statusCode == 200) {
      final data = jsonDecode(response.body);
      if (data != null && data['routes'] != null && (data['routes'] as List).isNotEmpty) {
        final firstRoute = data['routes'][0];
        final overviewPolyline = firstRoute['overview_polyline'] as String?;
        final legs = firstRoute['legs'] as List?;
        if (legs != null && legs.isNotEmpty) {
          final leg = legs[0];
          
          final durationData = leg['duration'];
          double? durationSecs;
          if (durationData is Map) {
            durationSecs = (durationData['value'] as num?)?.toDouble();
          } else if (durationData is num) {
            durationSecs = durationData.toDouble();
          }

          final distanceData = leg['distance'];
          double? distanceMets;
          if (distanceData is Map) {
            distanceMets = (distanceData['value'] as num?)?.toDouble();
          } else if (distanceData is num) {
            distanceMets = distanceData.toDouble();
          }

          if (durationSecs != null && distanceMets != null) {
            return RouteMetrics(
              durationSeconds: durationSecs,
              distanceMeters: distanceMets,
              overviewPolyline: overviewPolyline,
            );
          }
        }
      }
    }
  } catch (e) {
    // Fail silently
  }
  return null;
});

// User Profile Model
class UserProfile {
  final String name;
  final String phone;
  final double rating;
  final String avatarUrl;

  UserProfile({
    required this.name,
    required this.phone,
    required this.rating,
    required this.avatarUrl,
  });

  String get fixedOtp {
    final digits = phone.replaceAll(RegExp(r'\D'), '');
    if (digits.length >= 4) {
      return digits.substring(digits.length - 4);
    }
    return "4892";
  }
}

class UserProfileNotifier extends StateNotifier<UserProfile> {
  UserProfileNotifier()
      : super(UserProfile(
          name: "Anubhav Tripathi",
          phone: "+91 98765 43210",
          rating: 5.0,
          avatarUrl: "",
        )) {
    _init();
  }

  Future<void> _init() async {
    await _loadLocalAvatar();
    await loadFromToken();
    await fetchProfile();
  }

  Future<void> _loadLocalAvatar() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      if (!mounted) return;
      final localAvatar = prefs.getString('saved_avatar_url');
      if (localAvatar != null && localAvatar.isNotEmpty) {
        state = UserProfile(
          name: state.name,
          phone: state.phone,
          rating: state.rating,
          avatarUrl: localAvatar,
        );
      }
    } catch (_) {}
  }

  Future<void> fetchProfile() async {
    final prefs = await SharedPreferences.getInstance();
    if (!mounted) return;
    final localAvatar = prefs.getString('saved_avatar_url');

    try {
      final res = await ApiClient().get('/profile');
      if (!mounted) return;
      if (res != null && res is Map<String, dynamic>) {
        final profileData = res['data'] ?? res;
        final fetchedAvatar = profileData['avatarUrl'] ?? profileData['avatar'];

        String finalAvatar = (localAvatar != null && localAvatar.isNotEmpty) ? localAvatar : state.avatarUrl;
        if (fetchedAvatar != null && fetchedAvatar.toString().isNotEmpty) {
          finalAvatar = fetchedAvatar.toString();
        }

        state = UserProfile(
          name: profileData['name'] ?? profileData['fullName'] ?? state.name,
          phone: profileData['phone'] ?? profileData['phoneNumber'] ?? state.phone,
          rating: (profileData['rating'] as num?)?.toDouble() ?? state.rating,
          avatarUrl: finalAvatar,
        );

        if (finalAvatar.isNotEmpty) {
          await prefs.setString('saved_avatar_url', finalAvatar);
        }
      }
    } catch (_) {
      if (!mounted) return;
      if (localAvatar != null && localAvatar.isNotEmpty) {
        state = UserProfile(
          name: state.name,
          phone: state.phone,
          rating: state.rating,
          avatarUrl: localAvatar,
        );
      }
    }
  }

  Future<void> loadFromToken() async {
    try {
      final token = await ApiClient().getToken();
      if (token != null) {
        final payload = _decodeJwt(token);
        if (payload != null) {
          final phone = payload['phone'] as String? ?? state.phone;
          final rawName = payload['name'] as String?;
          final name = (rawName != null && rawName.isNotEmpty) ? rawName : state.name;
          state = UserProfile(
            name: name,
            phone: phone,
            rating: state.rating,
            avatarUrl: state.avatarUrl,
          );
        }
      }
    } catch (_) {}
  }

  void updateName(String name) {
    state = UserProfile(
      name: name,
      phone: state.phone,
      rating: state.rating,
      avatarUrl: state.avatarUrl,
    );
    updateProfile(name: name);
  }

  void updateAvatarUrl(String avatarUrl) async {
    state = UserProfile(
      name: state.name,
      phone: state.phone,
      rating: state.rating,
      avatarUrl: avatarUrl,
    );
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('saved_avatar_url', avatarUrl);
    } catch (_) {}
    updateProfile(avatarUrl: avatarUrl);
  }

  Future<void> updateProfile({String? name, String? phone, String? avatarUrl}) async {
    final targetAvatar = avatarUrl ?? state.avatarUrl;
    state = UserProfile(
      name: name ?? state.name,
      phone: phone ?? state.phone,
      rating: state.rating,
      avatarUrl: targetAvatar,
    );
    if (targetAvatar.isNotEmpty) {
      try {
        final prefs = await SharedPreferences.getInstance();
        await prefs.setString('saved_avatar_url', targetAvatar);
      } catch (_) {}
    }
    try {
      await ApiClient().put('/profile', {
        if (name != null) 'name': name,
        if (phone != null) 'phone': phone,
        if (avatarUrl != null) 'avatarUrl': avatarUrl,
      });
    } catch (_) {}
  }
}

Map<String, dynamic>? _decodeJwt(String token) {
  try {
    final parts = token.split('.');
    if (parts.length != 3) return null;
    final normalized = base64Url.normalize(parts[1]);
    final payloadString = utf8.decode(base64Url.decode(normalized));
    return jsonDecode(payloadString) as Map<String, dynamic>;
  } catch (_) {
    return null;
  }
}

final userProfileProvider = StateNotifierProvider<UserProfileNotifier, UserProfile>((ref) {
  return UserProfileNotifier();
});

final fareEstimateProvider = FutureProvider<Map<String, dynamic>?>((ref) async {
  final location = ref.watch(locationProvider);
  final currentLoc = ref.watch(currentLocationProvider);

  final pLat = location.pickupLat ?? currentLoc.value?.latitude;
  final pLng = location.pickupLng ?? currentLoc.value?.longitude;
  final dLat = location.destLat;
  final dLng = location.destLng;

  if (pLat == null || pLng == null || dLat == null || dLng == null || (pLat == dLat && pLng == dLng)) {
    return null;
  }

  try {
    final response = await ApiClient().post('/trips/estimate', {
      'pickupLat': pLat,
      'pickupLng': pLng,
      'dropoffLat': dLat,
      'dropoffLng': dLng,
      'cityId': 'CITY_DELHI',
    });
    return response['estimates'] as Map<String, dynamic>?;
  } catch (e) {
    debugPrint('Error fetching fare estimates: $e');
    return null;
  }
});

// Location State Model
class LocationState {
  final String pickupAddress;
  final String destinationAddress;
  final double? pickupLat;
  final double? pickupLng;
  final double? destLat;
  final double? destLng;

  LocationState({
    this.pickupAddress = "My Current Location",
    this.destinationAddress = "",
    this.pickupLat,
    this.pickupLng,
    this.destLat,
    this.destLng,
  });

  LocationState copyWith({
    String? pickupAddress,
    String? destinationAddress,
    double? pickupLat,
    double? pickupLng,
    double? destLat,
    double? destLng,
  }) {
    return LocationState(
      pickupAddress: pickupAddress ?? this.pickupAddress,
      destinationAddress: destinationAddress ?? this.destinationAddress,
      pickupLat: pickupLat ?? this.pickupLat,
      pickupLng: pickupLng ?? this.pickupLng,
      destLat: destLat ?? this.destLat,
      destLng: destLng ?? this.destLng,
    );
  }
}

class LocationStateNotifier extends StateNotifier<LocationState> {
  final Ref _ref;

  LocationStateNotifier(this._ref) : super(LocationState()) {
    _initPersistence();
  }

  Future<void> _initPersistence() async {
    await _loadSavedLocation();
    // Listen to currentLocationProvider to update pickup coordinates if they aren't explicitly set yet
    _ref.listen<AsyncValue<Position>>(currentLocationProvider, (previous, next) {
      next.whenData((position) {
        if (state.pickupLat == null && state.pickupLng == null) {
          setPickup(state.pickupAddress.isNotEmpty ? state.pickupAddress : "Current Location", position.latitude, position.longitude);
        }
      });
    }, fireImmediately: true);
  }

  Future<void> _loadSavedLocation() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final pAddr = prefs.getString('saved_pickup_address') ?? "";
      final pLat = prefs.getDouble('saved_pickup_lat');
      final pLng = prefs.getDouble('saved_pickup_lng');
      final dAddr = prefs.getString('saved_dest_address') ?? "";
      final dLat = prefs.getDouble('saved_dest_lat');
      final dLng = prefs.getDouble('saved_dest_lng');

      if (mounted) {
        state = LocationState(
          pickupAddress: pAddr,
          pickupLat: pLat,
          pickupLng: pLng,
          destinationAddress: dAddr,
          destLat: dLat,
          destLng: dLng,
        );
      }
    } catch (e) {
      debugPrint("Error loading saved location: $e");
    }
  }

  Future<void> _saveLocationState() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('saved_pickup_address', state.pickupAddress);
      if (state.pickupLat != null) await prefs.setDouble('saved_pickup_lat', state.pickupLat!);
      if (state.pickupLng != null) await prefs.setDouble('saved_pickup_lng', state.pickupLng!);
      await prefs.setString('saved_dest_address', state.destinationAddress);
      if (state.destLat != null) await prefs.setDouble('saved_dest_lat', state.destLat!);
      if (state.destLng != null) await prefs.setDouble('saved_dest_lng', state.destLng!);
    } catch (e) {
      debugPrint("Error saving location state: $e");
    }
  }

  void setPickup(String address, double lat, double lng) {
    state = state.copyWith(pickupAddress: address, pickupLat: lat, pickupLng: lng);
    _saveLocationState();
  }

  void setDestination(String address, double lat, double lng) {
    state = state.copyWith(destinationAddress: address, destLat: lat, destLng: lng);
    _saveLocationState();
  }

  void clearDestination() {
    state = state.copyWith(destinationAddress: "", destLat: null, destLng: null);
    _saveLocationState();
  }
}

final locationProvider = StateNotifierProvider<LocationStateNotifier, LocationState>((ref) {
  return LocationStateNotifier(ref);
});

class SearchHistoryItem {
  final String address;
  final double latitude;
  final double longitude;
  final DateTime timestamp;

  SearchHistoryItem({
    required this.address,
    required this.latitude,
    required this.longitude,
    required this.timestamp,
  });

  Map<String, dynamic> toJson() => {
        'address': address,
        'latitude': latitude,
        'longitude': longitude,
        'timestamp': timestamp.toIso8601String(),
      };

  factory SearchHistoryItem.fromJson(Map<String, dynamic> json) => SearchHistoryItem(
        address: json['address'] ?? '',
        latitude: (json['latitude'] as num?)?.toDouble() ?? 0.0,
        longitude: (json['longitude'] as num?)?.toDouble() ?? 0.0,
        timestamp: json['timestamp'] != null
            ? DateTime.tryParse(json['timestamp'].toString()) ?? DateTime.now()
            : DateTime.now(),
      );
}

class SearchHistoryNotifier extends StateNotifier<List<SearchHistoryItem>> {
  SearchHistoryNotifier() : super([]) {
    _initHistory();
  }

  Future<void> _initHistory() async {
    await _loadFromLocalPrefs();
    await fetchRecentSearches();
  }

  Future<void> _loadFromLocalPrefs() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final historyRaw = prefs.getStringList('saved_search_history');
      if (historyRaw != null && historyRaw.isNotEmpty && mounted) {
        final items = historyRaw.map((str) {
          return SearchHistoryItem.fromJson(jsonDecode(str) as Map<String, dynamic>);
        }).toList();
        state = items;
      }
    } catch (e) {
      debugPrint("Error loading search history from prefs: $e");
    }
  }

  Future<void> _saveToLocalPrefs() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final historyRaw = state.map((item) => jsonEncode(item.toJson())).toList();
      await prefs.setStringList('saved_search_history', historyRaw);
    } catch (e) {
      debugPrint("Error saving search history to prefs: $e");
    }
  }

  Future<void> fetchRecentSearches() async {
    try {
      final res = await ApiClient().get('/recent-searches');
      if (res != null && res is List && mounted) {
        final backendItems = res.map((item) {
          return SearchHistoryItem(
            address: item['address'] ?? '',
            latitude: (item['latitude'] as num?)?.toDouble() ?? 0.0,
            longitude: (item['longitude'] as num?)?.toDouble() ?? 0.0,
            timestamp: item['timestamp'] != null
                ? DateTime.tryParse(item['timestamp'].toString()) ?? DateTime.now()
                : DateTime.now(),
          );
        }).toList();
        if (backendItems.isNotEmpty) {
          state = backendItems;
          _saveToLocalPrefs();
        }
      }
    } catch (_) {}
  }

  Future<void> addHistory(String address, double lat, double lng) async {
    if (address.isEmpty) return;
    state = [
      SearchHistoryItem(address: address, latitude: lat, longitude: lng, timestamp: DateTime.now()),
      ...state.where((item) => item.address != address)
    ].take(10).toList();

    _saveToLocalPrefs();

    try {
      await ApiClient().post('/recent-searches', {
        'address': address,
        'latitude': lat,
        'longitude': lng,
      });
    } catch (_) {}
  }

  void clearHistory() {
    state = [];
    _saveToLocalPrefs();
  }

  Future<void> removeHistory(String address) async {
    state = state.where((item) => item.address != address).toList();
    _saveToLocalPrefs();
    try {
      await ApiClient().delete('/recent-searches?address=${Uri.encodeComponent(address)}');
    } catch (_) {}
  }
}

final searchHistoryProvider = StateNotifierProvider<SearchHistoryNotifier, List<SearchHistoryItem>>((ref) {
  return SearchHistoryNotifier();
});

class BookmarkItem {
  final String? id;
  final String label;
  final String address;
  final double latitude;
  final double longitude;

  BookmarkItem({
    this.id,
    required this.label,
    required this.address,
    required this.latitude,
    required this.longitude,
  });

  factory BookmarkItem.fromJson(Map<String, dynamic> json) {
    return BookmarkItem(
      id: json['id']?.toString(),
      label: json['label'] ?? json['name'] ?? 'Saved Place',
      address: json['address'] ?? '',
      latitude: (json['latitude'] ?? json['lat'] as num?)?.toDouble() ?? 0.0,
      longitude: (json['longitude'] ?? json['lng'] as num?)?.toDouble() ?? 0.0,
    );
  }
}

class BookmarksNotifier extends StateNotifier<List<BookmarkItem>> {
  BookmarksNotifier() : super([]) {
    fetchSavedPlaces();
  }

  Future<void> fetchSavedPlaces() async {
    try {
      final response = await ApiClient().get('/saved-places');
      if (response != null && response is List) {
        state = response.map((item) => BookmarkItem.fromJson(item as Map<String, dynamic>)).toList();
      }
    } catch (e) {
      debugPrint("Saved places fetch notice: $e");
    }
  }

  Future<void> addBookmark(String label, String address, double lat, double lng) async {
    if (label.isEmpty || address.isEmpty) return;

    final tempItem = BookmarkItem(
      id: DateTime.now().millisecondsSinceEpoch.toString(),
      label: label,
      address: address,
      latitude: lat,
      longitude: lng,
    );
    state = [...state.where((item) => item.address != address), tempItem];

    try {
      final response = await ApiClient().post('/saved-places', {
        'label': label,
        'address': address,
        'latitude': lat,
        'longitude': lng,
      });

      if (response != null && response['id'] != null) {
        await fetchSavedPlaces();
      }
    } catch (e) {
      debugPrint("Failed to post saved place to backend: $e");
    }
  }

  Future<void> removeBookmark(String idOrAddress) async {
    final target = state.firstWhere(
      (item) => item.id == idOrAddress || item.address == idOrAddress,
      orElse: () => BookmarkItem(label: '', address: '', latitude: 0, longitude: 0),
    );

    state = state.where((item) => item.id != idOrAddress && item.address != idOrAddress).toList();

    if (target.id != null && target.id!.isNotEmpty) {
      try {
        await ApiClient().delete('/saved-places/${target.id}');
      } catch (e) {
        debugPrint("Failed to delete saved place from backend: $e");
      }
    }
  }
}

final bookmarksProvider = StateNotifierProvider<BookmarksNotifier, List<BookmarkItem>>((ref) {
  return BookmarksNotifier();
});

enum WebSocketStatus {
  disconnected,
  connecting,
  connected,
  connectionError,
}

// Booking State
enum RideBookingStatus {
  idle,
  searching,
  driverArriving,
  inProgress,
  completed,
}

class BookingState {
  final RideBookingStatus status;
  final String? driverName;
  final String? driverPhone;
  final String? driverPhoto;
  final String? vehicleNumber;
  final String? otp;
  final double? driverLat;
  final double? driverLng;
  final double? driverStartLat;
  final double? driverStartLng;
  final String? eta;
  final String? tripId;
  final String? vehicleName;
  final String? vehicleModel;
  final String? driverArrivalEta;
  final String? tripDurationEta;
  final double? price;
  final WebSocketStatus webSocketStatus;
  final int driversNotified;

  BookingState({
    required this.status,
    this.driverName,
    this.driverPhone,
    this.driverPhoto,
    this.vehicleNumber,
    this.otp,
    this.driverLat,
    this.driverLng,
    this.driverStartLat,
    this.driverStartLng,
    this.eta,
    this.vehicleName,
    this.vehicleModel,
    this.tripId,
    this.driverArrivalEta,
    this.tripDurationEta,
    this.price,
    this.webSocketStatus = WebSocketStatus.disconnected,
    this.driversNotified = 0,
  });

  BookingState copyWith({
    RideBookingStatus? status,
    String? driverName,
    String? driverPhone,
    String? driverPhoto,
    String? vehicleNumber,
    String? otp,
    double? driverLat,
    double? driverLng,
    double? driverStartLat,
    double? driverStartLng,
    String? eta,
    String? vehicleName,
    String? vehicleModel,
    String? driverArrivalEta,
    String? tripDurationEta,
    double? price,
    String? tripId,
    WebSocketStatus? webSocketStatus,
    int? driversNotified,
  }) {
    return BookingState(
      status: status ?? this.status,
      driverName: driverName ?? this.driverName,
      driverPhone: driverPhone ?? this.driverPhone,
      driverPhoto: driverPhoto ?? this.driverPhoto,
      vehicleNumber: vehicleNumber ?? this.vehicleNumber,
      otp: otp ?? this.otp,
      driverLat: driverLat ?? this.driverLat,
      driverLng: driverLng ?? this.driverLng,
      driverStartLat: driverStartLat ?? this.driverStartLat,
      driverStartLng: driverStartLng ?? this.driverStartLng,
      eta: eta ?? this.eta,
      vehicleName: vehicleName ?? this.vehicleName,
      vehicleModel: vehicleModel ?? this.vehicleModel,
      tripId: tripId ?? this.tripId,
      driverArrivalEta: driverArrivalEta ?? this.driverArrivalEta,
      tripDurationEta: tripDurationEta ?? this.tripDurationEta,
      price: price ?? this.price,
      webSocketStatus: webSocketStatus ?? this.webSocketStatus,
      driversNotified: driversNotified ?? this.driversNotified,
    );
  }
}

class BookingNotifier extends StateNotifier<BookingState> {
  final Ref _ref;
  VoidCallback? _storeListener;

  BookingNotifier(this._ref) : super(BookingState(status: RideBookingStatus.idle)) {
    final store = RideStateStore();
    _syncWithStore(store.value);
    _storeListener = () {
      if (mounted) {
        _syncWithStore(store.value);
      }
    };
    store.addListener(_storeListener!);

    checkActiveTrip();
  }

  void _syncWithStore(RideProjection? projection) {
    if (projection == null) {
      if (state.status != RideBookingStatus.idle && state.status != RideBookingStatus.searching) {
        state = BookingState(status: RideBookingStatus.idle);
      }
      return;
    }

    final newStatus = _mapBackendToBookingStatus(projection.backendState);
    state = state.copyWith(
      tripId: projection.tripId,
      status: newStatus,
      driverName: projection.driver?.name ?? state.driverName ?? "Captain",
      driverPhone: projection.driver?.phone ?? state.driverPhone,
      driverPhoto: projection.driver?.photo ?? state.driverPhoto,
      vehicleNumber: projection.vehicle?.plate ?? state.vehicleNumber,
      vehicleModel: projection.vehicle?.model ?? state.vehicleModel,
      otp: projection.otp ?? state.otp,
      driverLat: projection.driverLocation?.lat ?? projection.driver?.lat ?? state.driverLat,
      driverLng: projection.driverLocation?.lng ?? projection.driver?.lng ?? state.driverLng,
      eta: projection.eta ?? state.eta,
      price: projection.fare ?? state.price,
      webSocketStatus: projection.syncStatus == RideSyncStatus.syncError
          ? WebSocketStatus.connectionError
          : WebSocketStatus.connected,
    );
  }

  RideBookingStatus _mapBackendToBookingStatus(RideBackendState? state) {
    if (state == null) return RideBookingStatus.idle;
    switch (state) {
      case RideBackendState.requested:
      case RideBackendState.matching:
      case RideBackendState.offered:
        return RideBookingStatus.searching;
      case RideBackendState.assigned:
      case RideBackendState.arriving:
      case RideBackendState.driverArrived:
        return RideBookingStatus.driverArriving;
      case RideBackendState.tripStarted:
        return RideBookingStatus.inProgress;
      case RideBackendState.completed:
        return RideBookingStatus.completed;
      case RideBackendState.cancelled:
      case RideBackendState.failed:
        return RideBookingStatus.idle;
    }
  }

  Future<RideBookingStatus?> checkActiveTrip() async {
    try {
      await RideSyncManager().reconcileActiveTrip();
      if (!mounted) return null;
      final projection = RideStateStore().value;
      return _mapBackendToBookingStatus(projection?.backendState);
    } catch (e) {
      debugPrint("Error checking active trip: $e");
      return null;
    }
  }

  void startSearch({
    required String vehicleName,
    required String driverArrivalEta,
    required String tripDurationEta,
    required double price,
  }) {
    final location = _ref.read(locationProvider);
    final profile = _ref.read(userProfileProvider);
    final riderFixedOtp = profile.fixedOtp;

    String vehicleType = 'cab';
    if (vehicleName.contains('Bike')) {
      vehicleType = 'bike';
    } else if (vehicleName.contains('Auto')) {
      vehicleType = 'auto';
    }

    state = BookingState(
      status: RideBookingStatus.searching,
      vehicleName: vehicleName,
      driverArrivalEta: driverArrivalEta,
      tripDurationEta: tripDurationEta,
      price: price,
      otp: riderFixedOtp,
      webSocketStatus: WebSocketStatus.connecting,
    );

    // Request trip via RideSyncManager (incorporating CommandContext idempotency)
    RideSyncManager().requestRide(
      pickupLat: location.pickupLat ?? 26.8500,
      pickupLng: location.pickupLng ?? 80.9400,
      pickupAddress: location.pickupAddress,
      dropoffLat: location.destLat ?? 26.8600,
      dropoffLng: location.destLng ?? 80.9500,
      dropoffAddress: location.destinationAddress,
      vehicleType: vehicleType,
      fixedOtp: riderFixedOtp,
    ).catchError((e) {
      debugPrint("Failed to request trip via RideSyncManager: $e");
      return null;
    });
  }

  Future<bool> cancelTrip([String? reason]) async {
    try {
      reset();
      final success = await RideSyncManager().cancelActiveRide(reason: reason);
      return success;
    } catch (e) {
      debugPrint("Error cancelling trip: $e");
      reset();
      return false;
    }
  }

  void reset() {
    RideStateStore().clearProjection();
    state = BookingState(status: RideBookingStatus.idle);
  }

  void completeRide() {
    final tripId = state.tripId ?? "TRP-${DateTime.now().millisecondsSinceEpoch.toString().substring(7)}";
    final location = _ref.read(locationProvider);
    final newTrip = {
      "id": tripId,
      "date": "Today",
      "pickup": location.pickupAddress,
      "destination": location.destinationAddress,
      "vehicle": state.vehicleName ?? "Ride",
      "price": state.price ?? 120.0,
      "status": "Completed",
      "driver": state.driverName ?? "Captain",
      "driverRating": 5.0,
      "duration": state.tripDurationEta ?? "10 min",
    };
    _ref.read(tripHistoryProvider.notifier).addTrip(newTrip);

    final currentVersion = RideStateStore().value?.rideVersion ?? BigInt.zero;
    RideSyncManager().ingestLifecycleEvent(
      NormalizedRideEvent(
        tripId: tripId,
        type: 'ride_completed',
        backendState: RideBackendState.completed,
        rideVersion: currentVersion + BigInt.one,
        timestamp: DateTime.now(),
      ),
      source: 'TEST_COMPLETE',
    );
  }

  // Compatibility helpers for legacy test suite & UI triggers
  void retryConnection() {
    state = state.copyWith(webSocketStatus: WebSocketStatus.connecting);
    WsService().connect();
  }

  void matchDriver() {
    final tripId = state.tripId ?? "TRP-TEST";
    final currentVersion = RideStateStore().value?.rideVersion ?? BigInt.zero;
    RideSyncManager().ingestLifecycleEvent(
      NormalizedRideEvent(
        tripId: tripId,
        type: 'driver_matched',
        backendState: RideBackendState.assigned,
        rideVersion: currentVersion + BigInt.one,
        timestamp: DateTime.now(),
        driver: const DriverProjection(
          id: 'drv-1',
          name: 'Vikram Singh',
          phone: '+919876543210',
          photo: '',
        ),
      ),
      source: 'TEST_MATCH',
    );
  }

  void startRide() {
    final tripId = state.tripId ?? "TRP-TEST";
    final currentVersion = RideStateStore().value?.rideVersion ?? BigInt.zero;
    RideSyncManager().ingestLifecycleEvent(
      NormalizedRideEvent(
        tripId: tripId,
        type: 'ride_started',
        backendState: RideBackendState.tripStarted,
        rideVersion: currentVersion + BigInt.one,
        timestamp: DateTime.now(),
      ),
      source: 'TEST_START',
    );
  }

  @override
  void dispose() {
    if (_storeListener != null) {
      RideStateStore().removeListener(_storeListener!);
    }
    super.dispose();
  }
}

final bookingProvider = StateNotifierProvider<BookingNotifier, BookingState>((ref) {
  return BookingNotifier(ref);
});

// Trip History Notifier & Provider
class TripHistoryNotifier extends StateNotifier<List<Map<String, dynamic>>> {
  TripHistoryNotifier() : super([
    {
      "id": "TRP-8821",
      "date": "Today, 2:30 PM",
      "pickup": "Hazratganj, Lucknow",
      "destination": "Charbagh Railway Station",
      "vehicle": "Mr. Rideo Bike",
      "price": 85.0,
      "status": "Completed",
      "driver": "Vikram Singh",
      "driverRating": 4.9,
      "duration": "14 min",
      "distance": "5.2 km",
    },
    {
      "id": "TRP-8744",
      "date": "Yesterday, 6:15 PM",
      "pickup": "Phoenix Palassio Mall",
      "destination": "Indira Nagar, Lucknow",
      "vehicle": "Mr. Rideo Auto",
      "price": 140.0,
      "status": "Completed",
      "driver": "Ramesh Kumar",
      "driverRating": 4.8,
      "duration": "22 min",
      "distance": "8.7 km",
    },
    {
      "id": "TRP-8610",
      "date": "24 Jul, 11:00 AM",
      "pickup": "Lucknow Airport (LKO)",
      "destination": "Gomti Nagar Phase 2",
      "vehicle": "Mr. Rideo Cab",
      "price": 320.0,
      "status": "Completed",
      "driver": "Amit Verma",
      "driverRating": 5.0,
      "duration": "35 min",
      "distance": "18.1 km",
    },
    {
      "id": "TRP-8492",
      "date": "20 Jul, 9:45 AM",
      "pickup": "Alambagh Bus Terminal",
      "destination": "Hazratganj Metro Station",
      "vehicle": "Mr. Rideo Bike",
      "price": 65.0,
      "status": "Completed",
      "driver": "Suresh Yadav",
      "driverRating": 4.7,
      "duration": "11 min",
      "distance": "4.1 km",
    },
  ]) {
    fetchTripHistory();
  }

  Future<void> fetchTripHistory() async {
    try {
      final res = await ApiClient().get('/rides/history');
      if (res != null && res is List) {
        state = res.cast<Map<String, dynamic>>();
      }
    } catch (_) {}
  }

  void addTrip(Map<String, dynamic> trip) {
    state = [trip, ...state];
  }

  void updateTripRating(String tripId, int rating) {
    state = state.map((trip) {
      if (trip["id"] == tripId) {
        return {...trip, "userRating": rating};
      }
      return trip;
    }).toList();
  }
}

final tripHistoryProvider = StateNotifierProvider<TripHistoryNotifier, List<Map<String, dynamic>>>((ref) {
  return TripHistoryNotifier();
});

// Wallet Balance State
class WalletState {
  final double balance;
  final List<String> transactions;

  WalletState({
    required this.balance,
    required this.transactions,
  });
}

class WalletNotifier extends StateNotifier<WalletState> {
  WalletNotifier()
      : super(WalletState(
          balance: 345.50,
          transactions: [
            "Trip to Office - ₹120.00 deducted",
            "Added Money via UPI - ₹500.00 added",
          ],
        )) {
    fetchWallet();
  }

  Future<void> fetchWallet() async {
    try {
      final res = await ApiClient().get('/wallet');
      if (res != null && res is Map<String, dynamic>) {
        final bal = (res['balance'] as num?)?.toDouble() ?? 0.0;
        final txs = (res['transactions'] as List?)?.map((t) => t.toString()).toList() ?? [];
        state = WalletState(balance: bal, transactions: txs);
      }
    } catch (_) {}
  }

  Future<void> addMoney(double amount) async {
    state = WalletState(
      balance: state.balance + amount,
      transactions: [
        "Added Money via UPI - ₹${amount.toStringAsFixed(2)} added",
        ...state.transactions
      ],
    );
    try {
      await ApiClient().post('/wallet/add-money', {'amount': amount});
    } catch (_) {}
  }

  void deductMoney(double amount, String tripName) {
    state = WalletState(
      balance: state.balance - amount,
      transactions: [
        "Trip to $tripName - ₹${amount.toStringAsFixed(2)} deducted",
        ...state.transactions
      ],
    );
  }
}

final walletProvider = StateNotifierProvider<WalletNotifier, WalletState>((ref) {
  return WalletNotifier();
});

// SOS Contacts state models & providers
class SosContact {
  final String id;
  final String name;
  final String phone;

  SosContact({required this.id, required this.name, required this.phone});

  factory SosContact.fromJson(Map<String, dynamic> json) {
    return SosContact(
      id: json['id']?.toString() ?? '',
      name: json['name'] ?? '',
      phone: json['phone'] ?? json['phoneNumber'] ?? '',
    );
  }
}

class SosContactsNotifier extends StateNotifier<List<SosContact>> {
  SosContactsNotifier() : super([
    SosContact(id: "1", name: "Papa (Primary)", phone: "+91 98765 11111"),
    SosContact(id: "2", name: "Mom", phone: "+91 98765 22222"),
  ]) {
    fetchContacts();
  }

  Future<void> fetchContacts() async {
    try {
      final res = await ApiClient().get('/sos/contacts');
      if (res != null && res is List) {
        state = res.map((c) => SosContact.fromJson(c)).toList();
      }
    } catch (_) {}
  }

  Future<void> addContact(String name, String phone) async {
    final tempContact = SosContact(id: DateTime.now().toString(), name: name, phone: phone);
    state = [...state, tempContact];

    try {
      await ApiClient().post('/sos/contact', {
        'name': name,
        'phone': phone,
      });
    } catch (_) {}
  }

  Future<void> removeContact(String id) async {
    state = state.where((c) => c.id != id).toList();
    try {
      await ApiClient().delete('/sos/contact/$id');
    } catch (_) {}
  }
}

final sosContactsProvider = StateNotifierProvider<SosContactsNotifier, List<SosContact>>((ref) {
  return SosContactsNotifier();
});

// Payment Methods state models & providers
class PaymentMethod {
  final String id;
  final String type; // 'card' or 'upi'
  final String label; // e.g. "Visa **** 4242"
  final bool isDefault;

  PaymentMethod({required this.id, required this.type, required this.label, this.isDefault = false});

  PaymentMethod copyWith({String? id, String? type, String? label, bool? isDefault}) {
    return PaymentMethod(
      id: id ?? this.id,
      type: type ?? this.type,
      label: label ?? this.label,
      isDefault: isDefault ?? this.isDefault,
    );
  }

  factory PaymentMethod.fromJson(Map<String, dynamic> json) {
    return PaymentMethod(
      id: json['id']?.toString() ?? '',
      type: json['type'] ?? 'card',
      label: json['label'] ?? json['cardNumber'] ?? 'Saved Method',
      isDefault: json['isDefault'] ?? false,
    );
  }
}

class PaymentMethodsNotifier extends StateNotifier<List<PaymentMethod>> {
  PaymentMethodsNotifier() : super([
    PaymentMethod(id: "1", type: "upi", label: "Google Pay (anubhav@okaxis)", isDefault: true),
    PaymentMethod(id: "2", type: "card", label: "HDFC Bank Card •••• 4242"),
  ]) {
    fetchPaymentMethods();
  }

  Future<void> fetchPaymentMethods() async {
    try {
      final res = await ApiClient().get('/wallet/payment-methods');
      if (res != null && res is List) {
        state = res.map((p) => PaymentMethod.fromJson(p)).toList();
      }
    } catch (_) {}
  }

  Future<void> addCard(String lastFour) async {
    state = [
      ...state.map((e) => e.copyWith(isDefault: false)),
      PaymentMethod(id: DateTime.now().toString(), type: "card", label: "Card •••• $lastFour", isDefault: true),
    ];
    try {
      await ApiClient().post('/wallet/payment-methods', {
        'type': 'card',
        'lastFour': lastFour,
      });
    } catch (_) {}
  }

  Future<void> addUpi(String upiId) async {
    state = [
      ...state.map((e) => e.copyWith(isDefault: false)),
      PaymentMethod(id: DateTime.now().toString(), type: "upi", label: upiId, isDefault: true),
    ];
    try {
      await ApiClient().post('/wallet/payment-methods', {
        'type': 'upi',
        'upiId': upiId,
      });
    } catch (_) {}
  }

  void setDefault(String id) {
    state = state.map((item) {
      return item.copyWith(isDefault: item.id == id);
    }).toList();
  }

  Future<void> deleteMethod(String id) async {
    final wasDefault = state.firstWhere((element) => element.id == id, orElse: () => state.first).isDefault;
    state = state.where((m) => m.id != id).toList();
    if (wasDefault && state.isNotEmpty) {
      state = [
        state.first.copyWith(isDefault: true),
        ...state.sublist(1),
      ];
    }
    try {
      await ApiClient().delete('/wallet/payment-methods/$id');
    } catch (_) {}
  }

  Future<void> removeMethod(String id) => deleteMethod(id);
}

final paymentMethodsProvider = StateNotifierProvider<PaymentMethodsNotifier, List<PaymentMethod>>((ref) {
  return PaymentMethodsNotifier();
});

// Support Tickets Notifier & Provider
class SupportTicket {
  final String id;
  final String category;
  final String message;
  final String date;
  final String status;

  SupportTicket({
    required this.id,
    required this.category,
    required this.message,
    required this.date,
    required this.status,
  });
}

class SupportTicketsNotifier extends StateNotifier<List<SupportTicket>> {
  SupportTicketsNotifier() : super([
    SupportTicket(
      id: "TCK-8821",
      category: "Refund Issue",
      message: "Charged twice for Ride #TRP-9812",
      date: "Yesterday, 4:20 PM",
      status: "In Review",
    ),
  ]) {
    fetchTickets();
  }

  Future<void> fetchTickets() async {
    try {
      final res = await ApiClient().get('/support/tickets');
      if (res != null && res is List) {
        state = res.map((t) => SupportTicket(
          id: t['id']?.toString() ?? 'TCK-${Random().nextInt(9000) + 1000}',
          category: t['category'] ?? 'General',
          message: t['message'] ?? '',
          date: t['date'] ?? 'Recently',
          status: t['status'] ?? 'Pending',
        )).toList();
      }
    } catch (_) {}
  }

  Future<void> raiseTicket(String category, String message) async {
    final newTicket = SupportTicket(
      id: 'TCK-${Random().nextInt(9000) + 1000}',
      category: category,
      message: message,
      date: 'Just now',
      status: 'Pending',
    );
    state = [newTicket, ...state];

    try {
      await ApiClient().post('/support/ticket', {
        'category': category,
        'message': message,
      });
    } catch (_) {}
  }
}

final supportTicketsProvider = StateNotifierProvider<SupportTicketsNotifier, List<SupportTicket>>((ref) {
  return SupportTicketsNotifier();
});

// Promo Validation Function
Future<Map<String, dynamic>?> validatePromoCode(String code) async {
  try {
    final res = await ApiClient().post('/promo/validate', {'code': code});
    if (res != null && res is Map<String, dynamic>) {
      return res;
    }
  } catch (_) {}
  return null;
}

class CurrentLocationNotifier extends StateNotifier<AsyncValue<Position>> {
  CurrentLocationNotifier() : super(const AsyncValue.loading()) {
    _init();
  }

  /// Call this after the user grants location permission to re-fetch the position.
  void refresh() => _init();


  void _init() async {
    try {
      bool serviceEnabled = await Geolocator.isLocationServiceEnabled();
      if (!mounted) return;
      if (!serviceEnabled) {
        state = AsyncValue.error('Location services are disabled.', StackTrace.current);
        return;
      }

      LocationPermission permission = await Geolocator.checkPermission();
      if (!mounted) return;
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
        if (!mounted) return;
        if (permission == LocationPermission.denied) {
          state = AsyncValue.error('Location permissions are denied', StackTrace.current);
          return;
        }
      }

      if (permission == LocationPermission.deniedForever) {
        if (!mounted) return;
        state = AsyncValue.error('Location permissions are permanently denied.', StackTrace.current);
        return;
      }

      // Check last known location first for immediate response
      final lastKnown = await Geolocator.getLastKnownPosition();
      if (!mounted) return;
      if (lastKnown != null) {
        state = AsyncValue.data(lastKnown);
      }

      // Get current position with a timeout
      final position = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: Duration(seconds: 5),
        ),
      ).catchError((e) async {
        debugPrint("Error or timeout getting high accuracy position: $e. Retrying with low accuracy.");
        return await Geolocator.getCurrentPosition(
          locationSettings: const LocationSettings(
            accuracy: LocationAccuracy.low,
            timeLimit: Duration(seconds: 5),
          ),
        );
      });

      if (!mounted) return;
      state = AsyncValue.data(position);

      Geolocator.getPositionStream(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          distanceFilter: 10,
        ),
      ).listen((position) {
        if (!mounted) return;
        state = AsyncValue.data(position);
      });
    } catch (e, stack) {
      if (!mounted) return;
      state = AsyncValue.error(e, stack);
    }
  }
}

final currentLocationProvider = StateNotifierProvider<CurrentLocationNotifier, AsyncValue<Position>>((ref) {
  return CurrentLocationNotifier();
});

class NearbyDriver {
  final String id;
  final String name;
  final double lat;
  final double lng;
  final String vehicleType;
  final double heading;

  NearbyDriver({
    required this.id,
    required this.name,
    required this.lat,
    required this.lng,
    required this.vehicleType,
    required this.heading,
  });
}

class NearbyDriversNotifier extends StateNotifier<List<NearbyDriver>> {
  final Ref _ref;
  StreamSubscription<Map<String, dynamic>>? _wsSub;
  double? _lastLat;
  double? _lastLng;

  NearbyDriversNotifier(this._ref) : super([]) {
    _ref.listen(currentLocationProvider, (prev, next) {
      final position = next.whenOrNull(data: (pos) => pos);
      if (position != null) {
        _lastLat = position.latitude;
        _lastLng = position.longitude;
        _sendSubscription();
      }
    });

    // Subscribe to WsService event stream (single managed transport)
    _wsSub = WsService().eventStream.listen((data) {
      try {
        if (data['type'] == 'nearby_drivers') {
          final List<dynamic> driversList = data['drivers'] ?? [];
          state = driversList.map((d) => NearbyDriver(
            id: d['id'] ?? '',
            name: d['name'] ?? '',
            lat: (d['lat'] as num).toDouble(),
            lng: (d['lng'] as num).toDouble(),
            vehicleType: d['vehicleType'] ?? 'bike',
            heading: (d['heading'] as num? ?? 0.0).toDouble(),
          )).toList();
        }
      } catch (e) {
        debugPrint("NearbyDrivers parsing error: $e");
      }
    });

    WsService().connect();
    _sendSubscription();
  }

  void _sendSubscription() {
    final lat = _lastLat ?? 26.8467;
    final lng = _lastLng ?? 80.9462;
    WsService().send({
      'type': 'subscribe_nearby',
      'latitude': lat,
      'longitude': lng,
    });
  }

  @override
  void dispose() {
    _wsSub?.cancel();
    super.dispose();
  }
}

final nearbyDriversProvider = StateNotifierProvider<NearbyDriversNotifier, List<NearbyDriver>>((ref) {
  return NearbyDriversNotifier(ref);
});

List<String> _getWebSocketUrls(String pathAndQuery) {
  final baseApi = ApiClient().baseUrl;
  final urls = <String>[];

  try {
    final uri = Uri.parse(baseApi);
    if (uri.host.isNotEmpty) {
      final scheme = uri.scheme == 'https' ? 'wss' : 'ws';
      final portStr = uri.hasPort ? ':${uri.port}' : '';
      urls.add('$scheme://${uri.host}$portStr$pathAndQuery');
    }
  } catch (_) {}

  urls.add('wss://222.167.207.239.nip.io$pathAndQuery');

  final fallbackHosts = [
    if (!kIsWeb && Platform.isAndroid) '10.0.2.2',
    'localhost',
    '127.0.0.1',
  ];

  for (final host in fallbackHosts) {
    urls.add('ws://$host:8080$pathAndQuery');
  }

  return urls;
}


