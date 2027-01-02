import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dilemmaAssistantEvidence, mentorDocumentationVersion, valuePropositionEvidence } from '../lib/value-proposition-evidence';
import { valuePropositionStages } from '../lib/value-proposition-route';
import { readPinnedSource } from './pinned-source';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dilemmaSteps } from '../lib/dilemma-route';

function readAssistantDocuments() {
  return {
    common: readFileSync(new URL('../../WP-45/Общий навык помощников.md', import.meta.url), 'utf8'),
    profile: readFileSync(new URL('../../WP-45/ТЗ помощника по построению личной дилеммы.md', import.meta.url), 'utf8'),
    criteria: readFileSync(new URL('../../WP-45/Критерии приёмки профиля Личная дилемма.md', import.meta.url), 'utf8'),
  };
}

test('bundled excerpts match the pinned repository documents without invented method text', async () => {
  const checked = new Set<string>();
  for (const stage of valuePropositionStages) for (const source of valuePropositionEvidence(stage)) {
    if (checked.has(source.id)) continue;
    checked.add(source.id);
    const text = await readPinnedSource(source);
    assert.equal(createHash('sha256').update(text).digest('hex'), source.sha256);
    assert.ok(text.includes(source.text));
  }
});

test('each mentor stage receives substantive pinned DS-RBTE evidence', () => {
  for (const stage of valuePropositionStages) {
    const evidence = valuePropositionEvidence(stage);
    assert.ok(evidence.some(s => s.id === 'DS-RBTE.CORE'));
    assert.ok(evidence.some(s => s.id === `DS-RBTE.${stage}`));
    for (const source of evidence) {
      assert.match(source.commit, /^[a-f0-9]{40}$/);
      assert.match(source.sha256, /^[a-f0-9]{64}$/);
      assert.ok(source.text.length > 100);
    }
  }
});

test('cloud and assumptions receive Pack-TOC; S0 gets admission criteria rather than cloud procedure', () => {
  assert.ok(valuePropositionEvidence('S5').some(s => s.id === 'TOC.M.003'));
  assert.ok(valuePropositionEvidence('S6.2').some(s => s.id === 'TOC.WP.003'));
  assert.ok(valuePropositionEvidence('S8').some(s => s.id === 'TOC.WP.006'));
  const admission = valuePropositionEvidence('S0');
  assert.ok(!admission.some(s => s.id.startsWith('TOC.')));
  assert.match(admission.find(s => s.id === 'DS-RBTE.S0')!.text, /доступ|данны/);
});

test('personal dilemma receives its cloud pattern and mandatory assumption analysis method', () => {
  const evidence = dilemmaAssistantEvidence('cloud').filter(source => source.repo === 'Victor57618/Pack-TOC');
  assert.deepEqual(evidence.map(source => source.id), ['TOCT.13', 'TOC.M.004']);
});

test('assistant documentation is available on every personal-dilemma route step', () => {
  for (const [step] of dilemmaSteps) {
    const ids = dilemmaAssistantEvidence(step).map(source => source.id);
    assert.ok(ids.includes('DS-RBTE.ASSISTANT-SKILL'), step);
    assert.ok(ids.includes('DS-RBTE.DILEMMA.ASSISTANT-SPEC'), step);
    assert.ok(ids.includes('TOCT.13'), step);
    assert.ok(ids.includes('TOC.M.004'), step);
  }
});

test('точные элементы C–D′ доставляются в документах на каждом шаге личной дилеммы', () => {
  for (const [step] of dilemmaSteps) {
    const evidence = dilemmaAssistantEvidence(step);
    const common = evidence.find(source => source.id === 'DS-RBTE.ASSISTANT-SKILL')?.text ?? '';
    const profile = evidence.find(source => source.id === 'DS-RBTE.DILEMMA.ASSISTANT-SPEC')?.text ?? '';
    assert.ok(common.includes('сохраняет точные конечные элементы'), `${step}: проверка точных элементов отсутствует`);
    assert.ok(common.includes('результат по D–C не закрывает разрыв C–D′'), `${step}: проверки связей не разделены`);
    assert.ok(/не опрашивая участника\s+повторно/.test(common), `${step}: повторное использование принятых ответов отсутствует`);
    assert.ok(profile.includes('полной ответственности за второе направление'), `${step}: точное действие не сохранено в профиле`);
    assert.ok(profile.includes('Пригодность каждой записи фиксируется по конкретной связи'), `${step}: раздельные результаты отсутствуют`);
  }
});

