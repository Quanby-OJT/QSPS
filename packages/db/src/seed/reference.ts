import { createHash, randomBytes } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { and, eq, inArray, like, sql } from "drizzle-orm"

import {
	announcements,
	formFields,
	formTemplates,
	kioskDevices,
	locations,
	paymentChannels,
	policies,
	policyDocuments,
	scheduleSlots,
	serviceCategories,
	services,
} from "../schema.js"
import type { SeedContext, SeedModule, SeedTx } from "./context.js"
import { DEMO_CHANNEL_PROVIDERS } from "./payments.js"
import { placeholderPng } from "./png.js"
import { addDays, endOfNextMonth, isoDate, manilaTime, weekday, type ManilaDay } from "./time.js"

/**
 * RON-281: admin reference data on top of what the migrations already hold
 * (22 locations, 8 categories, 10 services, 7 payment channels, forms).
 * TOR: R103, R104, R108, R111, R112, R115, R057, R060, R234, R235, R005, R009.
 *
 * Everything is upserted on a natural key (code, title, name, key+version,
 * service+location+start), so a re-run changes nothing. Rows an admin may
 * have edited since (policies) are only inserted when missing.
 */

/** Written by the base seed (seed.ts); owns rows that need a creator. */
export const BASE_ADMIN_ID = "seed-user-admin"

/** Where the services below are offered (by schedule slots). */
export const DEMO_LOCATION_CODES = ["MNL", "CEB", "DVO", "CRK"] as const

interface DemoService {
	code: string
	categoryCode: string
	name: string
	feeCentavos: number
	documentType: string | null
	isActive: boolean
	/** Services the migrations created: only fee and status are set. */
	existing: boolean
	capacity: number
	/** Cleared items wait for the Module Admin's approval (PRC-3) before they are issued. */
	requiresApproval?: boolean
}

/** Fees are made-up demo values, not BOQ's schedule of fees. */
export const DEMO_SERVICES: readonly DemoService[] = [
	{
		code: "YV-FAX",
		categoryCode: "immunization",
		name: "Yellow Fever Vaccination (ICV)",
		feeCentavos: 150000,
		documentType: "icv-record",
		isActive: true,
		existing: false,
		capacity: 10,
	},
	{
		code: "MENINGO-VAX",
		categoryCode: "immunization",
		name: "Meningococcal Vaccination (ICV)",
		feeCentavos: 120000,
		documentType: "icv-record",
		isActive: true,
		existing: false,
		capacity: 8,
	},
	{
		code: "TEST-DISABLED",
		categoryCode: "immunization",
		name: "Test Service (disabled)",
		feeCentavos: 10000,
		documentType: null,
		isActive: false,
		existing: false,
		capacity: 0,
	},
	{
		code: "PHYSICAL-EXAM",
		categoryCode: "physical-exam",
		name: "",
		feeCentavos: 80000,
		documentType: null,
		isActive: true,
		existing: true,
		capacity: 6,
		// Demo flow 3.6a: the PE head approves before the certificate is issued.
		requiresApproval: true,
	},
	{
		code: "SANITARY-PERMIT",
		categoryCode: "sanitation",
		name: "",
		feeCentavos: 250000,
		documentType: null,
		isActive: true,
		existing: true,
		capacity: 4,
	},
	{
		code: "FOOD-SAFETY-SEMINAR",
		categoryCode: "food-safety",
		name: "",
		feeCentavos: 50000,
		documentType: null,
		isActive: true,
		existing: true,
		capacity: 20,
	},
	{
		code: "WATER-TESTING",
		categoryCode: "food-export-water",
		name: "",
		feeCentavos: 120000,
		documentType: null,
		isActive: true,
		existing: true,
		capacity: 5,
	},
]

/** Services with slots (everything active above). */
export const BOOKABLE_SERVICE_CODES = DEMO_SERVICES.filter(s => s.isActive).map(s => s.code)

/** Standard slot start hours, Manila time. */
export const SLOT_HOURS = [8, 9, 10, 13, 14, 15] as const
/** Extra Manila slots today, so a client can book "today" well into the evening. */
const TODAY_EXTRA_HOURS = [16, 17, 18, 19, 20, 21, 22] as const

