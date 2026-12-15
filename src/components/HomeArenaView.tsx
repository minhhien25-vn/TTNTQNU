import React, { useState } from 'react';
import { GAME_CATALOG, type GameCatalogItem } from '../game/types';
import type { OnlineStats } from '../game/protocol';
import { soundEngine } from '../utils/sound';
import { GameIcon } from './SvgIcons';
import { Button } from './UIPrimitives';
import { ArrowRight } from 'lucide-react';

export const HomeArenaView: React.FC<{
  onlineStats: OnlineStats;
  onSelectGame: (game: GameCatalogItem) => void;
  onJoinCode: (code: string) => void;
  onOpenUsersDirectory: () => void;
}> = ({ onlineStats, onSelectGame, onJoinCode, onOpenUsersDirectory }) => {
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
            Ghép trận thời gian thực, mở phòng riêng mời bạn bè qua mã 4 số hoặc rèn luyện tức thì cùng máy AI 3 cấp độ.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                soundEngine.playSoftClick();
                onOpenUsersDirectory();
              }}
              aria-label="Xem danh sách người đang trực tuyến và tài khoản đã đăng ký"
              className="inline-flex items-center gap-2 px-3 py-1.5 border cursor-pointer transition-all hover:opacity-85 active:scale-[0.98]"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border-strong)',
                borderRadius: '999px',
                color: 'var(--text)',
              }}
            >
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: 'var(--success)' }}
              />
              <span className="font-mono-num font-semibold">
                {onlineStats.total} người đang trực tuyến
              </span>
            </button>
          </div>
        </div>

        <form onSubmit={handleJoinSubmit} className="flex items-center gap-2 shrink-0 w-full lg:w-auto">
          <label htmlFor="home-room-code" className="sr-only">
            Nhập mã phòng 4 số
          </label>
          <input
            id="home-room-code"
            type="text"
            inputMode="numeric"
            value={joinInput}
            onChange={(e) => setJoinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder="Mã phòng (1234)"
            maxLength={4}
            className="flex-1 lg:w-52 px-3.5 py-2.5 text-sm font-mono-num placeholder:font-sans border"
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
