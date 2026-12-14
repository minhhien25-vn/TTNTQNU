import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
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
} from './src/game/types.ts';
import { generateRoomCode } from './src/game/rng.ts';
import {
  applyCaroMove,
  createCaroState,
  getAutoWinLength,
  pickCaroAIMove,
  type CaroState,
} from './src/game/caro.ts';
import {
  applyConnect4Move,
  createConnect4State,
  pickConnect4AIMove,
  type Connect4State,
} from './src/game/connect4.ts';
import {
  applyTypingProgress,
  createTypingRaceState,
  stepTypingBot,
  type TypingRaceState,
} from './src/game/typing.ts';
import {
  applyMinesweeperAction,
  createMinesweeperState,
  stepMinesweeperBot,
  type MinesweeperGameState,
} from './src/game/minesweeper.ts';
import {
  advanceQuizQuestion,
  createQuizBattleState,
  getQuizBotPlan,
  resolveQuizRound,
  submitQuizAnswer,
  type QuizBattleState,
} from './src/game/quiz.ts';
import {
  createSnakeBattleState,
  pickSnakeAIDir,
  setSnakeDirection,
  stepSnakeTick,
  type SnakeBattleState,
  type SnakeDir,
} from './src/game/snake.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// --- Persistent Auth & Session Store ---
const DATA_DIR = path.resolve(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');

interface StoredUser {
  id: string;
  username: string;
  usernameLower: string;
  passwordSalt: string;
  passwordHash: string;
  nickname: string;
  avatarId: number;
  createdAt: number;
}

const usersById = new Map<string, StoredUser>();
const usersByUsername = new Map<string, StoredUser>();
const sessions = new Map<string, string>(); // token -> userId

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadAuthStore() {
  try {
    if (fs.existsSync(USERS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(USERS_FILE, 'utf-8')) as StoredUser[];
      for (const u of raw) {
        if (u && u.id && u.usernameLower) {
          usersById.set(u.id, u);
          usersByUsername.set(u.usernameLower, u);
        }
      }
    }
    if (fs.existsSync(SESSIONS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf-8')) as Record<string, string>;
      for (const [token, uid] of Object.entries(raw)) {
        if (usersById.has(uid)) {
          sessions.set(token, uid);
        }
      }
    }
  } catch (err) {
    console.warn('Could not load auth store:', err);
  }
}

function saveUsers() {
  ensureDataDir();
  fs.writeFileSync(USERS_FILE, JSON.stringify(Array.from(usersById.values()), null, 2), 'utf-8');
}

function saveSessions() {
  ensureDataDir();
  const obj: Record<string, string> = {};
  for (const [t, uid] of sessions.entries()) obj[t] = uid;
  fs.writeFileSync(SESSIONS_FILE, JSON.stringify(obj, null, 2), 'utf-8');
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string, salt: string, expectedHex: string): boolean {
  const actual = Buffer.from(hashPassword(password, salt), 'hex');
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function toPublicUser(u: StoredUser) {
  return {
    id: u.id,
    username: u.username,
    nickname: u.nickname,
    avatarId: u.avatarId,
  };
}

function extractBearerToken(req: express.Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return auth.slice(7).trim() || null;
}

loadAuthStore();

// --- Game Validation & Config Clamping ---
const VALID_GAME_IDS = new Set<GameId>(GAME_CATALOG.map((g) => g.id));

function isValidGameId(val: unknown): val is GameId {
  return typeof val === 'string' && VALID_GAME_IDS.has(val as GameId);
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function sanitizeRoomConfig(
  gameId: GameId,
  base: RoomConfig,
  patch?: Partial<RoomConfig>,
  minPlayersFloor = 0
): RoomConfig {
  const catalog = GAME_CATALOG.find((g) => g.id === gameId)!;
  const merged = { ...base, ...(patch ?? {}) };

  const maxPlayers = clampInt(
    merged.maxPlayers,
    Math.max(catalog.minPlayers, minPlayersFloor),
    catalog.maxPlayers,
    base.maxPlayers
  );
  const bestOf = 1 as const;
  const turnTimeSec = clampInt(merged.turnTimeSec, 10, 60, base.turnTimeSec);
  const caroSize = clampInt(merged.caroSize, 3, 10, base.caroSize);
  const caroWinLength = getAutoWinLength(caroSize);
  const caroBlockTwoEnds = Boolean(merged.caroBlockTwoEnds);
  const c4Cols = 8;
  const c4Rows = 7;
  const msSize = 'medium' as const;
  const msPenalty = merged.msPenalty === 'eliminate' ? 'eliminate' : 'freeze';
  const snakeMode = merged.snakeMode === 'arena' ? 'arena' : 'tron';
  const snakeTargetScore = clampInt(merged.snakeTargetScore, 5, 30, base.snakeTargetScore);
  const quizCategory = 'mixed' as const;
  const quizTimePerQ = clampInt(merged.quizTimePerQ, 5, 30, base.quizTimePerQ);

  return {
    maxPlayers,
    bestOf,
    turnTimeSec,
    caroSize,
    caroWinLength,
    caroBlockTwoEnds,
    c4Cols,
    c4Rows,
    typingLang: 'en',
    msSize,
    msPenalty,
    snakeMode,
    snakeTargetScore,
    quizCategory,
    quizTimePerQ,
  };
}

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
  gameState: unknown;
  result: MatchResultSummary | null;
  tickTimer: ReturnType<typeof setInterval> | null;
  botTimers: Map<string, ReturnType<typeof setTimeout>>;
  disconnectTimers: Map<string, ReturnType<typeof setTimeout>>;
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

const clientsByWs = new Map<WebSocket, ClientSession>();
const clientsByPlayerId = new Map<string, ClientSession>();
const rooms = new Map<string, ServerRoom>();
const matchmakingQueue: MatchmakingTicket[] = [];

function sendJson(ws: WebSocket | undefined, payload: unknown) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(payload));
}

function getOnlineCounts(): { total: number; byGame: Record<GameId, number> } {
  const byGame: Record<GameId, number> = {
    caro: 0,
    connect4: 0,
    typing: 0,
    minesweeper: 0,
    snake: 0,
    quiz: 0,
  };
  for (const r of rooms.values()) {
    const humans = r.players.filter((p) => !p.isBot && p.connected).length;
    byGame[r.gameId] += humans;
  }
  for (const t of matchmakingQueue) {
    byGame[t.gameId] += 1;
  }
  return { total: clientsByPlayerId.size, byGame };
}

function broadcastOnlineStats() {
  const stats = getOnlineCounts();
  const msg = JSON.stringify({ type: 'online_stats', payload: stats });
  for (const session of clientsByPlayerId.values()) {
    if (session.ws.readyState === WebSocket.OPEN) {
      session.ws.send(msg);
    }
  }
}

function sanitizeGameStateForPlayer(room: ServerRoom, viewerId: string): unknown {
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
    return -2; // hidden
  });
  const visibleMines = ms.map.mineMask.map((isMine, idx) => {
    if (revealAll) return isMine;
    if (viewer && viewer.revealed[idx] && isMine) return true;
    return false;
  });

  // Only send full cell arrays for viewer, summary stats for opponents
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
    map: {
      ...ms.map,
      mineMask: visibleMines,
      adjacent: visibleAdjacent,
    },
    players: sanitizedPlayers,
  };
}

