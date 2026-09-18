import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:web_socket_channel/web_socket_channel.dart';
import 'api_client.dart';
import '../sync/ride_sync_manager.dart';
import '../sync/driver_sync_manager.dart';

class WsService {
  static final WsService _instance = WsService._internal();
  factory WsService() => _instance;
  WsService._internal();

  WebSocketChannel? _channel;
  StreamController<Map<String, dynamic>>? _eventController;
  Timer? _pingTimer;
  Timer? _reconnectTimer;
  int _reconnectAttempts = 0;
  bool _isConnected = false;

  bool get isConnected => _isConnected;
  Stream<Map<String, dynamic>> get eventStream {
    _eventController ??= StreamController<Map<String, dynamic>>.broadcast();
    return _eventController!.stream;
  }

  String get wsUrl {
    const envWsUrl = String.fromEnvironment('WS_URL');
    if (envWsUrl.isNotEmpty) {
      return envWsUrl;
    }
    final baseApi = ApiClient().baseUrl;
    try {
      final uri = Uri.parse(baseApi);
      if (uri.host.isNotEmpty) {
        final scheme = uri.scheme == 'https' ? 'wss' : 'ws';
        final portStr = (uri.hasPort && uri.port != 0 && uri.port != 80 && uri.port != 443) ? ':${uri.port}' : '';
        return '$scheme://${uri.host}$portStr/ws';
      }
    } catch (_) {}
    return 'wss://222.167.207.239.nip.io/ws';
  }

  Future<void> connect() async {
    if (_isConnected) return;

    final prefs = await SharedPreferences.getInstance();
    final token = prefs.getString('jwt_token');
    final role = prefs.getString('user_role');

    try {
      final uri = Uri.parse('$wsUrl${token != null ? '?token=$token' : ''}');
      try {
        _channel = WebSocketChannel.connect(uri);
      } catch (e) {
        debugPrint('[WsService] WS Channel connect error: $e');
        _handleDisconnect();
        return;
      }
      _isConnected = true;
      _reconnectAttempts = 0;
      _reconnectTimer?.cancel();

      _channel!.stream.listen(
        (data) {
          try {
            final message = jsonDecode(data as String) as Map<String, dynamic>;
            if (message['type'] == 'USER_SUSPENDED') {
              ApiClient().clearToken(message['message']?.toString() ?? 'Your account has been suspended by administration.');
            }
            _eventController?.add(message);
          } catch (e) {
            debugPrint('[WsService] Failed to decode WS message: $e');
          }
        },
        onError: (error) {
          debugPrint('[WsService] WS error: $error');
          _handleDisconnect();
        },
        onDone: () {
          debugPrint('[WsService] WS connection closed');
          _handleDisconnect();
        },
        cancelOnError: false,
      );

      _startPingTimer();

      // Trigger active-trip reconciliation for appropriate client role
      if (role == 'DRIVER') {
        DriverRideSyncManager.instance.reconcileActiveTrip();
      } else {
        RideSyncManager().reconcileActiveTrip();
      }
    } catch (e) {
      debugPrint('[WsService] WS Connection failed: $e');
      _handleDisconnect();
    }
  }

  void _handleDisconnect() {
    _isConnected = false;
    _pingTimer?.cancel();
    _channel = null;

    _reconnectTimer?.cancel();
    final backoffSecs = min(16, pow(2, _reconnectAttempts).toInt());
    final jitterMs = Random().nextInt(1000);
    final delay = Duration(seconds: backoffSecs, milliseconds: jitterMs);

    debugPrint('[WsService] Disconnected. Reconnecting in ${delay.inMilliseconds}ms (Attempt ${_reconnectAttempts + 1})...');
    _reconnectTimer = Timer(delay, () {
      _reconnectAttempts++;
      connect();
    });
  }

  void send(Map<String, dynamic> message) {
    if (_isConnected && _channel != null) {
      _channel!.sink.add(jsonEncode(message));
    }
  }

  void updateDriverLocation(double lat, double lng, {double? heading}) {
    send({
      'type': 'LOCATION_UPDATE',
      'lat': lat,
      'lng': lng,
      if (heading != null) 'heading': heading,
      'timestamp': DateTime.now().millisecondsSinceEpoch,
    });
  }

  void _startPingTimer() {
    _pingTimer?.cancel();
    _pingTimer = Timer.periodic(const Duration(seconds: 25), (_) {
      if (_isConnected) {
        send({'type': 'PING'});
      }
    });
  }

  void disconnect() {
    _isConnected = false;
    _pingTimer?.cancel();
    _reconnectTimer?.cancel();
    _channel?.sink.close();
    _channel = null;
  }
}
