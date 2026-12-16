import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { db } from '../db/database';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  age: number | null;
  role: 'user' | 'admin';
  active: number;
  cpf: string;
  phone: string;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

interface JwtPayload {
  sub: string;
  role: 'user' | 'admin';
}

export function signToken(user: { id: string; role: 'user' | 'admin' }): string {
  return jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

export function generateSecureToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashAnonymousToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(config.authCookieName, token, {
    httpOnly: true,
    secure: config.isProd,
    sameSite: 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(config.authCookieName, {
    httpOnly: true,
    secure: config.isProd,
    sameSite: 'lax',
    path: '/',
  });
}

export function setAnonCookie(res: Response, rawToken: string): void {
  res.cookie(config.anonCookieName, rawToken, {
    httpOnly: true,
    secure: config.isProd,
    sameSite: 'lax',
    path: '/',
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
  });
}

export function clearAnonCookie(res: Response): void {
  res.clearCookie(config.anonCookieName, {
    httpOnly: true,
    secure: config.isProd,
    sameSite: 'lax',
    path: '/',
  });
}

export function getAnonTokenFromRequest(req: Request): string {
  const fromCookie = req.cookies?.[config.anonCookieName];
  if (typeof fromCookie === 'string' && fromCookie.trim().length >= 32) {
    return fromCookie.trim();
  }
  const fromHeader = req.headers['x-anonymous-token'];
  if (typeof fromHeader === 'string' && fromHeader.trim().length >= 32) {
    return fromHeader.trim();
  }
  return '';
}

export function timingSafeHashEquals(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

export function canAccessSession(
  session: { user_id: string | null; anonymous_token_hash: string | null },
  req: AuthRequest
): boolean {
  if (req.user?.role === 'admin') {
    return true;
  }

  // If the session belongs to a registered user, ONLY that user can access it
  if (session.user_id) {
    return Boolean(req.user && req.user.id === session.user_id);
  }

  // Anonymous session: must prove possession of the secure anonymous token
  if (session.anonymous_token_hash) {
    const rawToken = getAnonTokenFromRequest(req);
    if (!rawToken) return false;
    const candidateHash = hashAnonymousToken(rawToken);
    return timingSafeHashEquals(candidateHash, session.anonymous_token_hash);
  }

  return false;
}

function extractUserFromRequest(req: Request): AuthUser | null {
  let token = '';

  // Primary: HttpOnly cookie
  const cookieToken = req.cookies?.[config.authCookieName];
  if (typeof cookieToken === 'string' && cookieToken.trim()) {
    token = cookieToken.trim();
  } else if (req.headers.authorization?.startsWith('Bearer ')) {
    // Optional fallback for API/CLI tools
    token = req.headers.authorization.slice(7).trim();
  }

  if (!token) return null;

  try {
    const decoded = jwt.verify(token, config.jwtSecret) as JwtPayload;
    const user = db
      .prepare('SELECT id, name, email, age, role, active, cpf, phone FROM users WHERE id = ?')
      .get(decoded.sub) as AuthUser | undefined;
    if (!user || !user.active) return null;
    return user;
  } catch {
    return null;
  }
}

export function authenticate(req: AuthRequest, res: Response, next: NextFunction): void {
  const user = extractUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Sessão inválida ou expirada. Faça login novamente.' });
    return;
  }
  req.user = user;
  next();
}

export function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction): void {
  const user = extractUserFromRequest(req);
  if (user) {
    req.user = user;
  }
  next();
}

export function requireAdmin(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role !== 'admin') {
    res.status(403).json({ error: 'Acesso restrito a administradores.' });
    return;
  }
  next();
}
