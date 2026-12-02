#!/usr/bin/env bash
# MOB-6: release signing material is never committed.
#
# The Android upload key, the App Store Connect key and the Google Play service
# account belong to BOQ and live in the CI environment secrets (see
# docs/MOBILE-RELEASE.md). This fails when a file that looks like one of them
# is tracked by git, so a slip is caught in review rather than after a push.
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

named=$(git ls-files | grep -E '(^|/)key\.properties$|\.(jks|keystore|p12|pfx|mobileprovision)$|(^|/)AuthKey_[A-Za-z0-9]+\.p8$' || true)
service_accounts=$(git grep -l -E '"type"[[:space:]]*:[[:space:]]*"service_account"' -- . ':!node_modules' || true)

if [ -n "$named" ] || [ -n "$service_accounts" ]; then
  echo "A file that looks like release signing material is committed:" >&2
  [ -n "$named" ] && echo "$named" | sed 's/^/  /' >&2
  [ -n "$service_accounts" ] && echo "$service_accounts" | sed 's/^/  (service account) /' >&2
  echo "Remove it from git and keep it in the CI environment secrets instead." >&2
  exit 1
fi

echo "No signing keys are committed."
