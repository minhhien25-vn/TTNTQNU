import { createRng, shuffleSeeded } from './rng.ts';
import type { AIDifficulty } from './types.ts';

export type QuizQuestionCategory = 'math' | 'knowledge' | 'flag' | 'capital';

export interface QuizQuestion {
  id: string;
  category: QuizQuestionCategory;
  prompt: string;
  flagImage?: string;
  options: [string, string, string, string];
  correctIndex: number;
}

const FLAG_BANK: Array<{
  flagImage: string;
  options: [string, string, string, string];
  correctIndex: number;
}> = [
  { flagImage: '/flags/f01.svg', options: ['Nhật Bản', 'Hàn Quốc', 'Bangladesh', 'Palau'], correctIndex: 0 },
  { flagImage: '/flags/f02.svg', options: ['Nhật Bản', 'Hàn Quốc', 'Mông Cổ', 'Triều Tiên'], correctIndex: 1 },
  { flagImage: '/flags/f03.svg', options: ['Ý', 'Hà Lan', 'Pháp', 'Nga'], correctIndex: 2 },
  { flagImage: '/flags/f04.svg', options: ['Bỉ', 'Đức', 'Áo', 'Tây Ban Nha'], correctIndex: 1 },
  { flagImage: '/flags/f05.svg', options: ['Ý', 'Ireland', 'Mexico', 'Hungary'], correctIndex: 0 },
  { flagImage: '/flags/f06.svg', options: ['Peru', 'Áo', 'Canada', 'Đan Mạch'], correctIndex: 2 },
  { flagImage: '/flags/f07.svg', options: ['Argentina', 'Colombia', 'Bồ Đào Nha', 'Brazil'], correctIndex: 3 },
  { flagImage: '/flags/f08.svg', options: ['Úc', 'New Zealand', 'Vương quốc Anh', 'Iceland'], correctIndex: 2 },
  { flagImage: '/flags/f09.svg', options: ['Thụy Sĩ', 'Đan Mạch', 'Na Uy', 'Georgia'], correctIndex: 0 },
  { flagImage: '/flags/f10.svg', options: ['Phần Lan', 'Thụy Điển', 'Ukraina', 'Na Uy'], correctIndex: 1 },
  { flagImage: '/flags/f11.svg', options: ['New Zealand', 'Vương quốc Anh', 'Úc', 'Fiji'], correctIndex: 2 },
  { flagImage: '/flags/f12.svg', options: ['Việt Nam', 'Trung Quốc', 'Ma-rốc', 'Thổ Nhĩ Kỳ'], correctIndex: 0 },
  { flagImage: '/flags/f13.svg', options: ['Ireland', 'Ấn Độ', 'Iran', 'Niger'], correctIndex: 1 },
  { flagImage: '/flags/f14.svg', options: ['Tunisia', 'Pakistan', 'Thổ Nhĩ Kỳ', 'Algeria'], correctIndex: 2 },
];

const CAPITAL_BANK: Array<{
  flagImage: string;
  country: string;
  options: [string, string, string, string];
  correctIndex: number;
}> = [
  { flagImage: '/flags/f15.svg', country: 'Thái Lan', options: ['Bangkok', 'Chiang Mai', 'Phuket', 'Pattaya'], correctIndex: 0 },
  { flagImage: '/flags/f16.svg', country: 'Tây Ban Nha', options: ['Barcelona', 'Madrid', 'Seville', 'Valencia'], correctIndex: 1 },
  { flagImage: '/flags/f17.svg', country: 'Bồ Đào Nha', options: ['Porto', 'Faro', 'Lisbon', 'Coimbra'], correctIndex: 2 },
  { flagImage: '/flags/f18.svg', country: 'Hà Lan', options: ['Rotterdam', 'The Hague', 'Utrecht', 'Amsterdam'], correctIndex: 3 },
  { flagImage: '/flags/f19.svg', country: 'Hy Lạp', options: ['Athens', 'Thessaloniki', 'Sparta', 'Santorini'], correctIndex: 0 },
  { flagImage: '/flags/f20.svg', country: 'Ai Cập', options: ['Alexandria', 'Cairo', 'Luxor', 'Giza'], correctIndex: 1 },
  { flagImage: '/flags/f21.svg', country: 'Mexico', options: ['Guadalajara', 'Cancún', 'Mexico City', 'Monterrey'], correctIndex: 2 },
  { flagImage: '/flags/f22.svg', country: 'Argentina', options: ['Córdoba', 'Rosario', 'Mendoza', 'Buenos Aires'], correctIndex: 3 },
  { flagImage: '/flags/f23.svg', country: 'Na Uy', options: ['Oslo', 'Bergen', 'Stockholm', 'Copenhagen'], correctIndex: 0 },
  { flagImage: '/flags/f24.svg', country: 'Phần Lan', options: ['Tampere', 'Helsinki', 'Tallinn', 'Reykjavík'], correctIndex: 1 },
  { flagImage: '/flags/f25.svg', country: 'Ba Lan', options: ['Kraków', 'Gdańsk', 'Warsaw', 'Wrocław'], correctIndex: 2 },
  { flagImage: '/flags/f26.svg', country: 'Indonesia', options: ['Bali', 'Surabaya', 'Bandung', 'Jakarta'], correctIndex: 3 },
  { flagImage: '/flags/f27.svg', country: 'Malaysia', options: ['Kuala Lumpur', 'Penang', 'Johor Bahru', 'Malacca'], correctIndex: 0 },
  { flagImage: '/flags/f28.svg', country: 'Philippines', options: ['Cebu', 'Manila', 'Davao', 'Quezon City'], correctIndex: 1 },
];

