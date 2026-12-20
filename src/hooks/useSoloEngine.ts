import { useCallback, useEffect, useRef, useState } from 'react';
import { pickCaroAIMove, type CaroState } from '../game/caro';
import { pickConnect4AIMove, type Connect4State } from '../game/connect4';
import {
  applyPlayerGameAction,
  buildMatchRankings,
  createInitialGameState,
  getMinesweeperWinReason,
  getQuizWinReason,
  getSnakeWinReason,
  getTypingWinReason,
  sanitizeRoomConfig,
} from '../game/matchController';
import { stepMinesweeperBot, type MinesweeperGameState } from '../game/minesweeper';
import type { AnyGameState } from '../game/protocol';
import {
  advanceQuizQuestion,
  getQuizBotPlan,
  getQuizQuestionKey,
  QUIZ_FIXED_POOL_SIZE,
  resolveQuizRound,
  type QuizBattleState,
} from '../game/quiz';
import {
  pickSnakeAIDir,
  setSnakeDirection,
  stepSnakeTick,
  type SnakeBattleState,
} from '../game/snake';
import {
  getDefaultConfig,
  type AIDifficulty,
  type GameId,
  type ReactionEvent,
  type RoomConfig,
  type RoomPlayer,
  type RoomSnapshot,
  type UserProfile,
} from '../game/types';
import { EN_PASSAGES, stepTypingBot, type TypingRaceState } from '../game/typing';

const SOLO_BOT_NAMES = ['AI Mực', 'AI Giấy', 'AI Thước', 'AI Compa', 'AI Chì', 'AI Kẻ Ô'];
const soloSeenTypingTexts = new Set<string>();
const soloSeenQuizKeys = new Set<string>();

export interface SoloLaunchOptions {
  gameId: GameId;
  difficulty: AIDifficulty;
  botCount: number;
  configOverrides?: Partial<RoomConfig>;
}

