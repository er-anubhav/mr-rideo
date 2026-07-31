export interface LogEntry {
    id: string;
    time: string;
    level: 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';
    msg: string;
}
export declare const recentLogBuffer: LogEntry[];
export declare function addLogEntry(level: 'INFO' | 'WARN' | 'ERROR' | 'DEBUG', msg: string): void;
export declare const logger: {
    info: (objOrMsg: any, msg?: string) => void;
    error: (objOrMsg: any, msg?: string) => void;
    warn: (objOrMsg: any, msg?: string) => void;
    debug: (objOrMsg: any, msg?: string) => void;
    fatal: (objOrMsg: any, msg?: string) => void;
};
