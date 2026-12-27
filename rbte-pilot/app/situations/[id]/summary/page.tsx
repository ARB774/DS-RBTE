import { db } from '@/lib/db';
import { stepDrafts } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { definitionFor } from '@/lib/steps';
import { dilemmaStepStatus,dilemmaResume } from '@/lib/dilemma-navigation';
import { workflowBasisFresh,contextOf } from '@/lib/workflow-store';
import { actionRows } from '@/lib/dilemma-actions';
import { LocalReviewPanel } from '@/app/components/local-review';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getSituationAction } from '@/app/actions/situations';
import { ReviewControl } from '@/app/components/review-control';
import { dilemmaSteps } from '@/lib/dilemma-route';
import { steps,stepOrder } from '@/lib/steps';
import { z } from 'zod';
import { saveAgentReport } from '@/app/actions/agent-report';
import { agentReportMaxLength, readAgentReport } from '@/lib/agent-report';
import { immunityDefinition } from '@/lib/immunity-route';
export default async function Summary({params}:{params:Promise<{id:string}>}){
 const {id}=await params;if(!z.string().uuid().safeParse(id).success)notFound();
 const situation=await getSituationAction(id);if(!situation)notFound();
 const drafts=await db.select().from(stepDrafts).where(eq(stepDrafts.situationId,id));
 const archivedResult=drafts.find(draft=>draft.step==='result');
 const progress=drafts.map(d=>({...d,fresh:workflowBasisFresh(d,d.step,situation.profile,contextOf(situation),drafts)}));
 const resume=dilemmaResume(progress);
 const agentReportsEnabled=situation.profile==='CONFLICT'||situation.profile==='DILEMMA';
 const report=agentReportsEnabled?await readAgentReport(situation.id):null;
 return <div className="container-x py-10 max-w-4xl"><Link href="/dashboard">← Мои ситуации</Link>
  <h1 className="text-2xl font-bold my-4">{situation.title}</h1>
  <div className="my-4 flex flex-wrap gap-3"><a className="btn btn-primary" href={'/situations/'+id+'/summary/word'} download>Скачать отчёт Word</a><a className="btn btn-primary" href={'/situations/'+id+'/summary/dialogue'} download>Скачать протокол диалога</a></div>
  {agentReportsEnabled&&<section aria-labelledby="agent-report-title" className="card p-4 my-4">
   <h2 id="agent-report-title" className="font-bold">Отчёт агента</h2>
   {report!==null&&<a className="btn btn-primary" href={'/situations/'+id+'/summary/agent-report'} download>Скачать отчёт агента WORD</a>}
   <details className="mt-2">
    <summary>{report===null?'Добавить отчёт агента':'Обновить отчёт агента'}</summary>
    <form action={saveAgentReport.bind(null,id)} className="grid gap-2 mt-2">
     <label htmlFor="agent-report">Замечания, пожелания и результаты проверки</label>
     <p id="agent-report-format" className="text-sm">Начинайте заголовок с #, пункт списка с дефиса или номера.</p>
     <textarea aria-describedby="agent-report-format" id="agent-report" name="report" className="input" rows={8} required maxLength={agentReportMaxLength} defaultValue={report?.trimEnd()}/>
     <button className="btn btn-primary justify-self-start" type="submit">Сохранить отчёт агента</button>
    </form>
   </details>
  </section>}
  {situation.profile==='DILEMMA'&&<h2 className="text-xl font-bold mb-4">Результат разбора</h2>}
  <nav className="flex flex-wrap gap-3">{situation.profile==='DILEMMA'?dilemmaSteps.map(([key,label],i)=><Link key={key} href={'/situations/'+id+'/'+key}>{i+1} · {label}</Link>):situation.profile==='IMMUNITY'?<><Link href={'/situations/'+id+'/details'}>Описание ситуации</Link><Link href={'/situations/'+id+'/immunity'}>Работа с иммунитетом к изменениям</Link></>:<><Link href={'/situations/'+id+'/details'}>1 · Описание ситуации</Link>{stepOrder.filter(key=>key!=='actions').map(key=><Link key={key} href={'/situations/'+id+'/'+key}>{steps[key].title}</Link>)}</>}</nav>
  {situation.profile==='DILEMMA'?<>
  <p className="my-4">{resume==='summary'?'Все шаги заполнены и проверены.':'Разбор можно продолжить. Сохранённые записи приведены ниже.'}</p>
  {resume!=='summary'&&<Link className="btn btn-primary" href={'/situations/'+id+'/'+resume}>Продолжить разбор →</Link>}
  {dilemmaSteps.slice(1).map(([key,label],i)=>{const d=progress.find(d=>d.step===key);return <details key={key} className="card p-4 my-3"><summary>{i+2} · {label} — {!d?'не заполнено':dilemmaStepStatus(key,d.fields,d.fresh)}</summary><Link className="underline block my-3" href={'/situations/'+id+'/'+key}>Открыть шаг</Link>{definitionFor(key,'DILEMMA')?.fields.map(f=><div className="my-3" key={f.key}><strong>{f.label}</strong><p className="whitespace-pre-wrap">{f.key==='actionRows'?actionRows(d?.fields.actionRows||'').filter(r=>r.text.trim()).map(r=>r.text+' — '+(r.kind==='forced'?'вынужденное':r.kind==='preferred'?'предпочитаемое':'тип не выбран')+(r.selected?' · главное':'')).join('\n'):d?.fields[f.key]||'Не заполнено'}</p></div>)}</details>;})}
  </>:situation.profile==='IMMUNITY'?<ImmunitySummary id={id} fields={drafts.find(d=>d.step==='immunity')?.fields}/>:<><LocalReviewPanel id={id}/><ReviewControl id={id}/></>}
  {archivedResult&&<details className="card p-4 my-3"><summary>Архив результата и пересмотра</summary>{definitionFor('result',situation.profile)?.fields.filter(field=>archivedResult.fields[field.key]?.trim()).map(field=><div key={field.key} className="my-3"><strong>{field.label}</strong><p className="whitespace-pre-wrap">{archivedResult.fields[field.key]}</p></div>)}</details>}
 </div>;
}

function ImmunitySummary({id,fields}:{id:string;fields?:Record<string,string>}){
 return <section className="mt-6">
  <div className="flex items-center justify-between gap-3 flex-wrap"><h2 className="text-xl font-bold">Карта и план проверки</h2><Link className="btn btn-primary" href={`/situations/${id}/immunity`}>{fields?'Продолжить работу':'Начать работу'} →</Link></div>
  {!fields?<p className="mt-4 text-[#6b7280]">Работа с ситуацией ещё не начата.</p>:<div className="grid md:grid-cols-2 gap-4 mt-4">{immunityDefinition.fields.filter(field=>fields[field.key]?.trim()).map(field=><div key={field.key} className="card p-4"><strong>{field.label}</strong><p className="whitespace-pre-wrap mt-2">{fields[field.key]}</p></div>)}</div>}
 </section>;
}
