import { oc } from "@orpc/contract"

import {
	DemoCheckoutCompleteSchema,
	DemoCheckoutQuerySchema,
	DemoCheckoutResultSchema,
	DemoCheckoutSchema,
} from "./demo-checkout.schema.js"

/**
 * RON-285 / RON-286: the mock checkout of the demo gateways. Public: the
 * client's browser arrives from the gateway link without a session (the
 * mobile app opens it in an external browser). Trust comes from the
 * gateway's signature on the link. Both routes answer 404 while DEMO_MODE is off.
 */
export const demoCheckoutContract = {
	get: oc
		.route({
			method: "GET",
			path: "/demo/checkout/{providerCode}/{transactionNumber}",
			summary: "Read a demo checkout",
			description:
				"Demo only (DEMO_MODE). The brand, amount, booking Reference Number and status behind a signed demo-gateway checkout link. 404 when demo mode is off, the link signature is wrong, or the payment does not exist.",
			tags: ["Demo"],
		})
		.input(DemoCheckoutQuerySchema)
		.output(DemoCheckoutSchema),
	complete: oc
		.route({
			method: "POST",
			path: "/demo/checkout/{providerCode}/{transactionNumber}/complete",
			summary: "Finish a demo checkout",
			description:
				"Demo only (DEMO_MODE). Success, Failure, Cancel or Timeout: the demo gateway signs the matching notification and it goes through the normal notification path (signature check, de-duplication, confirm). Returns the payment status and where to send the browser. 404 when demo mode is off or the link signature is wrong.",
			tags: ["Demo"],
		})
		.input(DemoCheckoutCompleteSchema)
		.output(DemoCheckoutResultSchema),
}
