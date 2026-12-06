import { oc } from "@orpc/contract"

import {
	AcceptPrivacyNoticeSchema,
	AccountDeletionInfoSchema,
	ClientProfileSchema,
	DeleteAccountResultSchema,
	DeleteAccountSchema,
	DeviceTokenResultSchema,
	MePermissionsSchema,
	RegisterDeviceTokenSchema,
	RemoveDeviceTokenSchema,
	RequestSmsCodeSchema,
	SmsCodeSentSchema,
	SmsSettingsSchema,
	UpdateClientProfileSchema,
	UpdateSmsPreferencesSchema,
	VerifySmsCodeSchema,
} from "./me.schema.js"

export const meContract = {
	permissions: oc
		.route({
			method: "GET",
			path: "/me/permissions",
			summary: "Get current user permissions",
			description: "Return the current user's role names and effective permission names.",
			tags: ["Me"],
		})
		.output(MePermissionsSchema),

	profile: oc
		.route({
			method: "GET",
			path: "/me/profile",
			summary: "Get my profile",
			description: "Return the signed-in user's profile and whether it is complete.",
			tags: ["Me"],
		})
		.output(ClientProfileSchema),

	updateProfile: oc
		.route({
			method: "PUT",
			path: "/me/profile",
			summary: "Complete or update my profile",
			description:
				"Save the signed-in user's own name, birth date, nationality, gender and mobile number. Mobile is required to complete the profile and may be left out afterwards to keep the saved number. The first complete save opens the portal. Email, role, status and ids cannot be changed: any other key is refused with 400. A save that changes nothing writes nothing; otherwise one audit entry (`user.profile.update`, or `user.profile.complete` the first time) records the changed fields before and after. Requires `account.profile:manage`.",
			tags: ["Me"],
		})
		.input(UpdateClientProfileSchema)
		.output(ClientProfileSchema),

	acceptPrivacyNotice: oc
		.route({
			method: "POST",
			path: "/me/privacy-notice",
			summary: "Accept the current Privacy Notice",
			description:
				"Records that the signed-in user accepted the Privacy Notice version now shown, and when. Asked at sign-in when there is no consent on record or the notice is newer than the one accepted (PRC-2b). Needs only a session.",
			tags: ["Me"],
		})
		.input(AcceptPrivacyNoticeSchema)
		.output(ClientProfileSchema),

	smsSettings: oc
		.route({
			method: "GET",
			path: "/me/sms",
			summary: "Get my mobile and SMS settings",
			description:
				"The mobile number, whether it is verified, SMS notifications on or off, and where sign-in codes go (NTF-2). Requires `account.profile:manage`.",
			tags: ["Me"],
		})
		.output(SmsSettingsSchema),

	requestSmsCode: oc
		.route({
			method: "POST",
			path: "/me/sms/request-code",
			summary: "Text a verification code to a mobile number",
			description:
				"Sends a 6-digit code, valid for 5 minutes. At most three sends per number and per account in 15 minutes. Requires `account.profile:manage`.",
			tags: ["Me"],
		})
		.input(RequestSmsCodeSchema)
		.output(SmsCodeSentSchema),

	verifySmsCode: oc
		.route({
			method: "POST",
			path: "/me/sms/verify-code",
			summary: "Verify my mobile number",
			description:
				"Checks the code once. A correct code verifies the number; a new number turns SMS notifications off. Requires `account.profile:manage`.",
			tags: ["Me"],
		})
		.input(VerifySmsCodeSchema)
		.output(SmsSettingsSchema),

	updateSmsPreferences: oc
		.route({
			method: "PUT",
			path: "/me/sms/preferences",
			summary: "Save my SMS preferences",
			description:
				"Turns SMS notifications on or off and chooses where sign-in codes go. Both need a verified number; changing the code channel needs the password. Requires `account.profile:manage`.",
			tags: ["Me"],
		})
		.input(UpdateSmsPreferencesSchema)
		.output(SmsSettingsSchema),

	registerDeviceToken: oc
		.route({
			method: "POST",
			path: "/me/device-tokens",
			summary: "Register this phone for push notifications",
			description:
				"Saves the phone's push token for the signed-in user (MOB-5). Registering a token that another account used moves it to this account. Requires `account.profile:manage`.",
			tags: ["Me"],
		})
		.input(RegisterDeviceTokenSchema)
		.output(DeviceTokenResultSchema),

	removeDeviceToken: oc
		.route({
			method: "POST",
			path: "/me/device-tokens/remove",
			summary: "Stop push notifications to this phone",
			description:
				"Removes the phone's push token from the signed-in user, on sign-out or when push is turned off (MOB-5). A token that is not registered to this user is ignored. Requires `account.profile:manage`.",
			tags: ["Me"],
		})
		.input(RemoveDeviceTokenSchema)
		.output(DeviceTokenResultSchema),

	accountDeletionInfo: oc
		.route({
			method: "GET",
			path: "/me/account/deletion",
			summary: "What deleting my account needs",
			description:
				"AUTH-5. Whether the caller may delete their own account, whether the password is needed, and how recent the sign-in must be otherwise. Requires `account.profile:manage`.",
			tags: ["Me"],
		})
		.output(AccountDeletionInfoSchema),

	deleteAccount: oc
		.route({
			method: "POST",
			path: "/me/account/delete",
			summary: "Delete my account",
			description:
				"AUTH-5. Disables sign-in and removes the caller's personal details, keeping bookings, payments, receipts and documents. Needs the password when the account has one, otherwise a sign-in within the last 10 minutes. Refused while a booking is active or a refund request is open. Staff accounts cannot use it. Requires `account.profile:manage`.",
			tags: ["Me"],
		})
		.input(DeleteAccountSchema)
		.output(DeleteAccountResultSchema),
}