const KNOWLEDGE_BANK: Array<{ prompt: string; options: [string, string, string, string]; correctIndex: number }> = [
  { prompt: 'Hành tinh nào gần Mặt Trời nhất trong Hệ Mặt Trời?', options: ['Sao Thủy', 'Sao Kim', 'Sao Hỏa', 'Sao Mộc'], correctIndex: 0 },
  { prompt: 'Nguyên tố hóa học có ký hiệu Au là gì?', options: ['Bạc', 'Vàng', 'Nhôm', 'Đồng'], correctIndex: 1 },
  { prompt: 'Đỉnh núi cao nhất Việt Nam nằm ở dãy núi nào?', options: ['Trường Sơn', 'Hoàng Liên Sơn', 'Bạch Mã', 'Đông Triều'], correctIndex: 1 },
  { prompt: 'Âm thanh truyền nhanh nhất trong môi trường nào sau đây?', options: ['Chân không', 'Không khí', 'Nước', 'Thép'], correctIndex: 3 },
  { prompt: 'Tổng số góc trong của một hình lục giác đều là bao nhiêu độ?', options: ['540°', '720°', '900°', '360°'], correctIndex: 1 },
  { prompt: 'Thủ đô của đất nước Nhật Bản là thành phố nào?', options: ['Kyoto', 'Osaka', 'Tokyo', 'Sapporo'], correctIndex: 2 },
  { prompt: 'Loài động vật nào có tốc độ chạy trên cạn nhanh nhất thế giới?', options: ['Sư tử', 'Báo săn', 'Linh dương', 'Ngựa đua'], correctIndex: 1 },
  { prompt: 'Sông nào dài nhất khu vực Đông Nam Á?', options: ['Sông Hồng', 'Sông Mê Kông', 'Sông Irrawaddy', 'Sông Salween'], correctIndex: 1 },
  { prompt: 'Một byte tiêu chuẩn gồm bao nhiêu bit?', options: ['4 bit', '8 bit', '16 bit', '32 bit'], correctIndex: 1 },
  { prompt: 'Ánh sáng mất khoảng bao lâu để đi từ Mặt Trời tới Trái Đất?', options: ['8 giây', '8 phút', '80 phút', '8 giờ'], correctIndex: 1 },
  { prompt: 'Tác giả của tác phẩm "Truyện Kiều" là ai?', options: ['Nguyễn Trãi', 'Nguyễn Du', 'Hồ Xuân Hương', 'Nguyễn Đình Chiểu'], correctIndex: 1 },
  { prompt: 'Nhiệt độ sôi của nước tinh khiết ở áp suất tiêu chuẩn 1 atm là?', options: ['90°C', '95°C', '100°C', '110°C'], correctIndex: 2 },
  { prompt: 'Đại dương lớn nhất trên Trái Đất là đại dương nào?', options: ['Đại Tây Dương', 'Ấn Độ Dương', 'Thái Bình Dương', 'Bắc Băng Dương'], correctIndex: 2 },
  { prompt: 'Số nguyên tố chẵn duy nhất là số nào?', options: ['0', '2', '4', '6'], correctIndex: 1 },
  { prompt: 'Trong bảng màu RGB, trộn ánh sáng Đỏ và Xanh lá tạo ra màu gì?', options: ['Tím', 'Vàng', 'Xanh lơ', 'Cam'], correctIndex: 1 },
  { prompt: 'Quốc gia nào có diện tích lớn nhất thế giới?', options: ['Canada', 'Trung Quốc', 'Hoa Kỳ', 'Nga'], correctIndex: 3 },
  { prompt: 'Cơ quan nào trong cơ thể người đảm nhiệm việc bơm máu đi khắp cơ thể?', options: ['Phổi', 'Gan', 'Tim', 'Thận'], correctIndex: 2 },
  { prompt: 'Đơn vị đo cường độ dòng điện trong hệ SI là gì?', options: ['Volt', 'Ohm', 'Ampere', 'Watt'], correctIndex: 2 },
  { prompt: 'Kim cương được cấu tạo hoàn toàn từ nguyên tố nào?', options: ['Silic', 'Carbon', 'Nitơ', 'Sắt'], correctIndex: 1 },
  { prompt: 'Ngôn ngữ lập trình nào được tạo ra cùng với trình duyệt web năm 1995?', options: ['Python', 'JavaScript', 'Rust', 'Swift'], correctIndex: 1 },
];

