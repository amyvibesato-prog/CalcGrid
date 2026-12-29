import type { CalcGridSession, CalculatorBlock, HistoryEntry } from '../types/calculator';
import {
  evaluateExpression,
  formatExpressionForDisplay,
  formatNumberUa,
  formatRawNumber,
  normalizeFloat,
} from '../utils/calcEngine';
import {
  APP_VERSION,
  SESSION_SCHEMA_VERSION,
  buildSessionFilename,
  formatSessionMarkdown,
  serializeSessionJson,
} from '../utils/exportFormatters';

export interface StorageAdapter {
  exportJson(session: CalcGridSession): Promise<boolean>;
  importJson(): Promise<CalcGridSession | null>;
  exportMarkdown(session: CalcGridSession): Promise<boolean>;
}

export type SessionValidationResult =
  | { ok: true; session: CalcGridSession }
  | { ok: false; error: string };

const INVALID_JSON_ERROR = 'Невірний формат файлу .json';

function generateSafeId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseLooseNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return normalizeFloat(value);
  }
  if (typeof value === 'string') {
    const cleaned = value
      .replace(/[\s\u00A0]+/g, '')
      .replace(/−/g, '-')
      .replace(/,/g, '.');
    if (cleaned !== '' && /^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(cleaned)) {
      const parsed = Number(cleaned);
      if (Number.isFinite(parsed)) {
        return normalizeFloat(parsed);
      }
    }
  }
  return null;
}

function sanitizeHistoryEntries(rawHistory: unknown): HistoryEntry[] {
  if (!Array.isArray(rawHistory)) {
    return [];
  }

  const usedIds = new Set<string>();
  const sanitized: HistoryEntry[] = [];

  for (const item of rawHistory) {
    if (!isPlainObject(item)) {
      continue;
    }

    const rawExpr = typeof item.expression === 'string' ? item.expression.trim() : '';
    let numericResult = parseLooseNumber(item.result);

    if (numericResult === null && rawExpr) {
      const evaluated = evaluateExpression(rawExpr);
      if (evaluated.ok) {
        numericResult = evaluated.value;
      }
    }

    if (!rawExpr || numericResult === null) {
      continue;
    }

    let id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : generateSafeId('hist');
    if (usedIds.has(id)) {
      id = generateSafeId('hist');
    }
    usedIds.add(id);

    const formattedResult =
      typeof item.formattedResult === 'string' && item.formattedResult.trim()
        ? item.formattedResult.trim()
        : formatNumberUa(numericResult);

    const timestamp =
      typeof item.timestamp === 'string' && !Number.isNaN(new Date(item.timestamp).getTime())
        ? item.timestamp
        : new Date().toISOString();

    sanitized.push({
      id,
      expression: rawExpr,
      result: numericResult,
      formattedResult,
      timestamp,
    });
  }

  return sanitized;
}

/**
 * Strictly validates and normalizes an imported CalcGrid JSON payload.
 * Recomputes numeric results cleanly when needed and rejects invalid/unsupported schemas.
 */
