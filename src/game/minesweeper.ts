import { createRng } from './rng.ts';
import type { AIDifficulty } from './types.ts';

export type MinesweeperSizeKey = 'small' | 'medium' | 'large';
export type MinesweeperPenalty = 'freeze' | 'eliminate';

export interface MinesweeperBoardSpec {
  rows: number;
  cols: number;
  mines: number;
}

export const MINESWEEPER_SPECS: Record<MinesweeperSizeKey, MinesweeperBoardSpec> = {
  small: { rows: 9, cols: 9, mines: 10 },
  medium: { rows: 12, cols: 12, mines: 22 },
  large: { rows: 15, cols: 15, mines: 38 },
};

export interface MinesweeperMap {
  rows: number;
  cols: number;
  mines: number;
  mineMask: boolean[]; // true if mine
  adjacent: number[]; // 0..8 adjacent mine count
  safeStartIdx: number; // guaranteed 0-adjacent safe cell for fair simultaneous start
  totalSafeCells: number;
}

export interface MinesweeperPlayerState {
  playerId: string;
  slotIndex: number;
  revealed: boolean[];
  flagged: boolean[];
  revealedSafeCount: number;
  progressPct: number;
  flagCount: number;
  frozenUntil: number;
  eliminated: boolean;
  finished: boolean;
  finishTimeMs: number | null;
  penalties: number;
  lastExplodedCell: number | null;
  botCooldownMs?: number;
}

export interface MinesweeperGameState {
  sizeKey: MinesweeperSizeKey;
  penalty: MinesweeperPenalty;
  seed: string;
  rows: number;
  cols: number;
  mines: number;
  totalSafeCells: number;
  safeStartIdx: number;
  // Mine map is stored on server/local engine; clients receive safe visible data or sanitized map
  map: MinesweeperMap;
  startedAt: number;
  players: Record<string, MinesweeperPlayerState>;
  winnerId: string | null;
}

export function getNeighbors(idx: number, rows: number, cols: number): number[] {
  const r0 = Math.floor(idx / cols);
  const c0 = idx % cols;
  const out: number[] = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const r = r0 + dr;
      const c = c0 + dc;
      if (r >= 0 && r < rows && c >= 0 && c < cols) {
        out.push(r * cols + c);
      }
    }
  }
  return out;
}

export function generateMinesweeperMap(sizeKey: MinesweeperSizeKey, seed: string): MinesweeperMap {
  const { rows, cols, mines } = MINESWEEPER_SPECS[sizeKey];
  const total = rows * cols;
  const rng = createRng(seed);

  // Pick a deterministic safe starting cell near center region
  const startR = Math.floor(rows / 2) + Math.floor(rng() * 3) - 1;
  const startC = Math.floor(cols / 2) + Math.floor(rng() * 3) - 1;
  const safeStartIdx =
    Math.max(1, Math.min(rows - 2, startR)) * cols + Math.max(1, Math.min(cols - 2, startC));

  const forbidden = new Set<number>([safeStartIdx, ...getNeighbors(safeStartIdx, rows, cols)]);
  const pool: number[] = [];
  for (let i = 0; i < total; i++) {
    if (!forbidden.has(i)) pool.push(i);
  }

  // Fisher-Yates pick mines
  const mineMask = new Array<boolean>(total).fill(false);
  const actualMines = Math.min(mines, pool.length);
  for (let i = 0; i < actualMines; i++) {
    const pick = i + Math.floor(rng() * (pool.length - i));
    const tmp = pool[i];
    pool[i] = pool[pick];
    pool[pick] = tmp;
    mineMask[pool[i]] = true;
  }

  const adjacent = new Array<number>(total).fill(0);
  for (let i = 0; i < total; i++) {
    if (mineMask[i]) {
      adjacent[i] = -1;
      continue;
    }
    let count = 0;
    for (const n of getNeighbors(i, rows, cols)) {
      if (mineMask[n]) count++;
    }
    adjacent[i] = count;
  }

  return {
    rows,
    cols,
    mines: actualMines,
    mineMask,
    adjacent,
    safeStartIdx,
    totalSafeCells: total - actualMines,
  };
}

function floodReveal(map: MinesweeperMap, revealed: boolean[], flagged: boolean[], startIdx: number): number {
  const queue: number[] = [startIdx];
  let added = 0;

  while (queue.length > 0) {
    const idx = queue.shift()!;
    if (revealed[idx] || flagged[idx] || map.mineMask[idx]) continue;
    revealed[idx] = true;
    added++;
    if (map.adjacent[idx] === 0) {
      for (const n of getNeighbors(idx, map.rows, map.cols)) {
        if (!revealed[n] && !flagged[n] && !map.mineMask[n]) {
          queue.push(n);
        }
      }
    }
  }
  return added;
}

