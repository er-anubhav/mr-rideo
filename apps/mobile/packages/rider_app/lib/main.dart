import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_native_splash/flutter_native_splash.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared/shared.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'providers/notification_provider.dart';
import 'providers/theme_provider.dart';
import 'router/app_router.dart';

final FlutterLocalNotificationsPlugin _localNotifications = FlutterLocalNotificationsPlugin();

const AndroidNotificationChannel _channel = AndroidNotificationChannel(
  'high_importance_channel',
  'High Importance Notifications',
  description: 'This channel is used for important ride alerts & updates.',
  importance: Importance.max,
);

void main() async {
  WidgetsBinding widgetsBinding = WidgetsFlutterBinding.ensureInitialized();
  FlutterNativeSplash.preserve(widgetsBinding: widgetsBinding);

  final prefs = await SharedPreferences.getInstance();
  final container = ProviderContainer(
    overrides: [
      sharedPreferencesProvider.overrideWithValue(prefs),
    ],
  );

  try {
    await Firebase.initializeApp();
    final messaging = FirebaseMessaging.instance;

    const initializationSettingsAndroid = AndroidInitializationSettings('@mipmap/ic_launcher');
    const initializationSettings = InitializationSettings(android: initializationSettingsAndroid);
    await _localNotifications.initialize(initializationSettings);

    await _localNotifications
        .resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>()
        ?.createNotificationChannel(_channel);

    await messaging.requestPermission(
      alert: true,
      badge: true,
      sound: true,
    );

    await messaging.setForegroundNotificationPresentationOptions(
      alert: true,
      badge: true,
      sound: true,
    );

    try {
      final token = await messaging.getToken();
      if (token != null && token.isNotEmpty) {
        await ApiClient().registerDeviceToken(fcmToken: token);
        debugPrint('✅ Registered real FCM device token for Rider App!');
      }
    } catch (e) {
      debugPrint('⚠️ [FCM Token Error] Could not fetch FCM token: $e');
    }

    FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);

    FirebaseMessaging.onMessage.listen((RemoteMessage message) {
      final title = message.notification?.title ?? message.data['title'] ?? 'Mr. Rideo Alert';
      final body = message.notification?.body ?? message.data['body'] ?? '';

      debugPrint('🔔 [FCM Rider] Foreground notification: $title - $body');

      _localNotifications.show(
        message.hashCode,
        title,
        body,
        NotificationDetails(
          android: AndroidNotificationDetails(
            _channel.id,
            _channel.name,
            channelDescription: _channel.description,
            importance: Importance.max,
            priority: Priority.high,
            icon: '@mipmap/ic_launcher',
          ),
        ),
      );

      container.read(notificationProvider.notifier).addFromFcmMessage(message);
    });
  } catch (e) {
    debugPrint('[FCM] Firebase initialize error: $e');
  }

  // Initialize Phase 3 State Synchronization Observation Pipeline (Dual-Feed)
  RideSyncManager().initializeObservationPipeline();

  runApp(
    UncontrolledProviderScope(
      container: container,
      child: const MrRideoRiderApp(),
    ),
  );
}

class MrRideoRiderApp extends ConsumerWidget {
  const MrRideoRiderApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final themeMode = ref.watch(themeProvider);
    
    // Automatically keep AppColors.brightness in sync with the current active theme
    if (themeMode == ThemeMode.light) {
      AppColors.brightness = Brightness.light;
    } else if (themeMode == ThemeMode.dark) {
      AppColors.brightness = Brightness.dark;
    } else {
      // By accessing MediaQuery platformBrightness, this build method will run
      // again whenever the system theme switches (light -> dark or vice versa).
      AppColors.brightness = MediaQuery.platformBrightnessOf(context);
    }

    return MaterialApp.router(
      title: 'Mr. Rideo',
      debugShowCheckedModeBanner: false,
      themeMode: themeMode,
      theme: AppTheme.lightTheme,
      darkTheme: AppTheme.darkTheme,
      routerConfig: appRouter,
    );
  }
}
