"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { BigButton, Icon, paths } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { devEmail } from "@/lib/dev-login";

/** Messages for the error codes Better Auth adds to the URL after a failed Google sign-in. */
const googleErrors: Record<string, string> = {
  access_denied: "Google sign-in was cancelled.",
  state_mismatch: "Sign-in took too long or was opened in another tab. Please try again.",
  please_restart_the_process: "Sign-in took too long. Please try again.",
};

const errorText = (code: string | undefined) =>
  code && (googleErrors[code] ?? "Google sign-in did not work. Please try again in a moment.");

export function SignInForm({ google, devLogin, error: initialError }: { google: boolean; devLogin: boolean; error?: string }) {
  const router = useRouter();
  const [error, setError] = useState(errorText(initialError) ?? "");

  async function signInGoogle() {
    setError("");
    const { error } = await authClient.signIn.social({ provider: "google", callbackURL: "/", errorCallbackURL: "/sign-in" });
    if (error) setError(error.message ?? "Could not start Google sign-in. Check your connection.");
    // On success the browser leaves this page, so keep the button busy until it does.
    else await new Promise(() => {});
  }

  async function signInDev(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const username = String(form.get("username"));
    const password = String(form.get("password"));
    const email = devEmail(username);
    setError("");
    const signIn = await authClient.signIn.email({ email, password });
    const result = signIn.error?.status === 401 ? await authClient.signUp.email({ email, password, name: username }) : signIn;
    if (!result.error) {
      router.replace("/");
      // Stay busy until the app replaces this page.
      return new Promise(() => {});
    }
    if (result.error.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL") setError("Wrong password");
    else setError(result.error.message ?? "Could not sign in");
  }

  return (
    <main className="flex flex-1 flex-col gap-8 bg-brand px-6 pt-20 pb-12 text-white">
      <div className="flex flex-1 items-center justify-center">
        <div className="flex size-[200px] items-center justify-center rounded-full bg-white/15">
          <Icon d={paths.trainFront} size={112} width={1.6} />
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <h1 className="text-4xl leading-tight font-extrabold tracking-tight">Your train tickets, always with you</h1>
        <p className="text-xl font-bold">Even without internet.</p>
      </div>

      {error && (
        <p role="alert" className="rounded-2xl bg-white px-4 py-3.5 text-[15px] leading-snug font-semibold text-danger">
          {error}
        </p>
      )}

      {google && (
        <BigButton onClick={signInGoogle} className="gap-3 bg-white! text-label! shadow-[0_4px_0_var(--color-brand-edge)]!">
          <span className="flex size-[26px] items-center justify-center rounded-full border-2 border-label text-sm font-extrabold">G</span>
          Continue with Google
        </BigButton>
      )}

      {devLogin && (
        <DevForm onSubmit={signInDev} />
      )}
    </main>
  );
}

/** Username and password, only where dev login is enabled. The submit button is busy while signing in. */
function DevForm({ onSubmit }: { onSubmit: (event: FormEvent<HTMLFormElement>) => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await onSubmit(event);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-2xl bg-white p-4 text-label">
      <p className="text-[15px] text-secondary">Local development sign-in</p>
      <input name="username" required placeholder="Username" autoComplete="username" className="h-12 rounded-xl bg-grouped px-4 text-[17px]" />
      <input name="password" type="password" required minLength={8} placeholder="Password (8+ characters)" autoComplete="current-password"
        className="h-12 rounded-xl bg-grouped px-4 text-[17px]" />
      <BigButton type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</BigButton>
    </form>
  );
}
