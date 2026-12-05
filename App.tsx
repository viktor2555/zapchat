import React, { Component, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { DefaultTheme, NavigationContainer, Theme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import auth, { FirebaseAuthTypes } from '@react-native-firebase/auth';

import { colors } from './src/theme';
import { HEARTBEAT_MS, Presence, PublicProfile, ROOMS, RoomId, TERMS_VERSION } from './src/types';
import { Session, SessionContext } from './src/session';
import {
  acceptTerms, beat, errorMessage, getProfile, registerAccess, signOut, subscribeBlocked, subscribeRoom,
} from './src/services/firebase';
import { LoginScreen } from './src/screens/LoginScreen';
import { TermsScreen } from './src/screens/TermsScreen';
import { RoomsScreen } from './src/screens/RoomsScreen';
import { RoomScreen } from './src/screens/RoomScreen';
import { ProfileEditor } from './src/components/ProfileModal';

export type RootStackParamList = {
  Rooms: undefined;
  Room: { roomId: RoomId };
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const navTheme: Theme = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: colors.bg, card: colors.bg, primary: colors.accent, text: colors.text, border: colors.border } };

type Boot =
  | { stage: 'loading' }
  | { stage: 'error'; message: string }
  | { stage: 'signedOut' }
  | { stage: 'terms'; user: FirebaseAuthTypes.User; firstAccessAt: number }
  | { stage: 'setup'; user: FirebaseAuthTypes.User; firstAccessAt: number }
  | { stage: 'ready'; user: FirebaseAuthTypes.User; firstAccessAt: number; profile: PublicProfile };

export default function App() {
  const [boot, setBoot] = useState<Boot>({ stage: 'loading' });
  const [retry, setRetry] = useState(0);

  // A sessão do Firebase fica salva no aparelho: depois do primeiro acesso,
  // quem abre o app já entra direto, sem novo SMS.
  useEffect(() => auth().onAuthStateChanged(async (user) => {
    if (!user) { setBoot({ stage: 'signedOut' }); return; }
    setBoot({ stage: 'loading' });
    try {
      const [priv, profile] = await Promise.all([registerAccess(user.uid), getProfile(user.uid)]);
      if (priv.termsVersion < TERMS_VERSION) setBoot({ stage: 'terms', user, firstAccessAt: priv.firstAccessAt });
      else if (!profile) setBoot({ stage: 'setup', user, firstAccessAt: priv.firstAccessAt });
      else setBoot({ stage: 'ready', user, firstAccessAt: priv.firstAccessAt, profile });
    } catch (e) {
      console.warn('[boot]', e);
      setBoot({ stage: 'error', message: errorMessage(e) });
    }
  }), [retry]);

  let content: ReactNode;
  switch (boot.stage) {
    case 'loading':
      content = <View style={styles.center}><ActivityIndicator size="large" color={colors.accent} /></View>;
      break;
    case 'error':
      content = (
        <View style={styles.center}>
          <Text style={styles.errorText}>{boot.message}</Text>
          <Pressable style={styles.btn} onPress={() => setRetry((n) => n + 1)}><Text style={styles.btnText}>Tentar novamente</Text></Pressable>
          <Pressable onPress={signOut}><Text style={{ color: colors.textMuted, marginTop: 12 }}>Sair</Text></Pressable>
        </View>
      );
      break;
    case 'signedOut':
      content = <LoginScreen />;
      break;
    case 'terms': {
      const { user, firstAccessAt } = boot;
      content = (
        <TermsScreen
          onAccept={async () => {
            await acceptTerms(user.uid);
            const profile = await getProfile(user.uid);
            setBoot(profile ? { stage: 'ready', user, firstAccessAt, profile } : { stage: 'setup', user, firstAccessAt });
          }}
          onDecline={signOut}
        />
      );
      break;
    }
    case 'setup': {
      const { user, firstAccessAt } = boot;
      content = <SetupScreen uid={user.uid} onSaved={(profile) => setBoot({ stage: 'ready', user, firstAccessAt, profile })} />;
      break;
    }
    case 'ready':
      content = <Ready boot={boot} onProfile={(profile) => setBoot({ ...boot, profile })} />;
      break;
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <ErrorBoundary>{content}</ErrorBoundary>
    </SafeAreaProvider>
  );
}

function SetupScreen({ uid, onSaved }: { uid: string; onSaved: (p: PublicProfile) => void }) {
  const insets = useSafeAreaInsets();
  return <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 12 }}><ProfileEditor uid={uid} me={null} setupMode onSaved={onSaved} /></View>;
}

