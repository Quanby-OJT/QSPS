import type { Metadata } from "next"
import Link from "next/link"

export const metadata: Metadata = { title: "Delete your account" }

/** AUTH-5: public page for the app stores, explaining how to delete a QSPS account. */
export default function AccountDeletionPage() {
	return (
		<div className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-12">
			<h1 className="text-2xl font-extrabold tracking-tight">Delete your QSPS account</h1>
			<p>You can delete your account yourself:</p>
			<ol className="list-decimal space-y-1 pl-6">
				<li>
					In the QSPS app, open Settings, then Delete account. On the website, sign in and open
					Account, then Delete account.
				</li>
				<li>
					Enter your password, or sign in again with your text message code if your account has no
					password.
				</li>
				<li>Type DELETE and confirm.</li>
			</ol>
			<p>
				Deleting your account signs you out everywhere and removes your name, email, mobile number,
				birth date, nationality and gender.
			</p>
			<p>
				Your bookings, payments, receipts and issued documents are government records. They are
				kept, without your personal details, for as long as the Bureau of Quarantine requires.
			</p>
			<p>
				If you cannot sign in, contact the help desk through the{" "}
				<Link href="/help" className="underline">
					Help
				</Link>{" "}
				page.
			</p>
		</div>
	)
}
