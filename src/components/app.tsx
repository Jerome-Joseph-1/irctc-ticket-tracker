"use client";

import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useBooking, useDesktop } from "@/lib/client/hooks";
import { type User, checkUser, storedUser } from "@/lib/client/session";
import { startSyncTriggers } from "@/lib/client/sync";
import { Archive } from "./archive";
import { Calendar } from "./calendar";
import { DesktopCalendar } from "./calendar-desktop";
import { Editor } from "./editor";
import { NextTrip } from "./next-trip";
import { Settings } from "./settings";
import { Sidebar } from "./sidebar";
import { Ticket } from "./ticket";
import { Trips } from "./trips";
import { Lookup } from "./lookup";
import { BigButton, Message, Splash, type Tab, TabBar } from "./ui";

type Sheet = { mode: "add"; date?: string } | { mode: "edit"; id: string } | null;

function EditSheet({ id, onClose, onOpen }: { id: string; onClose: () => void; onOpen: (id: string) => void }) {
  const booking = useBooking(id);
  if (!booking) return null;
  return <Editor booking={booking} onClose={onClose} onSaved={onClose} onOpenOther={onOpen} />;
}

/** The whole app on one page, so it opens offline and exports as static files for native shells. */
export function App() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [unreachable, setUnreachable] = useState(false);
  const [tab, setTab] = useState<Tab>("calendar");
  const [ticket, setTicket] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(location.search).get("ticket")));
  const [sheet, setSheet] = useState<Sheet>(null);
  const desktop = useDesktop();

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    storedUser().then((stored) => stored && setUser(stored));
    checkUser().then(
      (current) => (current ? setUser(current) : router.replace("/sign-in")),
      () => setUnreachable(true),
    );
  }, [router, attempt]);

  // Escape goes back from a ticket, unless a sheet is open or the Escape just closed one.
  useEffect(() => {
    if (!ticket || sheet) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && !event.defaultPrevented && setTicket(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ticket, sheet]);

  // A reminder opens the app at `/?ticket=<id>`. The splash shows until the user is known, so the server render matches.
  useEffect(() => {
    if (location.search) history.replaceState(null, "", "/");
  }, []);

  const userId = user?.id;
  useEffect(() => (userId ? startSyncTriggers() : undefined), [userId]);
  // Ask the browser not to clear stored tickets and PDFs when the phone runs low on space.
  useEffect(() => {
    if (userId) navigator.storage?.persist?.();
  }, [userId]);

  if (!user && unreachable)
    return (
      <Message title="Can't reach the server" text="Check your internet connection and try again.">
        <BigButton
          onClick={() => {
            setUnreachable(false);
            setAttempt(attempt + 1);
          }}
        >
          Try again
        </BigButton>
      </Message>
    );
  if (!user) return <Splash />;
  const open = (id: string) => {
    setSheet(null);
    setTicket(id);
  };

  const sheets = (
    <>
      {sheet?.mode === "add" && <Editor date={sheet.date} onClose={() => setSheet(null)} onSaved={open} onOpenOther={open} />}
      {sheet?.mode === "edit" && <EditSheet id={sheet.id} onClose={() => setSheet(null)} onOpen={open} />}
    </>
  );
  const ticketView = (id: string, pane?: boolean) => (
    <Ticket id={id} pane={pane} from={tab === "settings" || tab === "schedules" ? "calendar" : tab} onBack={() => setTicket(null)} onEdit={() => setSheet({ mode: "edit", id })} />
  );

  // Wide screens: a sidebar for the tabs, and a ticket opens in place of the tab (Trips shows it beside its list).
  if (desktop)
    return (
      <div className="flex h-full overflow-hidden bg-grouped">
        <Sidebar
          tab={tab}
          onTab={(next) => {
            setTab(next);
            setTicket(null);
          }}
          onAdd={() => setSheet({ mode: "add" })}
          onOpen={open}
        />
        <motion.main
          key={tab === "trips" ? tab : `${tab}:${ticket}`}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
          className="relative flex min-w-0 flex-1 flex-col"
        >
          {tab === "trips" ? (
            <Trips onOpen={open} selected={ticket} detail={(id) => ticketView(id, true)} />
          ) : ticket ? (
            ticketView(ticket)
          ) : (
            <>
              {tab === "calendar" && <DesktopCalendar onOpen={open} onAdd={(date) => setSheet({ mode: "add", date })} />}
              {tab === "schedules" && <Lookup desktop />}
              {tab === "archive" && <Archive onOpen={open} />}
              {tab === "settings" && <Settings user={user} onSignedOut={() => router.replace("/sign-in")} />}
            </>
          )}
        </motion.main>
        {sheets}
      </div>
    );

  return (
    <div className="relative flex h-full flex-col overflow-hidden">
      {tab === "calendar" && <Calendar onOpen={open} onAdd={(date) => setSheet({ mode: "add", date })} />}
      {tab === "trips" && <Trips onOpen={open} />}
      {tab === "schedules" && <Lookup desktop={false} />}
      {tab === "archive" && <Archive onOpen={open} />}
      {tab === "settings" && <Settings user={user} onSignedOut={() => router.replace("/sign-in")} />}
      {tab !== "settings" && tab !== "schedules" && <NextTrip onOpen={open} />}
      <TabBar tab={tab} onTab={setTab} />

      <AnimatePresence>
        {ticket && (
          <motion.div
            key={ticket}
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 32, stiffness: 320 }}
            className="absolute inset-0 z-30 flex flex-col"
          >
            {ticketView(ticket)}
          </motion.div>
        )}
      </AnimatePresence>

      {sheets}
    </div>
  );
}

