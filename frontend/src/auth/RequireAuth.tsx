import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/auth/AuthContext';
import { Spinner } from '@/components/ui';

/**
 * Gate for the surveillance workspace.
 *
 * Everything under /app is attributable work — analyses, simulation runs and
 * the audit trail all hang off a named researcher — so none of it is reachable
 * until someone has signed in. We remember where they were headed and send
 * them straight back there afterwards, so a deep link into a lab still lands
 * on the lab rather than the dashboard.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading, configured } = useAuth();
  const location = useLocation();

  // Restoring a persisted session is asynchronous. Redirecting during that
  // window would bounce an already-signed-in researcher out to the sign-in
  // page on every refresh, so wait for the answer first.
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface">
        <Spinner label="Restoring your session…" />
      </div>
    );
  }

  // Without auth credentials configured there is no one to sign in against.
  // Blocking the workspace outright would leave the app unusable, so let it
  // through; AppShell already shows that the session is unauthenticated.
  if (!configured) {
    return <>{children}</>;
  }

  if (!user) {
    return <Navigate to="/sign-in" state={{ from: location.pathname + location.search }} replace />;
  }

  return <>{children}</>;
}

export default RequireAuth;
