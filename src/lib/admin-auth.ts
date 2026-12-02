import { supabase, supabaseConfigured } from './supabase';
import {
  restnestAdminEnabled,
  workerLogin,
  workerLogout,
  workerMe,
  type WorkerSessionUser,
} from './restnest-admin';

export interface AdminSessionUser {
  id: string;
  email: string | null;
  role?: string | null;
  is_admin?: boolean;
}

export type AdminAuthMode = 'worker' | 'supabase';

const AUTH_EVENT = 'restnest-auth-changed';

export function adminAuthMode(): AdminAuthMode {
  return restnestAdminEnabled() ? 'worker' : 'supabase';
}

function fromWorker(user: WorkerSessionUser): AdminSessionUser {
  return {
    id: user.id,
    email: user.email ?? null,
    role: user.role ?? null,
    is_admin: user.is_admin,
  };
}

function notifyAuthChanged() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(AUTH_EVENT));
}

export async function getAdminUser(): Promise<AdminSessionUser | null> {
  if (adminAuthMode() === 'worker') {
    const user = await workerMe();
    return user ? fromWorker(user) : null;
  }
  if (!supabaseConfigured) return null;
  const { data } = await supabase.auth.getUser();
  return data.user ? { id: data.user.id, email: data.user.email ?? null } : null;
}

export async function signInAdmin(email: string, password: string): Promise<void> {
  if (adminAuthMode() === 'worker') {
    await workerLogin(email, password);
    const user = await workerMe();
    if (!user?.is_admin) {
      await workerLogout().catch(() => undefined);
      throw new Error('forbidden');
    }
    notifyAuthChanged();
    return;
  }
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export async function signOutAdmin(): Promise<void> {
  if (adminAuthMode() === 'worker') {
    await workerLogout();
    notifyAuthChanged();
    return;
  }
  await supabase.auth.signOut();
}

export function onAdminAuthChange(callback: (user: AdminSessionUser | null) => void): () => void {
  if (adminAuthMode() === 'worker') {
    const handler = () => {
      void getAdminUser()
        .then(callback)
        .catch(() => callback(null));
    };
    if (typeof window !== 'undefined') window.addEventListener(AUTH_EVENT, handler);
    return () => {
      if (typeof window !== 'undefined') window.removeEventListener(AUTH_EVENT, handler);
    };
  }
  if (!supabaseConfigured) return () => undefined;
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session?.user ? { id: session.user.id, email: session.user.email ?? null } : null);
  });
  return () => data.subscription.unsubscribe();
}

export async function getAdminRole(user: AdminSessionUser): Promise<'admin' | 'super_admin'> {
  if (adminAuthMode() === 'worker') return user.is_admin ? 'super_admin' : 'admin';
  if (!supabaseConfigured) return 'super_admin';
  const { data } = await supabase
    .from('admin_user_roles')
    .select('role')
    .eq('user_id', user.id)
    .maybeSingle();
  // No row (or table not migrated yet) means super admin, matching existing behavior.
  return data?.role === 'admin' ? 'admin' : 'super_admin';
}
