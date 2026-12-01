import { TOC_VERSION,tocSourceIds } from './pack-toc';
import { createHash } from 'node:crypto';
import { and,eq,desc } from 'drizzle-orm';
import { situations,stepDrafts,revisions } from '@/db/schema';
import { basisData } from './workflow-check';
import { stepOrder } from './steps';

type BasisDraft={step:string;fields:Record<string,string>;updatedAt?:Date|string|null};
const contentBasisPrefix='content-v1:';
export function contextOf(situation:Record<string,unknown>){return JSON.stringify(Object.fromEntries(['signal','task','desiredChange','authority','sensitivity','supportLevel','experience'].map(k=>[k,situation[k]??''])));}
export const hashBasis=(step:string,profile:string,signal:string,drafts:BasisDraft[])=>contentBasisPrefix+createHash('sha256').update(basisData(step,profile,signal,drafts)).digest('hex');
export function workflowBasisFresh(draft:BasisDraft|undefined,step:string,profile:string,signal:string,drafts:BasisDraft[]){
 if(!draft)return false;
 const stored=draft.fields.__basis||'';
 if(stored===hashBasis(step,profile,signal,drafts))return true;
 // Старые контрольные суммы включали редакцию Pack-TOC. Для них проверяем
 // только то, не менялись ли после сохранения ответы на предыдущих шагах.
 if(!/^[0-9a-f]{64}$/.test(stored))return false;
 const savedAt=new Date(draft.updatedAt||0).getTime();
 if(!Number.isFinite(savedAt)||savedAt<=0)return false;
 const index=stepOrder.indexOf(step);
 const relevant=step==='immunity'
  ? drafts.filter(item=>item.step==='immunity')
  : drafts.filter(item=>stepOrder.indexOf(item.step)>=0&&stepOrder.indexOf(item.step)<=index);
 return relevant.every(item=>item.step===step||new Date(item.updatedAt||0).getTime()<=savedAt);
}
export async function ownedWorkflow(database:any,userId:string,id:string){
 const [situation]=await database.select().from(situations).where(and(eq(situations.id,id),eq(situations.creatorId,userId))).limit(1);
 if(!situation||situation.locked)throw new Error('Ситуация недоступна');
 const drafts=await database.select().from(stepDrafts).where(eq(stepDrafts.situationId,id));
 return {situation,drafts};
}
// Serialize revision numbering on the situation row in the caller's transaction.
export async function recordWorkflowRevision(tx:any,owner:any,step:string,fields:Record<string,string>,comment:string){
 const [last]=await tx.select().from(revisions).where(eq(revisions.situationId,owner.id)).orderBy(desc(revisions.number)).limit(1);
 const kinds:Record<string,string>={cloud:'STEP_43',decision:'STEP_44',trial:'STEP_45',result:'STEP_46'};
 const [revision]=await tx.insert(revisions).values({situationId:owner.id,number:(last?.number||0)+1,parentId:last?.id||null,kind:kinds[step]||'STEP_43',snapshot:{pilotVersion:2,step,profile:owner.profile,fields,methodVersion:TOC_VERSION,sourceIds:tocSourceIds(owner.profile,step)},createdBy:owner.creatorId,comment}).returning();
 await tx.update(situations).set({currentRevisionId:revision.id,updatedAt:new Date()}).where(eq(situations.id,owner.id));
}
