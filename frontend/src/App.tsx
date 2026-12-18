import { Component, lazy, Suspense, useEffect, type ErrorInfo, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/auth/AuthContext';
import { RequireAuth } from '@/auth/RequireAuth';
import { OpasLayout } from '@/components/OpasLayout';
import { Spinner } from '@/components/ui';
import { applySiteLanguage, preloadGoogleTranslate } from '@/lib/translate';
import { useOpasStore } from '@/store/useOpasStore';

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('OPaS runtime render error:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-surface p-6 text-ink">
          <div className="w-full max-w-lg rounded-3xl border border-red-200 bg-white p-6 shadow-soft">
            <h1 className="text-lg font-semibold text-red-700">OPaS workspace failed to render</h1>
            <p className="mt-2 font-mono text-xs text-ink-soft break-words">
              {this.state.error.message || String(this.state.error)}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-full bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700"
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const Landing = lazy(() => import('@/pages/Landing'));
const AuthPage = lazy(() => import('@/pages/AuthPage'));
const Dashboard = lazy(() => import('@/pages/Dashboard'));
const SequenceLab = lazy(() => import('@/pages/SequenceLab'));
const OrganExplorer = lazy(() => import('@/pages/OrganExplorer'));
const SimulationLab = lazy(() => import('@/pages/SimulationLab'));
const Evaluation = lazy(() => import('@/pages/Evaluation'));
const References = lazy(() => import('@/pages/References'));
const PathogenIdentify = lazy(() => import('@/pages/PathogenIdentify'));
const ScenarioLab = lazy(() => import('@/pages/ScenarioLab'));
const ResearcherChat = lazy(() => import('@/pages/ResearcherChat'));

export default function App() {
  const language = useOpasStore((s) => s.language);

  useEffect(() => {
    preloadGoogleTranslate();
    if (language && language !== 'en') {
      void applySiteLanguage(language);
    }
  }, []);

  return (
    <AppErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<Spinner className="min-h-screen" />}>
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/sign-in" element={<AuthPage mode="sign-in" />} />
              <Route path="/sign-up" element={<AuthPage mode="sign-up" />} />
              <Route
                path="/app"
                element={
                  <RequireAuth>
                    <OpasLayout />
                  </RequireAuth>
                }
              >
                <Route index element={<Dashboard />} />
                <Route path="sequence-lab" element={<SequenceLab />} />
                <Route path="organ-explorer" element={<OrganExplorer />} />
                <Route path="simulation-lab" element={<SimulationLab />} />
                <Route path="evaluation" element={<Evaluation />} />
                <Route path="identify" element={<PathogenIdentify />} />
            <Route path="scenarios" element={<ScenarioLab />} />
            <Route path="chat" element={<ResearcherChat />} />
                <Route path="references" element={<References />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
        <Toaster position="top-right" richColors />
      </AuthProvider>
    </AppErrorBoundary>
  );
}
