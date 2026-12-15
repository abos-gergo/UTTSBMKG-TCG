#!/bin/sh
set -eu

SERVER_URL="${SPACETIMEDB_URL:-http://spacetimedb:3000}"
DB_NAME="${SPACETIMEDB_DB:-uttsbmkg-tcg}"
WASM_PATH="/module/uttsbmkg_tcg_server.wasm"

echo "Waiting for SpacetimeDB at ${SERVER_URL}..."
ATTEMPTS=0
until spacetime sql --no-config --server "${SERVER_URL}" --anonymous -y "${DB_NAME}" "SELECT id FROM game_state" >/dev/null 2>&1 || [ "${ATTEMPTS}" -ge 30 ]; do
  if spacetime publish --no-config --server "${SERVER_URL}" --anonymous -y --bin-path "${WASM_PATH}" "${DB_NAME}" >/tmp/publish.log 2>&1; then
    echo "Published module '${DB_NAME}' successfully."
    exit 0
  fi
  ATTEMPTS=$((ATTEMPTS + 1))
  sleep 2
done

if spacetime sql --no-config --server "${SERVER_URL}" --anonymous -y "${DB_NAME}" "SELECT id FROM game_state" >/dev/null 2>&1; then
  echo "Database '${DB_NAME}' is already published and reachable."
  exit 0
fi

echo "Failed to publish module '${DB_NAME}':"
cat /tmp/publish.log || true
exit 1
