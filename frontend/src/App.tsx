import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/auth/AuthContext';
import { AppShell } from '@/components/AppShell';
import AuthPage from '@/pages/AuthPage';
import Landing from '@/pages/Landing';
import Dashboard from '@/pages/app/Dashboard';
import EvaluationCenter from '@/pages/app/EvaluationCenter';
import OrganTwin from '@/pages/app/OrganTwin';
import ResearcherChat from '@/pages/app/ResearcherChat';
import SequenceLab from '@/pages/app/SequenceLab';
import SimulationLab from '@/pages/app/SimulationLab';
import TargetsAnd3DLab from '@/pages/app/TargetsAnd3DLab';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/sign-in" element={<AuthPage mode="sign-in" />} />
            <Route path="/sign-up" element={<AuthPage mode="sign-up" />} />
            <Route path="/app" element={<AppShell />}>
              <Route index element={<Dashboard />} />
              <Route path="sequences" element={<SequenceLab />} />
              <Route path="tropism" element={<OrganTwin />} />
              <Route path="simulation" element={<SimulationLab />} />
              <Route path="targets" element={<TargetsAnd3DLab />} />
              <Route path="evaluation" element={<EvaluationCenter />} />
              <Route path="chat" element={<ResearcherChat />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
        <Toaster position="top-right" richColors />
      </AuthProvider>
    </QueryClientProvider>
  );
}
