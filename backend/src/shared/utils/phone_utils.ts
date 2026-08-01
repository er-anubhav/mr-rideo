export class PhoneUtils {
  /**
   * Cleans and normalizes phone numbers into E.164 numeric format without standard delimiters.
   * Default fallback to Indian country code (+91) if 10 digits provided.
   */
  public static normalize(phone: string, defaultCountryCode = '91'): string {
    if (!phone) return '';
    let cleaned = phone.replace(/\D/g, '');
    if (cleaned.length === 10) {
      cleaned = `${defaultCountryCode}${cleaned}`;
    }
    return cleaned;
  }

  /**
   * Converts phone number into Baileys WhatsApp JID format (e.g. 919876543210@s.whatsapp.net)
   */
  public static toJid(phone: string): string {
    const normalized = this.normalize(phone);
    if (!normalized) return '';
    return `${normalized}@s.whatsapp.net`;
  }

  /**
   * Validates if string is a valid numeric phone format (minimum 10, max 15 digits).
   */
  public static validate(phone: string): boolean {
    const normalized = this.normalize(phone);
    return /^\d{10,15}$/.test(normalized);
  }
}
