import React from 'react';
import { Lock } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import TokenGate from './TokenGate';

const ProtectedRoute = ({ children }) => {
  const { isLoading, isBandAuthenticated } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-background text-slate-300">
        <div className="w-12 h-12 rounded-2xl bg-primary/10 border border-primary/30 flex items-center justify-center animate-pulse">
          <Lock size={22} className="text-primary" />
        </div>
        <p className="text-sm text-slate-400">Checking device access...</p>
      </div>
    );
  }

  if (!isBandAuthenticated) {
    return <TokenGate />;
  }

  return children;
};

export default ProtectedRoute;
