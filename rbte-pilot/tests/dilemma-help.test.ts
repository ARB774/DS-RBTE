import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { answerDilemmaAssistantHelp,reviewDilemmaAssumptionFormulation } from '../lib/dilemma-assistant-help';

const methodSource={
 id:'DS-RBTE.DILEMMA.ASSISTANT-SPEC',repo:'ARB774/DS-RBTE',commit:'a'.repeat(40),path:'WP-45/spec.md',sha256:'b'.repeat(64),range:'full',
 text:'Справочный диалог отвечает на вопрос и не изменяет состояние шага.',url:'https://example.test/spec',stages:['DILEMMA.logic'],
 origin:'verified-cache' as const,fetchedAt:'2026-11-22',excerptSha256:'b'.repeat(64),
};
const beliefSource={...methodSource,id:'TOC.M.004',repo:'Victor57618/Pack-TOC',path:'thinking-processes/methods/TOC.M.004.md',text:'Проверь, что исходное предположение является утверждением о реальности и замыкает связь X + P → Y.'};
const input={step:'logic',stepTitle:'4 · Проверка связей',question:'Напомни правила этого шага',history:[{role:'user' as const,content:'Ранее я уже объяснил связь',step:'cloud'}],situation:{signal:'Выбор способа работы',task:'',desiredChange:''},currentFields:{ab:'Да',abReason:'Потому что…'},workflowSteps:[{step:'assumptions',stepTitle:'5 · Предположения',fields:{ab:'Каждый новый конкурент забирает часть продаж'}}]};

test('separate assistant window answers from MCP evidence without checking or changing the step',async()=>{
 let body:any;
 const prepared={bundleId:'11111111-1111-4111-8111-111111111111',manifestHash:'hash',projectRevisionId:'revision',activeMode:'assistant' as const,modePolicyVersion:'assistant:test',documentationReleaseId:'test',purpose:'Справочный диалог',stageGoal:'Проверка связей',projectCard:{} as any,currentRequest:input.question,proposedInput:{},dialogue:[],dialogueRecovery:null,knowledgeSources:[],allowedOperations:[]};
 const result=await answerDilemmaAssistantHelp(input,{key:'fake',model:'fake',dilemmaModel:'gpt-5.6'},(async(_url,init)=>{
  body=JSON.parse(String(init?.body));
  return new Response(JSON.stringify({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({answer:'Объясните каждую связь конструкцией «для того чтобы — необходимо — потому что».',sourceIds:[methodSource.id]})}]}]}));
 }) as typeof fetch,async()=>[methodSource as any],async()=>prepared);
 assert.match(body.instructions,/свободное задание/);
 assert.match(body.instructions,/не является формальной проверкой/);
 assert.doesNotMatch(body.instructions,/проверен успешно|измени поле/);
 assert.deepEqual(body.reasoning,{effort:'none'});
 const sent=JSON.parse(body.input);
 assert.equal(sent.question,input.question);
 assert.equal(sent.currentFields.abReason,'Потому что…');
 assert.equal(sent.workflowSteps[0].fields.ab,'Каждый новый конкурент забирает часть продаж');
 assert.equal(sent.history[0].content,'Ранее я уже объяснил связь');
 assert.equal(sent.contextBundle.bundleId,prepared.bundleId);
 assert.match(body.instructions,/История диалога восстанавливается сервером/);
 assert.equal(sent.methodEvidence[0].id,methodSource.id);
 assert.deepEqual(result.sourceIds,[methodSource.id]);
 assert.equal(result.contextBundleId,prepared.bundleId);
});

test('assistant can review every saved belief without changing workflow state',async()=>{
 let body:any;
 const reviewInput={...input,question:'Проверь все сформулированные убеждения'};
 const result=await answerDilemmaAssistantHelp(reviewInput,{key:'fake',model:'fake',dilemmaModel:'gpt-5.6'},(async(_url,init)=>{
  body=JSON.parse(String(init?.body));
  return new Response(JSON.stringify({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({answer:'A–B: формулировка пригодна.',sourceIds:[beliefSource.id]})}]}]}));
 }) as typeof fetch,async()=>[methodSource as any,beliefSource as any]);
 assert.match(body.instructions,/каждую непустую формулировку/);
 assert.match(body.instructions,/TOC\.M\.004/);
 assert.match(result.answer,/формулировка пригодна/);
 assert.deepEqual(result.sourceIds,[beliefSource.id]);
});

test('assumption navigation performs a formal TOC.M.004 formulation review',async()=>{
 let body:any;
 const result=await reviewDilemmaAssumptionFormulation({
  key:'ac',label:'A–C · Исходное предположение',value:'Продавать можно только готовый продукт',
  situation:input.situation,currentFields:{ac:'Продавать можно только готовый продукт'},workflowSteps:input.workflowSteps,
 },{key:'fake',model:'fake',dilemmaModel:'gpt-5.6'},(async(_url,init)=>{
  body=JSON.parse(String(init?.body));
  return new Response(JSON.stringify({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({status:'question',message:'Что именно вы считаете готовым продуктом?',revision:null,split:[],sourceIds:[beliefSource.id]})}]}]}));
 }) as typeof fetch,async()=>[methodSource as any,beliefSource as any]);
 assert.match(body.instructions,/только одну формулировку/);
 assert.match(body.instructions,/Не проверяй истинность/);
 assert.match(body.instructions,/TOC\.M\.004 обязателен/);
 assert.equal(result.status,'question');
 assert.equal(result.message,'Что именно вы считаете готовым продуктом?');
 assert.deepEqual(result.sourceIds,[beliefSource.id]);
});

