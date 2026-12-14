import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getDefaultConfig,
  type AIDifficulty,
  type GameId,
  type MatchResultSummary,
  type ReactionEvent,
  type RoomConfig,
  type RoomPlayer,
  type RoomSnapshot,
  type UserProfile,
} from '../game/types';
import {
  applyCaroMove,
  createCaroState,
  getAutoWinLength,
  pickCaroAIMove,
  type CaroState,
} from '../game/caro';
import {
  applyConnect4Move,
  createConnect4State,
  pickConnect4AIMove,
  type Connect4State,
} from '../game/connect4';
import {
  applyTypingProgress,
  createTypingRaceState,
  stepTypingBot,
  type TypingRaceState,
} from '../game/typing';
import {
  applyMinesweeperAction,
  createMinesweeperState,
  stepMinesweeperBot,
  type MinesweeperGameState,
} from '../game/minesweeper';
import {
  advanceQuizQuestion,
  createQuizBattleState,
  getQuizBotPlan,
  resolveQuizRound,
  submitQuizAnswer,
  type QuizBattleState,
} from '../game/quiz';
import {
  createSnakeBattleState,
  pickSnakeAIDir,
  setSnakeDirection,
  stepSnakeTick,
  type SnakeBattleState,
  type SnakeDir,
} from '../game/snake';

