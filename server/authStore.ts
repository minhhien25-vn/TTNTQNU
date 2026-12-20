import type express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { clampInt } from '../src/game/matchController.ts';
import type { UserProfile } from '../src/game/types.ts';
import { SlidingWindowRateLimiter } from './rateLimit.ts';

const scryptAsync = promisify(crypto.scrypt);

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
// Dummy salt (16 bytes hex) & hash (64 bytes hex) used when login username does not exist
// so scrypt + timingSafeEqual always execute in constant work regardless of user existence.
const DUMMY_PASSWORD_SALT = 'a7e3b94f12c08d56e41f9b3a702c5d8e';
const DUMMY_PASSWORD_HASH =
  '9f4c2b8e1a7d3065c8e4f1a92d6b7035e1c8a4f2d7b93065a2e4c8f1d7b30956' +
  '4b8e2f1a9c7d3056e8a4c2f91b7d3065c4e8a2f1d9b73056a8e4c2f1d7b90365';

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

async function hashPassword(password: string, salt: string): Promise<string> {
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return derived.toString('hex');
}

async function verifyPassword(password: string, salt: string, expectedHex: string): Promise<boolean> {
  const actual = (await scryptAsync(password, salt, 64)) as Buffer;
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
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
  private readonly sessions = new Map<string, StoredSession>(); // sha256(token) -> { userId, expiresAt }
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
          unknown
        >;
        let pruned = false;
        for (const [tokenHash, entry] of Object.entries(raw)) {
          const isValidHash = /^[a-f0-9]{64}$/.test(tokenHash);
          const sess = entry as Partial<StoredSession> | null;
          if (
            isValidHash &&
            sess &&
            typeof sess.userId === 'string' &&
            typeof sess.expiresAt === 'number' &&
            sess.expiresAt > now &&
            this.usersById.has(sess.userId)
          ) {
            this.sessions.set(tokenHash, { userId: sess.userId, expiresAt: sess.expiresAt });
          } else {
            pruned = true;
          }
        }
        if (pruned) {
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
    const tokenHash = hashSessionToken(token);
    this.sessions.set(tokenHash, { userId, expiresAt: Date.now() + this.sessionTtlMs });
    this.saveSessions();
    return token;
  }

  public resolveToken(token: string | null | undefined, now = Date.now()): StoredUser | null {
    if (!token) return null;
    const tokenHash = hashSessionToken(token);
    const sess = this.sessions.get(tokenHash);
    if (!sess) return null;
    if (sess.expiresAt <= now) {
      this.sessions.delete(tokenHash);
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
    app.post('/api/auth/register', async (req, res) => {
      try {
        const ip = getClientIp(req, this.trustProxy);
        if (!this.registerLimiter.allow(ip)) {
          res.status(429).json({ error: 'Bạn thao tác đăng ký quá nhanh. Vui lòng thử lại sau vài phút.' });
          return;
        }

        if (
          typeof req.body?.username !== 'string' ||
          typeof req.body?.password !== 'string' ||
          typeof req.body?.confirmPassword !== 'string'
        ) {
          res.status(400).json({ error: 'Dữ liệu đăng ký không hợp lệ.' });
          return;
        }

        const rawUsername = req.body.username.trim();
        const password = req.body.password;
        const confirmPassword = req.body.confirmPassword;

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
        const passwordHash = await hashPassword(password, salt);
        if (this.usersByUsername.has(usernameLower)) {
          res.status(409).json({ error: 'Tên đăng nhập này đã tồn tại.' });
          return;
        }

        const user: StoredUser = {
          id: crypto.randomUUID(),
          username: rawUsername,
          usernameLower,
          passwordSalt: salt,
          passwordHash,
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
      } catch (err) {
        console.error('Register error:', err);
        res.status(500).json({ error: 'Lỗi máy chủ khi đăng ký tài khoản.' });
      }
    });

    app.post('/api/auth/login', async (req, res) => {
      try {
        const ip = getClientIp(req, this.trustProxy);
        if (!this.loginLimiter.allow(ip)) {
          res.status(429).json({ error: 'Bạn thử đăng nhập quá nhiều lần. Vui lòng đợi ít phút.' });
          return;
        }

        if (typeof req.body?.username !== 'string' || typeof req.body?.password !== 'string') {
          res.status(400).json({ error: 'Dữ liệu đăng nhập không hợp lệ.' });
          return;
        }

        const rawUsername = req.body.username.trim();
        const password = req.body.password;
        const user = this.usersByUsername.get(rawUsername.toLowerCase());
        const passwordValid = await verifyPassword(
          password,
          user ? user.passwordSalt : DUMMY_PASSWORD_SALT,
          user ? user.passwordHash : DUMMY_PASSWORD_HASH
        );

        if (!user || !passwordValid) {
          res.status(401).json({ error: 'Sai tên đăng nhập hoặc mật khẩu.' });
          return;
        }

        const token = this.issueSession(user.id);

        res.json({ token, user: toPublicUser(user) });
      } catch (err) {
        console.error('Login error:', err);
        res.status(500).json({ error: 'Lỗi máy chủ khi đăng nhập.' });
      }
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
      if (token && this.sessions.delete(hashSessionToken(token))) {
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

      if (req.body?.nickname !== undefined && typeof req.body.nickname !== 'string') {
        res.status(400).json({ error: 'Biệt danh không hợp lệ.' });
        return;
      }
      const nickname = (req.body?.nickname ?? user.nickname).trim().slice(0, 20);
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
