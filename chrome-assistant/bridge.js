// Isolated content script. Only the extension panel can request these two paths.
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if (sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL("panel.html") ||
      msg.kind !== "live" || !["GET","POST","DELETE"].includes(msg.method)) return;
  const url = "/api/ai-sales/live"+(msg.login ? "/login" : "");
  const headers = {};
  if (msg.token) headers.Authorization = "Bearer "+msg.token;
  if (msg.type) headers["Content-Type"]=msg.type;
  const body = msg.audio ? Uint8Array.from(atob(msg.body),x=>x.charCodeAt(0)) : msg.body;
  fetch(url,{method:msg.method,headers,body,redirect:"error",cache:"no-store",
    credentials:msg.site && !msg.login ? "same-origin" : "omit",signal:AbortSignal.timeout(24000)})
    .then(async r=>reply({status:r.status,text:await r.text()}))
    .catch(()=>reply({error:"Сайт не ответил. Проверьте подключение."}));
  return true;
});
