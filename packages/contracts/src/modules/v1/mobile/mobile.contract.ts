import { oc } from "@orpc/contract"

import { MobileMinVersionSchema } from "./mobile.schema.js"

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
}
