'use client';
import Link from 'next/link';
import { useEffect,useState,useTransition } from 'react';
import { creationFieldKeysForProfile,creationLabels } from '@/lib/review-types';
import { profileLabels } from '@/lib/profiles';
import { reviewWorkflow } from '@/app/actions/workflow';
import type { WorkflowCheck } from '@/lib/workflow-check';
import { saveDetails } from '@/app/actions/details';
import { ReviewControl } from './review-control';
import { AssistantHelpPanel } from './assistant-help-panel';
const options:Record<string,Record<string,string>>={profile:profileLabels,sensitivity:{LOW:'Низкий',STANDARD:'Стандарт',HIGH:'Высокий',CRITICAL:'Критичный'},supportLevel:{NONE:'Без поддержки',LOW:'Низкий',MEDIUM:'Средний',HIGH:'Высокий'}};
export function DetailsForm({id,initial,initialVersion}:{id:string;initial:Record<string,string>;initialVersion:string}){
 const [version,setVersion]=useState(initialVersion),[dirty,setDirty]=useState(false),[message,setMessage]=useState(''),[pending,start]=useTransition(),[fields,setFields]=useState(initial);
 const [ready,setReady]=useState(false),[consent,setConsent]=useState(false),[report,setReport]=useState<WorkflowCheck|null>(null);
 useEffect(()=>setReady(true),[]);
 const firefighting=fields.profile==='LT_CLOUD';
 const visibleKeys=creationFieldKeysForProfile(initial.profile),hiddenKeys=Object.keys(creationLabels).filter(key=>!visibleKeys.includes(key));
 function change(key:string,value:string){setFields(current=>({...current,[key]:value}));setDirty(true);setReport(null);}
 return <><form method="post" onSubmit={e=>{
  e.preventDefault();if(!ready)return;const fields=Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>;
  start(async()=>{try{const r=await saveDetails(id,version,fields);if(r.version){setVersion(r.version);setDirty(false);setMessage('Сохранено');}else setMessage(r.error??'Ошибка сохранения');}catch{setMessage('Связь прервалась. Скопируйте текст перед обновлением.');}});
 }} className="card p-6 space-y-5"><fieldset disabled={!ready||pending} className="space-y-5">
 {visibleKeys.map(key=>{const label=creationLabels[key];return <div className="field" key={key}><label htmlFor={key}>{label}</label>{key==='profile'&&initial.profile==='IMMUNITY'?<><input type="hidden" name={key} value={fields[key]||''}/><p id={key} className="rounded-lg border border-[#d1d5db] bg-[#f9fafb] px-3 py-2">{profileLabels[fields[key] as keyof typeof profileLabels]||fields[key]}</p></>:options[key]?<select name={key} id={key} value={fields[key]||''} onChange={event=>change(key,event.target.value)}>{Object.entries(options[key]).map(([value,text])=><option key={value} value={value}>{text}</option>)}</select>:<textarea rows={3} id={key} name={key} value={fields[key]||''} onChange={event=>change(key,event.target.value)} maxLength={key==='title'?160:key==='aiAttemptBaseline'?4000:2000}/>}</div>;})}
 {hiddenKeys.map(key=><input key={key} type="hidden" name={key} value={fields[key]||''}/>)}
  </fieldset>
 {firefighting&&!fields.task?.trim()&&<p>Уточните <a className="underline" href="#task">значимую рабочую задачу</a>: какой результат вы хотите получить в этой ситуации?</p>}
 <button disabled={!ready||pending} className="btn btn-primary">{pending?'Сохранение…':'Сохранить шаг'}</button><p role="status">{message}</p>{!dirty&&<Link className="btn btn-ghost" href={'/situations/'+id+(initial.profile==='DILEMMA'?'/actions':initial.profile==='IMMUNITY'?'/immunity':'/cloud')}>{initial.profile==='DILEMMA'?'Действия':initial.profile==='IMMUNITY'?'Работа с иммунитетом к изменениям':'2 · Построение грозовой тучи'} →</Link>}</form>
 {firefighting&&<section className="card p-6 my-5 space-y-3" aria-label="Содержательная проверка описания">
  <h2 className="font-bold">Проверить описание с OpenAI</h2>
  <label className="block"><input type="checkbox" checked={consent} onChange={event=>setConsent(event.target.checked)}/> Разрешаю отправить сохранённое описание этого шага и выдержки методики Pack-TOC в OpenAI.</label>
  <button type="button" className="btn btn-ghost" disabled={!ready||pending||dirty||!consent} onClick={()=>start(async()=>{
   setReport(null);
   setMessage('Проверяем описание…');
   try {
    const result=await reviewWorkflow(id,'details',version,consent);
    setReport(result.report??null);
    setMessage(result.report?'Содержательная проверка выполнена.':result.error??'Не удалось проверить описание.');
   }catch{setMessage('Связь с сервисом прервалась. Повторите проверку.');}
  })}>Проверить с ИИ</button>
  {report&&<><p>{report.note}</p><ul className="space-y-2">{report.issues.map(issue=><li key={issue.field+issue.question}>
   <a className="underline" href={'#'+issue.field}>{creationLabels[issue.field]}</a>
   <p>{issue.observation}</p><p>{issue.question}</p>
  </li>)}</ul></>}
 </section>}
 {initial.profile==='DILEMMA'&&<AssistantHelpPanel id={id} step="details" fields={fields}/>}
 {initial.profile!=='DILEMMA'&&initial.profile!=='IMMUNITY'&&<ReviewControl key={version} id={id} compact disabled={dirty||pending}/>}</>;
}
