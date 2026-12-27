import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { immunityAssumptionSchema, immunityBoundaryConcern, immunityCommitmentSchema, immunityDefinition, immunityFieldExplanations, immunityFieldOrder, immunityStages, nextUnansweredImmunityCursor, normalizeImmunityDraft } from '../lib/immunity-route';
import { creationFieldKeysForProfile } from '../lib/review-types';
import { definitionFor, parseStepFields } from '../lib/steps';
import { checkStep } from '../lib/workflow-check';

const complete = Object.fromEntries(immunityDefinition.fields.filter((field) => field.required).map((field) => [field.key, `Ответ: ${field.key}`]));

test('immunity profile has one dedicated route with one user-confirmed chain', () => {
  assert.equal(definitionFor('immunity', 'IMMUNITY')?.title, 'Иммунитет к изменениям');
  assert.equal(definitionFor('immunity', 'DILEMMA'), undefined);
  assert.deepEqual(immunityFieldOrder, immunityStages.flatMap((stage) => stage.fields));
  for (const key of ['goalB', 'desiredD', 'returnDp', 'threatBeforeC', 'commitmentC', 'assumptionDC', 'bigAssumption', 'safeAction']) {
    assert.ok(immunityDefinition.fields.some((field) => field.key === key && field.required), key);
  }
});

test('route permits a true belief that the person consciously stops following', () => {
  const choice = immunityDefinition.fields.find((field) => field.key === 'beliefChoice');
  assert.ok(choice?.options?.some((option) => option.includes('верным, но не руководствоваться')));
  assert.ok(!immunityDefinition.fields.some((field) => /\bпроба\b/iu.test(`${field.label} ${field.hint || ''}`)));
});

test('threat, C and both assumptions are separate, explained and ordered', () => {
  for (const key of ['goalB', 'returnDp', 'desiredD', 'threatBeforeC', 'commitmentC', 'assumptionDC', 'bigAssumption']) assert.ok(immunityFieldExplanations[key]?.length, key);
  assert.deepEqual(immunityFieldOrder.slice(0, 7), ['goalB', 'returnDp', 'desiredD', 'threatBeforeC', 'commitmentC', 'assumptionDC', 'bigAssumption']);
  assert.match(immunityDefinition.fields.find((field) => field.key === 'desiredD')?.label || '', /противоположно D′/);
  const threat = immunityDefinition.fields.find((field) => field.key === 'threatBeforeC');
  const commitment = immunityDefinition.fields.find((field) => field.key === 'commitmentC');
  assert.match(threat?.label || '', /самым неприятным, тревожным или страшным/);
  assert.match(threat?.hint || '', /настоящая угроза лично для меня/);
  assert.match(commitment?.label || '', /Какую потребность вы защищаете/);
  assert.match(commitment?.hint || '', /именно потребность C, а не угрозу/);
  assert.match(immunityFieldExplanations.returnDp || '', /одним-двумя людьми/);
  assert.match(immunityFieldExplanations.returnDp || '', /наблюдаемые действия или бездействие/);
  assert.match(immunityFieldExplanations.desiredD || '', /противоположное действие в той же ситуации/);
  assert.doesNotMatch(immunityFieldExplanations.desiredD || '', /не подставляется помощником/);
  assert.match(immunityFieldExplanations.commitmentC || '', /потребность, которую вы хотите защитить, предпринимая действия D′/);
  assert.doesNotMatch(immunityFieldExplanations.commitmentC || '', /приверженность|помощник/);
  assert.match(immunityFieldExplanations.assumptionDC || '', /почему действие D ставит под угрозу потребность C/);
  assert.match(immunityFieldExplanations.bigAssumption || '', /почему вы считаете действие D′ необходимым для защиты потребности C/);
  assert.doesNotMatch(immunityFieldExplanations.bigAssumption || '', /после исходного предположения D–C/);
  const sourceAssumption = immunityDefinition.fields.find((field) => field.key === 'assumptionDC');
  const bigAssumption = immunityDefinition.fields.find((field) => field.key === 'bigAssumption');
  assert.match(sourceAssumption?.hint || '', /не большое допущение Кигана/);
  assert.equal(bigAssumption?.label, 'Почему без действия D′ ваша потребность C окажется под угрозой?');
  assert.match(bigAssumption?.hint || '', /Если я перестану действовать по D′, то/);
  assert.match(bigAssumption?.hint || '', /почему из-за этого потребность C окажется под угрозой/);
  assert.doesNotMatch(bigAssumption?.label || '', /перестанете защищать C привычным способом/);
  assert.ok(immunityStages.some((stage) => stage.key === 'commitment' && stage.title === 'Защищаемая потребность C'));
  const assumptionStage = immunityStages.find((stage) => stage.key === 'assumption');
  assert.equal(assumptionStage?.intro, 'Теперь сформулируйте большое допущение: убеждение, которое объясняет, почему действие D′ кажется вам необходимым для защиты потребности C.');
  assert.doesNotMatch(assumptionStage?.intro || '', /измените смысл C|серьёзное последствие|не перебирайте предположения/);
  assert.equal(immunityFieldOrder.length, 21);
  assert.ok(immunityDefinition.fields.some((field) => field.key === '__routeCursor' && !field.required));
  assert.ok(!immunityDefinition.fields.some((field) => field.key === 'profileFit'));
});

