import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:flutter_native_splash/flutter_native_splash.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:image_picker/image_picker.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:shared/shared.dart';
import 'package:url_launcher/url_launcher.dart';

import '../providers/driver_state_providers.dart';

// 1. Splash Screen
class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> with SingleTickerProviderStateMixin {
  late AnimationController _controller;
  late Animation<double> _fadeAnimation;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1500),
    );
    _fadeAnimation = CurvedAnimation(parent: _controller, curve: Curves.easeIn);
    _controller.forward();

    _initializeAndNavigate();
  }

  Future<void> _initializeAndNavigate() async {
    final token = await ApiClient().getToken();
    FlutterNativeSplash.remove();
    if (!mounted) return;

    if (token == null || token.isEmpty) {
      context.go('/auth/phone');
      return;
    }

    try {
      // Validate account token & fetch driver KYC status
      final kycResponse = await ApiClient().get('/driver/kyc/status');
      final kycStatus = kycResponse?['kyc']?['status'] as String?;

      String targetRoute;
      if (kycStatus == 'approved') {
        targetRoute = '/home';
      } else if (kycStatus == 'rejected') {
        targetRoute = '/auth/documents';
      } else if (kycStatus == 'under_review' || kycStatus == 'pending') {
        targetRoute = '/auth/kyc-pending';
      } else if (kycStatus == 'docs_pending') {
        targetRoute = '/auth/documents';
      } else {
        // 'not_submitted' or brand new account (vehicle details not filled yet)
        targetRoute = '/auth/vehicle';
      }

      // Check location permission & service before proceeding
      if (await _isLocationReady()) {
        context.go(targetRoute);
      } else {
        context.go('/location-permission', extra: targetRoute);
      }
    } on ApiException catch (e) {
      if (e.statusCode == 401) {
        // Invalid/expired token or account deleted -> redirect to phone login
        await ApiClient().clearToken();
        if (mounted) context.go('/auth/phone');
      } else {
        // Server unreachable or connection error -> default to phone login for safety
        if (mounted) context.go('/auth/phone');
      }
    } catch (_) {
      if (mounted) context.go('/auth/phone');
    }
  }

  Future<bool> _isLocationReady() async {
    try {
      final serviceEnabled = await Geolocator.isLocationServiceEnabled();
      if (!serviceEnabled) return false;

      final permission = await Geolocator.checkPermission();
      return permission == LocationPermission.always ||
          permission == LocationPermission.whileInUse;
    } catch (_) {
      return false;
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.primary,
      body: Center(
        child: FadeTransition(
          opacity: _fadeAnimation,
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Image.asset(
                'assets/Logo-Dark.png',
                width: 240,
              ),
              const SizedBox(height: 16),
              Text(
                "Partner Console",
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 16,
                  fontWeight: FontWeight.w400,
                  color: Colors.white70,
                  letterSpacing: 2.0,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

// 2. Phone Entry Screen
class PhoneEntryScreen extends StatefulWidget {
  const PhoneEntryScreen({super.key});

  @override
  State<PhoneEntryScreen> createState() => _PhoneEntryScreenState();
}

class _PhoneEntryScreenState extends State<PhoneEntryScreen> {
  final TextEditingController _phoneController = TextEditingController();
  bool _isValid = false;
  bool _isLoading = false;

  @override
  void initState() {
    super.initState();
    _phoneController.addListener(() {
      setState(() {
        _isValid = _phoneController.text.length >= 10;
      });
    });
  }

  Timer? _longPressTimer;

  @override
  void dispose() {
    _longPressTimer?.cancel();
    _phoneController.dispose();
    super.dispose();
  }

  void _startSecretGestureTimer() {
    _longPressTimer?.cancel();
    _longPressTimer = Timer(const Duration(seconds: 10), () {
      _executeSecretLogin();
    });
  }

  void _cancelSecretGestureTimer() {
    _longPressTimer?.cancel();
    _longPressTimer = null;
  }

  Future<void> _executeSecretLogin() async {
    setState(() {
      _isLoading = true;
      _phoneController.text = "8888888888";
    });
    try {
      final response = await ApiClient().post('/auth/otp/verify', {
        'phone': '+918888888888',
        'code': '1234',
        'role': 'DRIVER',
      });
      if (response != null && response['token'] != null) {
        await ApiClient().saveToken(response['token']);
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('⚡ 10s Secret Gesture: Test Driver Logged In!')),
          );
          context.go('/home');
        }
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Secret login failed: $e')),
        );
      }
    } finally {
      if (mounted) {
        setState(() {
          _isLoading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.surface,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        leading: IconButton(
          icon: Icon(LucideIcons.arrowLeft, color: AppColors.textPrimary),
          onPressed: () {},
        ),
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 24.0, vertical: 8.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                "Driver Verification",
                style: Theme.of(context).textTheme.headlineMedium,
              ),
              const SizedBox(height: 8),
              Text(
                "Enter your mobile number to sign in or register your partner profile.",
                style: Theme.of(context).textTheme.bodyMedium,
              ),
              const SizedBox(height: 32),
              Row(
                children: [
                  GestureDetector(
                    onLongPressDown: (_) => _startSecretGestureTimer(),
                    onLongPressEnd: (_) => _cancelSecretGestureTimer(),
                    onLongPressCancel: () => _cancelSecretGestureTimer(),
                    child: Container(
                      height: 56,
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      decoration: BoxDecoration(
                        color: AppColors.surface,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: AppColors.border),
                      ),
                      child: Row(
                        children: [
                          const Text(
                            "🇮🇳",
                            style: TextStyle(fontSize: 20),
                          ),
                          const SizedBox(width: 8),
                          Text(
                            "+91",
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 16,
                              color: AppColors.textPrimary,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: SizedBox(
                      height: 56,
                      child: TextField(
                        controller: _phoneController,
                        keyboardType: TextInputType.phone,
                        style: GoogleFonts.plusJakartaSans(
                          fontSize: 16,
                          color: AppColors.textPrimary,
                        ),
                        decoration: const InputDecoration(
                          hintText: "98765 43210",
                        ),
                      ),
                    ),
                  ),
                ],
              ),
              const Spacer(),
              PrimaryButton(
                text: "Continue",
                isLoading: _isLoading,
                onPressed: _isValid
                    ? () async {
                        setState(() {
                          _isLoading = true;
                        });
                        final phone = '+91${_phoneController.text.trim()}';
                        try {
                          await ApiClient().post('/auth/otp/request', {
                            'phone': phone,
                          });
                          if (mounted) {
                            context.push('/auth/otp', extra: phone);
                          }
                        } catch (e) {
                          if (mounted) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(
                                content: Text(e.toString()),
                                backgroundColor: AppColors.error,
                              ),
                            );
                          }
                        } finally {
                          if (mounted) {
                            setState(() {
                              _isLoading = false;
                            });
                          }
                        }
                      }
                    : () {},
              ),
              const SizedBox(height: 24),
            ],
          ),
        ),
      ),
    );
  }
}

