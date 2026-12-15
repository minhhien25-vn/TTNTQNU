import React from 'react';
import { PLAYER_PALETTE, type GameId, type PlayerShape } from '../game/types';

function safeIndex(value: number, modulo: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.abs(Math.trunc(value)) % modulo;
}

export const GeometricAvatar: React.FC<{
  avatarId: number;
  size?: number;
  accentColor?: string;
  className?: string;
}> = ({ avatarId, size = 36, accentColor, className = '' }) => {
  const id = safeIndex(avatarId, PLAYER_PALETTE.length);
  const stroke = accentColor || PLAYER_PALETTE[id].cssVar;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="1.5"
        y="1.5"
        width="37"
        height="37"
        rx="8"
        fill="var(--surface-elevated)"
        stroke="var(--border-strong)"
        strokeWidth="1.25"
      />
      {id === 0 && (
        <>
          <circle cx="20" cy="20" r="10" stroke={stroke} strokeWidth="2.2" />
          <circle cx="20" cy="20" r="3.5" fill={stroke} />
        </>
      )}
      {id === 1 && (
        <>
          <polygon points="20,8 32,20 20,32 8,20" stroke={stroke} strokeWidth="2.2" />
          <line x1="20" y1="8" x2="20" y2="32" stroke={stroke} strokeWidth="1.4" />
        </>
      )}
      {id === 2 && (
        <>
          <polygon points="20,9 31,29 9,29" stroke={stroke} strokeWidth="2.2" strokeLinejoin="round" />
          <circle cx="20" cy="23" r="2.6" fill={stroke} />
        </>
      )}
      {id === 3 && (
        <>
          <rect x="11" y="11" width="18" height="18" rx="2" stroke={stroke} strokeWidth="2.2" />
          <line x1="11" y1="29" x2="29" y2="11" stroke={stroke} strokeWidth="1.6" />
        </>
      )}
      {id === 4 && (
        <>
          <polygon points="20,8 30,14 30,26 20,32 10,26 10,14" stroke={stroke} strokeWidth="2.2" />
          <polygon points="20,14 25,17 25,23 20,26 15,23 15,17" fill={stroke} opacity="0.28" />
        </>
      )}
      {id === 5 && (
        <>
          <circle cx="16" cy="20" r="7" stroke={stroke} strokeWidth="2.1" />
          <circle cx="24" cy="20" r="7" stroke={stroke} strokeWidth="2.1" />
        </>
      )}
      {id === 6 && (
        <>
          <line x1="20" y1="9" x2="20" y2="31" stroke={stroke} strokeWidth="2.5" strokeLinecap="round" />
          <line x1="9" y1="20" x2="31" y2="20" stroke={stroke} strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="20" cy="20" r="4" fill="var(--surface)" stroke={stroke} strokeWidth="1.8" />
        </>
      )}
      {id === 7 && (
        <>
          <path d="M11 27 L20 10 L29 27 Z" stroke={stroke} strokeWidth="2" fill="none" />
          <path d="M11 15 L29 15 L20 31 Z" stroke={stroke} strokeWidth="2" fill="none" />
        </>
      )}
    </svg>
  );
};

export const PlayerShapeMarker: React.FC<{
  slotIndex: number;
  size?: number;
  shapeOverride?: PlayerShape;
  className?: string;
}> = ({ slotIndex, size = 14, shapeOverride, className = '' }) => {
  const entry = PLAYER_PALETTE[safeIndex(slotIndex, PLAYER_PALETTE.length)];
  const shape = shapeOverride ?? entry.shape;
  const color = entry.cssVar;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {shape === 'circle' && <circle cx="8" cy="8" r="5.5" fill={color} />}
      {shape === 'diamond' && <polygon points="8,1.8 14.2,8 8,14.2 1.8,8" fill={color} />}
      {shape === 'triangle' && <polygon points="8,2 14.5,13.5 1.5,13.5" fill={color} />}
      {shape === 'square' && <rect x="2.5" y="2.5" width="11" height="11" rx="1.5" fill={color} />}
      {shape === 'cross' && (
        <path
          d="M8 2.5V13.5M2.5 8H13.5"
          stroke={color}
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      )}
      {shape === 'ring' && <circle cx="8" cy="8" r="5" stroke={color} strokeWidth="2.8" />}
      {shape === 'hex' && (
        <polygon points="8,1.8 13.5,5 13.5,11 8,14.2 2.5,11 2.5,5" fill={color} />
      )}
      {shape === 'star' && (
        <polygon
          points="8,1.5 9.9,5.8 14.5,6.2 11,9.3 12,13.9 8,11.5 4,13.9 5,9.3 1.5,6.2 6.1,5.8"
          fill={color}
        />
      )}
    </svg>
  );
};

