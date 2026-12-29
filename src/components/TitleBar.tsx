import { useEffect, useState } from 'react';
import type { UpdaterState } from '../types/desktopBridge';
import { APP_VERSION } from '../utils/exportFormatters';

interface TitleBarProps {
  updaterState: UpdaterState;
  onOpenUpdater: () => void;
}

export function TitleBar({ updaterState, onOpenUpdater }: TitleBarProps) {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    const desktop = window.calcGridDesktop;
    if (!desktop) return;

    void desktop.isWindowMaximized().then((maximized) => {
      setIsMaximized(Boolean(maximized));
    });

    return desktop.onWindowMaximizedChanged((maximized) => {
      setIsMaximized(maximized);
    });
  }, []);

  const displayVersion = `${updaterState.currentVersion || APP_VERSION}v`;
  const hasUpdateBadge =
    updaterState.status === 'available' ||
    updaterState.status === 'downloading' ||
    updaterState.status === 'downloaded';

  const updateBadgeLabel =
    updaterState.status === 'downloaded'
      ? `Оновлення готове`
      : updaterState.status === 'downloading'
        ? `Завантаження ${updaterState.progress ?? 0}%`
        : `Доступна v${updaterState.availableVersion ?? ''}`;

  return (
    <header className="h-8 bg-[#090A0D] border-b border-[#1A1D24] flex items-center justify-between pl-3.5 shrink-0 calcgrid-drag-region">
      <div className="flex items-center gap-2.5 min-w-0">
        {/* Minimal cyan 2x2 grid mark */}
        <svg
          width="15"
          height="15"
          viewBox="0 0 16 16"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className="shrink-0"
        >
          <rect x="1" y="1" width="6" height="6" rx="1.4" fill="#06B6D4" />
          <rect x="9" y="1" width="6" height="6" rx="1.4" fill="#06B6D4" fillOpacity="0.82" />
          <rect x="1" y="9" width="6" height="6" rx="1.4" fill="#06B6D4" fillOpacity="0.82" />
          <rect x="9" y="9" width="6" height="6" rx="1.4" fill="#06B6D4" fillOpacity="0.55" />
        </svg>
        <span className="text-[13px] font-semibold tracking-tight text-[#F4F4F5] whitespace-nowrap">
          CalcGrid
        </span>
        <button
          type="button"
          onClick={onOpenUpdater}
          title="Перевірити оновлення програми"
          className="calcgrid-no-drag font-mono text-[11px] text-[#6B7280] hover:text-[#06B6D4] tabular-nums whitespace-nowrap transition-colors cursor-pointer px-1 py-0.5 rounded"
        >
          {displayVersion}
        </button>

        {hasUpdateBadge && (
          <button
            type="button"
            onClick={onOpenUpdater}
            className="calcgrid-no-drag text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#06B6D4]/15 border border-[#06B6D4]/45 text-[#06B6D4] hover:bg-[#06B6D4]/25 transition-colors cursor-pointer whitespace-nowrap"
          >
            {updateBadgeLabel}
          </button>
        )}
      </div>

      {/* Windows desktop window controls */}
      <div className="flex items-stretch h-full calcgrid-no-drag">
        <button
          type="button"
          onClick={() => void window.calcGridDesktop?.minimizeWindow()}
          title="Згорнути"
          aria-label="Згорнути"
          className="w-11 h-full flex items-center justify-center text-[#8E95A5] hover:bg-[#1B1F2A] hover:text-[#F4F4F5] transition-colors cursor-pointer"
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
            <path d="M1 5H9" stroke="currentColor" strokeWidth="1.1" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => void window.calcGridDesktop?.toggleMaximizeWindow()}
          title={isMaximized ? 'Відновити' : 'Розгорнути'}
          aria-label={isMaximized ? 'Відновити' : 'Розгорнути'}
          className="w-11 h-full flex items-center justify-center text-[#8E95A5] hover:bg-[#1B1F2A] hover:text-[#F4F4F5] transition-colors cursor-pointer"
        >
          {isMaximized ? (
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <rect x="1.5" y="3" width="5.5" height="5.5" stroke="currentColor" strokeWidth="1.1" />
              <path d="M3 3V1.5H8.5V7H7" stroke="currentColor" strokeWidth="1.1" />
            </svg>
          ) : (
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <rect x="1.5" y="1.5" width="7" height="7" stroke="currentColor" strokeWidth="1.1" />
            </svg>
          )}
        </button>
        <button
          type="button"
          onClick={() => void window.calcGridDesktop?.closeWindow()}
          title="Закрити"
          aria-label="Закрити"
          className="w-11 h-full flex items-center justify-center text-[#8E95A5] hover:bg-[#C42B1C] hover:text-white transition-colors cursor-pointer"
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
            <path d="M1.5 1.5L8.5 8.5M8.5 1.5L1.5 8.5" stroke="currentColor" strokeWidth="1.1" />
          </svg>
        </button>
      </div>
    </header>
  );
}
