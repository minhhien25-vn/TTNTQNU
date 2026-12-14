export type GameId = 'caro' | 'typing' | 'minesweeper' | 'snake' | 'quiz' | 'connect4';

export type AIDifficulty = 'easy' | 'medium' | 'hard';

export type MatchFormat = 1 | 3 | 5; // BO1, BO3, BO5

export type PlayerShape = 'circle' | 'diamond' | 'triangle' | 'square' | 'cross' | 'ring' | 'hex' | 'star';

export interface PlayerPaletteEntry {
  index: number;
  name: string;
  cssVar: string;
  lightHex: string;
  darkHex: string;
  shape: PlayerShape;
  symbol: string;
}

export const PLAYER_PALETTE: PlayerPaletteEntry[] = [
  { index: 0, name: 'Xanh mực', cssVar: 'var(--p0)', lightHex: '#1D4ED8', darkHex: '#60A5FA', shape: 'circle', symbol: '●' },
  { index: 1, name: 'Đỏ son', cssVar: 'var(--p1)', lightHex: '#DC2626', darkHex: '#F87171', shape: 'diamond', symbol: '◆' },
  { index: 2, name: 'Lục bảo', cssVar: 'var(--p2)', lightHex: '#047857', darkHex: '#34D399', shape: 'triangle', symbol: '▲' },
  { index: 3, name: 'Cam đất', cssVar: 'var(--p3)', lightHex: '#C2410C', darkHex: '#FB923C', shape: 'square', symbol: '■' },
  { index: 4, name: 'Tím mực', cssVar: 'var(--p4)', lightHex: '#6D28D9', darkHex: '#C084FC', shape: 'cross', symbol: '✚' },
  { index: 5, name: 'Vàng mù tạt', cssVar: 'var(--p5)', lightHex: '#A16207', darkHex: '#FACC15', shape: 'ring', symbol: '◎' },
  { index: 6, name: 'Xanh lam ngọc', cssVar: 'var(--p6)', lightHex: '#0F766E', darkHex: '#2DD4BF', shape: 'hex', symbol: '⬢' },
  { index: 7, name: 'Hồng mận', cssVar: 'var(--p7)', lightHex: '#BE185D', darkHex: '#F472B6', shape: 'star', symbol: '★' },
];

export const QUICK_REACTIONS = [
  { id: 'gg', label: 'GG' },
  { id: 'nice', label: 'Hay lắm' },
  { id: 'again', label: 'Ván nữa!' },
  { id: 'close', label: 'Căng thật' },
  { id: 'lucky', label: 'May thôi' },
  { id: 'wait', label: 'Chờ chút' },
] as const;

export interface UserProfile {
  id: string;
  username?: string;
  nickname: string;
  avatarId: number; // 0..7 geometric SVG avatars
}

export interface GameCatalogItem {
  id: GameId;
  title: string;
  shortTitle: string;
  description: string;
  playersLabel: string;
  durationLabel: string;
  minPlayers: number;
  maxPlayers: number;
  is1v1: boolean;
}

