import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountForm } from "@/components/accounts/account-form";
import { AccountPage } from "@/components/accounts/account-page";
import { submitLogin } from "@/server/account-form-actions";
import { getCurrentUser, usesLocalDatabase } from "@/server/practice";

export const metadata: Metadata = { title: "Login" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const local = usesLocalDatabase();
  if (local && await getCurrentUser()) redirect("/");
  const returnTo = local ? (await searchParams).returnTo : undefined;

  return (
    <AccountPage title="Log in" description="Enter your username and password to continue practising.">
      <AccountForm
        mode="login"
        action={local ? submitLogin : undefined}
        returnTo={typeof returnTo === "string" ? returnTo : undefined}
      />
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
        <Link href="/register" className="text-link">Create an account</Link>
        <Link href="/forgot-password" className="text-link">Forgot your password?</Link>
      </div>
    </AccountPage>
  );
}
