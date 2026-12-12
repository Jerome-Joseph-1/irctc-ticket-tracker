"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { devEmail } from "@/lib/dev-login";

const button =
  "h-[58px] rounded-2xl text-[19px] font-bold shadow-[0_4px_0_var(--color-brand-edge)] transition active:translate-y-1 active:shadow-none disabled:opacity-60";

export function SignInForm({ google, devLogin }: { google: boolean; devLogin: boolean }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function signInDev(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const username = String(form.get("username"));
    const password = String(form.get("password"));
    const email = devEmail(username);
    setBusy(true);
    setError("");
    const signIn = await authClient.signIn.email({ email, password });
    const result = signIn.error?.status === 401
      ? await authClient.signUp.email({ email, password, name: username })
      : signIn;
    setBusy(false);
    if (!result.error) router.replace("/");
    else if (result.error.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL") setError("Wrong password");
    else setError(result.error.message ?? "Could not sign in");
  }

  return (
    <main className="flex flex-1 flex-col gap-8 bg-brand px-6 pt-20 pb-12 text-white">
      <div className="flex flex-1 flex-col justify-center gap-3">
        <h1 className="text-4xl leading-tight font-extrabold tracking-tight">Your train tickets, always with you</h1>
        <p className="text-xl font-bold">Even without internet.</p>
      </div>

      {google && (
        <button
          className={`${button} bg-white text-label`}
          onClick={() => authClient.signIn.social({ provider: "google", callbackURL: "/" })}
        >
          Continue with Google
        </button>
      )}

      {devLogin && (
        <form onSubmit={signInDev} className="flex flex-col gap-3 rounded-2xl bg-white p-4 text-label">
          <p className="text-[15px] text-secondary">Local development sign-in</p>
          <input name="username" required placeholder="Username" autoComplete="username"
            className="h-12 rounded-xl bg-grouped px-4 text-[17px]" />
          <input name="password" type="password" required minLength={8} placeholder="Password (8+ characters)"
            autoComplete="current-password" className="h-12 rounded-xl bg-grouped px-4 text-[17px]" />
          {error && <p role="alert" className="text-[15px] text-attention-text">{error}</p>}
          <button disabled={busy} className={`${button} bg-brand text-white`}>Sign in</button>
        </form>
      )}
    </main>
  );
}
