import type { Metadata } from "next"

import { DeleteAccountCard } from "@/features/auth/account-deletion/components/delete-account-card"
import { ProfileInformationCard } from "@/features/auth/account-profile/components/profile-information-card"
import { SmsSettings } from "@/features/auth/two-factor/components/sms-settings"
import { getAccess } from "@/features/dashboard/server/get-access"

export const metadata: Metadata = { title: "Account" }

/** Who may edit their own profile here; everyone else sees it read-only (RON-295). */
const PROFILE_PERMISSION = "account.profile:manage"

/** Account settings: profile (RON-295), mobile number and text messages (NTF-2), deletion (AUTH-5). */
export default async function AccountPage() {
	// Cached for the request: the protected layout has already read it.
	const access = await getAccess()
	const canEditProfile = (access.permissions as readonly string[]).includes(PROFILE_PERMISSION)

	return (
		<div className="flex flex-col gap-6">
			<div className="flex flex-col gap-1.5">
				<span aria-hidden="true" className="bg-gold h-[3px] w-10" />
				<h1 className="text-2xl font-extrabold tracking-tight">Account</h1>
				<p className="text-muted-foreground">
					Your profile, mobile number, text message settings, and deleting your account.
				</p>
			</div>
			<ProfileInformationCard canEdit={canEditProfile} />
			<SmsSettings />
			<DeleteAccountCard />
		</div>
	)
}
