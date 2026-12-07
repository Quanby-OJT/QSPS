import { and, eq, inArray } from "drizzle-orm"

import { PRIVACY_NOTICE_VERSION } from "@repo/contracts"

import {
	accounts,
	locations,
	roles,
	serviceCategories,
	userRoles,
	users,
	userScopes,
} from "../schema.js"
import { shouldWritePassword } from "../seed-guard.js"
import type { SeedModule, SeedTx } from "./context.js"
import { hashSeedPassword } from "./password.js"
import { BASE_ADMIN_ID } from "./reference.js"

/**
 * RON-282: an account for every role and scope, so the demo needs no manual
 * setup. Also delivers RON-254 AC3 (a second Super Admin, admin2@qsps.local,
 * so change approvals can be tested: nobody may approve their own request).
 * TOR: R027, R036, R053, R102, R206-R228, R209, R061-R065.
 *
 * - Every password is SEED_DEFAULT_PASSWORD, else the documented default
 *   "password123" (DEFAULT_SEED_PASSWORD), set only when the account has none
 *   yet unless --force-password is given.
 * - Staff start without two-factor (AUTH-2): first sign-in is password only,
 *   then the web app sends them to /security/setup-mfa before any other
 *   screen, and the API refuses their calls until they enrol. Later sign-ins
 *   ask for a code. No authenticator secret is seeded or committed.
 * - All names, emails and mobiles are made up.
 * - Users are inserted once and not overwritten, so a demo that changed one
 *   (deleted, disabled, edited) keeps that change on a re-run.
 */

interface StaffPlan {
	id: string
	email: string
	name: string
	role: string
	/** Each entry is one `user_scopes` row; null = all. No entries: nationwide role. */
	scopes: Array<{ locationCode: string | null; categoryCode: string | null }>
	disabled?: boolean
}

interface ClientPlan {
	id: string
	email: string
	name: string
	emailVerified: boolean
	profileComplete: boolean
	mfa?: boolean
	mobile?: string
	mobileVerified?: boolean
	/** Migrated from the legacy system and not yet claimed: no password, must set one. */
	legacyId?: string
	birthDate?: string
	gender?: string
}

const MNL = { locationCode: "MNL", categoryCode: null }

export const DEMO_STAFF: readonly StaffPlan[] = [
	{
		id: "demo-staff-admin2",
		email: "admin2@qsps.local",
		name: "Demo Super Admin Two",
		role: "Super Admin",
		scopes: [],
	},
	{
		id: "demo-staff-sysadmin",
		email: "sysadmin@qsps.local",
		name: "Demo System Admin",
		role: "System Admin",
		scopes: [],
	},
	{
		id: "demo-staff-moduleadmin-mnl",
		email: "moduleadmin.mnl@qsps.local",
		name: "Demo Module Admin (Manila, Immunization)",
		role: "Module Admin",
		scopes: [{ locationCode: "MNL", categoryCode: "immunization" }],
	},
	{
		// The PE head: approves Physical Examination items and issues the PE certificate.
		id: "demo-staff-moduleadmin-pe-mnl",
		email: "moduleadmin.pe@qsps.local",
		name: "Demo Module Admin (Manila, Physical Examination)",
		role: "Module Admin",
		scopes: [{ locationCode: "MNL", categoryCode: "physical-exam" }],
	},
	{
		id: "demo-staff-processing-mnl",
		email: "processing.mnl@qsps.local",
		name: "Demo Processing Officer (Manila)",
		role: "Processing Officer",
		scopes: [MNL],
	},
	{
		id: "demo-staff-processing-mnl-ceb",
		email: "processing.mnlceb@qsps.local",
		name: "Demo Processing Officer (Manila and Cebu)",
		role: "Processing Officer",
		scopes: [MNL, { locationCode: "CEB", categoryCode: null }],
	},
	{
		id: "demo-staff-cashier-mnl",
		email: "cashier.mnl@qsps.local",
		name: "Demo Cashier (Manila)",
		role: "Cashier",
		scopes: [MNL],
	},
	{
		id: "demo-staff-cashier-ceb",
		email: "cashier.ceb@qsps.local",
		name: "Demo Cashier (Cebu)",
		role: "Cashier",
		scopes: [{ locationCode: "CEB", categoryCode: null }],
	},
	{
		id: "demo-staff-cashier-dvo",
		email: "cashier.dvo@qsps.local",
		name: "Demo Cashier (Davao)",
		role: "Cashier",
		scopes: [{ locationCode: "DVO", categoryCode: null }],
	},
	{
		id: "demo-staff-cashier-crk",
		email: "cashier.crk@qsps.local",
		name: "Demo Cashier (Clark)",
		role: "Cashier",
		scopes: [{ locationCode: "CRK", categoryCode: null }],
	},
	{
		id: "demo-staff-collecting-mnl",
		email: "collecting.mnl@qsps.local",
		name: "Demo Collecting Officer (Manila)",
		role: "Collecting Officer",
		scopes: [MNL],
	},
	{
		id: "demo-staff-auditor",
		email: "auditor@qsps.local",
		name: "Demo Auditor",
		role: "Auditor",
		scopes: [],
	},
	{
		id: "demo-staff-disabled",
		email: "disabled.staff@qsps.local",
		name: "Demo Disabled Staff",
		role: "Processing Officer",
		scopes: [MNL],
		disabled: true,
	},
]

