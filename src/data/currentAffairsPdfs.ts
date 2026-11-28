/**
 * Static Current Affairs PDF Digest Catalog.
 * High-yield monthly & weekly Current Affairs PDF digests curated for
 * CDS, NDA, and AFCAT defence aspirants.
 *
 * To add a new PDF digest, simply append an entry here with a Google Drive share link or File ID.
 * Make sure Google Drive permissions are set to "Anyone with the link can view".
 */

export type PdfType = 'daily' | 'monthly' | 'weekly' | 'special';


export interface CurrentAffairsPdf {
  id: string;
  title: string;
  period: string;
  type: PdfType;
  driveUrlOrId: string;
  publishedAt: string;
  description: string;
  categoryTags: string[];
  isFeatured?: boolean;
  fileSizeBytes?: number;
}

export const CURRENT_AFFAIRS_PDFS: CurrentAffairsPdf[] = [
  {
    id: 'ca-2026-09-monthly',
    title: 'September 2026 Monthly Current Affairs Digest',
    period: 'September 2026',
    type: 'monthly',
    driveUrlOrId: 'https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/view?usp=sharing',
    publishedAt: '2026-09-22',
    description: 'Comprehensive monthly coverage of Defence Exercises, Joint Military Drills, Internal Security, S&T developments, and Awards for CDS 1 2027 & NDA 1 2027.',
    categoryTags: ['Defence', 'National', 'International', 'S&T', 'Awards'],
    isFeatured: true,
  },
  {
    id: 'ca-2026-09-w3',
    title: 'Weekly Defence & National Digest (15 Sep – 21 Sep 2026)',
    period: '15 Sep – 21 Sep 2026',
    type: 'weekly',
    driveUrlOrId: '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms',
    publishedAt: '2026-09-21',
    description: 'Weekly highlights covering Indian Armed Forces military exercises, DRDO missile tests, naval acquisitions, and key national news.',
    categoryTags: ['Defence', 'S&T'],
    isFeatured: false,
  },
  {
    id: 'ca-2026-09-w2',
    title: 'Weekly Digest — Defence & International (08 Sep – 14 Sep 2026)',
    period: '08 Sep – 14 Sep 2026',
    type: 'weekly',
    driveUrlOrId: '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms',
    publishedAt: '2026-09-14',
    description: 'Curated coverage of multilateral defence summits, G20 outcomes, bilateral joint training exercises, and strategic international security developments.',
    categoryTags: ['Defence', 'International'],
    isFeatured: false,
  },
  {
    id: 'ca-2026-08-monthly',
    title: 'August 2026 Defence Special Current Affairs',
    period: 'August 2026',
    type: 'monthly',
    driveUrlOrId: '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms',
    publishedAt: '2026-08-31',
    description: 'Complete August current affairs capsule focused on defence procurement, Gallantry awards, military appointments, and science & tech milestones.',
    categoryTags: ['Defence', 'Awards', 'Appointments', 'S&T'],
    isFeatured: false,
  },
  {
    id: 'ca-2026-special-defence',
    title: 'Annual Defence Exercises & Military Hardware Handbook 2026',
    period: '2026 Special Edition',
    type: 'special',
    driveUrlOrId: '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms',
    publishedAt: '2026-08-15',
    description: 'Quick-revision PDF handbook listing all Army, Navy, Air Force joint exercises, missile systems, warship commissions, and defence deals.',
    categoryTags: ['Defence Special', 'Handbooks'],
    isFeatured: false,
  },
];

export function getLatestPdfDigest(): CurrentAffairsPdf {
  const featured = CURRENT_AFFAIRS_PDFS.find(pdf => pdf.isFeatured);
  return featured ?? CURRENT_AFFAIRS_PDFS[0];
}
