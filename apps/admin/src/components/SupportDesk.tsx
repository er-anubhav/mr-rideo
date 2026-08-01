import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { HelpCircle, Search, MessageSquare, CheckCircle, CheckCircle2, Clock, XCircle, Send, RefreshCw, User, Phone, Shield, AlertCircle } from 'lucide-react';

interface TicketUser {
  id: string;
  name: string | null;
  phone: string;
  email: string | null;
  role: string;
}

interface SupportMessage {
  id: string;
  senderId: string;
  senderRole: string;
  message: string;
  createdAt: string;
}

interface SupportTicket {
  id: string;
  userId: string;
  subject: string;
  category: string;
  description: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  user?: TicketUser;
  messages?: SupportMessage[];
}

export default function SupportDesk() {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [replyText, setReplyText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const token = localStorage.getItem('adminToken') || '';
  const authHeader = { headers: { Authorization: `Bearer ${token}` } };

  const fetchTickets = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    setError(null);
    try {
      const response = await axios.get('/api/admin/tickets', authHeader);
      if (response.data && response.data.tickets) {
        const fetchedTickets: SupportTicket[] = response.data.tickets;
        setTickets(fetchedTickets);

        // Keep selectedTicket updated with full message history thread
        setSelectedTicket((currentSelected) => {
          if (!currentSelected) return fetchedTickets[0] || null;
          return fetchedTickets.find((t) => t.id === currentSelected.id) || currentSelected;
        });
      }
    } catch (err: any) {
      if (!isSilent) {
        setError(err.response?.data?.error || 'Failed to fetch customer support tickets');
      }
    } finally {
      if (!isSilent) setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    fetchTickets(false);
    const interval = setInterval(() => fetchTickets(true), 5000);
    return () => clearInterval(interval);
  }, [fetchTickets]);

  const handleResolveTicket = async (ticketId: string, status: string = 'RESOLVED') => {
    setSubmitting(true);
    try {
      const res = await axios.post(
        `/api/admin/tickets/${ticketId}/reply`,
        {
          replyMessage: replyText.trim() || undefined,
          status: status,
        },
        authHeader
      );
      setReplyText('');
      if (res.data && res.data.ticket) {
        setSelectedTicket(res.data.ticket);
      }
      await fetchTickets();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to update ticket');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredTickets = tickets.filter((ticket) => {
    const matchesStatus = filterStatus === 'ALL' || ticket.status.toUpperCase() === filterStatus;
    const q = searchQuery.toLowerCase();
    const matchesQuery =
      !searchQuery ||
      ticket.subject.toLowerCase().includes(q) ||
      ticket.category.toLowerCase().includes(q) ||
      ticket.description.toLowerCase().includes(q) ||
      (ticket.user?.name && ticket.user.name.toLowerCase().includes(q)) ||
      (ticket.user?.phone && ticket.user.phone.includes(q));

    return matchesStatus && matchesQuery;
  });

  const getStatusBadge = (status: string) => {
    const s = status.toUpperCase();
    if (s === 'OPEN') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-amber-500/10 text-amber-500 border border-amber-500/20">
          <Clock size={12} /> Open
        </span>
      );
    }
    if (s === 'RESOLVED') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
          <CheckCircle size={12} /> Resolved
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-slate-500/10 text-slate-400 border border-slate-500/20">
        <XCircle size={12} /> Closed
      </span>
    );
  };

  return (
    <div className="p-6 space-y-6 w-full">
      {/* Header matching UserManagement & OperationsDashboard */}
      <div className="flex justify-between items-center flex-wrap gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <HelpCircle size={22} className="text-[var(--brand)]" />
            Customer Care & Support Desk
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            Manage rider and driver support inquiries, view ticket histories, and send resolutions.
          </p>
        </div>
        <button
          onClick={() => fetchTickets(false)}
          disabled={loading}
          className="px-3.5 py-2 bg-[var(--surface-raised)] border border-[var(--border)] rounded-lg text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg)] flex items-center gap-2 shadow-sm"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Refresh Tickets
        </button>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[var(--surface-raised)] border border-[var(--border)] rounded-xl p-4 shadow-sm">
          <p className="text-xs font-medium uppercase text-[var(--text-muted)]">Total Inquiries</p>
          <p className="text-2xl font-bold text-[var(--text-primary)] mt-1">{tickets.length}</p>
        </div>
        <div className="bg-[var(--surface-raised)] border border-[var(--border)] rounded-xl p-4 shadow-sm">
          <p className="text-xs font-medium uppercase text-amber-500">Open Tickets</p>
          <p className="text-2xl font-bold text-amber-500 mt-1">
            {tickets.filter((t) => t.status.toUpperCase() === 'OPEN').length}
          </p>
        </div>
        <div className="bg-[var(--surface-raised)] border border-[var(--border)] rounded-xl p-4 shadow-sm">
          <p className="text-xs font-medium uppercase text-emerald-500">Resolved</p>
          <p className="text-2xl font-bold text-emerald-500 mt-1">
            {tickets.filter((t) => t.status.toUpperCase() === 'RESOLVED').length}
          </p>
        </div>
        <div className="bg-[var(--surface-raised)] border border-[var(--border)] rounded-xl p-4 shadow-sm">
          <p className="text-xs font-medium uppercase text-[var(--text-muted)]">Closed</p>
          <p className="text-2xl font-bold text-[var(--text-primary)] mt-1">
            {tickets.filter((t) => t.status.toUpperCase() === 'CLOSED').length}
          </p>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm flex items-center gap-2">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[var(--surface-raised)] border border-[var(--border)] p-3 rounded-xl shadow-sm">
        <div className="flex items-center gap-2">
          {['ALL', 'OPEN', 'RESOLVED', 'CLOSED'].map((st) => (
            <button
              key={st}
              onClick={() => setFilterStatus(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
                filterStatus === st
                  ? 'bg-[var(--brand)] text-white shadow-sm'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg)]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-80">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Search by name, phone, or subject..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-1.5 bg-[var(--bg)] border border-[var(--border)] rounded-lg text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
          />
        </div>
      </div>

      {/* Main Full Width Grid Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 w-full">
        {/* Ticket List Column */}
        <div className="lg:col-span-5 flex flex-col gap-3 max-h-[620px] overflow-y-auto pr-1">
          {loading ? (
            <div className="p-8 text-center text-sm text-[var(--text-muted)] bg-[var(--surface-raised)] rounded-xl border border-[var(--border)]">
              Loading support tickets...
            </div>
          ) : filteredTickets.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--text-muted)] bg-[var(--surface-raised)] rounded-xl border border-[var(--border)]">
              No customer tickets found.
            </div>
          ) : (
            filteredTickets.map((t) => {
              const isSelected = selectedTicket?.id === t.id;
              return (
                <div
                  key={t.id}
                  onClick={() => {
                    setSelectedTicket(t);
                    setReplyText('');
                  }}
                  className={`p-4 rounded-xl border cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-[var(--surface-raised)] border-[var(--brand)] ring-1 ring-[var(--brand)] shadow-sm'
                      : 'bg-[var(--surface-raised)] border-[var(--border)] hover:border-gray-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[var(--bg)] border border-[var(--border)] text-[var(--text-secondary)]">
                      {t.category}
                    </span>
                    {getStatusBadge(t.status)}
                  </div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)] line-clamp-1">{t.subject}</h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-1 line-clamp-2">{t.description}</p>
                  <div className="flex items-center justify-between gap-2 mt-3 pt-2 border-t border-[var(--border)] text-[11px] text-[var(--text-muted)]">
                    <span className="flex items-center gap-1 font-medium text-[var(--text-primary)]">
                      <User size={12} /> {t.user?.name || 'Customer'} ({t.user?.phone || 'N/A'})
                    </span>
                    <span>{new Date(t.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Ticket Details & Resolution Form */}
        <div className="lg:col-span-7">
          {selectedTicket ? (
            <div className="bg-[var(--surface-raised)] border border-[var(--border)] rounded-xl p-6 shadow-sm sticky top-6">
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--border)]">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-xs font-bold uppercase tracking-wider text-[var(--brand)]">
                      {selectedTicket.category}
                    </span>
                    {getStatusBadge(selectedTicket.status)}
                  </div>
                  <h2 className="text-lg font-bold text-[var(--text-primary)]">{selectedTicket.subject}</h2>
                </div>
                <span className="text-xs text-[var(--text-muted)]">
                  {new Date(selectedTicket.createdAt).toLocaleString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>

              {/* User Metadata */}
              <div className="my-4 p-3 bg-[var(--bg)] border border-[var(--border)] rounded-lg flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-[var(--text-primary)] font-medium">
                  <User size={14} className="text-[var(--brand)]" />
                  <span>{selectedTicket.user?.name || 'Customer'}</span>
                </div>
                <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                  <Phone size={13} />
                  <span>{selectedTicket.user?.phone || 'No phone'}</span>
                </div>
                <div className="flex items-center gap-1 text-[var(--text-muted)] font-medium">
                  <Shield size={13} />
                  <span>{selectedTicket.user?.role || 'USER'}</span>
                </div>
              </div>

              {/* Ticket Conversation History */}
              <div className="my-4">
                <p className="text-xs font-medium text-[var(--text-muted)] uppercase tracking-wider mb-2">
                  Customer Message & Conversation History
                </p>
                <div className="p-4 bg-[var(--bg)] border border-[var(--border)] rounded-lg text-xs leading-relaxed text-[var(--text-primary)] max-h-64 overflow-y-auto space-y-3">
                  {selectedTicket.messages && selectedTicket.messages.length > 0 ? (
                    selectedTicket.messages.map((msg) => {
                      const isAdmin = msg.senderRole === 'ADMIN';
                      return (
                        <div
                          key={msg.id}
                          className={`p-3 rounded-lg border shadow-sm ${
                            isAdmin
                              ? 'bg-amber-900/90 border-amber-700 text-amber-50'
                              : 'bg-slate-900/90 border-slate-700 text-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1.5 font-semibold text-[11px]">
                            <span className={isAdmin ? 'text-amber-300' : 'text-blue-300'}>
                              {isAdmin ? '👑 Support Admin' : `👤 Customer (${msg.senderRole})`}
                            </span>
                            <span className="text-slate-300 text-[10px] opacity-80">
                              {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                          <p className="whitespace-pre-wrap font-sans text-xs leading-relaxed font-normal">
                            {msg.message}
                          </p>
                        </div>
                      );
                    })
                  ) : (
                    <p className="whitespace-pre-wrap font-mono text-slate-300">{selectedTicket.description}</p>
                  )}
                </div>
              </div>

              {/* Resolution Form */}
              <div className="mt-6 pt-4 border-t border-[var(--border)]">
                <p className="text-xs font-semibold text-[var(--text-primary)] mb-2 flex items-center gap-1.5">
                  <MessageSquare size={14} className="text-[var(--brand)]" />
                  Official Resolution & Admin Reply
                </p>
                <textarea
                  rows={3}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Type resolution message to customer..."
                  className="w-full p-3 bg-[var(--bg)] border border-[var(--border)] rounded-lg text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] resize-none mb-3"
                />
                <div className="flex items-center justify-end gap-3">
                  <button
                    onClick={() => handleResolveTicket(selectedTicket.id, 'CLOSED')}
                    disabled={submitting}
                    className="px-4 py-2 border border-red-500/30 text-red-400 hover:bg-red-500/10 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5"
                  >
                    <CheckCircle2 size={13} />
                    {submitting ? 'Updating...' : 'Close Ticket'}
                  </button>
                  <button
                    onClick={() => handleResolveTicket(selectedTicket.id, 'OPEN')}
                    disabled={submitting || !replyText.trim()}
                    className="flex items-center gap-2 px-5 py-2 bg-[var(--brand)] hover:opacity-90 disabled:opacity-50 text-white rounded-lg text-xs font-medium shadow-sm transition-all"
                  >
                    <Send size={13} />
                    {submitting ? 'Sending...' : 'Send Reply (Keep Open)'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-[var(--surface-raised)] border border-[var(--border)] rounded-xl p-12 text-center text-[var(--text-muted)] flex flex-col items-center justify-center min-h-[350px]">
              <MessageSquare size={36} className="mb-3 opacity-40 text-[var(--brand)]" />
              <p className="text-sm font-medium">Select a support ticket from the list to view details and reply.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
