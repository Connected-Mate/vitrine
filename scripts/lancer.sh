#!/bin/zsh
# Lance Vitrine sur http://127.0.0.1:4871 (le port 4870 est pris par un autre outil local).
set -e
cd "$(dirname "$0")/.."
[ -d node_modules ] || npm install
echo "Vitrine : http://127.0.0.1:4871  (Ctrl+C pour arrêter)"
exec npx vite --host 127.0.0.1 --port 4871 --strictPort --bypass-lock
