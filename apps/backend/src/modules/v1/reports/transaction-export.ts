import { displayEmail, NO_EMAIL_LABEL } from "@/common/users/placeholder-email"

/**
 * RON-294 (TOR R033, R035): the transaction monitor export carries, for every
 * Booking, the user (client and who created it), the action (its current
 * state, as the monitor's status badge shows it) and the date and time in
 * Asia/Manila, next to the original UTC timestamp.
 */

const ACTION_LABELS: Record<string, string> = {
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

export function transactionActionLabel(status: string): string {
	return ACTION_LABELS[status] ?? status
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

export interface TransactionExportSource {
	referenceNumber: string
	clientName: string
	clientEmail: string
	status: string
	kind: string
	totalCentavos: number
	createdAt: Date
	createdByName: string | null
}

export function transactionExportRow(row: TransactionExportSource) {
	const { date, time } = manilaDateAndTime(row.createdAt)
	return {
		referenceNumber: row.referenceNumber,
		clientName: row.clientName,
		clientEmail: displayEmail(row.clientEmail) ?? NO_EMAIL_LABEL,
		createdByName: row.createdByName ?? "",
		action: transactionActionLabel(row.status),
		status: row.status,
		kind: row.kind,
		totalCentavos: row.totalCentavos,
		date,
		time,
		createdAt: row.createdAt.toISOString(),
	}
}

type TransactionExportRow = ReturnType<typeof transactionExportRow>

export const TRANSACTION_EXPORT_COLUMNS: { key: keyof TransactionExportRow; header: string }[] = [
	{ key: "referenceNumber", header: "Reference Number" },
	{ key: "clientName", header: "Client" },
	{ key: "clientEmail", header: "Client Email" },
	{ key: "createdByName", header: "Created By" },
	{ key: "action", header: "Action" },
	{ key: "status", header: "Booking Status" },
	{ key: "kind", header: "Booking Kind" },
	{ key: "totalCentavos", header: "Total (centavos)" },
	{ key: "date", header: "Date (Asia/Manila)" },
	{ key: "time", header: "Time (Asia/Manila)" },
	{ key: "createdAt", header: "Created At (UTC)" },
]
