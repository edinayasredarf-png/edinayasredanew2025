'use client';

import React, { useMemo, useState } from 'react';
import nextDynamic from 'next/dynamic';
import {
  Banknote, Braces, Building2, FileText, ListChecks, Mail, Paperclip,
  Palette, PanelTop, Pencil, Table as TableIcon, Trash2, UserCog, Users, X,
} from 'lucide-react';
import { Spinner } from '@/components/admin/ui/Spinner';
import { Select } from '@/components/admin/ui/Select';
import { ToggleRow } from '@/components/admin/ui/Toggle';
import { Modal, SettingsRow } from '@/components/admin/ui/Modal';
import { inputClass } from '@/components/admin/ui/Field';
import { ScrollX } from '@/components/admin/ui/ScrollX';
import { isCombinedService, serviceComponents } from '@/lib/kp/serviceComposition';
import type { Organization, Executor, ServiceType, ServiceLineItem, HeaderLayout, DocStyle, Alias, CalcTableDef, CalcColumn, ColKind, Tier, TemplateMeta } from './types';

const RichEditor = nextDynamic(() => import('@/components/blog/RichEditor'), { ssr: false });

const input = inputClass();
const label = 'block text-xs font-medium text-gray-500 mb-1';
const FONTS = ['Times New Roman', 'Arial', 'Calibri', 'PT Astra Serif', 'PT Serif', 'Georgia', 'Verdana'];

async function uploadImage(file: File): Promise<string> {
  const fd = new FormData();
  fd.append('file', file);
  const res = await fetch('/api/uploads/image', { method: 'POST', body: fd, credentials: 'include' });
  const d = await res.json();
  if (!res.ok || !d.url) throw new Error(d.error || 'Ошибка загрузки картинки');
  return d.url as string;
}

function emptyOrg(sort: number): Organization {
  return {
    key: '', name: '', shortName: '', directorRole: 'Директор', directorFio: '',
    requisites: '', phone: '', email: '', headerImage: '', headerText: '',
    stampImage: '', signatureImage: '', writeKpNumber: true, mailAccountId: null,
    mailAccountKey: '', mailSubject: '', mailBody: '', fontFamily: '', isActive: true, sortOrder: sort,
  };
}

type SectionId =
  | 'templates' | 'prices' | 'tables' | 'docstyle' | 'header' | 'aliases'
  | 'services' | 'positions' | 'orgs' | 'executors' | 'mail-accounts' | 'attachments';

const SECTION_ICONS: Record<SectionId, React.ComponentType<{ className?: string }>> = {
  templates: FileText,
  prices: Banknote,
  tables: TableIcon,
  docstyle: Palette,
  header: PanelTop,
  aliases: Braces,
  services: ListChecks,
  positions: UserCog,
  orgs: Building2,
  executors: Users,
  'mail-accounts': Mail,
  attachments: Paperclip,
};

