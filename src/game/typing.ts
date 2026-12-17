import { createRng, shuffleSeeded } from './rng.ts';
import type { AIDifficulty } from './types.ts';

export type TypingPassageKind = 'poem' | 'quote' | 'prose';

export const TYPING_QUOTES_PER_MATCH = 3;

export interface TypingPassage {
  kind: TypingPassageKind;
  lines?: string[];
  text: string;
  author?: string;
  original?: string;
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
    text: 'I came, I saw, I conquered.',
    author: 'Julius Caesar',
    vi: 'Tôi đến, tôi thấy, tôi chinh phục.',
  },
  {
    kind: 'quote',
    text: 'I think, therefore I am.',
    author: 'René Descartes',
    vi: 'Tôi tư duy, nên tôi tồn tại.',
  },
  {
    kind: 'quote',
    text: 'Knowledge is power.',
    author: 'Francis Bacon',
    vi: 'Tri thức là sức mạnh.',
  },
  {
    kind: 'quote',
    text: 'The journey of a thousand miles begins with a single step.',
    author: 'Lão Tử',
    original: '千里之行，始于足下。',
    vi: 'Hành trình vạn dặm bắt đầu từ một bước chân.',
  },
  {
    kind: 'quote',
    text: 'Do not impose on others what you yourself do not desire.',
    author: 'Khổng Tử',
    original: '己所不欲，勿施于人。',
    vi: 'Điều gì bản thân không muốn thì chớ làm cho người khác.',
  },
  {
    kind: 'quote',
    text: 'All warfare is based on deception.',
    author: 'Tôn Tử',
    original: '兵者，诡道也。',
    vi: 'Mọi cuộc chiến đều dựa trên sự lừa dối.',
  },
  {
    kind: 'quote',
    text: 'The pen is mightier than the sword.',
    author: 'Edward Bulwer-Lytton',
    vi: 'Ngòi bút mạnh hơn thanh gươm.',
  },
  {
    kind: 'quote',
    text: 'Well done is better than well said.',
    author: 'Benjamin Franklin',
    vi: 'Làm tốt hơn nói hay.',
  },
  {
    kind: 'quote',
    text: 'A house divided against itself cannot stand.',
    author: 'Abraham Lincoln',
    vi: 'Một ngôi nhà tự chia rẽ thì không thể đứng vững.',
  },
  {
    kind: 'quote',
    text: 'Give me liberty, or give me death!',
    author: 'Patrick Henry',
    vi: 'Cho tôi tự do, hoặc cho tôi cái chết.',
  },
  {
    kind: 'quote',
    text: 'I have a dream.',
    author: 'Martin Luther King Jr.',
    vi: 'Tôi có một giấc mơ.',
  },
  {
    kind: 'quote',
    text: 'Talk is cheap. Show me the code.',
    author: 'Linus Torvalds',
    vi: 'Nói thì dễ, đưa code ra đây.',
  },
  {
    kind: 'quote',
    text: 'Float like a butterfly, sting like a bee.',
    author: 'Muhammad Ali',
    vi: 'Bay lượn như bướm, chích đau như ong.',
  },
  {
    kind: 'quote',
    text: 'Somewhere, something incredible is waiting to be known.',
    author: 'Carl Sagan',
    vi: 'Ở đâu đó ngoài kia, điều kỳ diệu đang chờ được khám phá.',
  },
  {
    kind: 'quote',
    text: "You miss 100% of the shots you don't take.",
    author: 'Wayne Gretzky',
    vi: 'Bạn sẽ trượt 100% những cú sút mà bạn không thực hiện.',
  },
  {
    kind: 'quote',
    text: 'The only way to do great work is to love what you do.',
    author: 'Steve Jobs',
    vi: 'Cách duy nhất để làm nên điều vĩ đại là yêu thích những gì bạn làm.',
  },
  {
    kind: 'quote',
    text: 'I have nothing to offer but blood, toil, tears and sweat.',
    author: 'Winston Churchill',
    vi: 'Tôi chẳng có gì để dâng hiến ngoài máu, sự nhọc nhằn, nước mắt và mồ hôi.',
  },
  {
    kind: 'quote',
    text: 'It was the best of times, it was the worst of times.',
    author: 'Charles Dickens',
    vi: 'Đó là thời đại tốt đẹp nhất, cũng là thời đại tồi tệ nhất.',
  },
  {
    kind: 'quote',
    text: 'Darkness cannot drive out darkness; only light can do that.',
    author: 'Martin Luther King Jr.',
    vi: 'Bóng tối không thể xua tan bóng tối; chỉ có ánh sáng mới làm được điều đó.',
  },
  {
    kind: 'quote',
    text: 'The future belongs to those who believe in the beauty of their dreams.',
    author: 'Eleanor Roosevelt',
    vi: 'Tương lai thuộc về những ai tin vào vẻ đẹp của giấc mơ mình.',
  },
  {
    kind: 'quote',
    text: 'If you want to go fast, go alone. If you want to go far, go together.',
    author: 'African Proverb',
    vi: 'Muốn đi nhanh hãy đi một mình, muốn đi xa hãy đi cùng nhau.',
  },
  {
    kind: 'quote',
    text: 'Live as if you were to die tomorrow. Learn as if you were to live forever.',
    author: 'Mahatma Gandhi',
    vi: 'Hãy sống như thể ngày mai bạn sẽ chết. Hãy học như thể bạn sẽ sống mãi mãi.',
  },
  {
    kind: 'quote',
    text: 'Be the first to worry and the last to enjoy.',
    author: 'Phạm Trọng Yêm',
    original: '先天下之忧而忧，后天下之乐而乐。',
    vi: 'Lo trước thiên hạ, vui sau thiên hạ.',
  },
  {
    kind: 'quote',
    text: 'There were no roads to begin with; when many people walk one way, a road is made.',
    author: 'Lỗ Tấn',
    original: '其实地上本没有路，走的人多了，也便成了路。',
    vi: 'Trên mặt đất vốn làm gì có đường, người ta đi mãi thì thành đường.',
  },
  {
    kind: 'quote',
    text: 'Learning without thought is labor lost; thought without learning is perilous.',
    author: 'Khổng Tử',
    original: '学而不思则罔，思而不学则殆。',
    vi: 'Học mà không nghĩ thì mờ mịt, nghĩ mà không học thì nguy.',
  },
  {
    kind: 'quote',
    text: 'When three walk together, one of them can be my teacher.',
    author: 'Khổng Tử',
    original: '三人行，必有我师焉。',
    vi: 'Ba người cùng đi, ắt có người là thầy ta.',
  },
  {
    kind: 'quote',
    text: "It doesn't matter whether a cat is black or white, as long as it catches mice.",
    author: 'Đặng Tiểu Bình',
    original: '不管黑猫白猫，捉住老鼠就是好猫。',
    vi: 'Mèo trắng hay mèo đen không quan trọng, miễn là bắt được chuột.',
  },
  {
    kind: 'quote',
    text: 'A single spark can start a prairie fire.',
    author: 'Mao Trạch Đông',
    original: '星星之火，可以燎原。',
    vi: 'Một đốm lửa nhỏ có thể đốt cháy cả thảo nguyên.',
  },
  {
    kind: 'quote',
    text: 'The supreme art of war is to subdue the enemy without fighting.',
    author: 'Tôn Tử',
    original: '不战而屈人之兵，善之善者也。',
    vi: 'Nghệ thuật tối thượng của chiến tranh là khuất phục kẻ thù mà không cần giao chiến.',
  },
  {
    kind: 'quote',
    text: 'Appear weak when you are strong, and strong when you are weak.',
    author: 'Tôn Tử',
    original: '能而示之不能，用而示之不用。',
    vi: 'Hãy tỏ ra yếu đuối khi bạn mạnh mẽ, và tỏ ra mạnh mẽ khi bạn yếu đuối.',
  },
  {
    kind: 'quote',
    text: 'In the midst of chaos, there is also opportunity.',
    author: 'Tôn Tử',
    vi: 'Trong cơn hỗn loạn luôn ẩn chứa cơ hội.',
  },
  {
    kind: 'quote',
    text: 'The best time to plant a tree was 20 years ago. The second best time is now.',
    author: 'Tục ngữ Trung Hoa',
    vi: 'Thời điểm tốt nhất để trồng một cái cây là 20 năm trước. Thời điểm tốt thứ hai là ngay bây giờ.',
  },
  {
    kind: 'quote',
    text: 'Dig the well before you are thirsty.',
    author: 'Tục ngữ Trung Hoa',
    vi: 'Hãy đào giếng trước khi bạn cảm thấy khát.',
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
  count = TYPING_QUOTES_PER_MATCH,
  excludeTexts?: ReadonlySet<string>
): TypingPassage[] {
  const rng = createRng(seed);
  const shuffled = shuffleSeeded(EN_PASSAGES, rng);
  const targetCount = Math.max(1, Math.min(count, shuffled.length));
  if (!excludeTexts || excludeTexts.size === 0) {
    return shuffled.slice(0, targetCount);
  }
  const unseen = shuffled.filter((p) => !excludeTexts.has(p.text));
  if (unseen.length >= targetCount) {
    return unseen.slice(0, targetCount);
  }
  const seen = shuffled.filter((p) => excludeTexts.has(p.text));
  return [...unseen, ...seen].slice(0, targetCount);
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
  quoteCount = TYPING_QUOTES_PER_MATCH,
  excludeTexts?: ReadonlySet<string>
): TypingRaceState {
  const passages = selectPassages(lang, seed, quoteCount, excludeTexts);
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
