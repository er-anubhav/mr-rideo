import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
  WASocket,
  fetchLatestBaileysVersion,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import QRCode from 'qrcode';
import path from 'path';
import fs from 'fs';
import { logger } from '../../../shared/logger';

export interface WhatsAppHealthStatus {
  connected: boolean;
  authenticated: boolean;
  reconnectAttempts: number;
  socketUptimeSeconds: number;
  qrAvailable: boolean;
}

export class WhatsAppConnectionManager {
  private static instance: WhatsAppConnectionManager;
  private socket: WASocket | null = null;
  private isConnected = false;
  private isAuthenticated = false;
  private qrCodeBase64: string | null = null;
  private reconnectAttempts = 0;
  private startTime: number | null = null;
  private authFolder = path.join(process.cwd(), 'baileys_auth_store');

  private constructor() {
    if (!fs.existsSync(this.authFolder)) {
      fs.mkdirSync(this.authFolder, { recursive: true });
    }
  }

  public static getInstance(): WhatsAppConnectionManager {
    if (!WhatsAppConnectionManager.instance) {
      WhatsAppConnectionManager.instance = new WhatsAppConnectionManager();
    }
    return WhatsAppConnectionManager.instance;
  }

  public async initialize(): Promise<void> {
    try {
      // Clean up previous socket instance and listeners to prevent duplicate event triggers
      if (this.socket) {
        try {
          this.socket.ev.removeAllListeners('creds.update');
          this.socket.ev.removeAllListeners('connection.update');
          this.socket.end(undefined);
        } catch (_) {}
        this.socket = null;
      }

      const { state, saveCreds } = await useMultiFileAuthState(this.authFolder);
      const { version } = await fetchLatestBaileysVersion();

      this.socket = makeWASocket({
        version,
        auth: state,
        printQRInTerminal: true,
        defaultQueryTimeoutMs: 30000,
      });

      this.socket.ev.on('creds.update', saveCreds);

      this.socket.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          try {
            this.qrCodeBase64 = await QRCode.toDataURL(qr);
            logger.info('WhatsApp QR Code refreshed.');
          } catch (err) {
            logger.error({ err }, 'Failed to generate WhatsApp QR data URL');
          }
        }

        if (connection === 'open') {
          this.isConnected = true;
          this.isAuthenticated = true;
          this.qrCodeBase64 = null;
          this.reconnectAttempts = 0;
          this.startTime = Date.now();
          logger.info('✅ WhatsApp Baileys connection successfully opened & authenticated.');
        }

        if (connection === 'close') {
          this.isConnected = false;
          const shouldReconnect =
            (lastDisconnect?.error as Boom)?.output?.statusCode !== DisconnectReason.loggedOut;

          logger.warn(
            { error: lastDisconnect?.error, shouldReconnect },
            'WhatsApp connection closed'
          );

          if (shouldReconnect) {
            this.reconnectAttempts++;
            const backoffMs = Math.min(this.reconnectAttempts * 3000, 30000);
            logger.info(`Reconnecting to WhatsApp in ${backoffMs / 1000}s...`);
            setTimeout(() => this.initialize(), backoffMs);
          } else {
            this.isAuthenticated = false;
            logger.error('WhatsApp session logged out. Admin scan required.');
          }
        }
      });
    } catch (err) {
      logger.error({ err }, 'Failed to initialize Baileys connection manager');
    }
  }

  public getSocket(): WASocket | null {
    if (!this.isConnected || !this.socket) return null;
    return this.socket;
  }

  public getHealth(): WhatsAppHealthStatus {
    const uptime = this.startTime ? Math.floor((Date.now() - this.startTime) / 1000) : 0;
    return {
      connected: this.isConnected,
      authenticated: this.isAuthenticated,
      reconnectAttempts: this.reconnectAttempts,
      socketUptimeSeconds: uptime,
      qrAvailable: !!this.qrCodeBase64,
    };
  }

  public getQrCode(): string | null {
    return this.qrCodeBase64;
  }

  public async forceReconnect(): Promise<void> {
    if (this.socket) {
      try {
        this.socket.end(new Error('Manual reconnect requested'));
      } catch (err) {
        // ignore
      }
    }
    await this.initialize();
  }

  public async logout(): Promise<void> {
    if (this.socket) {
      await this.socket.logout();
    }
    this.isConnected = false;
    this.isAuthenticated = false;
    if (fs.existsSync(this.authFolder)) {
      fs.rmSync(this.authFolder, { recursive: true, force: true });
    }
    logger.info('WhatsApp session cleared and logged out.');
  }
}
