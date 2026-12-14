import type { AIDifficulty } from './types.ts';

export type CaroMark = 0 | 1 | 2; // 0 = empty, 1 = X (player 0), 2 = O (player 1)

export interface CaroState {
  size: number;
  winLength: number;
  blockTwoEnds: boolean;
  board: CaroMark[];
  currentTurn: 0 | 1; // slot index 0 or 1
  lastMove: number | null;
  winningLine: number[] | null;
  winnerSlot: 0 | 1 | -1 | null; // -1 = draw
  turnDeadline: number;
  turnTimeSec: number;
  moveCount: number;
}

export function getAutoWinLength(size: number): number {
  if (size <= 3) return 3;
  if (size === 4) return 4;
  return 5;
}

export function createCaroState(
  size: number,
  winLength: number,
  blockTwoEnds: boolean,
  turnTimeSec: number,
  now = Date.now(),
  startingSlot: 0 | 1 = 0
): CaroState {
  const clampedSize = Math.max(3, Math.min(10, size));
  const clampedWin = Math.max(3, Math.min(clampedSize, winLength));
  return {
    size: clampedSize,
    winLength: clampedWin,
    blockTwoEnds,
    board: new Array<CaroMark>(clampedSize * clampedSize).fill(0),
    currentTurn: startingSlot,
    lastMove: null,
    winningLine: null,
    winnerSlot: null,
    turnDeadline: now + turnTimeSec * 1000,
    turnTimeSec,
    moveCount: 0,
  };
}

const DIRECTIONS: Array<[number, number]> = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

export function checkCaroWinAt(
  board: CaroMark[],
  size: number,
  winLength: number,
  blockTwoEnds: boolean,
  moveIdx: number
): number[] | null {
  const mark = board[moveIdx];
  if (!mark) return null;
  const opp: CaroMark = mark === 1 ? 2 : 1;
  const r0 = Math.floor(moveIdx / size);
  const c0 = moveIdx % size;

  for (const [dr, dc] of DIRECTIONS) {
    const line: number[] = [moveIdx];

    // Forward
    let r = r0 + dr;
    let c = c0 + dc;
    while (r >= 0 && r < size && c >= 0 && c < size && board[r * size + c] === mark) {
      line.push(r * size + c);
      r += dr;
      c += dc;
    }
    const forwardBlocked = r >= 0 && r < size && c >= 0 && c < size && board[r * size + c] === opp;

    // Backward
    let br = r0 - dr;
    let bc = c0 - dc;
    while (br >= 0 && br < size && bc >= 0 && bc < size && board[br * size + bc] === mark) {
      line.unshift(br * size + bc);
      br -= dr;
      bc -= dc;
    }
    const backwardBlocked =
      br >= 0 && br < size && bc >= 0 && bc < size && board[br * size + bc] === opp;

    if (line.length >= winLength) {
      if (blockTwoEnds && winLength >= 5 && forwardBlocked && backwardBlocked) {
        continue;
      }
      return line;
    }
  }
  return null;
}

export function applyCaroMove(
  state: CaroState,
  slot: 0 | 1,
  index: number,
  now = Date.now()
): CaroState | null {
  if (state.winnerSlot !== null) return null;
  if (state.currentTurn !== slot) return null;
  if (index < 0 || index >= state.board.length) return null;
  if (state.board[index] !== 0) return null;

  const nextBoard = [...state.board];
  const mark: CaroMark = slot === 0 ? 1 : 2;
  nextBoard[index] = mark;
  const moveCount = state.moveCount + 1;

  const winningLine = checkCaroWinAt(
    nextBoard,
    state.size,
    state.winLength,
    state.blockTwoEnds,
    index
  );

  let winnerSlot: 0 | 1 | -1 | null = null;
  if (winningLine) {
    winnerSlot = slot;
  } else if (moveCount >= nextBoard.length) {
    winnerSlot = -1;
  }

  const nextTurn: 0 | 1 = slot === 0 ? 1 : 0;

  return {
    ...state,
    board: nextBoard,
    lastMove: index,
    winningLine,
    winnerSlot,
    currentTurn: winnerSlot === null ? nextTurn : state.currentTurn,
    turnDeadline: now + state.turnTimeSec * 1000,
    moveCount,
  };
}

