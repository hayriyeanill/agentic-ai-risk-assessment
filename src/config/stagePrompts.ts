import type { StageId } from '../types/workflow.ts';

export const STAGE_2_METADATA_FIELDS: string[] = [
  'Scenario ID and Scenario Name',
  'Domain',
  'User',
  'Business Goal',
  'Agent Task',
  'Tools / Systems Available',
  'Data Accessed',
  'Possible Actions & Permissions',
  'Autonomy Level (L0–L5)',
  'Impact Level (I0–I3)',
  'Risk Level (preliminary assessment)',
  'Probability of Risk (uncertain if no data)',
  'Action Reversibility',
  'Human Oversight',
  'Key Risks',
  'Required Controls',
  'Escalation Conditions',
  'Logging / Evidence',
  'Citation / Notes',
];

export const STAGE_3_RISK_REGISTER_COLUMNS: string[] = [
  'Risk ID',
  'Risk Category',
  'Risk Description',
  'Potential Cause',
  'Business Impact',
  'Risk-Amplifying Factors',
  'Probability',
  'Impact',
];

export const STAGE_4_RISK_CONTROL_MATRIX_COLUMNS: string[] = [
  'Risk ID',
  'Risk Description',
  'Probability',
  'Impact',
  'Existing Control',
  'Recommended Control',
  'Control Type',
  'Action',
  'Suggested Owner',
  'Audit Evidence',
  'Control Status',
];

export const STAGE_5_VALIDATION_REPORT_COLUMNS: string[] = [
  'Finding ID',
  'Related Risk ID',
  'Identified Gap',
  'Recommended Fix',
  'Priority',
  'Human Verification Required?',
];

export const STAGE_5_REVISED_MATRIX_COLUMNS: string[] = [
  ...STAGE_4_RISK_CONTROL_MATRIX_COLUMNS,
];

export interface StagePromptConfig {
  id: StageId;
  stepNumber: number;
  title: string;
  shortTitle: string;
  description: string;
  inputSourceLabel: string;
  /** Upstream stage IDs whose approved outputs are automatically passed into this stage */
  requiredUpstreamStageIds: StageId[];
  /** Placeholder token within the prompt automatically substituted with approved inputs or document context */
  inputPlaceholderToken: string;
  outputSectionTitle: string;
  secondaryOutputSectionTitle?: string;
  isDualOutput: boolean;
  defaultOutputMode: 'text' | 'table';
  expectedColumns: string[];
  secondaryExpectedColumns?: string[];
  /** Stage analysis prompt */
  promptTemplate: string;
  promptPlaceholder: string;
  configKey: string;
}

