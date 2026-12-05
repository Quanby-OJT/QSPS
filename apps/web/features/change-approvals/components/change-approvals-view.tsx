"use client"

import { useState } from "react"
import { toast } from "sonner"

import {
	CHANGE_REQUEST_TYPE_LABELS,
	MAX_CHANGE_REJECTION_REASON_LENGTH,
	type ChangeRequest,
	type ChangeRequestStatus,
} from "@repo/contracts"

import { PageHeader } from "@/core/components/page-header"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Label } from "@/core/components/ui/label"
import { Switch } from "@/core/components/ui/switch"
import { Textarea } from "@/core/components/ui/textarea"
import { useHydrated } from "@/core/hooks/use-hydrated"
import { ApiError } from "@/core/lib/api-error"
import {
	useApproveChangeRequestMutation,
	useChangeApprovalSettingsQuery,
	useChangeRequestsQuery,
	useRejectChangeRequestMutation,
	useSetChangeApprovalSettingMutation,
} from "@/features/change-approvals/api/change-requests.hooks"
import { changedFields, changeValueLines } from "@/features/change-approvals/lib/change-values"

const DATE_TIME = new Intl.DateTimeFormat("en-PH", {
	timeZone: "Asia/Manila",
	dateStyle: "medium",
	timeStyle: "short",
})

const STATUS_TABS: { status: ChangeRequestStatus; label: string }[] = [
	{ status: "pending", label: "Waiting" },
	{ status: "approved", label: "Approved" },
	{ status: "rejected", label: "Rejected" },
]

const STATUS_LABELS: Record<ChangeRequestStatus, string> = {
	pending: "Waiting",
	approved: "Approved",
	rejected: "Rejected",
}

/**
 * ADM-10: major configuration changes held for approval. A holder of
 * `settings.changes:approve` (Super Admin) sees each change with its before
 * and after values, approves it or rejects it with a reason, and turns
 * approval on or off for each kind of change.
 */
export function ChangeApprovalsView() {
	const hydrated = useHydrated()
	const [status, setStatus] = useState<ChangeRequestStatus>("pending")
	const query = useChangeRequestsQuery(status)
	const forbidden = query.error instanceof ApiError && query.error.status === 403

	return (
		<section className="flex w-full flex-col gap-6">
			<PageHeader
				title="Change approvals"
				description="Changes to Service fees, policy values, role permissions and payment channels wait here until an approver other than the requester approves them. Until then the live value stays as it was."
			/>
			{forbidden ? (
				<p role="alert" className="text-sm">
					You do not have access to change approvals. Approving changes needs the
					settings.changes:approve permission. This attempt has been recorded.
				</p>
			) : (
				<>
					<div className="flex flex-wrap gap-2" role="group" aria-label="Show changes">
						{STATUS_TABS.map(tab => (
							<Button
								key={tab.status}
								type="button"
								variant={status === tab.status ? "default" : "outline"}
								aria-pressed={status === tab.status}
								onClick={() => setStatus(tab.status)}
							>
								{tab.label}
							</Button>
						))}
					</div>
					{!hydrated || query.isPending ? (
						<p className="text-muted-foreground text-sm" role="status">
							Loading changes…
						</p>
					) : query.isError ? (
						<p role="alert" className="text-sm">
							{query.error.message}
						</p>
					) : query.data.length === 0 ? (
						<p className="bg-card rounded-xl border p-6 text-sm">
							{status === "pending" ? "No changes are waiting for approval." : "No changes yet."}
						</p>
					) : (
						<ul className="flex flex-col gap-3" aria-label="Change requests">
							{query.data.map(request => (
								<ChangeRequestCard key={request.id} request={request} />
							))}
						</ul>
					)}
					<ApprovalSwitches />
				</>
			)}
		</section>
	)
}

