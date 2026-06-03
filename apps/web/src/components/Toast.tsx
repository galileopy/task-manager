import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

// React port of flash() from public/api.js. A provider holds the current toast;
// useToast() returns a toast(message, kind) function. Like the original, a new
// toast replaces the previous one and auto-dismisses after 2.5s.
export type ToastKind = '' | 'success' | 'error';

type ToastFn = (message: string, kind?: ToastKind) => void;

const ToastContext = createContext<ToastFn | null>(null);

interface ToastState {
  message: string;
  kind: ToastKind;
  key: number;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const show = useCallback<ToastFn>((message, kind = '') => {
    setToast({ message, kind, key: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(timer.current);
  }, [toast]);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast && (
        <div key={toast.key} className={`flash show ${toast.kind}`}>
          {toast.message}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastFn {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within a ToastProvider');
  return ctx;
}

// Shared helper for the common try/catch around a mutation: runs the action,
// flashes a success message, and reports the error message on failure.
export function useAction() {
  const toast = useToast();
  return useCallback(
    async (action: () => Promise<unknown>, ok: string, fail = 'Failed') => {
      try {
        await action();
        if (ok) toast(ok, 'success');
        return true;
      } catch (e) {
        toast(e instanceof Error ? e.message : fail, 'error');
        return false;
      }
    },
    [toast],
  );
}
