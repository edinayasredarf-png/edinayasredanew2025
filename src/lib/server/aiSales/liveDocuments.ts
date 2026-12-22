import "server-only";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bitrixCall } from "@/lib/server/bitrix";
import { bitrixPortalOrigin } from "@/lib/server/bitrix/client";

type Attachment={id:number|string;urlMachine:string};
type Part={page:number;text:string};
type FileText={name:string;parts:Part[];note?:string;scan?:boolean};
type Entry={expires:number;files:FileText[];pending:boolean;message:string};
const cache=new Map<string,Entry>();
const maxBytes=10*1024*1024;
const run=promisify(execFile);
const tools={timeout:18000,maxBuffer:1600000,env:{NODE_ENV:process.env.NODE_ENV,PATH:"/usr/bin:/bin",OMP_THREAD_LIMIT:"1",LANG:"C.UTF-8"}};

export function fileUrl(raw:string,portal:string){
  const u=new URL(raw,portal);
  if(u.protocol!=="https:"||u.origin!==portal||u.username||u.password||
    !/^\/rest\/\d+\/[\w-]+\/crm\.controller\.item\.getfile\/?$/i.test(u.pathname)||!u.searchParams.get("token")) throw Error("link");
  return u;
}

async function download(item:Attachment){
  const url=fileUrl(item.urlMachine,bitrixPortalOrigin());
  const r=await fetch(url,{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(14000)});
  if(!r.ok||!r.body) throw Error("download");
  const disposition=r.headers.get("content-disposition")||"";
  const encoded=disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const name=(encoded?decodeURIComponent(encoded):disposition.match(/filename="?([^";]+)/i)?.[1]||"Документ")
    .replace(/[\x00-\x1f/\\]/g," ").slice(-140);
  const chunks:Buffer[]=[];
  let size=0;
  const reader=r.body.getReader();
  while(true){
    const {done,value}=await reader.read();
    if(done) break;
    size+=value.length;
    if(size>maxBytes){await reader.cancel();throw Error("size")}
    chunks.push(Buffer.from(value));
  }
  return {name,data:Buffer.concat(chunks)};
}

async function pdf(name:string,data:Buffer):Promise<FileText>{
  const dir=await mkdtemp(join(tmpdir(),"live-pdf-"));
  const file=join(dir,"input.pdf");
  try{
    await writeFile(file,data,{mode:0o600});
    const {stdout}=await run("pdftotext",["-layout","-f","1","-l","61",file,"-"],tools);
    const pages=stdout.split("\f");
    if(!pages.at(-1)?.trim()) pages.pop();
    const parts:Part[]=[];
    let scans=0,partial=pages.length>60;
    for(const [index,layer] of pages.slice(0,60).entries()){
      const page=index+1;
      let text=layer.trim();
      if(text.length<35){
        if(scans>=10){partial=true;continue}
        scans++;
        try{
          const prefix=join(dir,"image");
          await run("pdftoppm",["-f",String(page),"-l",String(page),"-singlefile","-scale-to","2100","-gray",file,prefix],tools);
          const ocr=await run("tesseract",[prefix+".pgm","stdout","-l","rus+eng"],tools);
          if(ocr.stdout.trim().length>text.length) text=ocr.stdout;
        }catch{partial=true}
      }
      if(text.trim()) parts.push({page,text:text.slice(0,18000)});
      else partial=true;
    }
    return {name,parts,scan:scans>0,note:!parts.length?"текст не прочитан":partial?"прочитан частично":undefined};
  }finally{await rm(dir,{recursive:true,force:true})}
}

