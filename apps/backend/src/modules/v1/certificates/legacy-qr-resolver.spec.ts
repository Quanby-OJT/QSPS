import { GenericLegacyQrResolver } from "./legacy-qr-resolver"

describe("GenericLegacyQrResolver (MIG-4)", () => {
	const resolver = new GenericLegacyQrResolver()

	it.each([
		["BOQ-2019-000123", "BOQ-2019-000123"],
		["  D-1  ", "D-1"],
		["https://old.example.gov.ph/verify.php?id=BOQ-2019-000123", "BOQ-2019-000123"],
		["https://old.example.gov.ph/verify?doc_id=77&lang=en", "77"],
		["https://old.example.gov.ph/certificates/verify/BOQ-2019-000123", "BOQ-2019-000123"],
		["/verify/BOQ%2D2019%2D000123", "BOQ-2019-000123"],
		["/verify.php?legacy_id=D-9&id=other", "D-9"],
	])("reads %s", (content, expected) => {
		expect(resolver.resolve(content)).toBe(expected)
	})

	it.each([
		[""],
		["   "],
		["https://old.example.gov.ph/verify.php"],
		["https://old.example.gov.ph/"],
		["not an id"],
		["<script>"],
		["/verify/%E0%A4%A"],
		["x".repeat(101)],
	])("finds no id in %p", content => {
		expect(resolver.resolve(content)).toBeNull()
	})
})
