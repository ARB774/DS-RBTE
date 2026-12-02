import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import type { revisions, SituationProfile } from '@/db/schema';
import { dilemmaSteps } from './dilemma-route';
import { actionRows } from './dilemma-actions';
import { readDilemmaReviewReplies } from './dilemma-review-replies';
import { definitionFor, steps } from './steps';
import { readWorkflowCheck, readInjections } from './workflow-check';

type Revision=Pick<typeof revisions.$inferSelect,'number'|'snapshot'|'createdAt'|'comment'>;
type Entry={number:number;date:Date;step:string;role:'learner'|'assistant'|'pilot';lines:string[];requestId?:string};
const labels:Record<string,string>={
 title:'Название',signal:'Исходный сигнал',task:'Рабочая задача',desiredChange:'Желаемое изменение',
 experience:'Опыт',authority:'Полномочия',baselineAttempt:'Исходная попытка',baselineReason:'Обоснование',
};
const roles={learner:'Ученик',assistant:'Помощник',pilot:'Pilot'};
const asObject=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};

export function dialogueEntries(profile:SituationProfile,history:Revision[]):Entry[]{
 const previous=new Map<string,Record<string,string>>();
 const result:Entry[]=[];
 for(const revision of [...history].sort((a,b)=>a.number-b.number)){
  const snapshot=asObject(revision.snapshot);
  const message=asObject(snapshot.dialogue);
  const meta={number:revision.number,date:revision.createdAt};
  if(typeof message.text==='string'&&typeof message.step==='string'&&(message.role==='learner'||message.role==='assistant'||message.role==='pilot')){
   result.push({...meta,step:message.step,role:message.role,lines:message.text.split('\n'),requestId:typeof message.requestId==='string'?message.requestId:undefined});
   continue;
  }
  if(typeof snapshot.step!=='string')continue;
  const step=snapshot.step==='4.1'?'details':snapshot.step;
  const revisionProfile=typeof snapshot.profile==='string'?snapshot.profile as SituationProfile:profile;
  const fields=Object.fromEntries(Object.entries(asObject(snapshot.fields)).filter((item):item is [string,string]=>typeof item[1]==='string'));
  const old=previous.get(step)??{};
  previous.set(step,fields);
  if(revision.comment==='Результат проверки ИИ по текущему шагу'){
   const report=readWorkflowCheck(step,revisionProfile,fields.__check);
   const lines=report?.mode==='ai'?[report.note,...report.issues.flatMap(issue=>[issue.criterion,issue.observation,issue.question]),...Object.entries(report.acceptedRevisions??{}).map(([key,value])=>`Принятое уточнение — ${definitionFor(step,revisionProfile)?.fields.find(field=>field.key===key)?.label??key}: ${value}`)].filter(Boolean):[];
   result.push({...meta,step,role:'assistant',lines:lines.length?lines:['Результат проверки зарегистрирован. Текст реплики отсутствует в сохранённой версии.']});
   continue;
  }
  const lines:string[]=[];
  for(const key of new Set([...Object.keys(old),...Object.keys(fields)])){
   const value=fields[key]??'';
   if(value===(old[key]??'')||key.startsWith('__'))continue;
   if(key==='reviewReplies'){
    const prior=readDilemmaReviewReplies(old[key]);
    for(const reply of readDilemmaReviewReplies(value)){
     if(!prior.some(item=>item.key===reply.key&&item.reply===reply.reply))lines.push(`Ответ на вопрос «${reply.question}» — ${reply.reply}`);
    }
    continue;
   }
   if(key==='actionRows'){
    lines.push('Действия',...actionRows(value).filter(row=>row.text).map(row=>`${row.text} (${row.kind==='forced'?'вынужденное':row.kind==='preferred'?'предпочитаемое':'тип не выбран'}${row.selected?', главное':''})`));
    continue;
   }
   if(key==='injections'){
    const before=readInjections(old[key]);
    const after=readInjections(value);
    for(const id of new Set([...Object.keys(before),...Object.keys(after)])){
     if(before[id]!==after[id])lines.push(`Решение для ${id} — ${after[id]??'очищено'}`);
    }
    continue;
   }
   if(key==='routeVersion'||key==='assumptionKeys')continue;
   const label=definitionFor(step,revisionProfile)?.fields.find(field=>field.key===key)?.label??labels[key];
   if(label)lines.push(`${label} — ${value||'поле очищено'}`);
  }
  if(lines.length)result.push({...meta,step,role:'learner',lines});
 }
 return result;
}

export function buildDialogueProtocol(situation:{title:string;profile:SituationProfile},history:Revision[]){
 const entries=dialogueEntries(situation.profile,history);
 const requests=new Map<string,number>();
 const time=new Intl.DateTimeFormat('ru-RU',{dateStyle:'short',timeStyle:'medium',timeZone:'Europe/Moscow'});
 const children=[
  new Paragraph({text:'Протокол диалога',heading:HeadingLevel.TITLE}),
  new Paragraph(situation.title),
  new Paragraph('Время московское. По ранним версиям включены сохранившиеся записи. Автор сохранения формы указан как ученик согласно роли в Pilot.'),
 ];
 for(const entry of entries){
  const step=(situation.profile==='DILEMMA'?dilemmaSteps.find(([key])=>key===entry.step)?.[1]:undefined)
   ??(entry.step==='details'?'Описание ситуации':steps[entry.step as keyof typeof steps]?.title??entry.step);
  if(entry.requestId&&!requests.has(entry.requestId))requests.set(entry.requestId,requests.size+1);
  const request=entry.requestId?` · запрос ${requests.get(entry.requestId)}`:'';
  children.push(new Paragraph({keepNext:true,spacing:{before:220,after:80},
   children:[new TextRun({bold:true,text:`${entry.number} · ${time.format(entry.date)} · ${step} · ${roles[entry.role]}${request}`})]}));
  for(const line of entry.lines)children.push(new Paragraph({text:line,spacing:{after:70}}));
 }
 if(!entries.length)children.push(new Paragraph('В этой ситуации пока нет записей протокола.'));
 return Packer.toBuffer(new Document({sections:[{children}]}));
}
