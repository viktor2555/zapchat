// ════════════════════════════════════════════════════════════════
//  ZAPCHAT (web) — Bate-papo interativo. Encontre pessoas e se conecte.
//  Versão 100% gratuita (Firebase plano Spark): login com Google,
//  perfis com foto, salas como vitrine de pessoas e WhatsApp direto.
// ════════════════════════════════════════════════════════════════
import { firebaseConfig } from './firebase-config.js?v=4';

const SDK = 'https://www.gstatic.com/firebasejs/13.2.0/';
const TAGLINE = 'Bate-papo interativo. Encontre pessoas e se conecte.';
const TERMS_VERSION = 1;
const ONLINE_MS = 3 * 60_000;        // online = sinal nos últimos 3 min
const RECENT_MS = 24 * 3600_000;     // mostra também quem passou nas últimas 24 h
const HEARTBEAT_MS = 60_000;
const MAX_PHOTO_CHARS = 280_000; // foto guardada no próprio Firestore (sem Storage)

const ROOMS = [
  { id: 'esquina', name: 'Esquina da Rede', topic: 'tech', desc: 'Tecnologia, apps e internet' },
  { id: 'varanda', name: 'Varanda', topic: 'cidades', desc: 'Papo de vizinho, cidade e rolês' },
  { id: 'sofa', name: 'Sofá', topic: 'musica', desc: 'Música, séries e filmes' },
  { id: 'cama', name: 'Cama', topic: 'geral', desc: 'Conversa íntima e confidencial' },
];
const TOPIC = {
  tech:    { ring: ['#A5B4FC', '#4F46E5'], icon: 'M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a15 15 0 0 1 20 0M12 19.5h.01' },
  cidades: { ring: ['#BEF264', '#4D7C0F'], icon: 'M3 21h18M5 21V10l7-5 7 5v11M9 21v-6h6v6' },
  musica:  { ring: ['#FCD34D', '#B45309'], icon: 'M4 13V9a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4M3 13h18v4H3zM5 17v2M19 17v2' },
  geral:   { ring: ['#FDA4AF', '#BE123C'], icon: 'M3 18V8M3 14h18v4M21 18v-6a2 2 0 0 0-2-2h-8v4M7 12.5a1.5 1.5 0 1 0 0-.01' },
};
const PALETTE = [['#FDBA74', '#9A4A0C'], ['#BEF264', '#4D7C0F'], ['#A5B4FC', '#4338CA'], ['#FDA4AF', '#BE123C'], ['#6EE7B7', '#047857'], ['#D8B4FE', '#7E22CE'], ['#FCD34D', '#B45309']];
const REASONS = ['Perfil falso', 'Número de WhatsApp de outra pessoa', 'Spam ou golpe', 'Assédio ou ameaça', 'Conteúdo sexual', 'Discurso de ódio', 'Menor de idade', 'Outro motivo'];

