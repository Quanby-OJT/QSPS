import { defineRelations, sql, type SQL } from "drizzle-orm"
import { index, check as pgCheck, primaryKey, uniqueIndex } from "drizzle-orm/pg-core"

import type { CustomReportDefinition } from "@repo/contracts"

import { createTable } from "./utils/table.js"

// ============================================================================
// BETTER AUTH TABLES
// ============================================================================

export const users = createTable("users", t => ({
	id: t.text("id").primaryKey(),
	name: t.text("name").notNull(),
	email: t.text("email").notNull().unique(),
	emailVerified: t.boolean("email_verified").default(false).notNull(),
	image: t.text("image"),
	createdAt: t.timestamp("created_at").notNull().defaultNow(),
	updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
	// QSPS (AUTH-1). All nullable except account_type, so existing rows stay valid.
	/** `client` (registered member of the public) or `staff` (BOQ employee). */
	accountType: t.text("account_type").notNull().default("client"),
	mobile: t.text("mobile"),
	mobileVerifiedAt: t.timestamp("mobile_verified_at", { withTimezone: true }),
	smsNotificationsEnabled: t.boolean("sms_notifications_enabled").notNull().default(false),
	mfaOtpChannel: t.text("mfa_otp_channel").notNull().default("email").$type<"email" | "sms">(),
	birthDate: t.date("birth_date"),
	nationality: t.text("nationality"),
	/** Free text: TOR §VIII.2 requires the field to accept all genders. */
	gender: t.text("gender"),
	/** Set when the client finishes the first-sign-in profile; null blocks the portal. */
	profileCompletedAt: t.timestamp("profile_completed_at"),
	/** Data Privacy Act consent: which notice version was accepted, and when. */
	privacyNoticeVersion: t.text("privacy_notice_version"),
	privacyAcceptedAt: t.timestamp("privacy_accepted_at"),
	// QSPS (ADM-1). Staff invitation & lifecycle columns.
	mustResetPassword: t.boolean("must_reset_password").notNull().default(false),
	disabledAt: t.timestamp("disabled_at"),
	deletedAt: t.timestamp("deleted_at"),
	/** AUTH-2: true once the user has enrolled a second factor (Better Auth two-factor plugin). */
	twoFactorEnabled: t.boolean("two_factor_enabled").notNull().default(false),
	/**
	 * AUTH-3: when the password was last set or changed. Null means unchanged
	 * since `created_at`. Staff passwords older than the rotation Policy must be
	 * changed at sign-in.
	 */
	passwordChangedAt: t.timestamp("password_changed_at"),
	/** MIG-2: the client's id in the legacy system; set only by the legacy import. */
	legacyId: t.text("legacy_id").unique(),
}))

export const sessions = createTable("sessions", t => ({
	id: t.text("id").primaryKey(),
	token: t.text("token").notNull().unique(),
	userId: t
		.text("user_id")
		.notNull()
		.references(() => users.id, { onDelete: "cascade" }),
	expiresAt: t.timestamp("expires_at").notNull(),
	ipAddress: t.text("ip_address"),
	userAgent: t.text("user_agent"),
	createdAt: t.timestamp("created_at").notNull().defaultNow(),
	updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
}))

export const accounts = createTable(
	"accounts",
	t => ({
		id: t.text("id"),
		accountId: t.text("account_id").notNull(),
		providerId: t.text("provider_id").notNull(),
		userId: t
			.text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		accessToken: t.text("access_token"),
		refreshToken: t.text("refresh_token"),
		idToken: t.text("id_token"),
		accessTokenExpiresAt: t.timestamp("access_token_expires_at"),
		refreshTokenExpiresAt: t.timestamp("refresh_token_expires_at"),
		scope: t.text("scope"),
		password: t.text("password"), // For email/password auth
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
	}),
	t => [
		// Composite primary key on provider and account
		primaryKey({ columns: [t.providerId, t.accountId] }),
		index("account_user_id_idx").on(t.userId),
	]
)

export const verifications = createTable(
	"verifications",
	t => ({
		id: t.text("id"),
		identifier: t.text("identifier").notNull(),
		value: t.text("value").notNull(),
		expiresAt: t.timestamp("expires_at").notNull(),
		createdAt: t.timestamp("created_at").defaultNow(),
		updatedAt: t.timestamp("updated_at").defaultNow(),
	}),
	t => [
		// Composite primary key on identifier and value
		primaryKey({ columns: [t.identifier, t.value] }),
		// Rows here are short-lived tokens, but nothing deleted them,
		// so the table only ever grew — every unverified signup and every password
		// reset, kept forever. The sweeper deletes by expiry; without this index it
		// seq-scans a table whose whole problem is that it is large.
		index("verifications_expires_at_idx").on(t.expiresAt),
	]
)

/**
 * Second-factor secrets for the Better Auth two-factor plugin (AUTH-2).
 *
 * One row per enrolled user: the authenticator (TOTP) secret and the
 * recovery codes, both stored encrypted by Better Auth. The plugin locks the
 * challenge after repeated wrong codes using `failed_verification_count` and
 * `locked_until`. Only Better Auth writes this table; columns follow
 * `packages/auth/auth-schema.generated.ts`.
 */
export const twoFactors = createTable(
	"two_factors",
	t => ({
		id: t.text("id").primaryKey(),
		secret: t.text("secret").notNull(),
		backupCodes: t.text("backup_codes").notNull(),
		userId: t
			.text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		verified: t.boolean("verified").default(true),
		failedVerificationCount: t.integer("failed_verification_count").default(0),
		lockedUntil: t.timestamp("locked_until"),
	}),
	t => [index("two_factors_secret_idx").on(t.secret), index("two_factors_user_id_idx").on(t.userId)]
)

/**
 * Hashes of the passwords a staff account has set (AUTH-3, TOR §II / COA
 * Circular 2021-014). A new staff password must differ from the newest five.
 * Insert-only from the auth package; the five newest rows per user are kept.
 * Hashes only, in Better Auth's own format, and never returned by any API.
 */
export const passwordHistory = createTable(
	"password_history",
	t => ({
		id: t.serial("id").primaryKey(),
		userId: t
			.text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		passwordHash: t.text("password_hash").notNull(),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
	}),
	t => [index("password_history_user_created_idx").on(t.userId, t.createdAt)]
)

// ============================================================================
// IDEMPOTENCY KEYS
// ============================================================================

/**
 * Replay cache for mutating requests.
 *
 * The primary key is composite on `(authorId, key)`. It used to be `key`
 * alone, which made the keyspace global: whoever sent a value first owned it,
 * so one user could squat another's key and the second user's request was
 * rejected as a duplicate — a denial-of-service against any client using
 * predictable keys. Idempotency is identity-scoped by design; two users
 * sending the same key are sending two unrelated requests.
 *
 * This is a cache, not a record. Rows expire and are swept.
 */
export const idempotencyKeys = createTable(
	"idempotency_keys",
	t => ({
		key: t.text("key").notNull(),
		authorId: t.text("author_id").notNull(),
		response: t.jsonb("response").notNull().$type<unknown>(),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		/** When this row stops being a valid replay target. */
		expiresAt: t.timestamp("expires_at").notNull(),
	}),
	t => [
		primaryKey({ columns: [t.authorId, t.key] }),
		// The sweeper deletes by expiry; without this it seq-scans the table.
		index("idempotency_keys_expires_at_idx").on(t.expiresAt),
	]
)

// ============================================================================
// OFFLINE SYNCHRONIZATION
// ============================================================================

export const cashierSessions = createTable(
	"cashier_sessions",
	t => ({
		id: t.serial("id").primaryKey(),
		cashierId: t
			.text("cashier_id")
			.notNull()
			.references(() => users.id, { onDelete: "restrict" }),
		openedAt: t.timestamp("opened_at").notNull().defaultNow(),
		closedAt: t.timestamp("closed_at"),
	}),
	t => [
		index("cashier_sessions_cashier_opened_idx").on(t.cashierId, t.openedAt),
		uniqueIndex("cashier_sessions_one_open_per_cashier_uq")
			.on(t.cashierId)
			.where(sql`${t.closedAt} IS NULL`),
	]
)

export const syncOperations = createTable(
	"sync_operations",
	t => ({
		clientOpId: t.text("client_op_id").primaryKey(),
		staffId: t
			.text("staff_id")
			.notNull()
			.references(() => users.id),
		cashierSessionId: t
			.integer("cashier_session_id")
			.references(() => cashierSessions.id, { onDelete: "restrict" }),
		kind: t.text("kind").notNull().$type<"walk-in" | "assessment" | "onsite-payment">(),
		payload: t.jsonb("payload").notNull().$type<Record<string, unknown>>(),
		capturedAt: t.timestamp("captured_at").notNull(),
		dependsOn: t.text("depends_on").array().notNull().default([]),
		status: t
			.text("status")
			.notNull()
			.$type<"received" | "applied" | "conflict" | "held" | "discarded">(),
		conflictReason: t.text("conflict_reason"),
		result: t.jsonb("result").$type<unknown>(),
	}),
	t => [
		index("sync_operations_staff_status_idx").on(t.staffId, t.status, t.capturedAt),
		index("sync_operations_captured_at_idx").on(t.capturedAt),
	]
)

// ============================================================================
// RBAC
// ============================================================================

export const roles = createTable("roles", t => ({
	id: t.serial("id").primaryKey(),
	name: t.text("name").notNull().unique(),
	description: t.text("description"),
	createdAt: t.timestamp("created_at").notNull().defaultNow(),
	updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
}))

export const permissions = createTable("permissions", t => ({
	id: t.serial("id").primaryKey(),
	name: t.text("name").notNull().unique(),
	description: t.text("description"),
	createdAt: t.timestamp("created_at").notNull().defaultNow(),
	updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
}))

export const userRoles = createTable(
	"user_roles",
	t => ({
		userId: t
			.text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		roleId: t
			.integer("role_id")
			.notNull()
			.references(() => roles.id, { onDelete: "cascade" }),
	}),
	t => [primaryKey({ columns: [t.userId, t.roleId] }), index("user_roles_user_id_idx").on(t.userId)]
)

export const rolePermissions = createTable(
	"role_permissions",
	t => ({
		roleId: t
			.integer("role_id")
			.notNull()
			.references(() => roles.id, { onDelete: "cascade" }),
		permissionId: t
			.integer("permission_id")
			.notNull()
			.references(() => permissions.id, { onDelete: "cascade" }),
	}),
	t => [primaryKey({ columns: [t.roleId, t.permissionId] })]
)

