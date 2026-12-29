import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  CopyPlus,
  CornerDownLeft,
  GripVertical,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { CalculatorBlock } from '../types/calculator';
import { formatExpressionForDisplay, formatNumberUa } from '../utils/calcEngine';

export type KeypadAction =
  | { type: 'CLEAR' }
  | { type: 'PAREN' }
  | { type: 'PERCENT' }
  | { type: 'OPERATOR'; op: '+' | '-' | '*' | '/' }
  | { type: 'DIGIT'; digit: string }
  | { type: 'DECIMAL' }
  | { type: 'TOGGLE_SIGN' }
  | { type: 'EVALUATE' };

interface CalculatorCardProps {
  block: CalculatorBlock;
  isDragging: boolean;
  isDropTarget: boolean;
  onKeyAction: (blockId: string, action: KeypadAction) => void;
  onToggleInclude: (blockId: string) => void;
  onRename: (blockId: string, nextTitle: string) => void;
  onDuplicate: (blockId: string) => void;
  onCopyResult: (blockId: string) => void;
  onDelete: (blockId: string) => void;
  onToggleHistory: (blockId: string) => void;
  onClearHistory: (blockId: string) => void;
  onSelectHistoryEntry: (blockId: string, entryResult: number) => void;
  onPointerDragStart: (blockId: string, event: ReactPointerEvent<HTMLElement>) => void;
}

interface KeypadButtonConfig {
  label: string;
  action: KeypadAction;
  variant: 'utility' | 'digit' | 'operator' | 'equals';
  ariaLabel: string;
}

const KEYPAD_BUTTONS: KeypadButtonConfig[] = [
  // Row 1
  { label: 'C', action: { type: 'CLEAR' }, variant: 'utility', ariaLabel: 'Очистити' },
  { label: '( )', action: { type: 'PAREN' }, variant: 'utility', ariaLabel: 'Дужки' },
  { label: '%', action: { type: 'PERCENT' }, variant: 'utility', ariaLabel: 'Відсоток' },
  { label: '÷', action: { type: 'OPERATOR', op: '/' }, variant: 'operator', ariaLabel: 'Поділити' },
  // Row 2
  { label: '7', action: { type: 'DIGIT', digit: '7' }, variant: 'digit', ariaLabel: '7' },
  { label: '8', action: { type: 'DIGIT', digit: '8' }, variant: 'digit', ariaLabel: '8' },
  { label: '9', action: { type: 'DIGIT', digit: '9' }, variant: 'digit', ariaLabel: '9' },
  { label: '×', action: { type: 'OPERATOR', op: '*' }, variant: 'operator', ariaLabel: 'Помножити' },
  // Row 3
  { label: '4', action: { type: 'DIGIT', digit: '4' }, variant: 'digit', ariaLabel: '4' },
  { label: '5', action: { type: 'DIGIT', digit: '5' }, variant: 'digit', ariaLabel: '5' },
  { label: '6', action: { type: 'DIGIT', digit: '6' }, variant: 'digit', ariaLabel: '6' },
  { label: '−', action: { type: 'OPERATOR', op: '-' }, variant: 'operator', ariaLabel: 'Відняти' },
  // Row 4
  { label: '1', action: { type: 'DIGIT', digit: '1' }, variant: 'digit', ariaLabel: '1' },
  { label: '2', action: { type: 'DIGIT', digit: '2' }, variant: 'digit', ariaLabel: '2' },
  { label: '3', action: { type: 'DIGIT', digit: '3' }, variant: 'digit', ariaLabel: '3' },
  { label: '+', action: { type: 'OPERATOR', op: '+' }, variant: 'operator', ariaLabel: 'Додати' },
  // Row 5
  { label: '±', action: { type: 'TOGGLE_SIGN' }, variant: 'digit', ariaLabel: 'Змінити знак' },
  { label: '0', action: { type: 'DIGIT', digit: '0' }, variant: 'digit', ariaLabel: '0' },
  { label: ',', action: { type: 'DECIMAL' }, variant: 'digit', ariaLabel: 'Десяткова кома' },
  { label: '=', action: { type: 'EVALUATE' }, variant: 'equals', ariaLabel: 'Обчислити' },
];

