import React, { useState, useEffect } from 'react';
import {
  Users,
  UserPlus,
  ShieldCheck,
  Globe,
  AlertCircle,
  Trash2,
  Pencil,
  Save,
} from 'lucide-react';
import { Language, translations } from '../i18n.js';
import { User, Website } from '../types.js';

interface UsersViewProps {
  currentLang: Language;
  users: User[];
  websites: Website[];
  onCreateUser: (user: Partial<User>) => Promise<void>;
  onUpdateUser: (id: string, user: Partial<User>) => Promise<void>;
  onDeleteUser: (id: string) => Promise<void>;
}

export const UsersView: React.FC<UsersViewProps> = ({
  currentLang,
  users,
  websites,
  onCreateUser,
  onUpdateUser,
  onDeleteUser,
}) => {
  const t = translations[currentLang];
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<User['role']>('website_admin');
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [assignedWebsites, setAssignedWebsites] = useState<string[]>(
    websites[0]?.id ? [websites[0].id] : []
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingDeleteUser, setPendingDeleteUser] = useState<User | null>(null);

  // Edit User Modal state
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRole, setEditRole] = useState<User['role']>('website_admin');
  const [editStatus, setEditStatus] = useState<User['status']>('active');
  const [editMfa, setEditMfa] = useState(false);
  const [editEmailVerified, setEditEmailVerified] = useState(true);
  const [editAssignedSites, setEditAssignedSites] = useState<string[]>([]);
  const [editUserError, setEditUserError] = useState<string | null>(null);
  const [isSavingUser, setIsSavingUser] = useState(false);

  useEffect(() => {
    if (assignedWebsites.length === 0 && websites.length > 0) {
      setAssignedWebsites([websites[0].id]);
    }
  }, [websites]);

  const toggleSiteInList = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!email.trim() || !fullName.trim()) {
      setFormError('Full name and valid email address are required.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onCreateUser({
        email: email.trim(),
        fullName: fullName.trim(),
        phone: phone.trim() || undefined,
        role,
        mfaEnabled,
        assignedWebsites:
          role === 'super_admin' || role === 'auditor'
            ? ['*']
            : assignedWebsites.length > 0
            ? assignedWebsites
            : websites[0]?.id
            ? [websites[0].id]
            : ['*'],
      });

      setIsInviteOpen(false);
      setEmail('');
      setFullName('');
      setPhone('');
      setMfaEnabled(false);
      setRole('website_admin');
    } catch (err: any) {
      setFormError(err.message || 'Failed to provision user');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openEditUser = (u: User) => {
    setEditingUser(u);
    setEditFullName(u.fullName);
    setEditPhone(u.phone || '');
    setEditRole(u.role);
    setEditStatus(u.status);
    setEditMfa(u.mfaEnabled);
    setEditEmailVerified(u.emailVerified);
    setEditAssignedSites(u.assignedWebsites.includes('*') ? [] : [...u.assignedWebsites]);
    setEditUserError(null);
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (!editFullName.trim()) {
      setEditUserError('Full name is required.');
      return;
    }
    setEditUserError(null);
    setIsSavingUser(true);
    try {
      await onUpdateUser(editingUser.id, {
        fullName: editFullName.trim(),
        phone: editPhone.trim() || undefined,
        role: editRole,
        status: editStatus,
        mfaEnabled: editMfa,
        emailVerified: editEmailVerified,
        assignedWebsites:
          editRole === 'super_admin' || editRole === 'auditor'
            ? ['*']
            : editAssignedSites.length > 0
            ? editAssignedSites
            : ['*'],
      });
      setEditingUser(null);
    } catch (err: any) {
      setEditUserError(err?.message || 'Failed to save user changes.');
    } finally {
      setIsSavingUser(false);
    }
  };

  const handleToggleStatus = async (user: User) => {
    setActionError(null);
    setUpdatingUserId(user.id);
    try {
      const nextStatus = user.status === 'active' ? 'suspended' : 'active';
      await onUpdateUser(user.id, { status: nextStatus });
    } catch (err: any) {
      setActionError(err.message || 'Failed to update user status');
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleToggleMfa = async (user: User) => {
    setActionError(null);
    setUpdatingUserId(user.id);
    try {
      await onUpdateUser(user.id, { mfaEnabled: !user.mfaEnabled });
    } catch (err: any) {
      setActionError(err.message || 'Failed to toggle MFA');
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleChangeRole = async (user: User, nextRole: User['role']) => {
    setActionError(null);
    setUpdatingUserId(user.id);
    try {
      await onUpdateUser(user.id, {
        role: nextRole,
        assignedWebsites: nextRole === 'super_admin' || nextRole === 'auditor' ? ['*'] : user.assignedWebsites,
      });
    } catch (err: any) {
      setActionError(err.message || 'Failed to update user role');
    } finally {
      setUpdatingUserId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight flex items-center gap-2.5">
            <Users className="w-6 h-6 text-[#D4AF37]" />
            {t.userManagement} (Firebase Auth & RBAC)
          </h1>
          <p className="text-xs text-neutral-400">
            Enforce role-based access control, multi-factor authentication, and website scope permissions.
          </p>
        </div>

        <button
          onClick={() => {
            setFormError(null);
            setIsInviteOpen(true);
          }}
          className="flex items-center gap-2 bg-[#D4AF37] hover:bg-[#E5C158] text-neutral-950 font-bold px-4 py-2 rounded-xl text-xs shadow-md shadow-[#D4AF37]/20 transition-all cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          <span>Provision New User</span>
        </button>
      </div>

      {actionError && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Users Table */}
      <div className="bg-[#18261A] border border-[#2A3E2D] rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#142016] text-[#A0B0A2] uppercase tracking-wider font-semibold border-b border-[#2A3E2D] text-[10px]">
              <tr>
                <th className="py-3 px-4">User Identity</th>
                <th className="py-3 px-4">Security Role</th>
                <th className="py-3 px-4">Website Permissions Scope</th>
                <th className="py-3 px-4">MFA Status</th>
                <th className="py-3 px-4">Last Activity</th>
                <th className="py-3 px-4 text-right">Status & Access</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#243526]">
              {users.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-neutral-400">
                    No users found in central directory.
                  </td>
                </tr>
              )}
              {users.map((u) => {
                const isSuper = u.role === 'super_admin';
                const isBusy = updatingUserId === u.id;
                return (
                  <tr key={u.id} className="hover:bg-[#1E2E21]/60 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-white flex items-center gap-2">
                        {u.fullName}
                      </div>
                      <div className="text-[11px] text-neutral-400 font-mono mt-0.5">
                        {u.email}
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="inline-flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37]" />
                        <select
                          value={u.role}
                          disabled={isBusy}
                          onChange={(e) => handleChangeRole(u, e.target.value as User['role'])}
                          className="bg-[#1E2E21] border border-[#2D4532] rounded-lg px-2 py-1 text-[11px] font-semibold text-white cursor-pointer disabled:opacity-50"
                        >
                          <option value="super_admin">super admin</option>
                          <option value="website_admin">website admin</option>
                          <option value="moderator">moderator</option>
                          <option value="auditor">auditor</option>
                        </select>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      {isSuper || u.assignedWebsites.includes('*') ? (
                        <span className="text-emerald-400 font-semibold text-[11px] flex items-center gap-1">
                          <Globe className="w-3 h-3" /> All Network Websites ({websites.length})
                        </span>
                      ) : (
                        <span className="text-neutral-300 font-mono text-[11px]">
                          {u.assignedWebsites.join(', ')}
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleMfa(u)}
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded cursor-pointer disabled:opacity-50 ${
                          u.mfaEnabled
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20'
                            : 'bg-neutral-800 text-neutral-400 hover:text-white border border-neutral-700'
                        }`}
                        title="Toggle MFA Enforcement"
                      >
                        {u.mfaEnabled ? 'MFA Enforced' : 'Enable MFA'}
                      </button>
                    </td>

                    <td className="py-3.5 px-4 text-neutral-400 font-mono text-[11px]">
                      {u.lastLogin}
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <span
                          className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                            u.status === 'active'
                              ? 'text-emerald-400 bg-emerald-500/10'
                              : 'text-rose-400 bg-rose-500/10'
                          }`}
                        >
                          {u.status}
                        </span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openEditUser(u)}
                          className="p-1.5 rounded bg-[#223625] hover:bg-[#2C4530] text-[#D4AF37] cursor-pointer disabled:opacity-50"
                          title="Edit User Details & Scope"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleStatus(u)}
                          className="px-2 py-1 rounded bg-[#223625] hover:bg-[#2C4530] text-neutral-200 text-[10px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {isBusy ? '...' : u.status === 'active' ? 'Suspend' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setPendingDeleteUser(u)}
                          className="p-1 rounded text-neutral-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer disabled:opacity-50"
                          title="Delete User"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Invite Modal */}
      {isInviteOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#18261A] border border-[#2D4532] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-[#2C412F]">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-[#D4AF37]" />
                Provision System User
              </h3>
              <button onClick={() => setIsInviteOpen(false)} className="text-neutral-400 hover:text-white cursor-pointer">✕</button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleCreate} className="space-y-3">
              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Tariq Mehmood"
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Email Address *</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="user@zaitoon.org"
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">System Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as any)}
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                >
                  <option value="website_admin">Website Admin (Single Site)</option>
                  <option value="moderator">Moderator (Review Submissions)</option>
                  <option value="auditor">Auditor (Read-Only Compliance)</option>
                  <option value="super_admin">Super Admin (Full Platform Control)</option>
                </select>
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Phone (Optional)</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+92 300 1234567"
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                />
              </div>

              {(role === 'website_admin' || role === 'moderator') && (
                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">
                    Assigned Websites ({assignedWebsites.length} selected)
                  </label>
                  <div className="max-h-36 overflow-y-auto bg-[#121C14] border border-[#243526] rounded-xl p-2 space-y-1">
                    {websites.map((w) => (
                      <label key={w.id} className="flex items-center gap-2 px-2 py-1 rounded hover:bg-[#1E2E21] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={assignedWebsites.includes(w.id)}
                          onChange={() => setAssignedWebsites((prev) => toggleSiteInList(prev, w.id))}
                          className="accent-[#D4AF37]"
                        />
                        <span className="text-neutral-200 truncate">{w.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2 text-neutral-200 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={mfaEnabled}
                  onChange={(e) => setMfaEnabled(e.target.checked)}
                  className="accent-[#D4AF37]"
                />
                <span>Require Multi-Factor Authentication (MFA)</span>
              </label>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#2C412F]">
                <button
                  type="button"
                  onClick={() => setIsInviteOpen(false)}
                  className="px-4 py-2 text-neutral-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-neutral-950 font-bold disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? 'Creating...' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete User Confirmation Modal */}
      {pendingDeleteUser && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#18261A] border border-rose-500/40 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 text-xs">
            <h3 className="text-base font-bold text-rose-300">Remove User Account?</h3>
            <p className="text-neutral-300">
              Remove <strong className="text-white">{pendingDeleteUser.fullName}</strong> ({pendingDeleteUser.email}) from the central directory?
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setPendingDeleteUser(null)}
                className="px-4 py-2 text-neutral-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  const id = pendingDeleteUser.id;
                  setPendingDeleteUser(null);
                  setActionError(null);
                  try {
                    await onDeleteUser(id);
                  } catch (err: any) {
                    setActionError(err.message || 'Failed to delete user.');
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
              >
                Delete User
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#18261A] border border-[#2D4532] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#2C412F]">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Pencil className="w-4 h-4 text-[#D4AF37]" />
                Edit User Profile & Permissions
              </h3>
              <button onClick={() => setEditingUser(null)} className="text-neutral-400 hover:text-white cursor-pointer">✕</button>
            </div>

            {editUserError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{editUserError}</span>
              </div>
            )}

            <form onSubmit={handleSaveEditUser} className="space-y-3">
              <div>
                <label className="block text-neutral-400 font-semibold mb-1">Email (Immutable)</label>
                <input type="text" disabled value={editingUser.email} className="w-full bg-[#121C14] border border-[#243526] rounded-xl px-3 py-2 text-neutral-400 font-mono" />
              </div>
              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Full Name *</label>
                <input type="text" required value={editFullName} onChange={(e) => setEditFullName(e.target.value)} className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white" />
              </div>
              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Phone</label>
                <input type="text" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} placeholder="+92 300 1234567" className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Role</label>
                  <select value={editRole} onChange={(e) => setEditRole(e.target.value as User['role'])} className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white">
                    <option value="super_admin">Super Admin</option>
                    <option value="website_admin">Website Admin</option>
                    <option value="moderator">Moderator</option>
                    <option value="auditor">Auditor</option>
                  </select>
                </div>
                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Status</label>
                  <select value={editStatus} onChange={(e) => setEditStatus(e.target.value as User['status'])} className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white">
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                    <option value="pending">Pending</option>
                  </select>
                </div>
              </div>

              {(editRole === 'website_admin' || editRole === 'moderator') && (
                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">
                    Assigned Websites ({editAssignedSites.length || 'All'} selected)
                  </label>
                  <div className="max-h-36 overflow-y-auto bg-[#121C14] border border-[#243526] rounded-xl p-2 space-y-1">
                    {websites.map((w) => (
                      <label key={w.id} className="flex items-center gap-2 px-2 py-1 rounded hover:bg-[#1E2E21] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editAssignedSites.includes(w.id)}
                          onChange={() => setEditAssignedSites((prev) => toggleSiteInList(prev, w.id))}
                          className="accent-[#D4AF37]"
                        />
                        <span className="text-neutral-200 truncate">{w.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="flex items-center gap-2 text-neutral-200 cursor-pointer">
                  <input type="checkbox" checked={editMfa} onChange={(e) => setEditMfa(e.target.checked)} className="accent-[#D4AF37]" />
                  <span>MFA Enforced</span>
                </label>
                <label className="flex items-center gap-2 text-neutral-200 cursor-pointer">
                  <input type="checkbox" checked={editEmailVerified} onChange={(e) => setEditEmailVerified(e.target.checked)} className="accent-[#D4AF37]" />
                  <span>Email Verified</span>
                </label>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#2C412F]">
                <button type="button" onClick={() => setEditingUser(null)} className="px-4 py-2 text-neutral-400 hover:text-white cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={isSavingUser} className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-neutral-950 font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSavingUser ? 'Saving...' : 'Save User'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