// ============================================================================
// AUDIT LOG
// ============================================================================

/**
 * Append-only record of user and System actions (FND-3, TOR §VIII.1).
 *
 * Rows are written **in the same transaction** as the mutation they describe,
 * so a failed insert rolls the mutation back and the log can never disagree
 * with the data. Only `AuditService.record` inserts here (DOMAIN-MODEL §6).
 *
 * Tamper resistance:
 * - A database trigger rejects UPDATE, DELETE and TRUNCATE for every role,
 *   administrators included (migration `audit_log_append_only`).
 * - Each row stores `entry_hash = sha256(prev_hash + this row)`, chaining it to
 *   the row before. `pnpm audit:verify` recomputes the chain and reports the
 *   first row changed outside the application. Rows written before FND-3 have
 *   no hash and are reported as before the chain started.
 *
 * `actorId` stays `set null`, but users are never hard-deleted (DOMAIN-MODEL
 * §4): with the trigger in place, deleting a user who has audit entries fails,
 * which is the intended protection.
 */
export const auditLog = createTable(
	"audit_log",
	t => ({
		id: t.serial("id").primaryKey(),
		/** Broad area the event belongs to, e.g. "rbac", or the job name for System actions. */
		domain: t.text("domain").notNull(),
		/** What happened, e.g. "role.assign", "role.remove", "role.create". */
		action: t.text("action").notNull(),
		/** Whether the attempt succeeded or was refused. A denial is evidence. */
		outcome: t.text("outcome").notNull().default("success").$type<"success" | "denied">(),
		/** Who acted. Null only for System actions. */
		actorId: t.text("actor_id").references(() => users.id, { onDelete: "set null" }),
		/** The actor's role names at that moment, e.g. "Cashier, Processing Officer". Null for System. */
		actorRole: t.text("actor_role"),
		/** Kind of thing acted on, e.g. "user", "role". */
		targetType: t.text("target_type"),
		/** Identifier of the thing acted on, as text so any key type fits. */
		targetId: t.text("target_id"),
		/** State before and after, plus any denial reason. Shape is per-action. */
		oldValue: t.jsonb("old_value").$type<unknown>(),
		newValue: t.jsonb("new_value").$type<unknown>(),
		reason: t.text("reason"),
		/** Client address, resolved with the same trusted-proxy rule as the rate limiter. Null for System. */
		ipAddress: t.text("ip_address"),
		/** Client User-Agent header, capped in length. Null for System. */
		userAgent: t.text("user_agent"),
		/** `entry_hash` of the row before this one; null for the first chained row. */
		prevHash: t.text("prev_hash"),
		/** sha256 (hex) of `prev_hash` plus this row's fields. Null only for rows from before FND-3. */
		entryHash: t.text("entry_hash"),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
	}),
	t => [
		// The read endpoint is strictly reverse-chronological.
		index("audit_log_created_at_idx").on(t.createdAt),
		index("audit_log_actor_id_idx").on(t.actorId),
		// ADM-3 filters. Each ends in id so "newest first" reads the index in order.
		index("audit_log_domain_action_idx").on(t.domain, t.action, t.id),
		index("audit_log_target_idx").on(t.targetType, t.targetId, t.id),
		// Denials are few and often searched for; successes are not indexed.
		index("audit_log_denied_idx")
			.on(t.id)
			.where(sql`${t.outcome} = 'denied'`),
	]
)

// ============================================================================
// LOCATIONS
// ============================================================================

export const locations = createTable("locations", t => ({
	id: t.serial("id").primaryKey(),
	code: t.text("code").notNull().unique(),
	name: t.text("name").notNull(),
	address: t.text("address").notNull(),
	region: t.text("region").notNull(),
	isActive: t.boolean("is_active").notNull().default(true),
	/**
	 * Vaccination card print offsets in millimetres (CRT-3): positive X moves
	 * the print right, positive Y moves it down. Calibrated per station against
	 * a physical card on its passbook printer.
	 */
	cardOffsetXMm: t.real("card_offset_x_mm").notNull().default(0),
	cardOffsetYMm: t.real("card_offset_y_mm").notNull().default(0),
	/** MIG-1: the id in the legacy system; set only by the legacy import. */
	legacyId: t.text("legacy_id").unique(),
	createdAt: t.timestamp("created_at").notNull().defaultNow(),
	updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
}))

// ============================================================================
// SERVICES
// ============================================================================

export const serviceCategories = createTable("service_categories", t => ({
	id: t.serial("id").primaryKey(),
	code: t.text("code").notNull().unique(),
	name: t.text("name").notNull(),
}))

export const services = createTable(
	"services",
	t => ({
		id: t.serial("id").primaryKey(),
		serviceCategoryId: t
			.integer("service_category_id")
			.notNull()
			.references(() => serviceCategories.id, { onDelete: "restrict" }),
		/** Stable identifier, unique across all services, stored uppercase (same rule as location codes). */
		code: t.text("code").notNull().unique(),
		name: t.text("name").notNull(),
		/** Integer centavos. Fee changes apply to new Bookings only. */
		feeCentavos: t.integer("fee_centavos").notNull(),
		/** Whether a Booking for this service needs head approval. */
		requiresApproval: t.boolean("requires_approval").notNull().default(false),
		/** Document issued when a booking item is cleared (CRT-1); null when the service issues none. */
		documentType: t.text("document_type"),
		/**
		 * Issue the document as soon as a Booking Item is cleared (CRT-1). On by
		 * default; when off, staff issue it as a separate step.
		 */
		autoIssue: t.boolean("auto_issue").notNull().default(true),
		isActive: t.boolean("is_active").notNull().default(true),
		/** MIG-1: the id in the legacy system; set only by the legacy import. */
		legacyId: t.text("legacy_id").unique(),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
	}),
	t => [
		uniqueIndex("services_category_name_idx").on(t.serviceCategoryId, t.name),
		index("services_category_active_idx").on(t.serviceCategoryId, t.isActive),
	]
)

// ============================================================================
// USER SCOPES
// ============================================================================

/**
 * The Service Categories and Locations a staff user may act on
 * (DOMAIN-MODEL.md section 4). A null column means "all"; no rows means no
 * scoped access. PRC-1 reads the Location from here; ADM-2 adds the admin
 * screen and `ScopeService` on top of this table.
 */
export const userScopes = createTable(
	"user_scopes",
	t => ({
		id: t.serial("id").primaryKey(),
		userId: t
			.text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		serviceCategoryId: t
			.integer("service_category_id")
			.references(() => serviceCategories.id, { onDelete: "restrict" }),
		locationId: t.integer("location_id").references(() => locations.id, { onDelete: "restrict" }),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
	}),
	t => [index("user_scopes_user_idx").on(t.userId)]
)

// ============================================================================
// SCHEDULES
// ============================================================================

/**
 * Capacity for one Service at one Location on one date and time window (SCH-1).
 *
 * `starts_at` and `ends_at` are UTC; the Asia/Manila date and time the admin
 * typed are converted at the edge. `booked_count` is created here but changed
 * only by `BookingService`, with a row lock (DOMAIN-MODEL.md section 6).
 */
export const scheduleSlots = createTable(
	"schedule_slots",
	t => ({
		id: t.serial("id").primaryKey(),
		serviceId: t
			.integer("service_id")
			.notNull()
			.references(() => services.id, { onDelete: "restrict" }),
		locationId: t
			.integer("location_id")
			.notNull()
			.references(() => locations.id, { onDelete: "restrict" }),
		startsAt: t.timestamp("starts_at").notNull(),
		endsAt: t.timestamp("ends_at").notNull(),
		capacity: t.integer("capacity").notNull(),
		bookedCount: t.integer("booked_count").notNull().default(0),
		/** A disabled slot takes no new bookings; existing bookings stay. */
		isDisabled: t.boolean("is_disabled").notNull().default(false),
		/** SCH-2: reason recorded when a date is blocked. */
		disabledReason: t.text("disabled_reason"),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
	}),
	t => [
		// One slot per service, location and start time: generating the same
		// range twice skips what already exists.
		uniqueIndex("schedule_slots_service_location_start_idx").on(
			t.serviceId,
			t.locationId,
			t.startsAt
		),
		index("schedule_slots_location_start_idx").on(t.locationId, t.startsAt),
	]
)

// ============================================================================
// BOOKINGS
// ============================================================================

/**
 * A client's reservation (BKG-1). Status follows state machine 5.1 in
 * DOMAIN-MODEL.md and is changed only by `BookingService`. Money is integer
 * centavos; timestamps are UTC.
 */
export const bookings = createTable(
	"bookings",
	t => ({
		id: t.serial("id").primaryKey(),
		/** Shown to the client and encoded in the QR code: QSPS-YYMMDD-XXXXXX. */
		referenceNumber: t.text("reference_number").notNull().unique(),
		clientId: t
			.text("client_id")
			.notNull()
			.references(() => users.id, { onDelete: "restrict" }),
		status: t
			.text("status")
			.notNull()
			.$type<
				| "pending_approval"
				| "pending_payment"
				| "paid"
				| "completed"
				| "cancelled"
				| "rejected"
				| "forfeited"
				| "refund_requested"
				| "refunded"
			>(),
		kind: t
			.text("kind")
			.notNull()
			.default("regular")
			.$type<"regular" | "expedite" | "vip" | "walk-in">(),
		totalCentavos: t.integer("total_centavos").notNull(),
		/** When an unpaid booking stops holding its slot; null once paid or once onsite payment is chosen. */
		holdExpiresAt: t.timestamp("hold_expires_at"),
		/**
		 * BKG-2: the client will pay at the BOQ cashier. The hold no longer
		 * applies; the arrival cutoff (`booking.arrival_cutoff_minutes`) does.
		 */
		payOnsite: t.boolean("pay_onsite").notNull().default(false),
		/** BKG-2: why a cancelled booking was cancelled; null for any other status. */
		/** BKG-8: `staff_override` when staff with `bookings.all:override` cancel a paid Booking. */
		cancelReason: t
			.text("cancel_reason")
			.$type<"hold_expired" | "no_show" | "client_cancelled" | "staff_override">(),
		/** BKG-2: when the booking was cancelled; null for any other status. */
		cancelledAt: t.timestamp("cancelled_at"),
		/** MIG-3: `legacy` for history imported from the legacy system; read-only unless a future paid booking. */
		source: t.text("source").notNull().default("qsps").$type<"qsps" | "legacy">(),
		/** MIG-3: the booking's id in the legacy system; set only by the legacy import. */
		legacyId: t.text("legacy_id").unique(),
		/**
		 * BKG-7: why staff created a VIP Booking (who the designated person is
		 * and on whose authority). Required for `kind = vip`, null otherwise.
		 */
		vipJustification: t.text("vip_justification"),
		/** Who created it: the client, or staff for VIP and walk-in bookings. */
		createdBy: t
			.text("created_by")
			.notNull()
			.references(() => users.id, { onDelete: "restrict" }),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
	}),
	t => [
		index("bookings_client_status_idx").on(t.clientId, t.status),
		index("bookings_status_hold_idx").on(t.status, t.holdExpiresAt),
		// BKG-7: a VIP Booking always states why it was made; legacy imports are left as they are.
		check("bookings_vip_justification_chk").on(
			sql`${t.kind} <> 'vip' or ${t.source} = 'legacy' or ${t.vipJustification} is not null`
		),
	]
)

