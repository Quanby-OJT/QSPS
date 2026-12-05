#!/usr/bin/env node
/**
 * RON-288: builds the dummy legacy dataset in docs/migration/demo/ and the
 * printable QR codes in docs/migration/demo-qr/.
 *
 *   node docs/migration/tools/generate-demo-legacy.mjs
 *
 * Deterministic: the same run always writes the same files, so the counts in
 * docs/migration/demo/README.md stay true. Every value is made up and every row
 * is flagged as demo (ids start with DEMO-, `demo` column = true, emails on
 * example.test, mobiles 0917 000 3xxx). Uses the code mappings of
 * docs/migration/samples/ (RON-284) instead of a copy of them.
 *
 * Needs `pnpm install` (the qrcode package is resolved from apps/backend).
 */
import { mkdirSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const HERE = dirname(fileURLToPath(import.meta.url))
const MIGRATION = resolve(HERE, "..")
const DEMO_DIR = join(MIGRATION, "demo")
const QR_DIR = join(MIGRATION, "demo-qr")
const QRCode = createRequire(join(MIGRATION, "../../apps/backend/package.json"))("qrcode")

/* ---------- deterministic randomness ---------- */

let state = 0x2880_2026
function random() {
	state = (state + 0x6d2b79f5) | 0
	let t = Math.imul(state ^ (state >>> 15), 1 | state)
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const int = (min, max) => min + Math.floor(random() * (max - min + 1))
const pick = list => list[int(0, list.length - 1)]
const chance = p => random() < p
const pad = (n, width) => String(n).padStart(width, "0")

/* ---------- CSV ---------- */

function csv(header, rows) {
	const cell = value => {
		const text = value === null || value === undefined ? "" : String(value)
		return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
	}
	return `${[header, ...rows.map(row => header.map(key => row[key]))].map(line => line.map(cell).join(",")).join("\n")}\n`
}

/* ---------- made-up names ---------- */

const GIVEN = [
	"Alma",
	"Ben",
	"Carla",
	"Dante",
	"Elsa",
	"Fidel",
	"Gina",
	"Hector",
	"Ines",
	"Jun",
	"Karla",
	"Leo",
	"Mila",
	"Nico",
	"Olga",
	"Paolo",
	"Rosa",
	"Santi",
	"Tess",
	"Vic",
]
const FAMILY = [
	"Demoson",
	"Samplerio",
	"Testamar",
	"Placido",
	"Ficticio",
	"Ejemplo",
	"Mockado",
	"Dummyco",
]

/** Dates stay in the past (2022 to 2025) so the counts never drift with the calendar. */
function day(yearFrom = 2022, yearTo = 2025) {
	return { y: int(yearFrom, yearTo), m: int(1, 12), d: int(1, 28) }
}
const ymd = ({ y, m, d }) => `${y}-${pad(m, 2)}-${pad(d, 2)}`
const at = (date, hour, minute = 0) => `${ymd(date)} ${pad(hour, 2)}:${pad(minute, 2)}`

/* ---------- users ---------- */

const USER_COUNT = 200
const users = []
for (let i = 1; i <= USER_COUNT; i += 1) {
	const given = pick(GIVEN)
	const family = pick(FAMILY)
	users.push({
		legacy_id: `DEMO-U-${pad(i, 4)}`,
		name: `${given} ${family} ${pad(i, 3)}`,
		email: `demo.client${pad(i, 3)}@example.test`,
		email_verified: chance(0.8) ? "true" : "false",
		mobile: chance(0.7) ? `0917000${pad(3000 + i, 4)}` : "",
		birth_date: ymd({ y: int(1950, 2004), m: int(1, 12), d: int(1, 28) }),
		gender: pick(["Female", "Male", ""]),
		nationality: "Filipino",
		demo: "true",
	})
}
const goodUsers = users.map(user => user.legacy_id)
const badUsers = [
	{
		...users[0],
		name: "Demo Repeated Id",
		email: "demo.repeat1@example.test",
		mobile: "",
		why: "duplicate",
	},
	{
		...users[1],
		name: "Demo Repeated Id",
		email: "demo.repeat2@example.test",
		mobile: "",
		why: "duplicate",
	},
	{
		legacy_id: "DEMO-U-9001",
		name: "",
		email: "demo.noname@example.test",
		why: "name is required",
	},
	{
		legacy_id: "DEMO-U-9002",
		name: "Demo No Contact",
		why: "A client needs an email or a mobile number",
	},
	{
		legacy_id: "DEMO-U-9003",
		name: "Demo Bad Date",
		email: "demo.baddate@example.test",
		birth_date: "1990-02-30",
		why: "birth_date",
	},
	{
		legacy_id: "DEMO-U-9004",
		name: "Demo Bad Email",
		email: "demo.client-at-example.test",
		why: "email",
	},
	{
		legacy_id: "DEMO-U-9005",
		name: "Demo Shared A",
		email: "demo.shared@example.test",
		why: "review: same email",
	},
	{
		legacy_id: "DEMO-U-9006",
		name: "Demo Shared B",
		email: "DEMO.SHARED@example.test",
		why: "review: same email",
	},
	{
		legacy_id: "DEMO-U-9007",
		name: "Demo Existing Account",
		email: "client.mfa@example.test",
		why: "review: existing account",
	},
].map(row => ({ email_verified: "true", nationality: "Filipino", demo: "true", ...row }))

/* ---------- bookings ---------- */

const SERVICES = [
	{ code: "OLD-YF", fee: 150000, document: "icv-record", prefix: "ICV" },
	{ code: "OLD-MV", fee: 120000, document: "icv-record", prefix: "ICV" },
	{ code: "OLD-PE", fee: 80000, document: "pe-medical-certificate", prefix: "PEM" },
]
const OFFICES = ["L-MNL", "L-MNL", "L-MNL", "L-CEB", "L-CRK"]
const STATUSES = [
	["completed", 0.8],
	["cancelled", 0.07],
	["refunded", 0.05],
	["forfeited", 0.04],
	["rejected", 0.04],
]
function status() {
	let roll = random()
	for (const [name, weight] of STATUSES) {
		if ((roll -= weight) < 0) return name
	}
	return "completed"
}

const BOOKING_COUNT = 260
const bookingItems = []
const bookings = []
let itemNumber = 0
for (let i = 1; i <= BOOKING_COUNT; i += 1) {
	const date = day()
	const booking = {
		booking_legacy_id: `DEMO-B-${pad(i, 4)}`,
		reference_number: `DEMO-BOQ-${date.y}-${pad(i, 4)}`,
		client_legacy_id: pick(goodUsers),
		status: status(),
		booked_at: at(date, int(7, 10), int(0, 59)),
		location_code: pick(OFFICES),
		date,
		items: [],
	}
	const first = pick(SERVICES)
	const services = chance(0.15) ? [first, pick(SERVICES.filter(s => s !== first))] : [first]
	let hour = int(8, 14)
	for (const service of services) {
		itemNumber += 1
		const item = {
			legacy_id: `DEMO-I-${pad(itemNumber, 5)}`,
			booking_legacy_id: booking.booking_legacy_id,
			reference_number: booking.reference_number,
			client_legacy_id: booking.client_legacy_id,
			status: booking.status,
			booked_at: booking.booked_at,
			service_code: service.code,
			location_code: booking.location_code,
			starts_at: at(booking.date, hour, 0),
			ends_at: "",
			fee_centavos: service.fee,
			item_status: "",
			demo: "true",
			service,
		}
		hour += 1
		booking.items.push(item)
		bookingItems.push(item)
	}
	bookings.push(booking)
}
const badItems = [
	{
		...bookingItems[0],
		booking_legacy_id: "DEMO-B-9001",
		reference_number: "DEMO-BOQ-9001",
		why: "duplicate",
	},
	{
		...bookingItems[1],
		booking_legacy_id: "DEMO-B-9002",
		reference_number: "DEMO-BOQ-9002",
		why: "duplicate",
	},
	{
		...bookingItems[2],
		legacy_id: "DEMO-I-90001",
		booking_legacy_id: "DEMO-B-9003",
		reference_number: "DEMO-BOQ-9003",
		client_legacy_id: "DEMO-U-0000",
		why: "Unknown client_legacy_id",
	},
	{
		...bookingItems[3],
		legacy_id: "DEMO-I-90002",
		booking_legacy_id: "DEMO-B-9004",
		reference_number: "DEMO-BOQ-9004",
		client_legacy_id: "DEMO-U-9001",
		why: "Unknown client_legacy_id (rejected user)",
	},
	{
		...bookingItems[4],
		legacy_id: "DEMO-I-90003",
		booking_legacy_id: "DEMO-B-9005",
		reference_number: "DEMO-BOQ-9005",
		service_code: "OLD-GONE",
		why: "Unknown service_code",
	},
	{
		...bookingItems[5],
		legacy_id: "DEMO-I-90004",
		booking_legacy_id: "DEMO-B-9006",
		reference_number: "DEMO-BOQ-9006",
		location_code: "L-GONE",
		why: "Unknown location_code",
	},
	{
		...bookingItems[6],
		legacy_id: "DEMO-I-90005",
		booking_legacy_id: "DEMO-B-9007",
		reference_number: "DEMO-BOQ-9007",
		booked_at: "2023-02-30 09:00",
		why: "booked_at",
	},
	{
		...bookingItems[7],
		legacy_id: "DEMO-I-90006",
		booking_legacy_id: "DEMO-B-9008",
		reference_number: "",
		why: "reference_number is required",
	},
	{
		...bookingItems[8],
		legacy_id: "DEMO-I-90007",
		booking_legacy_id: "DEMO-B-9009",
		reference_number: "DEMO-BOQ-9009",
		ends_at: "2022-01-01 00:00",
		why: "ends_at",
	},
	{
		...bookingItems[9],
		legacy_id: "DEMO-I-90008",
		booking_legacy_id: "DEMO-B-9010",
		reference_number: "DEMO-BOQ-9010",
		status: "paid",
		why: "A paid booking must be in the future",
	},
]

/* ---------- payments ---------- */

const payments = []
let paymentNumber = 0
for (const booking of bookings) {
	if (!["completed", "refunded", "forfeited"].includes(booking.status)) continue
	paymentNumber += 1
	const amount = booking.items.reduce((sum, item) => sum + item.fee_centavos, 0)
	payments.push({
		legacy_id: `DEMO-P-${pad(paymentNumber, 5)}`,
		booking_legacy_id: booking.booking_legacy_id,
		reference: `DEMO-OR-${pad(700000 + paymentNumber, 7)}`,
		channel: pick(["cash", "cash", "cash", "gcash", "maya"]),
		amount_centavos: amount,
		status: booking.status === "refunded" ? "refunded" : "succeeded",
		paid_at: at(booking.date, int(7, 10), int(0, 59)),
		demo: "true",
	})
}
const badPayments = [
	{ ...payments[0], why: "duplicate" },
	{
		...payments[1],
		legacy_id: "DEMO-P-90001",
		booking_legacy_id: "DEMO-B-0000",
		reference: "DEMO-OR-9000001",
		why: "Unknown booking_legacy_id",
	},
	{
		...payments[2],
		legacy_id: "DEMO-P-90002",
		booking_legacy_id: "DEMO-B-9005",
		reference: "DEMO-OR-9000002",
		why: "Unknown booking_legacy_id (rejected booking)",
	},
	{
		...payments[3],
		legacy_id: "DEMO-P-90003",
		reference: "DEMO-OR-9000003",
		paid_at: "2024-13-01 10:00",
		why: "paid_at",
	},
	{ ...payments[4], legacy_id: "DEMO-P-90004", reference: "", why: "reference is required" },
	{
		...payments[5],
		legacy_id: "DEMO-P-90005",
		reference: "DEMO-OR-9000005",
		amount_centavos: -1500,
		why: "amount_centavos",
	},
	{
		...payments[6],
		legacy_id: "DEMO-P-90006",
		reference: "DEMO-OR-9000006",
		status: "pending",
		why: "status",
	},
]

/* ---------- documents ---------- */

const documents = []
let documentNumber = 0
for (const booking of bookings) {
	if (booking.status !== "completed") continue
	for (const item of booking.items) {
		documentNumber += 1
		const { date } = booking
		const user = users.find(u => u.legacy_id === booking.client_legacy_id)
		const pe = item.service.document === "pe-medical-certificate"
		documents.push({
			legacy_id: `DEMO-DOC-${pad(documentNumber, 5)}`,
			document_type: item.service.document,
			document_number: `DEMO/${item.service.prefix}/${date.y}/${pad(documentNumber, 5)}`,
			issued_at: at(date, int(13, 16), int(0, 59)),
			location_code: booking.location_code,
			status: chance(0.03) ? "revoked" : "valid",
			valid_until: pe ? ymd({ ...date, y: date.y + 1 }) : "",
			holder_name: user.name,
			holder_birth_date: user.birth_date,
			demo: "true",
		})
	}
}
// The printable QR codes point at fixed, valid documents.
for (const index of [0, 1, 2]) documents[index].status = "valid"
documents[3].status = "revoked"
const badDocuments = [
	{ ...documents[0], document_number: "DEMO/ICV/2099/99999", why: "duplicate" },
	{ ...documents[1], legacy_id: "DEMO-DOC-90001", why: "document_number used twice" },
	{
		...documents[2],
		legacy_id: "DEMO-DOC-90002",
		document_number: "DEMO/OLD/2020/90002",
		document_type: "old-health-card",
		why: "Unknown document_type",
	},
	{
		...documents[4],
		legacy_id: "DEMO-DOC-90003",
		document_number: "DEMO/ICV/2099/90003",
		issued_at: "2099-01-01",
		why: "issued_at cannot be in the future",
	},
	{
		...documents[5],
		legacy_id: "DEMO-DOC-90004",
		document_number: "DEMO/ICV/2020/90004",
		location_code: "L-GONE",
		why: "Unknown location_code",
	},
	{
		...documents[6],
		legacy_id: "DEMO-DOC-90005",
		document_number: "DEMO/ICV/2020/90005",
		holder_name: "",
		why: "holder_name is required",
	},
	{
		...documents[7],
		legacy_id: "DEMO-DOC-90006",
		document_number: "DEMO/ICV/2020/90006",
		issued_at: "2021-02-29",
		why: "issued_at",
	},
]

/* ---------- write ---------- */

mkdirSync(DEMO_DIR, { recursive: true })
mkdirSync(QR_DIR, { recursive: true })

const USER_HEADER = [
	"legacy_id",
	"name",
	"email",
	"email_verified",
	"mobile",
	"birth_date",
	"gender",
	"nationality",
	"demo",
]
const BOOKING_HEADER = [
	"legacy_id",
	"booking_legacy_id",
	"reference_number",
	"client_legacy_id",
	"status",
	"booked_at",
	"service_code",
	"location_code",
	"starts_at",
	"ends_at",
	"fee_centavos",
	"item_status",
	"demo",
]
const PAYMENT_HEADER = [
	"legacy_id",
	"booking_legacy_id",
	"reference",
	"channel",
	"amount_centavos",
	"status",
	"paid_at",
	"demo",
]
const DOCUMENT_HEADER = [
	"legacy_id",
	"document_type",
	"document_number",
	"issued_at",
	"location_code",
	"status",
	"valid_until",
	"holder_name",
	"holder_birth_date",
	"demo",
]

const files = [
	["users.demo.csv", USER_HEADER, users, badUsers],
	["bookings.demo.csv", BOOKING_HEADER, bookingItems, badItems],
	["payments.demo.csv", PAYMENT_HEADER, payments, badPayments],
	["documents.demo.csv", DOCUMENT_HEADER, documents, badDocuments],
]
const planned = {}
for (const [name, header, good, bad] of files) {
	writeFileSync(join(DEMO_DIR, name), csv(header, [...good, ...bad]))
	planned[name] = { rows: good.length + bad.length, good: good.length, bad: bad.length }
}

writeFileSync(
	join(DEMO_DIR, "manifest.json"),
	`${JSON.stringify(
		{
			note: "RON-288 demo legacy run. Made-up data, every row flagged demo. Load order for `pnpm -F @repo/legacy-migration rehearse -- --run ../../docs/migration/demo`. Load docs/migration/samples (RON-284) first: its code mappings are the ones these rows use.",
			files: [
				{ entity: "users", file: "users.demo.csv" },
				{ entity: "bookings", file: "bookings.demo.csv" },
				{ entity: "payments", file: "payments.demo.csv" },
				{ entity: "documents", file: "documents.demo.csv" },
			],
		},
		null,
		"\t"
	)}\n`
)

/* ---------- QR codes ---------- */

const qr = [
	{ file: "demo-qr-1-bare-id.png", content: documents[0].legacy_id, expect: "valid" },
	{
		file: "demo-qr-2-old-url.png",
		content: `https://legacy-boq.example/verify.php?id=${documents[1].legacy_id}`,
		expect: "valid",
	},
	{
		file: "demo-qr-3-old-path.png",
		content: `https://legacy-boq.example/certificates/${documents[2].legacy_id}`,
		expect: "valid",
	},
	{
		file: "demo-qr-4-revoked.png",
		content: `https://legacy-boq.example/verify.php?id=${documents[3].legacy_id}`,
		expect: "revoked",
	},
	{
		file: "demo-qr-5-unknown.png",
		content: "https://legacy-boq.example/verify.php?id=DEMO-DOC-00000",
		expect: "not found",
	},
]
for (const code of qr) {
	await QRCode.toFile(join(QR_DIR, code.file), code.content, {
		width: 240,
		margin: 2,
		errorCorrectionLevel: "M",
	})
}
writeFileSync(
	join(DEMO_DIR, "legacy-qr.demo.txt"),
	`# Contents of the printable codes in docs/migration/demo-qr/ that must verify.\n${qr
		.filter(code => code.expect !== "not found")
		.map(code => `${code.content}`)
		.join("\n")}\n`
)
writeFileSync(
	join(DEMO_DIR, "legacy-qr-unknown.demo.txt"),
	`# Must NOT verify (check-qr prints NOT FOUND and exits 1).\n${qr
		.filter(code => code.expect === "not found")
		.map(code => code.content)
		.join("\n")}\n`
)

console.log("Wrote docs/migration/demo/ and docs/migration/demo-qr/:")
for (const [name, counts] of Object.entries(planned)) {
	console.log(`  ${name}: ${counts.rows} rows (${counts.good} good, ${counts.bad} bad on purpose)`)
}
for (const code of qr) console.log(`  ${code.file}: ${code.expect} (${code.content})`)
