import { FileText, Plus, Table2, Trash2 } from 'lucide-react';
import type { DynamicTableData } from '../types/workflow';
import { markdownToTable, tableToMarkdown } from '../utils/documentUtils';
import { FormattedContent } from './FormattedContent';

interface DynamicOutputEditorProps {
  title: string;
  mode: 'text' | 'table';
  text: string;
  table: DynamicTableData;
  notes?: string;
  isEditing: boolean;
  emptyPlaceholder: string;
  onChangeMode: (nextMode: 'text' | 'table') => void;
  onChangeText: (nextText: string) => void;
  onChangeTable: (nextTable: DynamicTableData) => void;
  onChangeNotes?: (nextNotes: string) => void;
  headerActionSlot?: React.ReactNode;
}

function getColumnWidthClass(colName: string): string {
  const lower = colName.toLowerCase();
  if (
    lower.includes('id') ||
    lower === 'priority' ||
    lower === 'probability' ||
    lower === 'impact' ||
    lower === 'control type' ||
    lower.includes('human verification')
  ) {
    return 'min-w-[110px] max-w-[180px]';
  }
  if (
    lower === 'field' ||
    lower === 'risk category' ||
    lower === 'suggested owner' ||
    lower === 'control status' ||
    lower === 'audit evidence'
  ) {
    return 'min-w-[160px] max-w-[260px]';
  }
  return 'min-w-[220px] max-w-[380px]';
}

