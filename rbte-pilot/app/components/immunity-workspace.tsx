'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { saveDraft } from '@/app/actions/drafts';
import { CloudDiagram } from './cloud-diagram';
import type { CloudNode } from '@/lib/cloud-method';
import {
  immunityFieldOrder,
  immunityBoundaryConcern,
  immunityAssumptionSchema,
  immunityCommitmentSchema,
  immunityFieldExplanations,
  immunityFields,
  nextUnansweredImmunityCursor,
  normalizeImmunityDraft,
  immunityStageForField,
  immunityStages,
} from '@/lib/immunity-route';

type Props = {
  id: string;
  initial: Record<string, string>;
  initialVersion: number;
};

const fieldByKey = Object.fromEntries(immunityFields.map((field) => [field.key, field]));
const cloudNodeByField: Partial<Record<string, CloudNode>> = { goalA: 'A', goalB: 'B', commitmentC: 'C', desiredD: 'D', returnDp: 'Dp' };
const fieldByCloudNode: Record<CloudNode, string> = { A: 'goalA', B: 'goalB', C: 'commitmentC', D: 'desiredD', Dp: 'returnDp' };
function writeRouteCache(key: string, value: unknown) {
  try { sessionStorage.setItem(key, JSON.stringify(value)); }
  catch (error) { console.warn('Не удалось временно сохранить ответ маршрута иммунитета.', error); }
}
function clearRouteCache(key: string) {
  try { sessionStorage.removeItem(key); }
  catch (error) { console.warn('Не удалось очистить временный ответ маршрута иммунитета.', error); }
}

