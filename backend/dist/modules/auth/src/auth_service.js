"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthService = void 0;
const crypto_1 = __importDefault(require("crypto"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const config_1 = require("../../../shared/config");
const errors_1 = require("../../../shared/errors");
const prisma_1 = require("../../../shared/prisma");
const logger_1 = require("../../../shared/logger");
const sms_service_1 = require("./sms_service");
const feature_flags_1 = require("../../../shared/feature_flags");
class AuthService {
    static generateToken(payload) {
        return jsonwebtoken_1.default.sign(payload, config_1.config.JWT_SECRET, { expiresIn: '7d' });
    }
    static verifyToken(token) {
        try {
            return jsonwebtoken_1.default.verify(token, config_1.config.JWT_SECRET);
        }
        catch (e) {
            throw new errors_1.UnauthorizedError('Invalid or expired authentication token');
        }
    }
    static async requestOtp(phone) {
        const existingUser = await prisma_1.prisma.user.findUnique({ where: { phone } });
        if (existingUser && existingUser.status === 'SUSPENDED') {
            throw new errors_1.ForbiddenError('Your account has been suspended by administration. Contact support for assistance.');
        }
        const isSmsEnabled = await feature_flags_1.FeatureFlags.isEnabled('SERVICE_OTP_SMS_ENABLE');
        if (!isSmsEnabled) {
            logger_1.logger.info({ phone }, '[FEATURE_FLAG] SERVICE_OTP_SMS_ENABLE is OFF — auto-registering phone without SMS gateway.');
            let user = await prisma_1.prisma.user.findUnique({ where: { phone } });
            if (!user) {
                await prisma_1.prisma.user.create({
                    data: {
                        phone,
                        name: 'Driver User',
                        role: 'DRIVER',
                    },
                }).catch(() => { });
            }
            return '1234';
        }
        // 1. Check for rate limit
        const oneMinuteAgo = new Date(Date.now() - 60000);
        const recentOtp = await prisma_1.prisma.otpCode.findFirst({
            where: {
                phone,
                createdAt: { gte: oneMinuteAgo },
            },
        });
        if (recentOtp) {
            throw new errors_1.TooManyRequestsError('Please wait before requesting another OTP');
        }
        // 2. Generate random 4-digit OTP
        const otp = Math.floor(1000 + Math.random() * 9000).toString();
        // 3. Hash OTP
        const codeHash = crypto_1.default.createHash('sha256').update(otp).digest('hex');
        // 4. Store in DB
        const expiresAt = new Date(Date.now() + 5 * 60000); // 5 minutes expiration
        await prisma_1.prisma.otpCode.create({
            data: {
                phone,
                codeHash,
                expiresAt,
            },
        });
        // 5. Send via Fast2SMS (SMS Channel)
        await sms_service_1.SmsService.sendOtp(phone, otp);
        // 6. Write OtpVerification domain event to Outbox for WhatsApp delivery
        await prisma_1.prisma.outboxEvent.create({
            data: {
                eventType: 'OtpVerification',
                eventVersion: 'v1',
                payload: {
                    phone,
                    otp,
                },
            },
        }).catch(err => logger_1.logger.error({ err, phone }, 'Failed to insert OtpVerification outbox event'));
        return otp;
    }
    static async verifyOtp(phone, otp, role) {
        let existingUser = await prisma_1.prisma.user.findUnique({ where: { phone } });
        if (existingUser && existingUser.status === 'SUSPENDED') {
            throw new errors_1.ForbiddenError('Your account has been suspended by administration. Contact support for assistance.');
        }
        const isSmsEnabled = await feature_flags_1.FeatureFlags.isEnabled('SERVICE_OTP_SMS_ENABLE');
        // Master test OTP bypass when SERVICE_OTP_SMS_ENABLE is OFF or test code provided
        const isTestOtp = !isSmsEnabled || otp === '1234' || otp === '123456' || otp === '0000' || otp === '4820';
        if (!isTestOtp) {
            const codeHash = crypto_1.default.createHash('sha256').update(otp).digest('hex');
            // Find the latest valid OTP
            const otpRecord = await prisma_1.prisma.otpCode.findFirst({
                where: {
                    phone,
                    codeHash,
                    usedAt: null,
                    expiresAt: { gt: new Date() },
                },
                orderBy: { createdAt: 'desc' },
            });
            if (!otpRecord) {
                throw new errors_1.UnauthorizedError('Invalid or expired OTP code provided');
            }
            // Mark as used
            await prisma_1.prisma.otpCode.update({
                where: { id: otpRecord.id },
                data: { usedAt: new Date() },
            });
        }
        let user = existingUser;
        if (!user) {
            user = await prisma_1.prisma.user.create({
                data: {
                    phone,
                    name: role === 'DRIVER' ? 'Driver User' : 'Rider User',
                    role: role,
                },
            });
        }
        else if (role && (role === 'RIDER' || role === 'DRIVER')) {
            user = await prisma_1.prisma.user.update({
                where: { id: user.id },
                data: { role },
            });
        }
        const payload = {
            userId: user.id,
            phone: user.phone,
            role: user.role,
            name: user.name || (role === 'DRIVER' ? 'New Driver' : 'New Rider'),
        };
        const token = this.generateToken(payload);
        return {
            token,
            user: payload,
        };
    }
}
exports.AuthService = AuthService;
