import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  createCaroState,
  applyCaroMove,
  pickCaroAIMove,
  getAutoWinLength,
} from './caro.ts';
import {
  createConnect4State,
  applyConnect4Move,
  pickConnect4AIMove,
} from './connect4.ts';
import {
  createTypingRaceState,
  applyTypingProgress,
  calculateWpm,
  calculateAccuracy,
  stepTypingBot,
} from './typing.ts';
import {
  generateMinesweeperMap,
  createMinesweeperState,
  applyMinesweeperAction,
  stepMinesweeperBot,
} from './minesweeper.ts';
import {
  createQuizBattleState,
  submitQuizAnswer,
  calculateQuizPoints,
  advanceQuizQuestion,
  generateQuizDeck,
  getQuizQuestionKey,
  resolveQuizRound,
  FLAG_ASSET_PATHS,
} from './quiz.ts';
import {
  createSnakeBattleState,
  packSnakeStateForWire,
  setSnakeDirection,
  stepSnakeTick,
  pickSnakeAIDir,
  unpackSnakeStateFromWire,
} from './snake.ts';
import { createRng } from './rng.ts';
import {
  applyPlayerGameAction,
  buildMatchRankings,
  getMatchmakingConfigKey,
  getMinesweeperWinReason,
  getSnakeWinReason,
  sanitizeRoomConfig,
} from './matchController.ts';
import { getDefaultConfig, type RoomPlayer } from './types.ts';

test('Caro: 3x3 horizontal win and auto win length', () => {
  assert.equal(getAutoWinLength(3), 3);
  assert.equal(getAutoWinLength(10), 5);
  assert.equal(getAutoWinLength(20), 5);

  // Verify 20x20 board creation, 5-in-a-row win, and Hard AI move validity
  let big = createCaroState(20, 5, false, 20, 1000, 0);
  assert.equal(big.size, 20);
  assert.equal(big.board.length, 400);
  for (let i = 0; i < 4; i++) {
    big = applyCaroMove(big, 0, 10 * 20 + 5 + i, 1100 + i * 200)!;
    big = applyCaroMove(big, 1, 11 * 20 + 5 + i, 1200 + i * 200)!;
  }
  // Hard AI must block 4-in-a-row on 20x20 cleanly
  const bigWin = applyCaroMove(big, 0, 10 * 20 + 9, 2500)!;
  assert.equal(bigWin.winnerSlot, 0);
  assert.equal(bigWin.winningLine?.length, 5);
  const bigAiState = applyCaroMove(createCaroState(20, 5, false, 20, 1000, 0), 0, 210, 1100)!;
  const aiIdx = pickCaroAIMove(bigAiState, 1, 'hard', createRng(3));
  assert.ok(aiIdx >= 0 && aiIdx < 400 && bigAiState.board[aiIdx] === 0);

  let s = createCaroState(3, 3, false, 20, 1000, 0);
  s = applyCaroMove(s, 0, 0, 1100)!; // X
  s = applyCaroMove(s, 1, 3, 1200)!; // O
  s = applyCaroMove(s, 0, 1, 1300)!; // X
  s = applyCaroMove(s, 1, 4, 1400)!; // O
  s = applyCaroMove(s, 0, 2, 1500)!; // X wins top row
  assert.equal(s.winnerSlot, 0);
  assert.deepEqual(s.winningLine, [0, 1, 2]);
});

test('Caro: blocked-two-ends rule prevents win on 5-in-a-row', () => {
  // 7x7 board, row 0: O X X X X X O -> blocked on both ends
  let s = createCaroState(7, 5, true, 20, 1000, 0);
  s.board[0] = 2; // O at col 0
  s.board[1] = 1;
  s.board[2] = 1;
  s.board[3] = 1;
  s.board[4] = 1;
  s.board[6] = 2; // O at col 6
  const next = applyCaroMove(s, 0, 5, 1100)!;
  assert.equal(next.winnerSlot, null);

  // Without blockTwoEnds it wins
  const sOpen = createCaroState(7, 5, false, 20, 1000, 0);
  sOpen.board[0] = 2;
  sOpen.board[1] = 1;
  sOpen.board[2] = 1;
  sOpen.board[3] = 1;
  sOpen.board[4] = 1;
  sOpen.board[6] = 2;
  const nextWin = applyCaroMove(sOpen, 0, 5, 1100)!;
  assert.equal(nextWin.winnerSlot, 0);
});