function buildRoomSnapshot(room: ServerRoom, viewerId: string): RoomSnapshot {
  return {
    code: room.code,
    gameId: room.gameId,
    hostId: room.hostId,
    status: room.status,
    roundNumber: room.roundNumber,
    config: room.config,
    players: room.players,
    gameState: sanitizeGameStateForPlayer(room, viewerId),
    result: room.result,
    serverTime: Date.now(),
  };
}

function broadcastRoom(room: ServerRoom) {
  for (const p of room.players) {
    if (p.isBot) continue;
    const session = clientsByPlayerId.get(p.id);
    if (session) {
      sendJson(session.ws, {
        type: 'room_state',
        payload: buildRoomSnapshot(room, p.id),
      });
    }
  }
}

function clearRoomTimers(room: ServerRoom) {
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

function cleanupRoomIfEmpty(room: ServerRoom) {
  const hasHumans = room.players.some((p) => !p.isBot);
  if (!hasHumans) {
    clearRoomTimers(room);
    for (const t of room.disconnectTimers.values()) clearTimeout(t);
    room.disconnectTimers.clear();
    rooms.delete(room.code);
    broadcastOnlineStats();
  }
}

function normalizeRoomCode(raw: string): string {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length === 6) return `${clean.slice(0, 3)}-${clean.slice(3)}`;
  return raw.toUpperCase().trim();
}

function findNextFreeSlot(room: ServerRoom): number {
  const used = new Set(room.players.map((p) => p.slotIndex));
  for (let i = 0; i < room.config.maxPlayers; i++) {
    if (!used.has(i)) return i;
  }
  return -1;
}

function createRoomInstance(
  gameId: GameId,
  host: { playerId: string; nickname: string; avatarId: number },
  overrides?: Partial<RoomConfig>
): ServerRoom {
  let code = generateRoomCode();
  while (rooms.has(code)) code = generateRoomCode();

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
    nextRoundTimer: null,
    quizBotQuestionIdx: -1,
    lastTickAt: Date.now(),
  };

  rooms.set(code, room);
  return room;
}

