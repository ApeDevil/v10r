#!/usr/bin/env bash
# rehearse-changes.sh — rehearse hand-written schema changes on a DISPOSABLE, POPULATED Postgres.
#
#   V10R_REHEARSAL_ADMIN_URL=postgres://postgres@127.0.0.1:55432/postgres \
#     bash scripts/db/rehearse-changes.sh <from-ref> <seed.sql> <change.sql>...
#
# 1. "before": a fresh database at <from-ref>'s Drizzle schema (the production schema, e.g.
#    origin/main), populated by <seed.sql> (rows in the shapes production holds).
# 2. For each change: its `.preflight.sql` (read-only, printed), the change itself
#    (ON_ERROR_STOP), then its `.verify.sql` (every value must read 0 or true/false as stated).
# 3. "target": a fresh database at the working tree's Drizzle schema plus its schema supplements
#    (`src/lib/server/db/supplements.sql`: the triggers Drizzle cannot declare).
# 4. The migrated "before" and the "target" must have the same schema (a sorted set of schema
#    facts). A difference is printed and fails the run, unless it is DECLARED:
#    REHEARSAL_EXPECTED_DRIFT=<file> names the exact diff a variant intends (e.g. the enum labels
#    a deferred M6 leaves in place); the run then passes only if the diff equals that file,
#    line for line. Anything more or anything less fails.
#
# The change list comes from the release's ordered manifest, never a filename glob:
#   bash scripts/db/rehearse-changes.sh origin/main <seed> $(bash scripts/db/changes/poe-stage-8/sequence.sh)
#
# Loopback only: the admin URL must point at 127.0.0.1/localhost. The databases are created
# with a unique suffix and dropped on exit. Nothing in the repo is written.
set -euo pipefail