test('Caro: Hard AI takes immediate winning move and blocks opponent win', () => {
  const s = createCaroState(3, 3, false, 20, 1000, 1);
  // Player 0 (X) threatens col 2 on top row
  s.board[0] = 1;
  s.board[1] = 1;
  s.board[4] = 2;
  const blockMove = pickCaroAIMove(s, 1, 'hard', createRng(1));
  assert.equal(blockMove, 2);

  // Player 1 (O) has immediate win at index 8
  const s2 = createCaroState(3, 3, false, 20, 1000, 1);
  s2.board[0] = 2;
  s2.board[4] = 2;
  s2.board[1] = 1;
  s2.board[2] = 1;
  const winMove = pickCaroAIMove(s2, 1, 'hard', createRng(1));
  assert.equal(winMove, 8);
});

test('Connect 4: gravity drop, 4-in-a-row detection, and Hard AI block', () => {
  let s = createConnect4State(7, 6, 20, 1000, 0);
  // Drop 4 in col 0 for player 0 alternating with col 1 for player 1
  for (let i = 0; i < 3; i++) {
    s = applyConnect4Move(s, 0, 0, 1000 + i * 200)!;
    s = applyConnect4Move(s, 1, 1, 1100 + i * 200)!;
  }
  // Now player 0 has 3 vertical in col 0, next move in col 0 wins
  const winState = applyConnect4Move(s, 0, 0, 2000)!;
  assert.equal(winState.winnerSlot, 0);
  assert.equal(winState.winningCells?.length, 4);

  // Test Hard AI blocking horizontal 3-in-a-row
  let sBlock = createConnect4State(7, 6, 20, 1000, 0);
  sBlock = applyConnect4Move(sBlock, 0, 2, 1000)!;
  sBlock = applyConnect4Move(sBlock, 1, 0, 1100)!;
  sBlock = applyConnect4Move(sBlock, 0, 3, 1200)!;
  sBlock = applyConnect4Move(sBlock, 1, 0, 1300)!;
  sBlock = applyConnect4Move(sBlock, 0, 4, 1400)!;
  const aiCol = pickConnect4AIMove(sBlock, 1, 'hard', createRng(7));
  assert.ok(aiCol === 1 || aiCol === 5, `Expected AI to block at col 1 or 5, got ${aiCol}`);
});

test('Typing Race: WPM, accuracy, progress, and Hard bot completes passage', () => {
  assert.equal(calculateWpm(250, 60000), 50);
  assert.equal(calculateAccuracy(95, 100), 95);

  let state = createTypingRaceState(
    'en',
    'seed-1',
    [
      { id: 'p1', slotIndex: 0 },
      { id: 'bot1', slotIndex: 1 },
    ],
    1000
  );
  // Before countdown ends (now=2000 < 4000), progress is rejected
  state = applyTypingProgress(state, 'p1', 10, 10, 0, 2000);
  assert.equal(state.players['p1'].progressIndex, 0);

  state = applyTypingProgress(state, 'p1', 25, 27, 2, 16000);
  assert.equal(state.players['p1'].progressIndex, 25);
  assert.ok(state.players['p1'].wpm > 0);

  // Step hard bot forward after countdown
  const rng = createRng(42);
  let t = 4500;
  for (let i = 0; i < 40; i++) {
    t += 200;
    state = stepTypingBot(state, 'bot1', 'hard', 200, t, rng);
  }
  assert.ok(state.players['bot1'].progressIndex > 30);
});

test('Minesweeper: deterministic seed identical maps, reveal & freeze penalty', () => {
  const m1 = generateMinesweeperMap('small', 'fair-seed-99');
  const m2 = generateMinesweeperMap('small', 'fair-seed-99');
  assert.deepEqual(m1.mineMask, m2.mineMask);
  assert.equal(m1.mines, 10);
  assert.equal(m1.mineMask[m1.safeStartIdx], false);
  assert.equal(m1.adjacent[m1.safeStartIdx], 0);

  let s = createMinesweeperState(
    'small',
    'freeze',
    'fair-seed-99',
    [
      { id: 'p1', slotIndex: 0 },
      { id: 'bot1', slotIndex: 1 },
    ],
    1000
  );
  // Both players start with identical safe pocket revealed
  assert.equal(s.players['p1'].revealedSafeCount, s.players['bot1'].revealedSafeCount);
  assert.ok(s.players['p1'].revealedSafeCount > 0);

  // Hitting a mine freezes for 5 seconds
  const mineIdx = s.map.mineMask.findIndex((isMine) => isMine);
  s = applyMinesweeperAction(s, 'p1', { type: 'reveal', index: mineIdx }, 2000);
  assert.equal(s.players['p1'].frozenUntil, 7000);
  assert.equal(s.players['p1'].penalties, 1);

  // Bot advances cleanly
  const rng = createRng(12);
  let now = 2000;
  for (let i = 0; i < 15; i++) {
    now += 400;
    s = stepMinesweeperBot(s, 'bot1', 'hard', 400, now, rng);
  }
  assert.ok(
    s.players['bot1'].revealedSafeCount > s.players['p1'].revealedSafeCount ||
      s.players['bot1'].flagCount > 0
  );
});

