import type express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { clampInt } from '../src/game/matchController.ts';
import type { UserProfile } from '../src/game/types.ts';
import { SlidingWindowRateLimiter } from './rateLimit.ts';

export interface StoredUser {
  id: string;
  username: string;
  usernameLower: string;
  passwordSalt: string;
  passwordHash: string;
  nickname: string;
  avatarId: number;
  createdAt: number;
}

export interface AuthStoreOptions {
  dataDir: string;
  registerMaxPerWindow?: number;
  loginMaxPerWindow?: number;
  trustProxy?: boolean;
  sessionTtlMs?: number;
}

interface StoredSession {
  userId: string;
  expiresAt: number;
}

const DEFAULT_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function atomicWriteFileSync(filePath: string, data: string): void {
  const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmpPath, data, 'utf-8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup failure
    }
    throw err;
  }
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string, salt: string, expectedHex: string): boolean {
  const actual = Buffer.from(hashPassword(password, salt), 'hex');
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function toPublicUser(u: StoredUser): UserProfile {
  return {
    id: u.id,
    username: u.username,
    nickname: u.nickname,
    avatarId: u.avatarId,
  };
}

function extractBearerToken(req: express.Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return auth.slice(7).trim() || null;
}

function getClientIp(req: express.Request, trustProxy: boolean): string {
  if (trustProxy) {
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd.trim()) {
      return fwd.split(',')[0].trim();
    }
  }
  return req.socket.remoteAddress || 'unknown';
}

export class AuthStore {
  private readonly dataDir: string;
  private readonly usersFile: string;
  private readonly sessionsFile: string;
  private readonly usersById = new Map<string, StoredUser>();
  private readonly usersByUsername = new Map<string, StoredUser>();
  private readonly sessions = new Map<string, StoredSession>(); // token -> { userId, expiresAt }
  private readonly registerLimiter: SlidingWindowRateLimiter;
  private readonly loginLimiter: SlidingWindowRateLimiter;
  private readonly trustProxy: boolean;
  private readonly sessionTtlMs: number;

  constructor(opts: AuthStoreOptions) {
    this.dataDir = opts.dataDir;
    this.usersFile = path.join(opts.dataDir, 'users.json');
    this.sessionsFile = path.join(opts.dataDir, 'sessions.json');
    this.registerLimiter = new SlidingWindowRateLimiter(opts.registerMaxPerWindow ?? 15, 10 * 60_000);
    this.loginLimiter = new SlidingWindowRateLimiter(opts.loginMaxPerWindow ?? 25, 10 * 60_000);
    this.trustProxy = Boolean(opts.trustProxy);
    this.sessionTtlMs = opts.sessionTtlMs ?? DEFAULT_SESSION_TTL_MS;
    this.load();
  }

