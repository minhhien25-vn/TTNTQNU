import React, { useEffect, useRef, useState } from 'react';
import type { SnakeBattleState, SnakeDir } from '../../game/snake';
import { PLAYER_PALETTE, type RoomSnapshot, type UserProfile } from '../../game/types';
import { PlayerShapeMarker } from '../SvgIcons';
import { PaperCard } from '../UIPrimitives';
import { soundEngine } from '../../utils/sound';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react';

interface ShatterParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vrot: number;
  life: number;
  maxLife: number;
  color: string;
}

export const SnakeBattleView: React.FC<{
  room: RoomSnapshot;
  me: UserProfile;
  onAction: (payload: Record<string, unknown>) => void;
}> = ({ room, me, onAction }) => {
  const state = room.gameState as SnakeBattleState;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<SnakeBattleState>(state);
  const lastStateAtRef = useRef<number>(performance.now());
  const particlesRef = useRef<ShatterParticle[]>([]);
  const shakeEndRef = useRef<number>(0);
  const lastProcessedTickRef = useRef<number>(-1);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const [countdownLabel, setCountdownLabel] = useState<number>(3);
  const lastBeepRef = useRef<number>(-1);

  // Sync incoming state into ref without tearing down canvas RAF loop
  useEffect(() => {
    const prevTick = stateRef.current.tick;
    stateRef.current = state;
    if (state.tick !== prevTick) {
      lastStateAtRef.current = performance.now();
    }

    if (state.tick !== lastProcessedTickRef.current) {
      lastProcessedTickRef.current = state.tick;
      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      for (const ev of state.lastEvents) {
        if (ev.type === 'eat') {
          soundEngine.playPaperTap(1.25);
        } else if (ev.type === 'crash') {
          soundEngine.playHit(true);
          if (!reducedMotion) {
            shakeEndRef.current = performance.now() + 250;
            const style = getComputedStyle(document.documentElement);
            const color =
              style.getPropertyValue(`--p${ev.slotIndex % 8}`).trim() || '#DC2626';
            for (let i = 0; i < 16; i++) {
              const angle = (Math.PI * 2 * i) / 16 + Math.random() * 0.4;
              const speed = 1.4 + Math.random() * 3.4;
              particlesRef.current.push({
                x: ev.x + 0.5,
                y: ev.y + 0.5,
                vx: Math.cos(angle) * speed * 0.08,
                vy: Math.sin(angle) * speed * 0.08,
                size: 0.25 + Math.random() * 0.28,
                rot: Math.random() * Math.PI,
                vrot: (Math.random() - 0.5) * 0.25,
                life: 0,
                maxLife: 450 + Math.random() * 250,
                color,
              });
            }
          }
        }
      }
    }
  }, [state]);

  // Countdown tick indicator
  useEffect(() => {
    const id = setInterval(() => {
      const rem = Math.ceil((stateRef.current.countdownEnd - Date.now()) / 1000);
      setCountdownLabel(rem);
      if (rem >= 1 && rem <= 3 && rem !== lastBeepRef.current) {
        lastBeepRef.current = rem;
        soundEngine.playCountdownTick(false);
      } else if (rem <= 0 && lastBeepRef.current !== 0) {
        lastBeepRef.current = 0;
        soundEngine.playCountdownTick(true);
      }
    }, 90);
    return () => clearInterval(id);
  }, [room.roundNumber]);

  const sendDir = (dir: SnakeDir) => {
    onAction({ dir });
  };

  // Keyboard WASD / Arrows on window
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const map: Record<string, SnakeDir> = {
        ArrowUp: 'up',
        w: 'up',
        W: 'up',
        ArrowDown: 'down',
        s: 'down',
        S: 'down',
        ArrowLeft: 'left',
        a: 'left',
        A: 'left',
        ArrowRight: 'right',
        d: 'right',
        D: 'right',
      };
      const dir = map[e.key];
      if (dir) {
        e.preventDefault();
        sendDir(dir);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onAction]);

  // Mount 60fps requestAnimationFrame canvas renderer once
  useEffect(() => {
    let raf = 0;
    let lastFrameTime = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(50, now - lastFrameTime);
      lastFrameTime = now;

      const canvas = canvasRef.current;
      const st = stateRef.current;
      if (canvas && st) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const rect = canvas.getBoundingClientRect();
          const dpr = Math.min(2, window.devicePixelRatio || 1);
          const targetW = Math.max(240, Math.round(rect.width * dpr));
          const targetH = Math.max(240, Math.round(rect.height * dpr));
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }

          ctx.save();
          ctx.scale(dpr, dpr);
          const w = rect.width;
          const h = rect.height;

          // Read live theme CSS variables (so Light/Dark switch works seamlessly!)
          const css = getComputedStyle(document.documentElement);
          const bgColor = css.getPropertyValue('--surface').trim() || '#FFFFFF';
          const dotColor = css.getPropertyValue('--grid-dot').trim() || 'rgba(24,24,27,0.14)';
          const textColor = css.getPropertyValue('--text').trim() || '#18181B';
          const paletteHex = Array.from({ length: 8 }, (_, idx) =>
            css.getPropertyValue(`--p${idx}`).trim() || '#1D4ED8'
          );

          // Screen shake (250ms decaying)
          if (now < shakeEndRef.current) {
            const intensity = ((shakeEndRef.current - now) / 250) * 5;
            ctx.translate((Math.random() - 0.5) * intensity * 2, (Math.random() - 0.5) * intensity * 2);
          }

          // Clear paper surface
          ctx.fillStyle = bgColor;
          ctx.fillRect(0, 0, w, h);

          const cellW = w / st.cols;
          const cellH = h / st.rows;

          // Draw subtle paper dot-grid
          ctx.fillStyle = dotColor;
          for (let gx = 1; gx < st.cols; gx++) {
            for (let gy = 1; gy < st.rows; gy++) {
              ctx.fillRect(gx * cellW - 0.75, gy * cellH - 0.75, 1.5, 1.5);
            }
          }

          // Interpolation factor between ticks
          const interp = st.started
            ? Math.max(0, Math.min(1, (now - lastStateAtRef.current) / Math.max(40, st.tickMs)))
            : 1;

          // Draw food items (Arena mode)
          for (const f of st.food) {
            const cx = (f.x + 0.5) * cellW;
            const cy = (f.y + 0.5) * cellH;
            const r = Math.min(cellW, cellH) * 0.34;
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(Math.PI / 4);
            ctx.fillStyle = textColor;
            ctx.fillRect(-r, -r, r * 2, r * 2);
            ctx.strokeStyle = bgColor;
            ctx.lineWidth = 1.5;
            ctx.strokeRect(-r * 0.55, -r * 0.55, r * 1.1, r * 1.1);
            ctx.restore();
          }

          // Draw snakes
          for (const snake of Object.values(st.snakes)) {
            if (!snake.alive) continue;
            const color = paletteHex[snake.slotIndex % 8];
            const len = snake.body.length;

            // Body segments (tail to neck) with subtle tapering opacity
            for (let i = len - 1; i >= 1; i--) {
              const seg = snake.body[i];
              const alpha = 0.38 + 0.58 * (1 - i / Math.max(1, len));
              ctx.globalAlpha = alpha;
              ctx.fillStyle = color;
              const pad = cellW * 0.12;
              ctx.beginPath();
              ctx.roundRect(
                seg.x * cellW + pad,
                seg.y * cellH + pad,
                cellW - pad * 2,
                cellH - pad * 2,
                3
              );
              ctx.fill();
            }

            // Interpolated head
            ctx.globalAlpha = 1;
            const head = snake.body[0];
            const prev = snake.prevHead ?? head;
            const hx = prev.x + (head.x - prev.x) * interp;
            const hy = prev.y + (head.y - prev.y) * interp;

            ctx.fillStyle = color;
            const hPad = cellW * 0.05;
            ctx.beginPath();
            ctx.roundRect(
              hx * cellW + hPad,
              hy * cellH + hPad,
              cellW - hPad * 2,
              cellH - hPad * 2,
              4
            );
            ctx.fill();

            // Outline for player's own snake
            if (snake.playerId === me.id) {
              ctx.strokeStyle = textColor;
              ctx.lineWidth = 1.6;
              ctx.stroke();
            }

            // Directional eyes
            const cx = (hx + 0.5) * cellW;
            const cy = (hy + 0.5) * cellH;
            const eyeOffset = cellW * 0.2;
            const eyeShift = cellW * 0.18;
            let e1x = cx;
            let e1y = cy;
            let e2x = cx;
            let e2y = cy;
            if (snake.dir === 'right') {
              e1x = cx + eyeShift; e1y = cy - eyeOffset;
              e2x = cx + eyeShift; e2y = cy + eyeOffset;
            } else if (snake.dir === 'left') {
              e1x = cx - eyeShift; e1y = cy - eyeOffset;
              e2x = cx - eyeShift; e2y = cy + eyeOffset;
            } else if (snake.dir === 'up') {
              e1x = cx - eyeOffset; e1y = cy - eyeShift;
              e2x = cx + eyeOffset; e2y = cy - eyeShift;
            } else {
              e1x = cx - eyeOffset; e1y = cy + eyeShift;
              e2x = cx + eyeOffset; e2y = cy + eyeShift;
            }
            ctx.fillStyle = bgColor;
            const eyeR = Math.max(1.6, cellW * 0.115);
            const eyeStyle = snake.slotIndex % 4;
            if (eyeStyle === 0) {
              // Round dot eyes
              ctx.beginPath();
              ctx.arc(e1x, e1y, eyeR, 0, Math.PI * 2);
              ctx.arc(e2x, e2y, eyeR, 0, Math.PI * 2);
              ctx.fill();
            } else if (eyeStyle === 1) {
              // Crisp square eyes
              const s = eyeR * 1.9;
              ctx.fillRect(e1x - s / 2, e1y - s / 2, s, s);
              ctx.fillRect(e2x - s / 2, e2y - s / 2, s, s);
            } else if (eyeStyle === 2) {
              // Diamond eyes
              for (const [ex, ey] of [[e1x, e1y], [e2x, e2y]]) {
                ctx.beginPath();
                ctx.moveTo(ex, ey - eyeR * 1.2);
                ctx.lineTo(ex + eyeR * 1.2, ey);
                ctx.lineTo(ex, ey + eyeR * 1.2);
                ctx.lineTo(ex - eyeR * 1.2, ey);
                ctx.closePath();
                ctx.fill();
              }
            } else {
              // Visor bar + pupil
              ctx.strokeStyle = bgColor;
              ctx.lineWidth = Math.max(1.5, cellW * 0.1);
              ctx.beginPath();
              ctx.moveTo(e1x, e1y);
              ctx.lineTo(e2x, e2y);
              ctx.stroke();
            }

            // During countdown, draw directional launch arrow in front of MY snake
            if (!st.started && snake.playerId === me.id) {
              const dirVec =
                snake.dir === 'right'
                  ? { x: 1, y: 0 }
                  : snake.dir === 'left'
                    ? { x: -1, y: 0 }
                    : snake.dir === 'up'
                      ? { x: 0, y: -1 }
                      : { x: 0, y: 1 };
              const ax = (head.x + 0.5 + dirVec.x * 1.6) * cellW;
              const ay = (head.y + 0.5 + dirVec.y * 1.6) * cellH;
              ctx.strokeStyle = color;
              ctx.lineWidth = 2.4;
              ctx.beginPath();
              ctx.moveTo(cx + dirVec.x * cellW * 0.6, cy + dirVec.y * cellH * 0.6);
              ctx.lineTo(ax, ay);
              ctx.stroke();

              ctx.fillStyle = color;
              ctx.beginPath();
              ctx.arc(ax, ay, 3.2, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          // Update & draw geometric shatter particles
          const aliveParticles: ShatterParticle[] = [];
          for (const p of particlesRef.current) {
            p.life += dt;
            if (p.life >= p.maxLife) continue;
            p.x += p.vx * (dt / 16);
            p.y += p.vy * (dt / 16);
            p.rot += p.vrot;
            const alpha = 1 - p.life / p.maxLife;
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.translate(p.x * cellW, p.y * cellH);
            ctx.rotate(p.rot);
            ctx.fillStyle = p.color;
            const sz = p.size * cellW;
            ctx.fillRect(-sz / 2, -sz / 2, sz, sz);
            ctx.restore();
            aliveParticles.push(p);
          }
          particlesRef.current = aliveParticles;

          ctx.restore();
        }
      }

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [me.id]);

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 py-4 sm:py-5 animate-screen-in">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Arena Canvas */}
        <div className="lg:col-span-8 flex flex-col items-center gap-3">
          <div
            className="relative border overflow-hidden select-none"
            style={{
              width: 'min(92vw, 64vh)',
              aspectRatio: '1 / 1',
              borderColor: 'var(--border-strong)',
              borderRadius: 'var(--radius)',
              boxShadow: 'var(--shadow)',
              touchAction: 'none',
            }}
            onTouchStart={(e) => {
              const t = e.touches[0];
              touchStartRef.current = { x: t.clientX, y: t.clientY };
            }}
            onTouchEnd={(e) => {
              if (!touchStartRef.current) return;
              const t = e.changedTouches[0];
              const dx = t.clientX - touchStartRef.current.x;
              const dy = t.clientY - touchStartRef.current.y;
              touchStartRef.current = null;
              if (Math.hypot(dx, dy) < 22) return;
              if (Math.abs(dx) > Math.abs(dy)) {
                sendDir(dx > 0 ? 'right' : 'left');
              } else {
                sendDir(dy > 0 ? 'down' : 'up');
              }
            }}
          >
            <canvas
              ref={canvasRef}
              data-testid="snake-arena-canvas"
              className="w-full h-full block"
            />

            {countdownLabel > 0 && (
              <div
                className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none"
                style={{ backgroundColor: 'rgba(18, 18, 20, 0.14)' }}
              >
                <div
                  className="px-6 py-4 border text-center"
                  style={{
                    backgroundColor: 'var(--surface)',
                    borderColor: 'var(--border-strong)',
                    borderRadius: 'var(--radius)',
                    boxShadow: 'var(--shadow-modal)',
                  }}
                >
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {state.mode === 'tron' ? 'Tron Classic' : 'Snake Arena'} · Bắt đầu sau
                  </div>
                  <div className="font-mono-num text-4xl font-bold mt-1" style={{ color: 'var(--text)' }}>
                    {countdownLabel}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="text-xs text-center" style={{ color: 'var(--text-muted)' }}>
            Điều khiển: Phím mũi tên / WASD · Vuốt hoặc dùng phím ảo trên di động
          </div>

          {/* Mobile D-Pad */}
          <div className="grid grid-cols-3 gap-1.5 w-36 sm:hidden" aria-label="Phím điều hướng ảo">
            <div />
            <button
              type="button"
              onClick={() => sendDir('up')}
              aria-label="Đi lên"
              className="h-11 border flex items-center justify-center cursor-pointer active:scale-95"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border-strong)',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              <ArrowUp size={18} />
            </button>
            <div />
            <button
              type="button"
              onClick={() => sendDir('left')}
              aria-label="Rẽ trái"
              className="h-11 border flex items-center justify-center cursor-pointer active:scale-95"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border-strong)',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              <ArrowLeft size={18} />
            </button>
            <button
              type="button"
              onClick={() => sendDir('down')}
              aria-label="Đi xuống"
              className="h-11 border flex items-center justify-center cursor-pointer active:scale-95"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border-strong)',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              <ArrowDown size={18} />
            </button>
            <button
              type="button"
              onClick={() => sendDir('right')}
              aria-label="Rẽ phải"
              className="h-11 border flex items-center justify-center cursor-pointer active:scale-95"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border-strong)',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              <ArrowRight size={18} />
            </button>
          </div>
        </div>

        {/* Live Players Status Panel */}
        <PaperCard className="lg:col-span-4 p-4 space-y-3">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span>Đấu trường ({state.cols}×{state.rows})</span>
            <span>{state.mode === 'tron' ? 'Tron Classic' : `Mục tiêu ${state.targetScore} điểm`}</span>
          </div>

          <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
            {room.players.map((p) => {
              const s = state.snakes[p.id];
              const alive = s?.alive ?? false;
              const color = PLAYER_PALETTE[p.slotIndex % PLAYER_PALETTE.length].cssVar;

              return (
                <div
                  key={p.id}
                  className="py-2.5 flex items-center justify-between gap-2 text-xs"
                  style={{ borderColor: 'var(--border)', opacity: alive ? 1 : 0.5 }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <PlayerShapeMarker slotIndex={p.slotIndex} size={11} />
                    <span className="font-semibold truncate" style={{ color: 'var(--text)' }}>
                      {p.nickname}
                      {p.id === me.id ? ' (Bạn)' : ''}
                    </span>
                  </div>
                  <div className="font-mono-num shrink-0 flex items-center gap-2">
                    <span style={{ color: alive ? color : 'var(--danger)' }}>
                      {alive ? 'Sống' : 'Loại'}
                    </span>
                    <span style={{ color: 'var(--text-muted)' }}>·</span>
                    <span style={{ color: 'var(--text)' }}>{s?.score ?? 0}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </PaperCard>
      </div>
    </div>
  );
};
