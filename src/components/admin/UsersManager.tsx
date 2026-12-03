import React, { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Shield, Calculator, Users, Plus, Pencil, Trash2, Loader2, KeyRound, Copy, Check } from 'lucide-react';
import {
  listAdminUsers,
  createAdminUser,
  updateAdminUser,
  deleteAdminUser,
  adminResetPassword,
  type AdminUserRow,
  type ResetLink,
} from '@/lib/restnest-admin';
import { toast } from 'sonner';
import { format, parseISO } from 'date-fns';
import type { AdminRole } from '@/App';

type AdminUser = AdminUserRow;

const ROLE_OPTIONS: { value: AdminRole; label: string }[] = [
  { value: 'super_admin', label: 'Super Admin' },
  { value: 'admin', label: 'Admin' },
];

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  try { return format(parseISO(iso), 'MMM d, yyyy'); } catch { return iso; }
}

function errorText(err: unknown): string {
  const code = err instanceof Error ? err.message : 'Request failed';
  const map: Record<string, string> = {
    email_taken: 'That email is already in use.',
    invalid_email: 'Enter a valid email address.',
    password_too_short: 'Password must be at least 8 characters.',
    cannot_delete_self: "You can't delete your own account.",
    not_found: 'That user no longer exists.',
    rate_limited: 'Too many attempts. Try again later.',
  };
  return map[code] ?? code;
}

