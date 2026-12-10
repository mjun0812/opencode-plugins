#!/usr/bin/env bash
# Release: sync the version into every package.json, commit, tag, and push.
# Usage: mise run release <version>   (e.g. mise run release 0.2.0)
set -euo pipefail

version="${1:?usage: mise run release <version> (e.g. 0.2.0)}"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || {
    echo "invalid version: $version (expected X.Y.Z)"
    exit 1
}
[[ -z "$(git status --porcelain)" ]] || {
    echo "working tree is not clean; commit or stash changes first"
    exit 1
}
if git rev-parse "v$version" > /dev/null 2>&1; then
    echo "tag v$version already exists"
    exit 1
fi

for manifest in packages/*/package.json; do
    (cd "$(dirname "$manifest")" && bun pm pkg set version="$version")
    echo "$manifest: version -> $version"
done
oxfmt packages/*/package.json
# bun.lock records each workspace package's version.
bun install --lockfile-only

git commit -am "chore: release v$version"
git tag "v$version"
git push origin HEAD "v$version"
echo "released v$version"
