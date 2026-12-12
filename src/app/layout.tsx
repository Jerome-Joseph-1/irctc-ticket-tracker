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
      <body className="bg-[#e5e5ea]">
        <SerwistProvider swUrl="/serwist/sw.js" reloadOnOnline={false}>
          <div className="app-column flex h-dvh flex-col overflow-y-auto overscroll-none bg-white min-[481px]:shadow-[0_0_0_0.5px_#d1d1d6,0_8px_40px_rgba(0,0,0,0.08)]">
            {children}
          </div>
        </SerwistProvider>
        <UpdatePrompt />
        <Toaster position="top-center" toastOptions={{ className: "!rounded-2xl !text-[15px]" }} />
      </body>
    </html>
  );
}
