const $ = id => document.getElementById(id);
const endpoint = "https://xn--80aakbcct4b2aj7m.xn--p1ai/api/ai-sales/live";
let session = new AbortController();
let streams = [], context, tabId, history = [], revision = 0, allowed = false;
let lastAuto = 0, autoTimer;
const status = text => { $("status").textContent = text; };

let token = "";
let bridgeId;
async function request(url,options) {
  if (!chrome.runtime?.id) return fetch(url,options);
  const target=new URL("/es-assistant.html",endpoint).href;
  const tab=bridgeId && await chrome.tabs.get(bridgeId).catch(()=>null);
  if (!tab || tab.url?.split("?")[0]!==target) {
    const fresh=await chrome.tabs.create({url:target+"?panel="+Date.now(),active:false});
    bridgeId=fresh.id;
  }
  const audio=options.body instanceof ArrayBuffer;
  let body=options.body;
  if(audio) {
    const bytes=new Uint8Array(body);
    let raw="";
    for(let i=0;i<bytes.length;i+=8192) raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
    body=btoa(raw);
  }
  const msg={kind:"live",login:url!==endpoint,method:options.method,body,audio,
    type:options.headers?.["Content-Type"],site:token==="site",
    token:token==="site"?null:options.headers?.Authorization?.slice(7)};
  for(let i=0;i<150;i++){
    options.signal?.throwIfAborted();
    let result;
    try { result=await chrome.tabs.sendMessage(bridgeId,msg); }
    catch(e) {
      if(!/receiving end|establish connection/i.test(e.message)) throw e;
      await new Promise(resolve=>setTimeout(resolve,150));
      continue;
    }
    if (!result || result.error) throw new Error(result?.error || "Вкладка сайта не ответила");
    return new Response(result.status===204?null:result.text,{status:result.status});
  }
  throw new Error("Служебная вкладка не загрузилась. Проверьте доступ к сайту.");
}
$("site").onclick=async()=>{
  token="site";
  await connect();
  if(token==="site") await storage?.set({liveToken:token});
};
const storage = chrome.storage?.session;
function signedOut(message) {
  token = "";
  storage?.remove("liveToken");
  end(message);
  $("workspace").hidden = true;
  $("user").textContent = "";
  $("login").hidden = false;
}

$("login").onsubmit = async event=>{
  event.preventDefault();
  $("submit").disabled = true;
  status("Проверяем доступ…");
  try {
    const response = await request(endpoint+"/login",{
      method:"POST", credentials:"omit", redirect:"error", signal:AbortSignal.timeout(15000),
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({email:$("email").value.trim(),password:$("password").value})
    });
    const data = await response.json().catch(()=>({error:"Ожидался ответ API, получен HTTP "+response.status}));
    if (!response.ok || !data.token) return status(data.error || "Вход не выполнен");
    token = data.token;
    await storage?.set({liveToken:token}).catch(()=>{});
    await connect();
  } catch(e) { status("Ошибка входа · "+e.message); }
  finally { $("password").value = ""; $("submit").disabled = false; }
};
$("logout").onclick = ()=>{
  const headers = {Authorization:"Bearer "+token};
  signedOut("Вы вышли из Суфлёра");
  if(headers.Authorization!=="Bearer site") request(endpoint+"/login",{method:"DELETE",credentials:"omit",redirect:"error",headers}).catch(()=>{});
};

async function api(body, audio = false) {
  const current = session;
  const response = await request(endpoint, {
    method: body ? "POST" : "GET",
    credentials: "omit", redirect:"error",
    signal: AbortSignal.any([session.signal, AbortSignal.timeout(25000)]),
    headers: {Authorization:"Bearer "+token,...(body ? {"Content-Type": audio ? "application/octet-stream" : "application/json"} : {})},
    body: audio ? body : JSON.stringify(body)
  });
  const result = await response.json();
  if (!response.ok) {
    if (current === session && [401,403].includes(response.status))
      signedOut(response.status===401?"Сеанс завершён. Войдите снова.":"Нет доступа к аналитике");
    throw new Error(result.error || "Ошибка сервера "+response.status);
  }
  return result;
}