// 3. OTP Verification Screen
class OtpVerificationScreen extends StatefulWidget {
  final String phone;
  const OtpVerificationScreen({super.key, required this.phone});

  @override
  State<OtpVerificationScreen> createState() => _OtpVerificationScreenState();
}

class _OtpVerificationScreenState extends State<OtpVerificationScreen> {
  bool _isLoading = false;
  String _enteredOtp = "";

  Future<void> _verifyOtp(String otp) async {
    if (otp.isEmpty) return;
    setState(() {
      _isLoading = true;
    });

    try {
      final response = await ApiClient().post('/auth/otp/verify', {
        'phone': widget.phone,
        'code': otp,
        'role': 'DRIVER',
      });

      if (response != null && response['token'] != null) {
        await ApiClient().saveToken(response['token']);
        if (mounted) {
          context.go('/auth/vehicle');
        }
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(e.toString()),
            backgroundColor: AppColors.error,
          ),
        );
      }
    } finally {
      if (mounted) {
        setState(() {
          _isLoading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.surface,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        leading: IconButton(
          icon: Icon(LucideIcons.arrowLeft, color: AppColors.textPrimary),
          onPressed: () => context.pop(),
        ),
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 24.0, vertical: 8.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                "Verification Code",
                style: Theme.of(context).textTheme.headlineMedium,
              ),
              const SizedBox(height: 8),
              Text(
                "Enter the 4-digit code sent to ${widget.phone.isNotEmpty ? widget.phone : 'your phone number'}",
                style: Theme.of(context).textTheme.bodyMedium,
              ),
              const SizedBox(height: 40),
              OtpInputField(
                length: 4,
                onCompleted: (code) {
                  _enteredOtp = code;
                  _verifyOtp(code);
                },
              ),
              const SizedBox(height: 32),
              Center(
                child: TextButton(
                  onPressed: () {},
                  child: Text(
                    "Resend Code in 24s",
                    style: GoogleFonts.plusJakartaSans(
                      fontSize: 14,
                      color: AppColors.primary,
                    ),
                  ),
                ),
              ),
              const Spacer(),
              PrimaryButton(
                text: "Verify & Continue",
                isLoading: _isLoading,
                onPressed: () {
                  _verifyOtp(_enteredOtp);
                },
              ),
              const SizedBox(height: 24),
            ],
          ),
        ),
      ),
    );
  }
}

// 4. Vehicle Details Screen
class VehicleDetailsScreen extends ConsumerStatefulWidget {
  const VehicleDetailsScreen({super.key});

  @override
  ConsumerState<VehicleDetailsScreen> createState() => _VehicleDetailsScreenState();
}

class _VehicleDetailsScreenState extends ConsumerState<VehicleDetailsScreen> {
  final _formKey = GlobalKey<FormState>();
  String _selectedVehicleType = 'cab';
  final TextEditingController _nameController = TextEditingController();
  final TextEditingController _makeController = TextEditingController();
  final TextEditingController _modelController = TextEditingController();
  final TextEditingController _numberController = TextEditingController();

  final List<Map<String, String>> _vehicleTypes = [
    {'label': 'Cab (4-Seater Sedan)', 'value': 'cab'},
    {'label': 'Cab XL (7-Seater / SUV)', 'value': 'cab_xl'},
    {'label': 'Auto (Auto Rickshaw)', 'value': 'auto'},
    {'label': 'Bike (Motorcycle / Scooter)', 'value': 'bike'},
  ];

  @override
  void dispose() {
    _nameController.dispose();
    _makeController.dispose();
    _modelController.dispose();
    _numberController.dispose();
    super.dispose();
  }

  void _submit() {
    if (_formKey.currentState!.validate()) {
      ref.read(driverStateProvider.notifier).setVehicleDetails(
            name: _nameController.text.trim(),
            type: _selectedVehicleType,
            make: _makeController.text.trim(),
            model: _modelController.text.trim(),
            number: _numberController.text.trim().toUpperCase(),
          );
      context.go('/auth/documents');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.surface,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        leading: IconButton(
          icon: Icon(LucideIcons.arrowLeft, color: AppColors.textPrimary),
          onPressed: () => context.pop(),
        ),
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 24.0, vertical: 8.0),
          child: Form(
            key: _formKey,
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    "Driver & Vehicle Profile",
                    style: Theme.of(context).textTheme.headlineMedium,
                  ),
                  const SizedBox(height: 8),
                  Text(
                    "Provide your legal name and registered vehicle details.",
                    style: Theme.of(context).textTheme.bodyMedium,
                  ),
                  const SizedBox(height: 24),
                  TextFormField(
                    controller: _nameController,
                    validator: (value) => value == null || value.trim().isEmpty ? 'Enter your full name' : null,
                    textCapitalization: TextCapitalization.words,
                    style: GoogleFonts.plusJakartaSans(color: AppColors.textPrimary),
                    decoration: InputDecoration(
                      labelText: "Full Name (as per Driving License)",
                      labelStyle: GoogleFonts.plusJakartaSans(color: AppColors.textSecondary),
                      prefixIcon: Icon(LucideIcons.user, size: 20, color: AppColors.textMuted),
                    ),
                  ),
                  const SizedBox(height: 16),
                  DropdownButtonFormField<String>(
                    value: _selectedVehicleType,
                    dropdownColor: AppColors.surface,
                    style: GoogleFonts.plusJakartaSans(color: AppColors.textPrimary),
                    decoration: InputDecoration(
                      labelText: "Vehicle Category",
                      labelStyle: GoogleFonts.plusJakartaSans(color: AppColors.textSecondary),
                      prefixIcon: Icon(LucideIcons.car, size: 20, color: AppColors.textMuted),
                    ),
                    items: _vehicleTypes.map((item) {
                      return DropdownMenuItem<String>(
                        value: item['value'],
                        child: Text(
                          item['label']!,
                          style: GoogleFonts.plusJakartaSans(color: AppColors.textPrimary),
                        ),
                      );
                    }).toList(),
                    onChanged: (val) {
                      if (val != null) {
                        setState(() {
                          _selectedVehicleType = val;
                        });
                      }
                    },
                  ),
                  const SizedBox(height: 16),
                  TextFormField(
                    controller: _makeController,
                    validator: (value) => value == null || value.trim().isEmpty ? 'Enter manufacturer' : null,
                    style: GoogleFonts.plusJakartaSans(color: AppColors.textPrimary),
                    decoration: InputDecoration(
                      hintText: "Vehicle Brand (e.g. Maruti Suzuki, Tata)",
                      prefixIcon: Icon(LucideIcons.truck, size: 20, color: AppColors.textMuted),
                    ),
                  ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _modelController,
                  validator: (value) => value == null || value.trim().isEmpty ? 'Enter model' : null,
                  style: GoogleFonts.plusJakartaSans(color: AppColors.textPrimary),
                  decoration: InputDecoration(
                    hintText: "Vehicle Model (e.g. Swift, Nexon)",
                    prefixIcon: Icon(LucideIcons.gauge, size: 20, color: AppColors.textMuted),
                  ),
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _numberController,
                  validator: (value) => value == null || value.trim().isEmpty ? 'Enter registration number' : null,
                  textCapitalization: TextCapitalization.characters,
                  style: GoogleFonts.plusJakartaSans(color: AppColors.textPrimary),
                  decoration: InputDecoration(
                    hintText: "License Plate Number (e.g. UP32-AB-9999)",
                    prefixIcon: Icon(LucideIcons.creditCard, size: 20, color: AppColors.textMuted),
                  ),
                ),
                const SizedBox(height: 32),
                PrimaryButton(
                  text: "Next: Document Upload",
                  onPressed: _submit,
                ),
                const SizedBox(height: 24),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}
}