function addBotToRoom(room: ServerRoom, difficulty: AIDifficulty): boolean {
  if (room.status !== 'lobby') return false;
  const slot = findNextFreeSlot(room);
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

function finalizeRound(room: ServerRoom, winnerId: string | null, reason: string) {
  clearRoomTimers(room);

  if (!room.players.some((p) => !p.isBot)) {
    cleanupRoomIfEmpty(room);
    return;
  }

  if (winnerId) {
    const wp = room.players.find((p) => p.id === winnerId);
    if (wp) wp.seriesWins += 1;
  }

  const neededWins = Math.ceil(room.config.bestOf / 2);
  const seriesWinner = room.players.find((p) => p.seriesWins >= neededWins) ?? null;
  const isSeriesOver = room.config.bestOf === 1 || seriesWinner !== null;

  const rankings = buildRankings(room, winnerId);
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

  broadcastRoom(room);

  // If BO3/BO5 and series not finished, automatically launch next round after 4.5s
  if (!isSeriesOver) {
    room.nextRoundTimer = setTimeout(() => {
      if (rooms.has(room.code) && room.status === 'round_end') {
        startRound(room);
      }
    }, 4500);
  }
}

function buildRankings(room: ServerRoom, winnerId: string | null): MatchResultSummary['rankings'] {
  return [...room.players]
    .sort((a, b) => {
      if (a.id === winnerId) return -1;
      if (b.id === winnerId) return 1;

      if (room.gameId === 'quiz' && room.gameState) {
        const qs = (room.gameState as QuizBattleState).players;
        const pa = qs[a.id];
        const pb = qs[b.id];
        if (pa && pb) {
          if (pb.points !== pa.points) return pb.points - pa.points;
          if (pb.correctCount !== pa.correctCount) return pb.correctCount - pa.correctCount;
          return pa.totalResponseMs - pb.totalResponseMs;
        }
      } else if (room.gameId === 'typing' && room.gameState) {
        const ts = (room.gameState as TypingRaceState).players;
        const pa = ts[a.id];
        const pb = ts[b.id];
        if (pa && pb) {
          const fa = pa.finishTimeMs ?? Number.POSITIVE_INFINITY;
          const fb = pb.finishTimeMs ?? Number.POSITIVE_INFINITY;
          if (fa !== fb) return fa - fb;
          if (pb.progressIndex !== pa.progressIndex) return pb.progressIndex - pa.progressIndex;
          return pb.wpm - pa.wpm;
        }
      } else if (room.gameId === 'minesweeper' && room.gameState) {
        const ms = (room.gameState as MinesweeperGameState).players;
        const pa = ms[a.id];
        const pb = ms[b.id];
        if (pa && pb) {
          if (pa.eliminated !== pb.eliminated) return pa.eliminated ? 1 : -1;
          if (pb.revealedSafeCount !== pa.revealedSafeCount) {
            return pb.revealedSafeCount - pa.revealedSafeCount;
          }
          return (pa.finishTimeMs ?? Number.POSITIVE_INFINITY) - (pb.finishTimeMs ?? Number.POSITIVE_INFINITY);
        }
      } else if (room.gameId === 'snake' && room.gameState) {
        const ss = (room.gameState as SnakeBattleState).snakes;
        const pa = ss[a.id];
        const pb = ss[b.id];
        if (pa && pb) {
          if (pa.alive !== pb.alive) return pa.alive ? -1 : 1;
          const da = pa.diedAtTick ?? Number.POSITIVE_INFINITY;
          const db = pb.diedAtTick ?? Number.POSITIVE_INFINITY;
          if (da !== db) return db - da;
          return pb.score - pa.score;
        }
      }

      return b.seriesWins - a.seriesWins;
    })
    .map((p) => {
      let metricLabel = `${p.seriesWins} thắng`;
      if (room.gameId === 'typing' && room.gameState) {
        const ts = (room.gameState as TypingRaceState).players[p.id];
        if (ts) metricLabel = `${ts.wpm} WPM · ${ts.accuracy}%`;
      } else if (room.gameId === 'minesweeper' && room.gameState) {
        const ms = (room.gameState as MinesweeperGameState).players[p.id];
        if (ms) metricLabel = ms.eliminated ? 'Bị loại' : `${ms.progressPct}%`;
      } else if (room.gameId === 'quiz' && room.gameState) {
        const qs = (room.gameState as QuizBattleState).players[p.id];
        if (qs) metricLabel = `${qs.points} điểm · ${qs.correctCount} đúng`;
      } else if (room.gameId === 'snake' && room.gameState) {
        const ss = (room.gameState as SnakeBattleState).snakes[p.id];
        if (ss) metricLabel = ss.alive ? `Sống sót · ${ss.score}` : `Bị loại · ${ss.score}`;
      }
      return {
        playerId: p.id,
        nickname: p.nickname,
        slotIndex: p.slotIndex,
        metricLabel,
        seriesWins: p.seriesWins,
        isWinner: p.id === winnerId,
      };
    });
}

function startRound(room: ServerRoom) {
  clearRoomTimers(room);
  room.status = 'playing';
  room.roundNumber += 1;
  room.result = null;
  room.quizBotQuestionIdx = -1;
  const now = Date.now();
  const seed = `${room.code}_${room.roundNumber}_${now}`;
  const playerSpecs = room.players.map((p) => ({ id: p.id, slotIndex: p.slotIndex }));

  if (room.gameId === 'caro') {
    const startingSlot: 0 | 1 = room.roundNumber % 2 === 1 ? 0 : 1;
    room.gameState = createCaroState(
      room.config.caroSize,
      room.config.caroWinLength,
      room.config.caroBlockTwoEnds,
      room.config.turnTimeSec,
      now,
      startingSlot
    );
    broadcastRoom(room);
    scheduleTurnGameLoop(room);
    maybeScheduleBotTurn(room);
    return;
  }

  if (room.gameId === 'connect4') {
    const startingSlot: 0 | 1 = room.roundNumber % 2 === 1 ? 0 : 1;
    room.gameState = createConnect4State(
      room.config.c4Cols,
      room.config.c4Rows,
      room.config.turnTimeSec,
      now,
      startingSlot
    );
    broadcastRoom(room);
    scheduleTurnGameLoop(room);
    maybeScheduleBotTurn(room);
    return;
  }

  if (room.gameId === 'typing') {
    room.gameState = createTypingRaceState(room.config.typingLang, seed, playerSpecs, now);
    room.lastTickAt = now;
    broadcastRoom(room);
    room.tickTimer = setInterval(() => {
      const curNow = Date.now();
      const dt = Math.min(400, curNow - room.lastTickAt);
      room.lastTickAt = curNow;
      let st = room.gameState as TypingRaceState;
      if (curNow < st.countdownEnd) return;
      if (!st.startedAt) {
        st = { ...st, startedAt: st.countdownEnd };
      }
      let changed = false;
      for (const p of room.players) {
        if (p.isBot && !st.players[p.id]?.finished) {
          st = stepTypingBot(st, p.id, p.botDifficulty ?? 'medium', dt, curNow);
          changed = true;
        }
      }
      room.gameState = st;
      if (st.winnerId) {
        finalizeRound(room, st.winnerId, 'Hoàn thành đoạn văn nhanh nhất');
        return;
      }
      if (changed) broadcastRoom(room);
    }, 180);
    return;
  }

  if (room.gameId === 'minesweeper') {
    room.gameState = createMinesweeperState(
      room.config.msSize,
      room.config.msPenalty,
      seed,
      playerSpecs,
      now
    );
    room.lastTickAt = now;
    broadcastRoom(room);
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
        finalizeRound(room, st.winnerId, 'Mở hết toàn bộ ô an toàn trước');
        return;
      }
      if (changed) broadcastRoom(room);
    }, 220);
    return;
  }

  if (room.gameId === 'quiz') {
    room.gameState = createQuizBattleState(
      room.config.quizCategory,
      room.config.quizTimePerQ,
      seed,
      playerSpecs,
      now
    );
    broadcastRoom(room);
    scheduleQuizBotsForCurrentQuestion(room);
    room.tickTimer = setInterval(() => {
      const curNow = Date.now();
      let st = room.gameState as QuizBattleState;
      if (st.phase === 'question' && curNow >= st.questionDeadline) {
        st = resolveQuizRound(st, curNow);
        room.gameState = st;
        if (st.phase === 'finished') {
          finalizeRound(
            room,
            st.winnerId,
            st.winnerId ? 'Điểm tốc độ cao nhất sau loạt câu hỏi' : 'Hòa điểm sau loạt câu hỏi'
          );
          return;
        }
        broadcastRoom(room);
      } else if (st.phase === 'reveal' && curNow >= st.revealUntil) {
        st = advanceQuizQuestion(st, curNow);
        room.gameState = st;
        if (st.phase === 'finished') {
          finalizeRound(
            room,
            st.winnerId,
            st.winnerId ? 'Điểm tốc độ cao nhất sau loạt câu hỏi' : 'Hòa điểm sau loạt câu hỏi'
          );
          return;
        }
        broadcastRoom(room);
        scheduleQuizBotsForCurrentQuestion(room);
      }
    }, 200);
    return;
  }

  if (room.gameId === 'snake') {
    const st = createSnakeBattleState(
      room.config.snakeMode,
      room.config.snakeTargetScore,
      seed,
      playerSpecs,
      now
    );
    room.gameState = st;
    broadcastRoom(room);
    room.tickTimer = setInterval(() => {
      const curNow = Date.now();
      let current = room.gameState as SnakeBattleState;
      if (curNow < current.countdownEnd) return;

      // Bots decide directions right before tick
      for (const p of room.players) {
        if (p.isBot && current.snakes[p.id]?.alive) {
          const dir = pickSnakeAIDir(current, p.id, p.botDifficulty ?? 'medium');
          current = setSnakeDirection(current, p.id, dir);
        }
      }

      current = stepSnakeTick(current, curNow);
      room.gameState = current;
      broadcastRoom(room);

      if (current.winnerId || current.isDraw) {
        finalizeRound(
          room,
          current.winnerId,
          current.isDraw ? 'Hòa — cùng va chạm đồng thời' : 'Sinh tồn cuối cùng trên đấu trường'
        );
      }
    }, st.tickMs);
  }
}

