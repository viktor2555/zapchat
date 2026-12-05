export type RoomTopic = 'tech' | 'cidades' | 'musica' | 'geral';
export type RoomId = 'esquina' | 'varanda' | 'sofa' | 'cama';

export interface Room { id: RoomId; name: string; topic: RoomTopic; desc: string }

/** Salas fixas (as mesmas da versão web e das regras do Firestore) */
export const ROOMS: Room[] = [
  { id: 'esquina', name: 'Esquina da Rede', topic: 'tech', desc: 'Tecnologia, apps e internet' },
  { id: 'varanda', name: 'Varanda', topic: 'cidades', desc: 'Papo de vizinho, cidade e rolês' },
  { id: 'sofa', name: 'Sofá', topic: 'musica', desc: 'Música, séries e filmes' },
  { id: 'cama', name: 'Cama', topic: 'geral', desc: 'Conversa íntima e confidencial' },
];

export const TOPIC_COLORS: Record<RoomTopic, [string, string]> = {
  tech: ['#A5B4FC', '#4F46E5'],
  cidades: ['#BEF264', '#4D7C0F'],
  musica: ['#FCD34D', '#B45309'],
  geral: ['#FDA4AF', '#BE123C'],
};
export const TOPIC_ICONS: Record<RoomTopic, string> = {
  tech: 'wifi', cidades: 'home-outline', musica: 'tv-outline', geral: 'bed-outline',
};

export interface PublicProfile {
  uid: string;
  name: string;
  bio: string;
  tags: string[];
  rooms: RoomId[];
  photoURL: string | null;
  videoURL: string | null;
  /** Pode ser chamado direto no WhatsApp */
  whatsappDirect: boolean;
  hidden: boolean;
  createdAt: number;
}

export interface Presence { uid: string; lastSeen: number }

/** O que o formulário de perfil envia para salvar */
export interface ProfileInput {
  name: string;
  bio: string;
  tags: string[];
  rooms: RoomId[];
  whatsappDirect: boolean;
  /** Novo arquivo local escolhido, ou undefined para manter */
  photoUri?: string;
  videoUri?: string;
  removeVideo?: boolean;
}

export const REPORT_REASONS = ['Perfil falso', 'Spam ou golpe', 'Assédio ou ameaça', 'Conteúdo sexual', 'Discurso de ódio', 'Menor de idade', 'Outro motivo'];

export const TERMS_VERSION = 1;
export const ONLINE_MS = 3 * 60_000;
export const RECENT_MS = 24 * 3600_000;
export const HEARTBEAT_MS = 60_000;
export const MAX_VIDEO_S = 30;
export const FUNCTIONS_REGION = 'southamerica-east1';
