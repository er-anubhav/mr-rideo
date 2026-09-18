import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { getApiBaseUrl } from '../utils/apiBase';
import {
  Search,
  UserCheck,
  UserX,
  RefreshCw,
  AlertCircle,
  Trash2,
  Users,
  Shield,
  Car,
  User as UserIcon,
  CheckSquare,
  Square,
  AlertTriangle,
} from 'lucide-react';

interface ManagedUser {
  id: string;
  name: string;
  phone: string;
  role: 'RIDER' | 'DRIVER' | 'ADMIN';
  status: 'ACTIVE' | 'SUSPENDED';
  kycStatus?: string;
  joinedAt: string;
}

type GroupTab = 'ALL' | 'RIDERS' | 'DRIVERS' | 'ADMINS';

interface ConfirmModalState {
  type: 'single-delete' | 'bulk-delete' | 'bulk-suspend' | 'bulk-activate';
  targetUser?: ManagedUser;
  count?: number;
}

const getBase = () => getApiBaseUrl();

export function UserManagement() {
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<GroupTab>('ALL');
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState | null>(null);

  const getAuthToken = () =>
    localStorage.getItem('adminToken') ||
    localStorage.getItem('admin_token') ||
    sessionStorage.getItem('adminToken') ||
    sessionStorage.getItem('admin_token') ||
    '';

  const getAuthHeader = () => ({
    headers: { Authorization: `Bearer ${getAuthToken()}` },
  });

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    console.log('[UserManagement] Fetching users list...');
    try {
      const res = await axios.get<{ status: string; users: ManagedUser[] }>(`${getBase()}/admin/users`, getAuthHeader());
      console.log(`[UserManagement] Loaded ${res.data.users?.length || 0} users successfully`);
      setUsers(res.data.users || []);
    } catch (err: any) {
      console.error('[UserManagement] Error fetching users:', err.response?.data || err.message);
      if (err.response?.status === 401) {
        setError('401 Unauthorized: Admin session token is missing or expired. Please re-login to Admin Panel.');
      } else {
        setError(err.response?.data?.error || err.message);
      }
    }
    setLoading(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    fetchUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchUsers]);

  // Tab Filtering & Search
  const tabFiltered = users.filter((u) => {
    if (activeTab === 'RIDERS') return u.role === 'RIDER';
    if (activeTab === 'DRIVERS') return u.role === 'DRIVER';
    if (activeTab === 'ADMINS') return u.role === 'ADMIN';
    return true;
  });

  const filtered = tabFiltered.filter(
    (u) =>
      (u.name || '').toLowerCase().includes(query.toLowerCase()) ||
      (u.phone || '').includes(query) ||
      (u.id || '').includes(query) ||
      (u.role || '').toLowerCase().includes(query.toLowerCase())
  );

  // Group Counts
  const counts = {
    ALL: users.length,
    RIDERS: users.filter((u) => u.role === 'RIDER').length,
    DRIVERS: users.filter((u) => u.role === 'DRIVER').length,
    ADMINS: users.filter((u) => u.role === 'ADMIN').length,
  };

  // Selection handlers
  const selectableFiltered = filtered.filter((u) => u.role !== 'ADMIN');
  const isAllVisibleSelected =
    selectableFiltered.length > 0 && selectableFiltered.every((u) => selectedIds.includes(u.id));

  const toggleSelectAll = () => {
    if (isAllVisibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(selectableFiltered.map((u) => u.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    const target = users.find((u) => u.id === id);
    if (target?.role === 'ADMIN') return;

    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter((i) => i !== id));
    } else {
      setSelectedIds([...selectedIds, id]);
    }
  };

  // Single Action Handlers
  const toggleStatus = async (user: ManagedUser) => {
    if (user.role === 'ADMIN') {
      alert('System Admin accounts cannot be suspended.');
      return;
    }
    setActionLoading(user.id);
    const actionName = user.status === 'ACTIVE' ? 'suspend' : 'activate';
    console.log(`[UserManagement] Executing ${actionName} for user:`, user.id);
    try {
      const endpoint =
        user.status === 'ACTIVE'
          ? `${getBase()}/admin/users/${user.id}/suspend`
          : `${getBase()}/admin/users/${user.id}/activate`;

      const res = await axios.post(endpoint, {}, getAuthHeader());
      console.log(`[UserManagement] User ${user.id} ${actionName} success:`, res.data);
      await fetchUsers();
    } catch (err: any) {
      console.error(`[UserManagement] Error executing ${actionName} on user ${user.id}:`, err.response?.data || err.message);
      alert(`Failed to update status: ${err.response?.data?.error || err.message}`);
    }
    setActionLoading(null);
  };

  const changeRole = async (user: ManagedUser, newRole: 'RIDER' | 'DRIVER') => {
    setActionLoading(user.id);
    console.log(`[UserManagement] Changing role for user ${user.id} to ${newRole}`);
    try {
      const res = await axios.post(`${getBase()}/admin/users/${user.id}/role`, { role: newRole }, getAuthHeader());
      console.log(`[UserManagement] Role change success for ${user.id}:`, res.data);
      await fetchUsers();
    } catch (err: any) {
      console.error(`[UserManagement] Error changing role for user ${user.id}:`, err.response?.data || err.message);
      alert(`Failed to update role: ${err.response?.data?.error || err.message}`);
    }
    setActionLoading(null);
  };

  // Confirmed Executions for Single/Bulk Actions
  const executeConfirmedAction = async () => {
    if (!confirmModal || actionLoading === 'modal') return;

    if (confirmModal.targetUser?.role === 'ADMIN') {
      alert('System Admin accounts cannot be modified or deleted.');
      setConfirmModal(null);
      return;
    }

    // Exclude any ADMIN users from bulk operations
    const safeSelectedIds = selectedIds.filter((id) => {
      const u = users.find((item) => item.id === id);
      return u && u.role !== 'ADMIN';
    });

    setActionLoading('modal');
    console.log(`[UserManagement] Executing confirmed action '${confirmModal.type}'...`, {
      targetUser: confirmModal.targetUser?.id,
      selectedCount: safeSelectedIds.length,
      safeSelectedIds,
    });
    try {
      if (confirmModal.type === 'single-delete' && confirmModal.targetUser) {
        const res = await axios.delete(`${getBase()}/admin/users/${confirmModal.targetUser.id}`, getAuthHeader());
        console.log('[UserManagement] Single delete success:', res.data);
        setSelectedIds((prev) => prev.filter((i) => i !== confirmModal.targetUser!.id));
      } else if (confirmModal.type === 'bulk-delete') {
        const res = await axios.post(`${getBase()}/admin/users/bulk-delete`, { userIds: safeSelectedIds }, getAuthHeader());
        console.log('[UserManagement] Bulk delete success:', res.data);
        setSelectedIds([]);
      } else if (confirmModal.type === 'bulk-activate') {
        const res = await axios.post(`${getBase()}/admin/users/bulk-activate`, { userIds: safeSelectedIds }, getAuthHeader());
        console.log('[UserManagement] Bulk activate success:', res.data);
      } else if (confirmModal.type === 'bulk-suspend') {
        const res = await axios.post(`${getBase()}/admin/users/bulk-suspend`, { userIds: safeSelectedIds }, getAuthHeader());
        console.log('[UserManagement] Bulk suspend success:', res.data);
      }
      setConfirmModal(null);
      setActionLoading(null);
      await fetchUsers();
    } catch (err: any) {
      console.error(`[UserManagement] Action '${confirmModal.type}' failed:`, err.response?.data || err.message);
      alert(`Action failed: ${err.response?.data?.error || err.message}`);
      setActionLoading(null);
      setConfirmModal(null);
    }
  };



  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center flex-wrap gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-primary)]">User & Driver Accounts</h1>
          <p className="text-sm text-[var(--text-muted)]">
            Manage rider & driver accounts, permissions, bulk actions, and database records.
          </p>
        </div>
        <button
          onClick={fetchUsers}
          disabled={loading}
          className="px-3.5 py-2 bg-[var(--surface-raised)] border border-[var(--border)] rounded-lg text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg)] flex items-center gap-2 shadow-sm cursor-pointer"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Refresh Users
        </button>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm flex items-center gap-2">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Filter Tabs & Search */}
      <div className="flex flex-col md:flex-row justify-between items-stretch md:items-center gap-4">
        <div className="flex items-center gap-1.5 p-1 bg-[var(--surface-raised)] border border-[var(--border)] rounded-xl">
          <button
            onClick={() => setActiveTab('ALL')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'ALL'
                ? 'bg-amber-500 text-black shadow-sm font-bold'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Users size={14} />
            All ({counts.ALL})
          </button>
          <button
            onClick={() => setActiveTab('RIDERS')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'RIDERS'
                ? 'bg-blue-600 text-white shadow-sm font-bold'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <UserIcon size={14} />
            Riders ({counts.RIDERS})
          </button>
          <button
            onClick={() => setActiveTab('DRIVERS')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'DRIVERS'
                ? 'bg-purple-600 text-white shadow-sm font-bold'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Car size={14} />
            Drivers ({counts.DRIVERS})
          </button>
          <button
            onClick={() => setActiveTab('ADMINS')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'ADMINS'
                ? 'bg-emerald-600 text-white shadow-sm font-bold'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Shield size={14} />
            Admins ({counts.ADMINS})
          </button>
        </div>

        <div className="relative w-full md:w-80">
          <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Search by name, phone, ID, role..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-[var(--surface-raised)] border border-[var(--border)] rounded-xl text-sm focus:outline-none focus:border-[var(--brand)] shadow-sm"
          />
        </div>
      </div>

      {/* Bulk Action Toolbar */}
      {selectedIds.length > 0 && (
        <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-xl flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
            <CheckSquare size={16} />
            <span>{selectedIds.length} account(s) selected</span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setConfirmModal({ type: 'bulk-activate', count: selectedIds.length })}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
            >
              <UserCheck size={14} />
              Bulk Activate ({selectedIds.length})
            </button>
            <button
              onClick={() => setConfirmModal({ type: 'bulk-suspend', count: selectedIds.length })}
              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
            >
              <UserX size={14} />
              Bulk Suspend ({selectedIds.length})
            </button>
            <button
              onClick={() => setConfirmModal({ type: 'bulk-delete', count: selectedIds.length })}
              className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
            >
              <Trash2 size={14} />
              Delete Selected ({selectedIds.length})
            </button>
            <button
              onClick={() => setSelectedIds([])}
              className="px-2.5 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-800 rounded-lg text-xs font-semibold cursor-pointer"
            >
              Deselect All
            </button>
          </div>
        </div>
      )}

      {/* Users Table */}
      <div className="bg-[var(--surface-raised)] border border-[var(--border)] rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[var(--bg)] border-b border-[var(--border)] text-xs text-[var(--text-muted)] uppercase tracking-wider font-mono">
              <tr>
                <th className="px-4 py-3.5 w-10">
                  <button
                    onClick={toggleSelectAll}
                    className="text-gray-400 hover:text-gray-600 focus:outline-none cursor-pointer"
                  >
                    {isAllVisibleSelected ? (
                      <CheckSquare size={18} className="text-amber-600" />
                    ) : (
                      <Square size={18} />
                    )}
                  </button>
                </th>
                <th className="px-6 py-3.5 font-medium">User Details</th>
                <th className="px-6 py-3.5 font-medium">Phone</th>
                <th className="px-6 py-3.5 font-medium">Role</th>
                <th className="px-6 py-3.5 font-medium">Account Status</th>
                <th className="px-6 py-3.5 font-medium">KYC Status</th>
                <th className="px-6 py-3.5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] bg-white">
              {loading && users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-xs text-[var(--text-muted)]">
                    Loading users from database...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-xs text-[var(--text-muted)]">
                    No accounts found matching search/filter.
                  </td>
                </tr>
              ) : (
                filtered.map((u) => {
                  const isSelected = selectedIds.includes(u.id);
                  return (
                    <tr
                      key={u.id}
                      className={`hover:bg-amber-50/30 transition-colors ${
                        isSelected ? 'bg-amber-50/50' : ''
                      }`}
                    >
                      <td className="px-4 py-4">
                        {u.role === 'ADMIN' ? (
                          <span title="System Admin accounts cannot be selected or deleted">
                            <Shield size={18} className="text-amber-500/70 cursor-not-allowed" />
                          </span>
                        ) : (
                          <button
                            onClick={() => toggleSelectOne(u.id)}
                            className="text-gray-400 hover:text-gray-600 focus:outline-none cursor-pointer"
                          >
                            {isSelected ? (
                              <CheckSquare size={18} className="text-amber-600" />
                            ) : (
                              <Square size={18} />
                            )}
                          </button>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <div className="font-semibold text-[var(--text-primary)]">{u.name}</div>
                        <div className="text-xs text-[var(--text-muted)] font-mono">{u.id}</div>
                      </td>
                      <td className="px-6 py-4 text-[var(--text-secondary)] font-mono">{u.phone}</td>
                      <td className="px-6 py-4">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                            u.role === 'DRIVER'
                              ? 'bg-purple-50 text-purple-700 border-purple-200'
                              : u.role === 'ADMIN'
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-blue-50 text-blue-700 border-blue-200'
                          }`}
                        >
                          {u.role}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                            u.status === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-red-50 text-red-700 border-red-200'
                          }`}
                        >
                          {u.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 font-mono text-xs text-[var(--text-muted)]">
                        {u.kycStatus || 'N/A'}
                      </td>
                      <td className="px-6 py-4 text-right space-x-2">
                        {u.role === 'ADMIN' ? (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold bg-amber-100/70 text-amber-800 border border-amber-300">
                            <Shield size={13} />
                            System Admin (Protected)
                          </span>
                        ) : (
                          <>
                            <button
                              onClick={() => changeRole(u, u.role === 'DRIVER' ? 'RIDER' : 'DRIVER')}
                              disabled={actionLoading === u.id}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium border border-gray-300 text-gray-700 bg-gray-50 hover:bg-gray-100 transition-all cursor-pointer"
                              title="Toggle role between Rider and Driver"
                            >
                              Set as {u.role === 'DRIVER' ? 'Rider' : 'Driver'}
                            </button>
                            <button
                              onClick={() => toggleStatus(u)}
                              disabled={actionLoading === u.id}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold border transition-all cursor-pointer shadow-sm ${
                                u.status === 'ACTIVE'
                                  ? 'border-amber-200 text-amber-700 bg-amber-50 hover:bg-amber-100'
                                  : 'border-emerald-300 text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                              }`}
                            >
                              {actionLoading === u.id ? (
                                <RefreshCw size={14} className="animate-spin" />
                              ) : u.status === 'ACTIVE' ? (
                                <UserX size={14} />
                              ) : (
                                <UserCheck size={14} />
                              )}
                              {u.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                            </button>
                            <button
                              onClick={() => setConfirmModal({ type: 'single-delete', targetUser: u })}
                              disabled={actionLoading === u.id}
                              className="inline-flex items-center p-1.5 rounded text-xs font-medium border border-red-200 text-red-600 bg-red-50 hover:bg-red-100 transition-all cursor-pointer"
                              title="Delete User Account"
                            >
                              <Trash2 size={14} />
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirmation Modal */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl border border-gray-100">
            <div className="flex items-center gap-3 text-red-600">
              <div className="p-2.5 bg-red-100 rounded-xl">
                <AlertTriangle size={24} />
              </div>
              <div>
                <h3 className="font-bold text-lg text-gray-900">
                  {confirmModal.type === 'single-delete' && 'Delete User Account'}
                  {confirmModal.type === 'bulk-delete' && `Delete ${confirmModal.count} User Accounts`}
                  {confirmModal.type === 'bulk-suspend' && `Suspend ${confirmModal.count} Accounts`}
                  {confirmModal.type === 'bulk-activate' && `Activate ${confirmModal.count} Accounts`}
                </h3>
                <p className="text-xs text-gray-500">Action Confirmation Required</p>
              </div>
            </div>

            <p className="text-sm text-gray-600 leading-relaxed">
              {confirmModal.type === 'single-delete' && (
                <>
                  Are you sure you want to permanently delete user account{' '}
                  <span className="font-semibold text-gray-900">{confirmModal.targetUser?.name}</span> ({confirmModal.targetUser?.phone})? This action cannot be undone.
                </>
              )}
              {confirmModal.type === 'bulk-delete' && (
                <>
                  Are you sure you want to permanently delete all{' '}
                  <span className="font-semibold text-gray-900">{confirmModal.count}</span> selected user accounts? This action cannot be undone.
                </>
              )}
              {confirmModal.type === 'bulk-suspend' && (
                <>
                  Are you sure you want to suspend access for all{' '}
                  <span className="font-semibold text-gray-900">{confirmModal.count}</span> selected user accounts?
                </>
              )}
              {confirmModal.type === 'bulk-activate' && (
                <>
                  Are you sure you want to activate access for all{' '}
                  <span className="font-semibold text-gray-900">{confirmModal.count}</span> selected user accounts?
                </>
              )}
            </p>

            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setConfirmModal(null)}
                disabled={actionLoading === 'modal'}
                className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-semibold transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={executeConfirmedAction}
                disabled={actionLoading === 'modal'}
                className={`px-4 py-2 text-white rounded-xl text-xs font-semibold flex items-center gap-2 transition-all shadow-sm cursor-pointer ${
                  confirmModal.type.includes('delete')
                    ? 'bg-red-600 hover:bg-red-700'
                    : confirmModal.type.includes('suspend')
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {actionLoading === 'modal' && <RefreshCw size={14} className="animate-spin" />}
                Confirm Execution
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default UserManagement;