function scheduleTurnGameLoop(room: ServerRoom) {
  room.tickTimer = setInterval(() => {
    const now = Date.now();
    if (room.gameId === 'caro') {
      const st = room.gameState as CaroState;
      if (st.winnerSlot !== null) return;
      if (now >= st.turnDeadline) {
        // Timeout forfeit turn -> opponent wins!
        const winnerSlot = st.currentTurn === 0 ? 1 : 0;
        const winner = room.players.find((p) => p.slotIndex === winnerSlot) ?? null;
        finalizeRound(room, winner?.id ?? null, 'Đối thủ hết thời gian suy nghĩ');
      }
    } else if (room.gameId === 'connect4') {
      const st = room.gameState as Connect4State;
      if (st.winnerSlot !== null) return;
      if (now >= st.turnDeadline) {
        const winnerSlot = st.currentTurn === 0 ? 1 : 0;
        const winner = room.players.find((p) => p.slotIndex === winnerSlot) ?? null;
        finalizeRound(room, winner?.id ?? null, 'Đối thủ hết thời gian thả xu');
      }
    }
  }, 400);
}

function maybeScheduleBotTurn(room: ServerRoom) {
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
      handleGameAction(room, activePlayer.id, { index: idx });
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
      const col = pickConnect4AIMove(
        cur,
        activePlayer.slotIndex as 0 | 1,
        activePlayer.botDifficulty ?? 'medium'
      );
      handleGameAction(room, activePlayer.id, { col });
    }, delay);
    room.botTimers.set(activePlayer.id, timer);
  }
}

function scheduleQuizBotsForCurrentQuestion(room: ServerRoom) {
  const st = room.gameState as QuizBattleState;
  if (!st || st.phase !== 'question') return;
  if (room.quizBotQuestionIdx === st.currentIndex) return;
  room.quizBotQuestionIdx = st.currentIndex;

  const q = st.questions[st.currentIndex];
  if (!q) return;

  for (const p of room.players) {
    if (!p.isBot || !st.players[p.id]?.alive) continue;
    const plan = getQuizBotPlan(p.botDifficulty ?? 'medium', q.correctIndex);
    const questionIndexSnapshot = st.currentIndex;
    const timer = setTimeout(() => {
      if (room.status !== 'playing' || room.gameId !== 'quiz') return;
      const cur = room.gameState as QuizBattleState;
      if (cur.phase !== 'question' || cur.currentIndex !== questionIndexSnapshot) return;
      handleGameAction(room, p.id, { optionIndex: plan.optionIndex });
    }, plan.delayMs);
    room.botTimers.set(`${p.id}_${questionIndexSnapshot}`, timer);
  }
}