/** One Service in a Booking, with its own Schedule Slot, fee and processing status (5.2). */
export const bookingItems = createTable(
	"booking_items",
	t => ({
		id: t.serial("id").primaryKey(),
		bookingId: t
			.integer("booking_id")
			.notNull()
			.references(() => bookings.id, { onDelete: "restrict" }),
		serviceId: t
			.integer("service_id")
			.notNull()
			.references(() => services.id, { onDelete: "restrict" }),
		scheduleSlotId: t
			.integer("schedule_slot_id")
			.notNull()
			.references(() => scheduleSlots.id, { onDelete: "restrict" }),
		rescheduleCount: t.integer("reschedule_count").notNull().default(0),
		locationId: t
			.integer("location_id")
			.notNull()
			.references(() => locations.id, { onDelete: "restrict" }),
		/** The service fee when booked; later fee changes do not alter it. */
		feeCentavos: t.integer("fee_centavos").notNull(),
		status: t
			.text("status")
			.notNull()
			.default("booked")
			.$type<
				| "booked"
				| "checked_in"
				| "in_assessment"
				| "returned"
				| "cleared"
				| "pending_head_approval"
				| "issued"
				| "rejected"
				| "no_show"
			>(),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
	}),
	t => [
		index("booking_items_booking_idx").on(t.bookingId),
		index("booking_items_slot_idx").on(t.scheduleSlotId),
		index("booking_items_status_idx").on(t.status),
		check("booking_items_fee_nonnegative_chk").on(sql`${t.feeCentavos} >= 0`),
		check("booking_items_reschedule_count_nonnegative_chk").on(sql`${t.rescheduleCount} >= 0`),
	]
)

/**
 * BKG-6: what a client asked for in an Expedite Booking, one row per
 * `kind = expedite` Booking. While the Booking is `pending_approval` it has
 * no Booking Item and takes no place in any slot; the requested Service,
 * Location and date live here. Approving adds the item in the slot staff
 * assign (even a full one) and moves the Booking to `pending_payment`;
 * rejecting moves it to `rejected`. Both go through `BookingService`, which
 * also sets the decision columns. The questionnaire answers wait here until
 * approval, when they become the item's Form Submission.
 */
export const expediteRequests = createTable(
	"expedite_requests",
	t => ({
		bookingId: t
			.integer("booking_id")
			.primaryKey()
			.references(() => bookings.id, { onDelete: "restrict" }),
		serviceId: t
			.integer("service_id")
			.notNull()
			.references(() => services.id, { onDelete: "restrict" }),
		locationId: t
			.integer("location_id")
			.notNull()
			.references(() => locations.id, { onDelete: "restrict" }),
		/** The Manila date the client asked for (a date with no open slot). */
		requestedDate: t.date("requested_date").notNull(),
		/** Why the client needs it, e.g. the flight. */
		reason: t.text("reason").notNull(),
		/** Optional travel document in FileStorage (FRM-2 uploads), private to staff with the approve permission. */
		travelDocumentKey: t.text("travel_document_key"),
		travelDocumentName: t.text("travel_document_name"),
		/** FRM-2: the questionnaire answers, checked at request time; copied to `form_submissions` on approval. */
		formTemplateId: t.integer("form_template_id").references(() => formTemplates.id, {
			onDelete: "restrict",
		}),
		formAnswers: t.jsonb("form_answers").$type<Record<string, unknown>>(),
		/** Set when staff approve or reject. */
		decidedBy: t.text("decided_by").references(() => users.id, { onDelete: "restrict" }),
		decidedAt: t.timestamp("decided_at"),
		/** Required when rejecting; shown to the client. */
		rejectionReason: t.text("rejection_reason"),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
	}),
	t => [
		index("expedite_requests_location_idx").on(t.locationId),
		index("expedite_requests_service_idx").on(t.serviceId),
	]
)

// ============================================================================
// PROCESSING (PRC-1)
// ============================================================================

/**
 * One staff verification of one Booking Item (PRC-1): cleared, returned for
 * correction, or rejected. Insert-only history; the item's current status
 * lives on `booking_items` and only `BookingService` changes it. Staff
 * corrections go here because Form Submissions are immutable after payment.
 */
export const assessments = createTable(
	"assessments",
	t => ({
		id: t.serial("id").primaryKey(),
		bookingItemId: t
			.integer("booking_item_id")
			.notNull()
			.references(() => bookingItems.id, { onDelete: "restrict" }),
		staffId: t
			.text("staff_id")
			.notNull()
			.references(() => users.id, { onDelete: "restrict" }),
		outcome: t.text("outcome").notNull().$type<"cleared" | "returned" | "rejected">(),
		/**
		 * Who decided (PRC-3): `assessment` by the Processing Officer, `approval`
		 * by the head approving (`cleared`) or sending back (`returned`) a
		 * `pending_head_approval` item, `override` by the head clearing a
		 * rejected item. `notes` holds the override reason.
		 */
		kind: t
			.text("kind")
			.notNull()
			.default("assessment")
			.$type<"assessment" | "approval" | "override">(),
		notes: t.text("notes"),
		/** Field name to corrected value, as recorded by staff. */
		corrections: t.jsonb("corrections").$type<Record<string, string>>().notNull().default({}),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
	}),
	t => [index("assessments_booking_item_idx").on(t.bookingItemId, t.createdAt)]
)

// ============================================================================
// CERTIFICATES (CRT-1)
// ============================================================================

/**
 * An official document issued for a cleared Booking Item (CRT-1, Flow D):
 * certificate, permit or vaccination record. Never deleted. Created only by
 * `DocumentService.issue`, inside the transaction that marks the item
 * `issued`. The PDF is rendered on demand from `payload`, never stored.
 *
 * Columns from DOMAIN-MODEL.md section 4. `superseded_by`, `revoked_reason`,
 * `print_count` and `legacy_id` are added by the tickets that use them
 * (CRT-8, CRT-3, MIG-4).
 */
export const documents = createTable(
	"documents",
	t => ({
		id: t.serial("id").primaryKey(),
		/** Null only for documents imported from the legacy system (MIG-4). */
		bookingItemId: t
			.integer("booking_item_id")
			.references(() => bookingItems.id, { onDelete: "restrict" }),
		/** A key in the document-type registry, e.g. "icv-record". */
		documentType: t.text("document_type").notNull(),
		/** e.g. ICV-MNL-2026-000001. Unique per document type. */
		documentNumber: t.text("document_number").notNull(),
		/** 128 random bits, base64url. Encoded in the QR code; the public lookup key (CRT-2). */
		verificationToken: t.text("verification_token").notNull().unique(),
		issuingLocationId: t
			.integer("issuing_location_id")
			.notNull()
			.references(() => locations.id, { onDelete: "restrict" }),
		/** The officer who issued it (for auto-issue, the officer who cleared the item). */
		issuedBy: t.text("issued_by").references(() => users.id, { onDelete: "restrict" }),
		issuedAt: t.timestamp("issued_at").notNull().defaultNow(),
		/** Last valid day; null means it does not expire. */
		validUntil: t.date("valid_until"),
		status: t.text("status").notNull().default("valid").$type<"valid" | "revoked" | "superseded">(),
		source: t.text("source").notNull().default("qsps").$type<"qsps" | "legacy">(),
		/** Everything printed on the document, copied at issue time (shape set by the type registry). */
		payload: t.jsonb("payload").notNull().$type<Record<string, unknown>>(),
		/** How many times staff printed it (CRT-3); above 1 means it was reprinted. */
		printCount: t.integer("print_count").notNull().default(0),
		/** CRT-8: the document that replaced this one when it was reissued. No foreign key: a self-reference written only by DocumentService. */
		supersededBy: t.integer("superseded_by"),
		/** CRT-8: why it was revoked or reissued. */
		statusReason: t.text("status_reason"),
		/** CRT-8: who revoked or reissued it. */
		statusChangedBy: t
			.text("status_changed_by")
			.references(() => users.id, { onDelete: "restrict" }),
		/** MIG-4: the document's id in the legacy system; null for documents QSPS issued. */
		legacyId: t.text("legacy_id"),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
	}),
	t => [
		uniqueIndex("documents_type_number_uq").on(t.documentType, t.documentNumber),
		// MIG-4: a legacy QR code resolves to one document. Nulls (QSPS documents) never clash.
		uniqueIndex("documents_legacy_id_uq").on(t.legacyId),
		// At most one valid document per Booking Item: issuing twice can never
		// create a second one. A reissue (CRT-8) supersedes the old row first.
		uniqueIndex("documents_booking_item_valid_uq")
			.on(t.bookingItemId)
			.where(sql`${t.status} = 'valid'`),
		// Every Document of a Booking Item, any status: the transaction monitor's
		// last action (RON-301) looks them up per Booking.
		index("documents_booking_item_idx").on(t.bookingItemId),
		index("documents_issuing_location_idx").on(t.issuingLocationId),
	]
)

/**
 * The next Document Number for each document type at each Location (CRT-1).
 * Read and incremented with a row lock inside the issuing transaction, so a
 * number is never used twice. The counter never resets; the year in the
 * number is only the issue year.
 */
