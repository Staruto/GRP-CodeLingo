import "server-only";

import { cookies } from "next/headers";
import { withLocalDatabase } from "@/db/connection";
import { createSession, deleteSession, findSessionUser } from "@/db/sessions";
import { usesLocalDatabase } from "./practice-mode";

const cookieName = "codelingo_session";

// Only call after verifying credentials. This helper is deliberately not a server action.
export async function startSession(userId: number) {
  if (!usesLocalDatabase()) return;
  const jar = await cookies();
  withLocalDatabase((db) => {
    const { token, expiresAt } = createSession(db, userId);
    try {
      jar.set(cookieName, token, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        expires: new Date(expiresAt),
      });
    } catch (error) {
      deleteSession(db, token);
      throw error;
    }
  });
}

export async function getSessionUser() {
  if (!usesLocalDatabase()) return null;
  const token = (await cookies()).get(cookieName)?.value;
  return token ? withLocalDatabase((db) => findSessionUser(db, token)) : null;
}

export async function logout() {
  "use server";

  if (!usesLocalDatabase()) return;
  const jar = await cookies();
  const token = jar.get(cookieName)?.value;
  if (token) withLocalDatabase((db) => deleteSession(db, token));
  jar.delete(cookieName);
}