function handleGameAction(room: ServerRoom, playerId: string, action: Record<string, unknown>) {
  if (room.status !== 'playing') return;
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return;
  const now = Date.now();

  if (room.gameId === 'caro') {
    const idx = Number(action.index);
    const next = applyCaroMove(room.gameState as CaroState, player.slotIndex as 0 | 1, idx, now);
    if (!next) return;
    room.gameState = next;
    if (next.winnerSlot !== null) {
      if (next.winnerSlot === -1) {
        finalizeRound(room, null, 'Hòa — bàn cờ đã kín hết ô');
      } else {
        const w = room.players.find((p) => p.slotIndex === next.winnerSlot);
        finalizeRound(room, w?.id ?? null, `Xếp đủ ${next.winLength} quân liên tiếp`);
      }
      return;
    }
    broadcastRoom(room);
    maybeScheduleBotTurn(room);
    return;
  }

  if (room.gameId === 'connect4') {
    const col = Number(action.col);
    const next = applyConnect4Move(room.gameState as Connect4State, player.slotIndex as 0 | 1, col, now);
    if (!next) return;
    room.gameState = next;
    if (next.winnerSlot !== null) {
      if (next.winnerSlot === -1) {
        finalizeRound(room, null, 'Hòa — bàn đã đầy xu');
      } else {
        const w = room.players.find((p) => p.slotIndex === next.winnerSlot);
        finalizeRound(room, w?.id ?? null, 'Xếp thành công 4 xu liên tiếp');
      }
      return;
    }
    broadcastRoom(room);
    maybeScheduleBotTurn(room);
    return;
  }

  if (room.gameId === 'typing') {
    const progressIndex = Number(action.progressIndex ?? 0);
    const totalKeystrokes = Number(action.totalKeystrokes ?? progressIndex);
    const errorCount = Number(action.errorCount ?? 0);
    const next = applyTypingProgress(
      room.gameState as TypingRaceState,
      playerId,
      progressIndex,
      totalKeystrokes,
      errorCount,
      now
    );
    room.gameState = next;
    if (next.winnerId) {
      finalizeRound(room, next.winnerId, 'Về đích đầu tiên');
      return;
    }
    broadcastRoom(room);
    return;
  }

  if (room.gameId === 'minesweeper') {
    const actType = action.type as 'reveal' | 'flag' | 'chord';
    const index = Number(action.index);
    if (!['reveal', 'flag', 'chord'].includes(actType)) return;
    const next = applyMinesweeperAction(
      room.gameState as MinesweeperGameState,
      playerId,
      { type: actType, index },
      now
    );
    room.gameState = next;
    if (next.winnerId) {
      finalizeRound(room, next.winnerId, 'Mở hết toàn bộ ô an toàn trước');
      return;
    }
    broadcastRoom(room);
    return;
  }

  if (room.gameId === 'quiz') {
    const optionIndex = Number(action.optionIndex);
    if (![0, 1, 2, 3].includes(optionIndex)) return;
    const next = submitQuizAnswer(room.gameState as QuizBattleState, playerId, optionIndex, now);
    room.gameState = next;
    if (next.phase === 'finished') {
      finalizeRound(
        room,
        next.winnerId,
        next.winnerId ? 'Điểm tốc độ cao nhất sau loạt câu hỏi' : 'Hòa điểm sau loạt câu hỏi'
      );
      return;
    }
    broadcastRoom(room);
    return;
  }

  if (room.gameId === 'snake') {
    const dir = action.dir as SnakeDir;
    if (!['up', 'down', 'left', 'right'].includes(dir)) return;
    room.gameState = setSnakeDirection(room.gameState as SnakeBattleState, playerId, dir);
  }
}

function removePlayerFromQueue(playerId: string) {
  const idx = matchmakingQueue.findIndex((t) => t.playerId === playerId);
  if (idx !== -1) {
    matchmakingQueue.splice(idx, 1);
    broadcastOnlineStats();
  }
}

function tryMatchmaking(gameId: GameId, configKey: string) {
  const matching = matchmakingQueue.filter(
    (t) => t.gameId === gameId && t.configKey === configKey
  );
  const catalog = GAME_CATALOG.find((g) => g.id === gameId);
  const needed = catalog?.is1v1 ? 2 : 2;

  if (matching.length >= needed) {
    const picked = matching.slice(0, needed);
    for (const ticket of picked) {
      removePlayerFromQueue(ticket.playerId);
    }

    const host = picked[0];
    const room = createRoomInstance(gameId, host, host.configOverrides);
    const hostSession = clientsByPlayerId.get(host.playerId);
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
      const s = clientsByPlayerId.get(p.playerId);
      if (s) s.roomCode = room.code;
    }

    for (const p of picked) {
      const s = clientsByPlayerId.get(p.playerId);
      sendJson(s?.ws, { type: 'matchmaking_matched', payload: { roomCode: room.code } });
    }
    broadcastOnlineStats();
    startRound(room);
  } else {
    // Update waiting players
    for (const ticket of matching) {
      const s = clientsByPlayerId.get(ticket.playerId);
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
}

function handleMultiplayerVoluntaryLeave(room: ServerRoom, playerId: string) {
  if (!room.gameState) return;
  if (!room.players.some((p) => !p.isBot)) {
    cleanupRoomIfEmpty(room);
    return;
  }
  if (room.players.length === 1) {
    finalizeRound(room, room.players[0].id, 'Đối thủ đã rời khỏi trận đấu');
    return;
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
        finalizeRound(room, alive[0].playerId, 'Sinh tồn cuối cùng trên đấu trường');
      } else if (alive.length === 0) {
        finalizeRound(room, null, 'Trận đấu kết thúc');
      }
    }
    return;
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
        finalizeRound(room, alive[0].playerId, 'Đối thủ đã rời khỏi trận đấu');
        return;
      }
      if (alive.length === 0) {
        finalizeRound(room, null, 'Trận đấu kết thúc');
        return;
      }
      if (nextState.phase === 'question' && alive.every((x) => x.lastAnswerIndex !== null)) {
        nextState = resolveQuizRound(nextState, Date.now());
        room.gameState = nextState;
        if (nextState.phase === 'finished') {
          finalizeRound(
            room,
            nextState.winnerId,
            nextState.winnerId ? 'Điểm tốc độ cao nhất sau loạt câu hỏi' : 'Hòa điểm sau loạt câu hỏi'
          );
          return;
        }
      } else {
        room.gameState = nextState;
      }
    }
    return;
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
        finalizeRound(room, alive[0].playerId, 'Đối thủ đã rời khỏi trận đấu');
      }
    }
    return;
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
}

