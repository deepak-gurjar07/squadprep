/**
 * Local-first availability controls.
 * All practice modes, analytics, and question permalinks run locally via IndexedDB.
 */
export const DASHBOARD_TEMPORARILY_DISABLED = false;

/** Local IndexedDB pool supports unlimited random mock generation offline. */
export const RANDOM_FULL_MOCK_TEMPORARILY_DISABLED = false;

/** Question detail pages are backed by local IndexedDB packs. */
export const PUBLIC_QUESTION_PERMALINKS_TEMPORARILY_DISABLED = false;

/** Optional monthly community support target for domain and open-source maintenance. */
export const COMMUNITY_SUPPORT_GOAL_INR = 2787.47;

/**
 * Manually verified community contributions (kept static so rendering never requires a backend).
 */
export const COMMUNITY_SUPPORT_CONTRIBUTIONS = [
  { id: 'contribution-001', supporterId: 'supporter-001', displayName: 'Pritesh S.', amountInr: 30 },
  { id: 'contribution-002', supporterId: 'supporter-002', displayName: 'Reena', amountInr: 51 },
  { id: 'contribution-003', supporterId: 'supporter-003', displayName: 'Sulaksh P.', amountInr: 99 },
  { id: 'contribution-004', supporterId: 'supporter-004', displayName: 'Ayush S.', amountInr: 50 },
  { id: 'contribution-005', supporterId: 'supporter-005', displayName: 'Ruchit D.', amountInr: 49 },
  { id: 'contribution-006', supporterId: 'supporter-006', displayName: 'Prince K. C.', amountInr: 60 },
  { id: 'contribution-007', supporterId: 'supporter-007', displayName: 'Hamir R.', amountInr: 74 },
  { id: 'contribution-008', supporterId: 'supporter-008', displayName: 'Aditya T.', amountInr: 200 },
  { id: 'contribution-009', supporterId: 'supporter-009', displayName: 'Anonymous', amountInr: 49 },
  { id: 'contribution-010', supporterId: 'supporter-010', displayName: 'Maulik S.', amountInr: 200 },
  { id: 'contribution-011', supporterId: 'supporter-011', displayName: 'Yogesh K.', amountInr: 30 },
  { id: 'contribution-012', supporterId: 'supporter-012', displayName: 'Abhinav M.', amountInr: 100 },
  { id: 'contribution-013', supporterId: 'supporter-013', displayName: 'Abhi', amountInr: 50 },
  { id: 'contribution-014', supporterId: 'supporter-014', displayName: 'Akash M.', amountInr: 49 },
  { id: 'contribution-015', supporterId: 'supporter-015', displayName: 'Sheetal V.', amountInr: 101 },
  { id: 'contribution-016', supporterId: 'supporter-002', displayName: 'Reena', amountInr: 51 },
  { id: 'contribution-017', supporterId: 'supporter-016', displayName: 'Ayush S.', amountInr: 299 },
] as const;

export const COMMUNITY_SUPPORT_RECEIVED_INR = COMMUNITY_SUPPORT_CONTRIBUTIONS.reduce(
  (total, contribution) => total + contribution.amountInr,
  0,
);