test('compound assumption is split into separate atomic statements instead of being merged',async()=>{
 let body:any;
 const result=await reviewDilemmaAssumptionFormulation({
  key:'cd',label:'C–D′ · Исходное предположение',value:'ИИ позволяет ускорить разработку; ИИ позволяет ускорить тестирование',
  situation:input.situation,currentFields:{cd:'ИИ позволяет ускорить разработку; ИИ позволяет ускорить тестирование'},workflowSteps:input.workflowSteps,
 },{key:'fake',model:'fake',dilemmaModel:'gpt-5.6'},(async(_url,init)=>{
  body=JSON.parse(String(init?.body));
  return new Response(JSON.stringify({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({status:'split',message:'Здесь две независимо проверяемые посылки.',revision:null,split:['ИИ позволяет ускорить разработку','ИИ позволяет ускорить тестирование'],sourceIds:[beliefSource.id]})}]}]}));
 }) as typeof fetch,async()=>[methodSource as any,beliefSource as any]);
 assert.match(body.instructions,/Атомарность относится к каждой отдельной посылке/);
 assert.match(body.instructions,/не объединяй и не обобщай/);
 assert.equal(result.status,'split');
 assert.deepEqual(result.split,['ИИ позволяет ускорить разработку','ИИ позволяет ускорить тестирование']);
});

test('assumption formulation review refuses to run without TOC.M.004 evidence',async()=>{
 await assert.rejects(()=>reviewDilemmaAssumptionFormulation({
  key:'ac',label:'A–C · Исходное предположение',value:'Продавать можно только готовый продукт',
  situation:input.situation,currentFields:{ac:'Продавать можно только готовый продукт'},workflowSteps:input.workflowSteps,
 },{key:'fake',model:'fake'},(async()=>{throw new Error('transport must not run');}) as typeof fetch,async()=>[methodSource as any]),/TOC\.M\.004 unavailable/);
});

test('assumption formulation review distinguishes exhausted OpenAI credit',async()=>{
 await assert.rejects(()=>reviewDilemmaAssumptionFormulation({
  key:'ac',label:'A–C · Исходное предположение',value:'Продавать можно только готовый продукт',
  situation:input.situation,currentFields:{ac:'Продавать можно только готовый продукт'},workflowSteps:input.workflowSteps,
 },{key:'fake',model:'fake'},(async()=>new Response(JSON.stringify({error:{code:'credit_balance_exhausted'}}),{status:429,headers:{'Content-Type':'application/json'}})) as typeof fetch,async()=>[beliefSource as any]),/OPENAI_CREDIT_BALANCE_EXHAUSTED/);
});

test('assistant window rejects a source that was not read through MCP',async()=>{
 await assert.rejects(()=>answerDilemmaAssistantHelp(input,{key:'fake',model:'fake'},(async()=>new Response(JSON.stringify({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({answer:'Ответ',sourceIds:['INVENTED']})}]}]}))) as typeof fetch,async()=>[methodSource as any]));
});

test('assistant window is an independent interface channel',async()=>{
 const [panel,form,details,action,spec]=await Promise.all([
  readFile(new URL('../app/components/assistant-help-panel.tsx',import.meta.url),'utf8'),
  readFile(new URL('../app/components/workflow-form.tsx',import.meta.url),'utf8'),
  readFile(new URL('../app/components/details-form.tsx',import.meta.url),'utf8'),
  readFile(new URL('../app/actions/dilemma-help.ts',import.meta.url),'utf8'),
  readFile(new URL('../../WP-45/ТЗ помощника по построению личной дилеммы.md',import.meta.url),'utf8'),
 ]);
 assert.match(form,/personal&&<AssistantHelpPanel/);
 assert.match(details,/initial\.profile==='DILEMMA'&&<AssistantHelpPanel/);
 assert.match(panel,/Проверить все сформулированные убеждения/);
 assert.match(panel,/Напомнить правила этого шага/);
 assert.match(panel,/не меняет поля и статус шага без вашего решения/);
 assert.doesNotMatch(panel,/reviewWorkflow|saveDraft/);
 assert.doesNotMatch(action,/stepDrafts|persistDraft|recordWorkflowRevision|reviewLimits/);
 assert.match(action,/const \{situation,drafts\}=await ownedWorkflow/);
 assert.match(action,/workflowSteps=drafts/);
 assert.match(action,/readWorkflowDialogue/);
 assert.match(action,/loadDilemmaAssistantHistory/);
 assert.match(panel,/Восстанавливаю историю этой ситуации/);
 assert.match(action,/на подключённом аккаунте OpenAI API закончились средства/);
 assert.match(spec,/### 6\.9\. Справочный диалог с помощником/);
 assert.match(spec,/каждую непустую формулировку по `TOC\.M\.004`/);
 assert.match(spec,/не запускает и не завершает проверку шага/);
 assert.match(spec,/### Сценарий 11\. Диалог с помощником не меняет рабочий шаг/);
});
