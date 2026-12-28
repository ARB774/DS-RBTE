'use server';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { and,eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import { stepDrafts,users,reviewLimits } from '@/db/schema';
import { requireUser } from '@/lib/session';
import { ownedWorkflow,hashBasis,recordWorkflowRevision,recordDialogueMessage,readWorkflowDialogue,contextOf } from '@/lib/workflow-store';
import { definitionFor,unresolvedNegativeBranchIssues } from '@/lib/steps';
import { checkStep, type WorkflowCheck } from '@/lib/workflow-check';
import { evaluateWorkflow,fireDescriptionFields } from '@/lib/workflow-ai';
import { evaluateDilemmaCloud } from '@/lib/dilemma-review-ai';
import { acceptedDilemmaRevisions,mergeDilemmaIssues,unresolvedDilemmaIssues } from '@/lib/dilemma-review';
import { readDilemmaReviewReplies } from '@/lib/dilemma-review-replies';
import { reviewConfig } from '@/lib/review-openai';
import { reviewCooldownMs,reviewDailyLimit } from '@/lib/review-store';
import { retrieveDilemmaAssistantMethods } from '@/lib/mentor-method-client';
import { assembleContextBundle,contextVersions,syncProjectCard,type ContextKnowledgeSource } from '@/lib/context-bundle';
export async function reviewWorkflow(id:string,step:string,version:number|string,consent:boolean):Promise<{version?:number;report?:WorkflowCheck;error?:string}>{
 const me=await requireUser();
 if(step==='result')return {error:'Шаг перенесён в архив.'};
 const details=step==='details';
 const validVersion=details?z.string().datetime().safeParse(version).success:Number.isSafeInteger(version);
 if(!z.string().uuid().safeParse(id).success||!validVersion||consent!==true)return {error:'Подтвердите проверку сохранённых данных через OpenAI.'};
 try{
  const job=await db.transaction(async tx=>{
   await tx.select({id:users.id}).from(users).where(eq(users.id,me.id)).for('update');
   const {situation,drafts}=await ownedWorkflow(tx,me.id,id);
   const draft=drafts.find((d:any)=>d.step===step);
   if(details?(situation.profile!=='LT_CLOUD'||situation.updatedAt.toISOString()!==version):(!definitionFor(step,situation.profile)||!draft||draft.version!==version))throw new Error('Записи изменились. Сохраните шаг и повторите проверку.');
   const now=new Date(),day=now.toISOString().slice(0,10);
   const [limit]=await tx.select().from(reviewLimits).where(eq(reviewLimits.userId,me.id)).limit(1);
   const count=limit?.day===day?limit.count:0;
   const dailyLimit=reviewDailyLimit();
   if(dailyLimit!==null&&count>=dailyLimit)throw new Error(`Достигнут лимит: ${dailyLimit} проверок за сутки UTC.`);
   const cooldown=reviewCooldownMs(situation.profile,true);
   if(limit&&now.getTime()-limit.lastAt.getTime()<cooldown)throw new Error('Подождите '+Math.ceil((cooldown-(now.getTime()-limit.lastAt.getTime()))/1000)+' секунд перед повторной проверкой ИИ.');
   await tx.insert(reviewLimits).values({userId:me.id,day,count:count+1,lastAt:now}).onConflictDoUpdate({target:reviewLimits.userId,set:{day,count:count+1,lastAt:now}});
   return {situation,drafts,draft,basis:hashBasis(step,situation.profile,contextOf(situation),drafts)};
  });
  const config=reviewConfig();
  const dialogue=(await readWorkflowDialogue(db,id)).flatMap(entry=>entry.role==='learner'||entry.role==='assistant'?[{step:entry.step,role:entry.role,text:entry.text}]:[]);
  const prepareContext=async(sources:ContextKnowledgeSource[])=>{
   const versions=contextVersions(sources,'assistant');
   return assembleContextBundle(db,{
    actorId:me.id,situationId:id,expectedRevisionId:job.situation.currentRevisionId,activeMode:'assistant',
    purpose:'Содержательная проверка текущего шага',interactionKind:'formal_review',routeStep:step,
    stageGoal:details?'Описание ситуации':definitionFor(step,job.situation.profile)?.title||step,
    userRequest:'Проверить сохранённый результат текущего шага',...versions,
    modelConfigurationId:job.situation.profile==='DILEMMA'?(config.dilemmaModel||config.model):config.model,
    correlationId:randomUUID(),knowledgeSources:sources,inputBudget:140000,
   });
  };
  if(details){
   const fields=Object.fromEntries(fireDescriptionFields.map(key=>[key,job.situation[key]??'']));
   const report=await evaluateWorkflow(step,job.situation,[{step,fields}],config,fetch,retrieveDilemmaAssistantMethods,dialogue,prepareContext);
   const {situation}=await ownedWorkflow(db,me.id,id);
   if(situation.updatedAt.toISOString()!==version)throw new Error('Записи изменились. Сохраните шаг и повторите проверку.');
   await recordDialogueMessage(db,me.id,id,{step,role:'assistant',bundleId:report.contextBundleId,text:[report.note,...report.issues.flatMap(issue=>[issue.criterion,issue.observation,issue.question])].filter(Boolean).join('\n')||'Замечаний этой проверкой не выявлено.'});
   return {report};
  }
  const report=job.situation.profile==='DILEMMA'&&step==='cloud'?await evaluateDilemmaCloud(job.situation,job.drafts,config,fetch,retrieveDilemmaAssistantMethods,dialogue,prepareContext):await evaluateWorkflow(step,job.situation,job.drafts,config,fetch,retrieveDilemmaAssistantMethods,dialogue,prepareContext);
  const result=await db.transaction(async tx=>{
   // Lock owner first, matching saveDraft, so a concurrent save cannot race the check.
   const {situations}=await import('@/db/schema');
   await tx.select({id:situations.id}).from(situations).where(and(eq(situations.id,id),eq(situations.creatorId,me.id))).for('update');
   const current=await ownedWorkflow(tx,me.id,id);
   const draft=current.drafts.find((d:any)=>d.step===step);
   if(!draft||draft.version!==version||hashBasis(step,current.situation.profile,contextOf(current.situation),current.drafts)!==job.basis)throw new Error('Записи изменились. Сохраните шаг и повторите проверку.');
   const accepted=current.situation.profile==='DILEMMA'&&step==='cloud'?acceptedDilemmaRevisions(report,readDilemmaReviewReplies(draft.fields.reviewReplies)):{};
   const revisedFields={...draft.fields,...accepted};
   const local=checkStep(step,current.situation.profile,revisedFields);
   const localIssues=current.situation.profile==='CONFLICT'&&step==='cloud'
    ?local.issues.filter(issue=>issue.criterion!=='Подтверждение позиции другой стороны')
    :local.issues;
   const persistedReport={...report,acceptedRevisions:accepted};
   const semanticIssues=current.situation.profile==='DILEMMA'&&step==='cloud'
    ?unresolvedDilemmaIssues(report.issues,accepted,revisedFields)
    :step==='negative-branch'
     ?unresolvedNegativeBranchIssues(report.issues,revisedFields)
     :report.issues;
   const issues=current.situation.profile==='DILEMMA'&&step==='cloud'
    ?mergeDilemmaIssues(local.issues,semanticIssues)
    :current.situation.profile==='CONFLICT'&&step==='decision'
     ?[...localIssues,...semanticIssues].filter((issue,index,all)=>all.findIndex(other=>other.field===issue.field)===index)
     :[...localIssues,...semanticIssues];
   const fields:Record<string,string>={...revisedFields,__check:JSON.stringify({...persistedReport,issues})};
   fields.__basis=hashBasis(step,current.situation.profile,contextOf(current.situation),[...current.drafts.filter((d:any)=>d.step!==step),{step,fields}]);
   const [saved]=await tx.update(stepDrafts).set({fields,version:draft.version+1,updatedAt:new Date()}).where(and(eq(stepDrafts.situationId,id),eq(stepDrafts.step,step),eq(stepDrafts.version,draft.version))).returning();
   if(!saved)throw new Error('Записи изменились. Повторите проверку.');
   const revision=await recordWorkflowRevision(tx,current.situation,step,fields,'Результат проверки ИИ по текущему шагу');
   await syncProjectCard(tx,current.situation,[...current.drafts.filter((item:any)=>item.step!==step),{step,fields,updatedAt:new Date()}],revision.id);
   return {version:saved.version,report:JSON.parse(fields.__check)};
  });
  return result;
 }catch(error){
  const message=error instanceof Error?error.message:'';
  console.error('workflow-review-failed',JSON.stringify({
   step,
   errorName:error instanceof Error?error.name:'UnknownError',
   providerFailure:/^(OpenAI|Запрос к OpenAI)/.test(message)?message:undefined,
  }));
  const visibleMessage=/^(Записи изменились|Достигнут лимит|Подождите \d+|ИИ-оценка ещё|Ситуация недоступна|Для проверки сократите|Поиск Pack-TOC через MCP|Методические источники через MCP|OpenAI|Запрос к OpenAI)/.test(message)?message:'Смысловая проверка не выполнена. Черновик сохранён; проверьте подключение и повторите позже.';
  await recordDialogueMessage(db,me.id,id,{step,role:'pilot',text:visibleMessage}).catch(()=>{});
  return {error:visibleMessage};
 }
}