let fileTimer, lastTopic="";
function showParts(data,phrase){
  const parts=data.parts;
      $("quotes").replaceChildren(...parts.map(part=>{
        const el=document.createElement("p");
        el.textContent=part.name+(part.page?" · стр. "+part.page:"")+(part.scan?" · сверьте цифры со сканом":"")+"\n"+part.excerpt;
        return el;
      }));
      $("extracts").hidden=!parts.length;
      $("extracts").open=/тз|кп|документ|задани|предложени|смет/i.test(phrase);
}

function displayFiles(data){
  $("files").textContent=[data.pending?"Читаю вложения…":"Документы",...data.labels].join(" · ");
}
async function prepareFiles(){
  const deal=$("deal").value.trim();
  if(!deal || $("ask").disabled) return;
  const signal=session.signal;
  $("files").textContent="Проверяю вложения…";
  try{
    const topic=lastTopic;
    const data=await api({documents:true,deal,topic});
    if(signal.aborted || deal!==$("deal").value.trim()) return;
    displayFiles(data);
    if(topic && topic===lastTopic && data.parts?.length) showParts(data,topic);
    if(data.pending) fileTimer=setTimeout(prepareFiles,3500);
  }catch{if(!signal.aborted) $("files").textContent="Не удалось проверить документы"}
}

function clear() {
  lastTopic="";
  clearTimeout(fileTimer);
  $("files").textContent="";
  $("extracts").hidden=true;
  $("quotes").replaceChildren();
  session.abort();
  session = new AbortController();

  streams.forEach(stream => stream.getTracks().forEach(track => track.stop()));
  streams = [];
  context?.close();
  context = null;
  history = [];
  revision++;
  clearTimeout(autoTimer);
  lastAuto = 0;
  $("lines").replaceChildren();
  $("answer").textContent = "Введите фразу клиента или выберите её в расшифровке.";
  $("source").textContent = $("phrase").value = "";
  $("checkMic").disabled = $("clientOnly").disabled = false;
  $("deal").disabled = $("reload").disabled = false;
   $("pick").disabled = $("start").disabled = !allowed;
}

function end(reason) {
  clear();
  allowed = false;
  tabId = null;
  $("deal").value = "";
   $("pick").disabled = $("start").disabled = $("ask").disabled = true;
  status(reason);
}

function dealNumber(url) {
  try { return decodeURIComponent(url).match(/(?:\/crm\/deal\/details\/|[?&]any=details\/)(\d+)/i)?.[1] || ""; }
  catch { return ""; }
}

async function connect() {
  if (!token) return signedOut("");
  $("workspace").hidden = false;
  $("login").hidden = true;
  end("Подключение…");
  const signal = session.signal;
  try {
    const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
    if (signal.aborted) return;
    $("speech").textContent="Проверка GigaSTT…";
    tabId = tab.id;
    const bitrix = /^https:\/\/([\w-]+\.)*bitrix24\.(ru|com|kz|by)\//i.test(tab.url || "");
    $("deal").value = bitrix ? dealNumber(tab.url) : "";
    const {config,audio,name} = await api();
    if (signal.aborted) return;
    $("user").textContent = name;
    $("speech").textContent = audio ? "GigaSTT подключён" : "Распознавание временно недоступно";
    allowed = config.enabled && audio && bitrix;
    $("auto").disabled = !config.auto;
    $("auto").checked = false;
    $("ask").disabled = !config.enabled;
    if(tab?.url?.startsWith("https://oooecostroy.bitrix24.ru/")) void prepareFiles();
     $("pick").disabled = $("start").disabled = !allowed;
    status(!config.enabled ? "Помощник отключён руководителем" : !bitrix ?
      "Для звука нажмите значок расширения во вкладке Битрикс24 и обновите подключение" :
      audio ? "Для расшифровки нажмите «Начать захват»" : "Ручной режим · GigaSTT не настроен");
  } catch(e) { if (!signal.aborted) { $("speech").textContent="Нет связи с сервером"; status("Ошибка подключения. "+e.message); } }
}

