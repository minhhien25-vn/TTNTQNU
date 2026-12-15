import { createRng, shuffleSeeded } from './rng.ts';
import type { AIDifficulty } from './types.ts';

export type TypingPassageKind = 'poem' | 'quote' | 'prose';

export const TYPING_QUOTES_PER_MATCH = 5;

export interface TypingPassage {
  kind: TypingPassageKind;
  lines?: string[];
  text: string;
  author?: string;
  vi?: string;
}

export const EN_PASSAGES: TypingPassage[] = [
  {
    kind: 'quote',
    text: "That's one small step for man, one giant leap for mankind.",
    author: 'Neil Armstrong',
    vi: 'Đây là một bước đi nhỏ của một con người, nhưng là bước tiến khổng lồ của nhân loại.',
  },
  {
    kind: 'quote',
    text: 'Imagination is more important than knowledge.',
    author: 'Albert Einstein',
    vi: 'Trí tưởng tượng quan trọng hơn kiến thức.',
  },
  {
    kind: 'quote',
    text: 'Government of the people, by the people, for the people.',
    author: 'Abraham Lincoln',
    vi: 'Chính quyền của dân, do dân và vì dân.',
  },
  {
    kind: 'quote',
    text: 'All animals are equal, but some animals are more equal than others.',
    author: 'George Orwell',
    vi: 'Mọi con vật đều bình đẳng, nhưng một số con vật bình đẳng hơn những con khác.',
  },
  {
    kind: 'quote',
    text: 'Not all those who wander are lost.',
    author: 'J.R.R. Tolkien',
    vi: 'Không phải ai lang thang cũng đều lạc lối.',
  },
  {
    kind: 'quote',
    text: 'Be yourself; everyone else is already taken.',
    author: 'Oscar Wilde',
  },
  {
    kind: 'quote',
    text: "It always seems impossible until it's done.",
    author: 'Nelson Mandela',
    vi: 'Mọi chuyện luôn có vẻ bất khả thi cho đến khi nó được hoàn thành.',
  },
  {
    kind: 'quote',
    text: "What doesn't kill you makes you stronger.",
    author: 'Friedrich Nietzsche',
    vi: 'Những gì không giết chết được ta sẽ làm ta mạnh mẽ hơn.',
  },
  {
    kind: 'quote',
    text: 'The secret of getting ahead is getting started.',
    author: 'Mark Twain',
    vi: 'Bí quyết để tiến lên phía trước là hãy bắt đầu.',
  },
  {
    kind: 'quote',
    text: 'Power tends to corrupt, and absolute power corrupts absolutely.',
    author: 'Lord Acton',
    vi: 'Quyền lực có xu hướng tha hóa con người, và quyền lực tuyệt đối thì tha hóa một cách tuyệt đối.',
  },
  {
    kind: 'quote',
    text: "The good thing about science is that it's true whether or not you believe in it.",
    author: 'Neil deGrasse Tyson',
    vi: 'Điểm hay của khoa học là nó luôn đúng cho dù bạn có tin vào nó hay không.',
  },
  {
    kind: 'quote',
    text: 'Ask not what your country can do for you, ask what you can do for your country.',
    author: 'John F. Kennedy',
    vi: 'Đừng hỏi Tổ quốc đã làm gì cho ta — mà hãy hỏi ta đã làm gì cho Tổ quốc hôm nay.',
  },
  {
    kind: 'quote',
    text: 'The only thing we have to fear is fear itself.',
    author: 'Franklin D. Roosevelt',
    vi: 'Điều duy nhất chúng ta phải sợ chính là nỗi sợ hãi.',
  },
  {
    kind: 'quote',
    text: 'If I have seen further, it is by standing on the shoulders of giants.',
    author: 'Isaac Newton',
    vi: 'Nếu tôi nhìn xa hơn người khác, đó là nhờ tôi đứng trên vai những người khổng lồ.',
  },
  {
    kind: 'quote',
    text: 'Do the best you can until you know better. Then when you know better, do better with courage and grace.',
    author: 'Maya Angelou',
  },
  {
    kind: 'quote',
    text: 'Nothing in life is to be feared, it is only to be understood. Now is the time to understand more, so that we may fear less.',
    author: 'Marie Curie',
    vi: 'Trong cuộc sống không có gì đáng sợ, chỉ cần được thấu hiểu. Giờ là lúc hiểu nhiều hơn để bớt sợ hãi.',
  },
  {
    kind: 'quote',
    text: 'We suffer more often in imagination than in reality. Luck is what happens when preparation meets opportunity.',
    author: 'Seneca',
  },
];

