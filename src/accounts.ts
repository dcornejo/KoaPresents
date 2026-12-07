/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';

export const permissions = ['admin', 'edit', 'run'] as const;
export type Permission = typeof permissions[number];
export type User = { id: string; username: string; permissions: Permission[]; active: boolean };

const username = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{2,39}$/);
const password = z.string().min(12).max(128);
const grants = z.array(z.enum(permissions)).min(1).max(3).refine(items => new Set(items).size === items.length);
export const credentials = z.object({ username, password: z.string().min(1).max(128) });
export const newUser = credentials.extend({ password, permissions: grants });
export const updateUser = z.object({ permissions: grants, active: z.boolean(), password: password.optional() });
export const sessionSeconds = 12 * 60 * 60;
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + scryptSync(password, salt, 64).toString('hex');
}

type Row = { id: string; username: string; permissions: string; active: number; password_hash: string };

function publicUser(row: Row): User {
  return { id: row.id, username: row.username, permissions: JSON.parse(row.permissions), active: Boolean(row.active) };
}

export function accounts(db: DatabaseSync) {
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, permissions TEXT NOT NULL,
      active INTEGER NOT NULL, password_hash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
  `);
  const lookup = db.prepare('SELECT * FROM users WHERE id = ?');
  const revoke = db.prepare('DELETE FROM sessions WHERE user_id = ?');

  function list() {
    return (db.prepare('SELECT * FROM users ORDER BY username').all() as unknown as Row[]).map(publicUser);
  }
  function add(input: z.infer<typeof newUser>, first = false) {
    const id = randomUUID();
    const values = [id, input.username, JSON.stringify(input.permissions), hashPassword(input.password)] as const;
    if (first) {
      const result = db.prepare(`INSERT INTO users SELECT ?, ?, ?, 1, ? WHERE NOT EXISTS (SELECT 1 FROM users)`).run(...values);
      if (!result.changes) throw new Error('An administrator already exists. Manage accounts in the console.');
    } else {
      const result = db.prepare('INSERT INTO users VALUES (?, ?, ?, 1, ?) ON CONFLICT(username) DO NOTHING').run(...values);
      if (!result.changes) throw new Error('That username is already in use.');
    }
    return publicUser(lookup.get(id) as unknown as Row);
  }

  function update(id: string, input: z.infer<typeof updateUser>, actor: User) {
    const passwordHash = input.password ? hashPassword(input.password) : undefined;
    db.exec('BEGIN IMMEDIATE');
    try {
      const current = lookup.get(id) as unknown as Row | undefined;
      if (!current) throw new Error('Account not found.');
      if ((!input.active || !input.permissions.includes('admin')) &&
        !list().some(user => user.id !== id && user.active && user.permissions.includes('admin'))) {
        throw new Error('Keep at least one active administrator.');
      }
      db.prepare('UPDATE users SET permissions = ?, active = ?, password_hash = ? WHERE id = ?')
        .run(JSON.stringify(input.permissions), Number(input.active), passwordHash ?? current.password_hash, id);
      // Changed accounts must sign in again. Keep the acting admin's session when it is still valid.
      if (actor.id !== id || passwordHash || !input.active) revoke.run(id);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return publicUser(lookup.get(id) as unknown as Row);
  }

  function login(input: z.infer<typeof credentials>) {
    const row = db.prepare('SELECT * FROM users WHERE username = ?').get(input.username) as unknown as Row | undefined;
    const [salt, expected] = (row?.password_hash ?? '00000000000000000000000000000000:' + '00'.repeat(64)).split(':');
    const pass = timingSafeEqual(scryptSync(input.password, salt, 64), Buffer.from(expected, 'hex'));
    if (!pass || !row?.active) return null;
    const token = randomBytes(32).toString('base64url');
    const now = Date.now();
    db.prepare('DELETE FROM sessions WHERE expires <= ?').run(now);
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(tokenHash(token), row.id, now + sessionSeconds * 1000);
    return { token, user: publicUser(row) };
  }

  function session(cookie: string | undefined) {
    const token = cookie?.match(/(?:^|;\s*)lp_session=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
    if (!token) return null;
    const hash = tokenHash(token);
    const row = db.prepare(`
      SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id
      WHERE token_hash = ? AND expires > ? AND users.active = 1
    `).get(hash, Date.now()) as unknown as Row | undefined;
    return row ? { hash, user: publicUser(row) } : null;
  }

  function logout(hash: string) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash);
  }
  return { add, update, login, session, logout, list };
}