export default function KpSettings({
  orgs, executors, services, positions, headerLayout, docStyle, aliases, calcTables,
  tiers, templates, serviceTypes, onChanged, setStatus,
}: {
  orgs: Organization[];
  executors: Executor[];
  services: ServiceType[];
  positions: string[];
  headerLayout: HeaderLayout;
  docStyle: DocStyle;
  aliases: Alias[];
  calcTables: CalcTableDef[];
  tiers: Tier[];
  templates: TemplateMeta[];
  serviceTypes: string[];
  onChanged: () => void;
  setStatus: (s: string) => void;
}) {
  const [editKey, setEditKey] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<SectionId | null>(null);
  const close = () => setOpen(null);

  const ROWS: Array<{ id: SectionId; title: string; subtitle: string }> = [
    { id: 'templates', title: 'Шаблоны', subtitle: `Шаблонов: ${templates.length}` },
    { id: 'prices', title: 'Цены', subtitle: 'Тарифы по услугам и компаниям' },
    { id: 'tables', title: 'Таблицы расчёта', subtitle: `Таблиц: ${calcTables.length}` },
    { id: 'docstyle', title: 'Оформление документа', subtitle: 'Шрифт, стиль, подписант' },
    { id: 'header', title: 'Шапка документа', subtitle: 'Логотип и реквизиты в шапке' },
    { id: 'aliases', title: 'Алиасы', subtitle: `Плейсхолдеры для шаблонов: ${aliases.length}` },
    { id: 'services', title: 'Услуги', subtitle: `Услуг: ${services.length}` },
    { id: 'positions', title: 'Должности клиента', subtitle: `Записей: ${positions.length}` },
    { id: 'orgs', title: 'Компании (от кого КП)', subtitle: `Компаний: ${orgs.length}` },
    { id: 'executors', title: 'Исполнители', subtitle: `Менеджеров: ${executors.length}` },
    { id: 'mail-accounts', title: 'Почтовые ящики для рассылки', subtitle: 'SMTP-ящики компаний' },
    { id: 'attachments', title: 'Библиотека вложений', subtitle: 'Файлы для писем с КП' },
  ];

  return (
    <div className="max-w-[560px] mx-auto space-y-2">
      {ROWS.map((r) => {
        const Icon = SECTION_ICONS[r.id];
        return <SettingsRow key={r.id} icon={<Icon className="w-5 h-5" />} title={r.title} subtitle={r.subtitle} onClick={() => setOpen(r.id)} />;
      })}

      {open === 'templates' && (
        <Modal title="Шаблоны" onClose={close} maxWidth="max-w-[1480px]">
          <TemplatesTab orgs={orgs} serviceTypes={serviceTypes} templates={templates} aliases={aliases} onChanged={onChanged} setStatus={setStatus} />
        </Modal>
      )}
      {open === 'prices' && (
        <Modal title="Цены" onClose={close} maxWidth="max-w-5xl">
          <PricesTab orgs={orgs} tiers={tiers} services={services} onChanged={onChanged} setStatus={setStatus} />
        </Modal>
      )}
      {open === 'tables' && (
        <Modal title="Таблицы расчёта" onClose={close} maxWidth="max-w-4xl">
          <TablesManager calcTables={calcTables} onChanged={onChanged} setStatus={setStatus} />
        </Modal>
      )}
      {open === 'docstyle' && (
        <Modal title="Оформление документа" onClose={close}>
          <DocStyleEditor style={docStyle} onChanged={onChanged} setStatus={setStatus} />
        </Modal>
      )}
      {open === 'header' && (
        <Modal title="Шапка документа" onClose={close} maxWidth="max-w-3xl">
          <HeaderLayoutEditor layout={headerLayout} onChanged={onChanged} setStatus={setStatus} />
        </Modal>
      )}
      {open === 'aliases' && (
        <Modal title="Алиасы" onClose={close} maxWidth="max-w-3xl">
          <AliasesManager aliases={aliases} onChanged={onChanged} setStatus={setStatus} />
        </Modal>
      )}
      {open === 'services' && (
        <Modal title="Услуги" onClose={close} maxWidth="max-w-3xl">
          <ServicesManager services={services} calcTables={calcTables} onChanged={onChanged} setStatus={setStatus} />
        </Modal>
      )}
      {open === 'positions' && (
        <Modal title="Должности клиента" onClose={close}>
          <PositionsManager positions={positions} onChanged={onChanged} setStatus={setStatus} />
        </Modal>
      )}
      {open === 'orgs' && (
        <Modal title="Компании (от кого КП)" onClose={close} maxWidth="max-w-3xl">
          <div className="flex items-center justify-end mb-2">
            <button
              onClick={() => { setCreating(true); setEditKey(null); }}
              className="text-sm px-3 py-1.5 rounded-xl bg-[#029cda] text-white hover:bg-[#0280b5]"
            >
              + Добавить компанию
            </button>
          </div>

          {creating && (
            <OrgEditor
              org={emptyOrg(orgs.length + 1)}
              isNew
              onClose={() => setCreating(false)}
              onSaved={() => { setCreating(false); onChanged(); }}
              setStatus={setStatus}
            />
          )}

          <div className="space-y-2">
            {orgs.map((o) => (
              <div key={o.key} className="bg-white border border-gray-200 rounded-xl">
                <div className="flex items-center justify-between px-4 py-3">
                  <div>
                    <div className="font-medium text-sm text-[#313131]">
                      {o.name} {!o.isActive && <span className="text-xs text-gray-400">(скрыта)</span>}
                    </div>
                    <div className="text-xs text-gray-400">
                      подписант: {o.directorRole} {o.directorFio || '—'} · номер письма: {o.writeKpNumber ? 'да' : 'нет'}
                    </div>
                  </div>
                  <button
                    onClick={() => { setEditKey(editKey === o.key ? null : o.key); setCreating(false); }}
                    className="text-sm text-[#029cda] hover:text-[#0280b5]"
                  >
                    {editKey === o.key ? 'Свернуть' : 'Настроить'}
                  </button>
                </div>
                {editKey === o.key && (
                  <div className="border-t border-gray-100 p-4">
                    <OrgEditor
                      org={o}
                      onClose={() => setEditKey(null)}
                      onSaved={() => { setEditKey(null); onChanged(); }}
                      setStatus={setStatus}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        </Modal>
      )}
      {open === 'executors' && (
        <Modal title="Исполнители" onClose={close}>
          <ExecutorsManager executors={executors} onChanged={onChanged} setStatus={setStatus} />
        </Modal>
      )}
      {open === 'mail-accounts' && (
        <Modal title="Почтовые ящики для рассылки" onClose={close} maxWidth="max-w-3xl">
          <MailAccountsManager setStatus={setStatus} />
        </Modal>
      )}
      {open === 'attachments' && (
        <Modal title="Библиотека вложений" onClose={close} maxWidth="max-w-3xl">
          <MailAttachmentsManager setStatus={setStatus} />
        </Modal>
      )}
    </div>
  );
}

/* ─────────── Библиотека вложений для рассылки ─────────── */
interface AttachMeta { id: number; name: string; filename: string; mime: string; sizeBytes: number; createdAt: string }
function fmtBytes(n: number): string {
  if (n < 1024) return `${n} Б`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} КБ`;
  return `${(n / 1024 / 1024).toFixed(1)} МБ`;
}
function MailAttachmentsManager({ setStatus }: { setStatus: (s: string) => void }) {
  const [items, setItems] = useState<AttachMeta[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const load = React.useCallback(async () => {
    try {
      const res = await fetch('/api/kp/attachments', { credentials: 'include' });
      const d = await res.json();
      if (res.ok) setItems(d.attachments || []);
    } catch { /* ignore */ }
  }, []);
  React.useEffect(() => { load(); }, [load]);

  const upload = async (files: FileList | null) => {
    if (!files || !files.length) return;
    setBusy(true);
    try {
      for (const f of Array.from(files)) {
        const fd = new FormData();
        fd.append('file', f);
        fd.append('name', f.name);
        const res = await fetch('/api/kp/attachments', { method: 'POST', credentials: 'include', body: fd });
        if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'Ошибка загрузки'); }
      }
      setStatus('Файлы добавлены в библиотеку');
      if (fileRef.current) fileRef.current.value = '';
      load();
    } catch (e) { setStatus((e as Error).message); } finally { setBusy(false); }
  };
  const del = async (id: number) => {
    if (!confirm('Удалить файл из библиотеки?')) return;
    await fetch(`/api/kp/attachments?id=${id}`, { method: 'DELETE', credentials: 'include' });
    setStatus('Файл удалён');
    load();
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-semibold text-[#1b2a4a]">Библиотека вложений</h3>
        <button onClick={() => setOpen((v) => !v)} className="text-sm text-[#029cda]">{open ? 'Свернуть' : 'Показать'}</button>
      </div>
      {open && (
        <div className="bg-[#F6F7F9] rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <input ref={fileRef} type="file" multiple onChange={(e) => upload(e.target.files)} className="text-sm" />
            {busy && <Spinner size={16} />}
          </div>
          <div className="space-y-1">
            {items.map((a) => (
              <div key={a.id} className="flex items-center justify-between bg-white border border-gray-200 rounded-xl px-3 py-2">
                <div className="text-sm text-[#313131] min-w-0">
                  <div className="truncate">{a.name}</div>
                  <div className="text-xs text-gray-400">{a.filename} · {fmtBytes(a.sizeBytes)}</div>
                </div>
                <div className="flex gap-3 shrink-0">
                  <a href={`/api/kp/attachments?id=${a.id}`} className="text-sm text-[#029cda]">Скачать</a>
                  <button onClick={() => del(a.id)} title="Удалить" className="text-sm text-red-500"><Trash2 className="w-4 h-4" /></button>
                </div>
              </div>
            ))}
            {items.length === 0 && <div className="text-sm text-gray-400">Библиотека пуста. Загрузите прайсы, презентации — их можно приложить к письму галочкой при рассылке.</div>}
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────── Почтовые ящики для рассылки (общие с модулем «Письма») ─────────── */
interface MailAcc {
  id: string; label: string; from_name: string; from_email: string;
  smtp_host: string; smtp_port: number; smtp_secure: boolean; smtp_user: string;
  enabled: boolean; has_password: boolean;
}
function emptyMailAcc(): Partial<MailAcc> & { password?: string } {
  return { label: '', from_name: '', from_email: '', smtp_host: '', smtp_port: 465, smtp_secure: true, smtp_user: '', enabled: true, password: '' };
}
function MailAccountsManager({ setStatus }: { setStatus: (s: string) => void }) {
  const [accounts, setAccounts] = useState<MailAcc[]>([]);
  const [secretOk, setSecretOk] = useState(true);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<(Partial<MailAcc> & { password?: string }) | null>(null);
  const [busy, setBusy] = useState(false);

  const load = React.useCallback(async () => {
    try {
      const res = await fetch('/api/letters/accounts', { credentials: 'include' });
      const d = await res.json();
      if (res.ok) { setAccounts(d.accounts || []); setSecretOk(Boolean(d.secretConfigured)); }
    } catch { /* ignore */ }
  }, []);
  React.useEffect(() => { load(); }, [load]);

  const test = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      const res = await fetch('/api/letters/accounts', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ test: true, ...draft }),
      });
      const d = await res.json();
      setStatus(d.verified ? '✅ Подключение успешно' : `⚠️ ${d.error || 'Не удалось подключиться'}`);
    } catch (e) { setStatus((e as Error).message); } finally { setBusy(false); }
  };
  const save = async () => {
    if (!draft) return;
    if (!draft.from_email?.trim() || !draft.smtp_host?.trim() || !draft.smtp_user?.trim()) return setStatus('Заполните адрес, хост и логин');
    setBusy(true);
    try {
      const res = await fetch('/api/letters/accounts', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Ошибка');
      setStatus('Ящик сохранён');
      setDraft(null);
      load();
    } catch (e) { setStatus((e as Error).message); } finally { setBusy(false); }
  };
  const del = async (id: string) => {
    if (!confirm('Удалить ящик?')) return;
    await fetch(`/api/letters/accounts?id=${encodeURIComponent(id)}`, { method: 'DELETE', credentials: 'include' });
    setStatus('Ящик удалён');
    load();
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-semibold text-[#1b2a4a]">Ящики для рассылки</h3>
        <button onClick={() => setOpen((v) => !v)} className="text-sm text-[#029cda]">{open ? 'Свернуть' : 'Показать'}</button>
      </div>
      {open && (
        <div className="bg-[#F6F7F9] rounded-xl p-4 space-y-3">
          {!secretOk && (
            <div className="text-xs bg-[#FFF7ED] border border-[#fed7aa] text-[#9a3412] rounded-xl px-3 py-2">
              Не задан ключ шифрования (MAIL_SECRET_KEY или AUTH_SESSION_SECRET) — сохранить пароль ящика не получится. Проверка соединения работает.
            </div>
          )}
          <div className="space-y-1">
            {accounts.map((a) => (
              <div key={a.id} className="flex items-center justify-between bg-white border border-gray-200 rounded-xl px-3 py-2">
                <div className="text-sm text-[#313131]">
                  {a.label || a.from_email} <span className="text-xs text-gray-400">{a.from_email} · {a.smtp_host}:{a.smtp_port}{a.has_password ? '' : ' · без пароля'}{a.enabled ? '' : ' · выкл'}</span>
                </div>
                <div className="flex gap-3">
                  <button onClick={() => setDraft({ ...a, password: '' })} title="Изменить" className="text-sm text-[#029cda]"><Pencil className="w-4 h-4" /></button>
                  <button onClick={() => del(a.id)} title="Удалить" className="text-sm text-red-500"><Trash2 className="w-4 h-4" /></button>
                </div>
              </div>
            ))}
            {accounts.length === 0 && <div className="text-sm text-gray-400">Ящиков пока нет. Добавьте — и выбирайте в карточке компании и при рассылке.</div>}
          </div>
          {!draft ? (
            <button onClick={() => setDraft(emptyMailAcc())} className="text-sm px-4 py-2 rounded-xl bg-[#029cda] text-white hover:bg-[#0280b5]">+ Добавить ящик</button>
          ) : (
            <div className="bg-white rounded-xl border border-gray-200 p-3 space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input className={input} placeholder="Название (напр. Экострой)" value={draft.label || ''} onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
                <input className={input} placeholder="Имя отправителя" value={draft.from_name || ''} onChange={(e) => setDraft({ ...draft, from_name: e.target.value })} />
                <input className={input} placeholder="E-mail отправителя *" value={draft.from_email || ''} onChange={(e) => setDraft({ ...draft, from_email: e.target.value })} />
                <input className={input} placeholder="SMTP-хост * (напр. smtp.timeweb.ru)" value={draft.smtp_host || ''} onChange={(e) => setDraft({ ...draft, smtp_host: e.target.value })} />
                <input className={input} placeholder="Порт" inputMode="numeric" value={draft.smtp_port ?? 465} onChange={(e) => setDraft({ ...draft, smtp_port: Number(e.target.value) || 465 })} />
                <input className={input} placeholder="SMTP-логин *" value={draft.smtp_user || ''} onChange={(e) => setDraft({ ...draft, smtp_user: e.target.value })} />
                <input className={input} type="password" placeholder={draft.id && (draft as MailAcc).has_password ? 'Пароль (оставьте пустым — не менять)' : 'Пароль SMTP'} value={draft.password || ''} onChange={(e) => setDraft({ ...draft, password: e.target.value })} />
                <label className="flex items-center gap-2 text-sm text-[#313131] cursor-pointer"><input type="checkbox" checked={draft.smtp_secure ?? true} onChange={(e) => setDraft({ ...draft, smtp_secure: e.target.checked })} /> SSL/TLS (порт 465)</label>
                <label className="flex items-center gap-2 text-sm text-[#313131] cursor-pointer"><input type="checkbox" checked={draft.enabled ?? true} onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })} /> Включён</label>
              </div>
              <div className="flex gap-2">
                <button onClick={save} disabled={busy} className="px-4 py-2 text-sm rounded-xl bg-[#029cda] text-white hover:bg-[#0280b5] disabled:opacity-50 inline-flex items-center gap-2">{busy && <Spinner size={16} color="#fff" />}Сохранить</button>
                <button onClick={test} disabled={busy} className="px-4 py-2 text-sm rounded-xl border border-[#029cda] text-[#029cda] hover:bg-[#EAF6FC] disabled:opacity-50">Проверить соединение</button>
                <button onClick={() => setDraft(null)} className="px-4 py-2 text-sm rounded-xl border border-gray-200">Отмена</button>
              </div>
            </div>
          )}
          <div className="text-[11px] text-gray-400">Ящики общие с разделом «Письма». Выбираются в карточке компании (рассылка от организации) и при отправке КП.</div>
        </div>
      )}
    </div>
  );
}

/* ─────────── Редактор компании ─────────── */
function OrgEditor({
  org, isNew, onClose, onSaved, setStatus,
}: {
  org: Organization;
  isNew?: boolean;
  onClose: () => void;
  onSaved: () => void;
  setStatus: (s: string) => void;
}) {
  const [d, setD] = useState<Organization>(org);
  const [busy, setBusy] = useState(false);
  const [accounts, setAccounts] = useState<Array<{ id: string; label: string; from_email: string }>>([]);
  const set = (patch: Partial<Organization>) => setD((x) => ({ ...x, ...patch }));

  React.useEffect(() => {
    fetch('/api/letters/accounts', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (j?.accounts) setAccounts(j.accounts.filter((a: { enabled?: boolean }) => a.enabled)); })
      .catch(() => {});
  }, []);

  const pickImage = async (field: 'headerImage' | 'signatureImage' | 'stampImage', file?: File) => {
    if (!file) return;
    try {
      const url = await uploadImage(file);
      set({ [field]: url } as Partial<Organization>);
    } catch (e) {
      setStatus((e as Error).message);
    }
  };

  const save = async () => {
    if (!d.key.trim() || !d.name.trim()) return setStatus('Укажите ключ и название компании');
    setBusy(true);
    try {
      // Цены редактируются в отдельной вкладке «Цены»; здесь их не трогаем.
      const res = await fetch('/api/kp/organizations', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ org: d, tiers: [] }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || 'Ошибка сохранения');
      setStatus('Компания сохранена');
      onSaved();
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const del = async () => {
    if (!confirm(`Удалить компанию «${d.name}»?`)) return;
    await fetch(`/api/kp/organizations?key=${encodeURIComponent(d.key)}`, { method: 'DELETE', credentials: 'include' });
    setStatus('Компания удалена');
    onSaved();
  };

  const imgRow = (field: 'headerImage' | 'signatureImage' | 'stampImage', title: string) => (
    <div>
      <div className={label}>{title}</div>
      <div className="flex items-center gap-2">
        {d[field] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={field === 'signatureImage' && d[field].startsWith('/api/media/') ? d[field] + '?variant=kp-signature' : d[field]}
            alt={title}
            className={field === 'signatureImage' ? 'h-12 object-contain' : 'h-12 object-contain border border-gray-200 rounded bg-[#F6F7F9]'}
          />
        ) : (
          <span className="text-xs text-gray-400">не задано</span>
        )}
        <label className="text-sm px-3 py-1.5 rounded-xl border border-gray-200 text-[#313131] hover:bg-gray-50 cursor-pointer">
          Загрузить
          <input type="file" accept="image/*" className="hidden" onChange={(e) => pickImage(field, e.target.files?.[0])} />
        </label>
        {d[field] && (
          <button onClick={() => set({ [field]: '' } as Partial<Organization>)} className="text-xs text-red-500">убрать</button>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-4 bg-[#F6F7F9] rounded-xl p-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <div className={label}>Ключ (латиница, уникальный) *</div>
          <input value={d.key} onChange={(e) => set({ key: e.target.value })} className={input} disabled={!isNew} placeholder="ekostroy" />
        </div>
        <div>
          <div className={label}>Короткое название *</div>
          <input value={d.shortName} onChange={(e) => set({ shortName: e.target.value })} className={input} placeholder="Экострой" />
        </div>
      </div>
      <div>
        <div className={label}>Полное название *</div>
        <input value={d.name} onChange={(e) => set({ name: e.target.value })} className={input} placeholder='ООО "Экострой"' />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <div className={label}>Должность подписанта</div>
          <input value={d.directorRole} onChange={(e) => set({ directorRole: e.target.value })} className={input} placeholder="Директор" />
        </div>
        <div>
          <div className={label}>ФИО подписанта</div>
          <input value={d.directorFio} onChange={(e) => set({ directorFio: e.target.value })} className={input} placeholder="Петров Пётр Петрович" />
        </div>
      </div>

      <div>
        <div className={label}>Текстовая шапка (алиас {'{{company_header}}'}, многострочно)</div>
        <textarea value={d.headerText} onChange={(e) => set({ headerText: e.target.value })} className={`${input} h-20`} placeholder={'ООО "Экострой"\nИНН 0000000000 · ОГРН …\nг. …, ул. …'} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {imgRow('headerImage', 'Шапка-картинка {{company_header_image}}')}
        {imgRow('signatureImage', 'Подпись {{signature}}')}
        {imgRow('stampImage', 'Печать {{stamp}}')}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <div className={label}>Телефон</div>
          <input value={d.phone} onChange={(e) => set({ phone: e.target.value })} className={input} />
        </div>
        <div>
          <div className={label}>E-mail</div>
          <input value={d.email} onChange={(e) => set({ email: e.target.value })} className={input} />
        </div>
        <div className="flex items-end gap-4">
          <ToggleRow checked={d.writeKpNumber} onChange={(v) => set({ writeKpNumber: v })}>
            Нумеровать КП (номер из реестра или введённый); если номера нет — писать «№ б/н». Выключено — всегда «№ б/н»
          </ToggleRow>
        </div>
      </div>

      <div>
        <div className={label}>Ящик для рассылки (от этой организации)</div>
        <Select value={d.mailAccountKey || ''} onChange={(v) => set({ mailAccountKey: v })} placeholder="Основной (по умолчанию)" options={[{ value: '', label: 'Основной (по умолчанию)' }, ...accounts.map((a) => ({ value: a.id, label: `${a.label} (${a.from_email})` }))]} />
        <div className="text-[11px] text-gray-400 mt-1">Используется при рассылке «от каждой организации отдельно».</div>
      </div>

      <div className="sm:max-w-xs">
        <div className={label}>Шрифт документа и письма этой организации</div>
        <Select value={d.fontFamily || ''} onChange={(v) => set({ fontFamily: v })} placeholder="Общий (из «Оформление документа»)"
          options={[{ value: '', label: 'Общий (из «Оформление документа»)' }, ...(FONTS.includes(d.fontFamily || '') ? FONTS : d.fontFamily ? [d.fontFamily, ...FONTS] : FONTS).map((f) => ({ value: f, label: f }))]} />
        <div className="text-[11px] text-gray-400 mt-1">Применяется к шапке, тексту и таблице КП (если включён «Единый шрифт для всего документа») и к телу письма при рассылке «от каждой организации отдельно».</div>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {[
            { label: 'Сфера / Экострой', value: '{{number}} от {{date_short}} - {{municipality}}' },
            { label: 'Лесное дело', value: 'КП Лесное дело' },
            { label: 'ИП Куш', value: 'КП Кушнарева' },
          ].map((preset) => (
            <button key={preset.label} type="button" className="rounded-xl border border-gray-200 px-3 py-1.5 text-xs" onClick={() => set({ documentNameTemplate: preset.value })}>
              {preset.label}
            </button>
          ))}
        </div>
        <div>
          <p className="mb-2 text-xs text-gray-500">Выберите пример выше или введите свой шаблон. Настройка сохраняется для этой компании.</p>
          <label className={label}>Шаблон названия документа</label>
          <input value={d.documentNameTemplate || ''} onChange={(e) => set({ documentNameTemplate: e.target.value })} maxLength={300} className={input} placeholder="КП {{client}} {{company}}" />
          <p className="mt-1 text-xs text-gray-500">Без расширения. Для Сферы и Экостроя — «15 от 15.10 - Красногорск». Для Лесного дела — «КП Лесное дело», для ИП Куш — «КП Кушнарева».</p>
        </div>
        <div>
          <label className={label}>Шаблон названия папки в ZIP</label>
          <input value={d.folderNameTemplate || ''} onChange={(e) => set({ folderNameTemplate: e.target.value })} maxLength={300} className={input} placeholder="{{company}} — {{client}}" />
          <p className="mt-1 text-xs text-gray-500">Папка внутри ZIP при скачивании нескольких документов. Например, «Экострой — Красногорск». Оставьте пустым, чтобы сохранять файлы в корне архива.</p>
        </div>
        <div className="space-y-1 text-xs text-gray-500">
          <p>{'{{number}} и {{date_short}} — номер и дата КП выбранной компании. {{municipality}} — поле «Краткое название муниципалитета» в форме КП.'}</p>
          <p>{'Также доступны {{company}} — компания, {{client}} — заказчик, {{service}} — услуга, {{date}} — полная дата.'}</p>
          <p>Можно написать постоянное имя без подстановок. Пустой шаблон документа использует стандартное название.</p>
        </div>
      </div>
      <div>
        <div className={label}>Тема письма при рассылке (пусто = общая)</div>
        <input value={d.mailSubject || ''} onChange={(e) => set({ mailSubject: e.target.value })} className={input} placeholder="Коммерческое предложение — АИС «Единая среда»" />
      </div>
      <div>
        <div className={label}>Текст письма при рассылке (пусто = общий)</div>
        <textarea value={d.mailBody || ''} onChange={(e) => set({ mailBody: e.target.value })} className={`${input} h-24`} placeholder={'Здравствуйте!\n\nНаправляем коммерческое предложение во вложении…'} />
        <div className="text-[11px] text-gray-400 mt-1">Применяется при отправке «от каждой организации отдельно».</div>
      </div>
      <ToggleRow bordered checked={d.isActive} onChange={(v) => set({ isActive: v })}
        hint="Отключённые организации не показываются в выборе при создании КП.">
        Активна (показывать в выборе)
      </ToggleRow>

      {/* Цены вынесены в отдельную вкладку «Цены» */}
      <div className="text-xs text-gray-500 bg-[#EAF6FC] border border-[#cbe8f5] rounded-xl px-3 py-2">
        Цены по услугам теперь задаются в отдельной вкладке <span className="font-medium text-[#0b5c7d]">«Цены»</span> (сводная таблица по всем компаниям).
      </div>

      <div className="flex items-center gap-2">
        <button onClick={save} disabled={busy} className="px-4 py-2 text-sm rounded-xl bg-[#029cda] text-white hover:bg-[#0280b5] disabled:opacity-50 inline-flex items-center gap-2">
          {busy && <Spinner size={16} color="#fff" />}
          {busy ? 'Сохранение…' : 'Сохранить компанию'}
        </button>
        <button onClick={onClose} className="px-4 py-2 text-sm rounded-xl border border-gray-200 text-[#313131] hover:bg-gray-50">Отмена</button>
        {!isNew && <button onClick={del} title="Удалить" className="ml-auto px-4 py-2 text-sm rounded-xl border border-red-200 text-red-500 hover:bg-red-50"><Trash2 className="w-4 h-4" /></button>}
      </div>
    </div>
  );
}

/* ─────────── Шапка документа ─────────── */
function DocStyleEditor({
  style, onChanged, setStatus,
}: {
  style: DocStyle;
  onChanged: () => void;
  setStatus: (s: string) => void;
}) {
  const [forceFont, setForceFont] = useState(style.forceFont);
  const [fontFamily, setFontFamily] = useState(style.fontFamily || 'Times New Roman');
  const [headerAliases, setHeaderAliases] = useState(style.headerAliases);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/kp/doc-style', {
        method: 'PUT', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docStyle: { forceFont, fontFamily: fontFamily.trim() || 'Times New Roman', headerAliases } }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || 'Ошибка');
      setStatus('Оформление сохранено');
      onChanged();
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h3 className="text-sm font-semibold text-[#1b2a4a] mb-2">Оформление документа (общее для всех шаблонов)</h3>
      <div className="bg-[#F6F7F9] rounded-xl p-4 space-y-3">
        <ToggleRow bordered checked={forceFont} onChange={setForceFont}
          hint="Приводит весь документ (шапку, текст шаблона, таблицу) к одному шрифту. Выключите, чтобы сохранить шрифты из самого шаблона.">
          Единый шрифт для всего документа
        </ToggleRow>
        {forceFont && (
          <div className="sm:max-w-xs">
            <div className={label}>Шрифт документа</div>
            <Select value={fontFamily} onChange={setFontFamily}
              options={(FONTS.includes(fontFamily) ? FONTS : [fontFamily, ...FONTS]).map((f) => ({ value: f, label: f }))} />
          </div>
        )}
        <ToggleRow bordered checked={headerAliases} onChange={setHeaderAliases}
          hint="Автоматическая шапка с реквизитами КП (слева) и адресатом (справа). Выключите, если шапка уже есть в самом шаблоне или не нужна.">
          Авто-шапка с реквизитами (слева/справа)
        </ToggleRow>
        <button onClick={save} disabled={busy} className="px-4 py-2 text-sm rounded-xl bg-[#029cda] text-white hover:bg-[#0280b5] disabled:opacity-50 inline-flex items-center gap-2">
          {busy && <Spinner size={16} color="#fff" />}
          {busy ? 'Сохранение…' : 'Сохранить оформление'}
        </button>
      </div>
    </div>
  );
}

function HeaderLayoutEditor({
  layout, onChanged, setStatus,
}: {
  layout: HeaderLayout;
  onChanged: () => void;
  setStatus: (s: string) => void;
}) {
  const [left, setLeft] = useState((layout.left || []).join('\n'));
  const [center, setCenter] = useState((layout.center || []).join('\n'));
  const [right, setRight] = useState((layout.right || []).join('\n'));
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      const toLines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
      const res = await fetch('/api/kp/header', {
        method: 'PUT', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ layout: { left: toLines(left), center: toLines(center), right: toLines(right) } }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || 'Ошибка');
      setStatus('Шапка сохранена');
      onChanged();
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const ta = 'w-full px-3 py-2 rounded-xl border border-gray-200 text-sm outline-none focus:border-[#029cda] focus:ring-2 focus:ring-[#029cda]/15 h-24 font-mono';

  return (
    <div>
      <h3 className="text-sm font-semibold text-[#1b2a4a] mb-2">Шапка документа (общая для всех шаблонов)</h3>
      <div className="bg-[#F6F7F9] rounded-xl p-4 space-y-3">
        <div className="text-xs text-gray-500">
          По одной строке — один элемент. Можно использовать алиасы, напр. <code>{'№ {{kp_number}}'}</code>.
          Левый блок печатается слева, правый — справа, по центру — над ними.
          Добавляется автоматически ко всем шаблонам (кроме отмеченных «уже содержит шапку»).
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <div className={label}>Слева</div>
            <textarea value={left} onChange={(e) => setLeft(e.target.value)} className={ta} placeholder={'№ {{kp_number}}\nот {{kp_date}}'} />
          </div>
          <div>
            <div className={label}>По центру</div>
            <textarea value={center} onChange={(e) => setCenter(e.target.value)} className={ta} placeholder={'(например, {{company_header}})'} />
          </div>
          <div>
            <div className={label}>Справа</div>
            <textarea value={right} onChange={(e) => setRight(e.target.value)} className={ta} placeholder={'{{client_org_full}}\n{{client_fio_short}}'} />
          </div>
        </div>
        <button onClick={save} disabled={busy} className="px-4 py-2 text-sm rounded-xl bg-[#029cda] text-white hover:bg-[#0280b5] disabled:opacity-50 inline-flex items-center gap-2">
          {busy && <Spinner size={16} color="#fff" />}
          {busy ? 'Сохранение…' : 'Сохранить шапку'}
        </button>
      </div>
    </div>
  );
}

/* ─────────── Алиасы ─────────── */
function AliasesManager({
  aliases, onChanged, setStatus,
}: {
  aliases: Alias[];
  onChanged: () => void;
  setStatus: (s: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState('');
  const [label, setLabelText] = useState('');
  const [value, setValue] = useState('');

  const builtins = aliases.filter((a) => !a.isCustom);
  const customs = aliases.filter((a) => a.isCustom);

  const add = async () => {
    if (!key.trim()) return setStatus('Укажите ключ алиаса');
    const res = await fetch('/api/kp/aliases', {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, label, value }),
    });
    const j = await res.json();
    if (!res.ok) return setStatus(j.error || 'Ошибка');
    setKey(''); setLabelText(''); setValue('');
    setStatus('Алиас сохранён');
    onChanged();
  };

  const del = async (k: string) => {
    await fetch(`/api/kp/aliases?key=${encodeURIComponent(k)}`, { method: 'DELETE', credentials: 'include' });
    onChanged();
  };

  return (
    <div>
      <h3 className="text-sm font-semibold text-[#1b2a4a] mb-2">Алиасы (плейсхолдеры)</h3>
      <div className="bg-[#F6F7F9] rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input className={input} placeholder="ключ (латиница): my_note" value={key} onChange={(e) => setKey(e.target.value)} />
          <input className={input} placeholder="описание" value={label} onChange={(e) => setLabelText(e.target.value)} />
          <input className={input} placeholder="значение (текст)" value={value} onChange={(e) => setValue(e.target.value)} />
        </div>
        <button onClick={add} className="px-4 py-2 text-sm rounded-xl bg-[#029cda] text-white hover:bg-[#0280b5]">+ Создать алиас</button>

        {customs.length > 0 && (
          <div className="space-y-1">
            <div className="text-xs font-medium text-gray-500">Свои алиасы</div>
            {customs.map((a) => (
              <div key={a.key} className="flex items-center justify-between bg-white border border-gray-200 rounded-xl px-3 py-2">
                <div className="text-sm text-[#313131]"><code className="font-mono">{`{{${a.key}}}`}</code> — {a.label || '—'} <span className="text-gray-400">= «{a.value}»</span></div>
                <button onClick={() => del(a.key)} title="Удалить" className="text-sm text-red-500"><Trash2 className="w-4 h-4" /></button>
              </div>
            ))}
          </div>
        )}

        <button onClick={() => setOpen((v) => !v)} className="text-sm text-[#029cda]">
          {open ? 'Скрыть' : 'Показать'} встроенные алиасы ({builtins.length})
        </button>
        {open && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-xs text-gray-600">
            {builtins.map((a) => (
              <div key={a.key} className="flex justify-between gap-2">
                <code className="font-mono">{`{{${a.key}}}`}</code>
                <span className="text-gray-400 text-right">{a.label}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ─────────── Таблицы расчёта ─────────── */
const KIND_LABELS: Record<ColKind, string> = {
  index: '№', text: 'Текст', number: 'Число', const: 'Константа', formula: 'Формула',
};

function slugKeyClient(s: string): string {
  const map: Record<string, string> = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y',
    к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f',
    х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  };
  return s.toLowerCase().split('').map((c) => (c in map ? map[c] : c)).join('')
    .replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);
}

function TablesManager({
  calcTables, onChanged, setStatus,
}: {
  calcTables: CalcTableDef[];
  onChanged: () => void;
  setStatus: (s: string) => void;
}) {
  const [editKey, setEditKey] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const emptyTable = (): CalcTableDef => ({
    key: '', name: '', isActive: true, sortOrder: calcTables.length + 1,
    columns: [
      { key: 'idx', label: '№', kind: 'index', align: 'center' },
      { key: 'name', label: 'Наименование', kind: 'text', align: 'left' },
    ],
  });

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-semibold text-[#1b2a4a]">Таблицы расчёта (шаблоны)</h3>
        <button onClick={() => { setCreating(true); setEditKey(null); }} className="text-sm px-3 py-1.5 rounded-xl bg-[#029cda] text-white hover:bg-[#0280b5]">+ Новая таблица</button>
      </div>

      {creating && (
        <TableEditor table={emptyTable()} isNew onClose={() => setCreating(false)} onSaved={() => { setCreating(false); onChanged(); }} setStatus={setStatus} />
      )}

      <div className="space-y-2">
        {calcTables.map((t) => (
          <div key={t.key} className="bg-white border border-gray-200 rounded-xl">
            <div className="flex items-center justify-between px-4 py-3">
              <div>
                <div className="font-medium text-sm text-[#313131]">{t.name} <code className="font-mono text-xs text-gray-400">{`{{${t.key}}}`}</code></div>
                <div className="text-xs text-gray-400">{t.columns.length} колонок: {t.columns.map((c) => c.label).join(', ')}</div>
              </div>
              <button onClick={() => { setEditKey(editKey === t.key ? null : t.key); setCreating(false); }} className="text-sm text-[#029cda]">{editKey === t.key ? 'Свернуть' : 'Настроить'}</button>
            </div>
            {editKey === t.key && (
              <div className="border-t border-gray-100 p-4">
                <TableEditor table={t} onClose={() => setEditKey(null)} onSaved={() => { setEditKey(null); onChanged(); }} setStatus={setStatus} />
              </div>
            )}
          </div>
        ))}
        {calcTables.length === 0 && <div className="text-sm text-gray-400">Таблиц пока нет.</div>}
      </div>
      <div className="text-xs text-gray-400 mt-2">
        Каждая таблица имеет алиас <code className="font-mono">{'{{ключ}}'}</code> — вставьте его в Word-шаблон, туда подставится таблица.
        В формулах колонок доступны: значения числовых колонок (по их ключу), <code>price</code>, <code>price_direct</code>, <code>price_tender</code>, <code>min_ha</code>, <code>row_index</code>.
      </div>
    </div>
  );
}

function TableEditor({
  table, isNew, onClose, onSaved, setStatus,
}: {
  table: CalcTableDef;
  isNew?: boolean;
  onClose: () => void;
  onSaved: () => void;
  setStatus: (s: string) => void;
}) {
  const [name, setName] = useState(table.name);
  const [key, setKey] = useState(table.key);
  const [cols, setCols] = useState<CalcColumn[]>(table.columns);
  const [defRows, setDefRows] = useState<Array<Record<string, string>>>(table.defaultRows || []);
  const [busy, setBusy] = useState(false);

  // Колонки, которые заполняются вручную (для строк по умолчанию).
  const inputCols = cols.filter((c) => c.kind === 'text' || c.kind === 'number' || c.kind === 'const');
  const setDefCell = (ri: number, key: string, v: string) =>
    setDefRows((rs) => rs.map((r, j) => (j === ri ? { ...r, [key]: v } : r)));

  const upd = (i: number, patch: Partial<CalcColumn>) => setCols((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= cols.length) return;
    setCols((cs) => { const a = [...cs]; [a[i], a[j]] = [a[j], a[i]]; return a; });
  };
  const del = (i: number) => setCols((cs) => cs.filter((_, j) => j !== i));
  const addCol = () => setCols((cs) => [...cs, { key: '', label: '', kind: 'text', align: 'left' }]);

  const save = async () => {
    const k = (key || slugKeyClient(name)).trim();
    if (!k || !name.trim()) return setStatus('Укажите название и ключ таблицы');
    // проставим ключи колонок
    const used = new Set<string>();
    const finalCols = cols.map((c) => {
      let ck = c.key?.trim() || slugKeyClient(c.label) || 'col';
      while (used.has(ck)) ck = ck + '_2';
      used.add(ck);
      return { ...c, key: ck };
    });
    setBusy(true);
    try {
      const res = await fetch('/api/kp/tables', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: k, name, columns: finalCols, defaultRows: defRows }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || 'Ошибка');
      setStatus('Таблица сохранена');
      onSaved();
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!confirm(`Удалить таблицу «${table.name}»?`)) return;
    await fetch(`/api/kp/tables?key=${encodeURIComponent(table.key)}`, { method: 'DELETE', credentials: 'include' });
    setStatus('Таблица удалена');
    onSaved();
  };

  const inp = 'px-2 py-1.5 rounded-md border border-gray-200 text-sm outline-none focus:border-[#029cda] bg-white';

  return (
    <div className="space-y-3 bg-[#F6F7F9] rounded-xl p-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <div className={label}>Название таблицы *</div>
          <input value={name} onChange={(e) => setName(e.target.value)} className={`${input}`} placeholder="Расчёт по территориям" />
        </div>
        <div>
          <div className={label}>Ключ-алиас (латиница) {isNew ? '' : '— не меняется'}</div>
          <input value={key} onChange={(e) => setKey(e.target.value)} className={`${input}`} disabled={!isNew} placeholder="raschet" />
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="text-sm">
          <thead>
            <tr className="text-left text-xs text-gray-500">
              <th className="pb-1 pr-2">Заголовок</th>
              <th className="pb-1 pr-2">Тип</th>
              <th className="pb-1 pr-2">Ключ/переменная</th>
              <th className="pb-1 pr-2">Формула / константа</th>
              <th className="pb-1 pr-2">Σ</th>
              <th className="pb-1 pr-2">Стоим.</th>
              <th className="pb-1"></th>
            </tr>
          </thead>
          <tbody>
            {cols.map((c, i) => (
              <tr key={i}>
                <td className="py-0.5 pr-2"><input value={c.label} onChange={(e) => upd(i, { label: e.target.value })} className={`${inp} w-40`} /></td>
                <td className="py-0.5 pr-2">
                  <Select value={c.kind} onChange={(v) => upd(i, { kind: v as ColKind })} className="min-w-[130px]" options={(Object.keys(KIND_LABELS) as ColKind[]).map((k) => ({ value: k, label: KIND_LABELS[k] }))} />
                </td>
                <td className="py-0.5 pr-2"><input value={c.key} onChange={(e) => upd(i, { key: e.target.value })} className={`${inp} w-28 font-mono text-xs`} placeholder="auto" /></td>
                <td className="py-0.5 pr-2">
                  {c.kind === 'formula' ? (
                    <input value={c.formula || ''} onChange={(e) => upd(i, { formula: e.target.value })} className={`${inp} w-64 font-mono text-xs`} placeholder="max(area_sqm/10000, min_ha) * price" />
                  ) : c.kind === 'const' ? (
                    <input value={c.constValue || ''} onChange={(e) => upd(i, { constValue: e.target.value })} className={`${inp} w-40`} placeholder="напр. шт." />
                  ) : (
                    <span className="text-xs text-gray-300">—</span>
                  )}
                </td>
                <td className="py-0.5 pr-2 text-center"><input type="checkbox" checked={!!c.sum} onChange={(e) => upd(i, { sum: e.target.checked })} /></td>
                <td className="py-0.5 pr-2 text-center"><input type="checkbox" checked={!!c.isCost} onChange={(e) => upd(i, { isCost: e.target.checked, money: e.target.checked || c.money })} title="колонка стоимости услуги" /></td>
                <td className="py-0.5 whitespace-nowrap text-gray-400">
                  <button onClick={() => move(i, -1)} className="hover:text-[#029cda] px-1">↑</button>
                  <button onClick={() => move(i, 1)} className="hover:text-[#029cda] px-1">↓</button>
                  <button onClick={() => del(i)} title="Удалить" className="hover:text-red-500 px-1"><X className="w-4 h-4" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button onClick={addCol} className="text-sm text-[#029cda]">+ Колонка</button>

      {/* Строки по умолчанию (зашитые) */}
      <div className="border-t border-gray-100 pt-3">
        <div className="text-sm font-semibold text-[#1b2a4a] mb-1">Строки по умолчанию (подставляются в КП сразу)</div>
        <div className="text-xs text-gray-400 mb-2">Зафиксируйте неизменные строки (названия услуг, единицы). Менеджеру останется вписать только цены/значения.</div>
        {defRows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="text-sm">
              <thead>
                <tr className="text-left text-xs text-gray-500">
                  {inputCols.map((c) => <th key={c.key} className="pb-1 pr-2">{c.label || c.key}</th>)}
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {defRows.map((r, ri) => (
                  <tr key={ri}>
                    {inputCols.map((c) => (
                      <td key={c.key} className="py-0.5 pr-2">
                        <input value={r[c.key] ?? ''} onChange={(e) => setDefCell(ri, c.key, e.target.value)} className={`${input} min-w-[140px]`} />
                      </td>
                    ))}
                    <td><button onClick={() => setDefRows((rs) => rs.filter((_, j) => j !== ri))} title="Удалить строку" className="text-red-500 px-1"><X className="w-4 h-4" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <button onClick={() => setDefRows((rs) => [...rs, {}])} className="text-sm text-[#029cda] mt-1">+ Строка по умолчанию</button>
      </div>

      <div className="flex items-center gap-2">
        <button onClick={save} disabled={busy} className="px-4 py-2 text-sm rounded-xl bg-[#029cda] text-white hover:bg-[#0280b5] disabled:opacity-50 inline-flex items-center gap-2">{busy && <Spinner size={16} color="#fff" />}{busy ? 'Сохранение…' : 'Сохранить таблицу'}</button>
        <button onClick={onClose} className="px-4 py-2 text-sm rounded-xl border border-gray-200 text-[#313131] hover:bg-gray-50">Отмена</button>
        {!isNew && <button onClick={remove} title="Удалить" className="ml-auto px-4 py-2 text-sm rounded-xl border border-red-200 text-red-500 hover:bg-red-50"><Trash2 className="w-4 h-4" /></button>}
      </div>
      <div className="text-xs text-gray-400">«Σ» — суммировать колонку в строке ИТОГО. «Стоим.» — это колонка стоимости услуги (её сумма идёт в итог КП и в матрицу организаций).</div>
    </div>
  );
}

/* ─────────── Услуги ─────────── */
function ServicesManager({
  services, calcTables, onChanged, setStatus,
}: {
  services: ServiceType[];
  calcTables: CalcTableDef[];
  onChanged: () => void;
  setStatus: (s: string) => void;
}) {
  const [newName, setNewName] = useState('');
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [itemsFor, setItemsFor] = useState<string | null>(null);
  const [itemsDraft, setItemsDraft] = useState<ServiceLineItem[]>([]);

  const openItems = (s: ServiceType) => {
    setItemsFor(s.name);
    setItemsDraft((s.lineItems ?? []).map((it) => ({ ...it })));
  };
  const slug = (name: string) =>
    name.toLowerCase().replace(/[^a-zа-я0-9]+/gi, '_').replace(/^_+|_+$/g, '').slice(0, 40) || `line_${Date.now()}`;
  const saveItems = async () => {
    if (!itemsFor) return;
    const clean = itemsDraft
      .filter((it) => it.name.trim())
      .map((it, i) => ({ key: (it.key || slug(it.name) || `line_${i}`), name: it.name.trim(), unit: it.unit.trim() }));
    await fetch('/api/kp/services', {
      method: 'PATCH', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: itemsFor, lineItems: clean }),
    });
    setItemsFor(null);
    setStatus('Строки услуги сохранены');
    onChanged();
  };

  const setDefaultTable = async (name: string, defaultTable: string) => {
    await fetch('/api/kp/services', {
      method: 'PATCH', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, defaultTable }),
    });
    setStatus('Таблица услуги обновлена');
    onChanged();
  };

  const add = async () => {
    if (!newName.trim()) return;
    const res = await fetch('/api/kp/services', {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newName.trim() }),
    });
    const j = await res.json();
    if (!res.ok) return setStatus(j.error || 'Ошибка');
    setNewName('');
    setStatus('Услуга добавлена');
    onChanged();
  };

  const rename = async (oldName: string) => {
    const nn = (edits[oldName] ?? '').trim();
    if (!nn || nn === oldName) return;
    await fetch('/api/kp/services', {
      method: 'PATCH', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ oldName, newName: nn }),
    });
    setEdits((m) => { const c = { ...m }; delete c[oldName]; return c; });
    setStatus('Услуга переименована');
    onChanged();
  };

  const toggle = async (name: string, isActive: boolean) => {
    await fetch('/api/kp/services', {
      method: 'PATCH', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, isActive }),
    });
    onChanged();
  };

  const del = async (name: string) => {
    if (!confirm(`Удалить услугу «${name}»? Цены компаний по ней останутся, но услуга скроется.`)) return;
    await fetch(`/api/kp/services?name=${encodeURIComponent(name)}`, { method: 'DELETE', credentials: 'include' });
    setStatus('Услуга удалена');
    onChanged();
  };

  return (
    <div>
      <h3 className="text-sm font-semibold text-[#1b2a4a] mb-2">Услуги</h3>
      <div className="bg-[#F6F7F9] rounded-xl p-4 space-y-3">
        <div className="flex gap-2">
          <input className={input} placeholder="Новая услуга (например, ОКС)" value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <button onClick={add} className="px-4 py-2 text-sm rounded-xl bg-[#029cda] text-white hover:bg-[#0280b5] whitespace-nowrap">+ Добавить</button>
        </div>
        <div className="space-y-1">
          {services.map((s) => {
            const combined = s.name.includes('+');
            return (
            <div key={s.name} className="bg-white border border-gray-200 rounded-xl">
              <div className="flex flex-wrap items-center gap-2 px-3 py-2">
                <input
                  className={`${input} flex-1 min-w-[160px]`}
                  value={edits[s.name] ?? s.name}
                  onChange={(e) => setEdits((m) => ({ ...m, [s.name]: e.target.value }))}
                />
                {(edits[s.name] ?? s.name) !== s.name && (
                  <button onClick={() => rename(s.name)} className="text-sm text-[#16a34a] whitespace-nowrap">Сохранить</button>
                )}
                {!combined && (
                  <button
                    onClick={() => (itemsFor === s.name ? setItemsFor(null) : openItems(s))}
                    className="text-xs text-[#029cda] whitespace-nowrap"
                    title="Строки-услуги для авто-наполнения таблицы"
                  >
                    строки ({s.lineItems?.length ?? 0})
                  </button>
                )}
                <div className="flex items-center gap-1 text-xs text-gray-500 whitespace-nowrap">
                  таблица:
                  <Select value={s.defaultTable} onChange={(v) => setDefaultTable(s.name, v)} className="min-w-[170px]" placeholder="— без таблицы —" options={[{ value: '', label: '— без таблицы —' }, ...calcTables.map((t) => ({ value: t.key, label: t.name }))]} />
                </div>
                <ToggleRow checked={s.isActive} onChange={(v) => toggle(s.name, v)} className="text-xs text-gray-500 whitespace-nowrap">
                  активна
                </ToggleRow>
                <button onClick={() => del(s.name)} title="Удалить" className="text-sm text-red-500 whitespace-nowrap"><Trash2 className="w-4 h-4" /></button>
              </div>

              {itemsFor === s.name && (
                <div className="border-t border-gray-100 p-3 space-y-2 bg-[#FAFBFC]">
                  <div className="text-xs text-gray-500">Строки-услуги — позиции, которые попадают в таблицу при выборе этой услуги. Цена по каждой позиции задаётся во вкладке «Цены».</div>
                  {itemsDraft.map((it, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        className={`${input} flex-1`}
                        placeholder="Наименование позиции"
                        value={it.name}
                        onChange={(e) => setItemsDraft((arr) => arr.map((x, i) => i === idx ? { ...x, name: e.target.value } : x))}
                      />
                      <input
                        className={`${input} w-28`}
                        placeholder="1 Га / 1 км / 1 шт"
                        value={it.unit}
                        onChange={(e) => setItemsDraft((arr) => arr.map((x, i) => i === idx ? { ...x, unit: e.target.value } : x))}
                      />
                      <button onClick={() => setItemsDraft((arr) => arr.filter((_, i) => i !== idx))} title="Удалить" className="text-red-500 text-sm px-1"><X className="w-4 h-4" /></button>
                    </div>
                  ))}
                  <div className="flex items-center gap-2">
                    <button onClick={() => setItemsDraft((arr) => [...arr, { key: '', name: '', unit: '' }])} className="text-sm text-[#029cda]">+ Позиция</button>
                    <button onClick={saveItems} className="ml-auto px-3 py-1.5 text-sm rounded-xl bg-[#029cda] text-white hover:bg-[#0280b5]">Сохранить строки</button>
                    <button onClick={() => setItemsFor(null)} className="px-3 py-1.5 text-sm rounded-xl border border-gray-200">Отмена</button>
                  </div>
                </div>
              )}
            </div>
            );
          })}
          {services.length === 0 && <div className="text-sm text-gray-400">Услуг пока нет.</div>}
        </div>
        <div className="text-xs text-gray-400">Список услуг общий. «Строки» — позиции услуги, попадающие в таблицу при её выборе; цены позиций — во вкладке «Цены». Комбинированные услуги (с «+») собирают строки из компонентов.</div>
      </div>
    </div>
  );
}

/* ─────────── Должности клиента ─────────── */
function PositionsManager({
  positions, onChanged, setStatus,
}: {
  positions: string[];
  onChanged: () => void;
  setStatus: (s: string) => void;
}) {
  const [newName, setNewName] = useState('');
  const [edits, setEdits] = useState<Record<string, string>>({});

  const add = async () => {
    const n = newName.trim();
    if (!n) return;
    const res = await fetch('/api/kp/positions', {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: n }),
    });
    const j = await res.json();
    if (!res.ok) return setStatus(j.error || 'Ошибка');
    setNewName('');
    setStatus('Должность добавлена');
    onChanged();
  };
  const rename = async (oldName: string) => {
    const nn = (edits[oldName] ?? '').trim();
    if (!nn || nn === oldName) return;
    await fetch('/api/kp/positions', {
      method: 'PATCH', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ oldName, newName: nn }),
    });
    setEdits((m) => { const c = { ...m }; delete c[oldName]; return c; });
    setStatus('Должность переименована');
    onChanged();
  };
  const del = async (name: string) => {
    if (!confirm(`Удалить должность «${name}»?`)) return;
    await fetch(`/api/kp/positions?name=${encodeURIComponent(name)}`, { method: 'DELETE', credentials: 'include' });
    setStatus('Должность удалена');
    onChanged();
  };

  return (
    <div>
      <h3 className="text-sm font-semibold text-[#1b2a4a] mb-2">Должности клиента</h3>
      <div className="bg-[#F6F7F9] rounded-xl p-4 space-y-3">
        <div className="flex gap-2">
          <input className={input} placeholder="Новая должность (например, Мэр)" value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <button onClick={add} className="px-4 py-2 text-sm rounded-xl bg-[#029cda] text-white hover:bg-[#0280b5] whitespace-nowrap">+ Добавить</button>
        </div>
        <div className="space-y-1">
          {positions.map((p) => (
            <div key={p} className="flex items-center gap-2 bg-white border border-gray-200 rounded-xl px-3 py-2">
              <input className={`${input} flex-1`} value={edits[p] ?? p} onChange={(e) => setEdits((m) => ({ ...m, [p]: e.target.value }))} />
              {(edits[p] ?? p) !== p && <button onClick={() => rename(p)} className="text-sm text-[#16a34a] whitespace-nowrap">Сохранить</button>}
              <button onClick={() => del(p)} title="Удалить" className="text-sm text-red-500 whitespace-nowrap"><Trash2 className="w-4 h-4" /></button>
            </div>
          ))}
          {positions.length === 0 && <div className="text-sm text-gray-400">Должностей пока нет.</div>}
        </div>
        <div className="text-xs text-gray-400">Список используется при выборе должности клиента в форме «Создать КП» (подставляется с организацией в род. падеже).</div>
      </div>
    </div>
  );
}

/* ─────────── Исполнители ─────────── */
function ExecutorsManager({
  executors, onChanged, setStatus,
}: {
  executors: Executor[];
  onChanged: () => void;
  setStatus: (s: string) => void;
}) {
  const [draft, setDraft] = useState<Partial<Executor>>({ fio: '', phone: '', email: '' });
  const [editId, setEditId] = useState<number | null>(null);

  const save = async () => {
    if (!draft.fio?.trim()) return setStatus('Укажите ФИО исполнителя');
    const res = await fetch('/api/kp/executors', {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...draft, id: editId || undefined }),
    });
    const j = await res.json();
    if (!res.ok) return setStatus(j.error || 'Ошибка');
    setDraft({ fio: '', phone: '', email: '' });
    setEditId(null);
    setStatus('Исполнитель сохранён');
    onChanged();
  };

  const del = async (id: number) => {
    if (!confirm('Удалить исполнителя?')) return;
    await fetch(`/api/kp/executors?id=${id}`, { method: 'DELETE', credentials: 'include' });
    onChanged();
  };

  return (
    <div>
      <h3 className="text-sm font-semibold text-[#1b2a4a] mb-2">Исполнители (менеджеры)</h3>
      <div className="bg-[#F6F7F9] rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input className={input} placeholder="ФИО *" value={draft.fio || ''} onChange={(e) => setDraft({ ...draft, fio: e.target.value })} />
          <input className={input} placeholder="Телефон" value={draft.phone || ''} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
          <input className={input} placeholder="E-mail" value={draft.email || ''} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
        </div>
        <div className="flex gap-2">
          <button onClick={save} className="px-4 py-2 text-sm rounded-xl bg-[#029cda] text-white hover:bg-[#0280b5]">{editId ? 'Сохранить' : 'Добавить'}</button>
          {editId && <button onClick={() => { setEditId(null); setDraft({ fio: '', phone: '', email: '' }); }} className="px-4 py-2 text-sm rounded-xl border border-gray-200">Отмена</button>}
        </div>
      </div>
      <div className="mt-2 space-y-1">
        {executors.map((e) => (
          <div key={e.id} className="flex items-center justify-between bg-white border border-gray-200 rounded-xl px-4 py-2">
            <div className="text-sm text-[#313131]">{e.fio} <span className="text-xs text-gray-400">{e.phone} {e.email}</span></div>
            <div className="flex gap-3">
              <button onClick={() => { setEditId(e.id); setDraft(e); }} title="Изменить" className="text-sm text-[#029cda]"><Pencil className="w-4 h-4" /></button>
              <button onClick={() => del(e.id)} title="Удалить" className="text-sm text-red-500"><Trash2 className="w-4 h-4" /></button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
/* ═══════════════ Вкладка «Шаблоны» ═══════════════ */
interface TemplateDraft {
  id?: number;
  name: string;
  serviceType: string;
  orgKey: string;
  bodyHtml: string;
  skipAuto: boolean;
  /** Шаблон когда-то сохранён в упрощённом виде, а исходный .docx ещё хранится — можно вернуть. */
  restorable?: boolean;
}

function TemplatesTab({
  orgs, serviceTypes, templates, aliases, onChanged, setStatus,
}: {
  orgs: Organization[];
  serviceTypes: string[];
  templates: TemplateMeta[];
  aliases: Alias[];
  onChanged: () => void;
  setStatus: (s: string) => void;
}) {
  const [draft, setDraft] = useState<TemplateDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);

  const openNew = () =>
    setDraft({ name: '', serviceType: serviceTypes[0] || 'ИМЗ', orgKey: '', bodyHtml: '', skipAuto: false });

  const openEdit = async (id: number) => {
    try {
      const res = await fetch(`/api/kp/templates?id=${id}`, { credentials: 'include' });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Ошибка');
      const t = d.template;
      setDraft({ id: t.id, name: t.name, serviceType: t.serviceType, orgKey: t.orgKey || '', bodyHtml: t.bodyHtml || '', skipAuto: t.skipAutoBlocks, restorable: t.source === 'html' && Boolean(t.hasDocx) });
    } catch (e) {
      setStatus((e as Error).message);
    }
  };

  const saveDraft = async () => {
    if (!draft) return;
    if (!draft.serviceType) return setStatus('Укажите тип услуги');
    setBusy(true);
    try {
      const payload = {
        id: draft.id,
        name: draft.name || 'Шаблон',
        serviceType: draft.serviceType,
        orgKey: draft.orgKey || null,
        bodyHtml: draft.bodyHtml,
        skipAutoBlocks: draft.skipAuto,
      };
      const res = await fetch('/api/kp/templates', {
        method: draft.id ? 'PATCH' : 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Ошибка сохранения');
      setStatus('Шаблон сохранён');
      setDraft(null);
      onChanged();
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const restoreDocx = async (id: number) => {
    if (!confirm('Вернуть исходный .docx? Правки текста, сделанные в редакторе до этого, будут потеряны — их можно внести заново, уже без потери оформления.')) return;
    const res = await fetch('/api/kp/templates', { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, restoreDocx: true }) });
    const d = await res.json().catch(() => ({}));
    setStatus(res.ok ? 'Исходный .docx возвращён' : d.error || 'Не удалось вернуть');
    onChanged();
  };

  const del = async (id: number) => {
    if (!confirm('Удалить шаблон?')) return;
    await fetch(`/api/kp/templates?id=${id}`, { method: 'DELETE', credentials: 'include' });
    onChanged();
  };

  const toggleSkip = async (id: number, skipAutoBlocks: boolean) => {
    await fetch('/api/kp/templates', {
      method: 'PATCH', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, skipAutoBlocks }),
    });
    onChanged();
  };

  const input = inputClass();
  const label = 'block text-xs font-medium text-gray-500 mb-1';

  if (draft) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-4">
        <div className="space-y-3 min-w-0">
          <div className="text-sm font-semibold text-[#1b2a4a]">{draft.id ? 'Редактирование шаблона' : 'Новый шаблон'}</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <div className={label}>Название</div>
              <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={input} placeholder="ИМЗ Экострой" />
            </div>
            <div>
              <div className={label}>Тип услуги *</div>
              <Select value={draft.serviceType} onChange={(v) => setDraft({ ...draft, serviceType: v })} searchable options={serviceTypes.map((s) => ({ value: s, label: s }))} />
            </div>
            <div>
              <div className={label}>Компания (пусто = общий)</div>
              <Select value={draft.orgKey} onChange={(v) => setDraft({ ...draft, orgKey: v })} placeholder="Для всех компаний" options={[{ value: '', label: 'Для всех компаний' }, ...orgs.map((o) => ({ value: o.key, label: o.name }))]} />
            </div>
          </div>
          {draft.restorable && draft.id && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Этот шаблон раньше был сохранён в упрощённом виде — оформление исходного файла (шрифты, отступы, нумерация) утрачено.{' '}
              <button type="button" className="underline font-medium" onClick={async () => { await restoreDocx(draft.id!); await openEdit(draft.id!); }}>
                Вернуть исходный .docx
              </button>{' '}
              и править текст уже без потери оформления.
            </div>
          )}
          <div>
            <div className={label}>Тело шаблона (форматируйте как в Word; вставляйте алиасы {'{{...}}'} из панели справа)</div>
            <div className="border border-gray-200 rounded-xl overflow-hidden bg-white">
              <RichEditor key={draft.id || 'new'} paper initialHtml={draft.bodyHtml} onChange={(html) => setDraft((d) => (d ? { ...d, bodyHtml: html } : d))} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-[#313131] cursor-pointer">
            <input type="checkbox" checked={draft.skipAuto} onChange={(e) => setDraft({ ...draft, skipAuto: e.target.checked })} />
            Шаблон уже содержит шапку/подписанта (не добавлять автоматически)
          </label>
          <div className="flex gap-2">
            <button onClick={saveDraft} disabled={busy} className="px-4 py-2 text-sm rounded-xl bg-[#029cda] text-white hover:bg-[#0280b5] disabled:opacity-50 inline-flex items-center gap-2">{busy && <Spinner size={16} color="#fff" />}{busy ? 'Сохранение…' : 'Сохранить шаблон'}</button>
            <button onClick={() => setDraft(null)} className="px-4 py-2 text-sm rounded-xl border border-gray-200 text-[#313131] hover:bg-gray-50">Отмена</button>
          </div>
        </div>
        <div>
          <AliasPanel aliases={aliases} onChanged={onChanged} setStatus={setStatus} />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button onClick={openNew} className="px-4 py-2 text-sm rounded-xl bg-[#029cda] text-white hover:bg-[#0280b5]">Создать шаблон</button>
        <button onClick={() => setUploadOpen((v) => !v)} className="px-4 py-2 text-sm rounded-xl border border-gray-200 text-[#313131] hover:bg-gray-50">Загрузить .docx (можно несколько)</button>
      </div>

      {uploadOpen && <DocxUpload orgs={orgs} serviceTypes={serviceTypes} onChanged={onChanged} setStatus={setStatus} />}

      <div className="space-y-2">
        {templates.length === 0 && <div className="text-sm text-gray-400">Шаблонов пока нет. Создайте новый или загрузите .docx.</div>}
        {templates.map((t) => (
          <div key={t.id} className="flex items-center justify-between bg-white border border-gray-200 rounded-xl px-4 py-3">
            <div>
              <div className="font-medium text-sm text-[#313131]">
                {t.name}{' '}
                <span className="text-xs bg-[#EAF6FC] text-[#0b5c7d] px-2 py-0.5 rounded ml-1">{t.serviceType}</span>{' '}
                <span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded">{t.orgKey ? orgs.find((o) => o.key === t.orgKey)?.shortName || t.orgKey : 'общий'}</span>{' '}
                <span className="text-xs text-gray-400">{t.source === 'html' ? 'редактируемый' : '.docx'}</span>
              </div>
              {t.source === 'html' && t.hasDocx && (
                <button onClick={() => restoreDocx(t.id)} className="text-xs text-[#029cda] hover:underline mt-0.5">
                  Вернуть исходный .docx (с оформлением)
                </button>
              )}
              <div className="text-xs text-gray-400 mt-0.5">плейсхолдеров: {t.placeholders.length}</div>
              <label className="flex items-center gap-2 text-xs text-gray-500 mt-1 cursor-pointer">
                <input type="checkbox" checked={t.skipAutoBlocks} onChange={(e) => toggleSkip(t.id, e.target.checked)} />
                уже содержит шапку/подписанта (не добавлять авто)
              </label>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button onClick={() => openEdit(t.id)} title="Изменить" className="text-sm text-[#029cda] hover:text-[#0280b5]"><Pencil className="w-4 h-4" /></button>
              <button onClick={() => del(t.id)} title="Удалить" className="text-red-500 hover:text-red-600 text-sm"><Trash2 className="w-4 h-4" /></button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* Панель алиасов: копирование в буфер + создание своих. */
function AliasPanel({ aliases, onChanged, setStatus }: { aliases: Alias[]; onChanged: () => void; setStatus: (s: string) => void }) {
  const [k, setK] = useState('');
  const [lbl, setLbl] = useState('');
  const [val, setVal] = useState('');
  const copy = async (key: string) => {
    try { await navigator.clipboard.writeText(`{{${key}}}`); setStatus(`Скопировано: {{${key}}}`); }
    catch { setStatus(`Вставьте вручную: {{${key}}}`); }
  };
  const create = async () => {
    if (!k.trim()) return setStatus('Укажите ключ алиаса');
    const res = await fetch('/api/kp/aliases', {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: k, label: lbl, value: val }),
    });
    const j = await res.json();
    if (!res.ok) return setStatus(j.error || 'Ошибка');
    setK(''); setLbl(''); setVal('');
    setStatus('Алиас создан');
    onChanged();
  };
  const custom = aliases.filter((a) => a.isCustom);
  const builtin = aliases.filter((a) => !a.isCustom);
  const chip = (a: Alias) => (
    <button key={a.key} onClick={() => copy(a.key)} title={`${a.label}${a.isCustom ? ` = ${a.value}` : ''} — нажмите, чтобы скопировать`}
      className="text-left px-2 py-1 rounded border border-gray-200 bg-white hover:border-[#029cda] text-xs">
      <code className="font-mono text-[#0b5c7d]">{`{{${a.key}}}`}</code>
      <span className="text-gray-400 block truncate">{a.label}</span>
    </button>
  );
  return (
    <div className="bg-[#EAF6FC] border border-[#cbe8f5] rounded-2xl p-4 space-y-3 sticky top-4">
      <div className="text-sm font-semibold text-[#0b5c7d]">Алиасы (клик — копировать)</div>
      <div className="text-[11px] text-[#4a7d92]">Нажмите на алиас, чтобы скопировать, и вставьте в текст (Ctrl+V). Шапка/подписант/таблица подставляются автоматически.</div>
      {custom.length > 0 && (
        <>
          <div className="text-xs font-medium text-[#0b5c7d]">Свои</div>
          <div className="grid grid-cols-2 gap-1">{custom.map(chip)}</div>
        </>
      )}
      <div className="text-xs font-medium text-[#0b5c7d]">Встроенные</div>
      <div className="grid grid-cols-2 gap-1 max-h-72 overflow-y-auto pr-1">{builtin.map(chip)}</div>
      <div className="border-t border-[#cbe8f5] pt-2 space-y-1">
        <div className="text-xs font-medium text-[#0b5c7d]">Новый алиас</div>
        <input value={k} onChange={(e) => setK(e.target.value)} placeholder="ключ (латиница)" className="w-full px-2 py-1 rounded border border-gray-200 text-xs" />
        <input value={lbl} onChange={(e) => setLbl(e.target.value)} placeholder="описание" className="w-full px-2 py-1 rounded border border-gray-200 text-xs" />
        <input value={val} onChange={(e) => setVal(e.target.value)} placeholder="значение (текст)" className="w-full px-2 py-1 rounded border border-gray-200 text-xs" />
        <button onClick={create} className="w-full px-3 py-1.5 rounded-xl bg-[#029cda] text-white text-xs hover:bg-[#0280b5]">Создать</button>
      </div>
    </div>
  );
}

/* Массовая загрузка готовых .docx: drag-and-drop, услуга/компания для каждого. */
type UploadStatus = 'pending' | 'uploading' | 'done' | 'error';
interface UploadItem {
  uid: string;
  file: File;
  name: string;
  serviceType: string;
  orgKey: string;
  skipAuto: boolean;
  status: UploadStatus;
  message?: string;
}

function DocxUpload({ orgs, serviceTypes, onChanged, setStatus }: { orgs: Organization[]; serviceTypes: string[]; onChanged: () => void; setStatus: (s: string) => void }) {
  const defaultSvc = serviceTypes[0] || 'ИМЗ';
  const [items, setItems] = useState<UploadItem[]>([]);
  // Значения по умолчанию для вновь добавляемых файлов (и для «Применить ко всем»).
  const [defSvc, setDefSvc] = useState(defaultSvc);
  const [defOrg, setDefOrg] = useState('');
  const [defSkip, setDefSkip] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const input = inputClass();
  const label = 'block text-xs font-medium text-gray-500 mb-1';

  const uid = () =>
    (typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2));

  const addFiles = (files: FileList | File[]) => {
    const docx = Array.from(files).filter(
      (f) => f.name.toLowerCase().endsWith('.docx'),
    );
    const skipped = Array.from(files).length - docx.length;
    if (skipped > 0) setStatus(`Пропущено файлов (не .docx): ${skipped}`);
    if (docx.length === 0) return;
    setItems((prev) => [
      ...prev,
      ...docx.map((file) => ({
        uid: uid(),
        file,
        name: file.name.replace(/\.docx$/i, ''),
        serviceType: defSvc,
        orgKey: defOrg,
        skipAuto: defSkip,
        status: 'pending' as UploadStatus,
      })),
    ]);
  };

  const patch = (id: string, p: Partial<UploadItem>) =>
    setItems((prev) => prev.map((it) => (it.uid === id ? { ...it, ...p } : it)));
  const remove = (id: string) => setItems((prev) => prev.filter((it) => it.uid !== id));

  const applyDefaultsToAll = () =>
    setItems((prev) =>
      prev.map((it) =>
        it.status === 'done'
          ? it
          : { ...it, serviceType: defSvc, orgKey: defOrg, skipAuto: defSkip },
      ),
    );

  const uploadOne = async (it: UploadItem): Promise<boolean> => {
    const fd = new FormData();
    fd.append('file', it.file);
    fd.append('name', it.name || it.file.name.replace(/\.docx$/i, ''));
    fd.append('serviceType', it.serviceType);
    fd.append('orgKey', it.orgKey);
    fd.append('skipAutoBlocks', String(it.skipAuto));
    try {
      const res = await fetch('/api/kp/templates', { method: 'POST', credentials: 'include', body: fd });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Ошибка загрузки');
      patch(it.uid, { status: 'done', message: `плейсхолдеров: ${d.placeholders?.length ?? 0}` });
      return true;
    } catch (e) {
      patch(it.uid, { status: 'error', message: (e as Error).message });
      return false;
    }
  };

  const uploadAll = async () => {
    const queue = items.filter((it) => it.status === 'pending' || it.status === 'error');
    if (queue.length === 0) return setStatus('Добавьте файлы для загрузки');
    setBusy(true);
    let ok = 0;
    for (const it of queue) {
      patch(it.uid, { status: 'uploading', message: undefined });
      const success = await uploadOne(it);
      if (success) ok += 1;
    }
    setBusy(false);
    setStatus(`Загружено шаблонов: ${ok} из ${queue.length}`);
    if (ok > 0) onChanged();
  };

  const clearDone = () => setItems((prev) => prev.filter((it) => it.status !== 'done'));

  const pendingCount = items.filter((it) => it.status === 'pending' || it.status === 'error').length;

  const statusView = (it: UploadItem) => {
    if (it.status === 'uploading') return <Spinner size={16} />;
    if (it.status === 'done') return <span className="text-[#16a34a] text-sm" title={it.message}>✓ загружен</span>;
    if (it.status === 'error') return <span className="text-red-500 text-xs" title={it.message}>ошибка</span>;
    return <span className="text-gray-400 text-xs">в очереди</span>;
  };

  return (
    <div className="bg-[#F6F7F9] rounded-2xl border border-gray-100 p-5 space-y-4">
      {/* Значения по умолчанию для новых файлов */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <div className={label}>Услуга по умолчанию</div>
          <Select value={defSvc} onChange={setDefSvc} searchable options={serviceTypes.map((s) => ({ value: s, label: s }))} />
        </div>
        <div>
          <div className={label}>Компания по умолчанию</div>
          <Select value={defOrg} onChange={setDefOrg} placeholder="Для всех компаний" options={[{ value: '', label: 'Для всех компаний' }, ...orgs.map((o) => ({ value: o.key, label: o.name }))]} />
        </div>
        <div className="flex items-end gap-2">
          <label className="flex items-center gap-2 text-sm text-[#313131] cursor-pointer flex-1">
            <input type="checkbox" checked={defSkip} onChange={(e) => setDefSkip(e.target.checked)} />
            уже с шапкой
          </label>
          {items.length > 0 && (
            <button onClick={applyDefaultsToAll} className="px-3 py-2 text-xs rounded-xl border border-gray-200 text-[#313131] hover:bg-white whitespace-nowrap">
              Применить ко всем
            </button>
          )}
        </div>
      </div>

      {/* Зона drag-and-drop */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files); }}
        onClick={() => fileInputRef.current?.click()}
        className={`rounded-xl border-2 border-dashed px-4 py-8 text-center cursor-pointer transition-colors ${dragOver ? 'border-[#029cda] bg-[#EAF6FC]' : 'border-gray-300 bg-white hover:border-[#029cda]'}`}
      >
        <div className="text-sm text-[#313131] font-medium">Перетащите сюда файлы .docx</div>
        <div className="text-xs text-gray-400 mt-1">или нажмите, чтобы выбрать несколько файлов</div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".docx"
          multiple
          className="hidden"
          onChange={(e) => { if (e.target.files?.length) addFiles(e.target.files); e.target.value = ''; }}
        />
      </div>

      {/* Очередь файлов */}
      {items.length > 0 && (
        <div className="space-y-2">
          {items.map((it) => (
            <div key={it.uid} className="bg-white border border-gray-200 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-center">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <div className={label}>Название</div>
                  <input value={it.name} onChange={(e) => patch(it.uid, { name: e.target.value })} className={input} />
                  <div className="text-[11px] text-gray-400 mt-0.5 truncate" title={it.file.name}>{it.file.name}</div>
                </div>
                <div>
                  <div className={label}>Услуга *</div>
                  <Select value={it.serviceType} onChange={(v) => patch(it.uid, { serviceType: v })} searchable options={serviceTypes.map((s) => ({ value: s, label: s }))} />
                </div>
                <div>
                  <div className={label}>Компания</div>
                  <Select value={it.orgKey} onChange={(v) => patch(it.uid, { orgKey: v })} placeholder="Для всех компаний" options={[{ value: '', label: 'Для всех компаний' }, ...orgs.map((o) => ({ value: o.key, label: o.name }))]} />
                </div>
              </div>
              <div className="flex items-center gap-3 justify-between sm:justify-end">
                <label className="flex items-center gap-1.5 text-xs text-gray-500 cursor-pointer whitespace-nowrap">
                  <input type="checkbox" checked={it.skipAuto} onChange={(e) => patch(it.uid, { skipAuto: e.target.checked })} />
                  с шапкой
                </label>
                <div className="w-20 text-right">{statusView(it)}</div>
                <button onClick={() => remove(it.uid)} disabled={it.status === 'uploading'} title="Удалить" className="text-red-500 hover:text-red-600 text-sm disabled:opacity-40"><X className="w-4 h-4" /></button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2">
        <button onClick={uploadAll} disabled={busy || pendingCount === 0} className="px-4 py-2 text-sm rounded-xl bg-[#029cda] text-white hover:bg-[#0280b5] disabled:opacity-50 inline-flex items-center gap-2">
          {busy && <Spinner size={16} color="#fff" />}
          {busy ? 'Загрузка…' : pendingCount > 0 ? `Загрузить (${pendingCount})` : 'Загрузить'}
        </button>
        {items.some((it) => it.status === 'done') && (
          <button onClick={clearDone} disabled={busy} className="px-4 py-2 text-sm rounded-xl border border-gray-200 text-[#313131] hover:bg-white disabled:opacity-50">Убрать загруженные</button>
        )}
      </div>
    </div>
  );
}

/* ═══════════════ Вкладка «Цены» ═══════════════ */
const PRICE_TABS = [
  { key: 'direct', label: '₽ прямой' },
  { key: 'tender', label: '₽ торги' },
  { key: 'ais', label: 'АИС и пролонгация' },
] as const;
type PriceTab = (typeof PRICE_TABS)[number]['key'];
type ScalarField = 'pricePerHaDirect' | 'pricePerHaTender' | 'aisPrice' | 'renewalPerYear';

const isAisPurchase = (name: string) => name.trim() === 'ЕС';
const isRenewalService = (name: string) => /пролонгац/i.test(name);

/** Строка матрицы цен: либо позиция услуги (line), либо скалярная цена услуги. */
type PriceRow =
  | { kind: 'line'; svc: string; lineKey: string; label: string }
  | { kind: 'scalar'; svc: string; scalarField: ScalarField; label: string };

/** Сводная матрица цен: услуги/позиции (строки) × компании (столбцы) по виду цены. */
function PricesTab({
  orgs, tiers, services, onChanged, setStatus,
}: {
  orgs: Organization[];
  tiers: Tier[];
  services: ServiceType[];
  onChanged: () => void;
  setStatus: (s: string) => void;
}) {
  const [tab, setTab] = useState<PriceTab>('direct');
  const [busy, setBusy] = useState(false);

  // Цены задаются только для атомарных услуг. Комбинированные (ИЗН + ЕС и т.п.)
  // берут цены компонентов автоматически — собственной цены у них нет.
  const atomicServices = useMemo(() => services.filter((s) => !isCombinedService(s.name)), [services]);
  const combinedServices = useMemo(() => services.filter((s) => isCombinedService(s.name)).map((s) => s.name), [services]);
  const lineItemsOf = React.useCallback(
    (svc: string) => services.find((s) => s.name === svc)?.lineItems ?? [],
    [services],
  );

  // Локальное редактируемое состояние: orgKey → serviceType → Tier (со строковыми ценами).
  const buildMap = React.useCallback((): Record<string, Record<string, Tier>> => {
    const m: Record<string, Record<string, Tier>> = {};
    for (const o of orgs) {
      m[o.key] = {};
      for (const s of atomicServices) {
        const t = tiers.find((x) => x.orgKey === o.key && x.serviceType === s.name);
        m[o.key][s.name] = t
          ? { ...t, linePrices: { ...(t.linePrices || {}) } }
          : { orgKey: o.key, serviceType: s.name, pricePerHaDirect: 0, pricePerHaTender: 0, aisPrice: 0, renewalPerYear: 0, minHectares: 1, linePrices: {} };
      }
    }
    return m;
  }, [orgs, atomicServices, tiers]);

  const [map, setMap] = useState<Record<string, Record<string, Tier>>>(buildMap);

  const lineDir: 'direct' | 'tender' = tab === 'tender' ? 'tender' : 'direct';

  // Матрица строк под выбранную вкладку.
  const priceRows = useMemo<PriceRow[]>(() => {
    const rows: PriceRow[] = [];
    if (tab === 'ais') {
      // Только АИС «Единая среда» (покупка) и пролонгация.
      for (const s of atomicServices) {
        if (isAisPurchase(s.name)) rows.push({ kind: 'scalar', svc: s.name, scalarField: 'aisPrice', label: `${s.name} — АИС «Единая среда» (покупка)` });
      }
      for (const s of atomicServices) {
        if (isRenewalService(s.name)) rows.push({ kind: 'scalar', svc: s.name, scalarField: 'renewalPerYear', label: `${s.name} — пролонгация (за год)` });
      }
      return rows;
    }
    // Прямой/торги: только услуги-работы; АИС и пролонгацию не показываем.
    const scalarField: ScalarField = tab === 'tender' ? 'pricePerHaTender' : 'pricePerHaDirect';
    for (const s of atomicServices) {
      if (isAisPurchase(s.name) || isRenewalService(s.name)) continue;
      const items = lineItemsOf(s.name);
      if (items.length > 0) {
        for (const it of items) rows.push({ kind: 'line', svc: s.name, lineKey: it.key, label: `${s.name} — ${it.name}` });
      } else {
        rows.push({ kind: 'scalar', svc: s.name, scalarField, label: s.name });
      }
    }
    return rows;
  }, [atomicServices, lineItemsOf, tab]);

  const getVal = (orgKey: string, row: PriceRow): number => {
    const t = map[orgKey]?.[row.svc];
    if (!t) return 0;
    if (row.kind === 'line') return t.linePrices?.[row.lineKey]?.[lineDir] ?? 0;
    return (t[row.scalarField] as number) ?? 0;
  };

  const setVal = (orgKey: string, row: PriceRow, val: number) => {
    if (row.kind === 'line') {
      setMap((prev) => {
        const t = prev[orgKey][row.svc];
        const lp = { ...(t.linePrices || {}) };
        const cur = lp[row.lineKey] || { direct: 0, tender: 0 };
        // Фиксированная цена: только direct/tender, без верхней границы.
        lp[row.lineKey] = { ...cur, [lineDir]: val, directMax: 0, tenderMax: 0 };
        return { ...prev, [orgKey]: { ...prev[orgKey], [row.svc]: { ...t, linePrices: lp } } };
      });
      return;
    }
    setMap((prev) => ({ ...prev, [orgKey]: { ...prev[orgKey], [row.svc]: { ...prev[orgKey][row.svc], [row.scalarField]: val } } }));
  };

  const save = async () => {
    setBusy(true);
    let ok = 0;
    try {
      for (const o of orgs) {
        const orgTiers = atomicServices.map((s) => map[o.key][s.name]);
        const res = await fetch('/api/kp/organizations', {
          method: 'POST', credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ org: o, tiers: orgTiers }),
        });
        if (res.ok) ok += 1;
      }
      setStatus(`Цены сохранены (компаний: ${ok} из ${orgs.length})`);
      onChanged();
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const numCell = 'w-full px-2 py-1.5 rounded-xl border border-gray-200 text-sm text-right outline-none focus:border-[#029cda]';

  if (orgs.length === 0) {
    return <div className="text-sm text-gray-400 p-4">Сначала добавьте компании в разделе «Компании (от кого КП)».</div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#1b2a4a]">Цены по услугам</h3>
          <p className="text-xs text-gray-500">Услуги/позиции — строки, компании — столбцы. Выберите вид цены и заполните ячейки.</p>
        </div>
        <div className="flex gap-1 bg-[#F6F7F9] rounded-xl p-1">
          {PRICE_TABS.map((f) => (
            <button
              key={f.key}
              onClick={() => setTab(f.key)}
              className={`px-3 py-1.5 rounded-xl text-xs ${tab === f.key ? 'bg-white shadow-sm text-[#313131] font-medium' : 'text-gray-500'}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <ScrollX
        className="@container bg-white border border-gray-200 rounded-xl [--service-column-width:clamp(6rem,38cqw,22rem)]"
        innerClassName="[scroll-padding-left:var(--service-column-width)]"
        controlsBelow
      >
        <table
          className="w-full table-fixed border-separate border-spacing-0 text-sm"
          style={{ minWidth: `calc(var(--service-column-width) + ${orgs.length * 120}px)` }}
        >
          <colgroup>
            <col className="w-[var(--service-column-width)]" />
            <col span={orgs.length} />
          </colgroup>
          <thead>
            <tr className="text-left text-xs text-gray-500 [&>th]:border-b [&>th]:border-gray-100">
              <th className="px-3 py-2 sticky left-0 z-10 bg-white">Услуга / позиция</th>
              {orgs.map((o) => (
                <th key={o.key} className="px-3 py-2 text-right wrap-anywhere" title={o.name}>{o.shortName || o.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {priceRows.length === 0 && (
              <tr>
                <td colSpan={orgs.length + 1} className="px-3 py-4 text-xs text-gray-400 text-center">
                  {tab === 'ais' ? 'Нет услуг АИС/пролонгации (ЕС, «Пролонгация ЕС»).' : 'Нет услуг для этой вкладки.'}
                </td>
              </tr>
            )}
            {priceRows.map((row, i) => (
              <tr key={`${row.svc}#${row.kind === 'line' ? row.lineKey : 'scalar'}`} className={i % 2 ? 'bg-[#FAFBFC]' : 'bg-white'}>
                <th scope="row" className="sticky left-0 z-10 border-r border-gray-200 bg-inherit px-3 py-1.5 text-left font-normal text-[#313131] wrap-anywhere">{row.label}</th>
                {orgs.map((o) => (
                  <td key={o.key} className="px-2 py-1">
                    <input
                      className={numCell}
                      inputMode="decimal"
                      aria-label={`${row.label} — ${o.shortName || o.name}`}
                      onFocus={(e) => e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })}
                      value={getVal(o.key, row) || ''}
                      onChange={(e) => setVal(o.key, row, Number(e.target.value) || 0)}
                      placeholder="0"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollX>

      {combinedServices.length > 0 && (
        <div className="text-xs text-gray-500 bg-[#EAF6FC] border border-[#cbe8f5] rounded-xl px-3 py-2 space-y-1">
          <div className="font-medium text-[#0b5c7d]">Комбинированные услуги отдельной цены не имеют — строки и цены берутся из компонентов:</div>
          {combinedServices.map((s) => (
            <div key={s}>• <span className="text-[#313131]">{s}</span> = {serviceComponents(s).join(' + ')}</div>
          ))}
        </div>
      )}

      <div className="flex items-center gap-3">
        <button onClick={save} disabled={busy} className="px-4 py-2 text-sm rounded-xl bg-[#029cda] text-white hover:bg-[#0280b5] disabled:opacity-50 inline-flex items-center gap-2">
          {busy && <Spinner size={16} color="#fff" />}
          {busy ? 'Сохранение…' : 'Сохранить цены'}
        </button>
        <span className="text-xs text-gray-400">Цена по позиции — фиксированная (за единицу), по каждой компании.</span>
      </div>
    </div>
  );
}
