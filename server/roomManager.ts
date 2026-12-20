import { WebSocket } from 'ws';
import { pickCaroAIMove, type CaroState } from '../src/game/caro.ts';
import { pickConnect4AIMove, type Connect4State } from '../src/game/connect4.ts';
import {
  applyPlayerGameAction,
  buildMatchRankings,
  createInitialGameState,
  getMatchmakingConfigKey,
  getMinesweeperWinReason,
  getQuizWinReason,
  getSnakeWinReason,
  getTypingWinReason,
  isValidGameId,
  sanitizeRoomConfig,
} from '../src/game/matchController.ts';
import { stepMinesweeperBot, type MinesweeperGameState } from '../src/game/minesweeper.ts';
import type {
  AnyGameState,
  DirectoryUser,
  OnlineStats,
  RoomInviteEvent,
  ServerMessage,
} from '../src/game/protocol.ts';
import {
  advanceQuizQuestion,
  getQuizBotPlan,
  getQuizQuestionKey,
  QUIZ_FIXED_POOL_SIZE,
  resolveQuizRound,
  type QuizBattleState,
} from '../src/game/quiz.ts';
import { generateRoomCode } from '../src/game/rng.ts';
import {
  packSnakeStateForWire,
  pickSnakeAIDir,
  setSnakeDirection,
  stepSnakeTick,
  type SnakeBattleState,
} from '../src/game/snake.ts';
import {
  GAME_CATALOG,
  getDefaultConfig,
  type AIDifficulty,
  type GameId,
  type MatchResultSummary,
  type ReactionEvent,
  type RoomConfig,
  type RoomPlayer,
  type RoomSnapshot,
} from '../src/game/types.ts';
import { EN_PASSAGES, stepTypingBot, type TypingRaceState } from '../src/game/typing.ts';
import type { AuthStore, StoredUser } from './authStore.ts';
import { SlidingWindowRateLimiter } from './rateLimit.ts';

const BOT_NAMES = [
  'Bot Mực',
  'Bot Giấy',
  'Bot Thước',
  'Bot Compa',
  'Bot Bút Chì',
  'Bot Nháp',
  'Bot Kẻ Ô',
];

const RECONNECT_GRACE_MS = 20_000;
const MULTIPLAYER_QUICKMATCH_FALLBACK_MS = 8_000;
const DEFAULT_DIRECTORY_THROTTLE_MS = 250;

export interface RoomManagerOptions {
  reconnectGraceMs?: number;
  directoryThrottleMs?: number;
}

interface ClientSession {
  ws: WebSocket;
  playerId: string;
  nickname: string;
  avatarId: number;
  roomCode: string | null;
}

interface ServerRoom {
  code: string;
  gameId: GameId;
  hostId: string;
  status: 'lobby' | 'playing' | 'round_end' | 'match_end';
  roundNumber: number;
  config: RoomConfig;
  players: RoomPlayer[];
  gameState: AnyGameState | null;
  result: MatchResultSummary | null;
  tickTimer: ReturnType<typeof setInterval> | null;
  botTimers: Map<string, ReturnType<typeof setTimeout>>;
  disconnectTimers: Map<string, ReturnType<typeof setTimeout>>;
  aiTakeoverOriginals: Map<string, { nickname: string; avatarId: number }>;
  nextRoundTimer: ReturnType<typeof setTimeout> | null;
  quizBotQuestionIdx: number;
  lastTickAt: number;
}

interface MatchmakingTicket {
  playerId: string;
  nickname: string;
  avatarId: number;
  gameId: GameId;
  configKey: string;
  configOverrides: Partial<RoomConfig>;
  joinedAt: number;
}

function sendJson(ws: WebSocket | undefined, payload: ServerMessage): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(payload));
}

function normalizeRoomCode(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  return digits.length > 0 ? digits : raw.trim();
}

export class RoomManager {
  private readonly authStore: AuthStore;
  private readonly reconnectGraceMs: number;
  private readonly directoryThrottleMs: number;
  private readonly clientsByWs = new Map<WebSocket, ClientSession>();
  private readonly clientsByPlayerId = new Map<string, ClientSession>();
  private readonly rooms = new Map<string, ServerRoom>();
  private readonly matchmakingQueue: MatchmakingTicket[] = [];
  private readonly reactionLimiter = new SlidingWindowRateLimiter(4, 5_000);
  private readonly createRoomLimiter = new SlidingWindowRateLimiter(12, 60_000);
  private readonly inviteLimiter = new SlidingWindowRateLimiter(10, 30_000);
  private readonly lobbyActionLimiter = new SlidingWindowRateLimiter(25, 5_000);
  private readonly actionLimiter = new SlidingWindowRateLimiter(45, 1_000);
  private readonly seenTypingByUser = new Map<string, Set<string>>();
  private readonly seenQuizByUser = new Map<string, Set<string>>();
  private matchmakingInterval: ReturnType<typeof setInterval> | null = null;
  private directoryBroadcastTimer: ReturnType<typeof setTimeout> | null = null;
  private lastDirectoryBroadcastAt = 0;
  private lastDirectoryMsg: string | null = null;
  private directorySyncedSockets = new WeakSet<WebSocket>();

  constructor(authStore: AuthStore, opts: RoomManagerOptions = {}) {
    this.authStore = authStore;
    this.reconnectGraceMs = opts.reconnectGraceMs ?? RECONNECT_GRACE_MS;
    this.directoryThrottleMs = opts.directoryThrottleMs ?? DEFAULT_DIRECTORY_THROTTLE_MS;
    this.matchmakingInterval = setInterval(() => this.tickMatchmaking(), 1000);
  }

  public isSocketAuthenticated(ws: WebSocket): boolean {
    return this.clientsByWs.has(ws);
  }

  public dispose(): void {
    if (this.matchmakingInterval) {
      clearInterval(this.matchmakingInterval);
      this.matchmakingInterval = null;
    }
    if (this.directoryBroadcastTimer) {
      clearTimeout(this.directoryBroadcastTimer);
      this.directoryBroadcastTimer = null;
    }
    this.lastDirectoryMsg = null;
    this.directorySyncedSockets = new WeakSet<WebSocket>();
    for (const room of this.rooms.values()) {
      this.clearRoomTimers(room);
      for (const t of room.disconnectTimers.values()) clearTimeout(t);
      room.disconnectTimers.clear();
      room.aiTakeoverOriginals.clear();
    }
    this.rooms.clear();
    this.matchmakingQueue.length = 0;
  }

  public pruneLimiters(): void {
    this.reactionLimiter.prune();
    this.createRoomLimiter.prune();
    this.inviteLimiter.prune();
    this.lobbyActionLimiter.prune();
    this.actionLimiter.prune();
  }

  private collectMergedSeen(
    store: Map<string, Set<string>>,
    players: RoomPlayer[]
  ): Set<string> {
    const merged = new Set<string>();
    for (const p of players) {
      if (p.isBot) continue;
      const seen = store.get(p.id);
      if (!seen) continue;
      for (const item of seen) merged.add(item);
    }
    return merged;
  }

  private recordSeenForHumans(
    store: Map<string, Set<string>>,
    players: RoomPlayer[],
    keys: readonly string[],
    poolSize: number
  ): void {
    for (const p of players) {
      if (p.isBot) continue;
      let seen = store.get(p.id);
      if (!seen) {
        seen = new Set<string>();
        store.set(p.id, seen);
      }
      if (seen.size + keys.length > poolSize) {
        seen.clear();
      }
      for (const k of keys) seen.add(k);
    }
  }

  public getRoomCount(): number {
    return this.rooms.size;
  }

