'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen, Bell, Building2, Camera, CalendarDays, ChevronRight, ListChecks,
  BarChart3, ExternalLink, FileText, Home, ListFilter, PhoneCall, Search as SearchIcon, ScrollText, SlidersHorizontal, Sparkles, Trash2, UserRound, Video, X,
} from 'lucide-react';
import LiveAssistant from './LiveAssistant';
import MeetingsView from '@/components/admin/ai-sales/MeetingsView';
import MeetingTypesSettings from '@/components/admin/ai-sales/MeetingTypesSettings';
import NotifyRulesSettings from '@/components/admin/ai-sales/NotifyRulesSettings';
import KeywordRulesSettings from '@/components/admin/ai-sales/KeywordRulesSettings';
import { Spinner, LoadingBlock } from '@/components/admin/ui/Spinner';
import { Select } from '@/components/admin/ui/Select';
import { Modal, SettingsRow } from '@/components/admin/ui/Modal';
import { ScrollX } from '@/components/admin/ui/ScrollX';
import { ExcelIcon } from '@/components/admin/ui/FileIcons';
import { DatePicker } from '@/components/admin/ui/DatePicker';
import { STAGE_LABEL as DEAL_STAGE_LABEL_UI, ALL_STAGES } from '@/lib/ai/dealStages';
import { getStagePromptBlock } from '@/lib/ai/prompts/dealStagePrompts';
import { BRIEF_COMPOSE_PROMPT_DEFAULT, BRIEF_SEARCH_PROMPT_DEFAULT } from '@/lib/ai/prompts/briefPrompts';
/** Название этапа воронки по ключу (строка из API — не сужена до StageKey на фронте). */
const stageLabelOf = (key: string): string => (DEAL_STAGE_LABEL_UI as Record<string, string>)[key] || key;
const PIPELINE_LABEL_UI: Record<string, string> = { lead: 'Лид', sales: 'Отдел продаж', service: 'Обслуживание сервиса', project: 'Управление проектами', unknown: 'не распознано' };

/* Раздел «AI Продажи» админ-панели: дашборд, звонки, карточка звонка.
   Данные — из /api/ai-sales/*. Стиль — фирменный (#029cda), Tailwind. */

type View = 'dashboard' | 'signals' | 'trends' | 'calls' | 'search' | 'deals' | 'insights' | 'checklists' | 'followups' | 'managers' | 'tags' | 'settings' | 'lost' | 'departments' | 'prompts' | 'notifyRules' | 'keywordRules' | 'scripts' | 'qc' | 'kb' | 'live' | 'assistant' | 'triggers' | 'briefs' | 'meetings' | 'meetingSetup';
export type NavTarget = { tab: 'ai-deals' | 'ai-calls' | 'ai-signals'; temperature?: string; tag?: string };

const fmtDur = (sec: number | null) => {
  if (sec == null) return '—';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
};

const pluralCalls = (n: number) => {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'звонок';
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return 'звонка';
  return 'звонков';
};

const TEMP_BADGE: Record<string, string> = {
  HOT: 'bg-red-100 text-red-700',
  WARM: 'bg-amber-100 text-amber-700',
  COLD: 'bg-sky-100 text-sky-700',
};

const TEMP_LABEL: Record<string, string> = {
  HOT: 'Горячий', WARM: 'Тёплый', COLD: 'Холодный',
};
/** Русская подпись температуры (для бейджей вместо HOT/WARM/COLD). */
const tempRu = (t: string | null | undefined) => (t ? (TEMP_LABEL[t] || t) : '');

const TEMP_RANK: Record<string, number> = { HOT: 3, WARM: 2, COLD: 1 };
/** «Общая» температура группы — самая горячая из присутствующих. */
function hottestTemp(temps: Array<string | null>): string | null {
  let best: string | null = null; let bestRank = 0;
  for (const t of temps) {
    const r = t ? (TEMP_RANK[t] || 0) : 0;
    if (r > bestRank) { bestRank = r; best = t; }
  }
  return best;
}
const sumNums = (ns: Array<number | null>) => {
  let s = 0, has = false;
  for (const n of ns) if (typeof n === 'number') { s += n; has = true; }
  return has ? s : null;
};
const maxNum = (ns: Array<number | null>) => {
  let m: number | null = null;
  for (const n of ns) if (typeof n === 'number') m = m === null ? n : Math.max(m, n);
  return m;
};

const CALL_TYPE_LABEL: Record<string, string> = {
  first_contact: 'Первичный контакт', discovery: 'Выявление потребности',
  presentation: 'Презентация', demo: 'Демонстрация', negotiation: 'Переговоры',
  follow_up: 'Перезвон/дожим', clarification: 'Уточнение', closing: 'Закрытие',
  support: 'Поддержка', system_touch: 'Системное касание', other: 'Другое',
};

/** Русские подписи причин отложенного спроса (18 пунктов из воронки РОП). */
const DEFERRED_REASON_LABEL: Record<string, string> = {
  contract_on_approval: 'Контракт/КП на согласовании',
  no_money_interested: 'Денег нет, но интерес есть',
  no_money_no_interest: 'Денег нет, интереса нет',
  pending_leadership_review: 'На рассмотрении у главы/руководителя',
  duma_1_month: 'Дума — решение через 1 месяц',
  duma_3_months: 'Дума — решение через 3 месяца',
  duma_6_months: 'Дума — решение через 6 месяцев',
  budget_next_year: 'Закладывают бюджет на следующий год',
  needs_push_from_above: 'Нужен «пинок» главе от вышестоящего руководства',
  not_priority: 'Наша услуга не первоочередная',
  merger_2027: 'Объединение СП в округ в 2027 году',
  merger_2028: 'Объединение СП в округ в 2028 году',
  too_expensive: 'Очень дорого',
  monitoring_market: 'Мониторят рынок',
  concerned_about_prolongation: 'Смущает наличие пролонгации',
  has_regional_system: 'Уже есть региональная система',
  has_competitor_system: 'Есть система конкурентов',
  own_reason: 'Свой вариант',
};

/** Русские подписи типов триггера (§ системные касания / заявка получена). */
const TRIGGER_TYPE_LABEL_UI: Record<string, string> = {
  prosecutor_order: 'Предписание прокуратуры/контролирующего органа',
  superior_instruction: 'Поручение вышестоящего органа/руководства',
  new_legislation: 'Новое/изменившееся законодательство',
  leadership_change: 'Сменился глава/руководитель',
  budget_prepared: 'Появился/заложен бюджет',
  municipal_program: 'Включение в программу/нацпроект',
  procurement_planned: 'В плане закупок появилась позиция',
  competitor_contract_ending: 'Заканчивается контракт с конкурентом',
  media_complaint: 'Жалобы/резонанс в СМИ',
  merger_completed: 'Завершилось объединение СП в округ',
  audit_or_inspection: 'Проверка/аудит выявили проблему',
  other: 'Другой триггер',
  none: 'Триггер не выявлен',
};

const CONTRACT_STATUS_LABEL: Record<string, string> = {
  not_received: 'Не получен', received_not_reviewed: 'Получен, не рассмотрен',
  on_approval: 'На согласовании', has_remarks: 'Есть замечания',
  awaiting_edits: 'Ожидаются правки', approved: 'Согласован',
  ready_to_sign: 'Готов к подписанию', signed: 'Подписан', other: 'Другое',
};

const PAYMENT_STATUS_LABEL: Record<string, string> = {
  unpaid: 'Не оплачено', partially_paid: 'Оплачено частично', paid: 'Оплачено', overdue: 'Просрочено',
};

const STATUS_LABEL: Record<string, string> = {
  PENDING: 'В очереди', DOWNLOADING: 'Скачивание', TRANSCRIBING: 'Транскрибация',
  TRANSCRIBED: 'Расшифрован', ANALYZING: 'Анализ', COMPLETED: 'Готово',
  FAILED: 'Ошибка', RETRY_PENDING: 'Повтор', NO_RECORDING: 'Нет записи',
};

function Kpi({ label, value, sub, onClick, tall = false }: { label: string; value: React.ReactNode; sub?: string; onClick?: () => void; tall?: boolean }) {
  const cls = "bg-[var(--es-tile)] rounded-3xl p-5 text-left w-full" + (tall ? " min-h-[132px] flex flex-col justify-between" : "") + (onClick ? " hover:bg-[#029cda]/10 transition cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#029cda]" : "");
  const inner = (
    <>
      <p className="text-sm text-gray-600">{label}</p>
      <p className="text-2xl font-semibold text-gray-900 mt-1">{value}</p>
      {sub && <p className="text-xs text-gray-500 mt-1">{sub}</p>}
    </>
  );
  return onClick ? <button type="button" onClick={onClick} className={cls}>{inner}</button> : <div className={cls}>{inner}</div>;
}

/* ─────────── Фильтр периода (общий для всех вкладок) ─────────── */
interface Period { from: string | null; to: string | null }
const NO_PERIOD: Period = { from: null, to: null };

function dayStr(offset = 0): string {
  const d = new Date(); d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
}
function presetRange(key: string): Period {
  if (key === 'today') return { from: dayStr(0), to: dayStr(0) };
  if (key === 'week') return { from: dayStr(-6), to: dayStr(0) };
  if (key === 'month') return { from: dayStr(-29), to: dayStr(0) };
  return NO_PERIOD;
}
const periodQS = (p: Period) => {
  const qs = new URLSearchParams();
  if (p.from) qs.set('from', p.from);
  if (p.to) qs.set('to', p.to);
  return qs;
};

/** Ключ пресета, соответствующий текущему периоду (для подсветки кнопки). */
function keyForPeriod(p: Period): string {
  if (!p.from && !p.to) return 'all';
  for (const k of ['today', 'week', 'month']) {
    const r = presetRange(k);
    if (r.from === p.from && r.to === p.to) return k;
  }
  return 'custom';
}

/* Период по умолчанию — «Сегодня», общий для всех вкладок и сохраняется
   при переходах туда-обратно (модульная переменная переживает размонтирование). */
let sharedPeriod: Period = presetRange('today');
const periodListeners = new Set<() => void>();
function usePersistentPeriod(): [Period, (p: Period) => void] {
  const [period, setState] = useState<Period>(() => sharedPeriod);
  useEffect(() => {
    const l = () => setState(sharedPeriod);
    periodListeners.add(l);
    return () => { periodListeners.delete(l); };
  }, []);
  const setPeriod = useCallback((p: Period) => { sharedPeriod = p; periodListeners.forEach((f) => f()); }, []);
  return [period, setPeriod];
}

/* Фильтры звонков и счётчик живут вне экрана «Звонки»: кнопка-фильтр и бейдж
   вкладки находятся в шапке раздела. */
interface CallFilters { department: string; manager: string; temp: string; status: string; tag: string }
const NO_CALL_FILTERS: CallFilters = { department: '', manager: '', temp: '', status: '', tag: '' };
let sharedCallFilters: CallFilters = NO_CALL_FILTERS;
let sharedCallsTotal: number | null = null;
const callStoreListeners = new Set<() => void>();
const notifyCallStore = () => callStoreListeners.forEach((f) => f());
const setCallFilters = (p: Partial<CallFilters>) => { sharedCallFilters = { ...sharedCallFilters, ...p }; notifyCallStore(); };
const setCallsTotal = (n: number) => { if (sharedCallsTotal !== n) { sharedCallsTotal = n; notifyCallStore(); } };
function useCallStore() {
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    callStoreListeners.add(l);
    return () => { callStoreListeners.delete(l); };
  }, []);
  // setFilters/setTotal — модульные функции с постоянной ссылкой (безопасно в deps эффектов).
  return { filters: sharedCallFilters, total: sharedCallsTotal, setFilters: setCallFilters, setTotal: setCallsTotal };
}