export const DEMO_CLIENTS: readonly ClientPlan[] = [
	{
		id: "demo-client-verified",
		email: "client.verified@example.test",
		name: "Ana Demo Reyes",
		emailVerified: true,
		profileComplete: true,
		birthDate: "1990-04-12",
		gender: "Female",
	},
	{
		id: "demo-client-mfa",
		email: "client.mfa@example.test",
		name: "Ben Demo Cruz",
		emailVerified: true,
		profileComplete: true,
		mfa: true,
		birthDate: "1985-09-30",
		gender: "Male",
	},
	{
		id: "demo-client-unverified",
		email: "client.unverified@example.test",
		name: "Carla Demo Unverified",
		emailVerified: false,
		profileComplete: false,
	},
	{
		id: "demo-client-mobile",
		email: "client.mobile@example.test",
		name: "Dan Demo Mobile",
		emailVerified: true,
		profileComplete: true,
		mobile: "+639170000104",
		mobileVerified: true,
		birthDate: "1979-01-20",
		gender: "Male",
	},
	{
		id: "demo-client-legacy",
		email: "client.legacy@example.test",
		name: "Elena Demo Legacy",
		emailVerified: true,
		profileComplete: false,
		legacyId: "SEED-LEGACY-0001",
	},
	{
		id: "demo-client-deletable",
		email: "client.delete@example.test",
		name: "Fe Demo Deletable",
		emailVerified: true,
		profileComplete: true,
		birthDate: "1995-12-01",
		gender: "Female",
	},
	// RON-297: expedite booking. No booking of any kind, so RON-250 (one active
	// schedule) never stops a request; verified mobile, so decisions also
	// arrive as (simulated, in demo mode) SMS.
	{
		id: "demo-client-expedite",
		email: "client.expedite@example.test",
		name: "Gina Demo Expedite",
		emailVerified: true,
		profileComplete: true,
		mobile: "+639170000105",
		mobileVerified: true,
		birthDate: "1988-03-14",
		gender: "Female",
	},
	// RON-297: owners of the seeded expedite requests (expedite-demo.ts), one per state.
	{
		id: "demo-client-expedite-pending",
		email: "client.expedite.pending@example.test",
		name: "Hugo Demo Waiting",
		emailVerified: true,
		profileComplete: true,
		birthDate: "1982-07-02",
		gender: "Male",
	},
	{
		id: "demo-client-expedite-approved",
		email: "client.expedite.approved@example.test",
		name: "Iris Demo Approved",
		emailVerified: true,
		profileComplete: true,
		birthDate: "1991-10-23",
		gender: "Female",
	},
	{
		id: "demo-client-expedite-rejected",
		email: "client.expedite.rejected@example.test",
		name: "Jun Demo Rejected",
		emailVerified: true,
		profileComplete: true,
		birthDate: "1976-05-17",
		gender: "Male",
	},
]

