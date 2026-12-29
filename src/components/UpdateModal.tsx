import { Download, RefreshCw, RotateCcw, X } from 'lucide-react';
import { useEffect } from 'react';
import type { UpdaterState } from '../types/desktopBridge';

interface UpdateModalProps {
  open: boolean;
  state: UpdaterState;
  onClose: () => void;
  onCheck: () => void;
  onDownload: () => void;
  onInstall: () => void;
  onSkipVersion: (version: string) => void;
}

export function UpdateModal({
  open,
  state,
  onClose,
  onCheck,
  onDownload,
  onInstall,
  onSkipVersion,
}: UpdateModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const progress = Math.max(0, Math.min(100, state.progress ?? 0));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="update-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[420px] rounded-[10px] bg-[#0E1014] border border-[#1E212B] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#181B23]">
          <div className="flex items-center gap-2">
            <h2 id="update-modal-title" className="text-[14px] font-semibold text-[#F4F4F5]">
              Оновлення програми
            </h2>
            <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[#151820] border border-[#1E212B] text-[#8E95A5]">
              v{state.currentVersion}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити"
            className="text-[#6B7280] hover:text-[#F4F4F5] p-1 rounded hover:bg-[#151820] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-[13px] text-[#8E95A5]">
          {state.status === 'unsupported' && (
            <p>
              Автооновлення працює лише у встановленій Windows-версії CalcGrid (NSIS Setup).
            </p>
          )}

          {state.status === 'idle' && (
            <p>Перевір наявність нових релізів CalcGrid на GitHub Releases.</p>
          )}

          {state.status === 'checking' && (
            <div className="flex items-center gap-2 text-[#F4F4F5]">
              <RefreshCw className="w-4 h-4 text-[#06B6D4] animate-spin" />
              <span>Перевірка оновлень…</span>
            </div>
          )}

          {state.status === 'not-available' && (
            <p className="text-[#F4F4F5]">У вас встановлена найновіша версія CalcGrid.</p>
          )}

          {state.status === 'available' && (
            <p className="text-[#F4F4F5]">
              Доступна нова версія{' '}
              <span className="font-mono text-[#06B6D4]">v{state.availableVersion}</span>. Оновлення
              необов’язкове — ви можете завантажити його зараз або пізніше.
            </p>
          )}

          {state.status === 'downloading' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[#F4F4F5]">
                <span>Завантаження v{state.availableVersion}…</span>
                <span className="font-mono tabular-nums text-[#06B6D4]">{progress}%</span>
              </div>
              <div className="h-2 rounded-full bg-[#050505] border border-[#1E212B] overflow-hidden">
                <div
                  className="h-full bg-[#06B6D4] transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {state.status === 'downloaded' && (
            <p className="text-[#F4F4F5]">
              Версію <span className="font-mono text-[#06B6D4]">v{state.availableVersion}</span>{' '}
              завантажено. Перезапустіть програму, щоб встановити оновлення.
            </p>
          )}

          {state.status === 'error' && (
            <div className="rounded-[7px] bg-red-500/10 border border-red-500/30 px-3 py-2 text-red-300 text-[12px] break-words">
              {state.error || 'Не вдалося перевірити оновлення.'}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-[#181B23] bg-[#0B0D11]">
          {state.status === 'available' && state.availableVersion && (
            <>
              <button
                type="button"
                onClick={() => onSkipVersion(state.availableVersion!)}
                className="px-3 py-1.5 rounded-[7px] text-[12px] text-[#8E95A5] hover:text-[#F4F4F5] hover:bg-[#151820] transition-colors cursor-pointer"
              >
                Пропустити версію
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-[7px] text-[12px] bg-[#151820] border border-[#1E212B] text-[#F4F4F5] hover:bg-[#1B1F2A] transition-colors cursor-pointer"
              >
                Пізніше
              </button>
              <button
                type="button"
                onClick={onDownload}
                className="px-3 py-1.5 rounded-[7px] text-[12px] font-medium bg-[#06B6D4] text-[#050505] hover:bg-[#22D3EE] transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Завантажити
              </button>
            </>
          )}

          {state.status === 'downloaded' && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-[7px] text-[12px] bg-[#151820] border border-[#1E212B] text-[#F4F4F5] hover:bg-[#1B1F2A] transition-colors cursor-pointer"
              >
                Пізніше
              </button>
              <button
                type="button"
                onClick={onInstall}
                className="px-3 py-1.5 rounded-[7px] text-[12px] font-medium bg-[#06B6D4] text-[#050505] hover:bg-[#22D3EE] transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Перезапустити та встановити
              </button>
            </>
          )}

          {state.status !== 'available' && state.status !== 'downloaded' && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-[7px] text-[12px] bg-[#151820] border border-[#1E212B] text-[#F4F4F5] hover:bg-[#1B1F2A] transition-colors cursor-pointer"
              >
                Закрити
              </button>
              {state.status !== 'unsupported' && state.status !== 'downloading' && (
                <button
                  type="button"
                  disabled={state.status === 'checking'}
                  onClick={onCheck}
                  className="px-3 py-1.5 rounded-[7px] text-[12px] font-medium bg-[#06B6D4]/15 border border-[#06B6D4]/45 text-[#06B6D4] hover:bg-[#06B6D4]/25 disabled:opacity-50 transition-colors cursor-pointer inline-flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${state.status === 'checking' ? 'animate-spin' : ''}`} />
                  Перевірити оновлення
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