export interface TypingPlayerState {
  playerId: string;
  slotIndex: number;
  stageIndex: number; // number of quotes completed (0..passages.length)
  progressIndex: number; // total correct characters completed across all quotes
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
  passages: TypingPassage[];
  totalStages: number;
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

export function selectPassages(
  _lang: 'en',
  seed: string | number,
  count = TYPING_QUOTES_PER_MATCH
): TypingPassage[] {
  const rng = createRng(seed);
  const shuffled = shuffleSeeded(EN_PASSAGES, rng);
  const targetCount = Math.max(1, Math.min(count, shuffled.length));
  return shuffled.slice(0, targetCount);
}

export function selectPassage(lang: 'en', seed: string | number): TypingPassage {
  return selectPassages(lang, seed, 1)[0];
}

export function getStageBaseOffset(passages: readonly TypingPassage[], stageIndex: number): number {
  let offset = 0;
  const limit = Math.min(stageIndex, passages.length);
  for (let i = 0; i < limit; i++) {
    offset += passages[i].text.length;
  }
  return offset;
}

export function computeStageIndex(passages: readonly TypingPassage[], progressIndex: number): number {
  let stage = 0;
  let acc = 0;
  while (stage < passages.length && progressIndex >= acc + passages[stage].text.length) {
    acc += passages[stage].text.length;
    stage++;
  }
  return stage;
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
  now = Date.now(),
  quoteCount = TYPING_QUOTES_PER_MATCH
): TypingRaceState {
  const passages = selectPassages(lang, seed, quoteCount);
  const first = passages[0];
  const fullText = passages.map((p) => p.text).join('');
  const players: Record<string, TypingPlayerState> = {};
  for (const p of playerIds) {
    players[p.id] = {
      playerId: p.id,
      slotIndex: p.slotIndex,
      stageIndex: 0,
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
    passages,
    totalStages: passages.length,
    passageKind: first.kind,
    lines: first.lines,
    author: first.author,
    text: fullText,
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
  typedText?: string,
  stageIndex?: number
): TypingRaceState {
  const player = state.players[playerId];
  if (!player || player.finished) return state;
  if (now < state.countdownEnd) return state;

  const startedAt = state.startedAt ?? state.countdownEnd;
  const elapsedMs = Math.max(250, now - startedAt);
  const passages = state.passages && state.passages.length > 0
    ? state.passages
    : [{ kind: state.passageKind, text: state.text, author: state.author }];

  // Anti-cheat: if typedText is provided, verify prefix server-side against canonical quote(s)
  let verifiedProgress: number;
  if (typeof typedText === 'string') {
    if (typeof stageIndex === 'number' && Number.isInteger(stageIndex)) {
      if (stageIndex !== player.stageIndex || stageIndex < 0 || stageIndex >= passages.length) {
        return state;
      }
      const stageTarget = passages[stageIndex].text;
      const stagePrefix = computeCorrectPrefix(typedText, stageTarget);
      verifiedProgress = getStageBaseOffset(passages, stageIndex) + stagePrefix;
    } else {
      verifiedProgress = computeCorrectPrefix(typedText, state.text);
    }
  } else {
    verifiedProgress = Number.isFinite(progressIndex)
      ? Math.floor(progressIndex)
      : player.progressIndex;
  }

  // Anti-cheat cumulative velocity cap (~288 WPM ceiling + small initial burst margin)
  const maxAllowedByTime = Math.floor((elapsedMs / 1000) * 24) + 6;
  const clampedProgress = Math.max(
    player.progressIndex,
    Math.min(state.text.length, maxAllowedByTime, verifiedProgress)
  );
  const nextStageIndex = computeStageIndex(passages, clampedProgress);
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
    stageIndex: nextStageIndex,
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
