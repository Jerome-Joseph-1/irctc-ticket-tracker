"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Drawer } from "vaul";
import { MAX_DOCUMENT_BYTES, bookingInput } from "@/lib/api/schemas";
import { type LocalBooking, type Patch, db, sha256 } from "@/lib/client/db";
import { format, parseISO } from "date-fns";
import { longDayLabel, personName, placeName, sizeLabel } from "@/lib/client/format";
import { useDesktop } from "@/lib/client/hooks";
import { attachPdf, deleteBooking, findByDocument, removePdf, saveBooking } from "@/lib/client/store";
import { drawFirstPage, readPdfText } from "@/lib/pdf-text";
import { providers, readTicket } from "@/providers";
import { DatePicker, DatePopover } from "./date-picker";
import { ActionButton, BigButton, Card, Confirm, Icon, SheetHeader, paths } from "./ui";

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

const input =
  "h-12 w-full min-w-0 rounded-xl bg-grouped px-3.5 text-[17px] text-label outline-none focus:ring-2 focus:ring-link/40 lg:h-[42px] lg:rounded-[10px] lg:border lg:border-[#d1d1d6] lg:bg-white lg:px-3 lg:text-base";
/** A cell of the desktop passengers table. */
const cell = "h-[38px] w-full min-w-0 rounded-lg border border-[#d1d1d6] bg-white px-2.5 text-[15px] text-label outline-none focus:ring-2 focus:ring-link/40";
const passengerColumns = "grid grid-cols-[minmax(0,2fr)_64px_64px_minmax(0,1.6fr)_36px] items-center gap-2";
const softButton = "flex items-center justify-center gap-1 rounded-[10px] bg-grouped text-sm font-semibold";

function TextField({ label, value, onChange, wide, ...props }: { label: string; value: string; onChange: (v: string) => void; wide?: boolean } & Omit<React.ComponentProps<"input">, "onChange" | "value">) {
  return (
    <label className={`flex min-w-0 flex-col gap-1.5 ${wide ? "col-span-2 lg:col-span-1" : ""}`}>
      <span className="text-[15px] text-secondary lg:text-[13px] lg:font-bold">{label}</span>
      <input className={input} value={value} onChange={(e) => onChange(e.target.value)} {...props} />
    </label>
  );
}

/** Departure and arrival times, and the day the trip arrives on. */
function TimeFields({ departure, arrival, offset, onDeparture, onArrival, onOffset }: {
  departure: string;
  arrival: string;
  offset: number | null;
  onDeparture: (v: string) => void;
  onArrival: (v: string) => void;
  onOffset: (v: number) => void;
}) {
  return (
    <>
      <TextField label="Departs" type="time" value={departure} onChange={onDeparture} />
      <TextField label="Arrives" type="time" value={arrival} onChange={onArrival} />
      <label className="col-span-2 flex min-w-0 flex-col gap-1.5 lg:col-span-1">
        <span className="text-[15px] text-secondary lg:text-[13px] lg:font-bold">Arrives on</span>
        <select className={`${input} appearance-none disabled:opacity-50`} value={offset ?? 0} onChange={(e) => onOffset(Number(e.target.value))} disabled={!arrival}>
          {["Same day", "Next day", "Day 3", "Day 4", "Day 5", "Day 6"].map((label, i) => (
            <option key={label} value={i}>{label}</option>
          ))}
        </select>
      </label>
    </>
  );
}

