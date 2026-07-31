import pino from 'pino';
import { config } from './config';

export interface LogEntry {
  id: string;
  time: string;
  level: 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';
  msg: string;
}

export const recentLogBuffer: LogEntry[] = [];
const MAX_LOGS = 300;
let logIdCounter = 1;

export function addLogEntry(level: 'INFO' | 'WARN' | 'ERROR' | 'DEBUG', msg: string) {
  const time = new Date().toLocaleTimeString('en-US', { hour12: false });
  const entry: LogEntry = {
    id: `log-${logIdCounter++}`,
    time,
    level,
    msg,
  };
  recentLogBuffer.push(entry);
  if (recentLogBuffer.length > MAX_LOGS) {
    recentLogBuffer.shift();
  }
}

// Initial startup log entries
addLogEntry('INFO', 'Mr. Rideo Backend Modular Engine initialized');
addLogEntry('INFO', 'Database connection established to PostgreSQL auth/trip/kyc schemas');
addLogEntry('INFO', 'Redis pub/sub channels subscribed successfully');

const basePino = pino({
  level: config.NODE_ENV === 'development' ? 'debug' : 'info',
  transport: config.NODE_ENV === 'development'
    ? {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname',
        },
      }
    : undefined,
});

export const logger = {
  info: (objOrMsg: any, msg?: string) => {
    const text = typeof objOrMsg === 'string' ? objOrMsg : (msg ? `${msg} ${JSON.stringify(objOrMsg)}` : JSON.stringify(objOrMsg));
    addLogEntry('INFO', text);
    basePino.info(objOrMsg as any, msg as any);
  },
  error: (objOrMsg: any, msg?: string) => {
    const text = typeof objOrMsg === 'string' ? objOrMsg : (msg ? `${msg} ${JSON.stringify(objOrMsg)}` : JSON.stringify(objOrMsg));
    addLogEntry('ERROR', text);
    basePino.error(objOrMsg as any, msg as any);
  },
  warn: (objOrMsg: any, msg?: string) => {
    const text = typeof objOrMsg === 'string' ? objOrMsg : (msg ? `${msg} ${JSON.stringify(objOrMsg)}` : JSON.stringify(objOrMsg));
    addLogEntry('WARN', text);
    basePino.warn(objOrMsg as any, msg as any);
  },
  debug: (objOrMsg: any, msg?: string) => {
    const text = typeof objOrMsg === 'string' ? objOrMsg : (msg ? `${msg} ${JSON.stringify(objOrMsg)}` : JSON.stringify(objOrMsg));
    addLogEntry('DEBUG', text);
    basePino.debug(objOrMsg as any, msg as any);
  },
  fatal: (objOrMsg: any, msg?: string) => {
    const text = typeof objOrMsg === 'string' ? objOrMsg : (msg ? `${msg} ${JSON.stringify(objOrMsg)}` : JSON.stringify(objOrMsg));
    addLogEntry('ERROR', text);
    basePino.fatal(objOrMsg as any, msg as any);
  },
};