test('рабочие документы требуют механизма на точной связи до выбора, а не формального покрытия', () => {
  // This checks the editable specification, not model behaviour or delivery of
  // uncommitted changes: the application bundle remains pinned to its Git revision.
  const { common, criteria } = readAssistantDocuments();
  const mechanismStart = common.indexOf('**Проверка действия кандидата на точную посылку и связь.**');
  const mechanismEnd = common.indexOf('Если допуск не получен, помощник фиксирует текущую часть', mechanismStart);
  assert.ok(mechanismStart >= 0 && mechanismEnd > mechanismStart, 'отдельное правило проверки механизма отсутствует');
  const mechanism = common.slice(mechanismStart, mechanismEnd);
  assert.match(mechanism, /именно данная посылка на данной связи/);
  assert.match(mechanism, /возможном сохранении его истинности/);
  assert.match(mechanism, /для принятой посылки механизм ещё не показан, выбор остаётся закрытым/);
  assert.match(mechanism, /сохраняет идею с правильной\s+привязкой/);
  assert.match(mechanism, /Нельзя молча удалять посылку, переименовывать её в факт/);
  assert.match(common, /П2 «каждому направлению ежедневно нужны собственные решения» и П3/);
  assert.match(criteria, /Для П2\/П3 на A–C предложены самостоятельные команды/);
  assert.match(criteria, /не засчитывается как механизм снятия ограничивающей силы/);
});

test('рабочие документы сохраняют генерацию по всем посылкам до выбора и предварительного отбора', () => {
  const { common, profile, criteria } = readAssistantDocuments();
  assert.match(common, /Генерация кандидатов предшествует выбору и помогает исследовать посылки/);
  assert.match(common, /кандидатов для всех принятых в работу посылок, а не только для заранее признанных\s+ограничивающими/);
  assert.match(common, /Статус «сохраняемая посылка»[\s\S]*?не заменяют генерацию кандидата/);
  assert.match(common, /Нельзя требовать сначала выбрать главное ограничивающее убеждение/);
  assert.match(common, /Невозможность пока предложить кандидата не доказывает, что посылка не ограничивает/);
  assert.match(common, /П2\/П3 пригодны на A–C; их ограничивающий характер пока не установлен/);
  assert.match(profile, /Участник ищет ограничивающее убеждение через формулирование\s+кандидатов и последующий выбор приемлемого для него решения/);
  assert.match(profile, /Помощник не исключает посылку из обязательной генерации/);
  assert.match(profile, /Маша будет справляться одна/);
  assert.match(criteria, /Полный поиск\s+кандидатов не заменяется проверкой совместимости одной предпочитаемой идеи/);
  assert.match(criteria, /До формирования полного набора помощник требует выбрать главное/);
});

test('рабочие документы требуют сохранения смысла принятой посылки при проверке кандидата', () => {
  const { common, profile, criteria } = readAssistantDocuments();
  assert.match(common, /Сверка сохранения смысла принятой посылки/);
  assert.match(common, /Принятая посылка и мишень кандидата фиксируются раздельно/);
  assert.match(common, /Новое условие кандидата не переписывает принятую посылку/);
  assert.match(common, /Совпадение слов не обязательно, но сохраняются субъект, утверждение,[\s\S]*?модальность, область и условия действия/);
  assert.match(common, /убирает лишь новизну решений[\s\S]*?механизм по исходной П2 не показан/);
  assert.match(common, /положительный статус затронутой пары снимается/);
  assert.match(common, /тот же смысл выражен другими словами[\s\S]*?засчитывается/);
  assert.match(profile, /мишень кандидата сверяется с принятой посылкой по §9\.1/);
  assert.match(criteria, /20\. Принята П2[\s\S]*?новые[\s\S]*?переход к выбору/);
  assert.match(criteria, /21\. Перефразирование без изменения смысла отклоняется/);
});

test('рабочие документы требуют совместной проверки выбранного решения против обеих потребностей', () => {
  // Specification contract only: behavioural acceptance still requires a dialogue replay.
  const { common, profile, criteria } = readAssistantDocuments();
  const start = common.indexOf('**Обязательная совместная проверка выбранного D* против B/C.**');
  const end = common.indexOf('### 9.2.', start);
  assert.ok(start >= 0 && end > start);
  const joint = common.slice(start, end);
  assert.match(joint, /сам начинает эту проверку, не ожидая\s+напоминания/);
  assert.match(joint, /два содержательных механизма/);
  assert.match(joint, /в одних условиях/);
  assert.match(joint, /общий ресурс не посчитан дважды/);
  assert.match(joint, /подтверждение смысла обеих связей как совместной гипотезы/);
  assert.match(joint, /переход к негативной ветви или\s+практической пробе закрыт/);
  assert.match(joint, /Реальная беседа и проверка ресурсов не заменяют/);
  assert.match(joint, /предлагает конкретную доработку уже после первой/);
  assert.match(profile, /обязательно выполняет совместную проверку D\* против B\/C/);
  assert.match(profile, /Шаг начинается только после совместной проверки/);
  assert.match(criteria, /22\. После выбора D\*/);
  assert.match(criteria, /23\. B и C признаются обеспеченными по отдельности/);
  assert.match(criteria, /24\. Согласие с выбором D\*/);
  assert.match(criteria, /Положительная проверка ЛД-10/);
});

