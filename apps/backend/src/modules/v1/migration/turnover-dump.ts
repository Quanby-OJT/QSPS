import { sql } from "drizzle-orm"

import type { DbTx } from "./import-rules"
import { quoteIdent } from "./turnover-rules"

type Row = Record<string, unknown>

/** Rows read per query when a table is dumped. */
const PAGE_SIZE = 5000

async function query(tx: DbTx, text: string): Promise<Row[]> {
	const result = await tx.execute(sql.raw(text))
	return result.rows as Row[]
}

function literal(value: string): string {
	return `'${value.replace(/'/g, "''")}'`
}

export interface TableColumns {
	name: string
	/** Every column a COPY can load (generated columns left out). */
	columns: string[]
}

/** The public tables and their loadable columns, by name. */
export async function listTables(tx: DbTx): Promise<TableColumns[]> {
	const rows = await query(
		tx,
		`SELECT c.relname AS table_name, a.attname AS column_name
       FROM pg_attribute a
       JOIN pg_class c ON c.oid = a.attrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND a.attnum > 0
        AND NOT a.attisdropped AND a.attgenerated = ''
      ORDER BY c.relname, a.attnum`
	)
	const tables = new Map<string, string[]>()
	for (const row of rows) {
		const name = String(row.table_name)
		tables.set(name, [...(tables.get(name) ?? []), String(row.column_name)])
	}
	return [...tables].map(([name, columns]) => ({ name, columns }))
}

/** Every row of one table as text (null kept), read in pages in physical order. */
export async function readTable(tx: DbTx, table: TableColumns): Promise<(string | null)[][]> {
	const select = table.columns.map(column => `${quoteIdent(column)}::text`).join(", ")
	const rows: (string | null)[][] = []
	for (let offset = 0; ; offset += PAGE_SIZE) {
		const result = await tx.execute(
			sql.raw(
				`SELECT ${select} FROM ${quoteIdent(table.name)} ORDER BY ctid LIMIT ${PAGE_SIZE} OFFSET ${offset}`
			)
		)
		const page = result.rows as Row[]
		for (const row of page) {
			rows.push(
				Object.values(row).map(value =>
					value === null || value === undefined ? null : String(value)
				)
			)
		}
		if (page.length < PAGE_SIZE) break
	}
	return rows
}

/**
 * The schema as SQL, split around the data so a restore is fast and never
 * trips a constraint: `pre` (types, sequences, functions, tables) runs before
 * 02-data.sql, `post` (constraints, indexes, triggers, sequence values) after.
 */
