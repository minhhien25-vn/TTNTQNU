import type { AIDifficulty } from './types.ts';

export type C4Cell = 0 | 1 | 2; // 0 empty, 1 player 0, 2 player 1

export interface Connect4State {
  cols: number;
  rows: number;
  board: C4Cell[]; // row-major: r * cols + c (row 0 = top, row rows-1 = bottom)
  currentTurn: 0 | 1;
  lastMove: { row: number; col: number } | null;
  winningCells: Array<{ row: number; col: number }> | null;
  winnerSlot: 0 | 1 | -1 | null;
  turnDeadline: number;
  turnTimeSec: number;
  moveCount: number;
}

export function createConnect4State(
  cols = 7,
  rows = 6,
  turnTimeSec = 20,
  now = Date.now(),
  startingSlot: 0 | 1 = 0
): Connect4State {
  return {
    cols,
    rows,
    board: new Array<C4Cell>(cols * rows).fill(0),
    currentTurn: startingSlot,
    lastMove: null,
    winningCells: null,
    winnerSlot: null,
    turnDeadline: now + turnTimeSec * 1000,
    turnTimeSec,
    moveCount: 0,
  };
}

export function findDropRow(board: C4Cell[], cols: number, rows: number, col: number): number {
  if (col < 0 || col >= cols) return -1;
  for (let r = rows - 1; r >= 0; r--) {
    if (board[r * cols + col] === 0) return r;
  }
  return -1;
}

const C4_DIRS: Array<[number, number]> = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

export function checkConnect4Win(
  board: C4Cell[],
  cols: number,
  rows: number,
  row: number,
  col: number
): Array<{ row: number; col: number }> | null {
  const mark = board[row * cols + col];
  if (!mark) return null;

  for (const [dr, dc] of C4_DIRS) {
    const line: Array<{ row: number; col: number }> = [{ row, col }];

    let r = row + dr;
    let c = col + dc;
    while (r >= 0 && r < rows && c >= 0 && c < cols && board[r * cols + c] === mark) {
      line.push({ row: r, col: c });
      r += dr;
      c += dc;
    }

    r = row - dr;
    c = col - dc;
    while (r >= 0 && r < rows && c >= 0 && c < cols && board[r * cols + c] === mark) {
      line.unshift({ row: r, col: c });
      r -= dr;
      c -= dc;
    }

    if (line.length >= 4) {
      return line;
    }
  }
  return null;
}

export function applyConnect4Move(
  state: Connect4State,
  slot: 0 | 1,
  col: number,
  now = Date.now()
): Connect4State | null {
  if (state.winnerSlot !== null) return null;
  if (state.currentTurn !== slot) return null;

  const row = findDropRow(state.board, state.cols, state.rows, col);
  if (row === -1) return null;

  const nextBoard = [...state.board];
  nextBoard[row * state.cols + col] = slot === 0 ? 1 : 2;
  const moveCount = state.moveCount + 1;

  const winningCells = checkConnect4Win(nextBoard, state.cols, state.rows, row, col);
  let winnerSlot: 0 | 1 | -1 | null = null;
  if (winningCells) {
    winnerSlot = slot;
  } else if (moveCount >= state.cols * state.rows) {
    winnerSlot = -1;
  }

  const nextTurn: 0 | 1 = slot === 0 ? 1 : 0;

  return {
    ...state,
    board: nextBoard,
    lastMove: { row, col },
    winningCells,
    winnerSlot,
    currentTurn: winnerSlot === null ? nextTurn : state.currentTurn,
    turnDeadline: now + state.turnTimeSec * 1000,
    moveCount,
  };
}

function getOrderedValidCols(board: C4Cell[], cols: number): number[] {
  const center = Math.floor(cols / 2);
  const order: number[] = [];
  for (let offset = 0; offset <= center; offset++) {
    const right = center + offset;
    if (right < cols && board[right] === 0) order.push(right);
    if (offset > 0) {
      const left = center - offset;
      if (left >= 0 && board[left] === 0) order.push(left);
    }
  }
  return order;
}

function scoreWindow4(
  c0: C4Cell,
  c1: C4Cell,
  c2: C4Cell,
  c3: C4Cell,
  aiMark: C4Cell,
  oppMark: C4Cell
): number {
  let ai = 0;
  let opp = 0;
  let empty = 0;

  if (c0 === aiMark) ai++;
  else if (c0 === oppMark) opp++;
  else empty++;

  if (c1 === aiMark) ai++;
  else if (c1 === oppMark) opp++;
  else empty++;

  if (c2 === aiMark) ai++;
  else if (c2 === oppMark) opp++;
  else empty++;

  if (c3 === aiMark) ai++;
  else if (c3 === oppMark) opp++;
  else empty++;

  if (ai === 4) return 10000;
  if (ai === 3 && empty === 1) return 18;
  if (ai === 2 && empty === 2) return 4;
  if (opp === 3 && empty === 1) return -24;
  if (opp === 2 && empty === 2) return -3;
  return 0;
}

