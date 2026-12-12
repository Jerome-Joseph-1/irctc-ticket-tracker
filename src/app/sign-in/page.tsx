import { isDevLoginEnabled } from "@/lib/dev-login";
import { SignInForm } from "./sign-in-form";

/** Better Auth sends Google sign-in failures back here with `?error=<code>`. */
export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return <SignInForm google={Boolean(process.env.GOOGLE_CLIENT_ID)} devLogin={isDevLoginEnabled()} error={error} />;
}