function shuffleOptions(
  options: [string, string, string, string],
  correctIndex: number,
  rng: () => number
): { options: [string, string, string, string]; correctIndex: number } {
  const tagged = options.map((text, i) => ({ text, isCorrect: i === correctIndex }));
  const mixed = shuffleSeeded(tagged, rng);
  return {
    options: [mixed[0].text, mixed[1].text, mixed[2].text, mixed[3].text],
    correctIndex: mixed.findIndex((o) => o.isCorrect),
  };
}

export function generateMathQuestion(rng: () => number, index: number): QuizQuestion {
  const kind = Math.floor(rng() * 4);
  let prompt = '';
  let answer = 0;

  if (kind === 0) {
    const a = 12 + Math.floor(rng() * 75);
    const b = 11 + Math.floor(rng() * 68);
    answer = a + b;
    prompt = `${a} + ${b} = ?`;
  } else if (kind === 1) {
    const a = 45 + Math.floor(rng() * 85);
    const b = 12 + Math.floor(rng() * (a - 15));
    answer = a - b;
    prompt = `${a} − ${b} = ?`;
  } else if (kind === 2) {
    const a = 4 + Math.floor(rng() * 14);
    const b = 3 + Math.floor(rng() * 11);
    answer = a * b;
    prompt = `${a} × ${b} = ?`;
  } else {
    const a = 3 + Math.floor(rng() * 9);
    const b = 4 + Math.floor(rng() * 8);
    const c = 5 + Math.floor(rng() * 20);
    answer = a * b + c;
    prompt = `${a} × ${b} + ${c} = ?`;
  }

  const distractors = new Set<number>([answer]);
  const offsets = [-12, -10, -4, -3, -2, -1, 1, 2, 3, 4, 10, 12];
  while (distractors.size < 4) {
    const off = offsets[Math.floor(rng() * offsets.length)];
    const candidate = answer + off;
    if (candidate > 0 && candidate !== answer) {
      distractors.add(candidate);
    }
  }

  const opts = shuffleSeeded(Array.from(distractors), rng);
  const correctIndex = opts.indexOf(answer);

  return {
    id: `math-${index}`,
    category: 'math',
    prompt,
    options: [String(opts[0]), String(opts[1]), String(opts[2]), String(opts[3])],
    correctIndex,
  };
}