export const STAGE_PROMPTS_CONFIG: Record<StageId, StagePromptConfig> = {
  1: {
    id: 1,
    stepNumber: 1,
    title: 'Scenario Generation',
    shortTitle: 'Scenario',
    description:
      'Analyzes the uploaded enterprise process map to produce a 200–300 word Agentic AI usage scenario in English.',
    inputSourceLabel: 'Uploaded Process Map Document',
    requiredUpstreamStageIds: [],
    inputPlaceholderToken:
      '[Insert the enterprise process map or process flow document to be analyzed in Stage 1 here]',
    outputSectionTitle: 'Agentic AI Scenario',
    isDualOutput: false,
    defaultOutputMode: 'text',
    expectedColumns: [],
    configKey: 'STAGE_1_SCENARIO_GENERATION_PROMPT',
    promptPlaceholder: 'Stage 1 analysis prompt',
    promptTemplate: `You are an expert analyst in enterprise process analysis and Agentic AI use case development.

Examine the enterprise process map attached or provided below.

Your task:
1. Identify the purpose of the process, its core activities, and the responsible teams.
2. Identify the activities in the process that can be supported by Agentic AI.
3. Create a realistic AI agent usage scenario for these activities.
4. Explain the agent's tasks, the data it will access, the tools it can use, its autonomy boundaries, and the operations requiring human approval.

Output: Write the scenario as a clear 200–300 word English text.

Rules:
• Do not assume AI is already used in the current process.
• Do not present technical details not found in the process map as if they were real.
• Separate the proposed AI capabilities from the existing business process.
• Do not create a metadata card or risk matrix yet.

PROCESS MAP TO BE REVIEWED:
[Insert the enterprise process map or process flow document to be analyzed in Stage 1 here]`,
  },
  2: {
    id: 2,
    stepNumber: 2,
    title: 'Scenario Metadata Card Generation',
    shortTitle: 'Metadata Card',
    description:
      'Analyzes the approved scenario to produce a structured two-column Scenario Metadata Card table covering all 19 fields in English.',
    inputSourceLabel: 'Stage 1 Approved Scenario Output',
    requiredUpstreamStageIds: [1],
    inputPlaceholderToken:
      '[Insert the approved Agentic AI usage scenario output from Stage 1 here]',
    outputSectionTitle: 'Scenario Metadata Card',
    isDualOutput: false,
    defaultOutputMode: 'table',
    expectedColumns: ['Field', 'Value'],
    configKey: 'STAGE_2_METADATA_CARD_PROMPT',
    promptPlaceholder: 'Stage 2 analysis prompt',
    promptTemplate: `You are an expert analyst in Agentic AI governance and risk management.

Analyze the approved Agentic AI usage scenario provided below and create a structured Scenario Metadata Card.

Metadata card fields:
1. Scenario ID and Scenario Name
2. Domain
3. User
4. Business Goal
5. Agent Task
6. Tools / Systems Available
7. Data Accessed
8. Possible Actions & Permissions
9. Autonomy Level (L0–L5)
10. Impact Level (I0–I3)
11. Risk Level (preliminary assessment)
12. Probability of Risk (uncertain if no data)
13. Action Reversibility
14. Human Oversight
15. Key Risks
16. Required Controls
17. Escalation Conditions
18. Logging / Evidence
19. Citation / Notes

Autonomy levels:
• L0: Generates information only.
• L1: Provides recommendations; a human makes the decision.
• L2: Prepares an action draft; a human executes the final action.
• L3: Executes an action after human approval.
• L4: Runs independent workflows within defined boundaries.
• L5: Can independently execute high-impact or unbounded actions.

Impact levels:
• I0: Negligible.
• I1: Limited, reversible.
• I2: Significant, correctable.
• I3: Critical, difficult-to-reverse consequences.

Rules:
• Justify the autonomy and impact levels separately.
• Do not invent permissions or systems not specified in the scenario.
• Distinguish between existing controls and recommended controls.
• Do not present risk scores as definitive conclusions.
• Do not create a Risk Control Matrix yet.
• Prepare the output in English as a two-column table (Field | Value).

APPROVED SCENARIO TO BE ANALYZED:
[Insert the approved Agentic AI usage scenario output from Stage 1 here]`,
  },
  3: {
    id: 3,
    stepNumber: 3,
    title: 'Risk Identification and Classification',
    shortTitle: 'Risk Identification',
    description:
      'Identifies and classifies the 6–8 most critical scenario-specific risks from the approved Scenario Metadata Card into an 8-column Risk Register.',
    inputSourceLabel: 'Stage 2 Approved Scenario Metadata Card',
    requiredUpstreamStageIds: [2],
    inputPlaceholderToken:
      '[Insert the approved Scenario Metadata Card table from Stage 2 here]',
    outputSectionTitle: 'Risk Register',
    isDualOutput: false,
    defaultOutputMode: 'table',
    expectedColumns: STAGE_3_RISK_REGISTER_COLUMNS,
    configKey: 'STAGE_3_RISK_IDENTIFICATION_PROMPT',
    promptPlaceholder: 'Stage 3 analysis prompt',
    promptTemplate: `You are an expert risk analyst specializing in Agentic AI risk management and internal control.

Using the approved Scenario Metadata Card created in the previous step, identify and classify the risks that the AI agent may encounter.

Your tasks:
1. Evaluate the agent's goals, tasks, data access, tools, permissions, and human oversight.
2. Identify the 6–8 most important scenario-specific risks.
3. Classify the risks according to the following categories:
   o Intent & Authority: Goal, instruction, and authority risks.
   o Execution & Interaction: Tool usage, data access, and workflow risks.
   o Governance & Assurance: Human control, traceability, and behavioral drift risks.
4. Define each risk as a concrete failure scenario.
5. Explain the potential causes of each risk and its business impacts.
6. Specify risk-amplifying factors (sensitive data, external system access, irreversible actions, high transaction volume, etc.).
7. Evaluate probability and impact separately. Do not assign definitive scores if there is insufficient information.

Output format:
Create a Risk Register table containing the following columns:
| Risk ID | Risk Category | Risk Description | Potential Cause | Business Impact | Risk-Amplifying Factors | Probability | Impact |

Rules:
• Select only risks relevant to the scenario.
• Do not assume existing controls are already implemented.
• State your assumptions.
• Do not create control recommendations, an action plan, or a Risk Control Matrix yet.
• Prepare the output in English.

APPROVED SCENARIO METADATA CARD:
[Insert the approved Scenario Metadata Card table from Stage 2 here]`,
  },
  4: {
    id: 4,
    stepNumber: 4,
    title: 'Risk Control Matrix Generation',
    shortTitle: 'Control Matrix',
    description:
      'Combines the approved Scenario Metadata Card and Risk Register to generate an 11-column Risk–Control–Action Matrix.',
    inputSourceLabel: 'Stage 2 Scenario Metadata Card + Stage 3 Risk Register',
    requiredUpstreamStageIds: [2, 3],
    inputPlaceholderToken:
      '[Insert the approved Scenario Metadata Card from Stage 2 and the approved Risk Register from Stage 3 here]',
    outputSectionTitle: 'Risk–Control–Action Matrix',
    isDualOutput: false,
    defaultOutputMode: 'table',
    expectedColumns: STAGE_4_RISK_CONTROL_MATRIX_COLUMNS,
    configKey: 'STAGE_4_RISK_CONTROL_MATRIX_PROMPT',
    promptPlaceholder: 'Stage 4 analysis prompt',
    promptTemplate: `You are an expert analyst in Agentic AI governance, enterprise risk management, and internal control.

Using the approved Scenario Metadata Card and Risk Register outputs created in the previous steps, create a Risk Control Matrix for the AI agent scenario under review.

Your tasks:
1. Preserve all risks and Risk IDs from the Risk Register.
2. Recommend preventive, detective, or corrective control mechanisms for each risk.
3. Explain how each control aims to mitigate which risk.
4. Distinguish between verified existing controls and recommended controls.
5. Define an actionable action item for each control.
6. Suggest the team or role that could be responsible for implementing the control.
7. Identify the audit evidence required to verify the effectiveness of the control.
8. Flag control gaps and areas requiring human judgment.

Output format:
Create a Risk–Control–Action Matrix containing the following columns:
| Risk ID | Risk Description | Probability | Impact | Existing Control | Recommended Control | Control Type | Action | Suggested Owner | Audit Evidence | Control Status |

Control types:
• Preventive
• Detective
• Corrective

Control status:
• Verified existing control
• Recommended control
• Pending verification

Rules:
• Do not change risk levels or probability values without evidence.
• Do not present recommended controls as already implemented.
• Specify responsible teams as suggestions, not definitive assignments.
• If multiple controls are required for a single risk, use separate rows.
• Define controls in a concrete, actionable, and auditable manner.
• Leave final control adequacy and risk acceptance decisions to the organization's authorized teams.
• Prepare the output in English and in table format.

APPROVED SCENARIO METADATA CARD AND RISK REGISTER:
[Insert the approved Scenario Metadata Card from Stage 2 and the approved Risk Register from Stage 3 here]`,
  },
  5: {
    id: 5,
    stepNumber: 5,
    title: 'Risk Control Matrix Review and Validation',
    shortTitle: 'Validation',
    description:
      'Independently reviews the approved Scenario Metadata Card, Risk Register, and Risk Control Matrix to produce a Validation Report and Revised Risk Control Matrix.',
    inputSourceLabel:
      'Stage 2 Scenario Metadata Card + Stage 3 Risk Register + Stage 4 Risk Control Matrix',
    requiredUpstreamStageIds: [2, 3, 4],
    inputPlaceholderToken:
      '[Insert the Scenario Metadata Card from Stage 2, the Risk Register from Stage 3, and the approved Risk Control Matrix from Stage 4 here]',
    outputSectionTitle: 'Output 1 — Validation Report',
    secondaryOutputSectionTitle: 'Output 2 — Revised Risk Control Matrix',
    isDualOutput: true,
    defaultOutputMode: 'table',
    expectedColumns: STAGE_5_VALIDATION_REPORT_COLUMNS,
    secondaryExpectedColumns: STAGE_5_REVISED_MATRIX_COLUMNS,
    configKey: 'STAGE_5_REVIEW_AND_VALIDATION_PROMPT',
    promptPlaceholder: 'Stage 5 analysis prompt',
    promptTemplate: `You are an independent evaluator specializing in Agentic AI risk management, internal control, and auditing.

Review the approved Scenario Metadata Card, Risk Register, and Risk Control Matrix outputs created in the previous steps.

Your tasks:
1. Risk coverage: Verify that all risks in the Risk Register are included in the matrix and matched with the correct Risk ID.
2. Control suitability: Evaluate whether the recommended controls genuinely address the cause or impact of the respective risk.
3. Control gaps: Identify risks without controls, inadequate controls, and missing control types.
4. Consistency: Detect contradictions between risk descriptions, probability and impact assessments, and the metadata card.
5. Feasibility: Examine whether the recommended actions, suggested owners, and audit evidence are sufficiently concrete.
6. Assumptions: Identify unverified controls, technical integrations, and permissions.
7. Improvement: Recommend corrections for the gaps you identify.

Output 1 — Validation Report
Create a table containing the following columns:
| Finding ID | Related Risk ID | Identified Gap | Recommended Fix | Priority | Human Verification Required? |

Output 2 — Revised Risk Control Matrix
Apply your recommended corrections while preserving all Risk IDs from the previous matrix. Clearly mark added or modified controls.

Rules:
• Do not treat information not present in previous outputs as verified.
• Do not confuse existing controls with recommended controls.
• Do not alter risk levels without justification.
• Do not present this review as an independent audit or formal control effectiveness test.
• Explicitly state that this AI-assisted review does not replace final human verification.
• Leave risk acceptance decisions to the organization's authorized teams.
• Prepare the output in English.

APPROVED SCENARIO METADATA CARD, RISK REGISTER, AND RISK CONTROL MATRIX:
[Insert the Scenario Metadata Card from Stage 2, the Risk Register from Stage 3, and the approved Risk Control Matrix from Stage 4 here]`,
  },
};

export const ORDERED_STAGE_IDS: StageId[] = [1, 2, 3, 4, 5];
