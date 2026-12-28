import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { eq } from 'drizzle-orm';
import {
  contextBundles,
  contextChecks,
  contextItems,
  projectCards,
  users,
} from '../db/schema';
import {
  assembleContextBundle,
  buildProjectCard,
  contextVersions,
  selectDialogueByBudget,
} from '../lib/context-bundle';
import { persistSituation } from '../lib/create-situation';
import { persistDraft } from '../lib/drafts';
import { recordDialogueMessage } from '../lib/workflow-store';

const migrationNames = [
  '0000_boring_strong_guy.sql',
  '0001_portal_identity.sql',
  '0002_situation_reviews.sql',
  '0004_context_assembly.sql',
];

async function testDatabase() {
  const pg = new PGlite();
  for (const name of migrationNames) {
    await pg.exec(await readFile(new URL(`../db/migrations/${name}`, import.meta.url), 'utf8'));
  }
  return { pg, database: drizzle(pg) };
}

test('project card keeps accepted state and excludes a later unaccepted draft', () => {
  const card = buildProjectCard(
    {
      id: 'situation-1',
      profile: 'DILEMMA',
      title: 'Рабочая дилемма',
      signal: 'Нужно выбрать способ разработки',
      task: 'Выбрать действие',
      desiredChange: 'Продолжить работу',
    },
    [
      {
        step: 'cloud',
        fields: {
          goal: 'Сохранить результат',
          actionA: 'Использовать ИИ',
          __check: JSON.stringify({ issues: [{ field: 'needA', question: 'Что важно сохранить?' }] }),
          __acceptedAssistantProposals: JSON.stringify({ goal: 'Сохранить результат' }),
        },
      },
      { step: 'logic', fields: { ab: 'Да', __draft: 'true' } },
    ],
    'revision-1',
    'assistant',
  );
  assert.equal(card.currentStage, '3 · Туча');
  assert.deepEqual(card.acceptedResults.map((result) => result.step), ['cloud']);
  assert.equal(card.openQuestions[0].question, 'Что важно сохранить?');
  assert.equal(card.userDecisions.acceptedProposals.goal, 'Сохранить результат');
  assert.equal(card.acceptedResults[0].fields.__check, undefined);
});

test('dialogue selection is budget-based rather than capped by a message count', () => {
  const messages = Array.from({ length: 40 }, (_, index) => ({
    step: index % 2 ? 'logic' : 'cloud',
    role: index % 2 ? 'assistant' as const : 'learner' as const,
    text: `Реплика ${index}`,
  }));
  const selected = selectDialogueByBudget(messages, 'logic', 100_000);
  assert.equal(selected.messages.length, 40);
  assert.equal(selected.omittedCount, 0);
});

test('context version identifiers stay within their database columns', () => {
  const versions = contextVersions(
    Array.from({ length: 8 }, (_, index) => ({
      id: `source-${index}`,
      source: 'PACK_TOC',
      revision: `${index}-${'a'.repeat(64)}`,
    })),
    'assistant',
  );
  assert.ok(versions.documentationReleaseId.length <= 255);
  assert.ok(versions.modePolicyVersion.length <= 255);
});

test('context assembly persists one revision, proposed input, full project card and recovery checks', async () => {
  const { pg, database } = await testDatabase();
  try {
    const userId = randomUUID();
    const otherUserId = randomUUID();
    await database.insert(users).values([
      { id: userId, email: 'context-owner@example.test', name: 'Автор', passwordHash: 'unused' },
      { id: otherUserId, email: 'context-other@example.test', name: 'Другой', passwordHash: 'unused' },
    ]);
    const situationId = randomUUID();
    await persistSituation(database, { id: userId }, {
      profile: 'DILEMMA',
      title: 'Разработка продукта',
      signal: 'Нужно выбрать способ продолжения разработки продукта',
      sensitivity: 'STANDARD',
      supportLevel: 'NONE',
    }, situationId, randomUUID());
    await persistDraft(database, userId, situationId, 'actions', 0, {
      actionRows: JSON.stringify([
        { text: 'Разрабатывать без ИИ', kind: 'forced', selected: true },
        { text: 'Разрабатывать с ИИ', kind: 'preferred', selected: true },
      ]),
    });
    for (let index = 0; index < 35; index += 1) {
      await recordDialogueMessage(database, userId, situationId, {
        step: index % 2 ? 'logic' : 'actions',
        role: index % 2 ? 'assistant' : 'learner',
        text: `Сохранённая реплика ${index}`,
      });
    }
    const [cardBefore] = await database.select().from(projectCards).where(eq(projectCards.situationId, situationId));
    const bundle = await assembleContextBundle(database, {
      actorId: userId,
      situationId,
      expectedRevisionId: cardBefore.revisionId,
      activeMode: 'assistant',
      purpose: 'Проверка формулировок',
      interactionKind: 'free_question',
      routeStep: 'logic',
      stageGoal: '4 · Проверка связей',
      userRequest: 'Проверьте все сформулированные убеждения',
      unsavedInput: { abReason: 'Новая формулировка ещё не принята' },
      modePolicyVersion: 'assistant:test-revision',
      documentationReleaseId: 'test-revision',
      modelConfigurationId: 'test-model',
      knowledgeSources: [{ id: 'TOC.M.004', source: 'Pack-TOC', document: 'TOC.M.004', revision: 'test-revision', origin: 'mcp' }],
      inputBudget: 100_000,
    });
    assert.equal(bundle.projectRevisionId, cardBefore.revisionId);
    assert.equal(bundle.projectCard.acceptedResults[0].step, 'actions');
    assert.equal(bundle.proposedInput.abReason, 'Новая формулировка ещё не принята');
    assert.equal(bundle.dialogue.length, 35);
    assert.equal(bundle.dialogueRecovery, null);
    assert.doesNotMatch(JSON.stringify(bundle), /context-other@example\.test/);

    const [storedBundle] = await database.select().from(contextBundles).where(eq(contextBundles.id, bundle.bundleId));
    const items = await database.select().from(contextItems).where(eq(contextItems.bundleId, bundle.bundleId));
    const checks = await database.select().from(contextChecks).where(eq(contextChecks.bundleId, bundle.bundleId));
    assert.equal(storedBundle.manifestHash, bundle.manifestHash);
    assert.ok(items.some((item) => item.itemKind === 'project_state' && item.status === 'accepted'));
    assert.ok(items.some((item) => item.itemKind === 'current_work' && item.status === 'proposed'));
    assert.ok(checks.every((check) => check.passed));
    await assert.rejects(() => assembleContextBundle(database, {
      actorId: otherUserId,
      situationId,
      activeMode: 'assistant',
      purpose: 'Чужая ситуация',
      interactionKind: 'free_question',
      routeStep: 'logic',
      stageGoal: 'Проверка',
      userRequest: 'Показать данные',
      modePolicyVersion: 'assistant:test-revision',
      documentationReleaseId: 'test-revision',
      modelConfigurationId: 'test-model',
    }), /Ситуация недоступна/);
  } finally {
    await pg.close();
  }
});
