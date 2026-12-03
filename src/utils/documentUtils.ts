import {
  STAGE_2_METADATA_FIELDS,
  STAGE_3_RISK_REGISTER_COLUMNS,
  STAGE_4_RISK_CONTROL_MATRIX_COLUMNS,
  STAGE_5_REVISED_MATRIX_COLUMNS,
  STAGE_5_VALIDATION_REPORT_COLUMNS,
} from '../config/stagePrompts';
import type { DynamicTableData, StageId, StageOutputPayload } from '../types/workflow';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function createInitialStageOutputPayload(stageId: StageId): StageOutputPayload {
  switch (stageId) {
    case 1:
      return {
        mode: 'text',
        text: '',
        table: { columns: [], rows: [] },
      };
    case 2:
      return {
        mode: 'table',
        text: '',
        table: {
          columns: ['Field', 'Value'],
          rows: STAGE_2_METADATA_FIELDS.map((field) => [field, '']),
        },
      };
    case 3:
      return {
        mode: 'table',
        text: '',
        table: {
          columns: [...STAGE_3_RISK_REGISTER_COLUMNS],
          rows: [],
        },
      };
    case 4:
      return {
        mode: 'table',
        text: '',
        table: {
          columns: [...STAGE_4_RISK_CONTROL_MATRIX_COLUMNS],
          rows: [],
        },
      };
    case 5:
      return {
        mode: 'table',
        text: '',
        table: {
          columns: [...STAGE_5_VALIDATION_REPORT_COLUMNS],
          rows: [],
        },
        secondaryMode: 'table',
        secondaryText: '',
        secondaryTable: {
          columns: [...STAGE_5_REVISED_MATRIX_COLUMNS],
          rows: [],
        },
      };
  }
}

export function tableToMarkdown(
  table: DynamicTableData,
  options?: { stripHtmlBreaks?: boolean }
): string {
  if (!table.columns.length) return '';
  const escapeCell = (val: string) => {
    let text = (val ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    if (options?.stripHtmlBreaks) {
      text = text.replace(/[ \t]*<br\s*\/?>[ \t]*/gi, ' ');
    }
    return text.replace(/\n+/g, ' ').replace(/\|/g, '\\|').replace(/ {2,}/g, ' ').trim();
  };
  const header = `| ${table.columns.map(escapeCell).join(' | ')} |`;
  const sep = `| ${table.columns.map(() => '---').join(' | ')} |`;
  const body = table.rows.map(
    (row) => `| ${table.columns.map((_, idx) => escapeCell(row[idx] ?? '')).join(' | ')} |`
  );
  return [header, sep, ...body].join('\n');
}

export function markdownToTable(text: string): DynamicTableData | null {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  for (let i = 0; i < lines.length - 1; i++) {
    const headerLine = lines[i];
    const sepLine = lines[i + 1];
    if (
      headerLine.includes('|') &&
      sepLine.includes('|') &&
      /^\|?[\s:-]+(\|[\s:-]+)+\|?$/.test(sepLine)
    ) {
      const splitRow = (row: string) =>
        row
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split(/(?<!\\)\|/)
          .map((c) => c.replace(/\\\|/g, '|').trim());

      const columns = splitRow(headerLine);
      if (columns.length < 1) continue;

      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].includes('|')) {
        const trimmedRow = lines[j].trim();
        if (/^\|?[\s:-]+(\|[\s:-]+)+\|?$/.test(trimmedRow)) {
          j++;
          continue;
        }
        const cells = splitRow(lines[j]);
        rows.push(columns.map((_, idx) => cells[idx] ?? ''));
        j++;
      }
      return { columns, rows };
    }
  }
  return null;
}

export function serializeOutputForNextStage(output: StageOutputPayload): string {
  const parts: string[] = [];

  if (output.mode === 'table' && output.table.columns.length > 0 && output.table.rows.length > 0) {
    parts.push(tableToMarkdown(output.table));
    if (output.notes?.trim()) {
      parts.push(output.notes.trim());
    } else if (output.text.trim() && !markdownToTable(output.text)) {
      parts.push(output.text.trim());
    }
  } else if (output.text.trim()) {
    parts.push(output.text.trim());
  }

  return parts.join('\n\n').trim();
}

