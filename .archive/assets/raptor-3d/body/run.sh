#!/bin/sh
# Rebuilds the whole figure from the head: body/run.sh <python with bpy> <velo-head.blend> <work folder>
set -e
cd "$(dirname "$0")"
mkdir -p "$3"
"$1" skeleton.py "$3"
"$1" cloth.py "$3"
"$1" garments.py "$3"
"$1" rig.py "$2" "$3" "$3/velo-rigged.blend"
"$1" fit.py "$3/velo-rigged.blend" "$3" "$3/velo-fitted.blend"
"$1" motion.py "$3/velo-fitted.blend" "$3/velo.blend"
for part in 0 1 2 3; do
	"$1" check.py "$3/velo.blend" "$part/4"
done
"$1" web.py "$3/velo.blend" "$3/velo.glb"