export const GAME_CATALOG: GameCatalogItem[] = [
  {
    id: 'caro',
    title: 'Cờ Caro',
    shortTitle: 'Caro',
    description: 'Chiến thuật xếp hàng 3×3 đến 10×10 với đồng hồ lượt đi.',
    playersLabel: '1v1',
    durationLabel: '~1–3 phút',
    minPlayers: 2,
    maxPlayers: 2,
    is1v1: true,
  },
  {
    id: 'connect4',
    title: 'Connect 4',
    shortTitle: 'Connect 4',
    description: 'Thả xu trọng lực, giăng bẫy xếp 4 quân liên tiếp.',
    playersLabel: '1v1',
    durationLabel: '~1–2 phút',
    minPlayers: 2,
    maxPlayers: 2,
    is1v1: true,
  },
  {
    id: 'typing',
    title: 'Typing Race',
    shortTitle: 'Typing',
    description: 'Đua tốc độ gõ phím đồng bộ Tiếng Anh theo thời gian thực.',
    playersLabel: '2–6 người',
    durationLabel: '~1–2 phút',
    minPlayers: 2,
    maxPlayers: 6,
    is1v1: false,
  },
  {
    id: 'minesweeper',
    title: 'Dò Mìn Tốc Độ',
    shortTitle: 'Dò Mìn',
    description: 'Cùng một bản đồ seed — ai mở hết ô an toàn trước thắng.',
    playersLabel: '2–4 người',
    durationLabel: '~2–4 phút',
    minPlayers: 2,
    maxPlayers: 4,
    is1v1: false,
  },
  {
    id: 'snake',
    title: 'Snake Battle',
    shortTitle: 'Snake',
    description: 'Đấu trường Tron & rắn săn mồi cắt đầu sinh tồn.',
    playersLabel: '2–8 người',
    durationLabel: '~1–3 phút',
    minPlayers: 2,
    maxPlayers: 8,
    is1v1: false,
  },
  {
    id: 'quiz',
    title: 'Đấu Trí Tốc Độ',
    shortTitle: 'Đấu Trí',
    description: 'Trả lời nhanh kiến thức, toán nhẩm, quốc kỳ & thủ đô — đúng càng nhanh điểm càng cao.',
    playersLabel: '2–6 người',
    durationLabel: '~2–3 phút',
    minPlayers: 2,
    maxPlayers: 6,
    is1v1: false,
  },
];

export interface RoomConfig {
  maxPlayers: number;
  bestOf: MatchFormat;
  turnTimeSec: number;
  // Caro
  caroSize: number; // 3..10
  caroWinLength: number; // 3..5
  caroBlockTwoEnds: boolean;
  // Connect 4
  c4Cols: number; // 7 or 8
  c4Rows: number; // 6 or 7
  // Typing
  typingLang: 'en';
  // Minesweeper
  msSize: 'small' | 'medium' | 'large';
  msPenalty: 'freeze' | 'eliminate';
  // Snake
  snakeMode: 'tron' | 'arena';
  snakeTargetScore: number;
  // Quiz
  quizCategory: 'mixed' | 'math' | 'knowledge';
  quizTimePerQ: number;
}

export function getDefaultConfig(gameId: GameId): RoomConfig {
  const catalog = GAME_CATALOG.find((g) => g.id === gameId);
  return {
    maxPlayers: catalog?.is1v1 ? 2 : gameId === 'minesweeper' ? 4 : gameId === 'snake' ? 6 : 4,
    bestOf: 1,
    turnTimeSec: 20,
    caroSize: 5,
    caroWinLength: 5,
    caroBlockTwoEnds: false,
    c4Cols: 8,
    c4Rows: 7,
    typingLang: 'en',
    msSize: 'medium',
    msPenalty: 'freeze',
    snakeMode: 'tron',
    snakeTargetScore: 10,
    quizCategory: 'mixed',
    quizTimePerQ: 10,
  };
}

export interface RoomPlayer {
  id: string;
  nickname: string;
  avatarId: number;
  slotIndex: number;
  isBot: boolean;
  botDifficulty?: AIDifficulty;
  ready: boolean;
  connected: boolean;
  disconnectedAt?: number | null;
  seriesWins: number;
  rematchVoted: boolean;
}

export interface ReactionEvent {
  id: string;
  playerId: string;
  nickname: string;
  slotIndex: number;
  label: string;
  ts: number;
}

export interface MatchResultSummary {
  winnerId: string | null; // null if draw
  winnerName: string | null;
  reason: string;
  isSeriesOver: boolean;
  seriesWinnerId: string | null;
  rankings: Array<{
    playerId: string;
    nickname: string;
    slotIndex: number;
    metricLabel: string;
    seriesWins: number;
    isWinner: boolean;
  }>;
}

export interface RoomSnapshot {
  code: string;
  gameId: GameId;
  hostId: string;
  status: 'lobby' | 'playing' | 'round_end' | 'match_end';
  roundNumber: number;
  config: RoomConfig;
  players: RoomPlayer[];
  gameState: unknown;
  result: MatchResultSummary | null;
  serverTime: number;
}

export interface MatchmakingStatus {
  searching: boolean;
  gameId: GameId | null;
  foundCount: number;
  neededCount: number;
  elapsedSec: number;
}
