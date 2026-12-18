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
  const clampedSize = Math.max(3, Math.min(20, size));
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
  const radius = 2;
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

function scoreContiguousRun(
  len: number,
  openEnds: number,
  winLength: number,
  blockTwoEnds: boolean
): number {
  if (len >= winLength) {
    return blockTwoEnds && winLength >= 5 && openEnds === 0 ? 0 : 1_000_000;
  }
  if (openEnds === 0) return 0;
  if (len === winLength - 1) return openEnds === 2 ? 50_000 : 8_000;
  if (len === winLength - 2) return openEnds === 2 ? 2_500 : 350;
  if (len === winLength - 3) return openEnds === 2 ? 180 : 30;
  return openEnds === 2 ? 12 : 3;
}

function scoreGappedRun(
  combinedLen: number,
  outerOpenEnds: number,
  winLength: number,
  blockTwoEnds: boolean
): number {
  if (winLength < 4) return 0;
  // A single empty gap inside a line of length >= winLength - 1 (e.g., XX_XX or X_XXX)
  // creates an immediate 1-move winning threat at the gap cell unless blocked at both ends.
  if (combinedLen >= winLength - 1) {
    if (blockTwoEnds && winLength >= 5 && outerOpenEnds === 0) return 0;
    return outerOpenEnds === 2 ? 12_000 : 7_200;
  }
  // Broken open-3 (e.g., _X_XX_) is nearly as dangerous as a contiguous open-3.
  if (combinedLen === winLength - 2 && outerOpenEnds === 2) {
    return 1_900;
  }
  return 0;
}

function evaluatePointForMark(
  board: CaroMark[],
  size: number,
  winLength: number,
  blockTwoEnds: boolean,
  idx: number,
  mark: CaroMark
): number {
  const r0 = Math.floor(idx / size);
  const c0 = idx % size;
  let score = 0;

  for (const [dr, dc] of DIRECTIONS) {
    let fwd = 0;
    let fr = r0 + dr;
    let fc = c0 + dc;
    while (fr >= 0 && fr < size && fc >= 0 && fc < size && board[fr * size + fc] === mark) {
      fwd++;
      fr += dr;
      fc += dc;
    }
    const fwdOpen = fr >= 0 && fr < size && fc >= 0 && fc < size && board[fr * size + fc] === 0;

    let fwdAfterGap = 0;
    let fwdAfterGapOpen = false;
    if (fwdOpen) {
      let gr = fr + dr;
      let gc = fc + dc;
      while (gr >= 0 && gr < size && gc >= 0 && gc < size && board[gr * size + gc] === mark) {
        fwdAfterGap++;
        gr += dr;
        gc += dc;
      }
      fwdAfterGapOpen =
        gr >= 0 && gr < size && gc >= 0 && gc < size && board[gr * size + gc] === 0;
    }

    let bwd = 0;
    let br = r0 - dr;
    let bc = c0 - dc;
    while (br >= 0 && br < size && bc >= 0 && bc < size && board[br * size + bc] === mark) {
      bwd++;
      br -= dr;
      bc -= dc;
    }
    const bwdOpen = br >= 0 && br < size && bc >= 0 && bc < size && board[br * size + bc] === 0;

    let bwdAfterGap = 0;
    let bwdAfterGapOpen = false;
    if (bwdOpen) {
      let gr = br - dr;
      let gc = bc - dc;
      while (gr >= 0 && gr < size && gc >= 0 && gc < size && board[gr * size + gc] === mark) {
        bwdAfterGap++;
        gr -= dr;
        gc -= dc;
      }
      bwdAfterGapOpen =
        gr >= 0 && gr < size && gc >= 0 && gc < size && board[gr * size + gc] === 0;
    }

    const total = 1 + fwd + bwd;
    const openEnds = (fwdOpen ? 1 : 0) + (bwdOpen ? 1 : 0);
    score += scoreContiguousRun(total, openEnds, winLength, blockTwoEnds);

    if (fwdAfterGap > 0) {
      score += scoreGappedRun(
        total + fwdAfterGap,
        (bwdOpen ? 1 : 0) + (fwdAfterGapOpen ? 1 : 0),
        winLength,
        blockTwoEnds
      );
    }
    if (bwdAfterGap > 0) {
      score += scoreGappedRun(
        total + bwdAfterGap,
        (fwdOpen ? 1 : 0) + (bwdAfterGapOpen ? 1 : 0),
        winLength,
        blockTwoEnds
      );
    }
  }

  return score;
}

