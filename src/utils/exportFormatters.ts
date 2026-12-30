import type { CalcGridSession, CalculatorBlock } from '../types/calculator';
import { formatNumberUa, normalizeFloat } from './calcEngine';

export const APP_VERSION = '1.0.1';
export const SESSION_SCHEMA_VERSION = 1;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Builds timestamped filename: CalcGrid-YYYY-MM-DD_HH-mm.(json|md)
 */
export function buildSessionFilename(extension: 'json' | 'md', date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = pad2(date.getMonth() + 1);
  const dd = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const min = pad2(date.getMinutes());
  return `CalcGrid-${yyyy}-${mm}-${dd}_${hh}-${min}.${extension}`;
}

/**
 * Formats a Date in Ukrainian readable format: DD.MM.YYYY HH:mm
 */
export function formatTimestampUa(date = new Date()): string {
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const dd = pad2(safeDate.getDate());
  const mm = pad2(safeDate.getMonth() + 1);
  const yyyy = safeDate.getFullYear();
  const hh = pad2(safeDate.getHours());
  const min = pad2(safeDate.getMinutes());
  return `${dd}.${mm}.${yyyy} ${hh}:${min}`;
}

/**
 * Builds a clean, versioned CalcGridSession snapshot sorted by block.order.
 */
export function createCalcGridSession(
  blocks: CalculatorBlock[],
  activeBlockId: string | null,
  totalSum?: number
): CalcGridSession {
  const sortedBlocks = [...blocks]
    .sort((a, b) => a.order - b.order)
    .map((block, index) => ({
      ...block,
      order: index,
      history: block.history.map((entry) => ({ ...entry })),
    }));

  const computedTotal =
    typeof totalSum === 'number' && Number.isFinite(totalSum)
      ? normalizeFloat(totalSum)
      : normalizeFloat(
          sortedBlocks.reduce(
            (acc, b) => (b.includedInSum && !b.hasError && Number.isFinite(b.result) ? acc + b.result : acc),
            0
          )
        );

  return {
    schemaVersion: SESSION_SCHEMA_VERSION,
    app: 'CalcGrid',
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    activeBlockId,
    totalSum: computedTotal,
    blocks: sortedBlocks,
  };
}

/**
 * Serializes a CalcGridSession to pretty JSON.
 */
export function serializeSessionJson(session: CalcGridSession): string {
  const sortedBlocks = [...session.blocks]
    .sort((a, b) => a.order - b.order)
    .map((block, index) => ({
      ...block,
      order: index,
      numericValue: block.hasError ? 0 : normalizeFloat(block.result),
    }));

  const payload = {
    schemaVersion: SESSION_SCHEMA_VERSION,
    app: 'CalcGrid' as const,
    appVersion: session.appVersion || APP_VERSION,
    exportedAt: session.exportedAt || new Date().toISOString(),
    activeBlockId: session.activeBlockId,
    totalSum: normalizeFloat(session.totalSum),
    blocks: sortedBlocks,
  };

  return `${JSON.stringify(payload, null, 2)}\n`;
}

function escapeMarkdownTableCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

function toPlainSpaces(text: string): string {
  return text.replace(/\u00A0/g, ' ');
}

/**
 * Formats a CalcGridSession as a clean Ukrainian Markdown report suitable for Obsidian.
 */
export function formatSessionMarkdown(session: CalcGridSession): string {
  const sortedBlocks = [...session.blocks].sort((a, b) => a.order - b.order);
  const includedCount = sortedBlocks.filter((b) => b.includedInSum).length;
  const totalCount = sortedBlocks.length;

  const computedTotal = normalizeFloat(
    sortedBlocks.reduce(
      (acc, b) => (b.includedInSum && !b.hasError && Number.isFinite(b.result) ? acc + b.result : acc),
      0
    )
  );

  const exportDate = session.exportedAt ? new Date(session.exportedAt) : new Date();
  const formattedDate = formatTimestampUa(exportDate);
  const formattedTotal = toPlainSpaces(formatNumberUa(computedTotal));

  const lines: string[] = [
    `# CalcGrid — Розрахунок (${formattedDate})`,
    '',
    `**Загальна сума (${includedCount} з ${totalCount}):** \`${formattedTotal}\``,
    '',
  ];

  if (sortedBlocks.length > 0) {
    lines.push('| Блок | У сумі | Результат |');
    lines.push('| :--- | :---: | ---: |');

    for (const block of sortedBlocks) {
      const safeTitle = escapeMarkdownTableCell(block.title);
      const inSumMark = block.includedInSum ? '✓' : '—';
      const valueText = block.hasError ? 'Помилка' : toPlainSpaces(formatNumberUa(block.result));
      lines.push(`| ${safeTitle} | ${inSumMark} | ${valueText} |`);
    }

    lines.push('');
    lines.push('## Деталі та історія');
    lines.push('');

    for (const block of sortedBlocks) {
      const valueText = block.hasError ? 'Помилка' : toPlainSpaces(formatNumberUa(block.result));
      const sumNote = block.includedInSum ? '' : ' *(не в сумі)*';

      lines.push(`### ${block.title}`);
      lines.push(`Результат: \`${valueText}\`${sumNote}`);

      if (block.history.length > 0) {
        lines.push('');
        for (const entry of block.history) {
          const exprText = toPlainSpaces(entry.expression);
          const resText = toPlainSpaces(entry.formattedResult || formatNumberUa(entry.result));
          lines.push(`- \`${exprText} = ${resText}\``);
        }
      }

      lines.push('');
    }
  } else {
    lines.push('_Робочий простір не містить блоків._');
    lines.push('');
  }

  return `${lines.join('\n').trimEnd()}\n`;
}
