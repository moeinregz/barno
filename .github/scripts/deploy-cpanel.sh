#!/usr/bin/env bash
set -euo pipefail

: "${CPANEL_SSH_HOST:?Set CPANEL_SSH_HOST in GitHub Actions variables}"
: "${CPANEL_SSH_KEY:?Set CPANEL_SSH_KEY in GitHub Actions secrets}"
: "${CPANEL_KNOWN_HOSTS:?Set CPANEL_KNOWN_HOSTS in GitHub Actions secrets}"
port=${CPANEL_SSH_PORT:-22}
[[ $CPANEL_SSH_HOST =~ ^[A-Za-z0-9][A-Za-z0-9.-]*$ ]] || { echo "Invalid SSH hostname" >&2; exit 1; }
[[ $port =~ ^[0-9]{1,5}$ ]] && (( 10#$port >= 1 && 10#$port <= 65535 )) ||
  { echo "Invalid SSH port" >&2; exit 1; }

scratch=$(mktemp -d)
remote_stage=
cleanup() {
  if [[ -n $remote_stage ]]; then
    ssh -F "$scratch/ssh_config" cargo-cpanel "rm -rf -- '$remote_stage'" >/dev/null || true
  fi
  rm -rf -- "$scratch"
}
trap cleanup EXIT
umask 077
printf '%s\n' "$CPANEL_SSH_KEY" > "$scratch/identity"
printf '%s\n' "$CPANEL_KNOWN_HOSTS" > "$scratch/known_hosts"
unset CPANEL_SSH_KEY CPANEL_KNOWN_HOSTS

cat > "$scratch/ssh_config" <<SSH
Host cargo-cpanel
  HostName $CPANEL_SSH_HOST
  Port $port
  User barnoexpress
  IdentityFile $scratch/identity
  IdentitiesOnly yes
  BatchMode yes
  StrictHostKeyChecking yes
  UserKnownHostsFile $scratch/known_hosts
  ConnectTimeout 15
SSH

test -f client/dist/index.html
test -f server/src/index.js
test -f server/package-lock.json
app=/home/barnoexpress/cargo-server

# Resolve the cPanel application environment and verify the target before transferring any files.
remote_paths=$(ssh -F "$scratch/ssh_config" cargo-cpanel 'bash -s' <<'REMOTE'
set -euo pipefail
app=/home/barnoexpress/cargo-server
test -f "$app/src/index.js"
test -f "$app/package.json"
command -v tar >/dev/null
command -v cp >/dev/null
shopt -s nullglob
matches=(/home/barnoexpress/nodevenv/cargo-server/*/bin/activate)
if [[ ${#matches[@]} -ne 1 ]]; then
  echo "Expected one cPanel Node activation script for cargo-server." >&2
  exit 1
fi
stage=$(mktemp -d /home/barnoexpress/.cargo-deploy.XXXXXXXX)
printf '%s %s\n' "${matches[0]}" "$stage"
REMOTE
)
read -r activate stage <<< "$remote_paths"
[[ $stage =~ ^/home/barnoexpress/\.cargo-deploy\.[A-Za-z0-9]{8}$ ]] ||
  { echo "Unexpected remote staging path" >&2; exit 1; }
remote_stage=$stage
[[ $activate =~ ^/home/barnoexpress/nodevenv/cargo-server/[0-9]+([.][0-9]+)*/bin/activate$ ]] ||
  { echo "Unexpected cPanel Node activation path" >&2; exit 1; }

# Only deploy the tracked application files and the frontend build.
mkdir -p "$scratch/release/public"
git archive HEAD server | tar -x --strip-components=1 -C "$scratch/release"
cp -r client/dist/. "$scratch/release/public/"
chmod -R u+rwX,go+rX "$scratch/release"
tar -czf - -C "$scratch/release" package.json package-lock.json prisma scripts src public |
  ssh -F "$scratch/ssh_config" cargo-cpanel "tar -xzf - -C '$remote_stage'"

ssh -F "$scratch/ssh_config" cargo-cpanel bash -s -- "$activate" "$remote_stage" <<'REMOTE'
set -eo pipefail
app=/home/barnoexpress/cargo-server
stage=$2
cd "$app"
source "$1"

test -f "$stage/src/index.js"
test -f "$stage/public/index.html"
cp -R -- "$stage"/{package.json,package-lock.json,prisma,scripts,src} "$app/"
mkdir -p public
mv -- "$stage/public/index.html" "$stage/index.html"
cp -R -- "$stage/public/." public/

release_hash=$(cat package.json package-lock.json prisma/schema.prisma | sha256sum | cut -d' ' -f1)
installed_hash=$(cat tmp/cargo-deps.sha256 2>/dev/null || true)
if [[ $installed_hash != "$release_hash" ]] || [[ ! -x node_modules/.bin/prisma ]]; then
  npm install --omit=dev --no-audit --no-fund
  mkdir -p tmp
  printf '%s\n' "$release_hash" > tmp/cargo-deps.sha256
fi
mkdir -p tmp
mv -f -- "$stage/index.html" public/index.html
touch tmp/restart.txt
REMOTE

asset=$(sed -nE 's#.*src="(/assets/[^"]+\.js)".*#\1#p' client/dist/index.html)
[[ $asset =~ ^/assets/[A-Za-z0-9._-]+\.js$ ]] || { echo "Frontend entry bundle not found" >&2; exit 1; }

curl --fail --silent --show-error --retry 8 --retry-all-errors --retry-delay 4 --max-time 15 \
  https://www.barnoexpress.ir/api/health
for attempt in {1..8}; do
  if page=$(curl --fail --silent --show-error --max-time 15 "https://www.barnoexpress.ir/?deploy=${asset##*/}") &&
    [[ $page == *"$asset"* ]]; then
    echo
    echo "Production is serving $asset"
    exit 0
  fi
  sleep 4
done
echo "The homepage did not reference the newly deployed bundle." >&2
exit 1