export const documentSequences = createTable(
	"document_sequences",
	t => ({
		id: t.serial("id").primaryKey(),
		documentType: t.text("document_type").notNull(),
		locationId: t
			.integer("location_id")
			.notNull()
			.references(() => locations.id, { onDelete: "restrict" }),
		nextNumber: t.integer("next_number").notNull().default(1),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
	}),
	t => [uniqueIndex("document_sequences_type_location_uq").on(t.documentType, t.locationId)]
)

// ============================================================================
// PAYMENTS (PAY-1)
// ============================================================================

/**
 * The ways a client can pay, and which gateway serves each (PAY-5). Switching
 * a channel to another provider is a row update, with no deployment (PRD
 * decision B2). Seeded with TOR §VIII.2's list, all disabled until an
 * administrator assigns a provider. The convenience fee is a fixed amount
 * plus a percentage of the Service fees (either may be zero); a change
 * applies to new Payments only, because each Payment stores its own fee.
 */
export const paymentChannels = createTable("payment_channels", t => ({
	/** Lowercase code, e.g. "gcash". Stored on every Payment as channel_code. */
	code: t.text("code").primaryKey(),
	name: t.text("name").notNull(),
	/** The PaymentProvider that serves this channel; null until one is assigned. */
	providerCode: t.text("provider_code"),
	convenienceFeeCentavos: t.integer("convenience_fee_centavos").notNull().default(0),
	/** Percentage part of the fee in basis points: 250 = 2.5% of the Service fees. */
	convenienceFeeBps: t.integer("convenience_fee_bps").notNull().default(0),
	isEnabled: t.boolean("is_enabled").notNull().default(false),
	createdAt: t.timestamp("created_at").notNull().defaultNow(),
	updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
}))

/**
 * A browser registered as a self-service payment kiosk (PAY-9, TOR VIII.1).
 * The kiosk holds a random device token; only its SHA-256 hash is stored, so
 * a copy of this table cannot be used to impersonate a kiosk. A revoked
 * kiosk is refused at once. Written only by `KioskService`.
 */
export const kioskDevices = createTable(
	"kiosk_devices",
	t => ({
		id: t.serial("id").primaryKey(),
		/** What staff call it, e.g. "Manila lobby kiosk 1". */
		name: t.text("name").notNull(),
		/** Where it stands. Shown on the kiosk; recorded on every kiosk payment's audit entry. */
		locationId: t
			.integer("location_id")
			.notNull()
			.references(() => locations.id, { onDelete: "restrict" }),
		/** SHA-256 (hex) of the device token. The token itself is shown once, at registration. */
		tokenHash: t.text("token_hash").notNull().unique(),
		registeredBy: t
			.text("registered_by")
			.notNull()
			.references(() => users.id, { onDelete: "restrict" }),
		/** Set when the kiosk was revoked; it is refused from then on. */
		revokedAt: t.timestamp("revoked_at"),
		revokedBy: t.text("revoked_by").references(() => users.id, { onDelete: "restrict" }),
		/** The last time the kiosk was used (opened or looked up a booking). */
		lastSeenAt: t.timestamp("last_seen_at"),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
	}),
	t => [index("kiosk_devices_location_idx").on(t.locationId)]
)

/**
 * One attempt to pay a Booking (PAY-1). Status follows state machine 5.3 in
 * DOMAIN-MODEL.md and only `PaymentService` writes this table. Money is
 * integer centavos: `amount_centavos` is the full amount charged (the Booking
 * total plus `convenience_fee_centavos`).
 */
export const payments = createTable(
	"payments",
	t => ({
		id: t.serial("id").primaryKey(),
		bookingId: t
			.integer("booking_id")
			.notNull()
			.references(() => bookings.id, { onDelete: "restrict" }),
		/** What the client picked at checkout. Equals the provider code until PAY-5 adds channels. */
		channelCode: t.text("channel_code").notNull(),
		/** The `PaymentProvider` that handles this payment, e.g. "fake", "linkbiz", "onsite". */
		providerCode: t.text("provider_code").notNull(),
		/** The provider's id for this payment; set once checkout is created. */
		providerReference: t.text("provider_reference"),
		amountCentavos: t.integer("amount_centavos").notNull(),
		convenienceFeeCentavos: t.integer("convenience_fee_centavos").notNull().default(0),
		status: t
			.text("status")
			.notNull()
			.default("initiated")
			.$type<"initiated" | "pending" | "succeeded" | "failed" | "expired" | "refunded">(),
		/** Set when money arrived for a Booking that can no longer be paid (late payment, D7). */
		needsReview: t.boolean("needs_review").notNull().default(false),
		/**
		 * RON-290: taken through a simulator (the fake or a `demo-*` gateway, or
		 * dummy data). Shown as Demo everywhere and excludable from reports.
		 */
		isSimulated: t.boolean("is_simulated").notNull().default(false),
		/** MIG-3: the payment's id in the legacy system; set only by the legacy import. */
		legacyId: t.text("legacy_id").unique(),
		/** The cashier who took an onsite payment; null for online payments. */
		collectedBy: t.text("collected_by").references(() => users.id, { onDelete: "restrict" }),
		/** PAY-4: how an onsite payment was tendered at the cashier; null for online payments. */
		tenderType: t.text("tender_type").$type<"cash" | "card" | "check">(),
		/**
		 * PAY-6: how staff resolved a `needs_review` Payment. Null while it is
		 * still in the exceptions list. Set once, by `PaymentService.resolveReview`.
		 */
		reviewResolution: t.text("review_resolution").$type<"rebooked" | "refund_requested">(),
		/** PAY-6: what staff wrote when resolving it. */
		reviewNote: t.text("review_note"),
		/** PAY-6: the new Booking made for the client, when resolved by rebooking. */
		rebookedBookingId: t
			.integer("rebooked_booking_id")
			.references(() => bookings.id, { onDelete: "restrict" }),
		reviewedBy: t.text("reviewed_by").references(() => users.id, { onDelete: "restrict" }),
		reviewedAt: t.timestamp("reviewed_at"),
		/**
		 * PAY-10: the collecting officer's closed day this onsite Payment was
		 * reported in. Set once, when the day is closed; a Payment that has one
		 * is locked into that report and cannot be closed again.
		 */
		collectionReportId: t
			.integer("collection_report_id")
			.references(() => collectionReports.id, { onDelete: "restrict" }),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
	}),
	t => [
		index("payments_booking_idx").on(t.bookingId),
		// PAY-10: closing a day reads one officer's onsite collections.
		index("payments_collected_by_idx").on(t.collectedBy, t.collectionReportId),
		// PAY-6: the re-query job reads pending payments oldest-checked first.
		index("payments_status_updated_idx").on(t.status, t.updatedAt),
		// A provider reference identifies one payment. Nulls (not yet sent to
		// checkout) do not collide in Postgres.
		uniqueIndex("payments_provider_reference_uq").on(t.providerCode, t.providerReference),
		// No unique index on "one succeeded per booking": if a client pays twice,
		// the second success is real money and must still be recorded. It is
		// kept with needs_review = true instead (PaymentService.confirm).
	]
)

/**
 * A collecting officer's closed day (PAY-10, TOR VIII.1-3, PRD A5): their
 * onsite Payments at one Location on one Manila date, with the totals by
 * tender frozen at closing. `closed → verified` (DOMAIN-MODEL.md: a day not
 * closed yet is "open" and has no row). Written only by
 * `CollectionReportService`.
 */
export const collectionReports = createTable(
	"collection_reports",
	t => ({
		id: t.serial("id").primaryKey(),
		collectorId: t
			.text("collector_id")
			.notNull()
			.references(() => users.id, { onDelete: "restrict" }),
		locationId: t
			.integer("location_id")
			.notNull()
			.references(() => locations.id, { onDelete: "restrict" }),
		/** The Manila calendar date of the collections (YYYY-MM-DD). */
		businessDate: t.date("business_date").notNull(),
		status: t.text("status").$type<"closed" | "verified">().notNull().default("closed"),
		receiptCount: t.integer("receipt_count").notNull(),
		cashCentavos: t.integer("cash_centavos").notNull(),
		cardCentavos: t.integer("card_centavos").notNull(),
		checkCentavos: t.integer("check_centavos").notNull(),
		totalCentavos: t.integer("total_centavos").notNull(),
		closedAt: t.timestamp("closed_at").notNull(),
		verifiedBy: t.text("verified_by").references(() => users.id, { onDelete: "restrict" }),
		verifiedAt: t.timestamp("verified_at"),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
	}),
	t => [
		// One closed day per officer, Location and date.
		uniqueIndex("collection_reports_collector_location_date_uq").on(
			t.collectorId,
			t.locationId,
			t.businessDate
		),
		index("collection_reports_location_date_idx").on(t.locationId, t.businessDate),
	]
)

/**
 * A bank deposit recorded against a closed day (PAY-10), with the photo of
 * the deposit slip kept in private `FileStorage`. Insert-only.
 */
export const deposits = createTable(
	"deposits",
	t => ({
		id: t.serial("id").primaryKey(),
		collectionReportId: t
			.integer("collection_report_id")
			.notNull()
			.references(() => collectionReports.id, { onDelete: "restrict" }),
		bank: t.text("bank").notNull(),
		/** The date on the deposit slip (YYYY-MM-DD). */
		depositedOn: t.date("deposited_on").notNull(),
		/** The bank's reference or validation number on the slip. */
		reference: t.text("reference").notNull(),
		amountCentavos: t.integer("amount_centavos").notNull(),
		/** `deposit-slips/<userId>/<uuid>.<ext>` in `FileStorage`. */
		slipKey: t.text("slip_key").notNull(),
		recordedBy: t
			.text("recorded_by")
			.notNull()
			.references(() => users.id, { onDelete: "restrict" }),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
	}),
	t => [index("deposits_collection_report_idx").on(t.collectionReportId)]
)

/**
 * Raw log of every provider notification (PAY-1). Stored before anything is
 * checked, including forged and duplicate ones. Insert-only: the one later
 * write is `processed_at`, set when the event changed a Payment.
 */
