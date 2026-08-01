import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { Sliders, Power, Smartphone, Zap, CheckCircle, AlertTriangle, RefreshCw, ToggleLeft, ToggleRight, ShieldAlert, Activity } from 'lucide-react';
import { getApiBaseUrl } from '../utils/apiBase';

interface FlagDefinition {
  description: string;
  enabled: boolean;
  source: string;
}

export const NotificationControlCenter: React.FC = () => {
  const [flags, setFlags] = useState<Record<string, FlagDefinition> | null>(null);
  const [loading, setLoading] = useState(true);
  const [updatingKey, setUpdatingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchFlags = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const token = localStorage.getItem('adminToken') || localStorage.getItem('admin_token') || sessionStorage.getItem('adminToken') || sessionStorage.getItem('admin_token');
      const authHeader = token ? { Authorization: `Bearer ${token}` } : {};

      const res = await axios.get(`${getApiBaseUrl()}/admin/notifications/flags`, { headers: authHeader });
      if (res.data?.success) {
        setFlags(res.data.flags);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Failed to fetch notification feature flags');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFlags();
    const interval = setInterval(fetchFlags, 10000);
    return () => clearInterval(interval);
  }, [fetchFlags]);

  const handleToggleFlag = async (flagKey: string, currentStatus: boolean) => {
    try {
      setUpdatingKey(flagKey);
      const token = localStorage.getItem('adminToken') || localStorage.getItem('admin_token') || sessionStorage.getItem('adminToken') || sessionStorage.getItem('admin_token');
      const authHeader = token ? { Authorization: `Bearer ${token}` } : {};

      const res = await axios.put(
        `${getApiBaseUrl()}/admin/notifications/flags`,
        { flags: { [flagKey]: !currentStatus } },
        { headers: authHeader }
      );

      if (res.data?.success) {
        setFlags(res.data.flags);
      }
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to update feature flag');
    } finally {
      setUpdatingKey(null);
    }
  };

  const getEventBadgeColor = (key: string) => {
    if (key.includes('SOS')) return 'bg-rose-100 text-rose-800 border-rose-200';
    if (key.includes('OTP')) return 'bg-amber-100 text-amber-800 border-amber-200';
    if (key.includes('RIDE') || key.includes('DRIVER')) return 'bg-blue-100 text-blue-800 border-blue-200';
    if (key.includes('KYC') || key.includes('ACCOUNT')) return 'bg-purple-100 text-purple-800 border-purple-200';
    return 'bg-indigo-100 text-indigo-800 border-indigo-200';
  };

  return (
    <div className="p-7 w-full flex-1 space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Notification Control Center</h1>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">Real-time Redis Persistence</span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Manage system-wide notification dispatches, channel switches (FCM Mobile Push & WhatsApp Baileys), and per-service event rules.
          </p>
        </div>

        <button
          onClick={fetchFlags}
          disabled={loading}
          className="px-3.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg flex items-center gap-1.5 shadow-xs transition-all"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Refresh Status
        </button>
      </div>

      {error && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs flex items-center gap-2">
          <ShieldAlert size={16} className="text-rose-600 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {flags ? (
        <div className="space-y-6">
          {/* Master Switch Banner */}
          {flags['NOTIF_MASTER_ENABLE'] && (
            <div
              className={`p-5 rounded-2xl border flex items-center justify-between transition-all shadow-xs ${
                flags['NOTIF_MASTER_ENABLE'].enabled
                  ? 'bg-emerald-50/80 border-emerald-300 text-emerald-950'
                  : 'bg-rose-50 border-rose-300 text-rose-950'
              }`}
            >
              <div className="flex items-center gap-4">
                <div
                  className={`p-3 rounded-2xl ${
                    flags['NOTIF_MASTER_ENABLE'].enabled ? 'bg-emerald-600 text-white shadow-sm' : 'bg-rose-600 text-white shadow-sm'
                  }`}
                >
                  <Power size={24} />
                </div>
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-base font-bold tracking-tight">System Notification Master Switch</h2>
                    <span
                      className={`text-xs font-mono font-bold px-2.5 py-0.5 rounded-full ${
                        flags['NOTIF_MASTER_ENABLE'].enabled
                          ? 'bg-emerald-200 text-emerald-900'
                          : 'bg-rose-200 text-rose-900'
                      }`}
                    >
                      {flags['NOTIF_MASTER_ENABLE'].enabled ? '● DISPATCH ENGINE ONLINE' : 'PAUSED SYSTEM-WIDE'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    {flags['NOTIF_MASTER_ENABLE'].description}. Disabling this switch pauses all outgoing FCM pushes and WhatsApp pings.
                  </p>
                </div>
              </div>

              <button
                onClick={() => handleToggleFlag('NOTIF_MASTER_ENABLE', flags['NOTIF_MASTER_ENABLE'].enabled)}
                disabled={updatingKey === 'NOTIF_MASTER_ENABLE'}
                className={`px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm transition-all cursor-pointer ${
                  flags['NOTIF_MASTER_ENABLE'].enabled
                    ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                    : 'bg-rose-600 hover:bg-rose-700 text-white'
                }`}
              >
                {updatingKey === 'NOTIF_MASTER_ENABLE' ? (
                  <RefreshCw size={16} className="animate-spin" />
                ) : flags['NOTIF_MASTER_ENABLE'].enabled ? (
                  <ToggleRight size={20} />
                ) : (
                  <ToggleLeft size={20} />
                )}
                {flags['NOTIF_MASTER_ENABLE'].enabled ? 'Master ON' : 'Master OFF'}
              </button>
            </div>
          )}

          {/* Global Communication Channels Grid */}
          <div>
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3 flex items-center gap-1.5">
              <Activity size={14} className="text-indigo-600" /> Global Communication Channels
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {['NOTIF_FCM_GLOBAL_ENABLE', 'NOTIF_WHATSAPP_GLOBAL_ENABLE'].map((flagKey) => {
                const flag = flags[flagKey];
                if (!flag) return null;
                const isFcm = flagKey.includes('FCM');

                return (
                  <div
                    key={flagKey}
                    className="p-4 bg-white border border-slate-200 rounded-xl shadow-2xs flex items-center justify-between hover:border-slate-300 transition-all"
                  >
                    <div className="flex items-center gap-3">
                      <div className={`p-2.5 rounded-xl ${isFcm ? 'bg-purple-100 text-purple-700' : 'bg-emerald-100 text-emerald-700'}`}>
                        {isFcm ? <Smartphone size={20} /> : <Zap size={20} />}
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-slate-900">{isFcm ? 'FCM Mobile Push Gateway' : 'WhatsApp Baileys Engine'}</div>
                        <div className="text-xs text-slate-500 mt-0.5">{flag.description}</div>
                      </div>
                    </div>

                    <button
                      onClick={() => handleToggleFlag(flagKey, flag.enabled)}
                      disabled={updatingKey === flagKey}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                        flag.enabled
                          ? 'bg-slate-900 text-white hover:bg-slate-800 shadow-2xs'
                          : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                      }`}
                    >
                      {updatingKey === flagKey ? (
                        <RefreshCw size={14} className="animate-spin" />
                      ) : flag.enabled ? (
                        <CheckCircle size={14} className="text-emerald-400" />
                      ) : (
                        <AlertTriangle size={14} className="text-slate-400" />
                      )}
                      {flag.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* External Infrastructure & Service Master Switches */}
          <div>
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3 flex items-center gap-1.5">
              <ShieldAlert size={14} className="text-purple-600" /> External Infrastructure & Service Switches
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {Object.entries(flags)
                .filter(([key]) => key.startsWith('SERVICE_'))
                .map(([key, flag]) => {
                  const serviceName = key.replace('SERVICE_', '').replace('_ENABLE', '');
                  return (
                    <div
                      key={key}
                      className={`p-4 rounded-xl border transition-all flex flex-col justify-between ${
                        flag.enabled
                          ? 'bg-white border-slate-200 shadow-2xs hover:border-slate-300'
                          : 'bg-rose-50/50 border-rose-200'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-200">
                            {serviceName}
                          </span>
                          <span
                            className={`text-[9px] font-semibold px-2 py-0.5 rounded-full ${
                              flag.enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-200 text-rose-900 font-bold'
                            }`}
                          >
                            {flag.enabled ? 'ONLINE' : 'OFFLINE'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 font-medium leading-relaxed">{flag.description}</p>
                      </div>

                      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                        <span className="font-mono text-[10px]">Source: {flag.source}</span>
                        <button
                          onClick={() => handleToggleFlag(key, flag.enabled)}
                          disabled={updatingKey === key}
                          className={`px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                            flag.enabled
                              ? 'bg-slate-900 text-white hover:bg-slate-800'
                              : 'bg-rose-600 text-white hover:bg-rose-700'
                          }`}
                        >
                          {updatingKey === key ? '...' : flag.enabled ? 'Turn Off' : 'Turn On'}
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Per-Service Event Controls Matrix */}
          <div>
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3 flex items-center gap-1.5">
              <Sliders size={14} className="text-indigo-600" /> Service Event Rules Matrix
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {Object.entries(flags)
                .filter(([key]) => key.startsWith('NOTIF_EVENT_'))
                .map(([key, flag]) => {
                  const eventName = key.replace('NOTIF_EVENT_', '');
                  return (
                    <div
                      key={key}
                      className={`p-4 rounded-xl border transition-all flex flex-col justify-between ${
                        flag.enabled
                          ? 'bg-white border-slate-200 shadow-2xs hover:border-slate-300'
                          : 'bg-slate-50 border-slate-200 opacity-75'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${getEventBadgeColor(eventName)}`}>
                            {eventName}
                          </span>
                          <span
                            className={`text-[9px] font-semibold px-2 py-0.5 rounded-full ${
                              flag.enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {flag.enabled ? 'ACTIVE' : 'DISABLED'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 font-normal leading-relaxed">{flag.description}</p>
                      </div>

                      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                        <span className="font-mono text-[10px]">Source: {flag.source}</span>
                        <button
                          onClick={() => handleToggleFlag(key, flag.enabled)}
                          disabled={updatingKey === key}
                          className={`px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                            flag.enabled
                              ? 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200'
                              : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                          }`}
                        >
                          {updatingKey === key ? '...' : flag.enabled ? 'Turn Off' : 'Turn On'}
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      ) : (
        <div className="text-center py-12 text-xs text-slate-400">Loading notification feature flags...</div>
      )}
    </div>
  );
};