export function useSoloEngine(profile: UserProfile | null) {
  const [soloRoom, setSoloRoom] = useState<RoomSnapshot | null>(null);
  const [soloReactions, setSoloReactions] = useState<ReactionEvent[]>([]);
  const roomRef = useRef<RoomSnapshot | null>(null);
  roomRef.current = soloRoom;

  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const botTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const nextRoundTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quizScheduledRef = useRef<number>(-1);
  const lastTickAtRef = useRef<number>(Date.now());

  const clearTimers = useCallback(() => {
    if (tickRef.current) {
      clearInterval(tickRef.current);
      tickRef.current = null;
    }
    for (const t of botTimersRef.current) clearTimeout(t);
    botTimersRef.current.clear();
    if (nextRoundTimerRef.current) {
      clearTimeout(nextRoundTimerRef.current);
      nextRoundTimerRef.current = null;
    }
  }, []);

  const scheduleBotTimeout = useCallback((fn: () => void, delayMs: number) => {
    const t = setTimeout(() => {
      botTimersRef.current.delete(t);
      fn();
    }, delayMs);
    botTimersRef.current.add(t);
  }, []);

  const startRoundInternal = useCallback(
    (baseRoom: RoomSnapshot) => {
      clearTimers();
      const now = Date.now();
      const roundNumber = baseRoom.roundNumber + 1;
      const seed = `SOLO_${baseRoom.gameId}_${roundNumber}_${now}`;
      const gameState = createInitialGameState(
        baseRoom.gameId,
        baseRoom.config,
        seed,
        baseRoom.players,
        roundNumber,
        now,
        {
          seenTypingTexts: soloSeenTypingTexts,
          seenQuizKeys: soloSeenQuizKeys,
        }
      );

      if (baseRoom.gameId === 'typing') {
        const ts = gameState as TypingRaceState;
        if (soloSeenTypingTexts.size + ts.passages.length > EN_PASSAGES.length) {
          soloSeenTypingTexts.clear();
        }
        for (const p of ts.passages) soloSeenTypingTexts.add(p.text);
      } else if (baseRoom.gameId === 'quiz') {
        const qs = gameState as QuizBattleState;
        const fixedKeys = qs.questions
          .filter((q) => q.category !== 'math')
          .map((q) => getQuizQuestionKey(q));
        if (soloSeenQuizKeys.size + fixedKeys.length > QUIZ_FIXED_POOL_SIZE) {
          soloSeenQuizKeys.clear();
        }
        for (const key of fixedKeys) soloSeenQuizKeys.add(key);
      }

      quizScheduledRef.current = -1;
      lastTickAtRef.current = now;

      const updated: RoomSnapshot = {
        ...baseRoom,
        status: 'playing',
        roundNumber,
        gameState,
        result: null,
        serverTime: now,
      };
      roomRef.current = updated;
      setSoloRoom(updated);
    },
    [clearTimers]
  );

  const finalizeSoloRound = useCallback(
    (snapshot: RoomSnapshot, winnerId: string | null, reason: string) => {
      clearTimers();
      const players = snapshot.players.map((p) =>
        p.id === winnerId
          ? { ...p, seriesWins: p.seriesWins + 1, rematchVoted: p.isBot }
          : { ...p, rematchVoted: p.isBot }
      );
      const needed = Math.ceil(snapshot.config.bestOf / 2);
      const seriesWinner = players.find((p) => p.seriesWins >= needed) ?? null;
      const isSeriesOver = snapshot.config.bestOf === 1 || seriesWinner !== null;
      const winnerObj = winnerId ? players.find((p) => p.id === winnerId) : null;

      const nextRoom: RoomSnapshot = {
        ...snapshot,
        players,
        status: isSeriesOver ? 'match_end' : 'round_end',
        result: {
          winnerId,
          winnerName: winnerObj?.nickname ?? null,
          reason,
          isSeriesOver,
          seriesWinnerId: seriesWinner?.id ?? (isSeriesOver ? winnerId : null),
          rankings: buildMatchRankings(snapshot.gameId, players, snapshot.gameState, winnerId),
        },
        serverTime: Date.now(),
      };
      roomRef.current = nextRoom;
      setSoloRoom(nextRoom);

      const bot = players.find((p) => p.isBot);
      if (bot) {
        const labels = ['GG', 'Hay lắm', 'Ván nữa!'];
        const chosen = labels[Math.floor(Math.random() * labels.length)];
        scheduleBotTimeout(() => {
          setSoloReactions((prev) => [
            ...prev.slice(-6),
            {
              id: `bot_r_${Date.now()}`,
              playerId: bot.id,
              nickname: bot.nickname,
              slotIndex: bot.slotIndex,
              label: chosen,
              ts: Date.now(),
            },
          ]);
        }, 700);
      }

      if (!isSeriesOver) {
        nextRoundTimerRef.current = setTimeout(() => {
          if (roomRef.current && roomRef.current.status === 'round_end') {
            startRoundInternal(roomRef.current);
          }
        }, 4500);
      }
    },
    [clearTimers, scheduleBotTimeout, startRoundInternal]
  );

  const sendSoloAction = useCallback(
    (payload: Record<string, unknown>, actorId?: string) => {
      const cur = roomRef.current;
      if (!cur || cur.status !== 'playing' || !cur.gameState || !profile) return;
      const playerId = actorId ?? profile.id;
      const player = cur.players.find((p) => p.id === playerId);
      if (!player) return;
      const now = Date.now();

      const outcome = applyPlayerGameAction(
        cur.gameId,
        cur.gameState as AnyGameState,
        cur.players,
        player,
        payload,
        now
      );
      if (!outcome.changed) {
        if (outcome.resyncSender) {
          setSoloRoom({ ...cur, serverTime: now });
        }
        return;
      }

      const nextRoom: RoomSnapshot = { ...cur, gameState: outcome.nextState, serverTime: now };
      roomRef.current = nextRoom;
      setSoloRoom(nextRoom);

      if (outcome.roundEnd) {
        finalizeSoloRound(nextRoom, outcome.roundEnd.winnerId, outcome.roundEnd.reason);
      }
    },
    [profile, finalizeSoloRound]
  );

  // Derived scalar keys so AI scheduling does not re-run on every Snake/Typing/Minesweeper tick
  const turnKey =
    soloRoom && soloRoom.status === 'playing' && (soloRoom.gameId === 'caro' || soloRoom.gameId === 'connect4')
      ? (() => {
          const st = soloRoom.gameState as CaroState | Connect4State;
          return `${st.currentTurn}:${st.moveCount}:${st.winnerSlot ?? ''}`;
        })()
      : '';
  const quizScheduleKey =
    soloRoom && soloRoom.status === 'playing' && soloRoom.gameId === 'quiz'
      ? (() => {
          const st = soloRoom.gameState as QuizBattleState;
          return `${st.phase}:${st.currentIndex}`;
        })()
      : '';

  useEffect(() => {
    if (!soloRoom || soloRoom.status !== 'playing') return;

    if (soloRoom.gameId === 'caro') {
      const st = soloRoom.gameState as CaroState;
      if (st.winnerSlot !== null) return;
      const activePlayer = soloRoom.players.find((p) => p.slotIndex === st.currentTurn);
      if (activePlayer?.isBot) {
        scheduleBotTimeout(() => {
          const latest = roomRef.current;
          if (!latest || latest.status !== 'playing') return;
          const curSt = latest.gameState as CaroState;
          if (curSt.currentTurn !== activePlayer.slotIndex || curSt.winnerSlot !== null) return;
          const idx = pickCaroAIMove(
            curSt,
            activePlayer.slotIndex as 0 | 1,
            activePlayer.botDifficulty ?? 'medium'
          );
          sendSoloAction({ index: idx }, activePlayer.id);
        }, 420);
      }
    }

    if (soloRoom.gameId === 'connect4') {
      const st = soloRoom.gameState as Connect4State;
      if (st.winnerSlot !== null) return;
      const activePlayer = soloRoom.players.find((p) => p.slotIndex === st.currentTurn);
      if (activePlayer?.isBot) {
        scheduleBotTimeout(() => {
          const latest = roomRef.current;
          if (!latest || latest.status !== 'playing') return;
          const curSt = latest.gameState as Connect4State;
          if (curSt.currentTurn !== activePlayer.slotIndex || curSt.winnerSlot !== null) return;
          const col = pickConnect4AIMove(
            curSt,
            activePlayer.slotIndex as 0 | 1,
            activePlayer.botDifficulty ?? 'medium'
          );
          sendSoloAction({ col }, activePlayer.id);
        }, 450);
      }
    }

    if (soloRoom.gameId === 'quiz') {
      const st = soloRoom.gameState as QuizBattleState;
      if (st.phase === 'question' && quizScheduledRef.current !== st.currentIndex) {
        quizScheduledRef.current = st.currentIndex;
        const q = st.questions[st.currentIndex];
        if (q) {
          const remainingMs = Math.max(250, st.questionDeadline - Date.now());
          for (const p of soloRoom.players) {
            if (!p.isBot || !st.players[p.id]?.alive) continue;
            const plan = getQuizBotPlan(p.botDifficulty ?? 'medium', q.correctIndex);
            const delayMs = Math.min(plan.delayMs, Math.max(200, remainingMs - 150));
            const qIdx = st.currentIndex;
            scheduleBotTimeout(() => {
              const latest = roomRef.current;
              if (!latest || latest.status !== 'playing') return;
              const cur = latest.gameState as QuizBattleState;
              if (cur.phase !== 'question' || cur.currentIndex !== qIdx) return;
              sendSoloAction({ optionIndex: plan.optionIndex }, p.id);
            }, delayMs);
          }
        }
      }
    }
  }, [soloRoom?.gameId, soloRoom?.status, soloRoom?.roundNumber, turnKey, quizScheduleKey, scheduleBotTimeout, sendSoloAction]);

  useEffect(() => {
    if (!soloRoom || soloRoom.status !== 'playing') {
      if (tickRef.current) {
        clearInterval(tickRef.current);
        tickRef.current = null;
      }
      return;
    }

    const gameId = soloRoom.gameId;

    if (gameId === 'caro' || gameId === 'connect4') {
      tickRef.current = setInterval(() => {
        const cur = roomRef.current;
        if (!cur || cur.status !== 'playing') return;
        const now = Date.now();
        const st = cur.gameState as CaroState | Connect4State;
        if (st.winnerSlot !== null) return;
        if (now >= st.turnDeadline) {
          const winnerSlot = st.currentTurn === 0 ? 1 : 0;
          const winner = cur.players.find((p) => p.slotIndex === winnerSlot) ?? null;
          finalizeSoloRound(
            cur,
            winner?.id ?? null,
            gameId === 'caro' ? 'Đối thủ hết thời gian suy nghĩ' : 'Đối thủ hết thời gian thả xu'
          );
        }
      }, 350);
    } else if (gameId === 'typing') {
      tickRef.current = setInterval(() => {
        const cur = roomRef.current;
        if (!cur || cur.status !== 'playing') return;
        const now = Date.now();
        const dt = Math.min(400, now - lastTickAtRef.current);
        lastTickAtRef.current = now;
        let st = cur.gameState as TypingRaceState;
        if (now < st.countdownEnd) return;
        let changed = false;
        if (!st.startedAt) {
          st = { ...st, startedAt: st.countdownEnd };
          changed = true;
        }
        for (const p of cur.players) {
          if (p.isBot && !st.players[p.id]?.finished) {
            const prev = st.players[p.id];
            st = stepTypingBot(st, p.id, p.botDifficulty ?? 'medium', dt, now);
            const next = st.players[p.id];
            if (
              next.progressIndex !== prev.progressIndex ||
              next.stageIndex !== prev.stageIndex ||
              next.wpm !== prev.wpm ||
              next.accuracy !== prev.accuracy ||
              next.finished !== prev.finished
            ) {
              changed = true;
            }
          }
        }
        if (!changed && !st.winnerId) {
          if (st !== cur.gameState) {
            roomRef.current = { ...cur, gameState: st };
          }
          return;
        }
        const nextRoom = { ...cur, gameState: st, serverTime: now };
        roomRef.current = nextRoom;
        setSoloRoom(nextRoom);
        if (st.winnerId) {
          finalizeSoloRound(nextRoom, st.winnerId, getTypingWinReason(st));
        }
      }, 180);
    } else if (gameId === 'minesweeper') {
      tickRef.current = setInterval(() => {
        const cur = roomRef.current;
        if (!cur || cur.status !== 'playing') return;
        const now = Date.now();
        const dt = Math.min(450, now - lastTickAtRef.current);
        lastTickAtRef.current = now;
        let st = cur.gameState as MinesweeperGameState;
        let changed = false;
        for (const p of cur.players) {
          if (p.isBot) {
            const prev = st.players[p.id];
            st = stepMinesweeperBot(st, p.id, p.botDifficulty ?? 'medium', dt, now);
            const next = st.players[p.id];
            if (
              next.revealedSafeCount !== prev.revealedSafeCount ||
              next.flagCount !== prev.flagCount ||
              next.eliminated !== prev.eliminated ||
              next.finished !== prev.finished ||
              next.frozenUntil !== prev.frozenUntil ||
              next.penalties !== prev.penalties
            ) {
              changed = true;
            }
          }
        }
        if (!changed && !st.winnerId) {
          if (st !== cur.gameState) {
            roomRef.current = { ...cur, gameState: st };
          }
          return;
        }
        const nextRoom = { ...cur, gameState: st, serverTime: now };
        roomRef.current = nextRoom;
        setSoloRoom(nextRoom);
        if (st.winnerId) {
          finalizeSoloRound(nextRoom, st.winnerId, getMinesweeperWinReason(st, st.winnerId));
        }
      }, 220);
    } else if (gameId === 'quiz') {
      tickRef.current = setInterval(() => {
        const cur = roomRef.current;
        if (!cur || cur.status !== 'playing') return;
        const now = Date.now();
        let st = cur.gameState as QuizBattleState;
        if (st.phase === 'question' && now >= st.questionDeadline) {
          st = resolveQuizRound(st, now);
          const nextRoom = { ...cur, gameState: st, serverTime: now };
          roomRef.current = nextRoom;
          setSoloRoom(nextRoom);
          if (st.phase === 'finished') {
            finalizeSoloRound(nextRoom, st.winnerId, getQuizWinReason(st.winnerId));
          }
        } else if (st.phase === 'reveal' && now >= st.revealUntil) {
          st = advanceQuizQuestion(st, now);
          const nextRoom = { ...cur, gameState: st, serverTime: now };
          roomRef.current = nextRoom;
          setSoloRoom(nextRoom);
          if (st.phase === 'finished') {
            finalizeSoloRound(nextRoom, st.winnerId, getQuizWinReason(st.winnerId));
          }
        }
      }, 200);
    } else if (gameId === 'snake') {
      const initial = soloRoom.gameState as SnakeBattleState;
      tickRef.current = setInterval(() => {
        const cur = roomRef.current;
        if (!cur || cur.status !== 'playing') return;
        const now = Date.now();
        let st = cur.gameState as SnakeBattleState;
        if (now < st.countdownEnd) return;

        for (const p of cur.players) {
          if (p.isBot && st.snakes[p.id]?.alive) {
            const dir = pickSnakeAIDir(st, p.id, p.botDifficulty ?? 'medium');
            st = setSnakeDirection(st, p.id, dir);
          }
        }
        st = stepSnakeTick(st, now);
        const nextRoom = { ...cur, gameState: st, serverTime: now };
        roomRef.current = nextRoom;
        setSoloRoom(nextRoom);
        if (st.winnerId || st.isDraw) {
          finalizeSoloRound(nextRoom, st.winnerId, getSnakeWinReason(st));
        }
      }, initial.tickMs);
    }

    return () => {
      if (tickRef.current) {
        clearInterval(tickRef.current);
        tickRef.current = null;
      }
    };
  }, [soloRoom?.status, soloRoom?.roundNumber, soloRoom?.gameId, finalizeSoloRound]);

  useEffect(() => clearTimers, [clearTimers]);

  const startSoloMatch = useCallback(
    (opts: SoloLaunchOptions) => {
      if (!profile) return;
      const config = sanitizeRoomConfig(opts.gameId, getDefaultConfig(opts.gameId), opts.configOverrides);
      const diffLabel =
        opts.difficulty === 'easy' ? 'Dễ' : opts.difficulty === 'medium' ? 'TB' : 'Khó';
      const players: RoomPlayer[] = [
        {
          id: profile.id,
          nickname: profile.nickname,
          avatarId: profile.avatarId,
          slotIndex: 0,
          isBot: false,
          ready: true,
          connected: true,
          disconnectedAt: null,
          seriesWins: 0,
          rematchVoted: false,
        },
      ];

      for (let i = 0; i < opts.botCount; i++) {
        players.push({
          id: `solo_bot_${i + 1}`,
          nickname: `${SOLO_BOT_NAMES[i % SOLO_BOT_NAMES.length]} (${diffLabel})`,
          avatarId: (i + 3) % 8,
          slotIndex: i + 1,
          isBot: true,
          botDifficulty: opts.difficulty,
          ready: true,
          connected: true,
          disconnectedAt: null,
          seriesWins: 0,
          rematchVoted: true,
        });
      }

      const base: RoomSnapshot = {
        code: 'AI-SOLO',
        gameId: opts.gameId,
        hostId: profile.id,
        status: 'lobby',
        roundNumber: 0,
        config,
        players,
        gameState: null,
        result: null,
        serverTime: Date.now(),
      };
      setSoloReactions([]);
      startRoundInternal(base);
    },
    [profile, startRoundInternal]
  );

  const rematchSolo = useCallback(() => {
    const cur = roomRef.current;
    if (!cur) return;
    if (cur.status === 'match_end') {
      const resetRoom: RoomSnapshot = {
        ...cur,
        roundNumber: 0,
        players: cur.players.map((p) => ({ ...p, seriesWins: 0, rematchVoted: p.isBot })),
      };
      startRoundInternal(resetRoom);
    } else if (cur.status === 'round_end') {
      startRoundInternal(cur);
    }
  }, [startRoundInternal]);

  const leaveSolo = useCallback(() => {
    clearTimers();
    roomRef.current = null;
    setSoloRoom(null);
    setSoloReactions([]);
  }, [clearTimers]);

  const sendSoloReaction = useCallback(
    (label: string) => {
      if (!profile) return;
      setSoloReactions((prev) => [
        ...prev.slice(-6),
        {
          id: `me_r_${Date.now()}`,
          playerId: profile.id,
          nickname: profile.nickname,
          slotIndex: 0,
          label,
          ts: Date.now(),
        },
      ]);
    },
    [profile]
  );

  return {
    soloRoom,
    soloReactions,
    startSoloMatch,
    sendSoloAction,
    rematchSolo,
    leaveSolo,
    sendSoloReaction,
  };
}