export function UsersManager({ currentUserId }: { currentUserId: string }) {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);

  const [addModal, setAddModal] = useState(false);
  const [editUser, setEditUser] = useState<AdminUser | null>(null);
  const [form, setForm] = useState({ email: '', password: '', role: 'admin' as AdminRole });
  const [submitting, setSubmitting] = useState(false);

  const [resetBusy, setResetBusy] = useState<string | null>(null);
  const [resetTarget, setResetTarget] = useState<AdminUser | null>(null);
  const [resetLink, setResetLink] = useState<ResetLink | null>(null);
  const [copied, setCopied] = useState(false);

  async function loadUsers() {
    setLoading(true);
    try {
      const { users: rows } = await listAdminUsers();
      setUsers(rows);
    } catch (err) {
      console.error('Failed to load users:', err);
      toast.error('Failed to load users.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  async function changeRole(u: AdminUser, role: AdminRole) {
    if (u.role === role) return;
    setSavingId(u.id);
    try {
      await updateAdminUser(u.id, { role });
      setUsers((list) => list.map((x) => (x.id === u.id ? { ...x, role } : x)));
      toast.success(`${u.email} is now ${role === 'super_admin' ? 'Super Admin' : 'Admin'}`);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSavingId(null);
    }
  }

  function openAdd() {
    setForm({ email: '', password: '', role: 'admin' });
    setAddModal(true);
  }

  function openEdit(u: AdminUser) {
    setForm({ email: u.email, password: '', role: u.role });
    setEditUser(u);
  }

  async function handleCreate() {
    setSubmitting(true);
    try {
      await createAdminUser({ email: form.email.trim().toLowerCase(), password: form.password, role: form.role });
      toast.success(`User ${form.email.trim()} created`);
      setAddModal(false);
      loadUsers();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdate() {
    if (!editUser) return;
    const newEmail = form.email.trim().toLowerCase();
    const emailChanged = newEmail !== editUser.email.toLowerCase();
    const passwordChanged = form.password.length > 0;
    if (!emailChanged && !passwordChanged) {
      setEditUser(null);
      return;
    }
    setSubmitting(true);
    try {
      const patch: { email?: string; password?: string } = {};
      if (emailChanged) patch.email = newEmail;
      if (passwordChanged) patch.password = form.password;
      await updateAdminUser(editUser.id, patch);
      toast.success('User updated');
      setEditUser(null);
      loadUsers();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(u: AdminUser) {
    if (!confirm(`Delete ${u.email}? They will no longer be able to log in.`)) return;
    try {
      await deleteAdminUser(u.id);
      toast.success(`${u.email} deleted`);
      setUsers((list) => list.filter((x) => x.id !== u.id));
    } catch (err) {
      toast.error(errorText(err));
    }
  }

  async function handleReset(u: AdminUser) {
    setResetBusy(u.id);
    try {
      const link = await adminResetPassword(u.id);
      setResetTarget(u);
      setResetLink(link);
      setCopied(false);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setResetBusy(null);
    }
  }

  async function copyResetLink() {
    if (!resetLink) return;
    try {
      await navigator.clipboard.writeText(resetLink.resetUrl);
      setCopied(true);
      toast.success('Reset link copied');
    } catch {
      toast.error('Could not copy — select the link manually.');
    }
  }

  const addFormValid = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim()) && form.password.length >= 8;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gray-900"></div>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-slide-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold font-sans text-gray-900 tracking-tight">Users &amp; Permissions</h1>
          <p className="text-gray-500 mt-1 text-sm">
            Everyone gets the full dashboard. Only Super Admins can see the Accounting section and this page.
          </p>
        </div>
        <Button
          onClick={openAdd}
          className="shrink-0 bg-gray-900 hover:bg-gray-800 text-white flex items-center gap-2 rounded-xl px-4 h-9 text-[13px] font-medium shadow-[0_1px_2px_rgba(0,0,0,0.05)] transition-colors"
        >
          <Plus className="h-3.5 w-3.5" />
          Add user
        </Button>
      </div>

      {/* Role legend */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 max-w-2xl">
        <div className="bg-white border border-gray-200/75 rounded-2xl p-4 flex items-start gap-3">
          <div className="p-2 bg-gray-50 rounded-lg"><Shield className="h-4 w-4 text-gray-500" /></div>
          <div>
            <div className="text-sm font-semibold text-gray-900">Super Admin</div>
            <div className="text-xs text-gray-500 mt-0.5">Everything — including Accounting and this page.</div>
          </div>
        </div>
        <div className="bg-white border border-gray-200/75 rounded-2xl p-4 flex items-start gap-3">
          <div className="p-2 bg-gray-50 rounded-lg"><Calculator className="h-4 w-4 text-gray-500" /></div>
          <div>
            <div className="text-sm font-semibold text-gray-900">Admin</div>
            <div className="text-xs text-gray-500 mt-0.5">The whole dashboard as usual, but Accounting is hidden.</div>
          </div>
        </div>
      </div>

      {/* Users table */}
      <div className="bg-white border border-gray-200/75 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.02)]">
        <div className="px-4 sm:px-5 py-4 border-b border-gray-100 flex items-center gap-2.5">
          <div className="p-1.5 bg-gray-50 rounded-lg border border-gray-200/60"><Users className="h-4 w-4 text-gray-500" /></div>
          <h3 className="font-semibold text-gray-900">Logins</h3>
          <span className="text-xs text-gray-400 ml-1">{users.length} total</span>
        </div>
        <div className="overflow-x-auto w-full light-scrollbar">
          <table className="w-full text-sm min-w-[760px]">
            <thead>
              <tr className="border-b border-gray-100">
                <th className="px-6 py-3 text-left text-[13px] font-medium text-gray-500">Email</th>
                <th className="px-6 py-3 text-left text-[13px] font-medium text-gray-500">Created</th>
                <th className="px-6 py-3 text-left text-[13px] font-medium text-gray-500">Last sign in</th>
                <th className="px-6 py-3 text-left text-[13px] font-medium text-gray-500 w-52">Authority</th>
                <th className="px-6 py-3 w-32" />
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const isSelf = u.id === currentUserId;
                return (
                  <tr key={u.id} className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors">
                    <td className="px-6 py-4 font-medium text-gray-900">
                      {u.email}
                      {isSelf && <span className="ml-2 text-[11px] font-semibold text-gold">you</span>}
                      {!u.has_password && (
                        <span className="ml-2 rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700">
                          no password
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-gray-500">{fmtDate(u.created_at)}</td>
                    <td className="px-6 py-4 text-gray-500">{fmtDate(u.last_sign_in_at)}</td>
                    <td className="px-6 py-4">
                      <Select
                        value={u.role}
                        onValueChange={(v) => changeRole(u, v as AdminRole)}
                        disabled={isSelf || savingId === u.id}
                      >
                        <SelectTrigger className="w-44 rounded-xl border-gray-200">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ROLE_OPTIONS.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>
                              {opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {isSelf && (
                        <div className="text-[11px] text-gray-400 mt-1">You can't change your own role.</div>
                      )}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => handleReset(u)}
                          disabled={resetBusy === u.id}
                          className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-colors disabled:opacity-50"
                          title="Generate password reset link"
                        >
                          {resetBusy === u.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                        </button>
                        <button
                          onClick={() => openEdit(u)}
                          className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-colors"
                          title="Edit email / password"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        {!isSelf && (
                          <button
                            onClick={() => handleDelete(u)}
                            className="p-1.5 rounded-lg hover:bg-red-50 text-gray-300 hover:text-red-500 transition-colors"
                            title="Delete user"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-xs text-gray-400 max-w-xl">
        Role changes apply the next time the user loads the dashboard or logs in.
      </p>

      {/* Add user modal */}
      <Dialog open={addModal} onOpenChange={setAddModal}>
        <DialogContent className="w-[95vw] sm:max-w-[420px] rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-sans text-xl font-semibold text-gray-900">Add user</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Email</label>
              <Input
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="user@example.com"
                className="rounded-xl border-gray-200"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                Password <span className="text-gray-400 font-normal">min. 8 characters</span>
              </label>
              <Input
                type="text"
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                placeholder="Choose a password"
                className="rounded-xl border-gray-200"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Authority</label>
              <Select value={form.role} onValueChange={(v) => setForm((f) => ({ ...f, role: v as AdminRole }))}>
                <SelectTrigger className="rounded-xl border-gray-200">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLE_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setAddModal(false)} className="rounded-xl">Cancel</Button>
            <Button
              onClick={handleCreate}
              disabled={!addFormValid || submitting}
              className="bg-gray-900 hover:bg-gray-800 text-white shadow-sm rounded-xl transition-colors"
            >
              {submitting ? (
                <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Creating...</span>
              ) : (
                'Create user'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit user modal */}
      <Dialog open={!!editUser} onOpenChange={(open) => !open && setEditUser(null)}>
        <DialogContent className="w-[95vw] sm:max-w-[420px] rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-sans text-xl font-semibold text-gray-900">Edit user</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Email</label>
              <Input
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                className="rounded-xl border-gray-200"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                New password <span className="text-gray-400 font-normal">leave empty to keep current</span>
              </label>
              <Input
                type="text"
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                placeholder="••••••••"
                className="rounded-xl border-gray-200"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setEditUser(null)} className="rounded-xl">Cancel</Button>
            <Button
              onClick={handleUpdate}
              disabled={submitting || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim()) || (form.password.length > 0 && form.password.length < 8)}
              className="bg-gray-900 hover:bg-gray-800 text-white shadow-sm rounded-xl transition-colors"
            >
              {submitting ? (
                <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Saving...</span>
              ) : (
                'Save'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reset link modal */}
      <Dialog open={!!resetLink} onOpenChange={(open) => !open && setResetLink(null)}>
        <DialogContent className="w-[95vw] sm:max-w-[460px] rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-sans text-xl font-semibold text-gray-900">Password reset link</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-sm text-gray-600">
              Send this one-time link to <span className="font-medium text-gray-900">{resetTarget?.email}</span>.
              It expires in 1 hour and can be used once.
            </p>
            <div className="flex items-center gap-2">
              <Input readOnly value={resetLink?.resetUrl ?? ''} className="rounded-xl border-gray-200 font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
              <Button
                onClick={copyResetLink}
                variant="outline"
                className="shrink-0 rounded-xl"
              >
                {copied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
              </Button>
            </div>
            {resetLink && !resetLink.emailed && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                Email delivery isn't configured, so copy the link and share it with the user yourself.
              </p>
            )}
            {resetLink?.emailed && (
              <p className="text-xs text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2">
                Emailed to the user.
              </p>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button onClick={() => setResetLink(null)} className="bg-gray-900 hover:bg-gray-800 text-white rounded-xl">
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
