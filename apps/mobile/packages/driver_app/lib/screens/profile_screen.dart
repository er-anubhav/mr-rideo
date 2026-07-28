import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:shared/shared.dart';

import '../providers/driver_state_providers.dart';
import '../providers/theme_provider.dart';

class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({super.key});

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
            fontWeight: FontWeight.w400,
            color: AppColors.textPrimary,
          ),
        ),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 24.0, vertical: 16.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // 1. Profile Avatar & Name
              Center(
                child: Stack(
                  alignment: Alignment.bottomRight,
                  children: [
                    CircleAvatar(
                      radius: 50,
                      backgroundColor: AppColors.surfaceCard,
                      child: Icon(
                        LucideIcons.user,
                        color: AppColors.primary.withValues(alpha: 0.8),
                        size: 56,
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.all(6),
                      decoration: const BoxDecoration(
                        color: AppColors.primary,
                        shape: BoxShape.circle,
                      ),
                      child: const Icon(LucideIcons.camera, color: Colors.white, size: 16),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              Center(
                child: Text(
                  state.riderName ?? "Vikram Singh",
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 20,
                    fontWeight: FontWeight.w400,
                    color: AppColors.textPrimary,
                  ),
                ),
              ),
              const SizedBox(height: 4),
              Center(
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                  decoration: BoxDecoration(
                    color: AppColors.success.withOpacity(0.1),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: AppColors.success.withOpacity(0.3)),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(LucideIcons.shieldCheck, color: AppColors.success, size: 14),
                      const SizedBox(width: 6),
                      Text(
                        "KYC Verified",
                        style: GoogleFonts.plusJakartaSans(
                          fontSize: 12,
                          color: AppColors.success,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 32),

              // 2. Personal & Vehicle Info Card
              _buildSectionHeader("VEHICLE DETAILS"),
              const SizedBox(height: 12),
              GlassCard(
                borderRadius: 20,
                padding: const EdgeInsets.all(20.0),
                child: Column(
                  children: [
                    _buildInfoRow("Vehicle Model", state.vehicleModel ?? "Tata Nexon EV"),
                    const SizedBox(height: 16),
                    _buildInfoRow("License Plate", state.vehicleNumber ?? "UP32-AB-9999"),
                    const SizedBox(height: 16),
                    _buildInfoRow("Fuel Type", "Electric (EV)"),
                  ],
                ),
              ),
              const SizedBox(height: 28),

              // 3. Document Status
              _buildSectionHeader("UPLOADED DOCUMENTS"),
              const SizedBox(height: 12),
              GlassCard(
                borderRadius: 20,
                padding: const EdgeInsets.all(20.0),
                child: Column(
                  children: [
                    _buildDocStatusRow("Driving License", true),
                    const SizedBox(height: 16),
                    _buildDocStatusRow("Aadhaar Card", true),
                    const SizedBox(height: 16),
                    _buildDocStatusRow("Vehicle Insurance", true),
                    const SizedBox(height: 16),
                    _buildDocStatusRow("Registration Certificate (RC)", true),
                  ],
                ),
              ),
              const SizedBox(height: 20),

              // 4. Help & Support
              ElevatedButton.icon(
                onPressed: () => _showDriverHelpModal(context),
                icon: const Icon(LucideIcons.helpCircle, size: 18, color: Colors.white),
                label: Text(
                  "HELP & CUSTOMER CARE",
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 14,
                    fontWeight: FontWeight.w400,
                    color: Colors.white,
                  ),
                ),
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.primary,
                  minimumSize: const Size.fromHeight(50),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                ),
              ),
              const SizedBox(height: 16),

              // 5. Logout / Exit
              OutlinedButton(
                onPressed: () {
                  ref.read(driverStateProvider.notifier).toggleDutyStatus();
                  context.go('/auth/phone');
                },
                style: OutlinedButton.styleFrom(
                  side: BorderSide(color: AppColors.error),
                  minimumSize: const Size.fromHeight(50),
                  foregroundColor: AppColors.error,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                ),
                child: const Text("LOG OUT"),
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _showDriverHelpModal(BuildContext context) {
    final ticketController = TextEditingController();
    String category = "PAYOUT";
    bool isSubmitting = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (sheetCtx) => StatefulBuilder(
        builder: (ctx, setSheetState) => Padding(
          padding: EdgeInsets.only(
            bottom: MediaQuery.of(sheetCtx).viewInsets.bottom + 20,
            top: 20,
            left: 24,
            right: 24,
          ),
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
              Row(
                children: [
                  Icon(LucideIcons.headphones, color: AppColors.primary, size: 22),
                  const SizedBox(width: 10),
                  Text(
                    "Driver Customer Care",
                    style: GoogleFonts.plusJakartaSans(
                      fontSize: 18,
                      fontWeight: FontWeight.w400,
                      color: AppColors.textPrimary,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Text(
                "Raise an inquiry directly to Mr. Rideo Admin Support team.",
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 13,
                  color: AppColors.textSecondary,
                ),
              ),
              const SizedBox(height: 16),
              Text(
                "Issue Category",
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 12,
                  fontWeight: FontWeight.w400,
                  color: AppColors.textSecondary,
                ),
              ),
              const SizedBox(height: 6),
              DropdownButtonFormField<String>(
                value: category,
                decoration: InputDecoration(
                  filled: true,
                  fillColor: AppColors.surfaceCard,
                  isDense: true,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                    borderSide: BorderSide(color: AppColors.border),
                  ),
                ),
                dropdownColor: AppColors.surfaceCard,
                style: GoogleFonts.plusJakartaSans(color: AppColors.textPrimary, fontSize: 14),
                items: const [
                  DropdownMenuItem(value: "PAYOUT", child: Text("Payout & Wallet")),
                  DropdownMenuItem(value: "RIDE_INCIDENT", child: Text("Ride / Passenger Incident")),
                  DropdownMenuItem(value: "KYC_DOCS", child: Text("KYC & Document Status")),
                  DropdownMenuItem(value: "APP_ISSUE", child: Text("App Technical Issue")),
                ],
                onChanged: (val) {
                  if (val != null) setSheetState(() => category = val);
                },
              ),
              const SizedBox(height: 14),
              TextField(
                controller: ticketController,
                maxLines: 3,
                decoration: InputDecoration(
                  labelText: "Describe your issue or request",
                  labelStyle: GoogleFonts.plusJakartaSans(color: AppColors.textSecondary, fontSize: 13),
                  filled: true,
                  fillColor: AppColors.surfaceCard,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                    borderSide: BorderSide(color: AppColors.border),
                  ),
                ),
                style: GoogleFonts.plusJakartaSans(color: AppColors.textPrimary, fontSize: 14),
              ),
              const SizedBox(height: 20),
              SizedBox(
                width: double.infinity,
                height: 48,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppColors.primary,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  onPressed: isSubmitting
                      ? null
                      : () async {
                          final msg = ticketController.text.trim();
                          if (msg.isEmpty) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(content: Text("Please describe your issue")),
                            );
                            return;
                          }

                          setSheetState(() => isSubmitting = true);
                          try {
                            await ApiClient().post('/support/ticket', {
                              'category': category,
                              'subject': 'Driver Care: $category',
                              'message': msg,
                            });
                            if (sheetCtx.mounted) Navigator.pop(sheetCtx);
                            if (context.mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                const SnackBar(
                                  content: Text("Support ticket submitted to Admin team!"),
                                ),
                              );
                            }
                          } catch (e) {
                            setSheetState(() => isSubmitting = false);
                            if (context.mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(content: Text("Failed to submit ticket: $e")),
                              );
                            }
                          }
                        },
                  child: isSubmitting
                      ? const SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                        )
                      : Text(
                          "Submit to Admin",
                          style: GoogleFonts.plusJakartaSans(
                            fontSize: 15,
                            fontWeight: FontWeight.w400,
                            color: Colors.white,
                          ),
                        ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildSectionHeader(String title) {
    return Text(
      title,
      style: GoogleFonts.plusJakartaSans(
        fontSize: 12,
        fontWeight: FontWeight.w400,
        color: AppColors.textSecondary,
        letterSpacing: 1.5,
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
            fontSize: 14,
            color: AppColors.textSecondary,
          ),
        ),
        Text(
          value,
          style: GoogleFonts.plusJakartaSans(
            fontSize: 14,
            fontWeight: FontWeight.w400,
            color: AppColors.textPrimary,
          ),
        ),
      ],
    );
  }

  Widget _buildDocStatusRow(String label, bool isVerified) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          label,
          style: GoogleFonts.plusJakartaSans(
            fontSize: 14,
            color: AppColors.textPrimary,
          ),
        ),
        Row(
          children: [
            Icon(LucideIcons.check, color: AppColors.success, size: 16),
            const SizedBox(width: 6),
            Text(
              "Verified",
              style: GoogleFonts.plusJakartaSans(
                fontSize: 13,
                color: AppColors.success,
              ),
            ),
          ],
        ),
      ],
    );
  }
}
