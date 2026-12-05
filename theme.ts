// Zapchat: branco + rosa (sem nada que lembre o WhatsApp)
export const colors = {
  bg: '#FFFFFF',
  surface: '#F2F2F4',
  surfaceAlt: '#E9E9EC',
  border: '#E5E5EA',
  text: '#1C1C1E',
  textMuted: '#6E6E73',
  textDim: '#8E8E93',
  accent: '#D93451',      // botões (contraste AA com texto branco)
  accentBright: '#FF4D67', // detalhes: sublinhado de abas, FAB, pontos
  accentDark: '#B8243F',
  accentSoft: '#FFF0F2',
  onAccent: '#FFFFFF',
  bubbleMine: '#FFE3E8',
  bubbleOther: '#F2F2F4',
  danger: '#D93451',
  online: '#FF4D67',
  overlay: 'rgba(28,28,30,0.35)',
};

export const TAGLINE = 'Bate-papo interativo. Encontre pessoas e se conecte.';

export const radius = { sm: 8, md: 14, lg: 20, pill: 999 };

// Paleta pastel dos anéis de avatar (inspirada no HTML de referência)
const RING_COLORS = ['#FDBA74', '#BEF264', '#FCD34D', '#A5B4FC', '#CBD5E1', '#FDA4AF', '#D8B4FE', '#6EE7B7', '#F9A8D4'];

export function colorFromString(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return RING_COLORS[Math.abs(h) % RING_COLORS.length];
}
