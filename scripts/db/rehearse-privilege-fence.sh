#!/usr/bin/env bash
# rehearse-privilege-fence.sh — rehearse the runtime role, its privilege manifest, the privilege
# fence and the owner-credential rotation (scripts/db/changes/poe-stage-8/{runtime-role,
# privilege-fence,owner-sessions}.*.sql) on a DISPOSABLE loopback Postgres:
#
#   V10R_REHEARSAL_ADMIN_URL=postgres://postgres@127.0.0.1:55432/postgres \
#   V10R_REHEARSAL_TEMPLATE_DB=<a database migrated to the release schema (variant B)> \
#     bash scripts/db/rehearse-privilege-fence.sh
#
# Shaped like Neon: a non-superuser database owner with CREATEROLE, pg_signal_backend and
# pg_read_all_stats (neondb_owner through neon_superuser) owns every application object; the
# runtime role is created by runtime-role.create.sql from a SCRAM verifier; a PgBouncer in
# transaction mode authenticates through auth_query, as Neon's pooler does.
# Needs a pg_hba line that makes the fence_ roles authenticate by password (the script checks a
# wrong password is refused, so a trust rule cannot pass it silently):
#   host all /^fence_ 127.0.0.1/32 scram-sha-256
# Requires pgbouncer and the PostgreSQL 16 binaries. Nothing in the repo is written; the database,
# roles, pooler and cluster copy are removed on exit.
set -euo pipefail
ADMIN=${V10R_REHEARSAL_ADMIN_URL:?set V10R_REHEARSAL_ADMIN_URL (loopback Postgres)}
TEMPLATE=${V10R_REHEARSAL_TEMPLATE_DB:?set V10R_REHEARSAL_TEMPLATE_DB (a migrated database to copy)}
[[ $ADMIN =~ ^postgres(ql)?://([^@/]*@)?(127\.0\.0\.1|localhost):([0-9]+)/ ]] || { echo "loopback only" >&2; exit 2; }
PORT=${BASH_REMATCH[4]}
BIN=${PG_BIN:-/usr/lib/postgresql/16/bin}
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
D=$ROOT/scripts/db/changes/poe-stage-8
WORK=$(mktemp -d); chmod 755 "$WORK"
DB=fence_$$; POOL_PORT=$((PORT + 1000)); COPY_PORT=$((PORT + 1)); H=127.0.0.1
RT=fence_runtime_$$
pw() { head -c 16 /dev/urandom | od -An -tx1 | tr -d ' \n'; }
verifier() { (cd "$ROOT" && V10R_RUNTIME_PASSWORD=$1 bun run scripts/db/scram-verifier.ts); }
OWNER_PW=$(pw); RT_PW=$(pw); NEW_OWNER_PW=$(pw)
q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
dbadmin() { q "$(echo "$ADMIN" | sed "s#/[^/]*\$#/$DB#")" "$@"; }
owner() { PGPASSWORD=$OWNER_PW psql -X -q -At -v ON_ERROR_STOP=1 -h $H -p "${OPORT:-$PORT}" -U fence_dbowner -d $DB -v runtime_role=$RT ${SKIP_HNSW:+-v rehearsal_pgvector_without_iterative_scan=1} "$@"; }
runtime() { PGPASSWORD=$RT_PW psql -X -q -At -h $H -p "${RPORT:-$PORT}" -U $RT -d $DB "$@"; }
fail=0
check() { # <name> <observed> <expected>
	if [ "$2" = "$3" ]; then echo "  ok   $1 = $2"; else echo "  FAIL $1 = $2 (expected $3)"; fail=1; fi
}
# <statement> → written | denied | read-only | append-only | <error code text>
try() { local out; out=$(runtime -v ON_ERROR_STOP=1 -c "$1" 2>&1) && { echo written; return; }
	case $out in *"permission denied"*|*"must be owner"*) echo denied;; *"read-only transaction"*) echo read-only;;
		*"append-only"*) echo append-only;; *) echo "error:${out//$'\n'/ }";; esac; }