function leaveCurrentRoom(session: ClientSession, voluntary: boolean) {
  if (!session.roomCode) return;
  const room = rooms.get(session.roomCode);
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
    room.players.splice(idx, 1);

    // Reassign host if needed
    if (room.hostId === session.playerId) {
      const nextHuman = room.players.find((p) => !p.isBot);
      if (nextHuman) {
        room.hostId = nextHuman.id;
        nextHuman.ready = true;
      }
    }

    // If left mid-game voluntarily, update game state or conclude match
    if (voluntary && room.status === 'playing') {
      const catalog = GAME_CATALOG.find((g) => g.id === room.gameId);
      if (catalog?.is1v1) {
        const remaining = room.players[0];
        if (remaining) {
          finalizeRound(room, remaining.id, 'Đối thủ đã rời khỏi trận đấu');
        }
      } else {
        handleMultiplayerVoluntaryLeave(room, session.playerId);
      }
    }

    broadcastRoom(room);
    cleanupRoomIfEmpty(room);
    broadcastOnlineStats();
    return;
  }

  // Accidental disconnect mid-match -> 20s grace window!
  const player = room.players[idx];
  player.connected = false;
  player.disconnectedAt = Date.now();
  broadcastRoom(room);

  const existingTimer = room.disconnectTimers.get(player.id);
  if (existingTimer) clearTimeout(existingTimer);

  const graceTimer = setTimeout(() => {
    room.disconnectTimers.delete(player.id);
    if (!rooms.has(room.code)) return;
    const p = room.players.find((x) => x.id === player.id);
    if (!p || p.connected) return;

    const catalog = GAME_CATALOG.find((g) => g.id === room.gameId);
    if (room.status === 'playing' && catalog?.is1v1) {
      const opp = room.players.find((x) => x.id !== p.id);
      finalizeRound(room, opp?.id ?? null, `${p.nickname} mất kết nối quá 20 giây`);
    } else if (room.status === 'playing') {
      // Multiplayer: hand over to AI so room keeps running smoothly
      p.isBot = true;
      p.botDifficulty = 'medium';
      p.nickname = `${p.nickname} (AI)`;
      p.connected = true;
      p.disconnectedAt = null;
      if (!room.players.some((x) => !x.isBot)) {
        cleanupRoomIfEmpty(room);
        return;
      }
      broadcastRoom(room);
    } else {
      room.players = room.players.filter((x) => x.id !== p.id);
      broadcastRoom(room);
      cleanupRoomIfEmpty(room);
    }
  }, RECONNECT_GRACE_MS);

  room.disconnectTimers.set(player.id, graceTimer);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, online: getOnlineCounts() });
  });

  app.post('/api/auth/register', (req, res) => {
    const rawUsername = String(req.body?.username ?? '').trim();
    const password = String(req.body?.password ?? '');
    const confirmPassword = String(req.body?.confirmPassword ?? '');

    if (rawUsername.length < 3 || rawUsername.length > 20) {
      res.status(400).json({ error: 'Tên đăng nhập phải từ 3 đến 20 ký tự.' });
      return;
    }
    if (!/^[a-zA-Z0-9_.-]+$/.test(rawUsername)) {
      res.status(400).json({ error: 'Tên đăng nhập chỉ gồm chữ không dấu, số và ký tự _ . -' });
      return;
    }
    if (password.length < 6 || password.length > 64) {
      res.status(400).json({ error: 'Mật khẩu phải từ 6 đến 64 ký tự.' });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Mật khẩu nhập lại không khớp.' });
      return;
    }

    const usernameLower = rawUsername.toLowerCase();
    if (usersByUsername.has(usernameLower)) {
      res.status(409).json({ error: 'Tên đăng nhập này đã tồn tại.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const user: StoredUser = {
      id: crypto.randomUUID(),
      username: rawUsername,
      usernameLower,
      passwordSalt: salt,
      passwordHash: hashPassword(password, salt),
      nickname: rawUsername,
      avatarId: Math.floor(Math.random() * 8),
      createdAt: Date.now(),
    };
    usersById.set(user.id, user);
    usersByUsername.set(user.usernameLower, user);
    saveUsers();

    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, user.id);
    saveSessions();

    res.status(201).json({ token, user: toPublicUser(user) });
  });

  app.post('/api/auth/login', (req, res) => {
    const rawUsername = String(req.body?.username ?? '').trim();
    const password = String(req.body?.password ?? '');
    const user = usersByUsername.get(rawUsername.toLowerCase());

    if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      res.status(401).json({ error: 'Sai tên đăng nhập hoặc mật khẩu.' });
      return;
    }

    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, user.id);
    saveSessions();

    res.json({ token, user: toPublicUser(user) });
  });

  app.get('/api/auth/me', (req, res) => {
    const token = extractBearerToken(req);
    const userId = token ? sessions.get(token) : undefined;
    const user = userId ? usersById.get(userId) : undefined;
    if (!user) {
      res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ.' });
      return;
    }
    res.json({ user: toPublicUser(user) });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token && sessions.delete(token)) {
      saveSessions();
    }
    res.json({ ok: true });
  });

  app.patch('/api/auth/profile', (req, res) => {
    const token = extractBearerToken(req);
    const userId = token ? sessions.get(token) : undefined;
    const user = userId ? usersById.get(userId) : undefined;
    if (!user) {
      res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ.' });
      return;
    }

    const nickname = String(req.body?.nickname ?? user.nickname).trim().slice(0, 20);
    if (nickname.length < 2) {
      res.status(400).json({ error: 'Biệt danh phải tối thiểu 2 ký tự.' });
      return;
    }
    const avatarId = clampInt(req.body?.avatarId, 0, 7, user.avatarId);

    user.nickname = nickname;
    user.avatarId = avatarId;
    saveUsers();

    const liveSession = clientsByPlayerId.get(user.id);
    if (liveSession) {
      liveSession.nickname = nickname;
      liveSession.avatarId = avatarId;
      if (liveSession.roomCode) {
        const room = rooms.get(liveSession.roomCode);
        const p = room?.players.find((x) => x.id === user.id);
        if (room && p) {
          p.nickname = nickname;
          p.avatarId = avatarId;
          broadcastRoom(room);
        }
      }
    }

    res.json({ user: toPublicUser(user) });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      let msg: { type: string; payload?: Record<string, unknown> };
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      if (msg.type === 'ping') {
        sendJson(ws, { type: 'pong', payload: { clientTs: msg.payload?.clientTs ?? Date.now() } });
        return;
      }

      if (msg.type === 'hello') {
        const token = typeof msg.payload?.token === 'string' ? msg.payload.token.trim() : '';
        const authedUserId = token ? sessions.get(token) : undefined;
        const authedUser = authedUserId ? usersById.get(authedUserId) : undefined;
        if (!authedUser) {
          sendJson(ws, {
            type: 'auth_error',
            payload: { message: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' },
          });
          ws.close(4001, 'Unauthorized');
          return;
        }

        const playerId = authedUser.id;
        const nickname = authedUser.nickname;
        const avatarId = authedUser.avatarId;

        const prevSession = clientsByPlayerId.get(playerId);
        let restoredRoomCode: string | null = null;
        if (prevSession && prevSession.roomCode && rooms.has(prevSession.roomCode)) {
          restoredRoomCode = prevSession.roomCode;
        } else {
          // Check if playerId is in any active room awaiting reconnection
          for (const r of rooms.values()) {
            if (r.players.some((p) => p.id === playerId && !p.isBot)) {
              restoredRoomCode = r.code;
              break;
            }
          }
        }

        if (prevSession && prevSession.ws !== ws) {
          clientsByWs.delete(prevSession.ws);
          if (prevSession.ws.readyState === WebSocket.OPEN) {
            prevSession.ws.close(4000, 'Session replaced');
          }
        }

        const session: ClientSession = {
          ws,
          playerId,
          nickname,
          avatarId,
          roomCode: restoredRoomCode,
        };
        clientsByWs.set(ws, session);
        clientsByPlayerId.set(playerId, session);

        sendJson(ws, { type: 'online_stats', payload: getOnlineCounts() });
        broadcastOnlineStats();

        // Restore active room if reconnecting within 20s!
        if (restoredRoomCode) {
          const room = rooms.get(restoredRoomCode);
          if (room) {
            const p = room.players.find((x) => x.id === playerId);
            if (p) {
              p.connected = true;
              p.disconnectedAt = null;
              p.nickname = nickname;
              p.avatarId = avatarId;
              const t = room.disconnectTimers.get(playerId);
              if (t) {
                clearTimeout(t);
                room.disconnectTimers.delete(playerId);
              }
              broadcastRoom(room);
            }
          }
        }
        return;
      }

      const session = clientsByWs.get(ws);
      if (!session) return;

      if (msg.type === 'update_profile') {
        session.nickname = String(msg.payload?.nickname || session.nickname).slice(0, 20);
        session.avatarId = Number(msg.payload?.avatarId ?? session.avatarId) % 8;
        if (session.roomCode) {
          const room = rooms.get(session.roomCode);
          const p = room?.players.find((x) => x.id === session.playerId);
          if (room && p) {
            p.nickname = session.nickname;
            p.avatarId = session.avatarId;
            broadcastRoom(room);
          }
        }
        return;
      }

      if (msg.type === 'matchmaking_join') {
        const gameId = msg.payload?.gameId;
        if (!isValidGameId(gameId)) {
          sendJson(ws, { type: 'error', payload: { message: 'Trò chơi không hợp lệ.' } });
          return;
        }
        leaveCurrentRoom(session, true);
        removePlayerFromQueue(session.playerId);
        const rawOverrides = (msg.payload?.configOverrides ?? {}) as Partial<RoomConfig>;
        const safeConfig = sanitizeRoomConfig(gameId, getDefaultConfig(gameId), rawOverrides);
        const configKey =
          gameId === 'caro' ? `caro_${safeConfig.caroSize}` : `${gameId}_default`;

        matchmakingQueue.push({
          playerId: session.playerId,
          nickname: session.nickname,
          avatarId: session.avatarId,
          gameId,
          configKey,
          configOverrides: safeConfig,
          joinedAt: Date.now(),
        });
        broadcastOnlineStats();
        tryMatchmaking(gameId, configKey);
        return;
      }

      if (msg.type === 'matchmaking_cancel') {
        removePlayerFromQueue(session.playerId);
        sendJson(ws, {
          type: 'matchmaking_status',
          payload: { searching: false, gameId: null, foundCount: 0, neededCount: 2, elapsedSec: 0 },
        });
        return;
      }

      if (msg.type === 'room_create') {
        const gameId = msg.payload?.gameId;
        if (!isValidGameId(gameId)) {
          sendJson(ws, { type: 'error', payload: { message: 'Trò chơi không hợp lệ.' } });
          return;
        }
        leaveCurrentRoom(session, true);
        removePlayerFromQueue(session.playerId);
        const overrides = (msg.payload?.configOverrides ?? {}) as Partial<RoomConfig>;
        const room = createRoomInstance(gameId, session, overrides);
        session.roomCode = room.code;
        broadcastRoom(room);
        broadcastOnlineStats();
        return;
      }

      if (msg.type === 'room_join') {
        const code = normalizeRoomCode(String(msg.payload?.code || ''));
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, { type: 'error', payload: { message: `Không tìm thấy phòng ${code}.` } });
          return;
        }
        // Check reconnect into same room
        const existing = room.players.find((p) => p.id === session.playerId);
        if (existing) {
          existing.connected = true;
          existing.disconnectedAt = null;
          session.roomCode = room.code;
          broadcastRoom(room);
          return;
        }
        if (room.status !== 'lobby') {
          sendJson(ws, { type: 'error', payload: { message: 'Phòng này đang trong trận đấu.' } });
          return;
        }
        const slot = findNextFreeSlot(room);
        if (slot === -1) {
          sendJson(ws, { type: 'error', payload: { message: 'Phòng đã đủ số lượng người chơi.' } });
          return;
        }

        leaveCurrentRoom(session, true);
        removePlayerFromQueue(session.playerId);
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
        broadcastRoom(room);
        broadcastOnlineStats();
        return;
      }

      if (msg.type === 'room_leave') {
        leaveCurrentRoom(session, true);
        return;
      }

      if (!session.roomCode) return;
      const room = rooms.get(session.roomCode);
      if (!room) return;

      if (msg.type === 'room_update_config' && room.hostId === session.playerId && room.status === 'lobby') {
        const patch = (msg.payload?.config ?? {}) as Partial<RoomConfig>;
        room.config = sanitizeRoomConfig(room.gameId, room.config, patch, room.players.length);
        broadcastRoom(room);
        return;
      }

      if (msg.type === 'room_add_bot' && room.hostId === session.playerId && room.status === 'lobby') {
        const diff = (msg.payload?.difficulty as AIDifficulty) ?? 'medium';
        if (addBotToRoom(room, diff)) {
          broadcastRoom(room);
        }
        return;
      }

      if (msg.type === 'room_kick' && room.hostId === session.playerId && room.status === 'lobby') {
        const targetId = String(msg.payload?.playerId || '');
        if (targetId === room.hostId) return;
        const target = room.players.find((p) => p.id === targetId);
        if (!target) return;
        room.players = room.players.filter((p) => p.id !== targetId);
        if (!target.isBot) {
          const ts = clientsByPlayerId.get(targetId);
          if (ts) {
            ts.roomCode = null;
            sendJson(ts.ws, { type: 'kicked', payload: { message: 'Chủ phòng đã mời bạn ra khỏi phòng.' } });
          }
        }
        broadcastRoom(room);
        return;
      }

      if (msg.type === 'room_toggle_ready' && room.status === 'lobby') {
        const p = room.players.find((x) => x.id === session.playerId);
        if (p) {
          p.ready = !p.ready;
          broadcastRoom(room);
        }
        return;
      }

      if (msg.type === 'room_start' && room.hostId === session.playerId && room.status === 'lobby') {
        const allReady = room.players.every((p) => p.isBot || p.id === room.hostId || p.ready);
        if (room.players.length < 2) {
          sendJson(ws, { type: 'error', payload: { message: 'Cần tối thiểu 2 người chơi (hoặc thêm Bot) để bắt đầu.' } });
          return;
        }
        if (!allReady) {
          sendJson(ws, { type: 'error', payload: { message: 'Chờ tất cả người chơi bấm Sẵn sàng.' } });
          return;
        }
        // Reset series scores on fresh start
        room.roundNumber = 0;
        for (const p of room.players) {
          p.seriesWins = 0;
          p.rematchVoted = p.isBot;
        }
        startRound(room);
        return;
      }

      if (msg.type === 'room_rematch_vote' && (room.status === 'match_end' || room.status === 'round_end')) {
        const p = room.players.find((x) => x.id === session.playerId);
        if (p) {
          p.rematchVoted = true;
          const humans = room.players.filter((x) => !x.isBot && x.connected);
          if (humans.length > 0 && humans.every((h) => h.rematchVoted)) {
            if (room.status === 'match_end') {
              room.roundNumber = 0;
              for (const pl of room.players) {
                pl.seriesWins = 0;
                pl.rematchVoted = pl.isBot;
              }
            }
            startRound(room);
          } else {
            broadcastRoom(room);
          }
        }
        return;
      }

      if (msg.type === 'room_back_lobby' && room.hostId === session.playerId) {
        clearRoomTimers(room);
        room.status = 'lobby';
        room.gameState = null;
        room.result = null;
        room.roundNumber = 0;
        for (const p of room.players) {
          p.seriesWins = 0;
          p.ready = p.isBot || p.id === room.hostId;
          p.rematchVoted = p.isBot;
        }
        broadcastRoom(room);
        return;
      }

      if (msg.type === 'room_reaction') {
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
          const s = clientsByPlayerId.get(pl.id);
          sendJson(s?.ws, { type: 'room_reaction', payload: event });
        }
        return;
      }

      if (msg.type === 'game_action') {
        handleGameAction(room, session.playerId, (msg.payload ?? {}) as Record<string, unknown>);
      }
    });

    ws.on('close', () => {
      const session = clientsByWs.get(ws);
      if (!session) return;
      clientsByWs.delete(ws);
      if (clientsByPlayerId.get(session.playerId)?.ws === ws) {
        clientsByPlayerId.delete(session.playerId);
        removePlayerFromQueue(session.playerId);
        leaveCurrentRoom(session, false);
        broadcastOnlineStats();
      }
    });
  });

  // Periodic matchmaking elapsed timer update
  setInterval(() => {
    for (const ticket of matchmakingQueue) {
      const s = clientsByPlayerId.get(ticket.playerId);
      const count = matchmakingQueue.filter(
        (t) => t.gameId === ticket.gameId && t.configKey === ticket.configKey
      ).length;
      sendJson(s?.ws, {
        type: 'matchmaking_status',
        payload: {
          searching: true,
          gameId: ticket.gameId,
          foundCount: count,
          neededCount: 2,
          elapsedSec: Math.floor((Date.now() - ticket.joinedAt) / 1000),
        },
      });
    }
  }, 1000);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`San Giay server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
