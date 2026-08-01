import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
  RefreshCw, LogOut, CheckCircle, AlertTriangle,
  QrCode, Send, Zap, Activity, Radio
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
        phone: targetPhone.trim() || undefined,
        title: broadcastTitle.trim(),
        body: broadcastBody.trim(),
      }, { headers: authHeader });

      if (res.data?.success) {
        setBroadcastStatus({ type: 'success', message: '📢 Broadcast event created in Outbox and enqueued for dispatch!' });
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

  return (
    <div className="p-7 max-w-7xl mx-auto space-y-6">
      {/* Top Header */}
      <div className="flex items-center justify-between flex-wrap gap-4 border-b border-[var(--border)] pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-[var(--text-primary)]">WhatsApp Gateway</h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-300">
              Baileys Engine
            </span>
          </div>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Real-time Baileys WebSocket status, live QR pairing, queue metrics & broadcast dispatches.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={fetchStatusAndQr}
            disabled={loading}
            className="px-3.5 py-2 bg-white border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 flex items-center gap-2 shadow-sm transition-all"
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

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* 1. Connection Status Card */}
        <div className="lg:col-span-1 bg-white border border-gray-200 rounded-2xl p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2">
                <Radio size={18} className="text-emerald-500" />
                Connection Status
              </h2>
              <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
                health?.authenticated && health?.connected
                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                  : 'bg-amber-100 text-amber-800 border border-amber-300'
              }`}>
                {health?.authenticated && health?.connected ? 'CONNECTED' : health?.authenticated ? 'AUTHENTICATED' : 'DISCONNECTED'}
              </span>
            </div>

            <div className="space-y-3.5 py-2">
              <div className="flex justify-between items-center text-sm py-2 border-b border-gray-100">
                <span className="text-gray-500">Authentication</span>
                <span className="font-semibold text-gray-900 flex items-center gap-1.5">
                  {health?.authenticated ? (
                    <>
                      <CheckCircle size={15} className="text-emerald-500" /> Linked
                    </>
                  ) : (
                    <>
                      <AlertTriangle size={15} className="text-amber-500" /> Not Paired
                    </>
                  )}
                </span>
              </div>

              <div className="flex justify-between items-center text-sm py-2 border-b border-gray-100">
                <span className="text-gray-500">Active JID / Phone</span>
                <span className="font-mono font-medium text-gray-800 text-xs">
                  {health?.userJid || '—'}
                </span>
              </div>

              <div className="flex justify-between items-center text-sm py-2 border-b border-gray-100">
                <span className="text-gray-500">Reconnect Attempts</span>
                <span className="font-semibold text-gray-900">
                  {health?.reconnectAttempts ?? 0}
                </span>
              </div>
            </div>
          </div>

          {/* QR Display */}
          {!health?.authenticated && (
            <div className="mt-6 pt-4 border-t border-gray-100 flex flex-col items-center text-center">
              <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-gray-600">
                <QrCode size={16} /> Scan with WhatsApp on your Phone
              </div>
              {qrBase64 ? (
                <div className="p-3 bg-white border-2 border-dashed border-emerald-400 rounded-2xl shadow-inner">
                  <img src={qrBase64} alt="WhatsApp QR Code" className="w-52 h-52 object-contain" />
                </div>
              ) : (
                <div className="w-52 h-52 bg-gray-50 border border-gray-200 rounded-2xl flex flex-col items-center justify-center p-4 text-xs text-gray-400">
                  <RefreshCw size={24} className="animate-spin mb-2 text-emerald-500" />
                  Generating QR Code...
                </div>
              )}
              <p className="text-xs text-gray-400 mt-3">
                WhatsApp ➔ Linked Devices ➔ Link a Device
              </p>
            </div>
          )}
        </div>

        {/* 2. Notification Queue & System Metrics */}
        <div className="lg:col-span-2 space-y-6">

          {/* Queue Metrics */}
          <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm">
            <h2 className="text-base font-semibold text-gray-900 mb-4 flex items-center gap-2">
              <Activity size={18} className="text-indigo-500" />
              BullMQ Outbox Dispatch Queue
            </h2>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="p-4 bg-emerald-50 border border-emerald-100 rounded-xl">
                <div className="text-xs font-semibold text-emerald-700 uppercase tracking-wider">Completed</div>
                <div className="text-2xl font-bold text-emerald-900 mt-1">{queue?.completed ?? 0}</div>
              </div>
              <div className="p-4 bg-indigo-50 border border-indigo-100 rounded-xl">
                <div className="text-xs font-semibold text-indigo-700 uppercase tracking-wider">Active</div>
                <div className="text-2xl font-bold text-indigo-900 mt-1">{queue?.active ?? 0}</div>
              </div>
              <div className="p-4 bg-amber-50 border border-amber-100 rounded-xl">
                <div className="text-xs font-semibold text-amber-700 uppercase tracking-wider">Waiting</div>
                <div className="text-2xl font-bold text-amber-900 mt-1">{queue?.waiting ?? 0}</div>
              </div>
              <div className="p-4 bg-rose-50 border border-rose-100 rounded-xl">
                <div className="text-xs font-semibold text-rose-700 uppercase tracking-wider">Failed</div>
                <div className="text-2xl font-bold text-rose-900 mt-1">{queue?.failed ?? 0}</div>
              </div>
            </div>
          </div>

          {/* 3. Send Broadcast / Announcement Form */}
          <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm">
            <h2 className="text-base font-semibold text-gray-900 mb-1 flex items-center gap-2">
              <Send size={18} className="text-emerald-600" />
              Send Personalized Broadcast & Alert
            </h2>
            <p className="text-xs text-gray-500 mb-4">
              Dispatches custom push notifications & WhatsApp alerts to riders, drivers, or specific phone numbers.
            </p>

            {broadcastStatus && (
              <div className={`p-3.5 mb-4 rounded-xl text-sm font-medium ${
                broadcastStatus.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-red-50 text-red-800 border border-red-200'
              }`}>
                {broadcastStatus.message}
              </div>
            )}

            <form onSubmit={handleSendBroadcast} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Target Phone Number (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. +919876543210 (leave empty for broadcast)"
                    value={targetPhone}
                    onChange={(e) => setTargetPhone(e.target.value)}
                    className="w-full h-10 px-3 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Notification Title *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 📢 Special Fleet Announcement"
                    value={broadcastTitle}
                    onChange={(e) => setBroadcastTitle(e.target.value)}
                    className="w-full h-10 px-3 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Message Content *
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="Enter message body..."
                  value={broadcastBody}
                  onChange={(e) => setBroadcastBody(e.target.value)}
                  className="w-full p-3 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={broadcastSending}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-xl flex items-center gap-2 shadow-sm transition-all disabled:opacity-50"
                >
                  <Send size={16} />
                  {broadcastSending ? 'Dispatching...' : 'Dispatch Broadcast'}
                </button>
              </div>
            </form>
          </div>

        </div>

      </div>
    </div>
  );
};
