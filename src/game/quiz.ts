import { createRng, shuffleSeeded } from './rng.ts';
import type { AIDifficulty } from './types.ts';

export type QuizQuestionCategory = 'math' | 'knowledge' | 'quote' | 'flag' | 'capital';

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
  { flagImage: '/flags/f03.svg', options: ['Ý', 'Hà Lan', 'Pháp', 'Nga'], correctIndex: 2 },
  { flagImage: '/flags/f04.svg', options: ['Bỉ', 'Đức', 'Áo', 'Tây Ban Nha'], correctIndex: 1 },
  { flagImage: '/flags/f05.svg', options: ['Ý', 'Ireland', 'Mexico', 'Hungary'], correctIndex: 0 },
  { flagImage: '/flags/f07.svg', options: ['Argentina', 'Colombia', 'Bồ Đào Nha', 'Brazil'], correctIndex: 3 },
  { flagImage: '/flags/f08.svg', options: ['Úc', 'New Zealand', 'Vương quốc Anh', 'Iceland'], correctIndex: 2 },
  { flagImage: '/flags/f09.svg', options: ['Thụy Sĩ', 'Đan Mạch', 'Na Uy', 'Georgia'], correctIndex: 0 },
  { flagImage: '/flags/f11.svg', options: ['New Zealand', 'Vương quốc Anh', 'Úc', 'Fiji'], correctIndex: 2 },
];

const CAPITAL_BANK: Array<{
  flagImage: string;
  country: string;
  options: [string, string, string, string];
  correctIndex: number;
}> = [
  { flagImage: '/flags/f17.svg', country: 'Bồ Đào Nha', options: ['Porto', 'Faro', 'Lisbon', 'Coimbra'], correctIndex: 2 },
  { flagImage: '/flags/f19.svg', country: 'Hy Lạp', options: ['Athens', 'Thessaloniki', 'Sparta', 'Santorini'], correctIndex: 0 },
  { flagImage: '/flags/f20.svg', country: 'Ai Cập', options: ['Alexandria', 'Cairo', 'Luxor', 'Giza'], correctIndex: 1 },
  { flagImage: '/flags/f22.svg', country: 'Argentina', options: ['Córdoba', 'Rosario', 'Mendoza', 'Buenos Aires'], correctIndex: 3 },
  { flagImage: '/flags/f23.svg', country: 'Na Uy', options: ['Oslo', 'Bergen', 'Stockholm', 'Copenhagen'], correctIndex: 0 },
  { flagImage: '/flags/f24.svg', country: 'Phần Lan', options: ['Tampere', 'Helsinki', 'Tallinn', 'Reykjavík'], correctIndex: 1 },
  { flagImage: '/flags/f25.svg', country: 'Ba Lan', options: ['Kraków', 'Gdańsk', 'Warsaw', 'Wrocław'], correctIndex: 2 },
  { flagImage: '/flags/f28.svg', country: 'Philippines', options: ['Cebu', 'Manila', 'Davao', 'Quezon City'], correctIndex: 1 },
];

const QUOTE_BANK: Array<{ prompt: string; options: [string, string, string, string]; correctIndex: number }> = [
  { prompt: '"Government of the people, by the people, for the people"\n(Chính quyền của dân, do dân và vì dân)\nCâu nói đó là của ai?', options: ['Abraham Lincoln', 'George Washington', 'Thomas Jefferson', 'Franklin D. Roosevelt'], correctIndex: 0 },
  { prompt: '"Veni, vidi, vici"\n(Tôi đến, tôi thấy, tôi chinh phục)\nCâu nói đó là của ai?', options: ['Julius Caesar', 'Alexander Đại đế', 'Napoleon Bonaparte', 'Augustus'], correctIndex: 0 },
  { prompt: '"All animals are equal, but some animals are more equal than others"\n(Mọi con vật đều bình đẳng, nhưng một số con vật bình đẳng hơn những con khác)\nCâu nói đó là của ai?', options: ['George Orwell', 'Aldous Huxley', 'Ray Bradbury', 'Charles Dickens'], correctIndex: 0 },
  { prompt: '"Now I am become Death, the destroyer of worlds"\nCâu nói đó gắn liền với ai?', options: ['J. Robert Oppenheimer', 'Albert Einstein', 'Enrico Fermi', 'Richard Feynman'], correctIndex: 0 },
  { prompt: '"Power tends to corrupt, and absolute power corrupts absolutely"\n(Quyền lực có xu hướng tha hóa con người, và quyền lực tuyệt đối thì tha hóa tuyệt đối)\nCâu nói đó là của ai?', options: ['Lord Acton', 'Niccolò Machiavelli', 'Montesquieu', 'Thomas Hobbes'], correctIndex: 0 },
  { prompt: '"I think, therefore I am"\n(Tôi tư duy, nên tôi tồn tại)\nCâu nói đó là của ai?', options: ['René Descartes', 'Immanuel Kant', 'Aristotle', 'Socrates'], correctIndex: 0 },
  { prompt: '"Stay hungry, stay foolish"\nCâu nói đó gắn liền với ai?', options: ['Steve Jobs', 'Bill Gates', 'Elon Musk', 'Jeff Bezos'], correctIndex: 0 },
  { prompt: '"Knowledge is power"\n(Tri thức là sức mạnh)\nCâu nói đó là của ai?', options: ['Francis Bacon', 'Isaac Newton', 'John Locke', 'Voltaire'], correctIndex: 0 },
  { prompt: '"Ask not what your country can do for you; ask what you can do for your country"\n(Đừng hỏi Tổ quốc đã làm gì cho ta, mà hãy hỏi ta đã làm gì cho Tổ quốc hôm nay)\nCâu nói đó là của ai?', options: ['John F. Kennedy', 'Abraham Lincoln', 'Winston Churchill', 'Franklin D. Roosevelt'], correctIndex: 0 },
];