/** Policy values (ADM-6 registry keys). Inserted only when the key has no row yet. */
export const DEMO_POLICY_VALUES: ReadonlyArray<readonly [string, unknown]> = [
	["booking.hold_minutes", 60],
	["booking.arrival_cutoff_minutes", 30],
	["booking.max_reschedules", 2],
	["booking.reschedule_min_hours_before", 24],
	["booking.expedite_enabled", true],
	["booking.vip_daily_limit", 5],
	["payment.forfeit_on_no_show", true],
	["payment.refund_window_days", 30],
	["retention.audit_log_days", 365],
	["retention.notifications_days", 180],
	["retention.payment_events_days", 365],
	["support.phone", "+63 2 8000 0000"],
	["support.email", "support@qsps.local"],
	["support.hours", "Monday to Friday, 8:00 AM to 5:00 PM (demo)"],
]

/** First Manila weekday on or after `day`. */
export function nextWeekday(day: ManilaDay): ManilaDay {
	let current = day
	while (weekday(current) === 0 || weekday(current) === 6) current = addDays(current, 1)
	return current
}

/** The demo's one full slot and one disabled slot: Manila, Yellow Fever, next weekday after today. */
export function specialSlotDay(today: ManilaDay): ManilaDay {
	return nextWeekday(addDays(today, 1))
}

async function idsByCode<T extends { id: number; code: string }>(rows: Promise<T[]>) {
	return new Map((await rows).map(row => [row.code, row.id]))
}

async function seedServices(tx: SeedTx): Promise<Map<string, number>> {
	const categoryIds = await idsByCode(
		tx.select({ id: serviceCategories.id, code: serviceCategories.code }).from(serviceCategories)
	)

	for (const service of DEMO_SERVICES) {
		if (service.existing) {
			await tx
				.update(services)
				.set({
					feeCentavos: service.feeCentavos,
					isActive: service.isActive,
					...(service.requiresApproval === undefined
						? {}
						: { requiresApproval: service.requiresApproval }),
				})
				.where(eq(services.code, service.code))
			continue
		}
		const serviceCategoryId = categoryIds.get(service.categoryCode)
		if (serviceCategoryId === undefined) {
			throw new Error(`Service category ${service.categoryCode} is missing; run pnpm db:migrate`)
		}
		await tx
			.insert(services)
			.values({
				serviceCategoryId,
				code: service.code,
				name: service.name,
				feeCentavos: service.feeCentavos,
				documentType: service.documentType,
				isActive: service.isActive,
			})
			.onConflictDoUpdate({
				target: services.code,
				set: {
					name: service.name,
					feeCentavos: service.feeCentavos,
					documentType: service.documentType,
					isActive: service.isActive,
				},
			})
	}

	return idsByCode(tx.select({ id: services.id, code: services.code }).from(services))
}

async function seedDisabledLocation(tx: SeedTx): Promise<void> {
	await tx
		.insert(locations)
		.values({
			code: "TST",
			name: "Test Station (disabled)",
			address: "Demo only, not a BOQ station",
			region: "Demo",
			isActive: false,
		})
		.onConflictDoNothing({ target: locations.code })
}