const SOLO_BOT_NAMES = ['AI Mực', 'AI Giấy', 'AI Thước', 'AI Compa', 'AI Chì', 'AI Kẻ Ô'];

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
  const botTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const nextRoundTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quizScheduledRef = useRef<number>(-1);
  const lastTickAtRef = useRef<number>(Date.now());

  const clearTimers = useCallback(() => {
    if (tickRef.current) {
      clearInterval(tickRef.current);
      tickRef.current = null;
    }
    for (const t of botTimersRef.current) clearTimeout(t);
    botTimersRef.current = [];
    if (nextRoundTimerRef.current) {
      clearTimeout(nextRoundTimerRef.current);
      nextRoundTimerRef.current = null;
    }
  }, []);

  const buildSoloRankings = (
    room: RoomSnapshot,
    winnerId: string | null
  ): MatchResultSummary['rankings'] => {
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
  };

  const startRoundInternal = useCallback(
    (baseRoom: RoomSnapshot) => {
      clearTimers();
      const now = Date.now();
      const roundNumber = baseRoom.roundNumber + 1;
      const seed = `SOLO_${baseRoom.gameId}_${roundNumber}_${now}`;
      const playerSpecs = baseRoom.players.map((p) => ({ id: p.id, slotIndex: p.slotIndex }));
      let gameState: unknown = null;

      if (baseRoom.gameId === 'caro') {
        const startSlot: 0 | 1 = roundNumber % 2 === 1 ? 0 : 1;
        gameState = createCaroState(
          baseRoom.config.caroSize,
          baseRoom.config.caroWinLength,
          baseRoom.config.caroBlockTwoEnds,
          baseRoom.config.turnTimeSec,
          now,
          startSlot
        );
      } else if (baseRoom.gameId === 'connect4') {
        const startSlot: 0 | 1 = roundNumber % 2 === 1 ? 0 : 1;
        gameState = createConnect4State(
          baseRoom.config.c4Cols,
          baseRoom.config.c4Rows,
          baseRoom.config.turnTimeSec,
          now,
          startSlot
        );
      } else if (baseRoom.gameId === 'typing') {
        gameState = createTypingRaceState(baseRoom.config.typingLang, seed, playerSpecs, now);
      } else if (baseRoom.gameId === 'minesweeper') {
        gameState = createMinesweeperState(
          baseRoom.config.msSize,
          baseRoom.config.msPenalty,
          seed,
          playerSpecs,
          now
        );
      } else if (baseRoom.gameId === 'quiz') {
        gameState = createQuizBattleState(
          baseRoom.config.quizCategory,
          baseRoom.config.quizTimePerQ,
          seed,
          playerSpecs,
          now
        );
      } else if (baseRoom.gameId === 'snake') {
        gameState = createSnakeBattleState(
          baseRoom.config.snakeMode,
          baseRoom.config.snakeTargetScore,
          seed,
          playerSpecs,
          now
        );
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
          rankings: buildSoloRankings({ ...snapshot, players }, winnerId),
        },
        serverTime: Date.now(),
      };
      roomRef.current = nextRoom;
      setSoloRoom(nextRoom);

      const bot = players.find((p) => p.isBot);
      if (bot) {
        const labels = ['GG', 'Hay lắm', 'Ván nữa!'];
        const chosen = labels[Math.floor(Math.random() * labels.length)];
        const rt = setTimeout(() => {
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
        botTimersRef.current.push(rt);
      }

      if (!isSeriesOver) {
        nextRoundTimerRef.current = setTimeout(() => {
          if (roomRef.current && roomRef.current.status === 'round_end') {
            startRoundInternal(roomRef.current);
          }
        }, 4200);
      }
    },
    [clearTimers, startRoundInternal]
  );

  const sendSoloAction = useCallback(
    (payload: Record<string, unknown>, actorId?: string) => {
      const cur = roomRef.current;
      if (!cur || cur.status !== 'playing' || !profile) return;
      const playerId = actorId ?? profile.id;
      const player = cur.players.find((p) => p.id === playerId);
      if (!player) return;
      const now = Date.now();

      if (cur.gameId === 'caro') {
        const next = applyCaroMove(
          cur.gameState as CaroState,
          player.slotIndex as 0 | 1,
          Number(payload.index),
          now
        );
        if (!next) return;
        const nextRoom = { ...cur, gameState: next, serverTime: now };
        roomRef.current = nextRoom;
        setSoloRoom(nextRoom);
        if (next.winnerSlot !== null) {
          if (next.winnerSlot === -1) {
            finalizeSoloRound(nextRoom, null, 'Hòa — bàn cờ đã kín ô');
          } else {
            const w = nextRoom.players.find((p) => p.slotIndex === next.winnerSlot);
            finalizeSoloRound(nextRoom, w?.id ?? null, `Xếp đủ ${next.winLength} quân liên tiếp`);
          }
        }
        return;
      }

      if (cur.gameId === 'connect4') {
        const next = applyConnect4Move(
          cur.gameState as Connect4State,
          player.slotIndex as 0 | 1,
          Number(payload.col),
          now
        );
        if (!next) return;
        const nextRoom = { ...cur, gameState: next, serverTime: now };
        roomRef.current = nextRoom;
        setSoloRoom(nextRoom);
        if (next.winnerSlot !== null) {
          if (next.winnerSlot === -1) {
            finalizeSoloRound(nextRoom, null, 'Hòa — bàn đã đầy xu');
          } else {
            const w = nextRoom.players.find((p) => p.slotIndex === next.winnerSlot);
            finalizeSoloRound(nextRoom, w?.id ?? null, 'Xếp thành công 4 xu liên tiếp');
          }
        }
        return;
      }

      if (cur.gameId === 'typing') {
        const next = applyTypingProgress(
          cur.gameState as TypingRaceState,
          playerId,
          Number(payload.progressIndex ?? 0),
          Number(payload.totalKeystrokes ?? 0),
          Number(payload.errorCount ?? 0),
          now
        );
        const nextRoom = { ...cur, gameState: next, serverTime: now };
        roomRef.current = nextRoom;
        setSoloRoom(nextRoom);
        if (next.winnerId) {
          finalizeSoloRound(nextRoom, next.winnerId, 'Về đích đầu tiên');
        }
        return;
      }

      if (cur.gameId === 'minesweeper') {
        const actType = payload.type as 'reveal' | 'flag' | 'chord';
        const next = applyMinesweeperAction(
          cur.gameState as MinesweeperGameState,
          playerId,
          { type: actType, index: Number(payload.index) },
          now
        );
        const nextRoom = { ...cur, gameState: next, serverTime: now };
        roomRef.current = nextRoom;
        setSoloRoom(nextRoom);
        if (next.winnerId) {
          finalizeSoloRound(nextRoom, next.winnerId, 'Mở hết toàn bộ ô an toàn trước');
        }
        return;
      }

      if (cur.gameId === 'quiz') {
        const next = submitQuizAnswer(
          cur.gameState as QuizBattleState,
          playerId,
          Number(payload.optionIndex),
          now
        );
        const nextRoom = { ...cur, gameState: next, serverTime: now };
        roomRef.current = nextRoom;
        setSoloRoom(nextRoom);
        if (next.phase === 'finished') {
          finalizeSoloRound(
            nextRoom,
            next.winnerId,
            next.winnerId ? 'Điểm tốc độ cao nhất sau loạt câu hỏi' : 'Hòa điểm sau loạt câu hỏi'
          );
        }
        return;
      }

      if (cur.gameId === 'snake') {
        const next = setSnakeDirection(
          cur.gameState as SnakeBattleState,
          playerId,
          payload.dir as SnakeDir
        );
        const nextRoom = { ...cur, gameState: next, serverTime: now };
        roomRef.current = nextRoom;
        setSoloRoom(nextRoom);
      }
    },
    [profile, finalizeSoloRound]
  );

  useEffect(() => {
    if (!soloRoom || soloRoom.status !== 'playing') return;

    if (soloRoom.gameId === 'caro') {
      const st = soloRoom.gameState as CaroState;
      if (st.winnerSlot !== null) return;
      const activePlayer = soloRoom.players.find((p) => p.slotIndex === st.currentTurn);
      if (activePlayer?.isBot) {
        const t = setTimeout(() => {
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
        botTimersRef.current.push(t);
      }
    }

    if (soloRoom.gameId === 'connect4') {
      const st = soloRoom.gameState as Connect4State;
      if (st.winnerSlot !== null) return;
      const activePlayer = soloRoom.players.find((p) => p.slotIndex === st.currentTurn);
      if (activePlayer?.isBot) {
        const t = setTimeout(() => {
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
        botTimersRef.current.push(t);
      }
    }

    if (soloRoom.gameId === 'quiz') {
      const st = soloRoom.gameState as QuizBattleState;
      if (st.phase === 'question' && quizScheduledRef.current !== st.currentIndex) {
        quizScheduledRef.current = st.currentIndex;
        const q = st.questions[st.currentIndex];
        if (q) {
          for (const p of soloRoom.players) {
            if (!p.isBot || !st.players[p.id]?.alive) continue;
            const plan = getQuizBotPlan(p.botDifficulty ?? 'medium', q.correctIndex);
            const qIdx = st.currentIndex;
            const t = setTimeout(() => {
              const latest = roomRef.current;
              if (!latest || latest.status !== 'playing') return;
              const cur = latest.gameState as QuizBattleState;
              if (cur.phase !== 'question' || cur.currentIndex !== qIdx) return;
              sendSoloAction({ optionIndex: plan.optionIndex }, p.id);
            }, plan.delayMs);
            botTimersRef.current.push(t);
          }
        }
      }
    }
  }, [soloRoom?.status, soloRoom?.roundNumber, soloRoom?.gameState, sendSoloAction]);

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
          finalizeSoloRound(cur, winner?.id ?? null, 'Hết thời gian suy nghĩ');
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
        if (!st.startedAt) st = { ...st, startedAt: st.countdownEnd };
        for (const p of cur.players) {
          if (p.isBot && !st.players[p.id]?.finished) {
            st = stepTypingBot(st, p.id, p.botDifficulty ?? 'medium', dt, now);
          }
        }
        const nextRoom = { ...cur, gameState: st, serverTime: now };
        roomRef.current = nextRoom;
        setSoloRoom(nextRoom);
        if (st.winnerId) {
          finalizeSoloRound(nextRoom, st.winnerId, 'Hoàn thành đoạn văn nhanh nhất');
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
        for (const p of cur.players) {
          if (p.isBot) {
            st = stepMinesweeperBot(st, p.id, p.botDifficulty ?? 'medium', dt, now);
          }
        }
        const nextRoom = { ...cur, gameState: st, serverTime: now };
        roomRef.current = nextRoom;
        setSoloRoom(nextRoom);
        if (st.winnerId) {
          finalizeSoloRound(nextRoom, st.winnerId, 'Mở hết toàn bộ ô an toàn trước');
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
            finalizeSoloRound(
              nextRoom,
              st.winnerId,
              st.winnerId ? 'Điểm tốc độ cao nhất sau loạt câu hỏi' : 'Hòa điểm sau loạt câu hỏi'
            );
          }
        } else if (st.phase === 'reveal' && now >= st.revealUntil) {
          st = advanceQuizQuestion(st, now);
          const nextRoom = { ...cur, gameState: st, serverTime: now };
          roomRef.current = nextRoom;
          setSoloRoom(nextRoom);
          if (st.phase === 'finished') {
            finalizeSoloRound(
              nextRoom,
              st.winnerId,
              st.winnerId ? 'Điểm tốc độ cao nhất sau loạt câu hỏi' : 'Hòa điểm sau loạt câu hỏi'
            );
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
          finalizeSoloRound(
            nextRoom,
            st.winnerId,
            st.isDraw ? 'Hòa — cùng va chạm đồng thời' : 'Sinh tồn cuối cùng trên đấu trường'
          );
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
      const config: RoomConfig = {
        ...getDefaultConfig(opts.gameId),
        ...opts.configOverrides,
        bestOf: 1,
        c4Cols: 8,
        c4Rows: 7,
        typingLang: 'en',
        msSize: 'medium',
        quizCategory: 'mixed',
      };
      if (opts.gameId === 'caro') {
        config.caroWinLength = getAutoWinLength(config.caroSize);
      }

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
