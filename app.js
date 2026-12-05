// ════════════════════════════════════════════════════════════════
//  ZAPCHAT (web) — Bate-papo interativo. Encontre pessoas e se conecte.
//  Login real por SMS (Firebase Phone Auth), perfis com foto/vídeo,
//  salas como vitrine de pessoas e chamada direta no WhatsApp.
// ════════════════════════════════════════════════════════════════
import { firebaseConfig, FUNCTIONS_REGION } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.2.0/';
const TAGLINE = 'Bate-papo interativo. Encontre pessoas e se conecte.';
const TERMS_VERSION = 1;
const ONLINE_MS = 3 * 60_000;        // online = sinal nos últimos 3 min
const RECENT_MS = 24 * 3600_000;     // mostra também quem passou nas últimas 24 h
const HEARTBEAT_MS = 60_000;
const MAX_VIDEO_S = 30, MAX_VIDEO_MB = 30;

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
const REASONS = ['Perfil falso', 'Spam ou golpe', 'Assédio ou ameaça', 'Conteúdo sexual', 'Discurso de ódio', 'Menor de idade', 'Outro motivo'];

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
  phone: '', codeSent: false, busy: false,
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
const KEEP = ['tel', 'otp', 'pName', 'pBio', 'pTag', 'pWa', 't1', 't2', 'q'];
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