const KNOWLEDGE_BANK: Array<{ prompt: string; options: [string, string, string, string]; correctIndex: number; group?: string }> = [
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
  { prompt: 'Quốc gia nào có diện tích lớn nhất thế giới?', options: ['Canada', 'Trung Quốc', 'Hoa Kỳ', 'Nga'], correctIndex: 3 },
  { prompt: 'Cơ quan nào trong cơ thể người đảm nhiệm việc bơm máu đi khắp cơ thể?', options: ['Phổi', 'Gan', 'Tim', 'Thận'], correctIndex: 2 },
  { prompt: 'Đơn vị đo cường độ dòng điện trong hệ SI là gì?', options: ['Volt', 'Ohm', 'Ampere', 'Watt'], correctIndex: 2 },
  { prompt: 'Kim cương được cấu tạo hoàn toàn từ nguyên tố nào?', options: ['Silic', 'Carbon', 'Nitơ', 'Sắt'], correctIndex: 1 },
  { prompt: 'Ngôn ngữ lập trình nào được tạo ra cùng với trình duyệt web năm 1995?', options: ['Python', 'JavaScript', 'Rust', 'Swift'], correctIndex: 1 },
  // Kiến thức bổ sung
  { prompt: 'Thế vận hội Olympic hiện đại đầu tiên tổ chức ở đâu và vào năm nào?', options: ['Athens (Hy Lạp), 1896', 'Paris (Pháp), 1900', 'London (Anh), 1908', 'Rome (Ý), 1892'], correctIndex: 0 },
  { prompt: 'Một bàn cờ vua có bao nhiêu ô?', options: ['48 ô', '64 ô', '81 ô', '100 ô'], correctIndex: 1 },
  { prompt: 'Chiến tranh thế giới thứ hai kết thúc vào năm nào?', options: ['1942', '1944', '1945', '1947'], correctIndex: 2 },
  { prompt: 'Kim loại nào dẫn điện tốt nhất?', options: ['Đồng', 'Vàng', 'Bạc', 'Nhôm'], correctIndex: 2 },
  { prompt: 'Quốc gia nào đông dân nhất thế giới hiện nay?', options: ['Trung Quốc', 'Ấn Độ', 'Hoa Kỳ', 'Indonesia'], correctIndex: 1 },
  { prompt: 'Quốc gia nào nhỏ nhất thế giới?', options: ['Monaco', 'San Marino', 'Vatican', 'Liechtenstein'], correctIndex: 2 },
  // Kiến thức Việt Nam & Trung Quốc
  { prompt: 'Di sản thiên nhiên thế giới Vịnh Hạ Long thuộc tỉnh nào?', options: ['Quảng Ninh', 'Hải Phòng', 'Thanh Hóa', 'Khánh Hòa'], correctIndex: 0 },
  { prompt: 'Bốn phát minh lớn của Trung Quốc cổ đại gồm làm giấy, la bàn, thuốc súng và phát minh nào?', options: ['Kỹ thuật in', 'Đồng hồ cơ', 'Kính thiên văn', 'Máy hơi nước'], correctIndex: 0 },
  { prompt: 'Hang động tự nhiên lớn nhất thế giới (Sơn Đoòng) nằm ở tỉnh nào của Việt Nam?', options: ['Quảng Bình', 'Ninh Bình', 'Thanh Hóa', 'Nghệ An'], correctIndex: 0 },
  { prompt: 'Đảo nào có diện tích lớn nhất Việt Nam?', options: ['Phú Quốc', 'Cát Bà', 'Lý Sơn', 'Côn Đảo'], correctIndex: 0 },
  { prompt: 'Thành phố nào là trung tâm tài chính lớn nhất và đông dân nhất Trung Quốc?', options: ['Thượng Hải', 'Bắc Kinh', 'Quảng Châu', 'Thâm Quyến'], correctIndex: 0 },
  { prompt: 'Đập thủy điện lớn nhất thế giới ở Trung Quốc tên là gì?', options: ['Đập Tam Hiệp', 'Đập Bạch Hạc Than', 'Đập Cát Châu Bá', 'Đập Nhị Than'], correctIndex: 0 },
  { prompt: 'Tết cổ truyền của Trung Quốc gọi là gì?', options: ['Xuân Tiết', 'Trung Thu', 'Đoan Ngọ', 'Thanh Minh'], correctIndex: 0 },
  { prompt: 'Tác phẩm nào sau đây thuộc Tứ đại danh tác của văn học cổ điển Trung Hoa?', options: ['Tam Quốc Diễn Nghĩa', 'Phong Thần Diễn Nghĩa', 'Liêu Trai Chí Dị', 'Kim Bình Mai'], correctIndex: 0, group: 'four_classics' },
  { prompt: 'Tác phẩm nào sau đây thuộc Tứ đại danh tác của văn học cổ điển Trung Hoa?', options: ['Thủy Hử', 'Đông Chu Liệt Quốc', 'Nho Lâm Ngoại Sử', 'Bình Sơn Lãnh Yến'], correctIndex: 0, group: 'four_classics' },
  { prompt: 'Tác phẩm nào sau đây thuộc Tứ đại danh tác của văn học cổ điển Trung Hoa?', options: ['Tây Du Ký', 'Sở Lưu Hương', 'Bạch Xà Truyện', 'Kính Hoa Duyên'], correctIndex: 0, group: 'four_classics' },
  { prompt: 'Tác phẩm nào sau đây thuộc Tứ đại danh tác của văn học cổ điển Trung Hoa?', options: ['Hồng Lâu Mộng', 'Mẫu Đơn Đình', 'Tây Sương Ký', 'Trường Sinh Điện'], correctIndex: 0, group: 'four_classics' },
  { prompt: 'Đường bờ biển Việt Nam dài khoảng bao nhiêu?', options: ['3.260 km', '1.650 km', '2.150 km', '4.510 km'], correctIndex: 0 },
  { prompt: 'Trận Bạch Đằng năm 1288 do ai chỉ huy chống quân Nguyên Mông?', options: ['Trần Hưng Đạo', 'Ngô Quyền', 'Lê Hoàn', 'Lý Thường Kiệt'], correctIndex: 0 },
  { prompt: 'Trung Quốc giáp bao nhiêu nước trên đất liền?', options: ['14 nước', '10 nước', '12 nước', '16 nước'], correctIndex: 0 },
  { prompt: 'Cách mạng Tân Hợi năm 1911 do ai lãnh đạo?', options: ['Tôn Trung Sơn', 'Khang Hữu Vi', 'Lương Khải Siêu', 'Viên Thế Khải'], correctIndex: 0 },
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

  const shuffledKnowledgeRaw = shuffleSeeded(KNOWLEDGE_BANK, rng);
  const usedGroups = new Set<string>();
  const shuffledKnowledge: QuizQuestion[] = [];
  for (let idx = 0; idx < shuffledKnowledgeRaw.length; idx++) {
    const item = shuffledKnowledgeRaw[idx];
    // Prevent asking two questions with the same prompt group (e.g. Tứ đại danh tác) in one match
    if (item.group && usedGroups.has(item.group)) continue;
    if (item.group) usedGroups.add(item.group);
    const { options, correctIndex } = shuffleOptions(item.options, item.correctIndex, rng);
    shuffledKnowledge.push({
      id: `know-${idx}`,
      category: 'knowledge',
      prompt: item.prompt,
      options,
      correctIndex,
    });
  }

  const shuffledQuotes: QuizQuestion[] = shuffleSeeded(QUOTE_BANK, rng).map((item, idx) => {
    const { options, correctIndex } = shuffleOptions(item.options, item.correctIndex, rng);
    return {
      id: `quote-${idx}`,
      category: 'quote',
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
    const combined = shuffleSeeded([...shuffledKnowledge, ...shuffledQuotes], rng);
    return Array.from({ length: count }, (_, i) => combined[i % combined.length]);
  }

  // Mixed: proportional per-question probability (~13-17% each across all banks),
  // guaranteed diversity (flag + capital + quote every match), and low math frequency (0-1 per 10Q)
  const deck: QuizQuestion[] = [];
  const flagCount = Math.min(shuffledFlags.length, count >= 4 ? 1 : 0);
  const capCount = Math.min(shuffledCapitals.length, count >= 4 ? 1 : 0);
  const quoteCount = Math.min(shuffledQuotes.length, count >= 8 ? (rng() < 0.5 ? 2 : 1) : 1);
  const mathCount = count >= 6 ? (rng() < 0.4 ? 1 : 0) : 0;
  const knowCount = Math.max(0, count - flagCount - capCount - quoteCount - mathCount);

  for (let i = 0; i < flagCount; i++) deck.push(shuffledFlags[i]);
  for (let i = 0; i < capCount; i++) deck.push(shuffledCapitals[i]);
  for (let i = 0; i < quoteCount; i++) deck.push(shuffledQuotes[i]);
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
