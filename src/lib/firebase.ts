import { initializeApp } from 'firebase/app';
import { getAuth, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { VALIDATION_LIMITS } from '../data/presets';
import {
  PaperStock,
  PreflightProfile,
  PreflightReportRecord,
  SavedJob,
} from '../types/prepress';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

function clampString(val: string, maxLen: number, fallback = 'Untitled'): string {
  const trimmed = (val || '').trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function clampNum(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function formatTs(ts: unknown): string | undefined {
  if (ts instanceof Timestamp) {
    return ts.toDate().toISOString();
  }
  return undefined;
}

export async function ensureUserWorkspace(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        displayName: clampString(user.displayName || 'Prepress Operator', VALIDATION_LIMITS.NAME_MAX_LEN),
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadUserStocks(uid: string): Promise<PaperStock[]> {
  const path = `users/${uid}/paperStocks`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: data.ownerId,
        name: data.name,
        pressType: data.pressType,
        sheetWidthMm: data.sheetWidthMm,
        sheetHeightMm: data.sheetHeightMm,
        gripperMm: data.gripperMm,
        marginMm: data.marginMm,
        gsm: data.gsm,
        caliperMm: data.caliperMm,
        costPerSheet: data.costPerSheet,
        currency: data.currency,
        grainDirection: data.grainDirection,
      } as PaperStock;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveUserStock(
  uid: string,
  stock: Omit<PaperStock, 'id' | 'ownerId' | 'isDefault'> & { id?: string },
): Promise<string> {
  const docId =
    stock.id && !stock.id.startsWith('stock-')
      ? stock.id.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, VALIDATION_LIMITS.ID_MAX_LEN)
      : `stk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `users/${uid}/paperStocks/${docId}`;
  try {
    const ref = doc(db, path);
    const existing = await getDoc(ref);
    const payload = {
      name: clampString(stock.name, VALIDATION_LIMITS.NAME_MAX_LEN),
      pressType: stock.pressType === 'digital' ? 'digital' : 'offset',
      sheetWidthMm: clampNum(stock.sheetWidthMm, VALIDATION_LIMITS.SHEET_MIN_MM, VALIDATION_LIMITS.SHEET_MAX_MM),
      sheetHeightMm: clampNum(stock.sheetHeightMm, VALIDATION_LIMITS.SHEET_MIN_MM, VALIDATION_LIMITS.SHEET_MAX_MM),
      gripperMm: clampNum(stock.gripperMm, 0, 50),
      marginMm: clampNum(stock.marginMm, 0, 50),
      gsm: clampNum(stock.gsm, VALIDATION_LIMITS.GSM_MIN, VALIDATION_LIMITS.GSM_MAX),
      caliperMm: clampNum(stock.caliperMm, 0.02, 5),
      costPerSheet: clampNum(stock.costPerSheet, 0, 1000),
      currency:
        stock.currency === 'USD' || stock.currency === 'EUR' || stock.currency === 'GBP'
          ? stock.currency
          : 'PHP',
      grainDirection: stock.grainDirection === 'short' ? 'short' : 'long',
      updatedAt: serverTimestamp(),
    };
    if (existing.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ...payload,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    }
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteUserStock(uid: string, stockId: string): Promise<void> {
  const path = `users/${uid}/paperStocks/${stockId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadUserProfiles(uid: string): Promise<PreflightProfile[]> {
  const path = `users/${uid}/preflightProfiles`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: data.ownerId,
        name: data.name,
        standard: data.standard,
        minImagePpi: data.minImagePpi,
        warnImagePpi: data.warnImagePpi,
        requiredBleedMm: data.requiredBleedMm,
        allowRgb: data.allowRgb,
        allowSpotColors: data.allowSpotColors,
        maxInkCoveragePct: data.maxInkCoveragePct,
        requireFontsEmbedded: data.requireFontsEmbedded,
        allowTransparency: data.allowTransparency,
      } as PreflightProfile;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveUserProfile(
  uid: string,
  profile: Omit<PreflightProfile, 'id' | 'ownerId' | 'isDefault'> & { id?: string },
): Promise<string> {
  const docId =
    profile.id && !profile.id.startsWith('default-')
      ? profile.id.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, VALIDATION_LIMITS.ID_MAX_LEN)
      : `prf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `users/${uid}/preflightProfiles/${docId}`;
  const minPpi = clampNum(profile.minImagePpi, VALIDATION_LIMITS.PPI_MIN, VALIDATION_LIMITS.PPI_MAX);
  const warnPpi = clampNum(profile.warnImagePpi, minPpi, VALIDATION_LIMITS.PPI_MAX);
  try {
    const ref = doc(db, path);
    const existing = await getDoc(ref);
    const payload = {
      name: clampString(profile.name, VALIDATION_LIMITS.NAME_MAX_LEN),
      standard: profile.standard,
      minImagePpi: minPpi,
      warnImagePpi: warnPpi,
      requiredBleedMm: clampNum(profile.requiredBleedMm, 0, VALIDATION_LIMITS.BLEED_MAX_MM),
      allowRgb: Boolean(profile.allowRgb),
      allowSpotColors: Boolean(profile.allowSpotColors),
      maxInkCoveragePct: clampNum(profile.maxInkCoveragePct, 100, 400),
      requireFontsEmbedded: Boolean(profile.requireFontsEmbedded),
      allowTransparency: Boolean(profile.allowTransparency),
      updatedAt: serverTimestamp(),
    };
    if (existing.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ...payload,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    }
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteUserProfile(uid: string, profileId: string): Promise<void> {
  const path = `users/${uid}/preflightProfiles/${profileId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadSavedJobs(uid: string): Promise<SavedJob[]> {
  const path = `users/${uid}/savedJobs`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(50),
    );
    const snap = await getDocs(q);
    const rows = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: data.ownerId,
        jobName: data.jobName,
        clientName: data.clientName,
        trimWidthMm: data.trimWidthMm,
        trimHeightMm: data.trimHeightMm,
        quantity: data.quantity,
        pageCount: data.pageCount,
        sides: data.sides,
        stockId: data.stockId,
        stockName: data.stockName,
        upsPerSheet: data.upsPerSheet,
        netSheets: data.netSheets,
        wasteSheets: data.wasteSheets,
        grossSheets: data.grossSheets,
        totalWeightKg: data.totalWeightKg,
        totalCost: data.totalCost,
        unitCost: data.unitCost,
        createdAt: formatTs(data.createdAt),
        updatedAt: formatTs(data.updatedAt),
      } as SavedJob;
    });
    return rows.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveProductionJob(
  uid: string,
  job: Omit<SavedJob, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string },
): Promise<string> {
  const docId = job.id
    ? job.id.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, VALIDATION_LIMITS.ID_MAX_LEN)
    : `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `users/${uid}/savedJobs/${docId}`;
  const netSheets = Math.max(1, Math.round(job.netSheets));
  const wasteSheets = Math.max(0, Math.round(job.wasteSheets));
  const grossSheets = Math.max(netSheets, Math.round(job.grossSheets));
  const safeStockId = (job.stockId || 'custom').replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, VALIDATION_LIMITS.ID_MAX_LEN) || 'custom';

  try {
    const ref = doc(db, path);
    const existing = await getDoc(ref);
    const payload = {
      jobName: clampString(job.jobName, VALIDATION_LIMITS.JOB_NAME_MAX_LEN, 'Print Production Quote'),
      clientName: (job.clientName || '').trim().slice(0, VALIDATION_LIMITS.JOB_NAME_MAX_LEN),
      trimWidthMm: clampNum(job.trimWidthMm, VALIDATION_LIMITS.TRIM_MIN_MM, VALIDATION_LIMITS.TRIM_MAX_MM),
      trimHeightMm: clampNum(job.trimHeightMm, VALIDATION_LIMITS.TRIM_MIN_MM, VALIDATION_LIMITS.TRIM_MAX_MM),
      quantity: clampNum(Math.round(job.quantity), 1, VALIDATION_LIMITS.MAX_QTY),
      pageCount: clampNum(Math.round(job.pageCount), 1, VALIDATION_LIMITS.MAX_PAGES),
      sides: job.sides === '4/0' ? '4/0' : '4/4',
      stockId: safeStockId,
      stockName: clampString(job.stockName, VALIDATION_LIMITS.NAME_MAX_LEN),
      upsPerSheet: clampNum(Math.round(job.upsPerSheet), 1, 500),
      netSheets,
      wasteSheets,
      grossSheets,
      totalWeightKg: Math.max(0, Number(job.totalWeightKg.toFixed(2))),
      totalCost: Math.max(0, Number(job.totalCost.toFixed(2))),
      unitCost: Math.max(0, Number(job.unitCost.toFixed(4))),
      updatedAt: serverTimestamp(),
    };
    if (existing.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ...payload,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    }
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSavedJob(uid: string, jobId: string): Promise<void> {
  const path = `users/${uid}/savedJobs/${jobId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadPreflightReports(uid: string): Promise<PreflightReportRecord[]> {
  const path = `users/${uid}/preflightReports`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(30),
    );
    const snap = await getDocs(q);
    const rows = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: data.ownerId,
        fileName: data.fileName,
        fileSizeBytes: data.fileSizeBytes,
        optimizedSizeBytes: data.optimizedSizeBytes,
        pageCount: data.pageCount,
        profileName: data.profileName,
        errorCount: data.errorCount,
        warningCount: data.warningCount,
        passCount: data.passCount,
        colorSpaces: data.colorSpaces,
        minDetectedPpi: data.minDetectedPpi,
        fontsEmbedded: data.fontsEmbedded,
        createdAt: formatTs(data.createdAt),
      } as PreflightReportRecord;
    });
    return rows.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function savePreflightReport(
  uid: string,
  report: Omit<PreflightReportRecord, 'id' | 'ownerId' | 'createdAt'>,
): Promise<string> {
  const docId = `rpt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `users/${uid}/preflightReports/${docId}`;
  const cleanColorSpaces = (report.colorSpaces.length > 0 ? report.colorSpaces : ['Unknown'])
    .slice(0, VALIDATION_LIMITS.MAX_COLOR_SPACES)
    .map((s) => String(s).slice(0, 40));

  try {
    await setDoc(doc(db, path), {
      ownerId: uid,
      fileName: clampString(report.fileName, VALIDATION_LIMITS.FILE_NAME_MAX_LEN, 'document.pdf'),
      fileSizeBytes: Math.max(0, Math.round(report.fileSizeBytes)),
      optimizedSizeBytes: Math.max(0, Math.round(report.optimizedSizeBytes)),
      pageCount: clampNum(Math.round(report.pageCount), 1, 5000),
      profileName: clampString(report.profileName, VALIDATION_LIMITS.NAME_MAX_LEN),
      errorCount: Math.max(0, Math.round(report.errorCount)),
      warningCount: Math.max(0, Math.round(report.warningCount)),
      passCount: Math.max(0, Math.round(report.passCount)),
      colorSpaces: cleanColorSpaces,
      minDetectedPpi: Math.max(0, Math.round(report.minDetectedPpi)),
      fontsEmbedded: Boolean(report.fontsEmbedded),
      createdAt: serverTimestamp(),
    });
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deletePreflightReport(uid: string, reportId: string): Promise<void> {
  const path = `users/${uid}/preflightReports/${reportId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
