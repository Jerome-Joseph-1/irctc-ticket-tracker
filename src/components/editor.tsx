"use client";

import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Drawer } from "vaul";
import { MAX_DOCUMENT_BYTES, bookingInput } from "@/lib/api/schemas";
import { type LocalBooking, type Patch, sha256 } from "@/lib/client/db";
import { format, parseISO } from "date-fns";
import { longDayLabel, personName, placeName, sizeLabel } from "@/lib/client/format";
import { attachPdf, deleteBooking, findByDocument, removePdf, saveBooking } from "@/lib/client/store";
import { readPdfText } from "@/lib/pdf-text";
import { providers, readTicket } from "@/providers";
import { DatePicker } from "./date-picker";
import { BigButton, Card, Confirm, Icon, SheetHeader, paths } from "./ui";

type Place = NonNullable<LocalBooking["origin"]>;
type Traveller = NonNullable<LocalBooking["travellers"]>[number];
type Row = { key: number; source?: Traveller; name: string; age: string; gender: string; status: string };

/** The kind for tickets typed in by hand: the first registered provider. */
const DEFAULT_KIND = providers[0].kind;

/** The station as shown in From and To. Unchanged text keeps the place as it was, code included. */
const placeText = (place: Place | null | undefined) => placeName(place);

function toPlace(text: string): Place | null {
  const match = /^(.+?)\s*\(([A-Za-z0-9]{1,8})\)$/.exec(text.trim());
  if (match) return { name: match[1], code: match[2].toUpperCase() };
  return text.trim() ? { name: text.trim().slice(0, 80) } : null;
}

/** "CNF/B4/23/LOWER" → "CNF B4 23 LOWER" */
const statusText = (t: Traveller) => (t.currentStatus?.raw ?? t.bookingStatus?.raw ?? "").replaceAll("/", " ");

let rowKey = 0;
const toRow = (t?: Traveller): Row => ({
  key: rowKey++,
  source: t,
  name: personName(t?.name),
  age: t?.age?.toString() ?? "",
  gender: t?.gender ?? "",
  status: t ? statusText(t) : "",
});

function toTraveller(row: Row): Traveller {
  const age = Number(row.age);
  const status = row.status.trim();
  const unchangedStatus = row.source && status === statusText(row.source);
  return {
    ...(row.source && unchangedStatus ? { bookingStatus: row.source.bookingStatus, currentStatus: row.source.currentStatus } : {}),
    ...(status && !unchangedStatus ? { currentStatus: { raw: status.slice(0, 40) } } : {}),
    ...(row.name.trim() && { name: row.source?.name && row.name === personName(row.source.name) ? row.source.name : row.name.trim().slice(0, 80) }),
    age: row.age.trim() && Number.isInteger(age) ? age : null,
    gender: (row.gender || null) as Traveller["gender"],
  };
}

const input = "h-12 w-full min-w-0 rounded-xl bg-grouped px-3.5 text-[17px] text-label outline-none focus:ring-2 focus:ring-link/40";

function TextField({ label, value, onChange, wide, ...props }: { label: string; value: string; onChange: (v: string) => void; wide?: boolean } & Omit<React.ComponentProps<"input">, "onChange" | "value">) {
  return (
    <label className={`flex min-w-0 flex-col gap-1.5 ${wide ? "col-span-2" : ""}`}>
      <span className="text-[15px] text-secondary">{label}</span>
      <input className={input} value={value} onChange={(e) => onChange(e.target.value)} {...props} />
    </label>
  );
}

/** `read` holds the fields read from the PDF, for a new ticket. */
/** `chosen` is the day the user tapped to add from, when the PDF says another date. */
type Draft = { initial: LocalBooking; file?: File; read?: Patch; chosen?: string };

/**
 * Add a ticket (choose a PDF, read it, check the details) or edit one. Nothing is required.
 * `booking` set means edit mode.
 */
