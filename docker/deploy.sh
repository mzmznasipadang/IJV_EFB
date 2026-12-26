#!/usr/bin/env bash
set -euo pipefail
umask 022

revision=${1:-}
if [[ $# != 1 || ! $revision =~ ^[0-9a-f]{40}$ ]]; then
  echo "Usage: deploy-ijv-efb <commit SHA>" >&2
  exit 2
fi

app=/opt/ijv-efb
repo=/srv/gitea/data/git/repositories/mzmznasipadang/ijvefb.git
mkdir -p "$app/releases"
exec 9>"$app/.deploy.lock"
flock 9

repository() {
  git -c safe.directory="$repo" --git-dir="$repo" "$@"
}

compose() {
  local release=$1 tag=$2
  shift 2
  EFB_IMAGE_TAG="$tag" docker compose --project-name ijv-efb \
    --env-file "$app/.env" --project-directory "$release" -f "$release/compose.yaml" "$@"
}

# The new EFB: its own project, with the settings of the current EFB.
compose_next() {
  local release=$1
  shift
  docker compose --project-name ijv-efb-next --env-file "$app/.env" \
    --project-directory "$release/efb-next" -f "$release/efb-next/compose.yaml" "$@"
}

# Own line so set -e aborts if the repository can't be read (inside [[ ]] a failure is ignored).
head=$(repository rev-parse --verify refs/heads/main)
if [[ $head != "$revision" ]]; then
  echo "Skipping $revision because main has advanced."
  exit 0
fi

previous=$(readlink -f "$app/current" || true)
previous_tag=latest
if [[ -f "$previous/compose.yaml" ]]; then
  previous_tag=${previous##*/}
else
  previous=$app
fi

release="$app/releases/$revision"
mkdir -p "$release"
repository archive "$revision" | tar -xf - -C "$release"
compose "$release" "$revision" build

head=$(repository rev-parse --verify refs/heads/main)
if [[ $head != "$revision" ]]; then
  echo "Skipping activation of $revision because main has advanced."
  exit 0
fi

# --remove-orphans stops services a release dropped (weather-service moved into web).
if ! compose "$release" "$revision" up -d --no-build --remove-orphans --wait --wait-timeout 120; then
  echo "Deployment failed health checks. Restoring $previous_tag." >&2
  compose "$previous" "$previous_tag" up -d --no-build --remove-orphans --wait --wait-timeout 120
  exit 1
fi

ln -sfn "$release" "$app/current.next"
mv -Tf "$app/current.next" "$app/current"

# After the current EFB, so a fault in the new one never stops or undoes that deploy.
if ! { compose_next "$release" build && compose_next "$release" up -d --no-build --wait --wait-timeout 120; }; then
  echo "The new EFB failed to deploy. Restoring $previous_tag." >&2
  compose_next "$previous" up -d --build --wait --wait-timeout 120
  exit 1
fi

# Keep only the new release and the rollback target; pruning must never fail a good deploy.
prune_releases() {
  local dir sha failed=0
  for dir in "$app"/releases/*; do
    [[ -d $dir ]] || continue
    sha=${dir##*/}
    [[ $sha =~ ^[0-9a-f]{40}$ && $sha != "$revision" && $sha != "${previous##*/}" ]] || continue
    docker image rm "ijv-efb-web:$sha" "ijv-efb-weather:$sha" "ijv-efb-hoppie-poller:$sha" >/dev/null 2>&1 || true
    rm -rf -- "$dir" || failed=1
  done
  return "$failed"
}
prune_releases || echo "Warning: failed to prune some old releases in $app/releases." >&2
echo "Deployed $revision to ijv-efb and ijv-efb-next."
