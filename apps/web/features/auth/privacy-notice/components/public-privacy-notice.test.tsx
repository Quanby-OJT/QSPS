import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { PRIVACY_NOTICE_VERSION } from "@repo/contracts"

import { PRIVACY_NOTICE_TEXT } from "../lib/privacy-notice"
import { PublicPrivacyNotice } from "./public-privacy-notice"

describe("PublicPrivacyNotice (MOB-6)", () => {
	it("shows the same Privacy Notice wording the sign-in prompt shows", () => {
		render(<PublicPrivacyNotice />)

		expect(screen.getByRole("heading", { name: "Privacy Notice" })).toBeTruthy()
		expect(screen.getByText(PRIVACY_NOTICE_TEXT)).toBeTruthy()
	})

	it("says which version of the notice it is", () => {
		render(<PublicPrivacyNotice />)

		expect(screen.getByText(`Version ${PRIVACY_NOTICE_VERSION}`)).toBeTruthy()
	})
})
