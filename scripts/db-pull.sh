#!/usr/bin/env bash
# Replaces the local database's data with a copy of prod's, so `pnpm dev` shows real slips.
#
# Reads prod (the linked Supabase project) and writes only to local: the local database is
# reset to the schema in supabase/migrations, then prod's public-schema rows are loaded into it.
# Anything only in the local database is lost. Needs `supabase start` running and the project
# linked (`supabase link`).
set -euo pipefail
cd "$(dirname "$0")/.."

project_id=$(sed -n 's/^project_id = "\(.*\)"/\1/p' supabase/config.toml)
container="supabase_db_${project_id}"
if [ "$(docker inspect -f '{{.State.Running}}' "$container" 2>/dev/null)" != "true" ]; then
  echo "The local database isn't running. Start it with: supabase start" >&2
  exit 1
fi

dump=$(mktemp "${TMPDIR:-/tmp}/ptx-prod-data.XXXXXX")
trap 'rm -f "$dump"' EXIT

echo "Dumping prod data…"
supabase db dump --linked --data-only --schema public -f "$dump"

echo "Resetting the local database…"
supabase db reset --local --no-seed

echo "Loading prod data into the local database…"
# psql runs inside the local Postgres container, so it needn't be installed here.
# The dump disables triggers and foreign-key checks while it loads.
docker exec -i "$container" psql --quiet -v ON_ERROR_STOP=1 --single-transaction -U postgres -d postgres < "$dump" >/dev/null

echo "Done: the local database now matches prod."
