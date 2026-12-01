#!/usr/bin/env bash
# rehearse-write-fence.sh — rehearse the release write fence (scripts/db/changes/poe-stage-8/
# write-fence.*.sql) on a DISPOSABLE loopback Postgres, against what it must and must not do:
#
#   V10R_REHEARSAL_ADMIN_URL=postgres://postgres@127.0.0.1:55432/postgres \
#     bash scripts/db/rehearse-write-fence.sh
#
# Roles as production shapes them: a schema-owning role, the previous deployment's login and the
# release candidate's login (both members of the owner), a non-superuser database owner that
# runs the fence (as on Neon), and the superuser as the migration runner.
# Checks: previous setting recorded and restored exactly (absent / off); a role-level override
# refuses the open; an existing direct session and a PgBouncer (transaction mode) pooled server
# connection are ended and come back read-only; the runner's opt-out writes; any session CAN opt
# out (the fence is a default, not a boundary); a session the owner may not end fails the open;
# the drain reports on the previous and the migrated schema; the previous login is retired at
# promotion (direct and pooled); a physical restore point taken with the fence open comes back
# fenced, one taken with it closed comes back writable.
# Requires pgbouncer and the PostgreSQL 16 binaries (pg_basebackup, pg_ctl). Nothing in the repo
# is written; every database, role, cluster copy and pooler is removed on exit.
set -euo pipefail
ADMIN=${V10R_REHEARSAL_ADMIN_URL:?set V10R_REHEARSAL_ADMIN_URL (loopback Postgres)}
[[ $ADMIN =~ ^postgres(ql)?://([^@/]*@)?(127\.0\.0\.1|localhost):([0-9]+)/ ]] || { echo "loopback only" >&2; exit 2; }
PORT=${BASH_REMATCH[4]}
BIN=${PG_BIN:-/usr/lib/postgresql/16/bin}
D=$(cd "$(dirname "$0")" && pwd)/changes/poe-stage-8
WORK=$(mktemp -d); chmod 755 "$WORK"
DB=fence_$$; POOL_PORT=$((PORT + 1000)); COPY_PORT=$((PORT + 1))
H=127.0.0.1
q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }       # quiet query
as() { local role=$1; shift; psql -X -At -h $H -p "$PORT" -U "$role" -d $DB "$@"; }
pool() { local role=$1; shift; psql -X -At -h $H -p "$POOL_PORT" -U "$role" -d $DB "$@"; }
fail=0
check() { # <name> <observed> <expected>
	if [ "$2" = "$3" ]; then echo "  ok   $1 = $2"; else echo "  FAIL $1 = $2 (expected $3)"; fail=1; fi
}
writes() { # <psql function> <role> → refused | written | error:<text>
	local out; out=$("$1" "$2" -c "INSERT INTO app.note (body) VALUES ('probe')" 2>&1) && { echo written; return; }
	[[ $out == *"read-only transaction"* ]] && echo refused || echo "error:${out//$'\n'/ }"
}
cleanup() {
	[ -f "$WORK/pgbouncer.pid" ] && kill "$(cat "$WORK/pgbouncer.pid")" 2>/dev/null || true
	[ -d "$WORK/copy" ] && su postgres -c "$BIN/pg_ctl -D $WORK/copy -m immediate stop" >/dev/null 2>&1 || true
	jobs -p | xargs -r kill 2>/dev/null || true
	q "$ADMIN" -c "DROP DATABASE IF EXISTS $DB WITH (FORCE)" 2>/dev/null || true
	for r in fence_app_old fence_app_new fence_dbowner fence_owner; do q "$ADMIN" -c "DROP ROLE IF EXISTS $r" 2>/dev/null || true; done
	rm -rf "$WORK"
}
trap cleanup EXIT

echo "== setup: roles, database, schema"
q "$ADMIN" <<SQL
CREATE ROLE fence_owner NOLOGIN;
CREATE ROLE fence_app_old LOGIN IN ROLE fence_owner;
CREATE ROLE fence_app_new LOGIN IN ROLE fence_owner;
CREATE ROLE fence_dbowner LOGIN;
GRANT pg_signal_backend TO fence_dbowner;
CREATE DATABASE $DB OWNER fence_dbowner;
SQL
q "$(echo "$ADMIN" | sed "s#/[^/]*\$#/$DB#")" <<'SQL'
CREATE SCHEMA app AUTHORIZATION fence_owner;
SET ROLE fence_owner;
CREATE TABLE app.note (id serial PRIMARY KEY, body text NOT NULL);
SQL
OWNER_ARGS=(-X -h $H -p "$PORT" -U fence_dbowner -d $DB -v ON_ERROR_STOP=1)
RUNNER="postgres://postgres@$H:$PORT/$DB"

echo "== pgbouncer (transaction pooling) on :$POOL_PORT"
cat >"$WORK/pgbouncer.ini" <<INI
[databases]
$DB = host=$H port=$PORT dbname=$DB
[pgbouncer]
listen_addr = $H
listen_port = $POOL_PORT
auth_type = trust
auth_file = $WORK/users.txt
pool_mode = transaction
pidfile = $WORK/pgbouncer.pid
logfile = $WORK/pgbouncer.log
unix_socket_dir =
server_login_retry = 1
INI
printf '"fence_app_old" ""\n"fence_app_new" ""\n' >"$WORK/users.txt"
chown -R postgres "$WORK"
su postgres -c "pgbouncer -d $WORK/pgbouncer.ini"
sleep 1
check "pooled write before the fence" "$(writes pool fence_app_old)" written

open_fence() { psql "${OWNER_ARGS[@]}" -f "$D/write-fence.open.sql" 2>&1; }
close_fence() { PGOPTIONS='-c default_transaction_read_only=off' psql "${OWNER_ARGS[@]}" "$@" -f "$D/write-fence.close.sql" 2>&1; }
verify_fence() { psql -X -q -h $H -p "${2:-$PORT}" -U fence_app_new -d $DB -At "${@:3}" -f "$D/write-fence.verify.sql" 2>&1 | tr '\n' ' '; }
rows() { q "$RUNNER" -c "SELECT count(*) FROM app.note WHERE body = '$1'"; }

echo "== 0. an owner that cannot see other roles' sessions may not open the fence"
check "open refuses without pg_read_all_stats" "$(open_fence | grep -c 'needs pg_read_all_stats')" 1
check "  and set nothing" "$(q "$RUNNER" -c "SELECT count(*) FROM pg_db_role_setting WHERE setdatabase = (SELECT oid FROM pg_database WHERE datname = current_database())")" 0
q "$ADMIN" -c "GRANT pg_read_all_stats TO fence_dbowner"

echo "== 1. fence open; previous database setting absent"
# Sessions alive before the fence that try to write after it: one direct, one through the pooler.
{ echo "SELECT 1;"; sleep 4; echo "INSERT INTO app.note (body) VALUES ('existing-direct');"; } |
	psql -X -h $H -p "$PORT" -U fence_app_old -d $DB >"$WORK/s1.out" 2>&1 &
{ echo "SELECT 1;"; sleep 4; echo "INSERT INTO app.note (body) VALUES ('existing-pooled');"; } |
	psql -X -h $H -p "$POOL_PORT" -U fence_app_old -d $DB >"$WORK/s2.out" 2>&1 &
sleep 1
out=$(open_fence); echo "$out" | sed 's/^/  | /'
check "open: previous recorded" "$(grep -o 'previous_database_setting = [a-z]*' <<<"$out")" "previous_database_setting = absent"
check "open: other sessions ended, none survives" "$(grep -c 'sessions_predating_fence = 0' <<<"$out")" 1
OPENED_AT=$(grep -oP '(?<=fence_opened_at = )[^ ]+ [^ ]+' <<<"$out")
wait
check "existing direct session wrote nothing" "$(rows existing-direct)" 0
check "existing pooled session wrote nothing" "$(rows existing-pooled)" 0
v=$(verify_fence x "$PORT" -v opened_at="$OPENED_AT")
check "verify (fence open)" "$(grep -o 't|on 0' <<<"$v") $(grep -o 'write_refused = [a-z]*' <<<"$v")" "t|on 0 write_refused = true"
check "direct write, previous login" "$(writes as fence_app_old)" refused
check "pooled write, previous login (pooler reconnects)" "$(writes pool fence_app_old)" refused
check "direct write, candidate login" "$(writes as fence_app_new)" refused
check "migration runner with the opt-out" "$(PGOPTIONS='-c default_transaction_read_only=off' writes as postgres)" written
check "any session can opt out (a default, not a boundary)" \
	"$(as fence_app_old -c "SET default_transaction_read_only = off" -c "INSERT INTO app.note (body) VALUES ('self-opt-out')" >/dev/null 2>&1 && echo written || echo refused)" written
check "a second open refuses (already open)" "$(open_fence | grep -c 'already open')" 1
drain=$(PGOPTIONS='-c default_transaction_read_only=on' psql -X -At -h $H -p "$PORT" -U fence_app_new -d $DB -f "$D/write-fence.drain.sql" 2>&1)
echo "$drain" | sed 's/^/  | drain (previous schema): /'
check "drain on the previous schema reports graph writes unknown" "$(grep -c '^graph_writes_in_flight|unknown' <<<"$drain")" 1

echo "== 2. restore point taken with the fence OPEN comes back fenced"
su postgres -c "$BIN/pg_basebackup -h $H -p $PORT -U postgres -D $WORK/copy -X stream -c fast" >/dev/null
su postgres -c "$BIN/pg_ctl -D $WORK/copy -o '-p $COPY_PORT -k /tmp -c listen_addresses=$H' -l $WORK/copy.log -w start" >/dev/null
check "restored copy: fence open" "$(psql -X -At -h $H -p $COPY_PORT -U fence_app_new -d $DB -c "SHOW default_transaction_read_only")" on
check "restored copy: application write" "$(psql -X -At -h $H -p $COPY_PORT -U fence_app_new -d $DB -c "INSERT INTO app.note (body) VALUES ('copy')" >/dev/null 2>&1 && echo written || echo refused)" refused
su postgres -c "$BIN/pg_ctl -D $WORK/copy -m fast -w stop" >/dev/null; rm -rf "$WORK/copy"

echo "== 3. promotion: the previous deployment's login is retired"
out=$(PGOPTIONS='-c default_transaction_read_only=off' psql -X -At -v ON_ERROR_STOP=1 "$RUNNER" -v old_role=fence_app_old -v new_role=fence_app_new -f "$D/write-fence.retire-role.sql" 2>&1); echo "$out" | sed 's/^/  | /'
check "retire-role: retired, no session left" "$(tail -1 <<<"$out")" "t|0"
check "previous login, direct" "$(as fence_app_old -c 'SELECT 1' 2>&1 | grep -c 'not permitted to log in')" 1
check "previous login, pooled" "$(writes pool fence_app_old | grep -c '^error:')" 1
check "retire-role refuses old = new" "$(psql -X -At -v ON_ERROR_STOP=1 "$RUNNER" -v old_role=fence_app_new -v new_role=fence_app_new -f "$D/write-fence.retire-role.sql" 2>&1 | grep -c 'must differ')" 1

echo "== 4. close restores the recorded previous value (absent)"
check "close without previous refuses" "$(close_fence | grep -c 'never assumes the default')" 1
out=$(close_fence -v previous=absent); echo "$out" | sed 's/^/  | /'
check "close: previous restored" "$(grep -c '^ t$' <<<"$out")" 1
v=$(verify_fence x "$PORT")
check "verify (fence closed)" "$(grep -o 'f|off' <<<"$v") $(grep -o 'write_refused = [a-z]*' <<<"$v")" "f|off write_refused = false"
check "probe left nothing behind" "$(q "$RUNNER" -c "SELECT to_regclass('public.write_fence_probe') IS NULL")" t
check "candidate login writes" "$(writes as fence_app_new)" written
check "candidate login writes, pooled" "$(writes pool fence_app_new)" written
check "previous login still cannot connect" "$(writes as fence_app_old | grep -c '^error:')" 1

echo "== 5. restore point taken with the fence CLOSED comes back writable"
su postgres -c "$BIN/pg_basebackup -h $H -p $PORT -U postgres -D $WORK/copy -X stream -c fast" >/dev/null
su postgres -c "$BIN/pg_ctl -D $WORK/copy -o '-p $COPY_PORT -k /tmp -c listen_addresses=$H' -l $WORK/copy.log -w start" >/dev/null
check "restored copy: fence closed" "$(psql -X -At -h $H -p $COPY_PORT -U fence_app_new -d $DB -c "SHOW default_transaction_read_only")" off
check "restored copy: candidate writes" "$(psql -X -At -h $H -p $COPY_PORT -U fence_app_new -d $DB -c "INSERT INTO app.note (body) VALUES ('copy')" >/dev/null 2>&1 && echo written || echo refused)" written
su postgres -c "$BIN/pg_ctl -D $WORK/copy -m fast -w stop" >/dev/null; rm -rf "$WORK/copy"
q "$ADMIN" -c "ALTER ROLE fence_app_old LOGIN"   # recovery path: the previous deployment's login back
check "recovery: previous login restored" "$(writes as fence_app_old)" written

echo "== 6. previous database setting explicitly off"
q "$ADMIN" -c "ALTER DATABASE $DB SET default_transaction_read_only = off"
out=$(open_fence)
check "open: previous recorded" "$(grep -o 'previous_database_setting = [a-z]*' <<<"$out")" "previous_database_setting = off"
out=$(close_fence -v previous=off)
check "close: off restored (not reset to absent)" "$(q "$RUNNER" -c "SELECT s FROM pg_db_role_setting r, unnest(r.setconfig) s WHERE r.setdatabase = (SELECT oid FROM pg_database WHERE datname = current_database()) AND r.setrole = 0")" "default_transaction_read_only=off"
q "$ADMIN" -c "ALTER DATABASE $DB RESET default_transaction_read_only"

echo "== 7. a role-level setting outranks the database: the open refuses"
q "$ADMIN" -c "ALTER ROLE fence_app_old IN DATABASE $DB SET default_transaction_read_only = off"
check "open refuses (role in database)" "$(open_fence | grep -c 'outranks the database setting for: fence_app_old')" 1
q "$ADMIN" -c "ALTER ROLE fence_app_old IN DATABASE $DB RESET default_transaction_read_only"
q "$ADMIN" -c "ALTER ROLE fence_app_new SET default_transaction_read_only = off"
check "open refuses (role in all databases)" "$(open_fence | grep -c 'fence_app_new (all databases)')" 1
q "$ADMIN" -c "ALTER ROLE fence_app_new RESET default_transaction_read_only"
check "nothing was set by a refused open" "$(q "$RUNNER" -c "SELECT count(*) FROM pg_db_role_setting WHERE setdatabase = (SELECT oid FROM pg_database WHERE datname = current_database())")" 0

echo "== 8. a session the fence owner may not end fails the open"
psql -X -h $H -p "$PORT" -U postgres -d $DB -c "SELECT pg_sleep(6)" >/dev/null 2>&1 &
sleep 1
out=$(open_fence || true)
check "open refuses a superuser session it may not end" "$(grep -c 'superuser session is connected' <<<"$out")" 1
check "  before setting anything" "$(q "$RUNNER" -c "SELECT count(*) FROM pg_db_role_setting WHERE setdatabase = (SELECT oid FROM pg_database WHERE datname = current_database())")" 0
wait

if [ -n "${MIGRATED_DB:-}" ]; then
	echo "== 9. drain on the migrated schema ($MIGRATED_DB)"
	drain=$(PGOPTIONS='-c default_transaction_read_only=on' psql -X -At "$(echo "$ADMIN" | sed "s#/[^/]*\$#/$MIGRATED_DB#")" -f "$D/write-fence.drain.sql" 2>&1)
	echo "$drain" | sed 's/^/  | drain (migrated): /'
	check "drain on the migrated schema answers every count" "$(grep -cE '^[a-z_]+\|[0-9]+$' <<<"$drain")" 6
fi

[ "$fail" = 0 ] && echo "== write-fence rehearsal passed" || { echo "== write-fence rehearsal FAILED"; exit 1; }
