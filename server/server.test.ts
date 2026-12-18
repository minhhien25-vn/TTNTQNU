import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { createAppServer, type RunningAppServer } from '../server.ts';

interface WsMessage {
  type: string;
  payload?: Record<string, unknown>;
}

function connectWs(url: string): Promise<{
  ws: WebSocket;
  messages: WsMessage[];
  waitFor: (pred: (m: WsMessage) => boolean, timeoutMs?: number) => Promise<WsMessage>;
  waitForClose: (timeoutMs?: number) => Promise<{ code: number; reason: string }>;
}> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages: WsMessage[] = [];
    const waiters: Array<{
      pred: (m: WsMessage) => boolean;
      res: (m: WsMessage) => void;
    }> = [];

    ws.on('message', (raw) => {
      const msg = JSON.parse(String(raw)) as WsMessage;
      messages.push(msg);
      for (let i = waiters.length - 1; i >= 0; i--) {
        if (waiters[i].pred(msg)) {
          const [w] = waiters.splice(i, 1);
          w.res(msg);
        }
      }
    });

    const waitFor = (pred: (m: WsMessage) => boolean, timeoutMs = 4000): Promise<WsMessage> => {
      const existing = messages.find(pred);
      if (existing) return Promise.resolve(existing);
      return new Promise((res, rej) => {
        const timer = setTimeout(() => rej(new Error('Timed out waiting for WS message')), timeoutMs);
        waiters.push({
          pred,
          res: (m) => {
            clearTimeout(timer);
            res(m);
          },
        });
      });
    };

    const waitForClose = (timeoutMs = 4000): Promise<{ code: number; reason: string }> =>
      new Promise((res, rej) => {
        const timer = setTimeout(() => rej(new Error('Timed out waiting for WS close')), timeoutMs);
        ws.once('close', (code, reason) => {
          clearTimeout(timer);
          res({ code, reason: reason.toString() });
        });
      });

    ws.once('open', () => resolve({ ws, messages, waitFor, waitForClose }));
    ws.once('error', reject);
  });
}

async function startTestServer(extra?: {
  loginMaxPerWindow?: number;
  reconnectGraceMs?: number;
  wsAuthTimeoutMs?: number;
  trustProxy?: boolean;
  sessionTtlMs?: number;
}): Promise<{
  srv: RunningAppServer;
  baseUrl: string;
  wsUrl: string;
  tmpDir: string;
}> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'san-giay-test-'));
  const srv = await createAppServer({
    dataDir: tmpDir,
    enableVite: false,
    heartbeatIntervalMs: 60_000,
    loginMaxPerWindow: extra?.loginMaxPerWindow ?? 25,
    reconnectGraceMs: extra?.reconnectGraceMs,
    wsAuthTimeoutMs: extra?.wsAuthTimeoutMs,
    trustProxy: extra?.trustProxy,
    sessionTtlMs: extra?.sessionTtlMs,
  });
  await new Promise<void>((resolve) => srv.httpServer.listen(0, '127.0.0.1', resolve));
  const port = (srv.httpServer.address() as AddressInfo).port;
  return {
    srv,
    baseUrl: `http://127.0.0.1:${port}`,
    wsUrl: `ws://127.0.0.1:${port}/ws`,
    tmpDir,
  };
}

async function registerUser(baseUrl: string, username: string, password = 'password123') {
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, confirmPassword: password }),
  });
  const data = (await res.json()) as {
    token?: string;
    user?: { id: string; username: string; nickname: string; avatarId: number };
    error?: string;
  };
  return { status: res.status, data };
}