export const paymentEvents = createTable(
	"payment_events",
	t => ({
		id: t.serial("id").primaryKey(),
		/** Null when the notification names no payment we know. */
		paymentId: t.integer("payment_id").references(() => payments.id, { onDelete: "restrict" }),
		providerCode: t.text("provider_code").notNull(),
		providerEventId: t.text("provider_event_id").notNull(),
		payload: t.jsonb("payload").notNull().$type<unknown>(),
		signatureValid: t.boolean("signature_valid").notNull(),
		processedAt: t.timestamp("processed_at"),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
	}),
	t => [
		// A redelivered notification hits this and is not processed twice.
		uniqueIndex("payment_events_provider_event_uq").on(t.providerCode, t.providerEventId),
		index("payment_events_payment_idx").on(t.paymentId),
	]
)

/**
 * A request to return or forfeit a Booking's money (DOMAIN-MODEL.md
 * `refund_requests`). Created by PAY-6 when staff resolve a payment exception
 * by opening a refund, and by PAY-7 when staff file one against a paid
 * Booking. PAY-7 decides and settles it; the money itself moves outside QSPS.
 */
export const refundRequests = createTable(
	"refund_requests",
	t => ({
		id: t.serial("id").primaryKey(),
		bookingId: t
			.integer("booking_id")
			.notNull()
			.references(() => bookings.id, { onDelete: "restrict" }),
		/** The Payment the money came from, when the request is about one Payment (PAY-6). */
		paymentId: t.integer("payment_id").references(() => payments.id, { onDelete: "restrict" }),
		kind: t.text("kind").notNull().$type<"refund" | "forfeiture">(),
		status: t
			.text("status")
			.notNull()
			.default("requested")
			.$type<"requested" | "approved" | "settled" | "rejected">(),
		reason: t.text("reason").notNull(),
		/**
		 * RON-300: staff chose to refund the convenience fee too. Off by default
		 * (booking terms: convenience fees are not refunded); never set on a
		 * request the client filed.
		 */
		includeConvenienceFee: t.boolean("include_convenience_fee").notNull().default(false),
		requestedBy: t
			.text("requested_by")
			.notNull()
			.references(() => users.id, { onDelete: "restrict" }),
		decidedBy: t.text("decided_by").references(() => users.id, { onDelete: "restrict" }),
		/** PAY-7: when it was approved or rejected. */
		decidedAt: t.timestamp("decided_at"),
		/** PAY-7: the approver's note; required when rejecting. */
		decisionNote: t.text("decision_note"),
		/** PAY-7: the reference of the refund made outside QSPS (e.g. bank or check number). */
		settlementReference: t.text("settlement_reference"),
		settledBy: t.text("settled_by").references(() => users.id, { onDelete: "restrict" }),
		settledAt: t.timestamp("settled_at"),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
	}),
	t => [
		index("refund_requests_booking_idx").on(t.bookingId),
		// One open request per Payment: resolving the same exception twice cannot
		// ask for the same money back twice.
		uniqueIndex("refund_requests_payment_open_uq")
			.on(t.paymentId)
			.where(sql`${t.status} in ('requested', 'approved')`),
	]
)

/** One printed line of an e-Receipt, as it was at payment time (PAY-2a). */
export interface ReceiptServiceLine {
	serviceName: string
	feeCentavos: number
}
/**
 * The e-Receipt for one succeeded Payment (PAY-2). Created once, in the same
 * transaction that marks the Payment `succeeded`; never updated. The PDF is
 * rendered on demand from this row and its Payment, never stored as a file.
 */
export const receipts = createTable(
	"receipts",
	t => ({
		id: t.serial("id").primaryKey(),
		paymentId: t
			.integer("payment_id")
			.notNull()
			.unique()
			.references(() => payments.id, { onDelete: "restrict" }),
		/** Shown on the receipt: QSPS-R-YYMMDD-NNNNNN (Manila date, payment id). */
		receiptNumber: t.text("receipt_number").notNull().unique(),
		/** 128 random bits, base64url. Encoded in the QR code; the public lookup key. */
		verificationToken: t.text("verification_token").notNull().unique(),
		/** PAY-2a: the client's name at payment time. */
		clientName: t.text("client_name").notNull(),
		/** PAY-2a: the channel's name at payment time; its code when the channel had no row. */
		channelName: t.text("channel_name").notNull(),
		/** PAY-2a: each Service's name and fee at payment time, in booking item order. */
		serviceLines: t.jsonb("service_lines").$type<ReceiptServiceLine[]>().notNull(),
		issuedAt: t.timestamp("issued_at").notNull().defaultNow(),
	}),
	t => [index("receipts_issued_at_payment_idx").on(t.issuedAt, t.paymentId)]
)

// ============================================================================
// POLICIES
// ============================================================================

/**
 * Admin-editable rule values (ADM-6). One row per Policy BOQ has changed; a
 * key with no row reads its documented default from the policy registry in
 * `@repo/contracts`. Written only by `PolicyService.set`, which records the
 * old and new value in the audit trail in the same transaction.
 */
export const policies = createTable("policies", t => ({
	id: t.serial("id").primaryKey(),
	key: t.text("key").notNull().unique(),
	value: t.jsonb("value").$type<unknown>().notNull(),
	/** Who last changed it. Null only for a row written by the System. */
	updatedBy: t.text("updated_by").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at").notNull().defaultNow(),
	updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
}))

// ============================================================================
// ANNOUNCEMENTS (AUTH-4)
// ============================================================================

/**
 * The Gender and Development flash screen shown before client sign-in
 * (AUTH-4, TOR VIII.2). `media_url` is the FileStorage key of the image or
 * video; the API serves it and the bucket stays private. Never deleted, only
 * deactivated.
 */
export const announcements = createTable("announcements", t => ({
	id: t.serial("id").primaryKey(),
	title: t.text("title").notNull(),
	mediaUrl: t.text("media_url").notNull(),
	mediaType: t.text("media_type").$type<"image" | "video">().notNull(),
	startsAt: t.timestamp("starts_at").notNull(),
	/** Null: shown until deactivated. */
	endsAt: t.timestamp("ends_at"),
	isActive: t.boolean("is_active").notNull().default(false),
	createdBy: t.text("created_by").references(() => users.id, { onDelete: "set null" }),
	createdAt: t.timestamp("created_at").notNull().defaultNow(),
	updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
}))

// ============================================================================
// POLICY DOCUMENTS (ADM-9)
// ============================================================================

/**
 * A written policy clients read, and may have to accept, at booking (ADM-9,
 * assumption A1). One row per version: all versions of a policy share
 * `document_key`, and editing writes the next `version` instead of changing a
 * row, so an acceptance always points at the exact text the client saw. Only
 * `withdrawn_at` is ever updated. Written only by `PolicyDocumentService`.
 */
export const policyDocuments = createTable(
	"policy_documents",
	t => ({
		id: t.serial("id").primaryKey(),
		/** Random key shared by every version of one policy. */
		documentKey: t.text("document_key").notNull(),
		/** 1 for the first version, then 2, 3… */
		version: t.integer("version").notNull(),
		title: t.text("title").notNull(),
		/** Plain text; shown as paragraphs, never as HTML. */
		body: t.text("body").notNull(),
		appliesToAllServices: t.boolean("applies_to_all_services").notNull().default(false),
		/** The Services it applies to; empty when it applies to all. */
		serviceIds: t
			.integer("service_ids")
			.array()
			.notNull()
			.default(sql`'{}'::integer[]`),
		/** First Manila date the version applies to bookings. */
		effectiveFrom: t.date("effective_from").notNull(),
		requiresAcceptance: t.boolean("requires_acceptance").notNull().default(true),
		/** Set on every version of the key when the policy is withdrawn. */
		withdrawnAt: t.timestamp("withdrawn_at"),
		createdBy: t
			.text("created_by")
			.notNull()
			.references(() => users.id, { onDelete: "restrict" }),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
	}),
	t => [
		uniqueIndex("policy_documents_key_version_uq").on(t.documentKey, t.version),
		index("policy_documents_effective_idx").on(t.effectiveFrom),
	]
)

/**
 * A client's acceptance of one policy version for one Booking (ADM-9).
 * Insert-only; written by `BookingService.create` in the booking transaction.
 */
export const policyAcceptances = createTable(
	"policy_acceptances",
	t => ({
		id: t.serial("id").primaryKey(),
		bookingId: t
			.integer("booking_id")
			.notNull()
			.references(() => bookings.id, { onDelete: "restrict" }),
		/** The exact version accepted. */
		policyDocumentId: t
			.integer("policy_document_id")
			.notNull()
			.references(() => policyDocuments.id, { onDelete: "restrict" }),
		clientId: t
			.text("client_id")
			.notNull()
			.references(() => users.id, { onDelete: "restrict" }),
		acceptedAt: t.timestamp("accepted_at").notNull().defaultNow(),
	}),
	t => [
		uniqueIndex("policy_acceptances_booking_document_uq").on(t.bookingId, t.policyDocumentId),
		index("policy_acceptances_document_idx").on(t.policyDocumentId),
	]
)

// ============================================================================
// ARCHIVE (OPS-4)
// ============================================================================

/**
 * One archive file written by the retention job (OPS-4, TOR IX.C). The rows
 * listed here left their live table only after the file was read back and
 * its sha256 matched. Insert-only; written by `ArchiveService`.
 */
export const archiveBatches = createTable(
	"archive_batches",
	t => ({
		id: t.serial("id").primaryKey(),
		dataClass: t
			.text("data_class")
			.notNull()
			.$type<"audit_log" | "notifications" | "payment_events">(),
		/** created_at of the oldest and newest archived row. */
		rangeFrom: t.timestamp("range_from").notNull(),
		rangeTo: t.timestamp("range_to").notNull(),
		firstId: t.integer("first_id").notNull(),
		lastId: t.integer("last_id").notNull(),
		rowCount: t.integer("row_count").notNull(),
		/** FileStorage key, archive/<class>/<run>.jsonl.gz. Never overwritten. */
		storageKey: t.text("storage_key").notNull().unique(),
		/** sha256 (hex) of the stored file. */
		checksum: t.text("checksum").notNull(),
		/** audit_log only: entry_hash of the last archived entry, the live chain's anchor. */
		chainTailHash: t.text("chain_tail_hash"),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
	}),
	t => [index("archive_batches_class_range_idx").on(t.dataClass, t.rangeFrom, t.rangeTo)]
)
// ============================================================================
// LEGACY IMPORT (MIG-1)
// ============================================================================

/**
 * One uploaded staging file (MIG-1, Flow F). Dry-run stores and validates every
 * row; commit writes the valid rows through the owning services in chunks.
 */