function avatar(p, size = 48, online = false) {
  const [ring, ink] = colorOf(p?.uid || p?.name);
  const inner = p?.photoURL ? `<img src="${esc(p.photoURL)}" alt="">` : `<span style="color:${ink};font-size:${Math.round(size * 0.34)}px">${initials(p?.name)}</span>`;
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
  return `<div class="screen pad" style="padding-top:64px;gap:14px">
    <img src="logo.png" alt="Logotipo do Zapchat" style="width:96px;height:96px;align-self:center;filter:drop-shadow(0 12px 22px rgba(217,36,63,.3))">
    <h1 style="font-size:32px;font-weight:800;text-align:center;letter-spacing:-.5px">Zapchat</h1>
    <p class="muted" style="margin:0 0 10px;text-align:center;font-size:16px;line-height:23px">${TAGLINE}</p>
    <label class="lbl" for="tel" style="margin:0">Seu número de celular (com DDD)</label>
    <div style="display:flex;gap:8px">
      <div class="field" style="width:auto;display:flex;align-items:center;font-weight:600">+55</div>
      <input id="tel" class="field" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="(11) 91234-5678" ${S.codeSent ? 'disabled' : ''}>
    </div>
    ${S.codeSent ? `
      <label class="lbl" for="otp" style="margin:0">Código que chegou por SMS</label>
      <input id="otp" class="field" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••" style="text-align:center;letter-spacing:12px;font-size:22px;font-weight:700">
      <button class="btn" data-a="verify" ${S.busy ? 'disabled' : ''}>${S.busy ? '<span class="spinner" style="width:20px;height:20px;border-width:2.5px"></span>' : 'Entrar'}</button>
      <button class="btn soft" data-a="changePhone" style="height:44px">Trocar número</button>`
    : `<button class="btn" data-a="sendCode" ${S.busy ? 'disabled' : ''}>${S.busy ? '<span class="spinner" style="width:20px;height:20px;border-width:2.5px"></span>' : 'Receber código por SMS'}</button>`}
    <p class="muted" style="margin:auto 0 24px;font-size:13.5px;text-align:center;line-height:19px">Seu número é usado para entrar e só vai para quem você deixar te chamar no WhatsApp. Depois do primeiro acesso, você continua conectado neste aparelho.</p>
  </div>`;
}
function viewTerms() {
  const card = (h, p) => `<section style="background:var(--pinkLight);border-radius:18px;padding:14px 16px"><h2 style="margin:0 0 4px;font-size:15px;color:var(--brand)">${h}</h2><p style="margin:0;color:#48484A;font-size:14px;line-height:20px">${p}</p></section>`;
  return `<div class="screen" style="padding:40px 22px 18px;gap:10px">
    <h1 style="font-size:28px;font-weight:800">Antes de entrar</h1>
    <div class="scroll" style="display:flex;flex-direction:column;gap:10px">
      ${card('O que é o Zapchat', 'Um lugar para encontrar pessoas pelas salas, perfis, fotos e vídeos. A conversa acontece no WhatsApp de cada um.')}
      ${card('Seu perfil é público', 'Foto, vídeo, nome, bio e interesses aparecem para todos que estão nas salas que você escolher.')}
      ${card('Seu número', 'Só é enviado a alguém se você ativar "Pode me chamar no WhatsApp". Com a opção ativa, quem tocar em Chamar vai abrir uma conversa com você e verá seu número.')}
      ${card('Regras', 'Proibido perfil falso, assédio, golpes, conteúdo sexual e ódio. Perfis denunciados são ocultados e revisados. Use Bloquear e Denunciar sempre que precisar.')}
      ${card('Dados e LGPD', 'Você pode editar o perfil, apagar o vídeo ou excluir a conta a qualquer momento em Meu perfil.')}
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
  return { photoURL: m.photoURL || null, videoURL: m.videoURL || null, photoBlob: null, photoPreview: null, videoFile: null, videoPreview: null, removeVideo: false, tags: [...(m.tags || [])], rooms: [...(m.rooms || [])] };
}
function profileForm() {
  const d = S.draft; const m = S.me || {};
  const photo = d.photoPreview || d.photoURL;
  const video = d.removeVideo ? null : (d.videoPreview || d.videoURL);
  return `
    <div style="display:flex;flex-direction:column;align-items:center;gap:8px">
      <label style="position:relative;cursor:pointer">
        <span class="ring" style="width:104px;height:104px;padding:4px;background:#FDBA74">${photo ? `<img src="${esc(photo)}" alt="Sua foto">` : '<span style="color:#9A4A0C;font-size:30px">+</span>'}</span>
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

    <label class="lbl">Vídeo no perfil (opcional, até ${MAX_VIDEO_S} s)</label>
    ${video ? `<video src="${esc(video)}" class="media" style="aspect-ratio:16/10" controls playsinline muted></video>
      <div style="display:flex;gap:8px;margin-top:8px"><label class="btn soft" style="height:42px;cursor:pointer">Trocar vídeo<input type="file" id="video" accept="video/*" style="display:none"></label><button class="btn soft" data-a="rmVideo" style="height:42px">Remover</button></div>`
    : `<label class="btn soft" style="height:48px;cursor:pointer">Adicionar vídeo<input type="file" id="video" accept="video/*" style="display:none"></label>`}

    <label class="lbl">Em quais salas seu perfil aparece</label>
    <div style="display:flex;flex-wrap:wrap;gap:8px">${ROOMS.map((r) => `<button class="chip ${d.rooms.includes(r.id) ? 'on' : ''}" data-a="toggleRoom" data-id="${r.id}" aria-pressed="${d.rooms.includes(r.id)}">${esc(r.name)}</button>`).join('')}</div>

    <div style="display:flex;align-items:center;gap:12px;background:var(--field);border-radius:16px;padding:14px;margin-top:16px">
      <div style="flex:1"><div style="font-weight:600">Pode me chamar no WhatsApp</div>
      <div class="muted" style="font-size:13px;line-height:18px;margin-top:2px">Ativado: quem tocar em "Chamar" abre uma conversa com você e vê seu número. Desativado: seu perfil só aparece.</div></div>
      <label class="switch"><input type="checkbox" id="pWa" ${m.whatsappDirect ? 'checked' : ''} aria-label="Pode me chamar no WhatsApp"><span></span></label>
    </div>
    <p id="pErr" class="err" role="alert"></p>
    <div id="upWrap" style="display:none"><div class="muted" style="font-size:13px" id="upLbl">Enviando…</div><div class="progress"><i id="upBar"></i></div></div>`;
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
    <div class="ph" style="background:${ring}22;color:${ink}">${p.photoURL ? `<img src="${esc(p.photoURL)}" alt="" loading="lazy">` : initials(p.name)}
      ${p.videoURL ? `<span class="vid">${I.play} vídeo</span>` : ''}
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
        ${p.videoURL ? `<video src="${esc(p.videoURL)}" class="media" controls playsinline autoplay muted loop ${p.photoURL ? `poster="${esc(p.photoURL)}"` : ''}></video>`
          : p.photoURL ? `<img src="${esc(p.photoURL)}" alt="Foto de ${esc(p.name)}" class="media">` : `<div style="display:flex;justify-content:center;padding-top:10px">${avatar(p, 110)}</div>`}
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
      <p class="muted" style="margin:0 0 14px;font-size:13.5px">${esc(S.priv?.phoneMasked || '')}${S.priv?.firstAccessAt ? ` · primeiro acesso em ${new Date(S.priv.firstAccessAt).toLocaleDateString('pt-BR')}` : ''}</p>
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
let F = {}; let auth, db, storage, functions, verifier, confirmation;
const unsubs = [];

async function boot() {
  if (!firebaseConfig.apiKey || firebaseConfig.apiKey === 'COLE_AQUI') { S.step = 'config'; render(); return; }
  try {
    const [a, au, fs, st, fn] = await Promise.all(['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js', 'firebase-storage.js', 'firebase-functions.js'].map((m) => import(SDK + m)));
    F = { ...a, ...au, ...fs, ...st, ...fn };
    const fapp = F.initializeApp(firebaseConfig);
    auth = F.getAuth(fapp); auth.languageCode = 'pt';
    db = F.getFirestore(fapp); storage = F.getStorage(fapp); functions = F.getFunctions(fapp, FUNCTIONS_REGION);
    F.onAuthStateChanged(auth, onAuth);
  } catch (e) {
    console.error(e); S.step = 'error'; S.error = 'Verifique sua conexão com a internet.'; render();
  }
}

async function onAuth(user) {
  stopListeners();
  if (!user) { Object.assign(S, { step: 'login', uid: null, me: null, priv: null, codeSent: false, busy: false, sheet: null, view: 'home' }); render(); return; }
  S.step = 'loading'; S.uid = user.uid; S.busy = false; S.codeSent = false; render();
  try {
    const privRef = F.doc(db, 'users_private', user.uid);
    const privSnap = await F.getDoc(privRef);
    if (!privSnap.exists()) await F.setDoc(privRef, { firstAccessAt: F.serverTimestamp(), lastLoginAt: F.serverTimestamp() });
    else await F.updateDoc(privRef, { lastLoginAt: F.serverTimestamp() });
    const priv = privSnap.data() || {};
    const digits = (user.phoneNumber || '').replace(/\D/g, '').slice(2);
    S.priv = { ...priv, firstAccessAt: millis(priv.firstAccessAt) || Date.now(), phoneMasked: digits ? `+55 ${maskBR(digits).replace(/\d(?=\d{4})/g, '•')}` : '' };
    const meSnap = await F.getDoc(F.doc(db, 'users', user.uid));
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
  return { uid, name: d.name || '', bio: d.bio || '', tags: d.tags || [], rooms: d.rooms || [], photoURL: d.photoURL || null, videoURL: d.videoURL || null,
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
    const q = F.query(F.collection(db, 'presence'), F.where('rooms', 'array-contains', r.id), F.orderBy('lastSeen', 'desc'), F.limit(80));
    unsubs.push(F.onSnapshot(q, (s) => {
      S.presence[r.id] = s.docs.map((d) => ({ uid: d.id, lastSeen: millis(d.data({ serverTimestamps: 'estimate' }).lastSeen) }));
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
    'auth/invalid-phone-number': 'Número inválido. Use DDD + número.',
    'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos.',
    'auth/invalid-verification-code': 'Código incorreto. Confira o SMS.',
    'auth/code-expired': 'O código expirou. Peça um novo.',
    'auth/quota-exceeded': 'Limite de SMS do projeto atingido. Tente mais tarde.',
    'auth/captcha-check-failed': 'A verificação de segurança falhou. Recarregue a página.',
    'auth/unauthorized-domain': 'Este endereço não está autorizado no Firebase (Authentication › Configurações › Domínios autorizados).',
    'auth/operation-not-allowed': 'O login por telefone não está ativado no Firebase.',
    'auth/billing-not-enabled': 'O projeto Firebase precisa estar no plano Blaze para enviar SMS.',
    'auth/requires-recent-login': 'Por segurança, saia, entre de novo e tente outra vez.',
    'auth/network-request-failed': 'Sem conexão com a internet.',
    'permission-denied': 'Sem permissão. As regras do Firestore foram publicadas?',
    'failed-precondition': 'Falta criar um índice no Firestore (veja COMO-PUBLICAR.md).',
    'unavailable': 'Sem conexão com o servidor.',
  };
  if (c.startsWith('functions/')) return e.message || 'Não foi possível agora.';
  return map[c] || map[c.replace(/^firestore\//, '')] || e?.message || 'Algo deu errado.';
}

// ───────────── uploads ─────────────
function upload(path, blob, contentType, label) {
  return new Promise((resolve, reject) => {
    const task = F.uploadBytesResumable(F.ref(storage, path), blob, { contentType });
    $('#upWrap') && ($('#upWrap').style.display = 'block'); $('#upLbl') && ($('#upLbl').textContent = label);
    task.on('state_changed', (s) => { const b = $('#upBar'); if (b) b.style.width = Math.round((s.bytesTransferred / s.totalBytes) * 100) + '%'; },
      reject, async () => resolve((await F.getDownloadURL(task.snapshot.ref)) + '&v=' + Date.now()));
  });
}
function resizeImage(file, size = 640) {
  return new Promise((resolve, reject) => {
    const img = new Image(); img.onerror = () => reject(new Error('Imagem inválida'));
    img.onload = () => {
      const s = Math.min(img.width, img.height); const c = document.createElement('canvas'); c.width = c.height = size;
      c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('Falha ao processar a imagem'))), 'image/jpeg', 0.85);
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(file);
  });
}
function videoDuration(file) {
  return new Promise((resolve) => {
    const v = document.createElement('video'); v.preload = 'metadata';
    v.onloadedmetadata = () => { resolve(v.duration); URL.revokeObjectURL(v.src); };
    v.onerror = () => resolve(NaN); v.src = URL.createObjectURL(file);
  });
}

// ════════════════════════════════════════════════════════════════
//  AÇÕES
// ════════════════════════════════════════════════════════════════
const A = {
  reload() { location.reload(); },
  async sendCode() {
    const digits = ($('#tel').value || '').replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 11) return toast('Informe DDD + número, ex.: 11 91234-5678.');
    S.busy = true; render();
    try {
      verifier ||= new F.RecaptchaVerifier(auth, 'recaptcha', { size: 'invisible' });
      confirmation = await F.signInWithPhoneNumber(auth, '+55' + digits, verifier);
      S.codeSent = true; S.busy = false; render(); setTimeout(() => $('#otp')?.focus(), 50);
      toast('Código enviado por SMS para (' + digits.slice(0, 2) + ') ' + digits.slice(2));
    } catch (e) {
      console.error(e); S.busy = false;
      try { verifier?.clear(); } catch {} verifier = null; $('#recaptcha').innerHTML = '';
      toast(friendly(e), 5000);
    }
  },
  changePhone() { S.codeSent = false; confirmation = null; render(); },
  async verify() {
    const code = ($('#otp').value || '').trim();
    if (!/^\d{6}$/.test(code)) return toast('Digite os 6 dígitos do SMS.');
    S.busy = true; render();
    try { await confirmation.confirm(code); /* onAuth assume daqui */ }
    catch (e) { S.busy = false; toast(friendly(e)); }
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
  rmVideo() { S.draft.removeVideo = true; S.draft.videoFile = null; S.draft.videoPreview = null; render(); },
  toggleRoom(el) { const id = el.dataset.id; const r = S.draft.rooms; const i = r.indexOf(id); i >= 0 ? r.splice(i, 1) : r.push(id); render(); },
  async saveProfile() {
    const d = S.draft; const err = (m) => { $('#pErr').textContent = m; $('#pErr').scrollIntoView({ block: 'center' }); };
    const name = $('#pName').value.trim(), bio = $('#pBio').value.trim(), wa = $('#pWa').checked;
    if (name.length < 2) return err('O nome precisa ter pelo menos 2 letras.');
    if (!d.photoBlob && !d.photoURL) return err('Coloque uma foto: é ela que as pessoas veem nas salas.');
    if (!d.rooms.length) return err('Escolha pelo menos uma sala para aparecer.');
    if (profane([name, bio, ...d.tags].join(' '))) return err('Nome, bio ou interesses com termos não permitidos.');
    S.busy = true; render();
    try {
      let photoURL = d.photoURL, videoURL = d.removeVideo ? null : d.videoURL;
      if (d.photoBlob) photoURL = await upload(`avatars/${S.uid}.jpg`, d.photoBlob, 'image/jpeg', 'Enviando foto…');
      if (d.removeVideo && S.me?.videoURL) await F.deleteObject(F.ref(storage, `videos/${S.uid}/perfil`)).catch(() => {});
      if (d.videoFile) videoURL = await upload(`videos/${S.uid}/perfil`, d.videoFile, d.videoFile.type || 'video/mp4', 'Enviando vídeo…');
      const data = { name, bio, tags: d.tags, rooms: d.rooms, whatsappDirect: wa, photoURL, videoURL, updatedAt: F.serverTimestamp() };
      const first = !S.me;
      if (first) Object.assign(data, { createdAt: F.serverTimestamp(), hidden: false });
      await F.setDoc(F.doc(db, 'users', S.uid), data, { merge: true });
      S.me = { ...(S.me || {}), ...data, uid: S.uid, createdAt: S.me?.createdAt || Date.now(), hidden: S.me?.hidden || false };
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
    const u = el.dataset.u;
    const win = window.open('', '_blank'); // abre já no toque para não ser bloqueado
    S.busy = true; render();
    try {
      const res = await F.httpsCallable(functions, 'abrirWhatsApp')({ targetUid: u });
      if (win) win.location.href = res.data.url; else location.href = res.data.url;
    } catch (e) { win?.close(); toast(friendly(e), 4500); }
    finally { S.busy = false; render(); }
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
    try {
      const user = auth.currentUser; stopListeners();
      await Promise.allSettled([F.deleteObject(F.ref(storage, `avatars/${S.uid}.jpg`)), F.deleteObject(F.ref(storage, `videos/${S.uid}/perfil`))]);
      await Promise.allSettled([F.deleteDoc(F.doc(db, 'users', S.uid)), F.deleteDoc(F.doc(db, 'presence', S.uid))]);
      await F.deleteUser(user); // a Cloud Function apaga o que sobrar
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
  if (e.target.id === 'tel') { const d = e.target.value.replace(/\D/g, ''); e.target.value = maskBR(d); }
});
app.addEventListener('change', async (e) => {
  if (e.target.id === 't1' || e.target.id === 't2') $('#acceptTerms').disabled = !($('#t1').checked && $('#t2').checked);
  if (e.target.id === 'photo' && e.target.files[0]) {
    try { const blob = await resizeImage(e.target.files[0]); S.draft.photoBlob = blob; S.draft.photoPreview = URL.createObjectURL(blob); render(); }
    catch (err) { toast(err.message); }
  }
  if (e.target.id === 'video' && e.target.files[0]) {
    const f = e.target.files[0];
    if (f.size > MAX_VIDEO_MB * 1024 * 1024) return toast(`O vídeo precisa ter até ${MAX_VIDEO_MB} MB.`);
    const dur = await videoDuration(f);
    if (!(dur > 0)) return toast('Não consegui ler esse vídeo. Tente MP4.');
    if (dur > MAX_VIDEO_S + 0.5) return toast(`O vídeo precisa ter até ${MAX_VIDEO_S} segundos (este tem ${Math.round(dur)}).`);
    S.draft.videoFile = f; S.draft.videoPreview = URL.createObjectURL(f); S.draft.removeVideo = false; render();
  }
});
app.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  if (e.target.id === 'tel') A.sendCode();
  if (e.target.id === 'otp') A.verify();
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
