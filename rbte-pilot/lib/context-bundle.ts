import { createHash, randomUUID } from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
import {
  contextBundles,
  contextChecks,
  contextItems,
  projectCards,
  revisions,
  situations,
  stepDrafts,
} from '@/db/schema';
import { dilemmaSteps, dilemmaTitle } from './dilemma-route';
import { definitionFor, stepOrder } from './steps';

export type ContextMode = 'tutor' | 'assistant' | 'adviser';
export type ContextItemStatus = 'proposed' | 'accepted' | 'rejected' | 'unknown' | 'deferred' | 'stale';
export type ContextRepresentation = 'exact' | 'qualified_summary' | 'recoverable_pointer' | 'omitted';

export type ContextKnowledgeSource = {
  id: string;
  source: string;
  publication?: string;
  document?: string;
  revision?: string;
  origin?: string;
  retrievalId?: string;
  content?: string;
};

export type ContextDialogueMessage = {
  step: string;
  role: 'learner' | 'assistant' | 'pilot';
  text: string;
  requestId?: string;
  bundleId?: string;
};

export type ProjectCardContent = {
  version: 1;
  situationId: string;
  projectRevisionId: string;
  profile: string;
  activeMode: ContextMode;
  projectGoal: {
    title: string;
    signal: string;
    task: string;
    desiredChange: string;
  };
  currentStage: string;
  acceptedResults: Array<{ step: string; fields: Record<string, string> }>;
  openQuestions: Array<{ step: string; field: string; question: string }>;
  activeConstruction: { step: string; fields: Record<string, string> } | null;
  selectedAssumptions: Record<string, string>;
  userDecisions: {
    acceptedProposals: Record<string, string>;
    acceptedFormulations: Record<string, string>;
  };
  nextExpectedResult: string | null;
};

export type ContextPromptBundle = {
  bundleId: string;
  manifestHash: string;
  projectRevisionId: string;
  activeMode: ContextMode;
  modePolicyVersion: string;
  documentationReleaseId: string;
  purpose: string;
  stageGoal: string;
  projectCard: ProjectCardContent;
  currentRequest: string;
  proposedInput: Record<string, string>;
  dialogue: ContextDialogueMessage[];
  dialogueRecovery: { omittedCount: number; sourceRef: string } | null;
  knowledgeSources: Array<Omit<ContextKnowledgeSource, 'content'>>;
  allowedOperations: string[];
};

export type ContextPreparation = (sources: ContextKnowledgeSource[]) => Promise<ContextPromptBundle>;

type Draft = { step: string; fields: Record<string, string>; updatedAt?: Date | string | null };

type AssemblyRequest = {
  actorId: string;
  situationId: string;
  expectedRevisionId?: string | null;
  activeMode: ContextMode;
  purpose: string;
  interactionKind: 'formal_review' | 'free_question' | 'explanation' | 'suggestion' | 'transition' | 'resume';
  routeStep: string;
  stageGoal: string;
  userRequest: string;
  unsavedInput?: Record<string, string>;
  modePolicyVersion: string;
  documentationReleaseId: string;
  modelConfigurationId: string;
  correlationId?: string;
  requestedTools?: string[];
  knowledgeSources?: ContextKnowledgeSource[];
  inputBudget?: number;
};

type StoredContextItem = {
  itemKind: string;
  subjectRef: string;
  sourceRef: string;
  status: ContextItemStatus;
  representation: ContextRepresentation;
  content: unknown;
  inclusionReason: string;
  rebuildCondition: string;
  sensitivity: string;
};

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => [key, stableValue(item)]),
  );
}

export function stableStringify(value: unknown) {
  return JSON.stringify(stableValue(value));
}

function digest(value: unknown) {
  return createHash('sha256').update(stableStringify(value)).digest('hex');
}

function publicFields(fields: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(fields)
      .filter(([key, value]) => !key.startsWith('__') && Boolean(value?.trim()))
      .sort(([left], [right]) => left.localeCompare(right)),
  );
}

function stringMap(value: unknown) {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') return {} as Record<string, string>;
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>)
        .filter((entry): entry is [string, string] => typeof entry[1] === 'string' && Boolean(entry[1].trim()))
        .sort(([left], [right]) => left.localeCompare(right)),
    );
  } catch {
    return {} as Record<string, string>;
  }
}