export function ImmunityWorkspace({ id, initial, initialVersion }: Props) {
  const router = useRouter();
  const cacheKey = `immunity-route:${id}`;
  const normalizedInitial = normalizeImmunityDraft(initial);
  const [fields, setFields] = useState<Record<string, string>>(normalizedInitial);
  const [entryConfirmed, setEntryConfirmed] = useState(immunityFieldOrder.some((key) => normalizedInitial[key]?.trim()));
  const missingRequiredIndex = immunityFieldOrder.findIndex((key) => fieldByKey[key].required && !normalizedInitial[key]?.trim());
  const firstResultIndex = immunityFieldOrder.findIndex((key) => immunityStageForField(key)?.key === 'result' && !normalizedInitial[key]?.trim());
  const firstMissing = missingRequiredIndex >= 0 ? missingRequiredIndex : firstResultIndex >= 0 ? firstResultIndex : 0;
  const persistedCursor = Number(normalizedInitial.__routeCursor);
  const hasPersistedCursor = Number.isSafeInteger(persistedCursor) && persistedCursor >= 0 && persistedCursor < immunityFieldOrder.length;
  const persistedFieldIsEmpty = hasPersistedCursor && !normalizedInitial[immunityFieldOrder[persistedCursor]]?.trim();
  const resumeCursor = hasPersistedCursor && persistedFieldIsEmpty && !(missingRequiredIndex >= 0 && missingRequiredIndex < persistedCursor) ? persistedCursor : firstMissing;
  const [cursor, setCursor] = useState(resumeCursor);
  const [version, setVersion] = useState(initialVersion);
  const [message, setMessage] = useState('');
  const [pending, startTransition] = useTransition();
  const initialResumeCorrected = useRef(false);

  useEffect(() => {
    const legacyCommitment = fields.__commitmentSchema !== immunityCommitmentSchema && !fields.threatBeforeC?.trim() && Boolean(fields.commitmentC?.trim());
    const legacyAssumption = fields.__assumptionSchema !== immunityAssumptionSchema && !fields.assumptionDC?.trim() && Boolean(fields.bigAssumption?.trim());
    if (!legacyCommitment && !legacyAssumption && fields.__commitmentSchema === immunityCommitmentSchema && fields.__assumptionSchema === immunityAssumptionSchema) return;
    const migrated = normalizeImmunityDraft(fields);
    setFields(migrated);
    if (legacyCommitment || legacyAssumption) {
      const nextCursor = immunityFieldOrder.indexOf(legacyCommitment ? 'commitmentC' : 'bigAssumption');
      setCursor(nextCursor);
      writeRouteCache(cacheKey, { version, cursor: nextCursor, fields: migrated });
      setMessage(legacyCommitment
        ? 'Предыдущий ответ сохранён как описание угрозы. Теперь отдельно сформулируйте потребность C.'
        : 'Ответ сохранён как исходное предположение D–C. Большое допущение сформулируйте следующим шагом.');
    }
  }, [cacheKey, fields, version]);

  useEffect(() => {
    try {
      const cached = JSON.parse(sessionStorage.getItem(cacheKey) || 'null') as { version?: number; cursor?: number; fields?: Record<string, string> } | null;
      if (!cached || cached.version !== initialVersion || !cached.fields) return;
      const legacyCommitment = cached.fields.__commitmentSchema !== immunityCommitmentSchema && !cached.fields.threatBeforeC?.trim() && Boolean(cached.fields.commitmentC?.trim());
      const legacyAssumption = cached.fields.__assumptionSchema !== immunityAssumptionSchema && !cached.fields.assumptionDC?.trim() && Boolean(cached.fields.bigAssumption?.trim());
      const restored = normalizeImmunityDraft({ ...initial, ...cached.fields });
      setFields(restored);
      if (legacyCommitment) setCursor(immunityFieldOrder.indexOf('commitmentC'));
      else if (legacyAssumption) setCursor(immunityFieldOrder.indexOf('bigAssumption'));
      else if (Number.isSafeInteger(cached.cursor) && cached.cursor! >= 0 && cached.cursor! < immunityFieldOrder.length) {
        const cachedCursor = cached.cursor!;
        setCursor(restored[immunityFieldOrder[cachedCursor]]?.trim()
          ? nextUnansweredImmunityCursor(restored, cachedCursor) ?? cachedCursor
          : cachedCursor);
      }
      setEntryConfirmed(true);
      setMessage('Восстановлен текст, который не успел сохраниться.');
    } catch {
      clearRouteCache(cacheKey);
    }
  }, [cacheKey, initial, initialVersion]);

  const currentKey = immunityFieldOrder[cursor];
  const currentField = fieldByKey[currentKey];
  const currentStage = immunityStageForField(currentKey)!;
  const currentStageIndex = immunityStages.findIndex((stage) => stage.key === currentStage.key);
  const previousStage = immunityStages[currentStageIndex - 1];
  const nextRouteCursor = nextUnansweredImmunityCursor(fields, cursor);
  const nextRouteStage = nextRouteCursor === undefined ? undefined : immunityStageForField(immunityFieldOrder[nextRouteCursor]);
  const currentStageComplete = currentStage.fields.filter((key) => fieldByKey[key].required).every((key) => fields[key]?.trim());
  const completedRequired = immunityFields.filter((field) => field.required && fields[field.key]?.trim()).length;
  const requiredCount = immunityFields.filter((field) => field.required).length;
  const missingRequired = immunityFields.filter((field) => field.required && !fields[field.key]?.trim());
  const boundaryConcern=immunityBoundaryConcern(fields);

  useEffect(() => {
    if (initialResumeCorrected.current) return;
    initialResumeCorrected.current = true;
    if (!fields[currentKey]?.trim()) return;
    const nextCursor = nextUnansweredImmunityCursor(fields, cursor);
    if (nextCursor !== undefined) setCursor(nextCursor);
  }, [currentKey, cursor, fields]);
  const status = useMemo(() => {
    if (fields.observations?.trim()) return 'Получены наблюдения — можно осмыслить результат';
    if (fields.safeAction?.trim()) return 'Безопасная проверка запланирована';
    if (fields.bigAssumption?.trim()) return 'Большое допущение сформулировано';
    if (fields.commitmentC?.trim()) return 'Защищаемая потребность подтверждена';
    if (fields.returnDp?.trim()) return 'Возврат к прежнему действию описан';
    return 'Работа начата';
  }, [fields]);

  function update(value: string) {
    const nextFields = { ...fields, [currentKey]: value };
    setFields(nextFields);
    writeRouteCache(cacheKey, { version, cursor, fields: nextFields });
    setMessage('');
  }

  async function store(nextCursor: number, draftOnly: boolean) {
    const legacyCommitment = fields.__commitmentSchema !== immunityCommitmentSchema && !fields.threatBeforeC?.trim() && Boolean(fields.commitmentC?.trim());
    const legacyAssumption = fields.__assumptionSchema !== immunityAssumptionSchema && !fields.assumptionDC?.trim() && Boolean(fields.bigAssumption?.trim());
    const migration = legacyCommitment ? 'commitment' : legacyAssumption ? 'assumption' : undefined;
    const savedCursor = legacyCommitment
      ? immunityFieldOrder.indexOf('commitmentC')
      : legacyAssumption ? immunityFieldOrder.indexOf('bigAssumption') : nextCursor;
    const nextFields = normalizeImmunityDraft({ ...fields, __routeCursor: String(savedCursor) });
    try {
      const result = await saveDraft(id, 'immunity', version, nextFields, draftOnly);
      if (result.error) {
        setMessage(result.error);
        return undefined;
      }
      setFields(nextFields);
      clearRouteCache(cacheKey);
      if (typeof result.version === 'number') setVersion(result.version);
      return { cursor: savedCursor, migration };
    } catch {
      setMessage('Связь прервалась. Ваш текст остался в форме; повторите сохранение позже.');
      return undefined;
    }
  }

  function moveTo(nextCursor: number, requireCurrent = false) {
    if (requireCurrent && currentField.required && !fields[currentKey]?.trim()) {
      setMessage('Сначала запишите ответ на текущий вопрос.');
      return;
    }
    setMessage('');
    startTransition(async () => {
      const savedCursor = await store(nextCursor, true);
      if (savedCursor === undefined) return;
      setCursor(savedCursor.cursor);
      setMessage(savedCursor.migration === 'commitment'
        ? 'Предыдущий ответ сохранён как описание угрозы. Теперь отдельно сформулируйте потребность C.'
        : savedCursor.migration === 'assumption'
          ? 'Ответ сохранён как исходное предположение D–C. Теперь сформулируйте большое допущение.'
          : 'Ответ и место продолжения сохранены.');
    });
  }

  function goNext() {
    if (nextRouteCursor !== undefined) moveTo(nextRouteCursor, true);
  }

  function saveCurrentDraft() {
    startTransition(async () => {
      if (await store(cursor, true) === undefined) return;
      setMessage('Черновик сохранён.');
    });
  }

  function openSummary() {
    startTransition(async () => {
      if (await store(cursor, true) === undefined) return;
      router.push(`/situations/${id}/summary`);
    });
  }

  if (!entryConfirmed) {
    return <section className="card p-6 space-y-5" aria-label="Границы применения карты иммунитета к изменениям">
      <div>
        <div className="badge mb-2">Перед началом маршрута</div>
        <h2 className="text-xl font-bold">Границы применения карты</h2>
        <p className="mt-2">Карта помогает исследовать устойчивый возврат к прежнему действию, когда вы хотите изменения и в принципе можете действовать иначе.</p>
        <p className="text-sm text-[#6b7280] mt-2">Если по ходу работы выяснится, что затруднение лучше объясняется недостатком способа, условий или полномочий, помощник сообщит об этом. Это не запрещает начать работу и не требует заранее ставить себе диагноз.</p>
      </div>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <Link className="btn btn-ghost" href={`/situations/${id}/details`}>← Описание ситуации</Link>
        <button type="button" className="btn btn-primary" onClick={() => setEntryConfirmed(true)}>Начать работу →</button>
      </div>
    </section>;
  }

  return (
    <div className="space-y-5">
      <details className="card p-4 my-4" aria-label="Маршрут работы">
        <summary>Шаг {currentStageIndex + 1} из {immunityStages.length} · {currentStage.title} · Все шаги</summary>
        <ol className="grid gap-2 mt-4">
          {immunityStages.map((stage) => {
            const stageCursor = immunityFieldOrder.indexOf(stage.fields[0]);
            const active = stage.key === currentStage.key;
            const complete = stage.fields.filter((key) => fieldByKey[key].required).every((key) => fields[key]?.trim());
            return <li key={stage.key}><button type="button" disabled={pending} onClick={() => moveTo(stageCursor)} className={active ? 'font-bold underline text-left' : 'text-left'} aria-current={active ? 'step' : undefined}>{immunityStages.indexOf(stage) + 1} · {stage.title}{active ? ' — текущий шаг' : complete ? ' — заполнено' : ''}</button></li>;
          })}
          <li><Link href={`/situations/${id}/summary`}>Посмотреть разбор</Link></li>
        </ol>
      </details>

      <ImmunityCloud fields={fields} currentKey={currentKey} onSelect={(node) => { if (!pending) moveTo(immunityFieldOrder.indexOf(fieldByCloudNode[node])); }} />

      <section className="card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <strong>Вопрос {cursor + 1} из {immunityFieldOrder.length}</strong>
            <span className="text-sm text-[#6b7280]">Один вопрос — один ответ</span>
          </div>
          <div className="text-sm font-semibold text-[var(--color-brand-700)]">{currentStage.title}</div>
          <p className="text-sm text-[#6b7280] mt-1">{currentStage.intro}</p>
          {boundaryConcern&&<aside className="mt-5 rounded-xl border border-[#f59e0b] bg-[#fffbeb] p-4 text-sm" role="status"><strong>Помощник замечает возможную другую причину.</strong><p className="mt-1">{boundaryConcern} Проверьте, не объясняет ли это затруднение точнее, чем иммунитет к изменению. Вы можете продолжить карту или вернуться к описанию ситуации.</p></aside>}
          {immunityFieldExplanations[currentKey] && <div className="mt-5 rounded-xl border border-[#c7d2fe] bg-[#eef2ff] p-4 text-sm"><strong className="block text-[#3730a3] mb-1">Что означает этот элемент</strong><p>{immunityFieldExplanations[currentKey]}</p></div>}
          <div className="mt-6 field">
            <label htmlFor={`immunity-${currentKey}`} className="text-lg">{currentField.label}</label>
            <p className="text-sm text-[#6b7280] mt-1 mb-3">{currentField.hint}</p>
            {currentField.options ? (
              <select id={`immunity-${currentKey}`} value={fields[currentKey] || ''} onChange={(event) => update(event.target.value)}>
                <option value="">Выберите вариант</option>
                {currentField.options.map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            ) : (
              <textarea id={`immunity-${currentKey}`} rows={7} maxLength={4000} value={fields[currentKey] || ''} onChange={(event) => update(event.target.value)} placeholder="Запишите ответ своими словами" autoFocus />
            )}
            {!currentField.required && <div className="text-xs text-[#6b7280] mt-2">Этот вопрос можно пропустить и вернуться к нему позже.</div>}
          </div>
          <div className="mt-6 flex items-center justify-between gap-3 flex-wrap">
            <button type="button" className="btn btn-ghost" disabled={pending || cursor === 0} onClick={() => moveTo(Math.max(0, cursor - 1))}>← Предыдущий вопрос</button>
            {nextRouteCursor !== undefined ? <button type="button" className="btn btn-primary" disabled={pending} onClick={goNext}>{pending ? 'Сохранение…' : currentField.required ? 'Принять ответ и перейти дальше' : 'Следующий вопрос'} →</button> : <p className="text-sm text-[#6b7280]">Все вопросы просмотрены. Можно перейти к разбору.</p>}
          </div>
      </section>

      <footer className="sticky bottom-0 bg-white border-t p-4 space-y-2" style={{ zIndex: 20 }}>
        <div className="flex flex-wrap gap-3 items-center">
          {previousStage ? <button type="button" className="btn btn-ghost" disabled={pending} onClick={() => moveTo(immunityFieldOrder.indexOf(previousStage.fields[0]))}>← {previousStage.shortTitle}</button> : <Link className="btn btn-ghost" href={`/situations/${id}/details`}>← Описание ситуации</Link>}
          <button type="button" className="btn btn-ghost" disabled={pending} onClick={saveCurrentDraft}>{pending ? 'Сохранение…' : 'Сохранить черновик'}</button>
          {nextRouteStage && nextRouteCursor !== undefined ? <button type="button" className={currentStageComplete ? 'btn btn-primary ml-auto' : 'btn btn-ghost ml-auto'} disabled={pending || !currentStageComplete} onClick={() => moveTo(nextRouteCursor)}>Далее: {nextRouteStage.shortTitle} →</button> : missingRequired.length === 0 ? <button type="button" className="btn btn-primary ml-auto" disabled={pending} onClick={openSummary}>{pending ? 'Сохранение…' : 'Посмотреть разбор →'}</button> : <button type="button" className="btn btn-ghost ml-auto" disabled>Посмотреть разбор</button>}
        </div>
        <p role="status" aria-live="polite" className={message.startsWith('Черновик') || message.startsWith('Ответ') ? 'text-[#166534]' : 'text-[#b91c1c]'}>{message}</p>
        <p className="text-sm text-[#6b7280]">{status} · Обязательных ответов: {completedRequired} из {requiredCount}</p>
        <p className="text-xs text-[#6b7280]">Помощник не требует признать убеждение неверным: его можно уточнить или сознательно не использовать в выбранных условиях.</p>
      </footer>
    </div>
  );
}

function ImmunityCloud({ fields, currentKey, onSelect }: { fields: Record<string, string>; currentKey: string; onSelect: (node: CloudNode) => void }) {
  const cloudFields = {
    goal: fields.goalA || '',
    needA: fields.goalB || '',
    needB: fields.commitmentC || '',
    actionA: fields.desiredD || '',
    actionB: fields.returnDp || '',
  };
  const currentNode = cloudNodeByField[currentKey];
  return <section className="dilemma-cloud-window" aria-label="Туча иммунитета к изменениям">
    <header><div><h3>Туча иммунитета к изменениям</h3><p className="text-sm text-[#6b7280]">A — общая цель; B и C — необходимые условия; D и D′ — конфликтующие действия. Нажмите на заполненный или пустой элемент, чтобы открыть его вопрос.</p></div></header>
    <CloudDiagram profile="IMMUNITY" fields={cloudFields} active={currentNode ? [currentNode] : []} onSelect={onSelect} showThreatDC />
    <div className="mt-3 grid gap-3 md:grid-cols-2">
      <div className="rounded-xl border-2 border-[#f59e0b] bg-[#fffbeb] p-4">
        <strong className="text-sm text-[#92400e]">Исходное предположение D–C: почему D угрожает C</strong>
        <p className="text-sm mt-2 whitespace-pre-wrap">{fields.assumptionDC || 'Пока не сформулировано'}</p>
      </div>
      <div className="rounded-xl border-2 border-[#818cf8] bg-[#eef2ff] p-4">
        <strong className="text-sm text-[#3730a3]">Большое допущение Кигана: почему ради C вы возвращаетесь к D′</strong>
        <p className="text-sm mt-2 whitespace-pre-wrap">{fields.bigAssumption || 'Пока не сформулировано'}</p>
      </div>
    </div>
  </section>;
}
