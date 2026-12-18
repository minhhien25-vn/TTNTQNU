import React, { useEffect, useRef, useState } from 'react';
import type { MinesweeperGameState } from '../../game/minesweeper';
import { PLAYER_PALETTE, type RoomSnapshot, type UserProfile } from '../../game/types';
import { FlagSvg, MineSvg, PlayerShapeMarker } from '../SvgIcons';
import { Button, PaperCard } from '../UIPrimitives';
import { soundEngine } from '../../utils/sound';

export const MinesweeperView: React.FC<{
  room: RoomSnapshot;
  me: UserProfile;
  clockOffsetMs?: number;
  onAction: (payload: Record<string, unknown>) => void;
}> = ({ room, me, clockOffsetMs = 0, onAction }) => {
  const state = room.gameState as MinesweeperGameState;
  const myState = state.players[me.id];
  const [flagMode, setFlagMode] = useState(false);
  const [now, setNow] = useState(() => Date.now() + clockOffsetMs);
  const [shockwaveIdx, setShockwaveIdx] = useState<number | null>(null);
  const shockwaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevPenaltiesRef = useRef<number>(myState?.penalties ?? 0);

  // Reset local penalty tracker on rematch / new round
  useEffect(() => {
    prevPenaltiesRef.current = 0;
    setShockwaveIdx(null);
    if (shockwaveTimerRef.current) {
      clearTimeout(shockwaveTimerRef.current);
      shockwaveTimerRef.current = null;
    }
  }, [room.code, room.roundNumber]);

  useEffect(() => {
    return () => {
      if (shockwaveTimerRef.current) clearTimeout(shockwaveTimerRef.current);
    };
  }, []);

  const maxFrozenUntil = Object.values(state.players).reduce(
    (max, p) => (p.frozenUntil > max ? p.frozenUntil : max),
    0
  );

  useEffect(() => {
    const syncNow = () => Date.now() + clockOffsetMs;
    const current = syncNow();
    setNow(current);
    if (maxFrozenUntil <= current) return;
    const id = setInterval(() => {
      const next = syncNow();
      setNow(next);
      if (next >= maxFrozenUntil) {
        clearInterval(id);
      }
    }, 200);
    return () => clearInterval(id);
  }, [maxFrozenUntil, clockOffsetMs]);

  useEffect(() => {
    if (!myState) return;
    if (myState.penalties > prevPenaltiesRef.current) {
      prevPenaltiesRef.current = myState.penalties;
      soundEngine.playHit(true);
      if (myState.lastExplodedCell !== null) {
        setShockwaveIdx(myState.lastExplodedCell);
        if (shockwaveTimerRef.current) clearTimeout(shockwaveTimerRef.current);
        shockwaveTimerRef.current = setTimeout(() => {
          setShockwaveIdx(null);
          shockwaveTimerRef.current = null;
        }, 550);
      }
    }
  }, [myState?.penalties, myState?.lastExplodedCell]);

  if (!myState) return null;

  const isFrozen = now < myState.frozenUntil;
  const freezeRemainingSec = Math.max(0, Math.ceil((myState.frozenUntil - now) / 1000));
  const canInteract = room.status === 'playing' && !isFrozen && !myState.eliminated && !myState.finished;

  const handleCellPrimary = (index: number) => {
    if (!canInteract) return;
    if (myState.revealed[index]) {
      if (state.map.adjacent[index] > 0) {
        soundEngine.playPaperTap(1.1);
        onAction({ type: 'chord', index });
      }
      return;
    }
    if (flagMode) {
      soundEngine.playSoftClick();
      onAction({ type: 'flag', index });
    } else {
      if (myState.flagged[index]) return;
      soundEngine.playPaperTap(1);
      onAction({ type: 'reveal', index });
    }
  };

  const handleCellContext = (e: React.MouseEvent, index: number) => {
    e.preventDefault();
    if (!canInteract || myState.revealed[index]) return;
    soundEngine.playSoftClick();
    onAction({ type: 'flag', index });
  };

  const minesRemaining = Math.max(0, state.mines - myState.flagCount);

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 py-4 sm:py-6 animate-screen-in">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Opponent & Self live race progress */}
        <PaperCard className="lg:col-span-4 p-4 space-y-3 order-2 lg:order-1">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span>Tiến độ cùng bản đồ (Seed)</span>
            <span className="font-mono-num">
              {state.rows}×{state.cols} · {state.mines} mìn
            </span>
          </div>

          <div className="space-y-3">
            {room.players.map((p) => {
              const ps = state.players[p.id];
              if (!ps) return null;
              const frozen = now < ps.frozenUntil;
              const color = PLAYER_PALETTE[p.slotIndex % PLAYER_PALETTE.length].cssVar;

              return (
                <div key={p.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <PlayerShapeMarker slotIndex={p.slotIndex} size={10} />
                      <span className="font-semibold truncate" style={{ color: 'var(--text)' }}>
                        {p.nickname}
                        {p.id === me.id ? ' (Bạn)' : ''}
                      </span>
                    </div>
                    <div className="font-mono-num shrink-0 flex items-center gap-1.5">
                      {ps.eliminated ? (
                        <span style={{ color: 'var(--danger)' }}>Bị loại</span>
                      ) : frozen ? (
                        <span style={{ color: 'var(--warning)' }}>Đóng băng</span>
                      ) : (
                        <span style={{ color: 'var(--text)' }}>{ps.progressPct}%</span>
                      )}
                      <span style={{ color: 'var(--text-muted)' }}>· ⚑ {ps.flagCount}</span>
                    </div>
                  </div>
                  <div
                    className="h-2 w-full overflow-hidden border"
                    style={{
                      backgroundColor: 'var(--bg)',
                      borderColor: 'var(--border)',
                      borderRadius: '4px',
                    }}
                  >
                    <div
                      className="h-full transition-all duration-200"
                      style={{
                        width: `${ps.progressPct}%`,
                        backgroundColor: ps.eliminated ? 'var(--danger)' : color,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-3 border-t text-xs leading-relaxed" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
            Chuột trái mở ô, chuột phải cắm cờ (hoặc bấm nút Cắm cờ trên di động). Bấm vào ô số đã đủ cờ để mở nhanh ô xung quanh.
          </div>
        </PaperCard>

        {/* My Minesweeper Board */}
        <div className="lg:col-span-8 flex flex-col items-center gap-3 order-1 lg:order-2">
          {/* Top toolbar */}
          <div className="w-full max-w-[540px] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-4 text-sm font-mono-num">
              <span className="flex items-center gap-1.5" style={{ color: 'var(--text)' }}>
                <FlagSvg size={15} />
                <strong>{minesRemaining}</strong>
                <span className="text-xs font-sans" style={{ color: 'var(--text-muted)' }}>
                  mìn còn lại
                </span>
              </span>
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Đã mở <strong style={{ color: 'var(--text)' }}>{myState.progressPct}%</strong>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant={!flagMode ? 'primary' : 'secondary'}
                onClick={() => setFlagMode(false)}
                aria-pressed={!flagMode}
              >
                Mở ô
              </Button>
              <Button
                size="sm"
                variant={flagMode ? 'primary' : 'secondary'}
                onClick={() => setFlagMode(true)}
                aria-pressed={flagMode}
              >
                <FlagSvg size={13} color={flagMode ? 'var(--accent-ink-text)' : 'var(--danger)'} />
                Cắm cờ
              </Button>
            </div>
          </div>

          {isFrozen && (
            <div
              role="alert"
              className="w-full max-w-[540px] px-4 py-2.5 border text-sm font-medium flex items-center justify-between"
              style={{
                backgroundColor: 'var(--danger-soft)',
                borderColor: 'var(--danger)',
                color: 'var(--danger)',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              <span>Bạn vừa chạm mìn! Đang đóng băng phạt...</span>
              <span className="font-mono-num font-bold">{freezeRemainingSec}s</span>
            </div>
          )}

          {/* Grid container */}
          <div
            className="relative border p-1.5 select-none"
            style={{
              width: `min(94vw, 540px)`,
              aspectRatio: `${state.cols} / ${state.rows}`,
              backgroundColor: 'var(--surface)',
              borderColor: isFrozen ? 'var(--danger)' : 'var(--border-strong)',
              borderRadius: 'var(--radius)',
              boxShadow: 'var(--shadow)',
            }}
          >
            <div
              role="grid"
              aria-label={`Bàn dò mìn ${state.rows} nhân ${state.cols}`}
              className="grid w-full h-full gap-[2px]"
              style={{
                gridTemplateColumns: `repeat(${state.cols}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${state.rows}, minmax(0, 1fr))`,
              }}
            >
              {Array.from({ length: state.rows * state.cols }, (_, idx) => {
                const r = Math.floor(idx / state.cols);
                const c = idx % state.cols;
                const revealed = myState.revealed[idx];
                const flagged = myState.flagged[idx];
                const isMine = state.map.mineMask[idx];
                const adj = state.map.adjacent[idx];
                const showEndMine = room.status !== 'playing' && isMine && !revealed;
                const showShock = shockwaveIdx === idx;
                const numColor = adj >= 1 && adj <= 8 ? `var(--ms-${adj})` : 'var(--text)';

                const cellLabel = revealed
                  ? isMine
                    ? 'Mìn nổ'
                    : adj > 0
                      ? `Số ${adj}`
                      : 'Ô trống'
                  : showEndMine
                    ? 'Vị trí mìn'
                    : flagged
                      ? 'Đã cắm cờ'
                      : 'Chưa mở';

                return (
                  <button
                    key={idx}
                    type="button"
                    role="gridcell"
                    disabled={!canInteract}
                    onClick={() => handleCellPrimary(idx)}
                    onContextMenu={(e) => handleCellContext(e, idx)}
                    aria-label={`Hàng ${r + 1} cột ${c + 1}, ${cellLabel}`}
                    className="relative flex items-center justify-center font-mono-num font-bold transition-colors cursor-pointer disabled:cursor-default"
                    style={{
                      fontSize: state.cols >= 15 ? '11px' : state.cols >= 12 ? '13px' : '15px',
                      borderRadius: '3px',
                      backgroundColor: revealed
                        ? isMine
                          ? 'var(--danger-soft)'
                          : 'var(--paper-tile-opened)'
                        : showEndMine
                          ? flagged
                            ? 'var(--success-soft)'
                            : 'var(--danger-soft)'
                          : 'var(--paper-tile)',
                      boxShadow: revealed || showEndMine ? 'none' : 'var(--paper-tile-shadow)',
                      border: '1px solid var(--border)',
                      color: numColor,
                    }}
                  >
                    {showShock && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full border-2 pointer-events-none animate-shockwave"
                        style={{ borderColor: 'var(--danger)' }}
                      />
                    )}

                    {revealed ? (
                      isMine ? (
                        <MineSvg size={state.cols >= 15 ? 12 : 16} />
                      ) : adj > 0 ? (
                        adj
                      ) : null
                    ) : showEndMine ? (
                      <MineSvg
                        size={state.cols >= 15 ? 12 : 16}
                        color={flagged ? 'var(--success)' : 'var(--danger)'}
                      />
                    ) : flagged ? (
                      <FlagSvg size={state.cols >= 15 ? 11 : 14} />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