test('Quiz Battle: speed-proportional scoring, wait for all/timer, flags & capitals', () => {
  const fastPts = calculateQuizPoints(8500, 10000, 1);
  const slowPts = calculateQuizPoints(1500, 10000, 1);
  assert.ok(fastPts > slowPts, 'Faster answer must award strictly higher points');

  let s = createQuizBattleState(
    'mixed',
    10,
    'quiz-seed',
    [
      { id: 'p1', slotIndex: 0 },
      { id: 'p2', slotIndex: 1 },
    ],
    1000
  );
  // Mixed deck must have 15 questions and at least 1 quote, with remaining slots drawn uniformly
  assert.equal(s.questions.length, 15);
  assert.ok(s.questions.filter((q) => q.category === 'quote').length >= 1);

  const correct = s.questions[0].correctIndex;
  // When only p1 answers, round MUST stay in 'question' phase so timer continues for p2
  s = submitQuizAnswer(s, 'p1', correct, 2000);
  assert.equal(s.phase, 'question');

  // Once p2 also answers (slower, also correct), round resolves and p1 gets more points
  s = submitQuizAnswer(s, 'p2', correct, 8000);
  assert.equal(s.phase, 'reveal');
  assert.ok(s.players['p1'].points > s.players['p2'].points);
  assert.equal(s.players['p1'].correctCount, 1);
  assert.equal(s.players['p2'].correctCount, 1);

  s = advanceQuizQuestion(s, 10000);
  assert.equal(s.phase, 'question');
  assert.equal(s.currentIndex, 1);
});

test('Snake Battle: safe spawns, movement, Tron infinite trail, and Hard AI wall avoidance', () => {
  let s = createSnakeBattleState(
    'tron',
    10,
    'snake-seed',
    [
      { id: 'p1', slotIndex: 0 },
      { id: 'p2', slotIndex: 1 },
    ],
    1000
  );
  // Expanded map sizes & staggered non-head-on spawns
  assert.equal(s.cols, 44);
  assert.notEqual(
    s.snakes['p1'].body[0].y,
    s.snakes['p2'].body[0].y,
    '1v1 snakes must NOT spawn on the same horizontal row'
  );
  // Ensure 1v1 spawns survive 25 ticks straight without input (no head-on crash!)
  for (let i = 0; i < 25; i++) {
    s = stepSnakeTick(s, 4500 + i * 95, createRng(i));
  }
  assert.equal(s.snakes['p1'].alive, true);
  assert.equal(s.snakes['p2'].alive, true);
  assert.equal(s.snakes['p1'].body.length, 28); // 3 initial + 25 ticks in Tron mode

  // Arena 1v1 is moderately enlarged (32x32), Tron 6p is large (54x54)
  const arena1v1 = createSnakeBattleState(
    'arena',
    10,
    'arena-size',
    [
      { id: 'a', slotIndex: 0 },
      { id: 'b', slotIndex: 1 },
    ],
    1000
  );
  assert.equal(arena1v1.cols, 32);
  const tron6p = createSnakeBattleState(
    'tron',
    10,
    'tron-6p',
    Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, slotIndex: i })),
    1000
  );
  assert.equal(tron6p.cols, 54);

  // Hard AI should turn away before hitting wall
  s = createSnakeBattleState(
    'tron',
    10,
    'snake-seed-2',
    [
      { id: 'p1', slotIndex: 0 },
      { id: 'bot', slotIndex: 1 },
    ],
    1000
  );
  // Put bot right next to left wall facing left
  s.snakes['bot'].body = [
    { x: 0, y: 12 },
    { x: 1, y: 12 },
    { x: 2, y: 12 },
  ];
  s.snakes['bot'].dir = 'left';
  s.snakes['bot'].pendingDir = 'left';
  const aiDir = pickSnakeAIDir(s, 'bot', 'hard', createRng(5));
  assert.ok(aiDir === 'up' || aiDir === 'down', `Bot must avoid left wall, chose ${aiDir}`);

  // Opposite direction input is rejected
  const beforeDir = s.snakes['p1'].dir;
  const opposite = beforeDir === 'right' ? 'left' : 'right';
  const after = setSnakeDirection(s, 'p1', opposite);
  assert.equal(after.snakes['p1'].pendingDir, beforeDir);

  // 2-step turn queue allows rapid U-turn (right -> down -> left) across 2 consecutive ticks
  let u = createSnakeBattleState(
    'arena',
    10,
    'snake-uturn',
    [
      { id: 'p1', slotIndex: 0 },
      { id: 'p2', slotIndex: 1 },
    ],
    1000
  );
  assert.equal(u.snakes['p1'].dir, 'right');
  u = setSnakeDirection(u, 'p1', 'down');
  u = setSnakeDirection(u, 'p1', 'left');
  assert.deepEqual(u.snakes['p1'].dirQueue, ['down', 'left']);
  u = stepSnakeTick(u, 4500, createRng(1));
  assert.equal(u.snakes['p1'].dir, 'down');
  u = stepSnakeTick(u, 4650, createRng(2));
  assert.equal(u.snakes['p1'].dir, 'left');
});

