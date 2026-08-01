import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { Bell, Smartphone, Users, RefreshCw, Send, CheckCircle, AlertTriangle, ShieldCheck, Zap } from 'lucide-react';
import { getApiBaseUrl } from '../utils/apiBase';

interface FcmStatus {
  configured: boolean;
  totalActiveDevices: number;
  riderDevices: number;
  driverDevices: number;
  totalDispatchedLogs: number;
  timestamp: string;
}

export const FcmGateway: React.FC = () => {
  const [status, setStatus] = useState<FcmStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Push Dispatch State
  const [targetAudience, setTargetAudience] = useState<'ALL_RIDERS' | 'ALL_DRIVERS' | 'ALL_USERS' | 'SINGLE'>('ALL_RIDERS');
  const [targetPhone, setTargetPhone] = useState('');
  const [pushTitle, setPushTitle] = useState('');
  const [pushBody, setPushBody] = useState('');
  const [deepLink, setDeepLink] = useState('/promotions');
  const [imageUrl, setImageUrl] = useState('');
  const [sending, setSending] = useState(false);
  const [dispatchResult, setDispatchResult] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const fetchFcmStatus = useCallback(async () => {
    try {
      setError(null);
      const token = localStorage.getItem('adminToken') || localStorage.getItem('admin_token') || sessionStorage.getItem('adminToken') || sessionStorage.getItem('admin_token');
      const authHeader = token ? { Authorization: `Bearer ${token}` } : {};

      const res = await axios.get(`${getApiBaseUrl()}/admin/fcm/status`, { headers: authHeader });
      if (res.data?.success) {
        setStatus(res.data.fcm);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Failed to fetch FCM Push Gateway status');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFcmStatus();
    const interval = setInterval(fetchFcmStatus, 15000);
    return () => clearInterval(interval);
  }, [fetchFcmStatus]);

  const handleSendPush = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pushTitle.trim() || !pushBody.trim()) {
      setDispatchResult({ type: 'error', message: 'Please enter both Title and Body content for the push notification.' });
      return;
    }

    try {
      setSending(true);
      setDispatchResult(null);
      const token = localStorage.getItem('adminToken') || localStorage.getItem('admin_token') || sessionStorage.getItem('adminToken') || sessionStorage.getItem('admin_token');
      const authHeader = token ? { Authorization: `Bearer ${token}` } : {};

      const res = await axios.post(
        `${getApiBaseUrl()}/admin/fcm/send`,
        {
          targetAudience,
          phone: targetPhone.trim() || undefined,
          title: pushTitle.trim(),
          body: pushBody.trim(),
          deepLink: deepLink.trim() || '/home',
          imageUrl: imageUrl.trim() || undefined,
        },
        { headers: authHeader }
      );

      if (res.data?.success) {
        setDispatchResult({ type: 'success', message: res.data.message || '⚡ Mobile Push Notification dispatched successfully!' });
        setPushTitle('');
        setPushBody('');
        setTargetPhone('');
        fetchFcmStatus();
      }
    } catch (err: any) {
      setDispatchResult({ type: 'error', message: err.response?.data?.error || err.message || 'Failed to dispatch FCM push' });
    } finally {
      setSending(false);
    }
  };

  const applyPreset = (title: string, body: string, link: string) => {
    setPushTitle(title);
    setPushBody(body);
    setDeepLink(link);
  };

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
        <code key={`m-${k}`} className="px-1 py-0.5 bg-purple-100/80 font-mono text-[11px] rounded text-purple-900 border border-purple-200">{m}</code>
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
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-semibold text-slate-900">FCM Mobile Push Gateway</h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-50 text-purple-700 border border-purple-200 flex items-center gap-1">
              <Zap size={12} /> Firebase Cloud Messaging
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Direct FCM Push notification dispatcher, active mobile device telemetry & target audience broadcasts.
          </p>
        </div>

        <button
          onClick={fetchFcmStatus}
          disabled={loading}
          className="px-3.5 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2 shadow-sm transition-all"
        >
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          Refresh Stats
        </button>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm flex items-center gap-2">
          <AlertTriangle size={18} className="flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* FCM Status Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Engine Status */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">FCM Engine</span>
            {status?.configured ? (
              <span className="p-1 bg-emerald-50 text-emerald-600 rounded">
                <CheckCircle size={16} />
              </span>
            ) : (
              <span className="p-1 bg-amber-50 text-amber-600 rounded">
                <AlertTriangle size={16} />
              </span>
            )}
          </div>
          <div className="mt-2">
            <div className="text-lg font-semibold text-slate-900">
              {status?.configured ? 'Active & Ready' : 'Credentials Missing'}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {status?.configured ? 'Firebase Admin SDK credentials valid' : 'Set FIREBASE_PROJECT_ID in env'}
            </p>
          </div>
        </div>

        {/* Total Active Mobile Devices */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Registered Devices</span>
            <span className="p-1 bg-purple-50 text-purple-600 rounded">
              <Smartphone size={16} />
            </span>
          </div>
          <div className="mt-2">
            <div className="text-lg font-semibold text-purple-900">{status?.totalActiveDevices ?? 0}</div>
            <p className="text-xs text-slate-500 mt-0.5">Active app FCM tokens in database</p>
          </div>
        </div>

        {/* Rider vs Driver Devices */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">App Audience</span>
            <span className="p-1 bg-blue-50 text-blue-600 rounded">
              <Users size={16} />
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <div>
              <div className="text-base font-semibold text-blue-900">{status?.riderDevices ?? 0}</div>
              <p className="text-[11px] text-slate-500">Riders</p>
            </div>
            <div className="h-6 w-px bg-slate-200" />
            <div>
              <div className="text-base font-semibold text-emerald-900">{status?.driverDevices ?? 0}</div>
              <p className="text-[11px] text-slate-500">Drivers</p>
            </div>
          </div>
        </div>

        {/* Dispatched Logs */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Push History</span>
            <span className="p-1 bg-emerald-50 text-emerald-600 rounded">
              <ShieldCheck size={16} />
            </span>
          </div>
          <div className="mt-2">
            <div className="text-lg font-semibold text-slate-900">{status?.totalDispatchedLogs ?? 0}</div>
            <p className="text-xs text-slate-500 mt-0.5">Total FCM push dispatches logged</p>
          </div>
        </div>
      </div>

      {/* Main Layout: Form & Mobile Preview */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Bell size={18} className="text-purple-600" />
            Mobile Push Dispatcher
          </h2>
          <span className="text-xs font-medium text-slate-500">FCM Standard Protocol</span>
        </div>

        {dispatchResult && (
          <div className={`p-3.5 rounded-xl text-sm font-medium ${
            dispatchResult.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-red-50 text-red-800 border border-red-200'
          }`}>
            {dispatchResult.message}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 Cols: Form */}
          <div className="lg:col-span-2 space-y-4">

            {/* Quick Presets */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs">
              <span className="font-medium text-slate-700">Quick Templates:</span>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => applyPreset('Surge Pricing & Bonus Fares', 'High demand in your area. Earn 1.5x bonus on all rides completed in the next 2 hours.', '/rides/active')}
                  className="px-2.5 py-1 bg-white border border-slate-200 text-slate-700 rounded text-xs hover:bg-slate-100 transition-all"
                >
                  Driver Surge Bonus
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('20% Off Weekend Special', 'Use code RIDEO20 to get 20% flat discount on your next 3 city rides.', '/promotions')}
                  className="px-2.5 py-1 bg-white border border-slate-200 text-slate-700 rounded text-xs hover:bg-slate-100 transition-all"
                >
                  Rider Discount Code
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('App Maintenance Notice', 'Mr. Rideo system maintenance scheduled tonight 2:00 AM - 3:00 AM. Rides will operate normally.', '/home')}
                  className="px-2.5 py-1 bg-white border border-slate-200 text-slate-700 rounded text-xs hover:bg-slate-100 transition-all"
                >
                  Maintenance Alert
                </button>
              </div>
            </div>

            <form onSubmit={handleSendPush} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Target Audience *
                  </label>
                  <select
                    value={targetAudience}
                    onChange={(e) => setTargetAudience(e.target.value as any)}
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg text-xs bg-white focus:outline-none focus:ring-1 focus:ring-purple-500"
                  >
                    <option value="ALL_RIDERS">All Active Riders ({status?.riderDevices ?? 0} devices)</option>
                    <option value="ALL_DRIVERS">All Active Drivers ({status?.driverDevices ?? 0} devices)</option>
                    <option value="ALL_USERS">All Active Users ({status?.totalActiveDevices ?? 0} devices)</option>
                    <option value="SINGLE">Single Recipient (Phone Number)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Target Phone Number {targetAudience === 'SINGLE' ? '*' : '(Ignored)'}
                  </label>
                  <input
                    type="text"
                    disabled={targetAudience !== 'SINGLE'}
                    placeholder={targetAudience === 'SINGLE' ? 'e.g. +919876543210' : 'Applies to all selected recipients'}
                    value={targetPhone}
                    onChange={(e) => setTargetPhone(e.target.value)}
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-purple-500 disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Push Title *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Fleet Special Announcement"
                    value={pushTitle}
                    onChange={(e) => setPushTitle(e.target.value)}
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-purple-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    App Deep Link Target
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. /promotions or /rides/active"
                    value={deepLink}
                    onChange={(e) => setDeepLink(e.target.value)}
                    className="w-full h-9 px-3 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-purple-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Notification Message Body *
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="Enter mobile push notification text..."
                  value={pushBody}
                  onChange={(e) => setPushBody(e.target.value)}
                  className="w-full p-3 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-purple-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Banner Image URL (Optional)
                </label>
                <input
                  type="url"
                  placeholder="e.g. https://example.com/banner.jpg"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  className="w-full h-9 px-3 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-purple-500"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={sending}
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white text-xs font-medium rounded-lg flex items-center gap-2 shadow-sm transition-all disabled:opacity-50"
                >
                  <Send size={14} />
                  {sending ? 'Dispatching...' : 'Send FCM Push Notification'}
                </button>
              </div>
            </form>
          </div>

          {/* Right Col: Clean Light Mobile Preview */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs text-slate-600 pb-2 border-b border-slate-200">
                <span className="flex items-center gap-1.5 font-mono text-slate-700">
                  <Smartphone size={14} className="text-purple-600" /> Mobile Push Preview
                </span>
                <span className="text-[11px] text-slate-500">10:00 AM</span>
              </div>

              {/* Mobile Notification Card */}
              <div className="mt-4 bg-white border border-slate-200 rounded-xl p-3 shadow-sm space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <div className="w-4 h-4 rounded bg-purple-600 flex items-center justify-center text-[9px] font-semibold text-white">
                      MR
                    </div>
                    <span className="text-[11px] font-medium text-slate-700">Mr. Rideo</span>
                  </div>
                  <span className="text-[10px] text-slate-400">now</span>
                </div>

                <div className="text-xs font-medium text-slate-900">
                  {pushTitle || 'Notification Title'}
                </div>
                <div className="text-xs text-slate-600 leading-snug">
                  {pushBody ? renderFormattedText(pushBody) : 'Notification text message body content preview will appear here on user devices.'}
                </div>

                {imageUrl && (
                  <div className="mt-2 rounded-lg overflow-hidden border border-slate-200 max-h-28">
                    <img src={imageUrl} alt="Push banner" className="w-full h-full object-cover" />
                  </div>
                )}

                <div className="pt-1.5 flex justify-between items-center text-[10px] text-purple-700 font-mono">
                  <span>Target: {deepLink || '/home'}</span>
                  <span>Tap to open</span>
                </div>
              </div>
            </div>

            <div className="mt-4 text-center text-[11px] text-slate-400">
              Live push card preview
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
