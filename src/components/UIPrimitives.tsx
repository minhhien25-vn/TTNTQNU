import React, { useEffect, useRef, useState } from 'react';
import {
  PLAYER_PALETTE,
  QUICK_REACTIONS,
  type ReactionEvent,
} from '../game/types';
import { X } from 'lucide-react';
import { soundEngine } from '../utils/sound';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  type = 'button',
  className = '',
  style,
  children,
  onClick,
  ...rest
}) => {
  const sizeClass =
    size === 'sm'
      ? 'px-3 py-1.5 text-xs min-h-[34px]'
      : size === 'lg'
        ? 'px-6 py-3 text-sm min-h-[46px]'
        : 'px-4 py-2 text-sm min-h-[40px]';

  const variantStyle: React.CSSProperties =
    variant === 'primary'
      ? {
          backgroundColor: 'var(--accent-ink)',
          color: 'var(--accent-ink-text)',
          borderColor: 'var(--accent-ink)',
        }
      : variant === 'danger'
        ? {
            backgroundColor: 'var(--danger)',
            color: '#FFFFFF',
            borderColor: 'var(--danger)',
          }
        : variant === 'ghost'
          ? {
              backgroundColor: 'transparent',
              color: 'var(--text)',
              borderColor: 'transparent',
            }
          : {
              backgroundColor: 'var(--surface)',
              color: 'var(--text)',
              borderColor: 'var(--border)',
            };

  return (
    <button
      {...rest}
      type={type}
      onClick={(e) => {
        soundEngine.playSoftClick();
        onClick?.(e);
      }}
      style={{ ...variantStyle, borderRadius: 'var(--radius-sm)', ...style }}
      className={`inline-flex items-center justify-center gap-2 font-medium border whitespace-nowrap shrink-0 cursor-pointer transition-all duration-150 hover:opacity-90 active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed ${sizeClass} ${className}`}
    >
      {children}
    </button>
  );
};

export const PaperCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  elevated?: boolean;
}> = ({ children, className = '', elevated = false }) => (
  <div
    style={{
      backgroundColor: elevated ? 'var(--surface-elevated)' : 'var(--surface)',
      borderColor: 'var(--border)',
      borderRadius: 'var(--radius)',
      boxShadow: elevated ? 'none' : 'var(--shadow)',
    }}
    className={`border ${className}`}
  >
    {children}
  </div>
);

