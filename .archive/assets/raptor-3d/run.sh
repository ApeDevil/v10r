#!/bin/sh
# Rebuilds the editable model: ./run.sh <python with bpy> <work folder>
set -e
cd "$(dirname "$0")"
"$1" shape.py "$2" 0.4
"$1" quads.py "$2"
"$1" build.py "$2" "$2/raptor.blend"
"$1" check.py "$2/raptor.blend"
