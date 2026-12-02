import test from 'node:test';
import assert from 'node:assert/strict';
import { dilemmaResume,dilemmaReady,dilemmaStepStatus,dilemmaSteps,firstIncompleteLogicLink } from '../lib/dilemma-navigation';
import { definitionFor,logicLinkKeys,seedDilemmaAssumptions } from '../lib/steps';
import { checkStep } from '../lib/workflow-check';
const fields={actionRows:JSON.stringify([{text:'Сообщить руководителю',kind:'forced',selected:true},{text:'Не сообщать руководителю',kind:'preferred',selected:true}])};
const saved={...fields,__check:JSON.stringify(checkStep('actions','DILEMMA',fields))};
test('resume requires checked, fresh steps and never treats a draft as completion',()=>{
 assert.equal(dilemmaResume([]),'actions');
 assert.equal(dilemmaResume([{step:'actions',fields:saved}]),'actions');
 assert.equal(dilemmaStepStatus('actions',saved,true),'проверка не завершена');
 const reviewed={...fields,__check:JSON.stringify({...checkStep('actions','DILEMMA',fields),mode:'ai'})};
 assert.equal(dilemmaResume([{step:'actions',fields:reviewed}]),'cloud');
 assert.equal(dilemmaStepStatus('actions',reviewed,true),'проверено помощником');
 assert.equal(dilemmaResume([{step:'actions',fields:saved,fresh:false}]),'actions');
 assert.equal(dilemmaResume([{step:'actions',fields:{...saved,__draft:'true'}}]),'actions');
 assert.equal(dilemmaReady('cloud',{goal:'Цель',__check:JSON.stringify({mode:'local',issues:[]})}),false);
});
test('personal step numbering leaves other profile titles intact',()=>{
 assert.equal(definitionFor('cloud','DILEMMA')?.title,'3 · Туча');
 assert.equal(definitionFor('logic','DILEMMA')?.title,'4 · Проверка связей');
 assert.equal(definitionFor('practice','DILEMMA'),undefined);
 assert.equal(dilemmaSteps.some(([key])=>String(key)==='practice'),false);
 assert.equal(definitionFor('feedback','DILEMMA'),undefined);
 assert.equal(definitionFor('assumption-check','DILEMMA')?.title,'6 · Решения для предположений');
 assert.equal(definitionFor('decision','DILEMMA')?.title,'7 · Выбор решения');
 assert.equal(definitionFor('cloud','CONFLICT')?.title,'2 · Построение грозовой тучи');
 assert.equal(definitionFor('actions','IMMUNITY'),undefined);
});
test('logic reason fields ask for the assumption that holds each cloud link',()=>{
 const fields=definitionFor('logic','DILEMMA')!.fields;
 const reasons=fields.filter(field=>field.key.endsWith('Reason'));
 assert.equal(reasons.length,7);
 assert.equal(reasons.find(field=>field.key==='abReason')?.label,'Исходное предположение: для того чтобы A, необходимо B, потому что…');
 assert.equal(reasons.find(field=>field.key==='conflictReason')?.label,'Исходное предположение: D и D′ несовместимы, потому что…');
 assert.ok(reasons.every(field=>field.label.startsWith('Исходное предположение:')&&field.label.endsWith('потому что…')));
});
test('logic screen has a stable seven-link sequence for one-link-at-a-time navigation',()=>{
 assert.deepEqual(logicLinkKeys,['ab','bd','ac','cd','conflict','dc','db']);
 const keys=definitionFor('logic','DILEMMA')!.fields.map(field=>field.key);
 for(const key of logicLinkKeys)assert.deepEqual(keys.filter(field=>field===key||field===key+'Reason'),[key,key+'Reason']);
});
test('completed logic links do not reopen the last saved yes answer',()=>{
 const completed=Object.fromEntries(logicLinkKeys.flatMap(key=>[[key,'Да'],[key+'Reason','Принятое исходное предположение']]));
 assert.equal(firstIncompleteLogicLink(completed,logicLinkKeys),undefined);
 const uncertain={...completed,bd:'Нужно уточнить',dc:'Не знаю'};
 assert.equal(firstIncompleteLogicLink(uncertain,logicLinkKeys),undefined);
 assert.equal(checkStep('logic','DILEMMA',uncertain).issues.length,0);
 assert.equal(firstIncompleteLogicLink({...completed,cdReason:''},logicLinkKeys),'cd');
});
test('assumptions reuse all seven accepted logic reasons without asking for sources again',()=>{
 const logic=Object.fromEntries(logicLinkKeys.map(key=>[key+'Reason','Исходное предположение '+key]));
 const definition=definitionFor('assumptions','DILEMMA')!;
 assert.deepEqual(definition.fields.map(field=>field.key),logicLinkKeys);
 assert.ok(definition.fields.every(field=>field.label.includes('Исходное предположение')));
 const seeded=seedDilemmaAssumptions({},logic);
 for(const key of logicLinkKeys)assert.equal(seeded[key],logic[key+'Reason']);
 assert.equal(seedDilemmaAssumptions({ab:'Уточнённая формулировка'},logic).ab,'Уточнённая формулировка');
});
test('personal injection step contains only interface state, not a hardcoded method questionnaire',()=>{
 const fields=definitionFor('assumption-check','DILEMMA')!.fields;
 assert.deepEqual(fields.map(field=>field.key),['injections','assumptionKeys','routeVersion']);
 assert.ok(fields.every(field=>field.required===false));
 assert.ok(fields.every(field=>!/факты|исключения|условия|неизвестно/iu.test(field.label)));
});
test('personal decision compares accepted injections instead of asking for new variants',()=>{
 const fields=definitionFor('decision','DILEMMA')!.fields;
 assert.deepEqual(fields.map(field=>field.key),['selected','finalInjection','conditionB','ensureB','conditionC','ensureC']);
 assert.ok(fields.every(field=>!field.label.toLocaleLowerCase('ru').includes('почему выбрано')));
});
test('personal dilemma interface definitions contain structural labels rather than method questions',()=>{
 for(const [step] of dilemmaSteps){
  if(step==='details')continue;
  const fields=definitionFor(step,'DILEMMA')?.fields||[];
  assert.ok(fields.every(field=>!field.label.includes('?')),`${step} contains a question label`);
  assert.ok(fields.every(field=>!/^(что|как|почему|какие|какой|какое|кто|где|когда|есть ли|в какой|по каким)\b/iu.test(field.label)),`${step} contains an interrogative label`);
 }
});
test('personal action check asks only what is needed for the current state',()=>{
 const trial=definitionFor('trial','DILEMMA')!;
 assert.deepEqual(trial.fields.map(field=>field.key),['stage','situationAction','expectation','riskLevel','riskBoundary','conditionChange']);
 assert.ok(trial.fields.every(field=>!field.label.toLocaleLowerCase('ru').includes('проб')));
 assert.equal(checkStep('trial','DILEMMA',{stage:'Действие уже выполнено'}).issues.length,0);
 assert.equal(checkStep('trial','DILEMMA',{stage:'Готовлю ближайшее выполнение',situationAction:'Покажу команде новый порядок на совещании',expectation:'Сравню число возражений и согласованных действий',riskLevel:'Существенного риска не вижу'}).issues.length,0);
 assert.equal(checkStep('trial','DILEMMA',{stage:'Готовлю ближайшее выполнение',situationAction:'Покажу команде новый порядок на совещании',expectation:'Сравню число возражений и согласованных действий',riskLevel:'Есть ограниченный риск'}).issues[0]?.field,'riskBoundary');
 assert.equal(checkStep('trial','DILEMMA',{stage:'Сначала нужно изменить условия',conditionChange:'Сначала получить разрешение руководителя'}).issues.length,0);
 assert.equal(checkStep('trial','DILEMMA',{stage:'Сначала нужно изменить условия'}).issues[0]?.field,'conditionChange');
 const result=definitionFor('result','DILEMMA')!;
 assert.deepEqual(result.fields.map(field=>field.key),['outcome','next']);
 assert.equal(checkStep('result','DILEMMA',{outcome:'Сотрудники согласились с решением',next:'Продолжать применять D*'}).issues.length,0);
 assert.ok(result.fields.every(field=>!field.options?.some(option=>option.toLocaleLowerCase('ru').includes('проб'))));
});

test('a legacy injection review about internal fields calls for a new review',()=>{
 const fields={assumptionKeys:'["bd"]',injections:'{"bd":"Провести совместный разбор"}',routeVersion:'toc-m-006-injections-v1'};
 const metadataIssue={field:'routeVersion',criterion:'Версия',observation:'Старый идентификатор',question:'Уточните версию'};
 const encode=(issues:unknown[])=>JSON.stringify({mode:'ai',issues,note:'Проверка'});
 const legacy={...fields,__check:encode([metadataIssue])};
 assert.equal(dilemmaStepStatus('assumption-check',legacy,true),'проверка не завершена');
 assert.equal(dilemmaReady('assumption-check',legacy),false);
 assert.equal(dilemmaReady('assumption-check',{...fields,__check:encode([])}),true);
 assert.equal(dilemmaStepStatus('assumption-check',{
  ...fields,__check:encode([metadataIssue,{...metadataIssue,field:'injections'}]),
 },true),'требует внимания');
});
