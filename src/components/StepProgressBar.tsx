import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Clock,
  Loader2,
  XCircle,
} from 'lucide-react';
import { ORDERED_STAGE_IDS, STAGE_PROMPTS_CONFIG } from '../config/stagePrompts';
import type { StageId, StageState, StageStatus } from '../types/workflow';

interface StepProgressBarProps {
  stages: Record<StageId, StageState>;
  activeStageId: StageId;
  onSelectStage: (id: StageId) => void;
}

const STATUS_META: Record<
  StageStatus,
  {
    label: string;
    containerClass: string;
    activeRingClass: string;
    labelClass: string;
  }
> = {
  idle: {
    label: 'Pending',
    containerClass: 'bg-white border-slate-200 hover:border-slate-300',
    activeRingClass: 'bg-[#EFF6FF] border-[#93C5FD]',
    labelClass: 'text-slate-500',
  },
  running: {
    label: 'Analyzing',
    containerClass: 'bg-[#EFF6FF] border-[#93C5FD]',
    activeRingClass: 'bg-[#EFF6FF] border-[#3B82F6]',
    labelClass: 'text-[#1E3A8A]',
  },
  draft: {
    label: 'Pending Approval',
    containerClass: 'bg-[#FEFCE8] border-[#FDE68A]',
    activeRingClass: 'bg-[#FEFCE8] border-[#F59E0B]',
    labelClass: 'text-[#854D0E]',
  },
  approved: {
    label: 'Approved',
    containerClass: 'bg-[#F0FDF4] border-[#BBF7D0]',
    activeRingClass: 'bg-[#F0FDF4] border-[#22C55E]',
    labelClass: 'text-[#166534]',
  },
  invalidated: {
    label: 'Approval Invalidated',
    containerClass: 'bg-[#FEFCE8] border-[#FCD34D]',
    activeRingClass: 'bg-[#FEFCE8] border-[#D97706]',
    labelClass: 'text-[#92400E]',
  },
  error: {
    label: 'Error',
    containerClass: 'bg-rose-50 border-rose-200',
    activeRingClass: 'bg-rose-50 border-rose-400',
    labelClass: 'text-rose-800',
  },
};

function StatusIcon({ status, isActive }: { status: StageStatus; isActive: boolean }) {
  switch (status) {
    case 'approved':
      return <CheckCircle2 className="h-4 w-4 text-[#166534] shrink-0" />;
    case 'running':
      return <Loader2 className="h-4 w-4 text-[#1E3A8A] animate-spin shrink-0" />;
    case 'draft':
      return <Clock className="h-4 w-4 text-[#854D0E] shrink-0" />;
    case 'invalidated':
      return <AlertTriangle className="h-4 w-4 text-[#B45309] shrink-0" />;
    case 'error':
      return <XCircle className="h-4 w-4 text-rose-700 shrink-0" />;
    default:
      return (
        <Circle
          className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#1E3A8A]' : 'text-slate-300'}`}
        />
      );
  }
}

export function StepProgressBar({
  stages,
  activeStageId,
  onSelectStage,
}: StepProgressBarProps) {
  return (
    <section aria-label="Five-Stage Progress Indicator" className="w-full">
      <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
        {ORDERED_STAGE_IDS.map((stageId) => {
          const config = STAGE_PROMPTS_CONFIG[stageId];
          const state = stages[stageId];
          const isActive = activeStageId === stageId;
          const meta = STATUS_META[state.status];
          const surfaceClass = isActive ? meta.activeRingClass : meta.containerClass;

          return (
            <button
              key={stageId}
              type="button"
              onClick={() => onSelectStage(stageId)}
              aria-current={isActive ? 'step' : undefined}
              className={`group text-left rounded-lg border px-4 py-3.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2547] ${surfaceClass} ${
                isActive ? 'shadow-xs' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span
                  className={`font-mono text-xs font-semibold tabular-nums ${
                    isActive ? 'text-[#0F2547]' : 'text-slate-500'
                  }`}
                >
                  STAGE 0{config.stepNumber}
                </span>
                <StatusIcon status={state.status} isActive={isActive} />
              </div>

              <div className="text-sm font-semibold text-[#0F2547] leading-snug line-clamp-2 min-h-[2.5rem]">
                {config.title}
              </div>

              <div className={`mt-2 text-xs font-medium flex items-center gap-1.5 ${meta.labelClass}`}>
                <span>{meta.label}</span>
                {isActive && (
                  <>
                    <span aria-hidden="true" className="text-slate-400">·</span>
                    <span className="text-[#1E3A8A]">Selected</span>
                  </>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
