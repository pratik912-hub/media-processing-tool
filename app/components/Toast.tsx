'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AlertIcon, CheckCircleIcon, ErrorIcon, InfoIcon, XIcon } from './icons';

type ToastKind = 'success' | 'error' | 'warning' | 'info';

interface ToastItem {
  id: number;
  kind: ToastKind;
  title?: string;
  message: string;
}

type Notify = (message: string, title?: string) => void;

interface ToastApi {
  success: Notify;
  error: Notify;
  warning: Notify;
  info: Notify;
}

const ToastContext = createContext<ToastApi | null>(null);

// Errors and warnings stay longer so there is time to read them
const DURATION: Record<ToastKind, number> = { success: 4500, info: 5000, warning: 7000, error: 9000 };

const STYLE: Record<ToastKind, { Icon: typeof InfoIcon; icon: string; bar: string }> = {
  success: { Icon: CheckCircleIcon, icon: 'text-emerald-600 dark:text-emerald-400', bar: 'bg-emerald-500' },
  error: { Icon: ErrorIcon, icon: 'text-red-600 dark:text-red-400', bar: 'bg-red-500' },
  warning: { Icon: AlertIcon, icon: 'text-amber-600 dark:text-amber-400', bar: 'bg-amber-500' },
  info: { Icon: InfoIcon, icon: 'text-indigo-600 dark:text-indigo-400', bar: 'bg-indigo-500' },
};

function ToastCard({ toast, onClose }: { toast: ToastItem; onClose: () => void }) {
  const [paused, setPaused] = useState(false);
  const remaining = useRef(DURATION[toast.kind]);
  const startedAt = useRef(0);

  // Auto-dismiss, pausing while the pointer is over the toast
  useEffect(() => {
    if (paused) return;
    startedAt.current = Date.now();
    const t = window.setTimeout(onClose, remaining.current);
    return () => {
      window.clearTimeout(t);
      remaining.current -= Date.now() - startedAt.current;
    };
  }, [paused, onClose]);

  const { Icon, icon, bar } = STYLE[toast.kind];
  const urgent = toast.kind === 'error' || toast.kind === 'warning';

  return (
    <div
      role={urgent ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="pointer-events-auto relative flex w-full gap-3 overflow-hidden rounded-xl border border-zinc-200 bg-white p-3.5 pl-4 shadow-lg shadow-zinc-900/5 animate-[toast-in_180ms_ease-out] dark:border-zinc-700 dark:bg-zinc-900 dark:shadow-black/30"
    >
      <span className={`absolute inset-y-0 left-0 w-1 ${bar}`} aria-hidden="true" />
      <Icon size={20} className={`mt-0.5 shrink-0 ${icon}`} />
      <div className="min-w-0 flex-1">
        {toast.title && <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">{toast.title}</p>}
        <p className="whitespace-pre-line break-words text-sm text-zinc-600 dark:text-zinc-300 max-h-40 overflow-y-auto">
          {toast.message}
        </p>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss notification"
        className="-m-1 h-7 w-7 shrink-0 rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
      >
        <XIcon size={18} />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);

  const api = useMemo<ToastApi>(() => {
    const push = (kind: ToastKind): Notify => (message, title) => {
      const id = nextId.current++;
      // Keep at most 4 on screen; the oldest goes first
      setToasts((all) => [...all.slice(-3), { id, kind, title, message }]);
    };
    return { success: push('success'), error: push('error'), warning: push('warning'), info: push('info') };
  }, []);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex flex-col items-center gap-2 p-4 sm:inset-x-auto sm:right-0 sm:items-end sm:w-[400px]"
      >
        {toasts.map((t) => (
          <ToastCard key={t.id} toast={t} onClose={() => dismiss(t.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}