test('legacy C answer becomes a threat and C is asked separately', () => {
  const migrated = normalizeImmunityDraft({ commitmentC: 'Я боюсь не успеть выполнить задуманное' });
  assert.equal(migrated.threatBeforeC, 'Я боюсь не успеть выполнить задуманное');
  assert.equal(migrated.commitmentC, '');
  assert.equal(migrated.__commitmentSchema, immunityCommitmentSchema);
  const current = normalizeImmunityDraft({ __commitmentSchema: immunityCommitmentSchema, commitmentC: 'Сохранять возможность выполнить значимое для меня дело' });
  assert.equal(current.threatBeforeC, undefined);
  assert.match(current.commitmentC, /Сохранять возможность/);
});

test('legacy answer is kept as the D-C assumption and big assumption remains ahead', () => {
  const migrated = normalizeImmunityDraft({ bigAssumption: 'Если действовать по D, то C окажется под угрозой' });
  assert.equal(migrated.assumptionDC, 'Если действовать по D, то C окажется под угрозой');
  assert.equal(migrated.bigAssumption, '');
  assert.equal(migrated.__assumptionSchema, immunityAssumptionSchema);
  const current = normalizeImmunityDraft({ __assumptionSchema: immunityAssumptionSchema, bigAssumption: 'Новое большое допущение' });
  assert.equal(current.assumptionDC, undefined);
  assert.equal(current.bigAssumption, 'Новое большое допущение');
});

test('route skips an already answered D-C assumption', () => {
  const fields = { commitmentC: 'Защищать возможность завершить важное дело', assumptionDC: 'D угрожает C', bigAssumption: '' };
  const afterC = immunityFieldOrder.indexOf('commitmentC');
  assert.equal(nextUnansweredImmunityCursor(fields, afterC), immunityFieldOrder.indexOf('bigAssumption'));
});

test('route warns about another cause without blocking the map', () => {
  assert.match(immunityBoundaryConcern({goalB:'Хочу изменить работу, но мне не хватает полномочий'})||'', /полномочий/);
  assert.match(immunityBoundaryConcern({desiredD:'Я не умею пользоваться новым инструментом'})||'', /знания/);
  assert.equal(immunityBoundaryConcern({returnDp:'На совещании снова молчу и не предлагаю идею'}), undefined);
});

test('dedicated step validates required answers and accepts a complete plan', () => {
  assert.ok(checkStep('immunity', 'IMMUNITY', {}).issues.some((issue) => issue.field === 'goalB'));
  assert.equal(checkStep('immunity', 'IMMUNITY', complete).issues.length, 0);
  const parsed = parseStepFields('immunity', { ...complete, beliefChoice: 'Пока недостаточно данных' }, 'IMMUNITY');
  assert.equal(parsed.goalB, 'Ответ: goalB');
});