export function hasTableValues(table: DynamicTableData | undefined): boolean {
  if (!table || table.columns.length === 0 || table.rows.length === 0) return false;

  // Stage 2 template has pre-filled column 0 ('Field') and empty column 1 ('Value')
  const isTwoColKeyVal =
    table.columns.length === 2 &&
    table.columns[0] === 'Field' &&
    table.columns[1] === 'Value';

  if (isTwoColKeyVal) {
    return table.rows.some((row) => (row[1] ?? '').trim().length > 0);
  }

  return table.rows.some((row) => row.some((cell) => (cell ?? '').trim().length > 0));
}

export function hasStageOutputContent(output: StageOutputPayload, isDual = false): boolean {
  const hasPrimary =
    output.text.trim().length > 0 ||
    hasTableValues(output.table) ||
    (output.notes?.trim().length ?? 0) > 0;
  if (!isDual) return hasPrimary;
  const hasSecondary =
    (output.secondaryText?.trim().length ?? 0) > 0 ||
    hasTableValues(output.secondaryTable) ||
    (output.secondaryNotes?.trim().length ?? 0) > 0;
  return hasPrimary || hasSecondary;
}

export async function rasterizeSvgToPngDataUrl(
  svgMarkup: string,
  widthPx: number,
  heightPx: number
): Promise<string | undefined> {
  return new Promise((resolve) => {
    try {
      const scale = 2;
      const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = widthPx * scale;
          canvas.height = heightPx * scale;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            URL.revokeObjectURL(url);
            resolve(undefined);
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const pngUrl = canvas.toDataURL('image/png');
          URL.revokeObjectURL(url);
          resolve(pngUrl);
        } catch {
          URL.revokeObjectURL(url);
          resolve(undefined);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(undefined);
      };
      img.src = url;
    } catch {
      resolve(undefined);
    }
  });
}

/**
 * Cleans cell/text content for CSV export:
 * - Converts HTML line-break tags (<br>, <br/>, <br />) into real line breaks (\n)
 * - Removes presentation-only Markdown markers (bold, italic, inline code, headings, links, etc.)
 * - Preserves all underlying text, terminology, identifiers (including snake_case), and meaning
 */