function evaluatePatternScore(
  board: CaroMark[],
  size: number,
  winLength: number,
  blockTwoEnds: boolean,
  aiMark: CaroMark
): number {
  const oppMark: CaroMark = aiMark === 1 ? 2 : 1;

  // Restrict full-board scan to occupied bounding box (major speedup on 20x20 boards)
  let minR = size;
  let maxR = -1;
  let minC = size;
  let maxC = -1;
  for (let r = 0; r < size; r++) {
    const rowOff = r * size;
    for (let c = 0; c < size; c++) {
      if (board[rowOff + c] !== 0) {
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;
      }
    }
  }
  if (maxR < 0) return 0;

  let score = 0;

  // Evaluate contiguous & 1-gap lines in 4 directions within the active bounding box
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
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

        let val = scoreContiguousRun(len, openEnds, winLength, blockTwoEnds);

        // Check 1-gap pattern forward (e.g., XX_XX or _X_XX_) without double counting
        if (endOpen && winLength >= 4) {
          let gr = nr + dr;
          let gc = nc + dc;
          let lenAfter = 0;
          while (gr >= 0 && gr < size && gc >= 0 && gc < size && board[gr * size + gc] === cell) {
            lenAfter++;
            gr += dr;
            gc += dc;
          }
          if (lenAfter > 0) {
            const afterEndOpen =
              gr >= 0 && gr < size && gc >= 0 && gc < size && board[gr * size + gc] === 0;
            const gappedVal = scoreGappedRun(
              len + lenAfter,
              (startOpen ? 1 : 0) + (afterEndOpen ? 1 : 0),
              winLength,
              blockTwoEnds
            );
            if (gappedVal > val) {
              val = gappedVal;
            }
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

  // Fast O(C * W) local move scoring at root (replaces O(C * N^2) full-board scans)
  const half = (state.size - 1) / 2;
  const scored = candidates.map((idx) => {
    const offScore = evaluatePointForMark(
      board,
      state.size,
      state.winLength,
      state.blockTwoEnds,
      idx,
      aiMark
    );
    const defScore = evaluatePointForMark(
      board,
      state.size,
      state.winLength,
      state.blockTwoEnds,
      idx,
      oppMark
    );
    const r = Math.floor(idx / state.size);
    const c = idx % state.size;
    const centerBias = -(Math.abs(r - half) + Math.abs(c - half)) * 2;
    return { idx, heuristic: offScore + defScore * 0.96 + centerBias };
  });
  scored.sort((a, b) => b.heuristic - a.heuristic);

  const searchBudget = {
    deadlineMs: Date.now() + (difficulty === 'hard' ? 140 : 60),
    nodes: 0,
  };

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
        8,
        searchBudget
      );
      board[move] = 0;
      if (val > bestVal) {
        bestVal = val;
        bestMove = move;
      }
      if (Date.now() >= searchBudget.deadlineMs) break;
    }
    return bestMove;
  }

  // Hard: deeper Alpha-Beta Pruning with bounded time budget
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
      10,
      searchBudget
    );
    board[move] = 0;
    if (val > bestVal) {
      bestVal = val;
      bestMove = move;
    }
    if (Date.now() >= searchBudget.deadlineMs) break;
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
  branchLimit: number,
  budget: { deadlineMs: number; nodes: number }
): number {
  const oppMark: CaroMark = aiMark === 1 ? 2 : 1;
  const win = checkCaroWinAt(board, size, winLength, blockTwoEnds, lastMove);
  if (win) {
    const winnerMark = board[lastMove];
    return winnerMark === aiMark ? 1000000 + depth * 100 : -1000000 - depth * 100;
  }

  const candidates = getCandidateMoves(board, size);
  if (candidates.length === 0) return 0;

  budget.nodes++;
  if (depth === 0 || (budget.nodes % 64 === 0 && Date.now() >= budget.deadlineMs)) {
    return evaluatePatternScore(board, size, winLength, blockTwoEnds, aiMark);
  }

  const activeMark = maximizing ? aiMark : oppMark;
  const otherMark = maximizing ? oppMark : aiMark;
  // Local threat-aware move ordering when branching is wide
  let moves = candidates;
  if (moves.length > branchLimit) {
    const half = (size - 1) / 2;
    const ranked = moves.map((idx) => {
      const atk = evaluatePointForMark(board, size, winLength, blockTwoEnds, idx, activeMark);
      const def = evaluatePointForMark(board, size, winLength, blockTwoEnds, idx, otherMark);
      const r = Math.floor(idx / size);
      const c = idx % size;
      const center = -(Math.abs(r - half) + Math.abs(c - half));
      return { idx, s: atk + def * 0.9 + center };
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
        branchLimit,
        budget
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
        branchLimit,
        budget
      );
      board[move] = 0;
      if (score < best) best = score;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  }
}
