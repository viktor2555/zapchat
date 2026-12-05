// ─────────────────────────────────────────────────────────────
//  COLE AQUI A CONFIGURAÇÃO DO SEU PROJETO FIREBASE
//  Console do Firebase → Configurações do projeto → Seus apps → App da Web
//  Esses valores são públicos por natureza (não são senha); a segurança
//  vem das regras do Firestore/Storage e das Cloud Functions.
// ─────────────────────────────────────────────────────────────
export const firebaseConfig = {
  apiKey: 'COLE_AQUI',
  authDomain: 'seu-projeto.firebaseapp.com',
  projectId: 'seu-projeto',
  storageBucket: 'seu-projeto.firebasestorage.app',
  messagingSenderId: '000000000000',
  appId: '1:000000000000:web:0000000000000000',
};

// Região onde as Cloud Functions foram publicadas (São Paulo)
export const FUNCTIONS_REGION = 'southamerica-east1';