export async function buildSchemaSql(tx: DbTx): Promise<{ pre: string; post: string }> {
	const pre: string[] = [
		"-- QSPS schema, part 1 of 2: run before 02-data.sql.",
		"SET client_encoding = 'UTF8';",
		"",
	]
	const post: string[] = ["-- QSPS schema, part 2 of 2: run after 02-data.sql.", ""]

	const enums = await query(
		tx,
		`SELECT t.typname AS name, array_agg(e.enumlabel ORDER BY e.enumsortorder) AS labels
       FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid
       JOIN pg_namespace n ON n.oid = t.typnamespace
      WHERE n.nspname = 'public' GROUP BY t.typname ORDER BY t.typname`
	)
	for (const row of enums) {
		const labels = (row.labels as string[]).map(literal).join(", ")
		pre.push(`CREATE TYPE ${quoteIdent(String(row.name))} AS ENUM (${labels});`)
	}

	const sequences = await query(
		tx,
		`SELECT sequencename, data_type, start_value, increment_by, min_value, max_value, cache_size, cycle, last_value
       FROM pg_sequences WHERE schemaname = 'public' ORDER BY sequencename`
	)
	for (const row of sequences) {
		pre.push(
			`CREATE SEQUENCE ${quoteIdent(String(row.sequencename))} AS ${String(row.data_type)} START ${String(row.start_value)} INCREMENT ${String(row.increment_by)} MINVALUE ${String(row.min_value)} MAXVALUE ${String(row.max_value)} CACHE ${String(row.cache_size)}${row.cycle ? " CYCLE" : ""};`
		)
		const value = row.last_value === null ? String(row.start_value) : String(row.last_value)
		post.push(
			`SELECT setval(${literal(quoteIdent(String(row.sequencename)))}, ${value}, ${row.last_value === null ? "false" : "true"});`
		)
	}

	const functions = await query(
		tx,
		`SELECT pg_get_functiondef(p.oid) AS def
       FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       LEFT JOIN pg_depend d ON d.objid = p.oid AND d.deptype = 'e'
      WHERE n.nspname = 'public' AND p.prokind = 'f' AND d.objid IS NULL
      ORDER BY p.proname`
	)
	for (const row of functions) pre.push(`${String(row.def).trim()};`, "")

	const columns = await query(
		tx,
		`SELECT c.relname AS table_name, a.attname AS column_name,
            format_type(a.atttypid, a.atttypmod) AS data_type, a.attnotnull AS not_null,
            a.attidentity AS identity, a.attgenerated AS generated,
            pg_get_expr(d.adbin, d.adrelid) AS default_expr
       FROM pg_attribute a
       JOIN pg_class c ON c.oid = a.attrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
       LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped
      ORDER BY c.relname, a.attnum`
	)
	const tables = new Map<string, string[]>()
	for (const row of columns) {
		let line = `  ${quoteIdent(String(row.column_name))} ${String(row.data_type)}`
		if (row.generated === "s") {
			line += ` GENERATED ALWAYS AS (${String(row.default_expr)}) STORED`
		} else if (row.identity === "a" || row.identity === "d") {
			line += ` GENERATED ${row.identity === "a" ? "ALWAYS" : "BY DEFAULT"} AS IDENTITY`
		} else if (row.default_expr !== null) {
			line += ` DEFAULT ${String(row.default_expr)}`
		}
		if (row.not_null) line += " NOT NULL"
		const name = String(row.table_name)
		tables.set(name, [...(tables.get(name) ?? []), line])
	}
	for (const [name, lines] of tables) {
		pre.push(`CREATE TABLE ${quoteIdent(name)} (\n${lines.join(",\n")}\n);`, "")
	}

	const constraints = await query(
		tx,
		`SELECT c.relname AS table_name, con.conname AS name, pg_get_constraintdef(con.oid) AS def
       FROM pg_constraint con
       JOIN pg_class c ON c.oid = con.conrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND con.contype IN ('p', 'u', 'c', 'x', 'f')
      ORDER BY CASE con.contype WHEN 'p' THEN 0 WHEN 'u' THEN 1 WHEN 'c' THEN 2 WHEN 'x' THEN 3 ELSE 4 END,
               c.relname, con.conname`
	)
	for (const row of constraints) {
		post.push(
			`ALTER TABLE ${quoteIdent(String(row.table_name))} ADD CONSTRAINT ${quoteIdent(String(row.name))} ${String(row.def)};`
		)
	}
	post.push("")

	const indexes = await query(
		tx,
		`SELECT indexdef FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname NOT IN (
          SELECT con.conname FROM pg_constraint con
            JOIN pg_namespace n ON n.oid = con.connamespace
           WHERE n.nspname = 'public' AND con.contype IN ('p', 'u', 'x'))
      ORDER BY tablename, indexname`
	)
	for (const row of indexes) post.push(`${String(row.indexdef)};`)
	post.push("")

	const triggers = await query(
		tx,
		`SELECT pg_get_triggerdef(t.oid, true) AS def
       FROM pg_trigger t
       JOIN pg_class c ON c.oid = t.tgrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND NOT t.tgisinternal
      ORDER BY c.relname, t.tgname`
	)
	for (const row of triggers) post.push(`${String(row.def)};`)

	return { pre: `${pre.join("\n")}\n`, post: `${post.join("\n")}\n` }
}

/** The Drizzle migration history, or an empty list when the table is elsewhere. */
export async function readMigrationHistory(tx: DbTx): Promise<Row[]> {
	try {
		await tx.execute(sql.raw("SAVEPOINT turnover_migrations"))
		const rows = await query(tx, "SELECT * FROM drizzle.__drizzle_migrations ORDER BY id")
		await tx.execute(sql.raw("RELEASE SAVEPOINT turnover_migrations"))
		return rows
	} catch {
		await tx.execute(sql.raw("ROLLBACK TO SAVEPOINT turnover_migrations"))
		return []
	}
}
