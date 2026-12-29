import { Check, Copy, GripVertical } from 'lucide-react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { CalculatorBlock } from '../types/calculator';
import { formatNumberUa } from '../utils/calcEngine';

interface CollapsedCardProps {
  block: CalculatorBlock;
  isDragging: boolean;
  isDropTarget: boolean;
  onActivate: (blockId: string) => void;
  onToggleInclude: (blockId: string) => void;
  onCopyResult: (blockId: string) => void;
  onPointerDragStart: (blockId: string, event: ReactPointerEvent<HTMLElement>) => void;
}

export function CollapsedCard({
  block,
  isDragging,
  isDropTarget,
  onActivate,
  onToggleInclude,
  onCopyResult,
  onPointerDragStart,
}: CollapsedCardProps) {
  const formattedValue = block.hasError ? 'Помилка' : formatNumberUa(block.result);

  return (
    <div
      data-block-id={block.id}
      role="button"
      tabIndex={0}
      onClick={() => onActivate(block.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onActivate(block.id);
        }
      }}
      aria-label={`Розгорнути блок ${block.title}, результат ${formattedValue}`}
      className={`group relative bg-[#0E1014] hover:bg-[#12151C] border border-[#1E212B] hover:border-[#2C3142] rounded-[10px] p-4 h-[116px] flex flex-col justify-between cursor-pointer transition-all duration-150 select-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#06B6D4] ${
        isDragging ? 'opacity-45' : 'opacity-100'
      }`}
    >
      {/* Crisp cyan drop indicator overlay */}
      {isDropTarget && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 rounded-[10px] border-2 border-[#06B6D4] bg-[#06B6D4]/[0.12]"
        />
      )}

      {/* Top row: drag handle, sum checkbox, title, hover copy button */}
      <div className="flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span
            role="presentation"
            title="Перетягніть для зміни порядку"
            onPointerDown={(e) => {
              if (e.pointerType === 'mouse' && e.button !== 0) return;
              e.stopPropagation();
              e.preventDefault();
              onPointerDragStart(block.id, e);
            }}
            onClick={(e) => e.stopPropagation()}
            className="p-0.5 -ml-0.5 rounded text-[#6B7280] hover:text-[#9CA3AF] cursor-grab active:cursor-grabbing touch-none shrink-0 select-none"
          >
            <GripVertical className="w-4 h-4" aria-hidden="true" />
          </span>

          <button
            type="button"
            role="checkbox"
            aria-checked={block.includedInSum}
            aria-label={
              block.includedInSum
                ? `Виключити «${block.title}» із загальної суми`
                : `Включити «${block.title}» до загальної суми`
            }
            onClick={(e) => {
              e.stopPropagation();
              onToggleInclude(block.id);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.stopPropagation();
              }
            }}
            className={`w-[18px] h-[18px] rounded-[4px] flex items-center justify-center shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#06B6D4] ${
              block.includedInSum
                ? 'bg-[#06B6D4] text-[#050505]'
                : 'bg-[#151820] border border-[#2B3040] hover:border-[#3F4659]'
            }`}
          >
            {block.includedInSum && <Check className="w-3.5 h-3.5 stroke-[3]" />}
          </button>

          <span
            className={`text-[14px] font-medium truncate ${
              block.includedInSum ? 'text-[#F4F4F5]' : 'text-[#6B7280]'
            }`}
          >
            {block.title}
          </span>
        </div>

        {!block.hasError && (
          <button
            type="button"
            aria-label={`Копіювати результат блоку ${block.title}`}
            title="Копіювати результат"
            onClick={(e) => {
              e.stopPropagation();
              onCopyResult(block.id);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.stopPropagation();
              }
            }}
            className="w-7 h-7 -mr-1 rounded-[6px] flex items-center justify-center text-[#6B7280] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-[#06B6D4] hover:bg-[#1B1F2A] transition-all shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#06B6D4]"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Bottom row: history count / excluded pill + right-aligned tabular result */}
      <div className="flex items-end justify-between gap-3">
        <div className="shrink-0">
          {!block.includedInSum ? (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#151820] border border-[#1E212B] text-[11px] text-[#6B7280] whitespace-nowrap">
              не в сумі
            </span>
          ) : block.history.length > 0 ? (
            <span
              title={`Записів в історії: ${block.history.length}`}
              className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#151820] border border-[#1E212B] font-mono tabular-nums text-[11px] text-[#8E95A5]"
            >
              {block.history.length}
            </span>
          ) : null}
        </div>

        <span
          className={`font-mono tabular-nums font-bold text-[24px] leading-none tracking-tight truncate ${
            block.hasError
              ? 'text-[#F87171]'
              : block.includedInSum
                ? 'text-[#F4F4F5]'
                : 'text-[#6B7280]'
          }`}
        >
          {formattedValue}
        </span>
      </div>
    </div>
  );
}