function evaluateC4Board(board: C4Cell[], cols: number, rows: number, aiMark: C4Cell): number {
  const oppMark: C4Cell = aiMark === 1 ? 2 : 1;
  let score = 0;

  // Symmetric center column preference (single center on odd width, dual centers on even width)
  const mid = Math.floor(cols / 2);
  const centerCols = cols % 2 === 0 ? [mid - 1, mid] : [mid];
  const centerBonus = cols % 2 === 0 ? 4 : 6;
  const centerPenalty = cols % 2 === 0 ? 3 : 5;
  for (let r = 0; r < rows; r++) {
    const rowOff = r * cols;
    for (const cc of centerCols) {
      const cell = board[rowOff + cc];
      if (cell === aiMark) score += centerBonus;
      else if (cell === oppMark) score -= centerPenalty;
    }
  }

  // Horizontal (zero-allocation scalar window scoring)
  for (let r = 0; r < rows; r++) {
    const rowOff = r * cols;
    for (let c = 0; c <= cols - 4; c++) {
      const idx = rowOff + c;
      score += scoreWindow4(
        board[idx],
        board[idx + 1],
        board[idx + 2],
        board[idx + 3],
        aiMark,
        oppMark
      );
    }
  }

  // Vertical
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r <= rows - 4; r++) {
      const idx = r * cols + c;
      score += scoreWindow4(
        board[idx],
        board[idx + cols],
        board[idx + cols * 2],
        board[idx + cols * 3],
        aiMark,
        oppMark
      );
    }
  }

  // Diagonal down-right
  const diagDR = cols + 1;
  for (let r = 0; r <= rows - 4; r++) {
    const rowOff = r * cols;
    for (let c = 0; c <= cols - 4; c++) {
      const idx = rowOff + c;
      score += scoreWindow4(
        board[idx],
        board[idx + diagDR],
        board[idx + diagDR * 2],
        board[idx + diagDR * 3],
        aiMark,
        oppMark
      );
    }
  }

  // Diagonal up-right
  const diagUR = 1 - cols;
  for (let r = 3; r < rows; r++) {
    const rowOff = r * cols;
    for (let c = 0; c <= cols - 4; c++) {
      const idx = rowOff + c;
      score += scoreWindow4(
        board[idx],
        board[idx + diagUR],
        board[idx + diagUR * 2],
        board[idx + diagUR * 3],
        aiMark,
        oppMark
      );
    }
  }

  return score;
}

interface C4TTEntry {
  depth: number;
  score: number;
  flag: 'exact' | 'lower' | 'upper';
}

interface C4SearchBudget {
  deadlineMs: number;
  nodes: number;
  aborted: boolean;
}

const C4_TT_MAX_ENTRIES = 60_000;