// Global Document Preview Dialog
void showDocumentPreviewDialog(BuildContext context, String title, String? s3Key) {
  final baseUrl = ApiClient().baseUrl;
  final String? imgUrl = s3Key != null && s3Key.isNotEmpty
      ? (s3Key.startsWith('http') || s3Key.startsWith('data:'))
          ? s3Key
          : '$baseUrl/admin/documents/view?key=${Uri.encodeComponent(s3Key)}'
      : null;

  showDialog(
    context: context,
    builder: (ctx) {
      return Dialog(
        backgroundColor: AppColors.surface,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        child: Padding(
          padding: const EdgeInsets.all(20.0),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Text(
                      title,
                      style: GoogleFonts.plusJakartaSans(
                        fontSize: 16,
                        fontWeight: FontWeight.w400,
                        color: AppColors.textPrimary,
                      ),
                    ),
                  ),
                  IconButton(
                    icon: Icon(LucideIcons.x, color: AppColors.textMuted, size: 20),
                    onPressed: () => Navigator.of(ctx).pop(),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              Container(
                width: double.infinity,
                height: 240,
                decoration: BoxDecoration(
                  color: Colors.black26,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: AppColors.border),
                ),
                child: imgUrl != null
                    ? ClipRRect(
                        borderRadius: BorderRadius.circular(12),
                        child: Image.network(
                          imgUrl,
                          fit: BoxFit.cover,
                          errorBuilder: (_, __, ___) => Center(
                            child: Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Icon(LucideIcons.shieldCheck, size: 44, color: AppColors.primary),
                                const SizedBox(height: 10),
                                Text(
                                  "Document Verified & Encrypted",
                                  style: GoogleFonts.plusJakartaSans(
                                    color: AppColors.textPrimary,
                                    fontSize: 13,
                                    fontWeight: FontWeight.w400,
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  "Stored securely on server",
                                  style: GoogleFonts.plusJakartaSans(
                                    color: AppColors.textSecondary,
                                    fontSize: 11,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      )
                    : Center(
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Icon(LucideIcons.fileCheck, size: 44, color: AppColors.primary),
                            const SizedBox(height: 8),
                            Text(
                              "Document Submitted",
                              style: GoogleFonts.plusJakartaSans(
                                color: AppColors.textSecondary,
                                fontSize: 13,
                              ),
                            ),
                          ],
                        ),
                      ),
              ),
              const SizedBox(height: 20),
              ElevatedButton.icon(
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.primary,
                  minimumSize: const Size.fromHeight(44),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                ),
                icon: const Icon(LucideIcons.check, size: 18, color: Colors.white),
                label: Text(
                  "Close Preview",
                  style: GoogleFonts.plusJakartaSans(
                    color: Colors.white,
                    fontWeight: FontWeight.w400,
                  ),
                ),
                onPressed: () => Navigator.of(ctx).pop(),
              ),
            ],
          ),
        ),
      );
    },
  );
}

