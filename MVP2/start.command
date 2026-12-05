#!/bin/zsh
# Double-click to run And Then… on http://localhost:4173
# With Node: also serves /session, so "?director=realtime" (live OpenAI voice) works. Key lives in .env.
cd "$(dirname "$0")"
( sleep 1; open -a "Google Chrome" "http://localhost:4173" ) &
if command -v node >/dev/null; then node server.mjs; else python3 -m http.server 4173; fi
