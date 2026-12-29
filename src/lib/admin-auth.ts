import { endContentSession, hybridMode, contentIdentity } from './content-service';
import { supabase, supConfigured } from './supabase';
import {
  restnestAdminEnabled,
  workerLogin,
  workerLogout,
  workerMe,
  type CrmIdentity,
  type WorkerSessionUser,
} from './restnest-admin';

export interface AdminSessionUser {
  id: string;
  email: string | null;
  role?: string | null;
  is_admin?: boolean;
  /** Owner CRM identity (Worker mode only): agent id + covered cities. */
  crm?: CrmIdentity;
}

/** Session roles: the two admin authorities plus the Owner CRM agent role. */
export type AdminSessionRole = 'super_admin' | 'admin' | 'agent';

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
    crm: user.crm,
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
  if (!supConfigured) return null;
  const { data } = await supabase.auth.getUser();
  return data.user ? { id: data.user.id, email: data.user.email ?? null } : null;
}

export async function signInAdmin(email: string, password: string): Promise<void> {
  if (adminAuthMode() === 'worker') {
    await workerLogin(email, password);
    const user = await workerMe();
    // Any authenticated session with a way in: admins (is_admin) or Owner CRM
    // agents (crm.agentId, no admin_user_roles row by design). A session with
    // neither is still rejected and logged straight back out.
    const hasAccess = Boolean(user?.is_admin) || Boolean(user?.crm?.agentId);
    if (!user || !hasAccess) {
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
  await endContentSession().catch(() => undefined);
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
  if (!supConfigured) return () => undefined;
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session?.user ? { id: session.user.id, email: session.user.email ?? null } : null);
  });
  return () => data.subscription.unsubscribe();
}

export async function getAdminRole(user: AdminSessionUser): Promise<AdminSessionRole> {
  if (adminAuthMode() === 'worker') {
    if (user.is_admin) return 'super_admin';
    // Owner CRM agents log in with a plain session (no admin_user_roles row);
    // /auth/me's crm.agentId is what marks them. Section gating in App.tsx
    // decides what an agent can actually open.
    if (user.crm?.agentId) return 'agent';
    return 'admin';
  }
  // Keep local admin roles authoritative. In hybrid mode the Worker identifies agents.
  if (!supConfigured) return 'super_admin';
  const { data, error } = await supabase
    .from('admin_user_roles')
    .select('role')
    .eq('user_id', user.id)
    .maybeSingle();
  if (hybridMode) {
    if (error) throw error;
    if (data?.role === 'super_admin' || data?.role === 'admin') return data.role;
    if ((await contentIdentity()).crm?.agentId) return 'agent';
    throw new Error('No dashboard role');
  }
  // No row (or table not migrated yet) means super admin, matching existing behavior.
  return data?.role === 'admin' ? 'admin' : 'super_admin';
}
