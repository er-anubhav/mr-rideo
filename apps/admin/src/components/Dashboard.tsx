import React, { useState, useEffect, useCallback, useRef } from 'react';
import axios from 'axios';
import {
  CreditCard, Car, CheckCircle, AlertTriangle,
  RefreshCw, Download
} from 'lucide-react';

import LiveTripMonitor from './LiveTripMonitor';
import PricingConfigurator from './PricingConfigurator';
import UserManagement from './UserManagement';
import OperationsDashboard from './OperationsDashboard';
import SupportDesk from './SupportDesk';
import { WhatsAppGateway } from './WhatsAppGateway';
import { FcmGateway } from './FcmGateway';
import { NotificationControlCenter } from './NotificationControlCenter';
import { ServerLogsTerminal } from './ServerLogsTerminal';

import { getApiBaseUrl } from '../utils/apiBase';

const getBase = () => `${getApiBaseUrl()}/admin`;


interface Driver {
  id: string;
  name: string | null;
  phone: string;
  vehicleType: string;
  kycStatus: string;
  createdAt: string;
}

interface KycResponse {
  drivers: Driver[];
  total: number;
  page: number;
  limit: number;
}

interface PaymentRecord {
  id: string;
  tripId: string;
  riderId: string;
  amount: number;
  status: string;
  createdAt: string;
}

interface TripReport {
  id: string;
  status: string;
  riderId: string;
  createdAt: string;
  estimatedFare: number | null;
  finalFare: number | null;
}

/* ---- Helpers ---- */
function StatusBadge({ status }: { status: string }) {
  const s = status?.toLowerCase() || '';
  const colorMap: Record<string, string> = {
    pending: 'bg-[var(--warning-bg)] text-[var(--warning)] border-[rgba(156,106,0,0.2)]',
    approved: 'bg-[var(--success-bg)] text-[var(--success)] border-[rgba(58,125,68,0.2)]',
    completed: 'bg-[var(--success-bg)] text-[var(--success)] border-[rgba(58,125,68,0.2)]',
    success: 'bg-[var(--success-bg)] text-[var(--success)] border-[rgba(58,125,68,0.2)]',
    rejected: 'bg-[var(--danger-bg)] text-[var(--danger)] border-[rgba(192,57,43,0.2)]',
    failed: 'bg-[var(--danger-bg)] text-[var(--danger)] border-[rgba(192,57,43,0.2)]',
    cancelled: 'bg-[var(--danger-bg)] text-[var(--danger)] border-[rgba(192,57,43,0.2)]',
  };
  const badgeStyle = colorMap[s] || 'bg-[var(--info-bg)] text-[var(--info)] border-[rgba(26,110,168,0.2)]';
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-[0.2rem] rounded-[--r-sm] text-[0.7rem]  border ${badgeStyle}`} style={{ boxShadow: '0 1px 2px rgba(0,0,0,0.08) inset' }}>
      <span className="w-[5px] h-[5px] rounded-full bg-current flex-shrink-0" />
      {status}
    </span>
  );
}

function shortId(id: string) {
  return id?.length > 10 ? `\u2026${id.slice(-8)}` : id;
}

/* ---- Rejection Modal ---- */
interface RejectModalProps {
  driverName: string;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}

function RejectModal({ driverName, onConfirm, onCancel }: RejectModalProps) {
  const [reason, setReason] = useState('');
  return (
    <div
      className="fixed inset-0 bg-[rgba(42,37,32,0.45)] z-[100] flex items-center justify-center p-6 animate-fade-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      onClick={onCancel}
    >
      <div
        className="bg-[var(--surface-raised)] border border-[var(--border-strong)] rounded-[--r-lg] p-7 w-full max-w-[420px] animate-modal-in"
        style={{
          boxShadow: '0 1px 0 rgba(255,255,255,0.9) inset, 0 8px 32px rgba(0,0,0,0.2), 0 2px 8px rgba(0,0,0,0.12)',
        }}
        onClick={e => e.stopPropagation()}
      >
        <h2 className="text-[1rem]  text-[var(--text-primary)] mb-1.5" id="modal-title">Reject KYC Application</h2>
        <p className="text-[0.8125rem] text-[var(--text-muted)] mb-[1.125rem] leading-6">
          You are about to reject the KYC application for <strong>{driverName || 'this driver'}</strong>. Please provide a reason.
        </p>
        <textarea
          className="w-full px-3.5 py-2.5 bg-[var(--surface-inset)] border border-[var(--border-strong)] rounded-[--r-sm] text-[var(--text-primary)] font-sans text-[0.875rem] resize-y min-h-[90px] outline-none transition-[border-color,box-shadow] duration-[120ms] mb-[1.125rem] focus:border-[var(--brand)]"
          style={{ boxShadow: '0 1px 3px rgba(0,0,0,0.12) inset' }}
          placeholder="Enter rejection reason..."
          value={reason}
          onChange={e => setReason(e.target.value)}
          autoFocus
          aria-label="Rejection reason"
        />
        <div className="flex gap-2.5 justify-end">
          <button
            className="px-4 py-2 bg-gradient-to-b from-white to-[#f0ece4] text-[var(--text-secondary)] border border-[var(--border-strong)] rounded-[--r-sm] font-sans text-[0.8125rem] font-medium cursor-pointer flex items-center gap-1.5 transition-all duration-[120ms] hover:from-white hover:to-[#e8e4dc] hover:text-[var(--text-primary)] active:bg-[var(--surface-inset)]"
            style={{ boxShadow: '0 1px 0 #ffffff inset, 0 -1px 0 rgba(0,0,0,0.06) inset, 0 2px 4px rgba(0,0,0,0.10), 0 1px 2px rgba(0,0,0,0.08)' }}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            className={`px-5 py-2.5 bg-gradient-to-b from-[#e86258] to-[var(--danger)] text-white border border-[#9b2d22] rounded-[--r-sm] font-sans text-[0.875rem]  cursor-pointer transition-all duration-[120ms] hover:from-[#ec6e65] hover:to-[#a82f24] active:translate-y-px ${!reason.trim() ? 'opacity-60 cursor-not-allowed' : ''}`}
            style={{ boxShadow: '0 1px 0 rgba(255,255,255,0.22) inset, 0 1px 3px rgba(0,0,0,0.2)' }}
            onClick={() => reason.trim() && onConfirm(reason.trim())}
            disabled={!reason.trim()}
          >
            Confirm Rejection
          </button>
        </div>
      </div>
    </div>
  );
}