/** FRM-1 states: a retired and a published version, a draft, and a disabled version. */
async function seedForms(tx: SeedTx, serviceIds: Map<string, number>, now: Date): Promise<void> {
	const plans: Array<{
		serviceCode: string
		version: number
		status: "draft" | "published" | "retired"
		isActive: boolean
		fields: Array<{
			type: "text" | "date" | "yes_no" | "single_choice"
			label: string
			required: boolean
			options?: string[]
		}>
	}> = [
		{
			serviceCode: "YV-FAX",
			version: 1,
			status: "retired",
			isActive: true,
			fields: [{ type: "text", label: "Travel destination", required: true }],
		},
		{
			serviceCode: "YV-FAX",
			version: 2,
			status: "published",
			isActive: true,
			fields: [
				{ type: "text", label: "Travel destination", required: true },
				{ type: "date", label: "Date of departure", required: true },
				{ type: "yes_no", label: "Have you had a yellow fever vaccine before?", required: true },
				{ type: "yes_no", label: "Are you pregnant or possibly pregnant?", required: false },
			],
		},
		{
			serviceCode: "MENINGO-VAX",
			version: 1,
			status: "draft",
			isActive: true,
			fields: [
				{
					type: "single_choice",
					label: "Purpose of travel",
					required: true,
					options: ["Hajj or Umrah", "Work", "Study", "Other"],
				},
			],
		},
		{
			serviceCode: "TEST-DISABLED",
			version: 1,
			status: "published",
			isActive: false,
			fields: [{ type: "text", label: "Test question", required: false }],
		},
	]

	for (const plan of plans) {
		const serviceId = serviceIds.get(plan.serviceCode)
		if (serviceId === undefined) continue
		const [existing] = await tx
			.select({ id: formTemplates.id })
			.from(formTemplates)
			.where(
				and(
					eq(formTemplates.serviceId, serviceId),
					eq(formTemplates.purpose, "questionnaire"),
					eq(formTemplates.version, plan.version)
				)
			)
			.limit(1)
		if (existing) continue

		const [template] = await tx
			.insert(formTemplates)
			.values({
				serviceId,
				purpose: "questionnaire",
				version: plan.version,
				status: plan.status,
				isActive: plan.isActive,
				publishedAt: plan.status === "draft" ? null : now,
			})
			.returning({ id: formTemplates.id })
		if (!template) continue
		await tx.insert(formFields).values(
			plan.fields.map((field, position) => ({
				formTemplateId: template.id,
				type: field.type,
				label: field.label,
				required: field.required,
				options: field.options ?? null,
				position,
			}))
		)
	}
}

/**
 * Today (whatever the weekday) and every weekday until the end of next
 * month, at every active station, so any station a client picks has
 * times to book. The month after that is left empty.
 */
async function seedFutureSlots(
	tx: SeedTx,
	serviceIds: Map<string, number>,
	locationIds: Map<string, number>,
	today: ManilaDay
): Promise<number> {
	const last = endOfNextMonth(today)
	const rows: Array<typeof scheduleSlots.$inferInsert> = []

	for (let day = today; isoDate(day) <= isoDate(last); day = addDays(day, 1)) {
		const isToday = isoDate(day) === isoDate(today)
		if (!isToday && (weekday(day) === 0 || weekday(day) === 6)) continue
		for (const service of DEMO_SERVICES) {
			const serviceId = serviceIds.get(service.code)
			if (!service.isActive || serviceId === undefined) continue
			for (const [locationCode, locationId] of locationIds) {
				const hours: number[] = [...SLOT_HOURS]
				if (isToday && locationCode === "MNL") hours.push(...TODAY_EXTRA_HOURS)
				for (const hour of hours) {
					rows.push({
						serviceId,
						locationId,
						startsAt: manilaTime(day, hour),
						endsAt: manilaTime(day, hour + 1),
						capacity: service.capacity,
					})
				}
			}
		}
	}

	let written = 0
	for (let index = 0; index < rows.length; index += 1000) {
		const inserted = await tx
			.insert(scheduleSlots)
			.values(rows.slice(index, index + 1000))
			.onConflictDoNothing()
			.returning({ id: scheduleSlots.id })
		written += inserted.length
	}

	// One disabled slot (SCH-2), next weekday 13:00 at Manila.
	const yellowFever = serviceIds.get("YV-FAX")
	const manila = locationIds.get("MNL")
	if (yellowFever !== undefined && manila !== undefined) {
		await tx
			.update(scheduleSlots)
			.set({ isDisabled: true, disabledReason: "Station closed for staff training (demo)" })
			.where(
				and(
					eq(scheduleSlots.serviceId, yellowFever),
					eq(scheduleSlots.locationId, manila),
					eq(scheduleSlots.startsAt, manilaTime(specialSlotDay(today), 13))
				)
			)
	}

	return written
}

