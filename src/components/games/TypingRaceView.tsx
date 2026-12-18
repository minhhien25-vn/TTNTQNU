import React, { useEffect, useRef, useState } from 'react';
import { getStageBaseOffset, type TypingRaceState } from '../../game/typing';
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

  const passages = state.passages;
  const totalStages = passages.length;
  const myStats = state.players[me.id];

  const [stageIdx, setStageIdx] = useState(0);
  const [typed, setTyped] = useState('');
  const [totalKeystrokes, setTotalKeystrokes] = useState(0);
  const [errorCount, setErrorCount] = useState(0);
  const [shakeError, setShakeError] = useState(false);
  const shakeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seqRef = useRef(0);
  const pendingStageSeqRef = useRef<number | null>(null);
  const [now, setNow] = useState(() => Date.now() + clockOffsetMs);
  const lastCountdownBeepRef = useRef<number>(-1);

  useEffect(() => {
    return () => {
      if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
    };
  }, []);

  // Reset local typing state on new round & focus input immediately
  useEffect(() => {
    const initialStage = myStats?.stageIndex ?? 0;
    setStageIdx(initialStage);
    setTyped('');
    setTotalKeystrokes(myStats?.totalKeystrokes ?? 0);
    setErrorCount(myStats?.errorCount ?? 0);
    seqRef.current = myStats?.lastSeq ?? 0;
    pendingStageSeqRef.current = null;
    lastCountdownBeepRef.current = -1;
    inputRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.roundNumber, state.text]);

  // Reconcile local stage with server: advance if server is ahead, or roll back if server rejected/clamped
  useEffect(() => {
    if (!myStats) return;
    if (myStats.stageIndex > stageIdx) {
      pendingStageSeqRef.current = null;
      setStageIdx(myStats.stageIndex);
      setTyped('');
      setTotalKeystrokes((prev) => Math.max(prev, myStats.totalKeystrokes));
      setErrorCount((prev) => Math.max(prev, myStats.errorCount));
      return;
    }
    if (myStats.stageIndex === stageIdx) {
      pendingStageSeqRef.current = null;
      return;
    }
    const serverSeq = myStats.lastSeq ?? 0;
    const pendingSeq = pendingStageSeqRef.current;
    if (pendingSeq === null || serverSeq >= pendingSeq) {
      pendingStageSeqRef.current = null;
      const clampedStage = Math.min(myStats.stageIndex, Math.max(0, totalStages - 1));
      const base = getStageBaseOffset(passages, clampedStage);
      const syncedLen = Math.max(0, myStats.progressIndex - base);
      setStageIdx(myStats.stageIndex);
      setTyped(passages[clampedStage].text.slice(0, syncedLen));
      setTotalKeystrokes((prev) => Math.max(prev, myStats.totalKeystrokes));
      setErrorCount((prev) => Math.max(prev, myStats.errorCount));
    }
  }, [myStats, stageIdx, passages, totalStages]);

  // Countdown tick (synchronized with server clock offset; stops once countdown ends)
  useEffect(() => {
    const initialNow = Date.now() + clockOffsetMs;
    setNow(initialNow);
    const initialRem = Math.ceil((state.countdownEnd - initialNow) / 1000);
    if (initialRem <= 0) {
      lastCountdownBeepRef.current = 0;
      return;
    }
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
        clearInterval(id);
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
  }, [isStarted, room.status, stageIdx]);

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

  const allCompleted = stageIdx >= totalStages;
  const activeStageIdx = Math.min(stageIdx, totalStages - 1);
  const currentPassage = passages[activeStageIdx];
  const currentTarget = currentPassage.text;
  const stageBaseOffset = getStageBaseOffset(passages, activeStageIdx);

  // Compute longest matching prefix against current stage quote
  let correctPrefix = 0;
  if (!allCompleted) {
    while (
      correctPrefix < typed.length &&
      correctPrefix < currentTarget.length &&
      typed[correctPrefix] === currentTarget[correctPrefix]
    ) {
      correctPrefix++;
    }
  } else {
    correctPrefix = currentTarget.length;
  }
  const hasMismatch = !allCompleted && typed.length > correctPrefix;

  const overallCorrect = allCompleted ? state.text.length : stageBaseOffset + correctPrefix;
  const overallPct = Math.round((overallCorrect / Math.max(1, state.text.length)) * 100);

  const applyTypedValue = (nextVal: string) => {
    if (!isStarted || room.status !== 'playing' || allCompleted) return;
    // Do not penalize accuracy a second time when pressing Backspace to fix a typo
    const addedLen = Math.max(0, nextVal.length - typed.length);
    const nextTotal = totalKeystrokes + addedLen;

    // Check longest correct prefix against current stage quote
    let nextPrefix = 0;
    while (
      nextPrefix < nextVal.length &&
      nextPrefix < currentTarget.length &&
      nextVal[nextPrefix] === currentTarget[nextPrefix]
    ) {
      nextPrefix++;
    }

    const completedStage = nextPrefix >= currentTarget.length;
    const isErrorNow = !completedStage && nextVal.length > nextPrefix && nextVal.length > typed.length;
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
    } else if (completedStage) {
      soundEngine.playCountdownTick(true);
    } else if (nextPrefix > correctPrefix) {
      soundEngine.playKeystroke(false);
    }

    setTotalKeystrokes(nextTotal);
    setErrorCount(nextErrors);

    const nextSeq = seqRef.current + 1;
    seqRef.current = nextSeq;
    if (completedStage) {
      pendingStageSeqRef.current = nextSeq;
    }

    onAction({
      stageIndex: stageIdx,
      seq: nextSeq,
      progressIndex: stageBaseOffset + nextPrefix,
      typed: nextVal.slice(0, currentTarget.length + 12),
      totalKeystrokes: nextTotal,
      errorCount: nextErrors,
    });

    if (completedStage) {
      setStageIdx((prev) => Math.min(totalStages, prev + 1));
      setTyped('');
    } else {
      setTyped(nextVal);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    applyTypedValue(e.target.value);
  };

  const renderCharSpan = (char: string, charIndex: number) => {
    const isCorrect = allCompleted || charIndex < correctPrefix;
    const isWrong = !allCompleted && charIndex >= correctPrefix && charIndex < typed.length;
    const isCurrent = !allCompleted && charIndex === typed.length;

    return (
      <span
        key={charIndex}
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
            className="absolute -left-[1px] top-[0.08em] bottom-[0.08em] w-[2px] pointer-events-none animate-caret"
            style={{ backgroundColor: 'var(--text)' }}
          />
        )}
        {char}
      </span>
    );
  };

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-5 animate-screen-in">
      {/* Parallel Race Tracks */}
      <PaperCard className="p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
          <span>Đường đua song song ({room.players.length} tay gõ)</span>
          <span className="font-mono-num">{totalStages} câu danh ngôn · English</span>
        </div>

        <div className="space-y-3">
          {room.players.map((p) => {
            const ps = state.players[p.id];
            const pct = ps ? Math.round((ps.progressIndex / Math.max(1, state.text.length)) * 100) : 0;
            const doneStages = ps?.stageIndex ?? 0;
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
                    <span style={{ color: 'var(--accent)' }}>
                      {doneStages}/{totalStages} câu
                    </span>
                    <span style={{ color: 'var(--text-muted)' }}>·</span>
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

      {/* Big Tabular WPM, Accuracy & Stage Progress Readout */}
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
            {Math.min(stageIdx, totalStages)}/{totalStages}{' '}
            <span className="text-xs font-normal" style={{ color: 'var(--text-muted)' }}>
              ({overallPct}%)
            </span>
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
              Chuẩn bị gõ {totalStages} câu...
            </span>
            <span className="font-mono-num text-5xl font-bold" style={{ color: 'var(--text)' }}>
              {Math.max(1, countdownSec)}
            </span>
          </div>
        )}

        {/* Stage progress indicator (1/3 -> 3/3) */}
        <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b" style={{ borderColor: 'var(--border)' }}>
          <span className="font-mono-num text-xs font-semibold" style={{ color: 'var(--text)' }}>
            {allCompleted
              ? `Hoàn thành ${totalStages}/${totalStages} câu!`
              : `Câu ${activeStageIdx + 1}/${totalStages}`}
          </span>
          <div className="flex items-center gap-1.5" aria-label={`Tiến độ ${Math.min(stageIdx, totalStages)} trên ${totalStages} câu`}>
            {passages.map((_, idx) => {
              const isDone = idx < stageIdx;
              const isCurrent = !allCompleted && idx === stageIdx;
              return (
                <span
                  key={idx}
                  className="h-1.5 w-7 transition-all"
                  style={{
                    borderRadius: '999px',
                    backgroundColor: isDone
                      ? 'var(--accent)'
                      : isCurrent
                        ? 'var(--text)'
                        : 'var(--border-strong)',
                    opacity: isDone || isCurrent ? 1 : 0.45,
                  }}
                />
              );
            })}
          </div>
        </div>

        <div
          onClick={() => inputRef.current?.focus()}
          className="text-lg sm:text-xl leading-relaxed tracking-normal select-none cursor-text font-normal pl-4 border-l-2"
          style={{
            fontFamily: 'var(--font-body)',
            borderColor: 'var(--border-strong)',
          }}
        >
          {currentTarget.split('').map((char, i) => renderCharSpan(char, i))}
        </div>

        <div className="mt-3 flex flex-col gap-1.5 select-none">
          {currentPassage.original && (
            <div
              className="pl-4 text-sm sm:text-base tracking-wide leading-relaxed"
              style={{ color: 'var(--text-muted)' }}
            >
              {currentPassage.original}
            </div>
          )}
          {currentPassage.vi && (
            <div
              className="pl-4 text-xs sm:text-sm italic leading-relaxed"
              style={{ color: 'var(--text-muted)' }}
            >
              “{currentPassage.vi}”
            </div>
          )}
          {currentPassage.author && (
            <div
              className="text-right text-sm italic"
              style={{ color: 'var(--text-muted)' }}
            >
              — {currentPassage.author}
            </div>
          )}
        </div>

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
            readOnly={!isStarted || room.status !== 'playing' || allCompleted}
            value={typed}
            onChange={handleInputChange}
            onPaste={(e) => e.preventDefault()}
            onDrop={(e) => e.preventDefault()}
            placeholder={
              !isStarted
                ? 'Chờ đếm ngược kết thúc...'
                : allCompleted
                  ? 'Đã hoàn thành tất cả các câu!'
                  : 'Gõ chính xác câu tiếng Anh phía trên (không cần nhập bản dịch và tên tác giả)...'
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
