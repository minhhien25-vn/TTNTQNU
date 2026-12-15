import React, { useEffect, useRef, useState } from 'react';
import type { CaroState } from '../../game/caro';
import { PLAYER_PALETTE, type RoomSnapshot, type UserProfile } from '../../game/types';
import { GeometricAvatar } from '../SvgIcons';
import { Button, PaperCard, TurnTimerBar } from '../UIPrimitives';
import { soundEngine } from '../../utils/sound';
import { ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';

export const CaroBoard: React.FC<{
  room: RoomSnapshot;
  me: UserProfile;
  clockOffsetMs?: number;
  onAction: (payload: Record<string, unknown>) => void;
}> = ({ room, me, clockOffsetMs = 0, onAction }) => {
  const state = room.gameState as CaroState;
  const myPlayer = room.players.find((p) => p.id === me.id);
  const mySlot = myPlayer?.slotIndex ?? -1;
  const isMyTurn = room.status === 'playing' && state.winnerSlot === null && state.currentTurn === mySlot;

  const [zoom, setZoom] = useState(1);
  const prevMoveRef = useRef<number | null>(state.lastMove);

  useEffect(() => {
    if (state.lastMove !== null && state.lastMove !== prevMoveRef.current) {
      prevMoveRef.current = state.lastMove;
      soundEngine.playPaperTap(state.currentTurn === 0 ? 1.05 : 0.92);
      if (state.currentTurn === mySlot) {
        soundEngine.vibrate(14);
      }
    }
  }, [state.lastMove, state.currentTurn, mySlot]);

  useEffect(() => {
    setZoom(1);
  }, [state.size, room.roundNumber]);

  const p0 = room.players.find((p) => p.slotIndex === 0);
  const p1 = room.players.find((p) => p.slotIndex === 1);

  const handleCellClick = (index: number) => {
    if (!isMyTurn) return;
    if (state.board[index] !== 0) return;
    onAction({ index });
  };

  // Compute SVG strike-through line coordinates in percentage (0..100)
  let strikeCoords: { x1: number; y1: number; x2: number; y2: number } | null = null;
  if (state.winningLine && state.winningLine.length >= 2) {
    const first = state.winningLine[0];
    const last = state.winningLine[state.winningLine.length - 1];
    const r1 = Math.floor(first / state.size);
    const c1 = first % state.size;
    const r2 = Math.floor(last / state.size);
    const c2 = last % state.size;
    strikeCoords = {
      x1: ((c1 + 0.5) / state.size) * 100,
      y1: ((r1 + 0.5) / state.size) * 100,
      x2: ((c2 + 0.5) / state.size) * 100,
      y2: ((r2 + 0.5) / state.size) * 100,
    };
  }

  const showZoomControls = state.size >= 10;
  const isDenseBoard = state.size >= 15;
  const baseBoardSize = isDenseBoard ? 'min(94vw, 72vh, 660px)' : 'min(92vw, 62vh, 560px)';

  return (
    <div className="max-w-3xl mx-auto px-3 sm:px-6 py-4 sm:py-6 flex flex-col items-center gap-4 animate-screen-in">
      {/* Players HUD */}
      <div className="w-full grid grid-cols-2 gap-3">
        {[p0, p1].map((player, idx) => {
          if (!player) return null;
          const active = state.currentTurn === idx && state.winnerSlot === null;
          const markColor = PLAYER_PALETTE[idx].cssVar;
          return (
            <PaperCard
              key={player.id}
              className="p-3 flex items-center justify-between gap-2 transition-all"
              elevated={active}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <GeometricAvatar avatarId={player.avatarId} size={34} accentColor={markColor} />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="font-mono-num font-bold text-sm"
                      style={{ color: markColor }}
                      aria-hidden="true"
                    >
                      {idx === 0 ? '✕' : '◯'}
                    </span>
                    <span className="text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>
                      {player.nickname}
                    </span>
                  </div>
                  <div className="text-[11px]" style={{ color: active ? markColor : 'var(--text-muted)' }}>
                    {!player.connected
                      ? 'Mất kết nối (20s)...'
                      : active
                        ? player.id === me.id
                          ? 'Lượt của bạn'
                          : 'Đang suy nghĩ...'
                        : 'Đang chờ lượt'}
                  </div>
                </div>
              </div>
              {room.config.bestOf > 1 && (
                <span className="font-mono-num text-lg font-bold px-2" style={{ color: 'var(--text)' }}>
                  {player.seriesWins}
                </span>
              )}
            </PaperCard>
          );
        })}
      </div>

      {/* Turn timer + info */}
      <div className="w-full flex flex-col gap-2">
        <TurnTimerBar
          deadline={state.turnDeadline}
          totalSec={state.turnTimeSec}
          active={room.status === 'playing' && state.winnerSlot === null}
          clockOffsetMs={clockOffsetMs}
          label={`Bàn ${state.size}×${state.size} · Thắng ${state.winLength} ô liên tiếp${state.blockTwoEnds ? ' · Chặn 2 đầu' : ''}`}
        />
      </div>

      {showZoomControls && (
        <div className="w-full flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
          <span>Bàn lớn {state.size}×{state.size}: có thể thu phóng & kéo</span>
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
              aria-label="Thu nhỏ bàn cờ"
            >
              <ZoomOut size={14} />
            </Button>
            <span className="font-mono-num w-10 text-center">{Math.round(zoom * 100)}%</span>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setZoom((z) => Math.min(2, Number((z + 0.25).toFixed(2))))}
              aria-label="Phóng to bàn cờ"
            >
              <ZoomIn size={14} />
            </Button>
            {zoom > 1 && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setZoom(1)}
                aria-label="Đặt lại mức thu phóng"
              >
                <RotateCcw size={13} />
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Board viewport */}
      <div
        className="w-full overflow-auto pb-2"
        style={{ touchAction: zoom > 1 ? 'pan-x pan-y' : 'manipulation' }}
      >
        <div
          className="relative border select-none overflow-hidden mx-auto"
          style={{
            width: zoom > 1 ? `calc(${baseBoardSize} * ${zoom})` : baseBoardSize,
            aspectRatio: '1 / 1',
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--border-strong)',
            borderRadius: 'var(--radius)',
            boxShadow: 'var(--shadow)',
          }}
        >
          <div
            role="grid"
            aria-label={`Bàn cờ Caro ${state.size} nhân ${state.size}`}
            className="grid w-full h-full"
            style={{
              gridTemplateColumns: `repeat(${state.size}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${state.size}, minmax(0, 1fr))`,
            }}
          >
            {state.board.map((cell, idx) => {
              const r = Math.floor(idx / state.size);
              const c = idx % state.size;
              const isLast = state.lastMove === idx;
              const isWinningCell = state.winningLine?.includes(idx) ?? false;
              const playable = isMyTurn && cell === 0;
              const labelMark = cell === 1 ? 'Quân X' : cell === 2 ? 'Quân O' : 'Trống';

              return (
                <button
                  key={idx}
                  type="button"
                  role="gridcell"
                  disabled={!playable}
                  onClick={() => handleCellClick(idx)}
                  aria-label={`Hàng ${r + 1} cột ${c + 1}, ${labelMark}`}
                  className="relative flex items-center justify-center border-[0.5px] transition-colors cursor-pointer disabled:cursor-default focus-visible:z-10"
                  style={{
                    borderColor: 'var(--border)',
                    backgroundColor: isWinningCell
                      ? 'var(--accent-soft)'
                      : playable
                        ? 'transparent'
                        : 'transparent',
                  }}
                >
                  {isLast && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-1 border border-dashed pointer-events-none"
                      style={{
                        borderColor: cell === 1 ? 'var(--p0)' : 'var(--p1)',
                        borderRadius: '4px',
                        opacity: 0.55,
                      }}
                    />
                  )}

                  {cell === 1 && (
                    <svg viewBox="0 0 40 40" className={isDenseBoard ? 'w-[76%] h-[76%]' : 'w-[68%] h-[68%]'} aria-hidden="true">
                      <line
                        x1="9"
                        y1="9"
                        x2="31"
                        y2="31"
                        stroke="var(--p0)"
                        strokeWidth={isDenseBoard ? '4.4' : '3.6'}
                        strokeLinecap="round"
                        className="animate-ink-draw"
                      />
                      <line
                        x1="31"
                        y1="9"
                        x2="9"
                        y2="31"
                        stroke="var(--p0)"
                        strokeWidth={isDenseBoard ? '4.4' : '3.6'}
                        strokeLinecap="round"
                        className="animate-ink-draw"
                      />
                    </svg>
                  )}

                  {cell === 2 && (
                    <svg viewBox="0 0 40 40" className={isDenseBoard ? 'w-[76%] h-[76%]' : 'w-[68%] h-[68%]'} aria-hidden="true">
                      <circle
                        cx="20"
                        cy="20"
                        r="11.5"
                        fill="none"
                        stroke="var(--p1)"
                        strokeWidth={isDenseBoard ? '4.2' : '3.5'}
                        className="animate-ink-draw"
                      />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>

          {/* Winning ink strike-through line */}
          {strikeCoords && (
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 w-full h-full pointer-events-none z-10"
              aria-hidden="true"
            >
              <line
                x1={strikeCoords.x1}
                y1={strikeCoords.y1}
                x2={strikeCoords.x2}
                y2={strikeCoords.y2}
                stroke="var(--surface)"
                strokeWidth={isDenseBoard ? '2.4' : '3.8'}
                strokeLinecap="round"
                opacity="0.85"
                className="animate-ink-strike"
              />
              <line
                x1={strikeCoords.x1}
                y1={strikeCoords.y1}
                x2={strikeCoords.x2}
                y2={strikeCoords.y2}
                stroke={state.winnerSlot === 0 ? 'var(--p0)' : 'var(--p1)'}
                strokeWidth={isDenseBoard ? '1.4' : '2.4'}
                strokeLinecap="round"
                className="animate-ink-strike"
              />
            </svg>
          )}
        </div>
      </div>

      <p className="sr-only" aria-live="polite">
        {isMyTurn ? 'Đến lượt bạn đi nước tiếp theo.' : 'Đang chờ đối thủ đi.'}
      </p>
    </div>
  );
};
