/**
 * Shared "benefits & career" content for the about-the-exam section.
 *
 * Pay-matrix levels and Military Service Pay (MSP) come from the 7th Central
 * Pay Commission and stay fixed until a new Pay Commission is implemented.
 * Allowance amounts are deliberately left categorical because they revise
 * periodically (DA, allowance reviews, posting type) — listing fixed numbers
 * here would go stale fast.
 */

export interface PayRow {
  rank: string;
  level: string;
  notes?: string;
}

export const PAY_ON_COMMISSION: PayRow[] = [
  {
    rank: 'Lieutenant (Army) / Sub-Lieutenant (Navy) / Flying Officer (Air Force)',
    level: 'Pay Matrix Level 10 — basic pay ₹56,100/month',
    notes: 'Entry rank on commissioning from IMA, INA, AFA or OTA.',
  },
  {
    rank: 'Captain / Lieutenant / Flight Lieutenant',
    level: 'Pay Matrix Level 10B',
    notes: 'Time-bound promotion after a few years of service.',
  },
  {
    rank: 'Major / Lieutenant Commander / Squadron Leader',
    level: 'Pay Matrix Level 11',
  },
  {
    rank: 'Lieutenant Colonel / Commander / Wing Commander',
    level: 'Pay Matrix Level 12A',
  },
  {
    rank: 'Colonel / Captain (Navy) / Group Captain',
    level: 'Pay Matrix Level 13',
    notes: 'Selection-based promotion beyond this rank.',
  },
];

export const ALLOWANCE_CATEGORIES: string[] = [
  'Military Service Pay (MSP) — fixed by 7th CPC at ₹15,500 per month for officers, paid on top of basic pay',
  'Dearness Allowance (DA) — revised twice a year by the government to track inflation',
  'House Rent Allowance (HRA) — depends on city of posting and current rules',
  'Transport Allowance — varies by city and rank',
  'Field Area / Modified Field Area / High Altitude / Siachen Allowance — for postings in operational or hardship areas',
  'Flying Allowance — for officers in the Flying Branch (AFCAT route) and equivalent flying duties',
  'Kit Maintenance Allowance and Uniform Allowance — for upkeep of officer uniform and gear',
  'Ration money / free rations as per rules',
];

export const CAREER_GROWTH = [
  'Time-bound promotions up to the rank of Colonel / Captain (Navy) / Group Captain.',
  'Selection-based promotion to Brigadier and higher ranks (Major General, Lt General, and equivalents in Navy and Air Force).',
  'Opportunities for specialised courses (e.g. staff college, technical courses, foreign assignments) that influence career trajectory.',
  'Lateral options like deputation to central government posts and post-retirement second-career pathways.',
];

export const POST_SERVICE = [
  'Pension under the applicable defence pension scheme — broad framework set by the Pay Commission and government rules.',
  'Ex-Servicemen status, with associated welfare schemes and reservations in some government roles.',
  'Continued access to several defence welfare benefits for the officer and dependants, as per current rules.',
];

export const BENEFITS_CAVEAT =
  'Pay matrix levels and the Military Service Pay (MSP) figure are 7th Central Pay Commission values and remain fixed until a new Pay Commission is implemented. Allowance amounts, DA percentages and pension calculations revise periodically — always verify current numbers against the latest government and service notifications before making decisions based on them.';
