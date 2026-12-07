import { SecurityLockIcon } from "@hugeicons/core-free-icons"

import { PRIVACY_NOTICE_VERSION } from "@repo/contracts"

import { GoldDoubleRule } from "@/core/components/gold-double-rule"
import { PageHeader } from "@/core/components/page-header"

import { PRIVACY_NOTICE_TEXT } from "../lib/privacy-notice"

/**
 * MOB-6: the Privacy Notice as a page anyone can read without signing in.
 * Google Play and the App Store each need a public privacy policy address, and
 * `/privacy-notice` cannot be it: that page is the sign-in prompt, and it
 * redirects visitors who are not signed in. The wording is the same
 * `PRIVACY_NOTICE_TEXT` the app and the web show at registration, so there is
 * one text to keep right.
 */
export function PublicPrivacyNotice() {
	return (
		<article className="flex w-full flex-col gap-4">
			<PageHeader
				icon={SecurityLockIcon}
				title="Privacy Notice"
				description="How the Bureau of Quarantine handles your personal data."
			/>
			<GoldDoubleRule />
			<p className="leading-relaxed">{PRIVACY_NOTICE_TEXT}</p>
			<p className="text-muted-foreground text-sm">Version {PRIVACY_NOTICE_VERSION}</p>
		</article>
	)
}