const HISTORY_CLIENT_NAMES = [
	"Gabriel Demo Santos",
	"Hannah Demo Garcia",
	"Ivan Demo Mendoza",
	"Joy Demo Bautista",
	"Karl Demo Ramos",
	"Lea Demo Villanueva",
	"Marco Demo Aquino",
	"Nina Demo Castillo",
	"Oscar Demo Flores",
	"Paula Demo Navarro",
	"Quinn Demo Torres",
	"Rosa Demo Dizon",
	"Sam Demo Gonzales",
	"Tina Demo Lopez",
	"Uriel Demo Pascual",
	"Vina Demo Salazar",
	"Wes Demo Domingo",
	"Xyra Demo Manalo",
	"Yuri Demo Ocampo",
	"Zara Demo Padilla",
	"Arnel Demo Sison",
	"Bea Demo Tolentino",
	"Cris Demo Umali",
	"Dina Demo Velasco",
] as const

/** Clients the booking history is spread over (plus the verified, MFA and mobile clients). */
export const HISTORY_CLIENTS: readonly ClientPlan[] = HISTORY_CLIENT_NAMES.map((name, index) => {
	const number = String(index + 1).padStart(2, "0")
	return {
		id: `demo-client-${number}`,
		email: `client${number}@example.test`,
		name,
		emailVerified: true,
		profileComplete: true,
		mobile: `+63917000${String(200 + index).padStart(4, "0")}`,
		mobileVerified: index % 3 === 0,
		birthDate: `19${70 + (index % 30)}-${String((index % 12) + 1).padStart(2, "0")}-${String((index % 27) + 1).padStart(2, "0")}`,
		gender: index % 2 === 0 ? "Male" : "Female",
	}
})

export const DEMO_STAFF_IDS = {
	admin: BASE_ADMIN_ID,
	admin2: "demo-staff-admin2",
	sysadmin: "demo-staff-sysadmin",
	moduleAdmin: "demo-staff-moduleadmin-mnl",
	processingMnl: "demo-staff-processing-mnl",
	processingMnlCeb: "demo-staff-processing-mnl-ceb",
	collectingMnl: "demo-staff-collecting-mnl",
	auditor: "demo-staff-auditor",
	cashierByLocation: {
		MNL: "demo-staff-cashier-mnl",
		CEB: "demo-staff-cashier-ceb",
		DVO: "demo-staff-cashier-dvo",
		CRK: "demo-staff-cashier-crk",
	},
} as const

function staffRow(plan: StaffPlan, now: Date): typeof users.$inferInsert {
	return {
		id: plan.id,
		name: plan.name,
		email: plan.email,
		emailVerified: true,
		accountType: "staff",
		// AUTH-2: staff start without two-factor. Their first sign-in is
		// password only, and the web app then sends them to set it up
		// (/security/setup-mfa) before any other screen; the API refuses their
		// calls until they do. Later sign-ins ask for a code.
		twoFactorEnabled: false,
		passwordChangedAt: now,
		disabledAt: plan.disabled ? now : null,
		createdAt: now,
		updatedAt: now,
	}
}

function clientRow(plan: ClientPlan, now: Date): typeof users.$inferInsert {
	return {
		id: plan.id,
		name: plan.name,
		email: plan.email,
		emailVerified: plan.emailVerified,
		accountType: "client",
		twoFactorEnabled: plan.mfa ?? false,
		mobile: plan.mobile ?? null,
		mobileVerifiedAt: plan.mobileVerified ? now : null,
		smsNotificationsEnabled: plan.mobileVerified ?? false,
		birthDate: plan.birthDate ?? null,
		gender: plan.gender ?? null,
		nationality: plan.profileComplete ? "Filipino" : null,
		profileCompletedAt: plan.profileComplete ? now : null,
		privacyNoticeVersion: plan.profileComplete ? PRIVACY_NOTICE_VERSION : null,
		privacyAcceptedAt: plan.profileComplete ? now : null,
		mustResetPassword: plan.legacyId !== undefined,
		legacyId: plan.legacyId ?? null,
		passwordChangedAt: plan.legacyId ? null : now,
		createdAt: now,
		updatedAt: now,
	}
}

async function roleIds(tx: SeedTx): Promise<Map<string, number>> {
	return new Map(
		(await tx.select({ id: roles.id, name: roles.name }).from(roles)).map(r => [r.name, r.id])
	)
}

