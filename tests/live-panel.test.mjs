import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

test('Суфлёр очищает сделку, отменяет устаревшие подсказки и останавливает оба канала', async ()=>{
  const elements = {};
  const html = readFileSync('chrome-assistant/panel.html','utf8');
  for(const [,id] of html.matchAll(/id="(\w+)"/g)) elements[id]={replaceChildren(){},value:''};
  const event = {addListener(){}};
  let respond;
  const response = data=>({ok:true,json:async()=>data});
  const env = vm.createContext({
    AbortController,AbortSignal,clearTimeout,setTimeout,window:{addEventListener(){}},
    document:{getElementById:id=>elements[id]},
    chrome:{storage:{session:{get:async()=>({liveToken:'test'}),remove(){}}},tabs:{query:async()=>[{id:1,url:'https://demo.bitrix24.ru/crm/deal/details/52/'}],
      onRemoved:event,onActivated:event,onUpdated:event}},
    fetch:async(_,opts)=>opts.method==='GET'?response({config:{enabled:true,auto:false},audio:true}):
      new Promise(resolve=>{respond=resolve})
  });
  const run = script=>vm.runInContext(script,env);
  await run(readFileSync('chrome-assistant/panel.js','utf8'));
  assert.equal(elements.deal.value,'52');
  assert.equal(elements.start.disabled,false);
  assert.equal(elements.auto.disabled,true);
  elements.phrase.value='Сколько стоит?';
  const pending=elements.ask.onclick();
  elements.deal.value='61';
  elements.deal.oninput();
  respond(response({answer:'Старый ответ',sources:[]}));
  await pending;
  assert.doesNotMatch(elements.answer.textContent,/Старый/);
  assert.equal(elements.phrase.value,'');
  run('let stopped=0; streams=[1,2].map(()=>({getTracks:()=>[{stop(){stopped++}}]}))');
  elements.end.onclick();
  assert.equal(run('stopped'),2);
  assert.equal(elements.deal.value,'');
  assert.equal(elements.ask.disabled,true);
});

test('Голосовой детектор передаёт ограниченный PCM, исключает тишину',()=>{
  const packets=[];
  let Voice;
  vm.runInNewContext(readFileSync('chrome-assistant/voice.js','utf8'),{
    AudioWorkletProcessor:class {port={postMessage:s=>packets.push(s)}},
    registerProcessor:(_,processor)=>{Voice=processor}
  });
  const processor=new Voice();
  const feed=(value,n)=>{for(let i=0;i<n;i++)processor.process([[new Float32Array(128).fill(value)]]);};
  feed(0,200);
  assert.equal(packets.length,0);
  feed(.5,40);
  feed(0,39);
  assert.equal(packets.length,0);
  feed(0,1);
  assert.equal(packets.length,1);
  assert.ok(packets[0].includes(16384));
  feed(.5,1600);
  assert.equal(packets.length,3);
  assert.ok(packets.every(x=>x.byteLength<=192000));
});

test('Вход без cookies, проверка сессии, выход и очистка пароля',async()=>{
  const elements={};
  for(const [,id] of readFileSync('chrome-assistant/panel.html','utf8').matchAll(/id="(\w+)"/g))
    elements[id]={replaceChildren(){},value:''};
  const event={addListener(){}};
  const calls=[];
  const env=vm.createContext({
    AbortController,AbortSignal,clearTimeout,setTimeout,window:{addEventListener(){}},
    document:{getElementById:id=>elements[id]},
    chrome:{tabs:{query:async()=>[{id:1,url:'https://demo.bitrix24.ru/crm/deal/details/52/'}],
      onRemoved:event,onActivated:event,onUpdated:event}},
    fetch:async(_,opts)=>{
      calls.push(opts);
      return {ok:true,json:async()=>opts.method==='POST'?{token:'mock'}:{config:{enabled:true},audio:true,name:'Тест'}};
    }
  });
  await vm.runInContext(readFileSync('chrome-assistant/panel.js','utf8'),env);
  assert.equal(elements.login.hidden,false);
  elements.password.value='example';
  await elements.login.onsubmit({preventDefault(){}});
  assert.equal(elements.password.value,'');
  assert.equal(elements.user.textContent,'Тест');
  assert.equal(calls[1].headers.Authorization,'Bearer mock');
  elements.logout.onclick();
  assert.ok(calls.every(c=>c.credentials==='omit'));
  assert.equal(calls[2].method,'DELETE');
  assert.equal(elements.workspace.hidden,true);
});
