import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:shared/shared.dart';

import '../providers/notification_provider.dart';
import '../providers/theme_provider.dart';
import '../screens/onboarding_screens.dart';
import '../screens/home_screen.dart';
import '../screens/destination_picker_screen.dart';
import '../screens/ride_summary_screen.dart';
import '../screens/searching_driver_screen.dart';
import '../screens/tracking_screen.dart';
import '../screens/trip_summary_screen.dart';
import '../screens/user_profile_screens.dart';
import '../screens/trip_history_screen.dart';
import '../screens/rider_support_screen.dart';
import '../screens/notifications_screen.dart';
import '../screens/scheduled_trips_screen.dart';

import 'dart:async';
import '../widgets/location_gate.dart';

class RiderShellScaffold extends ConsumerStatefulWidget {
  final StatefulNavigationShell navigationShell;
  final String location;

  const RiderShellScaffold({
    super.key,
    required this.navigationShell,
    required this.location,
  });

  @override
  ConsumerState<RiderShellScaffold> createState() => _RiderShellScaffoldState();
}

class _RiderShellScaffoldState extends ConsumerState<RiderShellScaffold> {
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
    final branchesLength = widget.navigationShell.route.branches.length;
    if (index >= 0 && index < branchesLength) {
      widget.navigationShell.goBranch(index, initialLocation: index == selectedIndex);
    } else {
      debugPrint('⚠️ [Nav Warning] Branch index $index out of bounds ($branchesLength branches active). Falling back gracefully.');
      if (index == 5 && mounted) {
        context.push('/scheduled-trips');
      }
    }
  }

  int _getVisualIndex(int branchIndex) {
    switch (branchIndex) {
      case 1: // Activity (Pos 0)
        return 0;
      case 2: // Alerts (Pos 1)
        return 1;
      case 0: // Home (Center, Pos 2)
        return 2;
      case 3: // Wallet (Pos 3)
        return 3;
      case 4: // Profile (Pos 4)
        return 4;
      default:
        return 2;
    }
  }

  @override
  Widget build(BuildContext context) {
    ref.watch(themeProvider);
    final branchIndex = widget.navigationShell.currentIndex;
    final visualIndex = _getVisualIndex(branchIndex);
    final unreadCount = ref.watch(unreadNotificationCountProvider);

    debugPrint('[RiderAppNav] 📱 OPENED SCREEN: ${widget.location}');

    return LocationGate(
      child: Scaffold(
        backgroundColor: AppColors.surface,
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
                    // Active Tab Indicator
                    Positioned(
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

                    // Tab Items Layer (5 Icons)
                    Row(
                      children: [
                        // Pos 0: Activity (Branch 1)
                        _buildNavItem(
                          context,
                          ref,
                          index: 1,
                          selectedIndex: branchIndex,
                          icon: LucideIcons.history,
                          label: "Activity",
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
                        // Pos 2: Home (Branch 0 - Center)
                        _buildNavItem(
                          context,
                          ref,
                          index: 0,
                          selectedIndex: branchIndex,
                          icon: LucideIcons.navigation2,
                          label: "",
                          onTap: () => _onTabTap(0, branchIndex),
                        ),
                        // Pos 3: Wallet (Branch 3)
                        _buildNavItem(
                          context,
                          ref,
                          index: 3,
                          selectedIndex: branchIndex,
                          icon: LucideIcons.wallet,
                          label: "Wallet",
                          onTap: () => _onTabTap(3, branchIndex),
                        ),
                        // Pos 4: Profile (Branch 4)
                        _buildNavItem(
                          context,
                          ref,
                          index: 4,
                          selectedIndex: branchIndex,
                          icon: LucideIcons.user,
                          label: "Profile",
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
              Transform.scale(
                scale: isSelected ? 1.1 : 1.0,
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
                Text(
                  label,
                  textAlign: TextAlign.center,
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 10.5,
                    fontWeight: isSelected ? FontWeight.w600 : FontWeight.w400,
                    color: isSelected ? activeColor : AppColors.textMuted,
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

class RiderRouteObserver extends NavigatorObserver {
  @override
  void didPush(Route<dynamic> route, Route<dynamic>? previousRoute) {
    super.didPush(route, previousRoute);
    final routeName = route.settings.name ?? route.settings.arguments?.toString() ?? route.toString();
    debugPrint('[RiderAppNav] 📱 OPENED SCREEN (push): $routeName');
  }

  @override
  void didPop(Route<dynamic> route, Route<dynamic>? previousRoute) {
    super.didPop(route, previousRoute);
    final routeName = route.settings.name ?? route.toString();
    final prevName = previousRoute?.settings.name ?? previousRoute?.toString();
    debugPrint('[RiderAppNav] 🔙 CLOSED SCREEN (pop): $routeName -> Returning to: $prevName');
  }

  @override
  void didReplace({Route<dynamic>? newRoute, Route<dynamic>? oldRoute}) {
    super.didReplace(newRoute: newRoute, oldRoute: oldRoute);
    if (newRoute != null) {
      debugPrint('[RiderAppNav] 🔄 OPENED SCREEN (replace): ${newRoute.settings.name ?? newRoute.toString()}');
    }
  }
}

final GoRouter appRouter = GoRouter(
  initialLocation: '/splash',
  observers: [RiderRouteObserver()],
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
      path: '/auth/profile-setup',
      builder: (context, state) => const ProfileSetupScreen(),
    ),
    StatefulShellRoute.indexedStack(
      builder: (context, state, navigationShell) => RiderShellScaffold(
        location: state.uri.toString(),
        navigationShell: navigationShell,
      ),
      branches: [
        // Branch 0: Home (Center)
        StatefulShellBranch(
          routes: [
            GoRoute(
              path: '/home',
              builder: (context, state) => const HomeScreen(),
            ),
            GoRoute(
              path: '/destination-picker',
              builder: (context, state) {
                final saveTag = state.uri.queryParameters['saveTag'];
                return DestinationPickerScreen(saveTag: saveTag);
              },
            ),
            GoRoute(
              path: '/ride-summary',
              builder: (context, state) => const RideSummaryScreen(),
            ),
            GoRoute(
              path: '/searching-driver',
              builder: (context, state) => const SearchingDriverScreen(),
            ),
            GoRoute(
              path: '/tracking',
              builder: (context, state) => const TrackingScreen(),
            ),
            GoRoute(
              path: '/trip-summary',
              builder: (context, state) => const TripSummaryScreen(),
            ),
            GoRoute(
              path: '/scheduled-trips',
              builder: (context, state) => const ScheduledTripsScreen(),
            ),
          ],
        ),
        // Branch 1: Activity
        StatefulShellBranch(
          routes: [
            GoRoute(
              path: '/history',
              builder: (context, state) => const TripHistoryScreen(),
            ),
          ],
        ),
        // Branch 2: Alerts (Notifications)
        StatefulShellBranch(
          routes: [
            GoRoute(
              path: '/notifications',
              builder: (context, state) => const NotificationsScreen(),
            ),
          ],
        ),
        // Branch 3: Wallet
        StatefulShellBranch(
          routes: [
            GoRoute(
              path: '/wallet',
              builder: (context, state) => const WalletScreen(),
            ),
          ],
        ),
        // Branch 4: Profile
        StatefulShellBranch(
          routes: [
            GoRoute(
              path: '/profile',
              builder: (context, state) => const ProfileScreen(),
            ),
            GoRoute(
              path: '/profile/payment',
              builder: (context, state) => const WalletPaymentScreen(),
            ),
            GoRoute(
              path: '/profile/security',
              builder: (context, state) => const SecuritySosScreen(),
            ),
            GoRoute(
              path: '/profile/help',
              builder: (context, state) => const RiderSupportScreen(),
            ),
            GoRoute(
              path: '/help-support',
              builder: (context, state) => const RiderSupportScreen(),
            ),
          ],
        ),
      ],
    ),
  ],
);
