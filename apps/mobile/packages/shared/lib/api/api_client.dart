import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

class DevHttpOverrides extends HttpOverrides {
  @override
  HttpClient createHttpClient(SecurityContext? context) {
    return super.createHttpClient(context)
      ..badCertificateCallback = (X509Certificate cert, String host, int port) => true;
  }
}

class ApiException implements Exception {
  final String message;
  final int statusCode;

  ApiException(this.message, {this.statusCode = 500});

  @override
  String toString() => message;
}

class CommandContext {
  final String commandId;
  final String idempotencyKey;
  final DateTime createdAt;
  int retryCount;

  CommandContext({
    String? commandId,
    String? idempotencyKey,
    DateTime? createdAt,
    this.retryCount = 0,
  })  : commandId = commandId ?? 'cmd_${DateTime.now().millisecondsSinceEpoch}',
        idempotencyKey = idempotencyKey ?? 'idemp_${DateTime.now().millisecondsSinceEpoch}_${(1000 + (DateTime.now().microsecondsSinceEpoch % 9000))}',
        createdAt = createdAt ?? DateTime.now();
}

class ApiClient {
  static final ApiClient _instance = ApiClient._internal();
  factory ApiClient() => _instance;
  ApiClient._internal() {
    try {
      HttpOverrides.global = DevHttpOverrides();
    } catch (_) {}
  }

  static final StreamController<String> _authErrorController = StreamController<String>.broadcast();
  static Stream<String> get authErrorStream => _authErrorController.stream;

  String get baseUrl {
    const envApiUrl = String.fromEnvironment('API_URL');
    if (envApiUrl.isNotEmpty) {
      return envApiUrl;
    }
    // Production Server IP
    return 'https://222.167.207.239.nip.io/api';
  }

