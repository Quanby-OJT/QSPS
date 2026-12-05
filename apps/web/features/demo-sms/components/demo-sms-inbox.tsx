"use client"

import { useMemo, useState } from "react"
import { Message01Icon, SmartPhone01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { DEMO_SMS_LABEL, type DemoSmsMessage } from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
import { Badge } from "@/core/components/ui/badge"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { ApiError } from "@/core/lib/api-error"
import { cn } from "@/core/lib/utils"
import { useDemoSmsInboxQuery } from "@/features/demo-sms/api/demo-sms.hooks"

const MANILA_TIME = new Intl.DateTimeFormat("en-PH", {
	timeZone: "Asia/Manila",
	dateStyle: "medium",
	timeStyle: "short",
})

/** `+639171234567` as a person reads it: `0917 123 4567`. */
export function formatPhilippineMobile(e164: string): string {
	const match = /^\+63(9\d{2})(\d{3})(\d{4})$/.exec(e164)
	return match ? `0${match[1]} ${match[2]} ${match[3]}` : e164
}

/** Newest message per number, newest first: the phone's thread list. */
export function threadsOf(messages: readonly DemoSmsMessage[]) {
	const latest = new Map<string, { recipient: string; last: DemoSmsMessage; count: number }>()
	for (const message of messages) {
		const thread = latest.get(message.recipient)
		if (thread) thread.count++
		else latest.set(message.recipient, { recipient: message.recipient, last: message, count: 1 })
	}
	return [...latest.values()]
}

/**
 * RON-289 (TOR R066, demo only): a phone-style view of every SMS the system
 * would have sent. Nothing shown here left the system.
 */
export function DemoSmsInbox() {
	const [filter, setFilter] = useState("")
	const [selected, setSelected] = useState<string | null>(null)
	const inbox = useDemoSmsInboxQuery(filter.trim())
	const data = inbox.data
	const threads = useMemo(() => threadsOf(data?.messages ?? []), [data])
	const open = selected ?? threads[0]?.recipient ?? null
	const conversation = useMemo(
		() =>
			(data?.messages ?? [])
				.filter(message => message.recipient === open)
				.slice()
				.reverse(),
		[data, open]
	)

	const header = (
		<PageHeader
			title="Demo SMS inbox"
			description="Text messages the system would have sent while demo mode is on. They are stored here and never sent to a phone."
			icon={SmartPhone01Icon}
			actions={<Badge variant="secondary">{DEMO_SMS_LABEL}</Badge>}
		/>
	)

	if (inbox.isError) {
		const forbidden = inbox.error instanceof ApiError && inbox.error.status === 403
		return (
			<div className="flex flex-col gap-6">
				{header}
				<p role="alert" className="text-destructive text-sm">
					{forbidden ? "You do not have access to the Demo SMS inbox." : inbox.error.message}
				</p>
			</div>
		)
	}

	if (data === null) {
		return (
			<div className="flex flex-col gap-6">
				{header}
				<p className="text-muted-foreground rounded-xl border p-6 text-sm" role="status">
					Demo mode is off, so there is no Demo SMS inbox. Text messages go through the configured
					SMS provider, or are not sent when none is set up.
				</p>
			</div>
		)
	}

	return (
		<div className="flex flex-col gap-6">
			{header}

			<div className="flex max-w-sm flex-col gap-2">
				<Label htmlFor="demo-sms-filter">Mobile number</Label>
				<Input
					id="demo-sms-filter"
					value={filter}
					onChange={event => {
						setFilter(event.target.value)
						setSelected(null)
					}}
					placeholder="All numbers, or 09171234567"
					inputMode="tel"
					maxLength={32}
				/>
			</div>

			{inbox.isPending ? (
				<p className="text-muted-foreground text-sm" role="status">
					Loading messages…
				</p>
			) : threads.length === 0 ? (
				<p className="text-muted-foreground rounded-xl border p-6 text-sm" role="status">
					No demo text messages yet. Request a mobile verification or sign-in code, or confirm a
					booking, and the message appears here.
				</p>
			) : (
				<div className="grid gap-4 md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
					<ul className="bg-card divide-y rounded-xl border" aria-label="Numbers">
						{threads.map(thread => (
							<li key={thread.recipient}>
								<button
									type="button"
									onClick={() => setSelected(thread.recipient)}
									aria-current={thread.recipient === open ? "true" : undefined}
									className={cn(
										"hover:bg-muted/60 flex w-full flex-col gap-0.5 px-4 py-3 text-left",
										thread.recipient === open && "bg-muted"
									)}
								>
									<span className="flex items-center justify-between gap-2 text-sm font-medium">
										{formatPhilippineMobile(thread.recipient)}
										<span className="text-muted-foreground text-xs font-normal">
											{thread.count}
										</span>
									</span>
									<span className="text-muted-foreground truncate text-xs">{thread.last.body}</span>
								</button>
							</li>
						))}
					</ul>

					{/* Phone frame: the selected number's messages, oldest at the top. */}
					<section
						aria-label={open ? `Messages to ${formatPhilippineMobile(open)}` : "Messages"}
						className="bg-muted/40 mx-auto flex w-full max-w-sm flex-col rounded-[2rem] border-4 p-3 shadow-sm"
					>
						<div className="bg-background flex items-center gap-2 rounded-t-[1.4rem] border-b px-4 py-3">
							<HugeiconsIcon icon={Message01Icon} strokeWidth={2} className="size-4" />
							<span className="text-sm font-semibold">{data?.sender}</span>
							<Badge variant="secondary" className="ml-auto">
								{DEMO_SMS_LABEL}
							</Badge>
						</div>
						<ol className="bg-background flex max-h-[28rem] min-h-64 flex-col gap-3 overflow-y-auto rounded-b-[1.4rem] p-4">
							{conversation.map(message => (
								<li key={message.id} className="flex flex-col items-start gap-1">
									<span className="text-muted-foreground text-[0.7rem]">
										{message.sender} · {MANILA_TIME.format(message.createdAt)}
									</span>
									<p className="bg-muted max-w-[90%] rounded-2xl rounded-tl-sm px-3 py-2 text-sm break-words">
										{message.body}
									</p>
									<Badge variant="outline" className="text-[0.65rem]">
										{DEMO_SMS_LABEL} · not sent
									</Badge>
								</li>
							))}
						</ol>
					</section>
				</div>
			)}
		</div>
	)
}