async function suggest(phrase, automatic=false, prior=history, started=Date.now()) {
  if (!phrase.trim()) return;
  if (!automatic) clearTimeout(autoTimer);
  lastTopic=phrase;
  const id = ++revision;
  $("source").textContent = "";
  $("extracts").hidden=true;
  $("answer").textContent = "Подбираю ответ…";
  try {
    const payload = {phrase:phrase.slice(0,900), automatic, deal:$("deal").value.trim(),
      history:prior.map(x=>x.role+" — "+x.text).join("\n").slice(-2400)};
    const data = await api(payload);
    if (revision !== id) return;
    $("answer").textContent = data.answer;
    $("source").textContent = [data.model && "ИИ · "+data.model,((Date.now()-started)/1000).toFixed(1)+" с",data.subject,...data.sources].filter(Boolean).join(" · ");
    if(data.documents){
      displayFiles(data.documents);
      showParts(data.documents,phrase);
      if(data.documents.pending) {
        clearTimeout(fileTimer);
        fileTimer=setTimeout(prepareFiles,2500);
      }
    }
    if(data.coach){
      const tip=document.createElement("p");
      tip.textContent="Следующий шаг · "+data.coach;
      $("answer").append(tip);
    }
    if(data.canSearch){
      const initial=$("source").textContent;
      $("source").textContent=initial+" · Ищу в интернете…";
      const result=await api({...payload,research:true}).catch(()=>null);
      if(revision!==id) return;
      if(!result?.answer || result.fallback) {
        $("source").textContent=initial+" · Интернет не дал подтверждения";
        return;
      }
      $("source").textContent=initial;
      const more=document.createElement("details");
      const heading=document.createElement("summary");
      heading.textContent="Ответ с интернет-источниками";
      const body=document.createElement("p");
      body.textContent=result.answer;
      const urls=document.createElement("small");
      for(const url of result.sources.at(-1).split(" · ")){
        if(!url.startsWith("https://")) continue;
        const link=document.createElement("a");
        link.href=url;
        link.target="_blank";
        link.rel="noopener noreferrer";
        link.textContent=new URL(url).hostname+" ";
        urls.append(link);
      }
      more.append(heading,body,urls);
      $("source").append(more);
    }
  } catch(e) { if (revision === id) $("answer").textContent = e.message; }
}

function append(role,text,time,started=Date.now()) {
  if (!text.trim()) return;
  const entry = {role,text,time};
  history.push(entry);
  history.sort((a,b)=>a.time-b.time);
  history = history.slice(-40);
  $("lines").replaceChildren(...history.map((item,index)=>{
    const line = document.createElement(item.role === "Клиент" ? "button" : "p");
    line.textContent = item.role+" · "+item.text;
    line.onclick = () => suggest(item.text,false,history.slice(0,index));
    return line;
  }).reverse());
  if (history.at(-1) !== entry) return;
  clearTimeout(autoTimer);
  if (role !== "Клиент" || !$("auto").checked || text.trim().length<4) return;
  const send = ()=>{
    if (!$("auto").checked || history.at(-1)!==entry) return;
    lastAuto=Date.now();
    suggest(text,true,history.slice(0,-1),started);
  };
  const wait=lastAuto+1500-Date.now();
  if (wait>0) autoTimer=setTimeout(send,wait);
  else send();
}

function capture(role,source,signal) {
  const node = new AudioWorkletNode(context,"voice");
  source.connect(node);
  node.connect(context.destination);
  let pending = 0;
  node.port.onmessage = async ({data})=>{
    if (signal.aborted) return;
    if (pending >= 2) {
      status("● Захват активен · пропущен фрагмент из-за нагрузки");
      return;
    }
    const started = Date.now();
    const time = started-data.length/16;
    pending++;
    try {
      const {text} = await api(data.buffer,true);
      if (!signal.aborted) {
        append(role,text,time,started);
        status("● Захват активен · GigaSTT");
      }
    } catch(e) {
      if (!signal.aborted) status("● Захват активен · "+e.message);
    } finally { pending--; }
  };
}

