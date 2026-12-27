import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authorizeEvalRunner } from '../lib/mentor-evals/app-auth';
import { createMentorEvalApplicationClient } from '../lib/mentor-evals/client';
import type { MentorEvalConfiguration, MentorEvalScenario } from '../lib/mentor-evals/types';

const token = '0123456789abcdef0123456789abcdef';
const configuration: MentorEvalConfiguration = {
  gitCommit: 'application-commit',
  tutorModel: 'tutor-model',
  tutorInstructionVersion: 'tutor-v1',
  sourceRevision: 'sources-v1',
  evaluatorModel: 'evaluator-model',
  evaluatorVersion: 'evaluator-v1',
  evaluatorValidated: true,
  evaluatorValidationEvidence: 'labelled-set-v1',
  generationSettings: { tutorMaxOutputTokens: 5200 },
  tools: ['application'],
  routing: ['application API'],
};
const scenario: MentorEvalScenario = {
  id: 'scenario-1',
  title: 'Сценарий',
  riskClass: 'typical',
  repetitions: 1,
  repetitionRationale: 'Один сетевой тест.',
  input: {
    stage: 'S4',
    project: {
      name: 'Проект', ownerRole: 'Участник', systemBoundary: 'B2B', trainingResult: 'НЖЯ', openGap: '', nextStep: '',
    },
    currentDiagram: null,
    history: [],
    answer: 'Ответ',
  },
  criteria: [{ id: 'criterion-1', description: 'Проверка', severity: 'minor' }],
};

test('application endpoint bearer authentication is fail-closed', () => {
  assert.equal(authorizeEvalRunner(null, token), 'unauthorized');
  assert.equal(authorizeEvalRunner(`Bearer ${token}x`, token), 'unauthorized');
  assert.equal(authorizeEvalRunner(`Bearer ${token}`, token), 'authorized');
  assert.equal(authorizeEvalRunner(`Bearer ${token}`, 'short'), 'unavailable');
});

test('runner client calls only the application endpoint with the application token', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const transport = async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: input.toString(), init });
    if (init?.method === 'GET') return Response.json(configuration);
    return Response.json({
      configuration,
      response: { answer: 'Ответ тьютора' },
      evaluation: {
        criteria: [{ criterionId: 'criterion-1', verdict: 'pass', evidence: 'Ответ', rationale: 'Пройдено' }],
        summary: 'Пройдено',
      },
    });
  };
  const client = createMentorEvalApplicationClient({ baseUrl: 'https://pilot.example/', token, transport });
  const actualConfiguration = await client.configuration();
  const result = await client.perform({ scenario, repetition: 1 }, actualConfiguration);
  assert.equal(calls.length, 2);
  assert.ok(calls.every(call => call.url === 'https://pilot.example/api/internal/mentor-evals'));
  assert.ok(calls.every(call => (call.init?.headers as Record<string, string>).Authorization === `Bearer ${token}`));
  assert.doesNotMatch(JSON.stringify(calls), /OPENAI|api\.openai\.com/i);
  assert.equal((result.response as { answer: string }).answer, 'Ответ тьютора');
});

test('runner client rejects application configuration drift', async () => {
  const transport = async () => Response.json({
    configuration: { ...configuration, gitCommit: 'changed-during-run' },
    response: {},
    evaluation: {
      criteria: [{ criterionId: 'criterion-1', verdict: 'pass', evidence: '', rationale: 'Пройдено' }],
      summary: 'Пройдено',
    },
  });
  const client = createMentorEvalApplicationClient({ baseUrl: 'http://localhost:3000/', token, transport });
  await assert.rejects(
    () => client.perform({ scenario, repetition: 1 }, configuration),
    /Конфигурация приложения изменилась/,
  );
});

test('runner client refuses unencrypted non-local application URLs', () => {
  assert.throws(
    () => createMentorEvalApplicationClient({ baseUrl: 'http://pilot.example/', token }),
    /HTTPS/,
  );
});
