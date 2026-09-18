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
const trace_context_1 = require("./trace_context");
function enrichWithTrace(objOrMsg) {
    const trace = (0, trace_context_1.getTraceContext)();
    if (!trace)
        return objOrMsg;
    const traceMeta = {
        trace_id: trace.traceId,
        command_id: trace.commandId || undefined,
        trip_id: trace.tripId || undefined,
    };
    if (typeof objOrMsg === 'string') {
        return { ...traceMeta, msg: objOrMsg };
    }
    else if (typeof objOrMsg === 'object' && objOrMsg !== null) {
        return { ...traceMeta, ...objOrMsg };
    }
    return objOrMsg;
}
exports.logger = {
    info: (objOrMsg, msg) => {
        const enriched = enrichWithTrace(objOrMsg);
        const text = typeof objOrMsg === 'string' ? objOrMsg : (msg ? `${msg} ${JSON.stringify(objOrMsg)}` : JSON.stringify(objOrMsg));
        addLogEntry('INFO', text);
        basePino.info(enriched, msg);
    },
    error: (objOrMsg, msg) => {
        const enriched = enrichWithTrace(objOrMsg);
        const text = typeof objOrMsg === 'string' ? objOrMsg : (msg ? `${msg} ${JSON.stringify(objOrMsg)}` : JSON.stringify(objOrMsg));
        addLogEntry('ERROR', text);
        basePino.error(enriched, msg);
    },
    warn: (objOrMsg, msg) => {
        const enriched = enrichWithTrace(objOrMsg);
        const text = typeof objOrMsg === 'string' ? objOrMsg : (msg ? `${msg} ${JSON.stringify(objOrMsg)}` : JSON.stringify(objOrMsg));
        addLogEntry('WARN', text);
        basePino.warn(enriched, msg);
    },
    debug: (objOrMsg, msg) => {
        const enriched = enrichWithTrace(objOrMsg);
        const text = typeof objOrMsg === 'string' ? objOrMsg : (msg ? `${msg} ${JSON.stringify(objOrMsg)}` : JSON.stringify(objOrMsg));
        addLogEntry('DEBUG', text);
        basePino.debug(enriched, msg);
    },
    fatal: (objOrMsg, msg) => {
        const enriched = enrichWithTrace(objOrMsg);
        const text = typeof objOrMsg === 'string' ? objOrMsg : (msg ? `${msg} ${JSON.stringify(objOrMsg)}` : JSON.stringify(objOrMsg));
        addLogEntry('ERROR', text);
        basePino.fatal(enriched, msg);
    },
};
