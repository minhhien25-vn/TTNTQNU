import React, { useEffect, useId, useRef, useState } from 'react';
import { findDropRow, type Connect4State } from '../../game/connect4';
import { PLAYER_PALETTE, type RoomSnapshot, type UserProfile } from '../../game/types';
import { GeometricAvatar } from '../SvgIcons';
import { PaperCard, TurnTimerBar } from '../UIPrimitives';
import { soundEngine } from '../../utils/sound';

export const Connect4Board: React.FC<{
  room: RoomSnapshot;
  me: UserProfile;
  clockOffsetMs?: number;
  onAction: (payload: Record<string, unknown>) => void;
}> = ({ room, me, clockOffsetMs = 0, onAction }) => {
  const state = room.gameState as Connect4State;
  const maskId = useId();
  const myPlayer = room.players.find((p) => p.id === me.id);
  const mySlot = myPlayer?.slotIndex ?? -1;
  const isMyTurn =
    room.status === 'playing' && state.winnerSlot === null && state.currentTurn === mySlot;

  const [hoverCol, setHoverCol] = useState<number | null>(null);
  const prevMovesRef = useRef<number>(state.moveCount);

  useEffect(() => {
    if (state.moveCount > prevMovesRef.current && state.lastMove) {
      const depthRatio = (state.lastMove.row + 1) / state.rows;
      soundEngine.playDropDisc(depthRatio);
      if (state.currentTurn === mySlot) {
        soundEngine.vibrate(14);
      }
    }
    prevMovesRef.current = state.moveCount;
  }, [state.moveCount, state.lastMove, state.rows, state.currentTurn, mySlot]);

  // Keyboard shortcuts 1..cols
  useEffect(() => {
    if (!isMyTurn) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const num = Number(e.key);
      if (num >= 1 && num <= state.cols) {
        const col = num - 1;
        if (findDropRow(state.board, state.cols, state.rows, col) !== -1) {
          onAction({ col });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isMyTurn, state.board, state.cols, state.rows, onAction]);

  const handleDrop = (col: number) => {
    if (!isMyTurn) return;
    if (findDropRow(state.board, state.cols, state.rows, col) === -1) return;
    onAction({ col });
  };

  const p0 = room.players.find((p) => p.slotIndex === 0);
  const p1 = room.players.find((p) => p.slotIndex === 1);

  const isWinningCell = (r: number, c: number) =>
    state.winningCells?.some((cell) => cell.row === r && cell.col === c) ?? false;

  const cellUnit = 100;
  const vbWidth = state.cols * cellUnit;
  const vbHeight = state.rows * cellUnit;

  // Compute SVG winning strike-through line coordinates matching the board viewBox
  let strikeLine: { x1: number; y1: number; x2: number; y2: number } | null = null;
  if (state.winningCells && state.winningCells.length >= 2) {
    const first = state.winningCells[0];
    const last = state.winningCells[state.winningCells.length - 1];
    strikeLine = {
      x1: first.col * cellUnit + cellUnit / 2,
      y1: first.row * cellUnit + cellUnit / 2,
      x2: last.col * cellUnit + cellUnit / 2,
      y2: last.row * cellUnit + cellUnit / 2,
    };
  }

  return (
    <div className="max-w-3xl mx-auto px-3 sm:px-6 py-4 sm:py-6 flex flex-col items-center gap-4 animate-screen-in">
      {/* Players HUD */}
      <div className="w-full grid grid-cols-2 gap-3">
        {[p0, p1].map((player, idx) => {
          if (!player) return null;
          const active = state.currentTurn === idx && state.winnerSlot === null;
          const color = PLAYER_PALETTE[idx].cssVar;
          return (
            <PaperCard key={player.id} className="p-3 flex items-center justify-between gap-2" elevated={active}>
              <div className="flex items-center gap-2.5 min-w-0">
                <GeometricAvatar avatarId={player.avatarId} size={34} accentColor={color} />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold" style={{ color }} aria-hidden="true">
                      {idx === 0 ? '●' : '◆'}
                    </span>
                    <span className="text-sm font-semibold truncate" style={{ color: 'var(--text)' }}>
                      {player.nickname}
                    </span>
                  </div>
                  <div className="text-[11px]" style={{ color: active ? color : 'var(--text-muted)' }}>
                    {!player.connected
                      ? 'Mất kết nối (20s)...'
                      : active
                        ? player.id === me.id
                          ? 'Lượt bạn thả xu'
                          : 'Đang tính nước...'
                        : 'Đang chờ'}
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

      <TurnTimerBar
        deadline={state.turnDeadline}
        totalSec={state.turnTimeSec}
        active={room.status === 'playing' && state.winnerSlot === null}
        clockOffsetMs={clockOffsetMs}
        label={`Connect 4 (${state.cols}×${state.rows}) · Phím tắt 1–${state.cols}`}
      />

      {/* Ghost disc hover row */}
      <div className="w-full max-w-[540px]">
        <div
          className="grid mb-1.5 h-10 items-center"
          style={{ gridTemplateColumns: `repeat(${state.cols}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: state.cols }, (_, col) => {
            const valid = isMyTurn && findDropRow(state.board, state.cols, state.rows, col) !== -1;
            const showGhost = valid && hoverCol === col;
            const ghostColor = mySlot === 0 ? 'var(--p0)' : 'var(--p1)';
            return (
              <div key={col} className="flex flex-col items-center justify-center">
                {showGhost ? (
                  <div
                    className="w-8 h-8 rounded-full border-2 border-dashed flex items-center justify-center transition-transform"
                    style={{ borderColor: ghostColor }}
                    aria-hidden="true"
                  >
                    <span className="text-[10px]" style={{ color: ghostColor }}>
                      {mySlot === 0 ? '●' : '◆'}
                    </span>
                  </div>
                ) : (
                  <span className="font-mono-num text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {col + 1}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Connect 4 Frame with SVG cutout mask */}
        <div
          className="relative w-full border overflow-hidden select-none"
          style={{
            aspectRatio: `${state.cols} / ${state.rows}`,
            backgroundColor: 'var(--bg)',
            borderColor: 'var(--border-strong)',
            borderRadius: 'var(--radius-lg)',
            boxShadow: 'var(--shadow)',
          }}
        >
          {/* Discs layer (behind the paper frame mask) */}
          <div
            className="absolute inset-0 grid"
            style={{
              gridTemplateColumns: `repeat(${state.cols}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${state.rows}, minmax(0, 1fr))`,
            }}
          >
            {state.board.map((cell, idx) => {
              const r = Math.floor(idx / state.cols);
              const c = idx % state.cols;
              if (cell === 0) return <div key={idx} />;
              const isWin = isWinningCell(r, c);
              const isLast = state.lastMove?.row === r && state.lastMove?.col === c;
              const discColor = cell === 1 ? 'var(--p0)' : 'var(--p1)';
              const dropDuration = 180 + r * 48;

              return (
                <div key={`${idx}-${cell}`} className="relative flex items-center justify-center p-[11%]">
                  <div
                    className="w-full h-full"
                    style={{
                      animation: isLast
                        ? `c4Drop${r} ${dropDuration}ms cubic-bezier(0.25, 1.32, 0.5, 1) forwards`
                        : undefined,
                    }}
                  >
                    <div
                      className={`w-full h-full rounded-full flex items-center justify-center ${isWin ? 'animate-disc-win' : ''}`}
                      style={{
                        backgroundColor: discColor,
                        boxShadow: isWin
                          ? '0 0 0 3px var(--surface), 0 0 0 5px var(--text)'
                          : 'inset 0 -3px 0 rgba(0,0,0,0.18)',
                        animationDelay: isWin && isLast ? `${dropDuration}ms` : undefined,
                      }}
                    >
                      {/* Colorblind-safe geometric emblem inside every disc */}
                      <svg viewBox="0 0 24 24" className="w-[46%] h-[46%]" aria-hidden="true">
                        {cell === 1 ? (
                          <circle cx="12" cy="12" r="6" fill="none" stroke="var(--surface)" strokeWidth="2.4" />
                        ) : (
                          <polygon points="12,5 19,12 12,19 5,12" fill="none" stroke="var(--surface)" strokeWidth="2.4" />
                        )}
                      </svg>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Flat Paper Minimal punch-through frame */}
          <svg
            viewBox={`0 0 ${vbWidth} ${vbHeight}`}
            className="absolute inset-0 w-full h-full pointer-events-none"
            aria-hidden="true"
          >
            <defs>
              <mask id={maskId}>
                <rect x="0" y="0" width={vbWidth} height={vbHeight} fill="white" />
                {Array.from({ length: state.rows }, (_, r) =>
                  Array.from({ length: state.cols }, (_, c) => (
                    <circle
                      key={`${r}-${c}`}
                      cx={c * cellUnit + cellUnit / 2}
                      cy={r * cellUnit + cellUnit / 2}
                      r={cellUnit * 0.37}
                      fill="black"
                    />
                  ))
                )}
              </mask>
            </defs>
            <rect
              x="0"
              y="0"
              width={vbWidth}
              height={vbHeight}
              fill="var(--surface-elevated)"
              mask={`url(#${maskId})`}
            />
            {Array.from({ length: state.rows }, (_, r) =>
              Array.from({ length: state.cols }, (_, c) => (
                <circle
                  key={`ring-${r}-${c}`}
                  cx={c * cellUnit + cellUnit / 2}
                  cy={r * cellUnit + cellUnit / 2}
                  r={cellUnit * 0.37}
                  fill="none"
                  stroke="var(--border-strong)"
                  strokeWidth="2.2"
                />
              ))
            )}
            {strikeLine && (
              <>
                <line
                  x1={strikeLine.x1}
                  y1={strikeLine.y1}
                  x2={strikeLine.x2}
                  y2={strikeLine.y2}
                  stroke="var(--surface)"
                  strokeWidth="22"
                  strokeLinecap="round"
                  opacity="0.9"
                  className="animate-ink-strike"
                  style={{ animationDelay: '220ms' }}
                />
                <line
                  x1={strikeLine.x1}
                  y1={strikeLine.y1}
                  x2={strikeLine.x2}
                  y2={strikeLine.y2}
                  stroke={state.winnerSlot === 0 ? 'var(--p0)' : 'var(--p1)'}
                  strokeWidth="12"
                  strokeLinecap="round"
                  className="animate-ink-strike"
                  style={{ animationDelay: '220ms' }}
                />
              </>
            )}
          </svg>

          {/* Interactive Column Hit Targets */}
          <div
            className="absolute inset-0 grid"
            style={{ gridTemplateColumns: `repeat(${state.cols}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: state.cols }, (_, col) => {
              const dropRow = findDropRow(state.board, state.cols, state.rows, col);
              const playable = isMyTurn && dropRow !== -1;
              return (
                <button
                  key={col}
                  type="button"
                  disabled={!playable}
                  onMouseEnter={() => setHoverCol(col)}
                  onMouseLeave={() => setHoverCol((prev) => (prev === col ? null : prev))}
                  onFocus={() => setHoverCol(col)}
                  onBlur={() => setHoverCol((prev) => (prev === col ? null : prev))}
                  onClick={() => handleDrop(col)}
                  aria-label={`Thả xu vào cột ${col + 1}${dropRow === -1 ? ' (đã đầy)' : ''}`}
                  className="h-full w-full cursor-pointer disabled:cursor-default transition-colors"
                  style={{
                    backgroundColor:
                      playable && hoverCol === col ? 'var(--accent-soft)' : 'transparent',
                  }}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* Inline keyframes for bounce drop scaled by row depth */}
      <style>{`
        @keyframes c4Drop0 { from { transform: translateY(-130%); } to { transform: translateY(0); } }
        @keyframes c4Drop1 { from { transform: translateY(-230%); } to { transform: translateY(0); } }
        @keyframes c4Drop2 { from { transform: translateY(-330%); } to { transform: translateY(0); } }
        @keyframes c4Drop3 { from { transform: translateY(-430%); } to { transform: translateY(0); } }
        @keyframes c4Drop4 { from { transform: translateY(-530%); } to { transform: translateY(0); } }
        @keyframes c4Drop5 { from { transform: translateY(-630%); } to { transform: translateY(0); } }
        @keyframes c4Drop6 { from { transform: translateY(-730%); } to { transform: translateY(0); } }
      `}</style>
    </div>
  );
};
