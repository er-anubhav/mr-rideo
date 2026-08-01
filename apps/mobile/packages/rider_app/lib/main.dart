import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_native_splash/flutter_native_splash.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared/shared.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'providers/theme_provider.dart';
import 'router/app_router.dart';

void main() async {
  WidgetsBinding widgetsBinding = WidgetsFlutterBinding.ensureInitialized();
  FlutterNativeSplash.preserve(widgetsBinding: widgetsBinding);

  try {
    await Firebase.initializeApp();
    FirebaseMessaging.onMessage.listen((RemoteMessage message) {
      debugPrint('[FCM] Foreground notification received: ${message.notification?.title}');
    });
  } catch (e) {
    debugPrint('[FCM] Firebase initialize error: $e');
  }

  final prefs = await SharedPreferences.getInstance();
  runApp(
    ProviderScope(
      overrides: [
        sharedPreferencesProvider.overrideWithValue(prefs),
      ],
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
