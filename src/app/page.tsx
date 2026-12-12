"use client";

import Link from "next/link";
import { authClient } from "@/lib/auth-client";

export default function Home() {
  const { data, isPending } = authClient.useSession();
  if (isPending) return null;

  return (
    <main className="flex flex-1 flex-col gap-4 bg-grouped p-5 pt-14">
      <h1 className="text-[34px] font-bold tracking-tight">Tickets</h1>
      {data ? (
        <>
          <p className="text-[17px]">Signed in as {data.user.email}</p>
          <button className="h-11 self-start text-[17px] text-link" onClick={() => authClient.signOut()}>
            Sign out
          </button>
        </>
      ) : (
        <Link href="/sign-in" className="text-[17px] text-link">Sign in</Link>
      )}
    </main>
  );
}