export const usersModule: SeedModule = {
	name: "users",
	async run({ tx, plan, now, summary }) {
		const staffRows = DEMO_STAFF.map(staff => staffRow(staff, now))
		const clientRows = [...DEMO_CLIENTS, ...HISTORY_CLIENTS].map(client => clientRow(client, now))
		const allRows = [...staffRows, ...clientRows]

		const inserted = await tx
			.insert(users)
			.values(allRows)
			.onConflictDoNothing()
			.returning({ id: users.id })
		summary["users: new accounts"] = inserted.length

		// An email already taken by a different account (e.g. someone signed up
		// with it) is reported, never merged.
		const present = await tx
			.select({ id: users.id, email: users.email })
			.from(users)
			.where(
				inArray(
					users.email,
					allRows.map(row => row.email)
				)
			)
		const idByEmail = new Map(present.map(row => [row.email, row.id]))
		const clashes = allRows.filter(row => idByEmail.get(row.email) !== row.id)
		if (clashes.length > 0) {
			throw new Error(
				`Demo accounts clash with existing accounts: ${clashes.map(row => row.email).join(", ")}. Use pnpm db:reset:demo on a disposable database.`
			)
		}

		// Credentials: everyone except the unclaimed legacy client.
		const withPassword = allRows.filter(row => !row.legacyId).map(row => row.id)
		const existing = new Set(
			(
				await tx
					.select({ accountId: accounts.accountId })
					.from(accounts)
					.where(
						and(eq(accounts.providerId, "credential"), inArray(accounts.accountId, withPassword))
					)
			).map(row => row.accountId)
		)
		const hashed = hashSeedPassword(plan.password)
		let passwordsWritten = 0
		for (const userId of withPassword) {
			const accountExists = existing.has(userId)
			if (!shouldWritePassword({ accountExists, forcePassword: plan.forcePassword })) continue
			await tx
				.insert(accounts)
				.values({
					providerId: "credential",
					accountId: userId,
					userId,
					password: hashed,
					createdAt: now,
					updatedAt: now,
				})
				.onConflictDoUpdate({
					target: [accounts.providerId, accounts.accountId],
					set: { password: hashed, updatedAt: now },
				})
			passwordsWritten += 1
		}
		summary["users: passwords written"] = passwordsWritten

		const roleIdByName = await roleIds(tx)
		const assignments = [
			...DEMO_STAFF.map(staff => ({ userId: staff.id, roleName: staff.role })),
			...[...DEMO_CLIENTS, ...HISTORY_CLIENTS].map(client => ({
				userId: client.id,
				roleName: "Client",
			})),
		]
		for (const assignment of assignments) {
			const roleId = roleIdByName.get(assignment.roleName)
			if (roleId === undefined) {
				throw new Error(
					`Role ${assignment.roleName} is missing; the base seed (seed.ts) must run first`
				)
			}
			await tx.insert(userRoles).values({ userId: assignment.userId, roleId }).onConflictDoNothing()
		}

		// Scopes: written once per staff account (an admin may change them later).
		const locationIdByCode = new Map(
			(await tx.select({ id: locations.id, code: locations.code }).from(locations)).map(r => [
				r.code,
				r.id,
			])
		)
		const categoryIdByCode = new Map(
			(
				await tx
					.select({ id: serviceCategories.id, code: serviceCategories.code })
					.from(serviceCategories)
			).map(r => [r.code, r.id])
		)
		const scoped = new Set(
			(
				await tx
					.select({ userId: userScopes.userId })
					.from(userScopes)
					.where(
						inArray(
							userScopes.userId,
							DEMO_STAFF.map(staff => staff.id)
						)
					)
			).map(row => row.userId)
		)
		for (const staff of DEMO_STAFF) {
			if (scoped.has(staff.id) || staff.scopes.length === 0) continue
			await tx.insert(userScopes).values(
				staff.scopes.map(scope => ({
					userId: staff.id,
					locationId:
						scope.locationCode === null ? null : (locationIdByCode.get(scope.locationCode) ?? null),
					serviceCategoryId:
						scope.categoryCode === null ? null : (categoryIdByCode.get(scope.categoryCode) ?? null),
					createdAt: now,
					updatedAt: now,
				}))
			)
		}
	},
}