// ───────────── utilidades ─────────────
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const colorOf = (id) => { let h = 7; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) | 0; return PALETTE[Math.abs(h) % PALETTE.length]; };
const initials = (n) => esc((n || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase());
const millis = (t) => (t && typeof t.toMillis === 'function' ? t.toMillis() : 0);
function ago(ms) {
  if (!ms) return '';
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return 'agora'; if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`; return `há ${Math.floor(s / 86400)} d`;
}
const since = (ms) => ms ? new Date(ms).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }) : '';
const isOnline = (p) => p && Date.now() - p.lastSeen < ONLINE_MS;
function maskBR(d) {
  const v = d.slice(0, 11);
  if (v.length <= 2) return v; if (v.length <= 7) return `(${v.slice(0, 2)}) ${v.slice(2)}`;
  return `(${v.slice(0, 2)}) ${v.slice(2, 7)}-${v.slice(7)}`;
}

// ───────────── filtro de palavras (igual ao servidor) ─────────────
const BLOCK = ['porra','caralho','merda','puta','putaria','fdp','filhodaputa','arrombado','arrombada','cuzao','buceta','vagabunda','vadia','otario','babaca','foder','fodase','piranha','xoxota','desgracado','escroto','fuck','shit','bitch'];
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' };
const norm = (w) => w.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[013457@$]/g, (c) => LEET[c] || c).replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');
const BSET = new Set(BLOCK.map(norm));
function profane(text) {
  const toks = []; let run = '';
  for (const piece of String(text).split(/\s+/).filter(Boolean)) {
    const parts = piece.split(/[._\-*]+/).filter(Boolean);
    if (parts.length > 2 && parts.every((p) => p.length === 1)) toks.push(parts.join(''));
    for (const p of parts) { toks.push(p); if (p.length === 1) run += p; else { if (run.length > 2) toks.push(run); run = ''; } }
  }
  if (run.length > 2) toks.push(run);
  return toks.some((t) => BSET.has(norm(t)));
}

// ───────────── ícones ─────────────
const I = {
  back: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#1C1C1E" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>',
  search: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8E8E93" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  chat: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>',
  play: '<svg width="10" height="10" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg>',
  topic: (t, size = 24) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${TOPIC[t].ring[1]}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${TOPIC[t].icon}"/></svg>`,
};

// ───────────── estado ─────────────
const S = {
  step: 'loading',            // loading | config | login | terms | setup | app | error
  uid: null, me: null, priv: null,
  busy: false, contact: null,      // contact = meu WhatsApp salvo
  view: 'home', room: null, query: '',
  presence: {},               // roomId -> [{uid, lastSeen}]
  roomsLoaded: {},
  users: {},                  // cache de perfis públicos
  blocked: new Set(),
  sheet: null, draft: null, toast: null, error: null,
};
const app = $('#app');

// ════════════════════════════════════════════════════════════════
//  RENDER
// ════════════════════════════════════════════════════════════════
const KEEP = ['pName', 'pBio', 'pTag', 'pWa', 'pPhone', 't1', 't2', 'q'];
function render() {
  let html = '';
  switch (S.step) {
    case 'loading': html = '<div class="screen" style="align-items:center;justify-content:center"><div class="spinner" aria-label="Carregando"></div></div>'; break;
    case 'config': html = viewConfig(); break;
    case 'error': html = viewError(); break;
    case 'login': html = viewLogin(); break;
    case 'terms': html = viewTerms(); break;
    case 'setup': html = viewSetup(); break;
    default: html = S.view === 'room' ? viewRoom() : viewHome();
  }
  html += viewSheet();
  if (S.toast) html += `<div class="toast" role="status">${esc(S.toast)}</div>`;

  const kept = {};
  for (const id of KEEP) { const el = document.getElementById(id); if (el) kept[id] = el.type === 'checkbox' ? el.checked : el.value; }
  const act = document.activeElement; const focusId = act?.id; let sel = null;
  try { sel = focusId ? [act.selectionStart, act.selectionEnd] : null; } catch {}
  const scrolls = [...app.querySelectorAll('.scroll, .sheet')].map((e) => e.scrollTop);

  app.innerHTML = html;

  for (const id in kept) { const el = document.getElementById(id); if (el) el.type === 'checkbox' ? (el.checked = kept[id]) : (el.value = kept[id]); }
  if (focusId && document.getElementById(focusId)) { const el = document.getElementById(focusId); el.focus({ preventScroll: true }); try { sel && el.setSelectionRange(...sel); } catch {} }
  app.querySelectorAll('.scroll, .sheet').forEach((e, i) => { if (scrolls[i]) e.scrollTop = scrolls[i]; });
  if ($('#t1')) $('#acceptTerms').disabled = !($('#t1').checked && $('#t2').checked);
}
let toastT;
function toast(t, ms = 3000) { S.toast = t; render(); clearTimeout(toastT); toastT = setTimeout(() => { S.toast = null; render(); }, ms); }

const safePhoto = (u) => typeof u === 'string' && (u.startsWith('data:image/') || u.startsWith('blob:'));
function avatar(p, size = 48, online = false) {
  const [ring, ink] = colorOf(p?.uid || p?.name);
  const inner = safePhoto(p?.photoURL) ? `<img src="${esc(p.photoURL)}" alt="">` : `<span style="color:${ink};font-size:${Math.round(size * 0.34)}px">${initials(p?.name)}</span>`;
  return `<span class="ring" style="width:${size}px;height:${size}px;background:${ring};${size > 60 ? 'padding:4px' : ''}">${inner}${online ? '<i class="online"></i>' : ''}</span>`;
}

// ───────────── telas ─────────────
function viewConfig() {
  return `<div class="screen pad" style="justify-content:center;gap:14px;text-align:center">
    <img src="logo.png" alt="" style="width:80px;height:80px;align-self:center">
    <h1 style="font-size:24px">Falta conectar o Firebase</h1>
    <p class="muted" style="line-height:22px">Abra <b>firebase-config.js</b> e cole a configuração do seu projeto. O passo a passo está no arquivo <b>COMO-PUBLICAR.md</b>.</p>
  </div>`;
}
function viewError() {
  return `<div class="screen pad" style="justify-content:center;gap:14px;text-align:center">
    <h1 style="font-size:22px">Não foi possível carregar</h1><p class="muted">${esc(S.error)}</p>
    <button class="btn" data-a="reload">Tentar novamente</button><button class="btn soft" data-a="logout">Sair</button></div>`;
}
function viewLogin() {
  return `<div class="screen pad" style="padding-top:72px;gap:14px">
    <img src="logo.png" alt="Logotipo do Zapchat" style="width:104px;height:104px;align-self:center;filter:drop-shadow(0 12px 22px rgba(217,36,63,.3))">
    <h1 style="font-size:34px;font-weight:800;text-align:center;letter-spacing:-.5px">Zapchat</h1>
    <p class="muted" style="margin:0 0 24px;text-align:center;font-size:16px;line-height:23px">${TAGLINE}</p>
    <button class="btn" data-a="google" ${S.busy ? 'disabled' : ''} style="background:#fff;color:#1C1C1E;border:1.5px solid #E5E5EA;box-shadow:0 4px 14px rgba(28,28,30,.08)">
      ${S.busy ? '<span class="spinner" style="width:20px;height:20px;border-width:2.5px"></span>' : `<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg> Entrar com Google`}
    </button>
    <p class="muted" style="margin:auto 0 24px;font-size:13.5px;text-align:center;line-height:19px">Usamos sua conta Google só para entrar. Depois do primeiro acesso, você continua conectado neste aparelho.</p>
  </div>`;
}
function viewTerms() {
  const card = (h, p) => `<section style="background:var(--pinkLight);border-radius:18px;padding:14px 16px"><h2 style="margin:0 0 4px;font-size:15px;color:var(--brand)">${h}</h2><p style="margin:0;color:#48484A;font-size:14px;line-height:20px">${p}</p></section>`;
  return `<div class="screen" style="padding:40px 22px 18px;gap:10px">
    <h1 style="font-size:28px;font-weight:800">Antes de entrar</h1>
    <div class="scroll" style="display:flex;flex-direction:column;gap:10px">
      ${card('O que é o Zapchat', 'Um lugar para encontrar pessoas pelas salas, perfis e fotos. A conversa acontece no WhatsApp de cada um.')}
      ${card('Seu perfil é público', 'Foto, nome, bio e interesses aparecem para todos que estão nas salas que você escolher.')}
      ${card('Seu WhatsApp', 'Você só informa o número se ativar "Pode me chamar no WhatsApp". Com a opção ativa, pessoas logadas no Zapchat podem abrir uma conversa com você e ver o seu número. Use apenas o seu próprio número.')}
      ${card('Regras', 'Proibido perfil falso, assédio, golpes, conteúdo sexual e ódio. Perfis denunciados são ocultados e revisados. Use Bloquear e Denunciar sempre que precisar.')}
      ${card('Dados e LGPD', 'Você pode editar o perfil, desativar o WhatsApp ou excluir a conta a qualquer momento em Meu perfil.')}
    </div>
    <label style="display:flex;gap:12px;align-items:flex-start;font-size:15px;line-height:21px;cursor:pointer;padding:6px 0"><input type="checkbox" id="t1" style="width:22px;height:22px;accent-color:#D93451;margin:0;flex-shrink:0"> Li e aceito os Termos de Uso e entendo que meu perfil é público.</label>
    <label style="display:flex;gap:12px;align-items:center;font-size:15px;cursor:pointer;padding:6px 0"><input type="checkbox" id="t2" style="width:22px;height:22px;accent-color:#D93451;margin:0;flex-shrink:0"> Confirmo que tenho 18 anos ou mais.</label>
    <button class="btn" id="acceptTerms" data-a="acceptTerms" disabled>Aceitar e continuar</button>
    <button class="btn soft" data-a="logout" style="height:44px">Não aceito (sair)</button>
  </div>`;
}

// formulário de perfil (criação e edição)
function newDraft() {
  const m = S.me || {};
  return { photoURL: m.photoURL || null, photoData: null, tags: [...(m.tags || [])], rooms: [...(m.rooms || [])] };
}
function profileForm() {
  const d = S.draft; const m = S.me || {};
  const photo = d.photoData || d.photoURL;
  return `
    <div style="display:flex;flex-direction:column;align-items:center;gap:8px">
      <label style="position:relative;cursor:pointer">
        <span class="ring" style="width:104px;height:104px;padding:4px;background:#FDBA74">${safePhoto(photo) ? `<img src="${esc(photo)}" alt="Sua foto">` : '<span style="color:#9A4A0C;font-size:30px">+</span>'}</span>
        <input type="file" id="photo" accept="image/*" style="display:none">
      </label>
      <span class="muted" style="font-size:13px">Toque para ${photo ? 'trocar a' : 'escolher uma'} foto</span>
    </div>
    <label class="lbl" for="pName">Nome de exibição</label>
    <input id="pName" class="field" maxlength="30" placeholder="Como quer ser chamado" value="${esc(m.name || '')}">
    <label class="lbl" for="pBio">Sobre você</label>
    <textarea id="pBio" class="field" maxlength="160" placeholder="O que você curte, o que procura por aqui…">${esc(m.bio || '')}</textarea>
    <label class="lbl" for="pTag">Interesses</label>
    <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px">${d.tags.map((t, i) => `<button class="tag" data-a="rmTag" data-i="${i}" aria-label="Remover ${esc(t)}">#${esc(t)} ×</button>`).join('')}</div>
    <input id="pTag" class="field" maxlength="20" placeholder="Digite um interesse e aperte Enter" enterkeyhint="done">

    <label class="lbl">Em quais salas seu perfil aparece</label>
    <div style="display:flex;flex-wrap:wrap;gap:8px">${ROOMS.map((r) => `<button class="chip ${d.rooms.includes(r.id) ? 'on' : ''}" data-a="toggleRoom" data-id="${r.id}" aria-pressed="${d.rooms.includes(r.id)}">${esc(r.name)}</button>`).join('')}</div>

    <div style="display:flex;align-items:center;gap:12px;background:var(--field);border-radius:16px;padding:14px;margin-top:16px">
      <div style="flex:1"><div style="font-weight:600">Pode me chamar no WhatsApp</div>
      <div class="muted" style="font-size:13px;line-height:18px;margin-top:2px">Ativado: quem estiver logado e tocar em "Chamar" abre uma conversa com você e vê seu número. Desativado: seu perfil só aparece.</div></div>
      <label class="switch"><input type="checkbox" id="pWa" ${m.whatsappDirect ? 'checked' : ''} aria-label="Pode me chamar no WhatsApp"><span></span></label>
    </div>
    <label class="lbl" for="pPhone">Seu WhatsApp com DDD (só se ativar acima)</label>
    <div style="display:flex;gap:8px">
      <div class="field" style="width:auto;display:flex;align-items:center;font-weight:600">+55</div>
      <input id="pPhone" class="field" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="(11) 91234-5678" value="${esc(S.contact ? maskBR(S.contact.slice(3)) : '')}">
    </div>
    <p id="pErr" class="err" role="alert"></p>`;
}
function viewSetup() {
  S.draft ||= newDraft();
  return `<div class="screen"><div class="scroll" style="padding:40px 24px 28px">
    <h1 style="font-size:26px;font-weight:800;margin-bottom:4px">Crie seu perfil</h1>
    <p class="muted" style="margin:0 0 18px;line-height:21px">É assim que as pessoas vão te encontrar nas salas.</p>
    ${profileForm()}
    <button class="btn" data-a="saveProfile" ${S.busy ? 'disabled' : ''} style="margin-top:6px">${S.busy ? 'Salvando…' : 'Entrar nas salas'}</button>
  </div></div>`;
}

// pessoas de uma sala (ou de todas)
function peopleIn(roomId) {
  const list = roomId ? (S.presence[roomId] || []) : Object.values(S.presence).flat();
  const seen = new Set(); const out = [];
  for (const p of list) {
    if (seen.has(p.uid) || p.uid === S.uid || S.blocked.has(p.uid) || Date.now() - p.lastSeen > RECENT_MS) continue;
    seen.add(p.uid);
    const u = S.users[p.uid];
    if (u === undefined) { loadUser(p.uid); continue; }
    if (!u || u.hidden) continue;
    out.push({ ...u, lastSeen: p.lastSeen });
  }
  return out.sort((a, b) => b.lastSeen - a.lastSeen);
}
const onlineCount = (roomId) => (S.presence[roomId] || []).filter((p) => p.uid !== S.uid && !S.blocked.has(p.uid) && isOnline(p) && !S.users[p.uid]?.hidden).length;

function viewHome() {
  const q = S.query.trim().toLowerCase();
  const people = q ? peopleIn(null).filter((p) => (p.name + ' ' + p.bio + ' ' + p.tags.join(' ')).toLowerCase().includes(q)) : [];
  const rooms = ROOMS.filter((r) => !q || (r.name + r.desc).toLowerCase().includes(q));
  return `<div class="screen" style="padding-top:28px">
    <header style="display:flex;justify-content:space-between;align-items:center;padding:0 20px 14px">
      <div style="display:flex;align-items:center;gap:12px">
        <img src="logo.png" alt="" style="width:44px;height:44px">
        <div><h1 style="font-size:28px;font-weight:800;line-height:1.1">Zapchat</h1><p class="muted" style="margin:0;font-size:13px">Encontre pessoas e se conecte</p></div>
      </div>
      <button data-a="myProfile" aria-label="Meu perfil" style="border:0;background:none;padding:0">${avatar({ ...S.me, uid: S.uid }, 46)}</button>
    </header>
    <label class="search">${I.search}<input id="q" type="search" placeholder="Buscar pessoas, interesses ou salas" autocomplete="off"></label>
    <div class="scroll" style="padding:12px 0 28px">
      ${q ? `<h3 style="margin:4px 20px 4px;font-size:14px;color:var(--muted)">Pessoas (${people.length})</h3>
        ${people.length ? `<div class="grid" style="padding-top:6px">${people.map(card).join('')}</div>` : '<p class="muted" style="margin:6px 20px 14px">Ninguém encontrado com isso.</p>'}
        <h3 style="margin:4px 20px 4px;font-size:14px;color:var(--muted)">Salas</h3>` : ''}
      ${rooms.map((r) => {
        const st = TOPIC[r.topic]; const n = onlineCount(r.id); const mine = S.me?.rooms?.includes(r.id);
        return `<button class="row" data-a="openRoom" data-id="${r.id}">
          <span class="ring" style="width:58px;height:58px;padding:3px;background:${st.ring[0]}"><span>${I.topic(r.topic)}</span></span>
          <span style="flex:1;min-width:0"><span style="display:block;font-weight:700;font-size:16.5px">${esc(r.name)}${mine ? ' <span class="tag" style="font-size:11px;padding:2px 8px;vertical-align:2px">você está aqui</span>' : ''}</span>
          <span class="muted" style="display:block;font-size:13px;margin-top:2px">${esc(r.desc)}</span>
          <span class="badge" style="margin-top:3px">${S.roomsLoaded[r.id] ? `● ${n} online agora` : 'carregando…'}</span></span>
          <span class="pill">Entrar</span></button>`;
      }).join('')}
    </div>
  </div>`;
}
function card(p) {
  const on = isOnline(p); const [ring, ink] = colorOf(p.uid);
  return `<button class="card" data-a="viewProfile" data-u="${p.uid}" aria-label="Ver perfil de ${esc(p.name)}">
    <div class="ph" style="background:${ring}22;color:${ink}">${safePhoto(p.photoURL) ? `<img src="${esc(p.photoURL)}" alt="" loading="lazy">` : initials(p.name)}
      <span class="dot">${on ? '<i></i>online' : esc(ago(p.lastSeen))}</span></div>
    <div class="info"><div class="nm">${esc(p.name)}</div><div class="bio">${esc(p.bio || p.tags.map((t) => '#' + t).join(' '))}</div></div>
  </button>`;
}
function viewRoom() {
  const r = S.room; const st = TOPIC[r.topic];
  const people = peopleIn(r.id); const online = people.filter(isOnline); const recent = people.filter((p) => !isOnline(p));
  const mine = S.me?.rooms?.includes(r.id);
  return `<div class="screen" style="padding-top:24px">
    <header style="display:flex;align-items:center;gap:12px;padding:8px 16px 10px;border-bottom:1px solid var(--line)">
      <button data-a="back" aria-label="Voltar" style="border:0;background:none;width:40px;height:44px;padding:0">${I.back}</button>
      <span class="ring" style="width:46px;height:46px;background:${st.ring[0]}"><span>${I.topic(r.topic, 20)}</span></span>
      <div style="flex:1;min-width:0"><h1 style="font-size:19px;font-weight:700">${esc(r.name)}</h1><p class="muted" style="margin:0;font-size:13px"><span style="color:var(--pink)">●</span> ${online.length} online agora</p></div>
    </header>
    <div class="scroll">
      ${!mine ? `<div style="margin:12px 16px 0;background:var(--pinkLight);border-radius:16px;padding:12px 14px;display:flex;gap:10px;align-items:center">
        <span style="flex:1;font-size:14px;color:#8A2236">Seu perfil não aparece nesta sala.</span><button class="pill" data-a="joinRoom" data-id="${r.id}">Aparecer aqui</button></div>` : ''}
      ${!S.roomsLoaded[r.id] ? `<div class="grid">${'<div class="skel" style="aspect-ratio:3/4"></div>'.repeat(4)}</div>`
      : people.length === 0 ? `<div class="empty"><p style="margin:0 0 6px;font-weight:700;font-size:17px">Ninguém por aqui ainda</p><p class="muted" style="margin:0">Convide amigos para o Zapchat e volte mais tarde.</p></div>`
      : `${online.length ? `<h3 style="margin:16px 16px 0;font-size:14px;color:var(--muted)">Online agora</h3><div class="grid">${online.map(card).join('')}</div>` : ''}
         ${recent.length ? `<h3 style="margin:${online.length ? 0 : 16}px 16px 0;font-size:14px;color:var(--muted)">Estiveram aqui hoje</h3><div class="grid">${recent.map(card).join('')}</div>` : ''}`}
    </div>
  </div>`;
}

// ───────────── folhas ─────────────
function viewSheet() {
  const s = S.sheet; if (!s) return '';
  let inner = '';
  if (s.type === 'profile') {
    const p = S.users[s.u];
    if (p === undefined) inner = '<div style="padding:40px;display:flex;justify-content:center"><div class="spinner"></div></div>';
    else if (!p || p.hidden) inner = '<div class="empty"><p style="font-weight:700">Perfil indisponível</p></div>';
    else {
      const pres = Object.values(S.presence).flat().find((x) => x.uid === s.u); const on = pres && isOnline(pres);
      const blocked = S.blocked.has(s.u);
      let cta;
      if (blocked) cta = '<button class="btn soft" disabled>Você bloqueou esta pessoa</button>';
      else if (p.whatsappDirect) cta = `<button class="btn" data-a="callWa" data-u="${s.u}" ${S.busy ? 'disabled' : ''}>${I.chat} ${S.busy ? 'Abrindo…' : 'Chamar no WhatsApp'}</button>`;
      else cta = '<button class="btn soft" disabled>Não recebe chamadas no WhatsApp</button>';
      inner = `<div style="padding:6px 22px 0;display:flex;flex-direction:column;gap:12px">
        ${safePhoto(p.photoURL) ? `<img src="${esc(p.photoURL)}" alt="Foto de ${esc(p.name)}" class="media">` : `<div style="display:flex;justify-content:center;padding-top:10px">${avatar(p, 110)}</div>`}
        <div><h2 style="font-size:26px;font-weight:800">${esc(p.name)}</h2>
          <p class="muted" style="margin:2px 0 0;font-size:14px">${on ? '<span style="color:var(--brand);font-weight:600">● online agora</span>' : pres ? 'visto ' + esc(ago(pres.lastSeen)) : ''}${p.createdAt ? ` · no Zapchat desde ${esc(since(p.createdAt))}` : ''}</p></div>
        ${p.bio ? `<p style="margin:0;color:#48484A;font-size:15.5px;line-height:22px">${esc(p.bio)}</p>` : ''}
        ${p.tags.length ? `<div style="display:flex;flex-wrap:wrap;gap:6px">${p.tags.map((t) => `<span class="tag">#${esc(t)}</span>`).join('')}</div>` : ''}
        <p class="muted" style="margin:0;font-size:13px">Nas salas: ${p.rooms.map((id) => esc(ROOMS.find((r) => r.id === id)?.name || '')).join(', ')}</p>
        ${cta}
        ${s.reporting ? `<div style="margin:0 -22px"><p style="margin:4px 22px;font-weight:700">Por que você está denunciando?</p>${REASONS.map((r) => `<button class="item" data-a="report" data-u="${s.u}" data-r="${esc(r)}">${r}</button>`).join('')}</div>`
        : `<div style="border-top:1px solid var(--line);margin:4px -22px 0">
          <button class="item danger" data-a="startReport">Denunciar perfil</button>
          <button class="item danger" data-a="${blocked ? 'unblock' : 'block'}" data-u="${s.u}">${blocked ? 'Desbloquear' : 'Bloquear'} ${esc(p.name)}</button></div>`}
      </div>`;
    }
  } else if (s.type === 'myProfile') {
    inner = `<div style="padding:4px 24px 0">
      <h2 style="margin:0 0 4px;font-size:22px">Meu perfil</h2>
      <p class="muted" style="margin:0 0 14px;font-size:13.5px">${esc(S.priv?.email || '')}${S.priv?.firstAccessAt ? ` · primeiro acesso em ${new Date(S.priv.firstAccessAt).toLocaleDateString('pt-BR')}` : ''}</p>
      ${profileForm()}
      <button class="btn" data-a="saveProfile" ${S.busy ? 'disabled' : ''}>${S.busy ? 'Salvando…' : 'Salvar perfil'}</button>
      ${S.blocked.size ? `<p class="muted" style="font-size:13px;margin:14px 0 0">${S.blocked.size} pessoa(s) bloqueada(s). Abra o perfil dela para desbloquear.</p>` : ''}
      <div style="border-top:1px solid var(--line);margin:16px -24px 0">
        <button class="item" data-a="logout">Sair deste aparelho</button>
        <button class="item danger" data-a="deleteAccount">${s.confirmDelete ? 'Toque de novo para excluir tudo de vez' : 'Excluir minha conta'}</button>
      </div></div>`;
  }
  return `<div class="overlay"><button data-a="closeSheet" aria-label="Fechar" style="flex:1;border:0;background:none;min-height:40px"></button>
    <div class="sheet" role="dialog" aria-modal="true"><div class="handle"></div>${inner}</div></div>`;
}

// ════════════════════════════════════════════════════════════════
//  FIREBASE
// ════════════════════════════════════════════════════════════════
let F = {}; let auth, db;
const unsubs = [];

async function boot() {
  if (!firebaseConfig.apiKey || firebaseConfig.apiKey === 'COLE_AQUI') { S.step = 'config'; render(); return; }
  try {
    const [a, au, fs] = await Promise.all(['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js'].map((m) => import(SDK + m)));
    F = { ...a, ...au, ...fs };
    const fapp = F.initializeApp(firebaseConfig);
    auth = F.getAuth(fapp); auth.languageCode = 'pt';
    db = F.getFirestore(fapp);
    F.onAuthStateChanged(auth, onAuth);
  } catch (e) {
    console.error(e); S.step = 'error'; S.error = 'Verifique sua conexão com a internet.'; render();
  }
}

async function onAuth(user) {
  stopListeners();
  if (!user) { Object.assign(S, { step: 'login', uid: null, me: null, priv: null, contact: null, busy: false, sheet: null, view: 'home' }); render(); return; }
  S.step = 'loading'; S.uid = user.uid; S.busy = false; render();
  try {
    const privRef = F.doc(db, 'users_private', user.uid);
    const privSnap = await F.getDoc(privRef);
    if (!privSnap.exists()) await F.setDoc(privRef, { firstAccessAt: F.serverTimestamp(), lastLoginAt: F.serverTimestamp() });
    else await F.updateDoc(privRef, { lastLoginAt: F.serverTimestamp() });
    const priv = privSnap.data() || {};
    S.priv = { ...priv, firstAccessAt: millis(priv.firstAccessAt) || Date.now(), email: user.email || '' };
    const [meSnap, contactSnap] = await Promise.all([F.getDoc(F.doc(db, 'users', user.uid)), F.getDoc(F.doc(db, 'contacts', user.uid))]);
    S.contact = contactSnap.exists() ? contactSnap.data().phone : null;
    S.me = meSnap.exists() ? mapUser(user.uid, meSnap.data()) : null;
    if ((priv.termsVersion || 0) < TERMS_VERSION) S.step = 'terms';
    else if (!S.me) { S.step = 'setup'; S.draft = newDraft(); }
    else startApp();
    render();
  } catch (e) {
    console.error(e); S.step = 'error'; S.error = friendly(e); render();
  }
}
function mapUser(uid, d) {
  return { uid, name: d.name || '', bio: d.bio || '', tags: d.tags || [], rooms: d.rooms || [], photoURL: d.photo || null,
    whatsappDirect: !!d.whatsappDirect, hidden: !!d.hidden, createdAt: millis(d.createdAt) };
}
const loadingUsers = new Set();
async function loadUser(uid, force = false) {
  if (loadingUsers.has(uid) || (!force && uid in S.users)) return;
  loadingUsers.add(uid);
  try {
    const snap = await F.getDoc(F.doc(db, 'users', uid));
    S.users[uid] = snap.exists() ? mapUser(uid, snap.data()) : null;
  } catch { if (!(uid in S.users)) S.users[uid] = null; }
  loadingUsers.delete(uid);
  render();
}

function startApp() {
  S.step = 'app';
  beat(); const t = setInterval(beat, HEARTBEAT_MS); unsubs.push(() => clearInterval(t));
  const vis = () => document.visibilityState === 'visible' && beat();
  document.addEventListener('visibilitychange', vis); unsubs.push(() => document.removeEventListener('visibilitychange', vis));
  unsubs.push(F.onSnapshot(F.collection(db, 'users_private', S.uid, 'blocked'), (s) => { S.blocked = new Set(s.docs.map((d) => d.id)); render(); }, () => {}));
  for (const r of ROOMS) {
    // sem orderBy: não precisa criar índice no Firestore (ordenamos aqui)
    const q = F.query(F.collection(db, 'presence'), F.where('rooms', 'array-contains', r.id), F.limit(300));
    unsubs.push(F.onSnapshot(q, (s) => {
      S.presence[r.id] = s.docs.map((d) => ({ uid: d.id, lastSeen: millis(d.data({ serverTimestamps: 'estimate' }).lastSeen) })).sort((a, b) => b.lastSeen - a.lastSeen);
      S.roomsLoaded[r.id] = true; render();
    }, (e) => { console.error('presença', e); S.roomsLoaded[r.id] = true; toast('Falha ao carregar ' + r.name + '. ' + friendly(e)); }));
  }
  const tick = setInterval(render, 30_000); unsubs.push(() => clearInterval(tick)); // atualiza "online/visto há"
}
function stopListeners() { while (unsubs.length) try { unsubs.pop()(); } catch {} S.presence = {}; S.roomsLoaded = {}; }
async function beat() {
  if (!S.uid || !S.me) return;
  try { await F.setDoc(F.doc(db, 'presence', S.uid), { rooms: S.me.rooms, lastSeen: F.serverTimestamp() }); } catch (e) { console.warn('presença', e); }
}

function friendly(e) {
  const c = e?.code || '';
  const map = {
    'auth/popup-closed-by-user': 'Login cancelado.',
    'auth/cancelled-popup-request': 'Login cancelado.',
    'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos.',
    'auth/unauthorized-domain': 'Este endereço não está autorizado no Firebase (Authentication › Configurações › Domínios autorizados).',
    'auth/operation-not-allowed': 'O login com Google não está ativado no Firebase (Authentication › Método de login › Google).',
    'auth/requires-recent-login': 'Por segurança, saia, entre de novo e tente outra vez.',
    'auth/network-request-failed': 'Sem conexão com a internet.',
    'permission-denied': 'Sem permissão. As regras do Firestore foram publicadas?',
    'failed-precondition': 'O Firestore ainda não está pronto. Tente de novo em instantes.',
    'unavailable': 'Sem conexão com o servidor.',
  };
  return map[c] || map[c.replace(/^firestore\//, '')] || e?.message || 'Algo deu errado.';
}

// ───────────── foto (guardada no Firestore, sem Storage) ─────────────
function resizeImage(file, size = 360) {
  return new Promise((resolve, reject) => {
    const img = new Image(); img.onerror = () => reject(new Error('Imagem inválida'));
    img.onload = () => {
      const s = Math.min(img.width, img.height); const c = document.createElement('canvas'); c.width = c.height = size;
      c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(img.src);
      let q = 0.82, url = c.toDataURL('image/jpeg', q);
      while (url.length > MAX_PHOTO_CHARS && q > 0.35) { q -= 0.1; url = c.toDataURL('image/jpeg', q); }
      url.length > MAX_PHOTO_CHARS ? reject(new Error('Foto muito pesada, escolha outra.')) : resolve(url);
    };
    img.src = URL.createObjectURL(file);
  });
}
// ════════════════════════════════════════════════════════════════
//  AÇÕES
// ════════════════════════════════════════════════════════════════
const A = {
  reload() { location.reload(); },
  async google() {
    S.busy = true; render();
    const provider = new F.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try { await F.signInWithPopup(auth, provider); }
    catch (e) {
      if (e?.code === 'auth/popup-blocked' || e?.code === 'auth/operation-not-supported-in-this-environment') { await F.signInWithRedirect(auth, provider); return; }
      S.busy = false; toast(friendly(e), 5000);
    }
  },
  async acceptTerms() {
    try {
      await F.updateDoc(F.doc(db, 'users_private', S.uid), { termsVersion: TERMS_VERSION, termsAcceptedAt: F.serverTimestamp(), ageConfirmed: true });
      S.priv.termsVersion = TERMS_VERSION;
      if (!S.me) { S.step = 'setup'; S.draft = newDraft(); } else startApp();
      render();
    } catch (e) { toast(friendly(e)); }
  },
  async logout() { stopListeners(); S.sheet = null; await F.signOut?.(auth); },
  rmTag(el) { S.draft.tags.splice(+el.dataset.i, 1); render(); },
  toggleRoom(el) { const id = el.dataset.id; const r = S.draft.rooms; const i = r.indexOf(id); i >= 0 ? r.splice(i, 1) : r.push(id); render(); },
  async saveProfile() {
    const d = S.draft; const err = (m) => { $('#pErr').textContent = m; $('#pErr').scrollIntoView({ block: 'center' }); };
    const name = $('#pName').value.trim(), bio = $('#pBio').value.trim(), wa = $('#pWa').checked;
    const digits = ($('#pPhone').value || '').replace(/\D/g, '');
    if (name.length < 2) return err('O nome precisa ter pelo menos 2 letras.');
    if (!d.photoData && !d.photoURL) return err('Coloque uma foto: é ela que as pessoas veem nas salas.');
    if (!d.rooms.length) return err('Escolha pelo menos uma sala para aparecer.');
    if (wa && !/^[1-9][0-9]9?[0-9]{8}$/.test(digits)) return err('Para ativar o WhatsApp, digite seu número com DDD, ex.: 11 91234-5678.');
    if (profane([name, bio, ...d.tags].join(' '))) return err('Nome, bio ou interesses com termos não permitidos.');
    S.busy = true; render();
    try {
      const photo = d.photoData || d.photoURL;
      const data = { name, bio, tags: d.tags, rooms: d.rooms, whatsappDirect: wa, photo, updatedAt: F.serverTimestamp() };
      const first = !S.me;
      if (first) Object.assign(data, { createdAt: F.serverTimestamp(), hidden: false });
      // contato primeiro: assim ninguém vê o botão "Chamar" sem número salvo
      if (wa) { await F.setDoc(F.doc(db, 'contacts', S.uid), { phone: '+55' + digits }); S.contact = '+55' + digits; }
      await F.setDoc(F.doc(db, 'users', S.uid), data, { merge: true });
      if (!wa && S.contact) { await F.deleteDoc(F.doc(db, 'contacts', S.uid)).catch(() => {}); S.contact = null; }
      S.me = { uid: S.uid, name, bio, tags: d.tags, rooms: d.rooms, whatsappDirect: wa, photoURL: photo, createdAt: S.me?.createdAt || Date.now(), hidden: S.me?.hidden || false };
      S.users[S.uid] = S.me; S.busy = false; S.draft = null; S.sheet = null;
      if (first) startApp(); else beat();
      render(); toast(first ? `Bem-vindo(a) ao Zapchat, ${name}!` : 'Perfil salvo');
    } catch (e) { console.error(e); S.busy = false; render(); err(friendly(e)); }
  },
  openRoom(el) { S.room = ROOMS.find((r) => r.id === el.dataset.id); S.view = 'room'; render(); },
  back() { S.view = 'home'; S.room = null; render(); },
  async joinRoom(el) {
    const rooms = [...new Set([...(S.me.rooms || []), el.dataset.id])];
    try { await F.updateDoc(F.doc(db, 'users', S.uid), { rooms, updatedAt: F.serverTimestamp() }); S.me.rooms = rooms; beat(); render(); toast('Agora seu perfil aparece em ' + S.room.name); }
    catch (e) { toast(friendly(e)); }
  },
  viewProfile(el) { const u = el.dataset.u; S.sheet = { type: 'profile', u }; render(); loadUser(u, true); },
  myProfile() { S.draft = newDraft(); S.sheet = { type: 'myProfile' }; render(); },
  closeSheet() { if (S.busy) return; S.sheet = null; S.draft = S.step === 'setup' ? S.draft : null; render(); },
  async callWa(el) {
    const u = el.dataset.u; const p = S.users[u];
    const win = window.open('', '_blank'); // abre já no toque para não ser bloqueado
    S.busy = true; render();
    try {
      const snap = await F.getDoc(F.doc(db, 'contacts', u));
      if (!snap.exists()) throw Object.assign(new Error(), { code: 'permission-denied' });
      const text = `Oi, ${p?.name || ''}! Sou ${S.me.name} e te encontrei no Zapchat.`;
      const url = `https://wa.me/${snap.data().phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
      if (win) win.location.href = url; else location.href = url;
    } catch (e) {
      win?.close();
      toast(e?.code === 'permission-denied' ? 'Essa pessoa não recebe chamadas no WhatsApp.' : friendly(e), 4500);
    } finally { S.busy = false; render(); }
  },
  startReport() { S.sheet = { ...S.sheet, reporting: true }; render(); },
  async report(el) {
    const u = el.dataset.u;
    try {
      await F.setDoc(F.doc(db, 'reports', `${S.uid}_${u}`), { type: 'user', reporterId: S.uid, reportedUid: u, reason: el.dataset.r, createdAt: F.serverTimestamp() });
      toast('Denúncia enviada. Obrigado por ajudar a manter o Zapchat seguro.');
    } catch (e) { toast(e?.code === 'permission-denied' ? 'Você já denunciou este perfil.' : friendly(e)); }
    S.sheet = { type: 'profile', u }; render();
  },
  async block(el) {
    const u = el.dataset.u;
    try { await F.setDoc(F.doc(db, 'users_private', S.uid, 'blocked', u), { at: F.serverTimestamp() }); S.sheet = null; toast('Bloqueado. Você não verá mais essa pessoa, e ela não consegue te chamar no WhatsApp.'); }
    catch (e) { toast(friendly(e)); }
  },
  async unblock(el) {
    try { await F.deleteDoc(F.doc(db, 'users_private', S.uid, 'blocked', el.dataset.u)); toast('Desbloqueado'); } catch (e) { toast(friendly(e)); }
  },
  async deleteAccount() {
    if (!S.sheet.confirmDelete) { S.sheet = { ...S.sheet, confirmDelete: true }; render(); return; }
    S.busy = true; render();
    const uid = S.uid; const user = auth.currentUser;
    try {
      stopListeners();
      const blocked = await F.getDocs(F.collection(db, 'users_private', uid, 'blocked')).catch(() => null);
      await Promise.allSettled([
        F.deleteDoc(F.doc(db, 'users', uid)), F.deleteDoc(F.doc(db, 'presence', uid)), F.deleteDoc(F.doc(db, 'contacts', uid)),
        ...(blocked ? blocked.docs.map((d) => F.deleteDoc(d.ref)) : []),
      ]);
      await F.deleteDoc(F.doc(db, 'users_private', uid)).catch(() => {});
      try { await F.deleteUser(user); }
      catch (e) {
        if (e?.code !== 'auth/requires-recent-login') throw e;
        await F.reauthenticateWithPopup(user, new F.GoogleAuthProvider());
        await F.deleteUser(user);
      }
      S.busy = false; toast('Conta excluída. Até mais!');
    } catch (e) { S.busy = false; toast(friendly(e), 5000); onAuth(auth.currentUser); }
  },
};