function getCandidateMoves(board: CaroMark[], size: number): number[] {
  const occupied: number[] = [];
  for (let i = 0; i < board.length; i++) {
    if (board[i] !== 0) occupied.push(i);
  }
  if (occupied.length === 0) {
    const mid = Math.floor(size / 2);
    return [mid * size + mid];
  }
  if (size <= 4) {
    const empty: number[] = [];
    for (let i = 0; i < board.length; i++) {
      if (board[i] === 0) empty.push(i);
    }
    return empty;
  }

  const set = new Set<number>();
  const radius = size >= 8 ? 2 : 2;
  for (const idx of occupied) {
    const r0 = Math.floor(idx / size);
    const c0 = idx % size;
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r >= 0 && r < size && c >= 0 && c < size) {
          const ni = r * size + c;
          if (board[ni] === 0) set.add(ni);
        }
      }
    }
  }
  return Array.from(set);
}

function evaluatePatternScore(
  board: CaroMark[],
  size: number,
  winLength: number,
  blockTwoEnds: boolean,
  aiMark: CaroMark
): number {
  const oppMark: CaroMark = aiMark === 1 ? 2 : 1;
  let score = 0;

  // Evaluate all lines in 4 directions
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const cell = board[r * size + c];
      if (cell === 0) continue;
      for (const [dr, dc] of DIRECTIONS) {
        // Only start counting if previous cell in direction is not the same mark
        const pr = r - dr;
        const pc = c - dc;
        if (pr >= 0 && pr < size && pc >= 0 && pc < size && board[pr * size + pc] === cell) {
          continue;
        }
        let len = 0;
        let nr = r;
        let nc = c;
        while (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr * size + nc] === cell) {
          len++;
          nr += dr;
          nc += dc;
        }

        const startOpen = pr >= 0 && pr < size && pc >= 0 && pc < size && board[pr * size + pc] === 0;
        const endOpen = nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr * size + nc] === 0;
        const openEnds = (startOpen ? 1 : 0) + (endOpen ? 1 : 0);

        let val = 0;
        if (len >= winLength) {
          if (!(blockTwoEnds && winLength >= 5 && openEnds === 0)) {
            val = 1000000;
          }
        } else if (openEnds > 0) {
          if (len === winLength - 1) {
            val = openEnds === 2 ? 50000 : 8000;
          } else if (len === winLength - 2) {
            val = openEnds === 2 ? 2500 : 350;
          } else if (len === winLength - 3) {
            val = openEnds === 2 ? 180 : 30;
          } else {
            val = openEnds === 2 ? 12 : 3;
          }
        }

        if (cell === aiMark) {
          score += val;
        } else if (cell === oppMark) {
          score -= val * 1.18; // slightly prioritize defense against immediate threats
        }
      }
    }
  }

  return score;
}

function findImmediateWinningMove(
  board: CaroMark[],
  size: number,
  winLength: number,
  blockTwoEnds: boolean,
  mark: CaroMark,
  candidates: number[]
): number | null {
  for (const idx of candidates) {
    board[idx] = mark;
    const win = checkCaroWinAt(board, size, winLength, blockTwoEnds, idx);
    board[idx] = 0;
    if (win) return idx;
  }
  return null;
}

