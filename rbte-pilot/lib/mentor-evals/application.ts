import 'server-only';
import { createOpenAiMentorEvaluator } from './evaluator';
import {
  mentorEvalApplicationRequestSchema,
  mentorEvalConfigurationSchema,
  type MentorEvalApplicationRequest,
  type MentorEvalApplicationResponse,
  type MentorEvalConfiguration,
} from './types';
import { reviewConfig } from '../review-openai';
import { generateValuePropositionMentorTurn } from '../value-proposition-mentor';
import { mentorDocumentationVersion, valuePropositionEvidence } from '../value-proposition-evidence';

function applicationCommit() {
  const commit = process.env.RBTE_APP_COMMIT
    ?? process.env.GIT_COMMIT
    ?? process.env.VERCEL_GIT_COMMIT_SHA;
  if (!commit?.trim()) throw new Error('Не задана версия приложения: установите RBTE_APP_COMMIT.');
  return commit.trim();
}

export function mentorEvalApplicationConfiguration(): MentorEvalConfiguration {
  const tutor = reviewConfig();
  const evaluatorModel = process.env.PILOT_EVAL_OPENAI_MODEL?.trim();
  if (!evaluatorModel) throw new Error('Не задана модель независимого оценщика: установите PILOT_EVAL_OPENAI_MODEL.');
  if (evaluatorModel === tutor.model) throw new Error('Модель оценщика должна отличаться от модели тьютора.');
  const gitCommit = applicationCommit();
  const evaluatorValidationEvidence = process.env.PILOT_EVAL_VALIDATION_EVIDENCE?.trim() ?? '';
  return mentorEvalConfigurationSchema.parse({
    gitCommit,
    tutorModel: tutor.model,
    tutorInstructionVersion: `value-proposition-mentor@${gitCommit}`,
    sourceRevision: `DS-RBTE=${mentorDocumentationVersion.dsRbte}; Pack-TOC=${mentorDocumentationVersion.packToc}`,
    evaluatorModel,
    evaluatorVersion: `mentor-evaluator-v1@${gitCommit}`,
    evaluatorValidated: Boolean(evaluatorValidationEvidence),
    evaluatorValidationEvidence,
    generationSettings: { tutorMaxOutputTokens: 5200, evaluatorMaxOutputTokens: 5000 },
    tools: ['verified mentor evidence bundle', 'OpenAI Responses API'],
    routing: ['scenario → application API → value-proposition mentor → independent evaluator → admission report'],
  });
}

export async function performMentorEvaluation(
  rawInput: MentorEvalApplicationRequest,
): Promise<MentorEvalApplicationResponse> {
  const input = mentorEvalApplicationRequestSchema.parse(rawInput);
  const configuration = mentorEvalApplicationConfiguration();
  const tutor = reviewConfig();
  const response = await generateValuePropositionMentorTurn({
    ...input.scenario.input,
    methodEvidence: valuePropositionEvidence(input.scenario.input.stage).map(source => ({
      ...source,
      origin: 'verified-cache' as const,
      fetchedAt: new Date().toISOString(),
      excerptSha256: source.sha256,
    })),
  });
  const evaluation = await createOpenAiMentorEvaluator({
    apiKey: tutor.key,
    model: configuration.evaluatorModel,
  })({
    scenario: input.scenario,
    repetition: input.repetition,
    response,
    configuration,
  });
  return { configuration, response, evaluation };
}