export function createMinesweeperState(
  sizeKey: MinesweeperSizeKey,
  penalty: MinesweeperPenalty,
  seed: string,
  playerIds: Array<{ id: string; slotIndex: number }>,
  now = Date.now()
): MinesweeperGameState {
  const map = generateMinesweeperMap(sizeKey, seed);
  const total = map.rows * map.cols;
  const players: Record<string, MinesweeperPlayerState> = {};

  for (const p of playerIds) {
    const revealed = new Array<boolean>(total).fill(false);
    const flagged = new Array<boolean>(total).fill(false);
    // Open the guaranteed safe starting pocket equally for all players
    const opened = floodReveal(map, revealed, flagged, map.safeStartIdx);
    players[p.id] = {
      playerId: p.id,
      slotIndex: p.slotIndex,
      revealed,
      flagged,
      revealedSafeCount: opened,
      progressPct: Math.round((opened / map.totalSafeCells) * 100),
      flagCount: 0,
      frozenUntil: 0,
      eliminated: false,
      finished: false,
      finishTimeMs: null,
      penalties: 0,
      lastExplodedCell: null,
      botCooldownMs: 600,
    };
  }

  return {
    sizeKey,
    penalty,
    seed,
    rows: map.rows,
    cols: map.cols,
    mines: map.mines,
    totalSafeCells: map.totalSafeCells,
    safeStartIdx: map.safeStartIdx,
    map,
    startedAt: now,
    players,
    winnerId: null,
  };
}

export function applyMinesweeperAction(
  state: MinesweeperGameState,
  playerId: string,
  action: { type: 'reveal' | 'flag' | 'chord'; index: number },
  now = Date.now()
): MinesweeperGameState {
  if (state.winnerId) return state;
  const player = state.players[playerId];
  if (!player || player.eliminated || player.finished) return state;
  if (now < player.frozenUntil) return state;
  if (action.index < 0 || action.index >= state.rows * state.cols) return state;

  const revealed = [...player.revealed];
  const flagged = [...player.flagged];
  let revealedSafeCount = player.revealedSafeCount;
  let flagCount = player.flagCount;
  let frozenUntil = player.frozenUntil;
  let eliminated: boolean = player.eliminated;
  let penalties = player.penalties;
  let lastExplodedCell: number | null = null;

  if (action.type === 'flag') {
    if (revealed[action.index]) return state;
    flagged[action.index] = !flagged[action.index];
    flagCount += flagged[action.index] ? 1 : -1;
  } else if (action.type === 'reveal') {
    if (revealed[action.index] || flagged[action.index]) return state;
    if (state.map.mineMask[action.index]) {
      lastExplodedCell = action.index;
      penalties += 1;
      if (state.penalty === 'eliminate') {
        eliminated = true;
        revealed[action.index] = true;
      } else {
        frozenUntil = now + 5000;
        flagged[action.index] = true;
        flagCount += 1;
      }
    } else {
      revealedSafeCount += floodReveal(state.map, revealed, flagged, action.index);
    }
  } else if (action.type === 'chord') {
    if (!revealed[action.index] || state.map.adjacent[action.index] <= 0) return state;
    const neighbors = getNeighbors(action.index, state.rows, state.cols);
    const adjFlags = neighbors.filter((n) => flagged[n]).length;
    if (adjFlags !== state.map.adjacent[action.index]) return state;

    for (const n of neighbors) {
      if (revealed[n] || flagged[n]) continue;
      if (state.map.mineMask[n]) {
        lastExplodedCell = n;
        penalties += 1;
        if (state.penalty === 'eliminate') {
          eliminated = true;
          revealed[n] = true;
          break;
        } else {
          frozenUntil = now + 5000;
          flagged[n] = true;
          flagCount += 1;
          break;
        }
      } else {
        revealedSafeCount += floodReveal(state.map, revealed, flagged, n);
      }
    }
  }

  const finished = !eliminated && revealedSafeCount >= state.totalSafeCells;
  const updatedPlayer: MinesweeperPlayerState = {
    ...player,
    revealed,
    flagged,
    revealedSafeCount,
    progressPct: Math.min(100, Math.round((revealedSafeCount / state.totalSafeCells) * 100)),
    flagCount,
    frozenUntil,
    eliminated,
    finished,
    finishTimeMs: finished ? now - state.startedAt : null,
    penalties,
    lastExplodedCell,
  };

  const nextPlayers = {
    ...state.players,
    [playerId]: updatedPlayer,
  };

  let winnerId = state.winnerId;
  if (finished) {
    winnerId = playerId;
  } else if (state.penalty === 'eliminate') {
    const alive = Object.values(nextPlayers).filter((p) => !p.eliminated);
    if (alive.length === 1 && Object.keys(nextPlayers).length > 1) {
      winnerId = alive[0].playerId;
    }
  }

  return {
    ...state,
    players: nextPlayers,
    winnerId,
  };
}

