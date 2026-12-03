import React from 'react';

interface FormattedContentProps {
  content: string;
  variant?: 'prose' | 'cell' | 'notes';
  className?: string;
}

function normalizeHtmlBreaks(raw: string): string {
  return (raw ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]*<br\s*\/?>[ \t]*/gi, '\n');
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Parses inline Markdown (bold, italic, bold+italic, strikethrough, inline code, links, escaped chars)
 * into safe React nodes without dangerouslySetInnerHTML.
 * Preserves underscores inside identifiers such as agent_id or risk_score.
 */
function renderInlineMarkdown(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Order matters: code spans, links, bold+italic, bold, strikethrough, safe italic, escaped chars
  const tokenRegex =
    /(`[^`\n]+`)|(\[[^\]\n]+\]\([^)\n]+\))|(\*\*\*[^\n*](?:[^\n]*?[^\n*])?\*\*\*)|(\*\*[^\n*](?:[\s\S]*?[^\n*])?\*\*)|((?<![\w])__[^\n_](?:[^\n]*?[^\n_])?__(?![\w]))|(~~[^\n~]+~~)|((?<![*\w])\*[^\s*](?:[^\n*]*?[^\s*])?\*(?![*\w]))|((?<![\w])_[^\s_](?:[^\n_]*?[^\s_])?_(?![\w]))|(\\[|*_])/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}-${idx++}`;

    if (match[1]) {
      // Inline code
      nodes.push(
        <code
          key={key}
          className="px-1 py-0.5 rounded bg-slate-100 text-[#0F2547] font-mono text-[0.9em]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (match[2]) {
      // Link [label](url)
      const linkMatch = token.match(/^\[([^\]\n]+)\]\(([^)\n]+)\)$/);
      if (linkMatch && isSafeHttpUrl(linkMatch[2])) {
        nodes.push(
          <a
            key={key}
            href={linkMatch[2].trim()}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#1E3A8A] underline hover:text-[#0F2547]"
          >
            {renderInlineMarkdown(linkMatch[1], `${key}-lnk`)}
          </a>
        );
      } else if (linkMatch) {
        nodes.push(linkMatch[1]);
      } else {
        nodes.push(token);
      }
    } else if (match[3]) {
      // Bold + italic ***...***
      nodes.push(
        <strong key={key} className="font-semibold text-slate-950">
          <em>{renderInlineMarkdown(token.slice(3, -3), `${key}-bi`)}</em>
        </strong>
      );
    } else if (match[4] || match[5]) {
      // Bold **...** or __...__
      nodes.push(
        <strong key={key} className="font-semibold text-slate-950">
          {renderInlineMarkdown(token.slice(2, -2), `${key}-b`)}
        </strong>
      );
    } else if (match[6]) {
      // Strikethrough ~~...~~
      nodes.push(
        <del key={key} className="text-slate-500">
          {renderInlineMarkdown(token.slice(2, -2), `${key}-s`)}
        </del>
      );
    } else if (match[7] || match[8]) {
      // Italic *...* or _..._
      nodes.push(
        <em key={key} className="italic">
          {renderInlineMarkdown(token.slice(1, -1), `${key}-i`)}
        </em>
      );
    } else if (match[9]) {
      // Escaped char \| \* \_
      nodes.push(token.slice(1));
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function splitMarkdownTableRow(row: string): string[] {
  const stripped = row.trim().replace(/^\|/, '').replace(/\|$/, '');
  return stripped.split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, '|').trim());
}

function isMarkdownTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.includes('|') && /^\|?[\s:-]+(\|[\s:-]+)+\|?$/.test(trimmed);
}

