/**
 * Zapchat — Cloud Functions (região São Paulo)
 *
 *  abrirWhatsApp    Devolve o link wa.me de uma pessoa, lendo o número direto do
 *                   Firebase Authentication. Só funciona se a pessoa ativou
 *                   "Pode me chamar no WhatsApp" e não bloqueou quem chama.
 *                   Limite de 30 chamadas por dia por usuário (contra robôs que
 *                   queiram coletar números).
 *  moderarPerfil    Oculta perfis com termos proibidos no nome, bio ou interesses.
 *  contarDenuncias  Oculta o perfil automaticamente a partir de 3 denúncias.
 *  limparConta      Apaga perfil, presença, dados privados e arquivos quando a
 *                   conta é excluída.
 *
 * Deploy: cd functions && npm install && cd .. && firebase deploy --only functions
 */
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onDocumentWritten, onDocumentCreated } from 'firebase-functions/v2/firestore';
import { setGlobalOptions } from 'firebase-functions/v2';
import * as functionsV1 from 'firebase-functions/v1';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { containsProfanity } from './moderation';

const REGION = 'southamerica-east1';
setGlobalOptions({ region: REGION, maxInstances: 10 });
initializeApp();
const db = getFirestore();

const DAILY_LIMIT = 30;
const AUTO_HIDE_REPORTS = 3;

export const abrirWhatsApp = onCall(async (req) => {
  const caller = req.auth?.uid;
  if (!caller) throw new HttpsError('unauthenticated', 'Entre na sua conta para chamar alguém.');
  const target = typeof req.data?.targetUid === 'string' ? req.data.targetUid : '';
  if (!target || target === caller) throw new HttpsError('invalid-argument', 'Perfil inválido.');

  const [meSnap, mePriv, targetSnap, blockedMe] = await Promise.all([
    db.doc(`users/${caller}`).get(),
    db.doc(`users_private/${caller}`).get(),
    db.doc(`users/${target}`).get(),
    db.doc(`users_private/${target}/blocked/${caller}`).get(),
  ]);
  if (!meSnap.exists || (mePriv.get('termsVersion') ?? 0) < 1) {
    throw new HttpsError('failed-precondition', 'Complete seu perfil antes de chamar alguém.');
  }
  if (meSnap.get('hidden')) throw new HttpsError('permission-denied', 'Seu perfil está em revisão.');
  const t = targetSnap.data();
  if (!t || t.hidden) throw new HttpsError('not-found', 'Esse perfil não está mais disponível.');
  // mesma mensagem nos dois casos, para não revelar um bloqueio
  if (!t.whatsappDirect || blockedMe.exists) throw new HttpsError('permission-denied', 'Essa pessoa não recebe chamadas no WhatsApp.');

  const day = new Date().toISOString().slice(0, 10);
  const rl = db.doc(`rateLimits/${caller}_${day}`);
  await db.runTransaction(async (tx) => {
    const n = (await tx.get(rl)).get('count') ?? 0;
    if (n >= DAILY_LIMIT) throw new HttpsError('resource-exhausted', `Você chegou ao limite de ${DAILY_LIMIT} chamadas por hoje. Tente amanhã.`);
    tx.set(rl, { uid: caller, day, count: n + 1 }, { merge: true });
  });

  const phone = (await getAuth().getUser(target)).phoneNumber;
  if (!phone) throw new HttpsError('not-found', 'Essa pessoa não tem número cadastrado.');
  await db.collection('contactLog').add({ from: caller, to: target, at: FieldValue.serverTimestamp() });

  const text = `Oi, ${t.name}! Sou ${meSnap.get('name')} e te encontrei no Zapchat.`;
  return { url: `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}` };
});

export const moderarPerfil = onDocumentWritten('users/{uid}', async (event) => {
  const after = event.data?.after;
  const d = after?.data();
  if (!after || !d) return;
  const bad = containsProfanity([d.name, d.bio, ...(d.tags ?? [])].join(' '));
  if (bad && !d.hidden) await after.ref.update({ hidden: true, hiddenReason: 'profanity' });
  else if (!bad && d.hidden && d.hiddenReason === 'profanity') await after.ref.update({ hidden: false, hiddenReason: FieldValue.delete() });
});

export const contarDenuncias = onDocumentCreated('reports/{id}', async (event) => {
  const r = event.data?.data();
  if (!r?.reportedUid) return;
  const ref = db.doc(`users/${r.reportedUid}`);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return;
    const count = (snap.get('reportCount') ?? 0) + 1;
    tx.update(ref, { reportCount: count, ...(count >= AUTO_HIDE_REPORTS ? { hidden: true, hiddenReason: 'reports' } : {}) });
  });
});

export const limparConta = functionsV1.region(REGION).auth.user().onDelete(async (user) => {
  const uid = user.uid;
  const blocked = await db.collection(`users_private/${uid}/blocked`).listDocuments();
  const batch = db.batch();
  for (const b of blocked) batch.delete(b);
  batch.delete(db.doc(`users/${uid}`));
  batch.delete(db.doc(`presence/${uid}`));
  batch.delete(db.doc(`users_private/${uid}`));
  await batch.commit();
  const bucket = getStorage().bucket();
  await Promise.allSettled([bucket.file(`avatars/${uid}.jpg`).delete(), bucket.deleteFiles({ prefix: `videos/${uid}/` })]);
});
