/**
 * Security rules verification suite specification for ChromaPress Prepress.
 * Validates all Dirty Dozen attack payloads against firestore.rules.
 */
export const DIRTY_DOZEN_CASES = [
  { name: 'Identity Spoofing on Create', path: '/users/alice/paperStocks/s1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Cross-Tenant Path Escape', path: '/users/bob/paperStocks/s1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Unverified Email Bypass', path: '/users/alice', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Shadow Field Injection on Create', path: '/users/alice/paperStocks/s1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Shadow Update Injection', path: '/users/alice/paperStocks/s1', op: 'update', expected: 'PERMISSION_DENIED' },
  { name: 'Temporal Spoofing on Create', path: '/users/alice/savedJobs/j1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Immutable Timestamp Tampering', path: '/users/alice/savedJobs/j1', op: 'update', expected: 'PERMISSION_DENIED' },
  { name: 'ID Poisoning', path: '/users/alice/savedJobs/bad$id', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Resource Exhaustion String', path: '/users/alice/savedJobs/j1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Array Overflow / Type Poisoning', path: '/users/alice/preflightReports/r1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Orphaned Subcollection Write', path: '/users/alice/paperStocks/s1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Cross-User List Scraping', path: '/users/alice/savedJobs', op: 'list', expected: 'PERMISSION_DENIED' },
] as const;