export function FormattedContent({
  content,
  variant = 'prose',
  className = '',
}: FormattedContentProps) {
  const normalized = normalizeHtmlBreaks(content).trim();
  if (!normalized) return null;

  const lines = normalized.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockIdx = 0;

  const isCell = variant === 'cell';
  const isNotes = variant === 'notes';

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Skip blank lines
    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block ```
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <pre
          key={`blk-${blockIdx++}`}
          className="rounded-md bg-slate-100 border border-slate-200 px-3 py-2 text-xs font-mono text-slate-800 overflow-x-auto whitespace-pre"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Markdown table block
    if (
      i + 1 < lines.length &&
      trimmed.includes('|') &&
      isMarkdownTableSeparator(lines[i + 1])
    ) {
      const columns = splitMarkdownTableRow(trimmed);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().includes('|')) {
        const rowTrimmed = lines[i].trim();
        if (!isMarkdownTableSeparator(rowTrimmed)) {
          const parsed = splitMarkdownTableRow(rowTrimmed);
          rows.push(columns.map((_, colIdx) => parsed[colIdx] ?? ''));
        }
        i++;
      }

      blocks.push(
        <div
          key={`blk-${blockIdx++}`}
          className="overflow-x-auto border border-slate-200 rounded-md my-1"
        >
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-[#0F2547] text-white">
              <tr>
                {columns.map((col, colIdx) => (
                  <th
                    key={colIdx}
                    className="px-2.5 py-2 font-semibold border-r border-white/10 last:border-r-0"
                  >
                    {renderInlineMarkdown(col, `tbl-h-${blockIdx}-${colIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {rows.map((row, rowIdx) => (
                <tr key={rowIdx} className="align-top">
                  {row.map((cell, colIdx) => (
                    <td
                      key={colIdx}
                      className="px-2.5 py-2 text-slate-800 border-r border-slate-100 last:border-r-0"
                    >
                      <FormattedContent content={cell} variant="cell" />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Horizontal rule
    if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
      blocks.push(<hr key={`blk-${blockIdx++}`} className="border-slate-200 my-1.5" />);
      i++;
      continue;
    }

    // Headings # .. ######
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2];
      const headingClass = isCell
        ? 'font-semibold text-[#0F2547]'
        : level === 1
          ? 'text-base font-bold text-[#0F2547] pt-1'
          : level === 2
            ? 'text-sm font-bold text-[#0F2547] pt-1'
            : 'text-xs font-bold text-[#0F2547] uppercase tracking-wide pt-0.5';

      blocks.push(
        <div key={`blk-${blockIdx++}`} className={headingClass}>
          {renderInlineMarkdown(headingText, `h-${blockIdx}`)}
        </div>
      );
      i++;
      continue;
    }

    // Blockquote >
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={`blk-${blockIdx++}`}
          className="border-l-2 border-[#93C5FD] pl-3 text-slate-600 italic space-y-1"
        >
          {quoteLines.map((ql, qIdx) => (
            <div key={qIdx}>{renderInlineMarkdown(ql, `bq-${blockIdx}-${qIdx}`)}</div>
          ))}
        </blockquote>
      );
      continue;
    }

    // Unordered list (- , * , + , • )
    if (/^[-*+•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        const itemMatch = cur.match(/^[-*+•]\s+(.+)$/);
        if (itemMatch) {
          items.push(itemMatch[1]);
          i++;
        } else if (cur && !/^(?:#{1,6}\s|>\s|\d+[.)]\s|```|---+$)/.test(cur) && !cur.includes('|')) {
          // Continuation line inside list item if indented
          if (/^\s{2,}/.test(lines[i]) && items.length > 0) {
            items[items.length - 1] += `\n${cur}`;
            i++;
          } else {
            break;
          }
        } else {
          break;
        }
      }
      blocks.push(
        <ul
          key={`blk-${blockIdx++}`}
          className={`list-disc ${isCell ? 'pl-4 space-y-0.5' : 'pl-5 space-y-1'}`}
        >
          {items.map((item, itemIdx) => (
            <li key={itemIdx} className="leading-relaxed">
              {item.split('\n').map((sub, subIdx) => (
                <React.Fragment key={subIdx}>
                  {subIdx > 0 && <br />}
                  {renderInlineMarkdown(sub, `ul-${blockIdx}-${itemIdx}-${subIdx}`)}
                </React.Fragment>
              ))}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list (1. , 2. )
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: Array<{ num: string; text: string }> = [];
      while (i < lines.length) {
        const cur = lines[i].trim();
        const ordMatch = cur.match(/^(\d+)[.)]\s+(.+)$/);
        if (ordMatch) {
          items.push({ num: ordMatch[1], text: ordMatch[2] });
          i++;
        } else if (cur && /^\s{2,}/.test(lines[i]) && items.length > 0) {
          items[items.length - 1].text += `\n${cur}`;
          i++;
        } else {
          break;
        }
      }
      blocks.push(
        <ol
          key={`blk-${blockIdx++}`}
          className={`${isCell ? 'space-y-0.5' : 'space-y-1'}`}
        >
          {items.map((item, itemIdx) => (
            <li key={itemIdx} className="leading-relaxed flex items-start gap-1.5">
              <span className="font-mono text-[0.9em] text-slate-500 shrink-0 tabular-nums">
                {item.num}.
              </span>
              <span className="min-w-0">
                {item.text.split('\n').map((sub, subIdx) => (
                  <React.Fragment key={subIdx}>
                    {subIdx > 0 && <br />}
                    {renderInlineMarkdown(sub, `ol-${blockIdx}-${itemIdx}-${subIdx}`)}
                  </React.Fragment>
                ))}
              </span>
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Standard paragraph (collect consecutive lines until blank or special block)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const curRaw = lines[i];
      const cur = curRaw.trim();
      if (!cur) break;
      if (
        paraLines.length > 0 &&
        (/^(?:#{1,6}\s|[-*+•]\s|\d+[.)]\s|>\s|```|---+$|\*\*\*+$|___+$)/.test(cur) ||
          (i + 1 < lines.length && cur.includes('|') && isMarkdownTableSeparator(lines[i + 1])))
      ) {
        break;
      }
      paraLines.push(cur);
      i++;
    }

    blocks.push(
      <p key={`blk-${blockIdx++}`} className="leading-relaxed break-words">
        {paraLines.map((pLine, pIdx) => (
          <React.Fragment key={pIdx}>
            {pIdx > 0 && <br />}
            {renderInlineMarkdown(pLine, `p-${blockIdx}-${pIdx}`)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  const containerSpacing = isCell
    ? 'text-xs text-slate-800 space-y-1 break-words'
    : isNotes
      ? 'text-xs text-slate-700 space-y-2 break-words'
      : 'text-sm text-slate-800 space-y-2.5 break-words';

  return <div className={`${containerSpacing} ${className}`.trim()}>{blocks}</div>;
}
