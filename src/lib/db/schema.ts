import { sql } from "drizzle-orm";
import {
  bigint, date, index, integer, jsonb, pgSequence, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

export * from "./auth-schema";

/** Every booking write takes the next value. `/sync` pages through it. */
export const bookingChangeSeq = pgSequence("booking_change_seq");

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey(), // generated on the device
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    version: integer("version").notNull().default(1),
    travelDate: date("travel_date"),
    serviceNumber: text("service_number"),
    reference: text("reference"),
    data: jsonb("data").notNull().default({}), // generic fields, travellers, provider details
    documentSha256: text("document_sha256"),
    documentSize: integer("document_size"),
    documentUploadedAt: timestamp("document_uploaded_at", { withTimezone: true }),
    localPurgeOn: date("local_purge_on").notNull(),
    serverDeleteOn: date("server_delete_on").notNull(),
    changeSeq: bigint("change_seq", { mode: "number" }).notNull().default(sql`nextval('booking_change_seq')`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("bookings_user_change_idx").on(t.userId, t.changeSeq),
    index("bookings_user_travel_idx").on(t.userId, t.travelDate),
    index("bookings_server_delete_idx").on(t.serverDeleteOn),
    uniqueIndex("bookings_user_document_idx")
      .on(t.userId, t.documentSha256)
      .where(sql`deleted_at is null and document_sha256 is not null`),
  ],
);

/** Timetables of booked services, shared by all users, keyed by provider and service number. */
export const schedules = pgTable(
  "schedules",
  {
    kind: text("kind").notNull(),
    serviceNumber: text("service_number").notNull(),
    etag: text("etag").notNull(),
    data: jsonb("data").notNull(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.kind, t.serviceNumber] })],
);

/** Where services run, shared by all users. Null `data`: the source has no route for the service. */
export const routes = pgTable(
  "routes",
  {
    kind: text("kind").notNull(),
    serviceNumber: text("service_number").notNull(),
    data: jsonb("data"),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.kind, t.serviceNumber] })],
);

/** Fixed-window request counters for the API, one row per user and rule. */
export const apiLimits = pgTable("api_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
});

/** Web Push subscriptions, one per device. The endpoint identifies the device. */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    endpoint: text("endpoint").primaryKey(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    leadHours: integer("lead_hours").array().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("push_subscriptions_user_idx").on(t.userId)],
);

/** Reminders handed to QStash, so each device gets one per booking, departure time and lead time. */
export const reminders = pgTable(
  "reminders",
  {
    bookingId: uuid("booking_id").notNull().references(() => bookings.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().references(() => pushSubscriptions.endpoint, { onDelete: "cascade" }),
    sendAt: timestamp("send_at", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.bookingId, t.endpoint, t.sendAt] })],
);
