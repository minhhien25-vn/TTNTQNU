import { useCallback, useEffect, useRef, useState } from 'react';
import type { DirectoryUser, OnlineStats, RoomInviteEvent, ServerMessage } from '../game/protocol';
import { unpackSnakeStateFromWire } from '../game/snake';
import { soundEngine } from '../utils/sound';
import type {
  AIDifficulty,
  GameId,
  MatchmakingStatus,
  ReactionEvent,
  RoomConfig,
  RoomSnapshot,
  UserProfile,
} from '../game/types';

export type { OnlineStats };

const DEFAULT_ONLINE: OnlineStats = {
  total: 1,
  byGame: { caro: 0, connect4: 0, typing: 0, minesweeper: 0, snake: 0, quiz: 0 },
};

export function useSocketClient(
  profile: UserProfile | null,
  authToken: string | null,
  onAuthError?: () => void
) {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const profileRef = useRef<UserProfile | null>(profile);
  profileRef.current = profile;
  const authTokenRef = useRef<string | null>(authToken);
  authTokenRef.current = authToken;
  const onAuthErrorRef = useRef<(() => void) | undefined>(onAuthError);
  onAuthErrorRef.current = onAuthError;

  const [connected, setConnected] = useState(false);
  const [sessionReplaced, setSessionReplaced] = useState(false);
  const [connectNonce, setConnectNonce] = useState(0);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);
  const [onlineStats, setOnlineStats] = useState<OnlineStats>(DEFAULT_ONLINE);
  const [usersDirectory, setUsersDirectory] = useState<DirectoryUser[]>([]);
  const [totalRegistered, setTotalRegistered] = useState<number>(0);
  const [incomingInvites, setIncomingInvites] = useState<RoomInviteEvent[]>([]);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [matchmaking, setMatchmaking] = useState<MatchmakingStatus>({
    searching: false,
    gameId: null,
    foundCount: 0,
    neededCount: 2,
    elapsedSec: 0,
  });
  const [reactions, setReactions] = useState<ReactionEvent[]>([]);
  const [toastError, setToastError] = useState<string | null>(null);

  const sendRaw = useCallback((type: string, payload?: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify({ type, payload }));
    return true;
  }, []);

  useEffect(() => {
    if (!profile || !authToken) return;

    let cancelled = false;
    let stopReconnect = false;
    let attempt = 0;
    setSessionReplaced(false);

    const connect = () => {
      if (cancelled || stopReconnect) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        attempt = 0;
        setConnected(true);
        setSessionReplaced(false);
        const token = authTokenRef.current;
        if (token) {
          ws.send(
            JSON.stringify({
              type: 'hello',
              payload: { token },
            })
          );
        }
        // Start ping loop
        if (pingTimerRef.current) clearInterval(pingTimerRef.current);
        const sendPing = () => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping', payload: { clientTs: Date.now() } }));
          }
        };
        sendPing();
        pingTimerRef.current = setInterval(sendPing, 4000);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as ServerMessage;
          if (msg.type === 'pong') {
            setPingMs(Math.max(1, Date.now() - msg.payload.clientTs));
          } else if (msg.type === 'online_stats') {
            setOnlineStats(msg.payload);
          } else if (msg.type === 'users_directory') {
            setUsersDirectory(msg.payload.users);
            setTotalRegistered(msg.payload.totalRegistered ?? msg.payload.users.length);
          } else if (msg.type === 'room_invite_received') {
            const inv = msg.payload;
            soundEngine.playPaperTap(1.25);
            setIncomingInvites((prev) => {
              const filtered = prev.filter((x) => x.roomCode !== inv.roomCode || x.fromUserId !== inv.fromUserId);
              return [...filtered.slice(-3), inv];
            });
          } else if (msg.type === 'room_state') {
            const rawSnap = msg.payload;
            const snap =
              rawSnap.gameId === 'snake' && rawSnap.gameState
                ? { ...rawSnap, gameState: unpackSnakeStateFromWire(rawSnap.gameState) }
                : rawSnap;
            if (typeof snap.serverTime === 'number' && Number.isFinite(snap.serverTime)) {
              setClockOffsetMs(snap.serverTime - Date.now());
            }
            setRoom(snap);
          } else if (msg.type === 'matchmaking_status') {
            setMatchmaking(msg.payload);
          } else if (msg.type === 'matchmaking_matched') {
            setMatchmaking({
              searching: false,
              gameId: null,
              foundCount: 0,
              neededCount: 2,
              elapsedSec: 0,
            });
          } else if (msg.type === 'room_reaction') {
            setReactions((prev) => [...prev.slice(-8), msg.payload]);
          } else if (msg.type === 'error') {
            setToastError(msg.payload.message);
          } else if (msg.type === 'auth_error') {
            stopReconnect = true;
            if (msg.payload?.message) setToastError(msg.payload.message);
            setRoom(null);
            onAuthErrorRef.current?.();
          } else if (msg.type === 'kicked') {
            setRoom(null);
            setToastError(msg.payload.message);
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = (ev) => {
        setConnected(false);
        if (pingTimerRef.current) {
          clearInterval(pingTimerRef.current);
          pingTimerRef.current = null;
        }
        if (ev.code === 4000) {
          stopReconnect = true;
          setSessionReplaced(true);
          setToastError('Tài khoản đã được đăng nhập ở một tab hoặc thiết bị khác.');
          return;
        }
        if (!cancelled && !stopReconnect) {
          const delay = Math.min(4000, 600 * Math.pow(1.6, attempt));
          attempt += 1;
          reconnectTimerRef.current = setTimeout(connect, delay);
        }
      };

      ws.onerror = () => {
        // handled by onclose
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (pingTimerRef.current) clearInterval(pingTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [profile?.id, authToken, connectNonce]);

  const reconnectNow = useCallback(() => {
    setSessionReplaced(false);
    setConnectNonce((n) => n + 1);
  }, []);

  // Auto-clear toast errors
  useEffect(() => {
    if (!toastError) return;
    const t = setTimeout(() => setToastError(null), 4200);
    return () => clearTimeout(t);
  }, [toastError]);

  const createRoom = useCallback(
    (gameId: GameId, configOverrides?: Partial<RoomConfig>) => {
      sendRaw('room_create', { gameId, configOverrides });
    },
    [sendRaw]
  );

  const joinRoom = useCallback(
    (code: string) => {
      sendRaw('room_join', { code });
    },
    [sendRaw]
  );

  const leaveRoom = useCallback(() => {
    sendRaw('room_leave');
    setRoom(null);
    setReactions([]);
  }, [sendRaw]);

  const updateConfig = useCallback(
    (config: Partial<RoomConfig>) => {
      sendRaw('room_update_config', { config });
    },
    [sendRaw]
  );

  const addBot = useCallback(
    (difficulty: AIDifficulty) => {
      sendRaw('room_add_bot', { difficulty });
    },
    [sendRaw]
  );

  const kickPlayer = useCallback(
    (playerId: string) => {
      sendRaw('room_kick', { playerId });
    },
    [sendRaw]
  );

  const toggleReady = useCallback(() => {
    sendRaw('room_toggle_ready');
  }, [sendRaw]);

  const startGame = useCallback(() => {
    sendRaw('room_start');
  }, [sendRaw]);

  const sendGameAction = useCallback(
    (payload: Record<string, unknown>) => {
      sendRaw('game_action', payload);
    },
    [sendRaw]
  );

  const voteRematch = useCallback(() => {
    sendRaw('room_rematch_vote');
  }, [sendRaw]);

  const backToLobby = useCallback(() => {
    sendRaw('room_back_lobby');
  }, [sendRaw]);

  const sendReaction = useCallback(
    (label: string) => {
      sendRaw('room_reaction', { label });
    },
    [sendRaw]
  );

  const invitePlayer = useCallback(
    (targetUserId: string) => {
      sendRaw('room_invite', { targetUserId });
    },
    [sendRaw]
  );

  const dismissInvite = useCallback((inviteId: string) => {
    setIncomingInvites((prev) => prev.filter((x) => x.id !== inviteId));
  }, []);

  const joinMatchmaking = useCallback(
    (gameId: GameId, configOverrides?: Partial<RoomConfig>) => {
      sendRaw('matchmaking_join', { gameId, configOverrides });
    },
    [sendRaw]
  );

  const cancelMatchmaking = useCallback(() => {
    sendRaw('matchmaking_cancel');
    setMatchmaking({
      searching: false,
      gameId: null,
      foundCount: 0,
      neededCount: 2,
      elapsedSec: 0,
    });
  }, [sendRaw]);

  return {
    connected,
    sessionReplaced,
    reconnectNow,
    pingMs,
    clockOffsetMs,
    onlineStats,
    usersDirectory,
    totalRegistered,
    incomingInvites,
    room,
    matchmaking,
    reactions,
    toastError,
    clearError: () => setToastError(null),
    createRoom,
    joinRoom,
    leaveRoom,
    updateConfig,
    addBot,
    kickPlayer,
    toggleReady,
    startGame,
    sendGameAction,
    voteRematch,
    backToLobby,
    sendReaction,
    invitePlayer,
    dismissInvite,
    joinMatchmaking,
    cancelMatchmaking,
  };
}
