import React, { useEffect, useRef, useState } from 'react';
import {
  PLAYER_PALETTE,
  QUICK_REACTIONS,
  type ReactionEvent,
  type UserProfile,
} from '../game/types';
import type { AppSettings, ThemeMode } from '../utils/storage';
import { GeometricAvatar, BrandLogoMark } from './SvgIcons';
import { LogOut, Moon, Sun, Volume2, VolumeX, X } from 'lucide-react';
import { soundEngine } from '../utils/sound';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  className = '',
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
      onClick={(e) => {
        soundEngine.playSoftClick();
        onClick?.(e);
      }}
      style={{ ...variantStyle, borderRadius: 'var(--radius-sm)' }}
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
        className={`w-full ${maxWidthClass} border animate-screen-in p-6`}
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
}> = ({ deadline, totalSec, active, label }) => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [active]);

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

export const HealthBarWithGhost: React.FC<{
  hp: number;
  maxHp: number;
  slotIndex: number;
  damageNumber?: number;
  damageKey?: number;
  alignRight?: boolean;
}> = ({ hp, maxHp, slotIndex, damageNumber = 0, damageKey = 0, alignRight = false }) => {
  const [ghostHp, setGhostHp] = useState(hp);
  const pct = Math.max(0, Math.min(100, (hp / Math.max(1, maxHp)) * 100));
  const ghostPct = Math.max(pct, Math.min(100, (ghostHp / Math.max(1, maxHp)) * 100));
  const color = PLAYER_PALETTE[slotIndex % PLAYER_PALETTE.length].cssVar;

  useEffect(() => {
    const t = setTimeout(() => setGhostHp(hp), 380);
    return () => clearTimeout(t);
  }, [hp]);

  return (
    <div className="relative w-full">
      <div
        className="relative w-full h-3 overflow-hidden border"
        style={{
          backgroundColor: 'var(--surface-elevated)',
          borderColor: 'var(--border)',
          borderRadius: '4px',
        }}
      >
        <div
          className={`absolute inset-y-0 transition-all duration-500 ${alignRight ? 'right-0' : 'left-0'}`}
          style={{
            width: `${ghostPct}%`,
            backgroundColor: 'var(--danger)',
            opacity: 0.38,
          }}
        />
        <div
          className={`absolute inset-y-0 transition-all duration-200 ${alignRight ? 'right-0' : 'left-0'}`}
          style={{
            width: `${pct}%`,
            backgroundColor: hp <= 25 ? 'var(--danger)' : color,
          }}
        />
      </div>
      {damageNumber > 0 && damageKey > 0 && (
        <span
          key={damageKey}
          className={`absolute -top-6 font-mono-num text-sm font-bold pointer-events-none animate-float-damage ${alignRight ? 'left-0' : 'right-0'}`}
          style={{ color: 'var(--danger)' }}
        >
          -{damageNumber}
        </span>
      )}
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
            {theme === 'light' ? 'Đang dùng Giấy Sáng (Light)' : 'Đang dùng Giấy Tối (Dark)'}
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

export const AuthScreen: React.FC<{
  onAuthenticated: (token: string, user: UserProfile) => void;
}> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const switchMode = (next: 'login' | 'register') => {
    soundEngine.playSoftClick();
    setMode(next);
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanedUser = username.trim();
    if (cleanedUser.length < 3) {
      setError('Tên đăng nhập phải tối thiểu 3 ký tự.');
      return;
    }
    if (password.length < 6) {
      setError('Mật khẩu phải tối thiểu 6 ký tự.');
      return;
    }
    if (mode === 'register' && password !== confirmPassword) {
      setError('Mật khẩu nhập lại không khớp.');
      return;
    }

    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body =
        mode === 'login'
          ? { username: cleanedUser, password }
          : { username: cleanedUser, password, confirmPassword };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        user?: UserProfile;
        error?: string;
      };
      if (!res.ok || !data.token || !data.user) {
        setError(data.error || 'Không thể xác thực. Vui lòng thử lại.');
        return;
      }
      onAuthenticated(data.token, data.user);
    } catch {
      setError('Không thể kết nối máy chủ. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex-1 flex items-center justify-center px-4 py-10 animate-screen-in">
      <PaperCard className="w-full max-w-md p-6 sm:p-8 space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center gap-2.5">
            <BrandLogoMark size={26} />
            <span className="font-display text-2xl font-bold tracking-tight" style={{ color: 'var(--text)' }}>
              Sân Giấy
            </span>
          </div>
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
            {mode === 'login'
              ? 'Đăng nhập tài khoản để vào đấu trường trực tuyến.'
              : 'Tạo tài khoản mới chỉ trong vài giây.'}
          </p>
        </div>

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
            onClick={() => switchMode('login')}
            className="py-2 text-xs font-semibold cursor-pointer transition-colors"
            style={{
              backgroundColor: mode === 'login' ? 'var(--surface)' : 'transparent',
              color: mode === 'login' ? 'var(--text)' : 'var(--text-muted)',
              borderRadius: '4px',
            }}
          >
            Đăng nhập
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            className="py-2 text-xs font-semibold cursor-pointer transition-colors"
            style={{
              backgroundColor: mode === 'register' ? 'var(--surface)' : 'transparent',
              color: mode === 'register' ? 'var(--text)' : 'var(--text-muted)',
              borderRadius: '4px',
            }}
          >
            Đăng ký
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="auth-username"
              className="block text-xs font-semibold mb-1.5"
              style={{ color: 'var(--text)' }}
            >
              Tên đăng nhập
            </label>
            <input
              id="auth-username"
              type="text"
              autoFocus
              autoComplete="username"
              maxLength={20}
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                if (error) setError('');
              }}
              placeholder="Ví dụ: minh_caro"
              className="w-full px-3.5 py-2.5 text-sm border"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text)',
                borderRadius: 'var(--radius-sm)',
              }}
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="block text-xs font-semibold mb-1.5"
              style={{ color: 'var(--text)' }}
            >
              Mật khẩu
            </label>
            <input
              id="auth-password"
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              maxLength={64}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError('');
              }}
              placeholder="Tối thiểu 6 ký tự"
              className="w-full px-3.5 py-2.5 text-sm border"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text)',
                borderRadius: 'var(--radius-sm)',
              }}
            />
          </div>

          {mode === 'register' && (
            <div>
              <label
                htmlFor="auth-confirm-password"
                className="block text-xs font-semibold mb-1.5"
                style={{ color: 'var(--text)' }}
              >
                Nhập lại mật khẩu
              </label>
              <input
                id="auth-confirm-password"
                type="password"
                autoComplete="new-password"
                maxLength={64}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Nhập lại mật khẩu phía trên"
                className="w-full px-3.5 py-2.5 text-sm border"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text)',
                  borderRadius: 'var(--radius-sm)',
                }}
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="px-3 py-2 text-xs border"
              style={{
                backgroundColor: 'var(--danger-soft)',
                borderColor: 'var(--danger)',
                color: 'var(--danger)',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              {error}
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            className="w-full"
            disabled={loading}
            data-start="true"
          >
            {loading
              ? 'Đang xử lý...'
              : mode === 'login'
                ? 'Đăng nhập'
                : 'Đăng ký tài khoản'}
          </Button>
        </form>
      </PaperCard>
    </main>
  );
};

