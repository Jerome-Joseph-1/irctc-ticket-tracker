"use client";

import { BigButton, Message } from "@/components/ui";

/** Shown when a screen crashes. Tickets on the phone are safe; reloading usually fixes it. */
export default function Error({ reset }: { reset: () => void }) {
  return (
    <Message title="Something went wrong" text="Your tickets are safe on this phone. Try again, or close and reopen the app.">
      <BigButton onClick={reset}>Try again</BigButton>
    </Message>
  );
}