export function cleanTextForCsv(value: string): string {
  let text = (value ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]*<br\s*\/?>[ \t]*/gi, '\n');

  // Unescape Markdown backslash escapes
  text = text.replace(/\\([|*_`~])/g, '$1');

  // Remove fenced code block markers while preserving inner code
  text = text.replace(/```[a-zA-Z0-9_-]*\n?([\s\S]*?)```/g, '$1');

  // Convert Markdown links [label](url) -> label
  text = text.replace(/\[([^\]\n]+)\]\([^)\n]+\)/g, '$1');

  // Remove inline code backticks
  text = text.replace(/`([^`\n]+)`/g, '$1');

  // Remove bold/italic markers (iteratively to handle nested *** or ** inside *)
  text = text
    .replace(/\*\*\*([^\n*](?:[^\n]*?[^\n*])?)\*\*\*/g, '$1')
    .replace(/\*\*([^\n*](?:[\s\S]*?[^\n*])?)\*\*/g, '$1')
    .replace(/(?<![\w])___([^\n_](?:[^\n]*?[^\n_])?)___(?![\w])/g, '$1')
    .replace(/(?<![\w])__([^\n_](?:[^\n]*?[^\n_])?)__(?![\w])/g, '$1')
    .replace(/~~([^\n~]+)~~/g, '$1')
    .replace(/(?<![*\w])\*([^\s*](?:[^\n*]*?[^\s*])?)\*(?![*\w])/g, '$1')
    .replace(/(?<![\w])_([^\s_](?:[^\n_]*?[^\s_])?)_(?![\w])/g, '$1');

  // Convert leading Markdown '* ' bullets to readable plain '- ' bullets
  text = text.replace(/^([ \t]*)\*[ \t]+/gm, '$1- ');

  // Remove Markdown heading (#) and blockquote (>) prefixes at start of lines
  text = text.replace(/^[ \t]*#{1,6}[ \t]+/gm, '');
  text = text.replace(/^[ \t]*>[ \t]?/gm, '');

  return text.replace(/\n{3,}/g, '\n\n').trim();
}

function escapeCsvCell(value: string): string {
  const str = cleanTextForCsv(value);
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerFileDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportMatrixToCsv(
  table: DynamicTableData,
  fallbackText: string,
  baseFileName = 'revised_risk_control_matrix',
  preferredMode: 'text' | 'table' = 'table'
): boolean {
  let targetTable = table;
  const hasExistingTable = targetTable.columns.length > 0 && targetTable.rows.length > 0;

  if (preferredMode === 'text' && fallbackText.trim()) {
    const parsedFromText = markdownToTable(fallbackText);
    if (parsedFromText && parsedFromText.columns.length > 0 && parsedFromText.rows.length > 0) {
      targetTable = parsedFromText;
    }
  } else if (!hasExistingTable && fallbackText.trim()) {
    const parsed = markdownToTable(fallbackText);
    if (parsed) {
      targetTable = parsed;
    }
  }

  let csvContent = '';
  if (targetTable.columns.length > 0 && targetTable.rows.length > 0) {
    const headerRow = targetTable.columns.map(escapeCsvCell).join(',');
    const dataRows = targetTable.rows.map((row) =>
      targetTable.columns.map((_, idx) => escapeCsvCell(row[idx] ?? '')).join(',')
    );
    csvContent = [headerRow, ...dataRows].join('\r\n');
  } else if (fallbackText.trim()) {
    const lines = cleanTextForCsv(fallbackText)
      .split('\n')
      .filter((l) => l.trim().length > 0);
    csvContent = ['Content', ...lines.map(escapeCsvCell)].join('\r\n');
  } else {
    return false;
  }

  // UTF-8 BOM for clean Unicode rendering in Microsoft Excel
  const bom = '\uFEFF';
  const blob = new Blob([bom + csvContent], { type: 'text/csv;charset=utf-8;' });
  const safeName = baseFileName.replace(/[^a-zA-Z0-9_-]/g, '_');
  triggerFileDownload(blob, `${safeName}.csv`);
  return true;
}

export function exportStageCsv(
  approvedOutput: StageOutputPayload,
  baseFileName: string,
  isSecondary = false
): boolean {
  const table = isSecondary
    ? (approvedOutput.secondaryTable ?? { columns: [], rows: [] })
    : approvedOutput.table;
  const text = isSecondary ? (approvedOutput.secondaryText ?? '') : approvedOutput.text;
  const mode = isSecondary ? (approvedOutput.secondaryMode ?? 'table') : approvedOutput.mode;
  return exportMatrixToCsv(table, text, baseFileName, mode);
}

function normalizeMarkdownProseAndTables(raw: string): string {
  const lines = (raw ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const outLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    // Keep Markdown table rows single-line (no raw <br> artifacts, no line-breaking newlines inside row)
    if (trimmed.startsWith('|') && trimmed.includes('|')) {
      outLines.push(
        line
          .replace(/[ \t]*<br\s*\/?>[ \t]*/gi, ' ')
          .replace(/ {2,}/g, ' ')
      );
    } else {
      outLines.push(line.replace(/[ \t]*<br\s*\/?>[ \t]*/gi, '\n'));
    }
  }

  return outLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function exportStageMarkdown(
  approvedOutput: StageOutputPayload,
  headingTitle: string,
  baseFileName: string
): boolean {
  const sections: string[] = [];
  const hasTable =
    approvedOutput.table.columns.length > 0 && hasTableValues(approvedOutput.table);

  if (approvedOutput.mode === 'table' && hasTable) {
    sections.push(`# ${headingTitle}`);
    sections.push(tableToMarkdown(approvedOutput.table, { stripHtmlBreaks: true }));
    if (approvedOutput.notes?.trim()) {
      sections.push(`## Notes\n\n${normalizeMarkdownProseAndTables(approvedOutput.notes)}`);
    }
  } else if (approvedOutput.text.trim()) {
    const cleanText = normalizeMarkdownProseAndTables(approvedOutput.text);
    if (/^#\s+/.test(cleanText)) {
      sections.push(cleanText);
    } else {
      sections.push(`# ${headingTitle}\n\n${cleanText}`);
    }
    if (approvedOutput.notes?.trim()) {
      const cleanNotes = normalizeMarkdownProseAndTables(approvedOutput.notes);
      if (!cleanText.includes(cleanNotes)) {
        sections.push(`## Notes\n\n${cleanNotes}`);
      }
    }
  } else if (approvedOutput.notes?.trim()) {
    sections.push(`# ${headingTitle}\n\n${normalizeMarkdownProseAndTables(approvedOutput.notes)}`);
  } else {
    return false;
  }

  const markdownContent = sections.join('\n\n').trim() + '\n';
  const blob = new Blob([markdownContent], { type: 'text/markdown;charset=utf-8;' });
  const safeName = baseFileName.replace(/[^a-zA-Z0-9_-]/g, '_');
  triggerFileDownload(blob, `${safeName}.md`);
  return true;
}
