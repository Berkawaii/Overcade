import React, { useEffect, useState } from 'react';
import {
  CheckCircle,
  SignIn,
  SignOut,
  UserCircle,
  UserPlus,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { loginWithEmail, registerWithEmail, type User } from '../lib/firebase';
import { SoundFX } from '../lib/soundEffects';

interface AccountModalProps {
  isOpen: boolean;
  user: User | null;
  onClose: () => void;
  onLogout: () => Promise<void> | void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  isOpen,
  user,
  onClose,
  onLogout,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [callsign, setCallsign] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleClose = () => {
    SoundFX.playModalClose();
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const operatorName =
    user?.displayName ||
    (user?.email ? user.email.split('@')[0].toUpperCase() : 'GUEST PLAYER');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        await loginWithEmail(email.trim(), password);
      } else {
        await registerWithEmail(email.trim(), password, callsign.trim() || 'OPERATOR');
      }
      onClose();
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        setError('Invalid email or passcode. Please verify your credentials.');
      } else if (code === 'auth/email-already-in-use') {
        setError('This email is already registered. Switch to Sign In.');
      } else if (code === 'auth/weak-password') {
        setError('Passcode must be at least 6 characters long.');
      } else {
        setError(err instanceof Error ? err.message : 'Authentication error.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    setLoading(true);
    try {
      await onLogout();
      onClose();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xl p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#11131A]/95 p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-[#FF5500]">
              <UserCircle size={22} weight="duotone" />
            </div>
            <div>
              <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-zinc-400">
                CONSOLE PROFILE
              </span>
              <h2 id="account-modal-title" className="text-lg font-bold tracking-tight text-white">
                {user ? 'Operator Account' : 'Sign In / Cloud Profile'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-400 hover:bg-white/[0.1] hover:text-white transition"
            aria-label="Close account modal"
          >
            <X size={18} weight="bold" />
          </button>
        </div>

        {user ? (
          <div className="mt-5 space-y-5">
            <div className="rounded-xl border border-white/10 bg-[#090A0F] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                  ACTIVE CALLSIGN
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-400">
                  <CheckCircle size={12} weight="fill" />
                  SYNCED
                </span>
              </div>
              <div className="text-xl font-bold text-white">{operatorName}</div>
              {user.email && (
                <div className="font-mono text-xs text-zinc-400">{user.email}</div>
              )}
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-300 hover:bg-red-500/20 transition disabled:opacity-50"
            >
              <SignOut size={18} weight="bold" />
              <span>{loading ? 'Signing Out...' : 'Sign Out to Guest Mode'}</span>
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-2 rounded-xl border border-white/10 bg-[#090A0F] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === 'login'
                    ? 'bg-white text-[#0B0C10] shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === 'register'
                    ? 'bg-white text-[#0B0C10] shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Create Account
              </button>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-xs text-red-300">
                <WarningCircle size={16} weight="fill" className="mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === 'register' && (
                <div>
                  <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                    Callsign
                  </label>
                  <input
                    type="text"
                    value={callsign}
                    onChange={(e) => setCallsign(e.target.value)}
                    placeholder="PLAYER ONE"
                    maxLength={24}
                    className="w-full rounded-xl border border-white/10 bg-[#090A0F] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:border-[#FF5500] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="player@overcade.app"
                  className="w-full rounded-xl border border-white/10 bg-[#090A0F] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:border-[#FF5500] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  Passcode
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="******"
                  className="w-full rounded-xl border border-white/10 bg-[#090A0F] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:border-[#FF5500] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-bold text-[#0B0C10] hover:bg-zinc-100 transition disabled:opacity-50"
              >
                {mode === 'login' ? <SignIn size={18} weight="bold" /> : <UserPlus size={18} weight="bold" />}
                <span>
                  {loading
                    ? 'Connecting...'
                    : mode === 'login'
                    ? 'Sign In to Profile'
                    : 'Create Console Profile'}
                </span>
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