async function seedPolicies(tx: SeedTx, now: Date): Promise<void> {
	for (const [key, value] of DEMO_POLICY_VALUES) {
		await tx
			.insert(policies)
			.values({ key, value, updatedBy: BASE_ADMIN_ID, createdAt: now, updatedAt: now })
			.onConflictDoNothing({ target: policies.key })
	}
}

/**
 * The demo policies' document keys. The API treats a document key as a UUID
 * (`PolicyDocumentKeySchema`, the admin routes' path parameter, and the
 * booking policies response), and PolicyDocumentService draws one with
 * randomUUID(). The demo keys are fixed v4-form UUIDs, so a rerun finds the
 * same rows. `5eed…` marks seeded data, as the announcement keys do.
 */
export const DEMO_POLICY_KEYS = {
	refund: "5eed0000-0000-4000-8000-00000000d0c1",
	noShow: "5eed0000-0000-4000-8000-00000000d0c2",
	expedite: "5eed0000-0000-4000-8000-00000000d0c3",
	oldHealthCardNotice: "5eed0000-0000-4000-8000-00000000d0c4",
} as const

/**
 * Keys an earlier demo seed wrote. They are not UUIDs, so the booking
 * policies endpoint failed output validation (500) on every demo-seeded
 * database. A reseed renames them in place to {@link DEMO_POLICY_KEYS}, which
 * keeps each row's id and so every policy acceptance that points at it.
 */
export const LEGACY_DEMO_POLICY_KEYS: ReadonlyArray<readonly [string, string]> = [
	["demo-refund-policy", DEMO_POLICY_KEYS.refund],
	["demo-no-show-policy", DEMO_POLICY_KEYS.noShow],
	["demo-expedite-policy", DEMO_POLICY_KEYS.expedite],
	["demo-old-health-card-notice", DEMO_POLICY_KEYS.oldHealthCardNotice],
]

export const DEMO_POLICY_DOCUMENTS = [
	{
		documentKey: DEMO_POLICY_KEYS.refund,
		version: 1,
		title: "Refund and cancellation policy",
		body: "Demo text. Paid bookings cancelled at least 24 hours before the appointment may be refunded within the refund window.\n\nConvenience fees are not refunded.",
		effectiveDaysAgo: 300,
		appliesToAllServices: true,
		serviceCodes: [] as string[],
		requiresAcceptance: true,
		withdrawnDaysAgo: null as number | null,
	},
	{
		documentKey: DEMO_POLICY_KEYS.refund,
		version: 2,
		title: "Refund and cancellation policy",
		body: "Demo text. Paid bookings cancelled at least 24 hours before the appointment may be refunded within 30 days.\n\nConvenience fees are not refunded. A no-show forfeits the fee.",
		effectiveDaysAgo: 60,
		appliesToAllServices: true,
		serviceCodes: [],
		requiresAcceptance: true,
		withdrawnDaysAgo: null,
	},
	{
		documentKey: DEMO_POLICY_KEYS.noShow,
		version: 1,
		title: "Hold expiry and no-show policy",
		body: "Demo text. An unpaid booking is released when its hold expires. A client who does not arrive before the cutoff is marked no-show.",
		effectiveDaysAgo: 200,
		appliesToAllServices: true,
		serviceCodes: [],
		requiresAcceptance: true,
		withdrawnDaysAgo: null,
	},
	{
		documentKey: DEMO_POLICY_KEYS.expedite,
		version: 1,
		title: "Expedite and VIP bookings",
		body: "Demo text. Expedite requests are reviewed by the station head. VIP bookings are made by staff only, with a written justification.",
		effectiveDaysAgo: 120,
		appliesToAllServices: false,
		serviceCodes: ["YV-FAX", "MENINGO-VAX"],
		requiresAcceptance: false,
		withdrawnDaysAgo: null,
	},
	{
		documentKey: DEMO_POLICY_KEYS.oldHealthCardNotice,
		version: 1,
		title: "Old health card notice (withdrawn)",
		body: "Demo text. Withdrawn notice kept to show the withdrawn state.",
		effectiveDaysAgo: 330,
		appliesToAllServices: true,
		serviceCodes: [],
		requiresAcceptance: false,
		withdrawnDaysAgo: 90,
	},
]

