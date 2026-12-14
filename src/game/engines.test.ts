import test from 'node:test';
import assert from 'node:assert/strict';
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
} from './quiz.ts';
import {
  createSnakeBattleState,
  setSnakeDirection,
  stepSnakeTick,
  pickSnakeAIDir,
} from './snake.ts';
import { createRng } from './rng.ts';

test('Caro: 3x3 horizontal win and auto win length', () => {
  assert.equal(getAutoWinLength(3), 3);
  assert.equal(getAutoWinLength(4), 4);
  assert.equal(getAutoWinLength(7), 5);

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
  // Mixed deck must contain both flag and capital questions with flagImage
  assert.ok(s.questions.some((q) => q.category === 'flag' && Boolean(q.flagImage)));
  assert.ok(s.questions.some((q) => q.category === 'capital' && Boolean(q.flagImage)));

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
  // Ensure spawns survive first 6 ticks without input
  for (let i = 0; i < 6; i++) {
    s = stepSnakeTick(s, 4500 + i * 120, createRng(i));
  }
  assert.equal(s.snakes['p1'].alive, true);
  assert.equal(s.snakes['p2'].alive, true);
  assert.equal(s.snakes['p1'].body.length, 9); // 3 initial + 6 ticks in Tron mode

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
});