/** The first page of the ticket PDF, from the chosen file or the copy on this device. */
function PdfPreview({ file, sha }: { file?: File; sha?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState<File | string | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      const blob = file ?? (sha && (await db.files.get(sha))?.blob);
      if (!blob || !live || !canvas.current) return;
      await drawFirstPage(await blob.arrayBuffer(), canvas.current, 480);
      if (live) setDrawn(file ?? sha ?? null);
    })().catch(() => {});
    return () => {
      live = false;
    };
  }, [file, sha]);
  const shown = drawn !== null && drawn === (file ?? sha);
  return (
    <div className="relative aspect-[210/297] overflow-hidden rounded-xl border border-separator bg-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] lg:shadow-[0_1px_2px_rgb(0_0_0/0.08),0_20px_44px_-10px_rgb(0_0_0/0.3)]">
      <canvas ref={canvas} aria-hidden className={`size-full ${shown ? "" : "invisible"}`} />
      {!shown && (
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-secondary">
          <Icon d={paths.pdf} size={36} stroke="#c4c4c7" width={1.6} />
          {file || sha ? "" : "No PDF"}
        </span>
      )}
    </div>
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
  const desktop = useDesktop();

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

  const fileInput = <input ref={picker} type="file" accept="application/pdf" hidden onChange={(e) => choose(e.target.files?.[0])} />;
  const pickPdf = () => picker.current?.click();
  const withoutPdf = () => setDraft({ initial: { id: crypto.randomUUID(), kind: DEFAULT_KIND, travelDate: date ?? null } });
  const proceed = () => {
    setDraft(reading!.read!);
    setReading(null);
  };
  const progress = reading && (
    <div className="h-2.5 overflow-hidden rounded-full bg-separator">
      <motion.div className="h-full origin-left rounded-full bg-brand" initial={{ scaleX: 0.05 }} animate={{ scaleX: reading.read ? 1 : 0.9 }} transition={{ duration: reading.read ? 0.3 : 1.4 }} />
    </div>
  );
  const [dropping, setDropping] = useState(false);

  if (desktop)
    return (
      <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 animate-fade bg-[#1c1c1e]/35" />
          <Dialog.Content
            aria-describedby={undefined}
            className={`fixed top-1/2 left-1/2 z-40 flex max-h-[calc(100%-64px)] w-[calc(100%-64px)] -translate-1/2 animate-pop flex-col overflow-hidden rounded-2xl bg-white shadow-raised outline-none ${draft ? "max-w-[1100px]" : "max-w-[560px] gap-5 p-6"}`}
          >
            {fileInput}
            {draft ? (
              <Form draft={draft} editing={Boolean(booking)} onPickPdf={pickPdf} onClose={onClose} onSaved={onSaved} desktop />
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <Dialog.Title className="text-[22px] font-extrabold">Add ticket</Dialog.Title>
                  <Dialog.Close aria-label="Close" className="flex size-9 items-center justify-center rounded-full bg-grouped">
                    <Icon d={paths.close} size={18} width={2.4} />
                  </Dialog.Close>
                </div>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDropping(true);
                  }}
                  onDragLeave={() => setDropping(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDropping(false);
                    if (!reading) choose(e.dataTransfer.files[0]);
                  }}
                  className={`flex flex-col items-center gap-3.5 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors ${dropping ? "border-link bg-[#e6f0fc]" : "border-[#c7c7cc] bg-[#fafafb]"}`}
                >
                  <span className="flex size-16 items-center justify-center rounded-[18px] bg-[#e6f0fc]">
                    <Icon d={paths.upload} size={34} stroke="var(--color-link)" width={1.8} />
                  </span>
                  {reading ? (
                    <div className="flex w-full max-w-80 flex-col gap-3">
                      <span className="text-lg font-bold">Reading your ticket</span>
                      {progress}
                      <span className="truncate text-[15px] text-secondary">{reading.name}</span>
                      {reading.read && (
                        <button onClick={proceed} className="h-[46px] self-center rounded-xl bg-brand px-[22px] text-base font-bold text-white shadow-[0_4px_0_var(--color-brand-edge)] active:translate-y-1 active:shadow-none">
                          Continue
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      <span className="text-lg font-bold">Drop your IRCTC e-ticket PDF here</span>
                      <span className="text-[15px] text-secondary">or</span>
                      <button onClick={pickPdf} className="h-[46px] rounded-xl bg-brand px-[22px] text-base font-bold text-white shadow-[0_4px_0_var(--color-brand-edge)] active:translate-y-1 active:shadow-none">
                        Choose PDF
                      </button>
                    </>
                  )}
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm leading-snug text-secondary lg:leading-[1.4]!">We read the train, date and passengers from the PDF. Only you can open it.</span>
                  {!reading && (
                    <button onClick={withoutPdf} className="shrink-0 text-[15px] font-semibold text-link">
                      Add without a PDF
                    </button>
                  )}
                </div>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    );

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
          {fileInput}
          {draft ? (
            <Form draft={draft} editing={Boolean(booking)} onPickPdf={pickPdf} onClose={onClose} onSaved={onSaved} desktop={false} />
          ) : (
            <div className="flex flex-1 flex-col gap-4 px-5 pt-5 pb-[max(env(safe-area-inset-bottom),34px)]">
              <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
                <div className="flex size-32 items-center justify-center rounded-full bg-brand-soft">
                  <Icon d={paths.upload} size={60} stroke="var(--color-brand-text)" width={1.8} />
                </div>
                {reading ? (
                  <div className="flex w-full flex-col gap-3.5 px-3">
                    <h2 className="text-[26px] font-bold">Reading your ticket</h2>
                    {progress}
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
<BigButton onClick={proceed}>Continue</BigButton>
              )}
              {!reading && (
                <>
                  <BigButton onClick={pickPdf}>Choose PDF</BigButton>
                  <button onClick={withoutPdf} className="h-11 text-[17px] text-link">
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

function Form({ draft, editing, onPickPdf, onClose, onSaved, desktop }: {
  draft: Draft;
  editing: boolean;
  onPickPdf: () => void;
  onClose: () => void;
  onSaved: (id: string) => void;
  desktop: boolean;
}) {
  const { initial, file, read, chosen } = draft;
  const [travelDate, setTravelDate] = useState(initial.travelDate ?? null);
  const [train, setTrain] = useState(initial.serviceNumber ?? "");
  const [travelClass, setTravelClass] = useState(initial.travelClass ?? "");
  const [pnr, setPnr] = useState(initial.reference ?? "");
  const [departure, setDeparture] = useState(initial.departureTime ?? "");
  const [arrival, setArrival] = useState(initial.arrivalTime ?? "");
  const [offset, setOffset] = useState(initial.arrivalDayOffset ?? null);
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
      departureTime: departure || null,
      arrivalTime: arrival || null,
      arrivalDayOffset: arrival ? offset : null,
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
      return toast(`Check the ${({ serviceNumber: "train number", reference: "PNR", travellers: "passengers", departureTime: "departure time", arrivalTime: "arrival time" } as Record<string, string>)[field] ?? field}`);
    }
    if (!editing || Object.keys(patch).length) await saveBooking(initial.id, initial.kind, patch);
    if (file) await attachPdf(initial.id, file);
    toast(editing ? "Saved" : "Ticket added");
    onSaved(initial.id);
  }

  const removePdfConfirm = (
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
  );
  const deleteConfirm = (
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
  );
  const otherDay = chosen && travelDate === initial.travelDate && (
    <p role="status" className="-mt-3 rounded-[14px] bg-attention-soft px-4 py-3 text-[15px] leading-snug text-attention-text lg:mt-0 lg:rounded-xl lg:py-2.5">
      This ticket is for {longDayLabel(travelDate!)}, not {format(parseISO(chosen), "d MMM")}. It will be saved on the ticket&apos;s date.
    </p>
  );
  const pdfSub = file ? `${sizeLabel(file.size)} · Saved when you ${desktop ? "click" : "tap"} Save` : initial.document ? `Added ${format(parseISO(initial.document.uploadedAt), "d MMM")}` : "Trip details are kept";

  if (desktop) {
    const pdfDate = read?.travelDate ?? (initial.fieldSources?.travelDate === "extracted" ? initial.travelDate : null);
    return (
      <>
        <div className="flex items-center gap-3 border-b border-separator px-6 py-[18px]">
          <Dialog.Title className="flex-1 text-[22px] font-extrabold">{editing ? "Edit ticket" : "New ticket"}</Dialog.Title>
          <button onClick={onClose} className="h-10 rounded-xl bg-grouped px-4 text-[15px] font-semibold">
            Cancel
          </button>
          <ActionButton
            onClick={save}
            className="flex h-10 items-center rounded-xl bg-brand px-5 text-[15px] font-bold text-white shadow-press-green transition-[translate,box-shadow] duration-75 active:translate-y-[3px] active:shadow-none disabled:opacity-60"
          >
            Save
          </ActionButton>
        </div>
        <div className="grid min-h-0 grid-cols-[minmax(260px,0.75fr)_minmax(0,1.25fr)] gap-6 overflow-y-auto px-6 pt-5 pb-6">
          <div className="flex min-w-0 flex-col gap-5">
            {!editing && <p className="rounded-xl bg-brand-soft px-3.5 py-2.5 text-[15px] font-semibold text-brand-text">Check the details before you save</p>}
            {otherDay}
            <div className="grid grid-cols-3 gap-3.5">
              <div className="col-span-3 flex flex-col gap-1.5">
                <span className="text-[13px] font-bold text-secondary">Travel date</span>
                <DatePopover value={travelDate} pdfDate={pdfDate} onDone={setTravelDate}>
                  <button className="flex h-[42px] items-center gap-2.5 rounded-[10px] border border-[#d1d1d6] px-3 text-left text-base data-[state=open]:border-2 data-[state=open]:border-link">
                    <Icon d={paths.calendar} size={18} stroke="var(--color-secondary)" />
                    <span className={`flex-1 ${travelDate ? "" : "font-semibold text-attention-text"}`}>{travelDate ? format(parseISO(travelDate), "EEE, d MMM yyyy") : "Needs a date"}</span>
                    <span className="text-[15px] font-semibold text-link">{travelDate ? "Change" : "Pick"}</span>
                  </button>
                </DatePopover>
              </div>
              <TextField label="Train" value={train} onChange={setTrain} inputMode="numeric" autoComplete="off" />
              <TextField label="Class" value={travelClass} onChange={setTravelClass} autoCapitalize="characters" autoComplete="off" />
              <TextField label="PNR" value={pnr} onChange={setPnr} inputMode="numeric" autoComplete="off" />
              <div className="col-span-3 grid grid-cols-2 gap-3.5">
                <TextField label="From" value={from} onChange={setFrom} autoComplete="off" />
                <TextField label="To" value={to} onChange={setTo} autoComplete="off" />
              </div>
              <TimeFields departure={departure} arrival={arrival} offset={offset} onDeparture={setDeparture} onArrival={setArrival} onOffset={setOffset} />
            </div>
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-[17px] font-bold">Passengers</h3>
                <button onClick={() => setRows([...rows, toRow()])} disabled={rows.length >= 9} className={`${softButton} h-[34px] px-3 text-link disabled:opacity-40`}>
                  <Icon d={paths.plus} size={14} width={2.6} />
                  Add
                </button>
              </div>
              {rows.length > 0 && (
                <div className={`${passengerColumns} text-[13px] font-semibold text-secondary`}>
                  <span>Name</span>
                  <span>Age</span>
                  <span>Sex</span>
                  <span>Seat or status</span>
                  <span />
                </div>
              )}
              {rows.map((row, i) => (
                <div key={row.key} className={passengerColumns}>
                  <input aria-label={`Passenger ${i + 1} name`} className={cell} value={row.name} onChange={(e) => update(row.key, { name: e.target.value })} placeholder="Full name" autoComplete="off" />
                  <input aria-label={`Passenger ${i + 1} age`} className={cell} value={row.age} onChange={(e) => update(row.key, { age: e.target.value.replace(/\D/g, "").slice(0, 3) })} inputMode="numeric" />
                  <select aria-label={`Passenger ${i + 1} sex`} className={cell} value={row.gender} onChange={(e) => update(row.key, { gender: e.target.value })}>
                    <option value="" />
                    <option value="M">M</option>
                    <option value="F">F</option>
                    <option value="T">T</option>
                  </select>
                  <input aria-label={`Passenger ${i + 1} seat or status`} className={cell} value={row.status} onChange={(e) => update(row.key, { status: e.target.value })} placeholder="CNF B4 23" />
                  <button onClick={() => setRows(rows.filter((r) => r.key !== row.key))} aria-label={`Remove passenger ${i + 1}`} className="flex size-9 items-center justify-center rounded-full text-secondary hover:bg-grouped">
                    <Icon d={paths.close} size={16} width={2.4} />
                  </button>
                </div>
              ))}
            </div>
            {editing &&
              (ask === "delete" ? (
                <div className="max-w-sm rounded-2xl border border-separator p-4">{deleteConfirm}</div>
              ) : (
                <button onClick={() => setAsk("delete")} className="flex h-10 items-center gap-1.5 self-start rounded-xl bg-[#fdecec] px-3.5 text-[15px] font-semibold text-danger">
                  <Icon d={paths.trash} size={16} />
                  Delete ticket
                </button>
              ))}
          </div>
          <aside className="order-first flex flex-col gap-3 rounded-2xl bg-[#e5e5ea] p-4 inset-shadow-well">
            <PdfPreview file={file} sha={initial.document?.sha256} />
            <div className="flex items-center gap-2.5">
              <Icon d={paths.pdf} size={20} stroke={hasPdf ? "var(--color-link)" : "var(--color-secondary)"} />
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-[15px] font-bold">{file ? file.name : hasPdf ? "Ticket PDF" : "No PDF"}</span>
                <span className="text-[13px] text-secondary">{pdfSub}</span>
              </span>
            </div>
            {ask === "remove-pdf" ? (
              removePdfConfirm
            ) : (
              <div className="flex gap-2">
                <button onClick={onPickPdf} className={`${softButton} h-9 flex-1 text-link`}>
                  {hasPdf ? "Replace" : "Add PDF"}
                </button>
                {initial.document && !file && (
                  <button onClick={() => setAsk("remove-pdf")} className={`${softButton} h-9 flex-1 text-danger`}>
                    Remove PDF
                  </button>
                )}
              </div>
            )}
          </aside>
        </div>
      </>
    );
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
        {otherDay}

        <Card className="grid grid-cols-2 gap-x-3 gap-y-4 p-4">
          <TextField label="Train" value={train} onChange={setTrain} inputMode="numeric" autoComplete="off" />
          <TextField label="Class" value={travelClass} onChange={setTravelClass} autoCapitalize="characters" autoComplete="off" />
          <TextField label="PNR" value={pnr} onChange={setPnr} inputMode="numeric" autoComplete="off" wide />
          <TextField label="From" value={from} onChange={setFrom} autoComplete="off" />
          <TextField label="To" value={to} onChange={setTo} autoComplete="off" />
          <TimeFields departure={departure} arrival={arrival} offset={offset} onDeparture={setDeparture} onArrival={setArrival} onOffset={setOffset} />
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
                    {pdfSub}
                  </span>
                </span>
              </div>
              {ask === "remove-pdf" ? (
                removePdfConfirm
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
                {deleteConfirm}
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