export const ProfileModal: React.FC<{
  open: boolean;
  initialProfile: UserProfile | null;
  canClose: boolean;
  onClose?: () => void;
  onSave: (nickname: string, avatarId: number) => void;
  onLogout?: () => void;
}> = ({ open, initialProfile, canClose, onClose, onSave, onLogout }) => {
  const [nickname, setNickname] = useState(initialProfile?.nickname ?? '');
  const [avatarId, setAvatarId] = useState(initialProfile?.avatarId ?? 0);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setNickname(initialProfile?.nickname ?? '');
      setAvatarId(initialProfile?.avatarId ?? 0);
      setError('');
    }
  }, [open, initialProfile]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nickname.trim();
    if (cleaned.length < 2) {
      setError('Vui lòng nhập biệt danh tối thiểu 2 ký tự.');
      return;
    }
    onSave(cleaned.slice(0, 20), avatarId);
  };

  return (
    <Modal
      open={open}
      title={initialProfile ? 'Hồ sơ người chơi' : 'Chào mừng đến Sân Giấy'}
      onClose={canClose ? onClose : undefined}
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <p className="text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          Nhập biệt danh và chọn biểu tượng hình học của bạn để vào đấu trường trực tuyến ngay lập tức.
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
            <Button type="submit" variant="primary" size="md" data-start="true">
              {initialProfile ? 'Lưu thay đổi' : 'Vào Đấu Trường'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
};