manifest_has() { grep -q "('$1', '[A-Z,]*$2" "$D/runtime-role.manifest.sql" && echo yes || echo no; }
cleanup() {
	[ -f "$WORK/pgbouncer.pid" ] && kill "$(cat "$WORK/pgbouncer.pid")" 2>/dev/null || true
	[ -d "$WORK/copy" ] && su postgres -c "$BIN/pg_ctl -D $WORK/copy -m immediate stop" >/dev/null 2>&1 || true
	jobs -p | xargs -r kill 2>/dev/null || true
	q "$ADMIN" -c "DROP DATABASE IF EXISTS $DB WITH (FORCE)" 2>/dev/null || true
	for r in $RT fence_dbowner; do q "$ADMIN" -c "DROP ROLE IF EXISTS $r" 2>/dev/null || true; done
	rm -rf "$WORK"
}
trap cleanup EXIT

echo "== setup: a Neon-shaped owner, a copy of the migrated schema it owns, a pooler"
q "$ADMIN" -c "CREATE ROLE fence_dbowner LOGIN CREATEROLE PASSWORD '$(verifier "$OWNER_PW")'" \
	-c "GRANT pg_signal_backend, pg_read_all_stats TO fence_dbowner" \
	-c "CREATE DATABASE $DB TEMPLATE $TEMPLATE OWNER fence_dbowner"
dbadmin <<'SQL'
DO $$
DECLARE o record;
BEGIN
	FOR o IN SELECT nspname FROM pg_namespace WHERE nspname NOT IN ('pg_catalog', 'information_schema', 'public') AND nspname NOT LIKE 'pg\_%' LOOP
		EXECUTE format('ALTER SCHEMA %I OWNER TO fence_dbowner', o.nspname);
	END LOOP;
	FOR o IN SELECT c.oid::regclass AS rel, c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
		WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg\_%'
			AND c.relkind IN ('r', 'p', 'v', 'm') AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = c.oid AND d.deptype = 'e') LOOP
		EXECUTE format('ALTER TABLE %s OWNER TO fence_dbowner', o.rel);
	END LOOP;
	FOR o IN SELECT p.oid::regprocedure AS fn FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
		WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'public') AND n.nspname NOT LIKE 'pg\_%' LOOP
		EXECUTE format('ALTER FUNCTION %s OWNER TO fence_dbowner', o.fn);
	END LOOP;
	FOR o IN SELECT t.oid::regtype AS ty FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
		WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'public') AND n.nspname NOT LIKE 'pg\_%' AND t.typtype = 'e' LOOP
		EXECUTE format('ALTER TYPE %s OWNER TO fence_dbowner', o.ty);
	END LOOP;
END $$;
SQL
check "a wrong password is refused (pg_hba makes fence_ roles authenticate)" \
	"$(PGPASSWORD=wrong psql -X -At -h $H -p "$PORT" -U fence_dbowner -d $DB -c 'SELECT 1' 2>&1 | grep -c 'password authentication failed')" 1
cat >"$WORK/pgbouncer.ini" <<INI
[databases]
$DB = host=$H port=$PORT dbname=$DB
[pgbouncer]
listen_addr = $H
listen_port = $POOL_PORT
auth_type = scram-sha-256
auth_user = postgres
auth_file = $WORK/users.txt
auth_query = SELECT usename, passwd FROM pg_shadow WHERE usename = \$1
pool_mode = transaction
pidfile = $WORK/pgbouncer.pid
logfile = $WORK/pgbouncer.log
unix_socket_dir =
server_login_retry = 1
INI
printf '"postgres" ""\n' >"$WORK/users.txt"
chown -R postgres "$WORK"
su postgres -c "pgbouncer -d $WORK/pgbouncer.ini"; sleep 1

