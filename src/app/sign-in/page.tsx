import { isDevLoginEnabled } from "@/lib/dev-login";
import { SignInForm } from "./sign-in-form";

export default function SignInPage() {
  return <SignInForm google={Boolean(process.env.GOOGLE_CLIENT_ID)} devLogin={isDevLoginEnabled()} />;
}