function alphaBetaC4(
  board: C4Cell[],
  cols: number,
  rows: number,
  depth: number,
  alpha: number,
  beta: number,
  maximizing: boolean,
  aiMark: C4Cell,
  aiBits: bigint,
  oppBits: bigint,
  bitShift: bigint,
  tt: Map<bigint, C4TTEntry>,
  budget: C4SearchBudget
): number {
  budget.nodes++;
  if ((budget.nodes & 255) === 0 && Date.now() >= budget.deadlineMs) {
    budget.aborted = true;
    return evaluateC4Board(board, cols, rows, aiMark);
  }

  const alphaOrig = alpha;
  const betaOrig = beta;
  const ttKey = (aiBits << bitShift) | oppBits | (maximizing ? 1n << (bitShift * 2n) : 0n);
  const cached = tt.get(ttKey);
  if (cached && cached.depth >= depth) {
    if (cached.flag === 'exact') return cached.score;
    if (cached.flag === 'lower' && cached.score > alpha) alpha = cached.score;
    else if (cached.flag === 'upper' && cached.score < beta) beta = cached.score;
    if (alpha >= beta) return cached.score;
  }

  const oppMark: C4Cell = aiMark === 1 ? 2 : 1;
  const validCols = getOrderedValidCols(board, cols);
  if (validCols.length === 0) return 0;
  if (depth === 0) return evaluateC4Board(board, cols, rows, aiMark);

  let best: number;
  if (maximizing) {
    best = -Infinity;
    for (const col of validCols) {
      const row = findDropRow(board, cols, rows, col);
      const idx = row * cols + col;
      board[idx] = aiMark;
      let val: number;
      if (checkConnect4Win(board, cols, rows, row, col)) {
        val = 100000 + depth * 100;
      } else {
        val = alphaBetaC4(
          board,
          cols,
          rows,
          depth - 1,
          alpha,
          beta,
          false,
          aiMark,
          aiBits | (1n << BigInt(idx)),
          oppBits,
          bitShift,
          tt,
          budget
        );
      }
      board[idx] = 0;
      if (budget.aborted) return best;
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
  } else {
    best = Infinity;
    for (const col of validCols) {
      const row = findDropRow(board, cols, rows, col);
      const idx = row * cols + col;
      board[idx] = oppMark;
      let val: number;
      if (checkConnect4Win(board, cols, rows, row, col)) {
        val = -100000 - depth * 100;
      } else {
        val = alphaBetaC4(
          board,
          cols,
          rows,
          depth - 1,
          alpha,
          beta,
          true,
          aiMark,
          aiBits,
          oppBits | (1n << BigInt(idx)),
          bitShift,
          tt,
          budget
        );
      }
      board[idx] = 0;
      if (budget.aborted) return best;
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (alpha >= beta) break;
    }
  }

  if (!budget.aborted && tt.size < C4_TT_MAX_ENTRIES) {
    const flag: C4TTEntry['flag'] =
      best <= alphaOrig ? 'upper' : best >= betaOrig ? 'lower' : 'exact';
    tt.set(ttKey, { depth, score: best, flag });
  }
  return best;
}

export function pickConnect4AIMove(
  state: Connect4State,
  aiSlot: 0 | 1,
  difficulty: AIDifficulty,
  rng: () => number = Math.random,
  timeBudgetMs?: number
): number {
  const validCols = getOrderedValidCols(state.board, state.cols);
  if (validCols.length === 0) return 0;
  if (validCols.length === 1) return validCols[0];

  const aiMark: C4Cell = aiSlot === 0 ? 1 : 2;
  const oppMark: C4Cell = aiSlot === 0 ? 2 : 1;
  const board = [...state.board];

  if (difficulty === 'easy') {
    // Easy: takes obvious win 60%, prefers center columns, misses deeper traps
    if (rng() < 0.6) {
      for (const col of validCols) {
        const row = findDropRow(board, state.cols, state.rows, col);
        board[row * state.cols + col] = aiMark;
        const win = checkConnect4Win(board, state.cols, state.rows, row, col);
        board[row * state.cols + col] = 0;
        if (win) return col;
      }
    }
    if (rng() < 0.45) {
      for (const col of validCols) {
        const row = findDropRow(board, state.cols, state.rows, col);
        board[row * state.cols + col] = oppMark;
        const oppWin = checkConnect4Win(board, state.cols, state.rows, row, col);
        board[row * state.cols + col] = 0;
        if (oppWin) return col;
      }
    }
    // Weighted toward center (validCols is already center-ordered)
    const idx = Math.min(validCols.length - 1, Math.floor(Math.pow(rng(), 1.6) * validCols.length));
    return validCols[idx];
  }

  // Immediate win check
  for (const col of validCols) {
    const row = findDropRow(board, state.cols, state.rows, col);
    board[row * state.cols + col] = aiMark;
    const win = checkConnect4Win(board, state.cols, state.rows, row, col);
    board[row * state.cols + col] = 0;
    if (win) return col;
  }

  // Immediate block check
  for (const col of validCols) {
    const row = findDropRow(board, state.cols, state.rows, col);
    board[row * state.cols + col] = oppMark;
    const oppWin = checkConnect4Win(board, state.cols, state.rows, row, col);
    board[row * state.cols + col] = 0;
    if (oppWin) return col;
  }

  let aiBits = 0n;
  let oppBits = 0n;
  for (let i = 0; i < board.length; i++) {
    if (board[i] === aiMark) aiBits |= 1n << BigInt(i);
    else if (board[i] === oppMark) oppBits |= 1n << BigInt(i);
  }
  const bitShift = BigInt(state.cols * state.rows);
  const maxDepth = difficulty === 'medium' ? 4 : 6;
  const budgetMs = timeBudgetMs ?? (difficulty === 'hard' ? 140 : 60);
  const budget: C4SearchBudget = {
    deadlineMs: Date.now() + budgetMs,
    nodes: 0,
    aborted: false,
  };
  const tt = new Map<bigint, C4TTEntry>();
  let bestCol = validCols[0];
  let hasCompletedDepth = false;

  // Iterative deepening with PV move ordering so time cutoff always yields a complete best move
  for (let depth = 2; depth <= maxDepth; depth++) {
    const rootCols = [bestCol, ...validCols.filter((c) => c !== bestCol)];
    let iterBestCol = rootCols[0];
    let iterBestScore = -Infinity;
    let evaluatedAny = false;

    for (const col of rootCols) {
      if (Date.now() >= budget.deadlineMs && (hasCompletedDepth || evaluatedAny)) {
        budget.aborted = true;
        break;
      }
      const row = findDropRow(board, state.cols, state.rows, col);
      const idx = row * state.cols + col;
      board[idx] = aiMark;
      const score = alphaBetaC4(
        board,
        state.cols,
        state.rows,
        depth - 1,
        -Infinity,
        Infinity,
        false,
        aiMark,
        aiBits | (1n << BigInt(idx)),
        oppBits,
        bitShift,
        tt,
        budget
      );
      board[idx] = 0;
      if (budget.aborted) break;
      evaluatedAny = true;
      if (score > iterBestScore) {
        iterBestScore = score;
        iterBestCol = col;
      }
    }

    if (!budget.aborted) {
      bestCol = iterBestCol;
      hasCompletedDepth = true;
      if (iterBestScore >= 90_000) break; // forced win found
    } else {
      if (!hasCompletedDepth && evaluatedAny) {
        bestCol = iterBestCol;
      }
      break;
    }
  }
  return bestCol;
}
