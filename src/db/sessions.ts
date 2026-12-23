import "server-only";

import { createHash, randomBytes } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { currentUserFromRow } from "./practice";

const lifetime = 7 * 24 * 60 * 60 * 1000;

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function createSession(db: DatabaseSync, userId: number, now = Date.now()) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = now + lifetime;
  db.prepare(`
    INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)
  `).run(hashToken(token), userId, now, expiresAt);
  return { token, expiresAt };
}

export function findSessionUser(db: DatabaseSync, token: string, now = Date.now()) {
  const row = db.prepare(`
    SELECT u.id, u.username, u.display_name, u.time_zone, u.role, s.expires_at FROM sessions s
    JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?
  `).get(hashToken(token));
  if (!row) return null;
  if (Number(row.expires_at) <= now) {
    deleteSession(db, token);
    return null;
  }
  return currentUserFromRow(row);
}

export function deleteSession(db: DatabaseSync, token: string) {
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
}

export function deleteUserSessions(db: DatabaseSync, userId: number) {
  db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
}