export function DynamicOutputEditor({
  title,
  mode,
  text,
  table,
  notes,
  isEditing,
  emptyPlaceholder,
  onChangeMode,
  onChangeText,
  onChangeTable,
  onChangeNotes,
  headerActionSlot,
}: DynamicOutputEditorProps) {
  const hasText = text.trim().length > 0;
  const hasTableColumns = table.columns.length > 0;
  const hasNotes = (notes?.trim().length ?? 0) > 0;
  const isEmpty = !hasText && !hasTableColumns;

  const handleModeSwitch = (targetMode: 'text' | 'table') => {
    if (targetMode === mode) return;
    if (targetMode === 'table' && hasText && (isEditing || table.rows.length === 0)) {
      const parsed = markdownToTable(text);
      if (parsed) {
        onChangeTable(parsed);
      } else if (table.columns.length === 0) {
        onChangeTable({
          columns: ['Column 1', 'Column 2'],
          rows: text
            .split('\n')
            .filter((l) => l.trim().length > 0)
            .map((line) => [line.trim(), '']),
        });
      }
    } else if (
      targetMode === 'text' &&
      hasTableColumns &&
      table.rows.length > 0 &&
      (isEditing || !hasText)
    ) {
      const md = tableToMarkdown(table);
      const combined = hasNotes ? `${md}\n\n${notes?.trim()}` : md;
      onChangeText(combined);
    }
    onChangeMode(targetMode);
  };

  const handleAddColumn = () => {
    const nextIdx = table.columns.length + 1;
    const nextColumns = [...table.columns, `New Column ${nextIdx}`];
    const nextRows =
      table.rows.length > 0
        ? table.rows.map((r) => [...r, ''])
        : [nextColumns.map(() => '')];
    onChangeTable({ columns: nextColumns, rows: nextRows });
  };

  const handleRemoveColumn = (colIdx: number) => {
    if (table.columns.length <= 1) return;
    const nextColumns = table.columns.filter((_, i) => i !== colIdx);
    const nextRows = table.rows.map((r) => r.filter((_, i) => i !== colIdx));
    onChangeTable({ columns: nextColumns, rows: nextRows });
  };

  const handleColumnHeaderChange = (colIdx: number, val: string) => {
    const nextColumns = table.columns.map((c, i) => (i === colIdx ? val : c));
    onChangeTable({ ...table, columns: nextColumns });
  };

  const handleAddRow = () => {
    const cols = table.columns.length > 0 ? table.columns : ['Column 1', 'Column 2'];
    const nextRows = [...table.rows, cols.map(() => '')];
    onChangeTable({ columns: cols, rows: nextRows });
  };

  const handleRemoveRow = (rowIdx: number) => {
    const nextRows = table.rows.filter((_, i) => i !== rowIdx);
    onChangeTable({ ...table, rows: nextRows });
  };

  const handleCellChange = (rowIdx: number, colIdx: number, val: string) => {
    const nextRows = table.rows.map((row, rIdx) => {
      if (rIdx !== rowIdx) return row;
      return table.columns.map((_, cIdx) => (cIdx === colIdx ? val : row[cIdx] ?? ''));
    });
    onChangeTable({ ...table, rows: nextRows });
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      {/* Sub-header */}
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h4 className="text-sm font-semibold text-[#0F2547]">{title}</h4>
          {isEditing && (
            <span className="text-xs font-medium text-[#854D0E] bg-[#FEFCE8] border border-[#FDE68A] px-2 py-0.5 rounded">
              Edit Mode Active
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {headerActionSlot}

          <div
            role="tablist"
            aria-label={`${title} view format`}
            className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-md"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'text'}
              onClick={() => handleModeSwitch('text')}
              className={`px-2.5 py-1 text-xs font-medium rounded flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                mode === 'text'
                  ? 'bg-white text-[#0F2547] shadow-2xs'
                  : 'text-slate-600 hover:text-[#0F2547]'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Text</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'table'}
              onClick={() => handleModeSwitch('table')}
              className={`px-2.5 py-1 text-xs font-medium rounded flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                mode === 'table'
                  ? 'bg-white text-[#0F2547] shadow-2xs'
                  : 'text-slate-600 hover:text-[#0F2547]'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              <span>Table</span>
            </button>
          </div>
        </div>
      </div>

      {/* Content Area */}
      <div className="p-4">
        {isEmpty && !isEditing ? (
          <div className="py-8 text-center text-sm text-slate-500">
            {emptyPlaceholder}
          </div>
        ) : mode === 'text' ? (
          isEditing ? (
            <textarea
              value={text}
              onChange={(e) => onChangeText(e.target.value)}
              rows={12}
              placeholder="Edit the output text here..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-3 text-sm text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
            />
          ) : hasText ? (
            <div className="font-sans max-h-[560px] overflow-y-auto pr-1">
              <FormattedContent content={text} variant="prose" />
            </div>
          ) : (
            <div className="py-8 text-center text-sm text-slate-500">
              {emptyPlaceholder}
            </div>
          )
        ) : (
          <div className="space-y-4">
            {isEditing && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleAddRow}
                  className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 bg-white text-[#0F2547] hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Row</span>
                </button>
                <button
                  type="button"
                  onClick={handleAddColumn}
                  className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 bg-white text-[#0F2547] hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Column</span>
                </button>
              </div>
            )}

            {table.columns.length === 0 ? (
              <div className="py-6 text-center text-sm text-slate-500">
                No table columns are defined yet. Click the Edit button to add rows or columns.
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-sm text-left border-collapse">
                  <thead className="bg-[#0F2547] text-white">
                    <tr>
                      <th className="px-3 py-2.5 text-xs font-mono font-medium w-10 text-center border-r border-white/10">
                        #
                      </th>
                      {table.columns.map((col, colIdx) => (
                        <th
                          key={colIdx}
                          className={`px-3 py-2.5 text-xs font-semibold border-r border-white/10 last:border-r-0 ${getColumnWidthClass(
                            col
                          )}`}
                        >
                          {isEditing ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={col}
                                onChange={(e) =>
                                  handleColumnHeaderChange(colIdx, e.target.value)
                                }
                                className="w-full bg-white/15 text-white placeholder-slate-300 rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-white"
                              />
                              {table.columns.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveColumn(colIdx)}
                                  title="Delete Column"
                                  className="text-slate-300 hover:text-rose-300 shrink-0"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          ) : (
                            col
                          )}
                        </th>
                      ))}
                      {isEditing && (
                        <th className="px-2 py-2.5 w-10 text-center text-xs font-medium">
                          Delete
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {table.rows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={table.columns.length + (isEditing ? 2 : 1)}
                          className="px-4 py-6 text-center text-xs text-slate-500"
                        >
                          {emptyPlaceholder}
                        </td>
                      </tr>
                    ) : (
                      table.rows.map((row, rowIdx) => (
                        <tr key={rowIdx} className="hover:bg-slate-50/70 align-top">
                          <td className="px-3 py-2.5 text-xs font-mono tabular-nums text-slate-400 text-center border-r border-slate-100">
                            {rowIdx + 1}
                          </td>
                          {table.columns.map((col, colIdx) => {
                            const cellVal = row[colIdx] ?? '';
                            return (
                              <td
                                key={colIdx}
                                className={`px-3 py-2.5 text-slate-800 border-r border-slate-100 last:border-r-0 ${getColumnWidthClass(
                                  col
                                )}`}
                              >
                                {isEditing ? (
                                  <textarea
                                    value={cellVal}
                                    onChange={(e) =>
                                      handleCellChange(rowIdx, colIdx, e.target.value)
                                    }
                                    rows={2}
                                    className="w-full rounded border border-slate-300 px-2 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#0F2547]"
                                  />
                                ) : cellVal.trim().length > 0 ? (
                                  <FormattedContent content={cellVal} variant="cell" />
                                ) : (
                                  <span className="text-slate-300 text-xs">—</span>
                                )}
                              </td>
                            );
                          })}
                          {isEditing && (
                            <td className="px-2 py-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => handleRemoveRow(rowIdx)}
                                title="Delete Row"
                                className="p-1 text-slate-400 hover:text-rose-600 transition-colors"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Notes / Assumptions / Verification Notes */}
            {(hasNotes || (isEditing && onChangeNotes)) && (
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 space-y-1.5">
                <div className="text-xs font-semibold text-[#0F2547]">
                  Additional Notes, Justifications, and Assumptions
                </div>
                {isEditing && onChangeNotes ? (
                  <textarea
                    value={notes ?? ''}
                    onChange={(e) => onChangeNotes(e.target.value)}
                    rows={3}
                    placeholder="Justifications, assumptions, or human verification notes..."
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#0F2547]"
                  />
                ) : (
                  <FormattedContent content={notes ?? ''} variant="notes" />
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
