#!/bin/zsh
set -euo pipefail
export PATH="/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:${PATH:-}"

root="$(cd "$(dirname "$0")/.." && pwd)"
pg="/opt/homebrew/opt/postgresql@17/bin"
data="/tmp/orbit-recommendation-pg"
port=54329
log="/tmp/orbit-recommendation-pg.log"

if [[ ! -x "$pg/initdb" ]]; then
  echo "PostgreSQL 17 is not installed. Run: brew install postgresql@17" >&2
  exit 1
fi

if "$pg/pg_isready" -p "$port" >/dev/null 2>&1; then
  echo "Port $port is already in use." >&2
  exit 1
fi

rm -rf "$data"
"$pg/initdb" -D "$data" --username="$(whoami)" --auth=trust >/dev/null
echo "wal_level = logical" >> "$data/postgresql.conf"
"$pg/pg_ctl" -D "$data" -l "$log" -o "-p $port" start >/dev/null
trap '"$pg/pg_ctl" -D "$data" -m fast stop >/dev/null' EXIT

"$pg/createdb" -p "$port" orbit_recommendations
"$pg/psql" -p "$port" -d orbit_recommendations -v ON_ERROR_STOP=1 -f "$root/scripts/test-recommendations-bootstrap.sql" >/dev/null

for file in "$root"/supabase/migrations/*.sql; do
  echo "apply $(basename "$file")"
  "$pg/psql" -p "$port" -d orbit_recommendations -v ON_ERROR_STOP=1 -f "$file" >/dev/null
done

"$pg/psql" -p "$port" -d orbit_recommendations -v ON_ERROR_STOP=1 -f "$root/scripts/test-recommendations.sql"
