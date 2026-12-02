"use client"

import { useState } from "react"

import { GENDER_OPTIONS, GENDER_OTHER, NATIONALITY_OPTIONS } from "@repo/contracts"

import { Input } from "@/core/components/ui/input"

/** A native select styled like Input, so typing a letter jumps through the long list. */
const SELECT_CLASS =
	"border-input dark:bg-input/30 h-9 w-full min-w-0 rounded-md border bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive [&>option]:bg-background [&>option]:text-foreground"

const NATIONALITIES: readonly string[] = NATIONALITY_OPTIONS
const GENDERS: readonly string[] = GENDER_OPTIONS

interface ChoiceFieldProps {
	id: string
	value: string
	onChange: (value: string) => void
	onBlur?: () => void
	disabled?: boolean
	invalid?: boolean
	describedBy?: string
}

/** Nationality dropdown. A saved value that is not in the list stays selectable. */
export function NationalitySelect({
	id,
	value,
	onChange,
	onBlur,
	disabled,
	invalid,
	describedBy,
}: ChoiceFieldProps) {
	const unlisted = value !== "" && !NATIONALITIES.includes(value)
	return (
		<select
			id={id}
			value={value}
			onChange={event => onChange(event.target.value)}
			onBlur={onBlur}
			disabled={disabled}
			aria-invalid={invalid ? true : undefined}
			aria-describedby={describedBy}
			className={SELECT_CLASS}
		>
			<option value="">Choose a nationality</option>
			{unlisted ? <option value={value}>{value}</option> : null}
			{NATIONALITIES.map(option => (
				<option key={option} value={option}>
					{option}
				</option>
			))}
		</select>
	)
}

/**
 * Gender dropdown. "Other (please specify)" opens a text box, so any gender can
 * still be entered (TOR VIII.2). A saved value outside the list opens as Other.
 */
export function GenderSelect({
	id,
	value,
	onChange,
	onBlur,
	disabled,
	invalid,
	describedBy,
}: ChoiceFieldProps) {
	const [other, setOther] = useState(value !== "" && !GENDERS.includes(value))
	return (
		<div className="flex flex-col gap-2">
			<select
				id={id}
				value={other ? GENDER_OTHER : value}
				onChange={event => {
					const next = event.target.value
					setOther(next === GENDER_OTHER)
					onChange(next === GENDER_OTHER ? "" : next)
				}}
				onBlur={onBlur}
				disabled={disabled}
				aria-invalid={invalid ? true : undefined}
				aria-describedby={describedBy}
				className={SELECT_CLASS}
			>
				<option value="">Choose a gender</option>
				{GENDERS.map(option => (
					<option key={option} value={option}>
						{option}
					</option>
				))}
				<option value={GENDER_OTHER}>{GENDER_OTHER}</option>
			</select>
			{other ? (
				<Input
					id={`${id}-other`}
					aria-label="Gender, in your own words"
					placeholder="Describe the gender in your own words"
					value={value}
					maxLength={50}
					onChange={event => onChange(event.target.value)}
					onBlur={onBlur}
					disabled={disabled}
					aria-invalid={invalid ? true : undefined}
					aria-describedby={describedBy}
				/>
			) : null}
		</div>
	)
}
