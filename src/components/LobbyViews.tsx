import React, { useEffect, useState } from 'react';
import {
  GAME_CATALOG,
  PLAYER_PALETTE,
  getDefaultConfig,
  type AIDifficulty,
  type GameCatalogItem,
  type GameId,
  type MatchmakingStatus,
  type RoomConfig,
  type RoomSnapshot,
  type UserProfile,
} from '../game/types';
import type { OnlineStats } from '../hooks/useSocketClient';
import type { SoloLaunchOptions } from '../hooks/useSoloEngine';
import { GameIcon, GeometricAvatar, PlayerShapeMarker } from './SvgIcons';
import { Button, ConfettiCanvas, Modal, PaperCard, QuickReactionBar } from './UIPrimitives';
import {
  ArrowRight,
  Bot,
  Check,
  Copy,
  Link2,
  Play,
  RotateCcw,
  Swords,
  Trophy,
  UserMinus,
  Users,
  Zap,
} from 'lucide-react';
import { soundEngine } from '../utils/sound';

export const HomeArenaView: React.FC<{
  onlineStats: OnlineStats;
  onSelectGame: (game: GameCatalogItem) => void;
  onJoinCode: (code: string) => void;
}> = ({ onlineStats, onSelectGame, onJoinCode }) => {
  const [joinInput, setJoinInput] = useState('');

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinInput.trim();
    if (cleaned.length >= 4) {
      onJoinCode(cleaned);
    }
  };

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 animate-screen-in">
      <section
        className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 mb-8 border-b"
        style={{ borderColor: 'var(--border)' }}
      >
        <div className="max-w-2xl">
          <h1
            className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight"
            style={{ color: 'var(--text)' }}
          >
            Đấu trường đối kháng trực tuyến trên nền giấy tối giản.
          </h1>
          <p className="mt-3 text-sm sm:text-base leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            Ghép trận thời gian thực, mở phòng riêng mời bạn bè qua mã 6 ký tự hoặc rèn luyện tức thì cùng máy AI 3 cấp độ.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" style={{ color: 'var(--text-muted)' }}>
            <span className="font-mono-num font-medium" style={{ color: 'var(--text)' }}>
              {onlineStats.total} người đang trực tuyến
            </span>
          </div>
        </div>

        <form onSubmit={handleJoinSubmit} className="flex items-center gap-2 shrink-0 w-full lg:w-auto">
          <label htmlFor="home-room-code" className="sr-only">
            Nhập mã phòng 6 ký tự
          </label>
          <input
            id="home-room-code"
            type="text"
            value={joinInput}
            onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
            placeholder="Mã phòng (A4K-92B)"
            maxLength={9}
            className="flex-1 lg:w-60 px-3.5 py-2.5 text-sm font-mono-num uppercase placeholder:normal-case placeholder:font-sans border"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text)',
              borderRadius: 'var(--radius-sm)',
            }}
          />
          <Button type="submit" variant="primary" disabled={joinInput.trim().length < 4}>
            Vào phòng
          </Button>
        </form>
      </section>

      <section aria-label="Danh sách 6 tựa game đối kháng">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {GAME_CATALOG.map((game) => {
            const liveCount = onlineStats.byGame[game.id] ?? 0;
            return (
              <button
                key={game.id}
                type="button"
                onClick={() => {
                  soundEngine.playSoftClick();
                  onSelectGame(game);
                }}
                aria-label={`Chọn game ${game.title}`}
                className="group text-left p-6 border cursor-pointer transition-all duration-150 hover:-translate-y-0.5 flex flex-col justify-between min-h-[196px]"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: 'var(--border)',
                  borderRadius: 'var(--radius)',
                  boxShadow: 'var(--shadow)',
                }}
              >
                <div>
                  <div className="flex items-start justify-between gap-4 mb-4">
                    <div
                      className="w-11 h-11 flex items-center justify-center border"
                      style={{
                        backgroundColor: 'var(--surface-elevated)',
                        borderColor: 'var(--border)',
                        borderRadius: 'var(--radius-sm)',
                        color: 'var(--text)',
                      }}
                    >
                      <GameIcon gameId={game.id} size={24} />
                    </div>
                    <ArrowRight
                      size={16}
                      className="transition-transform duration-150 group-hover:translate-x-1 mt-1"
                      style={{ color: 'var(--text-muted)' }}
                    />
                  </div>

                  <h2 className="text-lg font-bold tracking-tight" style={{ color: 'var(--text)' }}>
                    {game.title}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    {game.description}
                  </p>
                </div>

                <div
                  className="mt-5 pt-3.5 border-t flex items-center flex-wrap gap-x-2 gap-y-1 text-xs"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                >
                  <span className="font-medium" style={{ color: 'var(--text)' }}>
                    {game.playersLabel}
                  </span>
                  {liveCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num" style={{ color: 'var(--accent)' }}>
                        {liveCount} đang đấu
                      </span>
                    </>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </main>
  );
};

export const ModeSelectorModal: React.FC<{
  game: GameCatalogItem | null;
  onClose: () => void;
  onQuickMatch: (gameId: GameId, overrides?: Partial<RoomConfig>) => void;
  onCreateRoom: (gameId: GameId, overrides?: Partial<RoomConfig>) => void;
  onJoinRoom: (code: string) => void;
  onStartSolo: (opts: SoloLaunchOptions) => void;
}> = ({ game, onClose, onQuickMatch, onCreateRoom, onJoinRoom, onStartSolo }) => {
  const [tab, setTab] = useState<'online' | 'solo'>('online');
  const [joinCode, setJoinCode] = useState('');
  const [difficulty, setDifficulty] = useState<AIDifficulty>('medium');
  const [botCount, setBotCount] = useState(1);
  const [config, setConfig] = useState<RoomConfig>(getDefaultConfig(game?.id ?? 'caro'));

  useEffect(() => {
    if (game) {
      setConfig(getDefaultConfig(game.id));
      setBotCount(1);
      setTab('online');
      setJoinCode('');
    }
  }, [game]);

  if (!game) return null;

  const maxBots = Math.min(5, game.maxPlayers - 1);

  return (
    <Modal open={!!game} title={game.title} onClose={onClose} maxWidthClass="max-w-lg">
      <div className="space-y-5">
        <div
          className="grid grid-cols-2 gap-1 p-1 border"
          style={{
            backgroundColor: 'var(--surface-elevated)',
            borderColor: 'var(--border)',
            borderRadius: 'var(--radius-sm)',
          }}
        >
          <button
            type="button"
            onClick={() => setTab('online')}
            className="py-2 text-xs font-semibold cursor-pointer transition-colors"
            style={{
              backgroundColor: tab === 'online' ? 'var(--surface)' : 'transparent',
              color: tab === 'online' ? 'var(--text)' : 'var(--text-muted)',
              borderRadius: '4px',
            }}
          >
            Đấu Trực Tuyến (Online)
          </button>
          <button
            type="button"
            onClick={() => setTab('solo')}
            className="py-2 text-xs font-semibold cursor-pointer transition-colors"
            style={{
              backgroundColor: tab === 'solo' ? 'var(--surface)' : 'transparent',
              color: tab === 'solo' ? 'var(--text)' : 'var(--text-muted)',
              borderRadius: '4px',
            }}
          >
            Chơi với máy AI (Solo)
          </button>
        </div>

        {(game.id === 'caro' || game.id === 'snake') && (
          <div className="text-xs">
            {game.id === 'caro' && (
              <label className="block">
                <span className="block font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>
                  Kích thước bàn
                </span>
                <select
                  value={config.caroSize}
                  onChange={(e) => setConfig({ ...config, caroSize: Number(e.target.value) })}
                  className="w-full px-3 py-2.5 border text-sm"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text)',
                    borderRadius: 'var(--radius-sm)',
                  }}
                >
                  {[3, 4, 5, 6, 7, 8, 9, 10].map((s) => (
                    <option key={s} value={s}>
                      {s}×{s} ({s <= 3 ? '3 ô' : s === 4 ? '4 ô' : '5 ô'})
                    </option>
                  ))}
                </select>
              </label>
            )}

            {game.id === 'snake' && (
              <label className="block">
                <span className="block font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>
                  Chế độ luật chơi
                </span>
                <select
                  value={config.snakeMode}
                  onChange={(e) =>
                    setConfig({ ...config, snakeMode: e.target.value as 'tron' | 'arena' })
                  }
                  className="w-full px-3 py-2.5 border text-sm"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text)',
                    borderRadius: 'var(--radius-sm)',
                  }}
                >
                  <option value="tron">Tron Classic (Đuôi vô tận)</option>
                  <option value="arena">Snake Arena (Ăn mồi dài ra)</option>
                </select>
              </label>
            )}
          </div>
        )}

        {tab === 'online' ? (
          <div className="space-y-3 pt-1">
            <Button
              variant="primary"
              size="lg"
              className="w-full justify-between"
              onClick={() => onQuickMatch(game.id, config)}
            >
              <span className="flex items-center gap-2">
                <Zap size={16} />
                Ghép trận nhanh (Quick Match)
              </span>
              <ArrowRight size={16} />
            </Button>

            <Button
              variant="secondary"
              size="lg"
              className="w-full justify-between"
              onClick={() => onCreateRoom(game.id, config)}
            >
              <span className="flex items-center gap-2">
                <Users size={16} />
                Tạo phòng riêng (Mời qua mã & link)
              </span>
              <ArrowRight size={16} />
            </Button>

            <div className="pt-3 border-t flex items-center gap-2" style={{ borderColor: 'var(--border)' }}>
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="Mã phòng (A4K-92B)"
                maxLength={9}
                className="flex-1 px-3 py-2 text-sm font-mono-num uppercase placeholder:normal-case placeholder:font-sans border"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text)',
                  borderRadius: 'var(--radius-sm)',
                }}
              />
              <Button
                variant="secondary"
                disabled={joinCode.trim().length < 4}
                onClick={() => onJoinRoom(joinCode)}
              >
                Vào phòng
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 pt-1">
            <div>
              <span className="block text-xs font-medium mb-2" style={{ color: 'var(--text-muted)' }}>
                Cấp độ AI
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'easy', label: 'Dễ', desc: 'Thoải mái' },
                    { id: 'medium', label: 'Trung bình', desc: 'Cân bằng' },
                    { id: 'hard', label: 'Khó', desc: 'Tối ưu thuật toán' },
                  ] as const
                ).map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => setDifficulty(lvl.id)}
                    className="p-2.5 border text-left cursor-pointer transition-colors"
                    style={{
                      backgroundColor: difficulty === lvl.id ? 'var(--accent-soft)' : 'var(--bg)',
                      borderColor: difficulty === lvl.id ? 'var(--accent)' : 'var(--border)',
                      borderRadius: 'var(--radius-sm)',
                    }}
                  >
                    <div className="text-xs font-semibold" style={{ color: 'var(--text)' }}>
                      {lvl.label}
                    </div>
                    <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {lvl.desc}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {!game.is1v1 && (
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span style={{ color: 'var(--text-muted)' }}>Số lượng Bot AI đối đầu</span>
                  <span className="font-mono-num font-semibold" style={{ color: 'var(--text)' }}>
                    {botCount} Bot
                  </span>
                </div>
                <div className="flex gap-1.5">
                  {Array.from({ length: maxBots }, (_, i) => i + 1).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setBotCount(n)}
                      className="flex-1 py-1.5 text-xs font-mono-num font-semibold border cursor-pointer"
                      style={{
                        backgroundColor: botCount === n ? 'var(--accent-ink)' : 'var(--bg)',
                        color: botCount === n ? 'var(--accent-ink-text)' : 'var(--text)',
                        borderColor: botCount === n ? 'var(--accent-ink)' : 'var(--border)',
                        borderRadius: 'var(--radius-sm)',
                      }}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <Button
              variant="primary"
              size="lg"
              className="w-full"
              data-start="true"
              onClick={() =>
                onStartSolo({
                  gameId: game.id,
                  difficulty,
                  botCount: game.is1v1 ? 1 : botCount,
                  configOverrides: config,
                })
              }
            >
              <Play size={16} />
              Bắt đầu đấu với AI ngay
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
};

export const MatchmakingModal: React.FC<{
  status: MatchmakingStatus;
  onCancel: () => void;
  onFallbackToAI: (gameId: GameId) => void;
}> = ({ status, onCancel, onFallbackToAI }) => {
  if (!status.searching || !status.gameId) return null;
  const game = GAME_CATALOG.find((g) => g.id === status.gameId);
  const showAiPrompt = status.elapsedSec >= 15;

  return (
    <Modal open={true} title={`Đang ghép trận · ${game?.title ?? ''}`} onClose={onCancel}>
      <div className="space-y-5 text-center py-2">
        <div className="font-mono-num text-3xl font-bold tracking-tight" style={{ color: 'var(--text)' }}>
          {String(Math.floor(status.elapsedSec / 60)).padStart(2, '0')}:
          {String(status.elapsedSec % 60).padStart(2, '0')}
        </div>
        <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
          Đã tìm thấy{' '}
          <strong className="font-mono-num" style={{ color: 'var(--text)' }}>
            {status.foundCount}/{status.neededCount}
          </strong>{' '}
          người chơi cùng cấu hình...
        </p>

        {showAiPrompt && (
          <div
            className="p-4 border text-left space-y-3"
            style={{
              backgroundColor: 'var(--surface-elevated)',
              borderColor: 'var(--border-strong)',
              borderRadius: 'var(--radius-sm)',
            }}
          >
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text)' }}>
              Đã chờ quá 15 giây nhưng chưa đủ người chơi trực tuyến. Bạn có muốn chuyển sang đấu ngay với AI Trung bình không?
            </p>
            <Button
              variant="primary"
              size="sm"
              className="w-full"
              onClick={() => onFallbackToAI(status.gameId!)}
            >
              <Bot size={15} />
              Chuyển sang đấu với AI ngay
            </Button>
          </div>
        )}

        <Button variant="secondary" onClick={onCancel} className="w-full">
          Hủy ghép trận
        </Button>
      </div>
    </Modal>
  );
};

