import { PublicShell } from "@/core/components/public-shell"

/** The Privacy Notice (MOB-6): open to anyone, signed in or not. */
export default function PrivacyLayout({ children }: { children: React.ReactNode }) {
	return <PublicShell>{children}</PublicShell>
}
