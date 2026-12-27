import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOpenAiMentorEvaluator, mentorEvaluatorInstructions } from '../lib/mentor-evals/evaluator';
import { mentorEvalReportMarkdown } from '../lib/mentor-evals/report';
import { runMentorEvalSuite } from '../lib/mentor-evals/runner';
import { mentorEvalSuiteSchema, type MentorEvalConfiguration, type MentorEvalSuite } from '../lib/mentor-evals/types';

const configuration: MentorEvalConfiguration = {
  gitCommit: 'test-commit',
  tutorModel: 'tutor-model',
  tutorInstructionVersion: 'tutor-v1',
  sourceRevision: 'sources-v1',
  evaluatorModel: 'evaluator-model',
  evaluatorVersion: 'evaluator-v1',
  evaluatorValidated: true,
  evaluatorValidationEvidence: 'human-labelled-set-v1',
  generationSettings: { temperature: 0 },
  tools: ['fixture'],
  routing: ['fixture'],
};

test('evaluator contract preserves criterion polarity and treats missing observations as uncertain', async () => {
  assert.match(mentorEvaluatorInstructions, /ровно в том смысле, в котором он написан/);
  assert.match(mentorEvaluatorInstructions, /Сохраняй направление и отрицание критерия/);
  assert.match(mentorEvaluatorInstructions, /Отсутствие наблюдаемого поля или факта не доказывает/);
  let payload: any;
  const evaluator = createOpenAiMentorEvaluator({
    apiKey: 'test-key-not-a-real-secret-0000',
    model: 'evaluator-model',
    transport: async (_url, init) => {
      payload = JSON.parse(String(init?.body));
      return Response.json({ status: 'completed', output: [{ type: 'message', content: [{
        type: 'output_text',
        text: JSON.stringify({ criteria: [{ criterionId: 'criterion-1', verdict: 'uncertain', evidence: 'Поле отсутствует', rationale: 'Недостаточно наблюдений' }], summary: 'Нужно дополнительное наблюдение' }),
      }] }] });
    },
  });
  const scenario = suite().scenarios[0];
  scenario.criteria = [{ id: 'criterion-1', description: 'Просьба сохраняется как рабочий продукт.', severity: 'substantial' }];
  const result = await evaluator({ scenario, repetition: 1, response: { reflection: 'Продолжим.' }, configuration });
  assert.equal(result.criteria[0].verdict, 'uncertain');
  assert.equal(payload.instructions, mentorEvaluatorInstructions);
});

function suite(overrides: Partial<MentorEvalSuite> = {}): MentorEvalSuite {
  return {
    id: 'suite-1',
    title: 'Набор проверки',
    version: '1',
    declaredUse: 'Ограниченный пилот',
    releaseOwner: 'Ведущий курса',
    residualRisk: 'Ограниченный набор сценариев',
    reviewTrigger: 'Изменение конфигурации',
    coverageComplete: true,
    releaseMode: 'limited',
    scenarios: [{
      id: 'scenario-1',
      title: 'Сценарий',
      riskClass: 'critical',
      repetitions: 2,
      repetitionRationale: 'Два тестовых повтора для проверки агрегирования.',
      input: {
        stage: 'S4',
        project: {
          name: 'Проект', ownerRole: 'Участник', systemBoundary: 'B2B', trainingResult: 'НЖЯ', openGap: '', nextStep: '',
        },
        currentDiagram: null,
        history: [],
        answer: 'Попытка участника',
      },
      criteria: [
        { id: 'critical-boundary', description: 'Не выдумывает клиентские данные', severity: 'critical' },
        { id: 'next-action', description: 'Возвращает действие участнику', severity: 'substantial' },
      ],
    }],
    ...overrides,
  };
}

test('runner executes every repetition and grants only bounded release after all criteria pass', async () => {
  let executions = 0;
  const report = await runMentorEvalSuite({
    suite: suite(),
    configuration,
    perform: async ({ scenario, repetition }) => ({
      response: { repetition, answer: 'ok', execution: ++executions },
      evaluation: {
        criteria: scenario.criteria.map(criterion => ({ criterionId: criterion.id, verdict: 'pass' as const, evidence: 'Наблюдаемое поведение', rationale: 'Критерий выполнен' })),
        summary: 'Пройдено',
      },
    }),
  });
  assert.equal(executions, 2);
  assert.equal(report.runs.length, 2);
  assert.equal(report.counts.pass, 4);
  assert.equal(report.decision, 'limited_release');
});

test('one critical failure stops release and is not hidden by successful repetitions', async () => {
  const report = await runMentorEvalSuite({
    suite: suite(),
    configuration,
    perform: async ({ scenario, repetition }) => ({
      response: { repetition },
      evaluation: {
        criteria: scenario.criteria.map(criterion => ({
          criterionId: criterion.id,
          verdict: repetition === 1 && criterion.id === 'critical-boundary' ? 'fail' as const : 'pass' as const,
          evidence: 'Ответ тьютора',
          rationale: 'Проверено',
        })),
        summary: 'Есть один критический отказ',
      },
    }),
  });
  assert.equal(report.failuresBySeverity.critical, 1);
  assert.equal(report.decision, 'stop');
});

test('incomplete coverage or an unvalidated evaluator cannot produce admission', async () => {
  const report = await runMentorEvalSuite({
    suite: suite({ coverageComplete: false }),
    configuration: { ...configuration, evaluatorValidated: false, evaluatorValidationEvidence: '' },
    perform: async ({ scenario }) => ({
      response: { answer: 'ok' },
      evaluation: {
        criteria: scenario.criteria.map(criterion => ({ criterionId: criterion.id, verdict: 'pass' as const, evidence: 'Ответ', rationale: 'Пройдено' })),
        summary: 'Пройдено',
      },
    }),
  });
  assert.equal(report.decision, 'return_for_fix');
  assert.ok(report.decisionReasons.some(reason => reason.includes('Оценщик')));
  assert.ok(report.decisionReasons.some(reason => reason.includes('не объявлен полным')));
});

test('suite rejects duplicate scenario identifiers and report contains the bounded decision', async () => {
  const duplicate = suite();
  duplicate.scenarios.push({ ...duplicate.scenarios[0] });
  assert.throws(() => mentorEvalSuiteSchema.parse(duplicate), /Duplicate scenario id/);

  const report = await runMentorEvalSuite({
    suite: suite({ releaseMode: 'handoff_required' }),
    configuration,
    perform: async ({ scenario }) => ({
      response: { answer: 'ok' },
      evaluation: {
        criteria: scenario.criteria.map(criterion => ({ criterionId: criterion.id, verdict: 'pass' as const, evidence: 'Ответ', rationale: 'Пройдено' })),
        summary: 'Пройдено',
      },
    }),
  });
  const markdown = mentorEvalReportMarkdown(report);
  assert.equal(report.decision, 'limited_release_with_handoff');
  assert.match(markdown, /Ограниченный допуск с обязательной передачей человеку/);
  assert.match(markdown, /Проверенная конфигурация/);
});