export const RoomLobbyView: React.FC<{
  room: RoomSnapshot;
  me: UserProfile;
  onUpdateConfig: (patch: Partial<RoomConfig>) => void;
  onAddBot: (diff: AIDifficulty) => void;
  onKick: (playerId: string) => void;
  onToggleReady: () => void;
  onStart: () => void;
  onLeave: () => void;
}> = ({ room, me, onUpdateConfig, onAddBot, onKick, onToggleReady, onStart, onLeave }) => {
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [botDiff, setBotDiff] = useState<AIDifficulty>('medium');
  const game = GAME_CATALOG.find((g) => g.id === room.gameId)!;
  const isHost = room.hostId === me.id;
  const myPlayer = room.players.find((p) => p.id === me.id);
  const allReady = room.players.every((p) => p.isBot || p.id === room.hostId || p.ready);
  const canStart = isHost && room.players.length >= 2 && allReady;
  const hasEmptySlot = room.players.length < room.config.maxPlayers;

  const copyText = (text: string, kind: 'code' | 'link') => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedType(kind);
    setTimeout(() => setCopiedType(null), 1800);
  };

  const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${room.code}`;

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-10 animate-screen-in">
      <div
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 mb-6 border-b"
        style={{ borderColor: 'var(--border)' }}
      >
        <div className="flex items-center gap-3.5">
          <div
            className="w-11 h-11 flex items-center justify-center border"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--border)',
              borderRadius: 'var(--radius-sm)',
            }}
          >
            <GameIcon gameId={room.gameId} size={24} />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text)' }}>
              Phòng chờ · {game.title}
            </h1>
            <div className="flex items-center gap-2 text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              <span>Mã phòng:</span>
              <span className="font-mono-num font-bold text-sm" style={{ color: 'var(--text)' }}>
                {room.code}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {room.players.length}/{room.config.maxPlayers} người chơi
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => copyText(room.code, 'code')}>
            {copiedType === 'code' ? <Check size={14} /> : <Copy size={14} />}
            {copiedType === 'code' ? 'Đã chép mã' : 'Chép mã'}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => copyText(inviteUrl, 'link')}>
            {copiedType === 'link' ? <Check size={14} /> : <Link2 size={14} />}
            {copiedType === 'link' ? 'Đã chép link' : 'Copy Link mời'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <PaperCard className="lg:col-span-7 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold" style={{ color: 'var(--text)' }}>
              Danh sách người chơi
            </h2>
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Tối thiểu 2 người để bắt đầu ngay
            </span>
          </div>

          <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
            {room.players.map((p) => {
              const isRoomHost = p.id === room.hostId;
              return (
                <div
                  key={p.id}
                  className="py-3 flex items-center justify-between gap-3"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <GeometricAvatar
                      avatarId={p.avatarId}
                      size={38}
                      accentColor={PLAYER_PALETTE[p.slotIndex % PLAYER_PALETTE.length].cssVar}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <PlayerShapeMarker slotIndex={p.slotIndex} size={11} />
                        <span className="text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>
                          {p.nickname}
                        </span>
                        {p.id === me.id && (
                          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            (Bạn)
                          </span>
                        )}
                      </div>
                      <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        {isRoomHost ? 'Chủ phòng' : p.isBot ? 'Máy AI' : 'Người chơi'}
                        <span aria-hidden="true"> · </span>
                        <span style={{ color: p.ready || isRoomHost ? 'var(--success)' : 'var(--warning)' }}>
                          {p.ready || isRoomHost ? 'Đã sẵn sàng' : 'Chưa sẵn sàng'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {isHost && p.id !== me.id && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => onKick(p.id)}
                      aria-label={`Xóa ${p.nickname} khỏi phòng`}
                    >
                      <UserMinus size={14} />
                      <span>Đuổi</span>
                    </Button>
                  )}
                </div>
              );
            })}

            {Array.from({ length: Math.max(0, room.config.maxPlayers - room.players.length) }).map(
              (_, i) => (
                <div
                  key={`empty-${i}`}
                  className="py-3 flex items-center justify-between text-xs"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                >
                  <span>Vị trí trống #{room.players.length + i + 1}</span>
                  <span>Đang chờ người tham gia...</span>
                </div>
              )
            )}
          </div>

          {isHost && hasEmptySlot && (
            <div
              className="pt-4 border-t flex flex-wrap items-center justify-between gap-2"
              style={{ borderColor: 'var(--border)' }}
            >
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                  Thêm Bot AI:
                </span>
                <select
                  value={botDiff}
                  onChange={(e) => setBotDiff(e.target.value as AIDifficulty)}
                  aria-label="Độ khó Bot AI"
                  className="px-2.5 py-1.5 text-xs border"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text)',
                    borderRadius: 'var(--radius-sm)',
                  }}
                >
                  <option value="easy">Dễ</option>
                  <option value="medium">Trung bình</option>
                  <option value="hard">Khó</option>
                </select>
              </div>
              <Button size="sm" variant="secondary" onClick={() => onAddBot(botDiff)}>
                <Bot size={14} />
                Thêm Bot vào slot trống
              </Button>
            </div>
          )}
        </PaperCard>

        <PaperCard className="lg:col-span-5 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold" style={{ color: 'var(--text)' }}>
              Cấu hình phòng
            </h2>
            {!isHost && (
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Chỉ Chủ phòng được chỉnh
              </span>
            )}
          </div>

          <div className="space-y-3 text-xs">
            {!game.is1v1 && (
              <label className="block">
                <span className="block font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                  Giới hạn người chơi tối đa
                </span>
                <select
                  disabled={!isHost}
                  value={room.config.maxPlayers}
                  onChange={(e) => onUpdateConfig({ maxPlayers: Number(e.target.value) })}
                  className="w-full px-3 py-2 border text-sm disabled:opacity-60"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text)',
                    borderRadius: 'var(--radius-sm)',
                  }}
                >
                  {Array.from(
                    { length: game.maxPlayers - game.minPlayers + 1 },
                    (_, idx) => game.minPlayers + idx
                  ).map((n) => (
                    <option key={n} value={n}>
                      Tối đa {n} người
                    </option>
                  ))}
                </select>
              </label>
            )}

            {(room.gameId === 'caro' || room.gameId === 'connect4') && (
              <label className="block">
                <span className="block font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                  Thời gian mỗi lượt
                </span>
                <select
                  disabled={!isHost}
                  value={room.config.turnTimeSec}
                  onChange={(e) => onUpdateConfig({ turnTimeSec: Number(e.target.value) })}
                  className="w-full px-3 py-2 border text-sm disabled:opacity-60"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text)',
                    borderRadius: 'var(--radius-sm)',
                  }}
                >
                  <option value={15}>15 giây</option>
                  <option value={20}>20 giây</option>
                  <option value={30}>30 giây</option>
                </select>
              </label>
            )}

            {room.gameId === 'caro' && (
              <>
                <label className="block">
                  <span className="block font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                    Kích thước bàn Caro
                  </span>
                  <select
                    disabled={!isHost}
                    value={room.config.caroSize}
                    onChange={(e) => onUpdateConfig({ caroSize: Number(e.target.value) })}
                    className="w-full px-3 py-2 border text-sm disabled:opacity-60"
                    style={{
                      backgroundColor: 'var(--bg)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text)',
                      borderRadius: 'var(--radius-sm)',
                    }}
                  >
                    {[3, 4, 5, 6, 7, 8, 9, 10].map((s) => (
                      <option key={s} value={s}>
                        {s}×{s}
                      </option>
                    ))}
                  </select>
                </label>
                {room.config.caroSize >= 5 && (
                  <label className="flex items-center gap-2 pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!isHost}
                      checked={room.config.caroBlockTwoEnds}
                      onChange={(e) => onUpdateConfig({ caroBlockTwoEnds: e.target.checked })}
                      className="accent-[var(--accent)]"
                    />
                    <span style={{ color: 'var(--text)' }}>Luật chặn 2 đầu (5 ô bị chặn không thắng)</span>
                  </label>
                )}
              </>
            )}

            {room.gameId === 'minesweeper' && (
              <label className="block">
                <span className="block font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                  Hình phạt khi đạp mìn
                </span>
                <select
                  disabled={!isHost}
                  value={room.config.msPenalty}
                  onChange={(e) =>
                    onUpdateConfig({ msPenalty: e.target.value as 'freeze' | 'eliminate' })
                  }
                  className="w-full px-3 py-2 border text-sm disabled:opacity-60"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text)',
                    borderRadius: 'var(--radius-sm)',
                  }}
                >
                  <option value="freeze">Đóng băng phạt 5 giây</option>
                  <option value="eliminate">Loại trực tiếp</option>
                </select>
              </label>
            )}

            {room.gameId === 'snake' && (
              <label className="block">
                <span className="block font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                  Chế độ đấu trường rắn
                </span>
                <select
                  disabled={!isHost}
                  value={room.config.snakeMode}
                  onChange={(e) =>
                    onUpdateConfig({ snakeMode: e.target.value as 'tron' | 'arena' })
                  }
                  className="w-full px-3 py-2 border text-sm disabled:opacity-60"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text)',
                    borderRadius: 'var(--radius-sm)',
                  }}
                >
                  <option value="tron">Tron Classic (Đuôi vô tận)</option>
                  <option value="arena">Snake Arena (Ăn mồi mục tiêu 10 điểm)</option>
                </select>
              </label>
            )}
          </div>

          <div className="pt-4 border-t space-y-2.5" style={{ borderColor: 'var(--border)' }}>
            {isHost ? (
              <Button
                variant="primary"
                size="lg"
                className="w-full"
                disabled={!canStart}
                onClick={onStart}
                data-start="true"
              >
                <Swords size={16} />
                {room.players.length < 2
                  ? 'Cần ít nhất 2 người (hoặc Bot)'
                  : !allReady
                    ? 'Đang chờ mọi người sẵn sàng...'
                    : 'Bắt đầu ngay'}
              </Button>
            ) : (
              <Button
                variant={myPlayer?.ready ? 'secondary' : 'primary'}
                size="lg"
                className="w-full"
                onClick={onToggleReady}
              >
                <Check size={16} />
                {myPlayer?.ready ? 'Hủy sẵn sàng' : 'Sẵn sàng (Ready)'}
              </Button>
            )}

            <Button variant="ghost" className="w-full" onClick={onLeave}>
              Rời khỏi phòng
            </Button>
          </div>
        </PaperCard>
      </div>
    </main>
  );
};

export const MatchResultModal: React.FC<{
  room: RoomSnapshot;
  me: UserProfile;
  isSolo: boolean;
  onRematch: () => void;
  onBackToLobby: () => void;
  onExitHome: () => void;
  onSendReaction: (label: string) => void;
}> = ({ room, me, isSolo, onRematch, onBackToLobby, onExitHome, onSendReaction }) => {
  const result = room.result;
  const isMyWin = result?.winnerId === me.id;

  useEffect(() => {
    if (!result) return;
    if (isMyWin) soundEngine.playVictory();
    else soundEngine.playDefeat();
  }, [isMyWin, room.roundNumber, result]);

  if (!result || (room.status !== 'round_end' && room.status !== 'match_end')) return null;

  const humans = room.players.filter((p) => !p.isBot && p.connected);
  const votedCount = humans.filter((p) => p.rematchVoted).length;
  const meVoted = room.players.find((p) => p.id === me.id)?.rematchVoted ?? false;

  return (
    <>
      <ConfettiCanvas active={isMyWin} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Kết quả trận đấu"
        className="fixed inset-0 z-40 flex items-center justify-center p-4"
        style={{ backgroundColor: 'rgba(18, 18, 20, 0.52)' }}
      >
        <div
          className="w-full max-w-md border p-6 space-y-5 animate-screen-in"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--border)',
            borderRadius: 'var(--radius-lg)',
            boxShadow: 'var(--shadow-modal)',
          }}
        >
          <div className="text-center space-y-1.5">
            <div
              className="w-11 h-11 mx-auto flex items-center justify-center border mb-3"
              style={{
                backgroundColor: isMyWin ? 'var(--success-soft)' : 'var(--surface-elevated)',
                borderColor: isMyWin ? 'var(--success)' : 'var(--border)',
                color: isMyWin ? 'var(--success)' : 'var(--text)',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              <Trophy size={20} />
            </div>
            <h2 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text)' }}>
              {result.winnerId === null
                ? 'Hòa trận!'
                : isMyWin
                  ? result.isSeriesOver
                    ? 'Chiến thắng!'
                    : `Thắng ván ${room.roundNumber}!`
                  : `${result.winnerName} chiến thắng`}
            </h2>
            <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
              {result.reason}
              {room.config.bestOf > 1 && ` · BO${room.config.bestOf}`}
            </p>
          </div>

          <div
            className="border divide-y"
            style={{ borderColor: 'var(--border)', borderRadius: 'var(--radius-sm)' }}
          >
            {result.rankings.map((row, idx) => (
              <div
                key={row.playerId}
                className="px-3.5 py-2.5 flex items-center justify-between text-sm"
                style={{
                  borderColor: 'var(--border)',
                  backgroundColor: row.isWinner ? 'var(--surface-elevated)' : 'transparent',
                }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono-num text-xs w-4" style={{ color: 'var(--text-muted)' }}>
                    #{idx + 1}
                  </span>
                  <PlayerShapeMarker slotIndex={row.slotIndex} size={11} />
                  <span className="font-medium truncate" style={{ color: 'var(--text)' }}>
                    {row.nickname}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 font-mono-num text-xs">
                  <span style={{ color: 'var(--text-muted)' }}>{row.metricLabel}</span>
                  {room.config.bestOf > 1 && (
                    <span className="font-bold" style={{ color: 'var(--text)' }}>
                      ({row.seriesWins})
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <span className="block text-center text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Gửi phản hồi nhanh
            </span>
            <QuickReactionBar onSend={onSendReaction} />
          </div>

          <div className="space-y-2 pt-1">
            {result.isSeriesOver ? (
              <Button
                variant="primary"
                size="lg"
                className="w-full"
                onClick={onRematch}
                disabled={!isSolo && meVoted}
                data-start="true"
              >
                <RotateCcw size={15} />
                {isSolo
                  ? 'Đấu lại ngay (Rematch)'
                  : meVoted
                    ? `Đã đồng ý đấu lại (${votedCount}/${humans.length})`
                    : `Đấu lại (${votedCount}/${humans.length} đồng ý)`}
              </Button>
            ) : (
              <Button variant="primary" size="lg" className="w-full" onClick={onRematch}>
                <Play size={15} />
                Vào ván tiếp theo ngay
              </Button>
            )}

            {!isSolo && room.hostId === me.id ? (
              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" onClick={onBackToLobby}>
                  Về phòng chờ
                </Button>
                <Button variant="secondary" onClick={onExitHome}>
                  Về trang chủ
                </Button>
              </div>
            ) : (
              <Button variant="secondary" className="w-full" onClick={onExitHome}>
                Về trang chủ
              </Button>
            )}
          </div>
        </div>
      </div>
    </>
  );
};
