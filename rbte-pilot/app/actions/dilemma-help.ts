'use server';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { db } from '@/lib/db';
import { requireUser } from '@/lib/session';
import { ownedWorkflow,recordDialogueMessage } from '@/lib/workflow-store';
import { definitionFor } from '@/lib/steps';
import { dilemmaTitle } from '@/lib/dilemma-route';
import { reviewConfig } from '@/lib/review-openai';
import { answerDilemmaAssistantHelp,reviewDilemmaAssumptionFormulation,type AssumptionFormulationReview } from '@/lib/dilemma-assistant-help';

const message=z.object({role:z.enum(['user','assistant']),content:z.string().trim().min(1).max(5000)}).strict();
const issue=z.object({criterion:z.string().max(600),observation:z.string().max(600),question:z.string().max(600)}).strict();
const request=z.object({
 id:z.string().uuid(),step:z.string().min(1).max(80),question:z.string().trim().min(1).max(2000),
 history:z.array(message).max(8),currentFields:z.record(z.string(),z.string().max(8000)).refine(value=>Object.keys(value).length<=40),
 currentIssue:issue.optional(),
}).strict();
const assumptionRequest=z.object({
 id:z.string().uuid(),key:z.string().min(1).max(80),value:z.string().trim().min(1).max(4000),
 currentFields:z.record(z.string(),z.string().max(8000)).refine(value=>Object.keys(value).length<=40),
}).strict();

export async function reviewDilemmaAssumption(input:unknown):Promise<{review?:AssumptionFormulationReview;error?:string}>{
 const parsed=assumptionRequest.safeParse(input);if(!parsed.success)return {error:'Запишите предположение перед проверкой.'};
 const me=await requireUser();
 const requestId=randomUUID();
 let recorded=false;
 try{
  const {situation,drafts}=await ownedWorkflow(db,me.id,parsed.data.id);
  if(situation.profile!=='DILEMMA')throw new Error('Assumption review unavailable');
  const definition=definitionFor('assumptions','DILEMMA');
  const field=definition?.fields.find(candidate=>candidate.key===parsed.data.key);
  if(!definition||!field)throw new Error('Unknown assumption');
  await recordDialogueMessage(db,me.id,parsed.data.id,{step:'assumptions',role:'learner',requestId,text:field.label+'\n'+parsed.data.value});
  recorded=true;
  let remainingContext=60000;
  function publicFields(values:Record<string,string>){
   const entries:[string,string][]=[];
   for(const [key,value] of Object.entries(values)){
    if(key.startsWith('__')||!value||remainingContext<=0)continue;
    const text=value.slice(0,Math.min(8000,remainingContext));remainingContext-=text.length;entries.push([key,text]);
    if(entries.length===40)break;
   }
   return Object.fromEntries(entries);
  }
  const currentFields=publicFields({...parsed.data.currentFields,[parsed.data.key]:parsed.data.value});
  const workflowSteps=drafts
   .filter((draft:any)=>draft.step!=='assumptions'&&definitionFor(draft.step,'DILEMMA'))
   .map((draft:any)=>({step:draft.step,stepTitle:dilemmaTitle(draft.step),fields:publicFields(draft.fields)}))
   .filter((draft:any)=>Object.keys(draft.fields).length>0);
  const review=await reviewDilemmaAssumptionFormulation({
   key:parsed.data.key,label:field.label,value:parsed.data.value,
   situation:{signal:situation.signal||'',task:situation.task||'',desiredChange:situation.desiredChange||''},
   currentFields,workflowSteps,
  },reviewConfig());
 await recordDialogueMessage(db,me.id,parsed.data.id,{step:'assumptions',role:'assistant',requestId,text:[review.message,review.revision,...review.split].filter(Boolean).join('\n')});
 return {review};
 }catch(error){
  const reason=error instanceof Error?error.message:'Unknown error';
  console.error('dilemma-assumption-review-failed',reason);
  const message=reason==='OPENAI_CREDIT_BALANCE_EXHAUSTED'
   ?'Проверка недоступна: на подключённом аккаунте OpenAI API закончились средства. Пополните баланс или укажите другой API-ключ; текст сохранён в форме.'
   :'Помощник сейчас не смог проверить предположение. Текст сохранён в форме; повторите позже.';
  if(recorded)await recordDialogueMessage(db,me.id,parsed.data.id,{step:'assumptions',role:'pilot',requestId,text:message}).catch(()=>{});
  return {error:message};
 }
}

export async function askDilemmaAssistantHelp(input:unknown):Promise<{answer?:string;sourceIds?:string[];error?:string}>{
 const parsed=request.safeParse(input);if(!parsed.success)return {error:'Введите вопрос помощнику.'};
 const me=await requireUser();
 const requestId=randomUUID();
 const {id,step,question}=parsed.data;
 let recorded=false;
 try{
  const {situation,drafts}=await ownedWorkflow(db,me.id,parsed.data.id);
  if(situation.profile!=='DILEMMA'||(parsed.data.step!=='details'&&!definitionFor(parsed.data.step,'DILEMMA')))throw new Error('Assistant help unavailable');
  await recordDialogueMessage(db,me.id,id,{step,role:'learner',requestId,text:question});
  recorded=true;
  let remainingContext=60000;
  function publicFields(step:string,values:Record<string,string>){
   const entries:[string,string][]=[];
   for(const [key,value] of Object.entries(values)){
    if(key.startsWith('__')||(step==='assumption-check'&&!['injections','assumptionKeys'].includes(key))||!value||remainingContext<=0)continue;
    const text=value.slice(0,Math.min(8000,remainingContext));
    remainingContext-=text.length;entries.push([key,text]);
    if(entries.length===40)break;
   }
   return Object.fromEntries(entries);
  }
  const fields=publicFields(parsed.data.step,parsed.data.currentFields);
  const workflowSteps=drafts
   .filter((draft:any)=>draft.step!==parsed.data.step&&definitionFor(draft.step,'DILEMMA'))
   .map((draft:any)=>({step:draft.step,stepTitle:dilemmaTitle(draft.step),fields:publicFields(draft.step,draft.fields)}))
   .filter((draft:any)=>Object.keys(draft.fields).length>0);
  const answer=await answerDilemmaAssistantHelp({
   step:parsed.data.step,stepTitle:dilemmaTitle(parsed.data.step),question:parsed.data.question,history:parsed.data.history,
   situation:{signal:situation.signal||'',task:situation.task||'',desiredChange:situation.desiredChange||''},
   currentFields:fields,workflowSteps,currentIssue:parsed.data.currentIssue,
  },reviewConfig());
  await recordDialogueMessage(db,me.id,id,{step,role:'assistant',requestId,text:answer.answer});
  return answer;
 }catch(error){
  console.error('dilemma-assistant-help-failed',error instanceof Error?error.message:'Unknown error');
  const message='Помощник сейчас не смог ответить. Ваши записи и состояние шага не изменены; повторите позже.';
  if(recorded)await recordDialogueMessage(db,me.id,id,{step,role:'pilot',requestId,text:message}).catch(()=>{});
  return {error:message};
 }
}