export function validateSessionJson(raw: unknown): SessionValidationResult {
  if (!isPlainObject(raw)) {
    return { ok: false, error: INVALID_JSON_ERROR };
  }

  if (raw.app !== undefined && raw.app !== 'CalcGrid') {
    return { ok: false, error: INVALID_JSON_ERROR };
  }

  if (raw.schemaVersion !== undefined) {
    if (typeof raw.schemaVersion !== 'number' || raw.schemaVersion !== SESSION_SCHEMA_VERSION) {
      return { ok: false, error: INVALID_JSON_ERROR };
    }
  }

  if (!Array.isArray(raw.blocks)) {
    return { ok: false, error: INVALID_JSON_ERROR };
  }

  const usedBlockIds = new Set<string>();
  const normalizedBlocks: CalculatorBlock[] = [];

  for (let idx = 0; idx < raw.blocks.length; idx += 1) {
    const rawBlock = raw.blocks[idx];
    if (!isPlainObject(rawBlock)) {
      return { ok: false, error: INVALID_JSON_ERROR };
    }

    let id =
      typeof rawBlock.id === 'string' && rawBlock.id.trim()
        ? rawBlock.id.trim()
        : generateSafeId('blk');
    if (usedBlockIds.has(id)) {
      id = generateSafeId('blk');
    }
    usedBlockIds.add(id);

    const title =
      typeof rawBlock.title === 'string' && rawBlock.title.trim()
        ? rawBlock.title.trim().slice(0, 48)
        : `Калькулятор ${idx + 1}`;

    const expression = typeof rawBlock.expression === 'string' ? rawBlock.expression : '';
    const lastExpression =
      typeof rawBlock.lastExpression === 'string' ? rawBlock.lastExpression : '';

    const explicitError = rawBlock.hasError === true || rawBlock.result === 'Помилка';
    let numericResult =
      parseLooseNumber(rawBlock.numericValue) ?? parseLooseNumber(rawBlock.result);
    let hasError = explicitError;

    // Recompute from expression if numeric value is absent
    if (!hasError && numericResult === null && expression.trim()) {
      const evaluated = evaluateExpression(expression);
      if (evaluated.ok) {
        numericResult = evaluated.value;
      } else {
        hasError = true;
        numericResult = 0;
      }
    }

    if (hasError) {
      numericResult = 0;
    } else if (numericResult === null) {
      numericResult = 0;
    }

    const includedInSum =
      typeof rawBlock.includedInSum === 'boolean' ? rawBlock.includedInSum : true;
    const isHistoryExpanded =
      typeof rawBlock.isHistoryExpanded === 'boolean' ? rawBlock.isHistoryExpanded : false;
    const order =
      typeof rawBlock.order === 'number' && Number.isFinite(rawBlock.order)
        ? rawBlock.order
        : idx;

    const justEvaluated =
      typeof rawBlock.justEvaluated === 'boolean'
        ? rawBlock.justEvaluated
        : Boolean(lastExpression) || (!expression && numericResult !== 0);

    const normalizedExpression =
      expression || (!hasError && numericResult !== 0 ? formatRawNumber(numericResult) : '');

    const history = sanitizeHistoryEntries(rawBlock.history);

    normalizedBlocks.push({
      id,
      title,
      expression: normalizedExpression,
      lastExpression: lastExpression
        ? lastExpression
        : justEvaluated && normalizedExpression
          ? normalizedExpression
          : '',
      result: normalizeFloat(numericResult),
      hasError,
      justEvaluated,
      includedInSum,
      isHistoryExpanded,
      order,
      history,
    });
  }

  const orderedBlocks = [...normalizedBlocks]
    .sort((a, b) => a.order - b.order)
    .map((block, index) => ({
      ...block,
      order: index,
      // Ensure non-empty displayable history expressions stay clean
      history: block.history.map((entry) => ({
        ...entry,
        expression: entry.expression || formatExpressionForDisplay(formatRawNumber(entry.result)),
      })),
    }));

  const requestedActiveId =
    typeof raw.activeBlockId === 'string' && raw.activeBlockId.trim()
      ? raw.activeBlockId.trim()
      : null;

  const activeBlockId =
    requestedActiveId && orderedBlocks.some((b) => b.id === requestedActiveId)
      ? requestedActiveId
      : orderedBlocks.length > 0
        ? orderedBlocks[0].id
        : null;

  const totalSum = normalizeFloat(
    orderedBlocks.reduce(
      (acc, b) => (b.includedInSum && !b.hasError && Number.isFinite(b.result) ? acc + b.result : acc),
      0
    )
  );

  const exportedAt =
    typeof raw.exportedAt === 'string' && !Number.isNaN(new Date(raw.exportedAt).getTime())
      ? raw.exportedAt
      : new Date().toISOString();

  const appVersion =
    typeof raw.appVersion === 'string' && raw.appVersion.trim()
      ? raw.appVersion.trim()
      : APP_VERSION;

  return {
    ok: true,
    session: {
      schemaVersion: SESSION_SCHEMA_VERSION,
      app: 'CalcGrid',
      appVersion,
      exportedAt,
      activeBlockId,
      totalSum,
      blocks: orderedBlocks,
    },
  };
}