test('creation and dashboard lead immunity situations to the dedicated page', async () => {
  const action = await readFile(new URL('../app/actions/situations.ts', import.meta.url), 'utf8');
  const dashboard = await readFile(new URL('../app/dashboard/page.tsx', import.meta.url), 'utf8');
  const creation = await readFile(new URL('../app/components/creation-form.tsx', import.meta.url), 'utf8');
  assert.match(action, /data\.profile==='IMMUNITY'\?'immunity'/);
  assert.match(dashboard, /profile==='IMMUNITY'\)return 'immunity'/);
  assert.match(creation, /\[data-profile="IMMUNITY"\] \.creation-extra,/);
  assert.match(creation, /\[data-profile="DILEMMA"\] \.sensitivity-field/);
  assert.match(creation, /\[data-profile="IMMUNITY"\] \.sensitivity-field\{display:none\}/);
  assert.match(creation, /control\.disabled=profile==='IMMUNITY'/);
  assert.match(creation, /control\.disabled=hidesSensitivity/);
});

test('immunity description does not show generic situation fields', () => {
  assert.deepEqual(creationFieldKeysForProfile('IMMUNITY'), ['title', 'profile', 'signal']);
  for (const key of ['sensitivity', 'task', 'desiredChange', 'experience', 'authority', 'supportLevel']) {
    assert.ok(!creationFieldKeysForProfile('IMMUNITY').includes(key), key);
  }
  assert.ok(!creationFieldKeysForProfile('DILEMMA').includes('sensitivity'));
});

test('immunity page uses the same step, diagram and sticky action frame as personal dilemma', async () => {
  const workspace = await readFile(new URL('../app/components/immunity-workspace.tsx', import.meta.url), 'utf8');
  const page = await readFile(new URL('../app/situations/[id]/immunity/page.tsx', import.meta.url), 'utf8');
  assert.match(workspace, /Шаг \{currentStageIndex \+ 1\} из \{immunityStages\.length\}/);
  assert.match(workspace, /className="dilemma-cloud-window"/);
  assert.match(workspace, /<CloudDiagram profile="IMMUNITY"[^>]+showThreatDC/);
  assert.match(workspace, /needB: fields\.commitmentC/);
  assert.match(workspace, /actionB: fields\.returnDp/);
  assert.match(workspace, /Исходное предположение D–C: почему D угрожает C/);
  assert.match(workspace, /Большое допущение Кигана: почему ради C вы возвращаетесь к D′/);
  assert.match(workspace, /fields\.assumptionDC/);
  assert.match(workspace, /className="sticky bottom-0 bg-white border-t p-4 space-y-2"/);
  assert.match(workspace, /Сохранить черновик/);
  assert.doesNotMatch(workspace, /Сохранить план|План безопасной проверки/);
  assert.match(workspace, /await store\(cursor, true\)[\s\S]+router\.push\(`\/situations\/\$\{id\}\/summary`\)/);
  assert.match(workspace, /Границы применения карты/);
  assert.match(workspace, /недостатком способа, условий или полномочий/);
  assert.match(workspace, /__routeCursor: String\(savedCursor\)/);
  assert.match(workspace, /await store\(nextCursor, true\)/);
  assert.match(workspace, /Ответ и место продолжения сохранены/);
  assert.match(workspace, /writeRouteCache\(cacheKey/);
  assert.match(workspace, /Восстановлен текст, который не успел сохраниться/);
  assert.match(workspace, /normalizeImmunityDraft/);
  assert.match(workspace, /fields\.__assumptionSchema === immunityAssumptionSchema/);
  assert.match(workspace, /fields\.__commitmentSchema !== immunityCommitmentSchema/);
  assert.match(workspace, /Теперь отдельно сформулируйте потребность C/);
  assert.match(workspace, /Ответ сохранён как исходное предположение D–C/);
  assert.match(page, /legacyAssumption/);
  assert.match(page, /legacyCommitment/);
  assert.match(page, /immunityFieldOrder\.indexOf\('commitmentC'\)/);
  assert.match(page, /immunityFieldOrder\.indexOf\('bigAssumption'\)/);
  assert.doesNotMatch(workspace, /immunity-profile-fit/);
});
