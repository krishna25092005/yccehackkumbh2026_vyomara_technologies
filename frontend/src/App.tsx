import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/auth/AuthContext';
import { RequireAuth } from '@/auth/RequireAuth';
import { OpasLayout } from '@/components/OpasLayout';
import { Spinner } from '@/components/ui';

const Landing = lazy(() => import('@/pages/Landing'));
const AuthPage = lazy(() => import('@/pages/AuthPage'));
const Dashboard = lazy(() => import('@/pages/Dashboard'));
const SequenceLab = lazy(() => import('@/pages/SequenceLab'));
const OrganExplorer = lazy(() => import('@/pages/OrganExplorer'));
const SimulationLab = lazy(() => import('@/pages/SimulationLab'));
const Evaluation = lazy(() => import('@/pages/Evaluation'));
const References = lazy(() => import('@/pages/References'));
const PathogenIdentify = lazy(() => import('@/pages/PathogenIdentify'));

export default function App() {
  return (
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
              <Route path="references" element={<References />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
      <Toaster position="top-right" richColors />
    </AuthProvider>
  );
}
