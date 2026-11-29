import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import {
  getAuth, connectAuthEmulator, createUserWithEmailAndPassword,
  sendEmailVerification, reload, signOut, signInWithEmailAndPassword,
} from 'firebase/auth';
import {
  getFirestore, connectFirestoreEmulator, doc, setDoc, getDoc,
  collection, getDocs, query, where, serverTimestamp,
} from 'firebase/firestore';
import { friendlyAuthError } from './src/utils/authErrors';

const projectId = 'demo-student-expenses';
const databaseId = 'ai-studio-00018c8f-b023-4e43-a76c-a08733615f8b';
const suffix = Date.now();
const password = 'DisposableTestPassw0rd!';
const emailA = `student-a-${suffix}@example.test`;
const emailB = `student-b-${suffix}@example.test`;
const appA = initializeApp({ projectId, apiKey: 'fake-api-key', appId: 'test-a' }, 'isolation-a');
const appB = initializeApp({ projectId, apiKey: 'fake-api-key', appId: 'test-b' }, 'isolation-b');
const authA = getAuth(appA);
const authB = getAuth(appB);
connectAuthEmulator(authA, 'http://127.0.0.1:9098', { disableWarnings: true });
connectAuthEmulator(authB, 'http://127.0.0.1:9098', { disableWarnings: true });
const dbA = getFirestore(appA, databaseId);
const dbB = getFirestore(appB, databaseId);
connectFirestoreEmulator(dbA, '127.0.0.1', 8088);
connectFirestoreEmulator(dbB, '127.0.0.1', 8088);

async function verifyEmail(email: string, user: typeof authA.currentUser) {
  assert.ok(user);
  await sendEmailVerification(user);
  const response = await fetch(`http://127.0.0.1:9098/emulator/v1/projects/${projectId}/oobCodes`);
  assert.equal(response.ok, true);
  const payload = await response.json() as { oobCodes: Array<{ email: string; oobCode: string; requestType: string }> };
  const code = payload.oobCodes.find((entry) => entry.email === email && entry.requestType === 'VERIFY_EMAIL');
  assert.ok(code, 'verification code was created by the emulator');
  const action = await fetch(`http://127.0.0.1:9098/emulator/action?mode=verifyEmail&oobCode=${encodeURIComponent(code.oobCode)}&apiKey=fake-api-key`);
  assert.equal(action.ok, true);
  await reload(user);
  await user.getIdToken(true);
  assert.equal(user.emailVerified, true);
}

try {
  const createdA = await createUserWithEmailAndPassword(authA, emailA, password);
  const createdB = await createUserWithEmailAndPassword(authB, emailB, password);
  assert.notEqual(createdA.user.uid, createdB.user.uid);
  await verifyEmail(emailA, createdA.user);
  await verifyEmail(emailB, createdB.user);
  console.log('Registration and email verification: PASS (two emulator accounts)');

  await signOut(authA);
  assert.equal(authA.currentUser, null);
  let invalidMessage = '';
  try {
    await signInWithEmailAndPassword(authA, emailA, 'wrong-password');
  } catch (error) {
    invalidMessage = friendlyAuthError(error, 'login');
  }
  assert.equal(invalidMessage, 'Email or password is incorrect.');
  const signedInA = await signInWithEmailAndPassword(authA, emailA, password);
  assert.equal(signedInA.user.uid, createdA.user.uid);
  console.log('Sign-out, invalid credential, and re-login: PASS');

  const aliceRef = doc(dbA, 'users', createdA.user.uid, 'expenses', 'dinner-test');
  await setDoc(aliceRef, {
    uid: createdA.user.uid,
    merchant: 'Aina Example', description: 'Dinner split with friends',
    transactionDate: '2026-11-29', category: 'Food', paymentMethod: 'DuitNow',
    totalPaidSen: 1200, personalAmountSen: 1200, isSplit: false, lineItems: [],
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  const splitRef = doc(dbA, 'users', createdA.user.uid, 'expenses', 'group-receipt-test');
  await setDoc(splitRef, {
    uid: createdA.user.uid,
    merchant: 'Campus Cafe', description: 'Dinner split with friends',
    transactionDate: '2026-11-29', category: 'Food', paymentMethod: 'Card',
    totalPaidSen: 4800, personalAmountSen: 1200, isSplit: true, splitCount: 4,
    lineItems: [], createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  assert.equal((await getDoc(splitRef)).data()?.personalAmountSen, 1200);
  const own = await getDocs(query(collection(dbA, 'users', createdA.user.uid, 'expenses'), where('uid', '==', createdA.user.uid)));
  assert.equal(own.size, 2);
  const bobOwn = await getDocs(query(collection(dbB, 'users', createdB.user.uid, 'expenses'), where('uid', '==', createdB.user.uid)));
  assert.equal(bobOwn.size, 0);
  await assert.rejects(getDoc(doc(dbB, 'users', createdA.user.uid, 'expenses', 'dinner-test')));
  await assert.rejects(setDoc(doc(dbB, 'users', createdA.user.uid, 'expenses', 'intrusion'), {
    uid: createdB.user.uid,
  }));
  console.log('Unsplit and split expenses visible; other account read and write denied: PASS');
} finally {
  await Promise.all([deleteApp(appA), deleteApp(appB)]);
}
