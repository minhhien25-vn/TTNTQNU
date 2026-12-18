import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { AuthStore } from './server/authStore.ts';
import { RoomManager } from './server/roomManager.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface AppServerOptions {
  dataDir?: string;
  enableVite?: boolean;
  heartbeatIntervalMs?: number;
  registerMaxPerWindow?: number;
  loginMaxPerWindow?: number;
  trustProxy?: boolean;
  reconnectGraceMs?: number;
  wsAuthTimeoutMs?: number;
  sessionTtlMs?: number;
}

export interface RunningAppServer {
  app: express.Express;
  httpServer: http.Server;
  wss: WebSocketServer;
  roomManager: RoomManager;
  authStore: AuthStore;
  close: () => Promise<void>;
}

interface HeartbeatSocket extends WebSocket {
  isAlive?: boolean;
  authTimer?: ReturnType<typeof setTimeout>;
}

export async function createAppServer(opts: AppServerOptions = {}): Promise<RunningAppServer> {
  const dataDir = opts.dataDir ?? path.resolve(__dirname, 'data');
  const enableVite = opts.enableVite ?? process.env.NODE_ENV !== 'production';
  const heartbeatMs = opts.heartbeatIntervalMs ?? 25_000;
  const wsAuthTimeoutMs = opts.wsAuthTimeoutMs ?? 10_000;
  const trustProxy = opts.trustProxy ?? process.env.TRUST_PROXY === 'true';

  const authStore = new AuthStore({
    dataDir,
    registerMaxPerWindow: opts.registerMaxPerWindow,
    loginMaxPerWindow: opts.loginMaxPerWindow,
    trustProxy,
    sessionTtlMs: opts.sessionTtlMs,
  });
  const roomManager = new RoomManager(authStore, {
    reconnectGraceMs: opts.reconnectGraceMs,
  });

  const app = express();
  if (trustProxy) {
    app.set('trust proxy', 1);
  }
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, online: roomManager.getOnlineCounts() });
  });

  authStore.mountRoutes(app, {
    onProfileUpdated: (user) => roomManager.syncUserProfile(user),
    onUserRegistered: () => roomManager.broadcastUsersDirectory(),
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Không tìm thấy endpoint API.' });
  });

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws', maxPayload: 64 * 1024 });

  wss.on('connection', (rawWs) => {
    const ws = rawWs as HeartbeatSocket;
    ws.isAlive = true;

    const clearAuthTimer = () => {
      if (ws.authTimer) {
        clearTimeout(ws.authTimer);
        ws.authTimer = undefined;
      }
    };

    ws.authTimer = setTimeout(() => {
      ws.authTimer = undefined;
      if (!roomManager.isSocketAuthenticated(ws) && ws.readyState === ws.OPEN) {
        try {
          ws.send(
            JSON.stringify({
              type: 'auth_error',
              payload: { message: 'Hết thời gian xác thực kết nối.' },
            })
          );
        } catch {
          // ignore
        }
        ws.close(4001, 'Auth timeout');
      }
    }, wsAuthTimeoutMs);

    ws.on('pong', () => {
      ws.isAlive = true;
    });
    ws.on('message', (raw) => {
      ws.isAlive = true;
      roomManager.handleSocketMessage(ws, raw);
      if (roomManager.isSocketAuthenticated(ws)) {
        clearAuthTimer();
      }
    });
    ws.on('close', () => {
      clearAuthTimer();
      roomManager.handleSocketClose(ws);
    });
  });

  // Server-side WebSocket heartbeat to terminate half-open dead TCP connections
  const heartbeatTimer = setInterval(() => {
    for (const client of wss.clients) {
      const ws = client as HeartbeatSocket;
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      try {
        ws.ping();
      } catch {
        ws.terminate();
      }
    }
    authStore.pruneLimiters();
    roomManager.pruneLimiters();
  }, heartbeatMs);

  let viteClose: (() => Promise<void>) | null = null;
  if (enableVite) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    viteClose = () => vite.close();
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeatTimer);
    roomManager.dispose();
    for (const client of wss.clients) {
      const ws = client as HeartbeatSocket;
      if (ws.authTimer) {
        clearTimeout(ws.authTimer);
        ws.authTimer = undefined;
      }
      try {
        client.terminate();
      } catch {
        // ignore
      }
    }
    await new Promise<void>((resolve) => wss.close(() => resolve()));
    if (viteClose) {
      await viteClose().catch(() => {});
    }
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  };

  return { app, httpServer, wss, roomManager, authStore, close };
}

// Only auto-start when executed directly (not when imported by integration tests)
const isDirectEntry =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectEntry) {
  createAppServer()
    .then((running) => {
      const PORT = Number(process.env.PORT) || 3000;
      running.httpServer.listen(PORT, '0.0.0.0', () => {
        console.log(`San Giay server listening on http://0.0.0.0:${PORT}`);
      });

      const handleShutdown = (signal: string) => {
        console.log(`Received ${signal}, shutting down cleanly...`);
        running
          .close()
          .then(() => process.exit(0))
          .catch(() => process.exit(1));
      };
      process.once('SIGTERM', () => handleShutdown('SIGTERM'));
      process.once('SIGINT', () => handleShutdown('SIGINT'));
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}
