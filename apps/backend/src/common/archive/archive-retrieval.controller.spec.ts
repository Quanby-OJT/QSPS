import { REQUIRED_PERMISSIONS_KEY } from "@/shared/decorators/require-permissions.decorator"

import { ArchiveRetrievalController } from "./archive-retrieval.controller"

jest.mock("@orpc/nest", () => ({ Implement: () => () => undefined }))
jest.mock("@orpc/server", () => ({ implement: jest.fn() }))
jest.mock("@/config/api-versions.config", () => ({ v1: { archive: {} } }))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("./archive-retrieval.service", () => ({ ArchiveRetrievalService: jest.fn() }))

describe("ArchiveRetrievalController (RON-244)", () => {
	const required = (handler: keyof ArchiveRetrievalController) =>
		Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, ArchiveRetrievalController.prototype[handler])

	it("searches with the existing audit.logs:read key", () => {
		expect(required("notifications")).toEqual(["audit.logs:read"])
		expect(required("paymentEvents")).toEqual(["audit.logs:read"])
	})

	it("exports with the existing audit.logs:export key", () => {
		expect(required("exportCsv")).toEqual(["audit.logs:export"])
	})
})
