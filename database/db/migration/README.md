# Merged DB Files (DDL vs Seed)

This pack separates schema (DDL) from seed inserts, based on your rule:
- **No changes to logic**; we only split DDL vs INSERTs.
- **Any table creation / triggers / functions** → `V5__merged_schema.sql`
- **Any inserts** → `V6__merged_seed.sql`

## Files
- `V5__merged_schema.sql` — extensions, functions, tables, indexes, triggers, DO blocks merged from V1..V4.
- `V6__merged_seed.sql` — all `INSERT INTO` statements from V1..V4.

## Notes
- Both files are assembled in the original order (V1, V2, V3, V4). The schema file keeps duplicate
  `CREATE EXTENSION IF NOT EXISTS` and `CREATE OR REPLACE FUNCTION` statements as-is (harmless).
- The seed file preserves your `ON CONFLICT DO NOTHING` where present, so it's safe to re-run.
- If you later add ALTER TABLEs (new columns), put them into the schema file in the same style.