/**
 * Parses a raw JSON text string and validates it as a CalcGridSession.
 */
export function parseAndValidateSessionText(text: string): SessionValidationResult {
  try {
    const parsed: unknown = JSON.parse(text);
    return validateSessionJson(parsed);
  } catch {
    return { ok: false, error: INVALID_JSON_ERROR };
  }
}

function triggerBlobDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}

/**
 * Browser/WebView StorageAdapter implementation for Stage 3.
 * Swappable with Electron NativeFsAdapter in Stage 4 without changing UI components.
 */
export class WebStorageAdapter implements StorageAdapter {
  async exportJson(session: CalcGridSession): Promise<boolean> {
    const jsonContent = serializeSessionJson(session);
    const filename = buildSessionFilename('json');
    triggerBlobDownload(jsonContent, filename, 'application/json;charset=utf-8');
    return true;
  }

  async importJson(): Promise<CalcGridSession | null> {
    return new Promise((resolve, reject) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,application/json';
      input.style.display = 'none';

      let settled = false;
      const cleanup = () => {
        input.remove();
      };

      input.addEventListener('change', async () => {
        if (settled) return;
        settled = true;

        const file = input.files?.[0];
        cleanup();

        if (!file) {
          resolve(null);
          return;
        }

        try {
          const text = await file.text();
          const result = parseAndValidateSessionText(text);
          if (!result.ok) {
            reject(new Error('error' in result ? result.error : INVALID_JSON_ERROR));
            return;
          }
          resolve(result.session);
        } catch {
          reject(new Error(INVALID_JSON_ERROR));
        }
      });

      input.addEventListener('cancel', () => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(null);
      });

      document.body.appendChild(input);
      input.click();
    });
  }

  async exportMarkdown(session: CalcGridSession): Promise<boolean> {
    const markdownContent = formatSessionMarkdown(session);
    const filename = buildSessionFilename('md');
    triggerBlobDownload(markdownContent, filename, 'text/markdown;charset=utf-8');
    return true;
  }
}

/**
 * Native Electron StorageAdapter using system save/open dialogs over IPC.
 */
export class NativeFsAdapter implements StorageAdapter {
  async exportJson(session: CalcGridSession): Promise<boolean> {
    const api = window.calcGridDesktop;
    if (!api) return false;
    const jsonContent = serializeSessionJson(session);
    const filename = buildSessionFilename('json');
    const result = await api.saveJsonFile(filename, jsonContent);
    return !result.canceled;
  }

  async importJson(): Promise<CalcGridSession | null> {
    const api = window.calcGridDesktop;
    if (!api) return null;
    const result = await api.openJsonFile();
    if (result.canceled || typeof result.content !== 'string') {
      return null;
    }
    const parsed = parseAndValidateSessionText(result.content);
    if (!parsed.ok) {
      throw new Error('error' in parsed ? parsed.error : INVALID_JSON_ERROR);
    }
    return parsed.session;
  }

  async exportMarkdown(session: CalcGridSession): Promise<boolean> {
    const api = window.calcGridDesktop;
    if (!api) return false;
    const markdownContent = formatSessionMarkdown(session);
    const filename = buildSessionFilename('md');
    const result = await api.saveMarkdownFile(filename, markdownContent);
    return !result.canceled;
  }
}

export function getStorageAdapter(): StorageAdapter {
  if (typeof window !== 'undefined' && window.calcGridDesktop?.isElectron) {
    return new NativeFsAdapter();
  }
  return new WebStorageAdapter();
}

export const defaultStorageAdapter: StorageAdapter = getStorageAdapter();
