import type { Metadata } from "next"

import { PublicPrivacyNotice } from "@/features/auth/privacy-notice/components/public-privacy-notice"

export const metadata: Metadata = {
	title: "Privacy Notice",
	description: "How the Bureau of Quarantine handles your personal data.",
}

/**
 * The address the Google Play and App Store listings give as the privacy
 * policy (MOB-6). No sign-in.
 */
export default function PrivacyPage() {
	return <PublicPrivacyNotice />
}