export function generateQuizDeck(
  category: 'mixed' | 'math' | 'knowledge',
  seed: string | number,
  count = 10
): QuizQuestion[] {
  const rng = createRng(seed);

  const shuffledKnowledge: QuizQuestion[] = shuffleSeeded(KNOWLEDGE_BANK, rng).map((item, idx) => {
    const { options, correctIndex } = shuffleOptions(item.options, item.correctIndex, rng);
    return {
      id: `know-${idx}`,
      category: 'knowledge',
      prompt: item.prompt,
      options,
      correctIndex,
    };
  });

  const shuffledFlags: QuizQuestion[] = shuffleSeeded(FLAG_BANK, rng).map((item, idx) => {
    const { options, correctIndex } = shuffleOptions(item.options, item.correctIndex, rng);
    return {
      id: `flag-${idx}`,
      category: 'flag',
      prompt: 'Đây là quốc kỳ của quốc gia nào?',
      flagImage: item.flagImage,
      options,
      correctIndex,
    };
  });

  const shuffledCapitals: QuizQuestion[] = shuffleSeeded(CAPITAL_BANK, rng).map((item, idx) => {
    const { options, correctIndex } = shuffleOptions(item.options, item.correctIndex, rng);
    return {
      id: `cap-${idx}`,
      category: 'capital',
      prompt: `Thủ đô của ${item.country} là thành phố nào?`,
      flagImage: item.flagImage,
      options,
      correctIndex,
    };
  });

  if (category === 'math') {
    return Array.from({ length: count }, (_, i) => generateMathQuestion(rng, i));
  }
  if (category === 'knowledge') {
    return Array.from({ length: count }, (_, i) => shuffledKnowledge[i % shuffledKnowledge.length]);
  }

  // Mixed: balanced deck across flags, capitals (with flag), math, and general knowledge
  const deck: QuizQuestion[] = [];
  const flagCount = Math.min(shuffledFlags.length, Math.max(1, Math.round(count * 0.3)));
  const capCount = Math.min(shuffledCapitals.length, Math.max(1, Math.round(count * 0.3)));
  const mathCount = Math.max(1, Math.floor((count - flagCount - capCount) / 2));
  const knowCount = Math.max(0, count - flagCount - capCount - mathCount);

  for (let i = 0; i < flagCount; i++) deck.push(shuffledFlags[i]);
  for (let i = 0; i < capCount; i++) deck.push(shuffledCapitals[i]);
  for (let i = 0; i < mathCount; i++) deck.push(generateMathQuestion(rng, i));
  for (let i = 0; i < knowCount; i++) deck.push(shuffledKnowledge[i % shuffledKnowledge.length]);

  return shuffleSeeded(deck, rng).slice(0, count);
}

export interface QuizPlayerState {
  playerId: string;
  slotIndex: number;
  points: number;
  correctCount: number;
  streak: number;
  totalResponseMs: number;
  alive: boolean;
  lastAnswerIndex: number | null;
  lastCorrect: boolean | null;
  lastResponseMs: number | null;
  lastPointsEarned: number;
}

export interface QuizBattleState {
  category: 'mixed' | 'math' | 'knowledge';
  timePerQSec: number;
  questions: QuizQuestion[];
  totalQuestions: number;
  currentIndex: number;
  phase: 'question' | 'reveal' | 'finished';
  questionStartedAt: number;
  questionDeadline: number;
  revealUntil: number;
  players: Record<string, QuizPlayerState>;
  winnerId: string | null;
}

export function calculateQuizPoints(remainingMs: number, totalMs: number, streak: number): number {
  const ratio = Math.max(0, Math.min(1, remainingMs / Math.max(1000, totalMs)));
  const base = 500;
  const speedBonus = Math.round(ratio * 500);
  const streakBonus = Math.min(200, Math.max(0, streak - 1) * 50);
  return base + speedBonus + streakBonus;
}

export function sortQuizStandings(players: QuizPlayerState[]): QuizPlayerState[] {
  return [...players].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    return a.totalResponseMs - b.totalResponseMs;
  });
}

export function createQuizBattleState(
  category: 'mixed' | 'math' | 'knowledge',
  timePerQSec: number,
  seed: string | number,
  playerIds: Array<{ id: string; slotIndex: number }>,
  now = Date.now()
): QuizBattleState {
  const questions = generateQuizDeck(category, seed, 10);
  const players: Record<string, QuizPlayerState> = {};
  for (const p of playerIds) {
    players[p.id] = {
      playerId: p.id,
      slotIndex: p.slotIndex,
      points: 0,
      correctCount: 0,
      streak: 0,
      totalResponseMs: 0,
      alive: true,
      lastAnswerIndex: null,
      lastCorrect: null,
      lastResponseMs: null,
      lastPointsEarned: 0,
    };
  }
  return {
    category,
    timePerQSec,
    questions,
    totalQuestions: questions.length,
    currentIndex: 0,
    phase: 'question',
    questionStartedAt: now,
    questionDeadline: now + timePerQSec * 1000,
    revealUntil: 0,
    players,
    winnerId: null,
  };
}

export function submitQuizAnswer(
  state: QuizBattleState,
  playerId: string,
  optionIndex: number,
  now = Date.now()
): QuizBattleState {
  if (state.phase !== 'question') return state;
  const player = state.players[playerId];
  if (!player || !player.alive || player.lastAnswerIndex !== null) return state;

  const q = state.questions[state.currentIndex];
  if (!q) return state;

  const isCorrect = optionIndex === q.correctIndex;
  const totalMs = state.timePerQSec * 1000;
  const responseMs = Math.max(150, Math.min(totalMs, now - state.questionStartedAt));

  const nextPlayers: Record<string, QuizPlayerState> = {
    ...state.players,
    [playerId]: {
      ...player,
      lastAnswerIndex: optionIndex,
      lastCorrect: isCorrect,
      lastResponseMs: responseMs,
    },
  };

  // Only resolve early once ALL active players have answered; otherwise timer keeps running
  const activePlayers = Object.values(nextPlayers).filter((p) => p.alive);
  const allAnswered = activePlayers.length > 0 && activePlayers.every((p) => p.lastAnswerIndex !== null);

  const updated: QuizBattleState = {
    ...state,
    players: nextPlayers,
  };

  if (allAnswered) {
    return resolveQuizRound(updated, now);
  }
  return updated;
}

