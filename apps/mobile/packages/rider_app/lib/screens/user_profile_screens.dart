import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:image_cropper/image_cropper.dart';
import 'package:image_picker/image_picker.dart';
import 'package:path_provider/path_provider.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:shared/shared.dart';

import '../providers/ui_state_providers.dart';
import '../providers/theme_provider.dart';

// 1. Wallet Screen
class WalletScreen extends ConsumerWidget {
  const WalletScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    ref.watch(themeProvider); // rebuild on theme change
    final wallet = ref.watch(walletProvider);

    return Scaffold(
      backgroundColor: AppColors.surface,
      appBar: AppBar(
        backgroundColor: AppColors.surface,
        elevation: 0,
        automaticallyImplyLeading: false,
        centerTitle: true,
        title: Text(
          "Mr. Rideo Wallet",
          style: GoogleFonts.plusJakartaSans(
            fontSize: 18,
            fontWeight: FontWeight.w500,
            color: AppColors.textPrimary,
          ),
        ),
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Balance Card with Gradient Purple Border
              CustomPaint(
                painter: _GradientBorderPainter(
                  gradient: const LinearGradient(
                    colors: [
                      Color(0xFF7C3AED),
                      Color(0xFFA855F7),
                      Color(0xFFEC4899),
                    ],
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                  ),
                  strokeWidth: 1.5,
                  borderRadius: 14,
                ),
                child: Container(
                  width: double.infinity,
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        "TOTAL BALANCE",
                        style: GoogleFonts.plusJakartaSans(
                          fontSize: 10.5,
                          fontWeight: FontWeight.w500,
                          color: AppColors.textSecondary,
                          letterSpacing: 1.2,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        "₹${wallet.balance.toStringAsFixed(2)}",
                        style: GoogleFonts.nunitoSans(
                          fontSize: 28,
                          fontWeight: FontWeight.w500,
                          letterSpacing: -0.5,
                          color: AppColors.textPrimary,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 10),

              // Quick Add Money Section
              Text(
                "Quick Top Up",
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 12.5,
                  fontWeight: FontWeight.w500,
                  color: AppColors.textSecondary,
                ),
              ),
              const SizedBox(height: 6),
              Row(
                mainAxisAlignment: MainAxisAlignment.start,
                children: [
                  _buildQuickAmount(context, ref, 100),
                  const SizedBox(width: 8),
                  _buildQuickAmount(context, ref, 200),
                  const SizedBox(width: 8),
                  _buildQuickAmount(context, ref, 500),
                ],
              ),
              const SizedBox(height: 12),

              Text(
                "Transaction History",
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 14,
                  fontWeight: FontWeight.w500,
                  color: AppColors.textPrimary,
                ),
              ),
              const SizedBox(height: 8),

              // Transaction List
              Expanded(
                child: wallet.transactions.isEmpty
                    ? Center(
                        child: Text(
                          "No transactions yet.",
                          style: GoogleFonts.plusJakartaSans(color: AppColors.textMuted),
                        ),
                      )
                    : ListView.separated(
                        itemCount: wallet.transactions.length,
                        separatorBuilder: (context, index) => const SizedBox(height: 6),
                        itemBuilder: (context, index) {
                          final tx = wallet.transactions[index];
                          return Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                            decoration: BoxDecoration(
                              color: AppColors.surfaceCard,
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(color: AppColors.border),
                            ),
                            child: Row(
                              children: [
                                Container(
                                  padding: const EdgeInsets.all(7),
                                  decoration: BoxDecoration(
                                    color: (tx.contains("deducted") ? AppColors.error : AppColors.success).withValues(alpha: 0.12),
                                    shape: BoxShape.circle,
                                  ),
                                  child: Icon(
                                    tx.contains("deducted") ? LucideIcons.arrowUpRight : LucideIcons.arrowDownLeft,
                                    color: tx.contains("deducted") ? AppColors.error : AppColors.success,
                                    size: 14,
                                  ),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Text(
                                    tx,
                                    style: GoogleFonts.plusJakartaSans(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w500,
                                      color: AppColors.textPrimary,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          );
                        },
                      ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildQuickAmount(BuildContext context, WidgetRef ref, double amount) {
    final themeMode = ref.watch(themeProvider);
    final isDark = themeMode == ThemeMode.dark ||
        (themeMode == ThemeMode.system && AppColors.isDark);
    final textColor = isDark ? Colors.white : AppColors.primary;

    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: () {
          ref.read(walletProvider.notifier).addMoney(amount);
        },
        borderRadius: BorderRadius.circular(8),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
          decoration: BoxDecoration(
            color: AppColors.primary.withValues(alpha: isDark ? 0.15 : 0.08),
            borderRadius: BorderRadius.circular(8),
            border: Border.all(
              color: AppColors.primary.withValues(alpha: isDark ? 0.3 : 0.2),
              width: 1,
            ),
          ),
          child: Text(
            "+₹${amount.toStringAsFixed(0)}",
            style: GoogleFonts.plusJakartaSans(
              fontSize: 12,
              fontWeight: FontWeight.w500,
              color: textColor,
            ),
          ),
        ),
      ),
    );
  }
}

// 2. Profile Screen
class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({super.key});

  // Theme is now controlled from the sidebar drawer

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(userProfileProvider);
    final themeMode = ref.watch(themeProvider);
    final isDark = themeMode == ThemeMode.dark ||
        (themeMode == ThemeMode.system && AppColors.isDark);

    final editBtnColor = isDark ? Colors.white : AppColors.primary;
    final editBtnBg = isDark
        ? Colors.white.withValues(alpha: 0.08)
        : AppColors.primary.withValues(alpha: 0.1);
    final editBtnBorder = isDark
        ? Colors.white.withValues(alpha: 0.4)
        : AppColors.primary.withValues(alpha: 0.3);

    return Scaffold(
      backgroundColor: AppColors.surface,
      appBar: AppBar(
        backgroundColor: AppColors.surface,
        elevation: 0,
        automaticallyImplyLeading: false,
        centerTitle: true,
        title: Text(
          "My Profile",
          style: GoogleFonts.plusJakartaSans(
            fontSize: 18,
            fontWeight: FontWeight.w500,
            color: AppColors.textPrimary,
          ),
        ),
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 18.0, vertical: 12.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const SizedBox(height: 8),
              // Profile Card Details
              Center(
                child: Column(
                  children: [
                    Stack(
                      children: [
                        GestureDetector(
                          onTap: () => _showPhotoUploadOptions(context, ref),
                          child: CircleAvatar(
                            radius: 54,
                            backgroundImage: _getAvatarImage(profile.avatarUrl),
                          ).border(color: AppColors.primary, width: 3),
                        ),
                        Positioned(
                          bottom: 2,
                          right: 2,
                          child: GestureDetector(
                            onTap: () => _showPhotoUploadOptions(context, ref),
                            child: Container(
                              padding: const EdgeInsets.all(8),
                              decoration: const BoxDecoration(
                                color: AppColors.primary,
                                shape: BoxShape.circle,
                              ),
                              child: const Icon(
                                LucideIcons.camera,
                                color: Colors.white,
                                size: 15,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Text(
                      profile.name,
                      style: GoogleFonts.plusJakartaSans(
                        fontSize: 20,
                        fontWeight: FontWeight.w500,
                        color: AppColors.textPrimary,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      profile.phone,
                      style: GoogleFonts.plusJakartaSans(
                        fontSize: 13,
                        fontWeight: FontWeight.w500,
                        color: AppColors.textSecondary,
                      ),
                    ),
                    const SizedBox(height: 8),
                    InkWell(
                      onTap: () => _showEditProfileBottomSheet(context, ref),
                      borderRadius: BorderRadius.circular(18),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
                        decoration: BoxDecoration(
                          color: editBtnBg,
                          borderRadius: BorderRadius.circular(18),
                          border: Border.all(color: editBtnBorder),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(LucideIcons.edit2, size: 12.5, color: editBtnColor),
                            const SizedBox(width: 5),
                            Text(
                              "Edit Profile",
                              style: GoogleFonts.plusJakartaSans(
                                fontSize: 12,
                                fontWeight: FontWeight.w500,
                                color: editBtnColor,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 22),

              Text(
                "Account Options",
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 14.5,
                  fontWeight: FontWeight.w500,
                  color: AppColors.textPrimary,
                ),
              ),
              const SizedBox(height: 8),

              _buildOptionRow(
                LucideIcons.user,
                "Edit Profile",
                "Update name and contact details",
                () => _showEditProfileBottomSheet(context, ref),
              ),
              _buildOptionRow(
                LucideIcons.wallet,
                "Wallet Payment Details",
                "Configure default cards",
                () => context.push('/profile/payment'),
              ),
              _buildOptionRow(
                LucideIcons.shield,
                "Security & SOS Contacts",
                "Configure safety settings",
                () => context.push('/profile/security'),
              ),
              _buildOptionRow(
                LucideIcons.helpCircle,
                "Help & Customer Care",
                "Support requests",
                () => context.push('/profile/help'),
              ),
              _buildThemeOptionRow(context, ref),

              const Spacer(),
              // Version & Company Footer
              Center(
                child: Column(
                  children: [
                    Text(
                      "Mr. Rideo v1.9",
                      style: GoogleFonts.plusJakartaSans(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w500,
                        color: AppColors.textMuted,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      "Door to Destination Technologies Pvt Ltd",
                      style: GoogleFonts.plusJakartaSans(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w400,
                        color: AppColors.textMuted,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 6),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildOptionRow(IconData icon, String title, String subtitle, VoidCallback onTap) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 7.0, horizontal: 8.0),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: AppColors.surfaceCard,
                shape: BoxShape.circle,
              ),
              child: Icon(icon, color: AppColors.textSecondary, size: 16),
            ),
            const SizedBox(width: 12),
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
                  Text(
                    subtitle,
                    style: GoogleFonts.plusJakartaSans(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w500,
                      color: AppColors.textSecondary,
                    ),
                  ),
                ],
              ),
            ),
            Icon(LucideIcons.chevronRight, color: AppColors.textMuted, size: 16),
          ],
        ),
      ),
    );
  }

  Widget _buildThemeOptionRow(BuildContext context, WidgetRef ref) {
    final currentMode = ref.watch(themeProvider);
    String themeSubtitle;
    IconData themeIcon;
    switch (currentMode) {
      case ThemeMode.light:
        themeSubtitle = "Light Mode";
        themeIcon = LucideIcons.sun;
        break;
      case ThemeMode.dark:
        themeSubtitle = "Dark Mode";
        themeIcon = LucideIcons.moon;
        break;
      case ThemeMode.system:
        themeSubtitle = "System Default";
        themeIcon = LucideIcons.smartphone;
        break;
    }

    return _buildOptionRow(
      themeIcon,
      "App Theme",
      themeSubtitle,
      () => _showThemeSelectionSheet(context, ref, currentMode),
    );
  }

  void _showThemeSelectionSheet(BuildContext context, WidgetRef ref, ThemeMode currentMode) {
    showModalBottomSheet(
      context: context,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (sheetCtx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 14.0, horizontal: 24.0),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(
                child: Container(
                  width: 36,
                  height: 4,
                  decoration: BoxDecoration(
                    color: AppColors.border,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              const SizedBox(height: 12),
              Text(
                "Select App Theme",
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 15,
                  fontWeight: FontWeight.w300,
                  color: AppColors.textPrimary,
                ),
              ),
              const SizedBox(height: 8),
              _buildThemeTile(sheetCtx, ref, LucideIcons.smartphone, "System Default", ThemeMode.system, currentMode),
              _buildThemeTile(sheetCtx, ref, LucideIcons.sun, "Light Mode", ThemeMode.light, currentMode),
              _buildThemeTile(sheetCtx, ref, LucideIcons.moon, "Dark Mode", ThemeMode.dark, currentMode),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildThemeTile(BuildContext context, WidgetRef ref, IconData icon, String label, ThemeMode mode, ThemeMode currentMode) {
    final isSelected = mode == currentMode;
    return InkWell(
      onTap: () {
        ref.read(themeProvider.notifier).setThemeMode(mode);
        Navigator.pop(context);
      },
      borderRadius: BorderRadius.circular(12),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 8.0, horizontal: 4.0),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(7),
              decoration: BoxDecoration(
                color: isSelected ? AppColors.primary.withValues(alpha: 0.15) : AppColors.surfaceCard,
                shape: BoxShape.circle,
              ),
              child: Icon(icon, color: isSelected ? AppColors.primary : AppColors.textSecondary, size: 16),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                label,
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 14,
                  fontWeight: isSelected ? FontWeight.w500 : FontWeight.w400,
                  color: isSelected ? AppColors.primary : AppColors.textPrimary,
                ),
              ),
            ),
            if (isSelected) const Icon(LucideIcons.check, color: AppColors.primary, size: 16),
          ],
        ),
      ),
    );
  }

  void _showEditProfileBottomSheet(BuildContext context, WidgetRef ref) {
    final profile = ref.read(userProfileProvider);
    final nameController = TextEditingController(text: profile.name);
    final phoneController = TextEditingController(text: profile.phone);

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (sheetCtx) => Padding(
        padding: EdgeInsets.only(
          bottom: MediaQuery.of(sheetCtx).viewInsets.bottom + 12,
          top: 12,
          left: 20,
          right: 20,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(
              child: Container(
                width: 36,
                height: 4,
                decoration: BoxDecoration(
                  color: AppColors.border,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            const SizedBox(height: 8),
            Text(
              "Edit Profile",
              style: GoogleFonts.plusJakartaSans(
                fontSize: 17,
                fontWeight: FontWeight.w600,
                color: AppColors.textPrimary,
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: nameController,
              decoration: InputDecoration(
                labelText: "Full Name",
                isDense: true,
                contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                labelStyle: GoogleFonts.plusJakartaSans(color: AppColors.textSecondary, fontSize: 13),
                prefixIcon: const Icon(LucideIcons.user, size: 16),
                filled: true,
                fillColor: AppColors.surfaceCard,
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                  borderSide: BorderSide(color: AppColors.border),
                ),
              ),
              style: GoogleFonts.plusJakartaSans(color: AppColors.textPrimary, fontSize: 14),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: phoneController,
              keyboardType: TextInputType.phone,
              decoration: InputDecoration(
                labelText: "Phone Number",
                isDense: true,
                contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                labelStyle: GoogleFonts.plusJakartaSans(color: AppColors.textSecondary, fontSize: 13),
                prefixIcon: const Icon(LucideIcons.phone, size: 16),
                filled: true,
                fillColor: AppColors.surfaceCard,
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                  borderSide: BorderSide(color: AppColors.border),
                ),
              ),
              style: GoogleFonts.plusJakartaSans(color: AppColors.textPrimary, fontSize: 14),
            ),
            const SizedBox(height: 14),
            SizedBox(
              width: double.infinity,
              height: 42,
              child: ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.primary,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                ),
                onPressed: () {
                  final newName = nameController.text.trim();
                  String newPhone = phoneController.text.trim();

                  if (newName.isEmpty) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text("Name cannot be empty")),
                    );
                    return;
                  }

                  if (newPhone.isNotEmpty && !newPhone.startsWith('+')) {
                    if (newPhone.length == 10) {
                      newPhone = '+91$newPhone';
                    }
                  }

                  final bool isPhoneChanged = newPhone.isNotEmpty && newPhone != profile.phone;

                  if (isPhoneChanged) {
                    // Phone number changed -> Require OTP Verification!
                    Navigator.pop(sheetCtx);
                    _showPhoneChangeOtpDialog(
                      context,
                      ref,
                      newName: newName,
                      newPhone: newPhone,
                    );
                  } else {
                    // Only Name changed (or phone unchanged) -> Update directly without OTP!
                    ref.read(userProfileProvider.notifier).updateProfile(
                      name: newName,
                      phone: profile.phone,
                    );
                    Navigator.pop(sheetCtx);
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text("Profile updated successfully!")),
                    );
                  }
                },
                child: Text(
                  "Save Changes",
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 15,
                    fontWeight: FontWeight.w300,
                    color: Colors.white,
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _showPhoneChangeOtpDialog(
    BuildContext context,
    WidgetRef ref, {
    required String newName,
    required String newPhone,
  }) {
    final otpController = TextEditingController();
    bool isLoading = false;
    String? errorMessage;

    // Send OTP initially to the new phone number
    ApiClient().post('/auth/otp/request', {'phone': newPhone}).catchError((_) {
      return null;
    });

    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (dialogCtx) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          backgroundColor: AppColors.surface,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
          title: Text(
            "Verify Phone Number",
            style: GoogleFonts.plusJakartaSans(
              fontSize: 18,
              fontWeight: FontWeight.bold,
              color: AppColors.textPrimary,
            ),
          ),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                "An OTP verification code has been sent to $newPhone. Enter the code below to complete your phone number update.",
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 13,
                  color: AppColors.textSecondary,
                ),
              ),
              const SizedBox(height: 16),
              TextField(
                controller: otpController,
                keyboardType: TextInputType.number,
                maxLength: 6,
                decoration: InputDecoration(
                  labelText: "Enter OTP code",
                  labelStyle: GoogleFonts.plusJakartaSans(color: AppColors.textSecondary),
                  prefixIcon: const Icon(LucideIcons.keyRound, size: 18),
                  filled: true,
                  fillColor: AppColors.surfaceCard,
                  counterText: "",
                  errorText: errorMessage,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                    borderSide: BorderSide(color: AppColors.border),
                  ),
                ),
                style: GoogleFonts.plusJakartaSans(color: AppColors.textPrimary),
              ),
              const SizedBox(height: 8),
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed: () {
                    ApiClient().post('/auth/otp/request', {'phone': newPhone});
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text("OTP resent successfully")),
                    );
                  },
                  child: Text(
                    "Resend OTP",
                    style: GoogleFonts.plusJakartaSans(
                      fontSize: 13,
                      color: AppColors.primary,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: isLoading ? null : () => Navigator.pop(dialogCtx),
              child: Text(
                "Cancel",
                style: GoogleFonts.plusJakartaSans(color: AppColors.textSecondary),
              ),
            ),
            ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: AppColors.primary,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              ),
              onPressed: isLoading
                  ? null
                  : () async {
                      final otp = otpController.text.trim();
                      if (otp.length < 4) {
                        setDialogState(() {
                          errorMessage = "Please enter a valid OTP code";
                        });
                        return;
                      }

                      setDialogState(() {
                        isLoading = true;
                        errorMessage = null;
                      });

                      try {
                        final res = await ApiClient().post('/auth/otp/verify', {
                          'phone': newPhone,
                          'code': otp,
                          'role': 'RIDER',
                        });

                        if (res != null) {
                          // OTP verified! Update profile name and phone number
                          ref.read(userProfileProvider.notifier).updateProfile(
                                name: newName,
                                phone: newPhone,
                              );
                          if (dialogCtx.mounted) {
                            Navigator.pop(dialogCtx);
                          }
                          if (context.mounted) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(
                                content: Text("Phone number verified & profile updated!"),
                              ),
                            );
                          }
                        } else {
                          setDialogState(() {
                            errorMessage = "Invalid OTP code. Please try again.";
                            isLoading = false;
                          });
                        }
                      } catch (e) {
                        setDialogState(() {
                          errorMessage = "Verification failed. Check code & retry.";
                          isLoading = false;
                        });
                      }
                    },
              child: isLoading
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                    )
                  : Text(
                      "Verify & Save",
                      style: GoogleFonts.plusJakartaSans(color: Colors.white),
                    ),
            ),
          ],
        ),
      ),
    );
  }

  void _showPhotoUploadOptions(BuildContext context, WidgetRef ref) {
    // Curated high-fidelity profile images (optimized CDN thumbnails)
    final presets = [
      "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80", // Current default
      "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=200&q=80", // Tech Male
      "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=200&q=80", // Happy Female
      "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=200&q=80", // Professional Male
      "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=200&q=80", // Creative Female
    ];

    showModalBottomSheet(
      context: context,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (sheetCtx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.only(top: 10.0, bottom: 6.0, left: 20.0, right: 20.0),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Pull Bar
              Center(
                child: Container(
                  width: 36,
                  height: 4,
                  decoration: BoxDecoration(
                    color: AppColors.border,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              const SizedBox(height: 6),
              Text(
                "Change Profile Photo",
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 15,
                  color: AppColors.textPrimary,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 4),
              // Preset list
              Text(
                "Choose Preset Avatar",
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 11,
                  color: AppColors.textMuted,
                ),
              ),
              const SizedBox(height: 4),
              SizedBox(
                height: 52,
                child: ListView.builder(
                  scrollDirection: Axis.horizontal,
                  itemCount: presets.length,
                  itemBuilder: (listCtx, idx) {
                    final url = presets[idx];
                    return GestureDetector(
                      onTap: () {
                        ref.read(userProfileProvider.notifier).updateAvatarUrl(url);
                        Navigator.pop(sheetCtx);
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(
                            content: Text(
                              "Profile photo updated successfully!",
                              style: GoogleFonts.plusJakartaSans(color: Colors.white),
                            ),
                            backgroundColor: AppColors.success,
                          ),
                        );
                      },
                      child: Padding(
                        padding: const EdgeInsets.only(right: 10.0),
                        child: CircleAvatar(
                          radius: 22,
                          backgroundImage: _getAvatarImage(url),
                          child: ref.watch(userProfileProvider).avatarUrl == url
                              ? Container(
                                  decoration: BoxDecoration(
                                    color: Colors.black.withValues(alpha: 0.4),
                                    shape: BoxShape.circle,
                                  ),
                                  child: const Icon(Icons.check, color: Colors.white, size: 18),
                                )
                              : null,
                        ),
                      ),
                    );
                  },
                ),
              ),
              const SizedBox(height: 4),
              // Action Buttons
              ListTile(
                dense: true,
                minVerticalPadding: 0,
                contentPadding: EdgeInsets.zero,
                visualDensity: const VisualDensity(horizontal: -4, vertical: -4),
                leading: Container(
                  padding: const EdgeInsets.all(5),
                  decoration: BoxDecoration(
                    color: AppColors.surfaceCard,
                    shape: BoxShape.circle,
                  ),
                  child: Icon(LucideIcons.image, color: AppColors.textPrimary, size: 15),
                ),
                title: Text(
                  "Choose from Gallery",
                  style: GoogleFonts.plusJakartaSans(color: AppColors.textPrimary, fontSize: 13),
                ),
                onTap: () async {
                  Navigator.pop(sheetCtx);
                  await Future.delayed(const Duration(milliseconds: 200));
                  if (context.mounted) {
                    _uploadPhoto(context, ref, "Gallery");
                  }
                },
              ),
              ListTile(
                dense: true,
                minVerticalPadding: 0,
                contentPadding: EdgeInsets.zero,
                visualDensity: const VisualDensity(horizontal: -4, vertical: -4),
                leading: Container(
                  padding: const EdgeInsets.all(5),
                  decoration: BoxDecoration(
                    color: AppColors.surfaceCard,
                    shape: BoxShape.circle,
                  ),
                  child: Icon(LucideIcons.camera, color: AppColors.textPrimary, size: 15),
                ),
                title: Text(
                  "Take a Photo",
                  style: GoogleFonts.plusJakartaSans(color: AppColors.textPrimary, fontSize: 13),
                ),
                onTap: () async {
                  Navigator.pop(sheetCtx);
                  await Future.delayed(const Duration(milliseconds: 200));
                  if (context.mounted) {
                    _uploadPhoto(context, ref, "Camera");
                  }
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _uploadPhoto(BuildContext context, WidgetRef ref, String sourceName) async {
    try {
      final picker = ImagePicker();
      final XFile? image = await picker.pickImage(
        source: sourceName == "Gallery" ? ImageSource.gallery : ImageSource.camera,
        maxWidth: 800,
        maxHeight: 800,
        imageQuality: 85,
      );

      if (image == null) return; // User cancelled picker

      // Allow Android MainActivity result phase to settle before launching UCropActivity
      await Future.delayed(const Duration(milliseconds: 300));

      String imagePath = image.path;
      try {
        final CroppedFile? cropped = await ImageCropper().cropImage(
          sourcePath: image.path,
          aspectRatio: const CropAspectRatio(ratioX: 1, ratioY: 1),
          uiSettings: [
            AndroidUiSettings(
              toolbarTitle: 'Crop Profile Photo',
              toolbarColor: AppColors.surface,
              toolbarWidgetColor: AppColors.textPrimary,
              activeControlsWidgetColor: AppColors.primary,
              initAspectRatio: CropAspectRatioPreset.square,
              lockAspectRatio: true,
              cropStyle: CropStyle.circle,
            ),
            IOSUiSettings(
              title: 'Crop Profile Photo',
              aspectRatioLockEnabled: true,
              resetAspectRatioEnabled: false,
              cropStyle: CropStyle.circle,
            ),
          ],
        );

        if (cropped != null) {
          imagePath = cropped.path;
        }
      } catch (cropErr) {
        debugPrint('ImageCropper error caught: $cropErr');
      }

      try {
        final appDir = await getApplicationDocumentsDirectory();
        final fileName = 'avatar_${DateTime.now().millisecondsSinceEpoch}.jpg';
        final savedImage = await File(imagePath).copy('${appDir.path}/$fileName');
        imagePath = savedImage.path;
      } catch (copyErr) {
        debugPrint('Failed to copy avatar image to app doc dir: $copyErr');
      }

      if (!context.mounted) return;
      BuildContext? dialogContext;
      showDialog(
        context: context,
        barrierDismissible: false,
        builder: (dCtx) {
          dialogContext = dCtx;
          return AlertDialog(
            backgroundColor: AppColors.surface,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const SizedBox(height: 12),
                const CircularProgressIndicator(color: AppColors.primary),
                const SizedBox(height: 20),
                Text(
                  "Updating photo...",
                  style: GoogleFonts.plusJakartaSans(
                    color: AppColors.textPrimary,
                  ),
                ),
              ],
            ),
          );
        },
      );

      String newAvatarUrl = imagePath;
      try {
        final bytes = await File(imagePath).readAsBytes();
        final base64Str = base64Encode(bytes);
        final dataUri = 'data:image/jpeg;base64,$base64Str';

        final response = await ApiClient().post('/profile/upload-avatar', {
          'imageBase64': base64Str,
          'contentType': 'image/jpeg',
        });

        if (response != null && response['status'] == 'success' && response['avatarUrl'] != null) {
          newAvatarUrl = response['avatarUrl'];
        } else {
          newAvatarUrl = dataUri;
        }
      } catch (uploadErr) {
        debugPrint('Avatar upload fallback to base64 dataUri: $uploadErr');
        try {
          final bytes = await File(imagePath).readAsBytes();
          newAvatarUrl = 'data:image/jpeg;base64,${base64Encode(bytes)}';
        } catch (_) {}
      }

      ref.read(userProfileProvider.notifier).updateAvatarUrl(newAvatarUrl);

      if (dialogContext != null && dialogContext!.mounted) {
        Navigator.of(dialogContext!).pop();
      }

      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              "Profile photo updated successfully!",
              style: GoogleFonts.plusJakartaSans(color: Colors.white),
            ),
            backgroundColor: AppColors.success,
          ),
        );
      }
    } catch (e) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              "Failed to select photo",
              style: GoogleFonts.plusJakartaSans(color: Colors.white),
            ),
            backgroundColor: AppColors.error,
          ),
        );
      }
    }
  }

  ImageProvider _getAvatarImage(String url) {
    if (url.startsWith('data:image') || url.startsWith('data:application')) {
      try {
        final commaIdx = url.indexOf(',');
        final base64Data = commaIdx != -1 ? url.substring(commaIdx + 1) : url;
        return MemoryImage(base64Decode(base64Data));
      } catch (_) {}
    }
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return NetworkImage(url);
    }
    if (url.isNotEmpty) {
      try {
        final file = File(url);
        if (file.existsSync()) {
          return FileImage(file);
        }
      } catch (_) {}
    }
    return const NetworkImage("https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150");
  }

}

