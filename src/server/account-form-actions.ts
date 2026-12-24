"use server";

import { redirect } from "next/navigation";
import { login } from "@/server/login";
import { registerAccount } from "@/server/register-account";

export type AccountFormState =
  | { status: "idle" }
  | { status: "error" | "success"; message: string };

export async function submitRegistration(
  _previous: AccountFormState,
  form: FormData,
): Promise<AccountFormState> {
  const password = form.get("password");
  if (typeof password !== "string" || password !== form.get("confirmPassword")) {
    return { status: "error", message: "The passwords must match." };
  }

  const result = await registerAccount({
    username: form.get("username"),
    email: form.get("email"),
    password,
  });

  if (result.ok) {
    return {
      status: "success",
      message: `Account created for @${result.account.username}.`,
    };
  }

  switch (result.error) {
    case "account-conflict":
      return { status: "error", message: "That username or email is already in use." };
    case "invalid-input":
      return {
        status: "error",
        message: "Check the username and email format. Use a password of at least 15 characters.",
      };
    case "unsupported":
      return { status: "error", message: "Account creation is available in local SQLite mode." };
    case "unavailable":
      return { status: "error", message: "Account creation is temporarily unavailable. Try again later." };
  }
}

export async function submitLogin(
  _previous: AccountFormState,
  form: FormData,
): Promise<AccountFormState> {
  const result = await login(form);
  if (result.ok) redirect(result.destination);
  if (result.error === "unsupported") {
    return { status: "error", message: "Login is available in local SQLite mode." };
  }
  if (result.error === "unavailable") {
    return { status: "error", message: "Login is temporarily unavailable. Try again later." };
  }
  return { status: "error", message: "The username or password is incorrect." };
}
