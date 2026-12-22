
import { useState } from 'react';
import { AuthModal, type AuthModalMode } from './components/AuthModal';
import { DashboardShell } from './components/DashboardShell';
import { EmailVerificationGate } from './components/EmailVerificationGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './components/LandingPage';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';

import PrivacyPolicy from './pages/PrivacyPolicy';
import TermsOfService from './pages/TermsOfService';
import DataDeletion from './pages/DataDeletion';

function SocialPilotRouter() {
  const { authReady, user } = useAuth();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('login');

  const openAuth = (mode: AuthModalMode) => {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  };

  const path = window.location.pathname;

  if (path === '/privacy-policy') {
    return <PrivacyPolicy />;
  }

  if (path === '/terms-of-service') {
    return <TermsOfService />;
  }

  if (path === '/data-deletion') {
    return <DataDeletion />;
  }

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="text-sm font-medium text-slate-600 dark:text-slate-400">
          Loading SocialPilot...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <LandingPage onOpenAuth={openAuth} />
        <AuthModal
          isOpen={authModalOpen}
          initialMode={authModalMode}
          onClose={() => setAuthModalOpen(false)}
        />
      </>
    );
  }

  if (!user.emailVerified) {
    return <EmailVerificationGate />;
  }

  return <DashboardShell />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <SocialPilotRouter />
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