/** Период сворачивается в иконку-календарь; раскрывается попап с пресетами и датами. */
function PeriodBar({ value, onChange, center = false, iconOnly = false }: { value: Period; onChange: (p: Period) => void; center?: boolean; iconOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const active = keyForPeriod(value);
  const presets = [['today', 'Сегодня'], ['week', 'Неделя'], ['month', 'Месяц']] as const;
  const activeLabel = active === 'all'
    ? 'Всё время'
    : (presets.find(([k]) => k === active)?.[1]
      ?? (value.from || value.to ? `${value.from || '…'} — ${value.to || '…'}` : 'Период'));

  return (
    <div className={`relative inline-block ${center ? '' : 'mb-4'}`} ref={ref}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        title={activeLabel} aria-label={`Период: ${activeLabel}`}
        className={iconOnly
          ? 'relative size-11 grid place-items-center rounded-2xl bg-[#F6F7F9] text-[#1b2a4a] hover:bg-gray-100 transition'
          : 'flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#F6F7F9] text-sm text-[#1b2a4a] hover:bg-gray-100 transition'}>
        <CalendarDays className={iconOnly ? 'w-5 h-5' : 'w-4 h-4 text-gray-500'} />
        {!iconOnly && activeLabel}
        {iconOnly && active !== 'today' && <span className="absolute top-2 right-2 size-2 rounded-full bg-[#029cda]" />}
      </button>
      {open && (
        <div className={`absolute z-30 mt-2 ${center ? 'left-1/2 -translate-x-1/2' : 'left-0'} bg-white border border-gray-200 rounded-xl shadow-xl p-3 w-[300px] max-w-[90vw] space-y-3`}>
          <div className="flex flex-wrap gap-2">
            {presets.map(([key, label]) => (
              <button key={key} onClick={() => { onChange(presetRange(key)); setOpen(false); }}
                className={`px-3 py-1.5 rounded-xl text-sm transition ${active === key ? 'bg-[#029cda] text-white' : 'border border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
                {label}
              </button>
            ))}
            <button onClick={() => { onChange(NO_PERIOD); setOpen(false); }}
              className={`px-3 py-1.5 rounded-xl text-sm transition ${active === 'all' ? 'bg-[#029cda] text-white' : 'border border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
              Всё
            </button>
          </div>
          <div className="flex items-center gap-2">
            <DatePicker value={value.from || ''} max={value.to || undefined} placeholder="с даты" className="flex-1"
              onChange={(v) => onChange({ from: v || null, to: value.to })} />
            <span className="text-gray-400 text-sm">—</span>
            <DatePicker value={value.to || ''} min={value.from || undefined} placeholder="по дату" className="flex-1"
              onChange={(v) => onChange({ from: value.from, to: v || null })} />
          </div>
        </div>
      )}
    </div>
  );
}

/** Кнопка выгрузки отчёта РОПа (менеджеры + сводка отдела) в .xlsx за период. */
function ExportButton({ period }: { period: Period }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = async () => {
    setBusy(true); setErr('');
    try {
      const r = await fetch(`/api/ai-sales/export?${periodQS(period)}`);
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'Ошибка экспорта'); }
      const blob = await r.blob();
      const cd = r.headers.get('Content-Disposition') || '';
      const m = cd.match(/filename\*=UTF-8''([^;]+)/);
      const name = m ? decodeURIComponent(m[1]) : 'Отчет-продажи.xlsx';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setBusy(false); }
  };
  return (
    <div className="flex items-center gap-2">
      {err && <span className="text-xs text-red-600">{err}</span>}
      <button onClick={run} disabled={busy}
        className="px-3 py-2 rounded-xl text-sm border border-gray-300 text-gray-700 hover:border-[#029cda] hover:text-[#029cda] disabled:opacity-50 inline-flex items-center gap-2">
        {busy && <Spinner />}<ExcelIcon />Экспорт в Excel
      </button>
    </div>
  );
}

/* ─────────── Дашборд ─────────── */
interface Dash {
  calls: { total: number; analyzed: number; avgDurationSec: number | null; avgDealScore: number | null; avgManagerScore: number | null };
  temperature: { hot: number; warm: number; cold: number };
  attention: { withoutNextStep: number; failed: number };
  queue: { pending: number; running: number; failed: number; retry: number };
}

function Dashboard({ onNavigate }: { onNavigate?: (t: NavTarget) => void }) {
  const [data, setData] = useState<Dash | null>(null);
  const [err, setErr] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [queueTick, setQueueTick] = useState(0);
  const [period] = usePersistentPeriod();

  const load = useCallback(async () => {
    setErr('');
    try {
      const r = await fetch(`/api/ai-sales/dashboard?${periodQS(period)}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setData(j);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Ошибка');
    }
  }, [period]);

  useEffect(() => { load(); }, [load]);

  const sync = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await fetch('/api/ai-sales/sync?entity=all', { method: 'POST' });
      const j = await r.json();
      setMsg(r.ok ? 'Синхронизация поставлена в очередь' : (j.error || 'Ошибка'));
      setQueueTick((t) => t + 1);
    } finally { setBusy(false); }
  };

  const drain = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await fetch('/api/ai-sales/jobs/drain', { method: 'POST' });
      const j = await r.json();
      const rep = j.report || {};
      setMsg(r.ok
        ? `Взято ${rep.claimed ?? 0}, выполнено ${rep.completed ?? 0}, ошибок ${rep.failed ?? 0}${rep.reaped ? `, восстановлено ${rep.reaped}` : ''}`
        : (j.error || 'Ошибка'));
      load();
      setQueueTick((t) => t + 1);
    } finally { setBusy(false); }
  };

  const [queueOpen, setQueueOpen] = useState(false);

  if (err) return <div className="p-4 bg-red-50 text-red-700 rounded-xl">{err}</div>;
  if (!data) return <LoadingBlock />;

  return (
    <div>
      <div className="max-w-[720px] mx-auto space-y-8">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Kpi tall label="Звонки" value={data.calls.total} onClick={onNavigate ? () => onNavigate({ tab: 'ai-calls' }) : undefined} />
          <Kpi tall label="Средняя длительность" value={fmtDur(data.calls.avgDurationSec)} />
          <Kpi tall label="Ср. оценка менеджера" value={data.calls.avgManagerScore != null ? `${data.calls.avgManagerScore}/10` : '—'} />
          <Kpi tall label="Ср. оценка сделки" value={data.calls.avgDealScore != null ? `${data.calls.avgDealScore}/100` : '—'} />
        </div>

        <div>
          <h3 className="text-xl font-semibold text-[#1b2a4a] mb-1">Сделки</h3>
          <p className="text-sm text-gray-500 mb-4">Показывается уровень готовности к покупке или заказу услуги</p>
          <div className="grid grid-cols-3 gap-3">
            <TempTile emoji="🔥" value={data.temperature.hot} label="Горячие" borderClass="border-red-400"
              onClick={onNavigate ? () => onNavigate({ tab: 'ai-deals', temperature: 'HOT' }) : undefined} />
            <TempTile emoji="☀️" value={data.temperature.warm} label="Тёплые" borderClass="border-amber-300"
              onClick={onNavigate ? () => onNavigate({ tab: 'ai-deals', temperature: 'WARM' }) : undefined} />
            <TempTile emoji="❄️" value={data.temperature.cold} label="Холодные" borderClass="border-sky-400"
              onClick={onNavigate ? () => onNavigate({ tab: 'ai-deals', temperature: 'COLD' }) : undefined} />
          </div>
        </div>

        <button type="button" onClick={() => setQueueOpen(true)}
          className="w-full flex items-center gap-3 px-4 py-3.5 bg-white rounded-xl border border-gray-100 hover:border-[#029cda]/40 hover:bg-[#FAFDFF] transition text-left">
          <span className="shrink-0 size-10 rounded-2xl bg-[var(--es-tile)] grid place-items-center text-[#1b2a4a]">
            <ListChecks className="w-5 h-5" />
          </span>
          <span className="flex-1 text-sm font-medium text-[#1b2a4a]">Очередь обработки транскрибации</span>
          <ChevronRight className="w-4 h-4 text-gray-300" />
        </button>
      </div>

      {queueOpen && (
        <Modal title="Очередь обработки" onClose={() => setQueueOpen(false)} maxWidth="max-w-xl">
          <div className="flex flex-wrap gap-2">
            <button onClick={sync} disabled={busy}
              className="px-3 py-2 rounded-xl text-sm bg-[#029cda] text-white disabled:opacity-50">
              Синхронизировать Bitrix
            </button>
            <button onClick={drain} disabled={busy}
              className="px-3 py-2 rounded-xl text-sm border border-gray-300 text-gray-700 disabled:opacity-50">
              Обработать очередь
            </button>
          </div>
          {msg && <div className="p-3 bg-blue-50 text-blue-800 rounded-xl text-sm">{msg}</div>}
          <QueuePanel refreshSignal={queueTick} />
        </Modal>
      )}
    </div>
  );
}

/** Плитка температуры сделки (горячие/тёплые/холодные) — крупная эмодзи-иконка + число. */
function TempTile({ emoji, value, label, borderClass, onClick }: {
  emoji: string; value: number; label: string; borderClass: string; onClick?: () => void;
}) {
  const Comp = onClick ? 'button' : 'div';
  return (
    <div className="flex flex-col items-center gap-1.5 min-w-0">
      <Comp type={onClick ? 'button' : undefined} onClick={onClick}
        className={`relative overflow-hidden w-full h-20 rounded-3xl bg-[var(--es-tile)] border-2 ${borderClass} flex items-center justify-center transition ${onClick ? 'hover:bg-white cursor-pointer' : ''}`}>
        <span className="text-2xl font-semibold text-gray-900">{value}</span>
        <span className="absolute right-1.5 -bottom-1 text-5xl leading-none select-none" aria-hidden>{emoji}</span>
      </Comp>
      <span className="text-xs font-medium text-gray-700">{label}</span>
    </div>
  );
}

/* ─────────── Панель очереди обработки ─────────── */
const JOB_TYPE_LABELS: Record<string, string> = {
  'bitrix.sync': 'Синхронизация Bitrix',
  'call.ingest': 'Загрузка звонка',
  'call.transcribe': 'Транскрибация',
  'call.diarize': 'Диаризация',
  'call.roles': 'Разметка ролей',
  'call.analyze': 'ИИ-анализ звонка',
  'deal.analyze': 'Анализ сделки',
  'manager.analyze': 'Анализ менеджера',
  'ai.report': 'Формирование отчёта',
  'followup.check': 'Проверка обещаний',
};
const jobLabel = (t: string) => JOB_TYPE_LABELS[t] || t;

function jobRef(payload: Record<string, unknown>): string {
  const p = payload || {};
  if (p.callId) return `звонок ${String(p.callId).slice(0, 8)}`;
  if (p.dealId) return `сделка ${p.dealId}`;
  if (p.managerId) return `менеджер ${p.managerId}`;
  if (p.entity) return String(p.entity);
  return '';
}

interface QueueJobT {
  id: string; type: string; status: string; attempts: number; maxAttempts: number;
  payload: Record<string, unknown>; lastError: string | null; runAfter: string; updatedAt: string;
}
interface QueueDetailsT {
  stats: { pending: number; running: number; failed: number; retry: number };
  running: QueueJobT[]; pending: QueueJobT[]; failed: QueueJobT[];
  byType: { type: string; count: number }[];
}

function StatChip({ label, value, tone }: { label: string; value: number; tone: 'run' | 'wait' | 'err' }) {
  const cls = tone === 'err'
    ? (value > 0 ? 'bg-red-50 text-red-700 border-red-200' : 'bg-white text-gray-400 border-gray-200')
    : tone === 'run'
      ? (value > 0 ? 'bg-[#029cda]/10 text-[#029cda] border-[#029cda]/20' : 'bg-white text-gray-400 border-gray-200')
      : (value > 0 ? 'bg-white text-gray-700 border-gray-200' : 'bg-white text-gray-400 border-gray-200');
  return (
    <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-sm ${cls}`}>
      {label}: <b>{value}</b>
    </span>
  );
}

function QueuePanel({ refreshSignal }: { refreshSignal?: number }) {
  const [q, setQ] = useState<QueueDetailsT | null>(null);
  const [err, setErr] = useState('');
  const [openErrors, setOpenErrors] = useState(false);
  const [purgeDays, setPurgeDays] = useState('1');
  const [purging, setPurging] = useState(false);
  const [purgeMsg, setPurgeMsg] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/ai-sales/jobs/queue');
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setQ(j); setErr('');
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
  }, []);

  useEffect(() => { load(); }, [load, refreshSignal]);

  const purge = async () => {
    const label = purgeDays === '0' ? 'ВСЕ записи об ошибках' : `записи об ошибках старше ${purgeDays} дн.`;
    if (!window.confirm(`Удалить ${label}? Это необратимо; ожидающие и выполняющиеся задачи не затрагиваются.`)) return;
    setPurging(true); setPurgeMsg('');
    try {
      const r = await fetch(`/api/ai-sales/jobs/queue?olderThanDays=${purgeDays}`, { method: 'DELETE' });
      const j = await r.json();
      setPurgeMsg(r.ok ? `Удалено записей: ${j.deleted}` : (j.error || 'Ошибка'));
      if (r.ok) load();
    } catch (e) { setPurgeMsg(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setPurging(false); }
  };

  // Автообновление, пока есть активность в очереди.
  useEffect(() => {
    if (!q) return;
    const active = q.stats.running > 0 || q.stats.pending > 0 || q.stats.retry > 0;
    if (!active) return;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [q, load]);

  return (
    <div className="bg-[#F6F7F9] rounded-xl p-5">
      <div className="flex items-center justify-between mb-3">
        <p className="text-sm font-semibold text-gray-700">Очередь обработки</p>
        <button onClick={load} className="text-xs text-[#029cda] hover:underline">Обновить</button>
      </div>

      {err && <div className="text-sm text-red-600 mb-2">{err}</div>}
      {!q ? <LoadingBlock /> : (
        <>
          <div className="flex flex-wrap gap-2 mb-4">
            <StatChip label="Выполняется" value={q.stats.running} tone="run" />
            <StatChip label="В очереди" value={q.stats.pending} tone="wait" />
            <StatChip label="Повтор" value={q.stats.retry} tone="wait" />
            <StatChip label="Ошибки" value={q.stats.failed} tone="err" />
          </div>

          <div className="mb-4">
            <p className="text-xs font-semibold text-gray-500 uppercase mb-2">Сейчас обрабатывается</p>
            {q.running.length === 0 ? (
              <p className="text-sm text-gray-400">— нет активных задач</p>
            ) : (
              <ul className="space-y-1.5">
                {q.running.map((j) => (
                  <li key={j.id} className="flex items-center gap-2 text-sm text-gray-700">
                    <Spinner size={14} />
                    <span className="font-medium">{jobLabel(j.type)}</span>
                    {jobRef(j.payload) && <span className="text-gray-500">· {jobRef(j.payload)}</span>}
                    {j.attempts > 1 && <span className="text-xs text-gray-400">попытка {j.attempts}/{j.maxAttempts}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="mb-4">
            <p className="text-xs font-semibold text-gray-500 uppercase mb-2">В очереди</p>
            {q.byType.length === 0 ? (
              <p className="text-sm text-gray-400">— очередь пуста</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {q.byType.map((t) => (
                  <span key={t.type} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white border border-gray-200 text-sm text-gray-700">
                    {jobLabel(t.type)} <b className="text-[#029cda]">{t.count}</b>
                  </span>
                ))}
              </div>
            )}
          </div>

          {q.failed.length === 0 && purgeMsg && <p className="text-xs text-gray-500">{purgeMsg}</p>}
          {q.failed.length > 0 && (
            <div>
              <button onClick={() => setOpenErrors((v) => !v)} className="text-xs font-semibold text-red-600 uppercase mb-2 flex items-center gap-1">
                Ошибки ({q.failed.length}) <span className="text-[10px]">{openErrors ? '▲' : '▼'}</span>
              </button>
              {openErrors && (
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <Select value={purgeDays} onChange={setPurgeDays} className="w-[190px]" ariaLabel="Какие ошибки очистить"
                    options={[{ value: '1', label: 'Старше 1 дня' }, { value: '7', label: 'Старше 7 дней' }, { value: '30', label: 'Старше 30 дней' }, { value: '0', label: 'Все ошибки' }]} />
                  <button type="button" onClick={purge} disabled={purging}
                    className="px-3 py-2 rounded-xl text-sm border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50">{purging ? 'Очищаю…' : 'Очистить ошибки'}</button>
                  {purgeMsg && <span className="text-xs text-gray-500">{purgeMsg}</span>}
                </div>
              )}
              {openErrors && (
                <ul className="space-y-2">
                  {q.failed.map((j) => (
                    <li key={j.id} className="text-sm bg-white border border-red-100 rounded-xl p-2.5">
                      <div className="flex items-center gap-2 text-gray-700">
                        <span className="font-medium">{jobLabel(j.type)}</span>
                        {jobRef(j.payload) && <span className="text-gray-500">· {jobRef(j.payload)}</span>}
                        <span className="text-xs text-gray-400 ml-auto">{new Date(j.updatedAt).toLocaleString('ru-RU')}</span>
                      </div>
                      {j.lastError && <p className="text-xs text-red-600 mt-1 break-words">{j.lastError}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ─────────── Список звонков ─────────── */
interface CallItem {
  id: string; startedAt: string | null; managerName: string | null; companyTitle: string | null;
  phone: string | null;
  bitrixDealId: string | null; dealUrl: string | null; durationSec: number | null; product: string | null;
  dealScore: number | null; managerScore: number | null; temperature: string | null;
  resultType: string | null; nextStep: string | null; status: string;
  dealStageKey: string | null; dealStageLabel: string | null; callType: string | null; dealTitle?: string | null;
}

/* Счётчик брифов с новыми триггерами, которые ещё не открывали (бейдж вкладки «Брифы»). */
let sharedBriefsUnseen = 0;
const briefsListeners = new Set<() => void>();
const setBriefsUnseen = (n: number) => { if (n !== sharedBriefsUnseen) { sharedBriefsUnseen = n; briefsListeners.forEach((f) => f()); } };
function useBriefsUnseen(): number {
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    briefsListeners.add(l);
    return () => { briefsListeners.delete(l); };
  }, []);
  return sharedBriefsUnseen;
}

/** Размер порции списка звонков; следующие подгружаются кнопкой «Показать ещё». */
const CALLS_PAGE = 100;

function Calls({ initialTemperature, initialTag }: { initialTemperature?: string; initialTag?: string }) {
  const [items, setItems] = useState<CallItem[]>([]);
  const { filters, setFilters, setTotal: publishTotal } = useCallStore();
  const { temp, status, tag, manager, department } = filters;
  const [period] = usePersistentPeriod();
  const [sort, setSort] = useState<'asc' | 'desc'>('desc');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [total, setTotal] = useState(0);

  // Переход с главной (плитка температуры / тег) задаёт фильтр при открытии.
  useEffect(() => {
    if (initialTemperature !== undefined || initialTag !== undefined) {
      setFilters({ temp: initialTemperature || '', tag: initialTag || '' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTemperature, initialTag]);

  const buildQs = useCallback((offset: number) => {
    const qs = periodQS(period);
    if (temp) qs.set('temperature', temp);
    if (status) qs.set('status', status);
    if (tag) qs.set('tag', tag);
    if (manager) qs.set('manager', manager);
    if (department) qs.set('department', department);
    qs.set('sort', sort);
    qs.set('limit', String(CALLS_PAGE));
    if (offset) qs.set('offset', String(offset));
    return qs;
  }, [temp, status, tag, manager, department, period, sort]);

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const r = await fetch(`/api/ai-sales/calls?${buildQs(0)}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setItems(j.items); setTotal(j.total); publishTotal(j.total);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Ошибка');
    } finally { setLoading(false); }
  }, [buildQs, publishTotal]);

  const loadMore = async () => {
    setLoadingMore(true); setErr('');
    try {
      const r = await fetch(`/api/ai-sales/calls?${buildQs(items.length)}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setItems((prev) => [...prev, ...j.items]); setTotal(j.total);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Ошибка');
    } finally { setLoadingMore(false); }
  };

  useEffect(() => { load(); }, [load]);

  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [expandedCall, setExpandedCall] = useState<string | null>(null);
  const toggleGroup = (key: string) => setExpandedGroups((prev) => {
    const n = new Set(prev); if (n.has(key)) n.delete(key); else n.add(key); return n;
  });
  const toggleCall = (id: string) => setExpandedCall((prev) => (prev === id ? null : id));

  // Группировка по сделке (иначе по номеру) — все звонки одного клиента вместе,
  // со счётчиком за выбранный период.
  const groups = useMemo(() => {
    const map = new Map<string, CallItem[]>();
    for (const c of items) {
      const key = c.bitrixDealId ? `deal:${c.bitrixDealId}` : c.phone ? `phone:${c.phone}` : `call:${c.id}`;
      const arr = map.get(key); if (arr) arr.push(c); else map.set(key, [c]);
    }
    const byDateDesc = (a: CallItem, b: CallItem) => (b.startedAt || '').localeCompare(a.startedAt || '');
    const out = [...map.entries()].map(([key, calls]) => {
      const sorted = [...calls].sort(byDateDesc);
      return {
        key, calls: sorted, count: sorted.length,
        client: sorted.find((c) => c.companyTitle)?.companyTitle ?? null,
        phone: sorted.find((c) => c.phone)?.phone ?? null,
        manager: sorted.find((c) => c.managerName)?.managerName ?? null,
        // Агрегаты по группе:
        temp: hottestTemp(sorted.map((c) => c.temperature)),                    // самая горячая
        latest: sorted[0]?.startedAt ?? null,                                    // дата последнего
        status: sorted[0]?.status ?? null,                                       // статус последнего
        duration: sumNums(sorted.map((c) => c.durationSec)),                     // сумма длительностей
        product: sorted.find((c) => c.product && c.product.trim())?.product ?? null, // первый заполненный
        dealScore: maxNum(sorted.map((c) => c.dealScore)),                       // максимальный score
        managerScore: maxNum(sorted.map((c) => c.managerScore)),                 // максимальные баллы
        stageLabel: sorted[0]?.dealStageLabel ?? null,                           // этап на момент последнего звонка
      };
    });
    out.sort((a, b) => sort === 'desc'
      ? (b.latest || '').localeCompare(a.latest || '')
      : (a.latest || '').localeCompare(b.latest || ''));
    return out;
  }, [items, sort]);

  return (
    <div>
      {tag && (
        <div className="mb-3">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-sm bg-[#029cda]/10 text-[#029cda]">
            тег: {tag}
            <button onClick={() => setFilters({ tag: '' })} title="Сбросить фильтр" className="text-[#029cda] hover:text-red-500"><X className="w-4 h-4" /></button>
          </span>
        </div>
      )}
      {err && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-xl text-sm">{err}</div>}
      {loading ? <LoadingBlock /> : (
        <ScrollX className="bg-white rounded-2xl border border-gray-100">
          <table className="min-w-full text-sm">
            <thead className="bg-[#F6F7F9] text-gray-600">
              <tr>
                <th className="text-left font-medium px-2 py-2 whitespace-nowrap cursor-pointer select-none hover:text-[#029cda]"
                    onClick={() => setSort((s) => (s === 'desc' ? 'asc' : 'desc'))}>
                  Дата {sort === 'desc' ? '↓' : '↑'}
                </th>
                {['Менеджер', 'Клиент', 'Этап', 'Длит.', 'Продукт', 'Оц. сделки', 'Оц. менеджера', 'Темп.', 'Статус'].map((h) => (
                  <th key={h} className="text-left font-medium px-2 py-2 whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            {groups.length === 0 ? (
              <tbody><tr><td colSpan={10} className="px-3 py-8 text-center text-gray-400">Звонков нет за выбранный период.</td></tr></tbody>
            ) : groups.map((g) => {
              const single = g.count === 1;
              const one = g.calls[0];
              const groupOpen = single ? expandedCall === one.id : expandedGroups.has(g.key);
              const tempBadge = (t: string | null) => t
                ? <span className={`px-2 py-0.5 rounded-full text-xs ${TEMP_BADGE[t] || ''}`}>{tempRu(t)}</span> : '—';
              return (
                <tbody key={g.key} className="border-t border-gray-100">
                  {/* Строка-группа */}
                  <tr onClick={() => single ? toggleCall(one.id) : toggleGroup(g.key)}
                    className="hover:bg-sky-50/60 cursor-pointer">
                    <td className="px-2 py-2 whitespace-nowrap">
                      <span className="text-gray-400 mr-1">{groupOpen ? '▾' : '▸'}</span>
                      {single
                        ? (one.startedAt ? new Date(one.startedAt).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' }) : '—')
                        : <span className="font-medium text-[#029cda]">{g.count} {pluralCalls(g.count)}</span>}
                    </td>
                    <td className="px-2 py-2">{g.manager || '—'}</td>
                    <td className="px-2 py-2">
                      <div>{g.client || '—'}</div>
                      {g.phone && <div className="text-xs text-gray-400">{g.phone}</div>}
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap text-xs text-gray-600">{(single ? one.dealStageLabel : g.stageLabel) || '—'}</td>
                    <td className="px-2 py-2">{fmtDur(single ? one.durationSec : g.duration)}</td>
                    <td className="px-2 py-2">{(single ? one.product : g.product) || '—'}</td>
                    <td className="px-2 py-2 font-medium">{(single ? one.dealScore : g.dealScore) ?? '—'}</td>
                    <td className="px-2 py-2">{(single ? one.managerScore : g.managerScore) ?? '—'}</td>
                    <td className="px-2 py-2">{tempBadge(single ? one.temperature : g.temp)}</td>
                    <td className="px-2 py-2 whitespace-nowrap text-gray-600">
                      {single ? (STATUS_LABEL[one.status] || one.status) : (
                        <div>
                          <div>{g.status ? (STATUS_LABEL[g.status] || g.status) : '—'}</div>
                          {g.latest && <div className="text-xs text-gray-400">{new Date(g.latest).toLocaleDateString('ru-RU')}</div>}
                        </div>
                      )}
                    </td>
                  </tr>

                  {/* Один звонок — раскрытие карточки прямо тут */}
                  {single && groupOpen && (
                    <tr><td colSpan={10} className="p-4 bg-[#FAFBFC] border-t border-gray-100">
                      <CallDetail id={one.id} onBack={() => setExpandedCall(null)} backLabel="▲ Свернуть" />
                    </td></tr>
                  )}

                  {/* Несколько звонков — строки по каждому + раскрытие карточки */}
                  {!single && groupOpen && g.calls.map((c) => (
                    <React.Fragment key={c.id}>
                      <tr onClick={() => toggleCall(c.id)} className="bg-gray-50/40 hover:bg-sky-50/60 cursor-pointer">
                        <td className="px-2 py-2 whitespace-nowrap pl-8">
                          <span className="text-gray-400 mr-1">{expandedCall === c.id ? '▾' : '▸'}</span>
                          {c.startedAt ? new Date(c.startedAt).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' }) : '—'}
                        </td>
                        <td className="px-2 py-2 whitespace-nowrap">{c.managerName || '—'}</td>
                        <td className="px-2 py-2">{c.companyTitle || '—'}</td>
                        <td className="px-2 py-2 whitespace-nowrap text-xs text-gray-600">{c.dealStageLabel || '—'}</td>
                        <td className="px-2 py-2">{fmtDur(c.durationSec)}</td>
                        <td className="px-2 py-2">{c.product || '—'}</td>
                        <td className="px-2 py-2 font-medium">{c.dealScore ?? '—'}</td>
                        <td className="px-2 py-2">{c.managerScore ?? '—'}</td>
                        <td className="px-2 py-2">{tempBadge(c.temperature)}</td>
                        <td className="px-2 py-2 whitespace-nowrap text-gray-600">{STATUS_LABEL[c.status] || c.status}</td>
                      </tr>
                      {expandedCall === c.id && (
                        <tr><td colSpan={10} className="p-4 bg-[#FAFBFC] border-t border-gray-100">
                          <CallDetail id={c.id} onBack={() => setExpandedCall(null)} backLabel="▲ Свернуть" />
                        </td></tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              );
            })}
          </table>
        </ScrollX>
      )}
      {!loading && items.length > 0 && (
        <div className="flex flex-col items-center gap-2 mt-4">
          <p className="text-xs text-gray-400">Показано звонков: {items.length} из {total}</p>
          {items.length < total && (
            <button type="button" onClick={loadMore} disabled={loadingMore}
              className="px-5 py-2.5 rounded-2xl bg-[#F6F7F9] text-sm font-medium text-[#1b2a4a] hover:bg-gray-100 transition disabled:opacity-50">
              {loadingMore ? 'Загружаю…' : `Показать ещё ${Math.min(CALLS_PAGE, total - items.length)}`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* ─────────── Карточка звонка ─────────── */
interface DetailData {
  call: {
    id: string; startedAt: string | null; durationSec: number | null; direction: string | null;
    status: string; product: string | null; recordingUrl: string | null;
    managerName: string | null; companyTitle: string | null; bitrixDealId: string | null; dealUrl: string | null; bitrixLeadId?: string | null; leadUrl?: string | null;
  };
  transcript: { provider: string; language: string | null; segments: Array<{ idx: number; role: string | null; speakerLabel: string | null; startMs: number | null; text: string }> } | null;
  analysis: Record<string, unknown> | null;
  metrics: null | {
    managerWords: number; clientWords: number; talkRatioManager: number | null;
    managerUtterances: number; clientUtterances: number;
    avgManagerUtteranceWords: number | null; avgClientUtteranceWords: number | null;
    longestMonologueWords: number; durationSec: number | null;
    talkRatioManagerTime: number | null; wpmManager: number | null; wpmClient: number | null;
    longestPauseSec: number | null; pausesOver3s: number | null; hasTimestamps: boolean;
  };
  scriptScore?: null | ScriptScoreT;
}
interface ScriptScoreT {
  scriptVersion: number | null;
  score: number | null;
  steps: Array<{ key: string; title: string; completed: boolean; reason: string | null; overridden?: boolean }>;
}

const roleLabel = (role: string | null, speaker: string | null) =>
  role === 'MANAGER' ? 'Менеджер' : role === 'CLIENT' ? 'Клиент' : (speaker || 'Реплика');

const ms2tc = (ms: number | null) => {
  if (ms == null) return '';
  const t = Math.floor(ms / 1000);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

/* Эталонная оценка звонка (контроль качества ИИ, §33 ТЗ). */
function ReviewWidget({ callId, llmDeal, llmManager }: { callId: string; llmDeal: number | null; llmManager: number | null }) {
  const [deal, setDeal] = useState('');
  const [mgr, setMgr] = useState('');
  const [note, setNote] = useState('');
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [has, setHas] = useState(false);

  useEffect(() => {
    fetch(`/api/ai-sales/calls/${callId}/review`)
      .then((r) => r.json())
      .then((j) => {
        if (j.review) {
          setDeal(j.review.dealScore != null ? String(j.review.dealScore) : '');
          setMgr(j.review.managerScore != null ? String(j.review.managerScore) : '');
          setNote(j.review.note || '');
          setHas(j.review.dealScore != null || j.review.managerScore != null);
          setOpen(true);
        }
      })
      .catch(() => {});
  }, [callId]);

  const save = async () => {
    setBusy(true);
    try {
      await fetch(`/api/ai-sales/calls/${callId}/review`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dealScore: deal === '' ? null : Number(deal), managerScore: mgr === '' ? null : Number(mgr), note }),
      });
      setSaved(true); setHas(deal !== '' || mgr !== ''); setTimeout(() => setSaved(false), 2500);
    } finally { setBusy(false); }
  };

  const delta = (h: string, l: number | null) => (h !== '' && l != null ? Number(h) - l : null);
  const dDeal = delta(deal, llmDeal);
  const dMgr = delta(mgr, llmManager);

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="mb-4 text-sm text-[#029cda] hover:underline">
        + Поставить эталонную оценку (контроль качества)
      </button>
    );
  }

  return (
    <div className="bg-[#F6F7F9] rounded-xl p-5 mb-4">
      <div className="flex items-center justify-between mb-3">
        <p className="text-sm font-semibold text-gray-700">Эталонная оценка (контроль качества) {has && <span className="text-xs text-emerald-600 font-normal">✓ оценено</span>}</p>
      </div>
      <div className="flex flex-wrap items-end gap-5">
        <div>
          <label className="block text-xs text-gray-500 mb-1">Качество сделки (0–100)</label>
          <div className="flex items-center gap-2">
            <input type="number" min={0} max={100} value={deal} onChange={(e) => setDeal(e.target.value)}
              className="w-24 px-2 py-1.5 rounded-xl border border-gray-300 text-sm outline-none focus:border-[#029cda]" />
            <span className="text-xs text-gray-400">ИИ: {llmDeal ?? '—'}{dDeal != null && <span className={Math.abs(dDeal) <= 10 ? 'text-emerald-600' : 'text-red-600'}> (разн. {dDeal > 0 ? '+' : ''}{dDeal})</span>}</span>
          </div>
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">Работа менеджера (0–10)</label>
          <div className="flex items-center gap-2">
            <input type="number" min={0} max={10} step={0.5} value={mgr} onChange={(e) => setMgr(e.target.value)}
              className="w-20 px-2 py-1.5 rounded-xl border border-gray-300 text-sm outline-none focus:border-[#029cda]" />
            <span className="text-xs text-gray-400">ИИ: {llmManager ?? '—'}{dMgr != null && <span className={Math.abs(dMgr) <= 2 ? 'text-emerald-600' : 'text-red-600'}> (разн. {dMgr > 0 ? '+' : ''}{dMgr})</span>}</span>
          </div>
        </div>
        <div className="flex-1 min-w-[180px]">
          <label className="block text-xs text-gray-500 mb-1">Комментарий</label>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="почему такая оценка…"
            className="w-full px-2 py-1.5 rounded-xl border border-gray-300 text-sm outline-none focus:border-[#029cda]" />
        </div>
        <button onClick={save} disabled={busy}
          className="px-3 py-2 rounded-xl text-sm bg-[#029cda] text-white disabled:opacity-50">Сохранить</button>
        {saved && <span className="text-sm text-green-600">✓</span>}
      </div>
    </div>
  );
}

function CallDetail({ id, onBack, backLabel = '← К списку', initialSeekMs = null }: { id: string; onBack: () => void; backLabel?: string; initialSeekMs?: number | null }) {
  const [data, setData] = useState<DetailData | null>(null);
  const [script, setScript] = useState<ScriptScoreT | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const seekedRef = useRef(false);

  const load = useCallback(async () => {
    setErr('');
    try {
      const r = await fetch(`/api/ai-sales/calls/${id}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setData(j);
      setScript(j?.scriptScore ?? null);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  // Бриф по сделке/лиду звонка (CRM + поиск в интернете) — показываем рядом с разбором.
  const [brief, setBrief] = useState<BriefItem | null>(null);
  const [briefBusy, setBriefBusy] = useState(false);
  const [briefOpen, setBriefOpen] = useState(false);
  const briefEnt = useMemo(() => {
    const c = data?.call;
    if (!c) return null;
    if (c.bitrixDealId) return { type: 'deal' as const, id: c.bitrixDealId };
    if (c.bitrixLeadId) return { type: 'lead' as const, id: c.bitrixLeadId };
    return null;
  }, [data]);
  const loadBrief = useCallback(async (): Promise<BriefItem | null> => {
    if (!briefEnt) return null;
    try {
      const r = await fetch(`/api/ai-sales/briefs/by-entity?type=${briefEnt.type}&id=${briefEnt.id}`);
      const j = await r.json();
      const b: BriefItem | null = r.ok ? j.brief : null;
      setBrief(b);
      return b;
    } catch { return null; }
  }, [briefEnt]);
  useEffect(() => { loadBrief(); }, [loadBrief]);

  const requestBrief = async () => {
    if (!briefEnt) { setMsg('У звонка нет привязанной сделки или лида — бриф подготовить не из чего'); return; }
    setBriefBusy(true); setMsg('');
    const prev = brief?.createdAt ?? null;
    try {
      const r = await fetch('/api/ai-sales/briefs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ entityType: briefEnt.type, id: briefEnt.id }) });
      const j = await r.json();
      if (!r.ok) { setMsg(j.error || 'Ошибка'); return; }
      setMsg('Бриф поставлен в очередь — появится здесь через 1–2 минуты');
      // Ждём новый бриф (опрос раз в 8 с, до ~2,5 минут).
      for (let i = 0; i < 18; i++) {
        await new Promise((res) => setTimeout(res, 8000));
        const b = await loadBrief();
        if (b && b.createdAt !== prev) { setMsg('Бриф готов'); setBriefOpen(true); return; }
      }
    } finally { setBriefBusy(false); }
  };

  // Ручная правка оценки шага скрипта (если ИИ ошибся) — оптимистично + пересчёт %.
  const toggleStep = async (key: string, completed: boolean) => {
    setScript((prev) => {
      if (!prev) return prev;
      const steps = prev.steps.map((s) => (s.key === key ? { ...s, completed, overridden: true } : s));
      const done = steps.filter((s) => s.completed).length;
      const score = steps.length ? Math.round((done / steps.length) * 100) : prev.score;
      return { ...prev, steps, score };
    });
    try {
      await fetch(`/api/ai-sales/calls/${id}/script`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, completed }),
      });
    } catch { /* оптимистично: правку оставляем на экране */ }
  };

  const reanalyze = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await fetch(`/api/ai-sales/calls/${id}/analyze?force=1`, { method: 'POST' });
      const j = await r.json();
      setMsg(r.ok ? 'Анализ поставлен в очередь' : (j.error || 'Ошибка'));
    } finally { setBusy(false); }
  };

  const retranscribe = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await fetch(`/api/ai-sales/calls/${id}/transcribe`, { method: 'POST' });
      const j = await r.json();
      setMsg(r.ok ? 'Перетранскрибация поставлена в очередь' : (j.error || 'Ошибка'));
    } finally { setBusy(false); }
  };

  const seek = useCallback((startMs: number | null) => {
    const el = audioRef.current;
    if (startMs == null || !el) return;
    const doSeek = () => { try { el.currentTime = startMs / 1000; } catch { /* not ready */ } el.play().catch(() => {}); };
    if (el.readyState >= 1) doSeek();
    else { el.addEventListener('loadedmetadata', doSeek, { once: true }); el.load(); }
  }, []);

  // Переход из поиска: автоперемотка на найденный момент (один раз).
  useEffect(() => {
    if (!data || initialSeekMs == null || seekedRef.current) return;
    seekedRef.current = true;
    seek(initialSeekMs);
  }, [data, initialSeekMs, seek]);

  if (err) return <div className="p-4 bg-red-50 text-red-700 rounded-xl">{err} <button onClick={onBack} className="underline ml-2">Назад</button></div>;
  if (!data) return <LoadingBlock />;

  const a = data.analysis as null | {
    summary?: string;
    connected?: boolean;
    noContactReason?: string | null;
    callType?: string;
    managerScoreApplicable?: boolean;
    dealScore?: { score?: number; temperature?: string; factors?: Array<{ factor: string; points: number; reason: string }> };
    nextStep?: { action?: string | null };
    risks?: Array<{ type: string; detail: string }>;
    managerPerformance?: { overall?: number | null; didWell?: string[]; mistakes?: string[]; improveNextTime?: string[]; exampleBetterResponse?: string | null; criteria?: Array<{ key?: string; score?: number; comment?: string | null }> };
    products?: Array<{ name: string; confidence: number }>;
    objections?: Array<{ text?: string; quote?: string | null; raisedBy?: string; handled?: boolean; managerResponse?: string | null; responseQuality?: string | null; recommendation?: string | null; startMs?: number | null; endMs?: number | null }>;
    dealStage?: { key?: string; label?: string | null; pipeline?: string };
    trigger?: { present?: boolean; type?: string; description?: string | null; quote?: string | null };
    stageDetails?: {
      deferredDemand?: { reason?: string | null; reasonNote?: string | null; whatChangedSinceLastContact?: string | null; expectedDecisionDate?: string | null; nextContactNotBefore?: string | null; whoMakesDecision?: string | null; whatMustChange?: string | null } | null;
      quoteSent?: { received?: boolean | null; understoodPrice?: boolean | null; hasQuestions?: boolean | null; progressedToNextStep?: boolean | null } | null;
      contractSent?: { status?: string | null; blockers?: string[]; whoIsReviewing?: string | null } | null;
      contractSigned?: { confirmed?: boolean | null; signedBy?: string | null; allDocsReceived?: boolean | null; additionalOpportunities?: string[] } | null;
      successfullyDone?: { confirmed?: boolean | null; serviceDelivered?: string | null; additionalNeedsFound?: string[] } | null;
      vcsDm?: { decisionMakerPresent?: boolean | null; relevantToClientPains?: boolean | null; dealProgressed?: boolean | null } | null;
      serviceUsage?: { accessGranted?: boolean | null; trainingCompleted?: boolean | null; activelyUsing?: boolean | null; prolongationInterest?: string; churnRisk?: string | null; blockers?: string[]; reasonNote?: string | null } | null;
      projectDelivery?: { paymentStatus?: string | null; overdueDays?: number | null; invoiceSentDate?: string | null; blockers?: string[]; reasonNote?: string | null } | null;
    };
    nextStageSuggestion?: { suggested?: string | null; reasoning?: string | null; confidence?: number };
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <button onClick={onBack} className="text-sm text-[#029cda]">{backLabel}</button>
        <div className="flex gap-2 items-center">
          {data.call.dealUrl
            ? <a href={data.call.dealUrl} target="_blank" rel="noreferrer" className="px-3 py-2 rounded-xl text-sm border border-gray-300 text-gray-700">Сделка в Bitrix</a>
            : data.call.leadUrl
              ? <a href={data.call.leadUrl} target="_blank" rel="noreferrer" className="px-3 py-2 rounded-xl text-sm border border-gray-300 text-gray-700">Лид в Bitrix</a>
              : null}
          <button onClick={requestBrief} disabled={briefBusy || !briefEnt} title={briefEnt ? 'Бриф — данные CRM + свежие новости, программы и закупки из интернета' : 'Нет привязанной сделки или лида'}
            className="w-9 h-9 rounded-xl border border-gray-300 text-gray-600 hover:text-[#029cda] hover:border-[#029cda] flex items-center justify-center disabled:opacity-50">
            {briefBusy ? <Spinner size={16} /> : <FileText className="w-5 h-5" />}
          </button>
          <button onClick={retranscribe} disabled={busy} title="Перетранскрибировать — заново распознать запись (текущим провайдером)"
            className="w-9 h-9 rounded-xl border border-gray-300 text-gray-600 hover:text-[#029cda] hover:border-[#029cda] flex items-center justify-center disabled:opacity-50">
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3a4 4 0 00-4 4v4a4 4 0 008 0V7a4 4 0 00-4-4z M5 11a7 7 0 0014 0 M12 18v3" /></svg>
          </button>
          <button onClick={reanalyze} disabled={busy} title="Переанализировать — заново прогнать ИИ-разбор звонка"
            className="w-9 h-9 rounded-xl bg-[#029cda] text-white hover:bg-[#0280b5] flex items-center justify-center disabled:opacity-50">
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v3 M12 18v3 M5.6 5.6l2.1 2.1 M16.3 16.3l2.1 2.1 M3 12h3 M18 12h3 M5.6 18.4l2.1-2.1 M16.3 7.7l2.1-2.1" /></svg>
          </button>
        </div>
      </div>
      {msg && <div className="mb-4 p-3 bg-blue-50 text-blue-800 rounded-xl text-sm">{msg}</div>}

      {brief && brief.status === 'READY' && (
        <div className={`mb-4 rounded-2xl border p-4 ${brief.newTriggers > 0 ? 'border-amber-300 bg-amber-50' : 'border-gray-100 bg-white'}`}>
          <div className="flex flex-wrap items-center gap-2">
            <FileText className="w-4 h-4 text-[#029cda]" />
            <span className="text-sm font-semibold text-[#1b2a4a]">ИИ-бриф по {brief.entityType === 'deal' ? 'сделке' : 'лиду'}</span>
            <span className="text-xs text-gray-400">{fmtWhenShort(brief.createdAt)}</span>
            {brief.newTriggers > 0 && <span className="px-2 py-0.5 rounded-full bg-amber-200 text-amber-900 text-xs font-medium">новых триггеров: {brief.newTriggers}</span>}
            <button type="button" onClick={() => setBriefOpen((v) => !v)} className="ml-auto text-xs text-[#029cda] hover:underline">{briefOpen ? 'Свернуть' : 'Показать бриф'}</button>
            <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('ai-sales:open-brief', { detail: brief.id }))} className="text-xs text-[#029cda] hover:underline">В разделе «Брифы» →</button>
          </div>
          {brief.triggers.length > 0 && (
            <ul className="mt-2 space-y-1">
              {brief.triggers.slice(0, briefOpen ? 12 : 3).map((t, i) => (
                <li key={i} className="text-sm text-[#1b2a4a]">
                  {t.isNew && <span className="mr-1.5 px-1.5 py-0.5 rounded-md bg-amber-200 text-amber-900 text-[11px] font-medium">новое</span>}
                  {t.date && <span className="text-xs text-gray-400 mr-1.5">{t.date}</span>}
                  {t.title}
                  {t.url && <a href={t.url} target="_blank" rel="noopener noreferrer" className="ml-1.5 text-xs text-[#029cda] hover:underline">{t.source || 'источник'}</a>}
                </li>
              ))}
            </ul>
          )}
          {briefOpen && brief.briefText && <div className="mt-3 whitespace-pre-wrap text-sm text-[#1b2a4a] leading-relaxed bg-[#F6F7F9] rounded-xl p-3">{brief.briefText}</div>}
        </div>
      )}

      <div className="bg-[#F6F7F9] rounded-xl p-5 mb-4">
        <div className="flex flex-wrap gap-x-8 gap-y-2 text-sm text-gray-700">
          <span>Клиент: <b>{data.call.companyTitle || '—'}</b></span>
          <span>Менеджер: <b>{data.call.managerName || '—'}</b></span>
          <span>Дата: <b>{data.call.startedAt ? new Date(data.call.startedAt).toLocaleString('ru-RU') : '—'}</b></span>
          <span>Продукт: <b>{data.call.product || '—'}</b></span>
          <span>Статус: <b>{STATUS_LABEL[data.call.status] || data.call.status}</b></span>
        </div>
        {data.call.recordingUrl && (
          <audio ref={audioRef} controls preload="none" src={`/api/ai-sales/calls/${id}/audio`} className="w-full mt-4" />
        )}
      </div>

      <ReviewWidget callId={id} llmDeal={a?.dealScore?.score ?? null} llmManager={a?.managerPerformance?.overall ?? null} />

      {data.metrics && (data.metrics.managerWords + data.metrics.clientWords > 0) && (() => {
        const m = data.metrics!;
        const ratio = m.talkRatioManagerTime ?? m.talkRatioManager;
        const mgrPct = ratio != null ? Math.round(ratio * 100) : null;
        const fmtSec = (s: number | null) => (s == null ? '—' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
        return (
          <div className="bg-[#F6F7F9] rounded-xl p-5 mb-4">
            <p className="text-sm font-semibold text-gray-700 mb-3">Метрики разговора {!m.hasTimestamps && <span className="text-xs text-gray-400 font-normal">(по словам — таймкодов нет)</span>}</p>
            {mgrPct != null && (
              <div className="mb-3">
                <div className="flex justify-between text-xs text-gray-500 mb-1"><span>Менеджер {mgrPct}%</span><span>Клиент {100 - mgrPct}%</span></div>
                <div className="h-2 rounded-full overflow-hidden bg-emerald-100 flex">
                  <div className="h-full bg-[#029cda]" style={{ width: `${mgrPct}%` }} />
                  <div className="h-full bg-emerald-400" style={{ width: `${100 - mgrPct}%` }} />
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-x-6 gap-y-2 text-sm text-gray-700">
              <span>Длительность: <b>{fmtSec(m.durationSec)}</b></span>
              <span>Реплик: <b>{m.managerUtterances}</b> / {m.clientUtterances}</span>
              <span>Ср. реплика мен.: <b>{m.avgManagerUtteranceWords ?? '—'}</b> сл.</span>
              <span>Длинный монолог: <b>{m.longestMonologueWords}</b> сл.</span>
              {m.hasTimestamps && <span>Темп мен.: <b>{m.wpmManager ?? '—'}</b> сл/мин</span>}
              {m.hasTimestamps && <span>Пауз &gt;3с: <b>{m.pausesOver3s ?? '—'}</b></span>}
              {m.hasTimestamps && <span>Макс. пауза: <b>{fmtSec(m.longestPauseSec)}</b></span>}
            </div>
          </div>
        );
      })()}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* Транскрипт — «липкий» на высоту экрана: правый блок листаем страницей,
            транскрипт остаётся на виду и скроллится внутри (без пустоты снизу). */}
        <div className="bg-white rounded-xl border border-gray-100 p-4 flex flex-col lg:sticky lg:top-4 lg:self-start lg:h-[calc(100vh-120px)]">
          <p className="font-semibold text-gray-800 mb-3 shrink-0">Транскрипция</p>
          {!data.transcript ? <p className="text-gray-400 text-sm">Пока нет транскрипта.</p> : (
            <div className="space-y-3 flex-1 min-h-0 overflow-y-auto pr-1">
              {data.transcript.segments.map((s) => (
                <div key={s.idx} className="text-sm">
                  <button onClick={() => seek(s.startMs)} disabled={s.startMs == null}
                    className={`text-xs mr-2 ${s.startMs != null ? 'text-[#029cda] hover:underline' : 'text-gray-300'}`}>
                    {s.startMs != null ? ms2tc(s.startMs) : '·'}
                  </button>
                  <span className={`font-medium ${s.role === 'CLIENT' ? 'text-emerald-700' : 'text-gray-900'}`}>
                    {roleLabel(s.role, s.speakerLabel)}:
                  </span>{' '}
                  <span className="text-gray-700">{s.text}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ИИ-анализ */}
        <div className="bg-white rounded-xl border border-gray-100 p-4">
          <p className="font-semibold text-gray-800 mb-3">ИИ-анализ</p>
          {!a ? <p className="text-gray-400 text-sm">Анализ ещё не выполнен.</p> : a.connected === false ? (
            <div className="text-sm">
              <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-gray-100 text-gray-600 mb-3">
                📵 Разговор не состоялся{a.noContactReason ? `: ${a.noContactReason}` : ''}
              </div>
              <p className="text-gray-500">Менеджер не оценивается — звонок не дошёл до собеседника (автоответчик / голосовой помощник / недозвон).</p>
              {a.summary && <p className="text-gray-700 mt-2">{a.summary}</p>}
            </div>
          ) : (
            <div className="space-y-4 text-sm">
              <div className="flex flex-wrap gap-2">
                {a.callType && a.callType !== 'other' && (
                  <span className="inline-block px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-600">{CALL_TYPE_LABEL[a.callType] || a.callType}</span>
                )}
                {a.dealStage?.label && (
                  <span className="inline-block px-2 py-0.5 rounded-full text-xs bg-[#029cda]/10 text-[#029cda]">
                    {a.dealStage.pipeline && PIPELINE_LABEL_UI[a.dealStage.pipeline] ? `${PIPELINE_LABEL_UI[a.dealStage.pipeline]}: ` : 'Этап: '}
                    {a.dealStage.label}
                  </span>
                )}
              </div>
              {a.dealScore && (
                <div className="flex items-center gap-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs ${TEMP_BADGE[a.dealScore.temperature || ''] || ''}`}>{tempRu(a.dealScore.temperature)}</span>
                  <span className="text-2xl font-bold text-gray-900">{a.dealScore.score}<span className="text-sm text-gray-400">/100</span></span>
                  {a.managerPerformance?.overall != null
                    ? <span className="text-gray-600">Менеджер: <b>{a.managerPerformance.overall}/10</b></span>
                    : a.managerScoreApplicable === false
                      ? <span className="text-gray-400 text-xs">менеджер не оценивается — краткий/уточняющий звонок</span>
                      : null}
                </div>
              )}
              {a.summary && <p className="text-gray-700">{a.summary}</p>}
              {a.nextStep?.action && (
                <div><p className="text-xs font-semibold uppercase tracking-wide text-gray-400">Следующий шаг</p><p className="text-gray-800">{a.nextStep.action}</p></div>
              )}

              {a.trigger?.present && (
                <div className="rounded-xl bg-amber-50 border border-amber-100 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-amber-700 mb-1">Триггер: {TRIGGER_TYPE_LABEL_UI[a.trigger.type || ''] || a.trigger.type}</p>
                  {a.trigger.description && <p className="text-gray-800">{a.trigger.description}</p>}
                  {a.trigger.quote && <p className="text-gray-500 italic mt-1">«{a.trigger.quote}»</p>}
                </div>
              )}

              {a.stageDetails?.deferredDemand && (
                <div className="rounded-xl bg-[#F6F7F9] p-3 space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Отложенный спрос</p>
                  {a.stageDetails.deferredDemand.reason && (
                    <p className="text-gray-800">Причина: <b>{DEFERRED_REASON_LABEL[a.stageDetails.deferredDemand.reason] || a.stageDetails.deferredDemand.reason}</b></p>
                  )}
                  {a.stageDetails.deferredDemand.reasonNote && <p className="text-gray-600">{a.stageDetails.deferredDemand.reasonNote}</p>}
                  {a.stageDetails.deferredDemand.whatChangedSinceLastContact && (
                    <p className="text-gray-700">Что изменилось: {a.stageDetails.deferredDemand.whatChangedSinceLastContact}</p>
                  )}
                  {a.stageDetails.deferredDemand.whatMustChange && (
                    <p className="text-gray-700">Что должно произойти для движения сделки: {a.stageDetails.deferredDemand.whatMustChange}</p>
                  )}
                  <div className="flex flex-wrap gap-x-4 text-xs text-gray-500">
                    {a.stageDetails.deferredDemand.whoMakesDecision && <span>Решает: {a.stageDetails.deferredDemand.whoMakesDecision}</span>}
                    {a.stageDetails.deferredDemand.expectedDecisionDate && <span>Ожидаемое решение: {a.stageDetails.deferredDemand.expectedDecisionDate}</span>}
                    {a.stageDetails.deferredDemand.nextContactNotBefore && <span>Не раньше: {a.stageDetails.deferredDemand.nextContactNotBefore}</span>}
                  </div>
                </div>
              )}

              {a.stageDetails?.quoteSent && (a.stageDetails.quoteSent.received != null || a.stageDetails.quoteSent.hasQuestions != null) && (
                <div className="rounded-xl bg-[#F6F7F9] p-3 text-xs text-gray-600 flex flex-wrap gap-x-4">
                  <span>КП получено: {a.stageDetails.quoteSent.received == null ? '—' : a.stageDetails.quoteSent.received ? 'да' : 'нет'}</span>
                  <span>Цена понятна: {a.stageDetails.quoteSent.understoodPrice == null ? '—' : a.stageDetails.quoteSent.understoodPrice ? 'да' : 'нет'}</span>
                  <span>Есть вопросы: {a.stageDetails.quoteSent.hasQuestions == null ? '—' : a.stageDetails.quoteSent.hasQuestions ? 'да' : 'нет'}</span>
                </div>
              )}

              {a.stageDetails?.contractSent && a.stageDetails.contractSent.status && (
                <div className="rounded-xl bg-[#F6F7F9] p-3 text-sm">
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">Договор</p>
                  <p className="text-gray-800">Статус: <b>{CONTRACT_STATUS_LABEL[a.stageDetails.contractSent.status] || a.stageDetails.contractSent.status}</b></p>
                  {a.stageDetails.contractSent.blockers?.length ? <p className="text-red-600 mt-1">Мешает: {a.stageDetails.contractSent.blockers.join(', ')}</p> : null}
                </div>
              )}

              {a.stageDetails?.serviceUsage && (
                <div className="rounded-xl bg-[#F6F7F9] p-3 text-sm space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Обслуживание сервиса</p>
                  <div className="flex flex-wrap gap-x-4 text-xs text-gray-600">
                    {a.stageDetails.serviceUsage.accessGranted != null && <span>Доступ выдан: {a.stageDetails.serviceUsage.accessGranted ? 'да' : 'нет'}</span>}
                    {a.stageDetails.serviceUsage.trainingCompleted != null && <span>Обучение пройдено: {a.stageDetails.serviceUsage.trainingCompleted ? 'да' : 'нет'}</span>}
                    {a.stageDetails.serviceUsage.activelyUsing != null && <span>Активно пользуется: {a.stageDetails.serviceUsage.activelyUsing ? 'да' : 'нет'}</span>}
                  </div>
                  {a.stageDetails.serviceUsage.prolongationInterest && a.stageDetails.serviceUsage.prolongationInterest !== 'unknown' && (
                    <p className="text-gray-800">Интерес к пролонгации: <b>{{ yes: 'да', no: 'нет', undecided: 'не определился' }[a.stageDetails.serviceUsage.prolongationInterest] || a.stageDetails.serviceUsage.prolongationInterest}</b>
                      {a.stageDetails.serviceUsage.churnRisk ? ` · риск оттока: ${{ low: 'низкий', medium: 'средний', high: 'высокий' }[a.stageDetails.serviceUsage.churnRisk] || a.stageDetails.serviceUsage.churnRisk}` : ''}</p>
                  )}
                  {a.stageDetails.serviceUsage.reasonNote && <p className="text-gray-600">{a.stageDetails.serviceUsage.reasonNote}</p>}
                  {a.stageDetails.serviceUsage.blockers?.length ? <p className="text-red-600">Мешает: {a.stageDetails.serviceUsage.blockers.join(', ')}</p> : null}
                </div>
              )}

              {a.stageDetails?.projectDelivery && (
                <div className="rounded-xl bg-[#F6F7F9] p-3 text-sm space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Управление проектами</p>
                  {a.stageDetails.projectDelivery.paymentStatus && (
                    <p className="text-gray-800">Оплата: <b>{PAYMENT_STATUS_LABEL[a.stageDetails.projectDelivery.paymentStatus] || a.stageDetails.projectDelivery.paymentStatus}</b>
                      {a.stageDetails.projectDelivery.overdueDays != null ? ` · просрочка: ${a.stageDetails.projectDelivery.overdueDays} дн.` : ''}</p>
                  )}
                  {a.stageDetails.projectDelivery.reasonNote && <p className="text-gray-600">{a.stageDetails.projectDelivery.reasonNote}</p>}
                  {a.stageDetails.projectDelivery.blockers?.length ? <p className="text-red-600">Мешает: {a.stageDetails.projectDelivery.blockers.join(', ')}</p> : null}
                </div>
              )}

              {a.nextStageSuggestion?.suggested && (
                <div className="text-xs text-gray-500">
                  Возможный следующий этап: <b className="text-gray-700">{stageLabelOf(a.nextStageSuggestion.suggested)}</b>
                  {a.nextStageSuggestion.reasoning ? ` — ${a.nextStageSuggestion.reasoning}` : ''}
                </div>
              )}
              {a.dealScore?.factors && a.dealScore.factors.filter((f) => f.reason?.trim()).length > 0 && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-1">Почему такой балл</p>
                  <ul className="space-y-0.5">
                    {a.dealScore.factors.filter((f) => f.reason?.trim()).map((f, i) => (
                      <li key={i} className={f.points >= 0 ? 'text-emerald-700' : 'text-red-600'}>
                        {f.points >= 0 ? '+' : ''}{f.points} {f.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {a.risks && a.risks.filter((r) => r.detail?.trim()).length > 0 && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-1">Риски</p>
                  <ul className="list-disc pl-5 text-red-600">{a.risks.filter((r) => r.detail?.trim()).map((r, i) => <li key={i}>{r.detail}</li>)}</ul>
                </div>
              )}
              {a.managerPerformance && (a.managerPerformance.didWell?.length || a.managerPerformance.mistakes?.length || a.managerPerformance.improveNextTime?.length) ? (
                <div className="grid grid-cols-1 gap-2">
                  {a.managerPerformance.didWell?.length ? <div><p className="text-xs font-semibold uppercase tracking-wide text-emerald-600">Хорошо</p><ul className="list-disc pl-5 text-gray-700">{a.managerPerformance.didWell.map((x, i) => <li key={i}>{x}</li>)}</ul></div> : null}
                  {a.managerPerformance.mistakes?.length ? <div><p className="text-xs font-semibold uppercase tracking-wide text-amber-600">Ошибки</p><ul className="list-disc pl-5 text-gray-700">{a.managerPerformance.mistakes.map((x, i) => <li key={i}>{x}</li>)}</ul></div> : null}
                  {a.managerPerformance.improveNextTime?.length ? <div><p className="text-xs font-semibold uppercase tracking-wide text-sky-600">Улучшить</p><ul className="list-disc pl-5 text-gray-700">{a.managerPerformance.improveNextTime.map((x, i) => <li key={i}>{x}</li>)}</ul></div> : null}
                </div>
              ) : null}

              <div className="rounded-xl bg-[#F6F7F9] p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">Спросить ассистента про этот звонок</p>
                <AssistantAsk callId={id} compact placeholder="Например: почему такая оценка? какие ошибки?" />
              </div>

              {a.managerPerformance?.exampleBetterResponse?.trim() ? (
                <div className="rounded-xl border border-[#029cda]/30 bg-[#029cda]/5 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#029cda] mb-1">Как ответить лучше в следующий раз</p>
                  <p className="text-sm text-gray-800 italic">«{a.managerPerformance.exampleBetterResponse.trim()}»</p>
                </div>
              ) : null}

              {script && script.steps.length > 0 ? (() => {
                const done = script.steps.filter((s) => s.completed).length;
                const pct = script.score ?? Math.round((done / script.steps.length) * 100);
                const tone = pct >= 80 ? 'text-emerald-600' : pct >= 50 ? 'text-amber-600' : 'text-red-600';
                return (
                  <div className="rounded-xl bg-[#F6F7F9] p-3">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Соблюдение скрипта {script.scriptVersion != null && <span className="normal-case text-gray-400">(v{script.scriptVersion})</span>}</p>
                      <p className={`text-sm font-semibold ${tone}`}>{pct}% <span className="text-gray-400 font-normal">({done}/{script.steps.length})</span></p>
                    </div>
                    <p className="text-[11px] text-gray-400 mb-2">Оценка ИИ. Если ошиблась — поправьте Да/Нет, балл пересчитается.</p>
                    <ul className="space-y-2">
                      {script.steps.map((s) => (
                        <li key={s.key} className="text-sm">
                          <div className="flex items-center gap-2">
                            <div className="flex rounded-lg overflow-hidden border border-gray-200 shrink-0">
                              <button onClick={() => toggleStep(s.key, true)}
                                className={`px-2 py-0.5 text-xs ${s.completed ? 'bg-emerald-500 text-white' : 'bg-white text-gray-500 hover:bg-emerald-50'}`}>Да</button>
                              <button onClick={() => toggleStep(s.key, false)}
                                className={`px-2 py-0.5 text-xs border-l border-gray-200 ${!s.completed ? 'bg-red-500 text-white' : 'bg-white text-gray-500 hover:bg-red-50'}`}>Нет</button>
                            </div>
                            <span className="text-gray-800">{s.title}</span>
                            {s.overridden && <span className="text-[10px] text-[#029cda] shrink-0" title="Поправлено вручную">испр.</span>}
                          </div>
                          {s.reason && <p className="text-gray-400 text-xs mt-0.5 pl-1">{s.reason}</p>}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })() : null}

              {a.managerPerformance?.criteria?.filter((c) => c.key).length ? (
                <details className="rounded-xl bg-[#F6F7F9] p-2.5">
                  <summary className="text-xs font-semibold uppercase tracking-wide text-gray-500 cursor-pointer">Разбор по этапам ({a.managerPerformance.criteria.filter((c) => c.key).length})</summary>
                  <ul className="mt-2 space-y-1.5">
                    {a.managerPerformance.criteria!.filter((c) => c.key).map((c, i) => {
                      const sc = typeof c.score === 'number' ? c.score : null;
                      const tone = sc == null ? 'text-gray-400' : sc >= 7 ? 'text-emerald-600' : sc >= 4 ? 'text-amber-600' : 'text-red-600';
                      return (
                        <li key={i} className="flex items-start gap-2 text-sm">
                          <span className={`shrink-0 font-semibold ${tone} w-10`}>{sc != null ? `${sc}/10` : '—'}</span>
                          <span className="text-gray-700"><b className="text-gray-800">{CRIT_LABEL[c.key || ''] || c.key}</b>{c.comment ? ` — ${c.comment}` : ''}</span>
                        </li>
                      );
                    })}
                  </ul>
                </details>
              ) : null}
              {a.objections && a.objections.filter((o) => (o.text || o.quote)?.trim()).length > 0 && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-1">Возражения</p>
                  <ul className="space-y-2">
                    {a.objections.filter((o) => (o.text || o.quote)?.trim()).map((o, i) => (
                      <li key={i} className="rounded-xl bg-[#F6F7F9] p-2.5">
                        <div className="flex items-start gap-2">
                          {o.startMs != null ? (
                            <button onClick={() => seek(o.startMs ?? null)} title="Прослушать момент"
                              className="shrink-0 inline-flex items-center gap-1 text-xs text-[#029cda] hover:underline mt-0.5">
                              ▶ {ms2tc(o.startMs)}
                            </button>
                          ) : null}
                          <div className="flex-1">
                            <p className="text-gray-800">{o.text || o.quote}
                              <span className={`ml-2 text-xs px-1.5 py-0.5 rounded-full ${o.handled ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                                {o.handled ? 'отработано' : 'не отработано'}
                              </span>
                            </p>
                            {o.quote && o.quote !== o.text && <p className="text-xs text-gray-400 mt-0.5">«{o.quote}»</p>}
                            {o.recommendation && <p className="text-xs text-sky-600 mt-0.5">{o.recommendation}</p>}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {data.call.bitrixDealId && <div className="mt-4"><DealBitrixTimeline dealId={data.call.bitrixDealId} collapsible /></div>}
        </div>
      </div>
    </div>
  );
}

/* ─────────── Список сделок ─────────── */
interface DealItem {
  bitrixDealId: string; title: string | null; companyTitle: string | null; managerName: string | null;
  dealUrl: string | null; callsCount: number; scoredCalls: number; dealScore: number | null;
  temperature: string | null; managerScore: number | null; nextAction: string | null; lastCallAt: string | null;
}

function Deals({ onOpen, initialTemperature }: { onOpen: (id: string) => void; initialTemperature?: string }) {
  const [items, setItems] = useState<DealItem[]>([]);
  const [total, setTotal] = useState(0);
  const [temp, setTemp] = useState(initialTemperature || '');
  const [period] = usePersistentPeriod();
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const qs = periodQS(period);
      if (temp) qs.set('temperature', temp);
      const r = await fetch(`/api/ai-sales/deals?${qs}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setItems(j.items); setTotal(j.total);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setLoading(false); }
  }, [temp, period]);
  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="text-xl font-semibold text-[#1b2a4a] whitespace-nowrap">Сделки <span className="text-gray-400 text-base font-normal">({total})</span></h2>
        <Select value={temp} onChange={setTemp} className="w-full sm:w-[180px]" ariaLabel="Температура"
          options={[{ value: '', label: 'Все температуры' }, { value: 'HOT', label: 'Горячие' }, { value: 'WARM', label: 'Тёплые' }, { value: 'COLD', label: 'Холодные' }]} />
      </div>
      {err && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-xl text-sm">{err}</div>}
      {loading ? <LoadingBlock /> : (
        <ScrollX className="bg-white rounded-2xl border border-gray-100">
          <table className="min-w-full text-sm">
            <thead className="bg-[#F6F7F9] text-gray-600">
              <tr>{['Клиент / Сделка', 'Менеджер', 'Звонков', 'Темп.', 'Оц. сделки', 'Оц. менеджера', 'Следующий шаг'].map((h) => (
                <th key={h} className="text-left font-medium px-3 py-2 whitespace-nowrap">{h}</th>))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {items.map((d) => (
                <tr key={d.bitrixDealId} onClick={() => onOpen(d.bitrixDealId)} className="hover:bg-sky-50/60 cursor-pointer">
                  <td className="px-3 py-2">{d.companyTitle || d.title || `Сделка #${d.bitrixDealId}`}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{d.managerName || '—'}</td>
                  <td className="px-3 py-2">{d.callsCount}{d.scoredCalls < d.callsCount ? <span className="text-gray-400"> ({d.scoredCalls} показ.)</span> : null}</td>
                  <td className="px-3 py-2">{d.temperature ? <span className={`px-2 py-0.5 rounded-full text-xs ${TEMP_BADGE[d.temperature] || ''}`}>{tempRu(d.temperature)}</span> : '—'}</td>
                  <td className="px-3 py-2 font-medium">{d.dealScore ?? '—'}</td>
                  <td className="px-3 py-2">{d.managerScore != null ? `${d.managerScore}/10` : '—'}</td>
                  <td className="px-3 py-2 max-w-[280px] truncate text-gray-600">{d.nextAction || '—'}</td>
                </tr>
              ))}
              {items.length === 0 && (
                <tr><td colSpan={7} className="px-3 py-8 text-center text-gray-400">Сделок с разбором пока нет. Разбор появляется после анализа звонков сделки.</td></tr>
              )}
            </tbody>
          </table>
        </ScrollX>
      )}
    </div>
  );
}

/* ─────────── Карточка сделки ─────────── */
interface DealDetailData {
  deal: { bitrixDealId: string; title: string | null; companyTitle: string | null; managerName: string | null; dealUrl: string | null; stageKey: string | null; stageLabel: string | null };
  insight: null | {
    summary?: string;
    dealScore?: { score?: number; temperature?: string; factors?: Array<{ factor: string; points: number; reason: string }> };
    managerAssessment?: { overall?: number | null; strengths?: string[]; weaknesses?: string[]; coaching?: string[] };
    nextBestAction?: string;
    risks?: Array<{ type: string; detail: string }>;
    keyFacts?: { budget?: string | null; timeline?: string | null; decisionMaker?: string | null; products?: string[]; currentSolution?: string | null };
    stageRecommendation?: string | null;
  };
  managerScore: number | null;
  calls: Array<{ id: string; startedAt: string | null; callType: string | null; status: string; phone: string | null; clientName: string | null; dealScore: number | null; managerScore: number | null; temperature: string | null }>;
}

function DealDetail({ id, onBack, onOpenCall }: { id: string; onBack: () => void; onOpenCall?: (id: string) => void }) {
  const [data, setData] = useState<DealDetailData | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    setErr('');
    try {
      const r = await fetch(`/api/ai-sales/deals/${id}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setData(j);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const reanalyze = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await fetch(`/api/ai-sales/deals/${id}/analyze?force=1`, { method: 'POST' });
      const j = await r.json();
      setMsg(r.ok ? 'Пересчёт сделки поставлен в очередь' : (j.error || 'Ошибка'));
    } finally { setBusy(false); }
  };

  if (err) return <div className="p-4 bg-red-50 text-red-700 rounded-xl">{err} <button onClick={onBack} className="underline ml-2">Назад</button></div>;
  if (!data) return <LoadingBlock />;
  const ins = data.insight;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <button onClick={onBack} className="text-sm text-[#029cda]">← К сделкам</button>
        <div className="flex gap-2">
          {data.deal.dealUrl && <a href={data.deal.dealUrl} target="_blank" rel="noreferrer" className="px-3 py-2 rounded-xl text-sm border border-gray-300 text-gray-700">Сделка в Bitrix</a>}
          <button onClick={reanalyze} disabled={busy} className="px-3 py-2 rounded-xl text-sm bg-[#029cda] text-white disabled:opacity-50">Пересчитать</button>
        </div>
      </div>
      {msg && <div className="mb-4 p-3 bg-blue-50 text-blue-800 rounded-xl text-sm">{msg}</div>}

      <div className="bg-[#F6F7F9] rounded-xl p-5 mb-4 flex flex-wrap gap-x-8 gap-y-2 text-sm text-gray-700">
        <span>Клиент: <b>{data.deal.companyTitle || '—'}</b></span>
        <span>Сделка: <b>{data.deal.title || `#${data.deal.bitrixDealId}`}</b></span>
        <span>Менеджер: <b>{data.deal.managerName || '—'}</b></span>
        <span>Звонков: <b>{data.calls.length}</b></span>
        {data.deal.stageLabel && (
          <span className="inline-block px-2 py-0.5 rounded-full text-xs bg-[#029cda]/10 text-[#029cda]">Этап: {data.deal.stageLabel}</span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Холистический разбор сделки */}
        <div className="bg-white rounded-xl border border-gray-100 p-4">
          <p className="font-semibold text-gray-800 mb-3">Разбор сделки</p>
          {!ins ? <p className="text-gray-400 text-sm">Разбор ещё не сформирован.</p> : (
            <div className="space-y-4 text-sm">
              {ins.dealScore && (
                <div className="flex items-center gap-3">
                  <span className={`px-2 py-0.5 rounded-full text-xs ${TEMP_BADGE[ins.dealScore.temperature || ''] || ''}`}>{tempRu(ins.dealScore.temperature)}</span>
                  <span className="text-2xl font-bold text-gray-900">{ins.dealScore.score}<span className="text-sm text-gray-400">/100</span></span>
                  {data.managerScore != null && <span className="text-gray-600">Менеджер по сделке: <b>{data.managerScore}/10</b></span>}
                </div>
              )}
              {ins.summary && <p className="text-gray-700">{ins.summary}</p>}
              {ins.nextBestAction && (<div><p className="text-xs font-semibold uppercase tracking-wide text-gray-400">Следующее действие</p><p className="text-gray-800">{ins.nextBestAction}</p></div>)}
              {ins.stageRecommendation && (<div><p className="text-xs font-semibold uppercase tracking-wide text-gray-400">Рекомендация по стадии</p><p className="text-gray-800">{ins.stageRecommendation}</p></div>)}
              {ins.risks && ins.risks.filter((r) => r.detail?.trim()).length > 0 && (
                <div><p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-1">Риски</p>
                  <ul className="list-disc pl-5 text-red-600">{ins.risks.filter((r) => r.detail?.trim()).map((r, i) => <li key={i}>{r.detail}</li>)}</ul></div>
              )}
              {ins.keyFacts && (
                <div className="grid grid-cols-2 gap-2 text-gray-700">
                  <div><span className="text-gray-400">Бюджет:</span> {ins.keyFacts.budget || '—'}</div>
                  <div><span className="text-gray-400">Сроки:</span> {ins.keyFacts.timeline || '—'}</div>
                  <div><span className="text-gray-400">ЛПР:</span> {ins.keyFacts.decisionMaker || '—'}</div>
                  <div><span className="text-gray-400">Продукты:</span> {ins.keyFacts.products?.join(', ') || '—'}</div>
                </div>
              )}
              {ins.managerAssessment && (
                <div className="space-y-2">
                  {ins.managerAssessment.strengths?.length ? <div><p className="text-xs font-semibold uppercase tracking-wide text-emerald-600">Сильные стороны</p><ul className="list-disc pl-5 text-gray-700">{ins.managerAssessment.strengths.map((x, i) => <li key={i}>{x}</li>)}</ul></div> : null}
                  {ins.managerAssessment.weaknesses?.length ? <div><p className="text-xs font-semibold uppercase tracking-wide text-amber-600">Зоны роста</p><ul className="list-disc pl-5 text-gray-700">{ins.managerAssessment.weaknesses.map((x, i) => <li key={i}>{x}</li>)}</ul></div> : null}
                  {ins.managerAssessment.coaching?.length ? <div><p className="text-xs font-semibold uppercase tracking-wide text-sky-600">Коучинг по сделке</p><ul className="list-disc pl-5 text-gray-700">{ins.managerAssessment.coaching.map((x, i) => <li key={i}>{x}</li>)}</ul></div> : null}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Таймлайн звонков сделки */}
        <div className="bg-white rounded-xl border border-gray-100 p-4">
          <p className="font-semibold text-gray-800 mb-3">Звонки по сделке ({data.calls.length})</p>
          <div className="space-y-2 max-h-[520px] xl:max-h-[calc(100vh-360px)] overflow-y-auto pr-1">
            {data.calls.map((c) => (
              <div key={c.id} onClick={() => onOpenCall?.(c.id)}
                className={`flex items-center justify-between text-sm border-b border-gray-50 pb-2 ${onOpenCall ? 'cursor-pointer hover:bg-sky-50/60 -mx-1 px-1 rounded' : ''}`}>
                <div>
                  <span className="text-gray-800">{c.startedAt ? new Date(c.startedAt).toLocaleString('ru-RU') : '—'}</span>
                  {c.callType && <span className="ml-2 text-xs text-gray-500">{CALL_TYPE_LABEL[c.callType] || c.callType}</span>}
                  <div className="text-xs text-gray-400">
                    {(c.clientName || data.deal.companyTitle) || '—'}{c.phone ? ` · ${c.phone}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {c.temperature && <span className={`px-2 py-0.5 rounded-full text-xs ${TEMP_BADGE[c.temperature] || ''}`}>{tempRu(c.temperature)}</span>}
                  <span className="text-gray-500">{c.dealScore ?? '—'}/100</span>
                  <span className="text-gray-400">{c.managerScore != null ? `${c.managerScore}/10` : '—'}</span>
                </div>
              </div>
            ))}
            {data.calls.length === 0 && <p className="text-gray-400">Звонков нет.</p>}
          </div>
        </div>
      </div>

      <DealBitrixTimeline dealId={data.deal.bitrixDealId} />
    </div>
  );
}

interface TimelineItem { kind: 'comment' | 'activity'; text: string; author: string | null; createdAt: string | null; done?: boolean; activityType?: string | null }
interface DealTimelineData { items: TimelineItem[]; lastActivityAt: string | null; configured: boolean }

/**
 * Живой контекст сделки из Bitrix: комментарии и активности («что там происходит»).
 * collapsible — раскрываемый список: данные грузятся только при первом раскрытии
 * (чтобы карточка открывалась быстро, а Bitrix дёргался лишь по запросу).
 */
function DealBitrixTimeline({ dealId, collapsible = false }: { dealId: string | null; collapsible?: boolean }) {
  const [data, setData] = useState<DealTimelineData | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(!collapsible);
  const loadedRef = useRef(false);

  useEffect(() => {
    if (!open || loadedRef.current) return;
    loadedRef.current = true;
    let alive = true;
    setLoading(true); setErr('');
    (async () => {
      try {
        const r = await fetch(`/api/ai-sales/deals/${dealId}/timeline`);
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || 'Ошибка');
        if (alive) setData(j);
      } catch (e) { if (alive) setErr(e instanceof Error ? e.message : 'Ошибка'); }
      finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [open, dealId]);

  const body = loading ? <LoadingBlock /> : err ? <p className="text-sm text-red-600">{err}</p>
    : !data?.configured ? <p className="text-sm text-gray-400">Интеграция с Bitrix не настроена.</p>
    : data.items.length === 0 ? <p className="text-sm text-gray-400">Комментариев и активностей по сделке нет.</p>
    : (
      <div className="space-y-3">
        {data.items.map((it, i) => (
          <div key={i} className="flex gap-3 text-sm border-b border-gray-50 pb-2 last:border-0">
            <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${it.kind === 'comment' ? 'bg-[#029cda]' : it.done ? 'bg-emerald-500' : 'bg-amber-400'}`} />
            <div className="min-w-0 flex-1">
              <p className="text-gray-800 break-words">{it.text}</p>
              <div className="flex gap-2 text-xs text-gray-400 mt-0.5 flex-wrap">
                <span>{it.kind === 'comment' ? 'комментарий' : (it.activityType || 'активность')}{it.kind === 'activity' && (it.done ? ' · выполнена' : ' · запланирована')}</span>
                {it.author && <span>· {it.author}</span>}
                {it.createdAt && <span>· {new Date(it.createdAt).toLocaleString('ru-RU')}</span>}
              </div>
            </div>
          </div>
        ))}
      </div>
    );

  if (collapsible) {
    return (
      <div className="bg-white rounded-xl border border-gray-100 p-4">
        <button onClick={() => setOpen((v) => !v)} className="w-full flex items-center justify-between text-left">
          <span className="font-semibold text-gray-800">Активность в Bitrix</span>
          <span className="text-gray-400 text-sm">{open ? '▲ свернуть' : '▼ показать'}</span>
        </button>
        {open && <div className="mt-3">{body}</div>}
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-gray-100 p-4 mt-4">
      <p className="font-semibold text-gray-800 mb-3">Активность в Bitrix</p>
      {body}
    </div>
  );
}

/* ─────────── ИИ рекомендует — кому звонить сегодня ─────────── */
interface RecoItem {
  bitrixDealId: string; title: string | null; company: string | null; manager: string | null;
  dealUrl: string | null; severity: string; reason: string; action: string | null;
  temperature: string | null; dealScore: number | null; daysSinceCall: number | null;
}
/* ─────────── Сигналы РОПа (проактивная лента) ─────────── */
interface SignalItem {
  id: string; severity: 'critical' | 'risk' | 'opportunity'; kind: 'deal' | 'commitment' | 'coaching' | 'lost' | 'no_contact' | 'keyword';
  title: string; detail: string; action: string | null; link: string | null; manager: string | null; count: number | null;
  hiddenStatus?: 'done' | 'snoozed'; hiddenUntil?: string | null;
}
interface SignalsData {
  signals: SignalItem[];
  hidden: SignalItem[];
  hiddenCount: number;
  counts: { critical: number; risk: number; opportunity: number };
  digest: string;
}
const SIG_STYLE: Record<SignalItem['severity'], { dot: string; ring: string; label: string }> = {
  critical: { dot: 'bg-red-500', ring: 'border-red-200', label: '🔴 Критично' },
  risk: { dot: 'bg-amber-500', ring: 'border-amber-200', label: '🟠 Риск' },
  opportunity: { dot: 'bg-emerald-500', ring: 'border-emerald-200', label: '🟢 Возможность' },
};
const SIG_KIND: Record<SignalItem['kind'], string> = {
  deal: 'Сделка', commitment: 'Обещания', coaching: 'Коучинг', lost: 'Проигрыши', no_contact: 'Брошен клиент', keyword: 'Ключевые слова',
};

/** id сделки из сигнала вида deal-crit-<id> / deal-nc-<id> (для перехода в карточку). */
function signalDealId(s: SignalItem): string | null {
  const m = s.id.match(/^deal-(?:crit|risk|opp|nc)-(.+)$/);
  return m ? m[1] : null;
}

const SNOOZE_OPTS: Array<[number, string]> = [[1, '1 дн'], [3, '3 дн'], [7, '7 дн'], [14, '14 дн']];

/** Одна карточка сигнала: клик по заголовку сделки — открыть; действия — готово/отложить/вернуть. */
function SignalCard({ s, onOpen, onAct, busy }: {
  s: SignalItem;
  onOpen: (id: string) => void;
  onAct: (id: string, action: 'done' | 'snooze' | 'restore', days?: number) => void;
  busy: boolean;
}) {
  const [snoozeOpen, setSnoozeOpen] = useState(false);
  const dealId = signalDealId(s);
  const st = SIG_STYLE[s.severity];
  const hidden = !!s.hiddenStatus;
  const until = s.hiddenUntil ? new Date(s.hiddenUntil).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }) : null;

  return (
    <div className={`bg-white rounded-xl border ${st.ring} p-3 ${hidden ? 'opacity-70' : ''} ${busy ? 'pointer-events-none opacity-50' : ''}`}>
      <div className="flex items-start gap-3">
        <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${st.dot}`} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            {dealId ? (
              <button onClick={() => onOpen(dealId)} className="font-medium text-gray-900 text-sm text-left hover:text-[#029cda]">{s.title}</button>
            ) : (
              <span className="font-medium text-gray-900 text-sm">{s.title}</span>
            )}
            <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-500">{SIG_KIND[s.kind]}</span>
            {s.count != null && <span className="text-[11px] text-gray-400">×{s.count}</span>}
            {hidden && <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-500">{s.hiddenStatus === 'done' ? 'Готово' : `Отложено${until ? ` до ${until}` : ''}`}</span>}
          </div>
          <p className="text-sm text-gray-600 mt-0.5">{s.detail}</p>
          {s.action && <p className="text-xs text-[#029cda] mt-1">→ {s.action}</p>}
          <div className="flex items-center gap-3 text-xs text-gray-400 mt-2 flex-wrap">
            {s.manager && <span>{s.manager}</span>}
            {s.link && <a href={s.link} target="_blank" rel="noreferrer" className="hover:text-[#029cda]">Открыть в Bitrix ↗</a>}
            <span className="flex-1" />
            {hidden ? (
              <button onClick={() => onAct(s.id, 'restore')} className="px-2.5 py-1 rounded-full border border-gray-300 text-gray-600 hover:text-[#029cda]">Вернуть в ленту</button>
            ) : !snoozeOpen ? (
              <>
                <button onClick={() => onAct(s.id, 'done')} className="px-2.5 py-1 rounded-full border border-emerald-300 text-emerald-700 hover:bg-emerald-50">✓ Готово</button>
                <button onClick={() => setSnoozeOpen(true)} className="px-2.5 py-1 rounded-full border border-gray-300 text-gray-600 hover:text-[#029cda]">Отложить ▾</button>
              </>
            ) : (
              <>
                <span className="text-gray-400">Отложить на:</span>
                {SNOOZE_OPTS.map(([d, lbl]) => (
                  <button key={d} onClick={() => { setSnoozeOpen(false); onAct(s.id, 'snooze', d); }} className="px-2 py-1 rounded-full border border-gray-300 text-gray-600 hover:text-[#029cda]">{lbl}</button>
                ))}
                <button onClick={() => setSnoozeOpen(false)} className="px-2 py-1 text-gray-400 hover:text-gray-600">×</button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Signals({ onOpen }: { onOpen: (id: string) => void }) {
  const [data, setData] = useState<SignalsData | null>(null);
  const [period] = usePersistentPeriod();
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    setErr('');
    try {
      const r = await fetch(`/api/ai-sales/signals?${periodQS(period)}${showHidden ? '&hidden=1' : ''}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setData(j);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setLoading(false); }
  }, [period, showHidden]);
  useEffect(() => { load(); }, [load]);

  const act = async (id: string, action: 'done' | 'snooze' | 'restore', days?: number) => {
    setBusyId(id);
    try {
      const r = await jsonPost('/api/ai-sales/signals', { signalId: id, action, days });
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'Ошибка'); }
      await load({ silent: true });
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setBusyId(null); }
  };

  const copyDigest = async () => {
    if (!data?.digest) return;
    try { await navigator.clipboard.writeText(data.digest); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard недоступен */ }
  };

  if (err) return <div className="p-4 bg-red-50 text-red-700 rounded-xl">{err}</div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <h2 className="text-xl font-semibold text-[#1b2a4a]">Сигналы — что горит прямо сейчас</h2>
        <button onClick={() => load()} className="px-3 py-2 rounded-xl text-sm border border-gray-300 text-gray-700">Обновить</button>
      </div>
      <p className="text-sm text-gray-500 mb-4">Приоритетная лента для РОПа: критичные сделки, просроченные обещания клиентам, слабые этапы и всплески проигрышей. Отметьте «Готово» или «Отложить» — обработанное уходит из ленты.</p>
      {loading ? <LoadingBlock /> : !data ? null : (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <Kpi label="🔴 Критично" value={data.counts.critical} />
            <Kpi label="🟠 Риск" value={data.counts.risk} />
            <Kpi label="🟢 Возможности" value={data.counts.opportunity} />
          </div>

          {data.digest && (
            <div className="bg-[#029cda]/5 border border-[#029cda]/20 rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <p className="font-semibold text-gray-800">Дайджест на утро</p>
                <button onClick={copyDigest} className="text-xs px-2.5 py-1 rounded-full border border-gray-300 text-gray-600 hover:text-[#029cda]">{copied ? 'Скопировано' : 'Скопировать'}</button>
              </div>
              <pre className="text-sm text-gray-700 whitespace-pre-wrap font-sans leading-relaxed">{data.digest}</pre>
            </div>
          )}

          <div className="space-y-2">
            {data.signals.map((s) => (
              <SignalCard key={s.id} s={s} onOpen={onOpen} onAct={act} busy={busyId === s.id} />
            ))}
            {data.signals.length === 0 && <p className="text-sm text-gray-400 px-1 py-8 text-center">Критичных сигналов нет — можно работать в штатном режиме 👌</p>}
          </div>

          {(data.hiddenCount > 0 || showHidden) && (
            <div>
              <button onClick={() => setShowHidden((v) => !v)} className="text-sm text-gray-500 hover:text-[#029cda]">
                {showHidden ? '▲ Скрыть обработанные' : `▼ Показать обработанные (${data.hiddenCount})`}
              </button>
              {showHidden && (
                <div className="space-y-2 mt-2">
                  {data.hidden.map((s) => (
                    <SignalCard key={s.id} s={s} onOpen={onOpen} onAct={act} busy={busyId === s.id} />
                  ))}
                  {data.hidden.length === 0 && <p className="text-sm text-gray-400 px-1 py-4">Обработанных сигналов нет.</p>}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ─────────── Динамика во времени ─────────── */
interface TrendPoint {
  week: string; label: string; calls: number; analyzed: number;
  avgDealScore: number | null; avgManagerScore: number | null; hot: number; partial?: boolean;
}
interface TrendsData {
  weekly: TrendPoint[];
  delta: {
    calls: number; callsPrev: number; hot: number; hotPrev: number;
    avgDealScore: number | null; avgDealScorePrev: number | null;
    avgManagerScore: number | null; avgManagerScorePrev: number | null;
  };
}

/** Показатель с дельтой к прошлому периоду. higherIsBetter=false пока не нужен. */
function DeltaKpi({ label, value, prev, suffix = '' }: { label: string; value: number | null; prev: number | null; suffix?: string }) {
  const has = value != null && prev != null;
  const diff = has ? (value as number) - (prev as number) : null;
  const up = diff != null && diff > 0.0001;
  const down = diff != null && diff < -0.0001;
  const pct = has && (prev as number) !== 0 ? Math.round((diff as number) / Math.abs(prev as number) * 100) : null;
  return (
    <div className="bg-white rounded-xl border border-gray-100 p-4">
      <p className="text-xs text-gray-400">{label}</p>
      <p className="text-2xl font-bold text-gray-900 mt-1">{value ?? '—'}{value != null ? suffix : ''}</p>
      <p className={`text-xs mt-1 ${up ? 'text-emerald-600' : down ? 'text-red-600' : 'text-gray-400'}`}>
        {diff == null ? 'нет данных за прошлый период' : `${up ? '▲' : down ? '▼' : '='} ${diff > 0 ? '+' : ''}${Number(diff.toFixed(1))}${suffix}${pct != null ? ` (${pct > 0 ? '+' : ''}${pct}%)` : ''} к прошлому периоду`}
      </p>
    </div>
  );
}

/** Мини-график: столбцы (bars) с необязательной линией поверх (line, своя шкала). */
function MiniChart({ points, barKey, lineKey, lineMax, title, barLabel, lineLabel }: {
  points: TrendPoint[]; barKey: 'calls'; lineKey?: 'avgDealScore' | 'avgManagerScore'; lineMax?: number;
  title: string; barLabel: string; lineLabel?: string;
}) {
  const W = 640, H = 160, padL = 28, padR = 28, padB = 22, padT = 10;
  const n = points.length;
  const bw = n ? (W - padL - padR) / n : 0;
  const barMax = Math.max(1, ...points.map((p) => p[barKey]));
  const x = (i: number) => padL + bw * i + bw * 0.15;
  const yBar = (v: number) => H - padB - (v / barMax) * (H - padB - padT);
  const lm = lineMax ?? 100;
  const yLine = (v: number) => H - padB - (v / lm) * (H - padB - padT);
  const linePts = lineKey
    ? points.map((p, i) => ({ i, v: p[lineKey] })).filter((d) => d.v != null) as { i: number; v: number }[]
    : [];
  const path = linePts.map((d, k) => `${k === 0 ? 'M' : 'L'} ${(x(d.i) + bw * 0.35).toFixed(1)} ${yLine(d.v).toFixed(1)}`).join(' ');
  return (
    <div className="bg-white rounded-xl border border-gray-100 p-4">
      <div className="flex items-center justify-between mb-2">
        <p className="font-semibold text-gray-800 text-sm">{title}</p>
        <div className="flex gap-3 text-xs text-gray-400">
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-[#029cda]/60" />{barLabel}</span>
          {lineLabel && <span className="inline-flex items-center gap-1"><span className="h-2 w-3 rounded-full bg-amber-500" />{lineLabel}</span>}
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height: 160 }} preserveAspectRatio="none">
        {points.map((p, i) => (
          <g key={i}>
            <rect x={x(i)} y={yBar(p[barKey])} width={Math.max(1, bw * 0.7)} height={H - padB - yBar(p[barKey])} rx={2}
              className={p.partial ? 'fill-[#029cda]/20' : 'fill-[#029cda]/50'} />
            {(i % 2 === 0 || n <= 13) && <text x={x(i) + bw * 0.35} y={H - 6} textAnchor="middle" className="fill-gray-400" fontSize={9}>{p.partial ? 'тек.' : p.label}</text>}
          </g>
        ))}
        {path && <path d={path} fill="none" stroke="#f59e0b" strokeWidth={2} />}
        {linePts.map((d, k) => <circle key={k} cx={x(d.i) + bw * 0.35} cy={yLine(d.v)} r={2.5} fill="#f59e0b" />)}
      </svg>
    </div>
  );
}

function Trends() {
  const [data, setData] = useState<TrendsData | null>(null);
  const [weeks, setWeeks] = useState(12);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const r = await fetch(`/api/ai-sales/trends?weeks=${weeks}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setData(j);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setLoading(false); }
  }, [weeks]);
  useEffect(() => { load(); }, [load]);

  if (err) return <div className="p-4 bg-red-50 text-red-700 rounded-xl">{err}</div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <h2 className="text-xl font-semibold text-[#1b2a4a]">Динамика — прогресс во времени</h2>
        <div className="flex items-center gap-1">
          {[8, 12, 26].map((w) => (
            <button key={w} onClick={() => setWeeks(w)}
              className={`px-3 py-1.5 rounded-xl text-sm transition ${weeks === w ? 'bg-[#029cda] text-white' : 'border border-gray-300 text-gray-600 hover:bg-gray-50'}`}>{w} нед.</button>
          ))}
        </div>
      </div>
      <p className="text-sm text-gray-500 mb-4">Столбцы — звонки по неделям; текущая (неполная) неделя выделена бледным и в сравнение не входит. Сравнение — последние 6 полных недель против предыдущих 6 (средние взвешены по объёму).</p>
      {loading ? <LoadingBlock /> : !data ? null : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <DeltaKpi label="Звонки за период" value={data.delta.calls} prev={data.delta.callsPrev} />
            <DeltaKpi label="🔥 Горячие" value={data.delta.hot} prev={data.delta.hotPrev} />
            <DeltaKpi label="Ср. оценка сделки" value={data.delta.avgDealScore} prev={data.delta.avgDealScorePrev} />
            <DeltaKpi label="Ср. оценка менеджера" value={data.delta.avgManagerScore} prev={data.delta.avgManagerScorePrev} suffix="/10" />
          </div>
          <MiniChart points={data.weekly} barKey="calls" lineKey="avgDealScore" lineMax={100}
            title="Звонки и качество сделок по неделям" barLabel="звонки" lineLabel="Оценка сделки (0–100)" />
          <MiniChart points={data.weekly} barKey="calls" lineKey="avgManagerScore" lineMax={10}
            title="Звонки и оценка менеджеров по неделям" barLabel="звонки" lineLabel="оценка (0–10)" />
        </div>
      )}
    </div>
  );
}

/* ─────────── ИИ Insights ─────────── */
interface InsightsData {
  totalAnalyzed: number;
  topProducts: Array<{ name: string; count: number }>;
  topPainPoints: Array<{ name: string; count: number }>;
  topObjections: Array<{ text: string; count: number; unhandled: number }>;
  topCompetitors: Array<{ name: string; count: number }>;
  budgetNotDiscussedRate: number | null;
  procurementMentions: number;
  resultDistribution: Array<{ type: string; count: number }>;
  managerWeakCriteria: Array<{ key: string; avg: number }>;
  headlines: string[];
}
const CRIT_LABEL: Record<string, string> = {
  opening: 'приветствие', discovery: 'выявление потребности', questions: 'вопросы',
  pain_identification: 'выявление проблем', current_situation: 'текущая ситуация',
  decision_maker: 'выявление ЛПР', budget: 'обсуждение бюджета', timeline: 'сроки',
  procurement: 'закупки', objections: 'работа с возражениями',
  project_status: 'статус работ и сроки', project_risks: 'риски и препятствия',
  project_commitments: 'следующий шаг, ответственный и срок', project_feedback: 'работа с замечаниями заказчика',
  product_presentation: 'презентация продукта', next_step: 'следующий шаг', follow_up: 'договорённость о следующем контакте',
};
const RESULT_LABEL: Record<string, string> = {
  agreed: 'договорились', not_agreed: 'не договорились', callback: 'перезвонить',
  meeting_set: 'встреча назначена', send_quote: 'отправить КП', not_interested: 'неинтересно',
  no_contact: 'не дозвонились', other: 'другое',
};

function TopList({ title, rows, max, onRow }: { title: string; rows: Array<{ label: string; count: number; extra?: string }>; max: number; onRow?: (label: string) => void }) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 p-4">
      <p className="font-semibold text-gray-800 mb-3">{title}{onRow && rows.length > 0 && <span className="text-xs font-normal text-gray-400 ml-2">клик — по каким сделкам</span>}</p>
      {rows.length === 0 ? <p className="text-gray-400 text-sm">Нет данных.</p> : (
        <div className="space-y-2">
          {rows.map((r, i) => {
            const inner = (
              <>
                <div className="flex justify-between gap-2">
                  <span className="text-gray-700 truncate">{r.label}{r.extra ? <span className="text-red-500 text-xs ml-1">{r.extra}</span> : null}</span>
                  <span className="text-gray-500 shrink-0">{r.count}</span>
                </div>
                <div className="h-1.5 bg-gray-100 rounded-full mt-1 overflow-hidden">
                  <div className="h-full bg-[#029cda]" style={{ width: `${max ? Math.round((r.count / max) * 100) : 0}%` }} />
                </div>
              </>
            );
            return onRow ? (
              <button key={i} onClick={() => onRow(r.label)} className="w-full text-left text-sm rounded-lg -mx-1 px-1 py-0.5 hover:bg-sky-50/70 transition">{inner}</button>
            ) : (
              <div key={i} className="text-sm">{inner}</div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const RESULT_COLOR: Record<string, string> = {
  agreed: '#16a34a', meeting_set: '#0ea5e9', send_quote: '#029cda', callback: '#f59e0b',
  not_agreed: '#ef4444', not_interested: '#9ca3af', no_contact: '#6b7280', other: '#cbd5e1',
};

/** Сегментированная полоса-пропорция результатов звонков (наглядно, в одну строку). */
function ResultBar({ rows }: { rows: Array<{ type: string; count: number }> }) {
  const total = rows.reduce((n, r) => n + r.count, 0);
  if (!total) return <p className="text-gray-400 text-sm">Нет данных.</p>;
  const sorted = [...rows].sort((a, b) => b.count - a.count);
  return (
    <div>
      <div className="flex h-4 w-full rounded-full overflow-hidden">
        {sorted.map((r) => (
          <div key={r.type} title={`${RESULT_LABEL[r.type] || r.type}: ${r.count} (${Math.round((r.count / total) * 100)}%)`}
            style={{ width: `${(r.count / total) * 100}%`, background: RESULT_COLOR[r.type] || '#cbd5e1' }} />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-xs">
        {sorted.map((r) => (
          <span key={r.type} className="inline-flex items-center gap-1.5 text-gray-600">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: RESULT_COLOR[r.type] || '#cbd5e1' }} />
            {RESULT_LABEL[r.type] || r.type} · <b className="text-gray-800">{r.count}</b> ({Math.round((r.count / total) * 100)}%)
          </span>
        ))}
      </div>
    </div>
  );
}

/** Слабые этапы отдела с цветовым кодом балла (красный <5, жёлтый <7). */
function WeakCriteria({ rows }: { rows: Array<{ key: string; avg: number }> }) {
  if (!rows.length) return <p className="text-gray-400 text-sm">Нет данных.</p>;
  const color = (v: number) => (v < 5 ? '#ef4444' : v < 7 ? '#f59e0b' : '#16a34a');
  return (
    <div className="space-y-2">
      {rows.map((c) => (
        <div key={c.key} className="text-sm">
          <div className="flex justify-between gap-2">
            <span className="text-gray-700">{CRIT_LABEL[c.key] || c.key}</span>
            <span className="font-medium shrink-0" style={{ color: color(c.avg) }}>{c.avg}/10</span>
          </div>
          <div className="h-1.5 bg-gray-100 rounded-full mt-1 overflow-hidden">
            <div className="h-full rounded-full" style={{ width: `${Math.round((c.avg / 10) * 100)}%`, background: color(c.avg) }} />
          </div>
        </div>
      ))}
    </div>
  );
}

interface RecoBuckets { critical: RecoItem[]; risk: RecoItem[] }
type DrillKind = 'objection' | 'product' | 'pain' | 'competitor';
interface InsightDeal { callId: string; bitrixDealId: string | null; company: string | null; manager: string | null; dealUrl: string | null; startedAt: string | null; context: string | null; unhandled?: boolean }
const DRILL_TITLE: Record<DrillKind, string> = { objection: 'Возражение', product: 'Продукт', pain: 'Боль клиента', competitor: 'Конкурент' };

function Insights({ onOpen }: { onOpen: (id: string) => void }) {
  const [data, setData] = useState<InsightsData | null>(null);
  const [reco, setReco] = useState<RecoBuckets | null>(null);
  const [period] = usePersistentPeriod();
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [drill, setDrill] = useState<{ kind: DrillKind; label: string } | null>(null);
  const [drillItems, setDrillItems] = useState<InsightDeal[] | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const [ri, rr] = await Promise.all([
        fetch(`/api/ai-sales/insights?${periodQS(period)}`),
        fetch(`/api/ai-sales/recommendations?${periodQS(period)}`),
      ]);
      const ji = await ri.json();
      if (!ri.ok) throw new Error(ji.error || 'Ошибка');
      setData(ji);
      if (rr.ok) { const jr = await rr.json(); setReco({ critical: jr.critical || [], risk: jr.risk || [] }); }
      else setReco({ critical: [], risk: [] });
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setLoading(false); }
  }, [period]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!drill) { setDrillItems(null); return; }
    let alive = true;
    setDrillItems(null);
    (async () => {
      try {
        const r = await fetch(`/api/ai-sales/insights/deals?kind=${drill.kind}&value=${encodeURIComponent(drill.label)}&${periodQS(period)}`);
        const j = await r.json();
        if (alive) setDrillItems(r.ok ? (j.items || []) : []);
      } catch { if (alive) setDrillItems([]); }
    })();
    return () => { alive = false; };
  }, [drill, period]);

  if (err) return <div className="p-4 bg-red-50 text-red-700 rounded-xl">{err}</div>;

  const maxOf = (arr: Array<{ count: number }>) => arr.reduce((m, x) => Math.max(m, x.count), 0);
  const problems = reco ? [...reco.critical, ...reco.risk] : [];

  return (
    <div>
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-xl font-semibold text-[#1b2a4a] mb-1">Отчёты по отделу</h2>
          <p className="text-sm text-gray-500 mb-4">Что происходит за период и по каким сделкам проблемы. Клик по сделке — открыть карточку.</p>
        </div>
        <ExportButton period={period} />
      </div>
      {loading ? <LoadingBlock /> : !data ? null : (
        <div className="space-y-4">
          {data.headlines.length > 0 && (
            <div className="bg-[#029cda]/5 border border-[#029cda]/20 rounded-xl p-4">
              <p className="font-semibold text-gray-800 mb-2">Главное ({data.totalAnalyzed} звонков)</p>
              <ul className="space-y-1 text-sm text-gray-700">{data.headlines.map((h, i) => <li key={i}>• {h}</li>)}</ul>
            </div>
          )}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Kpi label="Проанализировано" value={data.totalAnalyzed} />
            <Kpi label="Проблемных сделок" value={problems.length} sub="требуют внимания" />
            <Kpi label="Без обсуждения бюджета" value={data.budgetNotDiscussedRate != null ? `${data.budgetNotDiscussedRate}%` : '—'} sub="в состоявшихся звонках" />
            <Kpi label="Упоминаний закупок" value={data.procurementMentions} sub="44-ФЗ/223-ФЗ/тендер" />
          </div>

          {/* Проблемные сделки — сразу видно, по какой сделке что не так */}
          <div className="bg-white rounded-xl border border-gray-100 p-4">
            <p className="font-semibold text-gray-800 mb-3">Проблемные сделки за период ({problems.length})</p>
            {problems.length === 0 ? <p className="text-gray-400 text-sm">Проблемных сделок нет — чисто 👌</p> : (
              <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                {problems.map((d) => (
                  <button key={`${d.severity}-${d.bitrixDealId}`} onClick={() => onOpen(d.bitrixDealId)}
                    className="w-full text-left rounded-xl border border-gray-100 p-3 hover:border-[#029cda]/40 hover:shadow-sm transition">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium text-gray-900 text-sm">{d.company || d.title || `Сделка #${d.bitrixDealId}`}</span>
                      <span className="flex items-center gap-2 shrink-0">
                        <span className={`h-2 w-2 rounded-full ${d.severity === 'critical' ? 'bg-red-500' : 'bg-amber-500'}`} />
                        {d.temperature && <span className={`px-2 py-0.5 rounded-full text-xs ${TEMP_BADGE[d.temperature] || ''}`}>{tempRu(d.temperature)}</span>}
                      </span>
                    </div>
                    <p className="text-sm text-gray-600 mt-1">{d.reason}</p>
                    <div className="flex gap-3 text-xs text-gray-400 mt-1 flex-wrap">
                      {d.manager && <span>{d.manager}</span>}
                      {d.dealScore != null && <span>{d.dealScore}/100</span>}
                      {d.daysSinceCall != null && <span>{d.daysSinceCall} дн. назад</span>}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Результаты звонков — сегментированная полоса */}
          <div className="bg-white rounded-xl border border-gray-100 p-4">
            <p className="font-semibold text-gray-800 mb-3">Результаты звонков</p>
            <ResultBar rows={data.resultDistribution} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <TopList title="Частые возражения" max={maxOf(data.topObjections)} onRow={(l) => setDrill({ kind: 'objection', label: l })} rows={data.topObjections.map((o) => ({ label: o.text, count: o.count, extra: o.unhandled ? `${o.unhandled} не отработано` : undefined }))} />
            <div className="bg-white rounded-xl border border-gray-100 p-4">
              <p className="font-semibold text-gray-800 mb-3">Слабые этапы отдела</p>
              <WeakCriteria rows={data.managerWeakCriteria} />
            </div>
            <TopList title="Востребованные продукты" max={maxOf(data.topProducts)} onRow={(l) => setDrill({ kind: 'product', label: l })} rows={data.topProducts.map((p) => ({ label: p.name, count: p.count }))} />
            <TopList title="Боли клиентов" max={maxOf(data.topPainPoints)} onRow={(l) => setDrill({ kind: 'pain', label: l })} rows={data.topPainPoints.map((p) => ({ label: p.name, count: p.count }))} />
            <TopList title="Конкуренты" max={maxOf(data.topCompetitors)} onRow={(l) => setDrill({ kind: 'competitor', label: l })} rows={data.topCompetitors.map((c) => ({ label: c.name, count: c.count }))} />
          </div>
        </div>
      )}

      {drill && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 p-4 overflow-y-auto" onClick={() => setDrill(null)}>
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl mt-10 max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between p-4 border-b border-gray-100">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">{DRILL_TITLE[drill.kind]}</p>
                <p className="font-semibold text-gray-900">«{drill.label}»{drillItems ? <span className="text-gray-400 font-normal"> · {drillItems.length}</span> : null}</p>
              </div>
              <button onClick={() => setDrill(null)} className="text-gray-400 hover:text-gray-700 text-xl leading-none">×</button>
            </div>
            <div className="p-4 overflow-y-auto space-y-2">
              {drillItems === null ? <LoadingBlock /> : drillItems.length === 0 ? <p className="text-gray-400 text-sm">Сделок не найдено.</p> : drillItems.map((d, i) => (
                <div key={i} className="rounded-xl border border-gray-100 p-3">
                  <div className="flex items-start justify-between gap-2">
                    {d.bitrixDealId
                      ? <button onClick={() => { setDrill(null); onOpen(d.bitrixDealId!); }} className="font-medium text-gray-900 text-sm text-left hover:text-[#029cda]">{d.company || `Сделка #${d.bitrixDealId}`}</button>
                      : <span className="font-medium text-gray-900 text-sm">{d.company || 'Без сделки'}</span>}
                    {d.unhandled != null && <span className={`shrink-0 text-xs px-1.5 py-0.5 rounded-full ${d.unhandled ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>{d.unhandled ? 'не отработано' : 'отработано'}</span>}
                  </div>
                  {d.context && <p className="text-sm text-gray-600 mt-1 italic">«{d.context}»</p>}
                  <div className="flex gap-3 text-xs text-gray-400 mt-1 flex-wrap">
                    {d.manager && <span>{d.manager}</span>}
                    {d.startedAt && <span>{new Date(d.startedAt).toLocaleDateString('ru-RU')}</span>}
                    {d.dealUrl && <a href={d.dealUrl} target="_blank" rel="noreferrer" className="hover:text-[#029cda]" onClick={(e) => e.stopPropagation()}>Bitrix ↗</a>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────── Чек-листы: соблюдение по шагам / средний балл / конверсия ─────────── */
interface StepCol { key: string; title: string }
interface StepCell { completed: number; total: number; pct: number | null }
interface ChecklistRow { bitrixUserId: string; name: string | null; calls: number; avgScore: number | null; cells: Record<string, StepCell> }
interface ChecklistData { steps: StepCol[]; managers: ChecklistRow[] }
interface ConvCellT { count: number; pct: number | null }
interface ConvRowT { bitrixUserId: string; name: string | null; calls: number; cells: Record<string, ConvCellT> }
interface ConvData { results: string[]; managers: ConvRowT[] }
interface StepCallT { callId: string; startedAt: string | null; clientTitle: string | null; dealUrl: string | null; score: number | null }
interface ObjRowM { bitrixUserId: string; name: string | null; callsWithObj: number; total: number; unhandled: number; handledPct: number | null }
interface ObjCallT { callId: string; startedAt: string | null; clientTitle: string | null; dealUrl: string | null; objections: Array<{ text: string; handled: boolean; recommendation: string | null }> }
type CheckMode = 'steps' | 'avg' | 'conv' | 'obj';

const pctColor = (v: number | null) => (v == null ? 'text-gray-300' : v >= 80 ? 'text-emerald-600' : v >= 50 ? 'text-amber-600' : 'text-red-600');

/** Кнопка выгрузки матрицы чек-листов в .xlsx за период. */
function MatrixExport({ period }: { period: Period }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const r = await fetch(`/api/ai-sales/reports/script-steps/export?${periodQS(period)}`);
      if (!r.ok) return;
      const blob = await r.blob();
      const cd = r.headers.get('Content-Disposition') || '';
      const m = cd.match(/filename\*=UTF-8''([^;]+)/);
      const name = m ? decodeURIComponent(m[1]) : 'Чек-листы.xlsx';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
    } finally { setBusy(false); }
  };
  return (
    <button onClick={run} disabled={busy}
      className="px-3 py-2 rounded-xl text-sm border border-gray-300 text-gray-700 hover:border-[#029cda] hover:text-[#029cda] disabled:opacity-50 inline-flex items-center gap-2">
      {busy && <Spinner />}<ExcelIcon />Экспорт в Excel
    </button>
  );
}

function Checklists({ onOpen, onOpenCall }: { onOpen: (id: string) => void; onOpenCall: (id: string) => void }) {
  const [mode, setMode] = useState<CheckMode>('steps');
  const [data, setData] = useState<ChecklistData | null>(null);
  const [conv, setConv] = useState<ConvData | null>(null);
  const [obj, setObj] = useState<ObjRowM[] | null>(null);
  const [period] = usePersistentPeriod();
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  // Провал по ячейке: звонки, где менеджер выполнил/провалил шаг.
  const [drill, setDrill] = useState<{ uid: string; key: string; completed: boolean; step: string; manager: string } | null>(null);
  const [drillItems, setDrillItems] = useState<StepCallT[] | null>(null);
  // Провал по возражениям: звонки менеджера с не отработанными возражениями.
  const [objDrill, setObjDrill] = useState<{ uid: string; manager: string; unhandled: boolean } | null>(null);
  const [objDrillItems, setObjDrillItems] = useState<ObjCallT[] | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      if (mode === 'conv') {
        const r = await fetch(`/api/ai-sales/reports/conversion?${periodQS(period)}`);
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || 'Ошибка');
        setConv(j);
      } else if (mode === 'obj') {
        const r = await fetch(`/api/ai-sales/reports/objections?${periodQS(period)}`);
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || 'Ошибка');
        setObj(j.items || []);
      } else {
        const r = await fetch(`/api/ai-sales/reports/script-steps?${periodQS(period)}`);
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || 'Ошибка');
        setData(j);
      }
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setLoading(false); }
  }, [period, mode]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!objDrill) { setObjDrillItems(null); return; }
    let alive = true;
    setObjDrillItems(null);
    (async () => {
      try {
        const r = await fetch(`/api/ai-sales/reports/objections/calls?uid=${encodeURIComponent(objDrill.uid)}&unhandled=${objDrill.unhandled ? 1 : 0}&${periodQS(period)}`);
        const j = await r.json();
        if (alive) setObjDrillItems(r.ok ? (j.items || []) : []);
      } catch { if (alive) setObjDrillItems([]); }
    })();
    return () => { alive = false; };
  }, [objDrill, period]);

  useEffect(() => {
    if (!drill) { setDrillItems(null); return; }
    let alive = true;
    setDrillItems(null);
    (async () => {
      try {
        const r = await fetch(`/api/ai-sales/reports/script-steps/calls?uid=${encodeURIComponent(drill.uid)}&key=${encodeURIComponent(drill.key)}&completed=${drill.completed ? 1 : 0}&${periodQS(period)}`);
        const j = await r.json();
        if (alive) setDrillItems(r.ok ? (j.items || []) : []);
      } catch { if (alive) setDrillItems([]); }
    })();
    return () => { alive = false; };
  }, [drill, period]);

  if (err) return <div className="p-4 bg-red-50 text-red-700 rounded-xl">{err}</div>;

  const MODES: Array<[CheckMode, string]> = [['steps', 'Соблюдение по шагам'], ['avg', 'Средний балл'], ['conv', 'Конверсия'], ['obj', 'Возражения']];

  return (
    <div>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-xl font-semibold text-[#1b2a4a] mb-1">Чек-листы и конверсия</h2>
          <p className="text-sm text-gray-500 mb-3">Работа менеджеров по чек-листам и результатам. Клик по ячейке шага — звонки; клик по менеджеру — карточка.</p>
        </div>
        {mode === 'steps' && <MatrixExport period={period} />}
      </div>
      <div className="flex flex-wrap gap-1 mb-3">
        {MODES.map(([k, label]) => (
          <button key={k} onClick={() => setMode(k)}
            className={`px-3 py-1.5 rounded-xl text-sm transition ${mode === k ? 'bg-[#029cda] text-white' : 'border border-gray-300 text-gray-600 hover:bg-gray-50'}`}>{label}</button>
        ))}
      </div>

      {loading ? <LoadingBlock /> : (
        <>
          {/* Соблюдение по шагам — матрица с провалом по ячейке */}
          {mode === 'steps' && (!data || data.managers.length === 0 ? (
            <p className="text-gray-400 text-sm px-1 py-8 text-center">Нет оценок скрипта за период. Убедитесь, что задан активный скрипт и звонки проанализированы.</p>
          ) : (
            <ScrollX className="bg-white rounded-2xl border border-gray-100">
              <table className="min-w-full text-sm">
                <thead className="bg-[#F6F7F9] text-gray-600">
                  <tr>
                    <th className="text-left font-medium px-3 py-2 whitespace-nowrap sticky left-0 bg-[#F6F7F9] z-10">Менеджер</th>
                    <th className="text-right font-medium px-3 py-2 whitespace-nowrap">Звонков</th>
                    <th className="text-right font-medium px-3 py-2 whitespace-nowrap">Ср. балл</th>
                    {data.steps.map((s) => (
                      <th key={s.key} className="text-right font-medium px-3 py-2 whitespace-nowrap max-w-[160px] truncate" title={s.title}>{s.title}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {data.managers.map((m) => (
                    <tr key={m.bitrixUserId} className="hover:bg-sky-50/40">
                      <td className="px-3 py-2 sticky left-0 bg-white z-10">
                        <button onClick={() => onOpen(m.bitrixUserId)} className="font-medium text-gray-900 text-left hover:text-[#029cda]">{m.name || `#${m.bitrixUserId}`}</button>
                      </td>
                      <td className="px-3 py-2 text-right text-gray-500">{m.calls}</td>
                      <td className={`px-3 py-2 text-right font-medium ${pctColor(m.avgScore)}`}>{m.avgScore != null ? `${m.avgScore}%` : '—'}</td>
                      {data.steps.map((s) => {
                        const c = m.cells[s.key];
                        const failed = c && c.pct != null && c.pct < 100 ? c.total - c.completed : 0;
                        return (
                          <td key={s.key} className={`px-3 py-2 text-right ${pctColor(c?.pct ?? null)}`} title={c ? `${c.completed}/${c.total} выполнено` : ''}>
                            {c && c.pct != null
                              ? <button onClick={() => setDrill({ uid: m.bitrixUserId, key: s.key, completed: failed === 0, step: s.title, manager: m.name || `#${m.bitrixUserId}` })}
                                  className="hover:underline">{c.pct}%</button>
                              : '—'}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollX>
          ))}

          {/* Средний балл по чек-листам — лидерборд */}
          {mode === 'avg' && (!data || data.managers.length === 0 ? (
            <p className="text-gray-400 text-sm px-1 py-8 text-center">Нет оценок скрипта за период.</p>
          ) : (
            <ScrollX className="bg-white rounded-2xl border border-gray-100">
              <table className="min-w-full text-sm">
                <thead className="bg-[#F6F7F9] text-gray-600">
                  <tr>
                    <th className="text-left font-medium px-3 py-2 w-10">#</th>
                    <th className="text-left font-medium px-3 py-2 whitespace-nowrap">Менеджер</th>
                    <th className="text-right font-medium px-3 py-2 whitespace-nowrap">Звонков</th>
                    <th className="text-right font-medium px-3 py-2 whitespace-nowrap">Средний балл</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {data.managers.map((m, i) => (
                    <tr key={m.bitrixUserId} className="hover:bg-sky-50/40">
                      <td className="px-3 py-2 text-gray-400">{i + 1}</td>
                      <td className="px-3 py-2"><button onClick={() => onOpen(m.bitrixUserId)} className="font-medium text-gray-900 text-left hover:text-[#029cda]">{m.name || `#${m.bitrixUserId}`}</button></td>
                      <td className="px-3 py-2 text-right text-gray-500">{m.calls}</td>
                      <td className={`px-3 py-2 text-right font-semibold ${pctColor(m.avgScore)}`}>{m.avgScore != null ? `${m.avgScore}%` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollX>
          ))}

          {/* Конверсия — менеджер × результаты */}
          {mode === 'conv' && (!conv || conv.managers.length === 0 ? (
            <p className="text-gray-400 text-sm px-1 py-8 text-center">Нет данных по результатам звонков за период.</p>
          ) : (
            <ScrollX className="bg-white rounded-2xl border border-gray-100">
              <table className="min-w-full text-sm">
                <thead className="bg-[#F6F7F9] text-gray-600">
                  <tr>
                    <th className="text-left font-medium px-3 py-2 whitespace-nowrap sticky left-0 bg-[#F6F7F9] z-10">Менеджер</th>
                    <th className="text-right font-medium px-3 py-2 whitespace-nowrap">Звонков</th>
                    {conv.results.map((t) => (
                      <th key={t} className="text-right font-medium px-3 py-2 whitespace-nowrap">{RESULT_LABEL[t] || t}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {conv.managers.map((m) => (
                    <tr key={m.bitrixUserId} className="hover:bg-sky-50/40">
                      <td className="px-3 py-2 sticky left-0 bg-white z-10"><button onClick={() => onOpen(m.bitrixUserId)} className="font-medium text-gray-900 text-left hover:text-[#029cda]">{m.name || `#${m.bitrixUserId}`}</button></td>
                      <td className="px-3 py-2 text-right text-gray-500">{m.calls}</td>
                      {conv.results.map((t) => {
                        const c = m.cells[t];
                        return <td key={t} className="px-3 py-2 text-right text-gray-700">{c ? <span><b>{c.count}</b> <span className="text-gray-400">({c.pct}%)</span></span> : '—'}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollX>
          ))}

          {/* Возражения по менеджерам — всего / не отработано / % отработки */}
          {mode === 'obj' && (!obj || obj.length === 0 ? (
            <p className="text-gray-400 text-sm px-1 py-8 text-center">Нет возражений за период.</p>
          ) : (
            <ScrollX className="bg-white rounded-2xl border border-gray-100">
              <table className="min-w-full text-sm">
                <thead className="bg-[#F6F7F9] text-gray-600">
                  <tr>
                    <th className="text-left font-medium px-3 py-2 whitespace-nowrap">Менеджер</th>
                    <th className="text-right font-medium px-3 py-2 whitespace-nowrap">Звонков с возр.</th>
                    <th className="text-right font-medium px-3 py-2 whitespace-nowrap">Всего возражений</th>
                    <th className="text-right font-medium px-3 py-2 whitespace-nowrap">Не отработано</th>
                    <th className="text-right font-medium px-3 py-2 whitespace-nowrap">% отработки</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {obj.map((m) => (
                    <tr key={m.bitrixUserId} className="hover:bg-sky-50/40">
                      <td className="px-3 py-2"><button onClick={() => onOpen(m.bitrixUserId)} className="font-medium text-gray-900 text-left hover:text-[#029cda]">{m.name || `#${m.bitrixUserId}`}</button></td>
                      <td className="px-3 py-2 text-right text-gray-500">{m.callsWithObj}</td>
                      <td className="px-3 py-2 text-right text-gray-700">{m.total}</td>
                      <td className="px-3 py-2 text-right">
                        {m.unhandled > 0
                          ? <button onClick={() => setObjDrill({ uid: m.bitrixUserId, manager: m.name || `#${m.bitrixUserId}`, unhandled: true })} className="font-semibold text-red-600 hover:underline">{m.unhandled}</button>
                          : <span className="text-emerald-600">0</span>}
                      </td>
                      <td className={`px-3 py-2 text-right font-medium ${pctColor(m.handledPct)}`}>{m.handledPct != null ? `${m.handledPct}%` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollX>
          ))}
        </>
      )}

      {objDrill && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 p-4 overflow-y-auto" onClick={() => setObjDrill(null)}>
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl mt-10 max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between p-4 border-b border-gray-100">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">{objDrill.manager} · не отработанные возражения</p>
                <p className="font-semibold text-gray-900">Звонки{objDrillItems ? <span className="text-gray-400 font-normal"> · {objDrillItems.length}</span> : null}</p>
              </div>
              <button onClick={() => setObjDrill(null)} className="text-gray-400 hover:text-gray-700 text-xl leading-none">×</button>
            </div>
            <div className="p-4 overflow-y-auto space-y-2">
              {objDrillItems === null ? <LoadingBlock /> : objDrillItems.length === 0 ? <p className="text-gray-400 text-sm">Звонков не найдено.</p> : objDrillItems.map((d) => (
                <div key={d.callId} className="rounded-xl border border-gray-100 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <button onClick={() => { setObjDrill(null); onOpenCall(d.callId); }} className="font-medium text-gray-900 text-sm text-left hover:text-[#029cda]">{d.clientTitle || 'Звонок'}</button>
                    {d.startedAt && <span className="shrink-0 text-xs text-gray-400">{new Date(d.startedAt).toLocaleDateString('ru-RU')}</span>}
                  </div>
                  <ul className="mt-1 space-y-1">
                    {d.objections.map((o, i) => (
                      <li key={i} className="text-sm text-gray-700">
                        <span className={`text-xs px-1.5 py-0.5 rounded-full mr-1 ${o.handled ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>{o.handled ? 'отраб.' : 'не отраб.'}</span>
                        {o.text}
                        {o.recommendation && <span className="block text-xs text-sky-600 pl-1">→ {o.recommendation}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {drill && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 p-4 overflow-y-auto" onClick={() => setDrill(null)}>
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl mt-10 max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between p-4 border-b border-gray-100">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">{drill.manager} · {drill.completed ? 'выполнил шаг' : 'провалил шаг'}</p>
                <p className="font-semibold text-gray-900">{drill.step}{drillItems ? <span className="text-gray-400 font-normal"> · {drillItems.length}</span> : null}</p>
              </div>
              <button onClick={() => setDrill(null)} className="text-gray-400 hover:text-gray-700 text-xl leading-none">×</button>
            </div>
            <div className="p-4 overflow-y-auto space-y-2">
              {drillItems === null ? <LoadingBlock /> : drillItems.length === 0 ? <p className="text-gray-400 text-sm">Звонков не найдено.</p> : drillItems.map((d) => (
                <div key={d.callId} className="rounded-xl border border-gray-100 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <button onClick={() => { setDrill(null); onOpenCall(d.callId); }} className="font-medium text-gray-900 text-sm text-left hover:text-[#029cda]">{d.clientTitle || 'Звонок'}</button>
                    {d.score != null && <span className="shrink-0 text-xs text-gray-400">скрипт {d.score}%</span>}
                  </div>
                  <div className="flex gap-3 text-xs text-gray-400 mt-1 flex-wrap">
                    {d.startedAt && <span>{new Date(d.startedAt).toLocaleString('ru-RU')}</span>}
                    {d.dealUrl && <a href={d.dealUrl} target="_blank" rel="noreferrer" className="hover:text-[#029cda]" onClick={(e) => e.stopPropagation()}>Bitrix ↗</a>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────── Обещания менеджеров (follow-up) ─────────── */
interface FollowUpItem {
  id: string; action: string; deadline: string | null; status: string; overdue: boolean;
  bitrixDealId: string | null; dealUrl: string | null; company: string | null; manager: string | null; createdAt: string | null;
}

function FollowUps() {
  const [items, setItems] = useState<FollowUpItem[]>([]);
  const [openCount, setOpenCount] = useState(0);
  const [overdueCount, setOverdueCount] = useState(0);
  const [status, setStatus] = useState('active');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const qs = new URLSearchParams();
      if (status === 'overdue') qs.set('status', 'overdue');
      else if (status === 'done') qs.set('status', 'done');
      const r = await fetch(`/api/ai-sales/followups?${qs}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setItems(j.items); setOpenCount(j.openCount); setOverdueCount(j.overdueCount);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setLoading(false); }
  }, [status]);
  useEffect(() => { load(); }, [load]);

  const complete = async (id: string) => {
    await fetch(`/api/ai-sales/followups/${id}/complete`, { method: 'POST' });
    load();
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="text-xl font-semibold text-[#1b2a4a]">
          Обещания менеджеров <span className="text-gray-400 text-base font-normal">· активных {openCount}{overdueCount ? <span className="text-red-500">, просрочено {overdueCount}</span> : null}</span>
        </h2>
        <Select value={status} onChange={setStatus} className="w-full sm:w-[180px]" ariaLabel="Статус"
          options={[{ value: 'active', label: 'Активные' }, { value: 'overdue', label: 'Просроченные' }, { value: 'done', label: 'Выполненные' }]} />
      </div>
      <p className="text-sm text-gray-500 mb-4">Обещания менеджеров из звонков («отправить КП», «перезвонить»). Отметьте выполненные.</p>
      {err && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-xl text-sm">{err}</div>}
      {loading ? <LoadingBlock /> : (
        <div className="space-y-2">
          {items.map((it) => (
            <div key={it.id} className={`flex items-center justify-between gap-3 bg-white rounded-xl border p-3 ${it.overdue ? 'border-red-200' : 'border-gray-100'}`}>
              <div className="min-w-0">
                <p className="text-sm text-gray-900">{it.action}</p>
                <div className="flex gap-3 text-xs text-gray-400 mt-1 flex-wrap">
                  <span>{it.company || (it.bitrixDealId ? `Сделка #${it.bitrixDealId}` : '—')}</span>
                  {it.manager && <span>{it.manager}</span>}
                  {it.deadline && <span className={it.overdue ? 'text-red-500' : ''}>срок: {new Date(it.deadline).toLocaleDateString('ru-RU')}</span>}
                  {it.overdue && <span className="text-red-500 font-medium">просрочено</span>}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {it.dealUrl && <a href={it.dealUrl} target="_blank" rel="noreferrer" className="text-xs text-gray-500 underline">Bitrix</a>}
                {it.status !== 'DONE' && <button onClick={() => complete(it.id)} className="px-3 py-1.5 rounded-xl text-sm bg-[#029cda] text-white">Выполнено</button>}
              </div>
            </div>
          ))}
          {items.length === 0 && <p className="text-gray-400 py-8 text-center">Обещаний нет.</p>}
        </div>
      )}
    </div>
  );
}

/* ─────────── Lost-deal analytics ─────────── */
interface LostData {
  total: number;
  reasons: Array<{ reason: string; label: string; count: number }>;
  deals: Array<{ bitrixDealId: string; company: string | null; manager: string | null; dealUrl: string | null; reason: string; reasonLabel: string; summary: string | null; closedAt: string | null }>;
}

function LostDeals({ onOpen }: { onOpen: (id: string) => void }) {
  const [data, setData] = useState<LostData | null>(null);
  const [period] = usePersistentPeriod();
  const [reasonFilter, setReasonFilter] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const r = await fetch(`/api/ai-sales/lost?${periodQS(period)}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setData(j);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setLoading(false); }
  }, [period]);
  useEffect(() => { load(); }, [load]);

  if (err) return <div className="p-4 bg-red-50 text-red-700 rounded-xl">{err}</div>;
  const maxR = data ? data.reasons.reduce((m, r) => Math.max(m, r.count), 1) : 1;
  const deals = data ? (reasonFilter ? data.deals.filter((d) => d.reason === reasonFilter) : data.deals) : [];

  return (
    <div>
      <h2 className="text-xl font-semibold text-[#1b2a4a] mb-1">Проигранные сделки</h2>
      <p className="text-sm text-gray-500 mb-4">Причины проигрыша по ИИ-разбору звонков (не только по полю Bitrix).</p>
      {loading ? <LoadingBlock /> : !data ? null : data.total === 0 ? (
        <p className="text-gray-400 py-8">Проигранных сделок с разбором за период нет. (Убедитесь, что синхронизация обновила статусы сделок.)</p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="bg-white rounded-xl border border-gray-100 p-4">
            <p className="font-semibold text-gray-800 mb-3">Причины ({data.total})</p>
            <div className="space-y-2">
              {data.reasons.map((r) => (
                <button key={r.reason} onClick={() => setReasonFilter(reasonFilter === r.reason ? '' : r.reason)}
                  className={`w-full text-left text-sm ${reasonFilter === r.reason ? 'text-[#029cda] font-medium' : 'text-gray-700'}`}>
                  <div className="flex justify-between"><span>{r.label}</span><span className="text-gray-500">{r.count}</span></div>
                  <div className="h-1.5 bg-gray-100 rounded-full mt-1 overflow-hidden"><div className="h-full bg-red-400" style={{ width: `${Math.round((r.count / maxR) * 100)}%` }} /></div>
                </button>
              ))}
            </div>
          </div>
          <div className="lg:col-span-2 bg-white rounded-xl border border-gray-100 p-4">
            <p className="font-semibold text-gray-800 mb-3">Сделки{reasonFilter ? ` · ${data.reasons.find((r) => r.reason === reasonFilter)?.label}` : ''}</p>
            <div className="space-y-2 max-h-[560px] overflow-y-auto">
              {deals.map((d) => (
                <button key={d.bitrixDealId} onClick={() => onOpen(d.bitrixDealId)} className="w-full text-left border-b border-gray-50 pb-2 hover:text-[#029cda]">
                  <div className="flex justify-between gap-2">
                    <span className="text-sm text-gray-900">{d.company || `Сделка #${d.bitrixDealId}`}</span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 shrink-0">{d.reasonLabel}</span>
                  </div>
                  {d.summary && <p className="text-xs text-gray-500 mt-1 line-clamp-2">{d.summary}</p>}
                  <div className="flex gap-3 text-xs text-gray-400 mt-1">{d.manager && <span>{d.manager}</span>}{d.closedAt && <span>{new Date(d.closedAt).toLocaleDateString('ru-RU')}</span>}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────── Настройки ИИ ─────────── */
function Settings() {
  const [s, setS] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [models, setModels] = useState<string[] | null>(null);
  const [modelsErr, setModelsErr] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const r = await fetch('/api/ai-sales/settings');
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || 'Ошибка');
        setS(j.settings);
      } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    })();
  }, []);

  // Каталог моделей self-hosted/OpenAI-совместимого шлюза — чтобы выбирать
  // реальный API id, а не переписывать вручную отображаемое имя (один раз
  // это уже привело к 404 "model not found").
  useEffect(() => {
    if (s?.['ai.provider'] !== 'selfhosted') return;
    if (models != null || modelsErr) return;
    (async () => {
      try {
        const r = await fetch('/api/ai-sales/settings/models');
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || 'Ошибка');
        setModels(j.models || []);
      } catch (e) { setModelsErr(e instanceof Error ? e.message : 'Ошибка'); }
    })();
  }, [s, models, modelsErr]);

  const set = (k: string, v: unknown) => setS((prev) => ({ ...(prev || {}), [k]: v }));
  const save = async () => {
    if (!s) return;
    setBusy(true); setMsg('');
    try {
      const updates = {
        'transcription.provider': s['transcription.provider'],
        'diarization.provider': s['diarization.provider'],
        'ai.provider': s['ai.provider'],
        'ai.model.analysis': s['ai.model.analysis'],
        'ai.model.roles': s['ai.model.roles'],
        'ai.model.rag': s['ai.model.rag'],
        'ai.model.briefSearch': s['ai.model.briefSearch'],
        'ai.model.brief': s['ai.model.brief'],
        // Промты брифа: если текст не отличается от стандартного — храним пусто (подхватятся будущие правки стандарта).
        'briefs.ropBitrixUserIds': String(s['briefs.ropBitrixUserIds'] ?? ''),
        'briefs.coachEnabled': s['briefs.coachEnabled'] !== false,
        'ai.brief.promptSearch': String(s['ai.brief.promptSearch'] ?? '').trim() === BRIEF_SEARCH_PROMPT_DEFAULT.trim() ? '' : String(s['ai.brief.promptSearch'] ?? ''),
        'ai.brief.promptBrief': String(s['ai.brief.promptBrief'] ?? '').trim() === BRIEF_COMPOSE_PROMPT_DEFAULT.trim() ? '' : String(s['ai.brief.promptBrief'] ?? ''),
        'ai.analysis_enabled': s['ai.analysis_enabled'],
        'ai.confidence_threshold': Number(s['ai.confidence_threshold']),
        'bitrix.auto_write': s['bitrix.auto_write'],
        'bitrix.auto_create_tasks': s['bitrix.auto_create_tasks'],
        'retention.transcript_days': Number(s['retention.transcript_days']),
      };
      const r = await fetch('/api/ai-sales/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ updates }) });
      const j = await r.json();
      setMsg(r.ok ? 'Сохранено' : (j.error || 'Ошибка'));
    } finally { setBusy(false); }
  };

  const [searchTesting, setSearchTesting] = useState(false);
  const [searchTest, setSearchTest] = useState<null | { error?: string; verdict?: { searches: boolean; message: string }; variants?: Array<{ variant: string; ok: boolean; ms: number; citations: number; urls: number; recentDates: number; preview: string; error?: string }> }>(null);
  const testSearch = async () => {
    setSearchTesting(true); setSearchTest(null);
    try {
      const r = await fetch('/api/ai-sales/settings/test-search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: String(s?.['ai.model.briefSearch'] ?? '') }) });
      const j = await r.json();
      setSearchTest(r.ok ? j : { error: j.error || 'Ошибка' });
    } catch (e) { setSearchTest({ error: e instanceof Error ? e.message : 'Ошибка' }); }
    finally { setSearchTesting(false); }
  };

  if (err) return <div className="p-4 bg-red-50 text-red-700 rounded-xl">{err}</div>;
  if (!s) return <LoadingBlock />;
  const str = (k: string, d = '') => (s[k] == null ? d : String(s[k]));
  const bool = (k: string) => s[k] === true;

  const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
    <div className="py-3 border-b border-gray-100">
      <label className="block text-sm font-medium text-gray-800 mb-1">{label}</label>
      {hint && <p className="text-xs text-gray-400 mb-2">{hint}</p>}
      {children}
    </div>
  );

  return (
    <div className="max-w-2xl">
      <h2 className="text-xl font-semibold text-[#1b2a4a] mb-1">Настройки AI</h2>
      <p className="text-sm text-gray-500 mb-4">Влияют на следующий анализ. Ключи Yandex, Anthropic и распознавания речи задаются в переменных окружения (Vercel).</p>

      <div className="bg-white rounded-xl border border-gray-100 px-5">
        <Field label="Провайдер транскрибации" hint="yandex_v3 — облако Yandex со спикерами (моно); selfhosted — свой сервер faster-whisper + pyannote (диаризация как у Voicee); yandex — SpeechKit v2 без диаризации; whisper — свой Whisper-endpoint. Меняется на лету, применится к следующим звонкам.">
          <Select value={str('transcription.provider', 'yandex_v3')} onChange={(v) => set('transcription.provider', v)} className="w-full" ariaLabel="Провайдер транскрибации"
            options={[
              { value: 'yandex_v3', label: 'Yandex SpeechKit v3 (спикеры, облако)' },
              { value: 'selfhosted', label: 'Свой сервер — Whisper (faster-whisper + pyannote)' },
              { value: 'gigaam', label: 'Свой сервер — GigaAM (Sber, русский) + pyannote' },
              { value: 'gigastt', label: 'Свой сервер — GigaSTT (быстрый, Rust) + pyannote' },
              { value: 'gigastt_native', label: 'Свой сервер — GigaSTT со своей диаризацией (без pyannote, самый быстрый)' },
              { value: 'yandex', label: 'Yandex SpeechKit v2 (без диаризации)' },
              { value: 'whisper', label: 'Whisper-endpoint' },
            ]} />
        </Field>
        <Field label="Диаризация (разделение спикеров)" hint="yandex — метки говорящих от самого SpeechKit (слабее на моно); pyannote — свой сервер точно режет по говорящим поверх текста Yandex (как Voicee). Для pyannote нужен SELFHOSTED_STT_URL.">
          <Select value={str('diarization.provider', 'yandex')} onChange={(v) => set('diarization.provider', v)} className="w-full" ariaLabel="Диаризация"
            options={[{ value: 'yandex', label: 'Yandex (встроенная)' }, { value: 'pyannote', label: 'pyannote (свой сервер, точнее)' }]} />
        </Field>
        <Field label="ИИ-провайдер анализа" hint="anthropic (Claude), yandex (YandexGPT) или selfhosted — любой OpenAI-совместимый шлюз/сервер (напр. Timeweb AI Gateway). Для selfhosted задайте в env Vercel: SELFHOSTED_LLM_URL, SELFHOSTED_LLM_API_KEY.">
          <Select value={str('ai.provider', 'yandex')} onChange={(v) => set('ai.provider', v)} className="w-full" ariaLabel="ИИ-провайдер"
            options={[{ value: 'yandex', label: 'YandexGPT' }, { value: 'anthropic', label: 'Anthropic Claude' }, { value: 'selfhosted', label: 'OpenAI-совместимый шлюз (напр. Timeweb AI Gateway)' }]} />
        </Field>
        {s['ai.provider'] === 'selfhosted' && (
          <datalist id="ai-model-catalog">
            {(models || []).map((m) => <option key={m} value={m} />)}
          </datalist>
        )}
        <Field
          label="Модель анализа звонка/сделки"
          hint={
            s['ai.provider'] === 'selfhosted'
              ? (modelsErr
                  ? `Не удалось получить каталог моделей шлюза: ${modelsErr}. Впишите id вручную — его можно скопировать со страницы шлюза (не отображаемое имя, а API id, напр. dashscope/qwen3.5-flash).`
                  : models == null
                    ? 'Загружаю каталог моделей шлюза…'
                    : `Каталог шлюза: ${models.length} моделей — начните печатать, появятся подсказки. Общая модель по умолчанию для всех ИИ-задач ниже, если для них не задана своя.`)
              : 'напр. claude-opus-5 (Anthropic) или имя модели YandexGPT. Общая модель по умолчанию для всех ИИ-задач ниже, если для них не задана своя.'
          }
        >
          <input value={str('ai.model.analysis')} onChange={(e) => set('ai.model.analysis', e.target.value)} list="ai-model-catalog" className="px-3 py-2 rounded-xl border border-gray-300 text-sm w-full" placeholder="claude-opus-5" />
        </Field>
        <Field label="Модель для разметки ролей" hint="Менеджер/Клиент по репликам — задача попроще, можно взять модель подешевле. Пусто — используется «Модель анализа звонка/сделки» выше.">
          <input value={str('ai.model.roles')} onChange={(e) => set('ai.model.roles', e.target.value)} list="ai-model-catalog" className="px-3 py-2 rounded-xl border border-gray-300 text-sm w-full" placeholder="(как модель анализа)" />
        </Field>
        <Field label="Модель для ассистента по базе знаний" hint="Ответы на вопросы по базе знаний (§31 ТЗ). Пусто — используется «Модель анализа звонка/сделки» выше.">
          <input value={str('ai.model.rag')} onChange={(e) => set('ai.model.rag', e.target.value)} list="ai-model-catalog" className="px-3 py-2 rounded-xl border border-gray-300 text-sm w-full" placeholder="(как модель анализа)" />
        </Field>
        <Field label="Поиск для брифов (ИИ-агент Timeweb)" hint="Поиск в интернете выполняет ИИ-агент Timeweb с включённой опцией «Поиск в интернете» (у шлюза Timeweb веб-поиска нет). Подключение — переменные BRIEF_SEARCH_AGENT_URL и BRIEF_SEARCH_AGENT_KEY на Vercel; модель агента выбирается в кабинете Timeweb. Ниже поле нужно только для OpenAI-совместимого агента, если он требует имя модели.">
          <input value={str('ai.model.briefSearch')} onChange={(e) => set('ai.model.briefSearch', e.target.value)} list="ai-model-catalog" className="px-3 py-2 rounded-xl border border-gray-300 text-sm w-full" placeholder="(модель шлюза по умолчанию)" />
          <div className="mt-2">
            <button type="button" onClick={testSearch} disabled={searchTesting}
              className="px-3 py-1.5 rounded-xl text-sm border border-gray-300 text-gray-700 hover:border-[#029cda] hover:text-[#029cda] disabled:opacity-50">
              {searchTesting ? 'Проверяю (до 30 с)…' : 'Проверить поиск'}
            </button>
          </div>
          {searchTest && (
            <div className="mt-2 space-y-2 text-sm">
              {searchTest.error && <div className="p-3 bg-red-50 text-red-700 rounded-xl">{searchTest.error}</div>}
              {searchTest.verdict && (
                <div className={`p-3 rounded-xl ${searchTest.verdict.searches ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-800'}`}>{searchTest.verdict.message}</div>
              )}
              {searchTest.variants?.map((v) => (
                <div key={v.variant} className="p-3 rounded-xl bg-[#F6F7F9] text-gray-700">
                  <div className="font-medium">{v.variant} · {Math.round(v.ms / 1000)} с · {v.ok ? `ссылок: ${v.citations + v.urls}, свежих дат: ${v.recentDates}` : 'ошибка'}</div>
                  {v.error && <div className="text-red-600 text-xs mt-1 break-words">{v.error}</div>}
                  {v.preview && <div className="text-xs text-gray-500 mt-1 whitespace-pre-wrap break-words">{v.preview}</div>}
                </div>
              ))}
            </div>
          )}
        </Field>
        <Field label="Модель анализа для брифов" hint="Модель шлюза Timeweb, которая из данных CRM и найденного собирает итоговый бриф. Пусто — используется модель поиска.">
          <input value={str('ai.model.brief')} onChange={(e) => set('ai.model.brief', e.target.value)} list="ai-model-catalog" className="px-3 py-2 rounded-xl border border-gray-300 text-sm w-full" placeholder="(как модель поиска)" />
        </Field>
        <Field label="Промт поиска для брифов" hint="Инструкция ИИ-агенту с веб-поиском: что искать по организации и региону. Пусто или стандартный текст — используется встроенный. Изменения действуют на новые брифы.">
          <textarea value={String(s?.['ai.brief.promptSearch'] || BRIEF_SEARCH_PROMPT_DEFAULT)} onChange={(e) => set('ai.brief.promptSearch', e.target.value)} rows={10}
            className="px-3 py-2 rounded-xl border border-gray-300 text-sm w-full font-mono leading-relaxed" />
          <button type="button" onClick={() => set('ai.brief.promptSearch', BRIEF_SEARCH_PROMPT_DEFAULT)} className="mt-1 text-xs text-[#029cda] hover:underline">Вернуть стандартный</button>
        </Field>
        <Field label="Промт сборки брифа" hint="Как из данных CRM и найденного собрать бриф: разделы и тон. Блок со списком триггеров (JSON для подсветки «новое») добавляется автоматически и не редактируется. Пусто или стандартный текст — используется встроенный.">
          <textarea value={String(s?.['ai.brief.promptBrief'] || BRIEF_COMPOSE_PROMPT_DEFAULT)} onChange={(e) => set('ai.brief.promptBrief', e.target.value)} rows={12}
            className="px-3 py-2 rounded-xl border border-gray-300 text-sm w-full font-mono leading-relaxed" />
          <button type="button" onClick={() => set('ai.brief.promptBrief', BRIEF_COMPOSE_PROMPT_DEFAULT)} className="mt-1 text-xs text-[#029cda] hover:underline">Вернуть стандартный</button>
        </Field>
        <Field label="Кому слать брифы по отложенным сделкам" hint="Bitrix-ID руководителя отдела продаж (РОП), через запятую. Брифы по сделкам на этапе «Отложенный спрос» приходят ему личным сообщением от Эко_бота. Пусто — пользователям с ролью «РОП» в админке.">
          <input value={String(s?.['briefs.ropBitrixUserIds'] ?? '')} onChange={(e) => set('briefs.ropBitrixUserIds', e.target.value)} className="px-3 py-2 rounded-xl border border-gray-300 text-sm w-full" placeholder="например 67" />
        </Field>
        <Field label="Разбор «как лучше ответить»">
          <label className="inline-flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={s?.['briefs.coachEnabled'] !== false} onChange={(e) => set('briefs.coachEnabled', e.target.checked)} /> присылать менеджеру личным сообщением от Эко_бота (название сделки, ссылка и текст ответа) — по звонкам за последние 2 суток</label>
        </Field>
        <Field label="Анализ включён">
          <label className="inline-flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={bool('ai.analysis_enabled')} onChange={(e) => set('ai.analysis_enabled', e.target.checked)} /> обрабатывать новые звонки</label>
        </Field>
        <Field label="Порог уверенности" hint="0..1 — ниже ИИ помечает «недостаточно данных»">
          <input type="number" step="0.05" min="0" max="1" value={str('ai.confidence_threshold', '0.5')} onChange={(e) => set('ai.confidence_threshold', e.target.value)} className="px-3 py-2 rounded-xl border border-gray-300 text-sm w-32" />
        </Field>
        <Field label="Автозапись в Bitrix" hint="Пока не активно — запись в CRM (задачи/комментарии) будет с подтверждением человеком.">
          <div className="flex flex-col gap-1 text-sm text-gray-700">
            <label className="inline-flex items-center gap-2"><input type="checkbox" checked={bool('bitrix.auto_write')} onChange={(e) => set('bitrix.auto_write', e.target.checked)} /> авто-запись результатов</label>
            <label className="inline-flex items-center gap-2"><input type="checkbox" checked={bool('bitrix.auto_create_tasks')} onChange={(e) => set('bitrix.auto_create_tasks', e.target.checked)} /> авто-создание задач</label>
          </div>
        </Field>
        <Field label="Хранение транскриптов, дней" hint="Через сколько дней удалять расшифровки звонков. Автоочистка пока не включена (будет отдельным заданием).">
          <input type="number" min="0" value={str('retention.transcript_days', '365')} onChange={(e) => set('retention.transcript_days', e.target.value)} className="px-3 py-2 rounded-xl border border-gray-300 text-sm w-32" />
        </Field>
      </div>

      <div className="flex items-center gap-3 mt-4">
        <button onClick={save} disabled={busy} className="px-4 py-2 rounded-xl text-sm bg-[#029cda] text-white disabled:opacity-50">Сохранить</button>
        {msg && <span className="text-sm text-gray-600">{msg}</span>}
      </div>

      <StageDictionaryPanel />
    </div>
  );
}

/* ─────────── Справочник этапов воронки (STAGE_ID Bitrix → этап РОП) ─────────── */
interface StageDictEntry { name: string; categoryId: string; pipeline: string; canonicalKey: string }
interface StageDictionary {
  updatedAt: string;
  dealStages: Record<string, StageDictEntry>;
  leadStatuses: Record<string, StageDictEntry>;
  categoryPipeline: Record<string, string>;
}
function StageDictTable({ title, idLabel, entries, groupByCategory }: {
  title: string; idLabel: string; entries: Array<[string, StageDictEntry]>; groupByCategory?: boolean;
}) {
  const unmatched = entries.filter(([, v]) => v.canonicalKey === 'unknown');
  if (entries.length === 0) return null;
  return (
    <div className="mt-4 first:mt-0">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">{title}</p>
      <div className="overflow-x-auto">
        <table className="min-w-full text-xs">
          <thead className="text-gray-500"><tr>
            <th className="text-left font-medium py-1 pr-3">{idLabel}</th>
            {groupByCategory && <th className="text-left font-medium py-1 pr-3">Воронка</th>}
            <th className="text-left font-medium py-1 pr-3">Название в Bitrix</th>
            <th className="text-left font-medium py-1">Этап</th>
          </tr></thead>
          <tbody>
            {entries.map(([id, v]) => (
              <tr key={id} className="border-t border-gray-50">
                <td className="py-1 pr-3 text-gray-400 whitespace-nowrap">{id}</td>
                {groupByCategory && <td className="py-1 pr-3 text-gray-500 whitespace-nowrap">{PIPELINE_LABEL_UI[v.pipeline] || v.pipeline}</td>}
                <td className="py-1 pr-3 text-gray-700 whitespace-nowrap">{v.name}</td>
                <td className="py-1">
                  {v.canonicalKey === 'unknown'
                    ? <span className="text-amber-600">не распознано</span>
                    : <span className="text-gray-700">{stageLabelOf(v.canonicalKey)}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {unmatched.length > 0 && (
          <p className="text-xs text-amber-600 mt-2">
            {unmatched.length} не распознано автоматически — можно переопределить вручную ключом aiSales.stageOverrides через API настроек.
          </p>
        )}
      </div>
    </div>
  );
}

function StageDictionaryPanel() {
  const [dict, setDict] = useState<StageDictionary | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setErr('');
    try {
      const r = await fetch('/api/ai-sales/stage-dictionary');
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setDict(j.dictionary);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const refresh = async () => {
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/ai-sales/stage-dictionary', { method: 'POST' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setDict(j.dictionary);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setBusy(false); }
  };

  const dealEntries = dict ? Object.entries(dict.dealStages) : [];
  const leadEntries = dict ? Object.entries(dict.leadStatuses) : [];

  return (
    <div className="max-w-3xl mt-8">
      <h2 className="text-xl font-semibold text-[#1b2a4a] mb-1">Этапы воронок</h2>
      <p className="text-sm text-gray-500 mb-4">
        Сопоставление стадий/статусов Bitrix (лид, сделка «Отдел продаж», сделка «Обслуживание сервиса») с этапами наших воронок — по нему речевая аналитика понимает, на каком этапе идёт звонок, и какой промпт-чеклист применять.
      </p>
      {err && <div className="mb-3 p-3 bg-red-50 text-red-700 rounded-xl text-sm">{err}</div>}
      <div className="bg-white rounded-xl border border-gray-100 p-4">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs text-gray-400">{dict ? `Обновлено: ${new Date(dict.updatedAt).toLocaleString('ru-RU')}` : 'Справочник ещё не собран'}</span>
          <button onClick={refresh} disabled={busy} className="px-3 py-1.5 rounded-xl text-xs bg-[#029cda] text-white disabled:opacity-50">
            {busy ? 'Обновляю…' : 'Обновить из Bitrix'}
          </button>
        </div>
        {dealEntries.length === 0 && leadEntries.length === 0 ? (
          <p className="text-sm text-gray-400">Справочник пуст — нажмите «Обновить из Bitrix» (нужен настроенный BITRIX24_WEBHOOK_URL).</p>
        ) : (
          <>
            <StageDictTable title="Сделки (Отдел продаж / Обслуживание сервиса)" idLabel="STAGE_ID" entries={dealEntries} groupByCategory />
            <StageDictTable title="Лиды" idLabel="STATUS_ID" entries={leadEntries} />
          </>
        )}
      </div>
    </div>
  );
}

/* ─────────── ИИ-теги ─────────── */
interface TagStat { slug: string; category: string; categoryLabel: string; label: string; count: number }
interface TagsData { groups: Array<{ category: string; categoryLabel: string; tags: TagStat[] }>; total: number }
const TAG_CAT_COLOR: Record<string, string> = {
  sales: 'bg-emerald-100 text-emerald-700', product: 'bg-sky-100 text-sky-700',
  risk: 'bg-red-100 text-red-700', client: 'bg-violet-100 text-violet-700', custom: 'bg-gray-100 text-gray-700',
};

function Tags({ onNavigate }: { onNavigate?: (t: NavTarget) => void }) {
  const [data, setData] = useState<TagsData | null>(null);
  const [period] = usePersistentPeriod();
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const r = await fetch(`/api/ai-sales/tags?${periodQS(period)}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setData(j);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setLoading(false); }
  }, [period]);
  useEffect(() => { load(); }, [load]);

  if (err) return <div className="p-4 bg-red-50 text-red-700 rounded-xl">{err}</div>;

  const maxCount = data ? data.groups.reduce((m, g) => Math.max(m, ...g.tags.map((t) => t.count)), 1) : 1;

  return (
    <div>
      <h2 className="text-xl font-semibold text-[#1b2a4a] mb-1">ИИ-теги</h2>
      <p className="text-sm text-gray-500 mb-4">Автотеги из разборов звонков. Клик по тегу — звонки с этим тегом.</p>
      {loading ? <LoadingBlock /> : !data ? null : data.groups.length === 0 ? (
        <p className="text-gray-400 py-8">Тегов пока нет — появятся после анализа звонков.</p>
      ) : (
        <div className="space-y-5">
          {data.groups.map((g) => (
            <div key={g.category}>
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-2">{g.categoryLabel}</p>
              <div className="flex flex-wrap gap-2">
                {g.tags.map((t) => (
                  <button key={t.slug} onClick={() => onNavigate?.({ tab: 'ai-calls', tag: t.slug })}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm ${TAG_CAT_COLOR[t.category] || 'bg-gray-100 text-gray-700'} hover:ring-2 hover:ring-[#029cda]/30`}
                    style={{ fontSize: `${0.8 + Math.min(0.5, (t.count / maxCount) * 0.5)}rem` }}>
                    {t.label}<span className="opacity-60">{t.count}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ─────────── Менеджеры ─────────── */
interface ManagerRow {
  bitrixUserId: string; name: string | null; calls: number; analyzed: number;
  departmentName: string | null; scoredCalls: number; avgCallScore: number | null;
  deals: number; hotDeals: number; avgManagerScore: number | null; avgDealScore: number | null;
}

function Managers({ onOpen }: { onOpen: (id: string) => void }) {
  const [items, setItems] = useState<ManagerRow[]>([]);
  const [department, setDepartment] = useState('');
  const [period] = usePersistentPeriod();
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const r = await fetch(`/api/ai-sales/managers?${periodQS(period)}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setItems(j.items);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setLoading(false); }
  }, [period]);
  useEffect(() => { load(); }, [load]);

  const departments = [...new Set(items.flatMap((m) => m.departmentName ? [m.departmentName] : []))].sort();
  const visible = department ? items.filter((m) => m.departmentName === department) : items;

  if (err) return <div className="p-4 bg-red-50 text-red-700 rounded-xl">{err}</div>;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="text-xl font-semibold text-[#1b2a4a]">Менеджеры</h2>
        <Select value={department} onChange={setDepartment} ariaLabel="Отдел" options={[
          { value: '', label: 'Все отделы' },
          ...departments.map((name) => ({ value: name, label: name })),
        ]} />
        <ExportButton period={period} />
      </div>
      {loading ? <LoadingBlock /> : (
        <ScrollX className="bg-white rounded-2xl border border-gray-100">
          <table className="min-w-full text-sm">
            <thead className="bg-[#F6F7F9] text-gray-600">
              <tr>{['Менеджер', 'Звонков', 'Сделок', '🔥 Горячих', 'Оценка по звонкам', 'Оц. менеджера по сделкам', 'Оц. сделки'].map((h) => (
                <th key={h} className="text-left font-medium px-3 py-2 whitespace-nowrap">{h}</th>))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {visible.map((m) => (
                <tr key={m.bitrixUserId} onClick={() => onOpen(m.bitrixUserId)} className="hover:bg-sky-50/60 cursor-pointer">
                  <td className="px-3 py-2 font-medium text-gray-900">{m.name || `#${m.bitrixUserId}`}</td>
                  <td className="px-3 py-2">{m.calls}<span className="text-gray-400"> ({m.analyzed})</span></td>
                  <td className="px-3 py-2">{m.deals}</td>
                  <td className="px-3 py-2">{m.hotDeals}</td>
                  <td className="px-3 py-2 font-medium">{m.avgCallScore != null ? `${m.avgCallScore}/10 (${m.scoredCalls})` : '—'}</td>
                  <td className="px-3 py-2 font-medium">{m.avgManagerScore != null ? `${m.avgManagerScore}/10` : '—'}</td>
                  <td className="px-3 py-2">{m.avgDealScore ?? '—'}</td>
                </tr>
              ))}
              {visible.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-gray-400">Нет данных.</td></tr>}
            </tbody>
          </table>
        </ScrollX>
      )}
    </div>
  );
}

interface ManagerDetailData {
  bitrixUserId: string; name: string | null; avatarUrl: string | null; metrics: ManagerRow;
  criteria: Array<{ key: string; label: string; avg: number }>;
  strengths: string[]; weaknesses: string[];
  recentCalls: Array<{ id: string; startedAt: string | null; callType: string | null; managerScore: number | null; temperature: string | null }>;
}

/** Фото менеджера с загрузкой/удалением — настройки карточки менеджера. */
function ManagerAvatar({ bitrixUserId, avatarUrl, onChange }: { bitrixUserId: string; avatarUrl: string | null; onChange: (url: string | null) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const upload = async (file: File) => {
    setBusy(true); setErr('');
    try {
      const fd = new FormData(); fd.append('file', file);
      const r = await fetch(`/api/ai-sales/managers/${bitrixUserId}/avatar`, { method: 'POST', body: fd });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Не удалось загрузить фото');
      onChange(j.avatarUrl);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true); setErr('');
    try {
      const r = await fetch(`/api/ai-sales/managers/${bitrixUserId}/avatar`, { method: 'DELETE' });
      if (!r.ok) throw new Error('Не удалось удалить фото');
      onChange(null);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setBusy(false); }
  };

  return (
    <div className="flex items-center gap-3">
      <div className="relative group shrink-0">
        <input ref={inputRef} type="file" accept="image/*" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ''; }} />
        <button type="button" onClick={() => inputRef.current?.click()} disabled={busy}
          title="Загрузить фото"
          className="size-16 rounded-2xl bg-[#F6F7F9] overflow-hidden grid place-items-center relative disabled:opacity-60">
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatarUrl} alt="" className="size-16 object-cover" />
          ) : (
            <UserRound className="w-7 h-7 text-gray-400" />
          )}
          <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition grid place-items-center">
            {busy ? <Spinner size={16} color="#fff" /> : <Camera className="w-5 h-5 text-white" />}
          </span>
        </button>
      </div>
      {avatarUrl && (
        <button type="button" onClick={remove} disabled={busy}
          title="Удалить фото" className="text-gray-400 hover:text-red-500 disabled:opacity-60">
          <Trash2 className="w-4 h-4" />
        </button>
      )}
      {err && <span className="text-xs text-red-600">{err}</span>}
    </div>
  );
}

function ManagerDetail({ id, onBack, onOpenCall }: { id: string; onBack: () => void; onOpenCall?: (id: string) => void }) {
  const [data, setData] = useState<ManagerDetailData | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    (async () => {
      try {
        const r = await fetch(`/api/ai-sales/managers/${id}`);
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || 'Ошибка');
        setData(j);
      } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    })();
  }, [id]);

  if (err) return <div className="p-4 bg-red-50 text-red-700 rounded-xl">{err} <button onClick={onBack} className="underline ml-2">Назад</button></div>;
  if (!data) return <LoadingBlock />;
  const m = data.metrics;

  return (
    <div>
      <button onClick={onBack} className="text-sm text-[#029cda] mb-4">← К менеджерам</button>
      <div className="flex items-center gap-4 mb-4">
        <ManagerAvatar bitrixUserId={data.bitrixUserId} avatarUrl={data.avatarUrl}
          onChange={(url) => setData((d) => d && { ...d, avatarUrl: url })} />
        <h2 className="text-xl font-semibold text-[#1b2a4a]">{data.name || `#${data.bitrixUserId}`}</h2>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-5">
        <Kpi label={`Оценка по звонкам (${m.scoredCalls})`} value={m.avgCallScore != null ? `${m.avgCallScore}/10` : '—'} />
        <Kpi label="Оценка (по сделкам)" value={m.avgManagerScore != null ? `${m.avgManagerScore}/10` : '—'} />
        <Kpi label="Звонков" value={m.calls} sub={`Проанализировано: ${m.analyzed}`} />
        <Kpi label="Сделок" value={m.deals} />
        <Kpi label="🔥 Горячих" value={m.hotDeals} />
        <Kpi label="Ср. оценка сделки" value={m.avgDealScore ?? '—'} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {data.criteria.length ? (
          <TopList title="Навыки по критериям (0–10)" max={10} rows={data.criteria.map((c) => ({ label: c.label, count: c.avg }))} />
        ) : (
          <p className="bg-white rounded-xl border border-gray-100 p-4 text-sm text-gray-500">
            За выбранный период нет баллов по текущим критериям отдела.
          </p>
        )}
        <div className="bg-white rounded-xl border border-gray-100 p-4 space-y-3">
          {data.strengths.length > 0 && (<div><p className="text-xs font-semibold uppercase tracking-wide text-emerald-600 mb-1">Сильные стороны</p><ul className="list-disc pl-5 text-sm text-gray-700">{data.strengths.map((s, i) => <li key={i}>{s}</li>)}</ul></div>)}
          {data.weaknesses.length > 0 && (<div><p className="text-xs font-semibold uppercase tracking-wide text-amber-600 mb-1">Зоны роста</p><ul className="list-disc pl-5 text-sm text-gray-700">{data.weaknesses.map((s, i) => <li key={i}>{s}</li>)}</ul></div>)}
          {data.strengths.length === 0 && data.weaknesses.length === 0 && <p className="text-gray-400 text-sm">Недостаточно данных по сильным/слабым сторонам.</p>}
        </div>
      </div>
      <div className="bg-white rounded-xl border border-gray-100 p-4 mt-4">
        <p className="font-semibold text-gray-800 mb-3">Последние звонки</p>
        <div className="space-y-2">
          {data.recentCalls.map((c) => (
            <div key={c.id} onClick={() => onOpenCall?.(c.id)}
              className={`flex items-center justify-between text-sm border-b border-gray-50 pb-2 ${onOpenCall ? 'cursor-pointer hover:bg-sky-50/60 -mx-1 px-1 rounded' : ''}`}>
              <span className="text-gray-700">{c.startedAt ? new Date(c.startedAt).toLocaleString('ru-RU') : '—'}
                {c.callType && <span className="ml-2 text-xs text-gray-400">{CALL_TYPE_LABEL[c.callType] || c.callType}</span>}</span>
              <div className="flex items-center gap-2">
                {c.temperature && <span className={`px-2 py-0.5 rounded-full text-xs ${TEMP_BADGE[c.temperature] || ''}`}>{tempRu(c.temperature)}</span>}
                <span className="text-gray-400">{c.managerScore != null ? `${c.managerScore}/10` : '—'}</span>
              </div>
            </div>
          ))}
          {data.recentCalls.length === 0 && <p className="text-gray-400 text-sm">Звонков нет.</p>}
        </div>
      </div>
    </div>
  );
}

/* ─────────── Отделы (структура + распределение сотрудников) ─────────── */
interface DeptRow { id: string; name: string; slug: string | null; analysisPrompt: string | null; sort: number; managerCount: number }
interface DeptManager { bitrixUserId: string; name: string | null; departmentId: string | null; active: boolean }

const jsonPost = (url: string, body: unknown, method = 'POST') =>
  fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/* ─────────── Поиск по всем звонкам (полнотекстовый) ─────────── */
interface SearchMatchT {
  callId: string; segmentIdx: number; role: string | null; startMs: number | null;
  snippet: string; text: string; startedAt: string | null; managerName: string | null;
  clientTitle: string | null; phone: string | null; dealUrl: string | null; leadUrl: string | null;
}

/** Рендер сниппета ts_headline: [[…]] → жёлтая подсветка. */
function Snippet({ text }: { text: string }) {
  const parts = text.split(/\[\[|\]\]/);
  // Чётные индексы — обычный текст, нечётные — подсвеченное совпадение.
  return (
    <>
      {parts.map((p, i) => (i % 2 === 1
        ? <mark key={i} className="bg-yellow-200 text-gray-900 rounded px-0.5">{p}</mark>
        : <span key={i}>{p}</span>))}
    </>
  );
}

function Search({ onOpen }: { onOpen: (callId: string, startMs: number | null) => void }) {
  const [q, setQ] = useState('');
  const [matches, setMatches] = useState<SearchMatchT[]>([]);
  const [total, setTotal] = useState(0);
  const [departmentOptions, setDepartmentOptions] = useState<Array<{ id: string; name: string }>>([]);
  const [department, setDepartment] = useState('');
  const [period] = usePersistentPeriod();
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    fetch('/api/ai-sales/departments')
      .then((r) => r.json())
      .then((j) => { if (Array.isArray(j.departments)) setDepartmentOptions(j.departments.map((d: { id: string; name: string }) => ({ id: d.id, name: d.name }))); })
      .catch(() => {});
  }, []);

  const run = useCallback(async () => {
    if (!q.trim()) return;
    setLoading(true); setErr(''); setSearched(true);
    try {
      const qs = periodQS(period);
      qs.set('q', q.trim());
      if (department) qs.set('department', department);
      const r = await fetch(`/api/ai-sales/search?${qs}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setMatches(j.matches); setTotal(j.total);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setLoading(false); }
  }, [q, department, period]);

  const suggestions = ['дорого', 'подумаю', 'конкурент', 'отправьте КП', 'перезвоните', 'не интересно'];

  return (
    <div>
      <h2 className="text-xl font-semibold text-[#1b2a4a] mb-1">Поиск по звонкам</h2>
      <p className="text-sm text-gray-500 mb-4">Полнотекстовый поиск по репликам всех расшифрованных звонков. Клик по результату — переход к звонку и моменту записи.</p>

      <div className="flex gap-2 mb-3 flex-wrap">
        <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') run(); }}
          placeholder="Например: дорого, отправьте КП, конкурент…"
          className="flex-1 min-w-[220px] px-3 py-2 rounded-xl border border-gray-300 text-sm outline-none focus:border-[#029cda]" />
        <Select value={department} onChange={setDepartment} className="w-full sm:w-[180px]" ariaLabel="Отдел"
          options={[{ value: '', label: 'Все отделы' }, ...departmentOptions.map((d) => ({ value: d.id, label: d.name }))]} />
        <button onClick={run} disabled={loading || !q.trim()}
          className="px-4 py-2 rounded-xl text-sm bg-[#029cda] text-white disabled:opacity-50">Искать</button>
      </div>

      <div className="flex flex-wrap gap-2 mb-3">
        {suggestions.map((s) => (
          <button key={s} onClick={() => { setQ(s); setTimeout(run, 0); }}
            className="text-xs px-2.5 py-1 rounded-full bg-[#F6F7F9] text-gray-600 hover:text-[#029cda]">{s}</button>
        ))}
      </div>

      {err && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-xl text-sm">{err}</div>}

      {loading ? <LoadingBlock /> : searched && (
        <div>
          <p className="text-sm text-gray-500 mb-3">Найдено реплик: <b>{total}</b>{total > matches.length ? ` (показаны первые ${matches.length})` : ''}</p>
          <ul className="space-y-2">
            {matches.map((m, i) => (
              <li key={`${m.callId}-${m.segmentIdx}-${i}`}
                onClick={() => onOpen(m.callId, m.startMs)}
                className="bg-white border border-gray-100 rounded-xl p-3 shadow-sm hover:shadow-md hover:bg-sky-50/60 transition cursor-pointer">
                <div className="flex items-center gap-2 text-xs text-gray-400 mb-1">
                  <span>{m.startedAt ? new Date(m.startedAt).toLocaleString('ru-RU') : '—'}</span>
                  {m.managerName && <span>· {m.managerName}</span>}
                  {m.clientTitle && <span>· {m.clientTitle}</span>}
                  {m.startMs != null && <span className="ml-auto text-[#029cda]">▶ {ms2tc(m.startMs)}</span>}
                </div>
                <p className="text-sm">
                  <span className={`font-medium mr-1 ${m.role === 'CLIENT' ? 'text-emerald-700' : m.role === 'MANAGER' ? 'text-gray-900' : 'text-gray-500'}`}>
                    {m.role === 'MANAGER' ? 'Менеджер:' : m.role === 'CLIENT' ? 'Клиент:' : ''}
                  </span>
                  <span className="text-gray-700"><Snippet text={m.snippet} /></span>
                </p>
              </li>
            ))}
            {matches.length === 0 && <li className="text-sm text-gray-400">Ничего не найдено.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ─────────── Контроль качества ИИ (эталон руководителя vs модель) ─────────── */
interface QcMetricT { count: number; mae: number | null; bias: number | null; pearson: number | null; within: number | null }
interface QcRowT {
  callId: string; startedAt: string | null; managerName: string | null; clientTitle: string | null;
  reviewerEmail: string | null; humanDeal: number | null; humanManager: number | null;
  llmDeal: number | null; llmManager: number | null; promptVersion: string | null; model: string | null;
}
interface QcDataT {
  summary: { count: number; deal: QcMetricT; manager: QcMetricT; byVersion: Array<{ promptVersion: string; count: number; dealMae: number | null; managerMae: number | null }> };
  rows: QcRowT[];
}

/* ─────────── Триггеры (внешние поводы, найденные во всех звонках) ─────────── */
interface TriggerRowT {
  callId: string; startedAt: string | null; managerName: string | null; clientTitle: string | null;
  dealUrl: string | null; leadUrl: string | null; pipeline: string | null; stageLabel: string | null;
  triggerType: string; description: string | null; quote: string | null;
}

function Triggers({ onOpen }: { onOpen: (callId: string) => void }) {
  const [items, setItems] = useState<TriggerRowT[]>([]);
  const [period] = usePersistentPeriod();
  const [type, setType] = useState('');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const qs = periodQS(period);
      if (type) qs.set('type', type);
      const r = await fetch(`/api/ai-sales/triggers?${qs}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setItems(j.items || []);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setLoading(false); }
  }, [period, type]);
  useEffect(() => { load(); }, [load]);

  const typeOptions = Object.entries(TRIGGER_TYPE_LABEL_UI).filter(([k]) => k !== 'none');

  return (
    <div>
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <h2 className="text-xl font-semibold text-[#1b2a4a] whitespace-nowrap">Триггеры <span className="text-gray-400 text-base font-normal">({items.length})</span></h2>
        <Select value={type} onChange={setType} className="w-full sm:w-[280px]" ariaLabel="Тип триггера"
          options={[{ value: '', label: 'Все типы' }, ...typeOptions.map(([k, label]) => ({ value: k, label }))]} />
      </div>
      <p className="text-sm text-gray-500 mb-3">Звонки, где клиент назвал внешний повод обратиться сейчас или повод для движения сделки (прокуратура, смена руководителя, новый закон, бюджет, закупка и т.п.) — со слов клиента, найдено ИИ при анализе звонка.</p>
      {err && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-xl text-sm">{err}</div>}
      {loading ? <LoadingBlock /> : items.length === 0 ? (
        <p className="text-sm text-gray-400 mt-4">Триггеров за период не найдено.</p>
      ) : (
        <div className="space-y-2 mt-4">
          {items.map((it) => (
            <div key={it.callId} onClick={() => onOpen(it.callId)}
              className="bg-white rounded-xl border border-gray-100 p-4 cursor-pointer hover:bg-sky-50/60">
              <div className="flex items-center justify-between gap-2 flex-wrap mb-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm text-gray-800">{it.startedAt ? new Date(it.startedAt).toLocaleString('ru-RU') : '—'}</span>
                  <span className="text-sm text-gray-500">{it.clientTitle || '—'}</span>
                  {it.managerName && <span className="text-xs text-gray-400">· {it.managerName}</span>}
                </div>
                <div className="flex items-center gap-2">
                  {it.pipeline && <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">{PIPELINE_LABEL_UI[it.pipeline] || it.pipeline}{it.stageLabel ? ` — ${it.stageLabel}` : ''}</span>}
                  {(it.dealUrl || it.leadUrl) && (
                    <a href={it.dealUrl || it.leadUrl || '#'} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}
                      className="text-xs text-[#029cda] hover:underline">{it.dealUrl ? 'Сделка' : 'Лид'} в Bitrix</a>
                  )}
                </div>
              </div>
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-700 mb-1">{TRIGGER_TYPE_LABEL_UI[it.triggerType] || it.triggerType}</p>
              {it.description && <p className="text-sm text-gray-700">{it.description}</p>}
              {it.quote && <p className="text-sm text-gray-500 italic mt-1">«{it.quote}»</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Qc({ onOpen }: { onOpen: (callId: string) => void }) {
  const [data, setData] = useState<QcDataT | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetch('/api/ai-sales/qc')
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Ошибка'); return j; })
      .then((j) => setData(j))
      .catch((e) => setErr(e instanceof Error ? e.message : 'Ошибка'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingBlock />;
  if (err) return <div className="p-4 bg-red-50 text-red-700 rounded-xl">{err}</div>;
  if (!data) return null;

  const s = data.summary;
  const corrLabel = (p: number | null) => p == null ? '—' : p >= 0.7 ? `${p} (сильная)` : p >= 0.4 ? `${p} (средняя)` : `${p} (слабая)`;
  const dlt = (h: number | null, l: number | null, thr: number) => {
    if (h == null || l == null) return null;
    const d = h - l;
    return <span className={Math.abs(d) <= thr ? 'text-emerald-600' : 'text-red-600'}>{d > 0 ? '+' : ''}{Math.round(d * 10) / 10}</span>;
  };

  return (
    <div>
      <h2 className="text-xl font-semibold text-[#1b2a4a] mb-1">Контроль качества</h2>
      <p className="text-sm text-gray-500 mb-5">Эталонные оценки руководителя против оценок ИИ. Главная цель — чтобы оценка модели <b>коррелировала</b> с оценкой человека. Эталон ставится в карточке звонка.</p>

      {s.count === 0 ? (
        <div className="bg-[#F6F7F9] rounded-xl p-6 text-sm text-gray-500">
          Пока нет эталонных оценок. Откройте звонок и поставьте оценку в блоке «Эталонная оценка (контроль качества)».
          Для надёжной корреляции ТЗ рекомендует набрать 100–300 оценённых звонков.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-5">
            <Kpi label="Оценено звонков" value={s.count} />
            <Kpi label="Корреляция (сделка)" value={corrLabel(s.deal.pearson)} sub={`ср. ошибка ${s.deal.mae ?? '—'} · в пределах ±10: ${s.deal.within ?? '—'}%`} />
            <Kpi label="Корреляция (менеджер)" value={corrLabel(s.manager.pearson)} sub={`ср. ошибка ${s.manager.mae ?? '—'} · в пределах ±2: ${s.manager.within ?? '—'}%`} />
            <Kpi label="Смещение ИИ" value={`${s.deal.bias != null ? (s.deal.bias > 0 ? '+' : '') + s.deal.bias : '—'} / ${s.manager.bias != null ? (s.manager.bias > 0 ? '+' : '') + s.manager.bias : '—'}`} sub="сделка / менеджер (человек − ИИ)" />
          </div>

          {s.byVersion.length > 1 && (
            <div className="bg-[#F6F7F9] rounded-xl p-4 mb-5">
              <p className="text-sm font-semibold text-gray-700 mb-2">По версиям промта (средняя ошибка — чем меньше, тем ближе ИИ к человеку)</p>
              <div className="flex flex-wrap gap-2">
                {s.byVersion.map((v) => (
                  <span key={v.promptVersion} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-gray-200 text-sm text-gray-700">
                    {v.promptVersion} <span className="text-gray-400">({v.count})</span>
                    <b>сделка {v.dealMae ?? '—'}</b> · <b>мен. {v.managerMae ?? '—'}</b>
                  </span>
                ))}
              </div>
            </div>
          )}

          <ScrollX className="bg-white rounded-2xl border border-gray-100">
            <table className="min-w-full text-sm">
              <thead className="bg-[#F6F7F9] text-gray-600">
                <tr>{['Дата', 'Менеджер', 'Клиент', 'Сделка: человек / ИИ / разница', 'Менеджер: человек / ИИ / разница', 'Ревьюер'].map((h) => (
                  <th key={h} className="text-left font-medium px-3 py-2 whitespace-nowrap">{h}</th>
                ))}</tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.callId} onClick={() => onOpen(r.callId)} className="border-t border-gray-100 hover:bg-sky-50/60 cursor-pointer">
                    <td className="px-3 py-2 whitespace-nowrap">{r.startedAt ? new Date(r.startedAt).toLocaleDateString('ru-RU') : '—'}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{r.managerName || '—'}</td>
                    <td className="px-3 py-2">{r.clientTitle || '—'}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{r.humanDeal ?? '—'} / {r.llmDeal ?? '—'} / {dlt(r.humanDeal, r.llmDeal, 10) ?? '—'}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{r.humanManager ?? '—'} / {r.llmManager ?? '—'} / {dlt(r.humanManager, r.llmManager, 2) ?? '—'}</td>
                    <td className="px-3 py-2 whitespace-nowrap text-gray-400 text-xs">{r.reviewerEmail || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollX>
        </>
      )}
    </div>
  );
}

/* ─────────── RAG-ассистент + база знаний (§31 ТЗ) ─────────── */
interface AssistantSource { title: string; category: string | null; score: number }

/** Общий блок вопрос→ответ. callId — для вопросов про конкретный звонок. */
/** Иконка «AI» (из ai.svg) — наследует цвет текста через currentColor. */
function AiIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 128 128" className={className} fill="none" stroke="currentColor" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="6" d="M107 37.7667V37C107 28.1634 99.8366 21 91 21H90.2333M107 90.7111V91C107 99.8365 99.8366 107 91 107H90.2333M37.2889 107H37C28.1634 107 21 99.8366 21 91V90.7111M21 37.7667V37C21 28.1634 28.1634 21 37 21H37.2889" />
      <path strokeDasharray="10 10" strokeLinecap="round" strokeWidth="6" d="M107 55.1444V73.3333M72.8556 107H54.6667M21 73.3333V55.1444M54.6667 21H72.8556" />
      <path strokeLinecap="round" strokeWidth="6" d="M46 77L58.0909 51.2123C58.1517 51.0828 58.2819 51 58.425 51V51C58.5718 51 58.7046 51.087 58.7632 51.2215L70 77M51 70H63M81 77V51" />
    </svg>
  );
}

function AssistantAsk({ callId, compact = false, placeholder }: { callId?: string; compact?: boolean; placeholder?: string }) {
  const [q, setQ] = useState('');
  const [answer, setAnswer] = useState('');
  const [sources, setSources] = useState<AssistantSource[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const ask = async (question?: string) => {
    const text = (question ?? q).trim();
    if (!text) return;
    setBusy(true); setErr(''); setAnswer(''); setSources([]);
    try {
      const r = await fetch('/api/ai-sales/assistant', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: text, callId: callId ?? null }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setAnswer(j.answer || ''); setSources(j.sources || []);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setBusy(false); }
  };

  const suggestions = callId
    ? ['Почему такая оценка менеджера?', 'Какие ошибки допустил менеджер?', 'Какие вопросы стоило задать?']
    : ['Как отвечать на возражение «дорого»?', 'Какие у нас продукты и цены?', 'Что делать при возражении «подумаю»?'];

  return (
    <div>
      <div className="flex gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') ask(); }}
          placeholder={placeholder || 'Задайте вопрос…'}
          className={`flex-1 px-3 rounded-xl border border-gray-300 text-sm outline-none focus:border-[#029cda] ${compact ? 'py-1.5' : 'py-2'}`} />
        <button onClick={() => ask()} disabled={busy || !q.trim()}
          className={`rounded-xl text-sm bg-[#029cda] text-white disabled:opacity-50 flex items-center gap-1.5 ${compact ? 'px-3 py-1.5' : 'px-4 py-2'}`}>
          {busy ? <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" /> : null}
          Спросить<AiIcon className="w-4 h-4" />
        </button>
      </div>
      {!answer && !busy && (
        <div className="flex flex-wrap gap-2 mt-2">
          {suggestions.map((s) => (
            <button key={s} onClick={() => { setQ(s); ask(s); }}
              className="text-xs px-2.5 py-1 rounded-full bg-[#F6F7F9] text-gray-600 hover:text-[#029cda]">{s}</button>
          ))}
        </div>
      )}
      {err && <div className="mt-3 p-3 bg-red-50 text-red-700 rounded-xl text-sm">{err}</div>}
      {busy && <LoadingBlock />}
      {answer && (
        <div className={`mt-3 ${compact ? '' : 'bg-[#F6F7F9] rounded-xl p-4'}`}>
          <p className="text-sm text-gray-800 whitespace-pre-wrap">{answer}</p>
          {sources.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-3">
              <span className="text-xs text-gray-400">Источники:</span>
              {sources.map((s, i) => (
                <span key={i} className="text-xs px-2 py-0.5 rounded-full bg-white border border-gray-200 text-gray-600">{s.title}</span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Assistant() {
  return (
    <div>
      <h2 className="text-xl font-semibold text-[#1b2a4a] mb-1">Ассистент</h2>
      <p className="text-sm text-gray-500 mb-5">Задавайте вопросы — ассистент отвечает по вашей базе знаний (продукты, цены, скрипты, возражения, регламенты). Материалы добавляются во вкладке «База знаний».</p>
      <AssistantAsk placeholder="Например: как отвечать на «дорого»? какие продукты и цены?" />
    </div>
  );
}

interface KbDoc { id: string; title: string; category: string | null; content: string; isActive: boolean; chunks: number; indexed: number; updatedAt: string | null }

function KnowledgeBase() {
  const [docs, setDocs] = useState<KbDoc[]>([]);
  const [categories, setCategories] = useState<Array<{ value: string; label: string }>>([]);
  const [sel, setSel] = useState<string | 'new' | null>(null);
  const [draft, setDraft] = useState<{ title: string; category: string; content: string }>({ title: '', category: '', content: '' });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  // Массовая загрузка файлов (drag-and-drop).
  const [showUpload, setShowUpload] = useState(false);
  const [upCat, setUpCat] = useState('');
  const [upFiles, setUpFiles] = useState<File[]>([]);
  const [upBusy, setUpBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [upResults, setUpResults] = useState<Array<{ name: string; ok: boolean; error?: string; chars?: number }> | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const r = await fetch('/api/ai-sales/kb');
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setDocs(j.documents); setCategories(j.categories || []);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const catLabel = (v: string | null) => categories.find((c) => c.value === v)?.label || v || '—';

  const openNew = () => { setSel('new'); setDraft({ title: '', category: '', content: '' }); };
  const openDoc = (d: KbDoc) => { setSel(d.id); setDraft({ title: d.title, category: d.category || '', content: d.content }); };

  const save = async () => {
    if (!draft.title.trim() && !draft.content.trim()) return;
    setBusy(true); setErr('');
    try {
      if (sel === 'new') {
        await jsonPost('/api/ai-sales/kb', { title: draft.title, category: draft.category || null, content: draft.content });
      } else if (sel) {
        await jsonPost(`/api/ai-sales/kb/${sel}`, { title: draft.title, category: draft.category || null, content: draft.content }, 'PATCH');
      }
      setSel(null); await load();
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setBusy(false); }
  };
  const remove = async (id: string) => {
    if (!window.confirm('Удалить документ из базы знаний?')) return;
    await fetch(`/api/ai-sales/kb/${id}`, { method: 'DELETE' });
    if (sel === id) setSel(null);
    await load();
  };

  const addFiles = (list: FileList | File[]) => {
    const arr = Array.from(list).filter((f) => /\.(docx|pdf|txt|md|markdown|csv)$/i.test(f.name));
    if (arr.length) setUpFiles((prev) => [...prev, ...arr]);
  };
  const uploadBatch = async () => {
    if (!upFiles.length) return;
    setUpBusy(true); setUpResults(null); setErr('');
    try {
      const fd = new FormData();
      if (upCat) fd.append('category', upCat);
      upFiles.forEach((f) => fd.append('files', f));
      const r = await fetch('/api/ai-sales/kb/upload', { method: 'POST', body: fd, credentials: 'include' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка загрузки');
      setUpResults(j.results || []);
      setUpFiles([]);
      await load();
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setUpBusy(false); }
  };


  if (loading) return <LoadingBlock />;

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <h2 className="text-xl font-semibold text-[#1b2a4a]">База знаний</h2>
        <button onClick={openNew} className="px-3 py-2 rounded-xl text-sm bg-[#029cda] text-white">+ Документ</button>
      </div>
      <p className="text-sm text-gray-500 mb-3">Материалы для ассистента: продукты, цены, частые вопросы, скрипты, регламенты, возражения, примеры звонков. При сохранении текст индексируется (эмбеддинги Yandex).</p>

      {/* Массовая загрузка файлов */}
      <div className="mb-5">
        <button onClick={() => setShowUpload((v) => !v)} className="text-sm font-medium text-[#029cda] hover:text-[#0280b5]">
          {showUpload ? 'Скрыть массовую загрузку' : 'Массовая загрузка файлов (перетащите или выберите)'}
        </button>
        {showUpload && (
          <div className="mt-2 bg-[#F6F7F9] rounded-xl p-4 space-y-3">
            <div className="sm:w-[240px]">
              <div className="text-xs text-gray-500 mb-1">Категория для всей пачки</div>
              <Select value={upCat} onChange={setUpCat} placeholder="Без категории"
                options={[{ value: '', label: 'Без категории' }, ...categories.map((c) => ({ value: c.value, label: c.label }))]} />
            </div>
            <div
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); addFiles(e.dataTransfer.files); }}
              className={`rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors ${dragOver ? 'border-[#029cda] bg-[#EAF6FC]' : 'border-gray-300 bg-white'}`}
            >
              <p className="text-sm text-gray-600">Перетащите файлы сюда</p>
              <label className="inline-block mt-2 px-3 py-1.5 rounded-xl border border-gray-200 bg-white text-sm text-[#313131] hover:border-[#029cda] cursor-pointer">
                или выбрать файлы
                <input type="file" multiple accept=".docx,.pdf,.txt,.md,.markdown,.csv" className="hidden"
                  onChange={(e) => { addFiles(e.target.files || []); e.target.value = ''; }} />
              </label>
              <p className="text-[11px] text-gray-400 mt-2">.docx, .pdf, .txt, .md — текст извлекается и индексируется автоматически</p>
            </div>
            {upFiles.length > 0 && (
              <div className="space-y-1">
                {upFiles.map((f, i) => (
                  <div key={i} className="flex items-center justify-between text-xs bg-white border border-gray-200 rounded-lg px-3 py-1.5">
                    <span className="truncate">{f.name} <span className="text-gray-400">({Math.round(f.size / 1024)} КБ)</span></span>
                    <button onClick={() => setUpFiles((prev) => prev.filter((_, j) => j !== i))} title="Удалить" className="text-red-500 hover:text-red-600 shrink-0 ml-2"><X className="w-4 h-4" /></button>
                  </div>
                ))}
                <button onClick={uploadBatch} disabled={upBusy}
                  className="mt-2 px-4 py-2 rounded-xl text-sm bg-[#029cda] text-white disabled:opacity-50 inline-flex items-center gap-2">
                  {upBusy && <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />}
                  {upBusy ? 'Загрузка и индексация…' : `Загрузить и проиндексировать (${upFiles.length})`}
                </button>
              </div>
            )}
            {upResults && (
              <div className="space-y-1 text-xs">
                {upResults.map((r, i) => (
                  <div key={i} className={r.ok ? 'text-green-700' : 'text-red-600'}>
                    {r.ok ? '✓' : '✕'} {r.name}{r.ok ? ` — ${r.chars} симв., проиндексировано` : ` — ${r.error}`}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {err && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-xl text-sm">{err}</div>}

      {sel && (
        <div className="bg-[#F6F7F9] rounded-xl p-4 mb-5">
          <div className="flex gap-2 mb-3">
            <input value={draft.title} onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
              placeholder="Заголовок" className="flex-1 px-3 py-2 rounded-xl border border-gray-300 text-sm outline-none focus:border-[#029cda]" />
            <Select value={draft.category} onChange={(v) => setDraft((d) => ({ ...d, category: v }))} placeholder="Категория…" className="w-full sm:w-[200px]" ariaLabel="Категория"
              options={categories.map((c) => ({ value: c.value, label: c.label }))} />
          </div>
          <textarea value={draft.content} onChange={(e) => setDraft((d) => ({ ...d, content: e.target.value }))}
            rows={10} placeholder="Текст материала…"
            className="w-full px-3 py-2 rounded-xl border border-gray-300 text-sm bg-white outline-none focus:border-[#029cda]" />
          <div className="flex items-center gap-3 mt-2">
            <button onClick={save} disabled={busy}
              className="px-3 py-2 rounded-xl text-sm bg-[#029cda] text-white disabled:opacity-50 flex items-center gap-2">
              {busy && <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />}Сохранить и проиндексировать
            </button>
            <button onClick={() => setSel(null)} className="text-sm text-gray-500 hover:text-gray-800">Отмена</button>
          </div>
        </div>
      )}

      <ScrollX className="bg-white rounded-2xl border border-gray-100">
        <table className="min-w-full text-sm">
          <thead className="bg-[#F6F7F9] text-gray-600">
            <tr>{['Заголовок', 'Категория', 'Чанки', 'Обновлён', ''].map((h) => (
              <th key={h} className="text-left font-medium px-3 py-2 whitespace-nowrap">{h}</th>
            ))}</tr>
          </thead>
          <tbody>
            {docs.map((d) => (
              <tr key={d.id} className="border-t border-gray-100 hover:bg-sky-50/60">
                <td className="px-3 py-2 cursor-pointer" onClick={() => openDoc(d)}><span className="text-[#029cda]">{d.title}</span></td>
                <td className="px-3 py-2 whitespace-nowrap">{catLabel(d.category)}</td>
                <td className="px-3 py-2 whitespace-nowrap">
                  {d.indexed}/{d.chunks}
                  {d.chunks > 0 && d.indexed < d.chunks && <span className="text-xs text-amber-600 ml-1">не всё проиндексировано</span>}
                </td>
                <td className="px-3 py-2 whitespace-nowrap text-gray-400 text-xs">{d.updatedAt ? new Date(d.updatedAt).toLocaleDateString('ru-RU') : '—'}</td>
                <td className="px-3 py-2 whitespace-nowrap text-right"><button onClick={() => remove(d.id)} title="Удалить" className="text-gray-300 hover:text-red-500"><X className="w-4 h-4" /></button></td>
              </tr>
            ))}
            {docs.length === 0 && <tr><td colSpan={5} className="px-3 py-8 text-center text-gray-400">База знаний пуста — добавьте первый документ.</td></tr>}
          </tbody>
        </table>
      </ScrollX>
    </div>
  );
}

function Departments() {
  const [depts, setDepts] = useState<DeptRow[]>([]);
  const [managers, setManagers] = useState<DeptManager[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [newName, setNewName] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const r = await fetch('/api/ai-sales/departments');
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setDepts(j.departments); setManagers(j.managers);
      setNames(Object.fromEntries((j.departments as DeptRow[]).map((d) => [d.id, d.name])));
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const create = async () => {
    if (!newName.trim()) return;
    setBusy(true);
    try { await jsonPost('/api/ai-sales/departments', { name: newName.trim() }); setNewName(''); await load(); }
    finally { setBusy(false); }
  };
  const rename = async (id: string) => {
    const name = (names[id] || '').trim(); if (!name) return;
    await jsonPost(`/api/ai-sales/departments/${id}`, { name }, 'PATCH'); await load();
  };
  const remove = async (id: string) => {
    if (!window.confirm('Удалить отдел? Сотрудники останутся без отдела.')) return;
    await fetch(`/api/ai-sales/departments/${id}`, { method: 'DELETE' }); await load();
  };
  const assign = async (bitrixUserId: string, departmentId: string) => {
    setManagers((prev) => prev.map((m) => m.bitrixUserId === bitrixUserId ? { ...m, departmentId: departmentId || null } : m));
    await jsonPost('/api/ai-sales/managers/assign', { bitrixUserId, departmentId: departmentId || null });
    load();
  };

  if (loading) return <LoadingBlock />;

  return (
    <div>
      <h2 className="text-xl font-semibold text-[#1b2a4a] mb-1">Отделы</h2>
      <p className="text-sm text-gray-500 mb-5">Структура компании для речевой аналитики: у каждого отдела свой промт анализа и свой состав сотрудников.</p>
      {err && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-xl text-sm">{err}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Отделы */}
        <div>
          <div className="flex gap-2 mb-3">
            <input value={newName} onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') create(); }}
              placeholder="Новый отдел…"
              className="flex-1 px-3 py-2 rounded-xl border border-gray-300 text-sm" />
            <button onClick={create} disabled={busy || !newName.trim()}
              className="px-3 py-2 rounded-xl text-sm bg-[#029cda] text-white disabled:opacity-50">Добавить</button>
          </div>
          <ul className="space-y-2">
            {depts.map((d) => (
              <li key={d.id} className="flex items-center gap-2 bg-[#F6F7F9] rounded-xl px-3 py-2">
                <input value={names[d.id] ?? ''} onChange={(e) => setNames((p) => ({ ...p, [d.id]: e.target.value }))}
                  onBlur={() => { if ((names[d.id] || '').trim() && names[d.id] !== d.name) rename(d.id); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                  className="flex-1 bg-transparent px-2 py-1 rounded border border-transparent hover:border-gray-200 focus:border-[#029cda] focus:bg-white text-sm outline-none" />
                <span className="text-xs text-gray-400 whitespace-nowrap">{d.managerCount} сотр.</span>
                <button onClick={() => remove(d.id)} title="Удалить отдел"
                  className="text-gray-300 hover:text-red-500 px-1"><X className="w-4 h-4" /></button>
              </li>
            ))}
            {depts.length === 0 && <li className="text-sm text-gray-400">Отделов пока нет.</li>}
          </ul>
        </div>

        {/* Сотрудники */}
        <div>
          <p className="text-sm font-semibold text-gray-700 mb-3">Сотрудники по отделам</p>
          <ScrollX className="bg-white rounded-2xl border border-gray-100">
            <table className="min-w-full text-sm">
              <thead className="bg-[#F6F7F9] text-gray-600">
                <tr><th className="text-left font-medium px-3 py-2">Сотрудник</th><th className="text-left font-medium px-3 py-2">Отдел</th></tr>
              </thead>
              <tbody>
                {managers.map((m) => (
                  <tr key={m.bitrixUserId} className="border-t border-gray-100">
                    <td className="px-3 py-2">{m.name || `ID ${m.bitrixUserId}`}{!m.active && <span className="text-xs text-gray-400"> (неактивен)</span>}</td>
                    <td className="px-3 py-2">
                      <Select value={m.departmentId || ''} onChange={(v) => assign(m.bitrixUserId, v)} placeholder="— без отдела —" className="w-full sm:w-[200px]" ariaLabel="Отдел сотрудника"
                        options={[{ value: '', label: '— без отдела —' }, ...depts.map((d) => ({ value: d.id, label: d.name }))]} />
                    </td>
                  </tr>
                ))}
                {managers.length === 0 && <tr><td colSpan={2} className="px-3 py-6 text-center text-gray-400">Сотрудники появятся после синхронизации Bitrix.</td></tr>}
              </tbody>
            </table>
          </ScrollX>
        </div>
      </div>
    </div>
  );
}

/* ─────────── Промты анализа по отделам ─────────── */
function Prompts() {
  const [depts, setDepts] = useState<DeptRow[]>([]);
  const [defaultPrompt, setDefaultPrompt] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [savedId, setSavedId] = useState('');
  const [showDefault, setShowDefault] = useState(false);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const r = await fetch('/api/ai-sales/departments');
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setDepts(j.departments); setDefaultPrompt(j.defaultAnalysisPrompt || '');
      setDrafts(Object.fromEntries((j.departments as DeptRow[]).map((d) => [d.id, d.analysisPrompt || ''])));
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = async (id: string) => {
    await jsonPost(`/api/ai-sales/departments/${id}`, { analysisPrompt: drafts[id] ?? '' }, 'PATCH');
    setSavedId(id); setTimeout(() => setSavedId(''), 2500);
    load();
  };

  if (loading) return <LoadingBlock />;

  return (
    <div>
      <h2 className="text-xl font-semibold text-[#1b2a4a] mb-1">Промты анализа</h2>
      <p className="text-sm text-gray-500 mb-5">Свой системный промт для YandexGPT на каждый отдел — звонки разных отделов анализируются по-разному. Пусто — используется стандартный промт (отдел продаж).</p>
      {err && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-xl text-sm">{err}</div>}

      <div className="mb-4">
        <button onClick={() => setShowDefault((v) => !v)} className="text-sm text-[#029cda] hover:underline">
          {showDefault ? '▲ Скрыть' : '▼ Показать'} стандартный промт
        </button>
        {showDefault && (
          <pre className="mt-2 p-3 bg-[#F6F7F9] rounded-xl text-xs text-gray-600 whitespace-pre-wrap max-h-64 overflow-y-auto">{defaultPrompt}</pre>
        )}
      </div>

      <div className="space-y-6">
        {depts.map((d) => {
          const custom = (drafts[d.id] || '').trim().length > 0;
          return (
            <div key={d.id} className="bg-[#F6F7F9] rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <p className="font-semibold text-gray-800">{d.name}
                  <span className={`ml-2 text-xs px-2 py-0.5 rounded-full ${custom ? 'bg-[#029cda]/10 text-[#029cda]' : 'bg-gray-200 text-gray-500'}`}>
                    {custom ? 'свой промт' : 'стандартный'}
                  </span>
                </p>
                <div className="flex items-center gap-2">
                  <button onClick={() => setDrafts((p) => ({ ...p, [d.id]: defaultPrompt }))}
                    className="text-xs text-gray-500 hover:text-[#029cda]">Вставить стандартный</button>
                  <button onClick={() => setDrafts((p) => ({ ...p, [d.id]: '' }))}
                    className="text-xs text-gray-500 hover:text-red-500">Очистить</button>
                </div>
              </div>
              <textarea value={drafts[d.id] ?? ''} onChange={(e) => setDrafts((p) => ({ ...p, [d.id]: e.target.value }))}
                rows={8} placeholder="Пусто — используется стандартный промт отдела продаж"
                className="w-full px-3 py-2 rounded-xl border border-gray-300 text-sm font-mono bg-white outline-none focus:border-[#029cda]" />
              <div className="flex items-center gap-3 mt-2">
                <button onClick={() => save(d.id)}
                  className="px-3 py-2 rounded-xl text-sm bg-[#029cda] text-white">Сохранить</button>
                {savedId === d.id && <span className="text-sm text-green-600">✓ Сохранено</span>}
              </div>
            </div>
          );
        })}
        {depts.length === 0 && <p className="text-sm text-gray-400">Сначала создайте отделы во вкладке «Отделы».</p>}
      </div>

      <StagePromptsPanel />
    </div>
  );
}

/* ─────────── Промты по этапам воронки (редактируются, переопределения хранятся в ai_settings) ─────────── */
const PIPELINE_ORDER = ['lead', 'sales', 'service', 'project'] as const;

function StagePromptsPanel() {
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState('');
  const [savedKey, setSavedKey] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const r = await fetch('/api/ai-sales/settings');
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      const ov = (j.settings?.['aiSales.stagePromptOverrides'] as Record<string, string>) || {};
      setOverrides(ov);
      setDrafts(Object.fromEntries(ALL_STAGES.map((s) => [s.key, ov[s.key] || ''])));
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const saveValue = async (key: string, value: string) => {
    setBusyKey(key); setErr('');
    const next = { ...overrides };
    const v = value.trim();
    if (v) next[key] = v; else delete next[key];
    try {
      const r = await fetch('/api/ai-sales/settings', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updates: { 'aiSales.stagePromptOverrides': next } }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setOverrides(next);
      setSavedKey(key); setTimeout(() => setSavedKey(''), 2500);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка сохранения'); }
    finally { setBusyKey(''); }
  };

  if (loading) return <LoadingBlock />;

  return (
    <div className="mt-8">
      <h2 className="text-xl font-semibold text-[#1b2a4a] mb-1">Промты по этапам воронки</h2>
      <p className="text-sm text-gray-500 mb-4">
        Добавляются поверх стандартного промта в зависимости от текущего этапа сделки/лида (не применяется, если у отдела задан свой промт выше — отдел тогда полностью управляет содержанием). Пусто — используется стандартный промт этапа (код, src/lib/ai/prompts/dealStagePrompts.ts).
      </p>
      {err && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-xl text-sm">{err}</div>}
      <div className="space-y-3">
        {PIPELINE_ORDER.map((pipeline) => {
          const pipelineStages = ALL_STAGES.filter((s) => s.pipeline === pipeline);
          const customCount = pipelineStages.filter((s) => (overrides[s.key] || '').trim()).length;
          return (
            <details key={pipeline} className="bg-[#F6F7F9] rounded-xl p-4">
              <summary className="cursor-pointer font-semibold text-gray-800">
                {PIPELINE_LABEL_UI[pipeline]} <span className="text-xs text-gray-400 font-normal">({pipelineStages.length} этапов{customCount ? `, ${customCount} свой промт` : ''})</span>
              </summary>
              <div className="mt-3 space-y-2">
                {pipelineStages.map((s) => {
                  const defaultBlock = getStagePromptBlock(s.key);
                  const custom = (overrides[s.key] || '').trim().length > 0;
                  const draft = drafts[s.key] ?? '';
                  return (
                    <details key={s.key} className="bg-white rounded-lg border border-gray-100 p-3">
                      <summary className="cursor-pointer text-sm font-medium text-gray-700 flex items-center gap-2">
                        {s.label}
                        <span className={`text-xs px-2 py-0.5 rounded-full ${custom ? 'bg-[#029cda]/10 text-[#029cda]' : 'bg-gray-100 text-gray-500'}`}>
                          {custom ? 'свой промт' : 'стандартный'}
                        </span>
                      </summary>
                      <div className="mt-2">
                        <div className="flex items-center gap-2 mb-1">
                          <button onClick={() => setDrafts((p) => ({ ...p, [s.key]: defaultBlock }))}
                            className="text-xs text-gray-500 hover:text-[#029cda]">Вставить стандартный</button>
                          <button onClick={() => setDrafts((p) => ({ ...p, [s.key]: '' }))}
                            className="text-xs text-gray-500 hover:text-red-500">Очистить</button>
                        </div>
                        <textarea value={draft} onChange={(e) => setDrafts((p) => ({ ...p, [s.key]: e.target.value }))}
                          rows={8} placeholder="Пусто — используется стандартный промт этапа"
                          className="w-full px-3 py-2 rounded-xl border border-gray-300 text-xs font-mono bg-white outline-none focus:border-[#029cda]" />
                        <div className="flex items-center gap-3 mt-2">
                          <button onClick={() => saveValue(s.key, draft)} disabled={busyKey === s.key}
                            className="px-3 py-1.5 rounded-xl text-xs bg-[#029cda] text-white disabled:opacity-50">
                            {busyKey === s.key ? 'Сохраняю…' : 'Сохранить'}
                          </button>
                          {savedKey === s.key && <span className="text-xs text-green-600">✓ Сохранено</span>}
                        </div>
                      </div>
                    </details>
                  );
                })}
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}

/* ─────────── Скрипты продаж (редактор + версии) ─────────── */
interface ScriptStepT { key: string; title: string }
interface SalesScriptT { id: string; departmentId: string | null; departmentName: string | null; stageKey: string; name: string; version: number; steps: ScriptStepT[] }
interface StageOptionT { key: string; label: string }

function Scripts() {
  const [scripts, setScripts] = useState<SalesScriptT[]>([]);
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  const [stages, setStages] = useState<StageOptionT[]>([]);
  const [drafts, setDrafts] = useState<Record<string, { name: string; steps: ScriptStepT[] }>>({});
  const [loading, setLoading] = useState(true);
  const [savedId, setSavedId] = useState('');
  const [newScope, setNewScope] = useState('');
  const [newStage, setNewStage] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const r = await fetch('/api/ai-sales/scripts');
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setScripts(j.scripts); setDepartments(j.departments || []); setStages(j.stages || []);
      setDrafts(Object.fromEntries((j.scripts as SalesScriptT[]).map((s) => [s.id, { name: s.name, steps: s.steps.map((st) => ({ ...st })) }])));
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = async (id: string) => {
    const d = drafts[id]; if (!d) return;
    const steps = d.steps.filter((s) => s.title.trim());
    await jsonPost(`/api/ai-sales/scripts/${id}`, { name: d.name, steps }, 'PATCH');
    setSavedId(id); setTimeout(() => setSavedId(''), 2500);
    load();
  };
  const createFor = async () => {
    if (!newScope) return;
    const departmentId = newScope === 'global' ? null : newScope;
    if (scripts.some((s) => s.departmentId === departmentId && s.stageKey === newStage)) {
      setErr('Для этого отдела/этапа уже есть активный скрипт'); return;
    }
    setErr('');
    const r = await jsonPost('/api/ai-sales/scripts', { departmentId, stageKey: newStage, name: 'Скрипт продаж' });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      setErr(j.error || 'Ошибка создания'); return;
    }
    setNewScope(''); setNewStage(''); load();
  };

  const setDraft = (id: string, patch: Partial<{ name: string; steps: ScriptStepT[] }>) =>
    setDrafts((p) => ({ ...p, [id]: { ...p[id], ...patch } }));

  if (loading) return <LoadingBlock />;

  const stageLabelOfScript = (key: string) => stages.find((s) => s.key === key)?.label;
  const topScripts = scripts.filter((s) => !(s.departmentId === null && s.stageKey));

  return (
    <div>
      <h2 className="text-xl font-semibold text-[#1b2a4a] mb-1">Скрипт продаж</h2>
      <p className="text-sm text-gray-500 mb-5">Чек-лист шагов, по которому ИИ оценивает каждый звонок. Можно завести отдельный чек-лист под конкретный этап воронки (напр. «Заявка получена» ≠ «Просроченная задолженность») — иначе применяется общий/отдела вне зависимости от этапа. Изменение шагов повышает версию.</p>
      {err && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-xl text-sm">{err}</div>}

      <div className="flex flex-wrap gap-2 mb-5">
        <Select value={newScope} onChange={setNewScope} placeholder="Отдел…" className="w-full sm:w-[220px]" ariaLabel="Скрипт для отдела"
          options={[{ value: '', label: 'Отдел…' }, { value: 'global', label: 'Общий (по умолчанию)' }, ...departments.map((d) => ({ value: d.id, label: d.name }))]} />
        <Select value={newStage} onChange={setNewStage} className="w-full sm:w-[280px]" ariaLabel="Этап воронки"
          options={[{ value: '', label: 'Все этапы (вне зависимости)' }, ...stages.map((s) => ({ value: s.key, label: s.label }))]} />
        <button onClick={createFor} disabled={!newScope}
          className="px-3 py-2 rounded-xl text-sm bg-[#029cda] text-white disabled:opacity-50">Создать</button>
      </div>

      <div className="space-y-6">
        {/* Общие скрипты по этапу (departmentId=null, stageKey!='') управляются
            отдельной панелью ниже (сгруппированы по воронке) — здесь не дублируем. */}
        {topScripts.map((s) => {
          const d = drafts[s.id] || { name: s.name, steps: [] };
          return (
            <div key={s.id} className="bg-[#F6F7F9] rounded-xl p-4">
              <div className="flex items-center justify-between mb-3 gap-3">
                <div className="flex items-center gap-2 flex-1">
                  <span className={`text-xs px-2 py-0.5 rounded-full ${s.departmentId ? 'bg-[#029cda]/10 text-[#029cda]' : 'bg-gray-200 text-gray-600'}`}>
                    {s.departmentName || 'Общий'}
                  </span>
                  {s.stageKey && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">
                      {stageLabelOfScript(s.stageKey) || s.stageKey}
                    </span>
                  )}
                  <input value={d.name} onChange={(e) => setDraft(s.id, { name: e.target.value })}
                    className="flex-1 max-w-xs bg-white px-2 py-1 rounded border border-gray-200 focus:border-[#029cda] text-sm outline-none" />
                  <span className="text-xs text-gray-400">v{s.version}</span>
                </div>
              </div>

              <ol className="space-y-2 mb-3">
                {d.steps.map((st, idx) => (
                  <li key={idx} className="flex items-center gap-2">
                    <span className="text-xs text-gray-400 w-5 text-right">{idx + 1}.</span>
                    <input value={st.title}
                      onChange={(e) => setDraft(s.id, { steps: d.steps.map((x, i) => i === idx ? { ...x, title: e.target.value } : x) })}
                      placeholder="Название шага…"
                      className="flex-1 bg-white px-2 py-1 rounded border border-gray-200 focus:border-[#029cda] text-sm outline-none" />
                    <button onClick={() => setDraft(s.id, { steps: d.steps.filter((_, i) => i !== idx) })}
                      title="Удалить шаг" className="text-gray-300 hover:text-red-500 px-1"><X className="w-4 h-4" /></button>
                  </li>
                ))}
              </ol>

              <div className="flex items-center gap-3">
                <button onClick={() => setDraft(s.id, { steps: [...d.steps, { key: '', title: '' }] })}
                  className="text-sm text-[#029cda] hover:underline">+ Добавить шаг</button>
                <div className="flex-1" />
                {savedId === s.id && <span className="text-sm text-green-600">✓ Сохранено</span>}
                <button onClick={() => save(s.id)}
                  className="px-3 py-2 rounded-xl text-sm bg-[#029cda] text-white">Сохранить</button>
              </div>
            </div>
          );
        })}
        {topScripts.length === 0 && <p className="text-sm text-gray-400">Скриптов пока нет — создайте общий скрипт выше.</p>}
      </div>

      <StageScriptsPanel />
    </div>
  );
}

/* ─────────── Чек-листы скрипта по этапам воронки (общие, departmentId=null) ─────────── */
function StageScriptsPanel() {
  const [scripts, setScripts] = useState<SalesScriptT[]>([]);
  const [drafts, setDrafts] = useState<Record<string, ScriptStepT[]>>({});
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState('');
  const [savedKey, setSavedKey] = useState('');
  const [err, setErr] = useState('');

  const callableStages = ALL_STAGES.filter((s) => s.callable);

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const r = await fetch('/api/ai-sales/scripts');
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      const list = (j.scripts as SalesScriptT[]) || [];
      setScripts(list);
      setDrafts(Object.fromEntries(callableStages.map((s) => {
        const existing = list.find((sc) => sc.departmentId === null && sc.stageKey === s.key);
        return [s.key, existing ? existing.steps.map((st) => ({ ...st })) : []];
      })));
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { load(); }, [load]);

  const setStep = (stageKey: string, idx: number, title: string) =>
    setDrafts((p) => ({ ...p, [stageKey]: p[stageKey].map((s, i) => (i === idx ? { ...s, title } : s)) }));
  const addStep = (stageKey: string) =>
    setDrafts((p) => ({ ...p, [stageKey]: [...(p[stageKey] || []), { key: '', title: '' }] }));
  const removeStep = (stageKey: string, idx: number) =>
    setDrafts((p) => ({ ...p, [stageKey]: p[stageKey].filter((_, i) => i !== idx) }));

  const save = async (stageKey: string) => {
    setBusyKey(stageKey); setErr('');
    try {
      const steps = (drafts[stageKey] || []).filter((s) => s.title.trim());
      const existing = scripts.find((s) => s.departmentId === null && s.stageKey === stageKey);
      if (existing) {
        await jsonPost(`/api/ai-sales/scripts/${existing.id}`, { steps }, 'PATCH');
      } else {
        const stageInfo = ALL_STAGES.find((s) => s.key === stageKey);
        const r = await jsonPost('/api/ai-sales/scripts', { departmentId: null, stageKey, name: stageInfo?.label || 'Скрипт продаж' });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || 'Ошибка создания');
        await jsonPost(`/api/ai-sales/scripts/${j.id}`, { steps }, 'PATCH');
      }
      setSavedKey(stageKey); setTimeout(() => setSavedKey(''), 2500);
      await load();
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка сохранения'); }
    finally { setBusyKey(''); }
  };

  if (loading) return <LoadingBlock />;

  return (
    <div className="mt-8">
      <h2 className="text-xl font-semibold text-[#1b2a4a] mb-1">Чек-листы по этапам воронки</h2>
      <p className="text-sm text-gray-500 mb-4">
        Общий (вне отдела) чек-лист под конкретный этап — приоритетнее общего скрипта выше, но уступает скрипту отдела для этой же комбинации, если такой заведён. Пусто — берётся общий скрипт. Показаны только показательные этапы (техническим/финальным чек-лист не нужен).
      </p>
      {err && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-xl text-sm">{err}</div>}
      <div className="space-y-3">
        {PIPELINE_ORDER.map((pipeline) => {
          const pipelineStages = callableStages.filter((s) => s.pipeline === pipeline);
          if (!pipelineStages.length) return null;
          const withChecklist = pipelineStages.filter((s) => scripts.some((sc) => sc.departmentId === null && sc.stageKey === s.key)).length;
          return (
            <details key={pipeline} className="bg-[#F6F7F9] rounded-xl p-4">
              <summary className="cursor-pointer font-semibold text-gray-800">
                {PIPELINE_LABEL_UI[pipeline]} <span className="text-xs text-gray-400 font-normal">({pipelineStages.length} этапов{withChecklist ? `, ${withChecklist} с чек-листом` : ''})</span>
              </summary>
              <div className="mt-3 space-y-2">
                {pipelineStages.map((s) => {
                  const existing = scripts.find((sc) => sc.departmentId === null && sc.stageKey === s.key);
                  const steps = drafts[s.key] || [];
                  return (
                    <details key={s.key} className="bg-white rounded-lg border border-gray-100 p-3">
                      <summary className="cursor-pointer text-sm font-medium text-gray-700 flex items-center gap-2">
                        {s.label}
                        <span className={`text-xs px-2 py-0.5 rounded-full ${existing ? 'bg-[#029cda]/10 text-[#029cda]' : 'bg-gray-100 text-gray-500'}`}>
                          {existing ? `есть, v${existing.version}` : 'нет чек-листа'}
                        </span>
                      </summary>
                      <div className="mt-2">
                        <ol className="space-y-2 mb-2">
                          {steps.map((st, idx) => (
                            <li key={idx} className="flex items-center gap-2">
                              <span className="text-xs text-gray-400 w-5 text-right">{idx + 1}.</span>
                              <input value={st.title} onChange={(e) => setStep(s.key, idx, e.target.value)}
                                placeholder="Название шага…"
                                className="flex-1 bg-white px-2 py-1 rounded border border-gray-200 focus:border-[#029cda] text-xs outline-none" />
                              <button onClick={() => removeStep(s.key, idx)} title="Удалить шаг" className="text-gray-300 hover:text-red-500 px-1"><X className="w-4 h-4" /></button>
                            </li>
                          ))}
                        </ol>
                        <div className="flex items-center gap-3">
                          <button onClick={() => addStep(s.key)} className="text-xs text-[#029cda] hover:underline">+ Добавить шаг</button>
                          <div className="flex-1" />
                          {savedKey === s.key && <span className="text-xs text-green-600">✓ Сохранено</span>}
                          <button onClick={() => save(s.key)} disabled={busyKey === s.key}
                            className="px-3 py-1.5 rounded-xl text-xs bg-[#029cda] text-white disabled:opacity-50">
                            {busyKey === s.key ? 'Сохраняю…' : 'Сохранить'}
                          </button>
                        </div>
                      </div>
                    </details>
                  );
                })}
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}

/* ─────────── Раздел «Речевая аналитика» (единый, со своим навбаром) ─────────── */
interface NavGroup { key: string; label: string; views: Array<{ view: View; label: string }> }

/** Двухуровневая навигация: группа → её вкладки. Снимает частокол из 18 вкладок. */
const GROUPS: NavGroup[] = [
  { key: 'main', label: 'Главная', views: [
    { view: 'dashboard', label: 'Обзор' },
    { view: 'signals', label: 'Сигналы' },
    { view: 'briefs', label: 'Брифы' },
    { view: 'followups', label: 'Обещания' },
    { view: 'live', label: 'Суфлёр' },
    { view: 'assistant', label: 'Ассистент' },
  ] },
  { key: 'reviews', label: 'Разборы', views: [
    { view: 'calls', label: 'Звонки' },
    { view: 'meetings', label: 'Встречи' },
    { view: 'deals', label: 'Сделки' },
    { view: 'lost', label: 'Проигрыши' },
    { view: 'search', label: 'Поиск' },
    { view: 'triggers', label: 'Триггеры' },
    { view: 'tags', label: 'Теги' },
  ] },
  { key: 'analytics', label: 'Аналитика', views: [
    { view: 'managers', label: 'Менеджеры' },
    { view: 'insights', label: 'Отчёты' },
    { view: 'trends', label: 'Динамика' },
    { view: 'checklists', label: 'Чек-листы' },
    { view: 'qc', label: 'Контроль качества' },
  ] },
  { key: 'setup', label: 'Настройка', views: [
    { view: 'departments', label: 'Отделы' },
    { view: 'scripts', label: 'Скрипт' },
    { view: 'kb', label: 'База знаний' },
    { view: 'prompts', label: 'Промты' },
    { view: 'meetingSetup', label: 'Встречи' },
    { view: 'notifyRules', label: 'Уведомления' },
    { view: 'keywordRules', label: 'Ключевые слова' },
    { view: 'settings', label: 'Настройки' },
  ] },
];

/** Иконка и подпись раздела «Настройка» — список открывается модалкой, как в Настройках Генератора КП. */
const SETUP_SUBTITLE: Partial<Record<View, string>> = {
  departments: 'Структура компании и состав отделов',
  scripts: 'Скрипт продаж для анализа звонков',
  kb: 'Документы для ассистента и анализа',
  prompts: 'Промты ИИ по отделам',
  meetingSetup: 'МТС Линк: типы встреч, промты и скрипты',
  keywordRules: 'Фразы в разговоре (выход на торги и др.) → сигнал РОПу',
  notifyRules: 'Кому и что присылать в личные сообщения Bitrix',
  settings: 'ИИ-провайдер, модели по задачам',
};
function SetupIcon({ view }: { view: View }) {
  const cls = 'w-5 h-5';
  if (view === 'departments') return <Building2 className={cls} />;
  if (view === 'scripts') return <ScrollText className={cls} />;
  if (view === 'kb') return <BookOpen className={cls} />;
  if (view === 'meetingSetup') return <Video className={cls} />;
  if (view === 'keywordRules') return <SearchIcon className={cls} />;
  if (view === 'notifyRules') return <Bell className={cls} />;
  if (view === 'prompts') return <Sparkles className={cls} />;
  return <SlidersHorizontal className={cls} />;
}

/** Кнопка-фильтр звонков в шапке раздела: попап с отделом/менеджером/температурой/статусом. */
function CallFiltersButton() {
  const { filters, setFilters } = useCallStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const [managerOptions, setManagerOptions] = useState<Array<{ bitrixUserId: string; name: string | null }>>([]);
  const [departmentOptions, setDepartmentOptions] = useState<Array<{ id: string; name: string }>>([]);
  useEffect(() => {
    fetch('/api/ai-sales/managers/options').then((r) => r.json())
      .then((j) => { if (Array.isArray(j.items)) setManagerOptions(j.items); }).catch(() => {});
    fetch('/api/ai-sales/departments').then((r) => r.json())
      .then((j) => { if (Array.isArray(j.departments)) setDepartmentOptions(j.departments.map((d: { id: string; name: string }) => ({ id: d.id, name: d.name }))); }).catch(() => {});
  }, []);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);
  const activeCount = [filters.department, filters.manager, filters.temp, filters.status].filter(Boolean).length;
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} title="Фильтры звонков" aria-label="Фильтры звонков"
        className="relative size-11 grid place-items-center rounded-2xl bg-[#F6F7F9] text-[#1b2a4a] hover:bg-gray-100 transition">
        <ListFilter className="w-5 h-5" />
        {activeCount > 0 && <span className="absolute top-2 right-2 size-2 rounded-full bg-[#029cda]" />}
      </button>
      {open && (
        <div className="absolute z-30 mt-2 right-0 bg-white border border-gray-200 rounded-xl shadow-xl p-3 w-[280px] max-w-[90vw] space-y-2 text-left">
          <Select value={filters.department} onChange={(v) => setFilters({ department: v })} className="w-full" ariaLabel="Отдел"
            options={[{ value: '', label: 'Все отделы' }, ...departmentOptions.map((d) => ({ value: d.id, label: d.name }))]} />
          <Select value={filters.manager} onChange={(v) => setFilters({ manager: v })} searchable className="w-full" ariaLabel="Менеджер"
            options={[{ value: '', label: 'Все менеджеры' }, ...managerOptions.map((m) => ({ value: m.bitrixUserId, label: m.name || `ID ${m.bitrixUserId}` }))]} />
          <Select value={filters.temp} onChange={(v) => setFilters({ temp: v })} className="w-full" ariaLabel="Температура"
            options={[{ value: '', label: 'Все температуры' }, { value: 'HOT', label: 'Горячие' }, { value: 'WARM', label: 'Тёплые' }, { value: 'COLD', label: 'Холодные' }]} />
          <Select value={filters.status} onChange={(v) => setFilters({ status: v })} className="w-full" ariaLabel="Статус"
            options={[{ value: '', label: 'Все статусы' }, { value: 'COMPLETED', label: 'Готово' }, { value: 'TRANSCRIBING', label: 'Транскрибация' }, { value: 'FAILED', label: 'Ошибка' }, { value: 'NO_RECORDING', label: 'Нет записи' }]} />
          {activeCount > 0 && (
            <button type="button" onClick={() => setFilters({ department: '', manager: '', temp: '', status: '' })}
              className="w-full text-sm text-[#029cda] hover:underline pt-1">Сбросить фильтры</button>
          )}
        </div>
      )}
    </div>
  );
}

/* ─────────── Брифы: данные CRM + поиск в интернете по новым лидам и «Отложенному спросу» ─────────── */
interface BriefTriggerUi { title: string; date: string | null; url: string | null; source: string | null; kind: string | null; isNew?: boolean }
interface BriefItem {
  id: string; entityType: 'lead' | 'deal'; entityId: string; title: string | null; companyTitle: string | null; managerName: string | null;
  briefText: string | null; triggers: BriefTriggerUi[]; newTriggers: number; status: 'READY' | 'FAILED'; error: string | null;
  pushedAt: string | null; notifiedAt: string | null; seenAt: string | null; createdAt: string; bitrixUrl: string | null;
}
const TRIGGER_KIND_RU: Record<string, string> = { news: 'Новости', procurement: 'Закупки', budget: 'Бюджет/программы', competitor: 'Конкуренты', neighbors: 'Соседи', other: 'Другое' };
const fmtWhenShort = (iso: string) => new Date(iso).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });

function BriefDetailModal({ id, onClose, onChanged, onOpenCall }: { id: string; onClose: () => void; onChanged: () => void; onOpenCall?: (callId: string) => void }) {
  const [data, setData] = useState<{ brief: BriefItem; history: Array<{ id: string; createdAt: string; newTriggers: number }> } | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [calls, setCalls] = useState<CallItem[]>([]);
  useEffect(() => {
    let alive = true;
    setData(null); setErr('');
    fetch(`/api/ai-sales/briefs/${id}`).then(async (r) => {
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      if (alive) { setData(j); onChanged(); }
      // Звонки по этой сделке/лиду — чтобы от брифа перейти к разбору разговора.
      const b: BriefItem = j.brief;
      const cr = await fetch(`/api/ai-sales/calls?${b.entityType === 'deal' ? 'dealId' : 'leadId'}=${b.entityId}&limit=6&sort=desc`);
      const cj = await cr.json().catch(() => ({}));
      if (alive && cr.ok && Array.isArray(cj.items)) setCalls(cj.items);
    }).catch((e) => { if (alive) setErr(e instanceof Error ? e.message : 'Ошибка'); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const refresh = async () => {
    if (!data) return;
    setBusy(true); setMsg('');
    try {
      const r = await fetch('/api/ai-sales/briefs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ entityType: data.brief.entityType, id: data.brief.entityId }) });
      const j = await r.json();
      setMsg(r.ok ? 'Обновление поставлено в очередь — новый бриф появится в списке через 1–2 минуты.' : (j.error || 'Ошибка'));
    } finally { setBusy(false); }
  };
  const b = data?.brief;
  return (
    <Modal title={b ? `${b.entityType === 'lead' ? 'Лид' : 'Сделка'}: ${b.companyTitle || b.title || b.entityId}` : 'Бриф'} onClose={onClose} maxWidth="max-w-3xl">
      {err && <div className="p-3 bg-red-50 text-red-700 rounded-xl text-sm">{err}</div>}
      {!data && !err && <LoadingBlock />}
      {b && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
            <span>{fmtWhenShort(b.createdAt)}</span>
            {b.managerName && <span>· {b.managerName}</span>}
            {b.pushedAt && <span className="px-2 py-0.5 rounded-full bg-green-50 text-green-700">записан в Bitrix</span>}
            {b.notifiedAt && <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700">уведомление отправлено</span>}
            {b.newTriggers > 0 && <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-medium">новых триггеров: {b.newTriggers}</span>}
          </div>
          {b.status === 'FAILED' && <div className="p-3 bg-red-50 text-red-700 rounded-xl text-sm">Не удалось подготовить бриф: {b.error}</div>}
          {b.briefText && <div className="whitespace-pre-wrap text-sm text-[#1b2a4a] leading-relaxed bg-[#F6F7F9] rounded-2xl p-4">{b.briefText}</div>}
          {b.triggers.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-[#1b2a4a] mb-2">Информационные триггеры</h4>
              <ul className="space-y-1.5">
                {b.triggers.map((t, i) => (
                  <li key={i} className={`rounded-xl border px-3 py-2 text-sm ${t.isNew ? 'border-amber-300 bg-amber-50' : 'border-gray-100 bg-white'}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      {t.isNew && <span className="px-1.5 py-0.5 rounded-md bg-amber-200 text-amber-900 text-[11px] font-medium">новое</span>}
                      {t.kind && <span className="text-[11px] text-gray-400">{TRIGGER_KIND_RU[t.kind] || t.kind}</span>}
                      {t.date && <span className="text-[11px] text-gray-400">{t.date}</span>}
                    </div>
                    <div className="text-[#1b2a4a]">{t.title}</div>
                    {t.url && <a href={t.url} target="_blank" rel="noopener noreferrer" className="text-xs text-[#029cda] hover:underline break-all">{t.source || t.url}</a>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {data && data.history.length > 1 && (
            <p className="text-xs text-gray-400">Версий брифа: {data.history.length} · первая {fmtWhenShort(data.history[data.history.length - 1].createdAt)}</p>
          )}
          {calls.length > 0 && onOpenCall && (
            <div>
              <h4 className="text-sm font-semibold text-[#1b2a4a] mb-2">Звонки</h4>
              <ul className="space-y-1.5">
                {calls.map((c) => (
                  <li key={c.id}>
                    <button type="button" onClick={() => { onClose(); onOpenCall(c.id); }}
                      className="w-full flex items-center gap-3 px-3 py-2 rounded-xl border border-gray-100 bg-white hover:border-[#029cda]/40 hover:bg-[#FAFDFF] transition text-left text-sm">
                      <span className="flex-1 text-[#1b2a4a]">{c.startedAt ? fmtWhenShort(c.startedAt) : '—'}{c.managerName ? ` · ${c.managerName}` : ''}</span>
                      {c.temperature && <span className={`px-2 py-0.5 rounded-full text-[11px] ${TEMP_BADGE[c.temperature] || ''}`}>{tempRu(c.temperature)}</span>}
                      <ChevronRight className="w-4 h-4 text-gray-300" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {msg && <div className="p-3 bg-blue-50 text-blue-800 rounded-xl text-sm">{msg}</div>}
          <div className="flex flex-wrap gap-2">
            {b.bitrixUrl && (
              <a href={b.bitrixUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm bg-[#029cda] text-white hover:brightness-95">
                <ExternalLink className="w-4 h-4" /> Открыть в Bitrix
              </a>
            )}
            <button type="button" onClick={refresh} disabled={busy} className="px-4 py-2 rounded-xl text-sm border border-gray-300 text-gray-700 disabled:opacity-50">Обновить бриф</button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function Briefs({ focusId, onOpenCall }: { focusId?: string | null; onOpenCall?: (callId: string) => void }) {
  const [items, setItems] = useState<BriefItem[]>([]);
  const [total, setTotal] = useState(0);
  const [type, setType] = useState<'' | 'lead' | 'deal'>('');
  const [onlyNew, setOnlyNew] = useState(false);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [openId, setOpenId] = useState<string | null>(focusId ?? null);
  useEffect(() => { if (focusId) setOpenId(focusId); }, [focusId]);
  const [createOpen, setCreateOpen] = useState(false);
  const [createVal, setCreateVal] = useState('');
  const [createMsg, setCreateMsg] = useState('');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setErr('');
    try {
      const qs = new URLSearchParams({ limit: '100' });
      if (type) qs.set('type', type);
      if (onlyNew) qs.set('onlyNew', '1');
      if (q.trim()) qs.set('q', q.trim());
      const r = await fetch(`/api/ai-sales/briefs?${qs}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setItems(j.items); setTotal(j.total); setBriefsUnseen(j.unseenNew ?? 0);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setLoading(false); }
  }, [type, onlyNew, q]);
  useEffect(() => { const t = setTimeout(() => load(), q ? 300 : 0); return () => clearTimeout(t); }, [load, q]);

  const create = async () => {
    const v = createVal.trim();
    if (!v) return;
    setCreating(true); setCreateMsg('');
    try {
      const isUrl = /crm\/(lead|deal)\/details\/\d+/.test(v);
      const body = isUrl ? { url: v } : { entityType: v.toLowerCase().startsWith('л') ? 'lead' : 'deal', id: v.replace(/\D/g, '') };
      const r = await fetch('/api/ai-sales/briefs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json();
      setCreateMsg(r.ok ? 'Поставлено в очередь — бриф появится в списке через 1–2 минуты.' : (j.error || 'Ошибка'));
    } finally { setCreating(false); }
  };

  const chip = (active: boolean) => `px-3.5 py-1.5 rounded-full text-sm transition ${active ? 'bg-[#029cda] text-white' : 'bg-[#F6F7F9] text-gray-600 hover:bg-gray-100'}`;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <button type="button" className={chip(type === '' && !onlyNew)} onClick={() => { setType(''); setOnlyNew(false); }}>Все</button>
        <button type="button" className={chip(type === 'lead')} onClick={() => setType(type === 'lead' ? '' : 'lead')}>Лиды</button>
        <button type="button" className={chip(type === 'deal')} onClick={() => setType(type === 'deal' ? '' : 'deal')}>Отложенный спрос</button>
        <button type="button" className={chip(onlyNew)} onClick={() => setOnlyNew(!onlyNew)}>Только новое</button>
        <div className="relative flex-1 min-w-[180px] max-w-xs ml-auto">
          <SearchIcon className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Компания или ID"
            className="w-full pl-9 pr-3 py-2 rounded-2xl bg-[#F6F7F9] text-sm focus:outline-none focus:ring-2 focus:ring-[#029cda]/40" />
        </div>
        <button type="button" onClick={() => { setCreateOpen(true); setCreateMsg(''); setCreateVal(''); }}
          className="px-4 py-2 rounded-xl text-sm bg-[#029cda] text-white hover:brightness-95">Создать бриф</button>
      </div>
      <p className="text-sm text-gray-500 mb-4">Бриф собирается автоматически по каждому новому лиду и раз в неделю по сделкам на этапе «Отложенный спрос»: данные CRM плюс свежие новости, программы и закупки из интернета. Текст записывается в поле «Бриф» карточки в Bitrix.</p>
      {err && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-xl text-sm">{err}</div>}
      {loading ? <LoadingBlock /> : items.length === 0 ? (
        <p className="text-center text-gray-400 py-10 text-sm">Брифов пока нет. Они появятся после новой заявки или проверки отложенного спроса — или создайте вручную.</p>
      ) : (
        <>
          <ul className="space-y-2">
            {items.map((b) => {
              const hot = b.newTriggers > 0 && !b.seenAt;
              return (
                <li key={b.id}>
                  <button type="button" onClick={() => setOpenId(b.id)}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl border text-left transition ${hot ? 'border-amber-300 bg-amber-50 hover:bg-amber-100/60' : 'border-gray-100 bg-white hover:border-[#029cda]/40 hover:bg-[#FAFDFF]'}`}>
                    <span className={`shrink-0 px-2.5 py-1 rounded-lg text-xs font-medium ${b.entityType === 'lead' ? 'bg-sky-100 text-sky-700' : 'bg-violet-100 text-violet-700'}`}>{b.entityType === 'lead' ? 'Лид' : 'Сделка'}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-medium text-[#1b2a4a] truncate">{b.companyTitle || b.title || `#${b.entityId}`}</span>
                      <span className="block text-xs text-gray-400 truncate">{[b.title && b.title !== b.companyTitle ? b.title : null, b.managerName, `${b.triggers.length} тригг.`].filter(Boolean).join(' · ')}</span>
                    </span>
                    {b.status === 'FAILED' && <span className="shrink-0 text-xs text-red-600">ошибка</span>}
                    {b.newTriggers > 0 && <span className="shrink-0 px-2 py-0.5 rounded-full bg-amber-200 text-amber-900 text-xs font-medium">новое: {b.newTriggers}</span>}
                    {b.pushedAt && <span className="shrink-0 text-xs text-green-600" title="Записан в Bitrix">✓ Bitrix</span>}
                    <span className="shrink-0 text-xs text-gray-400 whitespace-nowrap">{fmtWhenShort(b.createdAt)}</span>
                    <ChevronRight className="shrink-0 w-4 h-4 text-gray-300" />
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-gray-400 text-center mt-3">Показано: {items.length} из {total}</p>
        </>
      )}
      {openId && <BriefDetailModal id={openId} onClose={() => setOpenId(null)} onChanged={() => load(true)} onOpenCall={onOpenCall} />}
      {createOpen && (
        <Modal title="Создать бриф" onClose={() => setCreateOpen(false)} maxWidth="max-w-lg">
          <p className="text-sm text-gray-500">Вставьте ссылку на лид или сделку из Bitrix (или «лид 123» / «сделка 456»).</p>
          <input value={createVal} onChange={(e) => setCreateVal(e.target.value)} placeholder="https://…bitrix24.ru/crm/deal/details/14033/"
            className="w-full px-4 py-3 rounded-2xl bg-[#F6F7F9] text-sm focus:outline-none focus:ring-2 focus:ring-[#029cda]/40" />
          {createMsg && <div className="p-3 bg-blue-50 text-blue-800 rounded-xl text-sm">{createMsg}</div>}
          <button type="button" onClick={create} disabled={creating || !createVal.trim()} className="px-4 py-2 rounded-xl text-sm bg-[#029cda] text-white disabled:opacity-50">{creating ? 'Отправляю…' : 'Подготовить бриф'}</button>
        </Modal>
      )}
    </div>
  );
}

const GROUP_ICON: Record<string, React.ReactNode> = {
  main: <Home className="w-5 h-5" />,
  reviews: <PhoneCall className="w-5 h-5" />,
  analytics: <BarChart3 className="w-5 h-5" />,
  setup: <SlidersHorizontal className="w-5 h-5" />,
};

/** Нижнее меню на телефоне/планшете: 4 группы; нажатие открывает шторку с подразделами группы. */
function MobileBottomNav({ activeGroupKey, view, callsTotal, onPick }: {
  activeGroupKey: string; view: View; callsTotal: number | null; onPick: (v: View) => void;
}) {
  const [sheet, setSheet] = useState<NavGroup | null>(null);
  useEffect(() => {
    if (!sheet) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSheet(null); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [sheet]);
  return (
    <div className="lg:hidden">
      <nav className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-gray-100 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] grid grid-cols-4 gap-1" aria-label="Разделы речевой аналитики">
        {GROUPS.map((g) => {
          const active = g.key === activeGroupKey;
          return (
            <button key={g.key} type="button" onClick={() => setSheet(g)} aria-haspopup="dialog"
              className={`flex flex-col items-center gap-0.5 py-1.5 rounded-2xl text-[11px] font-medium transition ${active ? 'bg-[#029cda]/10 text-[#029cda]' : 'text-gray-500 hover:bg-gray-50'}`}>
              {GROUP_ICON[g.key]}
              {g.label}
            </button>
          );
        })}
      </nav>
      {sheet && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end" onClick={() => setSheet(null)}>
          <div role="dialog" aria-label={sheet.label} className="w-full bg-white rounded-t-3xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] max-h-[75vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-gray-200" />
            <h3 className="text-lg font-semibold text-[#1b2a4a] mb-2 px-1">{sheet.label}</h3>
            <div className="space-y-1">
              {sheet.views.map((s) => (
                <button key={s.view} type="button" onClick={() => { setSheet(null); onPick(s.view); }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-left text-sm transition ${view === s.view ? 'bg-[#029cda]/10 text-[#029cda] font-medium' : 'text-[#1b2a4a] hover:bg-gray-50'}`}>
                  <span className="flex-1">{s.label}</span>
                  {s.view === 'calls' && callsTotal != null && (
                    <span className="inline-grid min-w-5 h-5 px-1.5 place-items-center rounded-full bg-[#029cda]/10 text-[#029cda] text-xs font-medium">{callsTotal}</span>
                  )}
                  <ChevronRight className="w-4 h-4 text-gray-300" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Размер порции результатов поиска; дальше — «Показать ещё». */
const SEARCH_PAGE = 30;

/** Поиск по звонкам в шапке: клиент / сделка / телефон за ВСЕ даты. Результат — модалка со списком, у каждой строки дата звонка. */
function CallSearchButton({ onOpenCall, onOpenDeal }: { onOpenCall: (id: string) => void; onOpenDeal: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [items, setItems] = useState<CallItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [err, setErr] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 50); }, [open]);
  useEffect(() => {
    if (!open) return;
    const term = q.trim();
    if (term.length < 2) { setItems([]); setTotal(0); setErr(''); setLoading(false); return; }
    let alive = true;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({ q: term, sort: 'desc', limit: String(SEARCH_PAGE) });
        const r = await fetch(`/api/ai-sales/calls?${qs}`);
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || 'Ошибка');
        if (alive) { setItems(j.items); setTotal(j.total); setErr(''); }
      } catch (e) { if (alive) setErr(e instanceof Error ? e.message : 'Ошибка'); }
      finally { if (alive) setLoading(false); }
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [q, open]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const qs = new URLSearchParams({ q: q.trim(), sort: 'desc', limit: String(SEARCH_PAGE), offset: String(items.length) });
      const r = await fetch(`/api/ai-sales/calls?${qs}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Ошибка');
      setItems((prev) => [...prev, ...j.items]); setTotal(j.total);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Ошибка'); }
    finally { setLoadingMore(false); }
  };

  const close = () => setOpen(false);
  const fmtWhen = (iso: string | null) => iso ? new Date(iso).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }) : '—';

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title="Поиск по клиентам и сделкам" aria-label="Поиск по клиентам и сделкам"
        className="size-11 grid place-items-center rounded-2xl bg-[#F6F7F9] text-[#1b2a4a] hover:bg-gray-100 transition">
        <SearchIcon className="w-5 h-5" />
      </button>
      {open && (
        <Modal title="Поиск звонков" onClose={close} maxWidth="max-w-2xl">
          <div className="relative">
            <SearchIcon className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)}
              placeholder="Компания, сделка, телефон — за все даты"
              className="w-full pl-10 pr-4 py-3 rounded-2xl bg-[#F6F7F9] text-sm text-[#1b2a4a] placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#029cda]/40" />
          </div>
          {err && <div className="p-3 bg-red-50 text-red-700 rounded-xl text-sm">{err}</div>}
          {q.trim().length < 2 ? (
            <p className="text-sm text-gray-400 text-center py-6">Введите минимум 2 символа — поиск идёт по всем датам.</p>
          ) : loading && items.length === 0 ? (
            <LoadingBlock />
          ) : items.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-6">Ничего не найдено.</p>
          ) : (
            <>
              <p className="text-xs text-gray-400">Найдено звонков: {total} · показано {items.length}</p>
              <ul className="space-y-1.5 max-h-[55vh] overflow-y-auto -mr-2 pr-2">
                {items.map((c) => (
                  <li key={c.id} className="flex items-stretch gap-2">
                    <button type="button" onClick={() => { close(); onOpenCall(c.id); }}
                      className="flex-1 min-w-0 flex items-center gap-3 px-4 py-3 bg-white rounded-xl border border-gray-100 hover:border-[#029cda]/40 hover:bg-[#FAFDFF] transition text-left">
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-medium text-[#1b2a4a] truncate">{c.companyTitle || c.phone || 'Без названия'}</span>
                        <span className="block text-xs text-gray-400 truncate">
                          {[c.dealTitle, c.managerName, c.phone && c.companyTitle ? c.phone : null].filter(Boolean).join(' · ') || '—'}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-xs font-medium text-[#1b2a4a] whitespace-nowrap">{fmtWhen(c.startedAt)}</span>
                        {c.temperature && <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[11px] ${TEMP_BADGE[c.temperature] || ''}`}>{tempRu(c.temperature)}</span>}
                      </span>
                      <ChevronRight className="shrink-0 w-4 h-4 text-gray-300" />
                    </button>
                    <a href={`${typeof window !== 'undefined' ? window.location.pathname : ''}?tab=ai-analytics&asv=calls&asc=${c.id}`} target="_blank" rel="noopener noreferrer"
                      title="Открыть звонок в новой вкладке" aria-label="Открыть звонок в новой вкладке"
                      className="shrink-0 w-10 grid place-items-center rounded-xl border border-gray-100 bg-white text-gray-500 hover:text-[#029cda] hover:border-[#029cda]/40 hover:bg-[#FAFDFF] transition">
                      <ExternalLink className="w-4 h-4" />
                    </a>
                    {c.bitrixDealId ? (
                      <button type="button" onClick={() => { close(); onOpenDeal(c.bitrixDealId as string); }} title="Открыть сделку"
                        className="shrink-0 w-[72px] rounded-xl border border-gray-100 bg-white text-xs text-[#029cda] hover:border-[#029cda]/40 hover:bg-[#FAFDFF] transition">
                        Сделка
                      </button>
                    ) : <span className="shrink-0 w-[72px]" aria-hidden />}
                  </li>
                ))}
                {items.length < total && (
                  <li className="pt-1 pb-0.5 text-center">
                    <button type="button" onClick={loadMore} disabled={loadingMore}
                      className="px-5 py-2.5 rounded-2xl bg-[#F6F7F9] text-sm font-medium text-[#1b2a4a] hover:bg-gray-100 transition disabled:opacity-50">
                      {loadingMore ? 'Загружаю…' : `Показать ещё ${Math.min(SEARCH_PAGE, total - items.length)}`}
                    </button>
                  </li>
                )}
              </ul>
            </>
          )}
        </Modal>
      )}
    </>
  );
}

/** Экраны, которые учитывают общий период — для них в шапке показывается календарь. */
const PERIOD_VIEWS = new Set<View>(['dashboard', 'calls', 'deals', 'signals', 'insights', 'checklists', 'lost', 'tags', 'managers', 'search', 'triggers']);

export default function AiSalesSection() {
  const [view, setView] = useState<View>('dashboard');
  const [openCall, setOpenCall] = useState<string | null>(null);
  const [openCallSeek, setOpenCallSeek] = useState<number | null>(null);
  const [openDeal, setOpenDeal] = useState<string | null>(null);
  const [openSetup, setOpenSetup] = useState<View | null>(null);
  const [briefFocus, setBriefFocus] = useState<string | null>(null);
  const [initTemp, setInitTemp] = useState<string | undefined>(undefined);
  const [initTag, setInitTag] = useState<string | undefined>(undefined);

  const closeCall = () => { setOpenCall(null); setOpenCallSeek(null); };
  const go = (v: View) => { setView(v); closeCall(); setOpenDeal(null); setInitTemp(undefined); setInitTag(undefined); setBriefFocus(null); };
  const nav = (t: NavTarget) => {
    const map: Record<string, View> = { 'ai-deals': 'deals', 'ai-calls': 'calls', 'ai-signals': 'signals' };
    setInitTemp(t.temperature); setInitTag(t.tag);
    closeCall(); setOpenDeal(null);
    setView(map[t.tab] ?? 'dashboard');
  };
  const openCallAt = (id: string, startMs: number | null) => { setOpenCall(id); setOpenCallSeek(startMs); };
  const openDealFromSearch = (dealId: string) => { closeCall(); setView('deals'); setOpenDeal(dealId); };

  // URL-состояние: вкладка/открытый звонок/сделка → query (браузерный «Назад»,
  // F5 и ссылки). Параметры с префиксом as* — чтобы не мешать родительской админке.
  // Из карточки звонка: «В разделе Брифы →» — открыть бриф в своём разделе.
  useEffect(() => {
    const onOpenBrief = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      setOpenCall(null); setOpenCallSeek(null); setOpenDeal(null);
      setBriefFocus(id); setView('briefs');
    };
    window.addEventListener('ai-sales:open-brief', onOpenBrief);
    return () => window.removeEventListener('ai-sales:open-brief', onOpenBrief);
  }, []);
  const urlInit = useRef(false);
  useEffect(() => {
    // Зеркалим состояние из URL: при загрузке и на «Назад/Вперёд» (popstate).
    const restore = () => {
      const q = new URLSearchParams(window.location.search);
      const v = q.get('asv') as View | null;
      setView(v && GROUPS.some((g) => g.views.some((x) => x.view === v)) ? v : 'dashboard');
      setOpenCall(q.get('asc'));
      setOpenDeal(q.get('asd'));
    };
    restore();
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);
  useEffect(() => {
    const cur = new URLSearchParams(window.location.search);
    const next = new URLSearchParams(window.location.search);
    if (view && view !== 'dashboard') next.set('asv', view); else next.delete('asv');
    if (openCall) next.set('asc', openCall); else next.delete('asc');
    if (openDeal) next.set('asd', openDeal); else next.delete('asd');
    if (next.toString() === cur.toString()) { urlInit.current = true; return; }
    const url = next.toString() ? `?${next}` : window.location.pathname;
    // Первая запись — нормализация (replace), дальше переходы — в историю (push).
    if (!urlInit.current) { urlInit.current = true; window.history.replaceState(null, '', url); }
    else window.history.pushState(null, '', url);
  }, [view, openCall, openDeal]);

  const activeGroup = GROUPS.find((g) => g.views.some((v) => v.view === view)) ?? GROUPS[0];
  const openGroup = (g: NavGroup) => { if (!g.views.some((v) => v.view === view)) go(g.views[0].view); setOpenSetup(null); };
  const isSetup = activeGroup.key === 'setup';

  const [period, setPeriod] = usePersistentPeriod();
  const callStore = useCallStore();
  const briefsUnseen = useBriefsUnseen();
  useEffect(() => {
    fetch('/api/ai-sales/briefs?onlyNew=1&limit=1').then((r) => r.json()).then((j) => { if (typeof j.unseenNew === 'number') setBriefsUnseen(j.unseenNew); }).catch(() => {});
  }, []);
  const { filters: cf, setTotal: setCallsTotal } = callStore;
  useEffect(() => {
    const qs = periodQS(period);
    if (cf.temp) qs.set('temperature', cf.temp);
    if (cf.status) qs.set('status', cf.status);
    if (cf.tag) qs.set('tag', cf.tag);
    if (cf.manager) qs.set('manager', cf.manager);
    if (cf.department) qs.set('department', cf.department);
    qs.set('limit', '1');
    let alive = true;
    fetch(`/api/ai-sales/calls?${qs}`).then((r) => r.json())
      .then((j) => { if (alive && typeof j.total === 'number') setCallsTotal(j.total); }).catch(() => {});
    return () => { alive = false; };
  }, [period, cf.temp, cf.status, cf.tag, cf.manager, cf.department, setCallsTotal]);
  const groupNav = (
    <div className="hidden lg:inline-flex max-w-full overflow-x-auto bg-[#F6F7F9] rounded-full p-1 gap-0.5" role="tablist" aria-label="Разделы речевой аналитики">
      {GROUPS.map((g) => (
        <button key={g.key} type="button" role="tab" aria-selected={g.key === activeGroup.key} onClick={() => openGroup(g)}
          className={`px-4 py-1.5 text-sm rounded-full whitespace-nowrap transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#029cda] ${g.key === activeGroup.key ? 'bg-white text-[#1b2a4a] font-medium shadow-sm' : 'text-gray-500 hover:text-gray-800'}`}>
          {g.label}
        </button>
      ))}
    </div>
  );

  const subTabs = (
    <ScrollX className="hidden lg:block mb-5 border-b border-gray-200">
      <div className="flex gap-1 min-w-max sm:justify-center" role="tablist" aria-label={activeGroup.label}>
        {activeGroup.views.map((s) => (
          <button key={s.view} type="button" role="tab" aria-selected={view === s.view} aria-current={view === s.view ? 'page' : undefined} onClick={() => go(s.view)}
            className={`px-3 py-2 text-sm whitespace-nowrap border-b-2 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#029cda] focus-visible:ring-inset ${view === s.view ? 'border-[#029cda] text-[#029cda] font-medium' : 'border-transparent text-gray-500 hover:text-gray-800'}`}>
            {s.label}
            {s.view === 'briefs' && briefsUnseen > 0 && (
              <span className="ml-1.5 inline-grid min-w-5 h-5 px-1.5 place-items-center rounded-full bg-amber-200 text-amber-900 text-xs font-medium">{briefsUnseen}</span>
            )}
            {s.view === 'calls' && callStore.total != null && (
              <span className="ml-1.5 inline-grid min-w-5 h-5 px-1.5 place-items-center rounded-full bg-[#029cda]/10 text-[#029cda] text-xs font-medium">{callStore.total}</span>
            )}
          </button>
        ))}
      </div>
    </ScrollX>
  );

  const body = (() => {
    // Карточка звонка доступна из любого раздела (сделки, менеджеры, звонки, поиск).
    if (openCall) return <CallDetail id={openCall} initialSeekMs={openCallSeek} onBack={closeCall} />;
    if (view === 'dashboard') return <Dashboard onNavigate={nav} />;
    if (view === 'signals') return openDeal ? <DealDetail id={openDeal} onBack={() => setOpenDeal(null)} onOpenCall={setOpenCall} /> : <Signals onOpen={setOpenDeal} />;
    if (view === 'trends') return <Trends />;
    if (view === 'search') return <Search onOpen={openCallAt} />;
    if (view === 'qc') return <Qc onOpen={(cid) => openCallAt(cid, null)} />;
    if (view === 'triggers') return <Triggers onOpen={(cid) => openCallAt(cid, null)} />;
    if (view === 'live') return <LiveAssistant />;
    if (view === 'assistant') return <Assistant />;
    if (view === 'meetings') return <MeetingsView />;
    if (view === 'briefs') return <Briefs focusId={briefFocus} onOpenCall={(cid) => openCallAt(cid, null)} />;
    if (view === 'kb') return <KnowledgeBase />;
    if (view === 'tags') return <Tags onNavigate={nav} />;
    if (view === 'departments') return <Departments />;
    if (view === 'scripts') return <Scripts />;
    if (view === 'prompts') return <Prompts />;
    if (view === 'settings') return <Settings />;
    if (view === 'insights') return openDeal ? <DealDetail id={openDeal} onBack={() => setOpenDeal(null)} onOpenCall={setOpenCall} /> : <Insights onOpen={setOpenDeal} />;
    if (view === 'followups') return <FollowUps />;
    if (view === 'lost') return openDeal ? <DealDetail id={openDeal} onBack={() => setOpenDeal(null)} onOpenCall={setOpenCall} /> : <LostDeals onOpen={setOpenDeal} />;
    if (view === 'checklists') return openDeal ? <ManagerDetail id={openDeal} onBack={() => setOpenDeal(null)} onOpenCall={setOpenCall} /> : <Checklists onOpen={setOpenDeal} onOpenCall={(cid) => openCallAt(cid, null)} />;
    if (view === 'managers') return openDeal ? <ManagerDetail id={openDeal} onBack={() => setOpenDeal(null)} onOpenCall={setOpenCall} /> : <Managers onOpen={setOpenDeal} />;
    if (view === 'deals') return openDeal ? <DealDetail id={openDeal} onBack={() => setOpenDeal(null)} onOpenCall={setOpenCall} /> : <Deals onOpen={setOpenDeal} initialTemperature={initTemp} />;
    return <Calls initialTemperature={initTemp} initialTag={initTag} />;
  })();


  return (
    <div>
      <div className="flex flex-col items-center text-center mb-6">
        <h2 className="text-xl font-semibold text-[#1b2a4a]">Речевая аналитика</h2>
        <p className="text-sm text-gray-500 mt-1 mb-5">Получайте отчёты, анализы и важные данные</p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {groupNav}
          {!isSetup && PERIOD_VIEWS.has(view) && !openCall && <PeriodBar value={period} onChange={setPeriod} center iconOnly />}
          {!isSetup && view === 'calls' && !openCall && <CallFiltersButton />}
          {!isSetup && view === 'calls' && !openCall && <CallSearchButton onOpenCall={(id) => openCallAt(id, null)} onOpenDeal={openDealFromSearch} />}
        </div>
      </div>

      {isSetup ? (
        <>
          {/* «Настройка» — список разделов с иконками, как в Настройках Генератора КП: клик открывает модалку. */}
          <div className="max-w-[560px] mx-auto space-y-2 mt-4">
            {activeGroup.views.map((s) => (
              <SettingsRow key={s.view} icon={<SetupIcon view={s.view} />} title={s.label}
                subtitle={SETUP_SUBTITLE[s.view]} onClick={() => setOpenSetup(s.view)} />
            ))}
          </div>
          {openSetup && (
            <Modal title={activeGroup.views.find((s) => s.view === openSetup)?.label || ''} onClose={() => setOpenSetup(null)} maxWidth="max-w-4xl">
              {/* Заголовок раздела уже в шапке модалки — собственный h2 компонента скрываем. */}
              <div className="space-y-4 [&>div>h2:first-child]:hidden [&>div>div:first-child>h2:first-child]:hidden">
                {openSetup === 'departments' && <Departments />}
                {openSetup === 'scripts' && <Scripts />}
                {openSetup === 'kb' && <KnowledgeBase />}
                {openSetup === 'prompts' && <Prompts />}
                {openSetup === 'meetingSetup' && <MeetingTypesSettings />}
                {openSetup === 'notifyRules' && <NotifyRulesSettings />}
                {openSetup === 'keywordRules' && <KeywordRulesSettings />}
              {openSetup === 'settings' && <Settings />}
              </div>
            </Modal>
          )}
        </>
      ) : (
        <>
          {subTabs}
          {body}
        </>
      )}

      {/* Отступ под нижнее меню + само меню (телефон/планшет) */}
      <div className="h-20 lg:hidden" aria-hidden />
      <MobileBottomNav activeGroupKey={activeGroup.key} view={view} callsTotal={callStore.total}
        onPick={(v) => { go(v); if (GROUPS.find((g) => g.key === 'setup')?.views.some((x) => x.view === v)) setOpenSetup(v); }} />
    </div>
  );
}