function reviewQuestions(step: string, fields: Record<string, string>) {
  try {
    const report = JSON.parse(fields.__check || 'null') as { issues?: Array<Record<string, unknown>> } | null;
    if (!report || !Array.isArray(report.issues)) return [];
    return report.issues.flatMap((issue) =>
      typeof issue.field === 'string' && typeof issue.question === 'string' && issue.question.trim()
        ? [{ step, field: issue.field, question: issue.question }]
        : [],
    );
  } catch {
    return [];
  }
}

function routeFor(profile: string) {
  if (profile === 'DILEMMA') return dilemmaSteps.map(([step]) => step);
  if (profile === 'IMMUNITY') return ['details', 'immunity'];
  return ['details', ...stepOrder.filter((step) => step !== 'actions')];
}

function stageTitle(profile: string, step: string) {
  if (profile === 'DILEMMA') return dilemmaTitle(step);
  if (step === 'details') return 'Описание ситуации';
  return definitionFor(step, profile)?.title || step;
}

export function buildProjectCard(
  situation: Record<string, unknown>,
  drafts: Draft[],
  revisionId: string,
  activeMode: ContextMode,
): ProjectCardContent {
  const accepted = drafts
    .filter((draft) => draft.fields.__draft !== 'true')
    .map((draft) => ({ step: draft.step, fields: publicFields(draft.fields) }))
    .filter((draft) => Object.keys(draft.fields).length > 0);
  const route = routeFor(String(situation.profile || ''));
  accepted.sort((left, right) => route.indexOf(left.step) - route.indexOf(right.step));
  const currentStep = accepted.at(-1)?.step || 'details';
  const nextStep = route[route.indexOf(currentStep) + 1];
  const construction = [...accepted].reverse().find((draft) => draft.step === 'cloud' || draft.step === 'immunity') || null;
  const acceptedProposals: Record<string, string> = {};
  const acceptedFormulations: Record<string, string> = {};
  for (const draft of drafts.filter((item) => item.fields.__draft !== 'true')) {
    Object.assign(acceptedProposals, stringMap(draft.fields.__acceptedAssistantProposals));
    Object.assign(acceptedFormulations, stringMap(draft.fields.__assumptionReviews));
  }
  const assumptions = accepted.find((draft) => draft.step === 'assumptions')?.fields || {};
  const selected = accepted.find((draft) => draft.step === 'assumption-check')?.fields || {};
  return {
    version: 1,
    situationId: String(situation.id),
    projectRevisionId: revisionId,
    profile: String(situation.profile),
    activeMode,
    projectGoal: {
      title: String(situation.title || ''),
      signal: String(situation.signal || ''),
      task: String(situation.task || ''),
      desiredChange: String(situation.desiredChange || ''),
    },
    currentStage: stageTitle(String(situation.profile), currentStep),
    acceptedResults: accepted,
    openQuestions: drafts
      .filter((draft) => draft.fields.__draft !== 'true')
      .flatMap((draft) => reviewQuestions(draft.step, draft.fields)),
    activeConstruction: construction,
    selectedAssumptions: { ...assumptions, ...selected },
    userDecisions: { acceptedProposals, acceptedFormulations },
    nextExpectedResult: nextStep ? stageTitle(String(situation.profile), nextStep) : null,
  };
}

export async function syncProjectCard(
  database: any,
  situation: Record<string, unknown>,
  drafts: Draft[],
  revisionId: string,
  activeMode?: ContextMode,
) {
  const [stored] = await database
    .select({ activeMode: projectCards.activeMode })
    .from(projectCards)
    .where(eq(projectCards.situationId, String(situation.id)))
    .limit(1);
  const mode = activeMode || (stored?.activeMode as ContextMode | undefined) || 'assistant';
  const content = buildProjectCard(situation, drafts, revisionId, mode);
  const contentHash = digest(content);
  await database
    .insert(projectCards)
    .values({ situationId: String(situation.id), revisionId, activeMode: mode, content, contentHash, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: projectCards.situationId,
      set: { revisionId, activeMode: mode, content, contentHash, updatedAt: new Date() },
    });
  return { content, contentHash };
}

function parseDialogue(snapshot: unknown): ContextDialogueMessage[] {
  if (!snapshot || Array.isArray(snapshot) || typeof snapshot !== 'object') return [];
  const dialogue = (snapshot as Record<string, unknown>).dialogue;
  if (!dialogue || Array.isArray(dialogue) || typeof dialogue !== 'object') return [];
  const entry = dialogue as Record<string, unknown>;
  if (
    typeof entry.step !== 'string' ||
    !['learner', 'assistant', 'pilot'].includes(String(entry.role)) ||
    typeof entry.text !== 'string'
  ) return [];
  return [{
    step: entry.step,
    role: entry.role as ContextDialogueMessage['role'],
    text: entry.text,
    ...(typeof entry.requestId === 'string' ? { requestId: entry.requestId } : {}),
    ...(typeof entry.bundleId === 'string' ? { bundleId: entry.bundleId } : {}),
  }];
}

