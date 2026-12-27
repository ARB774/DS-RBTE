import { asc,eq } from 'drizzle-orm';
import { z } from 'zod';
import { revisions } from '@/db/schema';
import { db } from '@/lib/db';
import { requireUser } from '@/lib/session';
import { ownedWorkflow } from '@/lib/workflow-store';
import { buildDialogueProtocol } from '@/lib/dialogue-protocol';
import { wordReportContentDisposition } from '@/lib/word-report';

export const dynamic='force-dynamic';

export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
 const {id}=await params;
 if(!z.string().uuid().safeParse(id).success)return new Response('Ситуация недоступна',{status:404});
 const me=await requireUser();
 try{
  const {situation}=await ownedWorkflow(db,me.id,id);
  const history=await db.select({number:revisions.number,snapshot:revisions.snapshot,createdAt:revisions.createdAt,comment:revisions.comment}).from(revisions).where(eq(revisions.situationId,id)).orderBy(asc(revisions.number));
  const buffer=await buildDialogueProtocol(situation,history);
  return new Response(new Uint8Array(buffer),{headers:{
   'Content-Type':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
   'Content-Disposition':wordReportContentDisposition('Протокол диалога.docx'),
   'Cache-Control':'private, no-store',
  }});
 }catch(error){
  if(error instanceof Error&&error.message==='Ситуация недоступна')return new Response(error.message,{status:404});
  console.error('dialogue-export-failed');
  return new Response('Не удалось сформировать протокол диалога',{status:500});
 }
}
