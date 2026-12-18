import React, { useEffect, useRef } from 'react';
import {
  FLAG_ASSET_PATHS,
  sortQuizStandings,
  type QuizBattleState,
  type QuizQuestionCategory,
} from '../../game/quiz';
import { PLAYER_PALETTE, type RoomSnapshot, type UserProfile } from '../../game/types';
import { GeometricAvatar, PlayerShapeMarker } from '../SvgIcons';
import { PaperCard, TurnTimerBar } from '../UIPrimitives';
import { soundEngine } from '../../utils/sound';

const CATEGORY_LABELS: Record<QuizQuestionCategory, string> = {
  math: 'Tính nhẩm nhanh',
  knowledge: 'Kiến thức chung',
  quote: 'Danh ngôn & Tác giả',
  flag: 'Nhận diện Quốc kỳ',
  capital: 'Thủ đô thế giới',
};

export const QuizBattleView: React.FC<{
  room: RoomSnapshot;
  me: UserProfile;
  clockOffsetMs?: number;
  onAction: (payload: Record<string, unknown>) => void;
}> = ({ room, me, clockOffsetMs = 0, onAction }) => {
  const state = room.gameState as QuizBattleState;
  const question = state.questions[state.currentIndex];
  const myState = state.players[me.id];
  const prevPhaseRef = useRef(state.phase);
  const questionCardRef = useRef<HTMLDivElement | null>(null);

  // Preload the active flag SVGs once so flag/capital questions appear instantaneously
  useEffect(() => {
    for (const src of FLAG_ASSET_PATHS) {
      const img = new Image();
      img.src = src;
    }
  }, []);

  // Ensure question + all 4 answers are visible whenever moving to a new question
  useEffect(() => {
    const el = questionCardRef.current;
    if (!el) return;
    const raf = requestAnimationFrame(() => {
      const rect = el.getBoundingClientRect();
      if (rect.bottom > window.innerHeight - 8 || rect.top < 60) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [state.currentIndex]);

  useEffect(() => {
    if (state.phase === 'reveal' && prevPhaseRef.current === 'question') {
      if (myState?.lastCorrect) {
        soundEngine.playPaperTap(1.3);
      } else {
        soundEngine.playHit(false);
      }
    }
    prevPhaseRef.current = state.phase;
  }, [state.phase, myState?.lastCorrect]);

  const canAnswer =
    room.status === 'playing' &&
    state.phase === 'question' &&
    Boolean(myState?.alive) &&
    myState?.lastAnswerIndex === null;

  const chooseOption = (optionIndex: number) => {
    if (!canAnswer) return;
    soundEngine.playSoftClick();
    onAction({ optionIndex });
  };

  // Keyboard shortcuts 1, 2, 3, 4
  useEffect(() => {
    if (!canAnswer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (['1', '2', '3', '4'].includes(e.key)) {
        chooseOption(Number(e.key) - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canAnswer, onAction]);

  if (!question) return null;

  const playerMap = new Map(room.players.map((p) => [p.id, p]));
  const presentStates = Object.values(state.players).filter((ps) => playerMap.has(ps.playerId));
  const activePlayers = presentStates.filter((p) => p.alive);
  const answeredCount = activePlayers.filter((p) => p.lastAnswerIndex !== null).length;

  const sortedStandings = sortQuizStandings(presentStates);
  const maxPoints = Math.max(1000, sortedStandings[0]?.points ?? 1000);

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-6 py-2.5 sm:py-4 space-y-3 animate-screen-in">
      {/* Live Speed-Points Leaderboard (compact to keep question + answers above the fold) */}
      <div className={`grid gap-2 ${room.players.length === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'}`}>
        {sortedStandings.map((ps, rankIdx) => {
          const p = playerMap.get(ps.playerId);
          if (!p) return null;
          const color = PLAYER_PALETTE[p.slotIndex % PLAYER_PALETTE.length].cssVar;
          const pct = Math.max(0, Math.min(100, Math.round((ps.points / maxPoints) * 100)));
          const hasAnswered = ps.lastAnswerIndex !== null;

          return (
            <PaperCard key={p.id} className="relative p-2.5 space-y-1.5" elevated={p.id === me.id}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="font-mono-num text-xs font-bold shrink-0"
                    style={{ color: rankIdx === 0 ? color : 'var(--text-muted)' }}
                  >
                    #{rankIdx + 1}
                  </span>
                  {room.players.length === 2 ? (
                    <GeometricAvatar avatarId={p.avatarId} size={24} accentColor={color} />
                  ) : (
                    <PlayerShapeMarker slotIndex={p.slotIndex} size={10} />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-bold truncate" style={{ color: 'var(--text)' }}>
                      {p.nickname}
                      {p.id === me.id ? ' (Bạn)' : ''}
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {state.phase === 'question'
                        ? hasAnswered
                          ? 'Đã chốt đáp án'
                          : 'Đang suy nghĩ...'
                        : ps.streak >= 2
                          ? `Chuỗi ${ps.streak} đúng`
                          : `${ps.correctCount} câu đúng`}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono-num text-sm sm:text-base font-bold leading-tight" style={{ color: 'var(--text)' }}>
                    {ps.points}
                  </div>
                  <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    điểm
                  </div>
                </div>
              </div>

              <div
                className="w-full h-1 overflow-hidden"
                style={{ backgroundColor: 'var(--bg)', borderRadius: '999px' }}
              >
                <div
                  className="h-full transition-all duration-300"
                  style={{ width: `${pct}%`, backgroundColor: color }}
                />
              </div>

              {state.phase === 'reveal' && ps.lastPointsEarned > 0 && (
                <span
                  key={`${state.currentIndex}-${ps.playerId}`}
                  className="absolute -top-2.5 right-3 px-1.5 py-0.5 text-xs font-mono-num font-bold animate-float-damage pointer-events-none"
                  style={{
                    backgroundColor: 'var(--success-soft)',
                    color: 'var(--success)',
                    borderRadius: '4px',
                  }}
                >
                  +{ps.lastPointsEarned}
                </span>
              )}
            </PaperCard>
          );
        })}
      </div>

      {/* Question Paper Card */}
      <div ref={questionCardRef} className="scroll-mt-16">
      <PaperCard className="p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
          <span>
            Câu {state.currentIndex + 1}/{state.totalQuestions ?? state.questions.length} ·{' '}
            <strong style={{ color: 'var(--text)' }}>{CATEGORY_LABELS[question.category]}</strong>
          </span>
          <span className="font-mono-num">
            {state.phase === 'question'
              ? `Đã trả lời: ${answeredCount}/${activePlayers.length}`
              : 'Tổng kết câu hỏi'}
          </span>
        </div>

        {/* Flag visual placed cleanly above the question prompt */}
        {question.flagImage && (
          <div className="flex justify-center">
            <div
              className="p-1.5 border inline-flex items-center justify-center overflow-hidden"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--border-strong)',
                borderRadius: 'var(--radius)',
                boxShadow: 'var(--shadow)',
              }}
            >
              <img
                src={question.flagImage}
                alt="Quốc kỳ câu hỏi"
                draggable={false}
                className="h-20 sm:h-24 w-auto max-w-[220px] object-contain select-none"
                style={{ borderRadius: '4px' }}
              />
            </div>
          </div>
        )}

        {(() => {
          const lines = question.prompt.split('\n');
          if (lines.length === 1) {
            return (
              <h2
                className="text-lg sm:text-xl font-bold tracking-tight text-center leading-snug"
                style={{ color: 'var(--text)' }}
              >
                {question.prompt}
              </h2>
            );
          }
          const hasSubtitle = lines.length >= 3;
          const quoteLine = lines[0];
          const viLine = hasSubtitle ? lines[1] : null;
          const askLine = lines[lines.length - 1];
          return (
            <div className="text-center space-y-1">
              <h2
                className="text-base sm:text-lg font-bold tracking-tight leading-snug"
                style={{ color: 'var(--text)' }}
              >
                {quoteLine}
              </h2>
              {viLine && (
                <p className="text-xs sm:text-sm italic leading-snug" style={{ color: 'var(--text-muted)' }}>
                  {viLine}
                </p>
              )}
              <p className="text-xs sm:text-sm font-semibold" style={{ color: 'var(--text)' }}>
                {askLine}
              </p>
            </div>
          );
        })()}

        <TurnTimerBar
          deadline={state.questionDeadline}
          totalSec={state.timePerQSec}
          active={state.phase === 'question' && room.status === 'playing'}
          clockOffsetMs={clockOffsetMs}
          label={
            state.phase === 'reveal'
              ? 'Chuẩn bị sang câu tiếp theo...'
              : 'Đúng càng nhanh điểm càng cao (hết giờ hoặc tất cả trả lời xong mới qua câu)'
          }
        />

        {/* 4 Answer buttons with 1-2-3-4 shortcuts */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {question.options.map((opt, idx) => {
            const isSelected = myState?.lastAnswerIndex === idx;
            const isCorrect = idx === question.correctIndex;
            const revealed = state.phase === 'reveal' || state.phase === 'finished';

            let borderColor = 'var(--border-strong)';
            let bgColor = 'var(--bg)';
            let textColor = 'var(--text)';

            if (revealed) {
              if (isCorrect) {
                borderColor = 'var(--success)';
                bgColor = 'var(--success-soft)';
                textColor = 'var(--success)';
              } else if (isSelected && !isCorrect) {
                borderColor = 'var(--danger)';
                bgColor = 'var(--danger-soft)';
                textColor = 'var(--danger)';
              }
            } else if (isSelected) {
              borderColor = 'var(--accent)';
              bgColor = 'var(--accent-soft)';
            }

            return (
              <button
                key={idx}
                type="button"
                disabled={!canAnswer}
                onClick={() => chooseOption(idx)}
                aria-label={`Đáp án ${idx + 1}: ${opt}`}
                className="p-3 sm:p-3.5 border text-left flex items-center gap-3 cursor-pointer disabled:cursor-default transition-all hover:opacity-90 active:scale-[0.99]"
                style={{
                  backgroundColor: bgColor,
                  borderColor,
                  color: textColor,
                  borderRadius: 'var(--radius-sm)',
                }}
              >
                <span
                  className="w-7 h-7 shrink-0 flex items-center justify-center font-mono-num text-xs font-bold border"
                  style={{
                    backgroundColor: 'var(--surface)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text)',
                    borderRadius: '4px',
                  }}
                >
                  {idx + 1}
                </span>
                <span className="text-sm sm:text-base font-semibold leading-snug">{opt}</span>
              </button>
            );
          })}
        </div>

        {/* Status feedback */}
        <div className="min-h-[18px] text-center text-xs" aria-live="polite" style={{ color: 'var(--text-muted)' }}>
          {state.phase === 'question' && myState?.lastAnswerIndex !== null && (
            <span>Đã chốt đáp án — đồng hồ vẫn đếm ngược cho đến khi mọi người trả lời xong hoặc hết giờ...</span>
          )}
          {state.phase === 'reveal' && (
            <span style={{ color: myState?.lastCorrect ? 'var(--success)' : 'var(--danger)' }}>
              {myState?.lastCorrect
                ? `Chính xác! +${myState.lastPointsEarned} điểm (${((myState.lastResponseMs ?? 0) / 1000).toFixed(2)}s).`
                : `Chưa chính xác (+0 điểm) — đáp án đúng là "${question.options[question.correctIndex]}".`}
            </span>
          )}
        </div>
      </PaperCard>
      </div>
    </div>
  );
};
