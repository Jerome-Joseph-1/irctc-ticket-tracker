"use client";

import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useBooking } from "@/lib/client/hooks";
import { type User, checkUser, storedUser } from "@/lib/client/session";
import { startSyncTriggers } from "@/lib/client/sync";
import { Calendar } from "./calendar";
import { Editor } from "./editor";
import { Settings } from "./settings";
import { Ticket } from "./ticket";
import { Trips } from "./trips";
import { type Tab, TabBar } from "./ui";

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
  const [tab, setTab] = useState<Tab>("calendar");
  const [ticket, setTicket] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);

  useEffect(() => {
    storedUser().then((stored) => stored && setUser(stored));
    checkUser().then((current) => (current ? setUser(current) : router.replace("/sign-in")));
  }, [router]);

  const userId = user?.id;
  useEffect(() => (userId ? startSyncTriggers() : undefined), [userId]);

  if (!user) return null;
  const open = (id: string) => {
    setSheet(null);
    setTicket(id);
  };

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden">
      {tab === "calendar" && <Calendar onOpen={open} onAdd={(date) => setSheet({ mode: "add", date })} />}
      {tab === "trips" && <Trips onOpen={open} />}
      {tab === "settings" && <Settings user={user} onSignedOut={() => router.replace("/sign-in")} />}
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
            <Ticket id={ticket} onBack={() => setTicket(null)} onEdit={() => setSheet({ mode: "edit", id: ticket })} />
          </motion.div>
        )}
      </AnimatePresence>

      {sheet?.mode === "add" && <Editor date={sheet.date} onClose={() => setSheet(null)} onSaved={open} onOpenOther={open} />}
      {sheet?.mode === "edit" && <EditSheet id={sheet.id} onClose={() => setSheet(null)} onOpen={open} />}
    </div>
  );
}
