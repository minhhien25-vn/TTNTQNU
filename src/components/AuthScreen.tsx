import React, { useState } from 'react';
import type { UserProfile } from '../game/types';
import { soundEngine } from '../utils/sound';
import { BrandLogoMark } from './SvgIcons';
import { Button, PaperCard } from './UIPrimitives';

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
            {loading ? 'Đang xử lý...' : mode === 'login' ? 'Đăng nhập' : 'Đăng ký tài khoản'}
          </Button>
        </form>
      </PaperCard>
    </main>
  );
};
