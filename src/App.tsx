import { GripVertical, Plus } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { CalculatorCard, type KeypadAction } from './components/CalculatorCard';
import { CollapsedCard } from './components/CollapsedCard';
import { ConfirmModal } from './components/ConfirmModal';
import { TitleBar } from './components/TitleBar';
import { ToastContainer } from './components/ToastContainer';
import { TopBar } from './components/TopBar';
import { UpdateModal } from './components/UpdateModal';
import { defaultStorageAdapter, parseAndValidateSessionText } from './storage/StorageAdapter';
import type { CalcGridSession, CalculatorBlock, ToastMessage } from './types/calculator';
import type { UpdaterState } from './types/desktopBridge';
import {
  appendCloseParen,
  appendDecimal,
  appendDigit,
  appendOpenParen,
  appendOperator,
  appendPercent,
  applyHistoryValue,
  evaluateExpression,
  evaluateLivePreview,
  formatExpressionForDisplay,
  formatNumberUa,
  formatRawNumber,
  hasCalculationOperation,
  insertSmartParenthesis,
  normalizeFloat,
  sanitizeExpressionForEvaluate,
  sanitizePastedExpression,
  toggleSign,
} from './utils/calcEngine';
import { APP_VERSION, createCalcGridSession, formatSessionMarkdown } from './utils/exportFormatters';

type BlockInputAction =
  | KeypadAction
  | { type: 'BACKSPACE' }
  | { type: 'OPEN_PAREN' }
  | { type: 'CLOSE_PAREN' }
  | { type: 'PASTE_EXPRESSION'; pasted: string };

interface PointerDragPreview {
  blockId: string;
  title: string;
  x: number;
  y: number;
}

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `blk_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function pluralizeBlocksUk(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) {
    return `${count} блок`;
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${count} блоки`;
  }
  return `${count} блоків`;
}

function createFreshBlock(indexNumber: number, order = 0): CalculatorBlock {
  return {
    id: createId(),
    title: `Калькулятор ${indexNumber}`,
    expression: '',
    lastExpression: '',
    result: 0,
    hasError: false,
    justEvaluated: false,
    includedInSum: true,
    isHistoryExpanded: false,
    order,
    history: [],
  };
}