test('Typing Race: server-side typedText verification blocks fake progressIndex and burst spam', () => {
  let state = createTypingRaceState(
    'en',
    'verify-seed',
    [{ id: 'p1', slotIndex: 0 }],
    1000
  );
  state = applyTypingProgress(state, 'p1', 999, 999, 0, 15000, 'wrong text');
  assert.equal(state.players['p1'].progressIndex, 0);

  const validPrefix = state.text.slice(0, 12);
  state = applyTypingProgress(state, 'p1', 999, 12, 0, 15000, validPrefix);
  assert.equal(state.players['p1'].progressIndex, 12);

  // Human action without `typed` string MUST be rejected by matchController
  const humanPlayer: RoomPlayer = {
    id: 'p1',
    nickname: 'Human',
    avatarId: 0,
    slotIndex: 0,
    isBot: false,
    ready: true,
    connected: true,
    seriesWins: 0,
    rematchVoted: false,
  };
  const missingTyped = applyPlayerGameAction(
    'typing',
    state,
    [humanPlayer],
    humanPlayer,
    { progressIndex: 999, totalKeystrokes: 999, errorCount: 0 },
    16000
  );
  assert.equal(missingTyped.changed, false);
  assert.equal((missingTyped.nextState as typeof state).players['p1'].progressIndex, 12);

  // Burst spam right after countdown (now=4500 -> elapsedMs=500 -> maxAllowedByTime=18)
  let burstState = createTypingRaceState('en', 'burst-seed', [{ id: 'p1', slotIndex: 0 }], 1000);
  for (let i = 0; i < 20; i++) {
    burstState = applyTypingProgress(
      burstState,
      'p1',
      burstState.text.length,
      burstState.text.length,
      0,
      4500,
      burstState.text
    );
  }
  assert.ok(
    burstState.players['p1'].progressIndex <= 18,
    `Burst spam must be capped by cumulative time ceiling, got ${burstState.players['p1'].progressIndex}`
  );
  assert.equal(burstState.winnerId, null);

  // totalKeystrokes must never decrease on subsequent updates
  const prevKeys = burstState.players['p1'].totalKeystrokes;
  burstState = applyTypingProgress(burstState, 'p1', 18, 5, 0, 4600, burstState.text.slice(0, 18));
  assert.ok(burstState.players['p1'].totalKeystrokes >= prevKeys);

  // 3-stage quote race: rejects skipping ahead, advances 0->1->2->3 cleanly and wins on stage 3
  let multi = createTypingRaceState('en', 'three-stage-seed', [{ id: 'p1', slotIndex: 0 }], 1000);
  assert.equal(multi.passages.length, 3);
  assert.equal(multi.totalStages, 3);
  assert.equal(new Set(multi.passages.map((p) => p.text)).size, 3, 'All 3 quotes in a match must be unique');
  assert.equal(
    multi.passages.every((p) => p.kind === 'quote' && Boolean(p.author)),
    true,
    'All typing passages must be attributed quotes'
  );

  // Shuffle-bag anti-repeat: passing seen texts excludes them from the next match
  const seenSet = new Set(multi.passages.map((p) => p.text));
  const nextMulti = createTypingRaceState('en', 'three-stage-seed', [{ id: 'p1', slotIndex: 0 }], 2000, undefined, seenSet);
  assert.equal(
    nextMulti.passages.some((p) => seenSet.has(p.text)),
    false,
    'Excluded recent quotes must not repeat on the next match'
  );

  // Trying to submit stage 2 while at stage 0 must be rejected
  const skipAttempt = applyTypingProgress(multi, 'p1', 999, 999, 0, 60000, multi.passages[2].text, 2);
  assert.equal(skipAttempt.players['p1'].stageIndex, 0);
  assert.equal(skipAttempt.players['p1'].progressIndex, 0);

  // Complete all 3 stages sequentially
  let totalTypedChars = 0;
  for (let s = 0; s < 3; s++) {
    const q = multi.passages[s].text;
    totalTypedChars += q.length;
    multi = applyTypingProgress(multi, 'p1', totalTypedChars, totalTypedChars, 0, 10000 + (s + 1) * 8000, q, s);
    assert.equal(multi.players['p1'].stageIndex, s + 1);
  }
  assert.equal(multi.players['p1'].finished, true);
  assert.equal(multi.winnerId, 'p1');
});

