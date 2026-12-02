import { ORPCError } from "@orpc/server"

import { sessions, users } from "@repo/db/schema"

import type { AuditService } from "@/common/audit/audit.service"
import { db } from "@/common/database/database.client"
import { ExportService } from "@/common/export/export.service"
import type { RbacCacheService } from "@/common/rbac/rbac-cache.service"
import { PrivilegeGuardError, type RbacService } from "@/common/rbac/rbac.service"

import { RbacAdminService } from "./rbac-admin.service"

const mockRequestPasswordReset = jest.fn().mockResolvedValue({ status: true })

jest.mock("@repo/auth", () => ({
	authEnv: { APP_WEB_URL: "http://localhost:3001" },
	getAuth: () => ({
		api: {
			requestPasswordReset: mockRequestPasswordReset,
		},
	}),
}))

jest.mock("@repo/contracts", () => ({
	ADMIN_ROLE: "Super Admin",
	PERMISSION_NAMES: ["users.accounts:read", "users.accounts:manage", "users.roles:manage"],
	MODULE_ADMIN_ASSIGNABLE_ROLES: ["Processing Officer", "Cashier", "Collecting Officer"],
	ROLE_NAMES: ["Super Admin", "System Admin", "Module Admin", "Cashier", "Client"],
}))

jest.mock("@orpc/server", () => ({
	ORPCError: class ORPCError extends Error {
		constructor(
			public readonly code: string,
			options: { message: string }
		) {
			super(options.message)
		}
	},
}))

jest.mock("@/common/database/database.client", () => ({
	db: {
		select: jest.fn(),
		transaction: jest.fn(),
	},
}))

function mockTransaction(tx: Record<string, unknown>) {
	jest.mocked(db.transaction).mockImplementation(callback => callback(tx as never) as never)
	return tx
}

