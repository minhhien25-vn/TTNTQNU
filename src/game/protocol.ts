import type { CaroState } from './caro.ts';
import type { Connect4State } from './connect4.ts';
import type { MinesweeperGameState } from './minesweeper.ts';
import type { QuizBattleState } from './quiz.ts';
import type { SnakeBattleState, SnakeDir } from './snake.ts';
import type { TypingRaceState } from './typing.ts';
import type {
  AIDifficulty,
  GameId,
  MatchmakingStatus,
  ReactionEvent,
  RoomConfig,
  RoomSnapshot,
} from './types.ts';

export interface GameStateMap {
  caro: CaroState;
  connect4: Connect4State;
  typing: TypingRaceState;
  minesweeper: MinesweeperGameState;
  snake: SnakeBattleState;
  quiz: QuizBattleState;
}

export type AnyGameState = GameStateMap[GameId];

export type TypedRoomSnapshot<G extends GameId = GameId> = Omit<RoomSnapshot, 'gameId' | 'gameState'> & {
  gameId: G;
  gameState: GameStateMap[G] | null;
};

export interface OnlineStats {
  total: number;
  byGame: Record<GameId, number>;
}

export interface DirectoryUser {
  id: string;
  nickname: string;
  avatarId: number;
  online: boolean;
  inRoom: boolean;
  inMatch: boolean;
}

export interface RoomInviteEvent {
  id: string;
  roomCode: string;
  gameId: GameId;
  gameTitle: string;
  fromUserId: string;
  fromNickname: string;
  fromAvatarId: number;
  ts: number;
}

export type GameActionPayload =
  | { index: number } // caro
  | { col: number } // connect4
  | { stageIndex?: number; seq?: number; progressIndex?: number; typed: string; totalKeystrokes: number; errorCount: number } // typing
  | { type: 'reveal' | 'flag' | 'chord'; index: number } // minesweeper
  | { optionIndex: number } // quiz
  | { dir: SnakeDir } // snake
  | Record<string, unknown>;

export type ClientMessage =
  | { type: 'ping'; payload?: { clientTs?: number } }
  | { type: 'hello'; payload: { token: string } }
  | { type: 'matchmaking_join'; payload: { gameId: GameId; configOverrides?: Partial<RoomConfig> } }
  | { type: 'matchmaking_cancel'; payload?: Record<string, never> }
  | { type: 'room_create'; payload: { gameId: GameId; configOverrides?: Partial<RoomConfig> } }
  | { type: 'room_join'; payload: { code: string } }
  | { type: 'room_leave'; payload?: Record<string, never> }
  | { type: 'room_update_config'; payload: { config: Partial<RoomConfig> } }
  | { type: 'room_add_bot'; payload: { difficulty?: AIDifficulty } }
  | { type: 'room_kick'; payload: { playerId: string } }
  | { type: 'room_toggle_ready'; payload?: Record<string, never> }
  | { type: 'room_start'; payload?: Record<string, never> }
  | { type: 'room_rematch_vote'; payload?: Record<string, never> }
  | { type: 'room_back_lobby'; payload?: Record<string, never> }
  | { type: 'room_reaction'; payload: { label: string } }
  | { type: 'room_invite'; payload: { targetUserId: string } }
  | { type: 'game_action'; payload: GameActionPayload };

export type ServerMessage =
  | { type: 'pong'; payload: { clientTs: number } }
  | { type: 'online_stats'; payload: OnlineStats }
  | { type: 'users_directory'; payload: { users: DirectoryUser[]; totalRegistered?: number } }
  | { type: 'room_invite_received'; payload: RoomInviteEvent }
  | { type: 'room_state'; payload: RoomSnapshot }
  | { type: 'matchmaking_status'; payload: MatchmakingStatus }
  | { type: 'matchmaking_matched'; payload: { roomCode: string } }
  | { type: 'room_reaction'; payload: ReactionEvent }
  | { type: 'error'; payload: { message: string } }
  | { type: 'auth_error'; payload: { message: string } }
  | { type: 'kicked'; payload: { message: string } };