async function seedPolicyDocuments(
	tx: SeedTx,
	serviceIds: Map<string, number>,
	today: ManilaDay,
	now: Date
): Promise<void> {
	await repairLegacyPolicyKeys(tx)
	for (const document of DEMO_POLICY_DOCUMENTS) {
		await tx
			.insert(policyDocuments)
			.values({
				documentKey: document.documentKey,
				version: document.version,
				title: document.title,
				body: document.body,
				appliesToAllServices: document.appliesToAllServices,
				serviceIds: document.serviceCodes
					.map(code => serviceIds.get(code))
					.filter(id => id !== undefined),
				effectiveFrom: isoDate(addDays(today, -document.effectiveDaysAgo)),
				requiresAcceptance: document.requiresAcceptance,
				withdrawnAt:
					document.withdrawnDaysAgo === null
						? null
						: new Date(now.getTime() - document.withdrawnDaysAgo * 86_400_000),
				createdBy: BASE_ADMIN_ID,
				createdAt: manilaTime(addDays(today, -document.effectiveDaysAgo - 2), 10),
			})
			.onConflictDoNothing()
	}
}

/**
 * Repairs rows an earlier demo seed wrote under a non-UUID key: renamed in
 * place to the demo key or, when that key and version already exist,
 * withdrawn under a fresh UUID. No row is deleted.
 */
async function repairLegacyPolicyKeys(tx: SeedTx): Promise<void> {
	for (const [legacy, current] of LEGACY_DEMO_POLICY_KEYS) {
		await tx.execute(sql`
			update ${policyDocuments} as legacy
			set document_key = ${current}
			where legacy.document_key = ${legacy}
			  and not exists (
			    select 1 from ${policyDocuments} as taken
			    where taken.document_key = ${current} and taken.version = legacy.version
			  )
		`)
		// Any row left under the legacy key duplicates a version the demo now
		// owns: give it its own UUID and withdraw it, so it still parses and no
		// longer applies to bookings. Its id, and any acceptance of it, are kept.
		await tx.execute(sql`
			update ${policyDocuments}
			set document_key = gen_random_uuid()::text,
			    withdrawn_at = coalesce(withdrawn_at, now())
			where document_key = ${legacy}
		`)
	}
}

/** `announcements/<uuid v4 form>.png`, the key format the API accepts. */
function announcementKey(index: number): string {
	return `announcements/5eed0000-0000-4000-8000-${String(index).padStart(12, "0")}.png`
}

/**
 * The backend's local FileStorage folder (STORAGE_LOCAL_DIR, default
 * `.storage` under apps/backend). Override with SEED_STORAGE_DIR. With the s3
 * driver the images are not uploaded; the rows still show in the admin list.
 */
function storageRoot(): string | null {
	const configured = process.env.SEED_STORAGE_DIR?.trim()
	if (configured) return path.resolve(configured)
	const backendDir = path.resolve(process.cwd(), "..", "..", "apps", "backend")
	return existsSync(backendDir) ? path.join(backendDir, ".storage") : null
}

/**
 * The Gender and Development flash screen (AUTH-4) is shown to every client
 * before sign-in, so it gets a real graphic rather than the colour-band
 * placeholder. Replace it with BOQ's official GAD material when supplied.
 */
const GAD_ANNOUNCEMENT_IMAGE = fileURLToPath(new URL("./assets/gad-awareness.png", import.meta.url))

/** Earlier seed title, renamed in place so a re-run does not add a second GAD row. */
const LEGACY_GAD_TITLE = "Demo: Gender and Development awareness week"