function computeNextBlockNumber(list: CalculatorBlock[]): number {
  let maxNum = list.length;
  for (const block of list) {
    const match = block.title.trim().match(/^Калькулятор\s+(\d+)$/i);
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return maxNum + 1;
}

function reindexBlockOrders(list: CalculatorBlock[]): CalculatorBlock[] {
  return list.map((block, index) =>
    block.order === index ? block : { ...block, order: index }
  );
}

function withLivePreview(block: CalculatorBlock, nextExpression: string): CalculatorBlock {
  const preview = evaluateLivePreview(nextExpression);

  if (preview.kind === 'valid') {
    return {
      ...block,
      expression: nextExpression,
      lastExpression: '',
      result: preview.value,
      hasError: false,
      justEvaluated: false,
    };
  }

  // Incomplete mid-typing state (e.g. "420 * " or "100 / 0" while typing "100 / 0,5"):
  // keep current valid result without flashing error or wiping input
  return {
    ...block,
    expression: nextExpression,
    lastExpression: '',
    hasError: false,
    justEvaluated: false,
  };
}

function applyBlockAction(block: CalculatorBlock, action: BlockInputAction): CalculatorBlock {
  switch (action.type) {
    case 'CLEAR':
      return {
        ...block,
        expression: '',
        lastExpression: '',
        result: 0,
        hasError: false,
        justEvaluated: false,
      };

    case 'BACKSPACE': {
      const sourceExpr = block.hasError
        ? block.lastExpression || block.expression
        : block.justEvaluated
          ? formatRawNumber(block.result)
          : block.expression;
      const nextExpr = sourceExpr.slice(0, -1);
      if (!nextExpr) {
        return {
          ...block,
          expression: '',
          lastExpression: '',
          result: 0,
          hasError: false,
          justEvaluated: false,
        };
      }
      return withLivePreview(block, nextExpr);
    }

    case 'DIGIT': {
      const baseExpr = block.hasError || block.justEvaluated ? '' : block.expression;
      const nextExpr = appendDigit(baseExpr, action.digit);
      return withLivePreview(block, nextExpr);
    }

    case 'DECIMAL': {
      const baseExpr = block.hasError || block.justEvaluated ? '' : block.expression;
      const nextExpr = appendDecimal(baseExpr);
      return withLivePreview(block, nextExpr);
    }

    case 'OPERATOR': {
      const baseExpr = block.hasError
        ? ''
        : block.justEvaluated
          ? formatRawNumber(block.result)
          : block.expression;
      const nextExpr = appendOperator(baseExpr, action.op);
      return withLivePreview(block, nextExpr);
    }

    case 'PERCENT': {
      if (block.hasError) {
        return block;
      }
      const baseExpr = block.justEvaluated ? formatRawNumber(block.result) : block.expression;
      const nextExpr = appendPercent(baseExpr);
      if (nextExpr === baseExpr) {
        return block;
      }
      return withLivePreview(block, nextExpr);
    }

    case 'PAREN': {
      const baseExpr = block.hasError || block.justEvaluated ? '' : block.expression;
      const nextExpr = insertSmartParenthesis(baseExpr);
      return withLivePreview(block, nextExpr);
    }

    case 'OPEN_PAREN': {
      const baseExpr = block.hasError || block.justEvaluated ? '' : block.expression;
      const nextExpr = appendOpenParen(baseExpr);
      return withLivePreview(block, nextExpr);
    }

    case 'CLOSE_PAREN': {
      if (block.hasError || block.justEvaluated) {
        return block;
      }
      const nextExpr = appendCloseParen(block.expression);
      return withLivePreview(block, nextExpr);
    }

    case 'TOGGLE_SIGN': {
      if (block.hasError) {
        return withLivePreview(block, '-');
      }
      if (block.justEvaluated) {
        const negated = normalizeFloat(-block.result);
        const raw = formatRawNumber(negated);
        return {
          ...block,
          expression: raw,
          lastExpression: '',
          result: negated,
          hasError: false,
          justEvaluated: false,
        };
      }
      const nextExpr = toggleSign(block.expression);
      return withLivePreview(block, nextExpr);
    }

    case 'PASTE_EXPRESSION': {
      const pasted = action.pasted;
      if (!pasted) {
        return block;
      }

      if (!block.hasError && !block.justEvaluated && block.expression.trim()) {
        const trimmedEnd = block.expression.trimEnd();
        const lastChar = trimmedEnd[trimmedEnd.length - 1];
        if (lastChar === '+' || lastChar === '-' || lastChar === '*' || lastChar === '/' || lastChar === '(') {
          const needsParens = pasted.startsWith('-') && lastChar !== '(' && lastChar !== '*' && lastChar !== '/';
          const nextExpr = needsParens ? `${trimmedEnd}(${pasted})` : `${trimmedEnd}${pasted}`;
          return withLivePreview(block, nextExpr);
        }
      }

      return withLivePreview(block, pasted);
    }

    case 'EVALUATE': {
      const rawTrimmed = block.expression.trim();
      if (!rawTrimmed) {
        return block;
      }

      const sanitized = sanitizeExpressionForEvaluate(rawTrimmed);
      if (!sanitized) {
        return {
          ...block,
          expression: '',
          lastExpression: '',
          result: 0,
          hasError: false,
          justEvaluated: false,
        };
      }

      const evalResult = evaluateExpression(sanitized);
      if (!evalResult.ok) {
        return {
          ...block,
          lastExpression: sanitized,
          result: 0,
          hasError: true,
          justEvaluated: true,
        };
      }

      const shouldRecordHistory = !block.justEvaluated && hasCalculationOperation(sanitized);
      const nextHistory = shouldRecordHistory
        ? [
            ...block.history,
            {
              id: createId(),
              expression: formatExpressionForDisplay(sanitized),
              result: evalResult.value,
              formattedResult: formatNumberUa(evalResult.value),
              timestamp: new Date().toISOString(),
            },
          ]
        : block.history;

      return {
        ...block,
        lastExpression: sanitized,
        expression: formatRawNumber(evalResult.value),
        result: evalResult.value,
        hasError: false,
        justEvaluated: true,
        history: nextHistory,
      };
    }
  }
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below when Clipboard API is unavailable in sandboxed context
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function findBlockIdAtPoint(clientX: number, clientY: number): string | null {
  const elements = document.elementsFromPoint(clientX, clientY);
  for (const el of elements) {
    if (el instanceof HTMLElement) {
      const card = el.closest<HTMLElement>('[data-block-id]');
      if (card?.dataset.blockId) {
        return card.dataset.blockId;
      }
    }
  }
  return null;
}

export default function App() {
  // Always clean start on launch: 1 active empty block, no localStorage/IndexedDB persistence
  const [initialBlock] = useState<CalculatorBlock>(() => createFreshBlock(1, 0));
  const [blocks, setBlocks] = useState<CalculatorBlock[]>([initialBlock]);
  const [activeBlockId, setActiveBlockId] = useState<string | null>(initialBlock.id);
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);
  const [pendingImportSession, setPendingImportSession] = useState<CalcGridSession | null>(null);
  const [updaterState, setUpdaterState] = useState<UpdaterState>(() => ({
    status: window.calcGridDesktop?.isElectron ? 'idle' : 'unsupported',
    currentVersion: window.calcGridDesktop?.version || APP_VERSION,
  }));
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [draggingBlockId, setDraggingBlockId] = useState<string | null>(null);
  const [dragOverBlockId, setDragOverBlockId] = useState<string | null>(null);
  const [dragPreview, setDragPreview] = useState<PointerDragPreview | null>(null);

  const nextBlockCounterRef = useRef(2);
  const toastTimersRef = useRef<Map<string, number>>(new Map());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const suppressCardClickRef = useRef(false);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  const isAnyModalOpen = isClearModalOpen || isUpdateModalOpen || pendingImportSession !== null;

  useEffect(() => {
    const desktop = window.calcGridDesktop;
    if (!desktop) return;

    const handleState = (nextState: UpdaterState) => {
      setUpdaterState(nextState);
      if (nextState.status === 'available' && nextState.availableVersion) {
        try {
          const skipped = window.localStorage.getItem('calcgrid_skipped_update');
          if (skipped !== nextState.availableVersion) {
            setIsUpdateModalOpen(true);
          }
        } catch {
          setIsUpdateModalOpen(true);
        }
      }
    };

    void desktop.getUpdaterState().then(handleState);
    return desktop.onUpdaterStateChanged(handleState);
  }, []);

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
      dragCleanupRef.current?.();
    };
  }, []);

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'default') => {
    const id = createId();
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);

    const timerId = window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
      toastTimersRef.current.delete(id);
    }, 2600);

    toastTimersRef.current.set(id, timerId);
  }, []);

  const { totalSum, includedCount, allSelected } = useMemo(() => {
    let sum = 0;
    let included = 0;

    for (const block of blocks) {
      if (block.includedInSum) {
        included += 1;
        if (!block.hasError && Number.isFinite(block.result)) {
          sum += block.result;
        }
      }
    }

    return {
      totalSum: normalizeFloat(sum),
      includedCount: included,
      allSelected: blocks.length > 0 && included === blocks.length,
    };
  }, [blocks]);

  const hasWorkspaceData = useMemo(() => {
    if (blocks.length > 1) return true;
    return blocks.some(
      (b) => b.result !== 0 || b.expression.trim() !== '' || b.history.length > 0 || b.hasError
    );
  }, [blocks]);

  const handleAddBlock = useCallback(() => {
    const fresh = createFreshBlock(nextBlockCounterRef.current);
    nextBlockCounterRef.current += 1;
    setBlocks((prev) => reindexBlockOrders([...prev, fresh]));
    setActiveBlockId(fresh.id);
  }, []);

  const handleDuplicateBlock = useCallback(
    (blockId: string) => {
      const sourceIndex = blocks.findIndex((b) => b.id === blockId);
      if (sourceIndex === -1) return;

      const source = blocks[sourceIndex];
      const clone: CalculatorBlock = {
        ...source,
        id: createId(),
        title: `${source.title} (копія)`,
        history: source.history.map((entry) => ({ ...entry, id: createId() })),
      };

      setBlocks((prev) => {
        const idx = prev.findIndex((b) => b.id === blockId);
        if (idx === -1) return prev;
        const next = [...prev];
        next.splice(idx + 1, 0, clone);
        return reindexBlockOrders(next);
      });
      setActiveBlockId(clone.id);
      showToast('Блок продубльовано', 'accent');
    },
    [blocks, showToast]
  );

  const handleActivateBlock = useCallback((blockId: string) => {
    if (suppressCardClickRef.current) {
      return;
    }
    setActiveBlockId(blockId);
  }, []);

  const handleToggleInclude = useCallback((blockId: string) => {
    setBlocks((prev) =>
      prev.map((block) =>
        block.id === blockId ? { ...block, includedInSum: !block.includedInSum } : block
      )
    );
  }, []);

  const handleToggleSelectAll = useCallback(() => {
    setBlocks((prev) => {
      if (prev.length === 0) return prev;
      const areAllIncluded = prev.every((b) => b.includedInSum);
      const nextValue = !areAllIncluded;
      return prev.map((b) => ({ ...b, includedInSum: nextValue }));
    });
  }, []);

  const handleRenameBlock = useCallback((blockId: string, nextTitle: string) => {
    setBlocks((prev) =>
      prev.map((block) => (block.id === blockId ? { ...block, title: nextTitle } : block))
    );
  }, []);

  const handleDeleteBlock = useCallback((blockId: string) => {
    setBlocks((prev) => {
      const idx = prev.findIndex((b) => b.id === blockId);
      if (idx === -1) return prev;

      const remaining = reindexBlockOrders(prev.filter((b) => b.id !== blockId));

      setActiveBlockId((currentActive) => {
        if (currentActive !== blockId) return currentActive;
        if (remaining.length === 0) return null;
        const fallbackIndex = Math.min(idx, remaining.length - 1);
        return remaining[fallbackIndex].id;
      });

      return remaining;
    });
  }, []);

  const handleToggleHistory = useCallback((blockId: string) => {
    setBlocks((prev) =>
      prev.map((block) =>
        block.id === blockId
          ? { ...block, isHistoryExpanded: !block.isHistoryExpanded }
          : block
      )
    );
  }, []);

  const handleClearHistory = useCallback(
    (blockId: string) => {
      setBlocks((prev) =>
        prev.map((block) => (block.id === blockId ? { ...block, history: [] } : block))
      );
      showToast('Історію блоку очищено', 'default');
    },
    [showToast]
  );

  const handleSelectHistoryEntry = useCallback((blockId: string, entryResult: number) => {
    setBlocks((prev) =>
      prev.map((block) => {
        if (block.id !== blockId) return block;
        const nextExpression = applyHistoryValue(
          block.expression,
          entryResult,
          block.justEvaluated,
          block.hasError
        );
        return withLivePreview(block, nextExpression);
      })
    );
  }, []);

  const handleConfirmClearWorkspace = useCallback(() => {
    const fresh = createFreshBlock(1, 0);
    nextBlockCounterRef.current = 2;
    setBlocks([fresh]);
    setActiveBlockId(fresh.id);
    setIsClearModalOpen(false);
    showToast('Простір очищено', 'default');
  }, [showToast]);

  const handleCopyTotal = useCallback(async () => {
    const raw = formatRawNumber(totalSum);
    const copied = await copyTextToClipboard(raw);
    if (copied) {
      showToast('Суму скопійовано', 'accent');
    } else {
      showToast('Не вдалося скопіювати суму', 'error');
    }
  }, [totalSum, showToast]);

  const handleCopyBlockResult = useCallback(
    async (blockId: string) => {
      const target = blocks.find((b) => b.id === blockId);
      if (!target || target.hasError) return;

      const raw = formatRawNumber(target.result);
      const copied = await copyTextToClipboard(raw);
      if (copied) {
        showToast('Результат скопійовано', 'accent');
      } else {
        showToast('Не вдалося скопіювати результат', 'error');
      }
    },
    [blocks, showToast]
  );

  // Stage 3/4: Export & Import handlers
  const handleExportJson = useCallback(async () => {
    try {
      const session = createCalcGridSession(blocks, activeBlockId, totalSum);
      const saved = await defaultStorageAdapter.exportJson(session);
      if (saved) {
        showToast('Сесію збережено (.json)', 'accent');
      }
    } catch {
      showToast('Не вдалося зберегти файл .json', 'error');
    }
  }, [blocks, activeBlockId, totalSum, showToast]);

  const handleExportMarkdown = useCallback(async () => {
    try {
      const session = createCalcGridSession(blocks, activeBlockId, totalSum);
      const saved = await defaultStorageAdapter.exportMarkdown(session);
      if (saved) {
        showToast('Звіт збережено (.md)', 'accent');
      }
    } catch {
      showToast('Не вдалося зберегти звіт .md', 'error');
    }
  }, [blocks, activeBlockId, totalSum, showToast]);

  const handleCopyMarkdown = useCallback(async () => {
    const session = createCalcGridSession(blocks, activeBlockId, totalSum);
    const markdown = formatSessionMarkdown(session);
    const copied = await copyTextToClipboard(markdown);
    if (copied) {
      showToast('Markdown-звіт скопійовано', 'accent');
    } else {
      showToast('Не вдалося скопіювати звіт', 'error');
    }
  }, [blocks, activeBlockId, totalSum, showToast]);

  const applyImportedSession = useCallback(
    (session: CalcGridSession) => {
      const ordered = reindexBlockOrders(session.blocks);
      const nextActiveId =
        session.activeBlockId && ordered.some((b) => b.id === session.activeBlockId)
          ? session.activeBlockId
          : ordered.length > 0
            ? ordered[0].id
            : null;

      setBlocks(ordered);
      setActiveBlockId(nextActiveId);
      nextBlockCounterRef.current = computeNextBlockNumber(ordered);
      setPendingImportSession(null);
      showToast(`Сесію завантажено (${pluralizeBlocksUk(ordered.length)})`, 'accent');
    },
    [showToast]
  );

  const handleOpenJsonTrigger = useCallback(() => {
    if (window.calcGridDesktop?.isElectron) {
      void (async () => {
        try {
          const imported = await defaultStorageAdapter.importJson();
          if (!imported) return;
          if (hasWorkspaceData) {
            setPendingImportSession(imported);
          } else {
            applyImportedSession(imported);
          }
        } catch (err) {
          showToast(
            err instanceof Error ? err.message : 'Невірний формат файлу .json',
            'error'
          );
        }
      })();
      return;
    }

    if (!fileInputRef.current) return;
    fileInputRef.current.value = '';
    fileInputRef.current.click();
  }, [hasWorkspaceData, applyImportedSession, showToast]);

  const handleCheckUpdates = useCallback(() => {
    const desktop = window.calcGridDesktop;
    if (!desktop) return;
    void desktop.checkForUpdates();
  }, []);

  const handleDownloadUpdate = useCallback(() => {
    const desktop = window.calcGridDesktop;
    if (!desktop) return;
    void desktop.downloadUpdate();
  }, []);

  const handleInstallUpdate = useCallback(() => {
    window.calcGridDesktop?.installUpdate();
  }, []);

  const handleSkipUpdateVersion = useCallback(
    (version: string) => {
      try {
        window.localStorage.setItem('calcgrid_skipped_update', version);
      } catch {
        // Ignore storage errors
      }
      setIsUpdateModalOpen(false);
      showToast(`Версію v${version} пропущено`, 'default');
    },
    [showToast]
  );

  const handleImportFileChange = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      try {
        const text = await file.text();
        const validated = parseAndValidateSessionText(text);
        if (!validated.ok) {
          showToast('error' in validated ? validated.error : 'Невірний формат файлу .json', 'error');
          return;
        }

        if (hasWorkspaceData) {
          setPendingImportSession(validated.session);
        } else {
          applyImportedSession(validated.session);
        }
      } catch {
        showToast('Невірний формат файлу .json', 'error');
      }
    },
    [hasWorkspaceData, applyImportedSession, showToast]
  );

  const dispatchBlockAction = useCallback((blockId: string, action: BlockInputAction) => {
    setBlocks((prev) =>
      prev.map((block) => (block.id === blockId ? applyBlockAction(block, action) : block))
    );
  }, []);

  // Reliable pointer-based drag-and-drop (window pointermove/pointerup + touch-action: none)
  const handlePointerDragStart = useCallback(
    (sourceId: string, startEvent: ReactPointerEvent<HTMLElement>) => {
      const sourceBlock = blocks.find((b) => b.id === sourceId);
      if (!sourceBlock) return;

      dragCleanupRef.current?.();

      let currentTargetId: string | null = null;
      let hasMoved = false;
      const startX = startEvent.clientX;
      const startY = startEvent.clientY;

      setDraggingBlockId(sourceId);
      setDragOverBlockId(null);
      setDragPreview({
        blockId: sourceId,
        title: sourceBlock.title,
        x: startX,
        y: startY,
      });

      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'grabbing';

      const handlePointerMove = (moveEvent: PointerEvent) => {
        if (
          !hasMoved &&
          (Math.abs(moveEvent.clientX - startX) > 3 || Math.abs(moveEvent.clientY - startY) > 3)
        ) {
          hasMoved = true;
        }

        setDragPreview((prev) =>
          prev ? { ...prev, x: moveEvent.clientX, y: moveEvent.clientY } : null
        );

        const hoveredId = findBlockIdAtPoint(moveEvent.clientX, moveEvent.clientY);
        const nextTarget = hoveredId && hoveredId !== sourceId ? hoveredId : null;
        if (nextTarget !== currentTargetId) {
          currentTargetId = nextTarget;
          setDragOverBlockId(nextTarget);
        }
      };

      const finishDrag = (shouldDrop: boolean) => {
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
        window.removeEventListener('pointercancel', handlePointerCancel);
        dragCleanupRef.current = null;

        document.body.style.userSelect = '';
        document.body.style.cursor = '';

        const targetId = currentTargetId;
        setDraggingBlockId(null);
        setDragOverBlockId(null);
        setDragPreview(null);

        if (hasMoved) {
          suppressCardClickRef.current = true;
          window.requestAnimationFrame(() => {
            suppressCardClickRef.current = false;
          });
        }

        if (shouldDrop && targetId && targetId !== sourceId) {
          setBlocks((prev) => {
            const fromIndex = prev.findIndex((b) => b.id === sourceId);
            const toIndex = prev.findIndex((b) => b.id === targetId);
            if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) {
              return prev;
            }
            const next = [...prev];
            const [moved] = next.splice(fromIndex, 1);
            next.splice(toIndex, 0, moved);
            return reindexBlockOrders(next);
          });
        }
      };

      const handlePointerUp = () => finishDrag(true);
      const handlePointerCancel = () => finishDrag(false);

      dragCleanupRef.current = () => {
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
        window.removeEventListener('pointercancel', handlePointerCancel);
        document.body.style.userSelect = '';
        document.body.style.cursor = '';
      };

      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerUp);
      window.addEventListener('pointercancel', handlePointerCancel);
    },
    [blocks]
  );

  // Layout-independent shortcuts (e.code) + full keyboard & Numpad input for the active block
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isAnyModalOpen) {
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      // Ctrl/Cmd + S (Save .json), Ctrl/Cmd + O (Open .json), Ctrl/Cmd + C (Copy Active Block Result)
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
        if (e.code === 'KeyS') {
          e.preventDefault();
          void handleExportJson();
          return;
        }
        if (e.code === 'KeyO') {
          e.preventDefault();
          handleOpenJsonTrigger();
          return;
        }
        if (e.code === 'KeyC' && activeBlockId) {
          const selection = window.getSelection()?.toString() ?? '';
          if (!selection.trim()) {
            e.preventDefault();
            void handleCopyBlockResult(activeBlockId);
            return;
          }
        }
      }

      // Alt + N / D / H layout-independent shortcuts
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        if (e.code === 'KeyN') {
          e.preventDefault();
          handleAddBlock();
          return;
        }
        if (e.code === 'KeyD') {
          e.preventDefault();
          if (activeBlockId) {
            handleDuplicateBlock(activeBlockId);
          }
          return;
        }
        if (e.code === 'KeyH') {
          e.preventDefault();
          if (activeBlockId) {
            handleToggleHistory(activeBlockId);
          }
          return;
        }
      }

      // Ctrl/Cmd + Shift + C (Copy Live Total Sum)
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.code === 'KeyC') {
        e.preventDefault();
        void handleCopyTotal();
        return;
      }

      if (!activeBlockId) {
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }

      let action: BlockInputAction | null = null;

      // Digits via main row (without shift) or Numpad
      if (/^Numpad[0-9]$/.test(e.code)) {
        action = { type: 'DIGIT', digit: e.code.replace('Numpad', '') };
      } else if (!e.shiftKey && /^Digit[0-9]$/.test(e.code)) {
        action = { type: 'DIGIT', digit: e.code.replace('Digit', '') };
      } else if (/^[0-9]$/.test(e.key)) {
        action = { type: 'DIGIT', digit: e.key };
      } else if (e.code === 'NumpadAdd' || e.key === '+') {
        action = { type: 'OPERATOR', op: '+' };
      } else if (e.code === 'NumpadSubtract' || e.key === '-') {
        action = { type: 'OPERATOR', op: '-' };
      } else if (e.code === 'NumpadMultiply' || e.key === '*') {
        action = { type: 'OPERATOR', op: '*' };
      } else if (e.code === 'NumpadDivide' || e.key === '/') {
        action = { type: 'OPERATOR', op: '/' };
      } else if (
        e.code === 'NumpadDecimal' ||
        e.key === '.' ||
        e.key === ',' ||
        (!e.shiftKey && (e.code === 'Period' || e.code === 'Comma'))
      ) {
        action = { type: 'DECIMAL' };
      } else if (e.key === '(') {
        action = { type: 'OPEN_PAREN' };
      } else if (e.key === ')') {
        action = { type: 'CLOSE_PAREN' };
      } else if (e.key === '%') {
        action = { type: 'PERCENT' };
      } else if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.key === '=') {
        action = { type: 'EVALUATE' };
      } else if (e.code === 'Backspace' || e.key === 'Backspace') {
        action = { type: 'BACKSPACE' };
      } else if (e.code === 'Escape' || e.key === 'Escape') {
        action = { type: 'CLEAR' };
      }

      if (action) {
        e.preventDefault();
        dispatchBlockAction(activeBlockId, action);
      }
    };

    const handlePaste = (e: ClipboardEvent) => {
      if (isAnyModalOpen || !activeBlockId) {
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      const rawText = e.clipboardData?.getData('text') ?? '';
      if (!rawText.trim()) {
        return;
      }

      e.preventDefault();
      const sanitized = sanitizePastedExpression(rawText);
      if (!sanitized) {
        showToast('У буфері немає числа або виразу', 'error');
        return;
      }

      dispatchBlockAction(activeBlockId, { type: 'PASTE_EXPRESSION', pasted: sanitized });
      showToast('Значення вставлено', 'accent');
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('paste', handlePaste);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('paste', handlePaste);
    };
  }, [
    activeBlockId,
    isAnyModalOpen,
    dispatchBlockAction,
    handleAddBlock,
    handleDuplicateBlock,
    handleToggleHistory,
    handleCopyTotal,
    handleCopyBlockResult,
    handleExportJson,
    handleOpenJsonTrigger,
    showToast,
  ]);

  return (
    <div className="min-h-screen h-full flex flex-col bg-[#050505] text-[#F4F4F5]">
      <TitleBar
        updaterState={updaterState}
        onOpenUpdater={() => setIsUpdateModalOpen(true)}
      />

      <TopBar
        totalSum={totalSum}
        includedCount={includedCount}
        totalCount={blocks.length}
        allSelected={allSelected}
        onAddBlock={handleAddBlock}
        onOpenJson={handleOpenJsonTrigger}
        onExportJson={() => void handleExportJson()}
        onExportMarkdown={() => void handleExportMarkdown()}
        onCopyMarkdown={() => void handleCopyMarkdown()}
        onClearRequest={() => setIsClearModalOpen(true)}
        onToggleSelectAll={handleToggleSelectAll}
        onCopyTotal={() => void handleCopyTotal()}
      />

      {/* Hidden file picker for validated .json session import */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => void handleImportFileChange(e)}
        className="hidden"
      />

      <main className="flex-1 overflow-y-auto calcgrid-canvas px-5 py-5">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 md:auto-rows-[minmax(116px,auto)] grid-flow-dense items-start">
          {blocks.map((block) =>
            block.id === activeBlockId ? (
              <CalculatorCard
                key={block.id}
                block={block}
                isDragging={draggingBlockId === block.id}
                isDropTarget={dragOverBlockId === block.id && draggingBlockId !== block.id}
                onKeyAction={dispatchBlockAction}
                onToggleInclude={handleToggleInclude}
                onRename={handleRenameBlock}
                onDuplicate={handleDuplicateBlock}
                onCopyResult={(id) => void handleCopyBlockResult(id)}
                onDelete={handleDeleteBlock}
                onToggleHistory={handleToggleHistory}
                onClearHistory={handleClearHistory}
                onSelectHistoryEntry={handleSelectHistoryEntry}
                onPointerDragStart={handlePointerDragStart}
              />
            ) : (
              <CollapsedCard
                key={block.id}
                block={block}
                isDragging={draggingBlockId === block.id}
                isDropTarget={dragOverBlockId === block.id && draggingBlockId !== block.id}
                onActivate={handleActivateBlock}
                onToggleInclude={handleToggleInclude}
                onCopyResult={(id) => void handleCopyBlockResult(id)}
                onPointerDragStart={handlePointerDragStart}
              />
            )
          )}

          {/* Dashed create block card (always stays at the end of the grid) */}
          <button
            type="button"
            onClick={handleAddBlock}
            title="Створити новий блок (Alt+N)"
            className="h-[116px] rounded-[10px] border border-dashed border-[#262B38] hover:border-[#06B6D4]/55 bg-transparent hover:bg-[#0E1014]/65 text-[#8E95A5] hover:text-[#F4F4F5] flex items-center justify-center gap-2 text-[14px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#06B6D4]"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Створити блок</span>
          </button>
        </div>
      </main>

      {/* Subtle pointer-following badge during active block drag */}
      {dragPreview && (
        <div
          aria-hidden="true"
          style={{
            transform: `translate3d(${dragPreview.x + 14}px, ${dragPreview.y + 14}px, 0)`,
          }}
          className="fixed left-0 top-0 z-50 pointer-events-none bg-[#0E1014]/95 border border-[#06B6D4]/65 rounded-[8px] px-3 py-1.5 shadow-2xl flex items-center gap-2 text-[13px] font-medium text-[#F4F4F5]"
        >
          <GripVertical className="w-3.5 h-3.5 text-[#06B6D4] shrink-0" />
          <span className="max-w-[200px] truncate">{dragPreview.title}</span>
        </div>
      )}

      <ConfirmModal
        open={isClearModalOpen}
        title="Очистити робочий простір?"
        description="Усі поточні блоки та їхні обчислення буде видалено, а простір повернеться до одного нового калькулятора."
        confirmLabel="Очистити"
        cancelLabel="Скасувати"
        onConfirm={handleConfirmClearWorkspace}
        onCancel={() => setIsClearModalOpen(false)}
      />

      <ConfirmModal
        open={pendingImportSession !== null}
        title="Замінити поточну сесію?"
        description="Поточні незбережені розрахунки буде замінено даними з файлу."
        confirmLabel="Відкрити"
        cancelLabel="Скасувати"
        onConfirm={() => {
          if (pendingImportSession) {
            applyImportedSession(pendingImportSession);
          }
        }}
        onCancel={() => setPendingImportSession(null)}
      />

      <UpdateModal
        open={isUpdateModalOpen}
        state={updaterState}
        onClose={() => setIsUpdateModalOpen(false)}
        onCheck={handleCheckUpdates}
        onDownload={handleDownloadUpdate}
        onInstall={handleInstallUpdate}
        onSkipVersion={handleSkipUpdateVersion}
      />

      <ToastContainer toasts={toasts} />
    </div>
  );
}
