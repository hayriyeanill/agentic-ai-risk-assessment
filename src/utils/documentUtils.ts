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

export function tableToMarkdown(table: DynamicTableData): string {
  if (!table.columns.length) return '';
  const escapeCell = (val: string) =>
    (val ?? '').replace(/\n/g, ' ').replace(/\|/g, '\\|').trim();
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
          .split('|')
          .map((c) => c.trim());

      const columns = splitRow(headerLine);
      if (columns.length < 1) continue;

      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].includes('|')) {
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

function hasTableValues(table: DynamicTableData | undefined): boolean {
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

function escapeCsvCell(value: string): string {
  const str = value ?? '';
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportMatrixToCsv(
  table: DynamicTableData,
  fallbackText: string,
  baseFileName = 'revised_risk_control_matrix'
): boolean {
  let targetTable = table;
  if ((!targetTable.columns.length || !targetTable.rows.length) && fallbackText.trim()) {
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
    const lines = fallbackText.split('\n').filter((l) => l.trim().length > 0);
    csvContent = ['Content', ...lines.map(escapeCsvCell)].join('\r\n');
  } else {
    return false;
  }

  // UTF-8 BOM for clean Unicode rendering in Excel
  const bom = '\uFEFF';
  const blob = new Blob([bom + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const safeName = baseFileName.replace(/[^a-zA-Z0-9_-]/g, '_');
  link.setAttribute('download', `${safeName}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}