export const Modal: React.FC<{
  open: boolean;
  title: string;
  onClose?: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}> = ({ open, title, onClose, children, maxWidthClass = 'max-w-md' }) => {
  useEffect(() => {
    if (!open || !onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(18, 18, 20, 0.48)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidthClass} max-h-[90dvh] overflow-y-auto border animate-screen-in p-6`}
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--border)',
          borderRadius: 'var(--radius-lg)',
          boxShadow: 'var(--shadow-modal)',
        }}
      >
        <div className="flex items-center justify-between gap-4 mb-5">
          <h2 className="text-lg font-bold tracking-tight" style={{ color: 'var(--text)' }}>
            {title}
          </h2>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng hộp thoại"
              className="w-9 h-9 flex items-center justify-center border cursor-pointer transition-colors hover:opacity-80"
              style={{
                borderColor: 'var(--border)',
                borderRadius: 'var(--radius-sm)',
                color: 'var(--text-muted)',
              }}
            >
              <X size={16} />
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
};

export const TurnTimerBar: React.FC<{
  deadline: number;
  totalSec: number;
  active: boolean;
  label?: string;
  clockOffsetMs?: number;
}> = ({ deadline, totalSec, active, label, clockOffsetMs = 0 }) => {
  const [now, setNow] = useState(() => Date.now() + clockOffsetMs);

  useEffect(() => {
    setNow(Date.now() + clockOffsetMs);
    if (!active) return;
    const id = setInterval(() => setNow(Date.now() + clockOffsetMs), 100);
    return () => clearInterval(id);
  }, [active, clockOffsetMs]);

  const remainingMs = Math.max(0, deadline - now);
  const ratio = Math.max(0, Math.min(1, remainingMs / Math.max(1000, totalSec * 1000)));
  const secDisplay = Math.ceil(remainingMs / 1000);

  const barColor =
    ratio > 0.45 ? 'var(--accent-ink)' : ratio > 0.22 ? 'var(--warning)' : 'var(--danger)';

  return (
    <div className="w-full" aria-live="off">
      <div className="flex items-center justify-between text-xs mb-1.5" style={{ color: 'var(--text-muted)' }}>
        <span>{label || 'Thời gian lượt'}</span>
        <span
          className="font-mono-num font-semibold"
          style={{ color: ratio <= 0.22 ? 'var(--danger)' : 'var(--text)' }}
        >
          {secDisplay}s
        </span>
      </div>
      <div
        className="w-full h-1.5 overflow-hidden"
        style={{ backgroundColor: 'var(--surface-elevated)', borderRadius: '999px' }}
      >
        <div
          className="h-full origin-left transition-transform duration-100"
          style={{
            backgroundColor: barColor,
            transform: `scaleX(${ratio})`,
          }}
        />
      </div>
    </div>
  );
};

export const ConfettiCanvas: React.FC<{ active: boolean }> = ({ active }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!active) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);

    const style = getComputedStyle(document.documentElement);
    const colors = [
      style.getPropertyValue('--p0').trim() || '#1D4ED8',
      style.getPropertyValue('--p1').trim() || '#DC2626',
      style.getPropertyValue('--p2').trim() || '#047857',
      style.getPropertyValue('--text').trim() || '#18181B',
      style.getPropertyValue('--border-strong').trim() || '#C9C5BC',
    ];

    const pieces = Array.from({ length: 58 }, () => ({
      x: w * (0.15 + Math.random() * 0.7),
      y: h * (0.1 + Math.random() * 0.25),
      vx: (Math.random() - 0.5) * 7,
      vy: -3 - Math.random() * 5.5,
      size: 4 + Math.random() * 5,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.2,
      color: colors[Math.floor(Math.random() * colors.length)],
      shape: Math.floor(Math.random() * 3),
    }));

    const startTime = performance.now();
    let raf = 0;

    const frame = (now: number) => {
      const elapsed = now - startTime;
      if (elapsed > 3000) {
        ctx.clearRect(0, 0, w, h);
        return;
      }
      ctx.clearRect(0, 0, w, h);
      const fade = elapsed > 2200 ? Math.max(0, 1 - (elapsed - 2200) / 800) : 1;

      for (const p of pieces) {
        p.vy += 0.16;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vrot;
        ctx.save();
        ctx.globalAlpha = fade * 0.9;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.shape === 0) {
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
        } else if (p.shape === 1) {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.45, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.moveTo(0, -p.size * 0.6);
          ctx.lineTo(p.size * 0.55, p.size * 0.5);
          ctx.lineTo(-p.size * 0.55, p.size * 0.5);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [active]);

  if (!active) return null;
  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-50 w-full h-full"
    />
  );
};

export const QuickReactionBar: React.FC<{
  onSend: (label: string) => void;
}> = ({ onSend }) => (
  <div className="flex flex-wrap items-center justify-center gap-1.5">
    {QUICK_REACTIONS.map((r) => (
      <button
        key={r.id}
        type="button"
        onClick={() => {
          soundEngine.playSoftClick();
          onSend(r.label);
        }}
        className="px-2.5 py-1 text-xs font-medium border cursor-pointer transition-colors hover:opacity-80 whitespace-nowrap"
        style={{
          backgroundColor: 'var(--surface-elevated)',
          borderColor: 'var(--border)',
          color: 'var(--text)',
          borderRadius: 'var(--radius-sm)',
        }}
      >
        {r.label}
      </button>
    ))}
  </div>
);

export const ReactionToastLayer: React.FC<{ reactions: ReactionEvent[] }> = ({ reactions }) => {
  if (reactions.length === 0) return null;
  return (
    <div
      className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-2 pointer-events-none"
      aria-live="polite"
    >
      {reactions.slice(-4).map((r) => (
        <div
          key={r.id}
          className="px-3 py-1.5 border text-xs font-medium animate-reaction flex items-center gap-2"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text)',
            borderRadius: 'var(--radius-sm)',
            boxShadow: 'var(--shadow)',
          }}
        >
          <span
            className="font-semibold"
            style={{ color: PLAYER_PALETTE[r.slotIndex % PLAYER_PALETTE.length].cssVar }}
          >
            {r.nickname}
          </span>
          <span style={{ color: 'var(--text-muted)' }}>·</span>
          <span>{r.label}</span>
        </div>
      ))}
    </div>
  );
};
