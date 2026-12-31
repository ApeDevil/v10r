#!/bin/sh
# Rebuilds the whole figure from the head: body/run.sh <python with bpy> <velo-head.blend> <work folder>
set -e
cd "$(dirname "$0")"
mkdir -p "$3"
"$1" skeleton.py "$3"
"$1" ../restyle/skull.py "$3" 0.5
"$1" ../restyle/bones.py "$3" 0.85
"$1" rig.py "$2" "$3" "$3/velo-jointed.blend"
"$1" ../restyle/dress.py "$3/velo-jointed.blend" "$3" "$3/velo-rigged.blend" warm
"$1" inner.py "$3/velo-rigged.blend" "$3/inner.npz"
"$1" wear.py "$3/inner.npz" "$3/sims" dress
"$1" wear.py "$3/inner.npz" "$3/sims" clips
"$1" proof.py "$3/inner.npz" "$3/sims"
"$1" motion.py "$3/velo-rigged.blend" "$3/velo-moving.blend"
"$1" closet.py "$3/velo-moving.blend" "$3/sims" "$3/velo.blend"
for part in 0 1 2 3; do
	"$1" check.py "$3/velo.blend" "$part/4"
done
"$1" woven.py "$3/inner.npz" "$3/sims" "$3/sims/mark.npz" "$3/woven.pkl"
"$1" web.py "$3/velo.blend" "$3/woven.pkl" "$3/velo.glb"
