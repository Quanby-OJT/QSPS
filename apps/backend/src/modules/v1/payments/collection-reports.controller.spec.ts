import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"

import {
	CollectionReportsController,
	MyCollectionsController,
} from "./collection-reports.controller"

jest.mock("@orpc/nest", () => ({
	Implement: () => () => undefined,
}))
jest.mock("@orpc/server", () => ({
	implement: jest.fn(() => ({ handler: jest.fn() })),
	ORPCError: class ORPCError extends Error {},
}))
jest.mock("@thallesp/nestjs-better-auth", () => ({
	Session: () => () => undefined,
}))
jest.mock("@repo/contracts", () => ({
	CollectionReportExportSchema: { safeParse: jest.fn() },
}))
jest.mock("@/config/api-versions.config", () => ({
	v1: {
		myCollections: { open: {}, list: {}, close: {}, get: {}, uploadSlip: {}, recordDeposit: {} },
		collectionReports: { overview: {}, get: {}, verify: {} },
	},
}))
jest.mock("@/common/scope/scope.service", () => ({ ScopeService: jest.fn() }))
jest.mock("./collection-reports.service", () => ({ CollectionReportService: jest.fn() }))

describe("Collection report controllers (PAY-10)", () => {
	// RbacGuard reads this metadata: 403 plus a denied audit entry without the key.
	const required = (handler: (...args: never[]) => unknown) =>
		Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, handler) as unknown

	it("needs payments.onsite:collect for the officer's own collections", () => {
		const officer = MyCollectionsController.prototype
		for (const handler of [
			officer.open,
			officer.list,
			officer.close,
			officer.get,
			officer.uploadSlip,
			officer.recordDeposit,
			officer.export,
			officer.slip,
		]) {
			expect(required(handler)).toEqual(["payments.onsite:collect"])
		}
	})

	it("needs payments.deposits:verify for the supervisor's list, report, verify and exports", () => {
		const supervisor = CollectionReportsController.prototype
		for (const handler of [
			supervisor.overview,
			supervisor.get,
			supervisor.verify,
			supervisor.export,
			supervisor.slip,
		]) {
			expect(required(handler)).toEqual(["payments.deposits:verify"])
		}
	})
})
