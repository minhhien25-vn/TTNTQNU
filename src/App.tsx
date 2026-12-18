import React, { useEffect, useRef, useState } from 'react';
import {
  GAME_CATALOG,
  type GameCatalogItem,
  type GameId,
  type RoomConfig,
  type UserProfile,
} from './game/types';
import {
  clearAuthToken,
  loadAuthToken,
  loadSettings,
  loadTheme,
  saveAuthToken,
  saveProfile,
  saveSettings,
  saveTheme,
  type AppSettings,
  type ThemeMode,
} from './utils/storage';
import { soundEngine } from './utils/sound';
import { useSocketClient } from './hooks/useSocketClient';
import { useSoloEngine, type SoloLaunchOptions } from './hooks/useSoloEngine';
import { BrandLogoMark, GeometricAvatar } from './components/SvgIcons';
import { AuthScreen } from './components/AuthScreen';
import { HomeArenaView } from './components/HomeArenaView';
import { RoomLobbyView } from './components/RoomLobbyView';
import {
  InviteToastLayer,
  MatchmakingModal,
  MatchResultModal,
  ModeSelectorModal,
  ProfileModal,
  SettingsModal,
  UsersDirectoryModal,
} from './components/Modals';
import type { RoomInviteEvent } from './game/protocol';
import { Button, Modal, ReactionToastLayer } from './components/UIPrimitives';
import { CaroBoard } from './components/games/CaroBoard';
import { Connect4Board } from './components/games/Connect4Board';
import { TypingRaceView } from './components/games/TypingRaceView';
import { MinesweeperView } from './components/games/MinesweeperView';
import { SnakeBattleView } from './components/games/SnakeBattleView';
import { QuizBattleView } from './components/games/QuizBattleView';
import { ArrowLeft, Moon, Settings, Sun, Wifi, WifiOff } from 'lucide-react';

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [authToken, setAuthToken] = useState<string | null>(() => loadAuthToken());
  const [authChecking, setAuthChecking] = useState<boolean>(() => Boolean(loadAuthToken()));
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [usersModalOpen, setUsersModalOpen] = useState(false);
  const [selectedGame, setSelectedGame] = useState<GameCatalogItem | null>(null);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  const lastQuickMatchConfigRef = useRef<Partial<RoomConfig> | undefined>(undefined);
  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    return params.get('room');
  });

  const handleAuthInvalid = () => {
    clearAuthToken();
    setAuthToken(null);
    setProfile(null);
  };

  const socket = useSocketClient(profile, authToken, handleAuthInvalid);
  const solo = useSoloEngine(profile);

  // Restore authenticated session on startup
  useEffect(() => {
    if (!authToken) {
      setAuthChecking(false);
      return;
    }
    let cancelled = false;
    fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Unauthorized'))))
      .then((data: { user?: UserProfile }) => {
        if (cancelled) return;
        if (data.user) {
          saveProfile(data.user);
          setProfile(data.user);
        } else {
          handleAuthInvalid();
        }
      })
      .catch(() => {
        if (!cancelled) handleAuthInvalid();
      })
      .finally(() => {
        if (!cancelled) setAuthChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authToken]);

  const activeRoom = solo.soloRoom ?? socket.room;
  const isSolo = Boolean(solo.soloRoom);
  const clockOffsetMs = isSolo ? 0 : socket.clockOffsetMs;
  const activeReactions = isSolo ? solo.soloReactions : socket.reactions;

  // Apply theme token to <html>
  useEffect(() => {
    saveTheme(theme);
  }, [theme]);

  // Sync audio & haptics settings
  useEffect(() => {
    saveSettings(settings);
    soundEngine.updateSettings(settings);
  }, [settings]);

  // Expose live state on body for testability
  useEffect(() => {
    if (!profile) {
      document.body.dataset.state = 'onboarding';
    } else if (!activeRoom) {
      document.body.dataset.state = 'title';
    } else if (activeRoom.status === 'lobby') {
      document.body.dataset.state = 'lobby';
    } else if (activeRoom.status === 'playing') {
      document.body.dataset.state = 'playing';
    } else {
      document.body.dataset.state = 'gameover';
    }
  }, [profile, activeRoom]);

  // Auto-join invited room link (?room=1234) once profile & WebSocket are ready
  const { joinRoom: socketJoinRoom } = socket;
  useEffect(() => {
    if (pendingInviteCode && profile && socket.connected && !activeRoom) {
      socketJoinRoom(pendingInviteCode);
      setPendingInviteCode(null);
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [pendingInviteCode, profile, socket.connected, activeRoom, socketJoinRoom]);

  const handleAuthenticated = (token: string, user: UserProfile, isNewAccount = false) => {
    saveAuthToken(token);
    saveProfile(user);
    setAuthToken(token);
    setProfile(user);
    setAuthChecking(false);
    if (isNewAccount) {
      setProfileModalOpen(true);
    }
  };

  const handleLogout = () => {
    const token = authToken;
    solo.leaveSolo();
    socket.cancelMatchmaking();
    socket.leaveRoom();
    setProfileModalOpen(false);
    clearAuthToken();
    setAuthToken(null);
    setProfile(null);
    if (token) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  };

  const handleSaveProfile = async (
    nickname: string,
    avatarId: number
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!profile || !authToken) return { ok: false, error: 'Phiên đăng nhập không hợp lệ.' };
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ nickname, avatarId }),
      });
      const data = (await res.json().catch(() => ({}))) as { user?: UserProfile; error?: string };
      if (!res.ok || !data.user) {
        if (res.status === 401) {
          handleAuthInvalid();
          setProfileModalOpen(false);
        }
        return { ok: false, error: data.error || 'Không thể lưu thay đổi hồ sơ.' };
      }
      saveProfile(data.user);
      setProfile(data.user);
      setProfileModalOpen(false);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Không thể kết nối máy chủ. Vui lòng thử lại.' };
    }
  };

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  const handleQuickMatch = (gameId: GameId, overrides?: Partial<RoomConfig>) => {
    setSelectedGame(null);
    solo.leaveSolo();
    lastQuickMatchConfigRef.current = overrides;
    socket.joinMatchmaking(gameId, overrides);
  };

  const handleCreateRoom = (gameId: GameId, overrides?: Partial<RoomConfig>) => {
    setSelectedGame(null);
    solo.leaveSolo();
    socket.createRoom(gameId, overrides);
  };

  const handleJoinRoom = (code: string) => {
    setSelectedGame(null);
    setUsersModalOpen(false);
    solo.leaveSolo();
    socket.joinRoom(code);
  };

  const handleAcceptInvite = (invite: RoomInviteEvent) => {
    socket.dismissInvite(invite.id);
    setSelectedGame(null);
    setUsersModalOpen(false);
    solo.leaveSolo();
    socket.cancelMatchmaking();
    socket.joinRoom(invite.roomCode);
  };

  const handleStartSolo = (opts: SoloLaunchOptions) => {
    setSelectedGame(null);
    socket.cancelMatchmaking();
    socket.leaveRoom();
    solo.startSoloMatch(opts);
  };

  const handleFallbackMatchmakingToAI = (gameId: GameId) => {
    socket.cancelMatchmaking();
    solo.startSoloMatch({
      gameId,
      difficulty: 'medium',
      botCount: 1,
      configOverrides: lastQuickMatchConfigRef.current,
    });
  };

  const handleRequestLeave = () => {
    if (activeRoom && activeRoom.status === 'playing') {
      setConfirmLeaveOpen(true);
    } else {
      executeLeave();
    }
  };

  const executeLeave = () => {
    setConfirmLeaveOpen(false);
    if (isSolo) solo.leaveSolo();
    else socket.leaveRoom();
  };

  const activeGameMeta = activeRoom
    ? GAME_CATALOG.find((g) => g.id === activeRoom.gameId)
    : null;

  return (
    <div className="min-h-dvh flex flex-col" style={{ backgroundColor: 'var(--bg)', color: 'var(--text)' }}>
      {/* Top Header */}
      <header
        className="sticky top-0 z-30 border-b"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--border)',
        }}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          {/* Left Zone */}
          {activeRoom ? (
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={handleRequestLeave}
                aria-label="Rời phòng về trang chủ"
                className="h-9 px-2.5 border flex items-center gap-1.5 text-xs font-medium cursor-pointer hover:opacity-80 whitespace-nowrap shrink-0"
                style={{
                  borderColor: 'var(--border)',
                  borderRadius: 'var(--radius-sm)',
                  color: 'var(--text)',
                }}
              >
                <ArrowLeft size={15} />
                <span className="hidden sm:inline">Rời phòng</span>
              </button>
              <div className="flex items-center gap-2 min-w-0 text-sm">
                <span className="font-display font-bold truncate" style={{ color: 'var(--text)' }}>
                  {activeGameMeta?.title}
                </span>
                <span style={{ color: 'var(--text-muted)' }}>·</span>
                <span className="font-mono-num text-xs shrink-0" style={{ color: 'var(--text-muted)' }}>
                  {isSolo ? 'Solo AI' : activeRoom.code}
                </span>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
              <BrandLogoMark size={22} />
              <span className="font-display text-lg font-bold tracking-tight" style={{ color: 'var(--text)' }}>
                Sân Giấy
              </span>
            </div>
          )}

          {/* Right Zone: Ping (subtle) + Profile + Quick Theme Toggle + Settings */}
          <div className="flex items-center gap-2 shrink-0">
            {!isSolo && profile && (
              <div
                className="hidden sm:flex items-center gap-1.5 px-2 py-1 text-[11px] font-mono-num"
                style={{ color: socket.connected ? 'var(--text-muted)' : 'var(--danger)' }}
                title={socket.connected ? 'Độ trễ mạng tới máy chủ' : 'Đang kết nối lại...'}
              >
                {socket.connected ? <Wifi size={13} /> : <WifiOff size={13} />}
                <span>
                  {socket.connected ? (socket.pingMs !== null ? `${socket.pingMs}ms` : 'Online') : 'Đang nối lại...'}
                </span>
              </div>
            )}

            {profile && !activeRoom && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSoftClick();
                  setProfileModalOpen(true);
                }}
                aria-label="Chỉnh sửa hồ sơ người chơi"
                className="h-9 px-2.5 border flex items-center gap-2 cursor-pointer hover:opacity-85 whitespace-nowrap shrink-0"
                style={{
                  borderColor: 'var(--border)',
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: 'var(--bg)',
                }}
              >
                <GeometricAvatar avatarId={profile.avatarId} size={22} />
                <span className="text-xs font-semibold max-w-[110px] truncate" style={{ color: 'var(--text)' }}>
                  {profile.nickname}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                soundEngine.playSoftClick();
                toggleTheme();
              }}
              aria-label={theme === 'light' ? 'Chuyển sang giao diện Tối' : 'Chuyển sang giao diện Sáng'}
              className="w-9 h-9 border flex items-center justify-center cursor-pointer hover:opacity-80 shrink-0"
              style={{
                borderColor: 'var(--border)',
                borderRadius: 'var(--radius-sm)',
                color: 'var(--text)',
              }}
            >
              {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playSoftClick();
                setSettingsModalOpen(true);
              }}
              aria-label="Mở cài đặt âm thanh và hiển thị"
              className="w-9 h-9 border flex items-center justify-center cursor-pointer hover:opacity-80 shrink-0"
              style={{
                borderColor: 'var(--border)',
                borderRadius: 'var(--radius-sm)',
                color: 'var(--text)',
              }}
            >
              <Settings size={16} />
            </button>
          </div>
        </div>
      </header>

      {/* Reconnection / session-replaced warning banner */}
      {!isSolo && !socket.connected && (socket.sessionReplaced || activeRoom) && (
        <div
          role="alert"
          className="px-4 py-2 text-xs text-center font-medium border-b flex items-center justify-center gap-3 flex-wrap"
          style={{
            backgroundColor: 'var(--warning-soft)',
            borderColor: 'var(--warning)',
            color: 'var(--warning)',
          }}
        >
          <span>
            {socket.sessionReplaced
              ? 'Tài khoản đã được đăng nhập ở một tab hoặc thiết bị khác.'
              : 'Mất kết nối máy chủ — hệ thống giữ vị trí của bạn trong 20 giây và đang tự động kết nối lại...'}
          </span>
          {socket.sessionReplaced && (
            <button
              type="button"
              onClick={socket.reconnectNow}
              className="underline font-semibold cursor-pointer hover:opacity-80"
            >
              Kết nối lại tại đây
            </button>
          )}
        </div>
      )}

      {/* Error Toast */}
      {socket.toastError && (
        <div
          role="alert"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 border text-sm font-medium flex items-center gap-3 animate-screen-in"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--danger)',
            color: 'var(--danger)',
            borderRadius: 'var(--radius-sm)',
            boxShadow: 'var(--shadow-modal)',
          }}
        >
          <span>{socket.toastError}</span>
          <button
            type="button"
            onClick={socket.clearError}
            className="text-xs underline cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col">
        {authChecking ? (
          <main className="flex-1 flex items-center justify-center p-6">
            <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
              Đang kiểm tra phiên đăng nhập...
            </p>
          </main>
        ) : !profile ? (
          <AuthScreen onAuthenticated={handleAuthenticated} />
        ) : (
          <>
            {!activeRoom && (
              <HomeArenaView
                onlineStats={socket.onlineStats}
                onSelectGame={setSelectedGame}
                onJoinCode={handleJoinRoom}
                onOpenUsersDirectory={() => setUsersModalOpen(true)}
              />
            )}

            {activeRoom && activeRoom.status === 'lobby' && (
              <RoomLobbyView
                room={activeRoom}
                me={profile}
                usersDirectory={socket.usersDirectory}
                onUpdateConfig={socket.updateConfig}
                onAddBot={socket.addBot}
                onKick={socket.kickPlayer}
                onInvitePlayer={socket.invitePlayer}
                onToggleReady={socket.toggleReady}
                onStart={socket.startGame}
                onLeave={executeLeave}
              />
            )}

            {activeRoom && activeRoom.status !== 'lobby' && (
              <>
                {activeRoom.gameId === 'caro' && (
                  <CaroBoard
                    room={activeRoom}
                    me={profile}
                    clockOffsetMs={clockOffsetMs}
                    onAction={isSolo ? solo.sendSoloAction : socket.sendGameAction}
                  />
                )}
                {activeRoom.gameId === 'connect4' && (
                  <Connect4Board
                    room={activeRoom}
                    me={profile}
                    clockOffsetMs={clockOffsetMs}
                    onAction={isSolo ? solo.sendSoloAction : socket.sendGameAction}
                  />
                )}
                {activeRoom.gameId === 'typing' && (
                  <TypingRaceView
                    room={activeRoom}
                    me={profile}
                    clockOffsetMs={clockOffsetMs}
                    onAction={isSolo ? solo.sendSoloAction : socket.sendGameAction}
                  />
                )}
                {activeRoom.gameId === 'minesweeper' && (
                  <MinesweeperView
                    room={activeRoom}
                    me={profile}
                    clockOffsetMs={clockOffsetMs}
                    onAction={isSolo ? solo.sendSoloAction : socket.sendGameAction}
                  />
                )}
                {activeRoom.gameId === 'snake' && (
                  <SnakeBattleView
                    room={activeRoom}
                    me={profile}
                    clockOffsetMs={clockOffsetMs}
                    onAction={isSolo ? solo.sendSoloAction : socket.sendGameAction}
                  />
                )}
                {activeRoom.gameId === 'quiz' && (
                  <QuizBattleView
                    room={activeRoom}
                    me={profile}
                    clockOffsetMs={clockOffsetMs}
                    onAction={isSolo ? solo.sendSoloAction : socket.sendGameAction}
                  />
                )}

                <MatchResultModal
                  room={activeRoom}
                  me={profile}
                  isSolo={isSolo}
                  onRematch={isSolo ? solo.rematchSolo : socket.voteRematch}
                  onBackToLobby={socket.backToLobby}
                  onExitHome={executeLeave}
                  onSendReaction={isSolo ? solo.sendSoloReaction : socket.sendReaction}
                />
              </>
            )}
          </>
        )}
      </div>

      {/* Reactions floating notifications */}
      <ReactionToastLayer reactions={activeReactions} />

      {/* Incoming room invites */}
      {profile && (
        <InviteToastLayer
          invites={socket.incomingInvites}
          onAccept={handleAcceptInvite}
          onDismiss={socket.dismissInvite}
        />
      )}

      {/* Modals */}
      {profile && (
        <UsersDirectoryModal
          open={usersModalOpen}
          onClose={() => setUsersModalOpen(false)}
          users={socket.usersDirectory}
          meId={profile.id}
        />
      )}

      <ProfileModal
        open={Boolean(profile) && profileModalOpen}
        initialProfile={profile}
        canClose={true}
        onClose={() => setProfileModalOpen(false)}
        onSave={handleSaveProfile}
        onLogout={handleLogout}
      />

      <SettingsModal
        open={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
        theme={theme}
        onToggleTheme={toggleTheme}
        settings={settings}
        onChangeSettings={setSettings}
      />

      <ModeSelectorModal
        game={selectedGame}
        onClose={() => setSelectedGame(null)}
        onQuickMatch={handleQuickMatch}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
        onStartSolo={handleStartSolo}
      />

      <MatchmakingModal
        status={socket.matchmaking}
        onCancel={socket.cancelMatchmaking}
        onFallbackToAI={handleFallbackMatchmakingToAI}
      />

      <Modal
        open={confirmLeaveOpen}
        title="Rời khỏi trận đấu?"
        onClose={() => setConfirmLeaveOpen(false)}
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            Trận đấu đang diễn ra. Nếu bạn rời phòng lúc này, ván đấu hiện tại sẽ kết thúc.
          </p>
          <div className="flex items-center justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmLeaveOpen(false)}>
              Ở lại đấu tiếp
            </Button>
            <Button variant="danger" onClick={executeLeave}>
              Xác nhận rời phòng
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