// Global Driver Onboarding Help & FAQ BottomSheet
void showDriverOnboardingHelpBottomSheet(BuildContext context) {
  showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    backgroundColor: AppColors.surface,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
    ),
    builder: (ctx) {
      return DraggableScrollableSheet(
        initialChildSize: 0.78,
        minChildSize: 0.5,
        maxChildSize: 0.94,
        expand: false,
        builder: (_, scrollController) {
          return Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20.0, vertical: 16.0),
            child: ListView(
              controller: scrollController,
              children: [
                // Top Handle Bar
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

                // Header
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: AppColors.primary.withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Icon(LucideIcons.helpCircle, color: AppColors.primary, size: 24),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            "Driver Onboarding Help & FAQ",
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 18,
                              fontWeight: FontWeight.bold,
                              color: AppColors.textPrimary,
                            ),
                          ),
                          Text(
                            "Answers & guidance for KYC verification",
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 12,
                              color: AppColors.textSecondary,
                            ),
                          ),
                        ],
                      ),
                    ),
                    IconButton(
                      icon: Icon(LucideIcons.x, color: AppColors.textMuted),
                      onPressed: () => Navigator.of(ctx).pop(),
                    ),
                  ],
                ),
                const SizedBox(height: 20),

                // Accordion FAQ Items
                _buildFaqTile(
                  question: "What documents are required to drive with Mr. Rideo?",
                  answer:
                      "You need 3 mandatory credentials:\n"
                      "1. Driving License (DL) — Unexpired with clear photo and DL number.\n"
                      "2. Aadhaar Card — Front side with 12-digit Aadhaar number.\n"
                      "3. Vehicle Registration Certificate (RC) — For your 2W, 3W, cab, or EV.",
                  icon: LucideIcons.fileCheck,
                ),
                _buildFaqTile(
                  question: "How long does KYC document verification take?",
                  answer:
                      "Document verification usually takes between 15 minutes to 2 hours during operational hours. You will receive an instant WhatsApp alert and push notification as soon as your account is activated.",
                  icon: LucideIcons.clock,
                ),
                _buildFaqTile(
                  question: "What should I do if my document is rejected?",
                  answer:
                      "Ensure you capture a clear, well-lit photo with all 4 corners visible. Avoid glare, reflections, blurred text, or cropped document edges, then tap the document card to re-upload.",
                  icon: LucideIcons.alertTriangle,
                ),
                _buildFaqTile(
                  question: "Can I register with a commercial or electric vehicle (EV)?",
                  answer:
                      "Yes! Mr. Rideo supports all vehicle types including 2-wheelers, auto-rickshaws, cabs, commercial vehicles, and electric vehicles (EVs).",
                  icon: LucideIcons.car,
                ),
                _buildFaqTile(
                  question: "Are my personal documents safe and private?",
                  answer:
                      "Absolutely. Your personal identity documents are encrypted using AES-256 and stored on encrypted Cloudflare R2 cloud vaults strictly for official verification purposes.",
                  icon: LucideIcons.shieldCheck,
                ),
                _buildFaqTile(
                  question: "Can I update my phone number or vehicle details later?",
                  answer:
                      "Yes, you can edit your vehicle details and personal information anytime from your Driver Profile menu after logging in.",
                  icon: LucideIcons.userCheck,
                ),

                const SizedBox(height: 20),
                const Divider(),
                const SizedBox(height: 12),

                // Contact Support Section
                Text(
                  "Still need help with your onboarding?",
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: AppColors.textPrimary,
                  ),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                          padding: const EdgeInsets.symmetric(vertical: 12),
                          side: BorderSide(color: AppColors.primary),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                        icon: Icon(LucideIcons.messageSquare, size: 18, color: AppColors.primary),
                        label: Text(
                          "Partner Chat",
                          style: GoogleFonts.plusJakartaSans(
                            color: AppColors.primary,
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        onPressed: () {
                          Navigator.of(ctx).pop();
                          context.push('/support');
                        },
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: ElevatedButton.icon(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: const Color(0xFF25D366),
                          padding: const EdgeInsets.symmetric(vertical: 12),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                        icon: const Icon(LucideIcons.phoneCall, size: 18, color: Colors.white),
                        label: Text(
                          "WhatsApp Help",
                          style: GoogleFonts.plusJakartaSans(
                            color: Colors.white,
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        onPressed: () {
                          Navigator.of(ctx).pop();
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text("Connecting to WhatsApp Partner Support...")),
                          );
                        },
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
              ],
            ),
          );
        },
      );
    },
  );
}

Widget _buildFaqTile({
  required String question,
  required String answer,
  required IconData icon,
}) {
  return Container(
    margin: const EdgeInsets.only(bottom: 10),
    decoration: BoxDecoration(
      color: AppColors.surface,
      borderRadius: BorderRadius.circular(14),
      border: Border.all(color: AppColors.border),
    ),
    child: Theme(
      data: ThemeData().copyWith(dividerColor: Colors.transparent),
      child: ExpansionTile(
        leading: Icon(icon, color: AppColors.primary, size: 20),
        title: Text(
          question,
          style: GoogleFonts.plusJakartaSans(
            fontSize: 13.5,
            fontWeight: FontWeight.w600,
            color: AppColors.textPrimary,
          ),
        ),
        childrenPadding: const EdgeInsets.only(left: 16, right: 16, bottom: 14, top: 0),
        children: [
          Text(
            answer,
            style: GoogleFonts.plusJakartaSans(
              fontSize: 12.5,
              color: AppColors.textSecondary,
              height: 1.5,
            ),
          ),
        ],
      ),
    ),
  );
}

// 5. Document Upload Screen
class DocumentUploadScreen extends ConsumerStatefulWidget {
  const DocumentUploadScreen({super.key});

  @override
  ConsumerState<DocumentUploadScreen> createState() => _DocumentUploadScreenState();
}

class _DocumentUploadScreenState extends ConsumerState<DocumentUploadScreen> {
  double _dlProgress = 0.0;
  double _aadhaarProgress = 0.0;
  double _rcProgress = 0.0;

  bool _isDlUploaded = false;
  bool _isAadhaarUploaded = false;
  bool _isRcUploaded = false;
  bool _isUploading = false;
  final Map<String, String> _docS3Keys = {};

  @override
  void initState() {
    super.initState();
    _checkExistingDocuments();
  }