test('Minesweeper: fair pairwise subset deduction solves 1-2 pattern without peeking mineMask', () => {
  // Custom 1x4 row: [revealed 1, revealed 2, hidden A, hidden B, hidden C] -> actually 2x3 board
  // Row 0: [rev(1), rev(2), hidden(2)]
  // Row 1: [hidden(3), hidden(4), hidden(5)]
  // Cell 0 (adj=1) has hidden neighbors {3, 4}
  // Cell 1 (adj=2) has hidden neighbors {3, 4, 5}
  // Therefore {3,4} subset of {3,4,5}, diff = {5}, mineDiff = 2 - 1 = 1 -> cell 5 MUST be a mine!
  const map = {
    rows: 2,
    cols: 3,
    mines: 2,
    // Intentionally corrupt mineMask to all-false to PROVE bot never reads mineMask!
    mineMask: [false, false, false, false, false, false],
    adjacent: [1, 2, 1, 0, 0, 0],
    safeStartIdx: 0,
    totalSafeCells: 4,
  };
  const state = {
    sizeKey: 'small' as const,
    penalty: 'freeze' as const,
    seed: 'deduct',
    rows: 2,
    cols: 3,
    mines: 2,
    totalSafeCells: 4,
    safeStartIdx: 0,
    map,
    startedAt: 1000,
    winnerId: null,
    players: {
      bot: {
        playerId: 'bot',
        slotIndex: 0,
        revealed: [true, true, true, false, false, false],
        flagged: [false, false, false, false, false, false],
        revealedSafeCount: 3,
        progressPct: 75,
        flagCount: 0,
        frozenUntil: 0,
        eliminated: false,
        finished: false,
        finishTimeMs: null,
        penalties: 0,
        lastExplodedCell: null,
        botCooldownMs: 0,
      },
    },
  };
  let next = stepMinesweeperBot(state, 'bot', 'hard', 100, 2000, createRng(1));
  assert.ok(
    next.players['bot'].flagged[3] || next.players['bot'].flagged[5],
    'Subset deduction on 1-2-1 must flag cell 3 or cell 5 as mine'
  );
  // Step 2: once one outer mine is flagged, the neighbor '1' deduces center cell 4 is 100% safe and reveals it
  next = stepMinesweeperBot(next, 'bot', 'hard', 600, 2600, createRng(2));
  assert.equal(next.players['bot'].revealed[4], true, 'Center cell 4 must be deduced safe and revealed');
  assert.equal(next.players['bot'].flagged[4], false, 'Center cell 4 must never be flagged');
});

