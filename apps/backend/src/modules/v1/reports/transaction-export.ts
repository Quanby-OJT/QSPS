import { displayEmail, NO_EMAIL_LABEL } from "@/common/users/placeholder-email"

/**
 * RON-294 / RON-301 (TOR R033, R035): the transaction monitor export carries,
 * for every Booking, the same columns as the screen: its status, who created it
 * and when, and its last action (the newest audit timeline entry) with the
 * user who did it ("System" for automatic actions) and the date and time in
 * Asia/Manila, next to the original UTC timestamps.
 *
 * R033's "user, action, date and time" are the By, Last Action, Date and Time
 * columns. RON-294's "Action" column (the status label) is now "Status".
 */

const STATUS_LABELS: Record<string, string> = {
	pending_approval: "Awaiting approval",
	pending_payment: "Booked, awaiting payment",
	paid: "Paid",
	completed: "Completed",
	cancelled: "Cancelled",
	rejected: "Rejected",
	forfeited: "Forfeited",
	refund_requested: "Refund requested",
	refunded: "Refunded",
}

export function transactionStatusLabel(status: string): string {
	return STATUS_LABELS[status] ?? status
}

const MANILA_PARTS = new Intl.DateTimeFormat("en-CA", {
	timeZone: "Asia/Manila",
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
	hour: "2-digit",
	minute: "2-digit",
	hourCycle: "h23",
})

/** `YYYY-MM-DD` and `HH:MM` in Asia/Manila. */
export function manilaDateAndTime(instant: Date): { date: string; time: string } {
	const parts = Object.fromEntries(
		MANILA_PARTS.formatToParts(instant).map(part => [part.type, part.value])
	)
	return {
		date: `${parts.year}-${parts.month}-${parts.day}`,
		time: `${parts.hour}:${parts.minute}`,
	}
}

/** "Name (Role)", or just the name: the export's one "By" cell. */
export function lastActorWithRole(row: {
	lastActor: string
	lastActorRole: string | null
}): string {
	return row.lastActorRole ? `${row.lastActor} (${row.lastActorRole})` : row.lastActor
}

export interface TransactionExportSource {
	referenceNumber: string
	clientName: string
	clientEmail: string
	status: string
	kind: string
	totalCentavos: number
	createdAt: Date
	createdByName: string | null
	lastAction: string
	lastActor: string
	lastActorRole: string | null
	lastActionAt: Date
}

export function transactionExportRow(row: TransactionExportSource) {
	const created = manilaDateAndTime(row.createdAt)
	const { date, time } = manilaDateAndTime(row.lastActionAt)
	return {
		referenceNumber: row.referenceNumber,
		clientName: row.clientName,
		clientEmail: displayEmail(row.clientEmail) ?? NO_EMAIL_LABEL,
		status: transactionStatusLabel(row.status),
		kind: row.kind,
		totalCentavos: row.totalCentavos,
		createdByName: row.createdByName?.trim() || "System",
		created: `${created.date} ${created.time}`,
		createdAt: row.createdAt.toISOString(),
		lastAction: row.lastAction,
		lastActor: lastActorWithRole(row),
		date,
		time,
		lastActionAt: row.lastActionAt.toISOString(),
	}
}

type TransactionExportRow = ReturnType<typeof transactionExportRow>

export const TRANSACTION_EXPORT_COLUMNS: { key: keyof TransactionExportRow; header: string }[] = [
	{ key: "referenceNumber", header: "Reference Number" },
	{ key: "clientName", header: "Client" },
	{ key: "clientEmail", header: "Client Email" },
	{ key: "status", header: "Status" },
	{ key: "kind", header: "Booking Kind" },
	{ key: "totalCentavos", header: "Total (centavos)" },
	{ key: "createdByName", header: "Created By" },
	{ key: "created", header: "Created (Asia/Manila)" },
	{ key: "createdAt", header: "Created At (UTC)" },
	{ key: "lastAction", header: "Last Action" },
	{ key: "lastActor", header: "By" },
	{ key: "date", header: "Date (Asia/Manila)" },
	{ key: "time", header: "Time (Asia/Manila)" },
	{ key: "lastActionAt", header: "Last Action At (UTC)" },
]
