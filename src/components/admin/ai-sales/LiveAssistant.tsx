'use client';

import { useEffect, useState } from 'react';
import { Headphones, Download } from 'lucide-react';

type Config = { enabled: boolean; auto: boolean; script: string };
type Script = { id: string; name: string; isActive: boolean; departmentName: string | null };
const url = '/api/ai-sales/live';

async function request(path: string, method = 'GET', body?: unknown) {
  const response = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Запрос не выполнен');
  return result;
}

export default function LiveAssistant() {
  const [saved, setSaved] = useState<Config>();
  const [draft, setDraft] = useState<Config>();
  const [scripts, setScripts] = useState<Script[]>([]);
  const [editable, setEditable] = useState(false);
  const [audio, setAudio] = useState(false);
  const [phrase, setPhrase] = useState('У нас уже есть реестр в Excel. Зачем нам ваша система?');
  const [deal,setDeal] = useState('');
  const [reply, setReply] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    Promise.all([request(url), request('/api/ai-sales/scripts')]).then(([state, data]) => {
      setSaved(state.config); setDraft(state.config); setEditable(state.editable);
      setAudio(state.audio); setScripts(data.scripts.filter((s: Script) => s.isActive));
    }).catch(() => setMessage('Не удалось загрузить настройки. Обновите страницу.'));
  }, []);

  async function submit(save: boolean) {
    setBusy(true); setMessage(''); setReply('');
    try {
      if (save) {
        const result = await request(url, 'PUT', draft);
        setSaved(result.config); setMessage('Настройки отдела сохранены');
      } else {
        const result = await request(url, 'POST', {phrase,deal});
        setReply([result.answer,result.coach && "Следующий шаг · "+result.coach].filter(Boolean).join("\n"));
        setMessage(result.sources.join(" · "));
        if(result.canSearch){
          const extra=await request(url,'POST',{phrase,deal,research:true}).catch(()=>null);
          if(extra?.answer&&!extra.fallback) setReply(prev=>prev+"\n\nС интернет-источниками\n"+extra.answer+"\n"+extra.sources.at(-1));
          else setReply(prev=>prev+"\nИнтернет не дал подтверждения");
        }
      }
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Ошибка запроса'); }
    finally { setBusy(false); }
  }

  if (!draft) return <p>{message || 'Загрузка настроек…'}</p>;
  const changed = JSON.stringify(saved) !== JSON.stringify(draft);
  const button = 'rounded-xl bg-sky-600 px-5 py-3 text-white disabled:opacity-40';
  return <section className="space-y-5 text-sm text-slate-800">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <h2 className="flex items-center gap-2 text-xl font-semibold"><Headphones /> Суфлёр во время звонка</h2>
      <a className="flex items-center gap-2 text-sky-700" href="/es-assistant.zip" download><Download size={17}/> Скачать расширение</a>
    </div>
    <div className="grid gap-4 lg:grid-cols-2">
      <fieldset disabled={!editable || busy} className="space-y-5 rounded-2xl border bg-white p-5">
        <h3 className="text-base font-semibold">Настройки отдела</h3>
        <label className="flex gap-2"><input type="checkbox" checked={draft.enabled} onChange={e=>setDraft({...draft,enabled:e.target.checked})}/>Разрешить помощника для отдела</label>
        <label className="block">Скрипт разговора
          <select className="mt-2 block w-full rounded-lg border p-3" value={draft.script} onChange={e=>setDraft({...draft,script:e.target.value})}>
            <option value="">Автоматически по отделу и этапу сделки</option>
            {scripts.map(s=><option key={s.id} value={s.id}>{[s.departmentName,s.name].filter(Boolean).join(' · ')}</option>)}
          </select>
        </label>
        <label className="flex gap-2"><input type="checkbox" checked={draft.auto} onChange={e=>setDraft({...draft,auto:e.target.checked})}/>Разрешить автоматические подсказки по репликам клиента</label>
        {editable ? <button className={button} disabled={!changed} onClick={()=>submit(true)}>Сохранить</button> : <p>Настройки меняет руководитель или администратор.</p>}
      </fieldset>
      <div className="space-y-4 rounded-2xl bg-slate-50 p-5">
        <h3 className="text-base font-semibold">Проверить подсказку</h3>
        <input aria-label="Номер сделки Битрикс24" placeholder="Номер сделки Битрикс24 (необязательно)" className="w-full rounded-xl border p-3" value={deal} disabled={busy} onChange={e=>setDeal(e.target.value.replace(/\D/g,"").slice(0,16))}/>
        <textarea disabled={busy} aria-label="Реплика клиента" className="w-full rounded-xl border p-3" rows={3} value={phrase} maxLength={900} onChange={e=>setPhrase(e.target.value)}/>
        <button className={button} disabled={!saved?.enabled || changed || busy || !phrase.trim()} onClick={()=>submit(false)}>Получить ответ</button>
        {(!saved?.enabled || changed) && <p>Для проверки включите помощника и сохраните настройки.</p>}
        <p className="whitespace-pre-line break-words" aria-live="polite">{reply}</p>
      </div>
    </div>
    <p role="status">{busy ? 'Выполняем запрос…' : message}</p>
    <div className="space-y-2 rounded-2xl border p-5">
      <h3 className="font-semibold">Подключение в Chrome и Яндекс Браузере</h3>
      <p>{audio ? 'Локальное распознавание GigaSTT. Проверьте звук на тестовом звонке.' : 'Доступен ручной ввод. Для звука настройте SELFHOSTED_STT_URL на сервере.'}</p>
      <p>Распакуйте архив. На странице chrome://extensions включите режим разработчика и загрузите распакованную папку. Войдите в панели расширения по почте и паролю учётной записи «Единой среды» с доступом к аналитике.</p>
      <p>В карточке Битрикс24 нажмите значок расширения. Перед запуском согласуйте обработку разговора с участниками. Завершайте сеанс после каждого звонка.</p>
    </div>
  </section>;
}
