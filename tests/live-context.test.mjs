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
    [base+'liveContext']:{terms:()=>[],knowledge:async()=>[{title:'Тарифы',content:'Год'}],published:async()=>[],publicQuery:()=>'',contextFor:async()=>({
      stageKey:'offer',calls:[{script_id:'s',script_version:2,steps:[{title:'Срок',completed:false},{title:'Бюджет',completed:true}],promises:['Прислать КП']}],quotes:['в июне']
    })},
    '@/lib/ai/gatewayChat':{gatewayChat:async o=>{sent=JSON.parse(o.user);return {text:'Да. ||| Согласуйте дату'}}}
  });
  const result=await POST({headers:new Headers({'content-type':'application/json'}),json:async()=>({phrase:'А КП?',deal:'1',automatic:true})});
  assert.equal(result.answer,'Да.');
  assert.equal(result.coach,'Согласуйте дату');
  assert.deepEqual(sent.deal.calls[0].skipped,['Срок']);
  assert.match(sent.deal.calls[0].coaching,/Прислать КП/);
  assert.deepEqual(sent.deal.quotes,['в июне']);
  assert.equal(sent.knowledge[0].content,'Год');
});