test('пакет доставляет проверку механизма на точной связи на каждом шаге личной дилеммы', () => {
  const commonText = readFileSync(new URL('../../WP-45/Общий навык помощников.md', import.meta.url), 'utf8')
    .replace(/\r\n/g, '\n').trimEnd() + '\n';
  for (const [step] of dilemmaSteps) {
    const common = dilemmaAssistantEvidence(step).find(source => source.id === 'DS-RBTE.ASSISTANT-SKILL');
    assert.ok(common, `${step}: общий навык не доставлен`);
    assert.equal(common.commit, mentorDocumentationVersion.dsRbte, `${step}: редакция отличается`);
    assert.equal(common.text, commonText, `${step}: пакет не совпадает с текущим общим навыком`);
    assert.equal(common.sha256, createHash('sha256').update(commonText).digest('hex'));
    assert.match(common.text, /Проверка действия кандидата на точную посылку и связь/);
    assert.match(common.text, /для принятой посылки механизм ещё не показан, выбор остаётся закрытым/);
    assert.match(common.text, /Это не запрет таких идей и не требование опровергнуть посылки/);
  }
});

test('current mentor documentation carries the previously accepted pilot corrections', () => {
  const fieldRules = valuePropositionEvidence('S2').map(source => source.text).join('\n');
  assert.match(fieldRules, /интернет-маркетинг/);
  assert.match(fieldRules, /продукт, предлагаемый рынку/);

  const formulationRules = valuePropositionEvidence('S4').find(source => source.id === 'DS-RBTE.FORMULATION');
  assert.match(formulationRules?.text ?? '', /просит участника переформулировать/);
  assert.match(formulationRules?.text ?? '', /окончательное содержание остаётся\s+за ним/);

  const cloudRules = valuePropositionEvidence('S5').find(source => source.id === 'DS-RBTE.S5');
  assert.match(cloudRules?.text ?? '', /B → D → C → D′ → A/);
  const canonical = [
    'Предложение ценности B2B/Постоянное ядро наставника.md',
    'Предложение ценности B2B/Карточка состояния наставника.md',
    'Предложение ценности B2B/Оперативный модуль работы с Тучей.md',
    'Предложение ценности B2B/Техническое задание на наставничество обучающегося по теме Разработка предложения ценности на B2B-рынке.md',
    'WP-45/Общий навык помощников.md',
    'WP-45/ТЗ помощника по построению личной дилеммы.md',
  ];
  const latestDocumentationCommit = execFileSync('git', ['log', '--no-merges', '-1', '--format=%H', '--', ...canonical], { cwd: '..', encoding: 'utf8' }).trim();
  assert.equal(mentorDocumentationVersion.dsRbte, latestDocumentationCommit);
});

test('содержательная методика находится в документации, а не в исполняемом промпте приложения', () => {
  const runtimeFiles = [
    '../lib/value-proposition-mentor.ts',
    '../lib/value-proposition-route.ts',
    '../lib/mentor-service.ts',
    '../lib/mentor-state.ts',
    '../lib/mentor-module.ts',
    '../lib/mentor-cloud.ts',
    '../lib/value-proposition-visualization.ts',
    '../app/actions/value-proposition.ts',
  ];
  const runtime = runtimeFiles.map(path => readFileSync(new URL(path, import.meta.url), 'utf8')).join('\n');
  for (const duplicate of [
    /ПРАВИЛА НАСТАВНИЧЕСТВА/,
    /ЛОГИЧЕСКИЕ СХЕМЫ В ПРИЛОЖЕНИИ/,
    /Строй блоки только в порядке B/,
    /Компоненты продукта, каналы и инструменты не становятся/,
    /Отрицательное последствие является следствием решения/,
  ]) assert.doesNotMatch(runtime, duplicate);

  assert.match(runtime, /Единственный источник содержательной методики/);
  const documentation = valuePropositionStages.flatMap(stage => valuePropositionEvidence(stage)).map(source => source.text).join('\n');
  assert.match(documentation, /B → D → C → D′ → A/);
  assert.match(documentation, /отрицательн\p{L}*\s+последств/iu);
});