  public getOnlineCounts(): OnlineStats {
    const byGame: Record<GameId, number> = {
      caro: 0,
      connect4: 0,
      typing: 0,
      minesweeper: 0,
      snake: 0,
      quiz: 0,
    };
    for (const r of this.rooms.values()) {
      const humans = r.players.filter((p) => !p.isBot && p.connected).length;
      byGame[r.gameId] += humans;
    }
    for (const t of this.matchmakingQueue) {
      byGame[t.gameId] += 1;
    }
    return { total: this.clientsByPlayerId.size, byGame };
  }

  public getUsersDirectory(): { users: DirectoryUser[]; totalRegistered: number } {
    const allUsers = this.authStore.listAllUsers();
    const list: DirectoryUser[] = allUsers.map((u) => {
      const session = this.clientsByPlayerId.get(u.id);
      const isOnline = Boolean(session && session.ws.readyState === WebSocket.OPEN);
      const room = isOnline && session?.roomCode ? this.rooms.get(session.roomCode) : undefined;
      return {
        id: u.id,
        nickname: isOnline && session ? session.nickname : u.nickname,
        avatarId: isOnline && session ? session.avatarId : u.avatarId,
        online: isOnline,
        inRoom: Boolean(room),
        inMatch: Boolean(room && room.status === 'playing'),
      };
    });

    list.sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      return a.nickname.localeCompare(b.nickname, 'vi');
    });

    return {
      users: list,
      totalRegistered: allUsers.length,
    };
  }

  public broadcastUsersDirectory(): void {
    if (this.directoryBroadcastTimer) return;
    const elapsed = Date.now() - this.lastDirectoryBroadcastAt;
    const delay =
      this.directoryThrottleMs <= 0 || elapsed >= this.directoryThrottleMs
        ? 0
        : this.directoryThrottleMs - elapsed;
    this.directoryBroadcastTimer = setTimeout(() => this.flushUsersDirectory(), delay);
  }

  private flushUsersDirectory(): void {
    this.directoryBroadcastTimer = null;
    if (this.clientsByPlayerId.size === 0) return;
    const msg = JSON.stringify({
      type: 'users_directory',
      payload: this.getUsersDirectory(),
    } satisfies ServerMessage);
    const changed = msg !== this.lastDirectoryMsg;
    if (changed) {
      this.lastDirectoryMsg = msg;
      this.directorySyncedSockets = new WeakSet<WebSocket>();
    }
    let sentAny = false;
    for (const session of this.clientsByPlayerId.values()) {
      if (
        session.ws.readyState === WebSocket.OPEN &&
        (changed || !this.directorySyncedSockets.has(session.ws))
      ) {
        session.ws.send(msg);
        this.directorySyncedSockets.add(session.ws);
        sentAny = true;
      }
    }
    if (sentAny) {
      this.lastDirectoryBroadcastAt = Date.now();
    }
  }

  public syncUserProfile(user: StoredUser): void {
    const liveSession = this.clientsByPlayerId.get(user.id);
    if (liveSession) {
      liveSession.nickname = user.nickname;
      liveSession.avatarId = user.avatarId;
      if (liveSession.roomCode) {
        const room = this.rooms.get(liveSession.roomCode);
        const p = room?.players.find((x) => x.id === user.id && !x.isBot);
        if (room && p) {
          p.nickname = user.nickname;
          p.avatarId = user.avatarId;
          this.broadcastRoom(room);
        }
      }
    }
    for (const room of this.rooms.values()) {
      if (room.aiTakeoverOriginals.has(user.id)) {
        room.aiTakeoverOriginals.set(user.id, {
          nickname: user.nickname,
          avatarId: user.avatarId,
        });
      }
    }
    this.broadcastUsersDirectory();
  }

  private broadcastOnlineStats(): void {
    const stats = this.getOnlineCounts();
    const msg = JSON.stringify({ type: 'online_stats', payload: stats } satisfies ServerMessage);
    for (const session of this.clientsByPlayerId.values()) {
      if (session.ws.readyState === WebSocket.OPEN) {
        session.ws.send(msg);
      }
    }
  }

  private sanitizeGameStateForPlayer(room: ServerRoom, viewerId: string): unknown {
    if (!room.gameState) return room.gameState;

    if (room.gameId === 'quiz') {
      const qs = room.gameState as QuizBattleState;
      const revealCurrent = room.status !== 'playing' || qs.phase !== 'question';
      const visibleQuestions = qs.questions.slice(0, qs.currentIndex + 1).map((q, idx) => {
        if (idx === qs.currentIndex && !revealCurrent) {
          return { ...q, correctIndex: -1 };
        }
        return q;
      });
      return {
        ...qs,
        questions: visibleQuestions,
        totalQuestions: qs.totalQuestions ?? qs.questions.length,
      };
    }

    if (room.gameId === 'snake') {
      return packSnakeStateForWire(room.gameState as SnakeBattleState);
    }

    if (room.gameId !== 'minesweeper') {
      return room.gameState;
    }

    // Hide unrevealed mine locations from clients during active gameplay (server authoritative anti-cheat)
    const ms = room.gameState as MinesweeperGameState;
    const revealAll = room.status !== 'playing';
    const viewer = ms.players[viewerId];
    const visibleAdjacent = ms.map.adjacent.map((val, idx) => {
      if (revealAll) return val;
      if (viewer && viewer.revealed[idx]) return val;
      return -2;
    });
    const visibleMines = ms.map.mineMask.map((isMine, idx) => {
      if (revealAll) return isMine;
      if (viewer && viewer.revealed[idx] && isMine) return true;
      return false;
    });

    const sanitizedPlayers: Record<string, unknown> = {};
    for (const [pid, p] of Object.entries(ms.players)) {
      if (pid === viewerId || revealAll) {
        sanitizedPlayers[pid] = p;
      } else {
        sanitizedPlayers[pid] = {
          ...p,
          revealed: [],
          flagged: [],
        };
      }
    }

    return {
      ...ms,
      seed: revealAll ? ms.seed : '',
      safeStartIdx: revealAll ? ms.safeStartIdx : -1,
      map: {
        ...ms.map,
        safeStartIdx: revealAll ? ms.map.safeStartIdx : -1,
        mineMask: visibleMines,
        adjacent: visibleAdjacent,
      },
      players: sanitizedPlayers,
    };
  }

  private buildRoomSnapshot(room: ServerRoom, viewerId: string): RoomSnapshot {
    return {
      code: room.code,
      gameId: room.gameId,
      hostId: room.hostId,
      status: room.status,
      roundNumber: room.roundNumber,
      config: room.config,
      players: room.players,
      gameState: this.sanitizeGameStateForPlayer(room, viewerId),
      result: room.result,
      serverTime: Date.now(),
    };
  }

  private broadcastRoom(room: ServerRoom): void {
    for (const p of room.players) {
      if (p.isBot) continue;
      const session = this.clientsByPlayerId.get(p.id);
      if (session) {
        sendJson(session.ws, {
          type: 'room_state',
          payload: this.buildRoomSnapshot(room, p.id),
        });
      }
    }
  }

  private clearRoomTimers(room: ServerRoom): void {
    if (room.tickTimer) {
      clearInterval(room.tickTimer);
      room.tickTimer = null;
    }
    for (const t of room.botTimers.values()) clearTimeout(t);
    room.botTimers.clear();
    if (room.nextRoundTimer) {
      clearTimeout(room.nextRoundTimer);
      room.nextRoundTimer = null;
    }
  }

  private clearPlayerBotTimers(room: ServerRoom, playerId: string): void {
    for (const [key, timer] of room.botTimers.entries()) {
      if (key === playerId || key.startsWith(`${playerId}_`)) {
        clearTimeout(timer);
        room.botTimers.delete(key);
      }
    }
  }

  private transferHostIfNeeded(room: ServerRoom): void {
    const currentHost = room.players.find((p) => p.id === room.hostId && !p.isBot);
    if (currentHost) return;
    const nextHuman =
      room.players.find((p) => !p.isBot && p.connected) ?? room.players.find((p) => !p.isBot);
    if (nextHuman) {
      room.hostId = nextHuman.id;
      nextHuman.ready = true;
    }
  }

  private reclaimAiTakeoverSlot(
    room: ServerRoom,
    player: RoomPlayer,
    identity: { nickname: string; avatarId: number }
  ): void {
    this.clearPlayerBotTimers(room, player.id);
    room.aiTakeoverOriginals.delete(player.id);
    player.isBot = false;
    player.botDifficulty = undefined;
    player.nickname = identity.nickname;
    player.avatarId = identity.avatarId;
    player.connected = true;
    player.disconnectedAt = null;
    player.rematchVoted = false;
  }

  private purgeAiTakeoverSlots(room: ServerRoom): void {
    if (room.aiTakeoverOriginals.size === 0) return;
    const takeoverIds = new Set(room.aiTakeoverOriginals.keys());
    room.players = room.players.filter((p) => !(p.isBot && takeoverIds.has(p.id)));
    room.aiTakeoverOriginals.clear();
    this.transferHostIfNeeded(room);
  }

  private cleanupRoomIfEmpty(room: ServerRoom, notify = true): boolean {
    const hasHumans = room.players.some((p) => !p.isBot);
    if (!hasHumans) {
      this.clearRoomTimers(room);
      for (const t of room.disconnectTimers.values()) clearTimeout(t);
      room.disconnectTimers.clear();
      room.aiTakeoverOriginals.clear();
      this.rooms.delete(room.code);
      if (notify) {
        this.broadcastOnlineStats();
        this.broadcastUsersDirectory();
      }
      return true;
    }
    return false;
  }

  private findNextFreeSlot(room: ServerRoom): number {
    const used = new Set(room.players.map((p) => p.slotIndex));
    for (let i = 0; i < room.config.maxPlayers; i++) {
      if (!used.has(i)) return i;
    }
    return -1;
  }

  private createRoomInstance(
    gameId: GameId,
    host: { playerId: string; nickname: string; avatarId: number },
    overrides?: Partial<RoomConfig>
  ): ServerRoom {
    let code = generateRoomCode();
    while (this.rooms.has(code)) code = generateRoomCode();

    const config = sanitizeRoomConfig(gameId, getDefaultConfig(gameId), overrides);
    const room: ServerRoom = {
      code,
      gameId,
      hostId: host.playerId,
      status: 'lobby',
      roundNumber: 0,
      config,
      players: [
        {
          id: host.playerId,
          nickname: host.nickname,
          avatarId: host.avatarId,
          slotIndex: 0,
          isBot: false,
          ready: true,
          connected: true,
          disconnectedAt: null,
          seriesWins: 0,
          rematchVoted: false,
        },
      ],
      gameState: null,
      result: null,
      tickTimer: null,
      botTimers: new Map(),
      disconnectTimers: new Map(),
      aiTakeoverOriginals: new Map(),
      nextRoundTimer: null,
      quizBotQuestionIdx: -1,
      lastTickAt: Date.now(),
    };

    this.rooms.set(code, room);
    return room;
  }

  private addBotToRoom(room: ServerRoom, difficulty: AIDifficulty): boolean {
    if (room.status !== 'lobby') return false;
    const slot = this.findNextFreeSlot(room);
    if (slot === -1) return false;
    const botId = `bot_${room.code}_${Date.now()}_${slot}`;
    const diffLabel = difficulty === 'easy' ? 'Dễ' : difficulty === 'medium' ? 'TB' : 'Khó';
    const nameBase = BOT_NAMES[slot % BOT_NAMES.length];
    room.players.push({
      id: botId,
      nickname: `${nameBase} (${diffLabel})`,
      avatarId: (slot + 2) % 8,
      slotIndex: slot,
      isBot: true,
      botDifficulty: difficulty,
      ready: true,
      connected: true,
      disconnectedAt: null,
      seriesWins: 0,
      rematchVoted: true,
    });
    return true;
  }

  private finalizeRound(
    room: ServerRoom,
    winnerId: string | null,
    reason: string,
    forceSeriesEnd = false
  ): void {
    this.clearRoomTimers(room);

    if (!room.players.some((p) => !p.isBot)) {
      this.cleanupRoomIfEmpty(room);
      return;
    }

    if (winnerId) {
      const wp = room.players.find((p) => p.id === winnerId);
      if (wp) wp.seriesWins += 1;
    }

    const neededWins = Math.ceil(room.config.bestOf / 2);
    const seriesWinner = room.players.find((p) => p.seriesWins >= neededWins) ?? null;
    const isSeriesOver = forceSeriesEnd || room.config.bestOf === 1 || seriesWinner !== null;

    const rankings = buildMatchRankings(room.gameId, room.players, room.gameState, winnerId);
    const winnerObj = winnerId ? room.players.find((p) => p.id === winnerId) : null;

    room.result = {
      winnerId,
      winnerName: winnerObj?.nickname ?? null,
      reason,
      isSeriesOver,
      seriesWinnerId: seriesWinner?.id ?? (isSeriesOver ? winnerId : null),
      rankings,
    };

    room.status = isSeriesOver ? 'match_end' : 'round_end';
    for (const p of room.players) {
      p.rematchVoted = p.isBot;
    }

    this.broadcastRoom(room);
    this.broadcastUsersDirectory();

    if (!isSeriesOver) {
      room.nextRoundTimer = setTimeout(() => {
        if (this.rooms.has(room.code) && room.status === 'round_end') {
          this.startRound(room);
        }
      }, 4500);
    }
  }

  private concludeSeriesWalkover(room: ServerRoom, winnerId: string | null, reason: string): void {
    this.clearRoomTimers(room);
    if (!room.players.some((p) => !p.isBot)) {
      this.cleanupRoomIfEmpty(room);
      return;
    }
    const rankings = buildMatchRankings(room.gameId, room.players, room.gameState, winnerId);
    const winnerObj = winnerId ? room.players.find((p) => p.id === winnerId) : null;
    room.result = {
      winnerId,
      winnerName: winnerObj?.nickname ?? null,
      reason,
      isSeriesOver: true,
      seriesWinnerId: winnerId,
      rankings,
    };
    room.status = 'match_end';
    for (const p of room.players) {
      p.rematchVoted = p.isBot;
    }
    this.broadcastRoom(room);
    this.broadcastUsersDirectory();
  }

  private sendRoomSnapshotToPlayer(room: ServerRoom, playerId: string): void {
    const session = this.clientsByPlayerId.get(playerId);
    if (!session) return;
    sendJson(session.ws, {
      type: 'room_state',
      payload: this.buildRoomSnapshot(room, playerId),
    });
  }

  private startRound(room: ServerRoom): void {
    this.clearRoomTimers(room);
    room.status = 'playing';
    room.roundNumber += 1;
    room.result = null;
    room.quizBotQuestionIdx = -1;
    const now = Date.now();
    const seed = `${room.code}_${room.roundNumber}_${now}`;
    const seenTypingTexts =
      room.gameId === 'typing'
        ? this.collectMergedSeen(this.seenTypingByUser, room.players)
        : undefined;
    const seenQuizKeys =
      room.gameId === 'quiz'
        ? this.collectMergedSeen(this.seenQuizByUser, room.players)
        : undefined;
    room.gameState = createInitialGameState(
      room.gameId,
      room.config,
      seed,
      room.players,
      room.roundNumber,
      now,
      {
        seenTypingTexts,
        seenQuizKeys,
      }
    );
    if (room.gameId === 'typing') {
      const ts = room.gameState as TypingRaceState;
      this.recordSeenForHumans(
        this.seenTypingByUser,
        room.players,
        ts.passages.map((p) => p.text),
        EN_PASSAGES.length
      );
    } else if (room.gameId === 'quiz') {
      const qs = room.gameState as QuizBattleState;
      const fixedKeys = qs.questions
        .filter((q) => q.category !== 'math')
        .map((q) => getQuizQuestionKey(q));
      this.recordSeenForHumans(this.seenQuizByUser, room.players, fixedKeys, QUIZ_FIXED_POOL_SIZE);
    }
    room.lastTickAt = now;
    this.broadcastRoom(room);
    this.broadcastUsersDirectory();

    if (room.gameId === 'caro' || room.gameId === 'connect4') {
      this.scheduleTurnGameLoop(room);
      this.maybeScheduleBotTurn(room);
      return;
    }

    if (room.gameId === 'typing') {
      room.tickTimer = setInterval(() => {
        const curNow = Date.now();
        const dt = Math.min(400, curNow - room.lastTickAt);
        room.lastTickAt = curNow;
        let st = room.gameState as TypingRaceState;
        if (curNow < st.countdownEnd) return;
        if (!st.startedAt) st = { ...st, startedAt: st.countdownEnd };
        let changed = false;
        for (const p of room.players) {
          if (p.isBot && !st.players[p.id]?.finished) {
            st = stepTypingBot(st, p.id, p.botDifficulty ?? 'medium', dt, curNow);
            changed = true;
          }
        }
        room.gameState = st;
        if (st.winnerId) {
          this.finalizeRound(room, st.winnerId, getTypingWinReason(st));
          return;
        }
        if (changed) this.broadcastRoom(room);
      }, 180);
      return;
    }

    if (room.gameId === 'minesweeper') {
      room.tickTimer = setInterval(() => {
        const curNow = Date.now();
        const dt = Math.min(500, curNow - room.lastTickAt);
        room.lastTickAt = curNow;
        let st = room.gameState as MinesweeperGameState;
        let changed = false;
        for (const p of room.players) {
          if (p.isBot) {
            const prev = st.players[p.id];
            st = stepMinesweeperBot(st, p.id, p.botDifficulty ?? 'medium', dt, curNow);
            if (
              st.players[p.id].revealedSafeCount !== prev.revealedSafeCount ||
              st.players[p.id].flagCount !== prev.flagCount ||
              st.players[p.id].eliminated !== prev.eliminated
            ) {
              changed = true;
            }
          }
        }
        room.gameState = st;
        if (st.winnerId) {
          this.finalizeRound(room, st.winnerId, getMinesweeperWinReason(st, st.winnerId));
          return;
        }
        if (changed) this.broadcastRoom(room);
      }, 220);
      return;
    }

    if (room.gameId === 'quiz') {
      this.scheduleQuizBotsForCurrentQuestion(room);
      room.tickTimer = setInterval(() => {
        const curNow = Date.now();
        let st = room.gameState as QuizBattleState;
        if (st.phase === 'question' && curNow >= st.questionDeadline) {
          st = resolveQuizRound(st, curNow);
          room.gameState = st;
          if (st.phase === 'finished') {
            this.finalizeRound(room, st.winnerId, getQuizWinReason(st.winnerId));
            return;
          }
          this.broadcastRoom(room);
        } else if (st.phase === 'reveal' && curNow >= st.revealUntil) {
          st = advanceQuizQuestion(st, curNow);
          room.gameState = st;
          if (st.phase === 'finished') {
            this.finalizeRound(room, st.winnerId, getQuizWinReason(st.winnerId));
            return;
          }
          this.broadcastRoom(room);
          this.scheduleQuizBotsForCurrentQuestion(room);
        }
      }, 200);
      return;
    }

    // snake
    const initialSnake = room.gameState as SnakeBattleState;
    room.tickTimer = setInterval(() => {
      const curNow = Date.now();
      let current = room.gameState as SnakeBattleState;
      if (curNow < current.countdownEnd) return;

      for (const p of room.players) {
        if (p.isBot && current.snakes[p.id]?.alive) {
          const dir = pickSnakeAIDir(current, p.id, p.botDifficulty ?? 'medium');
          current = setSnakeDirection(current, p.id, dir);
        }
      }

      current = stepSnakeTick(current, curNow);
      room.gameState = current;
      this.broadcastRoom(room);

      if (current.winnerId || current.isDraw) {
        this.finalizeRound(room, current.winnerId, getSnakeWinReason(current));
      }
    }, initialSnake.tickMs);
  }

  private scheduleTurnGameLoop(room: ServerRoom): void {
    room.tickTimer = setInterval(() => {
      const now = Date.now();
      if (room.gameId === 'caro') {
        const st = room.gameState as CaroState;
        if (st.winnerSlot !== null) return;
        if (now >= st.turnDeadline) {
          const winnerSlot = st.currentTurn === 0 ? 1 : 0;
          const winner = room.players.find((p) => p.slotIndex === winnerSlot) ?? null;
          this.finalizeRound(room, winner?.id ?? null, 'Đối thủ hết thời gian suy nghĩ');
        }
      } else if (room.gameId === 'connect4') {
        const st = room.gameState as Connect4State;
        if (st.winnerSlot !== null) return;
        if (now >= st.turnDeadline) {
          const winnerSlot = st.currentTurn === 0 ? 1 : 0;
          const winner = room.players.find((p) => p.slotIndex === winnerSlot) ?? null;
          this.finalizeRound(room, winner?.id ?? null, 'Đối thủ hết thời gian thả xu');
        }
      }
    }, 400);
  }

  private maybeScheduleBotTurn(room: ServerRoom): void {
    if (room.status !== 'playing') return;
    if (room.gameId === 'caro') {
      const st = room.gameState as CaroState;
      if (st.winnerSlot !== null) return;
      const activePlayer = room.players.find((p) => p.slotIndex === st.currentTurn);
      if (!activePlayer || !activePlayer.isBot) return;
      const delay = 420 + Math.floor(Math.random() * 320);
      const timer = setTimeout(() => {
        if (room.status !== 'playing' || room.gameId !== 'caro') return;
        const cur = room.gameState as CaroState;
        if (cur.currentTurn !== activePlayer.slotIndex || cur.winnerSlot !== null) return;
        const idx = pickCaroAIMove(cur, activePlayer.slotIndex as 0 | 1, activePlayer.botDifficulty ?? 'medium');
        this.handleGameAction(room, activePlayer.id, { index: idx }, true);
      }, delay);
      room.botTimers.set(activePlayer.id, timer);
    } else if (room.gameId === 'connect4') {
      const st = room.gameState as Connect4State;
      if (st.winnerSlot !== null) return;
      const activePlayer = room.players.find((p) => p.slotIndex === st.currentTurn);
      if (!activePlayer || !activePlayer.isBot) return;
      const delay = 450 + Math.floor(Math.random() * 320);
      const timer = setTimeout(() => {
        if (room.status !== 'playing' || room.gameId !== 'connect4') return;
        const cur = room.gameState as Connect4State;
        if (cur.currentTurn !== activePlayer.slotIndex || cur.winnerSlot !== null) return;
        const col = pickConnect4AIMove(cur, activePlayer.slotIndex as 0 | 1, activePlayer.botDifficulty ?? 'medium');
        this.handleGameAction(room, activePlayer.id, { col }, true);
      }, delay);
      room.botTimers.set(activePlayer.id, timer);
    }
  }

  private scheduleQuizBotForPlayer(room: ServerRoom, p: RoomPlayer): void {
    if (room.status !== 'playing' || room.gameId !== 'quiz') return;
    const st = room.gameState as QuizBattleState;
    if (!st || st.phase !== 'question') return;
    const qp = st.players[p.id];
    if (!p.isBot || !qp?.alive || qp.lastAnswerIndex !== null) return;

    const q = st.questions[st.currentIndex];
    if (!q) return;

    const questionIndexSnapshot = st.currentIndex;
    const timerKey = `${p.id}_${questionIndexSnapshot}`;
    if (room.botTimers.has(timerKey)) return;

    const remainingMs = Math.max(250, st.questionDeadline - Date.now());
    const plan = getQuizBotPlan(p.botDifficulty ?? 'medium', q.correctIndex);
    const delayMs = Math.min(plan.delayMs, Math.max(200, remainingMs - 150));
    const timer = setTimeout(() => {
      room.botTimers.delete(timerKey);
      if (room.status !== 'playing' || room.gameId !== 'quiz') return;
      const cur = room.gameState as QuizBattleState;
      if (cur.phase !== 'question' || cur.currentIndex !== questionIndexSnapshot) return;
      const livePlayer = room.players.find((x) => x.id === p.id);
      if (!livePlayer || !livePlayer.isBot) return;
      this.handleGameAction(room, p.id, { optionIndex: plan.optionIndex }, true);
    }, delayMs);
    room.botTimers.set(timerKey, timer);
  }

  private scheduleQuizBotsForCurrentQuestion(room: ServerRoom): void {
    const st = room.gameState as QuizBattleState;
    if (!st || st.phase !== 'question') return;
    if (room.quizBotQuestionIdx === st.currentIndex) return;
    room.quizBotQuestionIdx = st.currentIndex;

    for (const p of room.players) {
      if (p.isBot) {
        this.scheduleQuizBotForPlayer(room, p);
      }
    }
  }

  private handleGameAction(
    room: ServerRoom,
    playerId: string,
    action: Record<string, unknown>,
    fromBot = false
  ): void {
    if (room.status !== 'playing' || !room.gameState) return;
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return;
    // Prevent dual-control: human sockets cannot drive AI-controlled slots and vice versa
    if (player.isBot !== fromBot) return;

    const outcome = applyPlayerGameAction(
      room.gameId,
      room.gameState,
      room.players,
      player,
      action,
      Date.now()
    );
    if (!outcome.changed) {
      if (outcome.resyncSender && !fromBot) {
        this.sendRoomSnapshotToPlayer(room, playerId);
      }
      return;
    }

    room.gameState = outcome.nextState;
    if (outcome.roundEnd) {
      this.finalizeRound(room, outcome.roundEnd.winnerId, outcome.roundEnd.reason);
      return;
    }
    if (outcome.shouldBroadcast) {
      this.broadcastRoom(room);
    } else if (outcome.resyncSender && !fromBot) {
      this.sendRoomSnapshotToPlayer(room, playerId);
    }
    if (outcome.triggerBotTurn) {
      this.maybeScheduleBotTurn(room);
    }
  }

  private removePlayerFromQueue(playerId: string, notify = true): void {
    const idx = this.matchmakingQueue.findIndex((t) => t.playerId === playerId);
    if (idx !== -1) {
      this.matchmakingQueue.splice(idx, 1);
      if (notify) {
        this.broadcastOnlineStats();
      }
    }
  }

  private getTargetMatchSize(gameId: GameId): number {
    const catalog = GAME_CATALOG.find((g) => g.id === gameId);
    if (!catalog || catalog.is1v1) return 2;
    return Math.min(4, catalog.maxPlayers);
  }

  private tryMatchmaking(gameId: GameId, configKey: string, allowTwoPlayerFallback = false): void {
    const matching = this.matchmakingQueue.filter(
      (t) => t.gameId === gameId && t.configKey === configKey
    );
    if (matching.length === 0) return;

    const targetSize = this.getTargetMatchSize(gameId);
    const oldestWaitMs = Date.now() - matching[0].joinedAt;
    const canStartWithMin =
      allowTwoPlayerFallback &&
      matching.length >= 2 &&
      oldestWaitMs >= MULTIPLAYER_QUICKMATCH_FALLBACK_MS;

    if (matching.length >= targetSize || canStartWithMin) {
      const picked = matching.slice(0, Math.min(matching.length, targetSize));
      for (const ticket of picked) {
        this.removePlayerFromQueue(ticket.playerId, false);
      }

      const host = picked[0];
      const room = this.createRoomInstance(gameId, host, host.configOverrides);
      const hostSession = this.clientsByPlayerId.get(host.playerId);
      if (hostSession) hostSession.roomCode = room.code;

      for (let i = 1; i < picked.length; i++) {
        const p = picked[i];
        room.players.push({
          id: p.playerId,
          nickname: p.nickname,
          avatarId: p.avatarId,
          slotIndex: i,
          isBot: false,
          ready: true,
          connected: true,
          disconnectedAt: null,
          seriesWins: 0,
          rematchVoted: false,
        });
        const s = this.clientsByPlayerId.get(p.playerId);
        if (s) s.roomCode = room.code;
      }

      for (const p of picked) {
        const s = this.clientsByPlayerId.get(p.playerId);
        sendJson(s?.ws, { type: 'matchmaking_matched', payload: { roomCode: room.code } });
      }
      this.broadcastOnlineStats();
      this.startRound(room);
      return;
    }

    const needed = matching.length >= 2 ? targetSize : 2;
    for (const ticket of matching) {
      const s = this.clientsByPlayerId.get(ticket.playerId);
      sendJson(s?.ws, {
        type: 'matchmaking_status',
        payload: {
          searching: true,
          gameId,
          foundCount: matching.length,
          neededCount: needed,
          elapsedSec: Math.floor((Date.now() - ticket.joinedAt) / 1000),
        },
      });
    }
  }

  private tickMatchmaking(): void {
    const buckets = new Set<string>();
    for (const ticket of this.matchmakingQueue) {
      buckets.add(`${ticket.gameId}::${ticket.configKey}`);
    }
    for (const key of buckets) {
      const [gameId, configKey] = key.split('::') as [GameId, string];
      this.tryMatchmaking(gameId, configKey, true);
    }
  }

  private handleMultiplayerVoluntaryLeave(room: ServerRoom, playerId: string): boolean {
    if (!room.gameState) return false;
    if (!room.players.some((p) => !p.isBot)) {
      this.cleanupRoomIfEmpty(room);
      return true;
    }
    if (room.players.length === 1) {
      this.finalizeRound(room, room.players[0].id, 'Đối thủ đã rời khỏi trận đấu', true);
      return true;
    }

    if (room.gameId === 'snake') {
      const st = room.gameState as SnakeBattleState;
      const s = st.snakes[playerId];
      if (s && s.alive) {
        const nextSnakes = {
          ...st.snakes,
          [playerId]: { ...s, alive: false, diedAtTick: st.tick },
        };
        const alive = Object.values(nextSnakes).filter((x) => x.alive);
        room.gameState = { ...st, snakes: nextSnakes };
        if (alive.length === 1) {
          this.finalizeRound(room, alive[0].playerId, 'Sinh tồn cuối cùng trên đấu trường', true);
          return true;
        } else if (alive.length === 0) {
          this.finalizeRound(room, null, 'Trận đấu kết thúc', true);
          return true;
        }
      }
      return false;
    }

    if (room.gameId === 'quiz') {
      const st = room.gameState as QuizBattleState;
      const qp = st.players[playerId];
      if (qp && qp.alive) {
        const nextPlayers = {
          ...st.players,
          [playerId]: { ...qp, alive: false },
        };
        const alive = Object.values(nextPlayers).filter((x) => x.alive);
        let nextState: QuizBattleState = { ...st, players: nextPlayers };
        if (alive.length === 1) {
          this.finalizeRound(room, alive[0].playerId, 'Đối thủ đã rời khỏi trận đấu', true);
          return true;
        }
        if (alive.length === 0) {
          this.finalizeRound(room, null, 'Trận đấu kết thúc', true);
          return true;
        }
        if (nextState.phase === 'question' && alive.every((x) => x.lastAnswerIndex !== null)) {
          nextState = resolveQuizRound(nextState, Date.now());
          room.gameState = nextState;
          if (nextState.phase === 'finished') {
            this.finalizeRound(room, nextState.winnerId, getQuizWinReason(nextState.winnerId), true);
            return true;
          }
        } else {
          room.gameState = nextState;
        }
      }
      return false;
    }

    if (room.gameId === 'minesweeper') {
      const st = room.gameState as MinesweeperGameState;
      const mp = st.players[playerId];
      if (mp && !mp.eliminated) {
        const nextPlayers = {
          ...st.players,
          [playerId]: { ...mp, eliminated: true },
        };
        room.gameState = { ...st, players: nextPlayers };
        const alive = Object.values(nextPlayers).filter((x) => !x.eliminated);
        if (alive.length === 1) {
          this.finalizeRound(room, alive[0].playerId, 'Đối thủ đã rời khỏi trận đấu', true);
          return true;
        }
      }
      return false;
    }

    if (room.gameId === 'typing') {
      const st = room.gameState as TypingRaceState;
      const tp = st.players[playerId];
      if (tp && !tp.finished) {
        room.gameState = {
          ...st,
          players: {
            ...st.players,
            [playerId]: { ...tp, finished: true },
          },
        };
      }
    }
    return false;
  }

  private leaveCurrentRoom(session: ClientSession, voluntary: boolean, notify = true): void {
    if (!session.roomCode) return;
    const room = this.rooms.get(session.roomCode);
    session.roomCode = null;
    if (!room) return;

    const idx = room.players.findIndex((p) => p.id === session.playerId);
    if (idx === -1) return;

    if (voluntary || room.status === 'lobby' || room.status === 'match_end') {
      const timer = room.disconnectTimers.get(session.playerId);
      if (timer) {
        clearTimeout(timer);
        room.disconnectTimers.delete(session.playerId);
      }
      this.clearPlayerBotTimers(room, session.playerId);
      room.aiTakeoverOriginals.delete(session.playerId);
      room.players.splice(idx, 1);

      this.transferHostIfNeeded(room);

      let alreadyHandledBroadcast = false;
      if (voluntary && room.status === 'playing') {
        const catalog = GAME_CATALOG.find((g) => g.id === room.gameId);
        if (catalog?.is1v1) {
          const remaining = room.players[0];
          if (remaining) {
            this.finalizeRound(room, remaining.id, 'Đối thủ đã rời khỏi trận đấu', true);
            alreadyHandledBroadcast = true;
          }
        } else {
          alreadyHandledBroadcast = this.handleMultiplayerVoluntaryLeave(room, session.playerId);
        }
      } else if (voluntary && room.status === 'round_end' && room.players.length < 2) {
        const remaining = room.players[0] ?? null;
        this.concludeSeriesWalkover(room, remaining?.id ?? null, 'Đối thủ đã rời khỏi trận đấu');
        alreadyHandledBroadcast = true;
      }

      if (!alreadyHandledBroadcast) {
        this.broadcastRoom(room);
      }
      this.cleanupRoomIfEmpty(room, false);
      if (notify) {
        this.broadcastOnlineStats();
        this.broadcastUsersDirectory();
      }
      return;
    }

    // Accidental disconnect mid-match -> 20s grace window
    const player = room.players[idx];
    player.connected = false;
    player.disconnectedAt = Date.now();
    this.broadcastRoom(room);

    const existingTimer = room.disconnectTimers.get(player.id);
    if (existingTimer) clearTimeout(existingTimer);

    const graceTimer = setTimeout(() => {
      room.disconnectTimers.delete(player.id);
      if (!this.rooms.has(room.code)) return;
      const p = room.players.find((x) => x.id === player.id);
      if (!p || p.connected) return;

      const catalog = GAME_CATALOG.find((g) => g.id === room.gameId);
      if (room.status === 'playing' && catalog?.is1v1) {
        const opp = room.players.find((x) => x.id !== p.id);
        this.finalizeRound(room, opp?.id ?? null, `${p.nickname} mất kết nối quá 20 giây`, true);
      } else if (room.status === 'playing') {
        if (!room.aiTakeoverOriginals.has(p.id)) {
          room.aiTakeoverOriginals.set(p.id, {
            nickname: p.nickname,
            avatarId: p.avatarId,
          });
        }
        p.isBot = true;
        p.botDifficulty = 'medium';
        p.nickname = `${p.nickname} (AI)`;
        p.connected = true;
        p.disconnectedAt = null;
        p.rematchVoted = true;
        this.transferHostIfNeeded(room);
        if (!room.players.some((x) => !x.isBot)) {
          this.cleanupRoomIfEmpty(room);
          return;
        }
        if (room.gameId === 'quiz') {
          this.scheduleQuizBotForPlayer(room, p);
        }
        this.broadcastRoom(room);
        this.broadcastOnlineStats();
        this.broadcastUsersDirectory();
      } else {
        const disconnectedName = p.nickname;
        room.players = room.players.filter((x) => x.id !== p.id);
        room.aiTakeoverOriginals.delete(p.id);
        this.transferHostIfNeeded(room);
        if (room.status === 'round_end' && room.players.length < 2) {
          const remaining = room.players[0] ?? null;
          this.concludeSeriesWalkover(
            room,
            remaining?.id ?? null,
            `${disconnectedName} mất kết nối quá 20 giây`
          );
          this.cleanupRoomIfEmpty(room, false);
          this.broadcastOnlineStats();
          return;
        }
        this.broadcastRoom(room);
        this.cleanupRoomIfEmpty(room, false);
        this.broadcastOnlineStats();
        this.broadcastUsersDirectory();
      }
    }, this.reconnectGraceMs);

    room.disconnectTimers.set(player.id, graceTimer);
  }

  public handleSocketMessage(ws: WebSocket, raw: unknown): void {
    let msg: { type: string; payload?: Record<string, unknown> };
    try {
      msg = JSON.parse(String(raw)) as { type: string; payload?: Record<string, unknown> };
    } catch {
      return;
    }

    if (msg.type === 'ping') {
      sendJson(ws, {
        type: 'pong',
        payload: { clientTs: Number(msg.payload?.clientTs ?? Date.now()) },
      });
      return;
    }

    if (msg.type === 'hello') {
      const token = typeof msg.payload?.token === 'string' ? msg.payload.token.trim() : '';
      const authedUser = this.authStore.resolveToken(token);
      if (!authedUser) {
        sendJson(ws, {
          type: 'auth_error',
          payload: { message: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' },
        });
        ws.close(4001, 'Unauthorized');
        return;
      }

      const playerId = authedUser.id;
      const prevSession = this.clientsByPlayerId.get(playerId);
      let restoredRoomCode: string | null = null;
      if (prevSession && prevSession.roomCode && this.rooms.has(prevSession.roomCode)) {
        restoredRoomCode = prevSession.roomCode;
      } else {
        for (const r of this.rooms.values()) {
          if (
            r.players.some(
              (p) => p.id === playerId && (!p.isBot || r.aiTakeoverOriginals.has(playerId))
            )
          ) {
            restoredRoomCode = r.code;
            break;
          }
        }
      }

      if (prevSession && prevSession.ws !== ws) {
        this.clientsByWs.delete(prevSession.ws);
        if (prevSession.ws.readyState === WebSocket.OPEN) {
          prevSession.ws.close(4000, 'Session replaced');
        }
      }

      const session: ClientSession = {
        ws,
        playerId,
        nickname: authedUser.nickname,
        avatarId: authedUser.avatarId,
        roomCode: restoredRoomCode,
      };
      this.clientsByWs.set(ws, session);
      this.clientsByPlayerId.set(playerId, session);

      if (restoredRoomCode) {
        const room = this.rooms.get(restoredRoomCode);
        const p = room?.players.find((x) => x.id === playerId);
        if (room && p) {
          const t = room.disconnectTimers.get(playerId);
          if (t) {
            clearTimeout(t);
            room.disconnectTimers.delete(playerId);
          }
          if (p.isBot && room.aiTakeoverOriginals.has(playerId)) {
            this.reclaimAiTakeoverSlot(room, p, authedUser);
          } else if (!p.isBot) {
            p.connected = true;
            p.disconnectedAt = null;
            p.nickname = authedUser.nickname;
            p.avatarId = authedUser.avatarId;
          }
          this.broadcastRoom(room);
        }
      }

      this.broadcastOnlineStats();
      this.broadcastUsersDirectory();
      return;
    }

    const session = this.clientsByWs.get(ws);
    if (!session) return;

    if (msg.type === 'matchmaking_join') {
      if (!this.createRoomLimiter.allow(session.playerId)) {
        sendJson(ws, { type: 'error', payload: { message: 'Bạn gửi yêu cầu quá nhanh. Hãy thử lại sau ít giây.' } });
        return;
      }
      const gameId = msg.payload?.gameId;
      if (!isValidGameId(gameId)) {
        sendJson(ws, { type: 'error', payload: { message: 'Trò chơi không hợp lệ.' } });
        return;
      }
      const leftRoom = Boolean(session.roomCode);
      this.leaveCurrentRoom(session, true, false);
      this.removePlayerFromQueue(session.playerId, false);
      const rawOverrides = (msg.payload?.configOverrides ?? {}) as Partial<RoomConfig>;
      const safeConfig = sanitizeRoomConfig(gameId, getDefaultConfig(gameId), rawOverrides);
      const configKey = getMatchmakingConfigKey(gameId, safeConfig);

      this.matchmakingQueue.push({
        playerId: session.playerId,
        nickname: session.nickname,
        avatarId: session.avatarId,
        gameId,
        configKey,
        configOverrides: safeConfig,
        joinedAt: Date.now(),
      });
      this.broadcastOnlineStats();
      if (leftRoom) {
        this.broadcastUsersDirectory();
      }
      this.tryMatchmaking(gameId, configKey, false);
      return;
    }

    if (msg.type === 'matchmaking_cancel') {
      this.removePlayerFromQueue(session.playerId);
      sendJson(ws, {
        type: 'matchmaking_status',
        payload: { searching: false, gameId: null, foundCount: 0, neededCount: 2, elapsedSec: 0 },
      });
      return;
    }

    if (msg.type === 'room_create') {
      if (!this.createRoomLimiter.allow(session.playerId)) {
        sendJson(ws, { type: 'error', payload: { message: 'Bạn tạo phòng quá nhanh. Vui lòng đợi ít giây.' } });
        return;
      }
      const gameId = msg.payload?.gameId;
      if (!isValidGameId(gameId)) {
        sendJson(ws, { type: 'error', payload: { message: 'Trò chơi không hợp lệ.' } });
        return;
      }
      this.leaveCurrentRoom(session, true, false);
      this.removePlayerFromQueue(session.playerId, false);
      const overrides = (msg.payload?.configOverrides ?? {}) as Partial<RoomConfig>;
      const room = this.createRoomInstance(gameId, session, overrides);
      session.roomCode = room.code;
      this.broadcastRoom(room);
      this.broadcastOnlineStats();
      this.broadcastUsersDirectory();
      return;
    }

    if (msg.type === 'room_join') {
      if (!this.lobbyActionLimiter.allow(session.playerId)) {
        sendJson(ws, { type: 'error', payload: { message: 'Bạn thao tác quá nhanh. Hãy thử lại sau ít giây.' } });
        return;
      }
      const code = normalizeRoomCode(String(msg.payload?.code || ''));
      const room = this.rooms.get(code);
      if (!room) {
        sendJson(ws, { type: 'error', payload: { message: `Không tìm thấy phòng ${code}.` } });
        return;
      }
      const existing = room.players.find(
        (p) =>
          p.id === session.playerId && (!p.isBot || room.aiTakeoverOriginals.has(session.playerId))
      );
      if (existing) {
        if (session.roomCode && session.roomCode !== room.code) {
          this.leaveCurrentRoom(session, true, false);
        }
        this.removePlayerFromQueue(session.playerId, false);
        const timer = room.disconnectTimers.get(session.playerId);
        if (timer) {
          clearTimeout(timer);
          room.disconnectTimers.delete(session.playerId);
        }
        if (existing.isBot && room.aiTakeoverOriginals.has(session.playerId)) {
          this.reclaimAiTakeoverSlot(room, existing, session);
        } else {
          existing.connected = true;
          existing.disconnectedAt = null;
          existing.nickname = session.nickname;
          existing.avatarId = session.avatarId;
        }
        session.roomCode = room.code;
        this.broadcastRoom(room);
        this.broadcastOnlineStats();
        this.broadcastUsersDirectory();
        return;
      }
      if (room.status !== 'lobby') {
        sendJson(ws, { type: 'error', payload: { message: 'Phòng này đang trong trận đấu.' } });
        return;
      }
      const slot = this.findNextFreeSlot(room);
      if (slot === -1) {
        sendJson(ws, { type: 'error', payload: { message: 'Phòng đã đủ số lượng người chơi.' } });
        return;
      }

      this.leaveCurrentRoom(session, true, false);
      this.removePlayerFromQueue(session.playerId, false);
      room.players.push({
        id: session.playerId,
        nickname: session.nickname,
        avatarId: session.avatarId,
        slotIndex: slot,
        isBot: false,
        ready: false,
        connected: true,
        disconnectedAt: null,
        seriesWins: 0,
        rematchVoted: false,
      });
      session.roomCode = room.code;
      this.broadcastRoom(room);
      this.broadcastOnlineStats();
      this.broadcastUsersDirectory();
      return;
    }

    if (msg.type === 'room_leave') {
      this.leaveCurrentRoom(session, true);
      return;
    }

    if (!session.roomCode) return;
    const room = this.rooms.get(session.roomCode);
    if (!room) return;

    if (msg.type === 'room_update_config' && room.hostId === session.playerId && room.status === 'lobby') {
      if (!this.lobbyActionLimiter.allow(session.playerId)) return;
      const patch = (msg.payload?.config ?? {}) as Partial<RoomConfig>;
      room.config = sanitizeRoomConfig(room.gameId, room.config, patch, room.players.length);
      this.broadcastRoom(room);
      return;
    }

    if (msg.type === 'room_add_bot' && room.hostId === session.playerId && room.status === 'lobby') {
      if (!this.lobbyActionLimiter.allow(session.playerId)) return;
      const rawDiff = msg.payload?.difficulty;
      if (rawDiff !== undefined && rawDiff !== 'easy' && rawDiff !== 'medium' && rawDiff !== 'hard') {
        sendJson(ws, { type: 'error', payload: { message: 'Độ khó Bot không hợp lệ.' } });
        return;
      }
      const diff: AIDifficulty = rawDiff ?? 'medium';
      if (this.addBotToRoom(room, diff)) {
        this.broadcastRoom(room);
      }
      return;
    }

    if (msg.type === 'room_kick' && room.hostId === session.playerId && room.status === 'lobby') {
      if (!this.lobbyActionLimiter.allow(session.playerId)) return;
      const targetId = String(msg.payload?.playerId || '');
      if (targetId === room.hostId) return;
      const target = room.players.find((p) => p.id === targetId);
      if (!target) return;
      room.players = room.players.filter((p) => p.id !== targetId);
      if (!target.isBot) {
        const ts = this.clientsByPlayerId.get(targetId);
        if (ts) {
          ts.roomCode = null;
          sendJson(ts.ws, { type: 'kicked', payload: { message: 'Chủ phòng đã mời bạn ra khỏi phòng.' } });
        }
      }
      this.broadcastRoom(room);
      this.broadcastOnlineStats();
      this.broadcastUsersDirectory();
      return;
    }

    if (msg.type === 'room_toggle_ready' && room.status === 'lobby') {
      if (!this.lobbyActionLimiter.allow(session.playerId)) return;
      const p = room.players.find((x) => x.id === session.playerId);
      if (p) {
        p.ready = !p.ready;
        this.broadcastRoom(room);
      }
      return;
    }

    if (msg.type === 'room_start' && room.hostId === session.playerId && room.status === 'lobby') {
      if (!this.lobbyActionLimiter.allow(session.playerId)) return;
      const allConnected = room.players.every((p) => p.isBot || p.connected);
      const allReady = room.players.every((p) => p.isBot || p.id === room.hostId || p.ready);
      if (room.players.length < 2) {
        sendJson(ws, { type: 'error', payload: { message: 'Cần tối thiểu 2 người chơi (hoặc thêm Bot) để bắt đầu.' } });
        return;
      }
      if (!allConnected) {
        sendJson(ws, { type: 'error', payload: { message: 'Đang chờ người chơi mất kết nối quay lại phòng.' } });
        return;
      }
      if (!allReady) {
        sendJson(ws, { type: 'error', payload: { message: 'Chờ tất cả người chơi bấm Sẵn sàng.' } });
        return;
      }
      room.roundNumber = 0;
      for (const p of room.players) {
        p.seriesWins = 0;
        p.rematchVoted = p.isBot;
      }
      this.startRound(room);
      return;
    }

    if (msg.type === 'room_rematch_vote' && (room.status === 'match_end' || room.status === 'round_end')) {
      if (!this.lobbyActionLimiter.allow(session.playerId)) return;
      const p = room.players.find((x) => x.id === session.playerId && !x.isBot);
      if (p) {
        p.rematchVoted = true;
        const humans = room.players.filter((x) => !x.isBot && x.connected);
        if (humans.length > 0 && humans.every((h) => h.rematchVoted)) {
          if (room.status === 'match_end') {
            this.purgeAiTakeoverSlots(room);
            if (room.players.length < 2) {
              this.clearRoomTimers(room);
              room.status = 'lobby';
              room.gameState = null;
              room.result = null;
              room.roundNumber = 0;
              for (const pl of room.players) {
                pl.seriesWins = 0;
                pl.ready = pl.isBot || pl.id === room.hostId;
                pl.rematchVoted = pl.isBot;
              }
              this.broadcastRoom(room);
              this.broadcastOnlineStats();
              this.broadcastUsersDirectory();
              return;
            }
            room.roundNumber = 0;
            for (const pl of room.players) {
              pl.seriesWins = 0;
              pl.rematchVoted = pl.isBot;
            }
          }
          this.startRound(room);
        } else {
          this.broadcastRoom(room);
        }
      }
      return;
    }

    if (msg.type === 'room_back_lobby' && room.hostId === session.playerId) {
      if (!this.lobbyActionLimiter.allow(session.playerId)) return;
      this.clearRoomTimers(room);
      this.purgeAiTakeoverSlots(room);
      room.status = 'lobby';
      room.gameState = null;
      room.result = null;
      room.roundNumber = 0;
      for (const p of room.players) {
        p.seriesWins = 0;
        p.ready = p.isBot || p.id === room.hostId;
        p.rematchVoted = p.isBot;
      }
      this.broadcastRoom(room);
      this.broadcastOnlineStats();
      this.broadcastUsersDirectory();
      return;
    }

    if (msg.type === 'room_invite' && room.status === 'lobby') {
      if (!this.inviteLimiter.allow(session.playerId)) {
        sendJson(ws, { type: 'error', payload: { message: 'Bạn gửi lời mời quá nhanh. Vui lòng đợi ít giây.' } });
        return;
      }
      const targetUserId = String(msg.payload?.targetUserId || '');
      if (!targetUserId || targetUserId === session.playerId) return;
      if (room.players.length >= room.config.maxPlayers) {
        sendJson(ws, { type: 'error', payload: { message: 'Phòng đã đủ số lượng người chơi.' } });
        return;
      }
      if (room.players.some((p) => p.id === targetUserId)) {
        sendJson(ws, { type: 'error', payload: { message: 'Người chơi này đã ở trong phòng.' } });
        return;
      }
      const targetSession = this.clientsByPlayerId.get(targetUserId);
      if (!targetSession || targetSession.ws.readyState !== WebSocket.OPEN) {
        sendJson(ws, { type: 'error', payload: { message: 'Người chơi này hiện không còn trực tuyến.' } });
        return;
      }
      const catalog = GAME_CATALOG.find((g) => g.id === room.gameId);
      const inviteEvent: RoomInviteEvent = {
        id: `inv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        roomCode: room.code,
        gameId: room.gameId,
        gameTitle: catalog?.title ?? room.gameId,
        fromUserId: session.playerId,
        fromNickname: session.nickname,
        fromAvatarId: session.avatarId,
        ts: Date.now(),
      };
      sendJson(targetSession.ws, { type: 'room_invite_received', payload: inviteEvent });
      return;
    }

    if (msg.type === 'room_reaction') {
      if (!this.reactionLimiter.allow(session.playerId)) return;
      const label = String(msg.payload?.label || '').slice(0, 24);
      const p = room.players.find((x) => x.id === session.playerId);
      if (!label || !p) return;
      const event: ReactionEvent = {
        id: `${Date.now()}_${Math.random()}`,
        playerId: p.id,
        nickname: p.nickname,
        slotIndex: p.slotIndex,
        label,
        ts: Date.now(),
      };
      for (const pl of room.players) {
        if (pl.isBot) continue;
        const s = this.clientsByPlayerId.get(pl.id);
        sendJson(s?.ws, { type: 'room_reaction', payload: event });
      }
      return;
    }

    if (msg.type === 'game_action') {
      if (!this.actionLimiter.allow(session.playerId)) return;
      this.handleGameAction(room, session.playerId, (msg.payload ?? {}) as Record<string, unknown>);
    }
  }

  public handleSocketClose(ws: WebSocket): void {
    const session = this.clientsByWs.get(ws);
    if (!session) return;
    this.clientsByWs.delete(ws);
    if (this.clientsByPlayerId.get(session.playerId)?.ws === ws) {
      this.clientsByPlayerId.delete(session.playerId);
      this.removePlayerFromQueue(session.playerId, false);
      this.leaveCurrentRoom(session, false, false);
      this.broadcastOnlineStats();
      this.broadcastUsersDirectory();
    }
  }
}
