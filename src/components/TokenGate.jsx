import React, { useState } from 'react';
import { Lock, Eye, EyeOff, ArrowRight, AlertCircle, Clock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

const TokenGate = () => {
  const { signInWithToken, expiredReason } = useAuth();
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = token.trim();
    if (!trimmed) {
      setError('Please enter your band access token.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      await signInWithToken(trimmed);
      setToken('');
    } catch (err) {
      setError(err.message || 'Invalid access token.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-background text-secondary">
      <div className="w-full max-w-md rounded-2xl bg-surface/40 border border-glass-border backdrop-blur-xl p-8 shadow-2xl animate-fade-in-up">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-primary/15 border border-primary/40 flex items-center justify-center mb-4 shadow-lg shadow-primary/10">
            <Lock size={26} className="text-primary" />
          </div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-white">
            GIG<span className="text-primary">mate</span> Access
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Enter your band token to unlock this device for 3 days.
          </p>
        </div>

        {expiredReason && !error && (
          <div className="mb-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex items-start gap-2">
            <Clock size={15} className="shrink-0 mt-0.5" />
            <span>{expiredReason}</span>
          </div>
        )}

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2">
            <AlertCircle size={15} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="band-token" className="block text-xs font-bold uppercase tracking-widest text-slate-400">
              Band Access Token
            </label>
            <div className="relative">
              <input
                id="band-token"
                type={showToken ? 'text' : 'password'}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Enter shared band token"
                autoComplete="current-password"
                autoFocus
                disabled={submitting}
                className="w-full bg-black/50 border border-slate-700 focus:border-primary focus:outline-none rounded-xl py-3.5 pl-4 pr-11 text-white placeholder:text-slate-600 transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowToken((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors cursor-pointer"
                aria-label={showToken ? 'Hide token' : 'Show token'}
              >
                {showToken ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || !token.trim()}
            className="w-full py-3.5 rounded-xl bg-primary hover:bg-primary-hover text-background font-bold text-sm tracking-wide transition-all flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-lg shadow-primary/20"
          >
            {submitting ? (
              <span className="animate-pulse">Verifying token...</span>
            ) : (
              <>
                <span>Unlock Workspace</span>
                <ArrowRight size={16} />
              </>
            )}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-center gap-2 text-[11px] text-slate-400">
          <ShieldCheck size={14} className="text-primary shrink-0" />
          <span>Verified server-side • Auto-expires after 3 days</span>
        </div>
      </div>
    </div>
  );
};

export default TokenGate;