echo "== 1. create the runtime role from a SCRAM verifier, grant the manifest, verify"
# pgvector before 0.8 has no hnsw.iterative_scan (Neon runs 0.8+): skip that one setting here, by name.
SKIP_HNSW=$(dbadmin -c "SELECT '[1]'::vector IS NOT NULL; SELECT CASE WHEN current_setting('hnsw.iterative_scan', true) IS NULL THEN 1 END" | tail -1)
[ -n "$SKIP_HNSW" ] && echo "  note: this pgvector has no hnsw.iterative_scan; that check is skipped (verified on Neon)"
export V10R_RUNTIME_PASSWORD_VERIFIER; V10R_RUNTIME_PASSWORD_VERIFIER=$(verifier "$RT_PW")
out=$(owner -f "$D/runtime-role.create.sql" 2>&1) || true; echo "$out" | sed 's/^/  | /'
check "role created" "$(q "$ADMIN" -c "SELECT rolcanlogin AND NOT rolinherit AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolbypassrls AND NOT rolsuper FROM pg_roles WHERE rolname = '$RT'")" t
check "plaintext never sent (stored verifier is SCRAM)" "$(q "$ADMIN" -c "SELECT rolpassword LIKE 'SCRAM-SHA-256\$%' FROM pg_authid WHERE rolname = '$RT'")" t
check "re-create refuses" "$(owner -f "$D/runtime-role.create.sql" 2>&1 | grep -c 'already exists')" 1
check "verify before the grants finds differences" "$(owner -v expect=granted -f "$D/runtime-role.verify.sql" 2>&1 | grep -c 'difference(s) from the manifest')" 1
owner -f "$D/runtime-role.grant.sql" >/dev/null
check "grant: verify granted" "$(owner -v expect=granted -f "$D/runtime-role.verify.sql" 2>&1 | grep -c '^granted|0$')" 1
owner -f "$D/runtime-role.grant.sql" >/dev/null
check "grant is idempotent" "$(owner -v expect=granted -f "$D/runtime-role.verify.sql" 2>&1 | grep -c '^granted|0$')" 1
[ -z "$SKIP_HNSW" ] && check "hnsw.iterative_scan in a runtime session" "$(runtime -c 'SHOW hnsw.iterative_scan' 2>&1)" relaxed_order

echo "== 2. application operations and refusals, direct and pooled"
for via in direct pooled; do
	[ $via = pooled ] && RPORT=$POOL_PORT || RPORT=$PORT; export RPORT
	check "$via: job claim upsert" "$(try "INSERT INTO jobs.job_claim (job_slug, claim_token, lease_until) VALUES ('rh-$via', 'a', now()) ON CONFLICT (job_slug) DO UPDATE SET claim_token = 'b'")" written
	check "$via: job claim release" "$(try "DELETE FROM jobs.job_claim WHERE job_slug = 'rh-$via'")" written
	check "$via: serial insert" "$(try "INSERT INTO showcase.collection_shelf (name) VALUES ('rh-$via')")" written
	check "$via: audit insert" "$(try "INSERT INTO admin.audit_log (action, actor_id, actor_email) VALUES ('rh', 'rh', 'rh@rehearsal.invalid')")" written
	check "$via: audit update" "$(try "UPDATE admin.audit_log SET action = 'x' WHERE action = 'rh'")" denied
	expected=$([ "$(manifest_has admin.audit_log DELETE)" = yes ] && echo written || echo denied)
	check "$via: audit delete (manifest: $expected)" "$(try "DELETE FROM admin.audit_log WHERE action = 'rh'")" "$expected"
	check "$via: job history insert" "$(try "INSERT INTO jobs.job_execution (job_slug, status, trigger, started_at, duration_ms) VALUES ('rh', 'success', 'manual', now(), 1)")" written
	check "$via: job history update" "$(try "UPDATE jobs.job_execution SET duration_ms = 2 WHERE job_slug = 'rh'")" denied
	check "$via: job history retention delete" "$(try "DELETE FROM jobs.job_execution WHERE job_slug = 'rh'")" written
	check "$via: truncate" "$(try 'TRUNCATE jobs.job_claim')" denied
	check "$via: DDL on a table" "$(try 'ALTER TABLE jobs.job_claim ADD COLUMN x int')" denied
	check "$via: disable the append-only trigger" "$(try 'ALTER TABLE admin.audit_log DISABLE TRIGGER audit_log_append_only')" denied
	check "$via: create in an app schema" "$(try 'CREATE TABLE jobs.x (i int)')" denied
	check "$via: create in public" "$(try 'CREATE TABLE public.x (i int)')" denied
	check "$via: temporary table" "$(try 'CREATE TEMP TABLE x (i int)')" denied
	check "$via: assume the owner" "$(try 'SET ROLE fence_dbowner')" denied
	check "$via: grant itself the owner" "$(try "GRANT fence_dbowner TO $RT")" denied
	# Without the grant option PostgreSQL answers with a warning, not an error: check the effect.
	runtime -c "GRANT TRUNCATE ON jobs.job_claim TO $RT" >/dev/null 2>&1 || true
	check "$via: grant itself a privilege (no effect)" "$(owner -c "SELECT has_table_privilege('$RT', 'jobs.job_claim', 'TRUNCATE')")" f
done
unset RPORT

