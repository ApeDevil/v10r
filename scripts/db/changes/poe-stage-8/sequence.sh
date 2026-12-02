#!/usr/bin/env bash
# sequence.sh — print the Stage 8 migrations in release order, one path per line, from
# migrations.manifest (never a filename glob: `0*.sql` silently dropped M10).
#
#   bash scripts/db/changes/poe-stage-8/sequence.sh              # M1–M10, M6 included
#   bash scripts/db/changes/poe-stage-8/sequence.sh --defer M6   # M1–M10 with M6 held back
#
# Only a migration marked `deferrable` can be held back; anything else is refused.
set -euo pipefail
DIR=$(cd "$(dirname "$0")" && pwd)
DEFER=
if [ "${1:-}" = --defer ]; then DEFER=${2:?--defer needs a migration id}; fi
found=0
while read -r id file flag; do
	[ -z "$id" ] || [[ $id == \#* ]] && continue
	[ -f "$DIR/$file" ] || { echo "sequence: $file (listed as $id) does not exist" >&2; exit 2; }
	if [ "$id" = "$DEFER" ]; then
		[ "${flag:-}" = deferrable ] || { echo "sequence: $id is not deferrable" >&2; exit 2; }
		found=1
		continue
	fi
	echo "$DIR/$file"
done < "$DIR/migrations.manifest"
if [ -n "$DEFER" ] && [ "$found" = 0 ]; then echo "sequence: no migration $DEFER" >&2; exit 2; fi