// Custom Extension to paint border around CircleAvatar
extension on CircleAvatar {
  CircleAvatar border({required Color color, required double width}) {
    return CircleAvatar(
      radius: radius != null ? radius! + width : null,
      backgroundColor: color,
      child: this,
    );
  }
}

// 3. Wallet Payment Details Screen
class WalletPaymentScreen extends ConsumerStatefulWidget {
  const WalletPaymentScreen({super.key});

  @override
  ConsumerState<WalletPaymentScreen> createState() => _WalletPaymentScreenState();
}

class _WalletPaymentScreenState extends ConsumerState<WalletPaymentScreen> {
  bool _autoRefill = false;

  void _showAddMethodSheet(BuildContext context) {
    final typeController = TextEditingController(text: 'card');
    final labelController = TextEditingController();
    
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (sheetContext) {
        return StatefulBuilder(
          builder: (context, setState) {
            return Padding(
              padding: EdgeInsets.only(
                bottom: MediaQuery.of(context).viewInsets.bottom + 24,
                left: 24,
                right: 24,
                top: 24,
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    "Add Payment Method",
                    style: GoogleFonts.plusJakartaSans(
                      fontSize: 18,
                      fontWeight: FontWeight.w300,
                      color: AppColors.textPrimary,
                    ),
                  ),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      Expanded(
                        child: ChoiceChip(
                          label: const Text("Card"),
                          selected: typeController.text == 'card',
                          onSelected: (val) {
                            setState(() => typeController.text = 'card');
                          },
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: ChoiceChip(
                          label: const Text("UPI ID"),
                          selected: typeController.text == 'upi',
                          onSelected: (val) {
                            setState(() => typeController.text = 'upi');
                          },
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  TextField(
                    controller: labelController,
                    decoration: InputDecoration(
                      hintText: typeController.text == 'card' 
                        ? "Enter last 4 digits of card (e.g. 4242)"
                        : "Enter UPI ID (e.g. name@upi)",
                    ),
                    keyboardType: typeController.text == 'card' 
                      ? TextInputType.number
                      : TextInputType.emailAddress,
                  ),
                  const SizedBox(height: 24),
                  PrimaryButton(
                    onPressed: () {
                      final val = labelController.text.trim();
                      if (val.isNotEmpty) {
                        if (typeController.text == 'card') {
                          ref.read(paymentMethodsProvider.notifier).addCard(val);
                        } else {
                          ref.read(paymentMethodsProvider.notifier).addUpi(val);
                        }
                        Navigator.pop(sheetContext);
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(
                            content: Text("Payment method added!", style: GoogleFonts.plusJakartaSans(color: Colors.white)),
                            backgroundColor: AppColors.success,
                          ),
                        );
                      }
                    },
                    text: "Save Payment Method",
                  ),
                ],
              ),
            );
          }
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final methods = ref.watch(paymentMethodsProvider);

    return Scaffold(
      backgroundColor: AppColors.surface,
      appBar: AppBar(
        backgroundColor: AppColors.surface,
        elevation: 0,
        leading: IconButton(
          icon: Icon(LucideIcons.arrowLeft, color: AppColors.textPrimary),
          onPressed: () {
            if (context.canPop()) {
              context.pop();
            } else {
              context.go('/profile');
            }
          },
        ),
        title: Text(
          "Payment Details",
          style: GoogleFonts.plusJakartaSans(
            fontSize: 18,
            color: AppColors.textPrimary,
          ),
        ),
        centerTitle: true,
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(24),
          children: [
            // Credit Card Mock
            Container(
              height: 200,
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(20),
                gradient: const LinearGradient(
                  colors: [Color(0xFF6D0FA5), Color(0xFF9D4EDD)],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                boxShadow: [
                  BoxShadow(
                    color: const Color(0xFF6D0FA5).withValues(alpha: 0.3),
                    blurRadius: 20,
                    offset: const Offset(0, 10),
                  ),
                ],
              ),
              padding: const EdgeInsets.all(24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        "MR. RIDEO CARD",
                        style: GoogleFonts.plusJakartaSans(
                          fontSize: 12,
                          letterSpacing: 1.5,
                          color: Colors.white70,
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.2),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: Colors.white30),
                        ),
                        child: Text(
                          "COMING SOON",
                          style: GoogleFonts.plusJakartaSans(
                            fontSize: 10,
                            fontWeight: FontWeight.w700,
                            color: Colors.white,
                            letterSpacing: 1.0,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const Spacer(),
                  Text(
                    "COMING SOON",
                    style: GoogleFonts.shareTechMono(
                      fontSize: 22,
                      color: Colors.white.withValues(alpha: 0.9),
                      letterSpacing: 2.0,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    "Digital Co-branded Card & Instant Cashback Rewards",
                    style: GoogleFonts.plusJakartaSans(
                      fontSize: 11,
                      color: Colors.white.withValues(alpha: 0.75),
                    ),
                  ),
                  const Spacer(),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            "CARD HOLDER",
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 9,
                              color: Colors.white.withValues(alpha: 0.5),
                            ),
                          ),
                          Text(
                            "ANUBHAV TRIPATHI",
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 14,
                              color: Colors.white,
                            ),
                          ),
                        ],
                      ),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            "EXPIRES",
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 9,
                              color: Colors.white.withValues(alpha: 0.5),
                            ),
                          ),
                          Text(
                            "09/29",
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 14,
                              color: Colors.white,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 32),
            
            // Auto Refill Switch
            GlassCard(
              padding: const EdgeInsets.all(16),
              child: Row(
                children: [
                  Icon(LucideIcons.refreshCw, color: AppColors.textPrimary),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          "Auto-Refill Wallet",
                          style: GoogleFonts.plusJakartaSans(
                            fontSize: 14,
                            color: AppColors.textPrimary,
                          ),
                        ),
                        Text(
                          "Refill ₹200 automatically when balance drops below ₹100",
                          style: GoogleFonts.plusJakartaSans(
                            fontSize: 11,
                            color: AppColors.textMuted,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Switch(
                    value: _autoRefill,
                    activeThumbColor: AppColors.primary,
                    onChanged: (val) {
                      setState(() => _autoRefill = val);
                    },
                  ),
                ],
              ),
            ),
            const SizedBox(height: 32),
            
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  "Saved Payment Methods",
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 16,
                    color: AppColors.textPrimary,
                  ),
                ),
                TextButton.icon(
                  onPressed: () => _showAddMethodSheet(context),
                  icon: Icon(LucideIcons.plus, size: 16, color: AppColors.textPrimary),
                  label: Text(
                    "Add New",
                    style: GoogleFonts.plusJakartaSans(
                      color: AppColors.textPrimary,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            
            ListView.separated(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: methods.length,
              separatorBuilder: (context, index) => const SizedBox(height: 12),
              itemBuilder: (context, index) {
                final method = methods[index];
                return ListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
                  tileColor: AppColors.surfaceCard.withValues(alpha: 0.3),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  leading: CircleAvatar(
                    backgroundColor: AppColors.textPrimary.withValues(alpha: 0.1),
                    child: Icon(
                      method.type == 'card' ? LucideIcons.creditCard : LucideIcons.wallet,
                      color: AppColors.textPrimary,
                      size: 20,
                    ),
                  ),
                  title: Text(
                    method.label,
                    style: GoogleFonts.plusJakartaSans(
                      fontSize: 14,
                      color: AppColors.textPrimary,
                    ),
                  ),
                  trailing: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (method.isDefault)
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                          decoration: BoxDecoration(
                            color: AppColors.success.withValues(alpha: 0.15),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Text(
                            "Default",
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 11,
                              color: AppColors.success,
                            ),
                          ),
                        ),
                      const SizedBox(width: 8),
                      IconButton(
                        icon: Icon(LucideIcons.trash2, color: AppColors.error, size: 18),
                        onPressed: () {
                          ref.read(paymentMethodsProvider.notifier).deleteMethod(method.id);
                        },
                      ),
                    ],
                  ),
                  onTap: () {
                    ref.read(paymentMethodsProvider.notifier).setDefault(method.id);
                  },
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}

// 4. Security & SOS Contacts Screen
class SecuritySosScreen extends ConsumerStatefulWidget {
  const SecuritySosScreen({super.key});

  @override
  ConsumerState<SecuritySosScreen> createState() => _SecuritySosScreenState();
}

class _SecuritySosScreenState extends ConsumerState<SecuritySosScreen> {
  bool _shareStatus = true;
  bool _enablePin = false;
  bool _biometric = false;
  
  final nameController = TextEditingController();
  final phoneController = TextEditingController();
  bool _showAddForm = false;

  void _addContact() {
    final name = nameController.text.trim();
    final phone = phoneController.text.trim();
    if (name.isNotEmpty && phone.isNotEmpty) {
      ref.read(sosContactsProvider.notifier).addContact(name, phone);
      nameController.clear();
      phoneController.clear();
      setState(() => _showAddForm = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text("Emergency Contact Saved!", style: GoogleFonts.plusJakartaSans(color: Colors.white)),
          backgroundColor: AppColors.success,
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final contacts = ref.watch(sosContactsProvider);

    return Scaffold(
      backgroundColor: AppColors.surface,
      appBar: AppBar(
        backgroundColor: AppColors.surface,
        elevation: 0,
        leading: IconButton(
          icon: Icon(LucideIcons.arrowLeft, color: AppColors.textPrimary),
          onPressed: () {
            if (context.canPop()) {
              context.pop();
            } else {
              context.go('/profile');
            }
          },
        ),
        title: Text(
          "Security & SOS Settings",
          style: GoogleFonts.plusJakartaSans(
            fontSize: 18,
            fontWeight: FontWeight.w500,
            color: AppColors.textPrimary,
          ),
        ),
        centerTitle: true,
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(24),
          children: [
            // Warning/Information Banner
            GlassCard(
              padding: const EdgeInsets.all(16),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Icon(LucideIcons.shieldAlert, color: AppColors.primary, size: 24),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          "Emergency SOS Assistance",
                          style: GoogleFonts.plusJakartaSans(
                            fontSize: 14,
                            fontWeight: FontWeight.w500,
                            color: AppColors.textPrimary,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          "In an emergency, tapping the SOS button will notify your emergency contacts and share your real-time tracking details.",
                          style: GoogleFonts.plusJakartaSans(
                            fontSize: 12,
                            fontWeight: FontWeight.w500,
                            color: AppColors.textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 32),
            
            // SOS Contacts Section
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  "SOS Contacts",
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 16,
                    fontWeight: FontWeight.w500,
                    color: AppColors.textPrimary,
                  ),
                ),
                TextButton.icon(
                  onPressed: () {
                    setState(() => _showAddForm = !_showAddForm);
                  },
                  icon: Icon(_showAddForm ? LucideIcons.x : LucideIcons.plus, size: 16, color: AppColors.primary),
                  label: Text(
                    _showAddForm ? "Cancel" : "Add New",
                    style: GoogleFonts.plusJakartaSans(
                      fontWeight: FontWeight.w500,
                      color: AppColors.primary,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            
            if (_showAddForm) ...[
              GlassCard(
                padding: const EdgeInsets.all(16),
                child: Column(
                  children: [
                    TextField(
                      controller: nameController,
                      decoration: const InputDecoration(
                        hintText: "Contact Name (e.g. Mom)",
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: phoneController,
                      decoration: const InputDecoration(
                        hintText: "Mobile Number (e.g. +91 99999 88888)",
                      ),
                      keyboardType: TextInputType.phone,
                    ),
                    const SizedBox(height: 16),
                    PrimaryButton(
                      onPressed: _addContact,
                      text: "Save Contact",
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
            ],
            
            ListView.separated(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: contacts.length,
              separatorBuilder: (context, index) => const SizedBox(height: 12),
              itemBuilder: (context, index) {
                final contact = contacts[index];
                return ListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
                  tileColor: AppColors.surfaceCard.withValues(alpha: 0.3),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  leading: CircleAvatar(
                    backgroundColor: AppColors.primary.withValues(alpha: 0.1),
                    child: Text(
                      contact.name.substring(0, 1).toUpperCase(),
                      style: GoogleFonts.plusJakartaSans(
                        color: AppColors.primary,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ),
                  title: Text(
                    contact.name,
                    style: GoogleFonts.plusJakartaSans(
                      fontSize: 14,
                      fontWeight: FontWeight.w500,
                      color: AppColors.textPrimary,
                    ),
                  ),
                  subtitle: Text(
                    contact.phone,
                    style: GoogleFonts.plusJakartaSans(
                      fontSize: 12,
                      fontWeight: FontWeight.w500,
                      color: AppColors.textMuted,
                    ),
                  ),
                  trailing: IconButton(
                    icon: Icon(LucideIcons.trash2, color: AppColors.error, size: 18),
                    onPressed: () {
                      ref.read(sosContactsProvider.notifier).removeContact(contact.id);
                    },
                  ),
                );
              },
            ),
            const SizedBox(height: 32),
            
            // Security Preferences Toggles
            Text(
              "Security Options",
              style: GoogleFonts.plusJakartaSans(
                fontSize: 16,
                fontWeight: FontWeight.w500,
                color: AppColors.textPrimary,
              ),
            ),
            const SizedBox(height: 16),
            
            _buildPreferenceToggle(
              icon: LucideIcons.share2,
              title: "Auto-Share Ride Details",
              subtitle: "Automatically share trip location with SOS contacts on ride start",
              value: _shareStatus,
              onChanged: (val) => setState(() => _shareStatus = val),
            ),
            const SizedBox(height: 12),
            _buildPreferenceToggle(
              icon: LucideIcons.key,
              title: "Ride Verification PIN",
              subtitle: "Require typing 4-digit PIN sent via SMS before driver boards",
              value: _enablePin,
              onChanged: (val) => setState(() => _enablePin = val),
            ),
            const SizedBox(height: 12),
            _buildPreferenceToggle(
              icon: LucideIcons.fingerprint,
              title: "Biometric Authentication",
              subtitle: "Unlock ride management & billing details with biometric scan",
              value: _biometric,
              onChanged: (val) => setState(() => _biometric = val),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildPreferenceToggle({
    required IconData icon,
    required String title,
    required String subtitle,
    required bool value,
    required ValueChanged<bool> onChanged,
  }) {
    return GlassCard(
      padding: const EdgeInsets.all(16),
      child: Row(
        children: [
          Icon(icon, color: AppColors.primary),
          const SizedBox(width: 16),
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
                Text(
                  subtitle,
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 11,
                    fontWeight: FontWeight.w500,
                    color: AppColors.textMuted,
                  ),
                ),
              ],
            ),
          ),
          Switch(
            value: value,
            activeThumbColor: AppColors.primary,
            onChanged: onChanged,
          ),
        ],
      ),
    );
  }
}

// 5. Help & Customer Care Screen
class HelpSupportScreen extends ConsumerStatefulWidget {
  const HelpSupportScreen({super.key});

  @override
  ConsumerState<HelpSupportScreen> createState() => _HelpSupportScreenState();
}

class _HelpSupportScreenState extends ConsumerState<HelpSupportScreen> {
  final List<Map<String, String>> _faqs = [
    {
      "q": "How do I check my driver details?",
      "a": "Once a driver matches with your ride request, their details including photo, name, rating, vehicle license plate number, and estimated arrival time will be displayed on the tracking map screen."
    },
    {
      "q": "What is the cancellation policy?",
      "a": "You can cancel your ride request for free before a driver accepts. A minor cancellation fee may apply if you cancel more than 2 minutes after a driver has been matched, to compensate the driver's fuel and time."
    },
    {
      "q": "My payment failed. What should I do?",
      "a": "If your payment fails but the money was deducted, it will be automatically refunded to your original source of payment within 3-5 business days. You can also contact support below."
    },
  ];

  String _selectedCategory = "Fare / Payment Issue";
  final ticketMessageController = TextEditingController();

  void _submitTicket() {
    final msg = ticketMessageController.text.trim();
    if (msg.isNotEmpty) {
      ref.read(supportTicketsProvider.notifier).raiseTicket(_selectedCategory, msg);
      ticketMessageController.clear();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text("Support ticket submitted!", style: GoogleFonts.plusJakartaSans(color: Colors.white)),
          backgroundColor: AppColors.success,
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final tickets = ref.watch(supportTicketsProvider);

    return Scaffold(
      backgroundColor: AppColors.surface,
      appBar: AppBar(
        backgroundColor: AppColors.surface,
        elevation: 0,
        leading: IconButton(
          icon: Icon(LucideIcons.arrowLeft, color: AppColors.textPrimary),
          onPressed: () {
            if (context.canPop()) {
              context.pop();
            } else {
              context.go('/profile');
            }
          },
        ),
        title: Text(
          "Help & Customer Care",
          style: GoogleFonts.plusJakartaSans(
            fontSize: 18,
            color: AppColors.textPrimary,
          ),
        ),
        centerTitle: true,
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(24),
          children: [
            // FAQs
            Text(
              "Frequently Asked Questions",
              style: GoogleFonts.plusJakartaSans(
                fontSize: 16,
                color: AppColors.textPrimary,
              ),
            ),
            const SizedBox(height: 12),
            ListView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: _faqs.length,
              itemBuilder: (context, index) {
                final faq = _faqs[index];
                return Padding(
                  padding: const EdgeInsets.only(bottom: 12.0),
                  child: Theme(
                    data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
                    child: ExpansionTile(
                      backgroundColor: AppColors.surfaceCard.withValues(alpha: 0.3),
                      collapsedBackgroundColor: AppColors.surfaceCard.withValues(alpha: 0.3),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                      collapsedShape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                      title: Text(
                        faq['q']!,
                        style: GoogleFonts.plusJakartaSans(
                          fontSize: 14,
                          color: AppColors.textPrimary,
                        ),
                      ),
                      children: [
                        Padding(
                          padding: const EdgeInsets.only(left: 16.0, right: 16.0, bottom: 16.0),
                          child: Text(
                            faq['a']!,
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 12,
                              color: AppColors.textSecondary,
                              height: 1.5,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
            const SizedBox(height: 32),
            
            // Raise a ticket form
            Text(
              "Raise a Support Ticket",
              style: GoogleFonts.plusJakartaSans(
                fontSize: 16,
                color: AppColors.textPrimary,
              ),
            ),
            const SizedBox(height: 12),
            GlassCard(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    "Select Category",
                    style: GoogleFonts.plusJakartaSans(
                      fontSize: 12,
                      color: AppColors.textSecondary,
                    ),
                  ),
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    dropdownColor: AppColors.surface,
                    initialValue: _selectedCategory,
                    decoration: InputDecoration(
                      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    items: [
                      "Fare / Payment Issue",
                      "Driver Behavior",
                      "Lost Item",
                      "App Technical Issue",
                    ].map((cat) {
                      return DropdownMenuItem(
                        value: cat,
                        child: Text(cat, style: GoogleFonts.plusJakartaSans(fontSize: 14, color: AppColors.textPrimary)),
                      );
                    }).toList(),
                    onChanged: (val) {
                      if (val != null) {
                        setState(() => _selectedCategory = val);
                      }
                    },
                  ),
                  const SizedBox(height: 16),
                  Text(
                    "Tell us what happened",
                    style: GoogleFonts.plusJakartaSans(
                      fontSize: 12,
                      color: AppColors.textSecondary,
                    ),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: ticketMessageController,
                    maxLines: 4,
                    decoration: const InputDecoration(
                      hintText: "Describe your issue in detail...",
                    ),
                  ),
                  const SizedBox(height: 16),
                  PrimaryButton(
                    onPressed: _submitTicket,
                    text: "Submit Support Request",
                  ),
                ],
              ),
            ),
            const SizedBox(height: 32),
            
            // Past Tickets List
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  "Your Support Tickets",
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 16,
                    color: AppColors.textPrimary,
                  ),
                ),
                IconButton(
                  icon: Icon(LucideIcons.refreshCw, size: 16, color: AppColors.textSecondary),
                  onPressed: () => ref.read(supportTicketsProvider.notifier).fetchTickets(),
                  tooltip: "Refresh tickets",
                ),
              ],
            ),
            const SizedBox(height: 12),
            tickets.isEmpty
                ? Center(
                    child: Padding(
                      padding: const EdgeInsets.all(16.0),
                      child: Text(
                        "No past support requests.",
                        style: GoogleFonts.plusJakartaSans(color: AppColors.textMuted),
                      ),
                    ),
                  )
                : ListView.separated(
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    itemCount: tickets.length,
                    separatorBuilder: (context, index) => const SizedBox(height: 12),
                    itemBuilder: (context, index) {
                      final ticket = tickets[index];
                      final isPending = ticket.status.toLowerCase() == "pending" || ticket.status.toLowerCase() == "open";

                      final parts = ticket.message.split('--- [Admin Support Reply] ---');
                      final userMsg = parts[0].trim();
                      final adminReplies = parts.length > 1
                          ? parts.sublist(1).map((p) => p.trim()).where((p) => p.isNotEmpty).toList()
                          : <String>[];

                      return Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          color: AppColors.surfaceCard.withValues(alpha: 0.4),
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: AppColors.border.withValues(alpha: 0.6)),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Expanded(
                                  child: Text(
                                    ticket.category,
                                    style: GoogleFonts.plusJakartaSans(
                                      fontSize: 14,
                                      fontWeight: FontWeight.bold,
                                      color: AppColors.textPrimary,
                                    ),
                                  ),
                                ),
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                  decoration: BoxDecoration(
                                    color: isPending 
                                      ? AppColors.primary.withValues(alpha: 0.15)
                                      : AppColors.success.withValues(alpha: 0.15),
                                    borderRadius: BorderRadius.circular(8),
                                  ),
                                  child: Text(
                                    ticket.status,
                                    style: GoogleFonts.plusJakartaSans(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w600,
                                      color: isPending ? AppColors.primary : AppColors.success,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            Text(
                              userMsg,
                              style: GoogleFonts.plusJakartaSans(
                                fontSize: 13,
                                color: AppColors.textSecondary,
                              ),
                            ),
                            for (final adminReply in adminReplies) ...[
                              const SizedBox(height: 10),
                              Container(
                                padding: const EdgeInsets.all(12),
                                decoration: BoxDecoration(
                                  color: AppColors.primary.withValues(alpha: 0.1),
                                  borderRadius: BorderRadius.circular(12),
                                  border: Border.all(color: AppColors.primary.withValues(alpha: 0.3)),
                                ),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        Icon(LucideIcons.messageSquare, size: 14, color: AppColors.primary),
                                        const SizedBox(width: 6),
                                        Text(
                                          "Admin Support Reply",
                                          style: GoogleFonts.plusJakartaSans(
                                            fontSize: 12,
                                            fontWeight: FontWeight.bold,
                                            color: AppColors.primary,
                                          ),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 6),
                                    Text(
                                      adminReply,
                                      style: GoogleFonts.plusJakartaSans(
                                        fontSize: 13,
                                        color: AppColors.textPrimary,
                                        height: 1.4,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                            const SizedBox(height: 8),
                            Text(
                              "${ticket.id} • ${ticket.date}",
                              style: GoogleFonts.plusJakartaSans(
                                fontSize: 10,
                                color: AppColors.textMuted,
                              ),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
          ],
        ),
      ),
    );
  }
}

class _GradientBorderPainter extends CustomPainter {
  final LinearGradient gradient;
  final double strokeWidth;
  final double borderRadius;

  _GradientBorderPainter({
    required this.gradient,
    required this.strokeWidth,
    required this.borderRadius,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final RRect rrect = RRect.fromRectAndRadius(
      rect.deflate(strokeWidth / 2),
      Radius.circular(borderRadius - strokeWidth / 2),
    );

    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeWidth
      ..shader = gradient.createShader(rect);

    canvas.drawRRect(rrect, paint);
  }

  @override
  bool shouldRepaint(_GradientBorderPainter oldDelegate) {
    return oldDelegate.gradient != gradient ||
        oldDelegate.strokeWidth != strokeWidth ||
        oldDelegate.borderRadius != borderRadius;
  }
}
