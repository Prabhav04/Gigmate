import React, { useEffect, useState } from 'react';
import { LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

function formatAccessRemaining(expiresAt) {
  if (!expiresAt) return '';
  const diff = expiresAt - Date.now();
  if (diff <= 0) return 'Expired';
  const totalMinutes = Math.floor(diff / (60 * 1000));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${minutes}m left`;
  return `${Math.max(1, minutes)}m left`;
}

const AccessBadge = ({ compact = false }) => {
  const { expiresAt, signOutUser } = useAuth();
  const [label, setLabel] = useState(() => formatAccessRemaining(expiresAt));

  useEffect(() => {
    if (!expiresAt) return;
    const syncTimer = setTimeout(() => {
      setLabel(formatAccessRemaining(expiresAt));
    }, 0);
    const interval = setInterval(() => {
      setLabel(formatAccessRemaining(expiresAt));
    }, 60000);
    return () => {
      clearTimeout(syncTimer);
      clearInterval(interval);
    };
  }, [expiresAt]);

  if (!expiresAt) return null;

  return (
    <div className="flex items-center gap-1.5">
      {!compact && (
        <span
          className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full bg-primary/10 border border-primary/25 text-primary"
          title={`Device access expires on ${new Date(expiresAt).toLocaleString()}`}
        >
          <ShieldCheck size={12} />
          {label}
        </span>
      )}
      <button
        onClick={signOutUser}
        className="p-1.5 md:p-2 rounded-lg bg-slate-900/70 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/40 text-slate-400 hover:text-rose-300 transition-colors cursor-pointer"
        title={`Lock device (${label})`}
      >
        <LogOut size={15} className="md:w-4 md:h-4" />
      </button>
    </div>
  );
};

export default AccessBadge;
