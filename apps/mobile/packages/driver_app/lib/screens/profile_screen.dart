import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:image_cropper/image_cropper.dart';
import 'package:image_picker/image_picker.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shared/shared.dart';

import '../providers/driver_state_providers.dart';
import '../providers/theme_provider.dart';

class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({super.key});

  ImageProvider _getAvatarImage(String? url) {
    if (url != null && (url.startsWith('data:image') || url.startsWith('data:application'))) {
      try {
        final commaIdx = url.indexOf(',');
        final base64Data = commaIdx != -1 ? url.substring(commaIdx + 1) : url;
        return MemoryImage(base64Decode(base64Data));
      } catch (_) {}
    }
    if (url != null && (url.startsWith('http://') || url.startsWith('https://'))) {
      return NetworkImage(url);
    }
    if (url != null && url.isNotEmpty) {
      try {
        final file = File(url);
        if (file.existsSync()) {
          return FileImage(file);
        }
      } catch (_) {}
    }
    return const NetworkImage("https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150");
  }

  void _showPhotoUploadOptions(BuildContext context, WidgetRef ref) {
    showModalBottomSheet(
      context: context,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (sheetCtx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20.0, vertical: 16.0),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(
                    color: AppColors.border,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              const SizedBox(height: 16),
              Text(
                "Update Profile Photo",
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 16,
                  fontWeight: FontWeight.w400,
                  color: AppColors.textPrimary,
                ),
              ),
              const SizedBox(height: 16),
              ListTile(
                leading: Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: AppColors.primary.withValues(alpha: 0.1),
                    shape: BoxShape.circle,
                  ),
                  child: Icon(LucideIcons.image, color: AppColors.primary, size: 20),
                ),
                title: Text(
                  "Choose from Gallery",
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 14,
                    color: AppColors.textPrimary,
                  ),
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
                leading: Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: AppColors.primary.withValues(alpha: 0.1),
                    shape: BoxShape.circle,
                  ),
                  child: Icon(LucideIcons.camera, color: AppColors.primary, size: 20),
                ),
                title: Text(
                  "Take a Photo",
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 14,
                    color: AppColors.textPrimary,
                  ),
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

      if (image == null) return;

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
        final fileName = 'driver_avatar_${DateTime.now().millisecondsSinceEpoch}.jpg';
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

      ref.read(driverStateProvider.notifier).updateAvatarUrl(newAvatarUrl);

      if (dialogContext != null && dialogContext!.mounted) {
        Navigator.of(dialogContext!).pop();
      }

      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text("Profile photo updated successfully!")),
        );
      }
    } catch (e) {
      debugPrint("Error picking/uploading photo: $e");
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text("Failed to update photo: $e")),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    ref.watch(themeProvider);
    final state = ref.watch(driverStateProvider);

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        automaticallyImplyLeading: false,
        centerTitle: true,
        title: Text(
          "Driver Profile",
          style: GoogleFonts.plusJakartaSans(
            fontSize: 18,
            fontWeight: FontWeight.w500,
            color: AppColors.textPrimary,
          ),
        ),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 10.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // 1. Profile Avatar & Name
              Center(
                child: Stack(
                  alignment: Alignment.bottomRight,
                  children: [
                    GestureDetector(
                      onTap: () => _showPhotoUploadOptions(context, ref),
                      child: CircleAvatar(
                        radius: 44,
                        backgroundColor: AppColors.surfaceCard,
                        backgroundImage: state.avatarUrl != null && state.avatarUrl!.isNotEmpty
                            ? _getAvatarImage(state.avatarUrl)
                            : null,
                        child: (state.avatarUrl == null || state.avatarUrl!.isEmpty)
                            ? Icon(
                                LucideIcons.user,
                                color: AppColors.primary.withValues(alpha: 0.8),
                                size: 48,
                              )
                            : null,
                      ),
                    ),
                    GestureDetector(
                      onTap: () => _showPhotoUploadOptions(context, ref),
                      child: Container(
                        padding: const EdgeInsets.all(6),
                        decoration: const BoxDecoration(
                          color: AppColors.primary,
                          shape: BoxShape.circle,
                        ),
                        child: const Icon(LucideIcons.camera, color: Colors.white, size: 14),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 10),
              Center(
                child: Text(
                  state.driverName ?? state.riderName ?? "Driver Partner",
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 18,
                    fontWeight: FontWeight.w500,
                    color: AppColors.textPrimary,
                  ),
                ),
              ),
              const SizedBox(height: 3),
              Center(
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                  decoration: BoxDecoration(
                    color: AppColors.success.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: AppColors.success.withValues(alpha: 0.3)),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(LucideIcons.shieldCheck, color: AppColors.success, size: 13),
                      const SizedBox(width: 5),
                      Text(
                        "KYC Verified",
                        style: GoogleFonts.plusJakartaSans(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w500,
                          color: AppColors.success,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 16),

              // 2. Quick Performance Metrics Row
              Row(
                children: [
                  _buildStatTile("Rating", "4.9 ⭐", LucideIcons.star, Colors.amber),
                  const SizedBox(width: 8),
                  _buildStatTile("Trips", "1,420+", LucideIcons.car, AppColors.primary),
                  const SizedBox(width: 8),
                  _buildStatTile("Acceptance", "98%", LucideIcons.checkCircle2, AppColors.success),
                ],
              ),
              const SizedBox(height: 16),

              // 3. Personal Information
              _buildSectionHeader("PERSONAL INFORMATION"),
              const SizedBox(height: 6),
              GlassCard(
                borderRadius: 14,
                padding: const EdgeInsets.symmetric(horizontal: 14.0, vertical: 12.0),
                child: Column(
                  children: [
                    _buildInfoRow("Phone Number", "+91 98765 43210"),
                    const SizedBox(height: 10),
                    _buildInfoRow("Email Address", "driver.partner@mrrideo.com"),
                    const SizedBox(height: 10),
                    _buildInfoRow("Operating City", state.locationLabel),
                    const SizedBox(height: 10),
                    _buildInfoRow("Emergency Contact", "+91 98123 45678"),
                  ],
                ),
              ),
              const SizedBox(height: 16),

              // 4. Personal & Vehicle Info Card
              _buildSectionHeader("VEHICLE DETAILS"),
              const SizedBox(height: 6),
              GlassCard(
                borderRadius: 14,
                padding: const EdgeInsets.symmetric(horizontal: 14.0, vertical: 12.0),
                child: Column(
                  children: [
                    _buildInfoRow("Vehicle Model", state.vehicleModel ?? "Tata Nexon EV"),
                    const SizedBox(height: 10),
                    _buildInfoRow("License Plate", state.vehicleNumber ?? "UP32-AB-9999"),
                    const SizedBox(height: 10),
                    _buildInfoRow("Category", "Comfort SUV"),
                    const SizedBox(height: 10),
                    _buildInfoRow("Fuel & Year", "Electric (EV) · 2023"),
                  ],
                ),
              ),
              const SizedBox(height: 16),

              // 5. Document Status
              _buildSectionHeader("UPLOADED DOCUMENTS"),
              const SizedBox(height: 6),
              GlassCard(
                borderRadius: 14,
                padding: const EdgeInsets.symmetric(horizontal: 14.0, vertical: 12.0),
                child: Column(
                  children: [
                    _buildDocStatusRow("Driving License", "DL-0420220091812", true),
                    const SizedBox(height: 10),
                    _buildDocStatusRow("Aadhaar Card", "XXXX-XXXX-8821", true),
                    const SizedBox(height: 10),
                    _buildDocStatusRow("Vehicle Insurance", "Exp Nov 2027", true),
                    const SizedBox(height: 10),
                    _buildDocStatusRow("Registration (RC)", "Commercial Permit", true),
                    const SizedBox(height: 10),
                    _buildDocStatusRow("Pollution (PUC)", "Exp Oct 2026", true),
                  ],
                ),
              ),
              const SizedBox(height: 20),

              // 6. Version & Company Footer
              Center(
                child: Column(
                  children: [
                    Text(
                      "Mr. Rideo Driver v1.9",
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
              const SizedBox(height: 12),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildStatTile(String label, String value, IconData icon, Color iconColor) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
        decoration: BoxDecoration(
          color: AppColors.surface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppColors.border),
        ),
        child: Column(
          children: [
            Icon(icon, color: iconColor, size: 16),
            const SizedBox(width: 4),
            Text(
              value,
              style: GoogleFonts.plusJakartaSans(
                fontSize: 13.5,
                fontWeight: FontWeight.w500,
                color: AppColors.textPrimary,
              ),
            ),
            Text(
              label,
              style: GoogleFonts.plusJakartaSans(
                fontSize: 10.5,
                fontWeight: FontWeight.w500,
                color: AppColors.textSecondary,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSectionHeader(String title) {
    return Text(
      title,
      style: GoogleFonts.plusJakartaSans(
        fontSize: 11.5,
        fontWeight: FontWeight.w500,
        color: AppColors.textSecondary,
        letterSpacing: 1.2,
      ),
    );
  }

  Widget _buildInfoRow(String label, String value) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          label,
          style: GoogleFonts.plusJakartaSans(
            fontSize: 12.5,
            color: AppColors.textSecondary,
          ),
        ),
        Text(
          value,
          style: GoogleFonts.plusJakartaSans(
            fontSize: 12.5,
            fontWeight: FontWeight.w500,
            color: AppColors.textPrimary,
          ),
        ),
      ],
    );
  }

  Widget _buildDocStatusRow(String label, String detail, bool isVerified) {
    return Row(
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                label,
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 12.5,
                  fontWeight: FontWeight.w500,
                  color: AppColors.textPrimary,
                ),
              ),
              Text(
                detail,
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 10.5,
                  color: AppColors.textSecondary,
                ),
              ),
            ],
          ),
        ),
        Row(
          children: [
            Icon(LucideIcons.checkCircle2, color: AppColors.success, size: 14),
            const SizedBox(width: 4),
            Text(
              "Verified",
              style: GoogleFonts.plusJakartaSans(
                fontSize: 11.5,
                fontWeight: FontWeight.w500,
                color: AppColors.success,
              ),
            ),
          ],
        ),
      ],
    );
  }
}