export function resolveQuizRound(state: QuizBattleState, now = Date.now()): QuizBattleState {
  if (state.phase !== 'question') return state;

  const totalMs = state.timePerQSec * 1000;
  const nextPlayers: Record<string, QuizPlayerState> = {};

  for (const [id, p] of Object.entries(state.players)) {
    if (!p.alive) {
      nextPlayers[id] = { ...p, lastPointsEarned: 0 };
      continue;
    }

    if (p.lastCorrect === true) {
      const nextStreak = p.streak + 1;
      const respMs = p.lastResponseMs ?? totalMs;
      const remainingMs = Math.max(0, totalMs - respMs);
      const earned = calculateQuizPoints(remainingMs, totalMs, nextStreak);
      nextPlayers[id] = {
        ...p,
        points: p.points + earned,
        correctCount: p.correctCount + 1,
        streak: nextStreak,
        totalResponseMs: p.totalResponseMs + respMs,
        lastPointsEarned: earned,
      };
    } else {
      nextPlayers[id] = {
        ...p,
        streak: 0,
        lastPointsEarned: 0,
      };
    }
  }

  let winnerId: string | null = null;
  let phase: QuizBattleState['phase'] = 'reveal';

  if (state.currentIndex >= state.questions.length - 1) {
    phase = 'finished';
    const sorted = sortQuizStandings(Object.values(nextPlayers));
    if (
      sorted.length >= 2 &&
      sorted[0].points === sorted[1].points &&
      sorted[0].correctCount === sorted[1].correctCount
    ) {
      winnerId = null; // exact draw
    } else {
      winnerId = sorted[0]?.playerId ?? null;
    }
  }

  return {
    ...state,
    phase,
    revealUntil: now + 2000,
    players: nextPlayers,
    winnerId,
  };
}

export function advanceQuizQuestion(state: QuizBattleState, now = Date.now()): QuizBattleState {
  if (state.phase !== 'reveal') return state;
  const nextIndex = state.currentIndex + 1;
  if (nextIndex >= state.questions.length) {
    const sorted = sortQuizStandings(Object.values(state.players));
    const isDraw =
      sorted.length >= 2 &&
      sorted[0].points === sorted[1].points &&
      sorted[0].correctCount === sorted[1].correctCount;
    return {
      ...state,
      phase: 'finished',
      winnerId: isDraw ? null : (sorted[0]?.playerId ?? null),
    };
  }

  const nextPlayers: Record<string, QuizPlayerState> = {};
  for (const [id, p] of Object.entries(state.players)) {
    nextPlayers[id] = {
      ...p,
      lastAnswerIndex: null,
      lastCorrect: null,
      lastResponseMs: null,
      lastPointsEarned: 0,
    };
  }

  return {
    ...state,
    currentIndex: nextIndex,
    phase: 'question',
    questionStartedAt: now,
    questionDeadline: now + state.timePerQSec * 1000,
    players: nextPlayers,
  };
}

export function getQuizBotPlan(
  difficulty: AIDifficulty,
  correctIndex: number,
  rng: () => number = Math.random
): { delayMs: number; optionIndex: number } {
  let delayMs = 3000;
  let accuracy = 0.8;

  if (difficulty === 'easy') {
    delayMs = 4200 + rng() * 2600;
    accuracy = 0.6;
  } else if (difficulty === 'medium') {
    delayMs = 2600 + rng() * 1900;
    accuracy = 0.8;
  } else {
    delayMs = 1300 + rng() * 1300;
    accuracy = 0.92;
  }

  const isCorrect = rng() < accuracy;
  if (isCorrect) {
    return { delayMs: Math.round(delayMs), optionIndex: correctIndex };
  }
  const wrongs = [0, 1, 2, 3].filter((i) => i !== correctIndex);
  return {
    delayMs: Math.round(delayMs),
    optionIndex: wrongs[Math.floor(rng() * wrongs.length)],
  };
}