test('MatchController: configKey, sanitizeRoomConfig, rankings & accurate win reasons', () => {
  const snakeTron = sanitizeRoomConfig('snake', getDefaultConfig('snake'), { snakeMode: 'tron' });
  const snakeArena = sanitizeRoomConfig('snake', getDefaultConfig('snake'), { snakeMode: 'arena' });
  assert.notEqual(
    getMatchmakingConfigKey('snake', snakeTron),
    getMatchmakingConfigKey('snake', snakeArena)
  );

  // maxPlayers is always locked to each game's full maximum (Snake = 8, Quiz = 6, Minesweeper = 4)
  const lockedSnake = sanitizeRoomConfig('snake', getDefaultConfig('snake'), { maxPlayers: 2 }, 5);
  assert.equal(lockedSnake.maxPlayers, 8);
  assert.equal(getDefaultConfig('quiz').maxPlayers, 6);
  assert.equal(getDefaultConfig('typing').maxPlayers, 6);
  assert.equal(getDefaultConfig('minesweeper').maxPlayers, 4);

  // Quiz rankings sort by speed points, not player slot order
  const players: RoomPlayer[] = [
    { id: 'p0', nickname: 'Human', avatarId: 0, slotIndex: 0, isBot: false, ready: true, connected: true, seriesWins: 0, rematchVoted: false },
    { id: 'p1', nickname: 'Bot1', avatarId: 1, slotIndex: 1, isBot: true, ready: true, connected: true, seriesWins: 1, rematchVoted: true },
    { id: 'p2', nickname: 'Bot2', avatarId: 2, slotIndex: 2, isBot: true, ready: true, connected: true, seriesWins: 0, rematchVoted: true },
  ];
  const quizState = {
    players: {
      p0: { points: 1200, correctCount: 2, totalResponseMs: 8000 },
      p1: { points: 5400, correctCount: 6, totalResponseMs: 9000 },
      p2: { points: 3900, correctCount: 5, totalResponseMs: 11000 },
    },
  };
  const rankings = buildMatchRankings('quiz', players, quizState, 'p1');
  assert.deepEqual(rankings.map((r) => r.playerId), ['p1', 'p2', 'p0']);

  // Accurate win reasons for Minesweeper eliminate & Snake score target
  const msElimReason = getMinesweeperWinReason(
    { players: { p1: { finished: false } } } as never,
    'p1'
  );
  assert.match(msElimReason, /chạm mìn/i);
  const snakeScoreReason = getSnakeWinReason({
    isDraw: false,
    winReason: 'score',
    targetScore: 10,
  } as never);
  assert.match(snakeScoreReason, /10 điểm/i);
  const snakeScoreDrawReason = getSnakeWinReason({
    isDraw: true,
    winReason: 'score_draw',
    targetScore: 10,
  } as never);
  assert.match(snakeScoreDrawReason, /Hòa.*10 điểm/i);
});

