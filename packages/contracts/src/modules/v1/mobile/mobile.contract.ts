import { oc } from "@orpc/contract"

import { DemoModeStatusSchema, MobileMinVersionSchema } from "./mobile.schema.js"

export const mobileContract = {
	minVersion: oc
		.route({
			method: "GET",
			path: "/mobile/min-version",
			summary: "Oldest mobile app build that may still be used",
			description:
				"Public, no session: an app that is too old may not be able to sign in. The oldest build number allowed on Android and on iOS, and the store link to update from (null when not set). Changed through PUT /v1/policies (the mobile.* keys). The app lets the user in when this cannot be reached. Rate limited.",
			tags: ["Mobile"],
		})
		.output(MobileMinVersionSchema),
	demoMode: oc
		.route({
			method: "GET",
			path: "/mobile/demo-mode",
			summary: "Whether this deployment runs in demo mode",
			description:
				"Public, no session (RON-290). `demoMode` is true while DEMO_MODE is on: payments, settlement files and SMS are simulated and every simulated record is flagged. Web, kiosk and mobile show `demoBannerText` as a banner while it is true. Read by the web app and the kiosk too.",
			tags: ["Mobile"],
		})
		.output(DemoModeStatusSchema),
}