export function selectDialogueByBudget(messages: ContextDialogueMessage[], currentStep: string, budget: number) {
  const candidates = messages.map((message, index) => ({ message, index }));
  candidates.sort((left, right) => {
    const leftCurrent = left.message.step === currentStep ? 1 : 0;
    const rightCurrent = right.message.step === currentStep ? 1 : 0;
    return rightCurrent - leftCurrent || right.index - left.index;
  });
  let used = 0;
  const selected: typeof candidates = [];
  for (const candidate of candidates) {
    const size = stableStringify(candidate.message).length;
    if (used + size > budget) continue;
    selected.push(candidate);
    used += size;
  }
  selected.sort((left, right) => left.index - right.index);
  return {
    messages: selected.map((candidate) => candidate.message),
    omittedCount: messages.length - selected.length,
    used,
  };
}

function modeOverlay(mode: ContextMode) {
  if (mode === 'tutor') return {
    result: 'наблюдаемое освоение действия',
    humanDecisions: 'ответ, запрос помощи и повторная попытка остаются за участником',
    required: ['цель практики', 'самостоятельная попытка, когда она требуется', 'фактически полученная помощь'],
  };
  if (mode === 'adviser') return {
    result: 'рекомендация с основаниями, пределами и открытыми вопросами',
    humanDecisions: 'решение и его принятие остаются за владельцем решения',
    required: ['поручение', 'инициатор', 'получатель', 'владелец решения', 'мандат'],
  };
  return {
    result: 'запрошенный рабочий результат',
    humanDecisions: 'принятие предложений и изменение проекта остаются за пользователем',
    required: ['рабочее поручение', 'принятые результаты', 'текущая точка решения', 'вид помощи'],
  };
}

function itemContentHash(content: unknown) {
  return content === null || content === undefined ? null : digest(content);
}

