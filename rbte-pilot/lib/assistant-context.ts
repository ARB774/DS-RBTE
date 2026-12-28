export type AssistantDialogueContext={
 step:string;
 role:'learner'|'assistant';
 text:string;
};
import { selectDialogueByBudget } from './context-bundle';

type PreviousIssue={field:string;criterion:string;observation:string;question:string;proposedValue?:string};

function stringMap(value:unknown){
 try{
  const parsed=typeof value==='string'?JSON.parse(value):value;
  if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')return {} as Record<string,string>;
  return Object.fromEntries(Object.entries(parsed).filter((entry):entry is [string,string]=>typeof entry[1]==='string'&&Boolean(entry[1].trim())).slice(0,40));
 }catch{return {} as Record<string,string>;}
}

function previousReview(value:unknown){
 try{
  const parsed=typeof value==='string'?JSON.parse(value):value;
  if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')return undefined;
  const report=parsed as Record<string,unknown>;
  const issues=Array.isArray(report.issues)?report.issues.flatMap(item=>{
   if(!item||Array.isArray(item)||typeof item!=='object')return [];
   const issue=item as Record<string,unknown>;
   if(!['field','criterion','observation','question'].every(key=>typeof issue[key]==='string'))return [];
   return [{field:issue.field,criterion:issue.criterion,observation:issue.observation,question:issue.question,...(typeof issue.proposedValue==='string'&&issue.proposedValue.trim()?{proposedValue:issue.proposedValue}:{})} as PreviousIssue];
  }).slice(0,20):[];
  const note=typeof report.note==='string'?report.note:'';
  if(!note&&!issues.length)return undefined;
  return {note,issues};
 }catch{return undefined;}
}

export function assistantInteractionContext(step:string,fields:Record<string,string>,dialogue:AssistantDialogueContext[]=[]){
 const acceptedProposals=stringMap(fields.__acceptedAssistantProposals);
 const acceptedFormulations=stringMap(fields.__assumptionReviews);
 const review=previousReview(fields.__check);
 const recentDialogue=selectDialogueByBudget(
  dialogue.filter(item=>item.role==='learner'||item.role==='assistant').map(item=>({...item,text:item.text.slice(0,5000)})),
  step,
  24000,
 ).messages;
 return {
  step,
  ...(review?{previousReview:review,currentQuestion:review.issues[0]?.question||null}:{}),
  decisions:{acceptedProposals,acceptedFormulations},
  recentDialogue,
 };
}
