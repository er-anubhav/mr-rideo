export declare class SmsService {
    /**
     * Sends an OTP via Fast2SMS using the provided phone number and OTP code.
     * Checks runtime feature flag SERVICE_OTP_SMS_ENABLE before dispatching.
     */
    static sendOtp(phone: string, otp: string): Promise<boolean>;
}