export function pickCaroAIMove(
  state: CaroState,
  aiSlot: 0 | 1,
  difficulty: AIDifficulty,
  rng: () => number = Math.random
): number {
  const aiMark: CaroMark = aiSlot === 0 ? 1 : 2;
  const oppMark: CaroMark = aiSlot === 0 ? 2 : 1;
  const board = [...state.board];
  const candidates = getCandidateMoves(board, state.size);

  if (candidates.length === 0) return 0;
  if (candidates.length === 1) return candidates[0];

  // Easy: check immediate win/block 50% of the time, else random nearby
  if (difficulty === 'easy') {
    if (rng() < 0.5) {
      const win = findImmediateWinningMove(
        board,
        state.size,
        state.winLength,
        state.blockTwoEnds,
        aiMark,
        candidates
      );
      if (win !== null) return win;
    }
    if (rng() < 0.5) {
      const block = findImmediateWinningMove(
        board,
        state.size,
        state.winLength,
        state.blockTwoEnds,
        oppMark,
        candidates
      );
      if (block !== null) return block;
    }
    return candidates[Math.floor(rng() * candidates.length)];
  }

  // Always take immediate win or block immediate loss for Medium & Hard
  const immediateWin = findImmediateWinningMove(
    board,
    state.size,
    state.winLength,
    state.blockTwoEnds,
    aiMark,
    candidates
  );
  if (immediateWin !== null) return immediateWin;

  const immediateBlock = findImmediateWinningMove(
    board,
    state.size,
    state.winLength,
    state.blockTwoEnds,
    oppMark,
    candidates
  );
  if (immediateBlock !== null) return immediateBlock;

  // Score candidates to order moves for pruning
  const scored = candidates.map((idx) => {
    board[idx] = aiMark;
    const offScore = evaluatePatternScore(
      board,
      state.size,
      state.winLength,
      state.blockTwoEnds,
      aiMark
    );
    board[idx] = oppMark;
    const defScore = -evaluatePatternScore(
      board,
      state.size,
      state.winLength,
      state.blockTwoEnds,
      aiMark
    );
    board[idx] = 0;
    const r = Math.floor(idx / state.size);
    const c = idx % state.size;
    const centerBias =
      -(Math.abs(r - (state.size - 1) / 2) + Math.abs(c - (state.size - 1) / 2)) * 2;
    return { idx, heuristic: offScore + defScore * 0.85 + centerBias };
  });
  scored.sort((a, b) => b.heuristic - a.heuristic);

  if (difficulty === 'medium') {
    // Depth-limited minimax (depth 2 on larger boards, depth 4 on 3x3)
    const maxDepth = state.size === 3 ? 4 : 2;
    const topMoves = scored.slice(0, state.size <= 4 ? 12 : 10).map((s) => s.idx);
    let bestMove = topMoves[0];
    let bestVal = -Infinity;

    for (const move of topMoves) {
      board[move] = aiMark;
      const val = alphaBetaCaro(
        board,
        state.size,
        state.winLength,
        state.blockTwoEnds,
        maxDepth - 1,
        -Infinity,
        Infinity,
        false,
        aiMark,
        move,
        8
      );
      board[move] = 0;
      if (val > bestVal) {
        bestVal = val;
        bestMove = move;
      }
    }
    return bestMove;
  }

  // Hard: deeper Alpha-Beta Pruning
  const maxDepth = state.size === 3 ? 9 : state.size === 4 ? 5 : 3;
  const topMoves = scored.slice(0, state.size <= 4 ? 16 : 12).map((s) => s.idx);
  let bestMove = topMoves[0];
  let bestVal = -Infinity;

  for (const move of topMoves) {
    board[move] = aiMark;
    const val = alphaBetaCaro(
      board,
      state.size,
      state.winLength,
      state.blockTwoEnds,
      maxDepth - 1,
      -Infinity,
      Infinity,
      false,
      aiMark,
      move,
      10
    );
    board[move] = 0;
    if (val > bestVal) {
      bestVal = val;
      bestMove = move;
    }
  }
  return bestMove;
}

function alphaBetaCaro(
  board: CaroMark[],
  size: number,
  winLength: number,
  blockTwoEnds: boolean,
  depth: number,
  alpha: number,
  beta: number,
  maximizing: boolean,
  aiMark: CaroMark,
  lastMove: number,
  branchLimit: number
): number {
  const oppMark: CaroMark = aiMark === 1 ? 2 : 1;
  const win = checkCaroWinAt(board, size, winLength, blockTwoEnds, lastMove);
  if (win) {
    const winnerMark = board[lastMove];
    return winnerMark === aiMark ? 1000000 + depth * 100 : -1000000 - depth * 100;
  }

  const candidates = getCandidateMoves(board, size);
  if (candidates.length === 0) return 0;
  if (depth === 0) {
    return evaluatePatternScore(board, size, winLength, blockTwoEnds, aiMark);
  }

  const activeMark = maximizing ? aiMark : oppMark;
  // Fast move ordering when branching is wide
  let moves = candidates;
  if (moves.length > branchLimit) {
    const ranked = moves.map((idx) => {
      board[idx] = activeMark;
      const quickWin = checkCaroWinAt(board, size, winLength, blockTwoEnds, idx) ? 100000 : 0;
      const r = Math.floor(idx / size);
      const c = idx % size;
      const center = -(Math.abs(r - (size - 1) / 2) + Math.abs(c - (size - 1) / 2));
      board[idx] = 0;
      return { idx, s: quickWin + center };
    });
    ranked.sort((a, b) => b.s - a.s);
    moves = ranked.slice(0, branchLimit).map((x) => x.idx);
  }

  if (maximizing) {
    let best = -Infinity;
    for (const move of moves) {
      board[move] = aiMark;
      const score = alphaBetaCaro(
        board,
        size,
        winLength,
        blockTwoEnds,
        depth - 1,
        alpha,
        beta,
        false,
        aiMark,
        move,
        branchLimit
      );
      board[move] = 0;
      if (score > best) best = score;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const move of moves) {
      board[move] = oppMark;
      const score = alphaBetaCaro(
        board,
        size,
        winLength,
        blockTwoEnds,
        depth - 1,
        alpha,
        beta,
        true,
        aiMark,
        move,
        branchLimit
      );
      board[move] = 0;
      if (score < best) best = score;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  }
}
