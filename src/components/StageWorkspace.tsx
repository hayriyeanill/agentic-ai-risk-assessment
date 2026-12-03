import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  FileCheck2,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { STAGE_PROMPTS_CONFIG } from '../config/stagePrompts';
import type {
  DynamicTableData,
  StageId,
  StageOutputPayload,
  StageState,
  UploadedProcessDocument,
} from '../types/workflow';
import {
  exportStageCsv,
  exportStageMarkdown,
  hasStageOutputContent,
  serializeOutputForNextStage,
} from '../utils/documentUtils';
import { DynamicOutputEditor } from './DynamicOutputEditor';
import { FormattedContent } from './FormattedContent';

interface StageWorkspaceProps {
  stage: StageState;
  allStages: Record<StageId, StageState>;
  uploadedDocument: UploadedProcessDocument | null;
  onChangePrompt: (stageId: StageId, prompt: string) => void;
  onResetPromptToConfig: (stageId: StageId) => void;
  onRunStage: (stageId: StageId, isRegenerate: boolean) => void;
  onUpdateOutput: (stageId: StageId, nextOutput: StageOutputPayload) => void;
  onChangeOutputMode: (
    stageId: StageId,
    nextMode: 'text' | 'table',
    isSecondary?: boolean
  ) => void;
  onApproveAndContinue: (stageId: StageId) => void;
  onJumpToStage: (stageId: StageId) => void;
}

const STAGE_EXPORT_META: Record<
  StageId,
  {
    buttonLabel: string;
    fileName: string;
    headingTitle: string;
    format: 'md' | 'csv';
    successMessage: string;
  }
> = {
  1: {
    buttonLabel: 'Export Markdown (.md)',
    fileName: 'stage_1_scenario_definition',
    headingTitle: 'Stage 1 — Scenario Definition',
    format: 'md',
    successMessage: 'Scenario Definition has been downloaded as Markdown (.md).',
  },
  2: {
    buttonLabel: 'Export CSV (.csv)',
    fileName: 'stage_2_scenario_metadata_card',
    headingTitle: 'Stage 2 — Scenario Metadata Card',
    format: 'csv',
    successMessage: 'Scenario Metadata Card has been downloaded as CSV (.csv).',
  },
  3: {
    buttonLabel: 'Export CSV (.csv)',
    fileName: 'stage_3_risk_register',
    headingTitle: 'Stage 3 — Risk Register',
    format: 'csv',
    successMessage: 'Risk Register has been downloaded as CSV (.csv).',
  },
  4: {
    buttonLabel: 'Export CSV (.csv)',
    fileName: 'stage_4_risk_control_matrix',
    headingTitle: 'Stage 4 — Risk–Control–Action Matrix',
    format: 'csv',
    successMessage: 'Risk–Control–Action Matrix has been downloaded as CSV (.csv).',
  },
  5: {
    buttonLabel: 'Export Markdown (.md)',
    fileName: 'stage_5_validation_report',
    headingTitle: 'Stage 5 — Validation Report',
    format: 'md',
    successMessage: 'Validation Report has been downloaded as Markdown (.md).',
  },
};

