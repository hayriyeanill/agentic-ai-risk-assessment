import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, RotateCcw } from 'lucide-react';
import { DocumentUploadPanel } from './components/DocumentUploadPanel';
import { StageWorkspace } from './components/StageWorkspace';
import { StepProgressBar } from './components/StepProgressBar';
import { ORDERED_STAGE_IDS, STAGE_PROMPTS_CONFIG } from './config/stagePrompts';
import type {
  AnalyzeStageRequest,
  AnalyzeStageResponse,
  ApprovedStageInputItem,
  StageId,
  StageOutputPayload,
  StageState,
  UploadedProcessDocument,
} from './types/workflow';
import {
  createInitialStageOutputPayload,
  exportStageCsv,
  serializeOutputForNextStage,
} from './utils/documentUtils';

const SESSION_STORAGE_KEY = 'agentic_ai_risk_matrix_session_en_v1';

function createInitialStages(): Record<StageId, StageState> {
  return {
    1: {
      id: 1,
      status: 'idle',
      prompt: STAGE_PROMPTS_CONFIG[1].promptTemplate,
      output: createInitialStageOutputPayload(1),
      approvedOutput: null,
    },
    2: {
      id: 2,
      status: 'idle',
      prompt: STAGE_PROMPTS_CONFIG[2].promptTemplate,
      output: createInitialStageOutputPayload(2),
      approvedOutput: null,
    },
    3: {
      id: 3,
      status: 'idle',
      prompt: STAGE_PROMPTS_CONFIG[3].promptTemplate,
      output: createInitialStageOutputPayload(3),
      approvedOutput: null,
    },
    4: {
      id: 4,
      status: 'idle',
      prompt: STAGE_PROMPTS_CONFIG[4].promptTemplate,
      output: createInitialStageOutputPayload(4),
      approvedOutput: null,
    },
    5: {
      id: 5,
      status: 'idle',
      prompt: STAGE_PROMPTS_CONFIG[5].promptTemplate,
      output: createInitialStageOutputPayload(5),
      approvedOutput: null,
    },
  };
}

interface PersistedSessionState {
  activeStageId: StageId;
  stages: Record<StageId, StageState>;
}

function loadSessionState(): PersistedSessionState | null {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedSessionState;
    if (!parsed || !parsed.stages || !parsed.activeStageId) return null;

    const restoredStages = createInitialStages();
    for (const id of ORDERED_STAGE_IDS) {
      const saved = parsed.stages[id];
      if (saved) {
        restoredStages[id] = {
          ...restoredStages[id],
          ...saved,
          status: saved.status === 'running' ? 'idle' : saved.status,
          prompt:
            saved.prompt && saved.prompt.trim().length > 0
              ? saved.prompt
              : STAGE_PROMPTS_CONFIG[id].promptTemplate,
        };
      }
    }
    return {
      activeStageId: parsed.activeStageId,
      stages: restoredStages,
    };
  } catch {
    return null;
  }
}