/** App logado: presença, salas em tempo real, bloqueios e cache de perfis */
function Ready({ boot, onProfile }: { boot: Extract<Boot, { stage: 'ready' }>; onProfile: (p: PublicProfile) => void }) {
  const { user, profile, firstAccessAt } = boot;
  const [blocked, setBlocked] = useState<Set<string>>(new Set());
  const [presence, setPresence] = useState<Partial<Record<RoomId, Presence[]>>>({});
  const [loadedRooms, setLoadedRooms] = useState<Partial<Record<RoomId, boolean>>>({});
  const [users, setUsers] = useState<Record<string, PublicProfile | null>>({ [user.uid]: profile });
  const loading = useRef(new Set<string>());

  // sinal de vida a cada minuto enquanto o app está aberto
  const roomsKey = profile.rooms.join(',');
  useEffect(() => {
    const send = () => beat(user.uid, profile.rooms);
    send();
    const t = setInterval(() => AppState.currentState === 'active' && send(), HEARTBEAT_MS);
    const sub = AppState.addEventListener('change', (st) => st === 'active' && send());
    return () => { clearInterval(t); sub.remove(); };
  }, [user.uid, roomsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => subscribeBlocked(user.uid, setBlocked), [user.uid]);

  useEffect(() => {
    const unsubs = ROOMS.map((r) => subscribeRoom(
      r.id,
      (list) => { setPresence((p) => ({ ...p, [r.id]: list })); setLoadedRooms((l) => ({ ...l, [r.id]: true })); },
      (e) => { console.warn('[sala]', r.id, e); setLoadedRooms((l) => ({ ...l, [r.id]: true })); },
    ));
    return () => unsubs.forEach((u) => u());
  }, []);

  const usersRef = useRef(users);
  usersRef.current = users;
  const loadUser = useCallback((uid: string, force = false) => {
    if (loading.current.has(uid) || (!force && uid in usersRef.current)) return;
    loading.current.add(uid);
    getProfile(uid)
      .then((p) => setUsers((u) => ({ ...u, [uid]: p })))
      .catch(() => setUsers((u) => (uid in u ? u : { ...u, [uid]: null })))
      .finally(() => loading.current.delete(uid));
  }, []);

  const session: Session = useMemo(() => ({
    uid: user.uid, profile, firstAccessAt, blocked, presence, loadedRooms, users, loadUser,
    setProfile: (p) => { onProfile(p); setUsers((u) => ({ ...u, [p.uid]: p })); },
  }), [user.uid, profile, firstAccessAt, blocked, presence, loadedRooms, users, loadUser, onProfile]);

  return (
    <SessionContext.Provider value={session}>
      <NavigationContainer theme={navTheme}>
        <Stack.Navigator screenOptions={{ headerShown: false, animation: 'slide_from_right', contentStyle: { backgroundColor: colors.bg } }}>
          <Stack.Screen name="Rooms" component={RoomsScreen} />
          <Stack.Screen name="Room" component={RoomScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </SessionContext.Provider>
  );
}

/** Captura erros de tela para o app não fechar com tela branca */
class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: unknown) { console.error('[ErrorBoundary]', error, info); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>Algo inesperado aconteceu.</Text>
        <Pressable style={styles.btn} onPress={() => this.setState({ error: null })}><Text style={styles.btnText}>Recarregar</Text></Pressable>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  center: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  errorText: { color: colors.text, textAlign: 'center', fontSize: 15 },
  btn: { backgroundColor: colors.accent, paddingHorizontal: 22, paddingVertical: 12, borderRadius: 999 },
  btnText: { color: colors.onAccent, fontWeight: '800' },
});
