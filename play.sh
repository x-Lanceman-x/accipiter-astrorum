#!/bin/sh
# Starts the game and opens it in the browser. play.command runs this on a Mac.
cd "$(dirname "$0")" || exit 1

finish() {
  # Keep a double-clicked window open long enough to read the message.
  if [ -t 0 ]; then
    printf 'Press Enter to close. '
    read -r _
  fi
  exit 1
}

# A double-clicked script may not see a Node.js installed by Homebrew or its own installer.
PATH="$PATH:/usr/local/bin:/opt/homebrew/bin"
if ! command -v npm >/dev/null 2>&1; then
  echo "Accipiter Astrorum needs Node.js 22 or later."
  echo "Install it from https://nodejs.org and then run this again."
  finish
fi

echo "Starting Accipiter Astrorum. Your browser will open in a moment."
echo "The first start needs an internet connection and takes a little longer."
echo "Keep this window open while you play. Close it to stop the game."
echo
npm start -- -a localhost -o /game/ && exit 0

echo
echo "The game stopped. If the message above says EADDRINUSE, it may already be"
echo "running in another window: open http://localhost:8080/game/ in your browser."
finish
