'use client';
import { DilemmaCloud } from './dilemma-cloud';
import { dilemmaSteps,dilemmaTitle } from '@/lib/dilemma-route';
import { firstIncompleteLogicLink,logicLinkAnswered } from '@/lib/dilemma-navigation';
import { hasDilemmaSemanticReview } from '@/lib/dilemma-review';
import { ActionsTable } from './dilemma-actions';
import { seedCloudActions } from '@/lib/dilemma-actions';
import { cloudEntryFields } from '@/lib/cloud-entry';
import { TocGuide } from './toc-guide';
import { tocOrderText,tocSources } from '@/lib/pack-toc';
import Link from 'next/link';
import { useCallback,useEffect,useState,useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveDraft } from '@/app/actions/drafts';
import { reviewDilemmaAssumption } from '@/app/actions/dilemma-help';
import { reviewWorkflow } from '@/app/actions/workflow';
import { AssistantHelpPanel } from './assistant-help-panel';
import { cloudGroups,nodeFields,profileQuestions,profileLinks,methodNotes,type Profile,type CloudNode,type MethodIssue } from '@/lib/cloud-method';
import { upsertDilemmaReviewReply } from '@/lib/dilemma-review-replies';
import { dilemmaAssumptionLinkKey,isCurrentDecisionReviewVersion,logicLinkKeys,personalDecisionConditionLabel,readAcceptedNegativeBranchProposals,readSelectedDecisionKeys,type StepDefinition,stepOrder,steps } from '@/lib/steps';
import { allAssumptionInjectionsComplete,checkStep,normalizeAssumptionInjectionFields,readInjections,readWorkflowCheck,type WorkflowCheck } from '@/lib/workflow-check';
import { CloudDiagram } from './cloud-diagram';
import { SolutionDiagram } from './solution-diagram';
import type { AssumptionFormulationReview } from '@/lib/dilemma-assistant-help';
type History={number:number;createdAt:string;fields:Record<string,string>;comment:string};
type AssumptionChoice={key:string;linkKey:string;label:string;value:string};
type InjectionChoice=AssumptionChoice&{injection:string};
function readAssumptionReviews(value:string|undefined){
 try{
  const parsed:unknown=JSON.parse(value||'{}');
  if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')return {} as Record<string,string>;
  return Object.fromEntries(Object.entries(parsed).filter((entry):entry is [string,string]=>typeof entry[1]==='string'));
 }catch{return {} as Record<string,string>;}
}
export function WorkflowForm({id,step,profile,definition,initial,initialVersion,cloud,decision={},additionalSolution='',stale,history,material,actionChoices={},assumptionChoices=[],injectionChoices=[]}:{actionChoices?:{D?:string;Dp?:string};assumptionChoices?:AssumptionChoice[];injectionChoices?:InjectionChoice[];id:string;step:string;profile:Profile;definition:StepDefinition;initial:Record<string,string>;initialVersion:number;cloud:Record<string,string>;decision?:Record<string,string>;additionalSolution?:string;stale:boolean;history:History[];material:{pdf:string;ppt:string;pages:string}}){
 const router=useRouter();
 const personal=profile==='DILEMMA';
 const [formReady,setFormReady]=useState(false);
 useEffect(()=>setFormReady(true),[]);
 const negativeBranch=step==='negative-branch';
 const optionByChoice:Record<string,string>={'Вариант 1':'optionA','Вариант 2':'optionB','Дополнительный вариант':'optionC'};
 const selectedSolution=(personal?decision.finalInjection:decision[optionByChoice[decision.choice]])?.trim();
 const conflictReviewRequired=profile==='CONFLICT';
 const conflictDecision=conflictReviewRequired&&step==='decision';
 const personalCloud=profile==='DILEMMA'&&step==='cloud',personalActions=profile==='DILEMMA'&&step==='actions',personalLogic=profile==='DILEMMA'&&step==='logic',personalAssumptions=profile==='DILEMMA'&&step==='assumptions',personalAssumptionCheck=profile==='DILEMMA'&&step==='assumption-check',personalDecision=profile==='DILEMMA'&&step==='decision',personalTrial=profile==='DILEMMA'&&step==='trial';
 const assistantReviewRequired=conflictReviewRequired||(personal&&!personalAssumptions&&!personalTrial);
 const [sequenceComplete,setSequenceComplete]=useState(false);
 const progress=useCallback((cursor:number,editing:CloudNode|null)=>{setFields(f=>{if(f.__cloudProgress===String(cursor)&&(f.__cloudEditing||'')===(editing||''))return f;return {...f,__cloudProgress:String(cursor),__cloudEditing:editing||''};});},[]);
 const entry=cloudEntryFields(step,initial);
 const legacyCloud=entry!==initial&&Object.values(nodeFields).some(key=>initial[key]);
 const defaults=()=>Object.fromEntries(definition.fields.map(f=>[f.key,f.options?.[0]??'']));
 const storedReport=readWorkflowCheck(step,profile,entry.__check);
 const obsoleteDecisionReview=personalDecision&&storedReport?.mode==='ai'&&!isCurrentDecisionReviewVersion(storedReport.method?.version);
 const initialReport=obsoleteDecisionReview?null:personalAssumptions||personalTrial?checkStep(step,profile,entry):personalAssumptionCheck&&storedReport?.mode!=='ai'?checkStep(step,profile,entry):storedReport;
 const initialReviewMissing=assistantReviewRequired&&initialVersion>0&&entry.__draft!=='true'&&initialReport?.mode!=='ai';
 const [attempt,setAttempt]=useState(0),[submitted,setSubmitted]=useState(initial.__cloudReview==='submitted'||initialReport?.mode==='ai'),[reviewFailed,setReviewFailed]=useState(initialReviewMissing);
 const [fields,setFields]=useState<Record<string,string>>(()=>seedCloudActions({...defaults(),...entry},actionChoices,personalCloud?initialVersion:1)),[version,setVersion]=useState(initialVersion),[dirty,setDirty]=useState(false),[pending,start]=useTransition(),[message,setMessage]=useState(personal&&initial.__draft==='true'?'Сохранён черновик.':initialReviewMissing?'Шаг сохранён. Проверка помощником не завершена. Повторите проверку.':''),[active,setActive]=useState<CloudNode[]>([]),[consent,setConsent]=useState(false),[showHelp]=useState(step!=='cloud'),[report,setReport]=useState<WorkflowCheck|null>(personalCloud&&(entry.__draft==='true'||(initialReport?.mode!=='ai'&&entry.__cloudReview!=='submitted'))?null:initialReport),[outdated,setOutdated]=useState(stale||initialReviewMissing);
 const [logicCursor,setLogicCursor]=useState(()=>{const first=firstIncompleteLogicLink(fields,logicLinkKeys);return first?logicLinkKeys.indexOf(first):0;});
 const [assumptionCursor,setAssumptionCursor]=useState(0);
 const [assumptionFeedback,setAssumptionFeedback]=useState<Record<string,AssumptionFormulationReview>>({});
 const [assumptionReviewing,setAssumptionReviewing]=useState(false);
 const [assumptionReviewError,setAssumptionReviewError]=useState('');
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty]);
 useEffect(()=>{setOutdated(stale||initialReviewMissing);},[stale,initialReviewMissing]);
 useEffect(()=>{if(!personal)return;const guard=(event:MouseEvent)=>{const link=(event.target as Element)?.closest?.('a');if(!dirty||!link||link.target==='_blank'||event.ctrlKey||event.metaKey||link.getAttribute('href')?.startsWith('#'))return;if(pending){event.preventDefault();event.stopPropagation();return;}if(!window.confirm('Есть несохранённые изменения. Уйти без сохранения?')){event.preventDefault();event.stopPropagation();}};document.addEventListener('click',guard,true);return()=>document.removeEventListener('click',guard,true);},[dirty,personal,pending]);
 function change(key:string,value:string){
  setFields(f=>{
   const next={...f,[key]:value};
   if(negativeBranch){const accepted=readAcceptedNegativeBranchProposals(f.__acceptedAssistantProposals);delete accepted[key];next.__acceptedAssistantProposals=JSON.stringify(accepted);}
   if(personalAssumptions&&logicLinkKeys.includes(key as (typeof logicLinkKeys)[number])){
    const reviews=readAssumptionReviews(f.__assumptionReviews);delete reviews[key];next.__assumptionReviews=JSON.stringify(reviews);
   }
   return next;
  });
  if(personalAssumptions){setAssumptionFeedback(previous=>{const next={...previous};delete next[key];return next;});setAssumptionReviewError('');}
  setDirty(true);setOutdated(true);setReport(null);if(personalLogic){const index=logicLinkKeys.findIndex(linkKey=>key===linkKey||key===linkKey+'Reason');if(index>=0)setLogicCursor(index);}if(personalAssumptions){const index=logicLinkKeys.indexOf(key as (typeof logicLinkKeys)[number]);if(index>=0)setAssumptionCursor(index);}if(personalCloud){setSubmitted(false);setReviewFailed(false);setMessage(report?.semantic?'Изменено. Проверка Тучи устарела.':'Есть несохранённые ответы.');}
 }
 function acceptNegativeBranchProposal(issue:MethodIssue){
  const value=issue.proposedValue?.trim();
  if(!value)return;
  setFields(previous=>{const accepted=readAcceptedNegativeBranchProposals(previous.__acceptedAssistantProposals);accepted[issue.field]=value;return {...previous,[issue.field]:value,__acceptedAssistantProposals:JSON.stringify(accepted)};});
  setReport(previous=>previous?{...previous,issues:previous.issues.filter(candidate=>candidate.field!==issue.field)}:previous);
  setDirty(true);setOutdated(true);setMessage('Предложение помощника принято. Можно принять остальные предложения и затем сохранить шаг один раз.');
 }
 function replyToIssue(issue:MethodIssue,reply:string){
  try{
   const values={...fields,reviewReplies:upsertDilemmaReviewReply(fields.reviewReplies,issue,reply)};
   setFields(values);setDirty(true);setOutdated(true);setMessage('Ответ отправляется помощнику…');
   start(()=>save(false,values,true));
  }catch(error){setMessage(error instanceof Error?error.message:'Не удалось сохранить ответ.');}
 }
 function applyIssueRevision(issue:MethodIssue,revision:string){
  try{
   const value=revision.trim();
   if(!Object.values(nodeFields).includes(issue.field)||!value)throw new Error('Введите новую формулировку элемента Тучи.');
   const values={...fields,[issue.field]:value,reviewReplies:upsertDilemmaReviewReply(fields.reviewReplies,issue,'Принята формулировка: '+value)};
   setFields(values);setDirty(true);setOutdated(true);setMessage('Новая формулировка перенесена в Тучу и отправляется на повторную проверку…');
   start(()=>save(false,values,true));
  }catch(error){setMessage(error instanceof Error?error.message:'Не удалось применить новую формулировку.');}
 }
 const groups=cloudGroups(profile),isCloud=step==='cloud';
 const diagramFields=isCloud?fields:cloud;
 const selectedDecisionKeys=readSelectedDecisionKeys(fields.selected).filter(key=>injectionChoices.some(choice=>choice.key===key));
 const selectedDecisionLinks=selectedDecisionKeys.map(dilemmaAssumptionLinkKey);
 const solutionFields=personalDecision?fields:decision;
 const solutionSelectedKeys=readSelectedDecisionKeys(solutionFields.selected);
 const bChanged=solutionSelectedKeys.some(key=>dilemmaAssumptionLinkKey(key)==='ab'),cChanged=solutionSelectedKeys.some(key=>dilemmaAssumptionLinkKey(key)==='ac');
 const showSolution=personal&&['decision','trial'].includes(step)&&Boolean(solutionFields.finalInjection?.trim());
 const showDecisionEdit=personal&&!personalDecision&&step==='trial';
 const decisionIssues=showDecisionEdit?checkStep('decision','DILEMMA',solutionFields).issues:[];
 const formFields=definition.fields.filter(f=>(!isCloud||!Object.values(nodeFields).includes(f.key))&&!personalAssumptionCheck&&!(personalDecision&&f.key==='selected')&&!(personalDecision&&f.key==='conditionB'&&!selectedDecisionLinks.includes('ab'))&&!(personalDecision&&f.key==='conditionC'&&!selectedDecisionLinks.includes('ac')));
 const route=personal?dilemmaSteps.map(([key])=>String(key)):stepOrder;
 const next=route[route.indexOf(step)+1],previous=route[route.indexOf(step)-1];
 const reportUsesRemovedReason=conflictDecision&&report?.issues.some(issue=>issue.field==='reason');
 const currentReport=report&&!dirty&&!outdated&&!reportUsesRemovedReason&&fields.__draft!=='true'?report:null;
 const injections=readInjections(fields.injections);
 const currentAssumptionKeys=assumptionChoices.map(choice=>choice.key);
 const currentAssumptionCheckFields=personalAssumptionCheck?normalizeAssumptionInjectionFields(fields,currentAssumptionKeys):fields;
 const completedInjectionCount=assumptionChoices.filter(choice=>Boolean(injections[choice.key])).length;
 let injectionDrafts:Record<string,string>={};try{const parsed:unknown=JSON.parse(fields.injections||'{}');if(parsed&&!Array.isArray(parsed)&&typeof parsed==='object')injectionDrafts=Object.fromEntries(Object.entries(parsed).filter((entry):entry is [string,string]=>typeof entry[1]==='string'));}catch{/* Invalid legacy data is shown as empty and replaced on edit. */}
 function changeInjection(key:string,value:string){
  const next={...injectionDrafts,[key]:value};
  if(!value)delete next[key];
  change('injections',JSON.stringify(next));
 }
 function toggleDecisionInjection(key:string){
  const next=selectedDecisionKeys.includes(key)?selectedDecisionKeys.filter(value=>value!==key):[...selectedDecisionKeys,key];
  const combined=injectionChoices.filter(choice=>next.includes(choice.key)).map(choice=>choice.injection).join('\n\n');
  setFields(f=>({...f,selected:JSON.stringify(next),finalInjection:combined}));setDirty(true);setOutdated(true);setReport(null);
 }
 const assumptionReviews=readAssumptionReviews(fields.__assumptionReviews);
 const allAssumptionsReviewed=!personalAssumptions||formFields.every(field=>Boolean(fields[field.key]?.trim())&&assumptionReviews[field.key]===fields[field.key].trim());
 const personalReviewReady=personalAssumptions?allAssumptionsReviewed&&currentReport?.issues.length===0:personalTrial?currentReport?.issues.length===0:personalAssumptionCheck?allAssumptionInjectionsComplete(currentAssumptionCheckFields)&&currentReport?.mode==='ai'&&currentReport.issues.length===0:currentReport?.mode==='ai'&&(!personalCloud||hasDilemmaSemanticReview(currentReport));
 const personalStepComplete=version>0&&!dirty&&!outdated&&currentReport?.issues.length===0&&personalReviewReady&&(!personalCloud||sequenceComplete);
 const activeLogicIssue=personalLogic?currentReport?.issues[0]:undefined;
 const issueLogicKey=activeLogicIssue&&logicLinkKeys.find(key=>activeLogicIssue.field===key||activeLogicIssue.field===key+'Reason');
 const incompleteLogicKey=personalLogic?firstIncompleteLogicLink(fields,logicLinkKeys):undefined;
 const activeLogicKey=issueLogicKey||(personalLogic&&dirty?logicLinkKeys[logicCursor]:undefined)||(incompleteLogicKey?logicLinkKeys[logicCursor]:undefined);
 const activeLogicIndex=activeLogicKey?logicLinkKeys.indexOf(activeLogicKey):-1;
 const activeAssumptionIssue=personalAssumptions?currentReport?.issues[0]:undefined;
 const issueAssumptionIndex=activeAssumptionIssue?formFields.findIndex(field=>field.key===activeAssumptionIssue.field):-1;
 const activeAssumptionIndex=issueAssumptionIndex>=0?issueAssumptionIndex:assumptionCursor;
 const trialFieldKeys=fields.stage==='Действие уже выполнено'?['stage']:fields.stage==='Готовлю ближайшее выполнение'?['stage','situationAction','expectation','riskLevel',...(fields.riskLevel==='Есть ограниченный риск'?['riskBoundary']:[])]:fields.stage==='Сначала нужно изменить условия'?['stage','conditionChange']:['stage'];
 const visibleFormFields=personalLogic?activeLogicIssue?formFields.filter(field=>field.key===activeLogicIssue.field):activeLogicKey?formFields.filter(field=>field.key===activeLogicKey||field.key===activeLogicKey+'Reason'):[]:personalAssumptions?formFields[activeAssumptionIndex]?[formFields[activeAssumptionIndex]]:[]:personalTrial?formFields.filter(field=>trialFieldKeys.includes(field.key)):formFields;
 const displayedReport=negativeBranch&&dirty&&report?report:currentReport;
 const displayedIssues=(personalLogic||personalAssumptions||personalAssumptionCheck)&&displayedReport?.issues.length?[displayedReport.issues[0]]:displayedReport?.issues||[];
 const currentLogicComplete=Boolean(activeLogicKey&&logicLinkAnswered(fields,activeLogicKey));
 const currentAssumptionField=formFields[activeAssumptionIndex];
 const currentAssumptionComplete=Boolean(currentAssumptionField&&fields[currentAssumptionField.key]?.trim());
 const currentAssumptionAccepted=Boolean(currentAssumptionField&&assumptionReviews[currentAssumptionField.key]===fields[currentAssumptionField.key]?.trim());
 const currentAssumptionFeedback=currentAssumptionField?assumptionFeedback[currentAssumptionField.key]:undefined;
 function reviewCurrentAssumption(){
  if(!currentAssumptionField||!currentAssumptionComplete)return;
  const key=currentAssumptionField.key,value=fields[key].trim(),index=activeAssumptionIndex;
  setAssumptionReviewing(true);setAssumptionReviewError('');setMessage('Помощник проверяет формулировку предположения…');
  start(async()=>{
   try{
    const result=await reviewDilemmaAssumption({id,key,value,currentFields:fields});
    if(!result.review){const error=result.error||'Не удалось проверить предположение.';setAssumptionReviewError(error);setMessage(error);return;}
    setAssumptionFeedback(previous=>({...previous,[key]:result.review!}));
    if(result.review.status==='accepted'){
     setFields(previous=>{const reviews=readAssumptionReviews(previous.__assumptionReviews);reviews[key]=value;return {...previous,__assumptionReviews:JSON.stringify(reviews)};});
     setDirty(true);setOutdated(true);setMessage('Помощник принял формулировку предположения.');
     if(index<formFields.length-1)setAssumptionCursor(index+1);
    }else if(result.review.status==='question')setMessage('Помощник задал один уточняющий вопрос.');
    else if(result.review.status==='split')setMessage('Помощник обнаружил несколько посылок. Проверьте предложенное разделение.');
    else setMessage('Помощник предложил переформулировку. Примените её только если она сохраняет ваш смысл.');
   }catch{const error='Связь с помощником прервалась. Текст остался в форме; повторите проверку.';setAssumptionReviewError(error);setMessage(error);}
   finally{setAssumptionReviewing(false);}
  });
 }
 function acceptCurrentAssumptionRevision(){
  if(!currentAssumptionField||currentAssumptionFeedback?.status!=='revision'||!currentAssumptionFeedback.revision)return;
  const key=currentAssumptionField.key,value=currentAssumptionFeedback.revision.trim(),index=activeAssumptionIndex;
  setFields(previous=>{const reviews=readAssumptionReviews(previous.__assumptionReviews);reviews[key]=value;return {...previous,[key]:value,__assumptionReviews:JSON.stringify(reviews)};});
  setAssumptionFeedback(previous=>{const next={...previous};delete next[key];return next;});setAssumptionReviewError('');
  setDirty(true);setOutdated(true);setReport(null);setMessage('Предложенная формулировка принята.');
  if(index<formFields.length-1)setAssumptionCursor(index+1);
 }
 function acceptCurrentAssumptionSplit(){
  if(!currentAssumptionField||currentAssumptionFeedback?.status!=='split')return;
  const key=currentAssumptionField.key,value=currentAssumptionFeedback.split.map(item=>item.trim()).filter(Boolean).join('\n'),index=activeAssumptionIndex;
  if(!value)return;
  setFields(previous=>{const reviews=readAssumptionReviews(previous.__assumptionReviews);reviews[key]=value;return {...previous,[key]:value,__assumptionReviews:JSON.stringify(reviews)};});
  setAssumptionFeedback(previous=>{const next={...previous};delete next[key];return next;});setAssumptionReviewError('');
  setDirty(true);setOutdated(true);setReport(null);setMessage('Посылки разделены и приняты как отдельные формулировки.');
  if(index<formFields.length-1)setAssumptionCursor(index+1);
 }
 async function save(draftOnly=false,values=fields,preserveReport=false){
  const submittedValues=personalAssumptionCheck?normalizeAssumptionInjectionFields(values,currentAssumptionKeys):values;
  if(!draftOnly&&personalAssumptions&&!allAssumptionsReviewed){
   const index=formFields.findIndex(field=>readAssumptionReviews(values.__assumptionReviews)[field.key]!==values[field.key]?.trim());
   if(index>=0)setAssumptionCursor(index);setMessage('Сначала проверьте каждое исходное предположение с помощником.');return;
  }
  if(!draftOnly&&personalCloud&&!sequenceComplete){setAttempt(a=>a+1);setMessage('Подтвердите текущий ответ клавишей Enter.');return;}
  if(!draftOnly&&personalCloud){setSubmitted(true);setReviewFailed(false);}
  if(!draftOnly&&(personalCloud||personalActions||personalTrial)){const checked=checkStep(step,profile,values);if(!preserveReport||checked.issues.length)setReport(checked);if(checked.issues.length){setMessage(personalCloud?'Исправьте замечания в элементах Тучи: '+checked.issues.length+'.':checked.issues.map(i=>i.question).join(' '));return;}}
  if(!draftOnly&&personalAssumptionCheck){
   const checked=checkStep(step,profile,submittedValues);
   if(checked.issues.length){
    const submittedInjections=readInjections(submittedValues.injections);
    const missingKey=currentAssumptionKeys.find(key=>!submittedInjections[key]);
    const missingIndex=assumptionChoices.findIndex(choice=>choice.key===missingKey);
    setMessage(missingIndex>=0?`Заполните инъекцию в строке ${missingIndex+1}.`:'Запишите инъекцию напротив каждого исходного убеждения.');
    if(missingKey)setTimeout(()=>{
     const field=document.getElementById('injection-'+missingKey);
     field?.scrollIntoView({behavior:'smooth',block:'center'});
     field?.focus();
    },0);
    return;
   }
  }
  try{
   const result=await saveDraft(id,step,version,submittedValues,draftOnly);
   if(result.version!==undefined){
    if(draftOnly){setVersion(result.version);setDirty(false);setOutdated(true);setReport(null);setSubmitted(false);setReviewFailed(false);setMessage('Черновик сохранён.');router.refresh();return;}
    const localReport=conflictReviewRequired?null:checkStep(step,profile,submittedValues);
    const reviewMissing=assistantReviewRequired&&(Boolean(result.reviewError)||result.report?.mode!=='ai');
    setVersion(result.version);
    setFields(()=>{const copy:Record<string,string>={...submittedValues,...(result.report?.acceptedRevisions||{})};delete copy.__draft;return copy;});
    setDirty(false);setOutdated(reviewMissing);
    setReport(personal?(personalAssumptions?localReport:result.report||localReport):result.report||localReport);
    if(personal)setReviewFailed(reviewMissing);
    if(personalAssumptions)setMessage('Все исходные предположения проверены и сохранены. Можно продолжить.');
    else if(personalTrial)setMessage(submittedValues.stage==='Действие уже выполнено'?'Действие отмечено как выполненное. Переходите к разбору результата.':'Состояние решения сохранено. Можно продолжить.');
    else if(result.reviewError)setMessage('Шаг сохранён. Проверка помощником не завершена. '+result.reviewError);
    else if(personalAssumptionCheck&&result.report?.mode==='ai')setMessage(result.report.issues.length?'Помощник проверил инъекции. Исправьте замечания: '+result.report.issues.length+'.':'Помощник подтвердил: каждая инъекция опровергает соответствующее убеждение. Можно перейти к выбору.');
    else if(personal&&result.report?.mode==='ai')setMessage(result.report.issues.length?'Помощник задал один вопрос для уточнения.':'Проверка текущего шага завершена. Можно продолжить.');
    else if(conflictReviewRequired&&result.report?.mode==='ai')setMessage(result.report.issues.length?'Шаг сохранён. Помощник задал вопросы для уточнения.':'Шаг сохранён. Проверка помощником завершена.');
    else if(assistantReviewRequired)setMessage('Шаг сохранён. Проверка помощником не завершена. Повторите проверку.');
    else setMessage('Сохранено. Выполнена локальная проверка текущего шага.');
     if(!personal&&!conflictReviewRequired&&consent){const checked=await reviewWorkflow(id,step,result.version,true);if(checked.version){setVersion(checked.version);setReport(checked.report||null);setMessage('Сохранено. Содержательная проверка выполнена.');}else setMessage('Черновик сохранён. '+(checked.error||'Проверка ИИ недоступна.'));}
     router.refresh();}else setMessage(result.error||'Не удалось сохранить');}catch{setMessage('Связь прервалась. Текст остаётся в форме; скопируйте его перед обновлением.');}
 }
 return <><form method="post" className="space-y-5" onSubmit={e=>{e.preventDefault();if(formReady)start(()=>save());}}>
 {!personalCloud&&!personalActions&&<>{!personal&&<p className="text-sm">Порядок: {tocOrderText(profile)}.</p>}
 {!personal&&<TocGuide profile={profile} step={step}/>}
 {outdated&&version>0&&!personalAssumptionCheck&&!conflictReviewRequired&&<aside className="workflow-warning flex flex-wrap items-center justify-between gap-3" role="status"><span>{personalTrial?'Состояние изменилось. Сохраните его перед продолжением.':personalAssumptions?'Исходные предположения изменились. Проверьте изменённые формулировки и сохраните их.':'Записи изменились. Сохраните их, чтобы помощник повторил проверку связанных утверждений.'}</span><button type="submit" className="btn btn-primary" disabled={!formReady||pending||(personalAssumptions&&!allAssumptionsReviewed)}>{pending?(personalAssumptions||personalTrial?'Сохраняю…':'Помощник проверяет…'):personalAssumptions||personalTrial?'Сохранить изменения':'Сохранить изменения и повторить проверку'}</button></aside>}
  {legacyCloud&&<aside className="card p-4"><p>Начните с пустой Тучи. Прежние записи не подставляются в элементы Тучи и остаются доступны ниже и в истории.</p><details className="mt-3"><summary>Прежние формулировки</summary>{Object.entries(nodeFields).map(([node,key])=><p key={key}><strong>{node==='Dp'?'D′':node}:</strong> {initial[key]||'—'}</p>)}</details></aside>}
 {isCloud&&<button type="button" className="btn btn-ghost" disabled={pending} onClick={()=>{setFields(defaults());setDirty(true);setOutdated(true);setReport(null);setMessage('Туча пуста. Впишите собственные формулировки и сохраните. Прежние сохранённые версии доступны в истории.');}}>Начать с пустой тучи</button>}
 {step==='cloud'&&<details className="card p-4"><summary>Вопросы для самостоятельного заполнения</summary><p className="my-3">{methodNotes[step]}</p>{groups.flat().map(node=><p key={node} className="my-2"><strong>{node==='Dp'?'D′':node}:</strong> {profileQuestions[profile][node]}</p>)}<p className="text-sm mt-3"><a href={material.pdf} target="_blank" rel="noreferrer">Теория PDF</a> · <a href={material.ppt}>Тетрадь PPTX</a></p></details>}
 {showHelp&&!personal&&<aside className="card p-4"><p>{methodNotes[step]}</p><p className="text-sm mt-2"><a href={material.pdf} target="_blank" rel="noreferrer">Теория PDF</a> · <a href={material.ppt}>Тетрадь PPTX</a> · {material.pages}</p></aside>}
  </>}
 {showDecisionEdit&&<aside className={decisionIssues.length?'workflow-warning':'card p-4'}><strong>Решение D* и необходимые условия</strong><Link className="btn btn-ghost mt-3" href={'/situations/'+id+'/decision'}>Изменить B*, C* и решение D* →</Link></aside>}
 {showSolution?<SolutionDiagram goal={cloud.goal||''} conditionB={bChanged?solutionFields.conditionB||'':cloud.needA||''} conditionC={cChanged?solutionFields.conditionC||'':cloud.needB||''} solution={solutionFields.finalInjection||''} additionalSolution={additionalSolution} reasonB={solutionFields.ensureB||''} reasonC={solutionFields.ensureC||''} bChanged={bChanged} cChanged={cChanged}/>:personalCloud?<DilemmaCloud fields={fields} onChange={change} onReply={replyToIssue} onApplyRevision={applyIssueRevision} onProgress={progress} onComplete={setSequenceComplete} disabled={pending} reviewPending={pending} attempt={attempt} references={actionChoices} reviewReplies={fields.reviewReplies} reviewNote={report?.note} issues={submitted&&!reviewFailed&&report?report.issues:undefined}/>:personalActions?<ActionsTable value={fields.actionRows||''} onChange={v=>change('actionRows',v)} disabled={pending}/>:<CloudDiagram issues={personalCloud&&(!outdated||report?.mode==='local')?report?.issues:undefined} onSequenceComplete={setSequenceComplete} sequential={personalCloud} profile={profile} fields={diagramFields} onChange={isCloud?change:undefined} disabled={pending} active={active} onSelect={node=>{setActive([node]);if(!isCloud)document.getElementById(nodeFields[node])?.focus();}}/>}
 {!personalActions&&!isCloud&&cloud.goal===undefined&&<p className="workflow-warning">Исходная туча ещё не сохранена. <Link href={'/situations/'+id+'/cloud'}>Перейти к построению</Link></p>}
 {negativeBranch&&<section className="card p-4" aria-label="Причинная схема негативной ветви">
  <div className="grid gap-3 text-center max-w-5xl mx-auto">
   <article className="border rounded p-3 max-w-2xl w-full mx-auto"><strong>Нежелательное последствие</strong><p>{fields.harm||'Не заполнено'}</p></article>
   <div aria-hidden="true">↑</div>
   <div className="grid items-center gap-3 md:grid-cols-[minmax(0,2fr)_auto_minmax(0,1fr)]">
    <article className="border rounded p-3"><strong>Промежуточное следствие</strong><p>{fields.mechanism||'Не заполнено'}</p></article>
    <div className="text-3xl font-bold text-slate-500" aria-label="Вспомогательная инъекция нейтрализует промежуточное следствие"><span className="hidden md:inline">←</span><span className="md:hidden">↑</span></div>
    <aside className="border-2 border-sky-300 bg-sky-50 rounded p-3 text-left"><strong>Вспомогательная инъекция</strong><p>{fields.protection||'Не заполнено'}</p></aside>
   </div>
   <div aria-hidden="true">↑</div>
   <div className="grid items-stretch gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
    <article className="border rounded p-3"><strong>Условие возникновения ветви</strong><p>{fields.condition||'Не заполнено'}</p></article>
    <div className="flex items-center justify-center" aria-label="Логическое И причин негативной ветви"><span className="inline-flex h-10 w-10 items-center justify-center rounded-full border-2 border-slate-500 bg-white font-bold">И</span></div>
    <article className="border rounded p-3"><strong>Основная инъекция · выбранное решение</strong><p>{selectedSolution||'Сначала выберите решение.'}</p></article>
   </div>
  </div>
 </section>}
 {step==='decision'&&!personalDecision&&fields.choice!=='Отказ от выбора'&&<aside className="card p-4" style={{borderRadius:0}}><strong>Предлагаемая инъекция D*</strong><p className="whitespace-pre-wrap">{fields[fields.choice==='Вариант 2'?'optionB':fields.choice==='Дополнительный вариант'?'optionC':'optionA']||'Опишите вариант решения ниже.'}</p></aside>}
 {personalLogic&&!activeLogicIssue&&!activeLogicKey&&<section className="card p-6"><strong>Ответы по всем семи связям заполнены.</strong></section>}
 {personalAssumptionCheck&&<section className="card p-6 space-y-5" aria-label="Таблица исходных убеждений и инъекций"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-bold">Исходные убеждения и инъекции</h3><strong>{completedInjectionCount} из {assumptionChoices.length} заполнено</strong></div>{currentReport?.mode==='ai'&&currentReport.issues[0]&&<aside className="border border-red-300 bg-red-50 p-4 space-y-2" role="alert"><div className="flex flex-wrap justify-between gap-3"><strong>{currentReport.issues[0].criterion}</strong><span className="text-sm text-red-700">Замечание 1 из {currentReport.issues.length}</span></div><p className="text-sm">Проверяемая формулировка: {currentReport.issues[0].observation}</p><p className="text-red-800">{currentReport.issues[0].question}</p><p className="text-sm text-slate-700">Исправьте соответствующую инъекцию в таблице и повторите проверку.</p></aside>}{assumptionChoices.length?<div className="overflow-x-auto"><table className="w-full border-collapse"><thead><tr><th className="w-2/5 border p-3 text-left align-top">Исходное убеждение</th><th className="w-3/5 border p-3 text-left align-top">Инъекция</th></tr></thead><tbody>{assumptionChoices.map((choice,index)=><tr key={choice.key}><td className="border p-3 align-top"><span className="text-sm text-slate-600">{index+1}. {choice.label}</span><p className="mt-1 font-semibold whitespace-pre-wrap">{choice.value}</p></td><td className="border p-3 align-top"><label className="sr-only" htmlFor={'injection-'+choice.key}>Инъекция для убеждения «{choice.value}»</label><textarea id={'injection-'+choice.key} name={'injection-'+choice.key} rows={5} maxLength={4000} value={injectionDrafts[choice.key]||''} placeholder="Инъекция" style={{width:'100%',minHeight:'8rem',resize:'vertical',display:'block',boxSizing:'border-box'}} onChange={event=>changeInjection(choice.key,event.target.value)} disabled={pending}/></td></tr>)}</tbody></table></div>:<p className="text-red-700">Исходные убеждения не найдены. Вернитесь к предыдущему шагу.</p>}</section>}
 {personalDecision&&<section className="card p-6 space-y-4" aria-label="Решения-кандидаты"><h3 className="font-bold">Решения-кандидаты</h3>{injectionChoices.length?<div className="grid gap-3">{injectionChoices.map(choice=><label key={choice.key} className="border rounded-lg p-4 flex gap-3 items-start"><input type="checkbox" checked={selectedDecisionKeys.includes(choice.key)} onChange={()=>toggleDecisionInjection(choice.key)} disabled={pending}/><span><span className="block text-sm text-slate-600">{choice.value}</span><strong className="block mt-1 whitespace-pre-wrap">{choice.injection}</strong></span></label>)}</div>:<p className="text-red-700">Сначала сформируйте решения для исходных предположений на предыдущем шаге.</p>}</section>}
 {!personalCloud&&!personalActions&&visibleFormFields.length>0&&<fieldset disabled={!formReady||pending} className="card p-6 space-y-5">
 {personalLogic&&<div className="flex flex-wrap items-center justify-between gap-3"><strong>Связь {activeLogicIndex+1} из {logicLinkKeys.length}</strong>{currentReport?.issues.length?<span className="text-sm text-red-700">Замечание 1 из {currentReport.issues.length}</span>:<span className="text-sm text-slate-600">Одна связь за раз</span>}</div>}
 {personalAssumptions&&<div className="flex flex-wrap items-center justify-between gap-3"><strong>Связь {activeAssumptionIndex+1} из {formFields.length}</strong>{currentReport?.issues.length?<span className="text-sm text-red-700">Замечание 1 из {currentReport.issues.length}</span>:<span className="text-sm text-slate-600">Исходные предположения</span>}</div>}
 {visibleFormFields.map(field=>{
  const node=(Object.keys(nodeFields) as CloudNode[]).find(n=>nodeFields[n]===field.key);
  const link=step==='logic'?profileLinks(profile).find(l=>l.key===field.key||l.key+'Reason'===field.key):undefined;
  const issue=displayedIssues.find(i=>i.field===field.key);
  const prompt=personalDecision&&(field.key==='ensureB'||field.key==='ensureC')?personalDecisionConditionLabel(field.key,selectedDecisionKeys):isCloud&&node&&showHelp?profileQuestions[profile][node]:field.label;
  return <div className="field" key={field.key}>
   <label htmlFor={field.key}>{prompt}{conflictDecision&&field.required&&(fields.choice!=='Отказ от выбора'||['choice','risks'].includes(field.key))&&<span className="ml-2 text-xs text-slate-600">Обязательно</span>}</label>
   {link&&<p className="text-sm text-slate-600 mb-2">{(link.from==='Dp'?'D′':link.from)+': '+(cloud[nodeFields[link.from]]||'…')} · {(link.to==='Dp'?'D′':link.to)+': '+(cloud[nodeFields[link.to]]||'…')}</p>}
   {issue&&!conflictDecision&&<div style={personal?{color:'#b91c1c'}:undefined} className="text-sm text-amber-800 my-3 space-y-2" id={field.key+'-issue'}><p>{issue.question}</p>{negativeBranch&&issue.proposedValue&&fields[field.key]?.trim()&&<aside className="border border-amber-300 bg-amber-50 p-3 text-slate-900"><strong>Предложение помощника</strong><p className="mt-2 whitespace-pre-wrap">{issue.proposedValue}</p><button type="button" className="btn btn-ghost mt-3" onClick={()=>acceptNegativeBranchProposal(issue)}>Принять предложение</button></aside>}<p className="font-semibold mt-2">{negativeBranch&&issue.proposedValue&&fields[field.key]?.trim()?'Примите предложение или отредактируйте ответ своими словами.':field.options?'Выберите ответ в поле ниже.':'Введите уточнённый ответ в большое поле ниже.'}</p></div>}
   {field.options?<select id={field.key} name={field.key} value={fields[field.key]??field.options[0]} onChange={e=>change(field.key,e.target.value)} onFocus={()=>link&&setActive([link.from,link.to])}>{field.options.map(v=><option key={v}>{v}</option>)}</select>:<textarea id={field.key} name={field.key} rows={3} maxLength={4000} value={fields[field.key]||''} aria-invalid={Boolean(issue)} aria-describedby={issue&&!conflictDecision?field.key+'-issue':undefined} onChange={e=>change(field.key,e.target.value)} onFocus={()=>setActive(node?[node]:link?[link.from,link.to]:[])}/>}
  </div>;
 })}
 {personalLogic&&!activeLogicIssue&&<div className="flex flex-wrap items-center gap-3 border-t pt-4">
  <button type="button" className="btn btn-ghost" disabled={pending||activeLogicIndex===0} onClick={()=>setLogicCursor(index=>Math.max(0,index-1))}>← Предыдущая связь</button>
  {activeLogicIndex<logicLinkKeys.length-1?<button type="button" className="btn btn-primary" disabled={pending||!currentLogicComplete} onClick={()=>{setLogicCursor(index=>Math.min(logicLinkKeys.length-1,index+1));setMessage('Ответ записан в форме. Сохраните шаг после заполнения связей.');}}>К следующей связи →</button>:<p className="text-sm text-slate-700">{currentLogicComplete?'Сохраните шаг, чтобы проверить записанные ответы.':'Выберите ответ и запишите пояснение, затем сохраните шаг.'}</p>}
 </div>}
 {personalAssumptions&&!activeAssumptionIssue&&<div className="space-y-3 border-t pt-4">
  {assumptionReviewError&&<aside className="border border-red-300 bg-red-50 p-4 text-red-800" role="alert">{assumptionReviewError}</aside>}
  {currentAssumptionFeedback&&<aside className={currentAssumptionFeedback.status==='accepted'?'border border-green-300 bg-green-50 p-4':'border border-amber-300 bg-amber-50 p-4'} role="status"><strong>{currentAssumptionFeedback.status==='accepted'?'Формулировка принята':currentAssumptionFeedback.status==='question'?'Нужно одно уточнение':currentAssumptionFeedback.status==='split'?'Нужно сохранить отдельные посылки':'Предлагаемая переформулировка'}</strong><p className="mt-1">{currentAssumptionFeedback.message}</p>{currentAssumptionFeedback.status==='revision'&&<><p className="mt-2 whitespace-pre-wrap"><strong>Вариант:</strong> {currentAssumptionFeedback.revision}</p><button type="button" className="btn btn-ghost mt-3" onClick={acceptCurrentAssumptionRevision}>{activeAssumptionIndex<formFields.length-1?'Принять формулировку и перейти →':'Принять формулировку'}</button></>}{currentAssumptionFeedback.status==='split'&&<><ol className="mt-2 list-decimal pl-5 space-y-1">{currentAssumptionFeedback.split.map((item,index)=><li key={index}>{item}</li>)}</ol><button type="button" className="btn btn-ghost mt-3" onClick={acceptCurrentAssumptionSplit}>{activeAssumptionIndex<formFields.length-1?'Разделить, принять и перейти →':'Разделить и принять'}</button></>}</aside>}
  {!currentAssumptionFeedback&&currentAssumptionAccepted&&<p className="text-sm text-green-700" role="status">Формулировка уже проверена и принята.</p>}
  <div className="flex flex-wrap items-center gap-3">
   <button type="button" className="btn btn-ghost" disabled={pending||activeAssumptionIndex===0} onClick={()=>{setAssumptionReviewError('');setAssumptionCursor(index=>Math.max(0,index-1));}}>← Предыдущее предположение</button>
   {currentAssumptionAccepted?(activeAssumptionIndex<formFields.length-1?<button type="button" className="btn btn-primary" disabled={pending} onClick={()=>{setAssumptionReviewError('');setAssumptionCursor(index=>Math.min(formFields.length-1,index+1));}}>Следующее предположение →</button>:<p className="text-sm text-slate-700">Все предположения проверены. Сохраните шаг.</p>):<button type="button" className="btn btn-primary" disabled={pending||!currentAssumptionComplete} onClick={reviewCurrentAssumption}>{assumptionReviewing?'Помощник проверяет…':activeAssumptionIndex<formFields.length-1?'Проверить и перейти →':'Проверить предположение'}</button>}
  </div>
 </div>}
 </fieldset>}
 {personal?<div className="sticky bottom-0 bg-white border-t p-4 space-y-2" style={{zIndex:20}}>
 <div className="flex flex-wrap gap-3 items-center">
 <Link className="btn btn-ghost" href={'/situations/'+id+'/'+(previous||'details')}>← {dilemmaSteps.find(([key])=>key===(previous||'details'))?.[1]||'Назад'}</Link>
 <button type="button" className="btn btn-ghost" disabled={pending} onClick={()=>start(()=>save(true))}>Сохранить черновик</button>
 <button className={personalStepComplete?'btn btn-ghost':'btn btn-primary'} disabled={!formReady||pending||(personalAssumptions&&!allAssumptionsReviewed)}>{pending?(personalAssumptions?(assumptionReviewing?'Помощник проверяет предположение…':'Сохраняю…'):personalTrial?'Сохраняю…':personalAssumptionCheck?'Помощник проверяет инъекции…':'Помощник проверяет…'):personalAssumptionCheck?'Сохранить и проверить':reviewFailed?'Повторить проверку':'Сохранить шаг'}</button>
 {next&&version>0&&!dirty&&!pending&&reviewFailed&&!personalStepComplete&&
  <Link className="btn btn-ghost" href={'/situations/'+id+'/'+next}>Открыть следующий шаг без проверки →</Link>}
 {personalStepComplete?next?<Link className="btn btn-primary ml-auto" href={'/situations/'+id+'/'+next}>{'Далее: '+dilemmaSteps.find(([key])=>key===next)?.[1]+' →'}</Link>:<><Link className="btn btn-ghost ml-auto" href={'/situations/'+id+'/summary'}>Посмотреть итог →</Link><a className="btn btn-primary" href={'/situations/'+id+'/summary/word'} download>Скачать отчёт Word</a></>:<button type="button" className="btn btn-ghost ml-auto" disabled>{next?'Далее: '+dilemmaSteps.find(([key])=>key===next)?.[1]:'Скачать отчёт Word'}</button>}
 </div>
 <p role="status" aria-live="polite" style={{color:personalCloud?(reviewFailed?'#92400e':submitted&&report?.issues.length?'#b91c1c':hasDilemmaSemanticReview(currentReport)&&!currentReport?.issues.length?'#166534':'#334155'):message&&(currentReport?.issues.length||message.includes('не выполнена')||message.includes('не удалось')||message.includes('недоступна')||message.includes('Подтвердите'))?'#b91c1c':'#166534'}}>{pending?(personalCloud?'Проверяю Тучу…':personalAssumptions?(assumptionReviewing?'Помощник проверяет формулировку предположения…':'Сохраняю исходные предположения…'):personalTrial?'Сохраняю состояние решения…':personalAssumptionCheck?'Помощник проверяет, опровергают ли инъекции убеждения…':'Проверка выполняется. Дождитесь результата.'):personalCloud?message:dirty?'Есть несохранённые изменения. '+(message||''):message}</p>
  {!personalCloud&&!personalAssumptionCheck&&!pending&&(dirty||!version||outdated||Boolean(currentReport?.issues.length)||(personalCloud&&!hasDilemmaSemanticReview(currentReport)))&&<p className="text-sm">{currentReport?.issues.length?'Чтобы продолжить, исправьте замечания: '+currentReport.issues.length+'. Затем сохраните шаг повторно.':personalTrial?'Чтобы продолжить, сохраните состояние решения.':personalCloud&&!sequenceComplete?'Заполните элементы Тучи по очереди. После каждого ответа нажмите Enter.':'Чтобы отметить шаг проверенным, завершите проверку помощником.'}</p>}
 </div>:<>{conflictReviewRequired&&<p id="conflict-review-data" className="text-sm">Кнопка «Сохранить и проверить с ИИ» отправляет в OpenAI описание ситуации, ответы текущего и предыдущих шагов и выдержки методики Pack-TOC.</p>}<div className="flex flex-wrap gap-3"><button className="btn btn-primary" aria-describedby={conflictReviewRequired?"conflict-review-data":undefined} disabled={!formReady||pending}>{conflictReviewRequired?(pending?"Помощник проверяет…":"Сохранить и проверить с ИИ"):pending?'Сохранение…':'Сохранить и проверить шаг'}</button>{version>0&&!pending&&!dirty&&!outdated&&(!conflictReviewRequired||currentReport?.mode==='ai')&&currentReport?.issues.length===0&&<Link className="btn btn-ghost" href={'/situations/'+id+'/'+(next||'summary')}>{next?steps[next].title:'Итог ситуации'} →</Link>}</div><p role="status" aria-live="polite">{message}</p></>}

 </form>
 {personal&&<AssistantHelpPanel id={id} step={step} fields={fields} issue={currentReport?.issues[0]}/>}
 {!personalCloud&&!personalAssumptions&&!personalAssumptionCheck&&!personalTrial&&currentReport&&<section className="card p-5 my-5" aria-label="Результат проверки"><h3 className="font-bold">{currentReport.mode==='ai'?(personal?'Проверка помощником':'Содержательная проверка ИИ'):'Локальная проверка'}</h3>{profile==='CONFLICT'&&step==='assumption-check'&&currentReport.assumptionState&&<p className="text-sm mt-2"><strong>Вывод помощника</strong> · {currentReport.assumptionState}</p>}<p className="text-sm my-2">{currentReport.note}</p>{currentReport.issues.length?<>{personalLogic&&<p className="text-sm mb-3">Показано одно замечание из {currentReport.issues.length}. После ответа и повторной проверки приложение перейдёт к следующему.</p>}<ul className="space-y-3">{displayedIssues.map((issue,i)=><li key={i}><button className="text-left underline" onClick={()=>{const node=(Object.keys(nodeFields) as CloudNode[]).find(n=>nodeFields[n]===issue.field);setTimeout(()=>document.getElementById(issue.field)?.focus(),0);}}>{conflictDecision?((!fields[issue.field]?.trim()||fields[issue.field]==='Не выбран'?'Заполните: ':'Уточните: ')+(definition.fields.find(field=>field.key===issue.field)?.label||issue.criterion)):issue.criterion}</button>{(!conflictDecision||fields[issue.field]?.trim())&&<p className="text-sm">Наблюдение: {issue.observation}</p>}<p>{issue.question}</p>{issue.sourceIds?.length&&<p className="text-sm">Основание: {issue.sourceIds.map(id=>tocSources[id]?<a key={id} className="underline mr-2" href={tocSources[id].url} target="_blank" rel="noreferrer">{id}</a>:null)}</p>}</li>)}</ul></>:<p>{currentReport.assumptionState||negativeBranch?'Уточняющих вопросов нет.':'Замечаний этой проверкой не выявлено. Проверьте, отражает ли схема вашу ситуацию.'}</p>}</section>}
 {!personalCloud&&!personalActions&&<>{!personal&&!conflictReviewRequired&&<section className="card p-5 my-5 space-y-3"><h3 className="font-bold">Проверить смысл формулировок</h3><p className="text-sm">ИИ проверяет текущий шаг и задаёт наводящие вопросы. Вы можете изменить ответ или обоснованно отклонить рекомендацию перед повторной проверкой.</p><label className="block text-sm"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> Разрешаю отправить описание ситуации, записи текущего и предыдущих шагов и выдержки методики Pack-TOC в OpenAI после сохранения шага или по кнопке «Проверить с ИИ».</label><button className="btn btn-ghost" disabled={pending||dirty||!version||!consent} onClick={()=>start(async()=>{const result=await reviewWorkflow(id,step,version,consent);if(result.version){setVersion(result.version);setReport(result.report||null);setOutdated(false);setMessage('Результат проверки сохранён.');router.refresh();}else setMessage(result.error||'Не удалось проверить.');})}>Проверить с ИИ</button></section>}
 <details className="card p-5 my-5"><summary>История версий этого шага ({history.length})</summary>{history.map(h=><article key={h.number} className="border-t mt-3 pt-3"><strong>Версия ситуации {h.number}</strong><p className="text-sm">{h.createdAt} · {h.comment}</p><dl>{Object.entries(h.fields).filter(([k,v])=>!k.startsWith('__')&&v).map(([k,v])=><div key={k}><dt className="font-semibold text-sm">{definition.fields.find(f=>f.key===k)?.label||k}</dt><dd className="whitespace-pre-wrap text-sm">{v}</dd></div>)}</dl></article>)}</details>
 </>}
 </>;
}
