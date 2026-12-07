"use client"

import { useState } from "react"
import Link from "next/link"
import { useForm } from "@tanstack/react-form"

import { Alert } from "@/core/components/ui/alert"
import { Button, buttonVariants } from "@/core/components/ui/button"
import { Card, CardContent } from "@/core/components/ui/card"
import {
	Field,
	FieldDescription,
	FieldError,
	FieldGroup,
	FieldLabel,
} from "@/core/components/ui/field"
import { Input } from "@/core/components/ui/input"
import { useRateLimitCountdown } from "@/core/hooks/use-rate-limit-countdown"
import { parseRateLimitError } from "@/core/lib/rate-limit-utils"
import { cn } from "@/core/lib/utils"
import { useCaptcha } from "@/features/auth/captcha/captcha"
import {
	FormErrorSummary,
	summarizeFieldErrors,
} from "@/features/auth/components/form-error-summary"
import { RateLimitBanner } from "@/features/auth/components/rate-limit-banner"

import { useForgotPasswordMutation } from "../api/forgot-password.hooks"
import { ForgotPasswordSchema } from "../api/forgot-password.schema"

const SUMMARY_LABELS = { email: "Email" }

interface ForgotPasswordFormProps extends React.ComponentProps<"div"> {
	/** MIG-2: `claim` is the same request, worded for clients imported from the legacy system. */
	variant?: "forgot" | "claim"
}

export function ForgotPasswordForm({
	className,
	variant = "forgot",
	...props
}: ForgotPasswordFormProps) {
	const isClaim = variant === "claim"
	const [isSubmitted, setIsSubmitted] = useState(false)
	const { mutateAsync: forgotPassword, isPending, isError, error } = useForgotPasswordMutation()
	const captcha = useCaptcha()
	const rateLimit = parseRateLimitError(error)
	const { secondsLeft, isActive } = useRateLimitCountdown(
		rateLimit.isRateLimit ? rateLimit.retryAfter : null
	)

	const form = useForm({
		defaultValues: {
			email: "",
		},
		validators: {
			onSubmit: ForgotPasswordSchema,
		},
		onSubmit: async ({ value }) => {
			// A thrown rate-limit error stays on the mutation. Only a resolved
			// call moves on to the neutral confirmation.
			try {
				await forgotPassword({ ...value, captchaToken: captcha.token })
				setIsSubmitted(true)
			} catch {
				// AUTH-3: a CAPTCHA token works once.
				captcha.reset()
				// Banner reads the mutation error.
			}
		},
	})

	return (
		<div className={cn("flex flex-col gap-6", className)} {...props}>
			<Card>
				<CardContent className="p-6 md:p-8">
					{isSubmitted ? (
						<FieldGroup className="text-center">
							<h1 className="text-2xl font-bold">Check your email</h1>
							<p className="text-muted-foreground text-balance">
								{isClaim
									? "If an account exists for this email, we've sent a link to set your password."
									: "If an account exists for this email, we've sent a reset link."}
							</p>
							<Link
								replace
								href="/login"
								className={cn(buttonVariants({ variant: "outline" }), "w-full")}
							>
								Back to login
							</Link>
						</FieldGroup>
					) : (
						<form
							noValidate
							onSubmit={e => {
								e.preventDefault()
								form.handleSubmit()
							}}
						>
							<FieldGroup>
								<div className="flex flex-col items-center gap-2 text-center">
									<h1 className="text-2xl font-bold">
										{isClaim ? "Claim your account" : "Forgot password"}
									</h1>
									<p className="text-muted-foreground text-balance">
										{isClaim
											? "Had an account in the old BOQ system? Enter the email you used there and we'll send you a link to set a new password."
											: "Enter your email and we'll send you a reset link"}
									</p>
								</div>

								{isError && rateLimit.isRateLimit && (
									<RateLimitBanner message={rateLimit.message} secondsLeft={secondsLeft} />
								)}

								{isError && !rateLimit.isRateLimit && (
									<Alert variant="destructive" className="p-3">
										{error instanceof Error ? error.message : "An unexpected error occurred"}
									</Alert>
								)}

								<form.Subscribe
									selector={state => [state.submissionAttempts, state.fieldMeta] as const}
								>
									{([attempts, meta]) => (
										<FormErrorSummary
											attempts={attempts}
											errors={summarizeFieldErrors(meta, SUMMARY_LABELS)}
										/>
									)}
								</form.Subscribe>
								<form.Field
									name="email"
									children={field => {
										const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid
										return (
											<Field data-invalid={isInvalid}>
												<FieldLabel htmlFor={field.name}>Email</FieldLabel>
												<Input
													id={field.name}
													name={field.name}
													type="email"
													value={field.state.value}
													onBlur={field.handleBlur}
													onChange={e => field.handleChange(e.target.value)}
													aria-invalid={isInvalid}
													placeholder="m@example.com"
													autoComplete="email"
													required
													disabled={isPending}
												/>
												{isInvalid && <FieldError errors={field.state.meta.errors} />}
											</Field>
										)
									}}
								/>

								<Field>
									{captcha.widget}
									<Button
										type="submit"
										disabled={isPending || isActive || !captcha.ready}
										className="w-full hover:cursor-pointer"
									>
										{isActive
											? `Try again in ${secondsLeft}s`
											: isPending
												? "Sending..."
												: isClaim
													? "Send link"
													: "Send reset link"}
									</Button>
								</Field>

								<FieldDescription className="text-center">
									<Link
										className={cn(
											buttonVariants({ variant: "link" }),
											"text-muted-foreground h-auto px-0"
										)}
										replace
										href="/login"
									>
										Back to login
									</Link>
								</FieldDescription>
							</FieldGroup>
						</form>
					)}
				</CardContent>
			</Card>
		</div>
	)
}