export const importBatches = createTable(
	"import_batches",
	t => ({
		id: t.serial("id").primaryKey(),
		entity: t
			.text("entity")
			.notNull()
			.$type<
				"locations" | "services" | "users" | "code_mappings" | "bookings" | "payments" | "documents"
			>(),
		mode: t.text("mode").notNull().default("dry-run").$type<"dry-run" | "commit">(),
		status: t
			.text("status")
			.notNull()
			.default("validated")
			.$type<"validated" | "committing" | "committed" | "failed">(),
		fileName: t.text("file_name").notNull(),
		fileFormat: t.text("file_format").notNull().$type<"csv" | "jsonl">(),
		/** sha256 (hex) of the uploaded file. */
		sourceChecksum: t.text("source_checksum").notNull(),
		sourceCount: t.integer("source_count").notNull().default(0),
		validCount: t.integer("valid_count").notNull().default(0),
		invalidCount: t.integer("invalid_count").notNull().default(0),
		duplicateCount: t.integer("duplicate_count").notNull().default(0),
		/** MIG-2: rows held for a manual decision (shared or already registered email or mobile). */
		reviewCount: t.integer("review_count").notNull().default(0),
		importedCount: t.integer("imported_count").notNull().default(0),
		skippedCount: t.integer("skipped_count").notNull().default(0),
		/** sha256 (hex) over the raw rows that were imported or skipped, in row order. */
		importedChecksum: t.text("imported_checksum"),
		error: t.text("error"),
		createdBy: t.text("created_by"),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
		committedAt: t.timestamp("committed_at"),
	}),
	t => [index("import_batches_created_idx").on(t.createdAt)]
)

/** One record of a staging file, as read, with its validation and import result. */
export const importRows = createTable(
	"import_rows",
	t => ({
		id: t.serial("id").primaryKey(),
		batchId: t
			.integer("batch_id")
			.notNull()
			.references(() => importBatches.id, { onDelete: "restrict" }),
		/** 1-based position in the file. */
		rowNumber: t.integer("row_number").notNull(),
		legacyId: t.text("legacy_id"),
		raw: t.jsonb("raw").notNull().$type<Record<string, unknown>>(),
		status: t
			.text("status")
			.notNull()
			.$type<"valid" | "invalid" | "duplicate" | "review" | "imported" | "skipped">(),
		error: t.text("error"),
		/** Id of the live record written or matched (as text). */
		targetId: t.text("target_id"),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
	}),
	t => [
		uniqueIndex("import_rows_batch_row_idx").on(t.batchId, t.rowNumber),
		index("import_rows_batch_status_idx").on(t.batchId, t.status),
	]
)
/**
 * MIG-3: maps a legacy Service or Location code to the QSPS record it means.
 * Written only by the legacy import (code_mappings files); read when legacy
 * bookings are validated and written. A code with no mapping falls back to
 * the record's own legacy_id (MIG-1); anything else is unknown, never guessed.
 */
export const legacyCodeMappings = createTable(
	"legacy_code_mappings",
	t => ({
		id: t.serial("id").primaryKey(),
		kind: t.text("kind").notNull().$type<"service" | "location">(),
		/** The code as the legacy system wrote it, stored uppercase. */
		legacyCode: t.text("legacy_code").notNull(),
		/** services.id or locations.id, by kind. */
		targetId: t.integer("target_id").notNull(),
		createdBy: t.text("created_by"),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
	}),
	t => [uniqueIndex("legacy_code_mappings_kind_code_uq").on(t.kind, t.legacyCode)]
)
/**
 * MIG-6: one turnover export (TOR X, XVII, XXII.12). The archive is built in
 * the background, encrypted with BOQ's key and kept in private storage until
 * expires_at; only the requester may download it.
 */
export const turnoverExports = createTable(
	"turnover_exports",
	t => ({
		id: t.serial("id").primaryKey(),
		status: t
			.text("status")
			.notNull()
			.default("queued")
			.$type<"queued" | "running" | "ready" | "failed" | "expired">(),
		requestedBy: t.text("requested_by").notNull(),
		/** FileStorage key of the encrypted archive; null until ready. Never overwritten. */
		storageKey: t.text("storage_key").unique(),
		/** bigint (RON-245): with stored files and the source bundle an archive can pass 2 GiB. */
		sizeBytes: t.bigint("size_bytes", { mode: "number" }),
		/** sha256 (hex) of the stored encrypted file. */
		checksum: t.text("checksum"),
		/** The archive's file list and row counts per table. */
		manifest: t.jsonb("manifest").$type<Record<string, unknown>>(),
		error: t.text("error"),
		expiresAt: t.timestamp("expires_at"),
		downloadCount: t.integer("download_count").notNull().default(0),
		lastDownloadedAt: t.timestamp("last_downloaded_at"),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
		completedAt: t.timestamp("completed_at"),
	}),
	t => [index("turnover_exports_status_idx").on(t.status, t.expiresAt)]
)
// NTF-2: persist send limits across instances; the key is a keyed digest.
export const smsCodeLimits = createTable("sms_code_limits", t => ({
	key: t.text("key").primaryKey(),
	windowStartedAt: t.timestamp("window_started_at", { withTimezone: true }).notNull(),
	count: t.integer("count").notNull().default(0),
}))

export const mobileVerificationChallenges = createTable("mobile_verification_challenges", t => ({
	userId: t
		.text("user_id")
		.primaryKey()
		.references(() => users.id, { onDelete: "cascade" }),
	mobile: t.text("mobile").notNull(),
	codeDigest: t.text("code_digest").notNull(),
	expiresAt: t.timestamp("expires_at", { withTimezone: true }).notNull(),
	failedAttempts: t.integer("failed_attempts").notNull().default(0),
}))

export const notifications = createTable(
	"notifications",
	t => ({
		id: t.serial("id").primaryKey(),
		userId: t
			.text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "restrict" }),
		channel: t.text("channel").notNull().$type<"email" | "sms" | "push">(),
		template: t.text("template").notNull(),
		payload: t.jsonb("payload").notNull().$type<Record<string, unknown>>(),
		status: t.text("status").notNull().default("queued").$type<"queued" | "sent" | "failed">(),
		attempts: t.integer("attempts").notNull().default(0),
		dedupeKey: t.text("dedupe_key").notNull().unique(),
		nextAttemptAt: t.timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
		/** OPS-4: when the row was queued; the retention period counts from here. */
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
	}),
	t => [index("notifications_due_idx").on(t.channel, t.status, t.nextAttemptAt)]
)

/**
 * A phone that receives push notifications (MOB-5). The mobile app registers
 * its Firebase Cloud Messaging token after sign-in and removes it on sign-out
 * or when the client turns push off. A token belongs to one account at a time:
 * registering it again from another account moves it. The outbox worker
 * deletes a token the push service rejects.
 */
export const deviceTokens = createTable(
	"device_tokens",
	t => ({
		id: t.serial("id").primaryKey(),
		userId: t
			.text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		platform: t.text("platform").notNull().$type<"android" | "ios">(),
		token: t.text("token").notNull().unique(),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
	}),
	t => [
		index("device_tokens_user_idx").on(t.userId),
		check("device_tokens_platform_chk").on(sql`${t.platform} in ('android', 'ios')`),
	]
)

// ============================================================================
// FORMS (FRM-1)
// ============================================================================

/** Field types a questionnaire supports. Same list as FORM_FIELD_TYPES in @repo/contracts. */
export type FormFieldType =
	| "text"
	| "number"
	| "date"
	| "single_choice"
	| "multiple_choice"
	| "yes_no"
	| "file"

/** What a Form Template is for (PRC-4). Same list as FORM_TEMPLATE_PURPOSES in @repo/contracts. */
export type FormTemplatePurpose = "questionnaire" | "step_result"

/**
 * One version of the questionnaire a client answers for a Service (FRM-1).
 *
 * A Service has at most one `draft` and one `published` version at a time;
 * publishing retires the previous published version, which is kept so older
 * Form Submissions still display against the fields they answered. A
 * published version is never edited: changing it creates the next version
 * as a draft. `is_active` disables or re-enables a version without deleting
 * it (the fallback when a template with submissions cannot be deleted).
 */
export const formTemplates = createTable(
	"form_templates",
	t => ({
		id: t.serial("id").primaryKey(),
		serviceId: t
			.integer("service_id")
			.notNull()
			.references(() => services.id, { onDelete: "restrict" }),
		/**
		 * PRC-4: `questionnaire` is the client's form for the Service (FRM-1);
		 * `step_result` is the form staff fill at one Service Step, named by
		 * `service_step_id`. Questionnaire screens and queries see only
		 * questionnaires.
		 */
		purpose: t.text("purpose").notNull().default("questionnaire").$type<FormTemplatePurpose>(),
		/** PRC-4: the Service Step this result form belongs to; null for questionnaires. */
		serviceStepId: t
			.integer("service_step_id")
			.references(() => serviceSteps.id, { onDelete: "restrict" }),
		/**
		 * 1, 2, 3… in the order versions were created: per Service for a
		 * questionnaire, per Service Step for a step result form.
		 */
		version: t.integer("version").notNull(),
		status: t.text("status").notNull().default("draft").$type<"draft" | "published" | "retired">(),
		isActive: t.boolean("is_active").notNull().default(true),
		publishedAt: t.timestamp("published_at"),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
	}),
	t => [
		uniqueIndex("form_templates_service_version_uq")
			.on(t.serviceId, t.version)
			.where(sql`${t.purpose} = 'questionnaire'`),
		// At most one draft and one published questionnaire version per Service.
		uniqueIndex("form_templates_one_draft_per_service_uq")
			.on(t.serviceId)
			.where(sql`${t.status} = 'draft' and ${t.purpose} = 'questionnaire'`),
		uniqueIndex("form_templates_one_published_per_service_uq")
			.on(t.serviceId)
			.where(sql`${t.status} = 'published' and ${t.purpose} = 'questionnaire'`),
		// PRC-4: a step's result form is versioned per step, with one published version.
		uniqueIndex("form_templates_step_version_uq")
			.on(t.serviceStepId, t.version)
			.where(sql`${t.serviceStepId} is not null`),
		uniqueIndex("form_templates_one_published_per_step_uq")
			.on(t.serviceStepId)
			.where(sql`${t.status} = 'published' and ${t.serviceStepId} is not null`),
	]
)

