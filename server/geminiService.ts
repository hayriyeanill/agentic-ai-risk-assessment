import { GoogleGenAI, ThinkingLevel, type Part } from '@google/genai';
import { STAGE_PROMPTS_CONFIG } from '../src/config/stagePrompts.ts';
import type {
  AnalyzeStageRequest,
  AnalyzeStageResponse,
  DynamicTableData,
} from '../src/types/workflow.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === '' || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Please check your environment variables.'
    );
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface ExtractedTableBlock {
  table: DynamicTableData;
  startLineIdx: number;
  endLineIdx: number;
}

function extractAllMarkdownTables(markdown: string): {
  tables: ExtractedTableBlock[];
  nonTableNotes: string;
} {
  const lines = markdown.split('\n');
  const tables: ExtractedTableBlock[] = [];
  const consumedLines = new Set<number>();

  for (let i = 0; i < lines.length - 1; i++) {
    const headerLine = lines[i].trim();
    const sepLine = lines[i + 1].trim();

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
          .map((cell) => cell.trim());

      const columns = splitRow(headerLine);
      if (columns.length < 2) continue;

      const rows: string[][] = [];
      consumedLines.add(i);
      consumedLines.add(i + 1);

      let j = i + 2;
      while (j < lines.length && lines[j].trim().includes('|')) {
        const trimmedRow = lines[j].trim();
        if (/^\|?[\s:-]+(\|[\s:-]+)+\|?$/.test(trimmedRow)) {
          consumedLines.add(j);
          j++;
          continue;
        }
        const parsed = splitRow(trimmedRow);
        const normalized = columns.map((_, idx) => parsed[idx] ?? '');
        rows.push(normalized);
        consumedLines.add(j);
        j++;
      }

      tables.push({
        table: { columns, rows },
        startLineIdx: i,
        endLineIdx: j - 1,
      });
      i = j - 1;
    }
  }

  const remainingLines = lines.filter((_, idx) => !consumedLines.has(idx));
  const nonTableNotes = remainingLines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { tables, nonTableNotes };
}

function tryParseJsonTable(raw: string): DynamicTableData | undefined {
  const trimmed = raw.trim();
  const codeBlockMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = codeBlockMatch ? codeBlockMatch[1].trim() : trimmed;

  if (!candidate.startsWith('[') && !candidate.startsWith('{')) return undefined;

  try {
    const parsed = JSON.parse(candidate);
    if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === 'object') {
      const columns = Array.from(
        new Set(parsed.flatMap((row) => Object.keys(row as Record<string, unknown>)))
      );
      if (columns.length === 0) return undefined;
      const rows = parsed.map((row) =>
        columns.map((col) => {
          const val = (row as Record<string, unknown>)[col];
          return val === null || val === undefined ? '' : String(val);
        })
      );
      return { columns, rows };
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function splitStage5Sections(rawText: string): {
  primaryText: string;
  secondaryText: string;
} {
  const output2Regex =
    /(?:^|\n)\s*(?:#{1,4}\s*|\*{2})?(?:Output\s*2\s*[—–\-:]\s*Revised\s+Risk\s+Control\s+Matrix|Revised\s+Risk\s+Control\s+Matrix)(?:\*{2})?\s*:?\s*(?:\n|$)/i;

  const match = rawText.match(output2Regex);
  if (match && typeof match.index === 'number') {
    const primaryText = rawText
      .slice(0, match.index)
      .replace(
        /(?:^|\n)\s*(?:#{1,4}\s*|\*{2})?Output\s*1\s*[—–\-:]\s*Validation\s+Report(?:\*{2})?\s*:?\s*(?:\n|$)/i,
        '\n'
      )
      .trim();
    const secondaryText = rawText.slice(match.index + match[0].length).trim();
    return {
      primaryText: primaryText || rawText,
      secondaryText,
    };
  }

  return {
    primaryText: rawText,
    secondaryText: '',
  };
}

function buildBoundPromptText(req: AnalyzeStageRequest): string {
  const stageConfig = STAGE_PROMPTS_CONFIG[req.stageId];
  let promptText = req.prompt.trim();

  if (req.stageId === 1) {
    const docSummary = req.document
      ? `Uploaded File: ${req.document.fileName} (${req.document.fileKind.toUpperCase()}). The process map is provided as the attached visual/document payload.`
      : 'The process map is attached.';

    if (promptText.includes(stageConfig.inputPlaceholderToken)) {
      promptText = promptText.replace(stageConfig.inputPlaceholderToken, docSummary);
    } else if (/\[Insert the enterprise process map[^\]]+\]/i.test(promptText)) {
      promptText = promptText.replace(/\[Insert the enterprise process map[^\]]+\]/i, docSummary);
    } else {
      promptText += `\n\nPROCESS MAP TO BE REVIEWED:\n${docSummary}`;
    }
    return promptText;
  }

  // Stages 2..5: bind approved upstream outputs automatically into prompt reference placeholders
  const formattedApprovedInputs = req.approvedInputs
    .map(
      (item) =>
        `### ${item.outputLabel} (Stage ${item.stageId}: ${item.stageTitle} — Approved Output)\n${item.serializedText}`
    )
    .join('\n\n');

  if (promptText.includes(stageConfig.inputPlaceholderToken)) {
    promptText = promptText.replace(
      stageConfig.inputPlaceholderToken,
      formattedApprovedInputs
    );
  } else if (/\[Insert the [^\]]+from Stage \d[^\]]*\]/i.test(promptText)) {
    promptText = promptText.replace(
      /\[Insert the [^\]]+from Stage \d[^\]]*\]/i,
      formattedApprovedInputs
    );
  } else {
    promptText += `\n\nAPPROVED UPSTREAM STAGE OUTPUTS:\n${formattedApprovedInputs}`;
  }

  return promptText;
}

