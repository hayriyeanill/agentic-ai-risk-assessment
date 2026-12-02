export type StageId = 1 | 2 | 3 | 4 | 5;

export type StageStatus =
  | 'idle'
  | 'running'
  | 'draft'
  | 'approved'
  | 'invalidated'
  | 'error';

export type SupportedFileKind = 'pdf' | 'pptx' | 'png' | 'jpg';

export interface DynamicTableData {
  columns: string[];
  rows: string[][];
}

export interface StageOutputPayload {
  /** Primary output display/edit mode */
  mode: 'text' | 'table';
  /** Primary editable text/markdown representation */
  text: string;
  /** Primary editable dynamic table representation */
  table: DynamicTableData;
  /** Non-table explanatory notes / assumptions / disclaimers extracted alongside table */
  notes?: string;
  /** Stage 5 secondary section display/edit mode (Revised Risk Control Matrix) */
  secondaryMode?: 'text' | 'table';
  /** Stage 5 secondary editable text/markdown representation */
  secondaryText?: string;
  /** Stage 5 secondary editable dynamic table representation */
  secondaryTable?: DynamicTableData;
  /** Non-table notes for Stage 5 secondary section */
  secondaryNotes?: string;
  /** Raw unmodified response returned by Gemini */
  rawResponse?: string;
  /** ISO timestamp of last generation or edit */
  updatedAt?: string;
}

export interface StageState {
  id: StageId;
  status: StageStatus;
  /** Custom or config-loaded prompt text used for this stage */
  prompt: string;
  /** Working output (generated or currently edited by user) */
  output: StageOutputPayload;
  /** Canonical edited & approved output passed to downstream stages */
  approvedOutput: StageOutputPayload | null;
  /** Timestamp of last user approval */
  approvedAt?: string;
  /** Error message if last run failed */
  errorMessage?: string;
  /** Reason if stage approval was invalidated due to upstream change */
  invalidationReason?: string;
}

export interface PptxDiagramNode {
  id: string;
  name: string;
  kind: 'shape' | 'group' | 'picture' | 'table';
  geometry: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PptxDiagramConnection {
  id: string;
  name: string;
  geometry: string;
  fromNodeId?: string;
  fromNodeLabel?: string;
  toNodeId?: string;
  toNodeLabel?: string;
  arrowStart: string;
  arrowEnd: string;
  label?: string;
}

export interface ParsedPptxSlide {
  slideNumber: number;
  title: string;
  widthPx: number;
  heightPx: number;
  /** Self-contained SVG markup preserving shapes, connectors, arrows, text, and embedded images */
  svgMarkup: string;
  /** Optional rasterized PNG data URL generated on client from SVG for Gemini multimodal vision */
  rasterizedPngDataUrl?: string;
  nodes: PptxDiagramNode[];
  connections: PptxDiagramConnection[];
  tables: DynamicTableData[];
  /** Human-readable and machine-friendly structural summary of process flow & arrows */
  flowSummaryText: string;
}

export interface ParsedPptxDocument {
  slideCount: number;
  slideWidthPx: number;
  slideHeightPx: number;
  slides: ParsedPptxSlide[];
}

export interface UploadedProcessDocument {
  id: string;
  fileName: string;
  fileKind: SupportedFileKind;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  /** Object URL or Data URL for browser preview (PNG/JPG/PDF) */
  previewUrl?: string;
  /** Base64 file bytes (without data URI prefix) for PNG/JPG/PDF sent to Gemini */
  base64Data?: string;
  /** Structured + visual parsed PPTX slides preserving diagrams, arrows, and connections */
  pptxData?: ParsedPptxDocument;
}

export interface ApprovedStageInputItem {
  stageId: StageId;
  stageTitle: string;
  outputLabel: string;
  serializedText: string;
}

export interface AnalyzeStageRequest {
  stageId: StageId;
  prompt: string;
  /** All required approved upstream stage outputs mapped by data-flow dependencies */
  approvedInputs: ApprovedStageInputItem[];
  document?: {
    fileName: string;
    fileKind: SupportedFileKind;
    mimeType: string;
    base64Data?: string;
    pptxSlides?: Array<{
      slideNumber: number;
      title: string;
      flowSummaryText: string;
      rasterizedPngBase64?: string;
    }>;
  } | null;
}

export interface AnalyzeStageResponse {
  rawText: string;
  detectedMode: 'text' | 'table';
  parsedTable?: DynamicTableData;
  notes?: string;
  secondarySection?: {
    rawText: string;
    detectedMode: 'text' | 'table';
    parsedTable?: DynamicTableData;
    notes?: string;
  };
}
