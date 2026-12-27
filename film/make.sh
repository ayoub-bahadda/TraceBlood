#!/bin/sh
# Renders the film with Bloodshot (github.com/anomalyco/bloodshot, MIT) to film/traceblood.mp4.
# Needs a Mac with Apple silicon. Give the folder of a Bloodshot checkout, or it is fetched to ~/.cache/bloodshot.
#   film/make.sh [bloodshot-folder] [more options for the film, such as --from f0 --to f60]
set -eu
here=$(cd "$(dirname "$0")" && pwd)
shot=${1:-$HOME/.cache/bloodshot}
[ $# -gt 0 ] && shift
# The version the film was made with. Bloodshot changes a lot before 1.0.
if [ ! -d "$shot" ]; then
    git clone -q https://github.com/anomalyco/bloodshot "$shot"
    git -C "$shot" checkout -q ad6a0db
fi
cd "$shot"
[ -x target/copper_relay ] || ./scripts/bloodshot setup
mkdir -p target/traceblood-art
cp "$here"/*.png target/traceblood-art/
cp "$here/traceblood.blood" src/examples/flagship/
./scripts/bloodshot build traceblood
BLOODSHOT_DENOISE=oidn BLOODSHOT_DENOISE_QUALITY=balanced ./target/traceblood --render "$here/traceblood.mp4" "$@"
# Fast flashes can harm people. This fails if there are any.
./scripts/bloodshot qa --video "$here/traceblood.mp4" --hold 9.5..29
