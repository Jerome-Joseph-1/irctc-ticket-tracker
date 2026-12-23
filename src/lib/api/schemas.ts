import { z } from "zod";
import type { components } from "./spec";

type S = components["schemas"];

const time = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/);
const place = z.strictObject({ code: z.string().max(8).optional(), name: z.string().max(80).optional() });
const seatStatus = z.strictObject({
  raw: z.string().max(40).optional(),
  status: z.string().max(12).optional(),
  coach: z.string().max(8).nullish(),
  seat: z.string().max(8).nullish(),
  seatType: z.string().max(16).nullish(),
  waitlistNumber: z.int().min(1).nullish(),
});
const traveller = z.strictObject({
  name: z.string().max(80).optional(),
  age: z.int().min(0).max(125).nullish(),
  gender: z.enum(["M", "F", "T"]).nullish(),
  bookingStatus: seatStatus.optional(),
  currentStatus: seatStatus.optional(),
});

const kind = z.string().regex(/^[a-z0-9]+(\.[a-z0-9-]+)*$/).max(64);
const serviceNumber = z.string().regex(/^[A-Za-z0-9-]{1,12}$/);

export const bookingInput = z.object({
  kind,
  travelDate: z.iso.date().nullish(),
  serviceNumber: serviceNumber.nullish(),
  serviceName: z.string().max(80).nullish(),
  reference: z.string().max(32).nullish(),
  origin: place.nullish(),
  destination: place.nullish(),
  boardingAt: place.nullish(),
  departureTime: time.nullish(),
  arrivalTime: time.nullish(),
  arrivalDayOffset: z.int().min(0).max(5).nullish(),
  travelClass: z.string().max(16).nullish(),
  travellers: z.array(traveller).max(9).optional(),
  details: z.record(z.string(), z.unknown()).optional(),
  fieldSources: z.record(z.string(), z.enum(["extracted", "user"])).optional(),
}) satisfies z.ZodType<S["BookingInput"]>;

export type BookingInput = z.infer<typeof bookingInput>;

const sha256 = z.string().regex(/^[a-f0-9]{64}$/);

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export const documentUploadRequest = z.strictObject({
  sha256,
  sizeBytes: z.int().min(1),
}) satisfies z.ZodType<S["DocumentUploadRequest"]>;

export const documentCompleteRequest = z.strictObject({ sha256 }) satisfies z.ZodType<S["DocumentCompleteRequest"]>;

export type Booking = S["Booking"];

export const scheduleLookup = z.strictObject({
  kind,
  services: z.array(z.strictObject({ serviceNumber, etag: z.string().max(64).optional() })).min(1).max(50),
}) satisfies z.ZodType<S["ScheduleLookup"]>;

export type ScheduleLookup = z.infer<typeof scheduleLookup>;
export type Schedule = S["Schedule"];
export type ScheduleLookupResult = S["ScheduleLookupResult"];

export const routeLookup = z.strictObject({
  kind,
  serviceNumbers: z.array(serviceNumber).min(1).max(50),
}) satisfies z.ZodType<S["RouteLookup"]>;

export type RouteLookup = z.infer<typeof routeLookup>;
export type Route = S["Route"];

const query = z.string().trim().min(2).max(60);
const placeCode = z.string().trim().min(1).max(8);

export const findServices = z.union([z.strictObject({ kind, q: query }), z.strictObject({ kind, from: placeCode, to: placeCode })]);
export const findPlaces = z.strictObject({ kind, q: query });

export type Place = S["Place"];
export type ServiceMatch = S["ServiceMatch"];

/** The hours before departure a device can be reminded at. */
export const LEAD_HOURS = [1, 3, 6, 12, 18, 24, 48] as const;
export type LeadHours = (typeof LEAD_HOURS)[number];

export const pushSubscription = z.strictObject({
  endpoint: z.url().max(1000),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
  leadHours: z.array(z.literal(LEAD_HOURS)).min(1).refine((hours) => new Set(hours).size === hours.length),
}) satisfies z.ZodType<S["PushSubscription"]>;
