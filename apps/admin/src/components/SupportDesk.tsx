import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { HelpCircle, Search, MessageSquare, CheckCircle, Clock, XCircle, Send, RefreshCw, User, Phone, Shield } from 'lucide-react';

interface TicketUser {
  id: string;
  name: string | null;
  phone: string;
  email: string | null;
  role: string;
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
}

const SupportDesk: React.FC = () => {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [replyText, setReplyText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchTickets = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await axios.get('/api/admin/tickets');
      if (response.data && response.data.tickets) {
        setTickets(response.data.tickets);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to fetch customer support tickets');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTickets();
  }, []);

  const handleResolveTicket = async (ticketId: string, status: string = 'RESOLVED') => {
    setSubmitting(true);
    try {
      await axios.post(`/api/admin/tickets/${ticketId}/reply`, {
        replyMessage: replyText.trim() || undefined,
        status: status,
      });
      setReplyText('');
      fetchTickets();
      if (selectedTicket && selectedTicket.id === ticketId) {
        setSelectedTicket((prev) =>
          prev
            ? {
                ...prev,
                status: status,
                description: replyText.trim()
                  ? `${prev.description}\n\n--- [Admin Support Reply] ---\n${replyText.trim()}`
                  : prev.description,
              }
            : null
        );
      }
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
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-500/10 text-amber-500 border border-amber-500/20">
          <Clock size={12} /> Open
        </span>
      );
    }
    if (s === 'RESOLVED') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
          <CheckCircle size={12} /> Resolved
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-500/10 text-slate-400 border border-slate-500/20">
        <XCircle size={12} /> Closed
      </span>
    );
  };

  return (
    <div className="p-6 max-w-7xl mx-auto font-sans">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)] flex items-center gap-2">
            <HelpCircle className="text-[var(--brand)]" size={26} />
            Customer Care & Help Desk
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Manage user & driver support inquiries, view tickets, and send direct resolutions.
          </p>
        </div>
        <button
          onClick={fetchTickets}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2 bg-[var(--surface-raised)] border border-[var(--border)] hover:bg-[var(--border)] text-[var(--text-primary)] rounded-xl text-sm font-medium transition-all shadow-sm"
        >
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {/* Stats Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <div className="bg-[var(--surface-raised)] border border-[var(--border)] rounded-2xl p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Total Inquiries</p>
          <p className="text-2xl font-bold text-[var(--text-primary)] mt-1">{tickets.length}</p>
        </div>
        <div className="bg-[var(--surface-raised)] border border-[var(--border)] rounded-2xl p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-500">Open Tickets</p>
          <p className="text-2xl font-bold text-amber-500 mt-1">
            {tickets.filter((t) => t.status.toUpperCase() === 'OPEN').length}
          </p>
        </div>
        <div className="bg-[var(--surface-raised)] border border-[var(--border)] rounded-2xl p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-500">Resolved</p>
          <p className="text-2xl font-bold text-emerald-500 mt-1">
            {tickets.filter((t) => t.status.toUpperCase() === 'RESOLVED').length}
          </p>
        </div>
        <div className="bg-[var(--surface-raised)] border border-[var(--border)] rounded-2xl p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Closed</p>
          <p className="text-2xl font-bold text-[var(--text-primary)] mt-1">
            {tickets.filter((t) => t.status.toUpperCase() === 'CLOSED').length}
          </p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6 bg-[var(--surface-raised)] border border-[var(--border)] p-3 rounded-2xl">
        <div className="flex items-center gap-2">
          {['ALL', 'OPEN', 'RESOLVED', 'CLOSED'].map((st) => (
            <button
              key={st}
              onClick={() => setFilterStatus(st)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-all ${
                filterStatus === st
                  ? 'bg-[var(--brand)] text-white shadow'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--border)]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <div className="relative w-full md:w-72">
          <Search className="absolute left-3 top-2.5 text-[var(--text-muted)]" size={16} />
          <input
            type="text"
            placeholder="Search by user, phone or topic..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-[var(--bg)] border border-[var(--border)] rounded-xl text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)]"
          />
        </div>
      </div>

      {/* Main Content Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Ticket List Column */}
        <div className="lg:col-span-5 flex flex-col gap-3 max-h-[600px] overflow-y-auto pr-1">
          {loading ? (
            <div className="p-8 text-center text-sm text-[var(--text-muted)]">Loading tickets...</div>
          ) : error ? (
            <div className="p-4 bg-red-500/10 border border-red-500/20 text-red-500 rounded-xl text-xs">{error}</div>
          ) : filteredTickets.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--text-muted)] bg-[var(--surface-raised)] rounded-2xl border border-[var(--border)]">
              No support tickets found.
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
                  className={`p-4 rounded-2xl border cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-[var(--surface-raised)] border-[var(--brand)] shadow-md'
                      : 'bg-[var(--surface-raised)] border-[var(--border)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-semibold px-2 py-0.5 rounded bg-[var(--border)] text-[var(--text-secondary)]">
                      {t.category}
                    </span>
                    {getStatusBadge(t.status)}
                  </div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)] line-clamp-1">{t.subject}</h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-1 line-clamp-2">{t.description}</p>
                  <div className="flex items-center justify-between gap-2 mt-3 pt-2 border-t border-[var(--border)] text-[11px] text-[var(--text-muted)]">
                    <span className="flex items-center gap-1">
                      <User size={12} /> {t.user?.name || 'Anonymous Rider'} ({t.user?.phone || 'N/A'})
                    </span>
                    <span>{new Date(t.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Ticket Details & Reply Column */}
        <div className="lg:col-span-7">
          {selectedTicket ? (
            <div className="bg-[var(--surface-raised)] border border-[var(--border)] rounded-2xl p-6 shadow-sm sticky top-6">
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

              {/* User Info */}
              <div className="my-4 p-3 bg-[var(--bg)] border border-[var(--border)] rounded-xl flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-[var(--text-primary)]">
                  <User size={14} className="text-[var(--brand)]" />
                  <span className="font-semibold">{selectedTicket.user?.name || 'Customer'}</span>
                </div>
                <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                  <Phone size={13} />
                  <span>{selectedTicket.user?.phone || 'No phone'}</span>
                </div>
                <div className="flex items-center gap-1 text-[var(--text-muted)]">
                  <Shield size={13} />
                  <span>{selectedTicket.user?.role || 'USER'}</span>
                </div>
              </div>

              {/* Description & History */}
              <div className="my-4">
                <p className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2">
                  Customer Message & History
                </p>
                <div className="p-4 bg-[var(--bg)] border border-[var(--border)] rounded-xl text-xs leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap max-h-56 overflow-y-auto">
                  {selectedTicket.description}
                </div>
              </div>

              {/* Reply / Resolution Action Form */}
              <div className="mt-6 pt-4 border-t border-[var(--border)]">
                <p className="text-xs font-semibold text-[var(--text-primary)] mb-2 flex items-center gap-1.5">
                  <MessageSquare size={14} className="text-[var(--brand)]" />
                  Send Official Admin Reply / Resolution
                </p>
                <textarea
                  rows={3}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Type official response or resolution notes to customer..."
                  className="w-full p-3 bg-[var(--bg)] border border-[var(--border)] rounded-xl text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand)] resize-none mb-3"
                />
                <div className="flex items-center justify-end gap-3">
                  <button
                    onClick={() => handleResolveTicket(selectedTicket.id, 'CLOSED')}
                    disabled={submitting}
                    className="px-4 py-2 border border-slate-500/30 text-slate-400 hover:bg-slate-500/10 rounded-xl text-xs font-semibold transition-all"
                  >
                    Close Ticket
                  </button>
                  <button
                    onClick={() => handleResolveTicket(selectedTicket.id, 'RESOLVED')}
                    disabled={submitting}
                    className="flex items-center gap-2 px-5 py-2 bg-gradient-to-r from-[var(--brand)] to-[var(--brand-dark)] text-white rounded-xl text-xs font-semibold shadow hover:opacity-95 transition-all"
                  >
                    <Send size={13} />
                    {submitting ? 'Updating...' : 'Send Reply & Resolve'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-[var(--surface-raised)] border border-[var(--border)] rounded-2xl p-12 text-center text-[var(--text-muted)] flex flex-col items-center justify-center min-h-[350px]">
              <MessageSquare size={36} className="mb-3 opacity-40 text-[var(--brand)]" />
              <p className="text-sm font-medium">Select a support ticket from the left to view details and reply.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SupportDesk;
