export interface HistoryEntry {
  id: string;
  expression: string;
  result: number;
  formattedResult: string;
  timestamp: string;
}

export interface CalculatorBlock {
  id: string;
  title: string;
  expression: string;
  /** Last evaluated expression displayed in the muted top line after pressing "=" */
  lastExpression: string;
  /** Current numeric value used in live total sum (0 when empty or on error) */
  result: number;
  /** True when the last evaluation failed (division by zero, syntax error) */
  hasError: boolean;
  /** True immediately after pressing "=" so digits start fresh and operators continue */
  justEvaluated: boolean;
  includedInSum: boolean;
  isHistoryExpanded: boolean;
  order: number;
  history: HistoryEntry[];
}

export interface CalcGridSession {
  schemaVersion: number;
  app: 'CalcGrid';
  appVersion: string;
  exportedAt: string;
  activeBlockId: string | null;
  totalSum: number;
  blocks: CalculatorBlock[];
}

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'default' | 'accent' | 'error';
}