test('P1 & P2 Engines: Caro gapped threat & 20x20 speed, Connect 4 TT speed, Minesweeper freeze lock, Snake wire packing & score draw, Option A configs', () => {
  // 1. Caro 20x20: Hard AI blocks broken 4-in-a-row (X X _ X X) and stays fast
  const caro = createCaroState(20, 5, false, 20, 1000, 1);
  // Row 10: X at cols 5, 6, [gap at 7], 8, 9
  caro.board[10 * 20 + 5] = 1;
  caro.board[10 * 20 + 6] = 1;
  caro.board[10 * 20 + 8] = 1;
  caro.board[10 * 20 + 9] = 1;
  caro.board[9 * 20 + 5] = 2;
  caro.board[9 * 20 + 6] = 2;
  const tCaroStart = performance.now();
  const caroMove = pickCaroAIMove(caro, 1, 'hard', createRng(9));
  const caroMs = performance.now() - tCaroStart;
  assert.equal(caroMove, 10 * 20 + 7, 'Caro Hard AI must plug the broken XX_XX gap immediately');
  assert.ok(caroMs < 500, `Caro 20x20 Hard AI should be fast, took ${caroMs.toFixed(1)}ms`);

  // 2. Connect 4: depth-6 Hard AI with BigInt TT on 8x7 stays fast & valid
  let c4 = createConnect4State(8, 7, 20, 1000, 0);
  c4 = applyConnect4Move(c4, 0, 3, 1100)!;
  c4 = applyConnect4Move(c4, 1, 4, 1200)!;
  c4 = applyConnect4Move(c4, 0, 3, 1300)!;
  const tC4Start = performance.now();
  const c4Col = pickConnect4AIMove(c4, 1, 'hard', createRng(11));
  const c4Ms = performance.now() - tC4Start;
  assert.ok(c4Col >= 0 && c4Col < 8);
  assert.ok(c4Ms < 800, `Connect 4 8x7 Hard AI should be fast with TT, took ${c4Ms.toFixed(1)}ms`);

  // 3. Minesweeper freeze mode: exploded mine stays revealed & cannot be unflagged or re-triggered
  let ms = createMinesweeperState('small', 'freeze', 'lock-mine-seed', [{ id: 'p1', slotIndex: 0 }], 1000);
  const mineIdx = ms.map.mineMask.findIndex((m) => m);
  ms = applyMinesweeperAction(ms, 'p1', { type: 'reveal', index: mineIdx }, 2000);
  assert.equal(ms.players['p1'].revealed[mineIdx], true);
  assert.equal(ms.players['p1'].flagged[mineIdx], true);
  assert.equal(ms.players['p1'].penalties, 1);
  // After 5s freeze ends, unflagging or revealing that same mine must be a no-op
  const afterUnflag = applyMinesweeperAction(ms, 'p1', { type: 'flag', index: mineIdx }, 8000);
  assert.equal(afterUnflag.players['p1'].flagged[mineIdx], true);
  const afterReClick = applyMinesweeperAction(afterUnflag, 'p1', { type: 'reveal', index: mineIdx }, 8100);
  assert.equal(afterReClick.players['p1'].penalties, 1);

  // 4. Snake: wire packing round-trip, countdown shouldBroadcast=true, and simultaneous score draw
  const snake = createSnakeBattleState(
    'arena',
    2,
    'wire-seed',
    [
      { id: 'p1', slotIndex: 0 },
      { id: 'p2', slotIndex: 1 },
    ],
    1000
  );
  const packed = packSnakeStateForWire(snake);
  assert.ok(Array.isArray(packed.snakes['p1'].bodyPacked));
  assert.equal(packed.snakes['p1'].body, undefined);
  const unpacked = unpackSnakeStateFromWire(packed);
  assert.deepEqual(unpacked.snakes['p1'].body, snake.snakes['p1'].body);

  const p1Player: RoomPlayer = {
    id: 'p1',
    nickname: 'P1',
    avatarId: 0,
    slotIndex: 0,
    isBot: false,
    ready: true,
    connected: true,
    seriesWins: 0,
    rematchVoted: false,
  };
  const countdownTurn = applyPlayerGameAction('snake', snake, [p1Player], p1Player, { dir: 'down' }, 1500);
  assert.equal(countdownTurn.changed, true);
  assert.equal(countdownTurn.shouldBroadcast, true, 'Snake turn during countdown must broadcast immediately');

  // Simultaneous targetScore draw: both snakes at score=1 eat separate food on the exact same tick
  const drawSetup = createSnakeBattleState(
    'arena',
    2,
    'draw-seed',
    [
      { id: 'p1', slotIndex: 0 },
      { id: 'p2', slotIndex: 1 },
    ],
    1000
  );
  drawSetup.snakes['p1'].score = 1;
  drawSetup.snakes['p2'].score = 1;
  const h1 = drawSetup.snakes['p1'].body[0];
  const h2 = drawSetup.snakes['p2'].body[0];
  drawSetup.food = [
    { x: h1.x + 1, y: h1.y }, // p1 moves right
    { x: h2.x - 1, y: h2.y }, // p2 moves left
  ];
  const drawAfter = stepSnakeTick(drawSetup, 5000, createRng(1));
  assert.equal(drawAfter.isDraw, true);
  assert.equal(drawAfter.winnerId, null);
  assert.equal(drawAfter.winReason, 'score_draw');

  // 5. Option A: sanitizeRoomConfig preserves bestOf, c4Cols/c4Rows, msSize, quizCategory
  // and matchmaking configKey encodes all gameplay-affecting fields
  const caroBo3 = sanitizeRoomConfig('caro', getDefaultConfig('caro'), { caroSize: 20, bestOf: 3 });
  assert.equal(caroBo3.bestOf, 3);
  assert.equal(caroBo3.caroSize, 20);
  assert.equal(getMatchmakingConfigKey('caro', caroBo3), 'caro_20_w5_b0_t20_bo3');
  const caroBo3Blocked = sanitizeRoomConfig('caro', getDefaultConfig('caro'), {
    caroSize: 20,
    bestOf: 3,
    caroBlockTwoEnds: true,
  });
  assert.notEqual(
    getMatchmakingConfigKey('caro', caroBo3),
    getMatchmakingConfigKey('caro', caroBo3Blocked)
  );

  const c4Classic = sanitizeRoomConfig('connect4', getDefaultConfig('connect4'), {
    c4Cols: 7,
    c4Rows: 6,
    bestOf: 5,
  });
  assert.equal(c4Classic.c4Cols, 7);
  assert.equal(c4Classic.c4Rows, 6);
  assert.equal(c4Classic.bestOf, 5);
  assert.equal(getMatchmakingConfigKey('connect4', c4Classic), 'connect4_7x6_t20_bo5');
  assert.notEqual(
    getMatchmakingConfigKey('connect4', c4Classic),
    getMatchmakingConfigKey('connect4', { ...c4Classic, turnTimeSec: 15 })
  );

  const msLarge = sanitizeRoomConfig('minesweeper', getDefaultConfig('minesweeper'), {
    msSize: 'large',
    msPenalty: 'eliminate',
  });
  assert.equal(msLarge.msSize, 'large');
  assert.equal(msLarge.msPenalty, 'eliminate');
  assert.equal(getMatchmakingConfigKey('minesweeper', msLarge), 'minesweeper_large_eliminate');

  const quizMath = sanitizeRoomConfig('quiz', getDefaultConfig('quiz'), { quizCategory: 'math' });
  assert.equal(quizMath.quizCategory, 'math');
  assert.equal(getMatchmakingConfigKey('quiz', quizMath), 'quiz_math_t10');
  assert.notEqual(
    getMatchmakingConfigKey('quiz', quizMath),
    getMatchmakingConfigKey('quiz', { ...quizMath, quizTimePerQ: 15 })
  );
  assert.notEqual(
    getMatchmakingConfigKey('snake', getDefaultConfig('snake')),
    getMatchmakingConfigKey('snake', { ...getDefaultConfig('snake'), snakeTargetScore: 20 })
  );
});

