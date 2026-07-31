import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { getApiBaseUrl } from '../utils/apiBase';

interface LogEntry {
  id: string;
  time: string;
  level: 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';
  msg: string;
}

export const ServerLogsTerminal: React.FC = () => {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [filterText, setFilterText] = useState<string>('');
  const [isAutoScroll, setIsAutoScroll] = useState<boolean>(true);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [isLoadingLogs, setIsLoadingLogs] = useState<boolean>(false);

  const terminalEndRef = useRef<HTMLDivElement>(null);

  const fetchLogs = async () => {
    if (isPaused) return;
    setIsLoadingLogs(true);
    try {
      const baseUrl = getApiBaseUrl();
      const adminJwt = localStorage.getItem('adminToken');

      const res = await axios.get(`${baseUrl}/admin/terminal/logs`, {
        headers: {
          ...(adminJwt ? { Authorization: `Bearer ${adminJwt}` } : {}),
        },
      });

      if (res.data.status === 'success' && Array.isArray(res.data.logs)) {
        setLogs(res.data.logs);
      }
    } catch (err: any) {
      console.error('[ServerLogsTerminal] Error fetching logs:', err.message);
    } finally {
      setIsLoadingLogs(false);
    }
  };

  useEffect(() => {
    fetchLogs();
    const interval = setInterval(fetchLogs, 2000);
    return () => clearInterval(interval);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPaused]);

  useEffect(() => {
    if (isAutoScroll && terminalEndRef.current) {
      terminalEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs, isAutoScroll]);

  const filteredLogs = logs.filter((log) => {
    if (!filterText) return true;
    const query = filterText.toLowerCase();
    return (
      log.msg.toLowerCase().includes(query) ||
      log.level.toLowerCase().includes(query) ||
      log.time.toLowerCase().includes(query)
    );
  });

  return (
    <div className="space-y-4 animate-fade-overlay">
      {/* Terminal Control Bar */}
      <div className="bg-[#0f172a] p-4 rounded-xl border border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs font-mono">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse"></span>
            <span className="text-emerald-400 font-bold uppercase tracking-wider">Server Logs Terminal</span>
          </div>
          <span className="text-slate-500">•</span>
          <span className="text-slate-400">{filteredLogs.length} entries</span>
          {isLoadingLogs && <span className="text-indigo-400 text-[10px] animate-pulse">(updating...)</span>}
        </div>

        <div className="flex items-center gap-2">
          {/* Search Box */}
          <input
            type="text"
            placeholder="Filter logs..."
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            className="bg-[#1e293b] border border-slate-700 rounded-lg px-3 py-1 text-white placeholder-slate-500 focus:outline-none text-xs w-44"
          />

          <button
            onClick={() => setIsPaused(!isPaused)}
            className={`px-3 py-1 rounded-lg border font-mono transition-colors ${
              isPaused
                ? 'bg-amber-500/20 border-amber-500/40 text-amber-300 hover:bg-amber-500/30'
                : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {isPaused ? '▶ Resume' : '⏸ Pause'}
          </button>

          <button
            onClick={() => setIsAutoScroll(!isAutoScroll)}
            className={`px-3 py-1 rounded-lg border font-mono transition-colors ${
              isAutoScroll
                ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-300'
                : 'bg-slate-800 border-slate-700 text-slate-400'
            }`}
          >
            {isAutoScroll ? '⬇ AutoScroll ON' : '⬇ AutoScroll OFF'}
          </button>

          <button
            onClick={() => setLogs([])}
            className="px-3 py-1 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 rounded-lg transition-colors"
          >
            🧹 Clear
          </button>
        </div>
      </div>

      {/* Terminal Output Console */}
      <div className="bg-[#090d16] border border-slate-800 rounded-2xl p-4 h-[540px] overflow-y-auto font-mono text-xs shadow-2xl selection:bg-indigo-500/30 selection:text-white">
        {filteredLogs.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-slate-600 space-y-2">
            <span className="text-2xl">📟</span>
            <span>No log entries match your filter.</span>
          </div>
        ) : (
          <div className="space-y-1.5">
            {filteredLogs.map((log) => {
              let levelColor = 'text-sky-400 bg-sky-500/10 border-sky-500/30';
              if (log.level === 'WARN') levelColor = 'text-amber-400 bg-amber-500/10 border-amber-500/30';
              if (log.level === 'ERROR') levelColor = 'text-rose-400 bg-rose-500/10 border-rose-500/30';
              if (log.level === 'DEBUG') levelColor = 'text-purple-400 bg-purple-500/10 border-purple-500/30';

              return (
                <div key={log.id} className="flex items-start gap-3 hover:bg-slate-900/60 p-1 rounded transition-colors group">
                  <span className="text-slate-500 select-none text-[11px] shrink-0 font-light">{log.time}</span>
                  <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 ${levelColor}`}>
                    {log.level}
                  </span>
                  <span className="text-slate-200 group-hover:text-white break-all leading-relaxed">{log.msg}</span>
                </div>
              );
            })}
            <div ref={terminalEndRef} />
          </div>
        )}
      </div>
    </div>
  );
};
