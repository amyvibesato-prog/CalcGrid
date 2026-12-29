import {
  CheckSquare,
  ChevronDown,
  ClipboardCopy,
  Copy,
  ExternalLink,
  FileJson,
  FileText,
  FolderOpen,
  Plus,
  Square,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatNumberUa } from '../utils/calcEngine';

interface TopBarProps {
  totalSum: number;
  includedCount: number;
  totalCount: number;
  allSelected: boolean;
  onAddBlock: () => void;
  onOpenJson: () => void;
  onExportJson: () => void;
  onExportMarkdown: () => void;
  onCopyMarkdown: () => void;
  onClearRequest: () => void;
  onToggleSelectAll: () => void;
  onCopyTotal: () => void;
}

export function TopBar({
  totalSum,
  includedCount,
  totalCount,
  allSelected,
  onAddBlock,
  onOpenJson,
  onExportJson,
  onExportMarkdown,
  onCopyMarkdown,
  onClearRequest,
  onToggleSelectAll,
  onCopyTotal,
}: TopBarProps) {
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isExportMenuOpen) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setIsExportMenuOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setIsExportMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isExportMenuOpen]);

  return (
    <div className="bg-[#0E1014] border-b border-[#1E212B] px-5 py-3 shrink-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left action controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onAddBlock}
            title="Додати новий блок (Alt+N)"
            className="h-9 px-3.5 rounded-[8px] bg-[#151820] hover:bg-[#1B1F2A] border border-[#06B6D4]/40 hover:border-[#06B6D4]/70 text-[#F4F4F5] text-[13px] font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#06B6D4]"
          >
            <Plus className="w-4 h-4 text-[#06B6D4] shrink-0" />
            <span>Додати блок</span>
          </button>

          <button
            type="button"
            onClick={onOpenJson}
            title="Відкрити збережену сесію (Ctrl+O)"
            className="h-9 px-3 rounded-[8px] bg-transparent hover:bg-[#151820] border border-transparent hover:border-[#1E212B] text-[#D4D7DF] hover:text-[#F4F4F5] text-[13px] font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#06B6D4]"
          >
            <FolderOpen className="w-4 h-4 text-[#8E95A5] shrink-0" />
            <span>Відкрити .json</span>
          </button>

          {/* Custom Export Dropdown Popover */}
          <div ref={exportMenuRef} className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={isExportMenuOpen}
              onClick={() => setIsExportMenuOpen((open) => !open)}
              title="Експорт сесії або звіту (Ctrl+S для .json)"
              className={`h-9 px-3 rounded-[8px] border text-[13px] font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#06B6D4] ${
                isExportMenuOpen
                  ? 'bg-[#151820] border-[#06B6D4]/45 text-[#F4F4F5]'
                  : 'bg-transparent hover:bg-[#151820] border-transparent hover:border-[#1E212B] text-[#D4D7DF] hover:text-[#F4F4F5]'
              }`}
            >
              <ExternalLink className="w-4 h-4 text-[#8E95A5] shrink-0" />
              <span>Експорт (.json / .md)</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-[#6B7280] transition-transform duration-150 ${
                  isExportMenuOpen ? 'rotate-180 text-[#06B6D4]' : ''
                }`}
              />
            </button>

            {isExportMenuOpen && (
              <div
                role="menu"
                aria-label="Параметри експорту"
                className="absolute left-0 top-[calc(100%+6px)] z-40 w-[296px] bg-[#0E1014] border border-[#1E212B] rounded-[10px] p-1.5 shadow-2xl flex flex-col gap-0.5"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsExportMenuOpen(false);
                    onExportJson();
                  }}
                  className="w-full px-2.5 py-2 rounded-[7px] hover:bg-[#151820] text-left flex items-start gap-2.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-[#151820]"
                >
                  <FileJson className="w-4 h-4 text-[#06B6D4] mt-0.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-medium text-[#F4F4F5]">
                        Зберегти сесію (.json)
                      </span>
                      <span className="font-mono text-[10px] text-[#6B7280] shrink-0">
                        Ctrl+S
                      </span>
                    </div>
                    <p className="text-[11px] text-[#8E95A5] mt-0.5">
                      Повний файл для повторного відкриття
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsExportMenuOpen(false);
                    onExportMarkdown();
                  }}
                  className="w-full px-2.5 py-2 rounded-[7px] hover:bg-[#151820] text-left flex items-start gap-2.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-[#151820]"
                >
                  <FileText className="w-4 h-4 text-[#8E95A5] mt-0.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-medium text-[#F4F4F5]">
                      Зберегти звіт (.md)
                    </div>
                    <p className="text-[11px] text-[#8E95A5] mt-0.5">
                      Читабельний звіт для нотаток / Obsidian
                    </p>
                  </div>
                </button>

                <div className="my-1 border-t border-[#181B23]" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsExportMenuOpen(false);
                    onCopyMarkdown();
                  }}
                  className="w-full px-2.5 py-2 rounded-[7px] hover:bg-[#151820] text-left flex items-start gap-2.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-[#151820]"
                >
                  <ClipboardCopy className="w-4 h-4 text-[#8E95A5] mt-0.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-medium text-[#F4F4F5]">
                      Копіювати звіт (Markdown)
                    </div>
                    <p className="text-[11px] text-[#8E95A5] mt-0.5">
                      Скопіювати форматований текст у буфер
                    </p>
                  </div>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClearRequest}
            className="h-9 px-3 rounded-[8px] bg-transparent hover:bg-[#151820] border border-transparent hover:border-[#1E212B] text-[#D4D7DF] hover:text-[#F4F4F5] text-[13px] font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#06B6D4]"
          >
            <Trash2 className="w-4 h-4 text-[#8E95A5] shrink-0" />
            <span>Очистити</span>
          </button>
        </div>

        {/* Right Always-Visible Live Total Sum Widget */}
        <div className="relative overflow-hidden bg-[#050505] border border-[#1E212B] rounded-[10px] pl-4 pr-2.5 py-2 flex flex-wrap items-center gap-3 shrink-0">
          <span
            aria-hidden="true"
            className="absolute left-0 top-0 bottom-0 w-[3px] bg-[#06B6D4]"
          />

          <div className="flex items-center gap-2.5">
            <span className="text-[13px] text-[#8E95A5] whitespace-nowrap">Загальна сума</span>
            <span className="px-2 py-0.5 rounded-full bg-[#0E1014] border border-[#1E212B] font-mono tabular-nums text-[11px] font-medium text-[#06B6D4] whitespace-nowrap">
              {includedCount} з {totalCount}
            </span>
          </div>

          <span
            className="font-mono tabular-nums font-bold text-[22px] leading-none tracking-tight text-[#06B6D4] whitespace-nowrap px-1"
            aria-live="polite"
          >
            {formatNumberUa(totalSum)}
          </span>

          <div className="flex items-center gap-1 pl-2 border-l border-[#181B23]">
            <button
              type="button"
              onClick={onToggleSelectAll}
              disabled={totalCount === 0}
              aria-pressed={allSelected && totalCount > 0}
              title={
                allSelected && totalCount > 0
                  ? 'Зняти вибір з усіх блоків'
                  : 'Включити всі блоки до суми'
              }
              className="h-8 px-2.5 rounded-[7px] hover:bg-[#151820] text-[13px] font-medium text-[#D4D7DF] hover:text-[#F4F4F5] disabled:opacity-40 disabled:pointer-events-none inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#06B6D4]"
            >
              {allSelected && totalCount > 0 ? (
                <CheckSquare className="w-4 h-4 text-[#06B6D4] shrink-0" />
              ) : (
                <Square className="w-4 h-4 text-[#8E95A5] shrink-0" />
              )}
              <span>Вибрати всі</span>
            </button>

            <button
              type="button"
              onClick={onCopyTotal}
              title="Копіювати загальну суму (Ctrl+Shift+C)"
              className="h-8 px-2.5 rounded-[7px] hover:bg-[#151820] text-[13px] font-medium text-[#D4D7DF] hover:text-[#F4F4F5] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#06B6D4]"
            >
              <Copy className="w-3.5 h-3.5 text-[#8E95A5] shrink-0" />
              <span>Копіювати</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
