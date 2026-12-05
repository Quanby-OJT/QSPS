#!/usr/bin/env bash
# RON-245 (TOR R174, R204): builds the turnover release folder from a git ref.
#
#   scripts/turnover/build-source-bundle.sh <tag|branch|HEAD> <out folder>
#
# Run it from a clone of the repository, at release time (CI or by hand). The
# folder it writes is what the server's TURNOVER_SOURCE_DIR points to; the
# turnover export copies it into the encrypted archive:
#
#   <out>/qsps-<version>.bundle   the ref with its full git history
#                                 (git clone qsps-<version>.bundle qsps)
#   <out>/qsps-<version>.tar.gz   the source at that commit, as plain files
#   <out>/SOURCE.json             ref, commit, version, time and sha256 of both
#   <out>/docs/**                 the system documentation at that commit
#   <out>/config/**               every .env.example at that commit (templates only)
#
# Only tracked files are read (git archive / git show), so untracked .env
# files never get in; it refuses a ref that tracks a real .env file.
set -euo pipefail

usage() {
	echo "Usage: $0 <tag|branch|HEAD> <out folder>" >&2
	exit 2
}

ref="${1:-}"
out="${2:-}"
[[ -n "$ref" && -n "$out" ]] || usage

git rev-parse --is-inside-work-tree >/dev/null 2>&1 || {
	echo "Run this inside a clone of the QSPS repository." >&2
	exit 1
}

commit="$(git rev-parse --verify --quiet "${ref}^{commit}")" || {
	echo "Unknown ref: $ref" >&2
	exit 1
}
# git bundle needs a ref name (a tag, a branch or HEAD), not a bare commit id.
if [[ "$ref" != "HEAD" && -z "$(git rev-parse --symbolic-full-name "$ref" 2>/dev/null)" ]]; then
	echo "Give a tag, a branch or HEAD, not a commit id (git bundle needs a ref): tag the commit first." >&2
	exit 1
fi

if [[ -e "$out" && -n "$(ls -A "$out" 2>/dev/null)" ]]; then
	echo "$out exists and is not empty; choose a new folder." >&2
	exit 1
fi

secret_env="$(git ls-tree -r --name-only "$commit" | grep -E '(^|/)\.env(\.[^/]*)?$' | grep -vE '\.example$' || true)"
if [[ -n "$secret_env" ]]; then
	echo "Refusing: $ref tracks env files that may hold secrets:" >&2
	echo "$secret_env" >&2
	exit 1
fi

version="$(git describe --tags --always "$commit" | tr '/ ' '--')"
name="qsps-${version}"
mkdir -p "$out"

echo "Bundling $ref ($commit) as $name"
git bundle create "$out/$name.bundle" "$ref" >/dev/null 2>&1
git bundle verify "$out/$name.bundle" >/dev/null 2>&1 || {
	echo "git bundle verify failed for $out/$name.bundle" >&2
	exit 1
}
git archive --format=tar.gz --prefix="$name/" -o "$out/$name.tar.gz" "$commit"

if git cat-file -e "$commit:docs" 2>/dev/null; then
	# Extract from inside the folder: GNU tar reads "C:\..." in -C/-f as a remote host.
	git archive --format=tar "$commit" docs | (cd "$out" && tar -x)
else
	echo "Warning: $ref has no docs/ folder; the turnover will mark docs as missing." >&2
fi

templates=0
while IFS= read -r path; do
	[[ -n "$path" ]] || continue
	mkdir -p "$out/config/$(dirname "$path")"
	git show "$commit:$path" >"$out/config/$path"
	templates=$((templates + 1))
done < <(git ls-tree -r --name-only "$commit" | grep -E '(^|/)\.env\.example$' || true)

sha() { sha256sum "$1" | cut -d' ' -f1; }
size() { wc -c <"$1" | tr -d ' '; }
created="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
cat >"$out/SOURCE.json" <<JSON
{
  "ref": "$ref",
  "commit": "$commit",
  "version": "$version",
  "createdAt": "$created",
  "bundle": { "file": "$name.bundle", "sizeBytes": $(size "$out/$name.bundle"), "sha256": "$(sha "$out/$name.bundle")" },
  "snapshot": { "file": "$name.tar.gz", "sizeBytes": $(size "$out/$name.tar.gz"), "sha256": "$(sha "$out/$name.tar.gz")" },
  "envTemplates": $templates,
  "restore": "git clone $name.bundle qsps && cd qsps && git checkout $commit"
}
JSON

echo "Release folder ready: $out"
echo "  $name.bundle, $name.tar.gz, SOURCE.json, docs/, config/ ($templates env templates)"
echo "Mount it read-only on the backend and set TURNOVER_SOURCE_DIR to its path."