async function readFile(item:Attachment):Promise<FileText>{
  const {name,data}=await download(item);
  if(data.subarray(0,5).toString()==="%PDF-") return pdf(name,data);
  let text="";
  if(/\.docx$/i.test(name)&&data.readUInt16LE(0)===0x4b50){
    const dir=await mkdtemp(join(tmpdir(),"live-word-"));
    try{
      const path=join(dir,"input.docx");
      await writeFile(path,data,{mode:0o600});
      const {stdout}=await run("unzip",["-p",path,"word/document.xml"],{...tools,maxBuffer:8*1024*1024});
      text=stdout.replace(/<\/w:(?:p|tr)>/g,"\n").replace(/<\/w:tc>/g," ").replace(/<[^>]+>/g,"").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">");
    }finally{await rm(dir,{recursive:true,force:true})}
  }else if(/\.(?:txt|csv|md)$/i.test(name)) text=data.toString("utf8");
  else return {name,parts:[],note:"неподдерживаемый формат"};
  return {name,parts:text.trim()?[{page:0,text:text.slice(0,180000)}]:[],note:!text.trim()?"пустой файл":text.length>180000?"прочитан частично":undefined};
}

export function overview(file:FileText){
  const first=file.name+" "+(file.parts[0]?.text.slice(0,600)??"");
  const kind=/тех(?:ническое)?[\s._-]*задан|(?:^|[\s._-])тз(?:$|[\s._-])/i.test(first)?"ТЗ":
    /коммерческ[а-я]+\s+предложен|(?:^|[\s._-])кп(?:$|[\s._-])/i.test(first)?"КП":"Документ";
  const facts:string[]=[];
  for(const [label,re] of [
    ["Сумма",/(?:итого|стоимость|общая цена|цена договора)[^\n]{0,80}?\d[\d .,]{0,20}\s*(?:руб|₽)/i],
    ["Срок",/\d{1,4}\s*(?:(?:рабочих|календарных|рабочего)\s*)?(?:дней|дня|день|месяц[аев]*|недел[ьи])/i],
    ["Объём",/\d[\d .,]{0,14}\s*(?:га|гектар[аов]*|км²|м²|шт\.|деревьев)(?=\s|[.,;]|$)/i]
  ] as const){
    for(const part of file.parts){
      const value=part.text.match(re)?.[0];
      if(value){facts.push(label+" — "+value.trim()+(part.page?" (стр. "+part.page+")":""));break}
    }
  }
  return {kind,facts};
}

const priority=/тех(?:ническое)?[\s._-]*задан|коммерч|(?:^|[\s._-])(?:кп|тз)(?:$|[\s._-])/i;
let queue=Promise.resolve();
async function prepare(id:string,entry:Entry){
  const {result}=await bitrixCall<{item:Record<string,unknown>}>("crm.item.get",{entityTypeId:2,id,useOriginalUfNames:"Y"});
  if(String(result.item.ID??result.item.id)!==id) throw Error("deal");
  const {result:fields}=await bitrixCall<Record<string,{type:string;formLabel?:string}>>("crm.deal.fields");
  const items=new Map<string,Attachment>();
  for(const key of Object.keys(fields).filter(k=>fields[k].type==="file")
    .sort((a,b)=>Number(priority.test(fields[b].formLabel||""))-Number(priority.test(fields[a].formLabel||"")))){
    for(const a of [result.item[key]].flat() as Attachment[]){
      if(a?.id&&typeof a.urlMachine==="string") items.set(String(a.id),a);
    }
  }
  entry.message=items.size>6?"Первые 6 из "+items.size:items.size?"":"Нет вложений в полях сделки";
  for(const item of [...items.values()].slice(0,6)){
    queue=queue.then(async()=>{
      if(entry.expires<Date.now()) return;
      try{entry.files.push(await readFile(item))}
      catch(e){entry.files.push({name:"Файл №"+item.id,parts:[],note:e instanceof Error&&e.message==="size"?"больше 10 МБ":"не удалось прочитать"})}
    });
    await queue;
  }
}

