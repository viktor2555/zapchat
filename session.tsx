import { createContext, useContext } from 'react';
import { Presence, PublicProfile, RoomId } from './types';

export interface Session {
  uid: string;
  profile: PublicProfile;
  setProfile: (p: PublicProfile) => void;
  firstAccessAt: number;
  blocked: Set<string>;
  /** presença por sala, atualizada em tempo real */
  presence: Partial<Record<RoomId, Presence[]>>;
  loadedRooms: Partial<Record<RoomId, boolean>>;
  /** cache de perfis públicos */
  users: Record<string, PublicProfile | null>;
  loadUser: (uid: string, force?: boolean) => void;
}

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const s = useContext(SessionContext);
  if (!s) throw new Error('useSession precisa estar dentro de <SessionContext.Provider>');
  return s;
}

export function ago(ms: number): string {
  if (!ms) return '';
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return 'agora';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  return `há ${Math.floor(s / 86400)} d`;
}

export const sinceLabel = (ms: number) =>
  ms ? new Date(ms).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }) : '';
