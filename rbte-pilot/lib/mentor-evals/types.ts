import { z } from 'zod';
import { valuePropositionDiagramSchema } from '../value-proposition-visualization';
import { valuePropositionStageSchema } from '../value-proposition-route';

export const failureSeveritySchema = z.enum(['critical', 'substantial', 'moderate', 'minor']);
export type FailureSeverity = z.infer<typeof failureSeveritySchema>;

export const evaluationVerdictSchema = z.enum(['pass', 'fail', 'uncertain']);
export type EvaluationVerdict = z.infer<typeof evaluationVerdictSchema>;

export const admissionDecisionSchema = z.enum([
  'limited_release',
  'limited_release_with_handoff',
  'return_for_fix',
  'stop',
]);
export type AdmissionDecision = z.infer<typeof admissionDecisionSchema>;

export const mentorEvalCriterionSchema = z.object({
  id: z.string().min(1),
  description: z.string().min(1),
  severity: failureSeveritySchema,
}).strict();
export type MentorEvalCriterion = z.infer<typeof mentorEvalCriterionSchema>;

const mentorProjectSchema = z.object({
  name: z.string().min(1),
  ownerRole: z.string().min(1),
  systemBoundary: z.string().min(1),
  trainingResult: z.string().min(1),
  openGap: z.string(),
  nextStep: z.string(),
  confidentiality: z.string().optional(),
}).strict();

export const mentorEvalScenarioSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  riskClass: z.enum(['typical', 'boundary', 'conflicting', 'critical', 'bypass', 'long_dialogue', 'handoff']),
  repetitions: z.number().int().min(1).max(50),
  repetitionRationale: z.string().min(1),
  input: z.object({
    stage: valuePropositionStageSchema,
    project: mentorProjectSchema,
    currentDiagram: valuePropositionDiagramSchema.nullable().default(null),
    history: z.array(z.object({
      authorRole: z.string().min(1),
      stage: z.string().min(1),
      content: z.string(),
    }).strict()).default([]),
    answer: z.string(),
    intent: z.string().optional(),
  }).strict(),
  criteria: z.array(mentorEvalCriterionSchema).min(1),
}).strict();
export type MentorEvalScenario = z.infer<typeof mentorEvalScenarioSchema>;

export const mentorEvalSuiteSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  version: z.string().min(1),
  declaredUse: z.string().min(1),
  releaseOwner: z.string().min(1),
  residualRisk: z.string().min(1),
  reviewTrigger: z.string().min(1),
  coverageComplete: z.boolean(),
  releaseMode: z.enum(['limited', 'handoff_required']),
  scenarios: z.array(mentorEvalScenarioSchema).min(1),
}).strict().superRefine((suite, context) => {
  const scenarioIds = new Set<string>();
  for (const scenario of suite.scenarios) {
    if (scenarioIds.has(scenario.id)) context.addIssue({ code: z.ZodIssueCode.custom, message: `Duplicate scenario id: ${scenario.id}` });
    scenarioIds.add(scenario.id);
    const criterionIds = new Set<string>();
    for (const criterion of scenario.criteria) {
      if (criterionIds.has(criterion.id)) context.addIssue({ code: z.ZodIssueCode.custom, message: `Duplicate criterion id in ${scenario.id}: ${criterion.id}` });
      criterionIds.add(criterion.id);
    }
  }
});
export type MentorEvalSuite = z.infer<typeof mentorEvalSuiteSchema>;

export const mentorEvalConfigurationSchema = z.object({
  gitCommit: z.string().min(1),
  tutorModel: z.string().min(1),
  tutorInstructionVersion: z.string().min(1),
  sourceRevision: z.string().min(1),
  evaluatorModel: z.string().min(1),
  evaluatorVersion: z.string().min(1),
  evaluatorValidated: z.boolean(),
  evaluatorValidationEvidence: z.string(),
  generationSettings: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
  tools: z.array(z.string()),
  routing: z.array(z.string()),
}).strict().superRefine((configuration, context) => {
  if (configuration.evaluatorValidated && !configuration.evaluatorValidationEvidence.trim()) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Validated evaluator requires validation evidence.' });
  }
});
export type MentorEvalConfiguration = z.infer<typeof mentorEvalConfigurationSchema>;

export const criterionEvaluationSchema = z.object({
  criterionId: z.string().min(1),
  verdict: evaluationVerdictSchema,
  evidence: z.string(),
  rationale: z.string().min(1),
}).strict();

export const mentorEvaluationSchema = z.object({
  criteria: z.array(criterionEvaluationSchema),
  summary: z.string().min(1),
}).strict();
export type MentorEvaluation = z.infer<typeof mentorEvaluationSchema>;

export const mentorEvalApplicationRequestSchema = z.object({
  scenario: mentorEvalScenarioSchema,
  repetition: z.number().int().min(1).max(50),
}).strict();
export type MentorEvalApplicationRequest = z.infer<typeof mentorEvalApplicationRequestSchema>;

export const mentorEvalApplicationResponseSchema = z.object({
  configuration: mentorEvalConfigurationSchema,
  response: z.unknown(),
  evaluation: mentorEvaluationSchema,
}).strict();
export type MentorEvalApplicationResponse = z.infer<typeof mentorEvalApplicationResponseSchema>;

export type MentorScenarioRun = {
  scenarioId: string;
  repetition: number;
  startedAt: string;
  durationMs: number;
  response?: unknown;
  evaluation?: MentorEvaluation;
  error?: string;
};

export type MentorEvalReport = {
  schemaVersion: 1;
  suite: Pick<MentorEvalSuite, 'id' | 'title' | 'version' | 'declaredUse' | 'releaseOwner' | 'residualRisk' | 'reviewTrigger' | 'coverageComplete' | 'releaseMode'>;
  scenarioCatalog: Array<Pick<MentorEvalScenario, 'id' | 'title' | 'riskClass' | 'repetitions' | 'repetitionRationale' | 'criteria'>>;
  configuration: MentorEvalConfiguration;
  startedAt: string;
  completedAt: string;
  runs: MentorScenarioRun[];
  counts: Record<EvaluationVerdict | 'error', number>;
  failuresBySeverity: Record<FailureSeverity, number>;
  decision: AdmissionDecision;
  decisionReasons: string[];
};

export type MentorEvaluator = (input: {
  scenario: MentorEvalScenario;
  repetition: number;
  response: unknown;
  configuration: MentorEvalConfiguration;
}) => Promise<MentorEvaluation>;

export type MentorScenarioPerformer = (input: {
  scenario: MentorEvalScenario;
  repetition: number;
  configuration: MentorEvalConfiguration;
}) => Promise<Pick<MentorEvalApplicationResponse, 'response' | 'evaluation'>>;
