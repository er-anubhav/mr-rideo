import 'dart:async';
import 'dart:convert';
import 'dart:math';
import 'package:shared/shared.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'dart:io';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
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
  Timer? _driverSimTimer;
  Timer? _pollTimer;
  int _simStep = 0;
  WebSocket? _webSocket;

  BookingNotifier(this._ref) : super(BookingState(status: RideBookingStatus.idle)) {
    checkActiveTrip();
  }

  Future<RideBookingStatus?> checkActiveTrip() async {
    try {
      final response = await ApiClient().get('/user/active-trip');
      if (response == null || !mounted) return null;
      final trip = response['trip'] as Map<String, dynamic>?;
      if (trip == null) return null;

      final dbStatus = trip['status'] as String?;
      final tripId = trip['id'] as String?;
      if (tripId == null || dbStatus == null) return null;

      RideBookingStatus bookingStatus;
      if (dbStatus == 'REQUESTED') {
        bookingStatus = RideBookingStatus.searching;
      } else if (dbStatus == 'ASSIGNED' || dbStatus == 'ARRIVED') {
        bookingStatus = RideBookingStatus.driverArriving;
      } else if (dbStatus == 'IN_PROGRESS') {
        bookingStatus = RideBookingStatus.inProgress;
      } else {
        return null;
      }

      final dLat = _toDouble(trip['driverLat']);
      final dLng = _toDouble(trip['driverLng']);
      final pLat = _toDouble(trip['pickupLat']);
      final pLng = _toDouble(trip['pickupLng']);
      final destLat = _toDouble(trip['dropoffLat']);
      final destLng = _toDouble(trip['dropoffLng']);

      if (pLat != null && pLng != null) {
        _ref.read(locationProvider.notifier).setPickup(
              trip['pickupAddress']?.toString() ?? "Pickup Location",
              pLat,
              pLng,
            );
      }
      if (destLat != null && destLng != null) {
        _ref.read(locationProvider.notifier).setDestination(
              trip['dropoffAddress']?.toString() ?? "Destination",
              destLat,
              destLng,
            );
      }

      String calculatedEta = "5 mins";
      if (dLat != null && dLng != null && pLat != null && pLng != null && bookingStatus == RideBookingStatus.driverArriving) {
        calculatedEta = _calculateRealEta(dLat, dLng, pLat, pLng);
      } else if (dbStatus == 'IN_PROGRESS') {
        final currentLat = dLat ?? pLat;
        final currentLng = dLng ?? pLng;
        if (currentLat != null && currentLng != null && destLat != null && destLng != null) {
          calculatedEta = _calculateRealEta(currentLat, currentLng, destLat, destLng);
        } else {
          calculatedEta = "12 mins";
        }
      }

      state = BookingState(
        status: bookingStatus,
        tripId: tripId,
        driverName: trip['driverName']?.toString() ?? "Captain",
        driverPhone: trip['driverPhone']?.toString() ?? "",
        driverPhoto: trip['driverPhoto']?.toString() ?? "",
        vehicleNumber: trip['vehicleNumber']?.toString() ?? "",
        vehicleModel: trip['vehicleModel']?.toString() ?? "",
        otp: trip['riderOtp']?.toString() ?? "",
        driverLat: dLat,
        driverLng: dLng,
        eta: dbStatus == 'ARRIVED' ? 'Arrived' : calculatedEta,
        price: _toDouble(trip['estimatedFare']) ?? _toDouble(trip['price']),
        webSocketStatus: WebSocketStatus.connecting,
      );

      debugPrint("✅ Restored active ride on app restart: $tripId status: $dbStatus");

      _connectWebSocket();
      _startPolling();

      return bookingStatus;
    } catch (e) {
      debugPrint("Error checking active trip: $e");
      return null;
    }
  }

  void _cancelSimTimer() {
    _driverSimTimer?.cancel();
    _driverSimTimer = null;
    _simStep = 0;
  }

  void _stopPolling() {
    _pollTimer?.cancel();
    _pollTimer = null;
  }

  void _startPolling() {
    _stopPolling();
    _pollTimer = Timer.periodic(const Duration(seconds: 3), (_) => _pollTripStatus());
  }

  Future<void> _pollTripStatus() async {
    final tripId = state.tripId;
    if (tripId == null || !mounted) return;

    // Only poll while actively waiting for driver or during trip
    final activeStatuses = {
      RideBookingStatus.searching,
      RideBookingStatus.driverArriving,
      RideBookingStatus.inProgress,
    };
    if (!activeStatuses.contains(state.status)) {
      _stopPolling();
      return;
    }

    try {
      final response = await ApiClient().get('/trips/$tripId');
      if (response == null || !mounted) return;
      final trip = response['trip'] as Map<String, dynamic>?;
      if (trip == null) return;

      final dbStatus = trip['status'] as String?;
      switch (dbStatus) {
        case 'ASSIGNED':
          final dLat = _toDouble(trip['driverLat']) ?? state.driverLat;
          final dLng = _toDouble(trip['driverLng']) ?? state.driverLng;
          String currentEta = state.eta ?? '3 mins';
          final location = _ref.read(locationProvider);
          if (dLat != null && dLng != null && location.pickupLat != null && location.pickupLng != null) {
            currentEta = _calculateRealEta(dLat, dLng, location.pickupLat!, location.pickupLng!);
          }
          state = state.copyWith(
            status: RideBookingStatus.driverArriving,
            driverName: trip['driverName']?.toString() ?? state.driverName,
            otp: trip['riderOtp']?.toString() ?? state.otp,
            driverLat: dLat,
            driverLng: dLng,
            eta: currentEta,
          );
          break;
        case 'ARRIVED':
          if (state.status == RideBookingStatus.driverArriving) {
            state = state.copyWith(eta: 'Arrived');
          }
          break;
        case 'IN_PROGRESS':
          state = state.copyWith(
            status: RideBookingStatus.inProgress,
            eta: state.eta == 'Arrived' ? (state.tripDurationEta ?? '12 mins') : state.eta,
          );
          break;
        case 'COMPLETED':
          _stopPolling();
          completeRide();
          break;
        case 'CANCELLED':
          _stopPolling();
          reset();
          break;
      }
    } catch (e) {
      debugPrint('Trip status poll failed: $e');
    }
  }

  void startSearch({
    required String vehicleName,
    required String driverArrivalEta,
    required String tripDurationEta,
    required double price,
  }) {
    _cancelSimTimer();
    _closeWebSocket();
    final profile = _ref.read(userProfileProvider);
    final riderFixedOtp = profile.fixedOtp;

    state = BookingState(
      status: RideBookingStatus.searching,
      vehicleName: vehicleName,
      driverArrivalEta: driverArrivalEta,
      tripDurationEta: tripDurationEta,
      price: price,
      otp: riderFixedOtp,
      webSocketStatus: WebSocketStatus.connecting,
    );
    
    // Request trip on backend
    _requestTripOnBackend(vehicleName, price, riderFixedOtp);
    
    // Attempt WebSocket connection
    _connectWebSocket(riderFixedOtp);

    // Start polling fallback for reliable status sync
    _startPolling();
  }

  Future<void> _requestTripOnBackend(String vehicleName, double price, String fixedOtp) async {
    final location = _ref.read(locationProvider);
    String vehicleType = 'cab';
    if (vehicleName.contains('Bike')) {
      vehicleType = 'bike';
    } else if (vehicleName.contains('Auto')) {
      vehicleType = 'auto';
    }

    try {
      final response = await ApiClient().post('/trips/request', {
        'pickupLat': location.pickupLat ?? 26.8500,
        'pickupLng': location.pickupLng ?? 80.9400,
        'pickupAddress': location.pickupAddress,
        'dropoffLat': location.destLat ?? 26.8600,
        'dropoffLng': location.destLng ?? 80.9500,
        'dropoffAddress': location.destinationAddress,
        'vehicleType': vehicleType,
        'fixedOtp': fixedOtp,
      });
      if (response != null && response['trip'] != null) {
        final trip = response['trip'];
        final tripId = trip['id'] as String?;
        debugPrint("Trip created on backend: $tripId with fixed OTP: $fixedOtp");
        if (tripId != null && mounted) {
          if (state.status == RideBookingStatus.idle) {
            ApiClient().post('/trips/$tripId/cancel', {
              'reason': 'Rider cancelled request during creation',
            }).catchError((_) {});
            return;
          }
          state = state.copyWith(tripId: tripId);
        }
      }
    } catch (e) {
      debugPrint("Failed to request trip on backend: $e");
      // Continue anyway — WebSocket will still attempt matching
    }
  }

  Future<void> _connectWebSocket([String? fixedOtp]) async {
    final token = await ApiClient().getToken();
    final headers = token != null ? {'Authorization': 'Bearer $token'} : null;
    final query = token != null ? '/ride-tracking?token=$token' : '/ride-tracking';
    final urls = _getWebSocketUrls(query);

    for (final wsUrl in urls) {
      try {
        debugPrint("Attempting Booking connection to $wsUrl");
        _webSocket = await WebSocket.connect(wsUrl, headers: headers).timeout(const Duration(seconds: 8));
        debugPrint("✅ Booking WebSocket connected successfully to $wsUrl");
        
        if (!mounted) return;
        state = state.copyWith(webSocketStatus: WebSocketStatus.connected);

        final location = _ref.read(locationProvider);
        final initialMsg = jsonEncode({
          'type': 'request_ride',
          'vehicleName': state.vehicleName,
          'pickupLat': location.pickupLat,
          'pickupLng': location.pickupLng,
          'pickupAddress': location.pickupAddress,
          'destLat': location.destLat,
          'destLng': location.destLng,
          'dropoffAddress': location.destinationAddress,
          'price': state.price,
          'fixedOtp': fixedOtp ?? state.otp,
        });
        _webSocket!.add(initialMsg);

        _webSocket!.listen(
          (message) {
            if (!mounted) return;
            try {
              final data = jsonDecode(message as String);
              _handleWebSocketMessage(data);
            } catch (e) {
              debugPrint("Error parsing WebSocket message: $e");
            }
          },
          onError: (error) {
            if (!mounted) return;
            debugPrint("WebSocket error: $error");
            _handleWebSocketDisconnect();
          },
          onDone: () {
            if (!mounted) return;
            debugPrint("WebSocket connection closed");
            _handleWebSocketDisconnect();
          },
        );
        return; // Connection succeeded, exit loop
      } catch (e) {
        debugPrint("Booking connection to $wsUrl failed: $e");
      }
    }

    // If all fail:
    _handleWebSocketDisconnect();
  }

  // Safe converter: backend sends Prisma Decimal fields as strings OR numbers.
  double? _toDouble(dynamic v) {
    if (v == null) return null;
    if (v is num) return v.toDouble();
    if (v is String) return double.tryParse(v);
    return null;
  }

  String _calculateRealEta(double dLat, double dLng, double pLat, double pLng) {
    const earthRadiusKm = 6371.0;
    final dLatRad = (pLat - dLat) * (pi / 180.0);
    final dLngRad = (pLng - dLng) * (pi / 180.0);

    final a = sin(dLatRad / 2) * sin(dLatRad / 2) +
        cos(dLat * (pi / 180.0)) *
            cos(pLat * (pi / 180.0)) *
            sin(dLngRad / 2) *
            sin(dLngRad / 2);
    final c = 2 * atan2(sqrt(a), sqrt(1 - a));
    final distanceKm = earthRadiusKm * c;

    if (distanceKm <= 0.05) { // 50 meters
      return "Arrived";
    }

    final timeMinutes = max(1, (distanceKm / 25.0 * 60).round());
    if (timeMinutes == 1) {
      return "1 min";
    }
    return "$timeMinutes mins";
  }

  void _handleWebSocketMessage(Map<String, dynamic> data) {
    if (!mounted) return;
    final type = data['type'] as String?;
    if (type == null) return;

    switch (type) {
      case 'driver_matched':
        final driverName = data['driverName']?.toString() ?? "Your Driver";
        final driverPhone = data['driverPhone']?.toString() ?? data['phone']?.toString() ?? "+919876543210";
        final vehicleNumber = data['vehicleNumber']?.toString() ?? "";
        final vehicleModel = data['vehicleModel']?.toString() ?? "";
        final otp = data['otp']?.toString() ?? "";
        final driverPhoto = data['driverPhoto']?.toString() ?? data['photo']?.toString() ?? data['avatarUrl']?.toString();
        final dLat = _toDouble(data['driverLat']);
        final dLng = _toDouble(data['driverLng']);
        final startLat = _toDouble(data['driverStartLat']);
        final startLng = _toDouble(data['driverStartLng']);

        String eta = data['eta']?.toString() ?? "3 mins";
        final location = _ref.read(locationProvider);
        if (dLat != null && dLng != null && location.pickupLat != null && location.pickupLng != null) {
          eta = _calculateRealEta(dLat, dLng, location.pickupLat!, location.pickupLng!);
        }

        state = state.copyWith(
          status: RideBookingStatus.driverArriving,
          driverName: driverName,
          driverPhone: driverPhone,
          driverPhoto: driverPhoto,
          vehicleNumber: vehicleNumber,
          vehicleModel: vehicleModel,
          otp: otp,
          eta: eta,
          driverLat: dLat,
          driverLng: dLng,
          driverStartLat: startLat,
          driverStartLng: startLng,
        );
        break;

      case 'location_update':
        final dLat = (data['lat'] as num?)?.toDouble();
        final dLng = (data['lng'] as num?)?.toDouble();
        var eta = data['eta'] as String?;
        if (dLat != null && dLng != null) {
          final location = _ref.read(locationProvider);
          if (location.pickupLat != null && location.pickupLng != null && state.status == RideBookingStatus.driverArriving) {
            eta = _calculateRealEta(dLat, dLng, location.pickupLat!, location.pickupLng!);
          }
          state = state.copyWith(
            driverLat: dLat,
            driverLng: dLng,
            eta: eta ?? state.eta,
          );
        }
        break;

      case 'ride_started':
        state = state.copyWith(
          status: RideBookingStatus.inProgress,
          eta: state.tripDurationEta ?? "12 mins",
        );
        break;

      case 'driver_arrived':
        // Driver is at pickup — keep driverArriving status, UI can show "Driver is here"
        state = state.copyWith(
          status: RideBookingStatus.driverArriving,
          eta: "Arrived",
        );
        break;

      case 'ride_completed':
        completeRide();
        break;
      
      case 'drivers_notified':
        final count = (data['count'] as num?)?.toInt() ?? 0;
        state = state.copyWith(driversNotified: count);
        break;

      case 'error':
        state = state.copyWith(webSocketStatus: WebSocketStatus.connectionError);
        break;
    }
  }

  void _handleWebSocketDisconnect() {
    _closeWebSocket();
    if (!mounted) return;
    state = state.copyWith(webSocketStatus: WebSocketStatus.connectionError);
  }

  void _closeWebSocket() {
    _webSocket?.close();
    _webSocket = null;
  }

  void retryConnection() {
    _closeWebSocket();
    _cancelSimTimer();
    state = state.copyWith(webSocketStatus: WebSocketStatus.connecting);
    _connectWebSocket();
  }

  Future<void> matchDriver() async {
    final vName = state.vehicleName ?? "Mr. Rideo Bike";
    String vNum = "UP 32 BK 1234";
    String eta = state.driverArrivalEta ?? "3 mins";
    String vModel = "Bajaj Pulsar 150";

    if (vName.contains("Bike")) {
      vNum = "UP 32 BK 1234";
      vModel = "Bajaj Pulsar 150";
    } else if (vName.contains("Auto")) {
      vNum = "UP 32 AT 5678";
      vModel = "Bajaj RE E-Auto";
    } else if (vName.contains("Cab XL") || vName.contains("7-Seater")) {
      vNum = "UP 32 XL 7777";
      vModel = "Maruti Ertiga (7-Seater)";
    } else { // Cab normal
      vNum = "UP 32 CB 4321";
      vModel = "Suzuki Swift Dzire";
    }

    // Start driver far from pickup and animate toward it
    final location = _ref.read(locationProvider);
    final pickupLat = location.pickupLat ?? 26.8500;
    final pickupLng = location.pickupLng ?? 80.9400;
    // Driver starts ~0.008 degrees (~900m) offset from pickup
    final driverStartLat = pickupLat + 0.008;
    final driverStartLng = pickupLng - 0.005;

    final profile = _ref.read(userProfileProvider);
    state = state.copyWith(
      status: RideBookingStatus.driverArriving,
      driverName: "Vikram Singh",
      vehicleNumber: vNum,
      otp: profile.fixedOtp,
      eta: eta,
      driverLat: driverStartLat,
      driverLng: driverStartLng,
      driverStartLat: driverStartLat,
      driverStartLng: driverStartLng,
      vehicleName: vName,
      vehicleModel: vModel,
    );
  }

  List<List<double>> _decodePolyline(String encoded) {
    List<List<double>> points = [];
    int index = 0, len = encoded.length;
    int lat = 0, lng = 0;

    while (index < len) {
      int b, shift = 0, result = 0;
      do {
        b = encoded.codeUnitAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      int dlat = ((result & 1) != 0 ? ~(result >> 1) : (result >> 1));
      lat += dlat;

      shift = 0;
      result = 0;
      do {
        b = encoded.codeUnitAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      int dlng = ((result & 1) != 0 ? ~(result >> 1) : (result >> 1));
      lng += dlng;

      points.add([lat / 1E5, lng / 1E5]);
    }
    return points;
  }

  void startRide() {
    _cancelSimTimer();
    final location = _ref.read(locationProvider);
    final pickupLat = location.pickupLat;
    final pickupLng = location.pickupLng;

    state = state.copyWith(
      status: RideBookingStatus.inProgress,
      eta: state.tripDurationEta ?? "12 mins",
      driverLat: pickupLat,
      driverLng: pickupLng,
    );
  }

  void completeRide() {
    _stopPolling();
    _closeWebSocket();
    final location = _ref.read(locationProvider);
    final metrics = _ref.read(routeMetricsProvider).value;

    final double distanceKm = (metrics?.distanceMeters ?? 5000.0) / 1000.0;
    
    // Choose appropriate vehicle icon
    IconData vehicleIcon = LucideIcons.car;
    if (state.vehicleName?.contains("Bike") == true) {
      vehicleIcon = LucideIcons.bike;
    } else if (state.vehicleName?.contains("Auto") == true) {
      vehicleIcon = LucideIcons.car;
    }

    final now = DateTime.now();
    final hour = now.hour > 12 ? now.hour - 12 : (now.hour == 0 ? 12 : now.hour);
    final amPm = now.hour >= 12 ? "PM" : "AM";
    final minuteStr = now.minute.toString().padLeft(2, '0');
    final timeStr = "$hour:$minuteStr $amPm";
    final dateStr = "Today, $timeStr";

    final newTrip = {
      "id": "TRP-${now.millisecondsSinceEpoch.toString().substring(7)}",
      "date": dateStr,
      "pickup": location.pickupAddress,
      "destination": location.destinationAddress,
      "vehicle": state.vehicleName ?? "Ride",
      "vehicleIcon": vehicleIcon,
      "price": state.price ?? 120.0,
      "status": "Completed",
      "driver": state.driverName ?? "Vikram Singh",
      "driverRating": 4.8,
      "duration": state.tripDurationEta ?? "10 min",
      "distance": "${distanceKm.toStringAsFixed(1)} km",
      "promo": null,
      "promoDiscount": 0.00,
    };

    _ref.read(tripHistoryProvider.notifier).addTrip(newTrip);

    state = state.copyWith(
      status: RideBookingStatus.completed,
      eta: "0 mins",
    );
  }

  Future<void> cancelTrip() async {
    final currentTripId = state.tripId;
    final ws = _webSocket;
    final wsConnected = state.webSocketStatus == WebSocketStatus.connected;

    // Immediately stop timers, disconnect sockets, and set status to idle
    reset();

    // Send cancellation message over websocket if connected
    if (ws != null && wsConnected) {
      try {
        ws.add(jsonEncode({
          'type': 'cancel_ride',
          'tripId': currentTripId,
        }));
      } catch (_) {}
    }

    // Perform REST API cancel request in background
    if (currentTripId != null) {
      try {
        await ApiClient().post('/trips/$currentTripId/cancel', {
          'reason': 'Rider cancelled request',
        });
      } catch (e) {
        debugPrint("Error cancelling trip on REST API: $e");
      }
    }
  }

  void reset() {
    _stopPolling();
    _closeWebSocket();
    _cancelSimTimer();
    state = BookingState(status: RideBookingStatus.idle);
  }

  @override
  void dispose() {
    _stopPolling();
    _closeWebSocket();
    _cancelSimTimer();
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
  WebSocket? _webSocket;
  Timer? _reconnectTimer;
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
    _connect();
  }

  void _connect() async {
    final token = await ApiClient().getToken();
    final profile = _ref.read(userProfileProvider);
    final rawRiderId = profile.phone.isNotEmpty ? profile.phone : 'rider-123';
    final riderId = Uri.encodeComponent(rawRiderId);
    final headers = token != null ? {'Authorization': 'Bearer $token'} : null;
    final encodedToken = token != null ? Uri.encodeComponent(token) : null;
    final queryPath = encodedToken != null
        ? '/ride-tracking?riderId=$riderId&token=$encodedToken'
        : '/ride-tracking?riderId=$riderId';
    final urls = _getWebSocketUrls(queryPath);

    for (final wsUrl in urls) {
      try {
        debugPrint("Attempting NearbyDrivers connection to $wsUrl");
        _webSocket = await WebSocket.connect(wsUrl, headers: headers).timeout(const Duration(seconds: 8));
        debugPrint("✅ NearbyDrivers WebSocket connected successfully to $wsUrl");
        
        _webSocket!.listen(
          (message) {
            try {
              final data = jsonDecode(message as String);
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
          },
          onError: (err) => _handleDisconnect(),
          onDone: () => _handleDisconnect(),
        );

        final position = _ref.read(currentLocationProvider).whenOrNull(data: (pos) => pos);
        if (position != null) {
          _lastLat = position.latitude;
          _lastLng = position.longitude;
        }
        
        _sendSubscription();
        return; // Connection succeeded, exit loop
      } catch (e) {
        debugPrint("NearbyDrivers connection to $wsUrl failed: $e");
      }
    }

    // If all fail:
    _handleDisconnect();
  }

  void _sendSubscription() {
    final lat = _lastLat ?? 26.8467;
    final lng = _lastLng ?? 80.9462;
    if (_webSocket != null && _webSocket!.readyState == WebSocket.open) {
      _webSocket!.add(jsonEncode({
        'type': 'subscribe_nearby',
        'latitude': lat,
        'longitude': lng,
      }));
    }
  }

  void _handleDisconnect() {
    _webSocket = null;
    _reconnectTimer?.cancel();
    _reconnectTimer = Timer(const Duration(seconds: 5), () {
      _connect();
    });
  }

  @override
  void dispose() {
    _webSocket?.close();
    _reconnectTimer?.cancel();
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