  private ensureDir(): void {
    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true });
    }
  }

  private load(): void {
    try {
      if (fs.existsSync(this.usersFile)) {
        const raw = JSON.parse(fs.readFileSync(this.usersFile, 'utf-8')) as StoredUser[];
        for (const u of raw) {
          if (u && u.id && u.usernameLower) {
            this.usersById.set(u.id, u);
            this.usersByUsername.set(u.usernameLower, u);
          }
        }
      }
      if (fs.existsSync(this.sessionsFile)) {
        const now = Date.now();
        const raw = JSON.parse(fs.readFileSync(this.sessionsFile, 'utf-8')) as Record<
          string,
          string | StoredSession
        >;
        let prunedOrUpgraded = false;
        for (const [token, entry] of Object.entries(raw)) {
          if (typeof entry === 'string') {
            if (this.usersById.has(entry)) {
              this.sessions.set(token, { userId: entry, expiresAt: now + this.sessionTtlMs });
              prunedOrUpgraded = true;
            } else {
              prunedOrUpgraded = true;
            }
          } else if (entry && typeof entry.userId === 'string' && typeof entry.expiresAt === 'number') {
            if (entry.expiresAt > now && this.usersById.has(entry.userId)) {
              this.sessions.set(token, entry);
            } else {
              prunedOrUpgraded = true;
            }
          } else {
            prunedOrUpgraded = true;
          }
        }
        if (prunedOrUpgraded) {
          this.saveSessions();
        }
      }
    } catch (err) {
      console.warn('Could not load auth store:', err);
    }
  }

  private saveUsers(): void {
    this.ensureDir();
    atomicWriteFileSync(
      this.usersFile,
      JSON.stringify(Array.from(this.usersById.values()), null, 2)
    );
  }

  private saveSessions(): void {
    this.ensureDir();
    const obj: Record<string, StoredSession> = {};
    for (const [t, sess] of this.sessions.entries()) obj[t] = sess;
    atomicWriteFileSync(this.sessionsFile, JSON.stringify(obj, null, 2));
  }

  private issueSession(userId: string): string {
    const token = crypto.randomBytes(32).toString('hex');
    this.sessions.set(token, { userId, expiresAt: Date.now() + this.sessionTtlMs });
    this.saveSessions();
    return token;
  }

  public resolveToken(token: string | null | undefined, now = Date.now()): StoredUser | null {
    if (!token) return null;
    const sess = this.sessions.get(token);
    if (!sess) return null;
    if (sess.expiresAt <= now) {
      this.sessions.delete(token);
      this.saveSessions();
      return null;
    }
    return this.usersById.get(sess.userId) ?? null;
  }

  public listAllUsers(): StoredUser[] {
    return Array.from(this.usersById.values());
  }

  public pruneExpiredSessions(now = Date.now()): number {
    let removed = 0;
    for (const [token, sess] of this.sessions.entries()) {
      if (sess.expiresAt <= now || !this.usersById.has(sess.userId)) {
        this.sessions.delete(token);
        removed++;
      }
    }
    if (removed > 0) {
      this.saveSessions();
    }
    return removed;
  }

  public pruneLimiters(): void {
    this.registerLimiter.prune();
    this.loginLimiter.prune();
    this.pruneExpiredSessions();
  }

  public mountRoutes(
    app: express.Express,
    hooks?: {
      onProfileUpdated?: (user: StoredUser) => void;
      onUserRegistered?: (user: StoredUser) => void;
    }
  ): void {
    app.post('/api/auth/register', (req, res) => {
      const ip = getClientIp(req, this.trustProxy);
      if (!this.registerLimiter.allow(ip)) {
        res.status(429).json({ error: 'Bạn thao tác đăng ký quá nhanh. Vui lòng thử lại sau vài phút.' });
        return;
      }

      const rawUsername = String(req.body?.username ?? '').trim();
      const password = String(req.body?.password ?? '');
      const confirmPassword = String(req.body?.confirmPassword ?? '');

      if (rawUsername.length < 3 || rawUsername.length > 20) {
        res.status(400).json({ error: 'Tên đăng nhập phải từ 3 đến 20 ký tự.' });
        return;
      }
      if (!/^[a-zA-Z0-9_.-]+$/.test(rawUsername)) {
        res.status(400).json({ error: 'Tên đăng nhập chỉ gồm chữ không dấu, số và ký tự _ . -' });
        return;
      }
      if (password.length < 6 || password.length > 64) {
        res.status(400).json({ error: 'Mật khẩu phải từ 6 đến 64 ký tự.' });
        return;
      }
      if (password !== confirmPassword) {
        res.status(400).json({ error: 'Mật khẩu nhập lại không khớp.' });
        return;
      }

      const usernameLower = rawUsername.toLowerCase();
      if (this.usersByUsername.has(usernameLower)) {
        res.status(409).json({ error: 'Tên đăng nhập này đã tồn tại.' });
        return;
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const user: StoredUser = {
        id: crypto.randomUUID(),
        username: rawUsername,
        usernameLower,
        passwordSalt: salt,
        passwordHash: hashPassword(password, salt),
        nickname: rawUsername,
        avatarId: Math.floor(Math.random() * 8),
        createdAt: Date.now(),
      };
      this.usersById.set(user.id, user);
      this.usersByUsername.set(user.usernameLower, user);
      this.saveUsers();

      const token = this.issueSession(user.id);
      hooks?.onUserRegistered?.(user);

      res.status(201).json({ token, user: toPublicUser(user) });
    });

    app.post('/api/auth/login', (req, res) => {
      const ip = getClientIp(req, this.trustProxy);
      if (!this.loginLimiter.allow(ip)) {
        res.status(429).json({ error: 'Bạn thử đăng nhập quá nhiều lần. Vui lòng đợi ít phút.' });
        return;
      }

      const rawUsername = String(req.body?.username ?? '').trim();
      const password = String(req.body?.password ?? '');
      const user = this.usersByUsername.get(rawUsername.toLowerCase());

      if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
        res.status(401).json({ error: 'Sai tên đăng nhập hoặc mật khẩu.' });
        return;
      }

      const token = this.issueSession(user.id);

      res.json({ token, user: toPublicUser(user) });
    });

    app.get('/api/auth/me', (req, res) => {
      const user = this.resolveToken(extractBearerToken(req));
      if (!user) {
        res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ.' });
        return;
      }
      res.json({ user: toPublicUser(user) });
    });

    app.post('/api/auth/logout', (req, res) => {
      const token = extractBearerToken(req);
      if (token && this.sessions.delete(token)) {
        this.saveSessions();
      }
      res.json({ ok: true });
    });

    app.patch('/api/auth/profile', (req, res) => {
      const user = this.resolveToken(extractBearerToken(req));
      if (!user) {
        res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ.' });
        return;
      }

      const nickname = String(req.body?.nickname ?? user.nickname).trim().slice(0, 20);
      if (nickname.length < 2) {
        res.status(400).json({ error: 'Biệt danh phải tối thiểu 2 ký tự.' });
        return;
      }
      const avatarId = clampInt(req.body?.avatarId, 0, 7, user.avatarId);

      user.nickname = nickname;
      user.avatarId = avatarId;
      this.saveUsers();
      hooks?.onProfileUpdated?.(user);

      res.json({ user: toPublicUser(user) });
    });
  }
}