export async function analyzeStageWithGemini(
  req: AnalyzeStageRequest
): Promise<AnalyzeStageResponse> {
  if (!req.prompt || !req.prompt.trim()) {
    throw new Error(
      'The analysis prompt for this stage is not defined yet. Please enter a prompt first.'
    );
  }

  const ai = getGeminiClient();
  const parts: Part[] = [];

  // 1. Bind approved inputs directly into the stage prompt
  const boundPrompt = buildBoundPromptText(req);
  parts.push({ text: boundPrompt });

  // 2. Attach uploaded process map document when Stage 1
  if (req.document && req.stageId === 1) {
    if (
      (req.document.fileKind === 'png' ||
        req.document.fileKind === 'jpg' ||
        req.document.fileKind === 'pdf') &&
      req.document.base64Data
    ) {
      parts.push({
        inlineData: {
          mimeType: req.document.mimeType,
          data: req.document.base64Data,
        },
      });
    }

    if (req.document.fileKind === 'pptx' && req.document.pptxSlides?.length) {
      for (const slide of req.document.pptxSlides) {
        parts.push({
          text: `--- PPTX Slide ${slide.slideNumber}: ${slide.title} (Diagram Elements, Arrows, and Connections) ---\n${slide.flowSummaryText}`,
        });
        if (slide.rasterizedPngBase64) {
          parts.push({
            inlineData: {
              mimeType: 'image/png',
              data: slide.rasterizedPngBase64,
            },
          });
        }
      }
    }
  }

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: { parts },
    config: {
      systemInstruction:
        'Follow the user-provided stage instructions, analysis rules, and requested output format (text or Markdown table with the exact specified columns) faithfully. Generate all outputs strictly in English.',
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.HIGH,
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error(
      'Gemini API returned an empty response. Please check your prompt and input and try again.'
    );
  }

  // Stage 5: Dual outputs (Output 1 — Validation Report + Output 2 — Revised Risk Control Matrix)
  if (req.stageId === 5) {
    const { primaryText, secondaryText } = splitStage5Sections(rawText);
    const primaryExtracted = extractAllMarkdownTables(primaryText);
    const secondaryExtracted = extractAllMarkdownTables(secondaryText);

    let primaryTable =
      tryParseJsonTable(primaryText) || primaryExtracted.tables[0]?.table;
    let secondaryTable =
      tryParseJsonTable(secondaryText) || secondaryExtracted.tables[0]?.table;

    // Fallback: if Gemini placed both tables without the explicit Output 2 heading
    if (!secondaryTable && primaryExtracted.tables.length >= 2) {
      primaryTable = primaryExtracted.tables[0].table;
      secondaryTable = primaryExtracted.tables[1].table;
    }

    return {
      rawText: primaryText,
      detectedMode: primaryTable ? 'table' : 'text',
      parsedTable: primaryTable,
      notes: primaryExtracted.nonTableNotes || undefined,
      secondarySection: {
        rawText: secondaryText || rawText,
        detectedMode: secondaryTable ? 'table' : 'text',
        parsedTable: secondaryTable,
        notes: secondaryExtracted.nonTableNotes || undefined,
      },
    };
  }

  // Stage 1: Prose text (200-300 words)
  if (req.stageId === 1) {
    return {
      rawText,
      detectedMode: 'text',
    };
  }

  // Stages 2, 3, 4: Tabular outputs + accompanying notes (e.g., justifications / assumptions)
  const extracted = extractAllMarkdownTables(rawText);
  const parsedTable = tryParseJsonTable(rawText) || extracted.tables[0]?.table;

  return {
    rawText,
    detectedMode: parsedTable ? 'table' : 'text',
    parsedTable,
    notes: extracted.nonTableNotes || undefined,
  };
}