export function Editor({ booking, date, onClose, onSaved, onOpenOther }: {
  booking?: LocalBooking;
  date?: string;
  onClose: () => void;
  onSaved: (id: string) => void;
  onOpenOther: (id: string) => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(booking ? { initial: booking } : null);
  /** The PDF being read, and the details once read: the user taps Continue to see them. */
  const [reading, setReading] = useState<{ name: string; read?: Draft } | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  async function choose(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_DOCUMENT_BYTES) return toast("This PDF is larger than 10 MB.");
    const existing = await findByDocument(await sha256(file));
    if (existing && existing.id !== booking?.id) {
      toast("You already added this ticket");
      return onOpenOther(existing.id);
    }
    if (draft) return setDraft({ ...draft, file });
    setReading({ name: file.name });
    let read = null;
    try {
      read = readTicket(await readPdfText(await file.arrayBuffer()));
    } catch {
      read = null;
    }
    if (!read) toast("Could not read this PDF. Fill in what you need.");
    const initial: LocalBooking = { id: crypto.randomUUID(), kind: DEFAULT_KIND, ...read, travelDate: read?.travelDate ?? date ?? null };
    const chosen = date && read?.travelDate && read.travelDate !== date ? date : undefined;
    setReading({ name: file.name, read: { initial, file, chosen, read: Object.fromEntries(Object.entries(read ?? {}).filter(([key]) => key !== "kind" && key !== "fieldSources")) } });
  }

  return (
    <Drawer.Root open onOpenChange={(open) => !open && onClose()}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-[#c7c7cc]/80" />
        <Drawer.Content className="app-column fixed inset-x-0 top-[max(env(safe-area-inset-top),14px)] bottom-0 z-40 flex flex-col rounded-t-[14px] bg-grouped outline-none">
          <Drawer.Handle className="mt-1.5" />
          <Drawer.Title asChild>
            <div>
              <SheetHeader title={booking ? "Edit Ticket" : "New Ticket"} onCancel={onClose} />
            </div>
          </Drawer.Title>
          <input ref={picker} type="file" accept="application/pdf" hidden onChange={(e) => choose(e.target.files?.[0])} />
          {draft ? (
            <Form draft={draft} editing={Boolean(booking)} onPickPdf={() => picker.current?.click()} onClose={onClose} onSaved={onSaved} />
          ) : (
            <div className="flex flex-1 flex-col gap-4 px-5 pt-5 pb-[max(env(safe-area-inset-bottom),34px)]">
              <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
                <div className="flex size-32 items-center justify-center rounded-full bg-brand-soft">
                  <Icon d={paths.upload} size={60} stroke="var(--color-brand-text)" width={1.8} />
                </div>
                {reading ? (
                  <div className="flex w-full flex-col gap-3.5 px-3">
                    <h2 className="text-[26px] font-bold">Reading your ticket</h2>
                    <div className="h-2.5 overflow-hidden rounded-full bg-separator">
                      <motion.div className="h-full origin-left rounded-full bg-brand" initial={{ scaleX: 0.05 }} animate={{ scaleX: reading.read ? 1 : 0.9 }} transition={{ duration: reading.read ? 0.3 : 1.4 }} />
                    </div>
                    <p className="truncate text-[17px] text-secondary">{reading.name}</p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2 px-3">
                    <h2 className="text-[26px] font-bold">Add your ticket</h2>
                    <p className="text-[17px] leading-snug text-secondary">Choose the PDF from IRCTC. We&apos;ll fill in the date and details for you.</p>
                  </div>
                )}
              </div>
              {reading?.read && (
                <BigButton
                  onClick={() => {
                    setDraft(reading.read!);
                    setReading(null);
                  }}
                >
                  Continue
                </BigButton>
              )}
              {!reading && (
                <>
                  <BigButton onClick={() => picker.current?.click()}>Choose PDF</BigButton>
                  <button onClick={() => setDraft({ initial: { id: crypto.randomUUID(), kind: DEFAULT_KIND, travelDate: date ?? null } })} className="h-11 text-[17px] text-link">
                    Add without a PDF
                  </button>
                </>
              )}
            </div>
          )}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function Form({ draft, editing, onPickPdf, onClose, onSaved }: { draft: Draft; editing: boolean; onPickPdf: () => void; onClose: () => void; onSaved: (id: string) => void }) {
  const { initial, file, read, chosen } = draft;
  const [travelDate, setTravelDate] = useState(initial.travelDate ?? null);
  const [train, setTrain] = useState(initial.serviceNumber ?? "");
  const [travelClass, setTravelClass] = useState(initial.travelClass ?? "");
  const [pnr, setPnr] = useState(initial.reference ?? "");
  const [from, setFrom] = useState(placeText(initial.boardingAt ?? initial.origin));
  const [to, setTo] = useState(placeText(initial.destination));
  const [rows, setRows] = useState<Row[]>(() => (initial.travellers ?? []).map(toRow));
  const [picking, setPicking] = useState(false);
  const [ask, setAsk] = useState<"remove-pdf" | "delete" | null>(null);
  const hasPdf = Boolean(file || initial.document);

  const update = (key: number, change: Partial<Row>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...change } : r)));

  /**
   * New ticket: everything read from the PDF plus the form. Edit: only the changed fields.
   * Fields the user changed are marked `user`, fields kept from the PDF stay `extracted`.
   */
  function changes(): Patch {
    const fromBefore = initial.boardingAt ?? initial.origin ?? null;
    const place = from === placeText(fromBefore) ? fromBefore : toPlace(from);
    const fields: Patch = {
      travelDate,
      serviceNumber: train.trim() || null,
      travelClass: travelClass.trim() || null,
      reference: pnr.replace(/\s/g, "") || null,
      ...(place !== fromBefore && { boardingAt: place, origin: place }),
      destination: to === placeText(initial.destination) ? (initial.destination ?? null) : toPlace(to),
      travellers: rows.map(toTraveller),
    };
    const changed = Object.entries(fields).filter(
      ([key, value]) => JSON.stringify(value ?? null) !== JSON.stringify(initial[key as keyof LocalBooking] ?? (key === "travellers" ? [] : null)),
    );
    const fieldSources = { ...(editing ? {} : initial.fieldSources), ...Object.fromEntries(changed.map(([key]) => [key, "user" as const])) };
    const patch: Patch = editing ? Object.fromEntries(changed) : { ...read, ...fields };
    return Object.keys(fieldSources).length ? { ...patch, fieldSources } : patch;
  }

  async function save() {
    const patch = changes();
    const check = bookingInput.safeParse({ kind: initial.kind, ...patch });
    if (!check.success) {
      const field = String(check.error.issues[0].path[0]);
      return toast(`Check the ${({ serviceNumber: "train number", reference: "PNR", travellers: "passengers" } as Record<string, string>)[field] ?? field}`);
    }
    if (!editing || Object.keys(patch).length) await saveBooking(initial.id, initial.kind, patch);
    if (file) await attachPdf(initial.id, file);
    toast(editing ? "Saved" : "Ticket added");
    onSaved(initial.id);
  }

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain p-5">
        <Card className="flex items-center gap-3.5 p-4">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-brand-soft">
            <Icon d={paths.calendar} size={22} stroke="var(--color-brand-text)" />
          </span>
          <span className="flex flex-1 flex-col gap-0.5">
            <span className="text-[15px] text-secondary">Travel date</span>
            <span className={`text-xl font-bold ${travelDate ? "" : "text-attention-text"}`}>{travelDate ? longDayLabel(travelDate) : "Needs a date"}</span>
          </span>
          <button onClick={() => setPicking(true)} className="h-11 px-1 text-[17px] text-link">
            {travelDate ? "Change" : "Pick"}
          </button>
        </Card>
        {chosen && travelDate === initial.travelDate && (
          <p role="status" className="-mt-3 rounded-[14px] bg-attention-soft px-4 py-3 text-[15px] leading-snug text-attention-text">
            This ticket is for {longDayLabel(travelDate!)}, not {format(parseISO(chosen), "d MMM")}. It will be saved on the ticket&apos;s date.
          </p>
        )}

        <Card className="grid grid-cols-2 gap-x-3 gap-y-4 p-4">
          <TextField label="Train" value={train} onChange={setTrain} inputMode="numeric" autoComplete="off" />
          <TextField label="Class" value={travelClass} onChange={setTravelClass} autoCapitalize="characters" autoComplete="off" />
          <TextField label="PNR" value={pnr} onChange={setPnr} inputMode="numeric" autoComplete="off" wide />
          <TextField label="From" value={from} onChange={setFrom} autoComplete="off" />
          <TextField label="To" value={to} onChange={setTo} autoComplete="off" />
        </Card>

        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between pl-1">
            <h2 className="text-xl font-bold">Passengers</h2>
            <button onClick={() => setRows([...rows, toRow()])} disabled={rows.length >= 9} className="flex h-11 items-center gap-1 px-1 text-[17px] text-link disabled:opacity-40">
              <Icon d={paths.plus} size={20} width={2.4} />
              Add
            </button>
          </div>
          <AnimatePresence initial={false}>
            {rows.map((row, i) => (
              <motion.div
                key={row.key}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0, height: "auto" }}
                exit={{ opacity: 0, x: -24, height: 0, marginBottom: -10, transition: { duration: 0.26 } }}
                className="overflow-hidden"
              >
                <Card className="flex flex-col gap-3 p-4">
                  <div className="-my-2.5 -mr-1 flex items-center justify-between">
                    <span className="text-[17px] font-semibold">Passenger {i + 1}</span>
                    <button onClick={() => setRows(rows.filter((r) => r.key !== row.key))} className="h-11 px-1 text-[17px] text-danger">
                      Remove
                    </button>
                  </div>
                  <TextField label="Name" value={row.name} onChange={(name) => update(row.key, { name })} placeholder="Full name" autoComplete="off" />
                  <div className="grid grid-cols-[64px_64px_minmax(0,1fr)] gap-3">
                    <TextField label="Age" value={row.age} onChange={(age) => update(row.key, { age: age.replace(/\D/g, "").slice(0, 3) })} inputMode="numeric" />
                    <label className="flex min-w-0 flex-col gap-1.5">
                      <span className="text-[15px] text-secondary">Sex</span>
                      <select className={`${input} appearance-none`} value={row.gender} onChange={(e) => update(row.key, { gender: e.target.value })}>
                        <option value="" />
                        <option value="M">M</option>
                        <option value="F">F</option>
                        <option value="T">T</option>
                      </select>
                    </label>
                    <TextField label="Seat or status" value={row.status} onChange={(status) => update(row.key, { status })} placeholder="CNF B4 23" autoCapitalize="characters" />
                  </div>
                </Card>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        {editing && (
          <div className="flex flex-col gap-6">
            <Card className="flex flex-col gap-3 p-4">
              <div className="flex items-center gap-3.5">
                <span className={`flex size-9 shrink-0 items-center justify-center rounded-[10px] transition-colors ${hasPdf ? "bg-[#e6f0fc]" : "bg-grouped"}`}>
                  <Icon d={paths.pdf} size={22} stroke={hasPdf ? "var(--color-link)" : "var(--color-secondary)"} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-[17px]">{file ? file.name : hasPdf ? "Ticket PDF" : "No PDF"}</span>
                  <span className="text-[15px] text-secondary">
                    {file ? `${sizeLabel(file.size)} · Saved when you tap Save` : initial.document ? `Added ${format(parseISO(initial.document.uploadedAt), "d MMM")}` : "Trip details are kept"}
                  </span>
                </span>
              </div>
              {ask === "remove-pdf" ? (
                <Confirm
                  text="Remove the PDF from all your devices? The trip details stay."
                  action="Remove"
                  onKeep={() => setAsk(null)}
                  onConfirm={async () => {
                    await removePdf(initial.id);
                    toast("PDF removed");
                    onSaved(initial.id);
                  }}
                />
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <button onClick={onPickPdf} className={`h-12 rounded-xl bg-grouped text-[17px] font-semibold text-link ${initial.document && !file ? "" : "col-span-2"}`}>
                    {hasPdf ? "Replace" : "Add PDF"}
                  </button>
                  {initial.document && !file && (
                    <button onClick={() => setAsk("remove-pdf")} className="h-12 rounded-xl bg-grouped text-[17px] font-semibold text-danger">
                      Remove PDF
                    </button>
                  )}
                </div>
              )}
            </Card>
            {ask === "delete" ? (
              <Card className="p-4">
                <Confirm
                  title="Delete this ticket?"
                  text="It goes from all your devices, with its PDF."
                  action="Delete"
                  onKeep={() => setAsk(null)}
                  onConfirm={async () => {
                    await deleteBooking(initial.id);
                    toast("Ticket deleted");
                    onClose();
                  }}
                />
              </Card>
            ) : (
              <button onClick={() => setAsk("delete")} className="h-[52px] rounded-[14px] bg-white text-[17px] text-danger">
                Delete ticket
              </button>
            )}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-2.5 px-5 pt-2.5 pb-[max(env(safe-area-inset-bottom),30px)]">
        <span className="text-center text-[15px] text-secondary">Check the details before you save</span>
        <BigButton onClick={save}>Save</BigButton>
      </div>
      {picking && (
        <DatePicker
          value={travelDate}
          onClose={() => setPicking(false)}
          onDone={(next) => {
            setTravelDate(next);
            setPicking(false);
          }}
        />
      )}
    </>
  );
}