  Future<String?> getToken() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString('jwt_token');
  }

  Future<void> saveToken(String token) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('jwt_token', token);
  }

  Future<void> clearToken([String? reason]) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove('jwt_token');
    _authErrorController.add(reason ?? 'Your session has expired or account has been suspended.');
  }

  Future<void> registerDeviceToken({String? fcmToken, String? deviceId}) async {
    try {
      final token = await getToken();
      if (token == null || token.isEmpty) return;

      final prefs = await SharedPreferences.getInstance();
      var storedDeviceId = prefs.getString('saved_device_id');
      if (storedDeviceId == null || storedDeviceId.isEmpty) {
        storedDeviceId = 'dev_${DateTime.now().millisecondsSinceEpoch}_${(1000 + (DateTime.now().microsecondsSinceEpoch % 9000))}';
        await prefs.setString('saved_device_id', storedDeviceId);
      }

      final devId = deviceId ?? storedDeviceId;
      String? fetchedFcmToken;
      try {
        fetchedFcmToken = await FirebaseMessaging.instance.getToken();
      } catch (_) {}

      final tokenVal = fcmToken ?? fetchedFcmToken ?? 'fcm_$devId';

      await post('/auth/fcm-token', {
        'fcmToken': tokenVal,
        'deviceId': devId,
        'platform': Platform.isAndroid ? 'android' : Platform.isIOS ? 'ios' : 'web',
        'appVersion': '1.0.0',
      });
    } catch (_) {}
  }

  Future<bool> checkUserStatus() async {
    final token = await getToken();
    if (token == null || token.isEmpty) {
      await clearToken('Session expired. Please sign in again.');
      return false;
    }
    try {
      final response = await get('/auth/me');
      if (response != null && response is Map<String, dynamic>) {
        final user = response['user'];
        if (user != null && user['status'] == 'SUSPENDED') {
          await clearToken('Your account has been suspended by administration.');
          return false;
        }
      }
      registerDeviceToken();
      return true;
    } catch (e) {
      if (e is ApiException && (e.statusCode == 401 || e.statusCode == 403)) {
        return false;
      }
      return true;
    }
  }

  Future<Map<String, String>> _getHeaders({CommandContext? commandContext}) async {
    final token = await getToken();
    final headers = <String, String>{
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };
    if (token != null) {
      headers['Authorization'] = 'Bearer $token';
    }
    if (commandContext != null) {
      headers['Idempotency-Key'] = commandContext.idempotencyKey;
      headers['X-Command-ID'] = commandContext.commandId;
      headers['X-Trace-ID'] = commandContext.commandId;
    } else {
      headers['X-Trace-ID'] = 'trc_${DateTime.now().millisecondsSinceEpoch}_${(1000 + (DateTime.now().microsecondsSinceEpoch % 9000))}';
    }
    return headers;
  }

  Future<dynamic> get(String endpoint) async {
    final uri = Uri.parse('$baseUrl$endpoint');
    final headers = await _getHeaders();

    try {
      final response = await http.get(uri, headers: headers);
      return _processResponse(response);
    } on ApiException {
      rethrow;
    } catch (e) {
      throw ApiException('Unable to connect to server. Please check your internet connection.');
    }
  }

  Future<dynamic> post(String endpoint, Map<String, dynamic> body, {CommandContext? commandContext}) async {
    final uri = Uri.parse('$baseUrl$endpoint');
    final headers = await _getHeaders(commandContext: commandContext);

    try {
      final response = await http.post(
        uri,
        headers: headers,
        body: jsonEncode(body),
      );
      return _processResponse(response);
    } on ApiException {
      rethrow;
    } catch (e) {
      throw ApiException('Unable to connect to server. Please check your internet connection.');
    }
  }

  Future<dynamic> delete(String endpoint, {CommandContext? commandContext}) async {
    final uri = Uri.parse('$baseUrl$endpoint');
    final headers = await _getHeaders(commandContext: commandContext);

    try {
      final response = await http.delete(uri, headers: headers);
      return _processResponse(response);
    } on ApiException {
      rethrow;
    } catch (e) {
      throw ApiException('Unable to connect to server. Please check your internet connection.');
    }
  }

  Future<dynamic> put(String endpoint, Map<String, dynamic> body, {CommandContext? commandContext}) async {
    final uri = Uri.parse('$baseUrl$endpoint');
    final headers = await _getHeaders(commandContext: commandContext);

    try {
      final response = await http.put(
        uri,
        headers: headers,
        body: jsonEncode(body),
      );
      return _processResponse(response);
    } on ApiException {
      rethrow;
    } catch (e) {
      throw ApiException('Unable to connect to server. Please check your internet connection.');
    }
  }

  dynamic _processResponse(http.Response response) {
    if (response.statusCode >= 200 && response.statusCode < 300) {
      if (response.body.isNotEmpty) {
        return jsonDecode(response.body);
      }
      return null;
    } else {
      String message = 'Request failed (${response.statusCode})';
      try {
        final errorBody = jsonDecode(response.body);
        if (errorBody is Map<String, dynamic>) {
          if (errorBody.containsKey('message') && errorBody['message'] != null) {
            message = errorBody['message'].toString();
          } else if (errorBody.containsKey('detail') && errorBody['detail'] != null) {
            message = errorBody['detail'].toString();
          } else if (errorBody.containsKey('error') && errorBody['error'] != null) {
            message = errorBody['error'].toString();
          }
        }
      } catch (_) {
        if (response.body.isNotEmpty) {
          message = response.body;
        }
      }

      if (response.statusCode == 401 || response.statusCode == 403) {
        clearToken();
        throw ApiException(message, statusCode: response.statusCode);
      }
      if (response.statusCode == 429 ||
          (response.headers['x-ratelimit-remaining'] == '0') ||
          (response.headers.containsKey('retry-after'))) {
        message = 'Too many OTP requests. Please wait a few minutes before trying again.';
      }
      throw ApiException(message, statusCode: response.statusCode);
    }
  }
}
