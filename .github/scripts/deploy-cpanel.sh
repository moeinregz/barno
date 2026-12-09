#!/usr/bin/env bash
set -eo pipefail

app=/home/barnoexpress/cargo-server
state=/home/barnoexpress/.barno-deploy
base=https://raw.githubusercontent.com/moeinregz/barno/cpanel-builds
mode=${1:-deploy}
[[ $mode == deploy || $mode == --check || $mode == --reuse-deps ]] || exit 2
if [[ $(id -un) != barnoexpress ]]; then
  echo 'Run the deploy script as barnoexpress.' >&2
  exit 1
fi

umask 077
mkdir -p "$state"
exec 9>"$state/lock"
flock -n 9 || exit 0
stage=$(mktemp -d "$state/stage.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT

download() {
  curl --proto '=https' --fail --silent --show-error --location \
    --connect-timeout 12 --max-time 60 --retry 2 -o "$stage/$1" "$base/$1"
}

download barno-server.sha256
read -r digest archive < "$stage/barno-server.sha256"
[[ $digest =~ ^[a-f0-9]{64}$ && $archive == barno-server.tar.gz ]]
if [[ $mode != --check ]] && [[ $(cat "$state/installed.sha256" 2>/dev/null || true) == "$digest" ]]; then
  exit 0
fi
download barno-server.tar.gz
(cd "$stage" && printf '%s  %s\n' "$digest" "$archive" | sha256sum -c -)
mkdir "$stage/release"
tar -xzf "$stage/$archive" -C "$stage/release"
release=$stage/release
test -f "$release/src/index.js"
test -f "$release/public/index.html"
asset=$(sed -nE 's#.*src="(/assets/[^"]+\.js)".*#\1#p' "$release/public/index.html")
[[ $asset =~ ^/assets/[A-Za-z0-9._-]+\.js$ ]]
test -f "$release/public$asset"
if [[ $mode == --check ]]; then
  echo "HTTPS download and package verification passed."
  exit 0
fi

test -f "$app/src/index.js"
test -f "$app/package.json"
shopt -s nullglob
node_envs=(/home/barnoexpress/nodevenv/cargo-server/*/bin/activate)
if [[ ${#node_envs[@]} -ne 1 ]]; then
  echo 'Expected one active cPanel Node environment for cargo-server.' >&2
  exit 1
fi
cd "$app"
source "${node_envs[0]}"

# Copy managed paths only. Keep the host configuration and user files.
umask 022
cp -R -- "$release"/{package.json,package-lock.json,prisma,scripts,src} "$app/"
mkdir -p public tmp
mv -- "$release/public/index.html" "$stage/index.html"
cp -R -- "$release/public/." public/

release_hash=$(cat package.json package-lock.json prisma/schema.prisma | sha256sum | cut -d' ' -f1)
installed_hash=$(cat tmp/cargo-deps.sha256 2>/dev/null || true)
prisma_cli=$app/node_modules/prisma/build/index.js
if [[ $installed_hash != "$release_hash" || ! -f $prisma_cli ]]; then
  if [[ $mode == --reuse-deps ]]; then
    npm ls --omit=dev --depth=0 >/dev/null
  else
    npm install --ignore-scripts --omit=dev --no-audit --no-fund
  fi
  test -f "$prisma_cli"
  node "$prisma_cli" generate --schema "$app/prisma/schema.prisma"
  printf '%s\n' "$release_hash" > tmp/cargo-deps.sha256
fi
mv -f -- "$stage/index.html" public/index.html
touch tmp/restart.txt

for attempt in {1..8}; do
  if curl --fail --silent --show-error --max-time 10 https://www.barnoexpress.ir/api/health >/dev/null &&
    page=$(curl --fail --silent --show-error --max-time 10 "https://www.barnoexpress.ir/?deploy=${asset##*/}") &&
    [[ $page == *"$asset"* ]]; then
    printf '%s\n' "$digest" > "$stage/installed.sha256"
    mv -f -- "$stage/installed.sha256" "$state/installed.sha256"
    echo "Deployed $asset"
    exit 0
  fi
  sleep 4
done
echo 'The new bundle did not pass the live site check.' >&2
exit 1
