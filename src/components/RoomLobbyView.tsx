import React, { useEffect, useRef, useState } from 'react';
import {
  GAME_CATALOG,
  PLAYER_PALETTE,
  type AIDifficulty,
  type MatchFormat,
  type RoomConfig,
  type RoomSnapshot,
  type UserProfile,
} from '../game/types';
import type { DirectoryUser } from '../game/protocol';
import { GameIcon, GeometricAvatar, PlayerShapeMarker } from './SvgIcons';
import { Button, PaperCard } from './UIPrimitives';
import { Bot, Check, Copy, Link2, Send, Swords, UserMinus, Users } from 'lucide-react';

export const RoomLobbyView: React.FC<{
  room: RoomSnapshot;
  me: UserProfile;
  usersDirectory: DirectoryUser[];
  onUpdateConfig: (patch: Partial<RoomConfig>) => void;
  onAddBot: (diff: AIDifficulty) => void;
  onKick: (playerId: string) => void;
  onInvitePlayer: (targetUserId: string) => void;
  onToggleReady: () => void;
  onStart: () => void;
  onLeave: () => void;
}> = ({
  room,
  me,
  usersDirectory,
  onUpdateConfig,
  onAddBot,
  onKick,
  onInvitePlayer,
  onToggleReady,
  onStart,
  onLeave,
}) => {
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [botDiff, setBotDiff] = useState<AIDifficulty>('medium');
  const [invitedMap, setInvitedMap] = useState<Record<string, boolean>>({});
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inviteTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      for (const t of inviteTimersRef.current.values()) clearTimeout(t);
      inviteTimersRef.current.clear();
    };
  }, []);

  const game = GAME_CATALOG.find((g) => g.id === room.gameId)!;
  const isHost = room.hostId === me.id;
  const myPlayer = room.players.find((p) => p.id === me.id);
  const allReady = room.players.every((p) => p.isBot || p.id === room.hostId || p.ready);
  const canStart = isHost && room.players.length >= 2 && allReady;
  const hasEmptySlot = room.players.length < room.config.maxPlayers;

  const invitableUsers = usersDirectory.filter(
    (u) => u.online && u.id !== me.id && !room.players.some((p) => p.id === u.id)
  );

  const handleInvite = (userId: string) => {
    onInvitePlayer(userId);
    setInvitedMap((prev) => ({ ...prev, [userId]: true }));
    const existing = inviteTimersRef.current.get(userId);
    if (existing) clearTimeout(existing);
    const t = setTimeout(() => {
      inviteTimersRef.current.delete(userId);
      setInvitedMap((prev) => ({ ...prev, [userId]: false }));
    }, 4000);
    inviteTimersRef.current.set(userId, t);
  };

  const copyText = async (text: string, kind: 'code' | 'link') => {
    let copied = false;
    if (window.isSecureContext && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        copied = false;
      }
    }
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        ta.style.top = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (!copied) return;
    setCopiedType(kind);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => {
      setCopiedType(null);
      copyTimerRef.current = null;
    }, 1800);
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
        <div className="lg:col-span-7 space-y-5">
          <PaperCard className="p-5 space-y-4">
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

          {/* Invite any online user directly into this room */}
          <PaperCard className="p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users size={15} style={{ color: 'var(--text-muted)' }} />
                <h2 className="text-sm font-bold" style={{ color: 'var(--text)' }}>
                  Mời người chơi đang trực tuyến
                </h2>
              </div>
              <span className="font-mono-num text-xs" style={{ color: 'var(--text-muted)' }}>
                {invitableUsers.length} đang online
              </span>
            </div>

            {invitableUsers.length === 0 ? (
              <p className="text-xs py-2" style={{ color: 'var(--text-muted)' }}>
                Hiện chưa có người chơi nào khác đang trực tuyến để mời. Bạn vẫn có thể chia sẻ mã phòng hoặc link mời phía trên.
              </p>
            ) : (
              <div className="divide-y max-h-60 overflow-y-auto" style={{ borderColor: 'var(--border)' }}>
                {invitableUsers.map((u) => {
                  const alreadySent = Boolean(invitedMap[u.id]);
                  const statusText = u.inMatch
                    ? 'Đang trong trận'
                    : u.inRoom
                      ? 'Đang ở phòng khác'
                      : 'Sẵn sàng';
                  return (
                    <div
                      key={u.id}
                      className="py-2.5 flex items-center justify-between gap-3"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative shrink-0">
                          <GeometricAvatar avatarId={u.avatarId} size={34} />
                          <span
                            aria-hidden="true"
                            className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2"
                            style={{
                              backgroundColor: 'var(--success)',
                              borderColor: 'var(--surface)',
                            }}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>
                            {u.nickname}
                          </div>
                          <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                            <span style={{ color: u.inMatch ? 'var(--warning)' : 'var(--success)' }}>
                              {statusText}
                            </span>
                          </div>
                        </div>
                      </div>

                      <Button
                        size="sm"
                        variant={alreadySent ? 'secondary' : 'primary'}
                        disabled={!hasEmptySlot || alreadySent}
                        onClick={() => handleInvite(u.id)}
                      >
                        {alreadySent ? <Check size={13} /> : <Send size={13} />}
                        <span>{alreadySent ? 'Đã mời' : 'Mời'}</span>
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </PaperCard>
        </div>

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
            {room.gameId === 'typing' && (
              <div
                className="px-3 py-2.5 border text-xs leading-relaxed"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--border)',
                  borderRadius: 'var(--radius-sm)',
                  color: 'var(--text-muted)',
                }}
              >
                Chế độ chuẩn · Hỗ trợ tối đa{' '}
                <strong className="font-mono-num" style={{ color: 'var(--text)' }}>
                  {room.config.maxPlayers}
                </strong>{' '}
                người chơi trong phòng.
              </div>
            )}

            {(room.gameId === 'caro' || room.gameId === 'connect4') && (
              <>
                <label className="block">
                  <span className="block font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                    Thể thức đấu (Best Of)
                  </span>
                  <select
                    disabled={!isHost}
                    value={room.config.bestOf}
                    onChange={(e) => onUpdateConfig({ bestOf: Number(e.target.value) as MatchFormat })}
                    className="w-full px-3 py-2 border text-sm disabled:opacity-60"
                    style={{
                      backgroundColor: 'var(--bg)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text)',
                      borderRadius: 'var(--radius-sm)',
                    }}
                  >
                    <option value={1}>BO1 (1 ván quyết định)</option>
                    <option value={3}>BO3 (Chạm 2 thắng)</option>
                    <option value={5}>BO5 (Chạm 3 thắng)</option>
                  </select>
                </label>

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
              </>
            )}

            {room.gameId === 'connect4' && (
              <label className="block">
                <span className="block font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                  Kích thước bảng Connect 4
                </span>
                <select
                  disabled={!isHost}
                  value={`${room.config.c4Cols}x${room.config.c4Rows}`}
                  onChange={(e) => {
                    const [c, r] = e.target.value.split('x').map(Number);
                    onUpdateConfig({ c4Cols: c, c4Rows: r });
                  }}
                  className="w-full px-3 py-2 border text-sm disabled:opacity-60"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text)',
                    borderRadius: 'var(--radius-sm)',
                  }}
                >
                  <option value="8x7">8×7 (Mở rộng)</option>
                  <option value="7x6">7×6 (Cổ điển)</option>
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
                    {[3, 10, 20].map((s) => (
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
              <>
                <label className="block">
                  <span className="block font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                    Kích thước bản đồ mìn
                  </span>
                  <select
                    disabled={!isHost}
                    value={room.config.msSize}
                    onChange={(e) =>
                      onUpdateConfig({ msSize: e.target.value as 'small' | 'medium' | 'large' })
                    }
                    className="w-full px-3 py-2 border text-sm disabled:opacity-60"
                    style={{
                      backgroundColor: 'var(--bg)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text)',
                      borderRadius: 'var(--radius-sm)',
                    }}
                  >
                    <option value="small">Nhỏ (9×9 · 10 mìn)</option>
                    <option value="medium">Vừa (12×12 · 22 mìn)</option>
                    <option value="large">Lớn (15×15 · 38 mìn)</option>
                  </select>
                </label>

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
              </>
            )}

            {room.gameId === 'quiz' && (
              <label className="block">
                <span className="block font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                  Chủ đề câu hỏi
                </span>
                <select
                  disabled={!isHost}
                  value={room.config.quizCategory}
                  onChange={(e) =>
                    onUpdateConfig({
                      quizCategory: e.target.value as 'mixed' | 'math' | 'knowledge',
                    })
                  }
                  className="w-full px-3 py-2 border text-sm disabled:opacity-60"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text)',
                    borderRadius: 'var(--radius-sm)',
                  }}
                >
                  <option value="mixed">Tổng hợp (Quốc kỳ, Thủ đô, Toán, Kiến thức)</option>
                  <option value="math">Tính nhẩm nhanh</option>
                  <option value="knowledge">Kiến thức phổ thông</option>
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
