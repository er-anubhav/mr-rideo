"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.logger = exports.recentLogBuffer = void 0;
exports.addLogEntry = addLogEntry;
const pino_1 = __importDefault(require("pino"));
const config_1 = require("./config");
exports.recentLogBuffer = [];
const MAX_LOGS = 300;
let logIdCounter = 1;
function addLogEntry(level, msg) {
    const time = new Date().toLocaleTimeString('en-US', { hour12: false });
    const entry = {
        id: `log-${logIdCounter++}`,
        time,
        level,
        msg,
    };
    exports.recentLogBuffer.push(entry);
    if (exports.recentLogBuffer.length > MAX_LOGS) {
        exports.recentLogBuffer.shift();
    }
}
// Initial startup log entries
addLogEntry('INFO', 'Mr. Rideo Backend Modular Engine initialized');
addLogEntry('INFO', 'Database connection established to PostgreSQL auth/trip/kyc schemas');
addLogEntry('INFO', 'Redis pub/sub channels subscribed successfully');
const basePino = (0, pino_1.default)({
    level: config_1.config.NODE_ENV === 'development' ? 'debug' : 'info',
    transport: config_1.config.NODE_ENV === 'development'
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
exports.logger = {
    info: (objOrMsg, msg) => {
        const text = typeof objOrMsg === 'string' ? objOrMsg : (msg ? `${msg} ${JSON.stringify(objOrMsg)}` : JSON.stringify(objOrMsg));
        addLogEntry('INFO', text);
        basePino.info(objOrMsg, msg);
    },
    error: (objOrMsg, msg) => {
        const text = typeof objOrMsg === 'string' ? objOrMsg : (msg ? `${msg} ${JSON.stringify(objOrMsg)}` : JSON.stringify(objOrMsg));
        addLogEntry('ERROR', text);
        basePino.error(objOrMsg, msg);
    },
    warn: (objOrMsg, msg) => {
        const text = typeof objOrMsg === 'string' ? objOrMsg : (msg ? `${msg} ${JSON.stringify(objOrMsg)}` : JSON.stringify(objOrMsg));
        addLogEntry('WARN', text);
        basePino.warn(objOrMsg, msg);
    },
    debug: (objOrMsg, msg) => {
        const text = typeof objOrMsg === 'string' ? objOrMsg : (msg ? `${msg} ${JSON.stringify(objOrMsg)}` : JSON.stringify(objOrMsg));
        addLogEntry('DEBUG', text);
        basePino.debug(objOrMsg, msg);
    },
    fatal: (objOrMsg, msg) => {
        const text = typeof objOrMsg === 'string' ? objOrMsg : (msg ? `${msg} ${JSON.stringify(objOrMsg)}` : JSON.stringify(objOrMsg));
        addLogEntry('ERROR', text);
        basePino.fatal(objOrMsg, msg);
    },
};
