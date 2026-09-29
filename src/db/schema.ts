// Espelho tipado de db/migrations/*.sql. As migrations SQL são a fonte da
// verdade (a exclusion constraint anti-reserva-dupla não é expressável aqui).
import { randomBytes } from "node:crypto";
import {
  bigserial,
  boolean,
  date,
  integer,
  jsonb,
  pgTable,
  real,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const id = () => uuid("id").primaryKey().defaultRandom();
const orgId = () => uuid("organization_id").notNull();

export const organizations = pgTable("organizations", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  timezone: text("timezone").notNull().default("America/Sao_Paulo"),
  sendFromHour: smallint("send_from_hour").notNull().default(8),
  sendUntilHour: smallint("send_until_hour").notNull().default(21),
  openHour: smallint("open_hour").notNull().default(9),
  closeHour: smallint("close_hour").notNull().default(20),
  workDays: smallint("work_days").array().notNull(),
  whatsappPhoneNumberId: text("whatsapp_phone_number_id"),
  holdoutPercent: smallint("holdout_percent").notNull().default(0),
  holdoutStartedAt: ts("holdout_started_at"),
  lastWeeklyReportAt: ts("last_weekly_report_at"),
  contactPhone: text("contact_phone"),
  address: text("address"),
  lastDailySummaryAt: ts("last_daily_summary_at"),
  lastChurnRiskEmailAt: ts("last_churn_risk_email_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export type Organization = typeof organizations.$inferSelect;

export const barbers = pgTable("barbers", {
  id: id(),
  organizationId: orgId(),
  name: text("name").notNull(),
  phone: text("phone"),
  active: boolean("active").notNull().default(true),
  externalId: text("external_id"),
  // null = vale pra organização inteira (comportamento de unidade única).
  locationId: uuid("location_id"),
  // Em branco = usa o expediente da barbearia (organizations).
  workDays: smallint("work_days").array(),
  openHour: smallint("open_hour"),
  closeHour: smallint("close_hour"),
  commissionPercent: smallint("commission_percent").notNull().default(0),
  monthlyGoalCents: integer("monthly_goal_cents"),
  photoUrl: text("photo_url"),
  calendarToken: text("calendar_token")
    .notNull()
    .$defaultFn(() => randomBytes(18).toString("base64url")),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const users = pgTable("users", {
  id: id(),
  organizationId: orgId(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ["owner", "barber"] }).notNull().default("owner"),
  barberId: uuid("barber_id"),
  photoUrl: text("photo_url"),
  weeklyEmailEnabled: boolean("weekly_email_enabled").notNull().default(true),
  dailySummaryEnabled: boolean("daily_summary_enabled").notNull().default(false),
  notificationsSeenAt: ts("notifications_seen_at"),
  emailVerifiedAt: ts("email_verified_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const emailVerificationTokens = pgTable("email_verification_tokens", {
  id: text("id").primaryKey(),
  userId: uuid("user_id").notNull(),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  userId: uuid("user_id").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const services = pgTable("services", {
  id: id(),
  organizationId: orgId(),
  name: text("name").notNull(),
  durationMin: integer("duration_min").notNull(),
  priceCents: integer("price_cents").notNull(),
  active: boolean("active").notNull().default(true),
  externalId: text("external_id"),
  category: text("category"),
  sortOrder: integer("sort_order").notNull().default(0),
  bufferMin: smallint("buffer_min").notNull().default(0),
  peakStartHour: smallint("peak_start_hour"),
  peakEndHour: smallint("peak_end_hour"),
  peakPriceCents: integer("peak_price_cents"),
  // null = vale pra organização inteira (comportamento de unidade única).
  locationId: uuid("location_id"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const locations = pgTable("locations", {
  id: id(),
  organizationId: orgId(),
  name: text("name").notNull(),
  address: text("address"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const customers = pgTable("customers", {
  id: id(),
  organizationId: orgId(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  birthday: date("birthday", { mode: "string" }),
  optedIn: boolean("opted_in").notNull().default(false),
  optedInAt: ts("opted_in_at"),
  optedOutAt: ts("opted_out_at"),
  notes: text("notes"),
  portalToken: text("portal_token")
    .notNull()
    .$defaultFn(() => randomBytes(18).toString("base64url")),
  deletedAt: ts("deleted_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export type AppointmentStatus = "scheduled" | "confirmed" | "completed" | "cancelled" | "no_show";
export type RecoveryKind = "reactivation" | "advance";

export const appointments = pgTable("appointments", {
  id: id(),
  organizationId: orgId(),
  barberId: uuid("barber_id").notNull(),
  customerId: uuid("customer_id"),
  serviceId: uuid("service_id").notNull(),
  startsAt: ts("starts_at").notNull(),
  endsAt: ts("ends_at").notNull(),
  status: text("status").$type<AppointmentStatus>().notNull().default("scheduled"),
  priceCents: integer("price_cents").notNull(),
  bufferMin: smallint("buffer_min").notNull().default(0),
  addonServiceId: uuid("addon_service_id"),
  addonPriceCents: integer("addon_price_cents"),
  addonDurationMin: integer("addon_duration_min"),
  source: text("source").$type<"manual" | "recovery" | "waitlist">().notNull().default("manual"),
  campaignId: uuid("campaign_id"),
  recoveryKind: text("recovery_kind").$type<RecoveryKind>(),
  confirmationRequestedAt: ts("confirmation_requested_at"),
  confirmedAt: ts("confirmed_at"),
  cancelledAt: ts("cancelled_at"),
  externalSource: text("external_source"),
  externalId: text("external_id"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const reviews = pgTable("reviews", {
  id: id(),
  organizationId: orgId(),
  appointmentId: uuid("appointment_id").notNull(),
  customerId: uuid("customer_id").notNull(),
  barberId: uuid("barber_id").notNull(),
  rating: smallint("rating"),
  comment: text("comment"),
  requestedAt: ts("requested_at").notNull().defaultNow(),
  submittedAt: ts("submitted_at"),
});

export const customerPackages = pgTable("customer_packages", {
  id: id(),
  organizationId: orgId(),
  customerId: uuid("customer_id").notNull(),
  totalCuts: integer("total_cuts").notNull(),
  usedCuts: integer("used_cuts").notNull().default(0),
  priceCents: integer("price_cents").notNull(),
  purchasedAt: ts("purchased_at").notNull().defaultNow(),
  expiresAt: ts("expires_at"),
});

export const customerPackageSubscriptions = pgTable("customer_package_subscriptions", {
  id: id(),
  organizationId: orgId(),
  customerId: uuid("customer_id").notNull(),
  totalCuts: integer("total_cuts").notNull(),
  priceCents: integer("price_cents").notNull(),
  payerEmail: text("payer_email").notNull(),
  status: text("status").$type<SubscriptionStatus>().notNull().default("pending"),
  provider: text("provider").notNull().default("mercadopago"),
  providerSubscriptionId: text("provider_subscription_id"),
  currentPeriodEnd: ts("current_period_end"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const openSlots = pgTable("open_slots", {
  id: id(),
  organizationId: orgId(),
  barberId: uuid("barber_id").notNull(),
  serviceId: uuid("service_id").notNull(),
  startsAt: ts("starts_at").notNull(),
  endsAt: ts("ends_at").notNull(),
  priceCents: integer("price_cents").notNull(),
  addonServiceId: uuid("addon_service_id"),
  addonPriceCents: integer("addon_price_cents"),
  addonDurationMin: integer("addon_duration_min"),
  origin: text("origin").$type<"cancellation" | "manual">().notNull(),
  sourceAppointmentId: uuid("source_appointment_id"),
  status: text("status").$type<"open" | "filled" | "expired" | "closed">().notNull().default("open"),
  filledAppointmentId: uuid("filled_appointment_id"),
  createdAt: ts("created_at").notNull().defaultNow(),
  filledAt: ts("filled_at"),
});

export const waitlistEntries = pgTable("waitlist_entries", {
  id: id(),
  organizationId: orgId(),
  customerId: uuid("customer_id").notNull(),
  barberId: uuid("barber_id"),
  serviceId: uuid("service_id"),
  windowStart: ts("window_start").notNull(),
  windowEnd: ts("window_end").notNull(),
  status: text("status").$type<"active" | "fulfilled" | "cancelled" | "expired">().notNull().default("active"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export type CampaignStatus = "running" | "filled" | "exhausted" | "expired" | "cancelled";

export const campaigns = pgTable("campaigns", {
  id: id(),
  organizationId: orgId(),
  openSlotId: uuid("open_slot_id").notNull(),
  status: text("status").$type<CampaignStatus>().notNull().default("running"),
  currentWave: integer("current_wave").notNull().default(0),
  nextWaveAt: ts("next_wave_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  endedAt: ts("ended_at"),
});

export type OfferStatus = "sent" | "clicked" | "accepted" | "lost" | "declined" | "expired" | "failed";

export const offers = pgTable("offers", {
  id: id(),
  organizationId: orgId(),
  campaignId: uuid("campaign_id").notNull(),
  customerId: uuid("customer_id").notNull(),
  wave: integer("wave").notNull(),
  score: real("score").notNull(),
  scoreBreakdown: jsonb("score_breakdown").$type<Record<string, number>>().notNull().default({}),
  recoveryKind: text("recovery_kind").$type<RecoveryKind>().notNull(),
  fromWaitlist: boolean("from_waitlist").notNull().default(false),
  token: text("token").notNull(),
  status: text("status").$type<OfferStatus>().notNull().default("sent"),
  sentAt: ts("sent_at").notNull().defaultNow(),
  clickedAt: ts("clicked_at"),
  respondedAt: ts("responded_at"),
});

export type MessageButton = { id: string; title: string };

export const messages = pgTable("messages", {
  id: id(),
  organizationId: orgId(),
  customerId: uuid("customer_id"),
  phone: text("phone"),
  direction: text("direction").$type<"out" | "in">().notNull(),
  kind: text("kind").notNull(),
  body: text("body").notNull(),
  buttons: jsonb("buttons").$type<MessageButton[]>().notNull().default([]),
  provider: text("provider").notNull(),
  providerMessageId: text("provider_message_id"),
  status: text("status").notNull().default("sent"),
  error: text("error"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const events = pgTable("events", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  organizationId: orgId(),
  type: text("type").notNull(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export type Plan = "start" | "pro" | "business";
export type SubscriptionStatus = "trialing" | "pending" | "active" | "past_due" | "cancelled";

export const subscriptions = pgTable("subscriptions", {
  organizationId: uuid("organization_id").primaryKey(),
  plan: text("plan").$type<Plan>().notNull().default("pro"),
  status: text("status").$type<SubscriptionStatus>().notNull().default("trialing"),
  trialEndsAt: ts("trial_ends_at").notNull(),
  currentPeriodEnd: ts("current_period_end"),
  provider: text("provider"),
  providerSubscriptionId: text("provider_subscription_id"),
  trialReminderSentAt: ts("trial_reminder_sent_at"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const auditLog = pgTable("audit_log", {
  id: id(),
  organizationId: orgId(),
  userId: uuid("user_id"),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const apiKeys = pgTable("api_keys", {
  id: id(),
  organizationId: orgId(),
  name: text("name").notNull(),
  keyPrefix: text("key_prefix").notNull(),
  keyHash: text("key_hash").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  lastUsedAt: ts("last_used_at"),
  revokedAt: ts("revoked_at"),
});

export const pushSubscriptions = pgTable("push_subscriptions", {
  id: id(),
  organizationId: orgId(),
  userId: uuid("user_id").notNull(),
  endpoint: text("endpoint").notNull(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: text("id").primaryKey(),
  userId: uuid("user_id").notNull(),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: ts("window_start").notNull(),
  count: integer("count").notNull(),
});