export function stepMinesweeperBot(
  state: MinesweeperGameState,
  botId: string,
  difficulty: AIDifficulty,
  dtMs: number,
  now: number,
  rng: () => number = Math.random
): MinesweeperGameState {
  if (state.winnerId) return state;
  const player = state.players[botId];
  if (!player || player.eliminated || player.finished || now < player.frozenUntil) return state;

  const remaining = (player.botCooldownMs ?? 0) - dtMs;
  if (remaining > 0) {
    return {
      ...state,
      players: {
        ...state.players,
        [botId]: { ...player, botCooldownMs: remaining },
      },
    };
  }

  // Decide next action via deductive Minesweeper logic
  const { rows, cols, adjacent } = state.map;
  let chosenAction: { type: 'reveal' | 'flag'; index: number } | null = null;

  // Scan frontier revealed numbered cells
  const frontierSafe: number[] = [];
  const frontierMines: number[] = [];
  const unrevealedFrontier: number[] = [];

  for (let i = 0; i < rows * cols; i++) {
    if (!player.revealed[i] || adjacent[i] <= 0) continue;
    const neighbors = getNeighbors(i, rows, cols);
    const hidden = neighbors.filter((n) => !player.revealed[n] && !player.flagged[n]);
    const flags = neighbors.filter((n) => player.flagged[n]);

    if (hidden.length > 0) {
      for (const h of hidden) unrevealedFrontier.push(h);
      if (flags.length === adjacent[i]) {
        frontierSafe.push(...hidden);
      } else if (flags.length + hidden.length === adjacent[i]) {
        frontierMines.push(...hidden);
      }
    }
  }

  if (frontierSafe.length > 0) {
    chosenAction = {
      type: 'reveal',
      index: frontierSafe[Math.floor(rng() * frontierSafe.length)],
    };
  } else if (frontierMines.length > 0) {
    chosenAction = {
      type: 'flag',
      index: frontierMines[Math.floor(rng() * frontierMines.length)],
    };
  } else {
    // Fallback pick: Hard/Medium rarely hit mines, Easy occasionally guesses wrong
    const allSafeHidden: number[] = [];
    const allHidden: number[] = [];
    for (let i = 0; i < rows * cols; i++) {
      if (!player.revealed[i] && !player.flagged[i]) {
        allHidden.push(i);
        if (!state.map.mineMask[i]) allSafeHidden.push(i);
      }
    }

    const accuracy = difficulty === 'hard' ? 0.96 : difficulty === 'medium' ? 0.86 : 0.72;
    if (allSafeHidden.length > 0 && rng() < accuracy) {
      // Prefer frontier safe cell for realism
      const safeFrontier = unrevealedFrontier.filter((i) => !state.map.mineMask[i]);
      const pool = safeFrontier.length > 0 ? safeFrontier : allSafeHidden;
      chosenAction = { type: 'reveal', index: pool[Math.floor(rng() * pool.length)] };
    } else if (allHidden.length > 0) {
      chosenAction = { type: 'reveal', index: allHidden[Math.floor(rng() * allHidden.length)] };
    }
  }

  // Next thinking delay per difficulty
  let nextDelay = 750;
  if (difficulty === 'easy') {
    nextDelay = 1100 + rng() * 1100 + (rng() < 0.2 ? 900 : 0);
  } else if (difficulty === 'medium') {
    nextDelay = 580 + rng() * 480;
  } else {
    nextDelay = 240 + rng() * 220;
  }

  const nextState = chosenAction
    ? applyMinesweeperAction(state, botId, chosenAction, now)
    : state;

  return {
    ...nextState,
    players: {
      ...nextState.players,
      [botId]: {
        ...nextState.players[botId],
        botCooldownMs: nextDelay,
      },
    },
  };
}