export async function assembleContextBundle(database: any, request: AssemblyRequest): Promise<ContextPromptBundle> {
  const inputBudget = request.inputBudget || 120_000;
  return database.transaction(async (tx: any) => {
    const [situation] = await tx
      .select()
      .from(situations)
      .where(and(
        eq(situations.id, request.situationId),
        eq(situations.creatorId, request.actorId),
        eq(situations.locked, false),
      ))
      .for('update');
    if (!situation) throw new Error('Ситуация недоступна');
    if (!situation.currentRevisionId) throw new Error('У ситуации отсутствует зафиксированная редакция.');
    if (request.expectedRevisionId && situation.currentRevisionId !== request.expectedRevisionId) {
      throw new Error('Записи изменились. Сборка контекста должна быть повторена.');
    }
    const drafts = await tx.select().from(stepDrafts).where(eq(stepDrafts.situationId, request.situationId));
    const card = await syncProjectCard(tx, situation, drafts, situation.currentRevisionId, request.activeMode);
    const revisionRows = await tx
      .select({ snapshot: revisions.snapshot })
      .from(revisions)
      .where(eq(revisions.situationId, request.situationId))
      .orderBy(asc(revisions.number));
    const dialogue = revisionRows.flatMap((row: { snapshot: unknown }) => parseDialogue(row.snapshot));
    const dialogueBudget = Math.min(30_000, Math.max(12_000, Math.floor(inputBudget * 0.2)));
    const selectedDialogue = selectDialogueByBudget(dialogue, request.routeStep, dialogueBudget);
    const knowledgeSources = [...(request.knowledgeSources || [])].sort((left, right) => left.id.localeCompare(right.id));
    const knowledgeSourceRefs = knowledgeSources.map(({ content: _content, ...source }) => source);
    const allowedOperations = [...new Set(request.requestedTools || [])].sort();
    const prompt: Omit<ContextPromptBundle, 'bundleId' | 'manifestHash'> = {
      projectRevisionId: situation.currentRevisionId,
      activeMode: request.activeMode,
      modePolicyVersion: request.modePolicyVersion,
      documentationReleaseId: request.documentationReleaseId,
      purpose: request.purpose,
      stageGoal: request.stageGoal,
      projectCard: card.content,
      currentRequest: request.userRequest,
      proposedInput: request.unsavedInput || {},
      dialogue: selectedDialogue.messages,
      dialogueRecovery: selectedDialogue.omittedCount
        ? { omittedCount: selectedDialogue.omittedCount, sourceRef: `revisions:situation:${request.situationId}:dialogue` }
        : null,
      knowledgeSources: knowledgeSourceRefs,
      allowedOperations,
    };
    const items: StoredContextItem[] = [
      {
        itemKind: 'governing_instruction',
        subjectRef: `mode:${request.activeMode}`,
        sourceRef: `policy:${request.modePolicyVersion}`,
        status: 'accepted',
        representation: 'exact',
        content: modeOverlay(request.activeMode),
        inclusionReason: 'Политика активного режима обязательна для назначенного действия.',
        rebuildCondition: 'Изменение режима или версии его политики.',
        sensitivity: 'STANDARD',
      },
      {
        itemKind: 'project_state',
        subjectRef: `situation:${request.situationId}`,
        sourceRef: `project_card:${request.situationId}:${situation.currentRevisionId}`,
        status: 'accepted',
        representation: 'exact',
        content: card.content,
        inclusionReason: 'Карточка восстанавливает принятые результаты и следующий ожидаемый результат.',
        rebuildCondition: 'Изменение редакции проекта, этапа или принятого результата.',
        sensitivity: situation.sensitivity,
      },
      {
        itemKind: 'user_request',
        subjectRef: `turn:${request.correlationId || 'generated'}`,
        sourceRef: `user:${request.actorId}`,
        status: 'proposed',
        representation: 'exact',
        content: request.userRequest,
        inclusionReason: 'Текущее поручение определяет назначение обращения.',
        rebuildCondition: 'Изменение текущего поручения.',
        sensitivity: situation.sensitivity,
      },
      ...(Object.keys(request.unsavedInput || {}).length
        ? [{
          itemKind: 'current_work',
          subjectRef: `step:${request.routeStep}:unsaved`,
          sourceRef: `user:${request.actorId}:unsaved_input`,
          status: 'proposed' as const,
          representation: 'exact' as const,
          content: request.unsavedInput,
          inclusionReason: 'Несохранённый ввод проверяется поверх принятой редакции и не меняет проект.',
          rebuildCondition: 'Сохранение, изменение или отмена текущего ввода.',
          sensitivity: situation.sensitivity,
        }]
        : []),
      ...selectedDialogue.messages.map((message) => ({
        itemKind: 'past_episode',
        subjectRef: `dialogue:${message.requestId || digest(message).slice(0, 16)}`,
        sourceRef: `revisions:situation:${request.situationId}:dialogue`,
        status: message.role === 'pilot' ? 'unknown' as const : 'accepted' as const,
        representation: 'exact' as const,
        content: message,
        inclusionReason: message.step === request.routeStep
          ? 'Реплика относится к текущему результату.'
          : 'Реплика сохранена как недавнее продолжение работы.',
        rebuildCondition: 'Новая реплика, принятое решение или изменение этапа.',
        sensitivity: situation.sensitivity,
      })),
      ...(selectedDialogue.omittedCount
        ? [{
          itemKind: 'past_episode',
          subjectRef: `dialogue:omitted:${selectedDialogue.omittedCount}`,
          sourceRef: `revisions:situation:${request.situationId}:dialogue`,
          status: 'stale' as const,
          representation: 'recoverable_pointer' as const,
          content: { omittedCount: selectedDialogue.omittedCount },
          inclusionReason: 'Старые реплики не заменяют карточку проекта и доступны по исходным редакциям.',
          rebuildCondition: 'Запрос старого эпизода или обнаружение незакрытого последствия.',
          sensitivity: situation.sensitivity,
        }]
        : []),
      ...knowledgeSources.map((source) => ({
        itemKind: 'method_rule',
        subjectRef: `knowledge:${source.id}`,
        sourceRef: stableStringify(Object.fromEntries(Object.entries(source).filter(([key]) => key !== 'content'))),
        status: 'accepted' as const,
        representation: source.content ? 'exact' as const : 'recoverable_pointer' as const,
        content: source,
        inclusionReason: 'Источник получен для правил текущего содержательного действия.',
        rebuildCondition: 'Изменение редакции источника, недоступность MCP или изменение цели хода.',
        sensitivity: 'STANDARD',
      })),
      ...allowedOperations.map((operation) => ({
        itemKind: 'tool',
        subjectRef: `operation:${operation}`,
        sourceRef: 'orchestrator:allowed_operations',
        status: 'accepted' as const,
        representation: 'exact' as const,
        content: operation,
        inclusionReason: 'Операция разрешена оркестратором для этого обращения.',
        rebuildCondition: 'Изменение доступности или разрешения операции.',
        sensitivity: 'STANDARD',
      })),
    ];
    const manifest = items.map((item, position) => ({
      position,
      itemKind: item.itemKind,
      subjectRef: item.subjectRef,
      sourceRef: item.sourceRef,
      status: item.status,
      representation: item.representation,
      contentHash: itemContentHash(item.content),
      inclusionReason: item.inclusionReason,
      rebuildCondition: item.rebuildCondition,
      sensitivity: item.sensitivity,
    }));
    const manifestHash = digest(manifest);
    const bundleId = randomUUID();
    const correlationId = request.correlationId || randomUUID();
    const actualSize = stableStringify(prompt).length + knowledgeSources.reduce((size, source) => size + (source.content?.length || 0), 0);
    const checks = [
      { checkKind: 'access', passed: true, details: { actorId: request.actorId, ownerVerified: true } },
      { checkKind: 'actuality', passed: true, details: { revisionId: situation.currentRevisionId } },
      {
        checkKind: 'completeness',
        passed: Boolean(request.purpose && request.stageGoal && request.modePolicyVersion && request.documentationReleaseId),
        details: { purpose: request.purpose, stageGoal: request.stageGoal },
      },
      {
        checkKind: 'loss',
        passed: true,
        details: {
          acceptedStatePreservedByProjectCard: true,
          omittedDialogueCount: selectedDialogue.omittedCount,
          recoveryPath: selectedDialogue.omittedCount ? `revisions:situation:${request.situationId}:dialogue` : null,
        },
      },
      { checkKind: 'size', passed: actualSize <= inputBudget, details: { actualSize, inputBudget } },
    ];
    await tx.insert(contextBundles).values({
      id: bundleId,
      situationId: request.situationId,
      revisionId: situation.currentRevisionId,
      actorId: request.actorId,
      activeMode: request.activeMode,
      modePolicyVersion: request.modePolicyVersion,
      documentationReleaseId: request.documentationReleaseId,
      purpose: request.purpose,
      interactionKind: request.interactionKind,
      correlationId,
      modelConfigurationId: request.modelConfigurationId,
      assemblyRequest: {
        situationId: request.situationId,
        projectRevisionId: situation.currentRevisionId,
        actorId: request.actorId,
        accessScope: 'owner',
        activeMode: request.activeMode,
        profile: situation.profile,
        routeStep: request.routeStep,
        stageGoal: request.stageGoal,
        interactionKind: request.interactionKind,
        userRequest: request.userRequest,
        unsavedInput: request.unsavedInput || {},
        requestedTools: allowedOperations,
      },
      manifest,
      manifestHash,
      inputBudget,
      actualSize,
    });
    if (items.length) {
      await tx.insert(contextItems).values(items.map((item, position) => ({
        bundleId,
        itemKind: item.itemKind,
        subjectRef: item.subjectRef,
        sourceRef: item.sourceRef,
        status: item.status,
        representation: item.representation,
        content: item.content,
        contentHash: itemContentHash(item.content),
        inclusionReason: item.inclusionReason,
        rebuildCondition: item.rebuildCondition,
        sensitivity: item.sensitivity,
        position,
      })));
    }
    await tx.insert(contextChecks).values(checks.map((check) => ({ bundleId, ...check })));
    const failed = checks.find((check) => !check.passed);
    if (failed) throw new Error(`Сборка контекста остановлена: проверка ${failed.checkKind} не пройдена.`);
    return { bundleId, manifestHash, ...prompt };
  });
}

export function contextVersions(sources: ContextKnowledgeSource[], mode: ContextMode) {
  const revisions = [...new Set(sources.map((source) => source.revision).filter(Boolean))] as string[];
  const joined = revisions.join('+');
  const release = revisions.length === 1
    ? revisions[0].slice(0, 255)
    : revisions.length
      ? joined.length <= 255 ? joined : `multiple:${digest(revisions)}`
      : 'revision-not-reported';
  const policy = `${mode}:${release}`;
  return {
    modePolicyVersion: policy.length <= 255 ? policy : `${mode}:multiple:${digest(revisions)}`,
    documentationReleaseId: release,
  };
}
