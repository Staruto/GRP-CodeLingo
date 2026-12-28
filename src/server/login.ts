import "server-only";

import { startSession } from "./sessions";
import { verifyLoginCredentials } from "./verify-login-credentials";

function loginDestination(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return "/";
  if (value.includes("\\") || /\p{Cc}/u.test(value)) return "/";

  // Dot segments can turn a local-looking path into a network-path reference.
  const url = new URL(value, "https://codelingo.invalid");
  if (/^\/(?:\/|%2f|%5c)/i.test(url.pathname)) return "/";
  return url.pathname + url.search + url.hash;
}

export async function login(form: FormData) {
  const result = await verifyLoginCredentials({
    username: form.get("username"),
    password: form.get("password"),
  });
  if (!result.ok) return result;

  const destination = loginDestination(form.get("returnTo"));
  try {
    await startSession(result.account.id);
  } catch {
    return { ok: false, error: "unavailable" } as const;
  }
  return { ok: true, destination } as const;
}