test('Regressions: Quiz tie-break, unique Four Great Novels keys, flag assets, Typing seq resync', () => {
  // 1. Quiz tie-break uses totalResponseMs when points and correctCount tie
  const qState = createQuizBattleState(
    'math',
    10,
    'tie-break-seed',
    [
      { id: 'fast', slotIndex: 0 },
      { id: 'slow', slotIndex: 1 },
    ],
    1000
  );
  qState.currentIndex = qState.questions.length - 1;
  qState.players['fast'].points = 1000;
  qState.players['fast'].correctCount = 1;
  qState.players['fast'].totalResponseMs = 1200;
  qState.players['slow'].points = 1000;
  qState.players['slow'].correctCount = 1;
  qState.players['slow'].totalResponseMs = 2400;
  const resolved = resolveQuizRound(qState, 5000);
  assert.equal(resolved.phase, 'finished');
  assert.equal(resolved.winnerId, 'fast', 'Faster totalResponseMs must break points+correctCount tie');

  // Exact three-way tie stays draw
  const drawState = structuredClone(qState);
  drawState.players['slow'].totalResponseMs = 1200;
  assert.equal(resolveQuizRound(drawState, 5000).winnerId, null);

  // 2. All 4 "Tứ đại danh tác" questions produce distinct anti-repeat keys without group
  const knowDeck = generateQuizDeck('knowledge', 'novel-keys', 150);
  const novelQs = knowDeck.filter((q) => q.prompt.includes('Tứ đại danh tác'));
  assert.equal(novelQs.length >= 4, true);
  const uniqueNovelKeys = new Set(novelQs.slice(0, 4).map((q) => getQuizQuestionKey(q)));
  assert.equal(uniqueNovelKeys.size, 4, 'Identical-prompt questions must have distinct shuffle-bag keys');

  // 3. All exported FLAG_ASSET_PATHS exist on disk and match exact 15 active flags
  assert.equal(FLAG_ASSET_PATHS.length, 15);
  const flagsDir = path.resolve(import.meta.dirname, '../../public/flags');
  const diskFlags = fs.readdirSync(flagsDir).filter((f) => f.endsWith('.svg'));
  assert.equal(diskFlags.length, 15, 'Unused flag SVGs should be removed from public/flags');
  for (const rel of FLAG_ASSET_PATHS) {
    assert.ok(fs.existsSync(path.join(flagsDir, path.basename(rel))), `Missing flag asset ${rel}`);
  }

  // 4. Typing Race stage mismatch acknowledges seq for resync without advancing progress
  const tState = createTypingRaceState('en', 'resync-seq-seed', [{ id: 'p1', slotIndex: 0 }], 1000);
  const p1: RoomPlayer = {
    id: 'p1',
    nickname: 'P1',
    avatarId: 0,
    slotIndex: 0,
    isBot: false,
    ready: true,
    connected: true,
    seriesWins: 0,
    rematchVoted: false,
  };
  const mismatch = applyPlayerGameAction(
    'typing',
    tState,
    [p1],
    p1,
    { stageIndex: 1, seq: 6, typed: 'abc', totalKeystrokes: 3, errorCount: 0 },
    10000
  );
  assert.equal(mismatch.resyncSender, true);
  assert.equal(mismatch.shouldBroadcast, false);
  const after = mismatch.nextState as typeof tState;
  assert.equal(after.players['p1'].stageIndex, 0);
  assert.equal(after.players['p1'].progressIndex, 0);
  assert.equal(after.players['p1'].lastSeq, 6);
});
