import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:shared/shared.dart';

import '../providers/theme_provider.dart';
import '../screens/onboarding_screens.dart';
import '../screens/home_screen.dart';
import '../screens/navigation_screen.dart';
import '../screens/trip_active_screen.dart';
import '../screens/trip_end_screen.dart';
import '../screens/earnings_screen.dart';
import '../screens/profile_screen.dart';
import '../screens/settings_screen.dart';
import '../screens/location_permission_screen.dart';
import '../screens/driver_support_screen.dart';

import 'dart:async';

class DriverShellScaffold extends ConsumerStatefulWidget {
  final StatefulNavigationShell navigationShell;
  final String location;

  const DriverShellScaffold({
    super.key,
    required this.navigationShell,
    required this.location,
  });

  @override
  ConsumerState<DriverShellScaffold> createState() => _DriverShellScaffoldState();
}

class _DriverShellScaffoldState extends ConsumerState<DriverShellScaffold> {
  StreamSubscription<String>? _authSub;

  @override
  void initState() {
    super.initState();
    _authSub = ApiClient.authErrorStream.listen((reason) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(reason),
            backgroundColor: AppColors.error,
            duration: const Duration(seconds: 4),
          ),
        );
        context.go('/auth/phone');
      }
    });
  }

  @override
  void dispose() {
    _authSub?.cancel();
    super.dispose();
  }

  void _onTabTap(int index, int selectedIndex) async {
    final isValid = await ApiClient().checkUserStatus();
    if (!isValid) {
      if (mounted) context.go('/auth/phone');
      return;
    }
    widget.navigationShell.goBranch(index, initialLocation: index == selectedIndex);
  }

  @override
  Widget build(BuildContext context) {
    ref.watch(themeProvider);
    final selectedIndex = widget.navigationShell.currentIndex;

    return Scaffold(
      backgroundColor: AppColors.background,
      body: widget.navigationShell,
      bottomNavigationBar: SafeArea(
        top: false,
        child: Container(
          height: 68,
          margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
          decoration: BoxDecoration(
            color: AppColors.surface,
            borderRadius: BorderRadius.circular(28),
            border: Border.all(color: AppColors.border, width: 1),
          ),
          child: LayoutBuilder(
            builder: (context, constraints) {
              const numTabs = 4;
              final tabWidth = constraints.maxWidth / numTabs;
              final indicatorLeft = selectedIndex * tabWidth;

              return Stack(
                children: [
                  // Sliding Active Tab Gradient Purple Border Indicator
                  AnimatedPositioned(
                    duration: const Duration(milliseconds: 350),
                    curve: const Cubic(0.25, 1.0, 0.5, 1.0),
                    left: indicatorLeft,
                    top: 1,
                    bottom: 1,
                    width: tabWidth,
                    child: Container(
                      margin: const EdgeInsets.symmetric(horizontal: 2),
                      padding: const EdgeInsets.all(1.5),
                      decoration: BoxDecoration(
                        gradient: const LinearGradient(
                          colors: [
                            Color(0xFF7C3AED),
                            Color(0xFFA855F7),
                            Color(0xFFEC4899),
                          ],
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                        ),
                        borderRadius: BorderRadius.circular(20),
                      ),
                      child: Container(
                        decoration: BoxDecoration(
                          color: AppColors.surface,
                          borderRadius: BorderRadius.circular(18.5),
                        ),
                      ),
                    ),
                  ),

                  // Tab Items Layer
                  Row(
                    children: [
                      _buildNavItem(
                        context,
                        ref,
                        index: 0,
                        selectedIndex: selectedIndex,
                        icon: LucideIcons.car,
                        label: "Duty",
                        onTap: () => _onTabTap(0, selectedIndex),
                      ),
                      _buildNavItem(
                        context,
                        ref,
                        index: 1,
                        selectedIndex: selectedIndex,
                        icon: LucideIcons.indianRupee,
                        label: "Earnings",
                        onTap: () => _onTabTap(1, selectedIndex),
                      ),
                      _buildNavItem(
                        context,
                        ref,
                        index: 2,
                        selectedIndex: selectedIndex,
                        icon: LucideIcons.user,
                        label: "Profile",
                        onTap: () => _onTabTap(2, selectedIndex),
                      ),
                      _buildNavItem(
                        context,
                        ref,
                        index: 3,
                        selectedIndex: selectedIndex,
                        icon: LucideIcons.settings,
                        label: "Settings",
                        onTap: () => _onTabTap(3, selectedIndex),
                      ),
                    ],
                  ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }

  Widget _buildNavItem(
    BuildContext context,
    WidgetRef ref, {
    required int index,
    required int selectedIndex,
    required IconData icon,
    required String label,
    required VoidCallback onTap,
  }) {
    final isSelected = index == selectedIndex;
    final themeMode = ref.watch(themeProvider);
    final isDark = themeMode == ThemeMode.dark ||
        (themeMode == ThemeMode.system && AppColors.isDark);

    final activeColor = isDark ? Colors.white : AppColors.primary;

    return Expanded(
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: Center(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.center,
            mainAxisSize: MainAxisSize.min,
            children: [
              AnimatedScale(
                scale: isSelected ? 1.12 : 1.0,
                duration: const Duration(milliseconds: 300),
                curve: Curves.fastOutSlowIn,
                child: Icon(
                  icon,
                  color: isSelected ? activeColor : AppColors.textMuted,
                  size: 20,
                ),
              ),
              const SizedBox(height: 2),
              AnimatedDefaultTextStyle(
                duration: const Duration(milliseconds: 250),
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 11,
                  fontWeight: isSelected ? FontWeight.w300 : FontWeight.w400,
                  color: isSelected ? activeColor : AppColors.textMuted,
                ),
                child: Text(
                  label,
                  textAlign: TextAlign.center,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

final GoRouter appRouter = GoRouter(
  initialLocation: '/splash',
  routes: [
    GoRoute(
      path: '/',
      redirect: (context, state) => '/splash',
    ),
    GoRoute(
      path: '/splash',
      builder: (context, state) => const SplashScreen(),
    ),
    GoRoute(
      path: '/auth/phone',
      builder: (context, state) => const PhoneEntryScreen(),
    ),
    GoRoute(
      path: '/auth/otp',
      builder: (context, state) => OtpVerificationScreen(
        phone: state.extra as String? ?? '',
      ),
    ),
    GoRoute(
      path: '/auth/vehicle',
      builder: (context, state) => const VehicleDetailsScreen(),
    ),
    GoRoute(
      path: '/auth/documents',
      builder: (context, state) => const DocumentUploadScreen(),
    ),
    GoRoute(
      path: '/auth/kyc-pending',
      builder: (context, state) => const KycPendingScreen(),
    ),
    GoRoute(
      path: '/location-permission',
      builder: (context, state) => LocationPermissionScreen(
        nextRoute: state.extra as String? ?? '/home',
      ),
    ),
    GoRoute(
      path: '/support',
      builder: (context, state) {
        final extraMap = state.extra is Map<String, dynamic> ? state.extra as Map<String, dynamic> : null;
        final cat = extraMap?['category'] ?? state.uri.queryParameters['category'] ?? 'ACCOUNT_KYC';
        final subj = extraMap?['subject'] ?? state.uri.queryParameters['subject'] ?? 'KYC Verification Query';
        return DriverSupportScreen(
          initialCategory: cat,
          initialSubject: subj,
        );
      },
    ),
    StatefulShellRoute.indexedStack(
      builder: (context, state, navigationShell) => DriverShellScaffold(
        location: state.uri.toString(),
        navigationShell: navigationShell,
      ),
      branches: [
        StatefulShellBranch(
          routes: [
            GoRoute(
              path: '/home',
              builder: (context, state) => const HomeScreen(),
            ),
            GoRoute(
              path: '/navigation',
              builder: (context, state) => const NavigationScreen(),
            ),
            GoRoute(
              path: '/trip-active',
              builder: (context, state) => const TripActiveScreen(),
            ),
            GoRoute(
              path: '/trip-end',
              builder: (context, state) => const TripEndScreen(),
            ),
          ],
        ),
        StatefulShellBranch(
          routes: [
            GoRoute(
              path: '/earnings',
              builder: (context, state) => const EarningsScreen(),
            ),
          ],
        ),
        StatefulShellBranch(
          routes: [
            GoRoute(
              path: '/profile',
              builder: (context, state) => const ProfileScreen(),
            ),
          ],
        ),
        StatefulShellBranch(
          routes: [
            GoRoute(
              path: '/settings',
              builder: (context, state) => const SettingsScreen(),
            ),
          ],
        ),
      ],
    ),
  ],
);