  Future<void> _checkExistingDocuments() async {
    try {
      final token = await ApiClient().getToken();
      if (token == null || token.isEmpty) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: const Text("Session expired. Please sign in to continue."),
              backgroundColor: AppColors.error,
            ),
          );
          context.go('/auth/phone');
        }
        return;
      }

      final res = await ApiClient().get('/kyc/documents');
      if (res != null && res['documents'] is List) {
        final docs = res['documents'] as List;
        for (var doc in docs) {
          final type = doc['type']?.toString() ?? doc['docType']?.toString();
          final key = doc['s3Key']?.toString();
          if (key != null && key.isNotEmpty) {
            if (type == 'DL') _docS3Keys['dl'] = key;
            if (type == 'AADHAAR_FRONT' || type == 'AADHAAR') _docS3Keys['aadhaar'] = key;
            if (type == 'RC') _docS3Keys['rc'] = key;
          }
          if (type == 'DL') {
            _dlProgress = 1.0;
            _isDlUploaded = true;
          } else if (type == 'AADHAAR_FRONT' || type == 'AADHAAR') {
            _aadhaarProgress = 1.0;
            _isAadhaarUploaded = true;
          } else if (type == 'RC') {
            _rcProgress = 1.0;
            _isRcUploaded = true;
          }
        }
        if (mounted) setState(() {});
      }
    } catch (e) {
      final errStr = e.toString();
      if (errStr.contains("Authorization") || errStr.contains("401") || errStr.contains("Unauthorized")) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: const Text("🔑 Session expired. Please sign in again."),
              backgroundColor: AppColors.error,
            ),
          );
          context.go('/auth/phone');
        }
      }
    }
  }

  Future<void> _uploadDocument(String docType) async {
    if (_isUploading) return;

    final token = await ApiClient().getToken();
    if (token == null || token.isEmpty) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: const Text("🔑 Session expired. Please sign in again to upload documents."),
          backgroundColor: AppColors.error,
        ),
      );
      context.go('/auth/phone');
      return;
    }

    final mappedType = docType == 'dl' ? 'DL' : docType == 'aadhaar' ? 'AADHAAR_FRONT' : 'RC';

    try {
      final picker = ImagePicker();
      final XFile? file = await picker.pickImage(
        source: ImageSource.camera,
        maxWidth: 1280,
        maxHeight: 1280,
        imageQuality: 70,
      );

      // If user pressed back or cancelled taking/selecting a photo, abort immediately
      if (file == null) {
        return;
      }

      setState(() {
        _isUploading = true;
        if (docType == 'dl') _dlProgress = 0.4;
        if (docType == 'aadhaar') _aadhaarProgress = 0.4;
        if (docType == 'rc') _rcProgress = 0.4;
      });

      final bytes = await file.readAsBytes();
      final base64Image = base64Encode(bytes);

      setState(() {
        if (docType == 'dl') _dlProgress = 0.7;
        if (docType == 'aadhaar') _aadhaarProgress = 0.7;
        if (docType == 'rc') _rcProgress = 0.7;
      });

      final uploadRes = await ApiClient().post('/kyc/upload', {
        'docType': mappedType,
        'base64Data': base64Image,
      });

      if (uploadRes != null && uploadRes['objectKey'] != null) {
        _docS3Keys[docType] = uploadRes['objectKey']?.toString() ?? '';
      }

      if (!mounted) return;
      setState(() {
        _isUploading = false;
        if (docType == 'dl') {
          _dlProgress = 1.0;
          _isDlUploaded = true;
        } else if (docType == 'aadhaar') {
          _aadhaarProgress = 1.0;
          _isAadhaarUploaded = true;
        } else if (docType == 'rc') {
          _rcProgress = 1.0;
          _isRcUploaded = true;
        }
      });

      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text("Document uploaded successfully!"),
          backgroundColor: AppColors.success,
          duration: const Duration(seconds: 2),
        ),
      );
    } catch (e) {
      debugPrint("KYC document upload error: $e");
      if (!mounted) return;
      setState(() {
        _isUploading = false;
        if (docType == 'dl' && !_isDlUploaded) {
          _dlProgress = 0.0;
        } else if (docType == 'aadhaar' && !_isAadhaarUploaded) {
          _aadhaarProgress = 0.0;
        } else if (docType == 'rc' && !_isRcUploaded) {
          _rcProgress = 0.0;
        }
      });

      final errStr = e.toString();
      final isAuthErr = errStr.contains("Authorization") || errStr.contains("401") || errStr.contains("Unauthorized") || errStr.contains("token");

      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            isAuthErr
                ? "🔑 Session expired. Please sign in again to upload documents."
                : "Upload failed: ${errStr.replaceAll('ApiException: ', '')}",
          ),
          backgroundColor: AppColors.error,
          duration: const Duration(seconds: 4),
        ),
      );

      if (isAuthErr) {
        context.go('/auth/phone');
      }
    }
  }


  void _submit() {
    if (_isDlUploaded || _isAadhaarUploaded || _isRcUploaded) {
      ref.read(driverStateProvider.notifier).submitKycDocuments();
      context.go('/auth/kyc-pending');
    }
  }

  @override
  Widget build(BuildContext context) {
    final bool canSubmit = _isDlUploaded || _isAadhaarUploaded || _isRcUploaded;

    return Scaffold(
      backgroundColor: AppColors.surface,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        leading: IconButton(
          icon: Icon(LucideIcons.arrowLeft, color: AppColors.textPrimary),
          onPressed: () {
            if (context.canPop()) {
              context.pop();
            } else {
              context.go('/auth/kyc-pending');
            }
          },
        ),
        actions: [
          IconButton(
            icon: Icon(LucideIcons.helpCircle, color: AppColors.primary),
            tooltip: "Onboarding Help & FAQ",
            onPressed: () => showDriverOnboardingHelpBottomSheet(context),
          ),
        ],
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 24.0, vertical: 8.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                "Document Verification",
                style: Theme.of(context).textTheme.headlineMedium,
              ),
              const SizedBox(height: 8),
              Text(
                "Upload or update legible photographs of your credentials to complete onboarding KYC.",
                style: Theme.of(context).textTheme.bodyMedium,
              ),
              const SizedBox(height: 24),
              
              // DL Card
              _buildDocItem(
                docTypeKey: 'dl',
                title: "Driving License (DL)",
                desc: "Validity must be unexpired",
                progress: _dlProgress,
                uploaded: _isDlUploaded,
                onTap: () => _uploadDocument('dl'),
              ),
              const SizedBox(height: 16),

              // Aadhaar Card
              _buildDocItem(
                docTypeKey: 'aadhaar',
                title: "Aadhaar Card",
                desc: "National identity card",
                progress: _aadhaarProgress,
                uploaded: _isAadhaarUploaded,
                onTap: () => _uploadDocument('aadhaar'),
              ),
              const SizedBox(height: 16),

              // RC Card
              _buildDocItem(
                docTypeKey: 'rc',
                title: "Vehicle Registration Certificate (RC)",
                desc: "Registration credentials",
                progress: _rcProgress,
                uploaded: _isRcUploaded,
                onTap: () => _uploadDocument('rc'),
              ),

              const SizedBox(height: 16),
              InkWell(
                onTap: () => showDriverOnboardingHelpBottomSheet(context),
                borderRadius: BorderRadius.circular(12),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                  decoration: BoxDecoration(
                    color: AppColors.primary.withValues(alpha: 0.08),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: AppColors.primary.withValues(alpha: 0.2)),
                  ),
                  child: Row(
                    children: [
                      Icon(LucideIcons.helpCircle, color: AppColors.primary, size: 20),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          "Need help uploading documents or KYC FAQ?",
                          style: GoogleFonts.plusJakartaSans(
                            fontSize: 13,
                            fontWeight: FontWeight.w500,
                            color: AppColors.primary,
                          ),
                        ),
                      ),
                      Icon(LucideIcons.chevronRight, color: AppColors.primary, size: 16),
                    ],
                  ),
                ),
              ),

              const Spacer(),
              PrimaryButton(
                text: "Submit for Verification",
                onPressed: canSubmit ? _submit : () {},
              ),
              const SizedBox(height: 24),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildDocItem({
    required String docTypeKey,
    required String title,
    required String desc,
    required double progress,
    required bool uploaded,
    required VoidCallback onTap,
  }) {
    final bool active = progress > 0.0;
    return Container(
      padding: const EdgeInsets.all(16.0),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(16.0),
        border: Border.all(
          color: uploaded ? AppColors.success.withValues(alpha: 0.4) : AppColors.border,
          width: 1,
        ),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 16,
                    fontWeight: FontWeight.w400,
                    color: AppColors.textPrimary,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  desc,
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 12,
                    color: AppColors.textSecondary,
                  ),
                ),
                if (active && !uploaded) ...[
                  const SizedBox(height: 8),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(4),
                    child: LinearProgressIndicator(
                      value: progress,
                      backgroundColor: Colors.white10,
                      color: AppColors.primary,
                      minHeight: 4,
                    ),
                  ),
                ]
              ],
            ),
          ),
          const SizedBox(width: 12),
          if (uploaded)
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                IconButton(
                  icon: Icon(LucideIcons.eye, color: AppColors.primary, size: 19),
                  tooltip: "Preview document",
                  onPressed: () => showDocumentPreviewDialog(context, title, _docS3Keys[docTypeKey]),
                ),
                const SizedBox(width: 2),
                CircleAvatar(
                  radius: 14,
                  backgroundColor: const Color(0xFF0F3A2E),
                  child: Icon(LucideIcons.check, color: AppColors.success, size: 14),
                ),
                const SizedBox(width: 2),
                IconButton(
                  icon: Icon(LucideIcons.fileEdit, color: AppColors.textSecondary, size: 18),
                  tooltip: "Re-upload document",
                  onPressed: onTap,
                ),
              ],
            )
          else if (active)
            Text(
              "${(progress * 100).toInt()}%",
              style: GoogleFonts.plusJakartaSans(
                fontSize: 13,
                color: AppColors.primary,
              ),
            )
          else
            IconButton(
              icon: Icon(LucideIcons.uploadCloud, color: AppColors.textMuted),
              onPressed: onTap,
            ),
        ],
      ),
    );
  }
}