export function passages(files:FileText[],phrase:string){
  const keys=[...new Set(phrase.toLowerCase().match(/[а-яёa-z0-9]{4,}/gi)?.filter(x=>!/^(какие|сколько|какой|какая|скажите|пожалуйста|добрый|спасибо|нашей|вашей|можете|можно|будет|клиент|указано|документ|есть|предложении)$/.test(x)).map(x=>x.slice(0,5)))];
  const focus=[/стоим|цен|сумм|сколько|оплат|ндс/i,/срок|дней|дн[яе]|этап|когда|дат[ау]/i,/объ[её]м|площ|гектар|количеств|шт\.|единиц/i,/требован|состав|работ|результат|переда/i].filter(r=>r.test(phrase));
  return files.flatMap(file=>{
    const {kind}=overview(file);
    const candidates=file.parts.flatMap(({page,text})=>{
      const clean=text.replace(/\s+/g," ").trim();
      return Array.from({length:Math.ceil(clean.length/520)},(_,i)=>{
        const excerpt=clean.slice(i*520,i*520+680);
        const score=keys.reduce((a,k)=>a+Number(excerpt.toLowerCase().includes(k)),0)+focus.filter(r=>r.test(excerpt)).length*4;
        return {kind,name:file.name,page,excerpt,score,scan:file.scan};
      });
    });
    return candidates.sort((a,b)=>b.score-a.score).slice(0,2);
  }).sort((a,b)=>b.score-a.score).slice(0,6);
}


// The panel can show more evidence than the model receives.
export function gatewayFragments(parts:ReturnType<typeof passages>,phrase:string,base:string,model:string){
  if(!/^gemini\//.test(model)||!/^https:\/\/api\.timeweb\.ai(?:\/|$)/i.test(base.trim())) return [];
  const tz=/(?:^|[^а-я])тз(?:$|[^а-я])|тех(?:ническ[а-я]+)?\s*задан/i.test(phrase);
  const kp=/(?:^|[^а-я])кп(?:$|[^а-я])|коммерческ[а-я]+\s+предложен/i.test(phrase);
  const relevant=parts.filter(p=>p.kind!=="Документ" && (tz===kp || p.kind===(tz?"ТЗ":"КП")));
  const matches=relevant.filter(p=>p.score>0);
  const selected=matches.length?matches:(tz||kp)&&/что|суть|кратко|обзор|расскаж|содерж|предусмотр/i.test(phrase)?relevant.slice(0,2):[];
  return selected.slice(0,3).map(({kind,page,scan,excerpt})=>({
    kind,page:page||undefined,scan:Boolean(scan),
    excerpt:excerpt.replace(/https?:\/\/\S+|[\w.+-]+@[\w.-]+|\+7(?:[\s()-]*\d){10}/gi,"[скрыто]").slice(0,680)
  }));
}

 // Only called after contextFor has checked the current user's access.
export function dealDocuments(id:string,updated:string,phrase:string){
  const key=id+":"+updated;
  for(const [k,v] of cache) if(v.expires<Date.now()) cache.delete(k);
  let state=cache.get(key);
  if(!state){
    if(cache.size>=24){
      const idle=[...cache].find(([,e])=>!e.pending);
      if(!idle) return {pending:false,labels:["Очередь документов занята"],parts:[]};
      cache.delete(idle[0]);
    }
    const entry:Entry={expires:Date.now()+900000,pending:true,files:[],message:""};
    cache.set(key,entry);
    state=entry;
    void prepare(id,entry).catch(()=>{entry.message="Не удалось загрузить вложения";entry.expires=Date.now()+60000}).finally(()=>{entry.pending=false});
  }
  const labels=[state.message,...state.files.map(f=>{
    const {kind,facts}=overview(f);
    return [kind+" · "+f.name,f.scan?"скан, сверьте цифры":null,f.note,...facts].filter(Boolean).join(" · ");
  })].filter(Boolean);
  return {pending:state.pending,labels,parts:phrase?passages(state.files,phrase):[]};
}
