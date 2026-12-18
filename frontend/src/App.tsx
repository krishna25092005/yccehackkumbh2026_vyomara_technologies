import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { OpasLayout } from '@/components/OpasLayout';
import { Spinner } from '@/components/ui';

const Landing = lazy(() => import('@/pages/Landing'));
const Dashboard = lazy(() => import('@/pages/Dashboard'));
const SequenceLab = lazy(() => import('@/pages/SequenceLab'));
const OrganExplorer = lazy(() => import('@/pages/OrganExplorer'));
const SimulationLab = lazy(() => import('@/pages/SimulationLab'));
const Evaluation = lazy(() => import('@/pages/Evaluation'));

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<Spinner className="min-h-screen" />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/app" element={<OpasLayout />}>
            <Route index element={<Dashboard />} />
            <Route path="sequence-lab" element={<SequenceLab />} />
            <Route path="organ-explorer" element={<OrganExplorer />} />
            <Route path="simulation-lab" element={<SimulationLab />} />
            <Route path="evaluation" element={<Evaluation />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