export const GameIcon: React.FC<{ gameId: GameId; size?: number; className?: string }> = ({
  gameId,
  size = 28,
  className = '',
}) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {gameId === 'caro' && (
        <>
          <line x1="11" y1="4" x2="11" y2="28" />
          <line x1="21" y1="4" x2="21" y2="28" />
          <line x1="4" y1="11" x2="28" y2="11" />
          <line x1="4" y1="21" x2="28" y2="21" />
          <path d="M5.8 5.8L9.2 9.2M9.2 5.8L5.8 9.2" stroke="var(--p0)" strokeWidth="2" />
          <circle cx="16" cy="16" r="2.7" stroke="var(--p1)" strokeWidth="2" />
        </>
      )}
      {gameId === 'connect4' && (
        <>
          <rect x="4" y="6" width="24" height="20" rx="3" />
          <circle cx="10" cy="12" r="2.2" />
          <circle cx="16" cy="12" r="2.2" />
          <circle cx="22" cy="12" r="2.2" stroke="var(--p0)" fill="var(--p0)" />
          <circle cx="10" cy="20" r="2.2" stroke="var(--p1)" fill="var(--p1)" />
          <circle cx="16" cy="20" r="2.2" stroke="var(--p0)" fill="var(--p0)" />
          <circle cx="22" cy="20" r="2.2" stroke="var(--p1)" fill="var(--p1)" />
        </>
      )}
      {gameId === 'typing' && (
        <>
          <rect x="4" y="8" width="24" height="16" rx="3" />
          <line x1="8" y1="13" x2="11" y2="13" />
          <line x1="14" y1="13" x2="18" y2="13" />
          <line x1="21" y1="13" x2="24" y2="13" />
          <line x1="9" y1="19" x2="23" y2="19" stroke="var(--accent)" strokeWidth="2" />
        </>
      )}
      {gameId === 'minesweeper' && (
        <>
          <circle cx="16" cy="17" r="6.5" />
          <line x1="16" y1="7" x2="16" y2="10.5" />
          <line x1="16" y1="23.5" x2="16" y2="27" />
          <line x1="6" y1="17" x2="9.5" y2="17" />
          <line x1="22.5" y1="17" x2="26" y2="17" />
          <line x1="9.3" y1="10.3" x2="11.5" y2="12.5" />
          <line x1="20.5" y1="21.5" x2="22.7" y2="23.7" />
          <line x1="22.7" y1="10.3" x2="20.5" y2="12.5" />
          <line x1="11.5" y1="21.5" x2="9.3" y2="23.7" />
          <circle cx="14" cy="15" r="1.4" fill="currentColor" stroke="none" />
        </>
      )}
      {gameId === 'snake' && (
        <>
          <path d="M6 22 H14 V10 H24" strokeWidth="2.4" />
          <rect x="22" y="8" width="5" height="5" rx="1" fill="var(--p2)" stroke="var(--p2)" />
          <circle cx="8" cy="11" r="2.2" fill="var(--p1)" stroke="none" />
        </>
      )}
      {gameId === 'quiz' && (
        <>
          <path d="M17.5 4.5 L9 17 H16 L14.5 27.5 L23 15 H16 L17.5 4.5 Z" strokeWidth="1.9" />
        </>
      )}
    </svg>
  );
};

export const FlagSvg: React.FC<{ size?: number; color?: string }> = ({
  size = 16,
  color = 'var(--danger)',
}) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <line x1="5" y1="3" x2="5" y2="17" stroke="var(--text)" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M5 4 L15.5 7.5 L5 11.2 Z" fill={color} stroke={color} strokeWidth="1" strokeLinejoin="round" />
    <line x1="3" y1="17" x2="8.5" y2="17" stroke="var(--text)" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const MineSvg: React.FC<{ size?: number; color?: string }> = ({
  size = 16,
  color = 'var(--danger)',
}) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <circle cx="10" cy="10" r="4.8" fill={color} />
    <path
      d="M10 2.5V5M10 15V17.5M2.5 10H5M15 10H17.5M4.7 4.7L6.5 6.5M13.5 13.5L15.3 15.3M15.3 4.7L13.5 6.5M6.5 13.5L4.7 15.3"
      stroke={color}
      strokeWidth="1.7"
      strokeLinecap="round"
    />
    <circle cx="8.6" cy="8.6" r="1.2" fill="var(--surface)" />
  </svg>
);

export const BrandLogoMark: React.FC<{ size?: number }> = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="2.5" y="2.5" width="19" height="19" rx="3.5" stroke="var(--text)" strokeWidth="1.8" />
    <line x1="12" y1="2.5" x2="12" y2="21.5" stroke="var(--border-strong)" strokeWidth="1.2" />
    <line x1="2.5" y1="12" x2="21.5" y2="12" stroke="var(--border-strong)" strokeWidth="1.2" />
    <circle cx="7.2" cy="7.2" r="2.1" fill="var(--accent)" />
    <path d="M15 15 L18.5 18.5 M18.5 15 L15 18.5" stroke="var(--text)" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);
