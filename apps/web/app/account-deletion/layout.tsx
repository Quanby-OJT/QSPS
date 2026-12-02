import { PublicShell } from "@/core/components/public-shell"

/** How to delete an account (AUTH-5): open to anyone, for the app store listings. */
export default function AccountDeletionLayout({ children }: { children: React.ReactNode }) {
	return <PublicShell>{children}</PublicShell>
}