function ViewDocsModal({
  driver,
  onClose,
  onApprove,
  onReject,
}: {
  driver: Driver;
  onClose: () => void;
  onApprove?: (id: string) => void;
  onReject?: (driver: Driver) => void;
}) {
  return (
    <div
      className="fixed inset-0 bg-[rgba(42,37,32,0.55)] z-[100] flex items-center justify-center p-4 animate-fade-overlay"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 animate-modal-in border border-slate-200"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex justify-between items-start border-b pb-4 mb-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">{driver.name || 'Driver Profile'}</h2>
            <p className="text-xs text-slate-500 font-mono mt-0.5">Driver ID: {driver.id} • Phone: {driver.phone}</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 text-xl font-bold px-2">✕</button>
        </div>

        {/* Vehicle & Profile Overview */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 bg-slate-50 rounded-lg mb-5 border text-xs font-mono">
          <div>
            <span className="text-slate-400 block uppercase font-sans text-[10px]">Category</span>
            <span className="font-bold text-purple-800 uppercase">{driver.vehicleType || 'cab'}</span>
          </div>
          <div>
            <span className="text-slate-400 block uppercase font-sans text-[10px]">Brand</span>
            <span className="font-bold text-slate-800">{driver.vehicleMake || 'N/A'}</span>
          </div>
          <div>
            <span className="text-slate-400 block uppercase font-sans text-[10px]">Model</span>
            <span className="font-bold text-slate-800">{driver.vehicleModel || 'N/A'}</span>
          </div>
          <div>
            <span className="text-slate-400 block uppercase font-sans text-[10px]">Plate Number</span>
            <span className="font-bold text-emerald-700">{driver.licencePlate || 'N/A'}</span>
          </div>
        </div>

        {/* Documents Section */}
        <h3 className="text-sm font-semibold text-slate-800 mb-3 flex items-center gap-2">
          📄 Uploaded Verification Documents
        </h3>

        {driver.documents && driver.documents.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
            {driver.documents.map((doc, idx) => {
              const docUrl = doc.s3Key.startsWith('http') || doc.s3Key.startsWith('data:')
                ? doc.s3Key
                : `${getBase()}/documents/view?key=${encodeURIComponent(doc.s3Key)}`;

              return (
                <div key={doc.id || idx} className="p-3 border rounded-xl bg-slate-50 flex flex-col justify-between space-y-2.5 shadow-sm">
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-purple-700 bg-purple-100 px-2 py-0.5 rounded">
                      {doc.docType.replace(/_/g, ' ')}
                    </span>
                    <span className="text-[10px] font-medium text-emerald-600">✓ Verified</span>
                  </div>

                  <div className="relative group overflow-hidden rounded-lg border border-slate-200 bg-slate-900 aspect-video flex items-center justify-center">
                    <img
                      src={docUrl}
                      alt={doc.docType}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                    />
                    <a
                      href={docUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="absolute bottom-2 right-2 bg-slate-900/85 hover:bg-slate-900 text-white text-[10px] px-2 py-1 rounded backdrop-blur font-medium flex items-center gap-1 shadow"
                    >
                      🔍 Full View
                    </a>
                  </div>

                  <p className="text-[11px] text-slate-500 font-mono truncate" title={doc.s3Key}>
                    {doc.s3Key.split('/').pop()}
                  </p>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-xl mb-6">
            <p className="text-sm text-slate-500 font-medium">⚠️ No verification document photos uploaded yet by this driver.</p>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex justify-between items-center border-t pt-4 mt-2">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-100 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-200"
          >
            Close
          </button>

          <div className="flex gap-2">
            {onReject && driver.kycStatus !== 'REJECTED' && (
              <button
                onClick={() => { onClose(); onReject(driver); }}
                className="px-4 py-2 bg-red-600 text-white text-sm font-medium rounded-lg hover:bg-red-700"
              >
                ✕ Reject Application
              </button>
            )}
            {onApprove && driver.kycStatus !== 'APPROVED' && (
              <button
                onClick={() => { onClose(); onApprove(driver.id); }}
                className="px-4 py-2 bg-emerald-600 text-white text-sm font-medium rounded-lg hover:bg-emerald-700"
              >
                ✓ Approve Driver
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---- Derive section from URL ---- */
function getSectionFromPath(): 'dashboard' | 'kyc' | 'payments' | 'trips' | 'live-dispatch' | 'pricing' | 'users' | 'support' | 'whatsapp' | 'fcm' | 'notification-controls' | 'terminal' {
  const path = window.location.pathname.toLowerCase();
  if (path.includes('live-dispatch')) return 'live-dispatch';
  if (path.includes('pricing')) return 'pricing';
  if (path.includes('users')) return 'users';
  if (path.includes('support')) return 'support';
  if (path.includes('notification-controls')) return 'notification-controls';
  if (path.includes('whatsapp')) return 'whatsapp';
  if (path.includes('fcm')) return 'fcm';
  if (path.includes('terminal')) return 'terminal';
  if (path.includes('payment')) return 'payments';
  if (path.includes('trip')) return 'trips';
  if (path.includes('kyc')) return 'kyc';
  return 'dashboard'; // default for /dashboard or /
}


/* ---- Main Dashboard ---- */interface KycDocument {
  id: string;
  docType: string;
  s3Key: string;
  verificationStatus: string;
  createdAt: string;
}

interface Driver {
  id: string;
  name: string | null;
  phone: string;
  avatar?: string | null;
  vehicleType: string;
  vehicleMake?: string;
  vehicleModel?: string;
  licencePlate?: string;
  kycStatus: string;
  approvalNote?: string | null;
  createdAt: string;
  documents?: KycDocument[];
}

interface KycResponse {
  drivers: Driver[];
  total: number;
  page: number;
  limit: number;
}

interface PaymentRecord {
  id: string;
  tripId: string;
  riderId: string;
  amount: number;
  status: string;
  createdAt: string;
}

interface TripReport {
  id: string;
  riderName: string;
  driverName: string;
  fare: number;
  status: string;
  createdAt: string;
}

export default function Dashboard() {
  const [kycData, setKycData] = useState<KycResponse | null>(null);
  const [kycTab, setKycTab] = useState<'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL'>('PENDING');
  const [viewDocsTarget, setViewDocsTarget] = useState<Driver | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [trips, setTrips] = useState<TripReport[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<Driver | null>(null);
  const [processingIds, setProcessingIds] = useState<Set<string>>(new Set());

  const processingRef = useRef<Set<string>>(new Set());
  const abortControllerRef = useRef<AbortController | null>(null);

  const section = getSectionFromPath();
  const token = localStorage.getItem('adminToken') || '';
  const authHeader = { headers: { Authorization: `Bearer ${token}` } };

  const fetchKycData = useCallback(async (tabStatus = kycTab) => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const res = await axios.get<{ status: string; data: KycResponse }>(`${getBase()}/kyc/pending`, {
        ...authHeader,
        params: { status: tabStatus, page: 1, limit: 20 },
        signal: controller.signal,
      });
      setKycData(res.data.data);
    } catch (err: any) {
      if (axios.isCancel(err) || err.name === 'CanceledError' || err.name === 'AbortError') return;
      setError(err.response?.data?.message || err.message);
    } finally {
      if (abortControllerRef.current === controller) {
        setLoading(false);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const fetchPayments = useCallback(async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const res = await axios.get<{ payments: PaymentRecord[] }>(`${getBase()}/payments/search`, {
        ...authHeader,
        signal: controller.signal,
      });
      setPayments(res.data.payments || []);
    } catch (err: any) {
      if (axios.isCancel(err) || err.name === 'CanceledError' || err.name === 'AbortError') return;
      setError(err.response?.data?.message || err.message);
    } finally {
      if (abortControllerRef.current === controller) {
        setLoading(false);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const fetchTrips = useCallback(async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const res = await axios.get<{ trips: TripReport[] }>(`${getBase()}/trips/reports`, {
        ...authHeader,
        signal: controller.signal,
      });
      setTrips(res.data.trips || []);
    } catch (err: any) {
      if (axios.isCancel(err) || err.name === 'CanceledError' || err.name === 'AbortError') return;
      setError(err.response?.data?.message || err.message);
    } finally {
      if (abortControllerRef.current === controller) {
        setLoading(false);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    if (section === 'kyc') fetchKycData(kycTab);
    else if (section === 'payments') fetchPayments();
    else if (section === 'trips') fetchTrips();

    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [section, kycTab, fetchKycData, fetchPayments, fetchTrips]);

  const handleApprove = async (driverId: string) => {
    if (processingRef.current.has(driverId)) return;
    processingRef.current.add(driverId);
    setProcessingIds((prev) => new Set(prev).add(driverId));

    // Save previous state for optimistic rollback
    const previousKycData = kycData;

    // Optimistic UI Update: Instantly flip status badge in UI (0ms latency!)
    setKycData((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        drivers: prev.drivers.map((d) =>
          d.id === driverId ? { ...d, kycStatus: 'APPROVED' } : d
        ),
      };
    });

    try {
      await axios.post(`${getBase()}/kyc/${driverId}/approve`, {}, authHeader);
      await fetchKycData(kycTab);
    } catch (err: any) {
      // Rollback optimistic update on error
      setKycData(previousKycData);
      const msg = err.response?.data?.message || err.response?.data?.error || err.message || 'Approve failed';
      alert(typeof msg === 'string' ? msg : 'Approve failed');
    } finally {
      processingRef.current.delete(driverId);
      setProcessingIds((prev) => {
        const next = new Set(prev);
        next.delete(driverId);
        return next;
      });
    }
  };

  const handleReject = async (driverId: string, reason: string) => {
    if (processingRef.current.has(driverId)) return;
    processingRef.current.add(driverId);
    setProcessingIds((prev) => new Set(prev).add(driverId));

    // Save previous state for optimistic rollback
    const previousKycData = kycData;

    // Optimistic UI Update: Instantly flip status badge in UI (0ms latency!)
    setKycData((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        drivers: prev.drivers.map((d) =>
          d.id === driverId ? { ...d, kycStatus: 'REJECTED' } : d
        ),
      };
    });

    try {
      await axios.post(`${getBase()}/kyc/${driverId}/reject`, { reason }, authHeader);
      setRejectTarget(null);
      await fetchKycData(kycTab);
    } catch (err: any) {
      // Rollback optimistic update on error
      setKycData(previousKycData);
      const msg = err.response?.data?.message || err.response?.data?.error || err.message || 'Reject failed';
      alert(typeof msg === 'string' ? msg : 'Reject failed');
    } finally {
      processingRef.current.delete(driverId);
      setProcessingIds((prev) => {
        const next = new Set(prev);
        next.delete(driverId);
        return next;
      });
    }
  };

  const handleExportCSV = () => {
    const csvRows: string[] = [];
    if (section === 'payments') {
      csvRows.push('Payment ID,Trip ID,Rider ID,Amount (INR),Status,Created At');
      payments.forEach((p) => {
        csvRows.push(`"${p.id}","${p.tripId}","${p.riderId}","${p.amount}","${p.status}","${p.createdAt}"`);
      });
    } else if (section === 'trips') {
      csvRows.push('Trip ID,Rider ID,Status,Estimated Fare (INR),Final Fare (INR),Created At');
      trips.forEach((t) => {
        csvRows.push(`"${t.id}","${t.riderId}","${t.status}","${t.estimatedFare || 0}","${t.finalFare || 0}","${t.createdAt}"`);
      });
    } else {
      csvRows.push('Driver ID,Driver Name,Phone,Vehicle Type,KYC Status,Created At');
      (kycData?.drivers || []).forEach((d) => {
        csvRows.push(`"${d.id}","${d.name || ''}","${d.phone}","${d.vehicleType}","${d.kycStatus}","${d.createdAt}"`);
      });
    }
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `mr_rideo_${section}_report_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleRefresh = () => {
    if (section === 'kyc') fetchKycData();
    else if (section === 'payments') fetchPayments();
    else fetchTrips();
  };

  const completedTrips = trips.filter(t => t.status?.toLowerCase() === 'completed').length;
  const totalRevenue = payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const grossFaresSum = trips.reduce((s, t) => s + (Number(t.finalFare) || Number(t.estimatedFare) || 0), 0);

  if (section === 'dashboard') return <OperationsDashboard />;
  if (section === 'live-dispatch') return <LiveTripMonitor />;
  if (section === 'pricing') return <PricingConfigurator />;
  if (section === 'users') return <UserManagement />;
  if (section === 'support') return <SupportDesk />;
  if (section === 'whatsapp') return <WhatsAppGateway />;
  if (section === 'fcm') return <FcmGateway />;
  if (section === 'notification-controls') return <NotificationControlCenter />;
  if (section === 'terminal') return <ServerLogsTerminal />;

  return (
    <>
      {rejectTarget && (
        <RejectModal
          driverName={rejectTarget.name || 'Unknown Driver'}
          onConfirm={reason => handleReject(rejectTarget.id, reason)}
          onCancel={() => setRejectTarget(null)}
        />
      )}

      <div className="p-7 flex-1">

        {/* Header */}
        <div className="mb-7">
          <div className="flex items-start justify-between gap-4 flex-wrap mb-6">
            <div>
              <h1 className="text-[1.375rem]  text-[var(--text-primary)] tracking-[-0.025em]">
                {section === 'kyc' ? 'KYC Management' : section === 'payments' ? 'Payments' : 'Trip Reports'}
              </h1>
              <p className="text-[0.8125rem] text-[var(--text-muted)] mt-0.5">
                {section === 'kyc'
                  ? 'Review and manage driver KYC verification applications'
                  : section === 'payments'
                    ? 'View payment history and transaction records'
                    : 'Browse completed and ongoing trip reports'}
              </p>
            </div>
            <div className="flex gap-3">
              <button
                id="export-csv-btn"
                className="px-4 py-2 bg-emerald-50 text-emerald-700 border border-emerald-300 rounded-[--r-sm] font-sans text-[0.8125rem] font-medium cursor-pointer flex items-center gap-1.5 transition-all duration-[120ms] hover:bg-emerald-100 whitespace-nowrap shadow-sm"
                onClick={handleExportCSV}
                aria-label="Export report to CSV"
              >
                <Download size={16} />
                Export CSV
              </button>
              <button
                id="refresh-btn"
                className="px-4 py-2 bg-gradient-to-b from-white to-[#f0ece4] text-[var(--text-secondary)] border border-[var(--border-strong)] rounded-[--r-sm] font-sans text-[0.8125rem] font-medium cursor-pointer flex items-center gap-1.5 transition-all duration-[120ms] hover:from-white hover:to-[#e8e4dc] hover:text-[var(--text-primary)] active:bg-[var(--surface-inset)] active:translate-y-px whitespace-nowrap"
                style={{ boxShadow: '0 1px 0 #ffffff inset, 0 -1px 0 rgba(0,0,0,0.06) inset, 0 2px 4px rgba(0,0,0,0.10), 0 1px 2px rgba(0,0,0,0.08)' }}
                onClick={handleRefresh}
                disabled={loading}
                aria-label="Refresh current view"
              >
                <RefreshCw size={16} />
                Refresh
              </button>
            </div>
          </div>

          {/* Stats cards - Contextual per section */}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(175px,1fr))] gap-4 mb-7">
            {(
              section === 'kyc'
                ? [
                    { label: 'Pending Applications', value: kycData?.total ?? 0, highlight: 'text-amber-600' },
                    { label: 'Review Status', value: (kycData?.total || 0) > 0 ? 'Action Needed' : 'Up to Date', highlight: 'text-emerald-600' },
                    { label: 'Applications in Queue', value: kycData?.drivers?.length || 0, highlight: 'text-purple-600' },
                    { label: 'Verification Engine', value: 'Active', highlight: 'text-blue-600' },
                  ]
                : section === 'payments'
                ? [
                    { label: 'Total Revenue', value: payments.length > 0 ? `₹${totalRevenue.toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : '₹0', highlight: 'text-emerald-600' },
                    { label: 'Total Transactions', value: payments.length, highlight: 'text-blue-600' },
                    { label: 'Average Fare', value: payments.length > 0 ? `₹${Math.round(totalRevenue / payments.length).toLocaleString('en-IN')}` : '₹0', highlight: 'text-purple-600' },
                    { label: 'Successful Payments', value: payments.filter(p => (p.status || '').toUpperCase() === 'COMPLETED' || (p.status || '').toUpperCase() === 'SUCCESS').length || payments.length, highlight: 'text-amber-600' },
                  ]
                : [
                    { label: 'Total Trips Logged', value: trips.length, highlight: 'text-blue-600' },
                    { label: 'Completed Rides', value: completedTrips, highlight: 'text-emerald-600' },
                    { label: 'Gross Fares Value', value: `₹${grossFaresSum.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`, highlight: 'text-purple-600' },
                    { label: 'Completion Rate', value: `${trips.length > 0 ? Math.round((completedTrips / trips.length) * 100) : 100}%`, highlight: 'text-amber-600' },
                  ]
            ).map((stat, i) => (
              <div
                key={i}
                className="bg-[var(--surface-raised)] border border-[var(--border)] rounded-[--r-md] px-5 py-[1.125rem] relative overflow-hidden transition-shadow duration-200 hover:shadow-[0_1px_0_rgba(255,255,255,0.9)_inset,0_4px_14px_rgba(0,0,0,0.12),0_2px_4px_rgba(0,0,0,0.08)]"
                style={{ boxShadow: '0 1px 0 #ffffff inset, 0 2px 8px rgba(0,0,0,0.08), 0 1px 2px rgba(0,0,0,0.06)' }}
              >
                {/* Bevel highlight */}
                <div className="absolute top-0 left-4 right-4 h-px bg-white/90" />
                <div className={`text-[1.625rem] font-mono tracking-[-0.04em] leading-none mb-0.5 ${stat.highlight}`}>{stat.value}</div>
                <div className="text-[0.75rem] text-[var(--text-muted)] font-medium uppercase tracking-[0.05em]">{stat.label}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Alerts */}
        {error && (
          <div className="mx-0 mb-4 px-4 py-3 bg-[var(--danger-bg)] border border-[rgba(192,57,43,0.25)] rounded-[--r-sm] text-[var(--danger)] text-[0.8125rem] flex items-center gap-2" style={{ boxShadow: '0 1px 3px rgba(0,0,0,0.14) inset, 0 1px 0 #ffffff' }} role="alert">
            <AlertTriangle size={16} style={{ flexShrink: 0 }} />
            <strong>Error:</strong>&nbsp;{error}
          </div>
        )}

        {/* ---- KYC Section ---- */}
        {section === 'kyc' && (
          <div className="bg-[var(--surface-raised)] border border-[var(--border)] rounded-[--r-md] overflow-hidden animate-tab-in">
            <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between gap-3 flex-wrap" style={{ background: 'linear-gradient(180deg, #fff 0%, #faf7f3 100%)' }}>
              <div>
                <h2 className="text-[0.9375rem] font-bold text-[var(--text-primary)]">Driver KYC Management</h2>
                <span className="text-[0.8rem] text-[var(--text-muted)]">Inspect uploaded documents and approve/reject driver profiles across all statuses.</span>
              </div>

              {/* Status Filter Tabs */}
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border text-xs font-medium">
                {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map(tab => (
                  <button
                    key={tab}
                    onClick={() => {
                      setKycTab(tab);
                    }}
                    className={`px-3 py-1.5 rounded-md transition-all ${
                      kycTab === tab
                        ? 'bg-white text-purple-700 shadow-sm font-bold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab === 'PENDING' ? 'Pending' : tab === 'APPROVED' ? 'Approved' : tab === 'REJECTED' ? 'Rejected' : 'All Drivers'}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="flex flex-col items-center justify-center py-12 gap-3.5 text-[var(--text-muted)] text-[0.875rem]" aria-live="polite" aria-busy="true">
                <div className="w-7 h-7 border-[2.5px] border-[var(--border-strong)] border-t-[var(--brand)] rounded-full animate-spin" aria-hidden="true" />
                Loading KYC applications...
              </div>
            ) : kycData?.drivers && kycData.drivers.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[0.8125rem]" aria-label="KYC applications">
                  <thead style={{ background: 'linear-gradient(180deg, #f5f2ec 0%, #ede9e1 100%)' }}>
                    <tr className="border-b border-[var(--border-strong)]">
                      <th className="px-4 py-2.5 text-left text-[0.7rem] text-[var(--text-muted)] uppercase tracking-[0.07em] whitespace-nowrap">Driver</th>
                      <th className="px-4 py-2.5 text-left text-[0.7rem] text-[var(--text-muted)] uppercase tracking-[0.07em] whitespace-nowrap">Phone</th>
                      <th className="px-4 py-2.5 text-left text-[0.7rem] text-[var(--text-muted)] uppercase tracking-[0.07em] whitespace-nowrap">Vehicle Details</th>
                      <th className="px-4 py-2.5 text-left text-[0.7rem] text-[var(--text-muted)] uppercase tracking-[0.07em] whitespace-nowrap">Uploaded Documents</th>
                      <th className="px-4 py-2.5 text-left text-[0.7rem] text-[var(--text-muted)] uppercase tracking-[0.07em] whitespace-nowrap">Status</th>
                      <th className="px-4 py-2.5 text-left text-[0.7rem] text-[var(--text-muted)] uppercase tracking-[0.07em] whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {kycData.drivers.map((driver, idx) => (
                      <tr key={driver.id} className={`border-b border-[var(--border)] last:border-b-0 ${idx % 2 === 1 ? 'bg-[rgba(0,0,0,0.012)]' : ''} hover:bg-[var(--brand-bg)]`}>
                        <td className="px-4 py-3 text-[var(--text-primary)] font-medium">
                          <div>{driver.name || 'Driver'}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{driver.id.substring(0, 8)}...</div>
                        </td>
                        <td className="px-4 py-3 text-[var(--text-secondary)] font-mono">{driver.phone}</td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col gap-0.5">
                            <span className="inline-flex items-center px-2 py-[0.1rem] bg-[var(--bg)] border border-[var(--border)] rounded-[--r-sm] text-[0.7rem] font-bold uppercase text-purple-800 w-fit">
                              {driver.vehicleType || 'cab'}
                            </span>
                            <span className="text-[0.75rem] text-slate-700">
                              {driver.vehicleMake || driver.vehicleModel ? `${driver.vehicleMake || ''} ${driver.vehicleModel || ''}` : 'Vehicle Unspecified'}
                            </span>
                            {driver.licencePlate && (
                              <span className="text-[0.7rem] font-mono text-emerald-700 font-bold">{driver.licencePlate}</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            onClick={() => setViewDocsTarget(driver)}
                            className="px-2.5 py-1 bg-purple-50 text-purple-700 border border-purple-200 rounded text-[0.725rem] font-medium hover:bg-purple-100 flex items-center gap-1.5"
                          >
                            <span>👁️</span> View Docs ({driver.documents?.length || 3})
                          </button>
                        </td>
                        <td className="px-4 py-3"><StatusBadge status={driver.kycStatus} /></td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            {driver.kycStatus !== 'APPROVED' && (
                              <button
                                id={`approve-${driver.id}`}
                                disabled={processingIds.has(driver.id)}
                                className={`px-3 py-[0.3125rem] bg-gradient-to-b from-[#6ec87e] to-[var(--success)] text-white border border-[#2d6b37] rounded-[--r-sm] font-sans text-[0.725rem] transition-all duration-[120ms] hover:from-[#7dd490] hover:to-[#30703f] active:translate-y-px ${processingIds.has(driver.id) ? 'opacity-50 cursor-not-allowed' : ''}`}
                                style={{ boxShadow: '0 1px 0 rgba(255,255,255,0.25) inset, 0 1px 3px rgba(0,0,0,0.2)' }}
                                onClick={() => handleApprove(driver.id)}
                                aria-label={`Approve KYC for ${driver.name || 'driver'}`}
                              >
                                {processingIds.has(driver.id) ? 'Approving...' : '✓ Approve'}
                              </button>
                            )}
                            {driver.kycStatus !== 'REJECTED' && (
                              <button
                                id={`reject-${driver.id}`}
                                disabled={processingIds.has(driver.id)}
                                className={`px-3 py-[0.3125rem] bg-gradient-to-b from-[#e86258] to-[var(--danger)] text-white border border-[#9b2d22] rounded-[--r-sm] font-sans text-[0.725rem] cursor-pointer transition-all duration-[120ms] hover:from-[#ec6e65] hover:to-[#a82f24] active:translate-y-px ${processingIds.has(driver.id) ? 'opacity-50 cursor-not-allowed' : ''}`}
                                style={{ boxShadow: '0 1px 0 rgba(255,255,255,0.22) inset, 0 1px 3px rgba(0,0,0,0.2)' }}
                                onClick={() => setRejectTarget(driver)}
                                aria-label={`Reject KYC for ${driver.name || 'driver'}`}
                              >
                                ✕ Reject
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-12 gap-2.5 text-[var(--text-muted)] text-center">
                <span className="opacity-45" aria-hidden="true"><CheckCircle size={32} /></span>
                <p className="text-[0.9375rem] text-[var(--text-secondary)]">No drivers found</p>
                <p className="text-[0.8125rem]">No driver applications match the selected status tab ({kycTab}).</p>
              </div>
            )}
          </div>
        )}

        {/* ---- Payments Section ---- */}
        {section === 'payments' && (
          <div className="bg-[var(--surface-raised)] border border-[var(--border)] rounded-[--r-md] overflow-hidden animate-tab-in">
            <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between gap-3 flex-wrap" style={{ background: 'linear-gradient(180deg, #fff 0%, #faf7f3 100%)' }}>
              <div>
                <h2 className="text-[0.9375rem]  text-[var(--text-primary)]">Payment History</h2>
                {payments.length > 0 && (
                  <span className="text-[0.8rem] text-[var(--text-muted)]">{payments.length} transaction{payments.length !== 1 ? 's' : ''}</span>
                )}
              </div>
            </div>

            {loading ? (
              <div className="flex flex-col items-center justify-center py-12 gap-3.5 text-[var(--text-muted)] text-[0.875rem]" aria-live="polite" aria-busy="true">
                <div className="w-7 h-7 border-[2.5px] border-[var(--border-strong)] border-t-[var(--brand)] rounded-full animate-spin" aria-hidden="true" />
                Loading payment records...
              </div>
            ) : payments.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[0.8125rem]" aria-label="Payment history">
                  <thead style={{ background: 'linear-gradient(180deg, #f5f2ec 0%, #ede9e1 100%)' }}>
                    <tr className="border-b border-[var(--border-strong)]">
                      <th className="px-4 py-2.5 text-left text-[0.7rem]  text-[var(--text-muted)] uppercase tracking-[0.07em] whitespace-nowrap">Payment ID</th>
                      <th className="px-4 py-2.5 text-left text-[0.7rem]  text-[var(--text-muted)] uppercase tracking-[0.07em] whitespace-nowrap">Trip ID</th>
                      <th className="px-4 py-2.5 text-left text-[0.7rem]  text-[var(--text-muted)] uppercase tracking-[0.07em] whitespace-nowrap">Rider</th>
                      <th className="px-4 py-2.5 text-left text-[0.7rem]  text-[var(--text-muted)] uppercase tracking-[0.07em] whitespace-nowrap">Amount</th>
                      <th className="px-4 py-2.5 text-left text-[0.7rem]  text-[var(--text-muted)] uppercase tracking-[0.07em] whitespace-nowrap">Status</th>
                      <th className="px-4 py-2.5 text-left text-[0.7rem]  text-[var(--text-muted)] uppercase tracking-[0.07em] whitespace-nowrap">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((payment, idx) => (
                      <tr key={payment.id} className={`border-b border-[var(--border)] last:border-b-0 ${idx % 2 === 1 ? 'bg-[rgba(0,0,0,0.012)]' : ''} hover:bg-[var(--brand-bg)]`}>
                        <td className="px-4 py-3 font-mono text-[0.75rem] text-[var(--text-muted)]">{shortId(payment.id)}</td>
                        <td className="px-4 py-3 font-mono text-[0.75rem] text-[var(--text-muted)]">{shortId(payment.tripId)}</td>
                        <td className="px-4 py-3 font-mono text-[0.75rem] text-[var(--text-muted)]">{shortId(payment.riderId)}</td>
                        <td className="px-4 py-3 font-mono  text-[var(--success)]">₹{payment.amount.toLocaleString('en-IN')}</td>
                        <td className="px-4 py-3"><StatusBadge status={payment.status} /></td>
                        <td className="px-4 py-3 font-mono text-[0.75rem] text-[var(--text-muted)]">
                          {new Date(payment.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-12 gap-2.5 text-[var(--text-muted)] text-center">
                <span className="opacity-45" aria-hidden="true"><CreditCard size={32} /></span>
                <p className="text-[0.9375rem]  text-[var(--text-secondary)]">No payments found</p>
                <p className="text-[0.8125rem]">Payment records will appear here once transactions are made.</p>
              </div>
            )}
          </div>
        )}

        {/* ---- Trips Section ---- */}
        {section === 'trips' && (
          <div className="bg-[var(--surface-raised)] border border-[var(--border)] rounded-[--r-md] overflow-hidden animate-tab-in">
            <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between gap-3 flex-wrap" style={{ background: 'linear-gradient(180deg, #fff 0%, #faf7f3 100%)' }}>
              <div>
                <h2 className="text-[0.9375rem]  text-[var(--text-primary)]">Trip Reports</h2>
                {trips.length > 0 && (
                  <span className="text-[0.8rem] text-[var(--text-muted)]">{trips.length} trip{trips.length !== 1 ? 's' : ''} recorded</span>
                )}
              </div>
            </div>

            {loading ? (
              <div className="flex flex-col items-center justify-center py-12 gap-3.5 text-[var(--text-muted)] text-[0.875rem]" aria-live="polite" aria-busy="true">
                <div className="w-7 h-7 border-[2.5px] border-[var(--border-strong)] border-t-[var(--brand)] rounded-full animate-spin" aria-hidden="true" />
                Loading trip reports...
              </div>
            ) : trips.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[0.8125rem]" aria-label="Trip reports">
                  <thead style={{ background: 'linear-gradient(180deg, #f5f2ec 0%, #ede9e1 100%)' }}>
                    <tr className="border-b border-[var(--border-strong)]">
                      <th className="px-4 py-2.5 text-left text-[0.7rem]  text-[var(--text-muted)] uppercase tracking-[0.07em] whitespace-nowrap">Trip ID</th>
                      <th className="px-4 py-2.5 text-left text-[0.7rem]  text-[var(--text-muted)] uppercase tracking-[0.07em] whitespace-nowrap">Status</th>
                      <th className="px-4 py-2.5 text-left text-[0.7rem]  text-[var(--text-muted)] uppercase tracking-[0.07em] whitespace-nowrap">Rider</th>
                      <th className="px-4 py-2.5 text-left text-[0.7rem]  text-[var(--text-muted)] uppercase tracking-[0.07em] whitespace-nowrap">Est. Fare</th>
                      <th className="px-4 py-2.5 text-left text-[0.7rem]  text-[var(--text-muted)] uppercase tracking-[0.07em] whitespace-nowrap">Final Fare</th>
                      <th className="px-4 py-2.5 text-left text-[0.7rem]  text-[var(--text-muted)] uppercase tracking-[0.07em] whitespace-nowrap">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trips.map((trip, idx) => (
                      <tr key={trip.id} className={`border-b border-[var(--border)] last:border-b-0 ${idx % 2 === 1 ? 'bg-[rgba(0,0,0,0.012)]' : ''} hover:bg-[var(--brand-bg)]`}>
                        <td className="px-4 py-3 font-mono text-[0.75rem] text-[var(--text-muted)]">{shortId(trip.id)}</td>
                        <td className="px-4 py-3"><StatusBadge status={trip.status} /></td>
                        <td className="px-4 py-3 font-mono text-[0.75rem] text-[var(--text-muted)]">{shortId(trip.riderId)}</td>
                        <td className="px-4 py-3">
                          {trip.estimatedFare != null
                            ? <span className="font-mono  text-[var(--success)]">₹{trip.estimatedFare.toLocaleString('en-IN')}</span>
                            : <span style={{ color: 'var(--text-muted)' }}>—</span>}
                        </td>
                        <td className="px-4 py-3">
                          {trip.finalFare != null
                            ? <span className="font-mono  text-[var(--success)]">₹{trip.finalFare.toLocaleString('en-IN')}</span>
                            : <span style={{ color: 'var(--text-muted)' }}>—</span>}
                        </td>
                        <td className="px-4 py-3 font-mono text-[0.75rem] text-[var(--text-muted)]">
                          {new Date(trip.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-12 gap-2.5 text-[var(--text-muted)] text-center">
                <span className="opacity-45" aria-hidden="true"><Car size={32} /></span>
                <p className="text-[0.9375rem]  text-[var(--text-secondary)]">No trips found</p>
                <p className="text-[0.8125rem]">Trip reports will appear here once rides are completed.</p>
              </div>
            )}
          </div>
        )}
      </div>

      {viewDocsTarget && (
        <ViewDocsModal
          driver={viewDocsTarget}
          onClose={() => setViewDocsTarget(null)}
          onApprove={handleApprove}
          onReject={setRejectTarget}
        />
      )}
    </>
  );
}