export function CalculatorCard({
  block,
  isDragging,
  isDropTarget,
  onKeyAction,
  onToggleInclude,
  onRename,
  onDuplicate,
  onCopyResult,
  onDelete,
  onToggleHistory,
  onClearHistory,
  onSelectHistoryEntry,
  onPointerDragStart,
}: CalculatorCardProps) {
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [draftTitle, setDraftTitle] = useState(block.title);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraftTitle(block.title);
  }, [block.title]);

  useEffect(() => {
    if (isEditingTitle && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditingTitle]);

  const commitTitle = () => {
    const trimmed = draftTitle.trim();
    if (trimmed) {
      onRename(block.id, trimmed);
    } else {
      setDraftTitle(block.title);
    }
    setIsEditingTitle(false);
  };

  const cancelTitle = () => {
    setDraftTitle(block.title);
    setIsEditingTitle(false);
  };

  const expressionToDisplay = block.justEvaluated
    ? formatExpressionForDisplay(block.lastExpression)
    : formatExpressionForDisplay(block.expression);

  const mainDisplay = block.hasError ? 'Помилка' : formatNumberUa(block.result);

  const mainDisplaySizeClass =
    mainDisplay.length > 16
      ? 'text-[22px]'
      : mainDisplay.length > 12
        ? 'text-[26px]'
        : 'text-[32px]';

  const reversedHistory = [...block.history].reverse();

  return (
    <section
      data-block-id={block.id}
      aria-label={`Активний калькулятор: ${block.title}`}
      className={`relative bg-[#0E1014] calcgrid-active-card rounded-[10px] p-4 flex flex-col gap-3.5 self-start transition-opacity duration-150 ${
        block.isHistoryExpanded ? 'md:row-span-5' : 'md:row-span-4'
      } ${isDragging ? 'opacity-45' : 'opacity-100'}`}
    >
      {/* Crisp cyan drop indicator overlay */}
      {isDropTarget && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 rounded-[10px] border-2 border-[#06B6D4] bg-[#06B6D4]/[0.12]"
        />
      )}

      {/* Header */}
      <div className="flex items-center justify-between gap-2 min-h-[28px]">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span
            role="presentation"
            title="Перетягніть для зміни порядку"
            onPointerDown={(e) => {
              if (isEditingTitle) return;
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
            onClick={() => onToggleInclude(block.id)}
            onMouseDown={(e) => e.preventDefault()}
            className={`w-[18px] h-[18px] rounded-[4px] flex items-center justify-center shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#06B6D4] ${
              block.includedInSum
                ? 'bg-[#06B6D4] text-[#050505]'
                : 'bg-[#151820] border border-[#2B3040] hover:border-[#3F4659]'
            }`}
          >
            {block.includedInSum && <Check className="w-3.5 h-3.5 stroke-[3]" />}
          </button>

          {isEditingTitle ? (
            <input
              ref={inputRef}
              type="text"
              value={draftTitle}
              maxLength={48}
              onChange={(e) => setDraftTitle(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitTitle();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  cancelTitle();
                }
              }}
              aria-label="Назва блоку"
              className="w-full min-w-0 bg-[#050505] border border-[#06B6D4]/60 rounded-[6px] px-2 py-0.5 text-[14px] font-medium text-[#F4F4F5] outline-none"
            />
          ) : (
            <button
              type="button"
              onClick={() => setIsEditingTitle(true)}
              title="Натисніть, щоб перейменувати блок"
              className={`text-[14px] font-medium truncate text-left transition-colors cursor-text hover:text-white focus-visible:outline-none focus-visible:underline ${
                block.includedInSum ? 'text-[#F4F4F5]' : 'text-[#8E95A5]'
              }`}
            >
              {block.title}
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onDuplicate(block.id)}
            onMouseDown={(e) => e.preventDefault()}
            aria-label={`Дублювати блок ${block.title}`}
            title="Дублювати блок (Alt+D)"
            className="w-7 h-7 rounded-[6px] flex items-center justify-center text-[#6B7280] hover:text-[#F4F4F5] hover:bg-[#1B1F2A] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#06B6D4]"
          >
            <CopyPlus className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onDelete(block.id)}
            onMouseDown={(e) => e.preventDefault()}
            aria-label={`Видалити блок ${block.title}`}
            title="Видалити блок"
            className="w-7 h-7 rounded-[6px] flex items-center justify-center text-[#6B7280] hover:text-[#F4F4F5] hover:bg-[#1B1F2A] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#06B6D4]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Inset Display */}
      <div className="group bg-[#050505] border border-[#181B23] rounded-[8px] px-4 py-3 min-h-[92px] flex flex-col justify-between items-end overflow-hidden">
        <div
          className="w-full text-right font-mono tabular-nums text-[13px] text-[#8E95A5] min-h-[20px] truncate"
          title={expressionToDisplay || undefined}
        >
          {expressionToDisplay || '\u00A0'}
        </div>

        <div className="w-full flex items-end justify-between gap-2 min-w-0">
          {!block.hasError ? (
            <button
              type="button"
              onClick={() => onCopyResult(block.id)}
              onMouseDown={(e) => e.preventDefault()}
              aria-label={`Копіювати результат блоку ${block.title}`}
              title="Копіювати результат"
              className="w-7 h-7 mb-0.5 rounded-[6px] flex items-center justify-center text-[#6B7280] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-[#06B6D4] hover:bg-[#151820] transition-all shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#06B6D4]"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
          ) : (
            <span className="w-7 shrink-0" aria-hidden="true" />
          )}

          <button
            type="button"
            disabled={block.hasError}
            onClick={() => !block.hasError && onCopyResult(block.id)}
            onMouseDown={(e) => e.preventDefault()}
            title={block.hasError ? undefined : 'Натисніть, щоб скопіювати результат'}
            className={`min-w-0 flex-1 text-right font-mono tabular-nums font-bold leading-tight tracking-tight truncate transition-colors focus-visible:outline-none focus-visible:text-[#06B6D4] ${mainDisplaySizeClass} ${
              block.hasError
                ? 'text-[#F87171] cursor-default'
                : 'text-[#F4F4F5] hover:text-[#06B6D4] cursor-pointer'
            }`}
          >
            {mainDisplay}
          </button>
        </div>
      </div>

      {/* 4x5 Basic Keypad */}
      <div className="grid grid-cols-4 gap-2">
        {KEYPAD_BUTTONS.map((btn) => {
          const isEquals = btn.variant === 'equals';
          const isOperator = btn.variant === 'operator';
          const isUtility = btn.variant === 'utility';

          const styleClass = isEquals
            ? 'bg-[#06B6D4] hover:bg-[#22D3EE] border border-[#06B6D4] text-[#050505] font-bold text-[19px]'
            : isOperator
              ? 'bg-[#151820] hover:bg-[#1B1F2A] border border-[#1E212B] text-[#E4E7EE] hover:text-[#06B6D4] text-[18px]'
              : isUtility
                ? 'bg-[#151820] hover:bg-[#1B1F2A] border border-[#1E212B] text-[#D1D5DB] hover:text-[#F4F4F5] text-[15px]'
                : 'bg-[#151820] hover:bg-[#1B1F2A] border border-[#1E212B] text-[#F4F4F5] text-[16px]';

          return (
            <button
              key={btn.label}
              type="button"
              aria-label={btn.ariaLabel}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onKeyAction(block.id, btn.action)}
              className={`h-[44px] rounded-[8px] font-mono tabular-nums font-medium flex items-center justify-center select-none transition-all duration-100 active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#06B6D4] ${styleClass}`}
            >
              {btn.label}
            </button>
          );
        })}
      </div>

      {/* Collapsible Per-Block Calculation History */}
      <div className="border-t border-[#181B23] pt-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-expanded={block.isHistoryExpanded}
            onClick={() => onToggleHistory(block.id)}
            onMouseDown={(e) => e.preventDefault()}
            title="Розгорнути або згорнути історію (Alt+H)"
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#8E95A5] hover:text-[#F4F4F5] transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#06B6D4]"
          >
            {block.isHistoryExpanded ? (
              <ChevronDown className="w-3.5 h-3.5 text-[#8E95A5]" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-[#6B7280]" />
            )}
            <span className="tabular-nums">Історія ({block.history.length})</span>
          </button>

          {block.history.length > 0 && (
            <button
              type="button"
              onClick={() => onClearHistory(block.id)}
              onMouseDown={(e) => e.preventDefault()}
              className="text-[11px] font-medium text-[#6B7280] hover:text-[#F4F4F5] transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-[#06B6D4]"
            >
              Очистити
            </button>
          )}
        </div>

        {block.isHistoryExpanded && (
          <div className="mt-2">
            {reversedHistory.length === 0 ? (
              <p className="text-[12px] text-[#6B7280] py-1">Історія порожня</p>
            ) : (
              <div className="max-h-40 overflow-y-auto calcgrid-thin-scroll flex flex-col gap-0.5 pr-1">
                {reversedHistory.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onSelectHistoryEntry(block.id, entry.result)}
                    title={`Вставити значення ${entry.formattedResult}`}
                    className="group/hist w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-[6px] text-left font-mono tabular-nums text-[12px] text-[#8E95A5] hover:text-[#F4F4F5] hover:bg-[#151820] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#06B6D4]"
                  >
                    <span className="truncate">
                      {entry.expression} ={' '}
                      <span className="text-[#D4D7DF] group-hover/hist:text-[#06B6D4] transition-colors">
                        {entry.formattedResult}
                      </span>
                    </span>
                    <CornerDownLeft
                      className="w-3.5 h-3.5 text-[#06B6D4] opacity-0 group-hover/hist:opacity-100 group-focus-visible/hist:opacity-100 shrink-0 transition-opacity"
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
