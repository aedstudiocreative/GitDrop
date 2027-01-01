import React, { useEffect, useState } from 'react';
import { Loader2, Lock, ShieldAlert } from 'lucide-react';
import { verifyPin } from '../lib/security';

interface LockScreenProps {
  pinHash: string;
  pinSalt: string;
  onUnlock: () => void;
  onForgotResetToken?: () => void;
}

const MAX_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 30;

export const LockScreen: React.FC<LockScreenProps> = ({
  pinHash,
  pinSalt,
  onUnlock,
  onForgotResetToken,
}) => {
  const [pin, setPin] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldown]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cooldown > 0 || !pin.trim() || checking) return;
    setChecking(true);
    setError(null);
    try {
      const ok = await verifyPin(pin, pinHash, pinSalt);
      if (ok) {
        setPin('');
        setAttempts(0);
        onUnlock();
      } else {
        const nextAttempts = attempts + 1;
        setPin('');
        if (nextAttempts >= MAX_ATTEMPTS) {
          setAttempts(0);
          setCooldown(LOCKOUT_SECONDS);
          setError(`Terlalu banyak percobaan salah. Tunggu ${LOCKOUT_SECONDS} detik.`);
        } else {
          setAttempts(nextAttempts);
          setError(`PIN tidak cocok. Sisa percobaan: ${MAX_ATTEMPTS - nextAttempts}.`);
        }
      }
    } catch {
      setError('Gagal memverifikasi PIN.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/95 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lock-screen-title"
    >
      <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-[#111827] p-6 shadow-2xl">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-blue-500/30 bg-blue-950/50 text-blue-400">
            <Lock className="h-5 w-5" />
          </div>
          <h2 id="lock-screen-title" className="mt-4 font-display text-lg font-semibold text-slate-100">
            GitDrop Terkunci
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Masukkan PIN keamanan lokal Anda untuk melanjutkan akses ke workspace dan repositori.
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
          <input
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={8}
            autoFocus
            autoComplete="off"
            spellCheck={false}
            value={pin}
            disabled={cooldown > 0 || checking}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
            placeholder="••••••"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-center font-mono text-xl tracking-[0.4em] text-slate-100 placeholder:tracking-[0.2em] placeholder:text-slate-600 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:opacity-50"
          />

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-900/50 bg-red-950/30 px-3 py-2 text-xs text-red-300">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                {error}
                {cooldown > 0 ? ` (${cooldown} dtk)` : ''}
              </span>
            </div>
          )}

          <button
            type="submit"
            disabled={cooldown > 0 || checking || pin.length < 4}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {checking ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Memverifikasi...
              </>
            ) : cooldown > 0 ? (
              `Tunggu ${cooldown} dtk`
            ) : (
              'Buka Kunci'
            )}
          </button>
        </form>

        {onForgotResetToken && (
          <div className="mt-5 border-t border-slate-800 pt-4 text-center">
            <button
              type="button"
              onClick={onForgotResetToken}
              className="text-xs text-slate-400 underline-offset-2 hover:text-slate-200 hover:underline"
            >
              Lupa PIN? Hapus token &amp; buka akses
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
