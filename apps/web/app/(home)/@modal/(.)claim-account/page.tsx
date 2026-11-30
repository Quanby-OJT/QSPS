import { AuthModal } from "@/features/auth/components/auth-modal"
import { ForgotPasswordForm } from "@/features/auth/forgot-password/components/forgot-password-form"

/**
 * MIG-2: /claim-account opened from the sign-in panel: the form replaces it in
 * the same panel (UI-1). Opening /claim-account directly still shows the
 * full page.
 */
export default function ForgotPasswordModal() {
	return (
		<AuthModal route="/claim-account" title="Claim your account">
			<ForgotPasswordForm variant="claim" />
		</AuthModal>
	)
}
