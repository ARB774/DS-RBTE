import manifest from './pack-toc-sources.json';
import type { CloudNode,Profile } from './cloud-method';
export const TOC_COMMIT=manifest.commit;
export const TOC_VERSION=manifest.adaptationVersion+'@'+TOC_COMMIT;
export const tocSources:Record<string,{id:string;title:string;path:string;status:string;sha256:string;url:string}>=manifest.sources;
export type TocCriterion={id:string;text:string;sourceIds:string[]};
export type TocProfile={method:string;pattern:string;order:CloudNode[];scope:string;labels:Record<CloudNode,string>;questions:Record<CloudNode,string>;criteria:TocCriterion[]};
export const tocProfiles:Record<Profile,TocProfile>={
 DILEMMA:{method:'TOCT.13',pattern:'TOCT.13',order:['D','Dp','C','B','A'],scope:'Профиль личной дилеммы.',
  labels:{A:'A · Общая цель',B:'B · Потребность за вынужденным действием',C:'C · Потребность за предпочитаемым действием',D:'D · Вынужденное действие',Dp:'D′ · Предпочитаемое действие'},
  questions:{D:'Введите формулировку D.',Dp:'Введите формулировку D′.',C:'Введите формулировку C.',B:'Введите формулировку B.',A:'Введите формулировку A.'},
  criteria:[]},
 CONFLICT:{method:'TOCT.14',pattern:'TOCT.14',order:['D','Dp','B','C','A'],scope:'Две взаимозависимые стороны; их действия несовместимы, а общую цель необходимо проверить с обеими сторонами.',
  labels:{A:'A · Общая цель сторон',B:'B · Потребность другой стороны',C:'C · Наша потребность',D:'D · Действие другой стороны',Dp:'D′ · Наше действие'},
  questions:{D:'На каком конкретном действии настаивает другая сторона?',Dp:'Какое конкретное действие предлагаете вы или ваша сторона?',B:'Какую потребность защищает другая сторона действием D? Откуда вам это известно?',C:'Какую вашу потребность защищает D′?',A:'Какой результат важен обеим сторонам и требует обеспечения B и C?'},
  criteria:[{id:'parties-evidence',text:'Слова и подтверждённая позиция другой стороны отделены от гипотез автора; отсутствующая сторона не считается согласившейся.',sourceIds:['TOCT.14']},{id:'parties-benefit',text:'Инъекция сохраняет обе потребности; отдельно названы вклад, полномочия и последствия для каждой стороны.',sourceIds:['TOCT.14','TOC.WP.006']}]},
 LT_CLOUD:{method:'TOC.M.008',pattern:'TOCT.15',order:['B','D','Dp','C','A'],scope:'После защиты результата текущего эпизода разбирается разрыв между необходимым действием и действующим правилом, полномочиями или способностью.',
  labels:{A:'A · Общая цель',B:'B · Условие под угрозой',C:'C · Условие, защищаемое правилом',D:'D · Необходимое в эпизоде действие',Dp:'D′ · Предусмотренное действие'},
  questions:{B:'Какое необходимое условие поставила под угрозу возникшая проблема?',D:'Какое конкретное действие пришлось или следовало предпринять ради B вне существующего правила или полномочия?',Dp:'Какое действие предусматривала действующая процедура?',C:'Что важное защищает правило, предписывая D′?',A:'Какой общей цели служат B и C?'},
  criteria:[{id:'fire-two-loops',text:'Срочное реагирование и последующий разбор разделены; туча не заменяет действующее аварийное управление.',sourceIds:['TOC.M.008','TOCT.15']},{id:'fire-capability',text:'По эпизоду отдельно проверены знания, полномочия и уверенность; изменение нацелено на механизм повторения, а не только на разовое разрешение.',sourceIds:['TOCT.15']},{id:'fire-negative-branch',text:'Проверено, что новое исключение или полномочие не разрушает C; названы владелец, границы и проверка следующего подобного случая.',sourceIds:['TOCT.15','TOC.WP.006']}]},
 IMMUNITY:{method:'TOC.M.009',pattern:'TOCT.16',order:['B','Dp','D','C','A'],scope:'Значимая самому человеку цель и устойчивое препятствующее поведение. Сначала исключаются дефицит знаний, ресурсов, полномочий и организационные препятствия.',
  labels:{A:'A · Общая личная или профессиональная цель',B:'B · Значимая цель изменения',C:'C · Защищаемая потребность',D:'D · Желаемое действие',Dp:'D′ · Противодействующее поведение'},
  questions:{B:'Что вы сами хотите изменить в своей работе? По каким наблюдаемым признакам увидите продвижение?',Dp:'Какие ваши конкретные действия или бездействие препятствуют B?',D:'Опираясь на D′, какое желаемое действие вы могли бы выполнять ради B? Сформулируйте его самостоятельно.',C:'Если вы начнёте действовать по D, что важное окажется под угрозой? Что вы активно стремитесь сохранить или предотвратить нынешним D′?',A:'Какая более широкая личная или профессиональная цель объединяет B и C?'},
   criteria:[{id:'immunity-entry',text:'Человек сам подтверждает значимость цели и участие. Проверены умение, ресурсы, полномочия и системные препятствия; карта не является диагнозом.',sourceIds:['TOC.M.009','TOCT.16']},{id:'immunity-protection',text:'D — сформулированное человеком желаемое действие, D′ — наблюдаемое препятствующее поведение; C — подтверждённая им защищаемая потребность, а не приписанный страх.',sourceIds:['TOC.M.009','TOCT.16']},{id:'immunity-experiment',text:'Исходное предположение D–C и большое допущение за C–D′ различены. Большое допущение переводится в различающий прогноз. Безопасность проверки решения оценивается отдельно от её малого масштаба; число повторов не фиксируется.',sourceIds:['TOCT.16']}]}
};
const common:TocCriterion[]=[
 {id:'cloud-elements',text:'A, B, C, D и D′ относятся к одной ситуации. D/D′ — конкретные действия; B/C объясняют, зачем они нужны; A объединяет оба необходимых условия.',sourceIds:['TOC.M.003','TOC.WP.004']},
 {id:'cloud-formulation',text:'Внутри блока — одно ясное утверждение без скрытой причинной связки. Глагол и позитивная потребность проверяются по смыслу, не поиском отдельных слов. В личном выборе различаются фактическое и предпочитаемое действия.',sourceIds:['TOC.M.003','TOC.FM.003']},
 {id:'cloud-goal',text:'Цель достаточно конкретна для данной ситуации, не сводится к абстрактному успеху и не повторяет одну из потребностей.',sourceIds:['TOC.FM.002','TOC.M.003']}
];
export function tocCriteriaForStep(profile:Profile,step:string):TocCriterion[]{
 if(profile==='DILEMMA')return [];
 const specific=tocProfiles[profile].criteria;
 if(step==='details')return [];
 if(step==='cloud')return [...common,...specific];
 if(step==='logic')return [{id:'seven-readings',text:'Отдельно проверяются четыре связи необходимости, несовместимость D/D′ в названных условиях и две перекрёстные угрозы. Для каждого ответа есть основание; согласие не заменяет факты.',sourceIds:['TOC.M.003','TOC.WP.004']},...specific];
 if(['assumptions','assumption-check'].includes(step))return [{id:'assumption-link',text:'Посылка относится к точной связи и обоим её элементам, не повторяет их. Самостоятельные утверждения разделены; запись после «потому что» хранится без этого префикса.',sourceIds:['TOC.M.004','TOC.WP.003','TOC.FM.004']},{id:'assumption-scope',text:'Проверяются область, данные за и против, исключения и ограничивающая роль. Личное убеждение не приписывается организации; гипотеза не объявляется заранее ложной.',sourceIds:['TOCT.6','TOC.D.008']},...specific];
 return [{id:'injection',text:'Решение описывает изменение действия, условия или правила и механизм одновременного обеспечения B и C. Компромисс и название инструмента сами по себе не являются инъекцией.',sourceIds:['TOC.M.003','TOC.WP.006','TOCT.7']},...specific];
}
export function tocSourceIds(profile:Profile,step:string){if(step==='negative-branch')return ['TOCT.9','TOC.WP.006'];return [...new Set([tocProfiles[profile].method,tocProfiles[profile].pattern,...tocCriteriaForStep(profile,step).flatMap(c=>c.sourceIds)])];}
export function tocContext(profile:Profile,step:string){return {repo:manifest.repo,commit:TOC_COMMIT,adaptationVersion:manifest.adaptationVersion,profile:tocProfiles[profile],criteria:tocCriteriaForStep(profile,step),sources:tocSourceIds(profile,step).map(id=>tocSources[id])};}
export const tocOrderText=(profile:Profile)=>tocProfiles[profile].order.map(n=>n==='Dp'?'D′':n).join(' → ');
