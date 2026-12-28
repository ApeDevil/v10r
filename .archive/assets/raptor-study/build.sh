#!/bin/sh
# Redraw the three concepts and their review sheets: ./build.sh [output directory]
cd "$(dirname "$0")" && for c in a b c; do python3 concept_$c.py || exit 1; done
mkdir -p "${1:-review}" && node sheets.cjs "$(cd "${1:-review}" && pwd)"
