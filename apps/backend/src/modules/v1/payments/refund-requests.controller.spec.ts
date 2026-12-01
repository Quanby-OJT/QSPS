import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"

import { RefundRequestsController } from "./refund-requests.controller"

jest.mock("@orpc/nest", () => ({
	Implement: () => () => undefined,
}))
jest.mock("@orpc/server", () => ({
	implement: jest.fn(() => ({ handler: jest.fn() })),
}))
jest.mock("@thallesp/nestjs-better-auth", () => ({
	Session: () => () => undefined,
}))
jest.mock("@/config/api-versions.config", () => ({
	v1: { refundRequests: { list: {}, file: {}, decide: {}, settle: {} } },
}))
jest.mock("./refund-requests.service", () => ({
	RefundRequestService: jest.fn(),
}))

describe("RefundRequestsController permissions (PAY-7)", () => {
	// RbacGuard reads this metadata: 403 plus a denied audit entry without the key.
	const required = (handler: (...args: never[]) => unknown) =>
		Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, handler) as unknown

	it("needs payments.transactions:read to see the requests", () => {
		expect(required(RefundRequestsController.prototype.list)).toEqual([
			"payments.transactions:read",
		])
	})

	it("needs payments.refunds:request to file one", () => {
		expect(required(RefundRequestsController.prototype.file)).toEqual(["payments.refunds:request"])
	})

	it("needs payments.refunds:approve to approve, reject or settle", () => {
		expect(required(RefundRequestsController.prototype.decide)).toEqual([
			"payments.refunds:approve",
		])
		expect(required(RefundRequestsController.prototype.settle)).toEqual([
			"payments.refunds:approve",
		])
	})
})