echo "== 3. the fence refuses to open over an unapproved privilege"
owner -c "GRANT TRUNCATE ON jobs.job_claim TO $RT"
check "open refuses on drift" "$(owner -f "$D/privilege-fence.open.sql" 2>&1 | grep -c 'difference(s) from the manifest (expect=granted)')" 1
check "  and revoked nothing" "$(try "INSERT INTO jobs.job_claim (job_slug, claim_token, lease_until) VALUES ('rh-drift', 'a', now())")" written
owner -c "REVOKE TRUNCATE ON jobs.job_claim FROM $RT" -c "DELETE FROM jobs.job_claim WHERE job_slug = 'rh-drift'"

echo "== 4. open the fence under live sessions"
# A direct session with an uncommitted write, and a pooled one that will try to override the default.
{ echo "BEGIN; INSERT INTO jobs.job_claim (job_slug, claim_token, lease_until) VALUES ('rh-inflight', 'a', now());"; sleep 4; echo "COMMIT;"; } |
	PGPASSWORD=$RT_PW psql -X -h $H -p "$PORT" -U $RT -d $DB >"$WORK/s1.out" 2>&1 &
{ echo "SELECT 1;"; sleep 4; echo "SET default_transaction_read_only = off; INSERT INTO jobs.job_claim (job_slug, claim_token, lease_until) VALUES ('rh-pooled', 'a', now());"; } |
	PGPASSWORD=$RT_PW psql -X -h $H -p "$POOL_PORT" -U $RT -d $DB >"$WORK/s2.out" 2>&1 &
sleep 1
out=$(owner -f "$D/privilege-fence.open.sql" 2>&1); echo "$out" | sed 's/^/  | /'
check "open: verified fenced" "$(grep -c '^fenced|0$' <<<"$out")" 1
wait
rows() { owner -c "SELECT count(*) FROM jobs.job_claim WHERE job_slug = '$1'"; }
check "in-flight direct transaction did not commit" "$(rows rh-inflight)" 0
check "pooled session with the override wrote nothing" "$(rows rh-pooled)" 0
check "  (refused by privilege)" "$(grep -c 'permission denied' "$WORK/s2.out")" 1
for via in direct pooled; do
	[ $via = pooled ] && RPORT=$POOL_PORT || RPORT=$PORT; export RPORT
	check "$via: new session, override + write" "$(try "SET default_transaction_read_only = off; INSERT INTO jobs.job_claim (job_slug, claim_token, lease_until) VALUES ('rh-new', 'a', now())")" denied
	check "$via: new session, BEGIN READ WRITE + write" "$(try "BEGIN READ WRITE; INSERT INTO auth.user (id, name, email) VALUES ('rh', 'rh', 'rh@rehearsal.invalid'); COMMIT")" denied
	check "$via: serial sequence" "$(try "SELECT nextval('showcase.collection_shelf_id_seq')")" denied
	check "$via: reads" "$(runtime -c 'SELECT count(*) >= 0 FROM retrieval.document' 2>&1)" t
done
unset RPORT
check "migration runner (owner) writes" "$(owner -c "INSERT INTO jobs.job_claim (job_slug, claim_token, lease_until) VALUES ('rh-runner', 'a', now())" -c "DELETE FROM jobs.job_claim WHERE job_slug = 'rh-runner'" >/dev/null 2>&1 && echo written || echo refused)" written
check "a second open refuses (already fenced)" "$(owner -f "$D/privilege-fence.open.sql" 2>&1 | grep -c 'difference(s) from the manifest (expect=granted)')" 1
drain=$(PGOPTIONS='-c default_transaction_read_only=on' owner -f "$D/privilege-fence.drain.sql" 2>&1)
check "drain answers every count on the migrated schema" "$(grep -cE '^[a-z_]+\|[0-9]+$' <<<"$drain")" 6