function ChangeRequestCard({ request }: { request: ChangeRequest }) {
	const approve = useApproveChangeRequestMutation()
	const reject = useRejectChangeRequestMutation()
	const [rejecting, setRejecting] = useState(false)
	const [reason, setReason] = useState("")
	const changed = changedFields(request.oldValue, request.newValue)
	const busy = approve.isPending || reject.isPending
	const decided = request.decidedAt
		? ` · ${STATUS_LABELS[request.status].toLowerCase()} by ${request.decidedByEmail ?? "a deleted user"} on ${DATE_TIME.format(request.decidedAt)}`
		: ""

	return (
		<li className="bg-card flex flex-col gap-4 rounded-xl border p-4">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div className="flex flex-col gap-1">
					<span className="font-semibold">
						{CHANGE_REQUEST_TYPE_LABELS[request.type]}: {request.targetLabel}
					</span>
					<span className="text-muted-foreground text-sm">
						Request #{request.id} · asked by {request.requestedByEmail ?? "a deleted user"} on{" "}
						{DATE_TIME.format(request.requestedAt)}
						{decided}
					</span>
				</div>
				<Badge variant={request.status === "pending" ? "outline" : "secondary"}>
					{STATUS_LABELS[request.status]}
				</Badge>
			</div>

			<div className="grid gap-3 sm:grid-cols-2">
				<ValueList title="Before" values={request.oldValue} changed={changed} />
				<ValueList title="After" values={request.newValue} changed={changed} />
			</div>

			{request.rejectionReason ? (
				<p className="text-sm">
					<span className="font-medium">Reason:</span> {request.rejectionReason}
				</p>
			) : null}

			{request.status !== "pending" ? null : rejecting ? (
				<form
					className="flex flex-col gap-2"
					onSubmit={event => {
						event.preventDefault()
						reject.mutate(
							{ id: request.id, reason: reason.trim() },
							{
								onSuccess: () => toast.success(`Request #${request.id} rejected`),
								onError: error => toast.error(error.message),
							}
						)
					}}
				>
					<Label htmlFor={`reject-${request.id}`}>Why is this change rejected?</Label>
					<Textarea
						id={`reject-${request.id}`}
						value={reason}
						maxLength={MAX_CHANGE_REJECTION_REASON_LENGTH}
						onChange={event => setReason(event.target.value)}
						required
					/>
					<div className="flex gap-2">
						<Button type="submit" variant="destructive" disabled={busy || reason.trim() === ""}>
							Reject change
						</Button>
						<Button type="button" variant="outline" onClick={() => setRejecting(false)}>
							Cancel
						</Button>
					</div>
				</form>
			) : (
				<div className="flex flex-wrap gap-2">
					<Button
						type="button"
						disabled={busy}
						onClick={() =>
							approve.mutate(request.id, {
								onSuccess: () => toast.success(`Request #${request.id} approved and applied`),
								onError: error => toast.error(error.message),
							})
						}
					>
						Approve
					</Button>
					<Button
						type="button"
						variant="outline"
						disabled={busy}
						onClick={() => setRejecting(true)}
					>
						Reject…
					</Button>
				</div>
			)}
		</li>
	)
}

function ValueList({
	title,
	values,
	changed,
}: {
	title: string
	values: Record<string, unknown>
	changed: Set<string>
}) {
	return (
		<div className="flex flex-col gap-1 rounded-lg border p-3">
			<span className="text-muted-foreground text-xs font-semibold uppercase">{title}</span>
			<dl className="flex flex-col gap-1 text-sm">
				{changeValueLines(values).map(line => (
					<div key={line.field} className="flex flex-wrap gap-x-2">
						<dt className="text-muted-foreground">{line.label}:</dt>
						<dd className={changed.has(line.field) ? "font-semibold" : undefined}>{line.text}</dd>
					</div>
				))}
			</dl>
		</div>
	)
}

/** Which kinds of change are held for approval. Every switch is audited. */
function ApprovalSwitches() {
	const query = useChangeApprovalSettingsQuery()
	const setSetting = useSetChangeApprovalSettingMutation()

	return (
		<section
			className="bg-card flex flex-col gap-3 rounded-xl border p-4"
			aria-labelledby="approval-switches"
		>
			<div>
				<h2 id="approval-switches" className="font-semibold">
					Which changes need approval
				</h2>
				<p className="text-muted-foreground text-sm">
					A change of a kind that is switched on waits here. Switched off, it is saved at once.
					Changes already waiting are not affected. Switching approval off is itself a change: it
					waits here until another approver approves it. Switching it back on applies at once.
				</p>
			</div>
			{query.isPending ? (
				<p className="text-muted-foreground text-sm" role="status">
					Loading…
				</p>
			) : query.isError ? (
				<p role="alert" className="text-sm">
					{query.error.message}
				</p>
			) : (
				<ul className="flex flex-col gap-3">
					{query.data.map(setting => (
						<li key={setting.type} className="flex items-center justify-between gap-3">
							<div className="flex flex-col gap-1">
								<Label htmlFor={`approval-${setting.type}`}>{setting.label}</Label>
								{setting.pendingChangeRequestId ? (
									<span className="text-muted-foreground text-xs">
										Switching off is waiting for another approver (request #
										{setting.pendingChangeRequestId}).
									</span>
								) : null}
							</div>
							<Switch
								id={`approval-${setting.type}`}
								checked={setting.required}
								disabled={
									setSetting.isPending ||
									(setting.required && Boolean(setting.pendingChangeRequestId))
								}
								onCheckedChange={required =>
									setSetting.mutate(
										{ type: setting.type, required },
										{
											onSuccess: settings => {
												const updated = settings.find(item => item.type === setting.type)
												if (!required && updated?.required) {
													toast.success(
														`${setting.label}: switching approval off is waiting for another approver${
															updated.pendingChangeRequestId
																? ` (request #${updated.pendingChangeRequestId})`
																: ""
														}`
													)
													return
												}
												toast.success(
													`${setting.label}: ${required ? "approval needed" : "saved without approval"}`
												)
											},
											onError: error => toast.error(error.message),
										}
									)
								}
							/>
						</li>
					))}
				</ul>
			)}
		</section>
	)
}
