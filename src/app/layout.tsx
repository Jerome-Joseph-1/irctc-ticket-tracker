import { SerwistProvider } from "@serwist/turbopack/react";
import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import { UpdatePrompt } from "@/components/updates";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tickets",
  description: "Your train tickets, even without internet.",
  appleWebApp: { capable: true, title: "Tickets", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#ffffff", viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="h-full bg-[#e5e5ea]">
        <SerwistProvider swUrl="/serwist/sw.js" reloadOnOnline={false}>
          <div className="app-column flex h-dvh flex-col overflow-y-auto lg:h-full overscroll-none bg-white min-[481px]:shadow-[0_0_0_0.5px_#d1d1d6,0_8px_40px_rgba(0,0,0,0.08)] lg:max-w-none lg:shadow-none">
            {children}
          </div>
        </SerwistProvider>
        <UpdatePrompt />
        <Toaster
          position="bottom-center"
          mobileOffset={{ bottom: "calc(max(env(safe-area-inset-bottom), 12px) + 64px)", left: "16px", right: "16px" }}
          toastOptions={{
            classNames: {
              toast: "!gap-3 !rounded-2xl !border-0 !bg-label !px-4 !py-3.5 !text-white !shadow-[0_12px_32px_rgba(0,0,0,0.28)]",
              title: "!text-[15px] !leading-snug !font-semibold",
              actionButton: "!h-8 !rounded-[10px] !bg-brand !px-3 !text-sm !font-bold !text-white",
            },
          }}
        />
      </body>
    </html>
  );
}
