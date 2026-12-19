// Online booking price list. Matches the prices on atxcleaningco.com.
// Change a number here and both the website's booking form and the admin app follow.

export type SizeKey = 'studio' | '2br' | '3br' | '4br' | '5br';
export type ServiceKey = 'standard' | 'deep' | 'move' | 'airbnb';
export type Frequency = 'once' | 'monthly' | 'biweekly' | 'weekly';

export const SIZES: { key: SizeKey; label: string; hint: string; bedrooms: number; bathrooms: number; sqft: number }[] = [
  { key: 'studio', label: 'Studio · 1BR', hint: 'Up to ~750 sq ft', bedrooms: 1, bathrooms: 1, sqft: 750 },
  { key: '2br', label: '2BR · 2BA', hint: 'Up to ~1,200 sq ft', bedrooms: 2, bathrooms: 2, sqft: 1200 },
  { key: '3br', label: '3BR · 2BA', hint: 'Up to ~1,800 sq ft', bedrooms: 3, bathrooms: 2, sqft: 1800 },
  { key: '4br', label: '4BR · 3BA', hint: 'Up to ~2,400 sq ft', bedrooms: 4, bathrooms: 3, sqft: 2400 },
  { key: '5br', label: '5BR+', hint: '2,400+ sq ft', bedrooms: 5, bathrooms: 3, sqft: 3000 },
];

/** price = starting price, minutes = how long the crew blocks for it. */
export const SERVICES: {
  key: ServiceKey; label: string; cleanType: string; recurring: boolean;
  table: Record<SizeKey, { price: number; minutes: number }>;
}[] = [
  {
    key: 'standard', label: 'Standard', cleanType: 'Basic', recurring: true,
    table: {
      studio: { price: 140, minutes: 120 }, '2br': { price: 190, minutes: 150 }, '3br': { price: 225, minutes: 180 },
      '4br': { price: 275, minutes: 210 }, '5br': { price: 325, minutes: 270 },
    },
  },
  {
    key: 'deep', label: 'Deep clean', cleanType: 'Deep', recurring: false,
    table: {
      studio: { price: 205, minutes: 180 }, '2br': { price: 270, minutes: 225 }, '3br': { price: 310, minutes: 270 },
      '4br': { price: 365, minutes: 315 }, '5br': { price: 420, minutes: 390 },
    },
  },
  {
    key: 'move', label: 'Move in / out', cleanType: 'Move-Out', recurring: false,
    table: {
      studio: { price: 295, minutes: 210 }, '2br': { price: 360, minutes: 270 }, '3br': { price: 405, minutes: 330 },
      '4br': { price: 465, minutes: 390 }, '5br': { price: 525, minutes: 450 },
    },
  },
  {
    key: 'airbnb', label: 'Airbnb / STR turnover', cleanType: 'Airbnb', recurring: true,
    table: {
      studio: { price: 115, minutes: 90 }, '2br': { price: 160, minutes: 120 }, '3br': { price: 195, minutes: 150 },
      '4br': { price: 235, minutes: 180 }, '5br': { price: 235, minutes: 180 },
    },
  },
];

export const ADDONS: { key: string; label: string; price: number; minutes: number; perLoad?: boolean }[] = [
  { key: 'nontoxic', label: 'Non-toxic supplies', price: 25, minutes: 0 },
  { key: 'oven', label: 'Interior oven', price: 35, minutes: 30 },
  { key: 'laundry', label: 'Laundry (wash + fold)', price: 25, minutes: 30, perLoad: true },
  { key: 'cabinets', label: 'Interior cabinets', price: 40, minutes: 45 },
  { key: 'moveout', label: 'Move-out checklist', price: 45, minutes: 45 },
  { key: 'pethair', label: 'Pet hair deep clean', price: 45, minutes: 30 },
  { key: 'windows', label: 'Interior windows', price: 30, minutes: 30 },
  { key: 'fridge', label: 'Interior fridge', price: 35, minutes: 30 },
  { key: 'party', label: 'Post-party cleanup', price: 60, minutes: 60 },
  { key: 'organize', label: 'Organizing / declutter', price: 40, minutes: 45 },
];

