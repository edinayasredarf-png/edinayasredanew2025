'use client';

import { useRef, useState, type KeyboardEvent } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight, Check, MapPin } from 'lucide-react';
import Layout from '@/components/Layout';
import Breadcrumbs from '@/components/Breadcrumbs';
import FAQ from '@/components/FAQ';
import { useModal } from '@/components/ModalProvider';
import { contractorPlans, customerScenarios, pricingFaq } from '@/components/pricing/pricingData';
import styles from './pricing.module.css';

type Audience = 'customers' | 'contractors';
const rubles = new Intl.NumberFormat('ru-RU');

export default function PricingPage() {
  const { openKP, openConsult } = useModal();
  const [audience, setAudience] = useState<Audience>('customers');
  const [scenarioIndex, setScenarioIndex] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const scenario = customerScenarios[scenarioIndex];

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') next = 1 - index;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = 1;
    else return;
    event.preventDefault();
    setAudience(next === 0 ? 'customers' : 'contractors');
    tabRefs.current[next]?.focus();
  }

  return (
    <Layout hideBreadcrumbs>
      <div className={styles.page}>
        <div className={styles.shell}>
          <section className={styles.hero}>
            <Breadcrumbs variant="hero" />
            <div className={styles.heroGrid}>
              <div>
                <h1>Тарифы<br />«Единой среды»</h1>
                <p className={styles.heroText}>Для тех, кто управляет территорией.<br className={styles.desktopBreak} /> И тех, кто выполняет на ней работы.</p>
                <p className={styles.muted}>Выберите свой формат: платформа для заказчика или годовой доступ для команды подрядчика.</p>
                <button type="button" className={styles.primary} onClick={openConsult}>Помочь с выбором <ArrowUpRight size={18} aria-hidden="true" /></button>
              </div>
              <div className={styles.heroVisual}>
                <Image src="/img/price.png" alt="Платформа и услуги «Единой среды»" width={500} height={400} priority sizes="(max-width: 767px) 260px, 360px" />
              </div>
            </div>
          </section>

          <section className={styles.pricingSection} aria-labelledby="pricing-heading">
            <div className={styles.sectionIntro}>
              <div><p className={styles.eyebrow}>Два формата работы</p><h2 id="pricing-heading">Кому нужна платформа?</h2></div>
              <p className={styles.muted}>У заказчика и исполнителя разные задачи.<br />Подберём условия для вашей стороны проекта.</p>
            </div>

            <div className={styles.audienceTabs} role="tablist" aria-label="Формат использования платформы">
              {([
                ['customers', 'Для заказчиков', 'Поселения, города и организации'],
                ['contractors', 'Для подрядчиков', 'Исполнители и региональные партнёры'],
              ] as const).map(([id, title, subtitle], index) => (
                <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={audience === id} aria-controls={`panel-${id}`} tabIndex={audience === id ? 0 : -1} ref={element => { tabRefs.current[index] = element; }} onKeyDown={event => onTabKeyDown(event, index)} onClick={() => setAudience(id)} className={`${styles.audienceTab} ${audience === id ? styles.audienceActive : ''}`}>
                  <span>{title}</span><small>{subtitle}</small>
                </button>
              ))}
            </div>

            <div id="panel-customers" role="tabpanel" aria-labelledby="tab-customers" tabIndex={0} hidden={audience !== 'customers'} className={styles.panel}>
              <div className={styles.panelHeader}>
                <div><h3>Годовые тарифы для заказчиков</h3><p className={styles.muted}>Выберите тип территории. Внедрение и необходимые работы согласуем отдельно.</p></div>
                <span className={styles.priceBasis}>Цены за год · ₽</span>
              </div>
              <div className={styles.customerLayout}>
                <div className={styles.scenarios} role="group" aria-label="Тип заказчика">
                  {customerScenarios.map((item, index) => (
                    <button type="button" key={item.id} aria-pressed={scenarioIndex === index} onClick={() => setScenarioIndex(index)} className={scenarioIndex === index ? styles.scenarioActive : ''}>
                      <span>{item.title}</span><ArrowUpRight size={20} aria-hidden="true" />
                    </button>
                  ))}
                </div>
                <div className={styles.customerDetail} aria-live="polite" aria-atomic="true">
                  <p className={styles.eyebrow}>{scenario.audience}</p>
                  <h4>{scenario.heading}</h4>
                  <p className={styles.muted}>{scenario.description}</p>
                  {scenario.accessNotes.length > 0 && <ul className={styles.customerAccess}>{scenario.accessNotes.map(note => <li key={note}><Check size={18} aria-hidden="true" />{note}</li>)}</ul>}
                  <p className={styles.listLabel}>Для подключения уточним</p>
                  <ul className={styles.needs}>{scenario.needs.map(need => <li key={need}><Check size={17} aria-hidden="true" />{need}</li>)}</ul>
                  <div className={styles.customerBottom}><div><strong>{scenario.annualPrice === null ? 'По запросу' : `${rubles.format(scenario.annualPrice)} ₽ / год`}</strong><span>{scenario.annualPrice === null ? 'Индивидуальный расчёт для организации' : 'Годовой доступ к платформе'}</span></div><button type="button" className={styles.primary} onClick={openKP}>{scenario.annualPrice === null ? 'Рассчитать для организации' : 'Получить КП'} <ArrowUpRight size={18} aria-hidden="true" /></button></div>
                </div>
              </div>
              <p className={styles.note}>В предложении отдельно укажем годовой доступ к платформе, внедрение, перенос данных и необходимые услуги. В тарифе для поселений и районов нет ограничений по количеству ролей и площади. Состав поддержки и порядок оплаты фиксируем в КП и договоре.</p>
            </div>

            <div id="panel-contractors" role="tabpanel" aria-labelledby="tab-contractors" tabIndex={0} hidden={audience !== 'contractors'} className={styles.panel}>
              <div className={styles.panelHeader}>
                <div><h3>Доступ для команды подрядчика</h3><p className={styles.muted}>Выбирайте по территории работ, размеру команды и объёму данных.</p></div>
                <span className={styles.priceBasis}>Все цены за год · ₽</span>
              </div>
              <div className={styles.planGrid}>
                {contractorPlans.map(plan => (
                  <article className={`${styles.plan} ${plan.id === 'partner' ? styles.partnerPlan : ''}`} key={plan.id}>
                    <p className={styles.packageName}>{plan.packageName}</p>
                    <h4>{plan.title}</h4>
                    <p className={styles.planDescription}>{plan.description}</p>
                    <div className={styles.price}><span>от</span> <strong>{rubles.format(plan.annualPrice)}</strong><span> ₽ / год</span></div>
                    <button type="button" onClick={openKP} className={styles.planButton}>Получить предложение <ArrowUpRight size={17} aria-hidden="true" /></button>
                    <p className={styles.territory}><MapPin size={17} aria-hidden="true" /><span>{plan.territory}</span></p>
                    <ul className={styles.planLimits}><li>{plan.team}</li><li>{plan.objects}</li><li>{plan.documents}</li></ul>
                    <div className={styles.features}><p>Возможности тарифа</p><ul>{plan.features.map(feature => <li key={feature}><Check size={15} aria-hidden="true" /><span>{feature}</span></li>)}</ul></div>
                  </article>
                ))}
              </div>
              <p className={styles.note}>Указана начальная стоимость годового доступа для подрядчиков. Территория, состав доступа, применимые налоги и порядок оплаты фиксируются в КП и договоре. Полевые работы и первичное наполнение рассчитываются отдельно.</p>
              <div className={styles.roleStrip}>
                <div><p className={styles.eyebrow}>Роли в команде</p><h4>Кто вносит данные,<br />а кто их проверяет</h4></div>
                <div><h5>Полевой сотрудник <span>«Юнит» в системе</span></h5><p>Вносит данные, работает в мобильном приложении и отправляет сведения на проверку. Ищет и фильтрует объекты, просматривает историю изменений.</p></div>
                <div><h5>Аудитор</h5><p>Проверяет данные по назначенным территориям, формирует отчёты и документы, работает со статистикой. Ищет и фильтрует объекты, просматривает историю изменений.</p></div>
              </div>
            </div>
          </section>

          <section className={styles.scopeSection} aria-labelledby="scope-heading">
            <div className={styles.sectionIntro}><div><p className={styles.eyebrow}>Из чего складывается предложение</p><h2 id="scope-heading">Платформа и работы<br />с понятным составом</h2></div><p className={styles.muted}>Поможем определить, что нужно вашей команде сейчас и что стоит включить в расчёт.</p></div>
            <div className={styles.scopeGrid}>
              {[
                ['01', 'Доступ к платформе', 'Территории, модули, пользователи, объём данных и срок использования. Для подрядчиков ориентир — годовые тарифы выше.'],
                ['02', 'Внедрение и данные', 'Перенос существующих реестров, первичное наполнение, настройка процессов, обучение и поддержка — в согласованном объёме.'],
                ['03', 'Работы на территории', 'Если нужны обследование, инвентаризация или документация, включим их в отдельный расчёт с объёмом и сроками.'],
              ].map(([number, title, description]) => <div key={number}><span className={styles.scopeNumber}>{number}</span><h3>{title}</h3><p className={styles.muted}>{description}</p></div>)}
            </div>
            <div className={styles.serviceLinks}><span>Подробнее о работах</span><Link href="/services/izn">Зелёные насаждения <ArrowUpRight size={15} aria-hidden="true" /></Link><Link href="/services/imz">Места захоронений <ArrowUpRight size={15} aria-hidden="true" /></Link><Link href="/services/les">Лесоустройство <ArrowUpRight size={15} aria-hidden="true" /></Link><Link href="/services/dendrologicheskaya-ekspertiza">Дендрологическая экспертиза <ArrowUpRight size={15} aria-hidden="true" /></Link></div>
          </section>

          <section className={styles.cta}>
            <div><p className={styles.eyebrow}>Начнём с вашей задачи</p><h2>Подберём условия<br />для вашей территории</h2><p>Расскажите, кто будет работать с платформой, какие реестры нужны и есть ли готовые данные. Подготовим предложение с понятным составом и стоимостью.</p></div>
            <div className={styles.ctaActions}><button type="button" className={styles.primary} onClick={openKP}>Получить индивидуальное КП <ArrowUpRight size={18} aria-hidden="true" /></button><button type="button" className={styles.textButton} onClick={openConsult}>Обсудить с командой</button></div>
          </section>
        </div>
        <FAQ items={pricingFaq} title="Вопросы о тарифах" showContactCard contactCardText="Уточним задачу и поможем подобрать формат доступа." onContactClick={openConsult} />
      </div>
    </Layout>
  );
}
