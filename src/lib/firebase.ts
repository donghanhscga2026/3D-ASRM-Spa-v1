import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// Explicitly target the provisioned named Firestore database
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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
  path: string | null
): never {
  const rawCode =
    error && typeof error === 'object' && typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code
      : '';
  const safeCode = rawCode ? rawCode.replace(/[^a-zA-Z0-9/_-]/g, '').slice(0, 32) : `FS_${operationType.toUpperCase()}`;

  // Only log technical metadata internally without email/provider PII
  console.warn('[Firestore]', safeCode, operationType, path ? path.split('/')[0] : 'unknown');

  if (rawCode === 'permission-denied') {
    throw new Error(`Bạn chưa có quyền thực hiện thao tác này lúc này. (Mã hỗ trợ: ${safeCode})`);
  }
  if (rawCode === 'unavailable' || rawCode === 'deadline-exceeded') {
    throw new Error(`Kết nối dữ liệu đang tạm chậm. Bạn vui lòng thử lại sau ít giây nhé! (Mã hỗ trợ: ${safeCode})`);
  }
  // Preserve intentional Vietnamese validation errors thrown inside transactions
  if (
    error instanceof Error &&
    error.message &&
    !error.message.includes('{') &&
    !error.message.includes('@') &&
    /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i.test(
      error.message
    ) &&
    error.message.length <= 160
  ) {
    throw new Error(error.message);
  }
  throw new Error(`Chưa thể lưu hoặc tải dữ liệu lúc này. Bạn thử lại nhé! (Mã hỗ trợ: ${safeCode})`);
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
