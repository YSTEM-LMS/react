#!/usr/bin/env bash
set -euo pipefail
umask 077

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

: "${DEPLOY_ENV:?Deployment environment required}"
: "${VM_SSH_HOST:?VM hostname required}"
: "${VM_SSH_USER:?VM username required}"
: "${VM_SSH_PRIVATE_KEY:?Deployment SSH key required}"
: "${VM_SSH_KNOWN_HOSTS:?Pinned host keys required}"

case "$DEPLOY_ENV" in
  staging|production) ;;
  *) echo "Invalid deployment environment"; exit 1 ;;
esac

[[ "$VM_SSH_HOST" =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]*$ ]]
[[ "$VM_SSH_USER" =~ ^[a-z_][a-z0-9_-]*$ ]]

directory="$(mktemp -d)"
trap 'rm -rf "$directory"' EXIT

printf '%s\n' "$VM_SSH_PRIVATE_KEY" > "$directory/key"
printf '%s\n' "$VM_SSH_KNOWN_HOSTS" > "$directory/known_hosts"

chmod 600 "$directory/key" "$directory/known_hosts"

ssh-keygen -F "$VM_SSH_HOST" \
  -f "$directory/known_hosts" >/dev/null

export DEPLOY_REQUEST_PATH="$directory/request.json"

node --input-type=module <<'NODE'
import { readFile, writeFile } from 'node:fs/promises';

import {
  validateManifest,
  assertCurrentMain
} from './scripts/deploy/release.mjs';

const manifest = validateManifest(
  JSON.parse(await readFile('release-manifest.json', 'utf8'))
);

if (manifest.commit !== process.env.RELEASE_COMMIT) {
  throw new Error('Release commit mismatch');
}

await assertCurrentMain(manifest.commit);

await writeFile(
  process.env.DEPLOY_REQUEST_PATH,
  JSON.stringify({
    environment: process.env.DEPLOY_ENV,
    manifest
  }),
  { mode: 0o600 }
);
NODE

unset VM_SSH_PRIVATE_KEY VM_SSH_KNOWN_HOSTS GITHUB_TOKEN

ssh -F /dev/null \
  -T \
  -i "$directory/key" \
  -o BatchMode=yes \
  -o IdentitiesOnly=yes \
  -o StrictHostKeyChecking=yes \
  -o UserKnownHostsFile="$directory/known_hosts" \
  -o GlobalKnownHostsFile=/dev/null \
  -o ClearAllForwardings=yes \
  -o ForwardAgent=no \
  -o ConnectTimeout=10 \
  -o ServerAliveInterval=15 \
  -o ServerAliveCountMax=3 \
  "$VM_SSH_USER@$VM_SSH_HOST" \
  /usr/local/bin/ystem-deploy \
  < "$directory/request.json"
