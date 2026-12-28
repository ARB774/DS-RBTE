import { checkActions } from './dilemma-actions';
import type { LinkReview } from './dilemma-review';
import { TOC_VERSION,tocProfiles,tocSourceIds } from './pack-toc';
import { definitionFor, dilemmaAssumptionLinkKey, readSelectedDecisionKeys, stepOrder } from './steps';
import { checkCloud, nodeFields, type Profile, type MethodIssue } from './cloud-method';
export type AssistantMcpRetrieval={transport:'mcp-stdio';server:'pilot-mentor-methods';commit:string;sourceIds:string[]};
export type DilemmaRevisionField='goal'|'needA'|'needB'|'actionA'|'actionB';
export type AssumptionState='Есть основания'|'Есть основания сомневаться'|'Недостаточно данных';
export type WorkflowCheck={mode:'local'|'ai';issues:MethodIssue[];note:string;contextBundleId?:string;assumptionState?:AssumptionState;acceptedRevisions?:Partial<Record<DilemmaRevisionField,string>>;method?:{version:string;methodId:string;sourceIds:string[]};semantic?:{status:'completed';retrieval:AssistantMcpRetrieval;links:LinkReview[];verification?:{model:string;passes:number}}};
export function readWorkflowCheck(step:string,profile:Profile,raw:string|undefined):WorkflowCheck|null{
 try{
  const report=JSON.parse(raw||'null') as WorkflowCheck|null;
  if(!report||!Array.isArray(report.issues))return null;
  if(profile!=='DILEMMA'||step!=='assumption-check'||report.mode!=='ai')return report;
  const issues=report.issues.filter(issue=>issue.field!=='routeVersion'&&issue.field!=='assumptionKeys');
  // A legacy response about metadata alone did not review the learner's work.
  if(report.issues.length>0&&issues.length===0)return null;
  return {...report,issues};
 }catch{return null;}
}
export function readAssumptionKeys(value:string|undefined):string[]{
 try{const parsed:unknown=JSON.parse(value||'[]');return Array.isArray(parsed)&&parsed.length<=20&&parsed.every(key=>typeof key==='string'&&key.length<=100)?[...new Set(parsed)]:[];}catch{return [];}
}
export function readInjections(value:string|undefined):Record<string,string>{
 try{const parsed:unknown=JSON.parse(value||'{}');if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')return {};const entries=Object.entries(parsed);if(entries.length>20||entries.some(([key,injection])=>key.length>100||typeof injection!=='string'||injection.length>4000))return {};return Object.fromEntries(entries.map(([key,injection])=>[key,(injection as string).trim()]).filter(([,injection])=>injection));}catch{return {};}
}
export function normalizeAssumptionInjectionFields(fields:Record<string,string>,currentKeys:string[]):Record<string,string>{
 const keys=[...new Set(currentKeys)],injections=readInjections(fields.injections);
 const currentInjections=Object.fromEntries(keys.flatMap(key=>injections[key]?[[key,injections[key]]]:[]));
 return {...fields,assumptionKeys:JSON.stringify(keys),injections:JSON.stringify(currentInjections)};
}
export function allAssumptionInjectionsComplete(fields:Record<string,string>){
 const keys=readAssumptionKeys(fields.assumptionKeys),injections=readInjections(fields.injections);
 return keys.length>0&&keys.every(key=>Boolean(injections[key]));
}
function interfaceCloudIssues(fields:Record<string,string>):MethodIssue[]{
 return Object.entries(nodeFields).flatMap(([node,field])=>fields[field]?.trim()?[]:[{field,criterion:`Поле ${node==='Dp'?'D′':node} заполнено`,observation:'Поле пока пусто',question:'Введите формулировку или сохраните шаг как черновик.'}]);
}
const conflictDecisionQuestions:Record<string,string>={
 risks:'Что может пойти не так при выбранном решении? Укажите конкретный риск или неизвестное и как вы ограничите последствия.',
 link:'Какую связь Тучи меняет решение? Назовите её, запишите прежнюю посылку и объясните, что изменит решение.',
};

export function checkStep(step:string,profile:Profile,fields:Record<string,string>):WorkflowCheck{
 const issues=step==='actions'?checkActions(fields.actionRows):step==='cloud'?(profile==='DILEMMA'?interfaceCloudIssues(fields):checkCloud(profile,fields)):[];
 const definition=definitionFor(step,profile);
 for(const f of definition?.fields||[]){
  if(step==='cloud'&&['goal','needA','needB','actionA','actionB'].includes(f.key))continue;
  if(step==='decision'&&fields.choice==='Отказ от выбора'&&!['choice','reason','risks'].includes(f.key))continue;
  if(profile==='DILEMMA'&&step==='trial'){
   const stage=fields.stage;
   if(stage==='Действие уже выполнено'&&f.key!=='stage')continue;
   if(stage==='Готовлю ближайшее выполнение'&&!['stage','situationAction','expectation','riskLevel','riskBoundary'].includes(f.key))continue;
   if(stage==='Готовлю ближайшее выполнение'&&f.key==='riskBoundary'&&fields.riskLevel!=='Есть ограниченный риск')continue;
   if(stage==='Сначала нужно изменить условия'&&!['stage','conditionChange'].includes(f.key))continue;
   if(!stage&&f.key!=='stage')continue;
  }
  const value=fields[f.key]?.trim();
  const unansweredOptions=profile==='DILEMMA'&&step==='logic'
   ?['Не проверено']
   :['Не проверено','Не выбран','Не выбрано','Нужно уточнить','Не знаю'];
  if(f.required&&(!value||unansweredOptions.includes(value))){
   const question=profile==='CONFLICT'&&step==='decision'?conflictDecisionQuestions[f.key]:undefined;
   issues.push({field:f.key,criterion:f.label,observation:value||'Ответ пока не записан',question:question||'Уточните: '+f.label,sourceIds:f.sourceIds});
  }
 }
 if(profile==='DILEMMA'&&step==='trial'&&fields.stage==='Готовлю ближайшее выполнение'&&fields.riskLevel==='Есть ограниченный риск'&&!fields.riskBoundary?.trim())issues.push({field:'riskBoundary',criterion:'Для указанного риска задана наблюдаемая граница остановки',observation:'Граница риска пока не записана',question:'При каком наблюдаемом признаке действие нужно остановить?'});
 if(profile==='DILEMMA'&&step==='trial'&&fields.stage==='Сначала нужно изменить условия'&&!fields.conditionChange?.trim())issues.push({field:'conditionChange',criterion:'Названо условие, которое необходимо изменить до действия',observation:'Условие пока не записано',question:'Что именно нужно изменить до выполнения выбранного решения?'});
 if(profile==='DILEMMA'&&step==='assumption-check'){
  const keys=readAssumptionKeys(fields.assumptionKeys),injections=readInjections(fields.injections);
  if(!keys.length)issues.push({field:'assumptionKeys',criterion:'Есть исходные предположения для работы',observation:'Список предположений не передан',question:'Вернитесь к предыдущему шагу и сохраните исходные предположения.'});
  else if(keys.some(key=>!injections[key]))issues.push({field:'injections',criterion:'Для каждого исходного убеждения записана инъекция',observation:`Заполнено ${keys.filter(key=>Boolean(injections[key])).length} из ${keys.length}`,question:'Запишите инъекцию в правой колонке напротив каждого исходного убеждения.'});
 }
  if(profile==='DILEMMA'&&step==='decision'){
   const selected=readSelectedDecisionKeys(fields.selected);
   const selectedLinks=selected.map(dilemmaAssumptionLinkKey);
   if(!selected.length)issues.push({field:'selected',criterion:'Выбрано хотя бы одно решение-кандидат',observation:'Решение пока не выбрано',question:'Выберите лучшее решение либо несколько решений для комбинации.'});
   if(selectedLinks.includes('ab')&&!fields.conditionB?.trim())issues.push({field:'conditionB',criterion:'Сформулировано новое необходимое условие B*',observation:'Новое условие B* пока не записано',question:'Какое необходимое условие B* заменяет прежнее B после того, как исходная посылка A–B поставлена под сомнение?'});
   if(selectedLinks.includes('ac')&&!fields.conditionC?.trim())issues.push({field:'conditionC',criterion:'Сформулировано новое необходимое условие C*',observation:'Новое условие C* пока не записано',question:'Какое необходимое условие C* заменяет прежнее C после того, как исходная посылка A–C поставлена под сомнение?'});
 }
 if(profile!=='DILEMMA'&&step==='assumptions')for(const key of ['ab','ac','bd','cd','conflict']){
  if((fields[key]||'').split('\n').some(line=>/^\s*потому\s+что(?=\s|[.,:]|$)/iu.test(line)))issues.push({field:key,criterion:'Самостоятельная запись исходной посылки',observation:fields[key],question:'Оставьте само проверяемое утверждение без префикса «потому что». Объясняет ли оно связь обоих элементов?',sourceIds:['TOC.M.004','TOC.WP.003']});
 }
 if(profile==='CONFLICT'&&step==='cloud'&&fields.otherPositionStatus==='Гипотеза автора — требуется уточнение')issues.push({field:'otherPositionStatus',criterion:'Подтверждение позиции другой стороны',observation:fields.otherPositionStatus,question:'Как проверить потребность и предлагаемое действие с самой стороной? Сохраните статус гипотезы, пока проверки нет.',sourceIds:['TOCT.14']});
 if(profile==='LT_CLOUD'&&step==='cloud'&&fields.stabilization==='Требуется срочное реагирование')issues.push({field:'stabilization',criterion:'Разделение срочного реагирования и разбора',observation:fields.stabilization,question:'Кто уполномочен защитить результат сейчас и когда можно вернуться к разбору механизма повторения?',sourceIds:['TOCT.15']});
 if(profile==='DILEMMA')return {mode:'local',issues,note:'Приложение проверило только техническую полноту полей. Содержание оценивает помощник по загруженному ТЗ.'};
 return {mode:'local',issues,method:{version:TOC_VERSION,methodId:tocProfiles[profile].method,sourceIds:tocSourceIds(profile,step)},note:'Локально проверены заполнение, явные повторы, причинные связки внутри блоков и ваши ответы самопроверки по критериям Pack-TOC. Смысл, достоверность и логическая необходимость автоматически не доказаны. Отсутствие замечаний не означает освоения метода или соответствия DPF.'};
}
export function basisData(step:string,profile:string,signal:string,drafts:Array<{step:string;fields:Record<string,string>}>){
 if(step==='immunity')return JSON.stringify({profile,signal,drafts:drafts.filter(d=>d.step==='immunity').map(d=>({step:d.step,fields:Object.fromEntries(Object.entries(d.fields).filter(([k])=>!k.startsWith('__')).sort(([a],[b])=>a.localeCompare(b)))}))});
 const index=stepOrder.indexOf(step);
 return JSON.stringify({profile,signal,drafts:drafts.filter(d=>stepOrder.indexOf(d.step)>=0&&stepOrder.indexOf(d.step)<=index).sort((a,b)=>a.step.localeCompare(b.step)).map(d=>({step:d.step,fields:Object.fromEntries(Object.entries(d.fields).filter(([k])=>!k.startsWith('__')).sort(([a],[b])=>a.localeCompare(b)))}))});
}
