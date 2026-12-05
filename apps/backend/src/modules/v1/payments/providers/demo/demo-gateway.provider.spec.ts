import { describePaymentProviderContract } from "../payment-provider.contract-spec"
import {
	DEMO_BRAND_KEYS,
	DEMO_SIGNATURE_HEADER,
	DemoGatewayProvider,
	signDemo,
	type DemoBrand,
} from "./demo-gateway.provider"

const SECRET = "demo-test-secret"
const NOW = new Date("2026-12-05T20:30:00.000Z") // 6 Dec in Manila
const checkoutInput = {
	paymentId: 7,
	referenceNumber: "QSPS-261206-AB12CD",
	amountCentavos: 151500,
	description: "QSPS booking QSPS-261206-AB12CD",
	returnUrl: "http://localhost:3001/payments/return?paymentId=7",
	notifyUrl: "http://localhost:3000/api/v1/payments/notifications/demo-gcash",
}

function make(brand: DemoBrand = "gcash") {
	return new DemoGatewayProvider({
		brand,
		secret: SECRET,
		webBaseUrl: "http://localhost:3001/",
		now: () => NOW,
	})
}

// RON-285 AC8 / RON-286 AC5: every demo brand passes the shared gateway contract.
for (const brand of DEMO_BRAND_KEYS) {
	describePaymentProviderContract(`demo-${brand}`, () => ({
		provider: make(brand),
		signedNotification: ({ eventId, providerReference, status, amountCentavos }) => {
			const rawBody = JSON.stringify({
				eventId,
				reference: providerReference,
				status,
				amountCentavos,
			})
			return { headers: { [DEMO_SIGNATURE_HEADER]: signDemo(SECRET, rawBody) }, rawBody }
		},
	}))
}

describe("DemoGatewayProvider (RON-285, RON-286)", () => {
	it.each([
		["gcash", "demo-gcash", "GC", "GCash"],
		["maya", "demo-maya", "MY", "Maya"],
		["card", "demo-card", "CD", "Credit/Debit Card"],
		["linkbiz", "demo-linkbiz", "LB", "Landbank Link.Biz"],
	] as const)("brands %s as %s with %s- numbers", async (brand, code, prefix, brandName) => {
		const provider = make(brand)
		const session = await provider.createCheckout(checkoutInput)

		expect(provider.code).toBe(code)
		expect(provider.isSimulated).toBe(true)
		expect(provider.display).toMatchObject({
			brand,
			brandName,
			colorHint: expect.stringMatching(/^#[0-9a-f]{6}$/),
		})
		expect(session.providerReference).toMatch(new RegExp(`^${prefix}-261206-[0-9A-Z]{8}$`))
	})

	it("sends the client to the signed mock checkout page in the web app", async () => {
		const provider = make()
		const session = await provider.createCheckout(checkoutInput)
		const url = new URL(session.checkoutUrl)

		expect(url.origin).toBe("http://localhost:3001")
		expect(url.pathname).toBe(`/demo-checkout/demo-gcash/${session.providerReference}`)
		expect(url.searchParams.get("return")).toBe(checkoutInput.returnUrl)
		const sig = url.searchParams.get("sig") ?? ""
		expect(
			provider.simulator.verifyCheckoutLink(session.providerReference, checkoutInput.returnUrl, sig)
		).toBe(true)
		// A swapped return address or another transaction does not verify.
		expect(
			provider.simulator.verifyCheckoutLink(
				session.providerReference,
				"https://evil.example.test/",
				sig
			)
		).toBe(false)
		expect(
			provider.simulator.verifyCheckoutLink("GC-261206-AAAAAAAA", checkoutInput.returnUrl, sig)
		).toBe(false)
	})

	it("does not accept another brand's checkout link", async () => {
		const gcash = make("gcash")
		const session = await gcash.createCheckout(checkoutInput)
		const sig = new URL(session.checkoutUrl).searchParams.get("sig") ?? ""

		expect(
			make("maya").simulator.verifyCheckoutLink(
				session.providerReference,
				checkoutInput.returnUrl,
				sig
			)
		).toBe(false)
	})

	it.each([
		["success", "succeeded"],
		["failure", "failed"],
		["cancel", "failed"],
		["timeout", "expired"],
	] as const)(
		"signs a %s outcome as %s, and reads its own notification back",
		async (outcome, status) => {
			const provider = make()
			const { providerReference } = await provider.createCheckout(checkoutInput)
			const notification = provider.simulator.notificationFor({
				providerReference,
				outcome,
				amountCentavos: 151500,
			})
			const parsed = provider.parseNotification(notification)

			expect(parsed).toMatchObject({
				providerReference,
				status,
				amountCentavos: 151500,
				signatureValid: true,
				eventId: `demo-gcash:${providerReference}:${outcome}`,
			})
			await expect(provider.queryStatus(providerReference)).resolves.toEqual({
				status,
				amountCentavos: 151500,
			})
		}
	)

	it("gives the same event id to a repeated outcome, so a redelivery is a duplicate", async () => {
		const provider = make()
		const input = {
			providerReference: "GC-261206-AAAAAAAA",
			outcome: "success" as const,
			amountCentavos: 1,
		}

		expect(provider.simulator.notificationFor(input).rawBody).toBe(
			provider.simulator.notificationFor(input).rawBody
		)
	})

	it("refuses a notification signed with another secret", () => {
		const provider = make()
		const other = new DemoGatewayProvider({
			brand: "gcash",
			secret: "another-secret",
			webBaseUrl: "http://x",
		})
		const forged = other.simulator.notificationFor({
			providerReference: "GC-261206-AAAAAAAA",
			outcome: "success",
			amountCentavos: 1,
		})

		expect(provider.parseNotification(forged).signatureValid).toBe(false)
	})
})
