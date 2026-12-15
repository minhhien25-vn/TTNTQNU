import { createRng } from './rng.ts';
import type { AIDifficulty } from './types.ts';

export type TypingPassageKind = 'poem' | 'quote' | 'prose';

export interface TypingPassage {
  kind: TypingPassageKind;
  lines?: string[];
  text: string;
  author?: string;
}

function makePoem(lines: string[], author: string): TypingPassage {
  return {
    kind: 'poem',
    lines,
    text: lines.join(' '),
    author,
  };
}

export const EN_PASSAGES: TypingPassage[] = [
  makePoem(
    [
      'Two roads diverged in a yellow wood,',
      'And sorry I could not travel both',
      'And be one traveler, long I stood',
      'And looked down one as far as I could',
    ],
    'Robert Frost'
  ),
  makePoem(
    [
      'It matters not how strait the gate,',
      'How charged with punishments the scroll,',
      'I am the master of my fate,',
      'I am the captain of my soul.',
    ],
    'William Ernest Henley'
  ),
  makePoem(
    [
      'Hope is the thing with feathers',
      'That perches in the soul,',
      'And sings the tune without the words,',
      'And never stops at all.',
    ],
    'Emily Dickinson'
  ),
  makePoem(
    [
      'Hold fast to dreams',
      'For if dreams die',
      'Life is a broken-winged bird',
      'That cannot fly.',
    ],
    'Langston Hughes'
  ),
  makePoem(
    [
      'The woods are lovely, dark and deep,',
      'But I have promises to keep,',
      'And miles to go before I sleep,',
      'And miles to go before I sleep.',
    ],
    'Robert Frost'
  ),
  makePoem(
    [
      'If you can keep your head when all about you',
      'Are losing theirs and blaming it on you,',
      'If you can trust yourself when all men doubt you,',
      'But make allowance for their doubting too.',
    ],
    'Rudyard Kipling'
  ),
  {
    kind: 'quote',
    text: 'You have power over your mind, not outside events. Realize this, and you will find strength in every quiet moment.',
    author: 'Marcus Aurelius',
  },
  {
    kind: 'quote',
    text: 'In the middle of difficulty lies opportunity. Imagination is more important than knowledge, for knowledge is limited while curiosity embraces the world.',
    author: 'Albert Einstein',
  },
  {
    kind: 'quote',
    text: 'Do the best you can until you know better. Then when you know better, do better with courage and grace.',
    author: 'Maya Angelou',
  },
  {
    kind: 'quote',
    text: 'It always seems impossible until it is done. The greatest glory in living lies not in never falling, but in rising every time we fall.',
    author: 'Nelson Mandela',
  },
  {
    kind: 'quote',
    text: 'Nothing in life is to be feared, it is only to be understood. Now is the time to understand more, so that we may fear less.',
    author: 'Marie Curie',
  },
  {
    kind: 'quote',
    text: 'We suffer more often in imagination than in reality. Luck is what happens when preparation meets opportunity.',
    author: 'Seneca',
  },
  {
    kind: 'prose',
    text: 'Morning light slips across the quiet desk, leaving a crisp edge along the folded notebook. Every keystroke follows a steady rhythm when focus meets calm precision.',
  },
  {
    kind: 'prose',
    text: 'Minimal design removes visual noise so that every line, margin, and numeral serves a clear purpose. Speed arrives naturally once accuracy becomes second nature.',
  },
];

export interface TypingPlayerState {
  playerId: string;
  slotIndex: number;
  progressIndex: number; // number of correct characters completed
  totalKeystrokes: number;
  errorCount: number;
  wpm: number;
  accuracy: number;
  finished: boolean;
  finishTimeMs: number | null;
  // Internal bot state
  botAccumChars?: number;
  botPauseMs?: number;
}

export interface TypingRaceState {
  lang: 'en';
  passageKind: TypingPassageKind;
  lines?: string[];
  author?: string;
  text: string;
  countdownEnd: number;
  startedAt: number | null;
  players: Record<string, TypingPlayerState>;
  finishOrder: string[];
  winnerId: string | null;
}

export function selectPassage(_lang: 'en', seed: string | number): TypingPassage {
  const rng = createRng(seed);
  const idx = Math.floor(rng() * EN_PASSAGES.length);
  return EN_PASSAGES[idx];
}

export function calculateWpm(correctChars: number, elapsedMs: number): number {
  if (elapsedMs <= 200 || correctChars <= 0) return 0;
  const minutes = elapsedMs / 60000;
  return Math.round(correctChars / 5 / minutes);
}

export function calculateAccuracy(correctChars: number, totalKeystrokes: number): number {
  if (totalKeystrokes <= 0) return 100;
  return Math.max(0, Math.min(100, Math.round((correctChars / totalKeystrokes) * 100)));
}

export function createTypingRaceState(
  lang: 'en',
  seed: string | number,
  playerIds: Array<{ id: string; slotIndex: number }>,
  now = Date.now()
): TypingRaceState {
  const passage = selectPassage(lang, seed);
  const players: Record<string, TypingPlayerState> = {};
  for (const p of playerIds) {
    players[p.id] = {
      playerId: p.id,
      slotIndex: p.slotIndex,
      progressIndex: 0,
      totalKeystrokes: 0,
      errorCount: 0,
      wpm: 0,
      accuracy: 100,
      finished: false,
      finishTimeMs: null,
      botAccumChars: 0,
      botPauseMs: 0,
    };
  }
  return {
    lang,
    passageKind: passage.kind,
    lines: passage.lines,
    author: passage.author,
    text: passage.text,
    countdownEnd: now + 3000,
    startedAt: null,
    players,
    finishOrder: [],
    winnerId: null,
  };
}

