import { AuthLayout, SignInForm } from "../../_parts/auth"

export default function Page() {
	return (
		<AuthLayout>
			<SignInForm state="default" />
		</AuthLayout>
	)
}
