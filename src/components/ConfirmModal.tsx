import { useEffect, useRef } from 'react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Очистити',
  cancelLabel = 'Скасувати',
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const confirmButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;

    confirmButtonRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onCancel]);

  if (!open) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      aria-describedby="confirm-modal-desc"
      onClick={onCancel}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[390px] bg-[#0E1014] border border-[#1E212B] rounded-[10px] p-5 shadow-2xl"
      >
        <h2
          id="confirm-modal-title"
          className="text-[16px] font-semibold text-[#F4F4F5] tracking-tight"
        >
          {title}
        </h2>
        <p
          id="confirm-modal-desc"
          className="mt-2 text-[13px] leading-relaxed text-[#8E95A5]"
        >
          {description}
        </p>

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="h-9 px-3.5 rounded-[8px] bg-[#151820] hover:bg-[#1B1F2A] border border-[#1E212B] text-[13px] font-medium text-[#D4D7DF] hover:text-[#F4F4F5] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#06B6D4]"
          >
            {cancelLabel}
          </button>
          <button
            ref={confirmButtonRef}
            type="button"
            onClick={onConfirm}
            className="h-9 px-4 rounded-[8px] bg-[#06B6D4] hover:bg-[#22D3EE] text-[#050505] text-[13px] font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06B6D4]/70"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
