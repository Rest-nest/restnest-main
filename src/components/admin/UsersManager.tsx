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
import { Shield, Calculator, Users, Plus, Pencil, Trash2, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';
import { format, parseISO } from 'date-fns';
import type { AdminRole } from '@/App';

interface AdminUser {
  id: string;
  email: string;
  created_at: string;
  last_sign_in_at: string | null;
  role: AdminRole;
}

const ROLE_OPTIONS: { value: AdminRole; label: string }[] = [
  { value: 'super_admin', label: 'Super Admin' },
  { value: 'admin', label: 'Admin' },
];

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  try { return format(parseISO(iso), 'MMM d, yyyy'); } catch { return iso; }
}

export function UsersManager({ currentUserId }: { currentUserId: string }) {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);

  const [addModal, setAddModal] = useState(false);
  const [editUser, setEditUser] = useState<AdminUser | null>(null);
  const [form, setForm] = useState({ email: '', password: '', role: 'admin' as AdminRole });
  const [submitting, setSubmitting] = useState(false);

  async function loadUsers() {
    setLoading(true);
    try {
      const [{ data: authUsers, error: usersError }, { data: roles }] = await Promise.all([
        supabase.rpc('list_admin_users'),
        supabase.from('admin_user_roles').select('user_id, role'),
      ]);
      if (usersError) throw usersError;
      const roleMap = new Map((roles || []).map((r: any) => [r.user_id, r.role]));
      setUsers(
        (authUsers || []).map((u: any) => ({
          id: u.id,
          email: u.email,
          created_at: u.created_at,
          last_sign_in_at: u.last_sign_in_at,
          role: roleMap.get(u.id) === 'admin' ? 'admin' : 'super_admin',
        }))
      );
    } catch (err) {
      console.error('Failed to load users:', err);
      toast.error('Failed to load users. Make sure the roles migration has been run.');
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
    const { error } = await supabase
      .from('admin_user_roles')
      .upsert({ user_id: u.id, email: u.email, role, updated_at: new Date().toISOString() });
    setSavingId(null);
    if (error) {
      toast.error('Failed to update role');
      return;
    }
    setUsers((list) => list.map((x) => (x.id === u.id ? { ...x, role } : x)));
    toast.success(`${u.email} is now ${role === 'super_admin' ? 'Super Admin' : 'Admin'}`);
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
    const { error } = await supabase.rpc('admin_create_user', {
      p_email: form.email.trim(),
      p_password: form.password,
      p_role: form.role,
    });
    setSubmitting(false);
    if (error) {
      toast.error(error.message || 'Failed to create user');
      return;
    }
    toast.success(`User ${form.email.trim()} created`);
    setAddModal(false);
    loadUsers();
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
    const { error } = await supabase.rpc('admin_update_user', {
      p_user_id: editUser.id,
      p_email: emailChanged ? newEmail : null,
      p_password: passwordChanged ? form.password : null,
    });
    setSubmitting(false);
    if (error) {
      toast.error(error.message || 'Failed to update user');
      return;
    }
    toast.success('User updated');
    setEditUser(null);
    loadUsers();
  }

  async function handleDelete(u: AdminUser) {
    if (!confirm(`Delete ${u.email}? They will no longer be able to log in.`)) return;
    const { error } = await supabase.rpc('admin_delete_user', { p_user_id: u.id });
    if (error) {
      toast.error(error.message || 'Failed to delete user');
      return;
    }
    toast.success(`${u.email} deleted`);
    setUsers((list) => list.filter((x) => x.id !== u.id));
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
          <table className="w-full text-sm min-w-[720px]">
            <thead>
              <tr className="border-b border-gray-100">
                <th className="px-6 py-3 text-left text-[13px] font-medium text-gray-500">Email</th>
                <th className="px-6 py-3 text-left text-[13px] font-medium text-gray-500">Created</th>
                <th className="px-6 py-3 text-left text-[13px] font-medium text-gray-500">Last sign in</th>
                <th className="px-6 py-3 text-left text-[13px] font-medium text-gray-500 w-52">Authority</th>
                <th className="px-6 py-3 w-24" />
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
    </div>
  );
}