// ───────────── eventos ─────────────
app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]'); if (!el || el.disabled) return;
  if (A[el.dataset.a]) { e.preventDefault(); A[el.dataset.a](el); }
});
app.addEventListener('input', (e) => {
  if (e.target.id === 'q') { S.query = e.target.value; render(); }
  if (e.target.id === 'pPhone') { const d = e.target.value.replace(/\D/g, ''); e.target.value = maskBR(d); }
});
app.addEventListener('change', async (e) => {
  if (e.target.id === 't1' || e.target.id === 't2') $('#acceptTerms').disabled = !($('#t1').checked && $('#t2').checked);
  if (e.target.id === 'photo' && e.target.files[0]) {
    try { S.draft.photoData = await resizeImage(e.target.files[0]); render(); }
    catch (err) { toast(err.message); }
  }
});
app.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  if (e.target.id === 'pTag') {
    e.preventDefault(); const t = e.target.value.trim().replace(/^#/, ''); if (!t) return;
    if (profane(t)) { $('#pErr').textContent = 'Esse interesse contém termos não permitidos.'; return; }
    if (S.draft.tags.length >= 8) { $('#pErr').textContent = 'Máximo de 8 interesses.'; return; }
    if (!S.draft.tags.includes(t)) S.draft.tags.push(t);
    e.target.value = ''; render(); $('#pTag')?.focus();
  }
});

render();
boot();