export function computeCorrectPrefix(typed: string, target: string): number {
  let prefix = 0;
  const limit = Math.min(typed.length, target.length);
  while (prefix < limit && typed[prefix] === target[prefix]) {
    prefix++;
  }
  return prefix;
}

export function applyTypingProgress(
  state: TypingRaceState,
  playerId: string,
  progressIndex: number,
  totalKeystrokes: number,
  errorCount: number,
  now = Date.now(),
  typedText?: string
): TypingRaceState {
  const player = state.players[playerId];
  if (!player || player.finished) return state;
  if (now < state.countdownEnd) return state;

  const startedAt = state.startedAt ?? state.countdownEnd;
  const elapsedMs = Math.max(250, now - startedAt);
  // Anti-cheat: if typedText is provided, verify prefix server-side against canonical passage
  const verifiedProgress =
    typeof typedText === 'string'
      ? computeCorrectPrefix(typedText, state.text)
      : Number.isFinite(progressIndex)
        ? Math.floor(progressIndex)
        : player.progressIndex;
  // Anti-cheat cumulative velocity cap (~288 WPM ceiling + small initial burst margin)
  const maxAllowedByTime = Math.floor((elapsedMs / 1000) * 24) + 6;
  const clampedProgress = Math.max(
    player.progressIndex,
    Math.min(state.text.length, maxAllowedByTime, verifiedProgress)
  );
  const safeKeystrokes = Math.max(
    player.totalKeystrokes,
    clampedProgress,
    Number.isFinite(totalKeystrokes) ? Math.floor(totalKeystrokes) : clampedProgress
  );
  const safeErrors = Number.isFinite(errorCount)
    ? Math.max(player.errorCount, Math.floor(errorCount))
    : player.errorCount;
  const finished = clampedProgress >= state.text.length;

  const updatedPlayer: TypingPlayerState = {
    ...player,
    progressIndex: clampedProgress,
    totalKeystrokes: safeKeystrokes,
    errorCount: safeErrors,
    wpm: calculateWpm(clampedProgress, elapsedMs),
    accuracy: calculateAccuracy(clampedProgress, safeKeystrokes),
    finished,
    finishTimeMs: finished ? elapsedMs : null,
  };

  const finishOrder =
    finished && !state.finishOrder.includes(playerId)
      ? [...state.finishOrder, playerId]
      : state.finishOrder;

  return {
    ...state,
    startedAt,
    players: {
      ...state.players,
      [playerId]: updatedPlayer,
    },
    finishOrder,
    winnerId: state.winnerId ?? (finished ? playerId : null),
  };
}

export function stepTypingBot(
  state: TypingRaceState,
  botId: string,
  difficulty: AIDifficulty,
  dtMs: number,
  now: number,
  rng: () => number = Math.random
): TypingRaceState {
  const player = state.players[botId];
  if (!player || player.finished) return state;
  if (now < state.countdownEnd) return state;

  const startedAt = state.startedAt ?? state.countdownEnd;
  const ratio = player.progressIndex / Math.max(1, state.text.length);

  let baseWpm = 68;
  let errorChance = 0.04;
  let mistakePause = 280;

  if (difficulty === 'easy') {
    baseWpm = 32 + rng() * 8;
    errorChance = 0.11;
    mistakePause = 520;
  } else if (difficulty === 'medium') {
    baseWpm = 62 + rng() * 13;
    errorChance = 0.045;
    mistakePause = 260;
  } else {
    const sprintBoost = ratio > 0.72 ? 12 : 0;
    baseWpm = 96 + rng() * 16 + sprintBoost;
    errorChance = 0.018;
    mistakePause = 130;
  }

  let pauseMs = (player.botPauseMs ?? 0) - dtMs;
  if (pauseMs > 0) {
    return {
      ...state,
      startedAt,
      players: {
        ...state.players,
        [botId]: { ...player, botPauseMs: pauseMs },
      },
    };
  }

  const charsPerSec = (baseWpm * 5) / 60;
  let accum = (player.botAccumChars ?? 0) + charsPerSec * (dtMs / 1000);
  let nextProgress = player.progressIndex;
  let totalKeys = player.totalKeystrokes;
  let errors = player.errorCount;
  let nextPause = 0;

  while (accum >= 1 && nextProgress < state.text.length) {
    accum -= 1;
    totalKeys += 1;
    if (rng() < errorChance) {
      errors += 1;
      totalKeys += 1;
      nextPause = mistakePause * (0.7 + rng() * 0.6);
      break;
    }
    nextProgress += 1;
  }

  const nextState = applyTypingProgress(state, botId, nextProgress, totalKeys, errors, now);
  return {
    ...nextState,
    players: {
      ...nextState.players,
      [botId]: {
        ...nextState.players[botId],
        botAccumChars: accum,
        botPauseMs: nextPause,
      },
    },
  };
}
