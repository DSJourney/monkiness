#!/bin/sh
# Builds both apps and puts them where Spotlight and the Finder look:
#
#   Monkiness.app      the real app, with your data
#   Monkiness Dev.app  the development build, with its own sample data
#
# Run it again after any change to bring both up to date. Quit the apps first.
#
#   npm run apps                    into /Applications
#   npm run apps -- ~/Applications  into another folder

set -eu
cd "$(dirname "$0")/.."
folder="${1:-/Applications}"

npm run tauri build -- --bundles app
npm run tauri build -- --debug --bundles app

place() {
  rm -rf "$folder/$2"
  ditto "src-tauri/target/$1/bundle/macos/Monkiness.app" "$folder/$2"
}
mkdir -p "$folder"
place release "Monkiness.app"
place debug "Monkiness Dev.app"

echo "Installed in $folder: Monkiness and Monkiness Dev"