export function StageWorkspace({
  stage,
  allStages,
  uploadedDocument,
  onChangePrompt,
  onResetPromptToConfig,
  onRunStage,
  onUpdateOutput,
  onChangeOutputMode,
  onApproveAndContinue,
  onJumpToStage,
}: StageWorkspaceProps) {
  const config = STAGE_PROMPTS_CONFIG[stage.id];
  const [isEditingOutput, setIsEditingOutput] = useState(false);
  const [showFullInputPreview, setShowFullInputPreview] = useState(true);
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);

  useEffect(() => {
    setIsEditingOutput(false);
    setExportFeedback(null);
  }, [stage.id]);

  // Check required upstream stages defined in STAGE_PROMPTS_CONFIG[stage.id].requiredUpstreamStageIds
  const unapprovedUpstreamIds = config.requiredUpstreamStageIds.filter((upId) => {
    const upStage = allStages[upId];
    return upStage.status !== 'approved' || !upStage.approvedOutput;
  });

  const isPrerequisiteMet =
    stage.id === 1
      ? Boolean(uploadedDocument)
      : unapprovedUpstreamIds.length === 0;

  const isRunning = stage.status === 'running';
  const hasPrompt = stage.prompt.trim().length > 0;
  const hasOutput = hasStageOutputContent(stage.output, config.isDualOutput);
  const isApproved = stage.status === 'approved' && Boolean(stage.approvedOutput);

  const handlePrimaryModeChange = (mode: 'text' | 'table') => {
    onChangeOutputMode(stage.id, mode, false);
  };

  const handlePrimaryTextChange = (text: string) => {
    onUpdateOutput(stage.id, {
      ...stage.output,
      text,
      updatedAt: new Date().toISOString(),
    });
  };

  const handlePrimaryTableChange = (table: DynamicTableData) => {
    onUpdateOutput(stage.id, {
      ...stage.output,
      table,
      updatedAt: new Date().toISOString(),
    });
  };

  const handlePrimaryNotesChange = (notes: string) => {
    onUpdateOutput(stage.id, {
      ...stage.output,
      notes,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSecondaryModeChange = (secondaryMode: 'text' | 'table') => {
    onChangeOutputMode(stage.id, secondaryMode, true);
  };

  const handleSecondaryTextChange = (secondaryText: string) => {
    onUpdateOutput(stage.id, {
      ...stage.output,
      secondaryText,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSecondaryTableChange = (secondaryTable: DynamicTableData) => {
    onUpdateOutput(stage.id, {
      ...stage.output,
      secondaryTable,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSecondaryNotesChange = (secondaryNotes: string) => {
    onUpdateOutput(stage.id, {
      ...stage.output,
      secondaryNotes,
      updatedAt: new Date().toISOString(),
    });
  };

  const showFeedback = (message: string) => {
    setExportFeedback(message);
    setTimeout(() => setExportFeedback(null), 4000);
  };

  const handleExportPrimary = () => {
    if (!isApproved || !stage.approvedOutput) {
      showFeedback('Please approve this stage before exporting.');
      return;
    }

    const meta = STAGE_EXPORT_META[stage.id];
    const exported =
      meta.format === 'md'
        ? exportStageMarkdown(stage.approvedOutput, meta.headingTitle, meta.fileName)
        : exportStageCsv(stage.approvedOutput, meta.fileName, false);

    if (!exported) {
      showFeedback('There is no approved output data available to export yet.');
    } else {
      showFeedback(meta.successMessage);
    }
  };

  const handleExportStage5MatrixCsv = () => {
    if (!isApproved || !stage.approvedOutput) {
      showFeedback('Please approve Stage 5 before exporting.');
      return;
    }

    const exported = exportStageCsv(
      stage.approvedOutput,
      'stage_5_revised_risk_control_matrix',
      true
    );
    if (!exported) {
      showFeedback('There is no approved matrix data available to export yet.');
    } else {
      showFeedback('Revised Risk Control Matrix has been downloaded as CSV (.csv).');
    }
  };

  const primaryMeta = STAGE_EXPORT_META[stage.id];

  const renderExportButton = (
    label: string,
    onClick: () => void,
    disabledTitle = 'Approve this stage to export the finalized output'
  ) => (
    <div className="flex items-center gap-2">
      {!isApproved && hasOutput && (
        <span className="text-[11px] text-slate-500 hidden sm:inline">
          Approve to export
        </span>
      )}
      <button
        type="button"
        onClick={onClick}
        disabled={!isApproved || isRunning}
        title={isApproved ? label : disabledTitle}
        className="px-3 py-1.5 text-xs font-semibold rounded-md bg-[#0F2547] text-white hover:bg-[#163360] disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5" />
        <span>{label}</span>
      </button>
    </div>
  );

  return (
    <section
      aria-label={`Stage ${config.stepNumber}: ${config.title}`}
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      {/* Navy Stage Header */}
      <div className="bg-[#0F2547] px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 text-xs text-slate-300 font-mono tabular-nums">
            <span>STAGE 0{config.stepNumber} / 05</span>
            <span aria-hidden="true">·</span>
            <span>
              {stage.status === 'approved'
                ? 'Approved'
                : stage.status === 'invalidated'
                  ? 'Approval Invalidated'
                  : stage.status === 'draft'
                    ? 'Pending Review and Approval'
                    : stage.status === 'running'
                      ? 'Gemini Analysis Running'
                      : stage.status === 'error'
                        ? 'Error'
                        : 'Not Started'}
            </span>
          </div>
          <h2 className="text-lg font-bold text-white mt-0.5 tracking-tight">
            {config.title}
          </h2>
          <p className="text-xs text-slate-300 mt-1 max-w-3xl">{config.description}</p>
        </div>

        {/* Approval timestamp if approved */}
        {stage.status === 'approved' && stage.approvedAt && (
          <div className="bg-[#F0FDF4] border border-[#BBF7D0] text-[#166534] rounded-lg px-3.5 py-2 text-xs font-medium flex items-center gap-2 shrink-0">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <div>
              <div>Approved by User</div>
              <div className="font-mono text-[11px] tabular-nums opacity-85">
                {new Date(stage.approvedAt).toLocaleTimeString('en-US', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Invalidation Banner */}
      {stage.status === 'invalidated' && (
        <div
          role="status"
          className="mx-6 mt-5 rounded-lg border border-[#FCD34D] bg-[#FEFCE8] px-4 py-3 flex items-start gap-3 text-sm text-[#854D0E]"
        >
          <AlertTriangle className="h-4 w-4 text-[#B45309] mt-0.5 shrink-0" />
          <div>
            <div className="font-semibold">
              The previous approval for this stage has been invalidated
            </div>
            <p className="text-xs mt-0.5 leading-relaxed">
              {stage.invalidationReason ||
                'Because an earlier stage output was edited or regenerated, this stage must be re-run and re-approved.'}
            </p>
          </div>
        </div>
      )}

      {/* Error Banner */}
      {stage.status === 'error' && stage.errorMessage && (
        <div
          role="alert"
          className="mx-6 mt-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 flex items-start gap-3 text-sm text-rose-800"
        >
          <AlertCircle className="h-4 w-4 text-rose-600 mt-0.5 shrink-0" />
          <div>
            <div className="font-semibold">Analysis Could Not Be Run</div>
            <p className="text-xs mt-0.5">{stage.errorMessage}</p>
          </div>
        </div>
      )}

      <div className="p-6 space-y-6">
        {/* 1. INPUT SECTION */}
        <div className="rounded-lg border border-[#BFDBFE] bg-[#EFF6FF]/40 overflow-hidden">
          <div className="px-4 py-3 bg-[#EFF6FF] border-b border-[#BFDBFE] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <FileCheck2 className="h-4 w-4 text-[#1E3A8A]" />
              <h3 className="text-sm font-semibold text-[#0F2547]">
                Input — {config.inputSourceLabel}
              </h3>
            </div>
            {stage.id > 1 && isPrerequisiteMet && (
              <button
                type="button"
                onClick={() => setShowFullInputPreview((p) => !p)}
                className="text-xs font-medium text-[#1E3A8A] hover:underline whitespace-nowrap shrink-0"
              >
                {showFullInputPreview ? 'Hide Input' : 'Show Input'}
              </button>
            )}
          </div>

          <div className="p-4">
            {stage.id === 1 ? (
              uploadedDocument ? (
                <div className="text-sm text-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-[#0F2547]">
                      {uploadedDocument.fileName}
                    </span>
                    <span className="text-slate-500 text-xs ml-2">
                      ({uploadedDocument.fileKind.toUpperCase()}
                      {uploadedDocument.pptxData
                        ? ` · ${uploadedDocument.pptxData.slideCount} ${
                            uploadedDocument.pptxData.slideCount === 1 ? 'slide' : 'slides'
                          } · diagram and arrow connections ready`
                        : ''}
                      )
                    </span>
                  </div>
                  <span className="text-xs font-medium text-[#166534] bg-[#F0FDF4] border border-[#BBF7D0] px-2.5 py-1 rounded">
                    Ready for Analysis
                  </span>
                </div>
              ) : (
                <div className="rounded-md border border-[#FDE68A] bg-[#FEFCE8] px-3.5 py-2.5 text-xs text-[#854D0E] flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    No process map document has been uploaded yet. Upload a PDF, PPTX, PNG, or JPG file in the panel above.
                  </span>
                </div>
              )
            ) : isPrerequisiteMet ? (
              showFullInputPreview ? (
                <div className="space-y-3">
                  {config.requiredUpstreamStageIds.map((upId) => {
                    const upStage = allStages[upId];
                    const upConfig = STAGE_PROMPTS_CONFIG[upId];
                    const serialized = upStage.approvedOutput
                      ? serializeOutputForNextStage(upStage.approvedOutput)
                      : '';
                    return (
                      <div key={upId} className="space-y-1.5">
                        <div className="text-xs text-[#1E3A8A] font-semibold flex items-center justify-between gap-2">
                          <span>
                            Stage {upId}: {upConfig.outputSectionTitle} (Latest User-Approved Version)
                          </span>
                          <span className="text-[11px] font-mono text-[#166534]">
                            Approved
                          </span>
                        </div>
                        <div className="bg-white border border-[#BFDBFE] rounded-md p-3.5 max-h-56 overflow-y-auto">
                          {serialized ? (
                            <FormattedContent content={serialized} variant="notes" />
                          ) : (
                            <span className="text-xs text-slate-400">
                              (Empty approved output)
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-slate-600">
                  Approved outputs from{' '}
                  {config.requiredUpstreamStageIds
                    .map((id) => `Stage ${id} (${STAGE_PROMPTS_CONFIG[id].outputSectionTitle})`)
                    .join(' + ')}{' '}
                  are automatically bound as input.
                </p>
              )
            ) : (
              <div className="rounded-md border border-[#FDE68A] bg-[#FEFCE8] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs text-[#854D0E]">
                  <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                  <div>
                    <span className="font-semibold block">
                      Required upstream stage approvals are pending
                    </span>
                    <span>
                      To run this stage, the following stages must be approved first:{' '}
                      {unapprovedUpstreamIds
                        .map((id) => `Stage ${id} (${STAGE_PROMPTS_CONFIG[id].title})`)
                        .join(', ')}
                      .
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onJumpToStage(unapprovedUpstreamIds[0])}
                  className="px-3 py-1.5 text-xs font-semibold rounded-md bg-white border border-[#FDE68A] text-[#854D0E] hover:bg-amber-50 whitespace-nowrap shrink-0"
                >
                  Go to Stage {unapprovedUpstreamIds[0]}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* 2. PROMPT SECTION */}
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#0F2547]" />
              <h3 className="text-sm font-semibold text-[#0F2547]">
                Prompt — AI Analysis Instruction
              </h3>
            </div>

            <div className="flex items-center gap-3">
              <span className="font-mono text-[11px] text-slate-500">
                {config.configKey}
              </span>
              {stage.prompt !== config.promptTemplate && (
                <button
                  type="button"
                  onClick={() => onResetPromptToConfig(stage.id)}
                  className="text-xs font-medium text-slate-600 hover:text-[#0F2547] underline whitespace-nowrap shrink-0"
                >
                  Reset to Config
                </button>
              )}
            </div>
          </div>

          <div className="p-4 space-y-2.5">
            {!hasPrompt && (
              <div className="rounded-md border border-[#FDE68A] bg-[#FEFCE8] px-3.5 py-2 text-xs text-[#854D0E]">
                The analysis prompt for this stage appears empty. You can reset it to the default configuration or edit it directly.
              </div>
            )}
            <textarea
              value={stage.prompt}
              onChange={(e) => onChangePrompt(stage.id, e.target.value)}
              rows={9}
              placeholder={config.promptPlaceholder}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
            />
            <p className="text-[11px] text-slate-500">
              The placeholder{' '}
              <span className="font-mono text-slate-700">{config.inputPlaceholderToken}</span>{' '}
              in the prompt is automatically matched with the corresponding approved upstream outputs or uploaded document when run.
            </p>
          </div>
        </div>

        {/* ACTION BUTTONS */}
        <div className="flex flex-wrap items-center justify-between gap-3 py-3 px-4 rounded-lg bg-slate-50 border border-slate-200">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onRunStage(stage.id, false)}
              disabled={isRunning || !isPrerequisiteMet}
              className="px-4 py-2 text-xs font-semibold rounded-md bg-[#0F2547] text-white hover:bg-[#163360] disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              {isRunning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>Run</span>
            </button>

            <button
              type="button"
              onClick={() => onRunStage(stage.id, true)}
              disabled={isRunning || !isPrerequisiteMet}
              className="px-4 py-2 text-xs font-semibold rounded-md border border-slate-300 bg-white text-[#0F2547] hover:bg-slate-100 disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Regenerate</span>
            </button>

            <button
              type="button"
              onClick={() => setIsEditingOutput((prev) => !prev)}
              disabled={isRunning}
              className={`px-4 py-2 text-xs font-semibold rounded-md border flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                isEditingOutput
                  ? 'bg-[#FEFCE8] border-[#F59E0B] text-[#854D0E]'
                  : 'bg-white border-slate-300 text-[#0F2547] hover:bg-slate-100'
              }`}
            >
              {isEditingOutput ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Finish Editing</span>
                </>
              ) : (
                <>
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Edit</span>
                </>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setIsEditingOutput(false);
              onApproveAndContinue(stage.id);
            }}
            disabled={isRunning || !hasOutput}
            className="px-5 py-2 text-xs font-semibold rounded-md bg-[#166534] text-white hover:bg-[#14532D] disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>
              {stage.id === 5 ? 'Approve and Finish' : 'Approve and Continue'}
            </span>
          </button>
        </div>

        {/* 3. OUTPUT SECTION */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-[#0F2547]">
              Output — Gemini Analysis Result
            </h3>

            {stage.output.updatedAt && (
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                Last updated:{' '}
                {new Date(stage.output.updatedAt).toLocaleTimeString('en-US', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </span>
            )}
          </div>

          {exportFeedback && (
            <div className="rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-xs font-medium text-[#166534]">
              {exportFeedback}
            </div>
          )}

          {isRunning ? (
            <div className="rounded-lg border border-[#BFDBFE] bg-[#EFF6FF]/60 p-8 flex flex-col items-center justify-center gap-3">
              <Loader2 className="h-7 w-7 text-[#1E3A8A] animate-spin" />
              <div className="text-sm font-semibold text-[#0F2547]">
                Running stage analysis via Gemini API...
              </div>
              <p className="text-xs text-slate-600">
                This may take a few seconds depending on document complexity.
              </p>
            </div>
          ) : config.isDualOutput ? (
            /* Stage 5: Output 1 — Validation Report (.md) & Output 2 — Revised Risk Control Matrix (.csv) */
            <div className="space-y-5">
              {/* Output 1: Validation Report */}
              <DynamicOutputEditor
                title={config.outputSectionTitle}
                mode={stage.output.mode}
                text={stage.output.text}
                table={stage.output.table}
                notes={stage.output.notes}
                isEditing={isEditingOutput}
                emptyPlaceholder="When Stage 5 is run, the Validation Report table (Finding ID, Related Risk ID, Identified Gap, Recommended Fix, Priority, Human Verification Required?) will be displayed here."
                onChangeMode={handlePrimaryModeChange}
                onChangeText={handlePrimaryTextChange}
                onChangeTable={handlePrimaryTableChange}
                onChangeNotes={handlePrimaryNotesChange}
                headerActionSlot={renderExportButton(
                  primaryMeta.buttonLabel,
                  handleExportPrimary
                )}
              />

              {/* Output 2: Revised Risk Control Matrix + CSV Export */}
              <DynamicOutputEditor
                title={
                  config.secondaryOutputSectionTitle ||
                  'Output 2 — Revised Risk Control Matrix'
                }
                mode={stage.output.secondaryMode ?? 'table'}
                text={stage.output.secondaryText ?? ''}
                table={stage.output.secondaryTable ?? { columns: [], rows: [] }}
                notes={stage.output.secondaryNotes}
                isEditing={isEditingOutput}
                emptyPlaceholder="When Stage 5 is run, the Revised Risk Control Matrix table will be displayed here."
                onChangeMode={handleSecondaryModeChange}
                onChangeText={handleSecondaryTextChange}
                onChangeTable={handleSecondaryTableChange}
                onChangeNotes={handleSecondaryNotesChange}
                headerActionSlot={renderExportButton(
                  'Export CSV (.csv)',
                  handleExportStage5MatrixCsv
                )}
              />
            </div>
          ) : (
            /* Stages 1–4: Single Output Section with stage-specific Export (.md or .csv) */
            <DynamicOutputEditor
              title={config.outputSectionTitle}
              mode={stage.output.mode}
              text={stage.output.text}
              table={stage.output.table}
              notes={stage.output.notes}
              isEditing={isEditingOutput}
              emptyPlaceholder={
                stage.id === 1
                  ? 'No scenario generated yet. Upload a process map and click Run to generate a 200–300 word scenario.'
                  : `When Stage ${stage.id} is run, the ${config.outputSectionTitle} output will be displayed here.`
              }
              onChangeMode={handlePrimaryModeChange}
              onChangeText={handlePrimaryTextChange}
              onChangeTable={handlePrimaryTableChange}
              onChangeNotes={handlePrimaryNotesChange}
              headerActionSlot={renderExportButton(
                primaryMeta.buttonLabel,
                handleExportPrimary
              )}
            />
          )}
        </div>
      </div>
    </section>
  );
}
