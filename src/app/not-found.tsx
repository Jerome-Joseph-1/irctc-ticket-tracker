import Link from "next/link";
import { Message } from "@/components/ui";

export default function NotFound() {
  return (
    <Message title="Page not found" text="This page doesn't exist.">
      <Link href="/" className="flex h-[58px] items-center justify-center rounded-2xl bg-brand text-[19px] font-bold text-white shadow-[0_4px_0_var(--color-brand-edge)]">
        Go to your tickets
      </Link>
    </Message>
  );
}
