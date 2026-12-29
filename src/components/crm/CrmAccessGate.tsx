import { contentIdentity } from '@/lib/content-service';
import { useEffect, useState, type ReactNode } from 'react';
type State = 'checking' | 'allowed' | 'denied';

export function CrmAccessGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>('checking');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const me = await contentIdentity();
        const allowed = Boolean(me.crm?.agentId || me.user?.is_admin);
        if (!cancelled) setState(allowed ? 'allowed' : 'denied');
      } catch {
        if (!cancelled) setState('denied');
      }
    })();
    return () => { cancelled = true; };
  }, []);

  if (state === 'allowed') return <>{children}</>;
  if (state === 'checking') {
    return (
      <div className="flex min-h-[240px] items-center justify-center rounded-2xl border border-gray-200 bg-white text-sm text-gray-500">
        Checking CRM access…
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-6">
      <h2 className="text-lg font-semibold text-gray-900">Owner CRM is not available for this session</h2>
      <p className="mt-2 text-sm text-gray-600">
        The CRM panel needs a RestNest content-service session with an agent or admin identity.
        Sign in again, or ask an administrator to be listed as a CRM agent.
      </p>
    </div>
  );
}