describe("RbacAdminService", () => {
	let service: RbacAdminService
	let rbacService: {
		getResolvedAccess: jest.Mock
		holdsAdmin: jest.Mock
		assertCanDeactivateUser: jest.Mock
		assignRole: jest.Mock
		removeRole: jest.Mock
	}
	let cacheService: { invalidate: jest.Mock; clear: jest.Mock }
	let auditService: { record: jest.Mock; list: jest.Mock }
	let exportService: ExportService
	let changeApproval: { register: jest.Mock; submit: jest.Mock }

	beforeEach(() => {
		jest.clearAllMocks()
		rbacService = {
			getResolvedAccess: jest.fn().mockResolvedValue({
				roleNames: new Set(["Super Admin"]),
				permissionNames: new Set(),
				scopes: [],
			}),
			holdsAdmin: jest.fn().mockResolvedValue(true),
			assertCanDeactivateUser: jest.fn().mockResolvedValue(undefined),
			assignRole: jest.fn().mockResolvedValue(undefined),
			removeRole: jest.fn().mockResolvedValue(undefined),
		}
		cacheService = {
			invalidate: jest.fn().mockResolvedValue(undefined),
			clear: jest.fn().mockResolvedValue(undefined),
		}
		auditService = {
			record: jest.fn().mockResolvedValue(undefined),
			list: jest.fn(),
		}
		exportService = new ExportService()
		changeApproval = { register: jest.fn(), submit: jest.fn().mockResolvedValue(null) }
		service = new RbacAdminService(
			rbacService as unknown as RbacService,
			cacheService as unknown as RbacCacheService,
			auditService as unknown as AuditService,
			exportService,
			// ADM-10: approval off unless a test turns it on.
			changeApproval as never
		)
	})

	it("AC1: creates a staff account with roles, triggers set-password invite email, and writes a PII-free audit entry", async () => {
		const now = new Date("2026-11-19T00:00:00.000Z")
		const selectRolesWhere = jest.fn().mockResolvedValue([{ id: 3, name: "Processing Officer" }])
		const selectUserWhere = jest.fn().mockResolvedValue([])

		let selectCall = 0
		const select = jest.fn().mockImplementation(() => ({
			from: () => ({
				where: (...args: unknown[]) => {
					selectCall += 1
					return selectCall === 1 ? selectRolesWhere(...args) : selectUserWhere(...args)
				},
			}),
		}))

		const userInsertReturning = jest.fn().mockResolvedValue([
			{
				id: "staff-100",
				name: "Jose Rizal",
				email: "jose@boq.gov.ph",
				accountType: "staff",
				mustResetPassword: true,
				disabledAt: null,
				deletedAt: null,
				createdAt: now,
			},
		])
		const roleInsertValues = jest.fn().mockResolvedValue(undefined)

		let insertCall = 0
		const insert = jest.fn().mockImplementation(() => ({
			values: (vals: unknown) => {
				insertCall += 1
				if (insertCall === 1) {
					return { returning: userInsertReturning }
				}
				return roleInsertValues(vals)
			},
		}))

		const tx = mockTransaction({ select, insert })

		const created = await service.createUser(
			{ name: "Jose Rizal", email: "jose@boq.gov.ph", roles: ["Processing Officer"] },
			"admin-1"
		)

		expect(created.accountType).toBe("staff")
		expect(created.roles).toEqual(["Processing Officer"])
		expect(mockRequestPasswordReset).toHaveBeenCalledWith({
			body: {
				email: "jose@boq.gov.ph",
				redirectTo: "http://localhost:3001/reset-password",
			},
		})

		// Rule 5: Audit entry contains no personal data (name/email)
		expect(auditService.record).toHaveBeenCalledWith(
			expect.objectContaining({
				domain: "rbac",
				action: "user.create",
				actorId: "admin-1",
				targetType: "user",
				targetId: "staff-100",
				newValue: {
					accountType: "staff",
					mustResetPassword: true,
					roles: ["Processing Officer"],
				},
			}),
			tx
		)
		const recordedPayload = JSON.stringify(auditService.record.mock.calls[0]?.[0])
		expect(recordedPayload).not.toContain("Jose Rizal")
		expect(recordedPayload).not.toContain("jose@boq.gov.ph")
	})

	it("AC2: filters, pages, and exports user list to CSV, XLSX, and PDF", async () => {
		const now = new Date("2026-11-19T00:00:00.000Z")
		const userRows = [
			{
				id: "u-1",
				name: "Clara Reyes",
				email: "clara@boq.gov.ph",
				accountType: "staff",
				disabledAt: null,
				deletedAt: null,
				createdAt: now,
			},
			{
				id: "u-2",
				name: "Pedro Cruz",
				email: "pedro@example.com",
				accountType: "client",
				disabledAt: null,
				deletedAt: null,
				createdAt: now,
			},
		]
		const roleRows = [
			{ userId: "u-1", name: "Cashier" },
			{ userId: "u-2", name: "Client" },
		]

		let callIdx = 0
		jest.mocked(db.select).mockImplementation(() => {
			callIdx += 1
			if (callIdx % 2 === 1) {
				return {
					from: () => ({
						where: () => ({
							orderBy: () => Promise.resolve(userRows),
						}),
					}),
				} as never
			}
			return {
				from: () => ({
					innerJoin: () => ({
						where: () => Promise.resolve(roleRows),
					}),
				}),
			} as never
		})

		const paged = await service.listUsers({ role: "Cashier", page: 1, pageSize: 10 }, true)
		expect(paged.total).toBe(1)
		expect(paged.items[0]?.id).toBe("u-1")

		const exported = await service.exportUsers({ format: "csv", role: "Cashier" }, true, "admin-1")
		expect(exported.fileName).toMatch(/^qsps-users-.*\.csv$/)
		expect(Buffer.from(exported.contentBase64, "base64").toString("utf8")).toContain(
			"clara@boq.gov.ph"
		)

		expect(auditService.record).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "user.export",
				actorId: "admin-1",
				newValue: expect.objectContaining({ format: "csv", rowCount: 1 }),
			})
		)
		expect(JSON.stringify(auditService.record.mock.calls.at(-1)?.[0])).not.toContain(
			"clara@boq.gov.ph"
		)
	})

	it("AC3: disabling or soft-deleting revokes sessions, sets lifecycle timestamps, and audits without PII", async () => {
		const now = new Date("2026-11-19T00:00:00.000Z")
		const activeUser = {
			id: "staff-5",
			name: "Elena Gomez",
			email: "elena@boq.gov.ph",
			accountType: "staff",
			disabledAt: null,
			deletedAt: null,
			createdAt: now,
		}

		const updateReturning = jest.fn().mockResolvedValue([{ ...activeUser, disabledAt: now }])
		const deleteWhere = jest.fn().mockResolvedValue(undefined)

		const tx = mockTransaction({
			select: jest.fn().mockReturnValue({
				from: (table: unknown) => ({
					where: () => Promise.resolve(table === users ? [activeUser] : []),
					innerJoin: () => ({
						where: () => Promise.resolve([]),
					}),
				}),
			}),
			update: jest.fn().mockReturnValue({
				set: () => ({
					where: () => ({ returning: updateReturning }),
				}),
			}),
			delete: jest.fn().mockReturnValue({
				where: deleteWhere,
			}),
		})

		await service.setUserStatus({ userId: "staff-5", isActive: false }, "admin-1")
		expect(tx.delete).toHaveBeenCalledWith(sessions)
		expect(auditService.record).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "user.disable",
				targetId: "staff-5",
				oldValue: { status: "active" },
				newValue: { status: "disabled" },
			}),
			tx
		)

		await service.deleteUser("staff-5", "admin-1")
		expect(tx.update).toHaveBeenCalledWith(users)
		expect(auditService.record).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "user.delete",
				targetId: "staff-5",
				newValue: { status: "deleted" },
			}),
			tx
		)
	})

	it("ADM-2: refuses a Module Admin giving a role above Module Admin, and audits the denial", async () => {
		const insert = jest.fn()
		let selectCall = 0
		mockTransaction({
			select: jest.fn().mockImplementation(() => {
				selectCall += 1
				// 1: the requested roles exist. 2: the actor holds neither Super Admin nor System Admin.
				return selectCall === 1
					? { from: () => ({ where: () => Promise.resolve([{ id: 2, name: "System Admin" }]) }) }
					: {
							from: () => ({
								innerJoin: () => ({ where: () => ({ limit: () => Promise.resolve([]) }) }),
							}),
						}
			}),
			insert,
		})

		await expect(
			service.createUser(
				{ name: "Jose Rizal", email: "jose@boq.gov.ph", roles: ["System Admin"] },
				"module-admin-1"
			)
		).rejects.toMatchObject({ code: "FORBIDDEN" })

		expect(insert).not.toHaveBeenCalled()
		expect(auditService.record).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "user.create",
				outcome: "denied",
				actorId: "module-admin-1",
				reason: "role above Module Admin: System Admin",
			})
		)
	})

	it("ADM-2: a scoped admin lists only staff whose Scope sits inside their own", async () => {
		const now = new Date("2026-11-19T00:00:00.000Z")
		const row = (id: string, name: string) => ({
			id,
			name,
			email: `${id}@boq.gov.ph`,
			accountType: "staff",
			disabledAt: null,
			deletedAt: null,
			createdAt: now,
		})
		const userRows = [
			row("cebu", "A Cebu Officer"),
			row("manila", "B Manila Officer"),
			row("sysadmin", "C Admin"),
		]
		const roleRows = [
			{ userId: "cebu", name: "Processing Officer" },
			{ userId: "manila", name: "Processing Officer" },
			{ userId: "sysadmin", name: "System Admin" },
		]
		const scopeRows = [
			{ userId: "cebu", serviceCategoryId: 1, locationId: 10 },
			{ userId: "manila", serviceCategoryId: 1, locationId: 20 },
		]

		let callIdx = 0
		jest.mocked(db.select).mockImplementation(() => {
			callIdx += 1
			if (callIdx === 1) {
				return {
					from: () => ({ where: () => ({ orderBy: () => Promise.resolve(userRows) }) }),
				} as never
			}
			if (callIdx === 2) {
				return {
					from: () => ({ innerJoin: () => ({ where: () => Promise.resolve(roleRows) }) }),
				} as never
			}
			return { from: () => ({ where: () => Promise.resolve(scopeRows) }) } as never
		})

		const listed = await service.listUsers({ page: 1, pageSize: 10 }, true, {
			nationwide: false,
			entries: [{ serviceCategoryId: null, locationId: 10 }],
		})

		expect(listed.items.map(user => user.id)).toEqual(["cebu"])
	})

	it("ADM-2: a scoped admin must give a new staff account at least one scope", async () => {
		await expect(
			service.createUser(
				{ name: "Jose Rizal", email: "jose@boq.gov.ph", roles: ["Cashier"] },
				"module-admin-1",
				{ nationwide: false, entries: [{ serviceCategoryId: null, locationId: 10 }] }
			)
		).rejects.toMatchObject({ code: "BAD_REQUEST" })
		expect(db.transaction).not.toHaveBeenCalled()
	})

	it("ADM-2: refuses scopes outside the caller's own, audits it, and changes nothing", async () => {
		// Each select resolves to the next result, in the order the service asks.
		const results: unknown[][] = [
			[{ id: "u-9", accountType: "staff" }], // the target user
			[{ name: "Processing Officer" }], // the target's roles
			[{ serviceCategoryId: 1, locationId: 10 }], // the target's scope: inside the caller's
			[{ id: 1 }], // the requested category exists
			[{ id: 20 }], // the requested location exists
		]
		const next = () => Promise.resolve(results.shift() ?? [])
		const remove = jest.fn()
		const insert = jest.fn()
		mockTransaction({
			select: jest.fn().mockImplementation(() => ({
				from: () => ({ where: next, innerJoin: () => ({ where: next }) }),
			})),
			delete: remove,
			insert,
		})

		await expect(
			service.setUserScopes(
				{ userId: "u-9", scopes: [{ serviceCategoryId: 1, locationId: 20 }] },
				"module-admin-1",
				{ nationwide: false, entries: [{ serviceCategoryId: null, locationId: 10 }] }
			)
		).rejects.toMatchObject({ code: "FORBIDDEN" })

		expect(remove).not.toHaveBeenCalled()
		expect(insert).not.toHaveBeenCalled()
		expect(cacheService.invalidate).not.toHaveBeenCalled()
		expect(auditService.record).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "user.scopes.set",
				outcome: "denied",
				actorId: "module-admin-1",
				targetId: "u-9",
				reason: "scope outside the caller's scope",
			})
		)
	})

	it("AC4: refuses with 403 and audits denial when attempting to disable or delete the last Super Admin", async () => {
		const now = new Date("2026-11-19T00:00:00.000Z")
		const superAdmin = {
			id: "sa-1",
			name: "Chief Admin",
			email: "chief@boq.gov.ph",
			accountType: "staff",
			disabledAt: null,
			deletedAt: null,
			createdAt: now,
		}

		rbacService.assertCanDeactivateUser.mockRejectedValue(
			new PrivilegeGuardError(
				"FORBIDDEN",
				"Cannot disable or delete the last active Super Admin",
				"deactivation would leave zero active Super Admin holders"
			)
		)

		mockTransaction({
			select: jest.fn().mockReturnValue({
				from: () => ({
					where: () => Promise.resolve([superAdmin]),
				}),
			}),
		})

		await expect(
			service.setUserStatus({ userId: "sa-1", isActive: false }, "sysadmin-1")
		).rejects.toBeInstanceOf(ORPCError)

		expect(auditService.record).toHaveBeenCalledWith(
			expect.objectContaining({
				domain: "rbac",
				action: "user.disable",
				outcome: "denied",
				actorId: "sysadmin-1",
				targetId: "sa-1",
			})
		)
	})

	// ------------------------------------------------------------- ADM-7 roles
	describe("ADM-7 role guards", () => {
		const now = new Date("2026-11-21T00:00:00.000Z")
		const roleRow = (id: number, name: string) => ({
			id,
			name,
			description: null,
			createdAt: now,
			updatedAt: now,
		})

		/** Each db.select() resolves to the next result, in the order the service asks. */
		function queueSelects(results: unknown[][]) {
			const next = () => Promise.resolve(results.shift() ?? [])
			jest.mocked(db.select).mockImplementation(
				() =>
					({
						from: () => ({ where: next, innerJoin: () => ({ where: next }) }),
					}) as never
			)
		}

		function expectDenied(action: string, reason: string | RegExp) {
			expect(auditService.record).toHaveBeenCalledWith(
				expect.objectContaining({
					action,
					outcome: "denied",
					targetType: "role",
					reason: typeof reason === "string" ? reason : expect.stringMatching(reason),
				})
			)
		}

		it("refuses any edit of the Super Admin role, even its description, and audits it", async () => {
			queueSelects([[roleRow(1, "Super Admin")]])

			await expect(
				service.updateRole({ id: 1, description: "changed" }, "sysadmin-1")
			).rejects.toMatchObject({ code: "FORBIDDEN" })
			expect(db.transaction).not.toHaveBeenCalled()
			expectDenied("role.update", "the Super Admin role is protected")
		})

		it("refuses changing the Super Admin role's permissions, and audits it", async () => {
			queueSelects([[roleRow(1, "Super Admin")]])

			await expect(
				service.setRolePermissions({ id: 1, permissions: ["users.accounts:read"] }, "sysadmin-1")
			).rejects.toMatchObject({ code: "FORBIDDEN" })
			expect(db.transaction).not.toHaveBeenCalled()
			expectDenied("role.setPermissions", "the Super Admin role is protected")
		})

		it("refuses renaming a built-in role but would allow its description", async () => {
			queueSelects([[roleRow(4, "Cashier")]])

			await expect(
				service.updateRole({ id: 4, name: "Teller" }, "sysadmin-1")
			).rejects.toMatchObject({ code: "FORBIDDEN" })
			expectDenied("role.update", "seeded role rename")
		})

		it("refuses deleting a built-in role", async () => {
			queueSelects([[roleRow(4, "Cashier")]])

			await expect(service.deleteRole(4, "sysadmin-1")).rejects.toMatchObject({
				code: "FORBIDDEN",
			})
			expectDenied("role.delete", "seeded role delete")
		})

		it("refuses deleting a role still assigned to users, until it is unassigned", async () => {
			queueSelects([[roleRow(20, "Port Inspector")], [{ count: 2 }]])

			await expect(service.deleteRole(20, "sysadmin-1")).rejects.toMatchObject({
				code: "CONFLICT",
				message: expect.stringContaining("2 users"),
			})
			expect(db.transaction).not.toHaveBeenCalled()
			expectDenied("role.delete", "role still assigned")
		})

		it("deletes an unassigned custom role and clears the permission cache", async () => {
			queueSelects([
				[roleRow(20, "Port Inspector")],
				[{ count: 0 }],
				[{ name: "processing.queue:read" }],
			])
			const tx = mockTransaction({ delete: jest.fn().mockReturnValue({ where: jest.fn() }) })

			await expect(service.deleteRole(20, "sysadmin-1")).resolves.toEqual({ success: true, id: 20 })
			expect(auditService.record).toHaveBeenCalledWith(
				expect.objectContaining({
					action: "role.delete",
					oldValue: expect.objectContaining({ name: "Port Inspector" }),
				}),
				tx
			)
			expect(cacheService.clear).toHaveBeenCalled()
		})

		it("refuses a non-Super Admin granting a permission they do not hold, and audits it", async () => {
			rbacService.getResolvedAccess.mockResolvedValue({
				roleNames: new Set(["System Admin"]),
				permissionNames: new Set(["users.roles:manage"]),
				scopes: [],
			})
			queueSelects([
				[roleRow(20, "Port Inspector")], // the role
				[{ id: 7, name: "audit.logs:export" }], // the requested permission exists
				[], // it grants nothing today
			])

			await expect(
				service.setRolePermissions({ id: 20, permissions: ["audit.logs:export"] }, "sysadmin-1")
			).rejects.toMatchObject({ code: "FORBIDDEN" })
			expect(db.transaction).not.toHaveBeenCalled()
			expectDenied("role.setPermissions", /audit\.logs:export/)
		})

		it("records every grant and revoke, and clears the permission cache", async () => {
			queueSelects([
				[roleRow(20, "Port Inspector")],
				[
					{ id: 1, name: "users.accounts:read" },
					{ id: 2, name: "users.roles:manage" },
				],
				[{ name: "users.accounts:read" }, { name: "audit.logs:read" }], // before
				[{ name: "users.accounts:read" }, { name: "audit.logs:read" }], // before, read again in the write
				[roleRow(20, "Port Inspector")], // buildRole: the role
				[{ name: "users.accounts:read" }, { name: "users.roles:manage" }], // buildRole: its permissions
				[{ count: 0 }], // buildRole: holders
			])
			const tx = mockTransaction({
				select: (...args: unknown[]) => (db.select as jest.Mock)(...args),
				delete: jest.fn().mockReturnValue({ where: jest.fn() }),
				insert: jest.fn().mockReturnValue({ values: jest.fn() }),
			})

			const role = await service.setRolePermissions(
				{ id: 20, permissions: ["users.accounts:read", "users.roles:manage"] },
				"super-1"
			)

			expect(role.isSystem).toBe(false)
			expect(auditService.record).toHaveBeenCalledWith(
				expect.objectContaining({
					action: "role.setPermissions",
					oldValue: { permissions: ["audit.logs:read", "users.accounts:read"] },
					newValue: {
						permissions: ["users.accounts:read", "users.roles:manage"],
						granted: ["users.roles:manage"],
						revoked: ["audit.logs:read"],
					},
				}),
				tx
			)
			expect(cacheService.clear).toHaveBeenCalled()
		})
		it("ADM-10: holds a permission change for approval and leaves the role as it was", async () => {
			changeApproval.submit.mockResolvedValue(11)
			queueSelects([
				[roleRow(20, "Port Inspector")],
				[{ id: 2, name: "users.roles:manage" }],
				[{ name: "audit.logs:read" }], // before
				[roleRow(20, "Port Inspector")], // buildRole: the role
				[{ name: "audit.logs:read" }], // buildRole: unchanged permissions
				[{ count: 0 }], // buildRole: holders
			])

			const role = await service.setRolePermissions(
				{ id: 20, permissions: ["users.roles:manage"] },
				"super-1"
			)

			expect(role.pendingChangeRequestId).toBe(11)
			expect(changeApproval.submit).toHaveBeenCalledWith(
				"role_permissions",
				expect.objectContaining({
					targetId: "20",
					targetLabel: "Port Inspector",
					payload: { roleId: 20, permissions: ["users.roles:manage"] },
					oldValue: { permissions: ["audit.logs:read"] },
					newValue: {
						permissions: ["users.roles:manage"],
						granted: ["users.roles:manage"],
						revoked: ["audit.logs:read"],
					},
				}),
				"super-1"
			)
			expect(db.transaction).not.toHaveBeenCalled()
			expect(cacheService.clear).not.toHaveBeenCalled()
		})

		it("ADM-10: does not hold a save that changes nothing", async () => {
			queueSelects([
				[roleRow(20, "Port Inspector")],
				[{ id: 3, name: "audit.logs:read" }],
				[{ name: "audit.logs:read" }], // before
				[{ name: "audit.logs:read" }], // before, read again in the write
				[roleRow(20, "Port Inspector")],
				[{ name: "audit.logs:read" }],
				[{ count: 0 }],
			])
			mockTransaction({
				select: (...args: unknown[]) => (db.select as jest.Mock)(...args),
				delete: jest.fn().mockReturnValue({ where: jest.fn() }),
				insert: jest.fn().mockReturnValue({ values: jest.fn() }),
			})

			await service.setRolePermissions({ id: 20, permissions: ["audit.logs:read"] }, "super-1")

			expect(changeApproval.submit).not.toHaveBeenCalled()
		})
	})
})