/** One question in a Form Template version. Replaced as a whole while the version is a draft. */
export const formFields = createTable(
	"form_fields",
	t => ({
		id: t.serial("id").primaryKey(),
		formTemplateId: t
			.integer("form_template_id")
			.notNull()
			.references(() => formTemplates.id, { onDelete: "cascade" }),
		type: t.text("type").notNull().$type<FormFieldType>(),
		label: t.text("label").notNull(),
		required: t.boolean("required").notNull().default(false),
		/** The choices for single_choice and multiple_choice fields; null for every other type. */
		options: t.jsonb("options").$type<string[] | null>(),
		/** 0-based order within the version. */
		position: t.integer("position").notNull(),
	}),
	t => [uniqueIndex("form_fields_template_position_uq").on(t.formTemplateId, t.position)]
)

/**
 * A client's answers to one Form Template version for one Booking Item.
 * Filled by FRM-2; created here because FRM-1's versioning and delete rules
 * depend on whether a version has submissions. Points at the exact version
 * answered, so an edited form never changes how old answers display.
 */
export const formSubmissions = createTable(
	"form_submissions",
	t => ({
		id: t.serial("id").primaryKey(),
		bookingItemId: t
			.integer("booking_item_id")
			.notNull()
			.references(() => bookingItems.id, { onDelete: "restrict" }),
		formTemplateId: t
			.integer("form_template_id")
			.notNull()
			.references(() => formTemplates.id, { onDelete: "restrict" }),
		answers: t.jsonb("answers").notNull().$type<Record<string, unknown>>(),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
	}),
	t => [
		index("form_submissions_template_idx").on(t.formTemplateId),
		// One answer set per Booking Item; FRM-2 writes it.
		uniqueIndex("form_submissions_booking_item_uq").on(t.bookingItemId),
	]
)

/**
 * An ordered station a Service's Booking Items pass through before
 * clearance, such as Laboratory, X-ray or Physician evaluation (PRC-4, PRD
 * assumption A3). Its result form is a `form_templates` row with
 * `purpose = step_result`. A step with recorded results is never deleted,
 * only disabled (`is_active` false), so old results keep their step.
 */
export const serviceSteps = createTable(
	"service_steps",
	t => ({
		id: t.serial("id").primaryKey(),
		serviceId: t
			.integer("service_id")
			.notNull()
			.references(() => services.id, { onDelete: "restrict" }),
		name: t.text("name").notNull(),
		/** 0-based order of the active steps. */
		position: t.integer("position").notNull(),
		/** A required step must have a result before the item can be cleared. */
		required: t.boolean("required").notNull().default(true),
		isActive: t.boolean("is_active").notNull().default(true),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
	}),
	t => [index("service_steps_service_idx").on(t.serviceId, t.position)]
)

/**
 * The result recorded at one Service Step for one Booking Item (PRC-4).
 * Insert-only: a correction adds the next `version`, and earlier versions
 * are kept. The current result is the highest version. Points at the exact
 * result form version filled, so an edited form never changes old results.
 */
export const stepResults = createTable(
	"step_results",
	t => ({
		id: t.serial("id").primaryKey(),
		bookingItemId: t
			.integer("booking_item_id")
			.notNull()
			.references(() => bookingItems.id, { onDelete: "restrict" }),
		serviceStepId: t
			.integer("service_step_id")
			.notNull()
			.references(() => serviceSteps.id, { onDelete: "restrict" }),
		formTemplateId: t
			.integer("form_template_id")
			.notNull()
			.references(() => formTemplates.id, { onDelete: "restrict" }),
		/** 1 for the first result, 2, 3… for each correction. */
		version: t.integer("version").notNull(),
		answers: t.jsonb("answers").notNull().$type<Record<string, unknown>>(),
		recordedBy: t
			.text("recorded_by")
			.notNull()
			.references(() => users.id, { onDelete: "restrict" }),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		releasedAt: t.timestamp("released_at"),
	}),
	t => [
		uniqueIndex("step_results_item_step_version_uq").on(
			t.bookingItemId,
			t.serviceStepId,
			t.version
		),
		index("step_results_step_idx").on(t.serviceStepId),
	]
)

export const reportDefinitions = createTable(
	"report_definitions",
	t => ({
		id: t.serial("id").primaryKey(),
		serviceCategoryId: t
			.integer("service_category_id")
			.notNull()
			.references(() => serviceCategories.id, { onDelete: "cascade" }),
		name: t.text("name").notNull(),
		definition: t.jsonb("definition").$type<CustomReportDefinition>().notNull(),
		createdBy: t.text("created_by").references(() => users.id, { onDelete: "cascade" }),
		sharedRoleId: t.integer("shared_role_id").references(() => roles.id, { onDelete: "set null" }),
		isStarter: t.boolean("is_starter").notNull().default(false),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
	}),
	t => [
		index("report_definitions_owner_idx").on(t.createdBy),
		index("report_definitions_shared_role_idx").on(t.sharedRoleId),
		uniqueIndex("report_definitions_starter_category_uq")
			.on(t.serviceCategoryId)
			.where(sql`${t.isStarter}`),
		pgCheck(
			"report_definitions_owner_chk",
			sql`(${t.isStarter} and ${t.createdBy} is null and ${t.sharedRoleId} is null) or (not ${t.isStarter} and ${t.createdBy} is not null)`
		),
	]
)

export const dashboardLayouts = createTable(
	"dashboard_layouts",
	t => ({
		id: t.serial("id").primaryKey(),
		userId: t.text("user_id").references(() => users.id, { onDelete: "cascade" }),
		roleId: t.integer("role_id").references(() => roles.id, { onDelete: "cascade" }),
		components: t.jsonb("components").$type<string[]>().notNull(),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
	}),
	t => [
		uniqueIndex("dashboard_layouts_user_id_idx").on(t.userId),
		uniqueIndex("dashboard_layouts_role_id_idx").on(t.roleId),
		pgCheck(
			"dashboard_layouts_exactly_one_owner",
			sql`(${t.userId} is null) <> (${t.roleId} is null)`
		),
	]
)

// ============================================================================
// CHANGE REQUESTS (ADM-10)
// ============================================================================

/** The kinds of major configuration change that can be held for approval (ADM-10, assumption A2). */
export type ChangeRequestType =
	| "service_fee"
	| "policy_value"
	| "role_permissions"
	| "payment_channel"
	/** RON-253: switching approval off for one of the types above; always held. */
	| "approval_setting"

/**
 * A major configuration change held until a holder of `settings.changes:approve`
 * approves it (ADM-10, DOMAIN-MODEL.md `change_requests`). Only
 * `ChangeApprovalService` writes it; the owning service applies the change on
 * approval, so the live value never changes while the request is pending.
 */
export const changeRequests = createTable(
	"change_requests",
	t => ({
		id: t.serial("id").primaryKey(),
		type: t.text("type").notNull().$type<ChangeRequestType>(),
		/** The changed record: a Service id, Policy key, role id or channel code. */
		targetId: t.text("target_id").notNull(),
		/** What the approver sees, e.g. the Service or role name, as it was when requested. */
		targetLabel: t.text("target_label").notNull(),
		/** What the owning service needs to apply the change. */
		payload: t.jsonb("payload").$type<Record<string, unknown>>().notNull(),
		/** The live values when requested, for the before and after view. */
		oldValue: t.jsonb("old_value").$type<Record<string, unknown>>().notNull(),
		newValue: t.jsonb("new_value").$type<Record<string, unknown>>().notNull(),
		status: t
			.text("status")
			.notNull()
			.default("pending")
			.$type<"pending" | "approved" | "rejected">(),
		requestedBy: t
			.text("requested_by")
			.notNull()
			.references(() => users.id, { onDelete: "restrict" }),
		decidedBy: t.text("decided_by").references(() => users.id, { onDelete: "restrict" }),
		decidedAt: t.timestamp("decided_at"),
		/** Required when rejected. */
		rejectionReason: t.text("rejection_reason"),
		createdAt: t.timestamp("created_at").notNull().defaultNow(),
		updatedAt: t.timestamp("updated_at").notNull().defaultNow(),
	}),
	t => [
		index("change_requests_status_created_idx").on(t.status, t.createdAt),
		// One pending request per record, so two requests can never race to overwrite each other.
		uniqueIndex("change_requests_target_pending_uq")
			.on(t.type, t.targetId)
			.where(sql`${t.status} = 'pending'`),
		pgCheck(
			"change_requests_decision_chk",
			sql`(${t.status} = 'pending' and ${t.decidedBy} is null and ${t.decidedAt} is null) or (${t.status} <> 'pending' and ${t.decidedBy} is not null and ${t.decidedAt} is not null)`
		),
		pgCheck(
			"change_requests_rejection_reason_chk",
			sql`${t.status} <> 'rejected' or ${t.rejectionReason} is not null`
		),
	]
)

/**
 * RON-287 (PAY-8, TOR R014): one imported settlement file from a payment
 * provider, for one provider and one settlement day. The lines are matched
 * against QSPS payments at import; the result is stored so the
 * reconciliation report reads it back without re-parsing. A day may be
 * imported again (a corrected file); the newest batch for a provider and day
 * is the one the report uses.
 */
export const settlementBatches = createTable(
	"settlement_batches",
	t => ({
		id: t.serial("id").primaryKey(),
		/** The provider the file came from, e.g. "demo-gcash". */
		providerCode: t.text("provider_code").notNull(),
		/** The parser that read it, e.g. "demo-csv". */
		parserCode: t.text("parser_code").notNull(),
		/** The day the provider settled (YYYY-MM-DD, Asia/Manila). */
		settlementDate: t.date("settlement_date").notNull(),
		fileName: t.text("file_name").notNull(),
		/** SHA-256 of the file as uploaded; the same file is not imported twice. */
		fileSha256: t.text("file_sha256").notNull(),
		lineCount: t.integer("line_count").notNull(),
		/** What the file says was settled. */
		settledTotalCentavos: t.integer("settled_total_centavos").notNull(),
		/** What QSPS recorded as received from this provider that day. */
		expectedTotalCentavos: t.integer("expected_total_centavos").notNull(),
		matchedCount: t.integer("matched_count").notNull(),
		mismatchCount: t.integer("mismatch_count").notNull(),
		/** RON-290: a demo file (demo parser or simulated provider). Shown as Demo. */
		isSimulated: t.boolean("is_simulated").notNull().default(false),
		importedBy: t
			.text("imported_by")
			.notNull()
			.references(() => users.id, { onDelete: "restrict" }),
		importedAt: t.timestamp("imported_at").notNull().defaultNow(),
	}),
	t => [
		index("settlement_batches_provider_date_idx").on(t.providerCode, t.settlementDate),
		uniqueIndex("settlement_batches_file_uq").on(t.providerCode, t.settlementDate, t.fileSha256),
	]
)

