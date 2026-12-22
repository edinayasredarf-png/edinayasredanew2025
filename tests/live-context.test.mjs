import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {readFileSync} from 'node:fs';

function load(path, mocks){
  const mod={};
  const source=ts.transpile(readFileSync(path,'utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022});
  new Function('exports','require',source)(mod,key=>mocks[key]||{});
  return mod;
}

test('В поисковый запрос попадают только публичные темы',()=>{
  const {publicQuery}=load('src/lib/server/aiSales/liveContext.ts',{});
  assert.equal(publicQuery('Алло','',false),'');
  const q=publicQuery('44-ФЗ, Иванов +79990000000 test@example.com','кладбище ООО Секрет',false);
  assert.match(q,/44-ФЗ/);
  assert.match(q,/захоронений/);
  assert.doesNotMatch(q,/Иванов|7999|example|Секрет/);
});

test('Онлайн учитывает скрипт отдела, пропуск, обещание, историю и разделяет подсказки',async()=>{
  const {z}=await import('zod/v4');
  const base='@/lib/server/aiSales/';
  let sent;
  const {POST}=load('src/app/api/ai-sales/live/route.ts',{
    'zod/v4':{z},'next/server':{NextResponse:{json:v=>v}},
    [base+'liveAuth']:{liveAccess:async()=>({role:'admin'})},
    [base+'settingsDb']:{getSettingValue:async()=>({enabled:true,auto:true,script:''})},
    [base+'departmentsDb']:{getDepartmentPromptForManager:async()=>({departmentId:'sales'})},
    '@/lib/ai/prompts/departmentCallRubrics':{departmentCallProfile:()=> 'sales'},
    [base+'scriptsDb']:{getActiveScript:async(d,k)=>{
      assert.equal(d,'sales');assert.equal(k,'offer');
      return {id:'s',version:2,name:'КП',steps:[{title:'Проверить срок'}]};
    }},
    [base+'liveDocuments']:{dealDocuments:()=>({parts:[],labels:['private'],pending:false}),gatewayFragments:()=>[{kind:'КП',excerpt:'Только фрагмент'}]},
    [base+'liveContext']:{terms:()=>[],knowledge:async()=>[{title:'Тарифы',content:'Год'}],published:async()=>[],publicQuery:()=>'',contextFor:async()=>({
      card:{updated:'now'},stageKey:'offer',calls:[{script_id:'s',script_version:2,steps:[{title:'Срок',completed:false},{title:'Бюджет',completed:true}],promises:['Прислать КП']}],quotes:['в июне']
    })},
    '@/lib/ai/gatewayChat':{gatewayChat:async o=>{sent=JSON.parse(o.user);return {text:'Да. ||| Согласуйте дату'}}}
  });
  const result=await POST({headers:new Headers({'content-type':'application/json'}),json:async()=>({phrase:'А КП?',deal:'1',automatic:true})});
  assert.equal(result.answer,'Да.');
  assert.equal(result.coach,'Согласуйте дату');
  assert.deepEqual(sent.deal.calls[0].skipped,['Срок']);
  assert.match(sent.deal.calls[0].coaching,/Прислать КП/);
  assert.deepEqual(sent.deal.quotes,['в июне']);
  assert.equal(sent.attachments[0].excerpt,'Только фрагмент');
  assert.ok(!JSON.stringify(sent).includes('private'));
  assert.equal(sent.knowledge[0].content,'Год');
});

test('Принимаем только файловый метод своего портала',()=>{
  const {fileUrl}=load('src/lib/server/aiSales/liveDocuments.ts',{'node:util':{promisify:()=>null}});
  const host='https://demo.bitrix24.ru';
  const path='/rest/1/test/crm.controller.item.getFile/?token=demo';
  assert.equal(fileUrl(path,host).origin,host);
  for(const url of ['https://outside.invalid'+path,'/rest/1/test/crm.deal.get/?token=demo',path.split('?')[0]])
    assert.throws(()=>fileUrl(url,host));
});

test('Для вопроса о цене находит сумму с указанием страницы',()=>{
  const {passages}=load('src/lib/server/aiSales/liveDocuments.ts',{'node:util':{promisify:()=>null}});
  const parts=passages([{name:'КП.pdf',parts:[{page:1,text:'Состав работ'},{page:2,text:'Стоимость 45 000 рублей'}]}],'Сколько стоит?');
  assert.equal(parts[0].page,2);
  assert.equal(parts[0].name,'КП.pdf');
});

test('Без доступа к карточке вложения не загружаются',async()=>{
  const {z}=await import('zod/v4');
  let started=false;
  const {POST}=load('src/app/api/ai-sales/live/route.ts',{
    'zod/v4':{z},'next/server':{NextResponse:{json:v=>v}},
    '@/lib/server/aiSales/liveAuth':{liveAccess:async()=>({role:'manager'})},
    '@/lib/server/aiSales/settingsDb':{getSettingValue:async()=>({enabled:true})},
    '@/lib/server/aiSales/liveContext':{documentVersion:async()=>null},
    '@/lib/server/aiSales/liveDocuments':{dealDocuments:()=>{started=true}}
  });
  const result=await POST({headers:new Headers({'content-type':'application/json'}),json:async()=>({documents:true,deal:'52'})});
  assert.equal(started,false);
  assert.match(result.labels[0],/Нет доступа/);
});

test('Отличает ТЗ от КП и извлекает сроки, площадь и цену',()=>{
  const {overview}=load('src/lib/server/aiSales/liveDocuments.ts',{'node:util':{promisify:()=>null}});
  const info=overview({name:'Файл КП.pdf',parts:[{page:2,text:'Техническое задание. Площадь 25 га. Срок 15 рабочих дней. Итого 250 000 руб.'}]});
  assert.equal(info.kind,'ТЗ');
  assert.equal(info.facts.length,3);
  assert.match(info.facts[1],/15 рабочих дней.*стр. 2/);
});

test('Только релевантные ТЗ и КП для Gemini в Timeweb, без ссылок и имён файлов',()=>{
  const {gatewayFragments,passages}=load('src/lib/server/aiSales/liveDocuments.ts',{'node:util':{promisify:()=>null}});
  const parts=passages(['КП клиент.pdf','ТЗ.pdf','Счёт.pdf'].map(name=>({name,parts:[{page:2,text:'Стоимость 52000 руб. test@example.org https://example.org/secret'}]})),'Стоимость по КП');
  const pick=(q,url='https://api.timeweb.ai/v1',model='gemini/test')=>gatewayFragments(parts,q,url,model);
  assert.deepEqual(pick('Цена по КП'),[{kind:'КП',page:2,scan:false,excerpt:'Стоимость 52000 руб. [скрыто] [скрыто]'}]);
  assert.equal(pick('Стоимость').length,2);
  assert.deepEqual(pick('Цена','https://api.timeweb.ai.other.invalid'),[]);
  assert.deepEqual(pick('Цена',undefined,'other/model'),[]);
  assert.deepEqual(gatewayFragments(parts.map(p=>({...p,score:0})),'Алло','https://api.timeweb.ai/v1','gemini/test'),[]);
});