echo "== 5. a restore point taken with the fence open comes back fenced"
su postgres -c "$BIN/pg_basebackup -h $H -p $PORT -U postgres -D $WORK/copy -X stream -c fast" >/dev/null
su postgres -c "$BIN/pg_ctl -D $WORK/copy -o '-p $COPY_PORT -k /tmp -c listen_addresses=$H' -l $WORK/copy.log -w start" >/dev/null
RPORT=$COPY_PORT check "restored copy: runtime write" "$(RPORT=$COPY_PORT try "INSERT INTO jobs.job_claim (job_slug, claim_token, lease_until) VALUES ('rh-copy', 'a', now())")" denied
check "restored copy: verify fenced" "$(OPORT=$COPY_PORT owner -v expect=fenced -f "$D/runtime-role.verify.sql" 2>&1 | grep -c '^fenced|0$')" 1
OPORT=$COPY_PORT owner -f "$D/privilege-fence.close.sql" >/dev/null
check "restored copy: recovery by closing restores the grants" "$(RPORT=$COPY_PORT try "DELETE FROM jobs.job_claim WHERE job_slug = 'none'")" written
su postgres -c "$BIN/pg_ctl -D $WORK/copy -m fast -w stop" >/dev/null; rm -rf "$WORK/copy"

echo "== 6. close: exactly the manifest again; sessions resume without reconnecting"
{ echo "SELECT 1;"; sleep 3; echo "INSERT INTO jobs.job_claim (job_slug, claim_token, lease_until) VALUES ('rh-resume', 'a', now());"; } |
	PGPASSWORD=$RT_PW psql -X -h $H -p "$POOL_PORT" -U $RT -d $DB >"$WORK/s3.out" 2>&1 &
sleep 1
out=$(owner -f "$D/privilege-fence.close.sql" 2>&1)
check "close: verified granted" "$(grep -c '^granted|0$' <<<"$out")" 1
wait
check "pooled session opened during the fence writes after the close" "$(rows rh-resume)" 1
expected=$([ "$(manifest_has admin.audit_log DELETE)" = yes ] && echo written || echo denied)
check "audit exception restored (delete: $expected)" "$(try "DELETE FROM admin.audit_log WHERE action = 'none'")" "$expected"
check "no UPDATE came back on the audit log" "$(try "UPDATE admin.audit_log SET action = 'x' WHERE action = 'none'")" denied

echo "== 7. owner credential rotation: sessions survive it until ended; the old password is refused"
{ echo "SELECT 1;"; sleep 5; echo "SELECT 'old-direct-alive';"; } |
	PGPASSWORD=$OWNER_PW psql -X -At -h $H -p "$PORT" -U fence_dbowner -d $DB >"$WORK/o1.out" 2>&1 &
PGPASSWORD=$OWNER_PW psql -X -At -h $H -p "$POOL_PORT" -U fence_dbowner -d $DB -c 'SELECT 1' >/dev/null   # a pooled server connection
sleep 1
q "$ADMIN" -c "ALTER ROLE fence_dbowner PASSWORD '$(verifier "$NEW_OWNER_PW")'"   # what the Neon API reset does
ROTATED_AT=$(q "$ADMIN" -c "SELECT clock_timestamp()")
check "old password, direct" "$(PGPASSWORD=$OWNER_PW psql -X -At -h $H -p "$PORT" -U fence_dbowner -d $DB -c 'SELECT 1' 2>&1 | grep -c 'password authentication failed')" 1
check "old password, pooled" "$(PGPASSWORD=$OWNER_PW psql -X -At -h $H -p "$POOL_PORT" -U fence_dbowner -d $DB -c 'SELECT 1' 2>&1 | grep -c 'password authentication failed\|SASL authentication failed')" 1
check "sessions from before the rotation are still alive" "$(q "$ADMIN" -c "SELECT count(*) > 0 FROM pg_stat_activity WHERE usename = 'fence_dbowner' AND backend_start < '$ROTATED_AT'")" t
OWNER_PW=$NEW_OWNER_PW
out=$(owner -v rotated_at="$ROTATED_AT" -f "$D/owner-sessions.terminate.sql" 2>&1); echo "$out" | sed 's/^/  | /'
check "terminate: none from before the rotation" "$(grep -c 'owner sessions from before the rotation: 0' <<<"$out")" 1
wait
check "the old direct session was ended" "$(grep -c 'old-direct-alive' "$WORK/o1.out")" 0
check "new password, direct" "$(owner -c 'SELECT 1')" 1
check "new password, pooled" "$(OPORT=$POOL_PORT owner -c 'SELECT 1')" 1
check "runtime role unaffected" "$(try "DELETE FROM jobs.job_claim WHERE job_slug = 'rh-resume'")" written

[ "$fail" = 0 ] && echo "== privilege-fence rehearsal passed" || { echo "== privilege-fence rehearsal FAILED"; exit 1; }
