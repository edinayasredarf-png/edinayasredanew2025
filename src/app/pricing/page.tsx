import { Metadata } from 'next';
import PricingPageClient from './PricingPageClient';

export const metadata: Metadata = {
  title: { absolute: 'Тарифы для заказчиков и подрядчиков — Единая среда' },
  description: 'Годовые тарифы «Единой среды»: поселения и районы — 250 000 ₽, города и регионы — 400 000 ₽. Доступ для подрядчиков от 120 000 ₽ в год.',
  alternates: { canonical: '/pricing' },
  openGraph: {
    title: 'Тарифы — Единая среда',
    description: 'Для поселений и районов — 250 000 ₽ в год без ограничения ролей и площади. Для городов и регионов — 400 000 ₽ в год. Отдельные тарифы для подрядчиков.',
    url: 'https://xn--80aakbcct4b2aj7m.xn--p1ai/pricing',
  },
};

export default function PricingPage() {
  return <PricingPageClient />;
}
