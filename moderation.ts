/**
 * Filtro de palavras ofensivas (cliente). É a primeira barreira, mas pode ser
 * burlado: a Cloud Function `moderarPerfil` aplica a mesma regra no servidor.
 * Em produção, carregue a lista via Remote Config para atualizar sem novo build.
 *
 * Comparação por PALAVRA inteira (não substring) para evitar falsos positivos
 * como "computador" (contém "puta").
 */
const BLOCKLIST = [
  'porra', 'caralho', 'merda', 'puta', 'putaria', 'fdp', 'filhodaputa', 'arrombado',
  'arrombada', 'cuzao', 'buceta', 'vagabunda', 'vadia', 'otario', 'babaca', 'foder',
  'fodase', 'piranha', 'xoxota', 'desgracado', 'escroto', 'fuck', 'shit', 'bitch',
];

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's' };

export function normalize(word: string): string {
  return word
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[013457@$]/g, (c) => LEET[c] ?? c)
    .replace(/[^a-z]/g, '')
    .replace(/(.)\1+/g, '$1'); // "porrrra" -> "pora"
}

const BLOCKSET = new Set(BLOCKLIST.map(normalize));

/** Palavras do texto + sequências de letras soltas ("p o r r a", "p.o.r.r.a") */
function candidateTokens(text: string): string[] {
  const raw = text.split(/[\s]+/).filter(Boolean);
  const tokens: string[] = [];
  let run = '';
  for (const piece of raw) {
    const parts = piece.split(/[._\-*]+/).filter(Boolean);
    if (parts.length > 2 && parts.every((p) => p.length === 1)) tokens.push(parts.join(''));
    for (const p of parts) {
      tokens.push(p);
      if (p.length === 1) run += p;
      else { if (run.length > 2) tokens.push(run); run = ''; }
    }
  }
  if (run.length > 2) tokens.push(run);
  return tokens;
}

export function containsProfanity(text: string): boolean {
  return candidateTokens(text).some((t) => BLOCKSET.has(normalize(t)));
}

/** Mascara palavras ofensivas mantendo o resto do texto (defesa na exibição) */
export function censor(text: string): string {
  return text.replace(/\S+/g, (w) => (BLOCKSET.has(normalize(w)) ? w[0] + '*'.repeat(Math.max(w.length - 1, 2)) : w));
}

export function validateRoomName(name: string): string | null {
  const n = name.trim();
  if (n.length < 3) return 'O nome precisa ter pelo menos 3 caracteres.';
  if (n.length > 40) return 'O nome pode ter no máximo 40 caracteres.';
  if (!/^[\p{L}\p{N}\s\-#&'.!?]+$/u.test(n)) return 'Use apenas letras, números e pontuação simples.';
  if (containsProfanity(n)) return 'Esse nome contém termos não permitidos.';
  return null;
}

export function validateTag(tag: string): string | null {
  const t = tag.trim();
  if (!t) return 'Tag vazia.';
  if (t.length > 20) return 'Cada tag pode ter até 20 caracteres.';
  if (containsProfanity(t)) return 'Essa tag contém termos não permitidos.';
  return null;
}