async function start(manual=false) {
  if (!allowed || !tabId) return;
  clear();
  const signal = session.signal;
  void prepareFiles();
   $("pick").disabled = $("start").disabled = $("deal").disabled = $("reload").disabled = true;
  $("checkMic").disabled = $("clientOnly").disabled = true;
  const clientOnly=$("clientOnly").checked;
  let stage="Запуск обработки звука";
  status("Запрашиваю доступ к звуку…");
  async function acquire(audio) {
    return trackStream(await navigator.mediaDevices.getUserMedia({audio}));
  }
  function trackStream(stream) {
    if (signal.aborted) {
      stream.getTracks().forEach(t=>t.stop());
      throw new Error("Сеанс завершён");
    }
    streams.push(stream);
    stream.getAudioTracks()[0].onended = ()=>{ if (!signal.aborted) end("Захват завершён"); };
    return stream;
  }
  try {
    context = new AudioContext({sampleRate:16000});
    const resume=context.resume();
    stage="Захват вкладки Битрикс24";
    let remote;
    if (manual) {
      const chosen=await navigator.mediaDevices.getDisplayMedia({
        video:{displaySurface:"browser"},audio:true,monitorTypeSurfaces:"exclude",
        systemAudio:"exclude",surfaceSwitching:"exclude"
      });
      const surface=chosen.getVideoTracks()[0]?.getSettings().displaySurface;
      chosen.getVideoTracks().forEach(t=>t.stop());
      if (surface!=="browser" || !chosen.getAudioTracks().length) {
        chosen.getTracks().forEach(t=>t.stop());
        throw new Error("Выберите именно вкладку звонка и включите передачу звука.");
      }
      remote=trackStream(chosen);
    } else {
      if (!chrome.tabCapture?.getMediaStreamId) throw new Error("Нет доступа к вкладке");
      const id = await new Promise((resolve,reject)=>{
        chrome.tabCapture.getMediaStreamId({targetTabId:tabId},value=>{
          const error=chrome.runtime.lastError;
          if(error || !value) reject(new Error(error?.message || "Нет доступа к вкладке"));
          else resolve(value);
        });
      });
      if (signal.aborted) return;
      remote = await acquire({mandatory:{chromeMediaSource:"tab",chromeMediaSourceId:id}});
    }
    await resume;
    if(signal.aborted) return;
    stage="Воспроизведение звука вкладки";
    const source = context.createMediaStreamSource(remote);
    if (!manual) source.connect(context.destination);
    stage="Загрузка обработки звука";
    await context.audioWorklet.addModule("voice.js");
    if (signal.aborted) return;
    if (clientOnly) {
      capture("Клиент",source,signal);
      status("● Идёт захват только звука вкладки");
      return;
    }
    stage="Микрофон";
    const mic=await acquire({echoCancellation:true,noiseSuppression:true});
    stage="Обработка двух аудиоканалов";
    capture("Клиент",source,signal);
    capture("Менеджер",context.createMediaStreamSource(mic),signal);

    status("● Идёт захват вкладки и микрофона");
  } catch(e) {
    if (!signal.aborted) {
      clear();
      if(stage==="Захват вкладки Битрикс24") {
        status(manual ? "Звук не получен. Выберите вкладку Битрикс24 с передачей звука. "+e.name :
          "Браузер не разрешил автоматический захват. Нажмите «Выбрать вкладку со звуком».");
        return;
      }
      const help=stage==="Микрофон" ?
        "Нажмите «Проверить микрофон отдельно» или выберите «Только клиент»." :
        "";
      status(stage+" · "+e.name+" · "+e.message+" "+help);
    }
  }
}

$("checkMic").onclick=()=>chrome.tabs.create({url:chrome.runtime.getURL("mic.html")});
$("reload").onclick = connect;
$("deal").oninput = ()=>{ clear(); fileTimer=setTimeout(prepareFiles,650); };
$("start").onclick = ()=>start();
$("pick").onclick = ()=>start(true);
$("end").onclick = ()=>end("Сеанс очищен. Для нового звонка обновите подключение.");
$("ask").onclick = ()=>suggest($("phrase").value);
chrome.tabs.onRemoved.addListener(id=>{ if (id===tabId) end("Вкладка закрыта"); });
chrome.tabs.onUpdated.addListener((id,change)=>{
  if (id!==tabId) return;
  if (change.url && dealNumber(change.url)!==$("deal").value) {
    end("Сделка изменилась");
    connect();
  } else if (change.status==="loading" && streams.length) end("Страница обновилась. Подключитесь снова.");
});
chrome.tabs.onActivated.addListener(({tabId:id})=>{
  if (tabId && id!==tabId) end("Вкладка сменилась. Подключитесь снова.");
});
window.addEventListener("pagehide",clear);
async function initialize() {
  if (chrome.permissions?.contains && !(await chrome.permissions.contains({origins:[new URL(endpoint).origin+"/*"]}))) {
    signedOut("Разрешите расширению доступ к сайту единаясреда.рф");
    $("grant").hidden=false;
    $("grant").onclick=async()=>{
      if(await chrome.permissions.request({origins:[new URL(endpoint).origin+"/*"]})) location.reload();
    };
    return;
  }
  token = (await storage?.get("liveToken").catch(()=>null))?.liveToken || "";
  return connect();
}
initialize();
