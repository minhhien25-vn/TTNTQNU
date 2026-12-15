import React, { useEffect, useRef, useState } from 'react';
import type { TypingRaceState } from '../../game/typing';
import { PLAYER_PALETTE, type RoomSnapshot, type UserProfile } from '../../game/types';
import { GeometricAvatar, PlayerShapeMarker } from '../SvgIcons';
import { PaperCard } from '../UIPrimitives';
import { soundEngine } from '../../utils/sound';

export const TypingRaceView: React.FC<{
  room: RoomSnapshot;
  me: UserProfile;
  clockOffsetMs?: number;
  onAction: (payload: Record<string, unknown>) => void;
}> = ({ room, me, clockOffsetMs = 0, onAction }) => {
  const state = room.gameState as TypingRaceState;
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [typed, setTyped] = useState('');
  const [totalKeystrokes, setTotalKeystrokes] = useState(0);
  const [errorCount, setErrorCount] = useState(0);
  const [shakeError, setShakeError] = useState(false);
  const shakeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [now, setNow] = useState(() => Date.now() + clockOffsetMs);
  const lastCountdownBeepRef = useRef<number>(-1);

  useEffect(() => {
    return () => {
      if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
    };
  }, []);

  // Reset local typing state on new round & focus input immediately
  useEffect(() => {
    setTyped('');
    setTotalKeystrokes(0);
    setErrorCount(0);
    lastCountdownBeepRef.current = -1;
    inputRef.current?.focus();
  }, [room.roundNumber, state.text]);

  // Countdown tick (synchronized with server clock offset)
  useEffect(() => {
    const id = setInterval(() => {
      const t = Date.now() + clockOffsetMs;
      setNow(t);
      const rem = Math.ceil((state.countdownEnd - t) / 1000);
      if (rem >= 1 && rem <= 3 && rem !== lastCountdownBeepRef.current) {
        lastCountdownBeepRef.current = rem;
        soundEngine.playCountdownTick(false);
      } else if (rem <= 0 && lastCountdownBeepRef.current !== 0) {
        lastCountdownBeepRef.current = 0;
        soundEngine.playCountdownTick(true);
      }
    }, 80);
    return () => clearInterval(id);
  }, [state.countdownEnd, clockOffsetMs]);

  const countdownSec = Math.ceil((state.countdownEnd - now) / 1000);
  const isStarted = countdownSec <= 0;

  // Ensure input stays focused both on start and if user starts typing anywhere on the page
  useEffect(() => {
    if (room.status === 'playing') {
      inputRef.current?.focus();
    }
  }, [isStarted, room.status]);

  useEffect(() => {
    if (room.status !== 'playing') return;
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.activeElement === inputRef.current) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.key.length === 1 || e.key === 'Backspace') {
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [room.status]);

  // Compute longest matching prefix against target passage
  let correctPrefix = 0;
  while (
    correctPrefix < typed.length &&
    correctPrefix < state.text.length &&
    typed[correctPrefix] === state.text[correctPrefix]
  ) {
    correctPrefix++;
  }
  const hasMismatch = typed.length > correctPrefix;

  const applyTypedValue = (nextVal: string) => {
    if (!isStarted || room.status !== 'playing') return;
    // Do not penalize accuracy a second time when pressing Backspace to fix a typo
    const addedLen = Math.max(0, nextVal.length - typed.length);
    const nextTotal = totalKeystrokes + addedLen;

    // Check longest correct prefix
    let nextPrefix = 0;
    while (
      nextPrefix < nextVal.length &&
      nextPrefix < state.text.length &&
      nextVal[nextPrefix] === state.text[nextPrefix]
    ) {
      nextPrefix++;
    }

    const isErrorNow = nextVal.length > nextPrefix && nextVal.length > typed.length;
    let nextErrors = errorCount;
    if (isErrorNow) {
      nextErrors += 1;
      soundEngine.playKeystroke(true);
      setShakeError(true);
      if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
      shakeTimerRef.current = setTimeout(() => {
        setShakeError(false);
        shakeTimerRef.current = null;
      }, 220);
    } else if (nextPrefix > correctPrefix) {
      soundEngine.playKeystroke(false);
    }

    setTyped(nextVal);
    setTotalKeystrokes(nextTotal);
    setErrorCount(nextErrors);

    onAction({
      progressIndex: nextPrefix,
      typed: nextVal.slice(0, state.text.length + 12),
      totalKeystrokes: nextTotal,
      errorCount: nextErrors,
    });
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    applyTypedValue(e.target.value);
  };

  // Allow pressing Enter at poem line breaks (in addition to Space)
  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (
      e.key === 'Enter' &&
      isStarted &&
      room.status === 'playing' &&
      state.passageKind === 'poem' &&
      !hasMismatch &&
      state.text[typed.length] === ' '
    ) {
      e.preventDefault();
      applyTypedValue(`${typed} `);
    }
  };

  const renderCharSpan = (char: string, globalIndex: number) => {
    const isCorrect = globalIndex < correctPrefix;
    const isWrong = globalIndex >= correctPrefix && globalIndex < typed.length;
    const isCurrent = globalIndex === typed.length;

    return (
      <span
        key={globalIndex}
        style={{
          color: isCorrect
            ? 'var(--accent)'
            : isWrong
              ? 'var(--danger)'
              : 'var(--text-muted)',
          fontWeight: isCorrect ? 600 : 400,
          backgroundColor: isWrong ? 'var(--danger-soft)' : 'transparent',
          borderRadius: isWrong ? '2px' : undefined,
        }}
        className="relative"
      >
        {isCurrent && isStarted && (
          <span
            aria-hidden="true"
            className="inline-block w-[2px] h-[1.15em] align-middle -ml-[1px] mr-[1px] animate-caret"
            style={{ backgroundColor: 'var(--text)' }}
          />
        )}
        {char}
      </span>
    );
  };

  // Precompute character offsets per line for poems
  const poemLineOffsets: Array<{ line: string; start: number; sepIdx: number | null }> = [];
  if (state.passageKind === 'poem' && state.lines && state.lines.length > 0) {
    let cursor = 0;
    state.lines.forEach((line, idx) => {
      const isLastLine = idx === state.lines!.length - 1;
      const start = cursor;
      cursor += line.length;
      const sepIdx = isLastLine ? null : cursor;
      if (!isLastLine) cursor += 1; // joining space
      poemLineOffsets.push({ line, start, sepIdx });
    });
  }

  const myStats = state.players[me.id];

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-5 animate-screen-in">
      {/* Parallel Race Tracks */}
      <PaperCard className="p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
          <span>Đường đua song song ({room.players.length} tay gõ)</span>
          <span>English</span>
        </div>

        <div className="space-y-3">
          {room.players.map((p) => {
            const ps = state.players[p.id];
            const pct = ps ? Math.round((ps.progressIndex / Math.max(1, state.text.length)) * 100) : 0;
            const color = PLAYER_PALETTE[p.slotIndex % PLAYER_PALETTE.length].cssVar;

            return (
              <div key={p.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <PlayerShapeMarker slotIndex={p.slotIndex} size={10} />
                    <span className="font-semibold truncate" style={{ color: 'var(--text)' }}>
                      {p.nickname}
                      {p.id === me.id ? ' (Bạn)' : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 font-mono-num shrink-0">
                    <span style={{ color: 'var(--text)' }}>{ps?.wpm ?? 0} WPM</span>
                    <span style={{ color: 'var(--text-muted)' }}>·</span>
                    <span style={{ color: 'var(--text-muted)' }}>{pct}%</span>
                  </div>
                </div>

                <div
                  className="relative h-7 border flex items-center px-1"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--border)',
                    borderRadius: 'var(--radius-sm)',
                  }}
                >
                  <div
                    className="absolute inset-y-0 left-0 transition-all duration-150"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: color,
                      opacity: 0.16,
                    }}
                  />
                  <div
                    className="relative transition-all duration-150 flex items-center"
                    style={{
                      left: `calc(${Math.min(92, pct)}% )`,
                    }}
                  >
                    <GeometricAvatar avatarId={p.avatarId} size={22} accentColor={color} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </PaperCard>

      {/* Big Tabular WPM & Accuracy Readout */}
      <div className="grid grid-cols-3 gap-3">
        <PaperCard className="p-3.5 text-center">
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Tốc độ hiện tại
          </div>
          <div className="font-mono-num text-2xl sm:text-3xl font-bold mt-0.5" style={{ color: 'var(--text)' }}>
            {myStats?.wpm ?? 0} <span className="text-xs font-normal">WPM</span>
          </div>
        </PaperCard>
        <PaperCard className="p-3.5 text-center">
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Độ chính xác
          </div>
          <div className="font-mono-num text-2xl sm:text-3xl font-bold mt-0.5" style={{ color: 'var(--text)' }}>
            {myStats?.accuracy ?? 100}%
          </div>
        </PaperCard>
        <PaperCard className="p-3.5 text-center">
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Hoàn thành
          </div>
          <div className="font-mono-num text-2xl sm:text-3xl font-bold mt-0.5" style={{ color: 'var(--accent)' }}>
            {Math.round((correctPrefix / Math.max(1, state.text.length)) * 100)}%
          </div>
        </PaperCard>
      </div>

      {/* Book-page Passage Box */}
      <PaperCard className={`relative p-5 sm:p-7 ${shakeError ? 'animate-paper-shake' : ''}`}>
        {!isStarted && (
          <div
            className="absolute inset-0 z-10 flex flex-col items-center justify-center"
            style={{
              backgroundColor: 'var(--surface)',
              opacity: 0.94,
              borderRadius: 'var(--radius)',
            }}
          >
            <span className="text-xs mb-1" style={{ color: 'var(--text-muted)' }}>
              Chuẩn bị gõ...
            </span>
            <span className="font-mono-num text-5xl font-bold" style={{ color: 'var(--text)' }}>
              {Math.max(1, countdownSec)}
            </span>
          </div>
        )}

        <div
          onClick={() => inputRef.current?.focus()}
          className={`text-lg sm:text-xl leading-relaxed tracking-normal select-none cursor-text font-normal ${
            state.passageKind === 'quote' ? 'pl-4 border-l-2' : ''
          }`}
          style={{
            fontFamily: 'var(--font-body)',
            borderColor: state.passageKind === 'quote' ? 'var(--border-strong)' : undefined,
          }}
        >
          {poemLineOffsets.length > 0 ? (
            <div className="space-y-1.5">
              {poemLineOffsets.map(({ line, start, sepIdx }, lineIdx) => (
                <div key={lineIdx} className="leading-relaxed">
                  {line.split('').map((char, cIdx) => renderCharSpan(char, start + cIdx))}
                  {sepIdx !== null && renderCharSpan(' ', sepIdx)}
                </div>
              ))}
            </div>
          ) : (
            state.text.split('').map((char, i) => renderCharSpan(char, i))
          )}
        </div>

        {state.author && (
          <div
            className="mt-3 text-right text-sm italic select-none"
            style={{ color: 'var(--text-muted)' }}
          >
            — {state.author}
          </div>
        )}

        <div className="mt-5 pt-4 border-t" style={{ borderColor: 'var(--border)' }}>
          <label htmlFor="typing-race-input" className="sr-only">
            Ô nhập văn bản đua tốc độ
          </label>
          <input
            ref={inputRef}
            id="typing-race-input"
            type="text"
            autoFocus
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            readOnly={!isStarted || room.status !== 'playing'}
            value={typed}
            onChange={handleInputChange}
            onKeyDown={handleInputKeyDown}
            onPaste={(e) => e.preventDefault()}
            onDrop={(e) => e.preventDefault()}
            placeholder={
              isStarted
                ? state.passageKind === 'poem'
                  ? 'Gõ từng dòng thơ phía trên (Space hoặc Enter để xuống dòng, không gõ tên tác giả)...'
                  : state.author
                    ? 'Gõ chính xác câu trích dẫn phía trên (không cần nhập tên tác giả)...'
                    : 'Gõ chính xác đoạn văn Tiếng Anh phía trên (không hỗ trợ dán)...'
                : 'Chờ đếm ngược kết thúc...'
            }
            className="w-full px-4 py-3 text-base border"
            style={{
              backgroundColor: 'var(--bg)',
              borderColor: hasMismatch ? 'var(--danger)' : 'var(--border-strong)',
              color: 'var(--text)',
              borderRadius: 'var(--radius-sm)',
            }}
          />
          {hasMismatch && (
            <p className="mt-1.5 text-xs" style={{ color: 'var(--danger)' }}>
              Có ký tự chưa khớp ở vị trí hiện tại — hãy nhấn Backspace để sửa.
            </p>
          )}
        </div>
      </PaperCard>
    </div>
  );
};
