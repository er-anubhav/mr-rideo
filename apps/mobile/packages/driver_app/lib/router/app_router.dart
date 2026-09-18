import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:shared/shared.dart';

import '../providers/theme_provider.dart';
import '../providers/notification_provider.dart';
import '../screens/onboarding_screens.dart';
import '../screens/home_screen.dart';
import '../screens/navigation_screen.dart';
import '../screens/trip_active_screen.dart';
import '../screens/trip_end_screen.dart';
import '../screens/earnings_screen.dart';
import '../screens/notifications_screen.dart';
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

  void _onTabTap(int index, int selectedIndex) {
    widget.navigationShell.goBranch(index, initialLocation: index == selectedIndex);
    ApiClient().checkUserStatus().then((isValid) {
      if (!isValid && mounted) {
        context.go('/auth/phone');
      }
    });
  }

  int _getVisualIndex(int branchIndex) {
    switch (branchIndex) {
      case 0:
        return 2; // Duty (/home) -> Center (Position 2)
      case 1:
        return 0; // Earnings (/earnings) -> Position 0
      case 2:
        return 1; // Alerts (/notifications) -> Position 1
      case 3:
        return 3; // Profile (/profile) -> Position 3
      case 4:
        return 4; // Settings (/settings) -> Position 4
      default:
        return 2;
    }
  }

  @override
  Widget build(BuildContext context) {
    ref.watch(themeProvider);
    final unreadCount = ref.watch(unreadNotificationCountProvider);
    final branchIndex = widget.navigationShell.currentIndex;
    final visualIndex = _getVisualIndex(branchIndex);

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
              const numTabs = 5;
              final tabWidth = constraints.maxWidth / numTabs;
              final indicatorLeft = visualIndex * tabWidth;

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
                      // Pos 0: Earnings (Branch 1)
                      _buildNavItem(
                        context,
                        ref,
                        index: 1,
                        selectedIndex: branchIndex,
                        icon: LucideIcons.indianRupee,
                        label: "Earnings",
                        onTap: () => _onTabTap(1, branchIndex),
                      ),
                      // Pos 1: Alerts (Branch 2)
                      _buildNavItem(
                        context,
                        ref,
                        index: 2,
                        selectedIndex: branchIndex,
                        icon: LucideIcons.bell,
                        label: "Alerts",
                        badgeCount: unreadCount,
                        onTap: () => _onTabTap(2, branchIndex),
                      ),
                      // Pos 2: Duty (Branch 0 - Center)
                      _buildNavItem(
                        context,
                        ref,
                        index: 0,
                        selectedIndex: branchIndex,
                        icon: LucideIcons.navigation2,
                        label: "",
                        onTap: () => _onTabTap(0, branchIndex),
                      ),
                      // Pos 3: Profile (Branch 3)
                      _buildNavItem(
                        context,
                        ref,
                        index: 3,
                        selectedIndex: branchIndex,
                        icon: LucideIcons.user,
                        label: "Profile",
                        onTap: () => _onTabTap(3, branchIndex),
                      ),
                      // Pos 4: Settings (Branch 4)
                      _buildNavItem(
                        context,
                        ref,
                        index: 4,
                        selectedIndex: branchIndex,
                        icon: LucideIcons.settings,
                        label: "Settings",
                        onTap: () => _onTabTap(4, branchIndex),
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
    int badgeCount = 0,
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
                child: Stack(
                  clipBehavior: Clip.none,
                  children: [
                    Icon(
                      icon,
                      color: isSelected ? activeColor : AppColors.textMuted,
                      size: label.isEmpty ? 26 : 20,
                    ),
                    if (badgeCount > 0)
                      Positioned(
                        top: -4,
                        right: -6,
                        child: Container(
                          padding: const EdgeInsets.all(2),
                          decoration: const BoxDecoration(
                            color: Color(0xFFEF4444),
                            shape: BoxShape.circle,
                          ),
                          constraints: const BoxConstraints(
                            minWidth: 10,
                            minHeight: 10,
                          ),
                        ),
                      ),
                  ],
                ),
              ),
              if (label.isNotEmpty) ...[
                const SizedBox(height: 2),
                AnimatedDefaultTextStyle(
                  duration: const Duration(milliseconds: 250),
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 10,
                    fontWeight: FontWeight.w400,
                    color: isSelected ? activeColor : AppColors.textMuted,
                  ),
                  child: Text(
                    label,
                    textAlign: TextAlign.center,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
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
              path: '/notifications',
              builder: (context, state) => const NotificationsScreen(),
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

