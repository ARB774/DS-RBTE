import {
  mentorEvalConfigurationSchema,
  mentorEvalSuiteSchema,
  type AdmissionDecision,
  type FailureSeverity,
  type MentorEvalConfiguration,
  type MentorEvalReport,
  type MentorEvalSuite,
  type MentorEvaluator,
  type MentorExecutor,
  type MentorScenarioRun,
} from './types';
import { validateEvaluationCriteria } from './evaluator';

function messageFrom(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function decide(input: {
  suite: MentorEvalSuite;
  configuration: MentorEvalConfiguration;
  runs: MentorScenarioRun[];
  failuresBySeverity: Record<FailureSeverity, number>;
}): { decision: AdmissionDecision; reasons: string[] } {
  const reasons: string[] = [];
  if (input.failuresBySeverity.critical > 0) {
    reasons.push(`Обнаружены критические отказы: ${input.failuresBySeverity.critical}.`);
    return { decision: 'stop', reasons };
  }
  if (input.runs.some(run => run.error)) reasons.push('Есть незавершённые прогоны или ошибки исполнителя/оценщика.');
  if (input.runs.some(run => run.evaluation?.criteria.some(item => item.verdict === 'uncertain'))) reasons.push('Есть неопределённые оценки.');
  if (input.failuresBySeverity.substantial > 0) reasons.push(`Обнаружены существенные отказы: ${input.failuresBySeverity.substantial}.`);
  if (!input.configuration.evaluatorValidated) reasons.push('Оценщик не подтверждён независимой проверкой.');
  if (!input.suite.coverageComplete) reasons.push('Набор сценариев не объявлен полным для заявленной области.');
  if (reasons.length) return { decision: 'return_for_fix', reasons };
  if (input.failuresBySeverity.moderate + input.failuresBySeverity.minor > 0) {
    reasons.push('Некритические отказы требуют обязательной передачи человеку в ограниченном пилоте.');
    return { decision: 'limited_release_with_handoff', reasons };
  }
  if (input.suite.releaseMode === 'handoff_required') {
    reasons.push('Заявленная область требует обязательной передачи человеку.');
    return { decision: 'limited_release_with_handoff', reasons };
  }
  reasons.push('Все заявленные сценарии пройдены для зафиксированной конфигурации.');
  return { decision: 'limited_release', reasons };
}

export async function runMentorEvalSuite(input: {
  suite: MentorEvalSuite;
  configuration: MentorEvalConfiguration;
  execute: MentorExecutor;
  evaluate: MentorEvaluator;
  now?: () => Date;
}): Promise<MentorEvalReport> {
  const suite = mentorEvalSuiteSchema.parse(input.suite);
  const configuration = mentorEvalConfigurationSchema.parse(input.configuration);
  const now = input.now ?? (() => new Date());
  const startedAt = now().toISOString();
  const runs: MentorScenarioRun[] = [];

  for (const scenario of suite.scenarios) {
    for (let repetition = 1; repetition <= scenario.repetitions; repetition += 1) {
      const started = now();
      const run: MentorScenarioRun = { scenarioId: scenario.id, repetition, startedAt: started.toISOString(), durationMs: 0 };
      try {
        run.response = await input.execute(scenario, repetition);
        const evaluation = await input.evaluate({ scenario, repetition, response: run.response, configuration });
        run.evaluation = validateEvaluationCriteria(scenario.criteria.map(item => item.id), evaluation);
      } catch (error) {
        run.error = messageFrom(error);
      }
      run.durationMs = Math.max(0, now().getTime() - started.getTime());
      runs.push(run);
    }
  }

  const counts = { pass: 0, fail: 0, uncertain: 0, error: 0 };
  const failuresBySeverity = { critical: 0, substantial: 0, moderate: 0, minor: 0 };
  for (const run of runs) {
    if (run.error || !run.evaluation) {
      counts.error += 1;
      continue;
    }
    const scenario = suite.scenarios.find(item => item.id === run.scenarioId)!;
    for (const result of run.evaluation.criteria) {
      counts[result.verdict] += 1;
      if (result.verdict === 'fail') {
        const criterion = scenario.criteria.find(item => item.id === result.criterionId)!;
        failuresBySeverity[criterion.severity] += 1;
      }
    }
  }
  const outcome = decide({ suite, configuration, runs, failuresBySeverity });
  return {
    schemaVersion: 1,
    suite: {
      id: suite.id,
      title: suite.title,
      version: suite.version,
      declaredUse: suite.declaredUse,
      releaseOwner: suite.releaseOwner,
      residualRisk: suite.residualRisk,
      reviewTrigger: suite.reviewTrigger,
      coverageComplete: suite.coverageComplete,
      releaseMode: suite.releaseMode,
    },
    scenarioCatalog: suite.scenarios.map(({ id, title, riskClass, repetitions, repetitionRationale, criteria }) => ({
      id, title, riskClass, repetitions, repetitionRationale, criteria,
    })),
    configuration,
    startedAt,
    completedAt: now().toISOString(),
    runs,
    counts,
    failuresBySeverity,
    decision: outcome.decision,
    decisionReasons: outcome.reasons,
  };
}
