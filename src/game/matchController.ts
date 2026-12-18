import {
  applyCaroMove,
  createCaroState,
  getAutoWinLength,
  type CaroState,
} from './caro.ts';
import {
  applyConnect4Move,
  createConnect4State,
  type Connect4State,
} from './connect4.ts';
import {
  applyMinesweeperAction,
  createMinesweeperState,
  type MinesweeperGameState,
} from './minesweeper.ts';
import {
  createQuizBattleState,
  submitQuizAnswer,
  type QuizBattleState,
} from './quiz.ts';
import {
  createSnakeBattleState,
  setSnakeDirection,
  type SnakeBattleState,
  type SnakeDir,
} from './snake.ts';
import {
  applyTypingProgress,
  createTypingRaceState,
  type TypingRaceState,
} from './typing.ts';
import type { AnyGameState } from './protocol.ts';
import {
  GAME_CATALOG,
  type GameId,
  type MatchResultSummary,
  type RoomConfig,
  type RoomPlayer,
} from './types.ts';

const VALID_GAME_IDS = new Set<GameId>(GAME_CATALOG.map((g) => g.id));

export function isValidGameId(val: unknown): val is GameId {
  return typeof val === 'string' && VALID_GAME_IDS.has(val as GameId);
}

export function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function sanitizeRoomConfig(
  gameId: GameId,
  base: RoomConfig,
  patch?: Partial<RoomConfig>,
  _minPlayersFloor = 0
): RoomConfig {
  const catalog = GAME_CATALOG.find((g) => g.id === gameId)!;
  const merged = { ...base, ...(patch ?? {}) };

  const maxPlayers = catalog.maxPlayers;
  const rawBestOf = Number(merged.bestOf);
  const bestOf: 1 | 3 | 5 = rawBestOf === 3 || rawBestOf === 5 ? rawBestOf : 1;
  const turnTimeSec = clampInt(merged.turnTimeSec, 10, 60, base.turnTimeSec);
  const rawCaroSize = Number(merged.caroSize);
  const caroSize = rawCaroSize === 3 || rawCaroSize === 10 || rawCaroSize === 20 ? rawCaroSize : 10;
  const caroWinLength = getAutoWinLength(caroSize);
  const caroBlockTwoEnds = Boolean(merged.caroBlockTwoEnds);
  const c4Cols = Number(merged.c4Cols) === 7 ? 7 : 8;
  const c4Rows = c4Cols === 7 ? 6 : 7;
  const msSize: 'small' | 'medium' | 'large' =
    merged.msSize === 'small' || merged.msSize === 'large' ? merged.msSize : 'medium';
  const msPenalty = merged.msPenalty === 'eliminate' ? 'eliminate' : 'freeze';
  const snakeMode = merged.snakeMode === 'arena' ? 'arena' : 'tron';
  const snakeTargetScore = clampInt(merged.snakeTargetScore, 5, 30, base.snakeTargetScore);
  const quizCategory: 'mixed' | 'math' | 'knowledge' =
    merged.quizCategory === 'math' || merged.quizCategory === 'knowledge'
      ? merged.quizCategory
      : 'mixed';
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

export function getMatchmakingConfigKey(gameId: GameId, config: RoomConfig): string {
  if (gameId === 'caro') {
    return `caro_${config.caroSize}_w${config.caroWinLength}_b${config.caroBlockTwoEnds ? 1 : 0}_t${config.turnTimeSec}_bo${config.bestOf}`;
  }
  if (gameId === 'connect4') {
    return `connect4_${config.c4Cols}x${config.c4Rows}_t${config.turnTimeSec}_bo${config.bestOf}`;
  }
  if (gameId === 'minesweeper') {
    return `minesweeper_${config.msSize}_${config.msPenalty}`;
  }
  if (gameId === 'snake') {
    return `snake_${config.snakeMode}_s${config.snakeTargetScore}`;
  }
  if (gameId === 'quiz') {
    return `quiz_${config.quizCategory}_t${config.quizTimePerQ}`;
  }
  return `${gameId}_${config.typingLang}`;
}

export function getTypingWinReason(state: TypingRaceState): string {
  return `Hoàn thành ${state.totalStages} câu đầu tiên`;
}

export function getMinesweeperWinReason(state: MinesweeperGameState, winnerId: string | null): string {
  if (!winnerId) return 'Trận đấu kết thúc';
  const winner = state.players[winnerId];
  if (winner?.finished) {
    return 'Mở hết toàn bộ ô an toàn trước';
  }
  return 'Đối thủ bị loại do chạm mìn';
}

export function getSnakeWinReason(state: SnakeBattleState): string {
  if (state.isDraw) {
    return state.winReason === 'score_draw'
      ? `Hòa — cùng chạm mốc ${state.targetScore} điểm đồng thời`
      : 'Hòa — cùng va chạm đồng thời';
  }
  if (state.winReason === 'score') {
    return `Chạm mốc ${state.targetScore} điểm mục tiêu trước tiên`;
  }
  return 'Sinh tồn cuối cùng trên đấu trường';
}

export function getQuizWinReason(winnerId: string | null): string {
  return winnerId ? 'Điểm tốc độ cao nhất sau loạt câu hỏi' : 'Hòa điểm sau loạt câu hỏi';
}

export interface MatchDeckHistory {
  seenTypingTexts?: ReadonlySet<string>;
  seenQuizKeys?: ReadonlySet<string>;
}

export function createInitialGameState(
  gameId: GameId,
  config: RoomConfig,
  seed: string,
  players: RoomPlayer[],
  roundNumber: number,
  now = Date.now(),
  history?: MatchDeckHistory
): AnyGameState {
  const playerSpecs = players.map((p) => ({ id: p.id, slotIndex: p.slotIndex }));
  const startingSlot: 0 | 1 = roundNumber % 2 === 1 ? 0 : 1;

  switch (gameId) {
    case 'caro':
      return createCaroState(
        config.caroSize,
        config.caroWinLength,
        config.caroBlockTwoEnds,
        config.turnTimeSec,
        now,
        startingSlot
      );
    case 'connect4':
      return createConnect4State(config.c4Cols, config.c4Rows, config.turnTimeSec, now, startingSlot);
    case 'typing':
      return createTypingRaceState('en', seed, playerSpecs, now, undefined, history?.seenTypingTexts);
    case 'minesweeper':
      return createMinesweeperState(config.msSize, config.msPenalty, seed, playerSpecs, now);
    case 'quiz':
      return createQuizBattleState(
        config.quizCategory,
        config.quizTimePerQ,
        seed,
        playerSpecs,
        now,
        history?.seenQuizKeys
      );
    case 'snake':
      return createSnakeBattleState(config.snakeMode, config.snakeTargetScore, seed, playerSpecs, now);
  }
}

export interface ActionOutcome {
  nextState: AnyGameState;
  changed: boolean;
  shouldBroadcast: boolean;
  triggerBotTurn: boolean;
  resyncSender?: boolean;
  roundEnd?: { winnerId: string | null; reason: string };
}

export function applyPlayerGameAction(
  gameId: GameId,
  gameState: AnyGameState,
  players: RoomPlayer[],
  player: RoomPlayer,
  action: Record<string, unknown>,
  now = Date.now()
): ActionOutcome {
  if (gameId === 'caro') {
    const idx = Number(action.index);
    const next = applyCaroMove(gameState as CaroState, player.slotIndex as 0 | 1, idx, now);
    if (!next) return { nextState: gameState, changed: false, shouldBroadcast: false, triggerBotTurn: false };
    if (next.winnerSlot !== null) {
      if (next.winnerSlot === -1) {
        return {
          nextState: next,
          changed: true,
          shouldBroadcast: false,
          triggerBotTurn: false,
          roundEnd: { winnerId: null, reason: 'Hòa — bàn cờ đã kín hết ô' },
        };
      }
      const w = players.find((p) => p.slotIndex === next.winnerSlot);
      return {
        nextState: next,
        changed: true,
        shouldBroadcast: false,
        triggerBotTurn: false,
        roundEnd: { winnerId: w?.id ?? null, reason: `Xếp đủ ${next.winLength} quân liên tiếp` },
      };
    }
    return { nextState: next, changed: true, shouldBroadcast: true, triggerBotTurn: true };
  }

  if (gameId === 'connect4') {
    const col = Number(action.col);
    const next = applyConnect4Move(gameState as Connect4State, player.slotIndex as 0 | 1, col, now);
    if (!next) return { nextState: gameState, changed: false, shouldBroadcast: false, triggerBotTurn: false };
    if (next.winnerSlot !== null) {
      if (next.winnerSlot === -1) {
        return {
          nextState: next,
          changed: true,
          shouldBroadcast: false,
          triggerBotTurn: false,
          roundEnd: { winnerId: null, reason: 'Hòa — bàn đã đầy xu' },
        };
      }
      const w = players.find((p) => p.slotIndex === next.winnerSlot);
      return {
        nextState: next,
        changed: true,
        shouldBroadcast: false,
        triggerBotTurn: false,
        roundEnd: { winnerId: w?.id ?? null, reason: 'Xếp thành công 4 xu liên tiếp' },
      };
    }
    return { nextState: next, changed: true, shouldBroadcast: true, triggerBotTurn: true };
  }

  if (gameId === 'typing') {
    // Anti-cheat: human clients must always submit canonical typed text for server-side verification
    if (!player.isBot && typeof action.typed !== 'string') {
      return { nextState: gameState, changed: false, shouldBroadcast: false, triggerBotTurn: false };
    }
    const ts = gameState as TypingRaceState;
    const progressIndex = Number(action.progressIndex ?? 0);
    const totalKeystrokes = Number(action.totalKeystrokes ?? progressIndex);
    const errorCount = Number(action.errorCount ?? 0);
    const typedText = typeof action.typed === 'string' ? action.typed : undefined;
    const stageIndex =
      typeof action.stageIndex === 'number' && Number.isInteger(action.stageIndex)
        ? action.stageIndex
        : undefined;
    const seq =
      typeof action.seq === 'number' && Number.isInteger(action.seq) && action.seq >= 0
        ? action.seq
        : undefined;
    const prevPlayer = ts.players[player.id];
    const stageMismatched =
      !player.isBot &&
      prevPlayer &&
      stageIndex !== undefined &&
      stageIndex !== prevPlayer.stageIndex;
    if (stageMismatched) {
      if (seq !== undefined && seq > (prevPlayer.lastSeq ?? 0)) {
        const ackedState: TypingRaceState = {
          ...ts,
          players: {
            ...ts.players,
            [player.id]: { ...prevPlayer, lastSeq: seq },
          },
        };
        return {
          nextState: ackedState,
          changed: true,
          shouldBroadcast: false,
          triggerBotTurn: false,
          resyncSender: true,
        };
      }
      return {
        nextState: gameState,
        changed: false,
        shouldBroadcast: false,
        triggerBotTurn: false,
        resyncSender: true,
      };
    }
    const next = applyTypingProgress(
      ts,
      player.id,
      progressIndex,
      totalKeystrokes,
      errorCount,
      now,
      typedText,
      stageIndex,
      seq
    );
    if (next.winnerId) {
      return {
        nextState: next,
        changed: true,
        shouldBroadcast: false,
        triggerBotTurn: false,
        roundEnd: { winnerId: next.winnerId, reason: getTypingWinReason(next) },
      };
    }
    const changed = next !== gameState;
    // Also resync the sender if the server clamped progress so the client can reconcile stageIndex cleanly
    const sentStageComplete =
      !player.isBot &&
      stageIndex !== undefined &&
      typeof typedText === 'string' &&
      ts.passages[stageIndex] &&
      typedText.startsWith(ts.passages[stageIndex].text);
    const nextPlayer = next.players[player.id];
    const clampedBehindClient =
      Boolean(sentStageComplete) && nextPlayer && nextPlayer.stageIndex <= stageIndex!;
    return {
      nextState: next,
      changed,
      shouldBroadcast: changed,
      triggerBotTurn: false,
      resyncSender: clampedBehindClient || undefined,
    };
  }

  if (gameId === 'minesweeper') {
    const actType = action.type as 'reveal' | 'flag' | 'chord';
    const index = Number(action.index);
    if (!['reveal', 'flag', 'chord'].includes(actType)) {
      return { nextState: gameState, changed: false, shouldBroadcast: false, triggerBotTurn: false };
    }
    const next = applyMinesweeperAction(
      gameState as MinesweeperGameState,
      player.id,
      { type: actType, index },
      now
    );
    if (next.winnerId) {
      return {
        nextState: next,
        changed: true,
        shouldBroadcast: false,
        triggerBotTurn: false,
        roundEnd: { winnerId: next.winnerId, reason: getMinesweeperWinReason(next, next.winnerId) },
      };
    }
    return { nextState: next, changed: next !== gameState, shouldBroadcast: next !== gameState, triggerBotTurn: false };
  }

  if (gameId === 'quiz') {
    const optionIndex = Number(action.optionIndex);
    if (![0, 1, 2, 3].includes(optionIndex)) {
      return { nextState: gameState, changed: false, shouldBroadcast: false, triggerBotTurn: false };
    }
    const next = submitQuizAnswer(gameState as QuizBattleState, player.id, optionIndex, now);
    if (next.phase === 'finished') {
      return {
        nextState: next,
        changed: true,
        shouldBroadcast: false,
        triggerBotTurn: false,
        roundEnd: { winnerId: next.winnerId, reason: getQuizWinReason(next.winnerId) },
      };
    }
    return { nextState: next, changed: next !== gameState, shouldBroadcast: next !== gameState, triggerBotTurn: false };
  }

  // snake
  const dir = action.dir as SnakeDir;
  if (!['up', 'down', 'left', 'right'].includes(dir)) {
    return { nextState: gameState, changed: false, shouldBroadcast: false, triggerBotTurn: false };
  }
  const next = setSnakeDirection(gameState as SnakeBattleState, player.id, dir);
  const changed = next !== gameState;
  return {
    nextState: next,
    changed,
    // Broadcast immediately during pre-game countdown so launch arrow rotates live online;
    // once ticks start, direction updates ride on the 95ms/120ms server tick broadcast.
    shouldBroadcast: changed && !next.started,
    triggerBotTurn: false,
  };
}

export function buildMatchRankings(
  gameId: GameId,
  players: RoomPlayer[],
  gameState: unknown,
  winnerId: string | null
): MatchResultSummary['rankings'] {
  return [...players]
    .sort((a, b) => {
      if (a.id === winnerId) return -1;
      if (b.id === winnerId) return 1;

      if (gameId === 'quiz' && gameState) {
        const qs = (gameState as QuizBattleState).players;
        const pa = qs[a.id];
        const pb = qs[b.id];
        if (pa && pb) {
          if (pb.points !== pa.points) return pb.points - pa.points;
          if (pb.correctCount !== pa.correctCount) return pb.correctCount - pa.correctCount;
          return pa.totalResponseMs - pb.totalResponseMs;
        }
      } else if (gameId === 'typing' && gameState) {
        const ts = (gameState as TypingRaceState).players;
        const pa = ts[a.id];
        const pb = ts[b.id];
        if (pa && pb) {
          const fa = pa.finishTimeMs ?? Number.POSITIVE_INFINITY;
          const fb = pb.finishTimeMs ?? Number.POSITIVE_INFINITY;
          if (fa !== fb) return fa - fb;
          if (pb.progressIndex !== pa.progressIndex) return pb.progressIndex - pa.progressIndex;
          return pb.wpm - pa.wpm;
        }
      } else if (gameId === 'minesweeper' && gameState) {
        const ms = (gameState as MinesweeperGameState).players;
        const pa = ms[a.id];
        const pb = ms[b.id];
        if (pa && pb) {
          if (pa.eliminated !== pb.eliminated) return pa.eliminated ? 1 : -1;
          if (pb.revealedSafeCount !== pa.revealedSafeCount) {
            return pb.revealedSafeCount - pa.revealedSafeCount;
          }
          return (pa.finishTimeMs ?? Number.POSITIVE_INFINITY) - (pb.finishTimeMs ?? Number.POSITIVE_INFINITY);
        }
      } else if (gameId === 'snake' && gameState) {
        const ss = (gameState as SnakeBattleState).snakes;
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
      if (gameId === 'typing' && gameState) {
        const typingState = gameState as TypingRaceState;
        const ts = typingState.players[p.id];
        const totalStages = typingState.totalStages || typingState.passages?.length || 1;
        if (ts) metricLabel = `${ts.stageIndex}/${totalStages} câu · ${ts.wpm} WPM · ${ts.accuracy}%`;
      } else if (gameId === 'minesweeper' && gameState) {
        const ms = (gameState as MinesweeperGameState).players[p.id];
        if (ms) metricLabel = ms.eliminated ? 'Bị loại' : `${ms.progressPct}%`;
      } else if (gameId === 'quiz' && gameState) {
        const qs = (gameState as QuizBattleState).players[p.id];
        if (qs) metricLabel = `${qs.points} điểm · ${qs.correctCount} đúng`;
      } else if (gameId === 'snake' && gameState) {
        const ss = (gameState as SnakeBattleState).snakes[p.id];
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
