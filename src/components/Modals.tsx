import React, { useEffect, useState } from 'react';
import {
  GAME_CATALOG,
  getDefaultConfig,
  type AIDifficulty,
  type GameCatalogItem,
  type GameId,
  type MatchFormat,
  type MatchmakingStatus,
  type RoomConfig,
  type RoomSnapshot,
  type UserProfile,
} from '../game/types';
import type { DirectoryUser, RoomInviteEvent } from '../game/protocol';
import type { SoloLaunchOptions } from '../hooks/useSoloEngine';
import type { AppSettings, ThemeMode } from '../utils/storage';
import { soundEngine } from '../utils/sound';
import { GeometricAvatar, PlayerShapeMarker } from './SvgIcons';
import { Button, ConfettiCanvas, Modal, QuickReactionBar } from './UIPrimitives';
import {
  ArrowRight,
  Bot,
  LogOut,
  Moon,
  Play,
  RotateCcw,
  Sun,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';

export const SettingsModal: React.FC<{
  open: boolean;
  onClose: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  settings: AppSettings;
  onChangeSettings: (next: AppSettings) => void;
}> = ({ open, onClose, theme, onToggleTheme, settings, onChangeSettings }) => (
  <Modal open={open} title="Cài đặt" onClose={onClose}>
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4 pb-4 border-b" style={{ borderColor: 'var(--border)' }}>
        <div>
          <p className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
            Chế độ hiển thị (Paper Minimal)
          </p>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {theme === 'light' ? 'Đang dùng Giấy Sáng (Light)' : 'Đang dùng Giấy Tối dịu (Soft Dark)'}
          </p>
        </div>
        <Button variant="secondary" onClick={onToggleTheme} aria-label="Chuyển chế độ Sáng hoặc Tối">
          {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
          <span>{theme === 'light' ? 'Chuyển tối' : 'Chuyển sáng'}</span>
        </Button>
      </div>

      <div className="space-y-3 pb-4 border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {settings.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            <span className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
              Âm thanh hiệu ứng
            </span>
          </div>
          <Button
            size="sm"
            variant={settings.muted ? 'secondary' : 'primary'}
            onClick={() => onChangeSettings({ ...settings, muted: !settings.muted })}
          >
            {settings.muted ? 'Đang tắt' : 'Đang bật'}
          </Button>
        </div>

        <label className="block">
          <div className="flex items-center justify-between text-xs mb-1.5" style={{ color: 'var(--text-muted)' }}>
            <span>Âm lượng</span>
            <span className="font-mono-num">{Math.round(settings.volume * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(settings.volume * 100)}
            disabled={settings.muted}
            onChange={(e) => {
              const vol = Number(e.target.value) / 100;
              onChangeSettings({ ...settings, volume: vol });
            }}
            className="w-full accent-[var(--accent)] cursor-pointer"
          />
        </label>
      </div>

      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
            Phản hồi rung (Haptics)
          </p>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Rung nhẹ trên điện thoại khi đến lượt hoặc va chạm
          </p>
        </div>
        <Button
          size="sm"
          variant={settings.vibrate ? 'primary' : 'secondary'}
          onClick={() => onChangeSettings({ ...settings, vibrate: !settings.vibrate })}
        >
          {settings.vibrate ? 'Bật' : 'Tắt'}
        </Button>
      </div>
    </div>
  </Modal>
);

export const ProfileModal: React.FC<{
  open: boolean;
  initialProfile: UserProfile | null;
  canClose: boolean;
  onClose?: () => void;
  onSave: (nickname: string, avatarId: number) => Promise<{ ok: boolean; error?: string }>;
  onLogout?: () => void;
}> = ({ open, initialProfile, canClose, onClose, onSave, onLogout }) => {
  const [nickname, setNickname] = useState(initialProfile?.nickname ?? '');
  const [avatarId, setAvatarId] = useState(initialProfile?.avatarId ?? 0);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setNickname(initialProfile?.nickname ?? '');
      setAvatarId(initialProfile?.avatarId ?? 0);
      setError('');
      setSaving(false);
    }
  }, [open, initialProfile]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nickname.trim();
    if (cleaned.length < 2) {
      setError('Vui lòng nhập biệt danh tối thiểu 2 ký tự.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const result = await onSave(cleaned.slice(0, 20), avatarId);
      if (!result.ok) {
        setError(result.error || 'Không thể lưu thay đổi hồ sơ.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={initialProfile ? 'Hồ sơ người chơi' : 'Chào mừng đến Sân Giấy'}
      onClose={canClose ? onClose : undefined}
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <p className="text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          Cập nhật biệt danh và biểu tượng hình học hiển thị của bạn trong đấu trường.
        </p>

        <div>
          <label
            htmlFor="guest-nickname-input"
            className="block text-xs font-semibold mb-1.5"
            style={{ color: 'var(--text)' }}
          >
            Biệt danh (Nickname)
          </label>
          <input
            id="guest-nickname-input"
            type="text"
            autoFocus
            maxLength={20}
            value={nickname}
            onChange={(e) => {
              setNickname(e.target.value);
              if (error) setError('');
            }}
            placeholder="Ví dụ: MinhKẻÔ, AnTrangGiấy..."
            className="w-full px-3.5 py-2.5 text-sm border"
            style={{
              backgroundColor: 'var(--bg)',
              borderColor: error ? 'var(--danger)' : 'var(--border-strong)',
              color: 'var(--text)',
              borderRadius: 'var(--radius-sm)',
            }}
          />
          {error && (
            <p className="text-xs mt-1.5" style={{ color: 'var(--danger)' }}>
              {error}
            </p>
          )}
        </div>

        <div>
          <span className="block text-xs font-semibold mb-2" style={{ color: 'var(--text)' }}>
            Chọn Avatar hình học
          </span>
          <div className="grid grid-cols-4 gap-2.5">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((id) => {
              const selected = avatarId === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    soundEngine.playSoftClick();
                    setAvatarId(id);
                  }}
                  aria-label={`Avatar hình học ${id + 1}`}
                  aria-pressed={selected}
                  className="p-2 border flex items-center justify-center cursor-pointer transition-all"
                  style={{
                    backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg)',
                    borderColor: selected ? 'var(--accent)' : 'var(--border)',
                    borderRadius: 'var(--radius-sm)',
                  }}
                >
                  <GeometricAvatar avatarId={id} size={42} />
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2">
          {onLogout ? (
            <Button type="button" variant="ghost" size="sm" onClick={onLogout}>
              <LogOut size={14} />
              <span>Đăng xuất</span>
            </Button>
          ) : (
            <div />
          )}
          <div className="flex items-center gap-2">
            {canClose && onClose && (
              <Button type="button" variant="secondary" onClick={onClose}>
                Hủy
              </Button>
            )}
            <Button type="submit" variant="primary" size="md" disabled={saving} data-start="true">
              {saving ? 'Đang lưu...' : initialProfile ? 'Lưu thay đổi' : 'Vào Đấu Trường'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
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
                  {[3, 10, 20].map((s) => (
                    <option key={s} value={s}>
                      {s}×{s}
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
                inputMode="numeric"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Mã phòng (1234)"
                maxLength={4}
                className="flex-1 px-3 py-2 text-sm font-mono-num placeholder:font-sans border"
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
  const isEnded = Boolean(result) && (room.status === 'round_end' || room.status === 'match_end');
  const needsBoardRevealDelay =
    isEnded && (room.gameId === 'caro' || room.gameId === 'connect4');
  const [revealReady, setRevealReady] = useState(!needsBoardRevealDelay);

  useEffect(() => {
    if (!isEnded) {
      setRevealReady(false);
      return;
    }
    if (!needsBoardRevealDelay) {
      setRevealReady(true);
      return;
    }
    setRevealReady(false);
    const delayMs = result?.winnerId ? 1650 : 900;
    const t = setTimeout(() => setRevealReady(true), delayMs);
    return () => clearTimeout(t);
  }, [isEnded, needsBoardRevealDelay, room.code, room.roundNumber, result?.winnerId]);

  useEffect(() => {
    if (!isEnded || !revealReady || !result) return;
    if (isMyWin) soundEngine.playVictory();
    else soundEngine.playDefeat();
  }, [isEnded, revealReady, isMyWin, room.roundNumber, result]);

  if (!isEnded || !revealReady || !result) return null;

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
          className="w-full max-w-md max-h-[90dvh] overflow-y-auto border p-6 space-y-5 animate-screen-in"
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

export const UsersDirectoryModal: React.FC<{
  open: boolean;
  onClose: () => void;
  users: DirectoryUser[];
  meId: string;
}> = ({ open, onClose, users, meId }) => {
  const onlineUsers = users.filter((u) => u.online);
  const offlineUsers = users.filter((u) => !u.online);

  return (
    <Modal open={open} title="Người chơi đang trực tuyến" onClose={onClose} maxWidthClass="max-w-lg">
      <div className="max-h-96 overflow-y-auto space-y-4 pr-1">
        {/* Online Section */}
        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--success)' }}>
            Đang trực tuyến ({onlineUsers.length})
          </div>
          {onlineUsers.length === 0 ? (
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Chưa có người chơi nào đang trực tuyến.
            </p>
          ) : (
            <div className="space-y-1.5">
              {onlineUsers.map((u) => {
                const statusLabel = u.inMatch
                  ? 'Đang trong trận'
                  : u.inRoom
                    ? 'Trong phòng chờ'
                    : 'Trực tuyến';
                return (
                  <div
                    key={u.id}
                    className="px-3 py-2 border flex items-center justify-between gap-3"
                    style={{
                      backgroundColor: 'var(--bg)',
                      borderColor: 'var(--border-strong)',
                      borderRadius: 'var(--radius-sm)',
                    }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="relative shrink-0">
                        <GeometricAvatar avatarId={u.avatarId} size={32} />
                        <span
                          aria-hidden="true"
                          className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2"
                          style={{
                            backgroundColor: 'var(--success)',
                            borderColor: 'var(--bg)',
                          }}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>
                          {u.nickname}
                          {u.id === meId && (
                            <span className="text-xs font-normal ml-1" style={{ color: 'var(--text-muted)' }}>
                              (Bạn)
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <span
                      className="px-2 py-0.5 text-[11px] font-medium shrink-0"
                      style={{
                        backgroundColor: u.inMatch ? 'var(--warning-soft)' : 'var(--success-soft)',
                        color: u.inMatch ? 'var(--warning)' : 'var(--success)',
                        borderRadius: '999px',
                      }}
                    >
                      {statusLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Offline Section */}
        {offlineUsers.length > 0 && (
          <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
            <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Ngoại tuyến ({offlineUsers.length})
            </div>
            <div className="space-y-1.5">
              {offlineUsers.map((u) => (
                <div
                  key={u.id}
                  className="px-3 py-2 border border-dashed flex items-center justify-between gap-3 opacity-75"
                  style={{
                    backgroundColor: 'var(--surface-elevated)',
                    borderColor: 'var(--border)',
                    borderRadius: 'var(--radius-sm)',
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="relative shrink-0 grayscale opacity-75">
                      <GeometricAvatar avatarId={u.avatarId} size={32} />
                      <span
                        aria-hidden="true"
                        className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2"
                        style={{
                          backgroundColor: 'var(--text-muted)',
                          borderColor: 'var(--surface-elevated)',
                        }}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate" style={{ color: 'var(--text-muted)' }}>
                        {u.nickname}
                      </div>
                    </div>
                  </div>
                  <span
                    className="px-2 py-0.5 text-[11px] font-medium shrink-0"
                    style={{
                      backgroundColor: 'var(--surface)',
                      color: 'var(--text-muted)',
                      borderRadius: '999px',
                    }}
                  >
                    Ngoại tuyến
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};

export const InviteToastLayer: React.FC<{
  invites: RoomInviteEvent[];
  onAccept: (invite: RoomInviteEvent) => void;
  onDismiss: (inviteId: string) => void;
}> = ({ invites, onAccept, onDismiss }) => {
  if (invites.length === 0) return null;
  return (
    <div
      className="fixed top-16 right-4 z-50 w-80 max-w-[calc(100vw-2rem)] flex flex-col gap-2.5"
      aria-live="polite"
    >
      {invites.map((inv) => (
        <div
          key={inv.id}
          className="p-3.5 border animate-screen-in space-y-3"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--accent)',
            borderRadius: 'var(--radius)',
            boxShadow: 'var(--shadow-modal)',
          }}
        >
          <div className="flex items-start gap-2.5">
            <GeometricAvatar avatarId={inv.fromAvatarId} size={34} />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold leading-snug" style={{ color: 'var(--text)' }}>
                {inv.fromNickname}{' '}
                <span className="font-normal" style={{ color: 'var(--text-muted)' }}>
                  mời bạn vào phòng
                </span>
              </div>
              <div className="text-xs mt-0.5 flex items-center gap-1.5" style={{ color: 'var(--accent)' }}>
                <span className="font-semibold">{inv.gameTitle}</span>
                <span style={{ color: 'var(--text-muted)' }}>·</span>
                <span className="font-mono-num">{inv.roomCode}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => onDismiss(inv.id)}>
              Bỏ qua
            </Button>
            <Button size="sm" variant="primary" onClick={() => onAccept(inv)}>
              Tham gia ngay
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
};