/**
 * RON-287: one line of a settlement file, or one QSPS payment the file left
 * out (`missing_in_file`, no file line). Mismatches stay open until someone
 * with `payments.deposits:verify` resolves them; that is audited.
 */
export const settlementLines = createTable(
	"settlement_lines",
	t => ({
		id: t.serial("id").primaryKey(),
		batchId: t
			.integer("batch_id")
			.notNull()
			.references(() => settlementBatches.id, { onDelete: "restrict" }),
		/** Position in the file, from 1; null for a payment the file left out. */
		lineNumber: t.integer("line_number"),
		/** The provider's transaction number (our `payments.provider_reference`). */
		providerReference: t.text("provider_reference").notNull(),
		/** What the file says was settled; null for a payment the file left out. */
		settledAmountCentavos: t.integer("settled_amount_centavos"),
		/** What QSPS recorded; null when no QSPS payment matches. */
		expectedAmountCentavos: t.integer("expected_amount_centavos"),
		/** The QSPS payment this line is about, when one was found. */
		paymentId: t.integer("payment_id").references(() => payments.id, { onDelete: "restrict" }),
		/** The payment's channel, for the per-channel report; null when no payment matches. */
		channelCode: t.text("channel_code"),
		status: t
			.text("status")
			.notNull()
			.$type<
				"matched" | "amount_mismatch" | "unknown_reference" | "missing_in_file" | "duplicate"
			>(),
		resolution: t.text("resolution").$type<"accepted" | "provider_corrected" | "written_off">(),
		resolutionNote: t.text("resolution_note"),
		resolvedBy: t.text("resolved_by").references(() => users.id, { onDelete: "restrict" }),
		resolvedAt: t.timestamp("resolved_at"),
		isSimulated: t.boolean("is_simulated").notNull().default(false),
	}),
	t => [
		index("settlement_lines_batch_idx").on(t.batchId),
		index("settlement_lines_payment_idx").on(t.paymentId),
		pgCheck(
			"settlement_lines_resolution_chk",
			sql`(${t.resolution} is null and ${t.resolvedBy} is null and ${t.resolvedAt} is null) or (${t.resolution} is not null and ${t.resolvedBy} is not null and ${t.resolvedAt} is not null and ${t.status} <> 'matched')`
		),
	]
)

/**
 * RON-289 (TOR R066, demo only): text messages the demo SMS adapter recorded
 * instead of sending. Written only while DEMO_MODE is on; read by the Demo SMS
 * inbox. Nothing here ever leaves the system.
 */
export const demoSmsMessages = createTable(
	"demo_sms_messages",
	t => ({
		id: t.serial("id").primaryKey(),
		/** E.164 destination, as the real adapter would have sent it. */
		recipient: t.text("recipient").notNull(),
		/** The `SMS_SENDER_NAME` mask the message shows as coming from. */
		sender: t.text("sender").notNull(),
		body: t.text("body").notNull(),
		createdAt: t.timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
	}),
	t => [index("demo_sms_messages_created_idx").on(t.createdAt)]
)

// ============================================================================
// RELATIONS
// ============================================================================
export const relations = defineRelations(
	{
		users,
		sessions,
		accounts,
		twoFactors,
		passwordHistory,
		idempotencyKeys,
		roles,
		permissions,
		userRoles,
		rolePermissions,
		auditLog,
		locations,
		serviceCategories,
		services,
		scheduleSlots,
		bookings,
		bookingItems,
		paymentChannels,
		kioskDevices,
		collectionReports,
		deposits,
		payments,
		paymentEvents,
		refundRequests,
		assessments,
		receipts,
		userScopes,
		documents,
		documentSequences,
		policies,
		policyDocuments,
		policyAcceptances,
		notifications,
		deviceTokens,
		smsCodeLimits,
		mobileVerificationChallenges,
		formTemplates,
		formFields,
		formSubmissions,
		serviceSteps,
		stepResults,
		reportDefinitions,
	},
	r => ({
		users: {
			sessions: r.many.sessions(),
			accounts: r.many.accounts(),
			twoFactors: r.many.twoFactors(),
			passwordHistory: r.many.passwordHistory(),
			userRoles: r.many.userRoles(),
			userScopes: r.many.userScopes(),
		},
		sessions: {
			user: r.one.users({
				from: r.sessions.userId,
				to: r.users.id,
			}),
		},
		accounts: {
			user: r.one.users({
				from: r.accounts.userId,
				to: r.users.id,
			}),
		},
		twoFactors: {
			user: r.one.users({
				from: r.twoFactors.userId,
				to: r.users.id,
			}),
		},
		passwordHistory: {
			user: r.one.users({
				from: r.passwordHistory.userId,
				to: r.users.id,
			}),
		},
		roles: {
			userRoles: r.many.userRoles(),
			rolePermissions: r.many.rolePermissions(),
		},
		permissions: {
			rolePermissions: r.many.rolePermissions(),
		},
		auditLog: {
			actor: r.one.users({
				from: r.auditLog.actorId,
				to: r.users.id,
			}),
		},
		locations: {
			scheduleSlots: r.many.scheduleSlots(),
		},
		serviceCategories: {
			services: r.many.services(),
		},
		services: {
			category: r.one.serviceCategories({
				from: r.services.serviceCategoryId,
				to: r.serviceCategories.id,
			}),
			scheduleSlots: r.many.scheduleSlots(),
		},
		bookings: {
			client: r.one.users({
				from: r.bookings.clientId,
				to: r.users.id,
			}),
			items: r.many.bookingItems(),
			payments: r.many.payments(),
		},
		payments: {
			booking: r.one.bookings({
				from: r.payments.bookingId,
				to: r.bookings.id,
			}),
			events: r.many.paymentEvents(),
			receipt: r.one.receipts({
				from: r.payments.id,
				to: r.receipts.paymentId,
			}),
		},
		receipts: {
			payment: r.one.payments({
				from: r.receipts.paymentId,
				to: r.payments.id,
			}),
		},
		paymentEvents: {
			payment: r.one.payments({
				from: r.paymentEvents.paymentId,
				to: r.payments.id,
			}),
		},
		bookingItems: {
			booking: r.one.bookings({
				from: r.bookingItems.bookingId,
				to: r.bookings.id,
			}),
			service: r.one.services({
				from: r.bookingItems.serviceId,
				to: r.services.id,
			}),
			scheduleSlot: r.one.scheduleSlots({
				from: r.bookingItems.scheduleSlotId,
				to: r.scheduleSlots.id,
			}),
			location: r.one.locations({
				from: r.bookingItems.locationId,
				to: r.locations.id,
			}),
			assessments: r.many.assessments(),
			documents: r.many.documents(),
		},
		documents: {
			bookingItem: r.one.bookingItems({
				from: r.documents.bookingItemId,
				to: r.bookingItems.id,
			}),
			issuingLocation: r.one.locations({
				from: r.documents.issuingLocationId,
				to: r.locations.id,
			}),
			issuer: r.one.users({
				from: r.documents.issuedBy,
				to: r.users.id,
			}),
		},
		assessments: {
			bookingItem: r.one.bookingItems({
				from: r.assessments.bookingItemId,
				to: r.bookingItems.id,
			}),
			staff: r.one.users({
				from: r.assessments.staffId,
				to: r.users.id,
			}),
		},
		scheduleSlots: {
			service: r.one.services({
				from: r.scheduleSlots.serviceId,
				to: r.services.id,
			}),
			location: r.one.locations({
				from: r.scheduleSlots.locationId,
				to: r.locations.id,
			}),
		},
		userScopes: {
			user: r.one.users({
				from: r.userScopes.userId,
				to: r.users.id,
			}),
			location: r.one.locations({
				from: r.userScopes.locationId,
				to: r.locations.id,
			}),
			serviceCategory: r.one.serviceCategories({
				from: r.userScopes.serviceCategoryId,
				to: r.serviceCategories.id,
			}),
		},
		policyDocuments: {
			acceptances: r.many.policyAcceptances(),
			creator: r.one.users({
				from: r.policyDocuments.createdBy,
				to: r.users.id,
			}),
		},
		policyAcceptances: {
			booking: r.one.bookings({
				from: r.policyAcceptances.bookingId,
				to: r.bookings.id,
			}),
			policyDocument: r.one.policyDocuments({
				from: r.policyAcceptances.policyDocumentId,
				to: r.policyDocuments.id,
			}),
			client: r.one.users({
				from: r.policyAcceptances.clientId,
				to: r.users.id,
			}),
		},
		userRoles: {
			user: r.one.users({
				from: r.userRoles.userId,
				to: r.users.id,
			}),
			role: r.one.roles({
				from: r.userRoles.roleId,
				to: r.roles.id,
			}),
		},
		rolePermissions: {
			role: r.one.roles({
				from: r.rolePermissions.roleId,
				to: r.roles.id,
			}),
			permission: r.one.permissions({
				from: r.rolePermissions.permissionId,
				to: r.permissions.id,
			}),
		},
	})
)

// ============================================================================
// SCHEMA
// ============================================================================
export const schema = Object.assign(
	{
		users,
		sessions,
		accounts,
		verifications,
		twoFactors,
		passwordHistory,
		idempotencyKeys,
		roles,
		permissions,
		userRoles,
		rolePermissions,
		locations,
		serviceCategories,
		services,
		scheduleSlots,
		bookings,
		bookingItems,
		paymentChannels,
		kioskDevices,
		collectionReports,
		deposits,
		payments,
		paymentEvents,
		refundRequests,
		assessments,
		receipts,
		userScopes,
		documents,
		documentSequences,
		policies,
		policyDocuments,
		policyAcceptances,
		notifications,
		deviceTokens,
		smsCodeLimits,
		mobileVerificationChallenges,
		formTemplates,
		formFields,
		formSubmissions,
		serviceSteps,
		stepResults,
		reportDefinitions,
	},
	relations
)
function check(arg0: string) {
	return {
		on: (expression: SQL) => pgCheck(arg0, expression),
	}
}