async function seedAnnouncements(tx: SeedTx, today: ManilaDay): Promise<number> {
	const plans: Array<{
		title: string
		previousTitle?: string
		startsAt: Date
		endsAt: Date | null
		isActive: boolean
		colour: readonly [number, number, number]
		image?: string
	}> = [
		{
			title: "Gender and Development Awareness Week",
			previousTitle: LEGACY_GAD_TITLE,
			startsAt: manilaTime(addDays(today, -7), 0),
			endsAt: manilaTime(addDays(today, 30), 0),
			isActive: true,
			colour: [37, 99, 235] as const,
			image: GAD_ANNOUNCEMENT_IMAGE,
		},
		{
			title: "Demo: New vaccination schedule next month",
			startsAt: manilaTime(addDays(today, 10), 0),
			endsAt: manilaTime(addDays(today, 40), 0),
			isActive: true,
			colour: [22, 163, 74] as const,
		},
		{
			title: "Demo: Holiday closure notice (ended)",
			startsAt: manilaTime(addDays(today, -60), 0),
			endsAt: manilaTime(addDays(today, -30), 0),
			isActive: true,
			colour: [217, 119, 6] as const,
		},
		{
			title: "Demo: Draft announcement (inactive)",
			startsAt: manilaTime(addDays(today, -3), 0),
			endsAt: null,
			isActive: false,
			colour: [100, 116, 139] as const,
		},
	]

	const root = storageRoot()
	let written = 0
	for (const [index, plan] of plans.entries()) {
		const mediaUrl = announcementKey(index + 1)
		if (root) {
			const file = path.join(root, mediaUrl)
			mkdirSync(path.dirname(file), { recursive: true })
			if (plan.image) {
				// Always refreshed, so a database seeded with the placeholder picks up the graphic.
				const image = readFileSync(plan.image)
				if (!existsSync(file) || !readFileSync(file).equals(image)) writeFileSync(file, image)
			} else if (!existsSync(file)) {
				writeFileSync(file, placeholderPng(640, 360, plan.colour, [255, 255, 255]))
			}
		}

		const titles = plan.previousTitle ? [plan.title, plan.previousTitle] : [plan.title]
		const [existing] = await tx
			.select({ id: announcements.id, title: announcements.title })
			.from(announcements)
			.where(inArray(announcements.title, titles))
			.limit(1)
		if (existing) {
			if (existing.title !== plan.title) {
				await tx
					.update(announcements)
					.set({ title: plan.title, updatedAt: new Date() })
					.where(eq(announcements.id, existing.id))
			}
			continue
		}
		await tx.insert(announcements).values({
			title: plan.title,
			mediaUrl,
			mediaType: "image",
			startsAt: plan.startsAt,
			endsAt: plan.endsAt,
			isActive: plan.isActive,
			createdBy: BASE_ADMIN_ID,
		})
		written += 1
	}
	return written
}

/** Demo convenience fees; made-up values. */
const GATEWAY_CHANNELS = [
	{ code: "gcash", feeCentavos: 1500, feeBps: 0 },
	{ code: "maya", feeCentavos: 0, feeBps: 150 },
	{ code: "card", feeCentavos: 1000, feeBps: 250 },
	{ code: "linkbiz", feeCentavos: 2000, feeBps: 0 },
] as const

/**
 * PAY-5 channels, per switch (integration section 9 item 3):
 *
 * - DEMO_MODE on: gcash, maya, card and linkbiz are enabled and linked to
 *   their demo gateways (`demo-gcash`, ... ; RON-285), with demo fees. Same
 *   links the API's DemoChannelsSyncService makes at startup.
 * - Legacy PAYMENT_FAKE_ENABLED only: gcash, maya and card on the fake
 *   provider (not linkbiz), as before.
 * - Neither: every channel still enabled on a `demo-*` gateway is disabled
 *   (provider kept), like the API does with DEMO_MODE off; nothing else
 *   changes (all disabled after migrate).
 *
 * BancNet, GrabPay and 7-Eleven always stay disabled.
 */
