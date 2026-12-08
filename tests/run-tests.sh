#!/bin/zsh
# Runs Scout's website tests with the JavaScript engine built into macOS (no installs needed).
#   website/tests/run-tests.sh          → just the results
#   website/tests/run-tests.sh --show   → also print every practice chat
cd "$(dirname "$0")/.." || exit 1
JSC=/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc
SHOW=false
[[ "$1" == "--show" ]] && SHOW=true
OUT=$("$JSC" -e "var SHOW_CHATS = $SHOW;" js/businesses.js js/scout.js tests/scout-tests.js 2>&1)
echo "$OUT"
echo "$OUT" | grep -q " 0 failed$"