FROM=${1:?usage: rehearse-changes.sh <from-ref> <seed.sql> <change.sql>...}
SEED=${2:?seed file}
shift 2
ADMIN=${V10R_REHEARSAL_ADMIN_URL:?set V10R_REHEARSAL_ADMIN_URL (loopback Postgres)}
if ! [[ $ADMIN =~ ^postgres(ql)?://([^@/]*@)?(127\.0\.0\.1|localhost)(:[0-9]+)?/ ]]; then
	echo "rehearse-changes: V10R_REHEARSAL_ADMIN_URL must be a loopback Postgres" >&2
	exit 2
fi
ROOT=$(git rev-parse --show-toplevel)
WORK=$(mktemp -d)
SUFFIX=$(date +%s)$$
BEFORE="rehearse_before_$SUFFIX"
TARGET="rehearse_target_$SUFFIX"
url() { echo "${ADMIN%/*}/$1"; }
cleanup() {
	# REHEARSAL_KEEP=1 keeps the migrated database for a follow-up rehearsal (it is printed).
	[ "${REHEARSAL_KEEP:-}" = 1 ] && echo "== kept: $BEFORE" || psql -q "$ADMIN" -c "DROP DATABASE IF EXISTS $BEFORE" >/dev/null 2>&1 || true
	psql -q "$ADMIN" -c "DROP DATABASE IF EXISTS $TARGET" >/dev/null 2>&1 || true
	git -C "$ROOT" worktree remove --force "$WORK/from" >/dev/null 2>&1 || true
	rm -rf "$WORK"
}
trap cleanup EXIT

baseline() { # <checkout> <outdir> → prints the generated full-schema SQL path
	(cd "$1" && bunx drizzle-kit generate --dialect postgresql --schema ./src/lib/server/db/schema \
		--out "$(realpath --relative-to="$1" "$2")" --name baseline >/dev/null)
	ls "$2"/0000_*.sql
}

create() { # <db> <schema.sql> [<supplements.sql>]
	psql -q -v ON_ERROR_STOP=1 "$ADMIN" -c "CREATE DATABASE $1" >/dev/null
	psql -q -v ON_ERROR_STOP=1 "$(url "$1")" -c 'CREATE EXTENSION IF NOT EXISTS vector' >/dev/null
	# drizzle-kit emits a column type unqualified when the column shares its enum's name
	# (personalization.date_format): resolve such names through every schema the config lists.
	sed 's/--> statement-breakpoint//' "$2" |
		PGOPTIONS="-c search_path=public,$SCHEMAS" psql -q -v ON_ERROR_STOP=1 "$(url "$1")" >/dev/null
	# What Drizzle cannot declare (triggers), when that checkout has it.
	[ -n "${3:-}" ] && [ -f "$3" ] && psql -q -v ON_ERROR_STOP=1 "$(url "$1")" -f "$3" >/dev/null
	return 0
}
SUPPLEMENTS=src/lib/server/db/supplements.sql
SCHEMAS=$(grep -oP "(?<=schemaFilter: \[)[^\]]*" -z "$ROOT/drizzle.config.ts" | tr -d "'\t\n\0 " | sed 's/,$//')

git -C "$ROOT" worktree add --quiet --detach "$WORK/from" "$FROM"
ln -s "$ROOT/node_modules" "$WORK/from/node_modules"
echo "== before: $FROM schema + $(basename "$SEED")"
create "$BEFORE" "$(baseline "$WORK/from" "$WORK/out-from")" "$WORK/from/$SUPPLEMENTS"
psql -q -v ON_ERROR_STOP=1 "$(url "$BEFORE")" -f "$SEED" >/dev/null

failed=0
for change in "$@"; do
	base=${change%.sql}
	echo "== $(basename "$change")"
	if [ -f "$base.preflight.sql" ]; then
		echo "-- preflight (read-only)"
		PGOPTIONS='-c default_transaction_read_only=on' psql -v ON_ERROR_STOP=1 -At -F ' = ' "$(url "$BEFORE")" -f "$base.preflight.sql"
	fi
	start=$(date +%s%N)
	psql -q -v ON_ERROR_STOP=1 "$(url "$BEFORE")" -f "$change" >/dev/null
	echo "-- applied in $(( ($(date +%s%N) - start) / 1000000 )) ms"
	if [ -f "$base.verify.sql" ]; then
		echo "-- verify"
		while IFS='|' read -r check value expected; do
			echo "$check = $value (expected ${expected:-0})"
			[ "$value" = "${expected:-0}" ] || failed=1
		done < <(psql -v ON_ERROR_STOP=1 -At "$(url "$BEFORE")" -f "$base.verify.sql")
	fi
done

echo "== target: working tree schema"
create "$TARGET" "$(baseline "$ROOT" "$WORK/out-to")" "$ROOT/$SUPPLEMENTS"

# The schema as a sorted set of facts, so column ORDER (ADD COLUMN appends) never counts as a
# difference: columns, constraints, indexes, enum labels (in order) and triggers.
dump() {
	psql -At -v ON_ERROR_STOP=1 "$(url "$1")" <<'SQL' | sort
SELECT 'column ' || table_schema || '.' || table_name || '.' || column_name || ' ' || data_type || ' ' ||
	coalesce(udt_schema || '.' || udt_name, '') || ' null=' || is_nullable || ' default=' || coalesce(column_default, '') ||
	' generated=' || coalesce(generation_expression, '')
FROM information_schema.columns WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
UNION ALL
SELECT 'constraint ' || n.nspname || '.' || t.relname || '.' || c.conname || ' ' || pg_get_constraintdef(c.oid)
FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
UNION ALL
SELECT 'index ' || schemaname || '.' || indexname || ' ' || indexdef FROM pg_indexes
WHERE schemaname NOT IN ('pg_catalog', 'information_schema')
UNION ALL
SELECT 'enum ' || n.nspname || '.' || t.typname || ' ' || string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder)
FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid JOIN pg_namespace n ON n.oid = t.typnamespace
GROUP BY n.nspname, t.typname
UNION ALL
SELECT 'trigger ' || event_object_schema || '.' || event_object_table || '.' || trigger_name || ' ' || action_timing || ' ' ||
	event_manipulation || ' ' || action_statement
FROM information_schema.triggers
UNION ALL
SELECT 'function ' || n.nspname || '.' || p.proname || ' ' || md5(pg_get_functiondef(p.oid))
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'public');
SQL
}
diff <(dump "$BEFORE") <(dump "$TARGET") >"$WORK/schema.diff" || true
# The drift as position-free lines: `< ` only in the migrated database, `> ` only in the target.
grep -E '^[<>] ' "$WORK/schema.diff" >"$WORK/drift.txt" || true
if [ -n "${REHEARSAL_EXPECTED_DRIFT:-}" ]; then
	if diff -u "$REHEARSAL_EXPECTED_DRIFT" "$WORK/drift.txt" >"$WORK/drift.diff"; then
		echo "== schema: differs from the target exactly as declared in $(basename "$REHEARSAL_EXPECTED_DRIFT") ($(wc -l <"$WORK/drift.txt") lines)"
	else
		echo "== schema: the drift is NOT the declared one (- declared, + observed)"
		cat "$WORK/drift.diff"
		failed=1
	fi
elif [ -s "$WORK/drift.txt" ]; then
	echo "== schema: DIFFERENT (< migrated, > target)"
	cat "$WORK/drift.txt"
	failed=1
else
	echo "== schema: the migrated database equals the target schema"
fi
[ "$failed" = 0 ] && echo "== rehearsal passed" || { echo "== rehearsal FAILED"; exit 1; }