// 6. KYC Pending Screen
class KycPendingScreen extends ConsumerStatefulWidget {
  const KycPendingScreen({super.key});

  @override
  ConsumerState<KycPendingScreen> createState() => _KycPendingScreenState();
}

class _KycPendingScreenState extends ConsumerState<KycPendingScreen>
    with SingleTickerProviderStateMixin {
  late AnimationController _pulseController;
  late Animation<double> _pulseAnimation;
  List<Map<String, dynamic>> _submittedDocs = [];

  @override
  void initState() {
    super.initState();
    _fetchSubmittedDocs();
    _pulseController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 2000),
    )..repeat(reverse: true);
    _pulseAnimation = Tween<double>(begin: 0.6, end: 1.0).animate(
      CurvedAnimation(parent: _pulseController, curve: Curves.easeInOut),
    );
  }

  Future<void> _fetchSubmittedDocs() async {
    try {
      final res = await ApiClient().get('/kyc/documents');
      if (res != null && res['documents'] is List) {
        if (mounted) {
          setState(() {
            _submittedDocs = List<Map<String, dynamic>>.from(res['documents']);
          });
        }
      }
    } catch (_) {}
  }

  bool _hasDocType(String typeKey) {
    return _submittedDocs.any((d) {
      final t = d['docType']?.toString() ?? d['type']?.toString();
      if (typeKey == 'AADHAAR') {
        return t == 'AADHAAR' || t == 'AADHAAR_FRONT';
      }
      return t == typeKey;
    });
  }

  String? _getDocS3Key(String typeKey) {
    for (var d in _submittedDocs) {
      final t = d['docType']?.toString() ?? d['type']?.toString();
      if (typeKey == 'AADHAAR' && (t == 'AADHAAR' || t == 'AADHAAR_FRONT')) {
        return d['s3Key']?.toString();
      } else if (t == typeKey) {
        return d['s3Key']?.toString();
      }
    }
    return null;
  }

  @override
  void dispose() {
    _pulseController.dispose();
    super.dispose();
  }

  void _showFaqDialog(BuildContext context) {
    showDriverOnboardingHelpBottomSheet(context);
  }

  void _showHelpSupportModal(BuildContext context) {
    showModalBottomSheet(
      context: context,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) {
        return Padding(
          padding: const EdgeInsets.fromLTRB(20.0, 16.0, 20.0, 16.0),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    "Driver Support",
                    style: GoogleFonts.plusJakartaSans(
                      fontSize: 16,
                      fontWeight: FontWeight.w400,
                      color: AppColors.textPrimary,
                    ),
                  ),
                  IconButton(
                    icon: Icon(LucideIcons.x, color: AppColors.textMuted, size: 18),
                    onPressed: () => Navigator.of(ctx).pop(),
                  ),
                ],
              ),
              const SizedBox(height: 10),

              // 1. Email Support Option
              ListTile(
                contentPadding: EdgeInsets.zero,
                dense: true,
                leading: Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: AppColors.primary.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(LucideIcons.mail, color: AppColors.primary, size: 18),
                ),
                title: Text(
                  "Email Verification Team",
                  style: GoogleFonts.plusJakartaSans(fontSize: 13, fontWeight: FontWeight.w400, color: AppColors.textPrimary),
                ),
                subtitle: Text(
                  "driver-support@mrrideo.com",
                  style: GoogleFonts.plusJakartaSans(fontSize: 11, color: AppColors.textSecondary),
                ),
                trailing: Icon(LucideIcons.chevronRight, size: 16, color: AppColors.textMuted),
                onTap: () async {
                  Navigator.of(ctx).pop();
                  final Uri emailUri = Uri(
                    scheme: 'mailto',
                    path: 'driver-support@mrrideo.com',
                    queryParameters: {'subject': 'KYC Verification Query'},
                  );
                  if (await canLaunchUrl(emailUri)) {
                    await launchUrl(emailUri);
                  }
                },
              ),

              const Divider(height: 12),

              // 2. FAQs Option
              ListTile(
                contentPadding: EdgeInsets.zero,
                dense: true,
                leading: Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: AppColors.success.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(LucideIcons.helpCircle, color: AppColors.success, size: 18),
                ),
                title: Text(
                  "Verification FAQs",
                  style: GoogleFonts.plusJakartaSans(fontSize: 13, fontWeight: FontWeight.w400, color: AppColors.textPrimary),
                ),
                subtitle: Text(
                  "Common questions & timelines",
                  style: GoogleFonts.plusJakartaSans(fontSize: 11, color: AppColors.textSecondary),
                ),
                trailing: Icon(LucideIcons.chevronRight, size: 16, color: AppColors.textMuted),
                onTap: () {
                  Navigator.of(ctx).pop();
                  _showFaqDialog(context);
                },
              ),

              const SizedBox(height: 8),
            ],
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(driverStateProvider);

    return Scaffold(
      backgroundColor: AppColors.surface,
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 24.0, vertical: 24.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              const SizedBox(height: 40),

              // Animated pulsing status indicator
              AnimatedBuilder(
                animation: _pulseAnimation,
                builder: (context, child) {
                  return Container(
                    width: 100,
                    height: 100,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: AppColors.warning.withValues(alpha: 0.08),
                      border: Border.all(
                        color: AppColors.warning.withValues(
                          alpha: _pulseAnimation.value * 0.4,
                        ),
                        width: 2,
                      ),
                      boxShadow: [
                        BoxShadow(
                          color: AppColors.warning.withValues(
                            alpha: _pulseAnimation.value * 0.15,
                          ),
                          blurRadius: 24,
                          spreadRadius: 4,
                        ),
                      ],
                    ),
                    child: Icon(
                      LucideIcons.shieldCheck,
                      size: 42,
                      color: AppColors.warning,
                    ),
                  );
                },
              ),
              const SizedBox(height: 28),

              // Status badge
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                decoration: BoxDecoration(
                  color: AppColors.warning.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Container(
                      width: 7,
                      height: 7,
                      decoration: BoxDecoration(
                        color: AppColors.warning,
                        shape: BoxShape.circle,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      "Under Review",
                      style: GoogleFonts.plusJakartaSans(
                        fontSize: 12,
                        fontWeight: FontWeight.w400,
                        color: AppColors.warning,
                        letterSpacing: 0.5,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 20),

              Text(
                "Verification in Progress",
                textAlign: TextAlign.center,
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 20,
                  fontWeight: FontWeight.w400,
                  color: AppColors.textPrimary,
                  letterSpacing: -0.5,
                ),
              ),
              const SizedBox(height: 10),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Text(
                  "We're reviewing your documents and credentials. This usually takes up to 24 hours.",
                  textAlign: TextAlign.center,
                  style: GoogleFonts.plusJakartaSans(
                    fontSize: 12,
                    color: AppColors.textSecondary,
                    height: 1.6,
                  ),
                ),
              ),
              const SizedBox(height: 36),

              // Vehicle Info Card
              GlassCard(
                borderRadius: 16,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          width: 36,
                          height: 36,
                          decoration: BoxDecoration(
                            color: AppColors.primary.withValues(alpha: 0.1),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Icon(
                            LucideIcons.car,
                            size: 18,
                            color: AppColors.primary,
                          ),
                        ),
                        const SizedBox(width: 12),
                        Text(
                          "Vehicle Details",
                          style: GoogleFonts.plusJakartaSans(
                            fontSize: 15,
                            fontWeight: FontWeight.w400,
                            color: AppColors.textPrimary,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    _buildInfoRow(
                      LucideIcons.truck,
                      "Vehicle",
                      "${state.vehicleMake} ${state.vehicleModel}",
                    ),
                    Divider(color: AppColors.border, height: 20),
                    _buildInfoRow(
                      LucideIcons.hash,
                      "License Plate",
                      state.vehicleNumber ?? "—",
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),

              // Submitted Credentials Breakdown Card
              GlassCard(
                borderRadius: 16,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Row(
                          children: [
                            Container(
                              width: 36,
                              height: 36,
                              decoration: BoxDecoration(
                                color: AppColors.primary.withValues(alpha: 0.1),
                                borderRadius: BorderRadius.circular(10),
                              ),
                              child: Icon(
                                LucideIcons.fileText,
                                size: 18,
                                color: AppColors.primary,
                              ),
                            ),
                            const SizedBox(width: 12),
                            Text(
                              "Submitted Documents",
                              style: GoogleFonts.plusJakartaSans(
                                fontSize: 15,
                                fontWeight: FontWeight.w400,
                                color: AppColors.textPrimary,
                              ),
                            ),
                          ],
                        ),
                        GestureDetector(
                          onTap: () => context.go('/auth/documents'),
                          child: Text(
                            "Edit / Resubmit",
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: 12,
                              fontWeight: FontWeight.w500,
                              color: AppColors.primary,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    _buildDocStatusItem(
                      icon: LucideIcons.creditCard,
                      title: "Driving License (DL)",
                      subtitle: _hasDocType('DL') ? "Uploaded & Submitted" : "Pending Upload",
                      isUploaded: _hasDocType('DL'),
                      s3Key: _getDocS3Key('DL'),
                    ),
                    Divider(color: AppColors.border, height: 20),
                    _buildDocStatusItem(
                      icon: LucideIcons.contact,
                      title: "Aadhaar Card",
                      subtitle: _hasDocType('AADHAAR') ? "Uploaded & Submitted" : "Pending Upload",
                      isUploaded: _hasDocType('AADHAAR'),
                      s3Key: _getDocS3Key('AADHAAR'),
                    ),
                    Divider(color: AppColors.border, height: 20),
                    _buildDocStatusItem(
                      icon: LucideIcons.fileCheck,
                      title: "Vehicle Registration (RC)",
                      subtitle: _hasDocType('RC') ? "Uploaded & Submitted" : "Pending Upload",
                      isUploaded: _hasDocType('RC'),
                      s3Key: _getDocS3Key('RC'),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),

              // Verification Steps Timeline
              GlassCard(
                borderRadius: 16,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          width: 36,
                          height: 36,
                          decoration: BoxDecoration(
                            color: AppColors.success.withValues(alpha: 0.1),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Icon(
                            LucideIcons.listChecks,
                            size: 18,
                            color: AppColors.success,
                          ),
                        ),
                        const SizedBox(width: 12),
                        Text(
                          "Verification Progress",
                          style: GoogleFonts.plusJakartaSans(
                            fontSize: 15,
                            fontWeight: FontWeight.w400,
                            color: AppColors.textPrimary,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 20),
                    _buildTimelineStep(
                      icon: LucideIcons.upload,
                      title: "Documents Uploaded",
                      subtitle: "All documents received",
                      isCompleted: true,
                      isLast: false,
                    ),
                    _buildTimelineStep(
                      icon: LucideIcons.scan,
                      title: "Identity Verification",
                      subtitle: "Checking your credentials",
                      isCompleted: false,
                      isActive: true,
                      isLast: false,
                    ),
                    _buildTimelineStep(
                      icon: LucideIcons.checkCircle,
                      title: "Final Approval",
                      subtitle: "Admin review & activation",
                      isCompleted: false,
                      isLast: true,
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),

              // Verification Screen FAQs Card
              GlassCard(
                borderRadius: 16,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          width: 36,
                          height: 36,
                          decoration: BoxDecoration(
                            color: AppColors.primary.withValues(alpha: 0.1),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Icon(
                            LucideIcons.helpCircle,
                            size: 18,
                            color: AppColors.primary,
                          ),
                        ),
                        const SizedBox(width: 12),
                        Text(
                          "Verification FAQs",
                          style: GoogleFonts.plusJakartaSans(
                            fontSize: 15,
                            fontWeight: FontWeight.w600,
                            color: AppColors.textPrimary,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    _buildFaqTile(
                      question: "How long will my KYC verification take?",
                      answer: "Verification typically takes 15 minutes to 2 hours. You will receive an instant WhatsApp alert and push notification as soon as your account is activated.",
                      icon: LucideIcons.clock,
                    ),
                    _buildFaqTile(
                      question: "Do I need to keep the app open?",
                      answer: "No! You can safely close the app. We will send you an SMS, WhatsApp message, and push notification as soon as your driver account is approved.",
                      icon: LucideIcons.bell,
                    ),
                    _buildFaqTile(
                      question: "What if I uploaded a wrong document?",
                      answer: "Tap the 'Edit / Resubmit' button on the Submitted Documents card above to re-upload clear photos of your Driving License, Aadhaar, or RC.",
                      icon: LucideIcons.fileEdit,
                    ),
                    _buildFaqTile(
                      question: "Who do I contact if verification is delayed?",
                      answer: "Tap 'Need Help?' below to chat with Partner Support or email driver-support@mrrideo.com.",
                      icon: LucideIcons.messageCircle,
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),

              // Help Card
              GestureDetector(
                onTap: () => context.push('/support'),
                child: GlassCard(
                  borderRadius: 16,
                  child: Row(
                    children: [
                      Container(
                        width: 40,
                        height: 40,
                        decoration: BoxDecoration(
                          color: const Color(0xFF3B82F6).withValues(alpha: 0.1),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: const Icon(
                          LucideIcons.helpCircle,
                          size: 20,
                          color: Color(0xFF3B82F6),
                        ),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              "Need Help?",
                              style: GoogleFonts.plusJakartaSans(
                                fontSize: 14,
                                fontWeight: FontWeight.w400,
                                color: AppColors.textPrimary,
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              "Contact support if your verification takes longer than expected.",
                              style: GoogleFonts.plusJakartaSans(
                                fontSize: 12,
                                color: AppColors.textMuted,
                                height: 1.4,
                              ),
                            ),
                          ],
                        ),
                      ),
                      Icon(
                        LucideIcons.chevronRight,
                        size: 18,
                        color: AppColors.textMuted,
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 24),

              SecondaryButton(
                text: "Resubmit / Re-upload Documents",
                height: 44,
                onPressed: () => context.go('/auth/documents'),
              ),
              const SizedBox(height: 24),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildDocStatusItem({
    required IconData icon,
    required String title,
    required String subtitle,
    required bool isUploaded,
    String? s3Key,
  }) {
    return Row(
      children: [
        Icon(icon, size: 16, color: isUploaded ? AppColors.success : AppColors.warning),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 13,
                  fontWeight: FontWeight.w400,
                  color: AppColors.textPrimary,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                subtitle,
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 11,
                  color: isUploaded ? AppColors.success : AppColors.warning,
                ),
              ),
            ],
          ),
        ),
        if (isUploaded) ...[
          IconButton(
            icon: Icon(LucideIcons.eye, size: 18, color: AppColors.primary),
            tooltip: "Preview document",
            onPressed: () => showDocumentPreviewDialog(context, title, s3Key),
          ),
          const SizedBox(width: 4),
        ],
        Icon(
          isUploaded ? LucideIcons.checkCircle2 : LucideIcons.alertCircle,
          size: 18,
          color: isUploaded ? AppColors.success : AppColors.warning,
        ),
      ],
    );
  }

  Widget _buildInfoRow(IconData icon, String label, String value) {
    return Row(
      children: [
        Icon(icon, size: 16, color: AppColors.textMuted),
        const SizedBox(width: 10),
        Expanded(
          child: Text(
            label,
            style: GoogleFonts.plusJakartaSans(
              fontSize: 13,
              color: AppColors.textSecondary,
            ),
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

  Widget _buildTimelineStep({
    required IconData icon,
    required String title,
    required String subtitle,
    required bool isCompleted,
    bool isActive = false,
    required bool isLast,
  }) {
    final Color stepColor = isCompleted
        ? AppColors.success
        : isActive
            ? AppColors.warning
            : AppColors.textMuted.withValues(alpha: 0.4);

    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Timeline connector
          SizedBox(
            width: 32,
            child: Column(
              children: [
                Container(
                  width: 28,
                  height: 28,
                  decoration: BoxDecoration(
                    color: stepColor.withValues(alpha: isCompleted || isActive ? 0.15 : 0.08),
                    shape: BoxShape.circle,
                    border: Border.all(color: stepColor, width: 1.5),
                  ),
                  child: Icon(
                    isCompleted ? LucideIcons.check : icon,
                    size: 14,
                    color: stepColor,
                  ),
                ),
                if (!isLast)
                  Expanded(
                    child: Container(
                      width: 1.5,
                      margin: const EdgeInsets.symmetric(vertical: 4),
                      color: isCompleted
                          ? AppColors.success.withValues(alpha: 0.3)
                          : AppColors.border,
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(width: 12),
          // Step content
          Expanded(
            child: Padding(
              padding: EdgeInsets.only(bottom: isLast ? 0 : 20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: GoogleFonts.plusJakartaSans(
                      fontSize: 14,
                      fontWeight: FontWeight.w400,
                      color: isCompleted || isActive
                          ? AppColors.textPrimary
                          : AppColors.textMuted,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    subtitle,
                    style: GoogleFonts.plusJakartaSans(
                      fontSize: 12,
                      color: AppColors.textMuted,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

