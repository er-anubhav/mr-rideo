import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
  RefreshCw, LogOut, CheckCircle, AlertTriangle,
  QrCode, Send, Zap, Activity, Radio, MessageSquare
} from 'lucide-react';
import { getApiBaseUrl } from '../utils/apiBase';

interface WhatsAppHealth {
  connected: boolean;
  authenticated: boolean;
  userJid: string | null;
  reconnectAttempts: number;
}

interface QueueJobCounts {
  active: number;
  completed: number;
  failed: number;
  delayed: number;
  waiting: number;
}

export const WhatsAppGateway: React.FC = () => {
  const [health, setHealth] = useState<WhatsAppHealth | null>(null);
  const [queue, setQueue] = useState<QueueJobCounts | null>(null);
  const [qrBase64, setQrBase64] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Broadcast state
  const [targetAudience, setTargetAudience] = useState<'SINGLE' | 'ALL_RIDERS' | 'ALL_DRIVERS' | 'ALL_USERS'>('SINGLE');
  const [targetPhone, setTargetPhone] = useState('');
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastBody, setBroadcastBody] = useState('');
  const [broadcastSending, setBroadcastSending] = useState(false);
  const [broadcastStatus, setBroadcastStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const fetchStatusAndQr = useCallback(async () => {
    try {
      setError(null);
      const token = localStorage.getItem('adminToken') || localStorage.getItem('admin_token') || sessionStorage.getItem('adminToken') || sessionStorage.getItem('admin_token');
      const authHeader = token ? { Authorization: `Bearer ${token}` } : {};

      // 1. Fetch Health
      const healthRes = await axios.get(`${getApiBaseUrl()}/admin/whatsapp/health`, { headers: authHeader });
      if (healthRes.data?.success) {
        setHealth(healthRes.data.whatsapp);
        setQueue(healthRes.data.queue);
      }

      // 2. Fetch QR if not authenticated
      if (!healthRes.data?.whatsapp?.authenticated) {
        const qrRes = await axios.get(`${getApiBaseUrl()}/admin/whatsapp/qr`, { headers: authHeader });
        if (qrRes.data?.success && qrRes.data?.qrBase64) {
          setQrBase64(qrRes.data.qrBase64);
        } else {
          setQrBase64(null);
        }
      } else {
        setQrBase64(null);
      }
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || 'Failed to fetch WhatsApp gateway status');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStatusAndQr();
    const interval = setInterval(fetchStatusAndQr, 5000); // Auto-refresh every 5s
    return () => clearInterval(interval);
  }, [fetchStatusAndQr]);

  const handleReconnect = async () => {
    try {
      setActionLoading(true);
      const token = localStorage.getItem('adminToken') || localStorage.getItem('admin_token') || sessionStorage.getItem('adminToken') || sessionStorage.getItem('admin_token');
      const authHeader = token ? { Authorization: `Bearer ${token}` } : {};
      await axios.post(`${getApiBaseUrl()}/admin/whatsapp/reconnect`, {}, { headers: authHeader });
      await fetchStatusAndQr();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Reconnect failed');
    } finally {
      setActionLoading(false);
    }
  };

  const handleLogout = async () => {
    if (!window.confirm('Are you sure you want to log out the WhatsApp session? You will need to scan the QR code again.')) return;
    try {
      setActionLoading(true);
      const token = localStorage.getItem('adminToken') || localStorage.getItem('admin_token') || sessionStorage.getItem('adminToken') || sessionStorage.getItem('admin_token');
      const authHeader = token ? { Authorization: `Bearer ${token}` } : {};
      await axios.post(`${getApiBaseUrl()}/admin/whatsapp/logout`, {}, { headers: authHeader });
      await fetchStatusAndQr();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Logout failed');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastTitle.trim() || !broadcastBody.trim()) {
      setBroadcastStatus({ type: 'error', message: 'Please enter both Title and Body content.' });
      return;
    }

    try {
      setBroadcastSending(true);
      setBroadcastStatus(null);
      const token = localStorage.getItem('adminToken') || localStorage.getItem('admin_token') || sessionStorage.getItem('adminToken') || sessionStorage.getItem('admin_token');
      const authHeader = token ? { Authorization: `Bearer ${token}` } : {};

      const res = await axios.post(`${getApiBaseUrl()}/admin/notifications/broadcast`, {
        targetAudience,
        phone: targetPhone.trim() || undefined,
        title: broadcastTitle.trim(),
        body: broadcastBody.trim(),
      }, { headers: authHeader });

      if (res.data?.success) {
        setBroadcastStatus({ type: 'success', message: res.data.message || 'Broadcast enqueued for WhatsApp & FCM Mobile Push dispatch.' });
        setBroadcastTitle('');
        setBroadcastBody('');
        setTargetPhone('');
        fetchStatusAndQr();
      }
    } catch (err: any) {
      setBroadcastStatus({ type: 'error', message: err.response?.data?.error || err.message || 'Failed to send broadcast' });
    } finally {
      setBroadcastSending(false);
    }
  };

  // Helper to parse & render WhatsApp markdown (*bold*, _italic_, ~strikethrough~, ```code```) live in preview
  const renderFormattedText = (text: string) => {
    if (!text) return null;
    const lines = text.split('\n');
    return lines.map((line, lineIdx) => {
      let parts: (string | React.ReactNode)[] = [line];

      const parsePattern = (
        currentParts: (string | React.ReactNode)[],
        regex: RegExp,
        renderFn: (match: string, key: number) => React.ReactNode
      ) => {
        const newParts: (string | React.ReactNode)[] = [];
        currentParts.forEach((part) => {
          if (typeof part !== 'string') {
            newParts.push(part);
            return;
          }
          let lastIndex = 0;
          let match: RegExpExecArray | null;
          let keyCounter = 0;
          regex.lastIndex = 0;
          while ((match = regex.exec(part)) !== null) {
            if (match.index > lastIndex) {
              newParts.push(part.substring(lastIndex, match.index));
            }
            newParts.push(renderFn(match[1], keyCounter++));
            lastIndex = regex.lastIndex;
          }
          if (lastIndex < part.length) {
            newParts.push(part.substring(lastIndex));
          }
        });
        return newParts;
      };

      // 1. Monospace: ```code```
      parts = parsePattern(parts, /```([^`]+)```/g, (m, k) => (
        <code key={`m-${k}`} className="px-1 py-0.5 bg-emerald-100/80 font-mono text-[11px] rounded text-emerald-900 border border-emerald-200">{m}</code>
      ));

      // 2. Bold: *text*
      parts = parsePattern(parts, /\*([^*]+)\*/g, (m, k) => (
        <strong key={`b-${k}`} className="font-semibold text-slate-900">{m}</strong>
      ));

      // 3. Italic: _text_
      parts = parsePattern(parts, /_([^_]+)_/g, (m, k) => (
        <em key={`i-${k}`} className="italic">{m}</em>
      ));

      // 4. Strikethrough: ~text~
      parts = parsePattern(parts, /~([^~]+)~/g, (m, k) => (
        <del key={`s-${k}`} className="line-through text-slate-400">{m}</del>
      ));

      return (
        <React.Fragment key={lineIdx}>
          {parts}
          {lineIdx < lines.length - 1 && <br />}
        </React.Fragment>
      );
    });
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Top Header */}
      <div className="flex items-center justify-between flex-wrap gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-semibold text-slate-900">WhatsApp Gateway</h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
              Baileys Engine
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Real-time Baileys WebSocket status, live QR pairing, queue metrics & broadcast dispatches.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={fetchStatusAndQr}
            disabled={loading}
            className="px-3.5 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2 shadow-sm transition-all"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            Refresh Status
          </button>
          <button
            onClick={handleReconnect}
            disabled={actionLoading}
            className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-sm font-medium flex items-center gap-2 shadow-sm transition-all"
          >
            <Zap size={15} />
            Force Reconnect
          </button>
          {health?.authenticated && (
            <button
              onClick={handleLogout}
              disabled={actionLoading}
              className="px-3.5 py-2 bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 rounded-lg text-sm font-medium flex items-center gap-2 shadow-sm transition-all"
            >
              <LogOut size={15} />
              Logout Session
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm flex items-center gap-2">
          <AlertTriangle size={18} />
          {error}
        </div>
      )}

      {/* Main Layout */}
      <div className="space-y-6">

        {/* Top Status & Queue Metrics Row */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* Connection Status Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Radio size={16} className="text-emerald-600" />
                  Connection Status
                </h2>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium tracking-wide ${
                  health?.authenticated && health?.connected
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                }`}>
                  {health?.authenticated && health?.connected ? 'Connected' : health?.authenticated ? 'Authenticated' : 'Disconnected'}
                </span>
              </div>

              <div className="space-y-3 py-1 text-xs">
                <div className="flex justify-between items-center py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Authentication</span>
                  <span className="font-medium text-slate-800 flex items-center gap-1.5">
                    {health?.authenticated ? (
                      <>
                        <CheckCircle size={14} className="text-emerald-600" /> Linked
                      </>
                    ) : (
                      <>
                        <AlertTriangle size={14} className="text-amber-600" /> Not Paired
                      </>
                    )}
                  </span>
                </div>

                <div className="flex justify-between items-center py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Active Phone JID</span>
                  <span className="font-mono text-slate-700">
                    {health?.userJid || '—'}
                  </span>
                </div>

                <div className="flex justify-between items-center py-1.5">
                  <span className="text-slate-500">Reconnect Attempts</span>
                  <span className="font-medium text-slate-800">
                    {health?.reconnectAttempts ?? 0}
                  </span>
                </div>
              </div>
            </div>

            {/* QR Display */}
            {!health?.authenticated && (
              <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col items-center text-center">
                <div className="mb-3 flex items-center gap-1.5 text-xs text-slate-600">
                  <QrCode size={15} /> Scan with WhatsApp on your Phone
                </div>
                {qrBase64 ? (
                  <div className="p-2.5 bg-white border border-emerald-200 rounded-xl shadow-sm">
                    <img src={qrBase64} alt="WhatsApp QR Code" className="w-44 h-44 object-contain" />
                  </div>
                ) : (
                  <div className="w-44 h-44 bg-slate-50 border border-slate-200 rounded-xl flex flex-col items-center justify-center p-4 text-xs text-slate-400">
                    <RefreshCw size={20} className="animate-spin mb-2 text-emerald-600" />
                    Generating QR Code...
                  </div>
                )}
                <p className="text-xs text-slate-400 mt-2">
                  WhatsApp ➔ Linked Devices ➔ Link a Device
                </p>
              </div>
            )}
          </div>

          {/* Queue Metrics */}
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 mb-4 flex items-center gap-2">
                <Activity size={16} className="text-indigo-600" />
                Outbox Dispatch Queue
              </h2>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="p-4 bg-emerald-50/50 border border-emerald-100 rounded-xl">
                  <div className="text-xs font-medium text-emerald-700">Completed</div>
                  <div className="text-xl font-semibold text-emerald-900 mt-1">{queue?.completed ?? 0}</div>
                </div>
                <div className="p-4 bg-indigo-50/50 border border-indigo-100 rounded-xl">
                  <div className="text-xs font-medium text-indigo-700">Active</div>
                  <div className="text-xl font-semibold text-indigo-900 mt-1">{queue?.active ?? 0}</div>
                </div>
                <div className="p-4 bg-amber-50/50 border border-amber-100 rounded-xl">
                  <div className="text-xs font-medium text-amber-700">Waiting</div>
                  <div className="text-xl font-semibold text-amber-900 mt-1">{queue?.waiting ?? 0}</div>
                </div>
                <div className="p-4 bg-rose-50/50 border border-rose-100 rounded-xl">
                  <div className="text-xs font-medium text-rose-700">Failed</div>
                  <div className="text-xl font-semibold text-rose-900 mt-1">{queue?.failed ?? 0}</div>
                </div>
              </div>
            </div>

            <div className="mt-4 pt-4 border-t border-slate-100 text-xs text-slate-500">
              Queue background jobs managed by Redis & BullMQ outbox relay.
            </div>
          </div>
        </div>

        {/* Send Broadcast Section */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Send size={18} className="text-emerald-600" />
              WhatsApp Broadcast Dispatcher
            </h2>
            <span className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
              Baileys Native Formatting
            </span>
          </div>

          {broadcastStatus && (
            <div className={`p-3.5 rounded-xl text-sm font-medium ${
              broadcastStatus.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-red-50 text-red-800 border border-red-200'
            }`}>
              {broadcastStatus.message}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Form */}
            <div className="lg:col-span-2 space-y-4">

              {/* Formatting Toolbar */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-medium text-slate-700">Formatting Tools:</span>
                  <div className="flex gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setBroadcastBody((prev) => prev + ' *bold text* ')}
                      className="px-2.5 py-1 bg-white border border-slate-200 rounded text-xs font-medium hover:bg-slate-100 text-slate-700"
                    >
                      Bold (*text*)
                    </button>
                    <button
                      type="button"
                      onClick={() => setBroadcastBody((prev) => prev + ' _italic text_ ')}
                      className="px-2.5 py-1 bg-white border border-slate-200 rounded text-xs italic hover:bg-slate-100 text-slate-700"
                    >
                      Italic (_text_)
                    </button>
                    <button
                      type="button"
                      onClick={() => setBroadcastBody((prev) => prev + ' ~strikethrough~ ')}
                      className="px-2.5 py-1 bg-white border border-slate-200 rounded text-xs line-through hover:bg-slate-100 text-slate-700"
                    >
                      Strikethrough (~text~)
                    </button>
                    <button
                      type="button"
                      onClick={() => setBroadcastBody((prev) => prev + ' ```monospace text``` ')}
                      className="px-2.5 py-1 bg-white border border-slate-200 rounded text-xs font-mono hover:bg-slate-100 text-slate-700"
                    >
                      Monospace (```code```)
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-slate-200/60">
                  <span className="font-medium text-slate-700">Quick Templates:</span>
                  <button
                    type="button"
                    onClick={() => {
                      setBroadcastTitle('Fleet Announcement');
                      setBroadcastBody('Hello Partner,\n\nWe have updated driver commission rates for your area. Earn up to ₹1500 daily bonus.\n\nDrive Safe with Mr. Rideo.');
                    }}
                    className="px-2.5 py-1 bg-white border border-slate-200 text-slate-700 rounded text-xs hover:bg-slate-100"
                  >
                    Driver Bonus
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBroadcastTitle('Weekend Promotion');
                      setBroadcastBody('Hey Rider,\n\nEnjoy 20% OFF on all city rides this weekend using code RIDEO20.\n\nBook your ride now on Mr. Rideo.');
                    }}
                    className="px-2.5 py-1 bg-white border border-slate-200 text-slate-700 rounded text-xs hover:bg-slate-100"
                  >
                    Rider Discount
                  </button>
                </div>
              </div>

              <form onSubmit={handleSendBroadcast} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Target Audience *
                    </label>
                    <select
                      value={targetAudience}
                      onChange={(e) => setTargetAudience(e.target.value as any)}
                      className="w-full h-9 px-3 border border-slate-300 rounded-lg text-xs bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    >
                      <option value="SINGLE">Single Recipient (Phone/ID)</option>
                      <option value="ALL_RIDERS">All Active Riders</option>
                      <option value="ALL_DRIVERS">All Active Drivers</option>
                      <option value="ALL_USERS">All Active Users & Drivers</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Target Phone / User ID {targetAudience === 'SINGLE' ? '*' : '(Ignored)'}
                    </label>
                    <input
                      type="text"
                      disabled={targetAudience !== 'SINGLE'}
                      placeholder={targetAudience === 'SINGLE' ? 'e.g. +919876543210' : 'All selected recipients'}
                      value={targetPhone}
                      onChange={(e) => setTargetPhone(e.target.value)}
                      className="w-full h-9 px-3 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500 disabled:bg-slate-100 disabled:text-slate-400"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Notification Title *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Fleet Update Notice"
                      value={broadcastTitle}
                      onChange={(e) => setBroadcastTitle(e.target.value)}
                      className="w-full h-9 px-3 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Message Content *
                  </label>
                  <textarea
                    required
                    rows={4}
                    placeholder="Use *bold*, _italic_, ~strikethrough~, ```monospace```..."
                    value={broadcastBody}
                    onChange={(e) => setBroadcastBody(e.target.value)}
                    className="w-full p-3 border border-slate-300 rounded-lg text-xs font-mono focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={broadcastSending}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium rounded-lg flex items-center gap-2 shadow-sm transition-all disabled:opacity-50"
                  >
                    <Send size={14} />
                    {broadcastSending ? 'Dispatching...' : 'Dispatch Broadcast'}
                  </button>
                </div>
              </form>
            </div>

            {/* Clean Light Live Preview */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-xs text-slate-600 pb-2 border-b border-slate-200 font-medium">
                  <span className="flex items-center gap-1.5 text-slate-700">
                    <MessageSquare size={15} /> WhatsApp Preview
                  </span>
                  <span className="text-[11px] text-slate-500 font-mono">Baileys Engine</span>
                </div>

                <div className="mt-4 space-y-2">
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 shadow-sm text-slate-800 space-y-1">
                    <div className="text-xs font-medium text-emerald-900 border-b border-emerald-200/60 pb-1">
                      {broadcastTitle || 'Notification Title'}
                    </div>
                    <div className="text-xs font-sans leading-relaxed text-slate-700">
                      {broadcastBody ? renderFormattedText(broadcastBody) : 'Formatted text preview will render here.'}
                    </div>
                    <div className="text-[10px] text-emerald-600 text-right font-mono pt-1">
                      10:00 AM ✓✓
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-4 text-center text-[11px] text-slate-400">
                Live formatting preview
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