async function seedPaymentChannels(context: SeedContext): Promise<string> {
	const { tx, plan } = context
	if (plan.demoMode) {
		for (const channel of GATEWAY_CHANNELS) {
			await tx
				.update(paymentChannels)
				.set({
					providerCode: DEMO_CHANNEL_PROVIDERS[channel.code],
					isEnabled: true,
					convenienceFeeCentavos: channel.feeCentavos,
					convenienceFeeBps: channel.feeBps,
				})
				.where(eq(paymentChannels.code, channel.code))
		}
		return "gcash, maya, card, linkbiz on demo gateways"
	}

	if (plan.fakeGateway) {
		for (const channel of GATEWAY_CHANNELS) {
			if (channel.code === "linkbiz") continue
			await tx
				.update(paymentChannels)
				.set({
					providerCode: "fake",
					isEnabled: true,
					convenienceFeeCentavos: channel.feeCentavos,
					convenienceFeeBps: channel.feeBps,
				})
				.where(eq(paymentChannels.code, channel.code))
		}
		return "gcash, maya, card on fake (PAYMENT_FAKE_ENABLED)"
	}

	const disabled = await tx
		.update(paymentChannels)
		.set({ isEnabled: false })
		.where(and(eq(paymentChannels.isEnabled, true), like(paymentChannels.providerCode, "demo-%")))
		.returning({ code: paymentChannels.code })
	return disabled.length > 0
		? `demo gateways off: disabled ${disabled.map(row => row.code).join(", ")}`
		: "unchanged (demo mode off)"
}

/**
 * PAY-9: one active and one revoked kiosk. Their device tokens are random and
 * discarded: register a new kiosk on the Kiosks screen to use one.
 */
async function seedKiosks(tx: SeedTx, locationIds: Map<string, number>, now: Date): Promise<void> {
	const plans = [
		{ name: "Manila lobby kiosk 1 (demo)", locationCode: "MNL", revoked: false },
		{ name: "Cebu lobby kiosk (demo, revoked)", locationCode: "CEB", revoked: true },
	]
	for (const plan of plans) {
		const locationId = locationIds.get(plan.locationCode)
		if (locationId === undefined) continue
		const [existing] = await tx
			.select({ id: kioskDevices.id })
			.from(kioskDevices)
			.where(eq(kioskDevices.name, plan.name))
			.limit(1)
		if (existing) continue
		await tx.insert(kioskDevices).values({
			name: plan.name,
			locationId,
			tokenHash: createHash("sha256").update(randomBytes(32).toString("base64url")).digest("hex"),
			registeredBy: BASE_ADMIN_ID,
			revokedAt: plan.revoked ? new Date(now.getTime() - 20 * 86_400_000) : null,
			revokedBy: plan.revoked ? BASE_ADMIN_ID : null,
			lastSeenAt: new Date(now.getTime() - (plan.revoked ? 25 : 0.05) * 86_400_000),
			createdAt: new Date(now.getTime() - 90 * 86_400_000),
		})
	}
}

/** Every active station (the disabled test station is left out). */
async function activeLocationIds(tx: SeedTx): Promise<Map<string, number>> {
	return idsByCode(
		tx
			.select({ id: locations.id, code: locations.code })
			.from(locations)
			.where(eq(locations.isActive, true))
	)
}

export async function demoLocationIds(tx: SeedTx): Promise<Map<string, number>> {
	return idsByCode(
		tx
			.select({ id: locations.id, code: locations.code })
			.from(locations)
			.where(inArray(locations.code, [...DEMO_LOCATION_CODES]))
	)
}

export const referenceModule: SeedModule = {
	name: "reference",
	async run(context) {
		const { tx, now, today, summary } = context
		const serviceIds = await seedServices(tx)
		await seedDisabledLocation(tx)
		const locationIds = await demoLocationIds(tx)
		for (const code of DEMO_LOCATION_CODES) {
			if (!locationIds.has(code)) {
				throw new Error(`Location ${code} is missing; run pnpm db:migrate`)
			}
		}
		await seedForms(tx, serviceIds, now)
		summary["reference: new future slots"] = await seedFutureSlots(
			tx,
			serviceIds,
			await activeLocationIds(tx),
			today
		)
		await seedPolicies(tx, now)
		await seedPolicyDocuments(tx, serviceIds, today, now)
		summary["reference: new announcements"] = await seedAnnouncements(tx, today)
		summary["reference: payment channels"] = await seedPaymentChannels(context)
		await seedKiosks(tx, locationIds, now)
	},
}