test('Server Auth API: register, login, me, duplicate rejection & login rate limit', async () => {
  const { srv, baseUrl, tmpDir } = await startTestServer({ loginMaxPerWindow: 3 });
  try {
    const r1 = await registerUser(baseUrl, 'alice_01');
    assert.equal(r1.status, 201);
    assert.ok(r1.data.token);
    assert.equal(r1.data.user?.username, 'alice_01');

    // Duplicate username rejected
    const dup = await registerUser(baseUrl, 'ALICE_01');
    assert.equal(dup.status, 409);

    // /api/auth/me works with Bearer token
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${r1.data.token}` },
    });
    assert.equal(meRes.status, 200);
    const meData = (await meRes.json()) as { user: { id: string } };
    assert.equal(meData.user.id, r1.data.user?.id);

    // Wrong password rejected & 4th attempt hits 429 rate limit
    for (let i = 0; i < 3; i++) {
      const bad = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'alice_01', password: 'wrongpassword' }),
      });
      assert.equal(bad.status, 401);
    }
    const limited = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'alice_01', password: 'password123' }),
    });
    assert.equal(limited.status, 429);
  } finally {
    await srv.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Server WebSocket: rejects spoofed/invalid token, sanitizes Quiz answers & handles multiplayer leave', async () => {
  const { srv, baseUrl, wsUrl, tmpDir } = await startTestServer();
  try {
    // 1. Invalid token must be rejected with auth_error and close code 4001
    const badClient = await connectWs(wsUrl);
    const closePromise = badClient.waitForClose();
    badClient.ws.send(JSON.stringify({ type: 'hello', payload: { token: 'fake-token' } }));
    const authErr = await badClient.waitFor((m) => m.type === 'auth_error');
    assert.equal(authErr.type, 'auth_error');
    const closed = await closePromise;
    assert.equal(closed.code, 4001);

    // 2. Register 2 real users
    const u1 = await registerUser(baseUrl, 'player_one');
    const u2 = await registerUser(baseUrl, 'player_two');
    assert.ok(u1.data.token && u2.data.token && u1.data.user && u2.data.user);

    const c1 = await connectWs(wsUrl);
    const c2 = await connectWs(wsUrl);
    c1.ws.send(JSON.stringify({ type: 'hello', payload: { token: u1.data.token } }));
    c2.ws.send(JSON.stringify({ type: 'hello', payload: { token: u2.data.token } }));
    await c1.waitFor((m) => m.type === 'online_stats');
    await c2.waitFor((m) => m.type === 'online_stats');

    // 3. Quiz anti-cheat: create Quiz room, add bot, start -> correctIndex MUST be -1 & only 1 question sent
    c1.ws.send(JSON.stringify({ type: 'room_create', payload: { gameId: 'quiz' } }));
    const lobbyMsg = await c1.waitFor((m) => m.type === 'room_state');
    const roomCode = (lobbyMsg.payload as { code: string }).code;
    assert.ok(roomCode);

    c1.ws.send(JSON.stringify({ type: 'room_add_bot', payload: { difficulty: 'easy' } }));
    await c1.waitFor(
      (m) => m.type === 'room_state' && ((m.payload as { players: unknown[] }).players.length === 2)
    );
    c1.ws.send(JSON.stringify({ type: 'room_start' }));
    const quizPlaying = await c1.waitFor(
      (m) => m.type === 'room_state' && (m.payload as { status: string }).status === 'playing'
    );
    const quizState = (quizPlaying.payload as {
      gameState: { questions: Array<{ correctIndex: number }>; totalQuestions: number };
    }).gameState;
    assert.equal(quizState.questions.length, 1, 'Future quiz questions must be hidden');
    assert.equal(quizState.questions[0].correctIndex, -1, 'Current correctIndex must be hidden during question phase');
    assert.equal(quizState.totalQuestions, 15);

    // Leave Quiz room (only bot remains -> room must be cleaned up immediately!)
    c1.ws.send(JSON.stringify({ type: 'room_leave' }));
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(srv.roomManager.getRoomCount(), 0, 'Bot-only room must be cleaned up');

    // 4. Matchmaking separation: Snake Tron vs Snake Arena must NOT match each other
    c1.ws.send(
      JSON.stringify({
        type: 'matchmaking_join',
        payload: { gameId: 'snake', configOverrides: { snakeMode: 'tron' } },
      })
    );
    c2.ws.send(
      JSON.stringify({
        type: 'matchmaking_join',
        payload: { gameId: 'snake', configOverrides: { snakeMode: 'arena' } },
      })
    );
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(srv.roomManager.getRoomCount(), 0, 'Different Snake modes must not match');

    c1.ws.send(JSON.stringify({ type: 'matchmaking_cancel' }));
    c2.ws.send(JSON.stringify({ type: 'matchmaking_cancel' }));

    // 5. Multiplayer voluntary leave mid-game ends match immediately for remaining player
    c1.ws.send(JSON.stringify({ type: 'room_create', payload: { gameId: 'snake' } }));
    const snakeLobby = await c1.waitFor(
      (m) =>
        m.type === 'room_state' &&
        (m.payload as { gameId: string; status: string }).gameId === 'snake' &&
        (m.payload as { status: string }).status === 'lobby'
    );
    const snakeCode = (snakeLobby.payload as { code: string }).code;

    c2.ws.send(JSON.stringify({ type: 'room_join', payload: { code: snakeCode } }));
    await c2.waitFor(
      (m) => m.type === 'room_state' && (m.payload as { code: string }).code === snakeCode
    );
    c2.ws.send(JSON.stringify({ type: 'room_toggle_ready' }));
    await c1.waitFor(
      (m) =>
        m.type === 'room_state' &&
        (m.payload as { players: Array<{ id: string; ready: boolean }> }).players.length === 2 &&
        (m.payload as { players: Array<{ ready: boolean }> }).players.every((p) => p.ready)
    );

    c1.ws.send(JSON.stringify({ type: 'room_start' }));
    await c1.waitFor(
      (m) =>
        m.type === 'room_state' &&
        (m.payload as { code: string; status: string }).code === snakeCode &&
        (m.payload as { status: string }).status === 'playing'
    );

    // Player 2 voluntarily leaves mid-game -> Player 1 must immediately win
    c2.ws.send(JSON.stringify({ type: 'room_leave' }));
    const matchEnd = await c1.waitFor(
      (m) =>
        m.type === 'room_state' &&
        (m.payload as { code: string; status: string }).code === snakeCode &&
        (m.payload as { status: string }).status === 'match_end'
    );
    const result = (matchEnd.payload as { result: { winnerId: string } }).result;
    assert.equal(result.winnerId, u1.data.user.id);

    c1.ws.close();
    c2.ws.close();
  } finally {
    await srv.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Server Directory & Invites: broadcasts online & offline accounts without username, uses 4-digit room codes, and delivers room invites', async () => {
  const { srv, baseUrl, wsUrl, tmpDir } = await startTestServer();
  try {
    const u1 = await registerUser(baseUrl, 'host_user');
    const u2 = await registerUser(baseUrl, 'online_friend');
    const u3 = await registerUser(baseUrl, 'offline_friend');
    assert.ok(u1.data.token && u2.data.token && u1.data.user && u2.data.user && u3.data.user);

    const c1 = await connectWs(wsUrl);
    const c2 = await connectWs(wsUrl);
    c1.ws.send(JSON.stringify({ type: 'hello', payload: { token: u1.data.token } }));
    c2.ws.send(JSON.stringify({ type: 'hello', payload: { token: u2.data.token } }));

    // Wait until c1 sees directory with 2 online users + 1 offline user (total 3)
    const dirMsg = await c1.waitFor((m) => {
      if (m.type !== 'users_directory') return false;
      const payload = m.payload as {
        users: Array<{ id: string; nickname: string; online: boolean; username?: string }>;
        totalRegistered?: number;
      };
      return (
        payload.users.length === 3 &&
        payload.users.filter((u) => u.online).length === 2 &&
        payload.totalRegistered === 3
      );
    });
    const dirPayload = dirMsg.payload as {
      users: Array<{ id: string; nickname: string; online: boolean; username?: string }>;
      totalRegistered?: number;
    };
    assert.equal(dirPayload.totalRegistered, 3);
    const offlineEntry = dirPayload.users.find((u) => u.id === u3.data.user!.id);
    assert.ok(offlineEntry, 'Offline registered account must appear in users_directory');
    assert.equal(offlineEntry.online, false);
    assert.equal(offlineEntry.nickname, 'offline_friend');
    assert.equal(
      dirPayload.users.every((u) => !('username' in u)),
      true,
      'Login username must be omitted from public users_directory'
    );

    // Host creates a Snake room (defaults to max 8 players, 4-digit code) and invites online_friend
    c1.ws.send(JSON.stringify({ type: 'room_create', payload: { gameId: 'snake' } }));
    const lobby = await c1.waitFor((m) => m.type === 'room_state');
    const roomPayload = lobby.payload as { code: string; config: { maxPlayers: number } };
    assert.match(roomPayload.code, /^\d{4}$/, 'Room code must be 4 digits');
    assert.equal(roomPayload.config.maxPlayers, 8);

    c1.ws.send(JSON.stringify({ type: 'room_invite', payload: { targetUserId: u2.data.user.id } }));
    const inviteMsg = await c2.waitFor((m) => m.type === 'room_invite_received');
    const inv = inviteMsg.payload as { roomCode: string; gameId: string; fromNickname: string };
    assert.equal(inv.roomCode, roomPayload.code);
    assert.equal(inv.gameId, 'snake');
    assert.equal(inv.fromNickname, 'host_user');

    c1.ws.close();
    c2.ws.close();
  } finally {
    await srv.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Server Security P0: blocks X-Forwarded-For rate-limit spoof, enforces WS auth timeout & validates WS payloads', async () => {
  const { srv, baseUrl, wsUrl, tmpDir } = await startTestServer({
    loginMaxPerWindow: 2,
    wsAuthTimeoutMs: 250,
    trustProxy: false,
  });
  try {
    const reg = await registerUser(baseUrl, 'sec_user');
    assert.equal(reg.status, 201);
    assert.ok(reg.data.token && reg.data.user);

    // 1. Spoofing X-Forwarded-For must NOT bypass login rate limit when trustProxy=false
    for (let i = 0; i < 2; i++) {
      const bad = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': `203.0.113.${i + 10}`,
        },
        body: JSON.stringify({ username: 'sec_user', password: 'wrongpassword' }),
      });
      assert.equal(bad.status, 401);
    }
    const spoofedLimited = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.99',
      },
      body: JSON.stringify({ username: 'sec_user', password: 'password123' }),
    });
    assert.equal(spoofedLimited.status, 429, 'Spoofed X-Forwarded-For must still hit 429');

    // 2. Unauthenticated WS connection must be closed with 4001 after wsAuthTimeoutMs
    const idleWs = await connectWs(wsUrl);
    const closePromise = idleWs.waitForClose(2000);
    const authErr = await idleWs.waitFor((m) => m.type === 'auth_error', 2000);
    assert.equal(authErr.type, 'auth_error');
    const closed = await closePromise;
    assert.equal(closed.code, 4001);

    // 3. update_profile over WS is ignored (cannot inject NaN avatarId) & invalid bot difficulty rejected
    const authed = await connectWs(wsUrl);
    authed.ws.send(JSON.stringify({ type: 'hello', payload: { token: reg.data.token } }));
    await authed.waitFor((m) => m.type === 'online_stats');

    authed.ws.send(JSON.stringify({ type: 'room_create', payload: { gameId: 'caro' } }));
    const created = await authed.waitFor((m) => m.type === 'room_state');
    const initialAvatar = (
      created.payload as { players: Array<{ id: string; avatarId: number; nickname: string }> }
    ).players[0].avatarId;

    // Send malformed update_profile & invalid bot difficulty
    authed.ws.send(
      JSON.stringify({ type: 'update_profile', payload: { nickname: 'Hacked', avatarId: 'nan' } })
    );
    authed.ws.send(JSON.stringify({ type: 'room_add_bot', payload: { difficulty: 'impossible' } }));
    const errMsg = await authed.waitFor((m) => m.type === 'error');
    assert.match(String(errMsg.payload?.message ?? ''), /Độ khó Bot không hợp lệ/);

    // Add a valid bot and verify host profile was NOT corrupted by update_profile
    authed.ws.send(JSON.stringify({ type: 'room_add_bot', payload: { difficulty: 'hard' } }));
    const updated = await authed.waitFor(
      (m) =>
        m.type === 'room_state' &&
        (m.payload as { players: unknown[] }).players.length === 2
    );
    const players = (
      updated.payload as { players: Array<{ id: string; avatarId: number; nickname: string; isBot: boolean }> }
    ).players;
    const host = players.find((p) => p.id === reg.data.user!.id)!;
    assert.equal(host.nickname, 'sec_user');
    assert.equal(host.avatarId, initialAvatar);
    assert.equal(Number.isFinite(host.avatarId), true);
    assert.equal(players.filter((p) => p.isBot).length, 1);

    authed.ws.close();
  } finally {
    await srv.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Server Reconnect & AI Takeover: schedules Quiz bot mid-question, cleanly reclaims slot & purges on back_lobby', async () => {
  const { srv, baseUrl, wsUrl, tmpDir } = await startTestServer({
    reconnectGraceMs: 180,
  });
  try {
    const u1 = await registerUser(baseUrl, 'quiz_host');
    const u2 = await registerUser(baseUrl, 'quiz_guest');
    assert.ok(u1.data.token && u2.data.token && u1.data.user && u2.data.user);

    const c1 = await connectWs(wsUrl);
    const c2 = await connectWs(wsUrl);
    c1.ws.send(JSON.stringify({ type: 'hello', payload: { token: u1.data.token } }));
    c2.ws.send(JSON.stringify({ type: 'hello', payload: { token: u2.data.token } }));
    await c1.waitFor((m) => m.type === 'online_stats');
    await c2.waitFor((m) => m.type === 'online_stats');

    c1.ws.send(JSON.stringify({ type: 'room_create', payload: { gameId: 'quiz' } }));
    const lobby = await c1.waitFor((m) => m.type === 'room_state');
    const code = (lobby.payload as { code: string }).code;

    c2.ws.send(JSON.stringify({ type: 'room_join', payload: { code } }));
    await c2.waitFor((m) => m.type === 'room_state' && (m.payload as { code: string }).code === code);
    c2.ws.send(JSON.stringify({ type: 'room_toggle_ready' }));
    await c1.waitFor(
      (m) =>
        m.type === 'room_state' &&
        (m.payload as { players: Array<{ ready: boolean }> }).players.length === 2 &&
        (m.payload as { players: Array<{ ready: boolean }> }).players.every((p) => p.ready)
    );

    c1.ws.send(JSON.stringify({ type: 'room_start' }));
    await c1.waitFor(
      (m) => m.type === 'room_state' && (m.payload as { status: string }).status === 'playing'
    );

    // Host answers question 0, then guest disconnects mid-question
    c1.messages.length = 0;
    c1.ws.send(JSON.stringify({ type: 'game_action', payload: { optionIndex: 0 } }));
    c2.ws.close();

    // After reconnectGraceMs (180ms), guest slot becomes AI takeover
    const takeoverState = await c1.waitFor((m) => {
      if (m.type !== 'room_state') return false;
      const ps = (m.payload as { players: Array<{ id: string; isBot: boolean; nickname: string }> }).players;
      const g = ps.find((p) => p.id === u2.data.user!.id);
      return Boolean(g && g.isBot && g.nickname.includes('(AI)'));
    }, 2500);
    assert.ok(takeoverState);

    // Takeover AI must be scheduled for the active question and resolve round to 'reveal' well before 10s deadline
    const revealed = await c1.waitFor((m) => {
      if (m.type !== 'room_state') return false;
      const gs = (m.payload as { gameState?: { phase?: string } }).gameState;
      return gs?.phase === 'reveal';
    }, 6500);
    assert.ok(revealed);

    // Guest reconnects and must cleanly reclaim slot (isBot=false, original nickname restored)
    c1.messages.length = 0;
    const c2Re = await connectWs(wsUrl);
    c2Re.ws.send(JSON.stringify({ type: 'hello', payload: { token: u2.data.token } }));
    const reclaimed = await c1.waitFor((m) => {
      if (m.type !== 'room_state') return false;
      const ps = (
        m.payload as { players: Array<{ id: string; isBot: boolean; nickname: string; connected: boolean }> }
      ).players;
      const g = ps.find((p) => p.id === u2.data.user!.id);
      return Boolean(g && !g.isBot && g.connected && g.nickname === 'quiz_guest');
    }, 2500);
    assert.ok(reclaimed);

    // Disconnect guest again, wait for takeover, then host goes back to lobby -> AI takeover slot must be purged
    c1.messages.length = 0;
    c2Re.ws.close();
    await c1.waitFor((m) => {
      if (m.type !== 'room_state') return false;
      const ps = (m.payload as { players: Array<{ id: string; isBot: boolean }> }).players;
      const g = ps.find((p) => p.id === u2.data.user!.id);
      return Boolean(g && g.isBot);
    }, 2500);

    c1.messages.length = 0;
    c1.ws.send(JSON.stringify({ type: 'room_back_lobby' }));
    const backLobby = await c1.waitFor(
      (m) => m.type === 'room_state' && (m.payload as { status: string }).status === 'lobby',
      2500
    );
    const lobbyPlayers = (backLobby.payload as { players: Array<{ id: string }> }).players;
    assert.equal(lobbyPlayers.length, 1, 'Unreclaimed AI takeover slot must be purged on back_lobby');
    assert.equal(lobbyPlayers[0].id, u1.data.user.id);

    c1.ws.close();
  } finally {
    await srv.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Server P2: AuthStore atomic write & session TTL, Snake packed wire + countdown broadcast, and Option A room config', async () => {
  const { srv, baseUrl, wsUrl, tmpDir } = await startTestServer({
    sessionTtlMs: 250,
  });
  try {
    // 1. Register persists atomically with no leftover .tmp files
    const u1 = await registerUser(baseUrl, 'ttl_user');
    assert.equal(u1.status, 201);
    assert.ok(u1.data.token && u1.data.user);
    const filesInData = fs.readdirSync(tmpDir);
    assert.ok(filesInData.includes('users.json'));
    assert.ok(filesInData.includes('sessions.json'));
    assert.equal(
      filesInData.some((f) => f.endsWith('.tmp')),
      false,
      'Atomic write must not leave stray .tmp files'
    );

    // 2. Option A room config (bestOf=3, msSize=large, quizCategory=math, c4Cols=7) & Snake wire packing
    const c1 = await connectWs(wsUrl);
    c1.ws.send(JSON.stringify({ type: 'hello', payload: { token: u1.data.token } }));
    await c1.waitFor((m) => m.type === 'online_stats');

    c1.ws.send(
      JSON.stringify({
        type: 'room_create',
        payload: { gameId: 'connect4', configOverrides: { c4Cols: 7, c4Rows: 6, bestOf: 3 } },
      })
    );
    const c4Lobby = await c1.waitFor(
      (m) => m.type === 'room_state' && (m.payload as { gameId: string }).gameId === 'connect4'
    );
    const c4Cfg = (c4Lobby.payload as { config: { c4Cols: number; c4Rows: number; bestOf: number } }).config;
    assert.equal(c4Cfg.c4Cols, 7);
    assert.equal(c4Cfg.c4Rows, 6);
    assert.equal(c4Cfg.bestOf, 3);

    // Create Snake room, add bot, start -> verify bodyPacked wire format & live countdown turn broadcast
    c1.messages.length = 0;
    c1.ws.send(JSON.stringify({ type: 'room_create', payload: { gameId: 'snake' } }));
    await c1.waitFor((m) => m.type === 'room_state');
    c1.ws.send(JSON.stringify({ type: 'room_add_bot', payload: { difficulty: 'easy' } }));
    await c1.waitFor(
      (m) => m.type === 'room_state' && (m.payload as { players: unknown[] }).players.length === 2
    );
    c1.messages.length = 0;
    c1.ws.send(JSON.stringify({ type: 'room_start' }));
    const snakeStart = await c1.waitFor(
      (m) => m.type === 'room_state' && (m.payload as { status: string }).status === 'playing'
    );
    const snakeWire = (
      snakeStart.payload as {
        gameState: { snakes: Record<string, { body?: unknown; bodyPacked?: number[]; pendingDir: string }> };
      }
    ).gameState;
    const mySnakeWire = snakeWire.snakes[u1.data.user.id];
    assert.equal(mySnakeWire.body, undefined, 'Snake wire format should omit verbose object body');
    assert.ok(Array.isArray(mySnakeWire.bodyPacked) && mySnakeWire.bodyPacked.length === 6);

    // Turn during 3s countdown -> server must broadcast updated pendingDir immediately
    c1.messages.length = 0;
    c1.ws.send(JSON.stringify({ type: 'game_action', payload: { dir: 'down' } }));
    const turned = await c1.waitFor((m) => {
      if (m.type !== 'room_state') return false;
      const gs = (m.payload as { gameState?: { snakes?: Record<string, { pendingDir?: string }> } }).gameState;
      return gs?.snakes?.[u1.data.user!.id]?.pendingDir === 'down';
    }, 1000);
    assert.ok(turned);

    // 3. Wait for sessionTtlMs (250ms) to elapse -> /api/auth/me must return 401 & pruneExpiredSessions clears it
    await new Promise((r) => setTimeout(r, 320));
    const meExpired = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${u1.data.token}` },
    });
    assert.equal(meExpired.status, 401, 'Expired session token must be rejected');

    c1.ws.close();
  } finally {
    await srv.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Server Regressions: hashed session tokens, API 404 JSON, Minesweeper seed redaction, BO3 forfeit, WS 4000 replace & lobby disconnect guard', async () => {
  const { srv, baseUrl, wsUrl, tmpDir } = await startTestServer({
    reconnectGraceMs: 250,
  });
  try {
    // 1. Unknown /api/* route returns 404 JSON instead of SPA HTML
    const notFound = await fetch(`${baseUrl}/api/nonexistent`);
    assert.equal(notFound.status, 404);
    const nfJson = (await notFound.json()) as { error?: string };
    assert.ok(nfJson.error);

    // 2. Register users; sessions.json stores SHA-256 hash, never plaintext Bearer token
    const u1 = await registerUser(baseUrl, 'reg_host');
    const u2 = await registerUser(baseUrl, 'reg_guest');
    assert.ok(u1.data.token && u2.data.token && u1.data.user && u2.data.user);
    const rawSessions = fs.readFileSync(path.join(tmpDir, 'sessions.json'), 'utf-8');
    assert.equal(rawSessions.includes(u1.data.token), false, 'Plaintext session token must not be written to disk');
    const parsedSessions = JSON.parse(rawSessions) as Record<string, unknown>;
    assert.ok(
      Object.keys(parsedSessions).every((k) => /^[a-f0-9]{64}$/.test(k)),
      'Session storage keys must be SHA-256 hex digests'
    );

    // Non-string profile nickname returns 400 instead of "[object Object]"
    const badProfile = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${u1.data.token}`,
      },
      body: JSON.stringify({ nickname: { bad: true } }),
    });
    assert.equal(badProfile.status, 400);

    // 3. Minesweeper hides seed & safeStartIdx during active gameplay
    const c1 = await connectWs(wsUrl);
    const c2 = await connectWs(wsUrl);
    c1.ws.send(JSON.stringify({ type: 'hello', payload: { token: u1.data.token } }));
    c2.ws.send(JSON.stringify({ type: 'hello', payload: { token: u2.data.token } }));
    await c1.waitFor((m) => m.type === 'online_stats');
    await c2.waitFor((m) => m.type === 'online_stats');

    c1.ws.send(JSON.stringify({ type: 'room_create', payload: { gameId: 'minesweeper' } }));
    await c1.waitFor((m) => m.type === 'room_state');
    c1.ws.send(JSON.stringify({ type: 'room_add_bot', payload: { difficulty: 'easy' } }));
    await c1.waitFor(
      (m) => m.type === 'room_state' && ((m.payload as { players: unknown[] }).players.length === 2)
    );
    c1.messages.length = 0;
    c1.ws.send(JSON.stringify({ type: 'room_start' }));
    const msStart = await c1.waitFor(
      (m) => m.type === 'room_state' && (m.payload as { status: string }).status === 'playing'
    );
    const msGs = (msStart.payload as { gameState: { seed: string; safeStartIdx: number; map: { safeStartIdx: number } } }).gameState;
    assert.equal(msGs.seed, '', 'Minesweeper seed must be redacted during active gameplay');
    assert.equal(msGs.safeStartIdx, -1, 'Minesweeper safeStartIdx must be redacted during active gameplay');
    assert.equal(msGs.map.safeStartIdx, -1);

    c1.ws.send(JSON.stringify({ type: 'room_leave' }));

    // 4. Matchmaking keeps Caro blockTwoEnds=true and false strictly separate
    c1.ws.send(
      JSON.stringify({
        type: 'matchmaking_join',
        payload: { gameId: 'caro', configOverrides: { caroBlockTwoEnds: true } },
      })
    );
    c2.ws.send(
      JSON.stringify({
        type: 'matchmaking_join',
        payload: { gameId: 'caro', configOverrides: { caroBlockTwoEnds: false } },
      })
    );
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(srv.roomManager.getRoomCount(), 0, 'Different Caro blockTwoEnds rules must not match');
    c1.ws.send(JSON.stringify({ type: 'matchmaking_cancel' }));
    c2.ws.send(JSON.stringify({ type: 'matchmaking_cancel' }));

    // 5. BO3 1v1 voluntary leave mid-game ends the entire series immediately (no 1-player round_end)
    c1.messages.length = 0;
    c1.ws.send(
      JSON.stringify({
        type: 'room_create',
        payload: { gameId: 'caro', configOverrides: { bestOf: 3 } },
      })
    );
    const bo3Lobby = await c1.waitFor(
      (m) => m.type === 'room_state' && (m.payload as { gameId: string }).gameId === 'caro'
    );
    const bo3Code = (bo3Lobby.payload as { code: string }).code;
    c2.ws.send(JSON.stringify({ type: 'room_join', payload: { code: bo3Code } }));
    await c2.waitFor((m) => m.type === 'room_state' && (m.payload as { code: string }).code === bo3Code);
    c2.ws.send(JSON.stringify({ type: 'room_toggle_ready' }));
    await c1.waitFor(
      (m) =>
        m.type === 'room_state' &&
        (m.payload as { players: Array<{ ready: boolean }> }).players.length === 2 &&
        (m.payload as { players: Array<{ ready: boolean }> }).players.every((p) => p.ready)
    );
    c1.ws.send(JSON.stringify({ type: 'room_start' }));
    await c1.waitFor(
      (m) =>
        m.type === 'room_state' &&
        (m.payload as { code: string; status: string }).code === bo3Code &&
        (m.payload as { status: string }).status === 'playing'
    );
    c1.messages.length = 0;
    c2.ws.send(JSON.stringify({ type: 'room_leave' }));
    const bo3End = await c1.waitFor(
      (m) =>
        m.type === 'room_state' &&
        (m.payload as { code: string; status: string }).code === bo3Code &&
        (m.payload as { status: string }).status === 'match_end'
    );
    assert.equal(
      (bo3End.payload as { result: { isSeriesOver: boolean; winnerId: string } }).result.isSeriesOver,
      true
    );
    assert.equal(
      (bo3End.payload as { result: { winnerId: string } }).result.winnerId,
      u1.data.user.id
    );

    // 6. Session replacement closes previous socket with code 4000, and room_start rejects disconnected lobby players
    const c1Tab2 = await connectWs(wsUrl);
    const oldClosePromise = c1.waitForClose(2000);
    c1Tab2.ws.send(JSON.stringify({ type: 'hello', payload: { token: u1.data.token } }));
    const oldClose = await oldClosePromise;
    assert.equal(oldClose.code, 4000, 'Replaced session socket must close with code 4000');

    // Create a Caro room, join guest, start -> disconnect guest -> host backs to lobby -> host cannot restart while guest is disconnected
    c1Tab2.messages.length = 0;
    c1Tab2.ws.send(JSON.stringify({ type: 'room_create', payload: { gameId: 'caro' } }));
    const guardLobby = await c1Tab2.waitFor((m) => m.type === 'room_state');
    const guardCode = (guardLobby.payload as { code: string }).code;
    c2.ws.send(JSON.stringify({ type: 'room_join', payload: { code: guardCode } }));
    await c2.waitFor((m) => m.type === 'room_state' && (m.payload as { code: string }).code === guardCode);
    c2.ws.send(JSON.stringify({ type: 'room_toggle_ready' }));
    await c1Tab2.waitFor(
      (m) =>
        m.type === 'room_state' &&
        (m.payload as { code: string }).code === guardCode &&
        (m.payload as { players: Array<{ ready: boolean }> }).players.length === 2 &&
        (m.payload as { players: Array<{ ready: boolean }> }).players.every((p) => p.ready)
    );
    c1Tab2.ws.send(JSON.stringify({ type: 'room_start' }));
    await c1Tab2.waitFor(
      (m) =>
        m.type === 'room_state' &&
        (m.payload as { code: string; status: string }).code === guardCode &&
        (m.payload as { status: string }).status === 'playing'
    );
    c2.ws.close();
    await c1Tab2.waitFor(
      (m) =>
        m.type === 'room_state' &&
        (m.payload as { code: string; players: Array<{ id: string; connected: boolean }> }).code === guardCode &&
        (m.payload as { players: Array<{ id: string; connected: boolean }> }).players.some(
          (p) => p.id === u2.data.user!.id && !p.connected
        )
    );
    c1Tab2.messages.length = 0;
    c1Tab2.ws.send(JSON.stringify({ type: 'room_back_lobby' }));
    await c1Tab2.waitFor(
      (m) =>
        m.type === 'room_state' &&
        (m.payload as { code: string; status: string }).code === guardCode &&
        (m.payload as { status: string }).status === 'lobby'
    );
    c1Tab2.ws.send(JSON.stringify({ type: 'room_start' }));
    const startErr = await c1Tab2.waitFor((m) => m.type === 'error');
    assert.match(String(startErr.payload?.message ?? ''), /mất kết nối/);

    c1Tab2.ws.close();
  } finally {
    await srv.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
