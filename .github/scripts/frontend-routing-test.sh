#!/usr/bin/env bash
# End-to-end routing test for the single-origin frontend nginx
# (react-ystemandchess/nginx/default.conf.template).
#
# Starts the built frontend image with:
#   - stub upstreams for middleware, chess server and stockfish that echo the
#     Host, URI and X-Forwarded-Proto they received, and
#   - the real chess-client image, so the Open Board flow is checked against
#     the HTML that actually ships.
# Then requests each public path through the frontend and checks where it
# landed.
#
# Usage: frontend-routing-test.sh <frontend-image> <chessclient-image>

set -euo pipefail

FRONTEND_IMAGE="$1"
CHESSCLIENT_IMAGE="$2"
NET="routing-test-$$"
PORT="${PORT:-18080}"
BASE="http://127.0.0.1:${PORT}"
WORK="$(mktemp -d)"

cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then
    echo "---- frontend logs"
    docker logs rt-frontend 2>&1 | tail -n 40 || true
  fi
  docker rm -f rt-frontend rt-stub rt-chessclient >/dev/null 2>&1 || true
  docker network rm "$NET" >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

docker network create "$NET" >/dev/null

# The stub reuses the frontend image's nginx with its own config; pointing the
# template dir elsewhere stops the entrypoint from rendering over it.
cat > "$WORK/stub.conf" <<'EOF'
server {
    listen 8080;
    location / {
        default_type text/plain;
        return 200 "host=$host uri=$request_uri proto=$http_x_forwarded_proto\n";
    }
}
EOF
chmod 644 "$WORK/stub.conf"

docker run -d --name rt-stub --network "$NET" \
  --network-alias stub-middleware \
  --network-alias stub-chessserver \
  --network-alias stub-stockfish \
  -e NGINX_ENVSUBST_TEMPLATE_DIR=/nonexistent \
  -v "$WORK/stub.conf:/etc/nginx/conf.d/default.conf:ro" \
  "$FRONTEND_IMAGE" >/dev/null

docker run -d --name rt-chessclient --network "$NET" \
  "$CHESSCLIENT_IMAGE" >/dev/null

# nginx resolves upstream hosts when it loads, so start the frontend last.
docker run -d --name rt-frontend --network "$NET" \
  -p "127.0.0.1:${PORT}:8080" \
  -e MIDDLEWARE_UPSTREAM=http://stub-middleware:8080 \
  -e CHESS_SERVER_UPSTREAM=http://stub-chessserver:8080 \
  -e STOCKFISH_UPSTREAM=http://stub-stockfish:8080 \
  -e CHESS_CLIENT_UPSTREAM=http://rt-chessclient:80 \
  "$FRONTEND_IMAGE" >/dev/null

for _ in $(seq 1 30); do
  curl -fsS "$BASE/health" >/dev/null 2>&1 && break
  sleep 1
done
curl -fsS "$BASE/health" >/dev/null

failures=0

# expect <description> <expected-substring> <curl args...>
expect() {
  desc="$1"; want="$2"; shift 2
  if got="$(curl -sS "$@" 2>&1)" && grep -qF -- "$want" <<<"$got"; then
    echo "ok   $desc"
  else
    echo "FAIL $desc"
    echo "     wanted: $want"
    echo "     got:    $(head -c 300 <<<"$got")"
    failures=$((failures + 1))
  fi
}

# refuse <description> <unwanted-substring> <curl args...>
refuse() {
  desc="$1"; unwanted="$2"; shift 2
  got="$(curl -sS "$@" 2>&1 || true)"
  if grep -qF -- "$unwanted" <<<"$got"; then
    echo "FAIL $desc"
    echo "     found: $unwanted"
    failures=$((failures + 1))
  else
    echo "ok   $desc"
  fi
}

# --- API prefixes are stripped and routed to the right service -------------
expect "middleware: prefix stripped, query kept" \
  "host=stub-middleware uri=/user/me?x=1 " \
  -H "X-Forwarded-Proto: https" "$BASE/middleware/user/me?x=1"
expect "middleware: X-Forwarded-Proto from the edge is passed on" \
  "proto=https" \
  -H "X-Forwarded-Proto: https" "$BASE/middleware/auth/login"
expect "middleware: X-Forwarded-Proto falls back to this hop's scheme" \
  "proto=http" \
  "$BASE/middleware/auth/login"
expect "chess server: socket.io under its prefix" \
  "host=stub-chessserver uri=/socket.io/?EIO=4&transport=polling " \
  "$BASE/chessserver/socket.io/?EIO=4&transport=polling"
expect "stockfish: prefix stripped" \
  "host=stub-stockfish uri=/socket.io/?EIO=4 " \
  "$BASE/stockfishserver/socket.io/?EIO=4"
expect "legacy board socket.io path goes to the chess server" \
  "host=stub-chessserver uri=/socket.io/?EIO=4 " \
  "$BASE/socket.io/?EIO=4"

# --- Open Board (PlayStudent opens /chessclient?gameId=...) ----------------
BOARD_QUERY="gameId=g123&username=alice&challenger=alice&opponent=bob"
expect "open board: redirect keeps the query and adds the slash" \
  "Location: /chessclient/?${BOARD_QUERY}" \
  -I "$BASE/chessclient?${BOARD_QUERY}"
expect "open board: lands on the playable board" \
  'src="index.js"' \
  -fL "$BASE/chessclient?${BOARD_QUERY}"
refuse "open board: not the chess-client placeholder page" \
  "Chess Client Static Server" \
  -fL "$BASE/chessclient?${BOARD_QUERY}"
expect "open board: board stylesheet resolves" \
  "200" \
  -fs -o /dev/null -w "%{http_code}" "$BASE/chessclient/css/chessboard-1.0.0.css"
expect "open board: board script resolves" \
  "200" \
  -fs -o /dev/null -w "%{http_code}" "$BASE/chessclient/index.js"

# --- The app itself ---------------------------------------------------------
expect "app: index served at /" \
  '<div id="root">' \
  -f "$BASE/"
expect "app: client-side routes fall back to index.html" \
  '<div id="root">' \
  -f "$BASE/student-profile"

if [ "$failures" -ne 0 ]; then
  echo "$failures routing check(s) failed"
  exit 1
fi
echo "All routing checks passed"
