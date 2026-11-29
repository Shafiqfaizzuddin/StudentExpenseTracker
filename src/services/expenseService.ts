import {
  collection,
  deleteField,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  buildFirestoreErrorInfo,
  handleFirestoreError,
  OperationType,
} from '../lib/firestoreErrors';
import type {
  ExpenseCategory,
  ExpenseRecord,
  LineItem,
  NormalizedExpensePayload,
  PaymentMethod,
} from '../types/expense';

function toMillis(value: unknown): number {
  if (value instanceof Timestamp) {
    return value.toMillis();
  }
  if (
    value &&
    typeof value === 'object' &&
    'toMillis' in value &&
    typeof (value as { toMillis: unknown }).toMillis === 'function'
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

function mapDocToExpense(id: string, data: Record<string, unknown>): ExpenseRecord {
  const lineItemsRaw = Array.isArray(data.lineItems) ? data.lineItems : [];
  const lineItems: LineItem[] = lineItemsRaw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      description: typeof item.description === 'string' ? item.description : '',
      quantity: typeof item.quantity === 'number' ? item.quantity : 1,
      unitPriceSen: typeof item.unitPriceSen === 'number' ? item.unitPriceSen : 0,
    }));

  const totalPaidSen = typeof data.totalPaidSen === 'number' ? data.totalPaidSen : 0;
  const personalAmountSen =
    typeof data.personalAmountSen === 'number' ? data.personalAmountSen : totalPaidSen;

  return {
    id,
    uid: typeof data.uid === 'string' ? data.uid : '',
    merchant: typeof data.merchant === 'string' ? data.merchant : '',
    description: typeof data.description === 'string' ? data.description : '',
    transactionDate: typeof data.transactionDate === 'string' ? data.transactionDate : '',
    category: (typeof data.category === 'string' ? data.category : 'Other') as ExpenseCategory,
    paymentMethod: (
      typeof data.paymentMethod === 'string' ? data.paymentMethod : 'Unknown'
    ) as PaymentMethod,
    totalPaidSen,
    personalAmountSen,
    isSplit: Boolean(data.isSplit),
    splitCount: typeof data.splitCount === 'number' ? data.splitCount : undefined,
    lineItems,
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

export function subscribeToUserExpenses(
  uid: string,
  onData: (expenses: ExpenseRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/expenses`;
  const expensesRef = collection(db, 'users', uid, 'expenses');
  const q = query(expensesRef, where('uid', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const records: ExpenseRecord[] = [];
      snapshot.forEach((docSnap) => {
        records.push(mapDocToExpense(docSnap.id, docSnap.data()));
      });
      onData(records);
    },
    (error) => {
      const errInfo = buildFirestoreErrorInfo(error, OperationType.LIST, path);
      console.error('Firestore Error: ', JSON.stringify(errInfo));
      onError(new Error(JSON.stringify(errInfo)));
    }
  );
}

export async function createExpense(
  uid: string,
  payload: NormalizedExpensePayload
): Promise<string> {
  const expensesRef = collection(db, 'users', uid, 'expenses');
  const newDocRef = doc(expensesRef);
  const path = `users/${uid}/expenses/${newDocRef.id}`;

  try {
    await setDoc(newDocRef, {
      uid,
      merchant: payload.merchant,
      description: payload.description,
      transactionDate: payload.transactionDate,
      category: payload.category,
      paymentMethod: payload.paymentMethod,
      totalPaidSen: payload.totalPaidSen,
      personalAmountSen: payload.personalAmountSen,
      isSplit: payload.isSplit,
      ...(payload.isSplit ? { splitCount: payload.splitCount } : {}),
      lineItems: payload.lineItems,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newDocRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateExpense(
  uid: string,
  expenseId: string,
  payload: NormalizedExpensePayload
): Promise<void> {
  const docRef = doc(db, 'users', uid, 'expenses', expenseId);
  const path = `users/${uid}/expenses/${expenseId}`;

  try {
    await updateDoc(docRef, {
      merchant: payload.merchant,
      description: payload.description,
      transactionDate: payload.transactionDate,
      category: payload.category,
      paymentMethod: payload.paymentMethod,
      totalPaidSen: payload.totalPaidSen,
      personalAmountSen: payload.personalAmountSen,
      isSplit: payload.isSplit,
      splitCount: payload.isSplit ? payload.splitCount : deleteField(),
      lineItems: payload.lineItems,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteExpense(uid: string, expenseId: string): Promise<void> {
  const docRef = doc(db, 'users', uid, 'expenses', expenseId);
  const path = `users/${uid}/expenses/${expenseId}`;

  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