export const FREQUENCIES: { key: Frequency; label: string; discount: number }[] = [
  { key: 'once', label: 'One time', discount: 0 },
  { key: 'monthly', label: 'Monthly', discount: 0 },
  { key: 'biweekly', label: 'Every 2 weeks (10% off)', discount: 0.1 },
  { key: 'weekly', label: 'Weekly (15% off)', discount: 0.15 },
];

export type Quote = {
  ok: true; price: number; minutes: number; startingAt: boolean; cleanType: string;
  serviceLabel: string; sizeLabel: string; frequency: Frequency; lines: { label: string; amount: number }[];
  addonsText: string; bedrooms: number; bathrooms: number; sqft: number;
};

/** basePrice: an existing client's usual price for this clean (no recurring discount on top of it). */
export function quote(input: { service: string; size: string; addons?: Record<string, number> | string[]; frequency?: string; basePrice?: number | null }):
  Quote | { ok: false; error: string } {
  const svc = SERVICES.find((s) => s.key === input.service);
  const size = SIZES.find((s) => s.key === input.size);
  if (!svc || !size) return { ok: false, error: 'Pick a service and a home size.' };
  const usual = input.basePrice != null && input.basePrice > 0 ? Math.round(input.basePrice) : null;
  const freq = usual ? FREQUENCIES[0] : FREQUENCIES.find((f) => f.key === input.frequency && (svc.recurring || f.key === 'once')) ?? FREQUENCIES[0];
  const base = usual ? { ...svc.table[size.key], price: usual } : svc.table[size.key];
  const lines: { label: string; amount: number }[] = [{ label: usual ? `${svc.label}, your usual price` : `${svc.label}, ${size.label}`, amount: base.price }];
  let minutes = base.minutes;

  // addons can come as ['oven','fridge'] or { laundry: 2, oven: 1 }
  const picked: Record<string, number> = Array.isArray(input.addons)
    ? Object.fromEntries(input.addons.map((k) => [k, 1]))
    : input.addons || {};
  const names: string[] = [];
  for (const a of ADDONS) {
    const qty = Math.max(0, Math.min(a.perLoad ? 6 : 1, Math.floor(Number(picked[a.key]) || 0)));
    if (!qty) continue;
    lines.push({ label: a.perLoad && qty > 1 ? `${a.label} × ${qty}` : a.label, amount: a.price * qty });
    minutes += a.minutes * qty;
    names.push(a.perLoad && qty > 1 ? `${a.label} ×${qty}` : a.label);
  }
  if (freq.discount) lines.push({ label: `${freq.label.split(' (')[0]} discount`, amount: -Math.round(base.price * freq.discount) });
  const price = lines.reduce((s, l) => s + l.amount, 0);
  return {
    ok: true, price, minutes, startingAt: !usual && size.key === '5br', cleanType: svc.cleanType,
    serviceLabel: svc.label, sizeLabel: size.label, frequency: freq.key, lines,
    addonsText: names.join(', '), bedrooms: size.bedrooms, bathrooms: size.bathrooms, sqft: size.sqft,
  };
}

/** What the website's booking form needs to draw itself. */
export function publicConfig() {
  return {
    sizes: SIZES.map(({ key, label, hint }) => ({ key, label, hint })),
    services: SERVICES.map((s) => ({
      key: s.key, label: s.label, recurring: s.recurring,
      prices: Object.fromEntries(Object.entries(s.table).map(([k, v]) => [k, v.price])),
    })),
    addons: ADDONS.map(({ key, label, price, perLoad }) => ({ key, label, price, perLoad: !!perLoad })),
    frequencies: FREQUENCIES,
  };
}
