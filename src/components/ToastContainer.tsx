import { AlertCircle, Check, Info } from 'lucide-react';
import type { ToastMessage } from '../types/calculator';

interface ToastContainerProps {
  toasts: ToastMessage[];
}

export function ToastContainer({ toasts }: ToastContainerProps) {
  if (toasts.length === 0) {
    return null;
  }

  return (
    <div
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-2 pointer-events-none"
    >
      {toasts.map((toast) => {
        const isAccent = toast.tone === 'accent';
        const isError = toast.tone === 'error';
        return (
          <div
            key={toast.id}
            className={`bg-[#0E1014] border rounded-[8px] px-3.5 py-2.5 shadow-xl flex items-center gap-2 text-[13px] text-[#F4F4F5] ${
              isError
                ? 'border-[#F87171]/60'
                : isAccent
                  ? 'border-[#06B6D4]/55'
                  : 'border-[#1E212B]'
            }`}
          >
            {isError ? (
              <AlertCircle className="w-4 h-4 text-[#F87171] shrink-0" />
            ) : isAccent ? (
              <Check className="w-4 h-4 text-[#06B6D4] shrink-0" />
            ) : (
              <Info className="w-4 h-4 text-[#8E95A5] shrink-0" />
            )}
            <span className="whitespace-nowrap">{toast.text}</span>
          </div>
        );
      })}
    </div>
  );
}