export default function App() {
  const initialSession = useMemo(() => loadSessionState(), []);

  const [activeStageId, setActiveStageId] = useState<StageId>(
    initialSession?.activeStageId ?? 1
  );
  const [stages, setStages] = useState<Record<StageId, StageState>>(
    initialSession?.stages ?? createInitialStages()
  );
  const [uploadedDocument, setUploadedDocument] =
    useState<UploadedProcessDocument | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  // Persist session progress (created & approved outputs, prompts, active stage)
  useEffect(() => {
    try {
      const payload: PersistedSessionState = {
        activeStageId,
        stages,
      };
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [activeStageId, stages]);

  const approvedCount = useMemo(
    () =>
      ORDERED_STAGE_IDS.filter((id) => stages[id].status === 'approved').length,
    [stages]
  );

  const allCompleted = approvedCount === 5;

  const invalidateDownstreamStages = (
    draftStages: Record<StageId, StageState>,
    changedStageId: StageId,
    reason: string
  ): Record<StageId, StageState> => {
    const next = { ...draftStages };
    for (const id of ORDERED_STAGE_IDS) {
      if (id > changedStageId) {
        const current = next[id];
        const hadWork =
          current.status === 'approved' ||
          current.status === 'draft' ||
          current.approvedOutput !== null;
        if (hadWork) {
          next[id] = {
            ...current,
            status: 'invalidated',
            approvedOutput: null,
            approvedAt: undefined,
            invalidationReason: reason,
          };
        }
      }
    }
    return next;
  };

  const handleDocumentLoaded = (doc: UploadedProcessDocument) => {
    setUploadedDocument((prev) => {
      if (prev?.previewUrl) {
        URL.revokeObjectURL(prev.previewUrl);
      }
      return doc;
    });

    setStages((prev) => {
      const next = { ...prev };
      let anyChanged = false;
      for (const id of ORDERED_STAGE_IDS) {
        const s = next[id];
        if (s.status === 'approved' || s.status === 'draft') {
          anyChanged = true;
          next[id] = {
            ...s,
            status: 'invalidated',
            approvedOutput: null,
            approvedAt: undefined,
            invalidationReason:
              'Previous analysis outputs and approvals were invalidated because a new process map document was uploaded.',
          };
        }
      }
      return anyChanged ? next : prev;
    });
  };

  const handleRemoveDocument = () => {
    setUploadedDocument((prev) => {
      if (prev?.previewUrl) {
        URL.revokeObjectURL(prev.previewUrl);
      }
      return null;
    });

    setStages((prev) => {
      const next = { ...prev };
      for (const id of ORDERED_STAGE_IDS) {
        const s = next[id];
        if (s.status === 'approved' || s.status === 'draft') {
          next[id] = {
            ...s,
            status: 'invalidated',
            approvedOutput: null,
            approvedAt: undefined,
            invalidationReason:
              'Existing approvals were invalidated because the process map document was removed.',
          };
        }
      }
      return next;
    });
  };

  const handleChangePrompt = (stageId: StageId, prompt: string) => {
    setStages((prev) => ({
      ...prev,
      [stageId]: {
        ...prev[stageId],
        prompt,
      },
    }));
  };

  const handleResetPromptToConfig = (stageId: StageId) => {
    setStages((prev) => ({
      ...prev,
      [stageId]: {
        ...prev[stageId],
        prompt: STAGE_PROMPTS_CONFIG[stageId].promptTemplate,
      },
    }));
  };

  const handleUpdateOutput = (stageId: StageId, nextOutput: StageOutputPayload) => {
    setStages((prev) => {
      const current = prev[stageId];
      const wasApproved = current.status === 'approved';
      const updated: Record<StageId, StageState> = {
        ...prev,
        [stageId]: {
          ...current,
          output: nextOutput,
          status:
            wasApproved ||
            current.status === 'invalidated' ||
            current.status === 'idle' ||
            current.status === 'error'
              ? 'draft'
              : current.status,
          approvedOutput: wasApproved ? null : current.approvedOutput,
          approvedAt: wasApproved ? undefined : current.approvedAt,
          errorMessage: undefined,
          invalidationReason: undefined,
        },
      };

      return invalidateDownstreamStages(
        updated,
        stageId,
        `Downstream stage approvals were invalidated because the output of Stage ${stageId} (${STAGE_PROMPTS_CONFIG[stageId].title}) was edited by the user.`
      );
    });
  };

  const handleChangeOutputMode = (
    stageId: StageId,
    nextMode: 'text' | 'table',
    isSecondary = false
  ) => {
    setStages((prev) => {
      const current = prev[stageId];
      const field = isSecondary ? 'secondaryMode' : 'mode';
      return {
        ...prev,
        [stageId]: {
          ...current,
          output: {
            ...current.output,
            [field]: nextMode,
          },
          approvedOutput: current.approvedOutput
            ? {
                ...current.approvedOutput,
                [field]: nextMode,
              }
            : null,
        },
      };
    });
  };

  const handleRunStage = async (stageId: StageId, isRegenerate: boolean) => {
    const currentStage = stages[stageId];
    const stageConfig = STAGE_PROMPTS_CONFIG[stageId];

    if (!currentStage.prompt.trim()) {
      setStages((prev) => ({
        ...prev,
        [stageId]: {
          ...prev[stageId],
          status: 'error',
          errorMessage:
            'The analysis prompt for this stage is empty. Please enter a prompt or reset it to the default configuration.',
        },
      }));
      return;
    }

    if (stageId === 1 && !uploadedDocument) {
      setStages((prev) => ({
        ...prev,
        [stageId]: {
          ...prev[stageId],
          status: 'error',
          errorMessage:
            'A process map document in PDF, PPTX, PNG, or JPG format must be uploaded before running Stage 1.',
        },
      }));
      return;
    }

    // Collect all required approved upstream outputs for this stage
    const missingUpstreams = stageConfig.requiredUpstreamStageIds.filter((upId) => {
      const up = stages[upId];
      return up.status !== 'approved' || !up.approvedOutput;
    });

    if (missingUpstreams.length > 0) {
      setStages((prev) => ({
        ...prev,
        [stageId]: {
          ...prev[stageId],
          status: 'error',
          errorMessage: `The following stages must be approved before running this stage: ${missingUpstreams
            .map((id) => `Stage ${id} (${STAGE_PROMPTS_CONFIG[id].title})`)
            .join(', ')}.`,
        },
      }));
      return;
    }

    const approvedInputs: ApprovedStageInputItem[] =
      stageConfig.requiredUpstreamStageIds.map((upId) => {
        const upStage = stages[upId];
        const upCfg = STAGE_PROMPTS_CONFIG[upId];
        return {
          stageId: upId,
          stageTitle: upCfg.title,
          outputLabel: upCfg.outputSectionTitle,
          serializedText: upStage.approvedOutput
            ? serializeOutputForNextStage(upStage.approvedOutput)
            : '',
        };
      });

    setStages((prev) => {
      const next: Record<StageId, StageState> = {
        ...prev,
        [stageId]: {
          ...prev[stageId],
          status: 'running',
          approvedOutput: null,
          approvedAt: undefined,
          errorMessage: undefined,
          invalidationReason: undefined,
        },
      };
      return invalidateDownstreamStages(
        next,
        stageId,
        `Downstream stage approvals were invalidated because Stage ${stageId} (${stageConfig.title}) was re-run.`
      );
    });

    try {
      const requestBody: AnalyzeStageRequest = {
        stageId,
        prompt: currentStage.prompt,
        approvedInputs,
        document: uploadedDocument
          ? {
              fileName: uploadedDocument.fileName,
              fileKind: uploadedDocument.fileKind,
              mimeType: uploadedDocument.mimeType,
              base64Data: uploadedDocument.base64Data,
              pptxSlides: uploadedDocument.pptxData?.slides.map((s) => ({
                slideNumber: s.slideNumber,
                title: s.title,
                flowSummaryText: s.flowSummaryText,
                rasterizedPngBase64: s.rasterizedPngDataUrl
                  ? s.rasterizedPngDataUrl.replace(/^data:image\/png;base64,/, '')
                  : undefined,
              })),
            }
          : null,
      };

      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'A server error occurred during Gemini analysis.');
      }

      const result = data as AnalyzeStageResponse;
      const nowIso = new Date().toISOString();
      const baseSchema = createInitialStageOutputPayload(stageId);

      const nextOutput: StageOutputPayload =
        stageId === 5
          ? {
              mode: result.detectedMode,
              text: result.rawText,
              table: result.parsedTable ?? baseSchema.table,
              notes: result.notes,
              secondaryMode: result.secondarySection?.detectedMode ?? 'table',
              secondaryText: result.secondarySection?.rawText ?? '',
              secondaryTable:
                result.secondarySection?.parsedTable ??
                baseSchema.secondaryTable ?? { columns: [], rows: [] },
              secondaryNotes: result.secondarySection?.notes,
              rawResponse: result.rawText,
              updatedAt: nowIso,
            }
          : {
              mode: result.detectedMode,
              text: result.rawText,
              table: result.parsedTable ?? baseSchema.table,
              notes: result.notes,
              rawResponse: result.rawText,
              updatedAt: nowIso,
            };

      setStages((prev) => {
        const updated: Record<StageId, StageState> = {
          ...prev,
          [stageId]: {
            ...prev[stageId],
            status: 'draft',
            output: nextOutput,
            approvedOutput: null,
            errorMessage: undefined,
          },
        };
        if (isRegenerate) {
          return invalidateDownstreamStages(
            updated,
            stageId,
            `Downstream stage approvals were invalidated because Stage ${stageId} output was regenerated.`
          );
        }
        return updated;
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred while running the analysis.';
      setStages((prev) => ({
        ...prev,
        [stageId]: {
          ...prev[stageId],
          status: 'error',
          errorMessage: msg,
        },
      }));
    }
  };

  const handleApproveAndContinue = (stageId: StageId) => {
    const nowIso = new Date().toISOString();
    setStages((prev) => {
      const current = prev[stageId];
      const snapshot: StageOutputPayload = JSON.parse(JSON.stringify(current.output));
      return {
        ...prev,
        [stageId]: {
          ...current,
          status: 'approved',
          approvedOutput: snapshot,
          approvedAt: nowIso,
          errorMessage: undefined,
          invalidationReason: undefined,
        },
      };
    });

    if (stageId < 5) {
      setActiveStageId((stageId + 1) as StageId);
    }
  };

  const handleResetSession = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      setTimeout(() => setConfirmReset(false), 4000);
      return;
    }
    if (uploadedDocument?.previewUrl) {
      URL.revokeObjectURL(uploadedDocument.previewUrl);
    }
    setUploadedDocument(null);
    setStages(createInitialStages());
    setActiveStageId(1);
    setConfirmReset(false);
    try {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore
    }
  };

  const activeStage = stages[activeStageId];

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones separated cleanly */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-[1360px] mx-auto px-6 py-3.5 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Title */}
          <div className="text-lg font-bold tracking-tight text-[#0F2547] whitespace-nowrap shrink-0">
            Agentic AI Risk Matrix Generator
          </div>

          {/* Zone 2: Quiet single-line status summary */}
          <nav
            aria-label="Workflow Summary"
            className="hidden lg:flex items-center gap-3 text-xs font-medium text-slate-500 whitespace-nowrap"
          >
            <span className="tabular-nums">
              Approved Stages: <strong className="text-[#0F2547]">{approvedCount} / 5</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="max-w-[280px] truncate">
              Document:{' '}
              <strong className="text-[#0F2547]">
                {uploadedDocument ? uploadedDocument.fileName : 'Not uploaded yet'}
              </strong>
            </span>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleResetSession}
              className={`px-4 py-2 text-xs font-semibold rounded-md border flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                confirmReset
                  ? 'bg-rose-600 border-rose-600 text-white hover:bg-rose-700'
                  : 'bg-white border-slate-300 text-[#0F2547] hover:bg-slate-50'
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{confirmReset ? 'Confirm Reset' : 'Reset Session'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 bg-slate-50/60">
        <div className="max-w-[1360px] mx-auto px-6 py-7 space-y-6">
          {/* Intro Title Block */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-[#0F2547] tracking-tight text-balance">
                Five-Stage Agentic AI Risk–Control–Action Workflow
              </h1>
              <p className="text-sm text-slate-600 mt-1 max-w-3xl">
                Upload your enterprise process map; review, edit, and approve each stage output before advancing to the next stage.
              </p>
            </div>
          </div>

          {/* All 5 stages approved completion banner */}
          {allCompleted && (
            <div className="rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 text-[#166534]">
                <CheckCircle2 className="h-5 w-5 shrink-0" />
                <div>
                  <div className="text-sm font-bold">
                    Five-Stage Analysis Process Completed Successfully
                  </div>
                  <p className="text-xs mt-0.5">
                    All stages have been approved by the user. You can export the Revised Risk Control Matrix output in CSV format.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const approved = stages[5].approvedOutput;
                  if (approved) {
                    exportStageCsv(approved, 'stage_5_revised_risk_control_matrix', true);
                  }
                }}
                className="px-4 py-2 text-xs font-semibold rounded-md bg-[#166534] text-white hover:bg-[#14532D] flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download Final Matrix CSV</span>
              </button>
            </div>
          )}

          {/* 5-Stage Progress Indicator */}
          <StepProgressBar
            stages={stages}
            activeStageId={activeStageId}
            onSelectStage={(id) => setActiveStageId(id)}
          />

          {/* Document Upload & Preview Panel */}
          <DocumentUploadPanel
            document={uploadedDocument}
            onDocumentLoaded={handleDocumentLoaded}
            onRemoveDocument={handleRemoveDocument}
          />

          {/* Active Stage Workspace (Input · Prompt · Output) */}
          <StageWorkspace
            stage={activeStage}
            allStages={stages}
            uploadedDocument={uploadedDocument}
            onChangePrompt={handleChangePrompt}
            onResetPromptToConfig={handleResetPromptToConfig}
            onRunStage={handleRunStage}
            onUpdateOutput={handleUpdateOutput}
            onChangeOutputMode={handleChangeOutputMode}
            onApproveAndContinue={handleApproveAndContinue}
            onJumpToStage={(id) => setActiveStageId(id)}
          />
        </div>
      </main>
    </div>
  );
}
