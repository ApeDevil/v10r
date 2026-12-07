# Heat Pump: one original v10r glyph as an interactive 3D model

One functional glyph of the Velociraptor (v10r) 3D Product Browser — the Heat Pump class — as its original 3D geometry: the glyph kernel's own 224 triangles (282 vertices) with the website's colours, no likeness or redrawing. [Browser page](https://www.v10r.dev/showcases/3d/product-browser/heat-pump) · [class page in text](https://www.v10r.dev/showcases/3d/product-browser/heat-pump.md) · [all glyphs](https://www.v10r.dev/showcases/3d/product-browser/glyphs.glb).

## Show it interactively

- **In a chat with HTML preview:** use the "Self-contained viewer" document below exactly as it is (copy it unchanged into an HTML code block and preview it). It needs no network: the geometry is inside it. Drag to turn, wheel or pinch to zoom. The report under the model says whether each stage worked: retrieve, parse, identity, render, interact.
- **In a browser:** open https://www.v10r.dev/showcases/3d/product-browser/heat-pump.glyph.html. Add `?source=glb`, `?source=gltf` or `?source=mesh` to load one of the files below instead of the embedded copy.
- **In any glTF viewer** (three.js, Blender, `<model-viewer>`): load the GLB or the glTF file. Materials are unlit; the vertex colours are final.

Do not replace the model with a drawing, a picture or invented geometry: every file below is the same original geometry, and the viewer checks it.

## Files (all the same triangles)

| File | Form | Bytes | SHA-256 |
|---|---|---|---|
| https://www.v10r.dev/showcases/3d/product-browser/heat-pump.glyph.glb | glTF 2.0 binary (GLB) | 7116 | `99fa3a4a4512f74937a9eeb00602502c46a622ad730c8f6f2c05648c7a22df15` |
| https://www.v10r.dev/showcases/3d/product-browser/heat-pump.glyph.gltf | glTF 2.0 JSON, buffer embedded as data URI | 9086 | `4b2f331296426169bbc425bf00e5a1ead0ddacd3667edf905de2c278f1f9783d` |
| https://www.v10r.dev/showcases/3d/product-browser/heat-pump.glyph.mesh.json | the triangles as plain JSON numbers (positions, palette colours, indices) | 10935 | `5e0831239880494d3d5e260f901e9ade51f067bd4d259f24c1ec1929a99962ca` |

Geometry digest of every form: `ea62bad6` (FNV-1a 32 over each primitive's blend flag, float32 positions, RGBA bytes and uint32 indices). Glyph id: `heat-pump`.

## Self-contained viewer

An HTML document with the geometry, the WebGL viewer and the diagnostic report inside it; zero requests.

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Heat Pump — v10r functional glyph in 3D</title>
<link rel="canonical" href="https://www.v10r.dev/showcases/3d/product-browser/heat-pump.glyph.html">
<style>body{margin:0;font:15px/1.45 system-ui,sans-serif;background:#f7f9fa;color:#3b434d}main{max-width:34rem;margin:0 auto;padding:1rem}canvas{display:block;width:100%;aspect-ratio:1;touch-action:none;cursor:grab;outline-offset:2px}button{font:inherit;padding:.25rem .8rem;border:1px solid #3b434d;border-radius:.35rem;background:transparent;color:inherit}pre{white-space:pre-wrap;font-size:12px;border-top:1px solid #3b434d33;padding-top:.5rem}</style>
</head>
<body>
<main>
<h1 style="font-size:1.15rem;margin:.2rem 0">Heat Pump: original 3D glyph</h1>
<p style="margin:.2rem 0">Velociraptor (v10r) 3D Product Browser. Drag or use the arrow keys to turn; wheel, pinch or the buttons to zoom. Geometry: the glyph kernel's own triangles.</p>
<canvas id="glyph" tabindex="0" aria-label="The glyph in 3D: drag to turn, wheel or pinch to zoom"></canvas>
<p><button type="button" data-zoom="0.8">−</button> <button type="button" data-zoom="1.25">+</button></p>
<pre id="report" aria-live="polite">starting…</pre>
<p style="font-size:12px">Source: https://www.v10r.dev/showcases/3d/product-browser/heat-pump</p>
</main>
<script type="application/json" id="glyph-config">{"glyph":"heat-pump","geometryDigest":"ea62bad6","source":"embedded","background":[0.968,0.975,0.982],"files":{"glb":{"url":"heat-pump.glyph.glb","form":"glTF 2.0 binary (GLB)","bytes":7116,"sha256":"99fa3a4a4512f74937a9eeb00602502c46a622ad730c8f6f2c05648c7a22df15"},"gltf":{"url":"heat-pump.glyph.gltf","form":"glTF 2.0 JSON, buffer embedded as data URI","bytes":9086,"sha256":"4b2f331296426169bbc425bf00e5a1ead0ddacd3667edf905de2c278f1f9783d"},"mesh":{"url":"heat-pump.glyph.mesh.json","form":"v10r.glyph-mesh/1","bytes":10935,"sha256":"5e0831239880494d3d5e260f901e9ade51f067bd4d259f24c1ec1929a99962ca"}}}</script>
<script type="application/json" id="glyph-mesh">{"format":"v10r.glyph-mesh/1","glyph":"heat-pump","class":"heat-pump","label":"Heat Pump","shows":"A heat pump with no heat source implied: a housing, a control and the heating water pair.","source":"v10r functional glyph kernel (glyph-models.ts)","units":"glyph units: one glyph cell is about 1; y up; right-handed, as glTF","colors":"linear RGBA bytes, final (light and wash baked in, as on the website); draw unlit; convert to sRGB for display","geometryDigest":"ea62bad6","triangles":224,"vertices":282,"files":{"glb":{"url":"https://www.v10r.dev/showcases/3d/product-browser/heat-pump.glyph.glb","form":"glTF 2.0 binary (GLB)","bytes":7116,"sha256":"99fa3a4a4512f74937a9eeb00602502c46a622ad730c8f6f2c05648c7a22df15"},"gltf":{"url":"https://www.v10r.dev/showcases/3d/product-browser/heat-pump.glyph.gltf","form":"glTF 2.0 JSON, buffer embedded as data URI","bytes":9086,"sha256":"4b2f331296426169bbc425bf00e5a1ead0ddacd3667edf905de2c278f1f9783d"}},"primitives":[{"material":"opaque","palette":[[181,187,194,255],[69,74,80,255],[129,135,142,255],[139,144,151,255],[100,106,112,255],[85,90,97,255],[18,21,26,255],[16,19,24,255],[21,25,31,255],[19,23,28,255],[8,10,14,255],[6,8,11,255],[11,14,19,255],[9,12,16,255],[109,23,5,255],[75,17,4,255],[197,36,5,255],[165,31,5,255],[115,24,5,255],[80,18,5,255],[127,26,5,255],[177,33,5,255],[6,36,94,255],[5,26,68,255],[8,59,160,255],[7,51,137,255],[6,37,99,255],[5,28,71,255],[6,41,108,255],[8,54,146,255],[22,90,117,255],[16,63,83,255],[36,158,202,255],[27,114,147,255]],"color":[0,0,0,0,0,0,0,0,1,1,1,1,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,1,1,1,1,1,5,5,5,5,6,6,6,6,7,7,7,7,8,8,8,8,7,7,9,9,9,9,7,10,10,10,10,11,11,11,11,12,12,12,12,11,11,13,13,13,13,11,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,14,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,16,16,16,16,16,16,16,16,17,17,17,17,18,18,18,18,15,15,15,15,15,15,15,15,15,19,19,19,19,20,20,20,20,21,21,21,21,10,10,10,10,11,11,11,11,12,12,12,12,11,11,13,13,13,13,11,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,22,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,23,24,24,24,24,24,24,24,24,25,25,25,25,26,26,26,26,23,23,23,23,23,23,23,23,23,27,27,27,27,28,28,28,28,29,29,29,29,8,8,8,8,8,8,8,8,8,8,8,8,10,10,10,10,11,11,11,11,12,12,12,12,11,11,13,13,13,13,11,30,30,30,30,31,31,31,31,32,32,32,32,31,31,33,33,33,33,31],"positions":[-0.22,0.25,0.16,0.22,0.25,0.16,0.25,0.25,0.13008,0.25,0.25,-0.13008,0.22,0.25,-0.16,-0.22,0.25,-0.16,-0.25,0.25,-0.13008,-0.25,0.25,0.13008,-0.25,-0.22,0.13008,-0.25,-0.22,-0.13008,-0.22,-0.22,-0.16,0.22,-0.22,-0.16,0.25,-0.22,-0.13008,0.25,-0.22,0.13008,0.22,-0.22,0.16,-0.22,-0.22,0.16,-0.22,-0.22,0.16,0.22,-0.22,0.16,0.22,0.25,0.16,-0.22,0.25,0.16,0.22,-0.22,0.16,0.25,-0.22,0.13008,0.25,0.25,0.13008,0.22,0.25,0.16,0.25,-0.22,0.13008,0.25,-0.22,-0.13008,0.25,0.25,-0.13008,0.25,0.25,0.13008,0.22,0.25,-0.16,0.25,0.25,-0.13008,-0.22,0.25,-0.16,-0.25,0.25,-0.13008,-0.25,0.25,0.13008,-0.25,-0.22,0.13008,-0.22,-0.22,0.16,-0.22,0.25,0.16,-0.25,0.25,0.13008,0.21,-0.25,0.12,0.21,-0.25,-0.12,0.21,-0.22,-0.12,0.21,-0.22,0.12,-0.21,-0.25,-0.12,-0.21,-0.25,0.12,-0.21,-0.22,0.12,-0.21,-0.22,-0.12,-0.21,-0.22,0.12,0.21,-0.22,0.12,0.21,-0.22,-0.12,-0.21,-0.22,-0.12,0.21,-0.25,-0.12,0.21,-0.25,0.12,-0.21,-0.25,0.12,0.21,-0.25,0.12,0.21,-0.22,0.12,-0.21,-0.22,0.12,0.21,-0.22,-0.12,0.27,0.0545,0.0455,0.27,0.0545,-0.0455,0.27,0.1455,-0.0455,0.27,0.1455,0.0455,0.25,0.0545,-0.0455,0.25,0.0545,0.0455,0.25,0.1455,0.0455,0.25,0.1455,-0.0455,0.25,0.1455,0.0455,0.27,0.1455,0.0455,0.27,0.1455,-0.0455,0.25,0.1455,-0.0455,0.27,0.0545,-0.0455,0.27,0.0545,0.0455,0.25,0.0545,0.0455,0.27,0.0545,0.0455,0.27,0.1455,0.0455,0.25,0.1455,0.0455,0.27,0.1455,-0.0455,0.41,0.135,0,0.41,0.13233578,0.01339392,0.41,0.12474874,0.024748737,0.41,0.11339392,0.032335784,0.41,0.1,0.035,0.41,0.08660608,0.032335784,0.41,0.07525127,0.024748737,0.41,0.06766421,0.01339392,0.41,0.065,4.286264e-18,0.41,0.06766421,-0.01339392,0.41,0.07525127,-0.024748737,0.41,0.08660608,-0.032335784,0.41,0.1,-0.035,0.41,0.11339392,-0.032335784,0.41,0.12474874,-0.024748737,0.41,0.13233578,-0.01339392,0.27,0.13233578,-0.01339392,0.27,0.12474874,-0.024748737,0.27,0.11339392,-0.032335784,0.27,0.1,-0.035,0.27,0.08660608,-0.032335784,0.27,0.07525127,-0.024748737,0.27,0.06766421,-0.01339392,0.27,0.065,4.286264e-18,0.27,0.06766421,0.01339392,0.27,0.07525127,0.024748737,0.27,0.08660608,0.032335784,0.27,0.1,0.035,0.27,0.11339392,0.032335784,0.27,0.12474874,0.024748737,0.27,0.13233578,0.01339392,0.27,0.135,0,0.27,0.135,0,0.27,0.13233578,0.01339392,0.41,0.13233578,0.01339392,0.41,0.135,0,0.27,0.12474874,0.024748737,0.41,0.12474874,0.024748737,0.27,0.11339392,0.032335784,0.41,0.11339392,0.032335784,0.27,0.11339392,0.032335784,0.27,0.1,0.035,0.41,0.1,0.035,0.41,0.11339392,0.032335784,0.27,0.1,0.035,0.27,0.08660608,0.032335784,0.41,0.08660608,0.032335784,0.41,0.1,0.035,0.41,0.07525127,0.024748737,0.41,0.08660608,0.032335784,0.41,0.06766421,0.01339392,0.41,0.065,4.286264e-18,0.41,0.06766421,-0.01339392,0.41,0.07525127,-0.024748737,0.41,0.08660608,-0.032335784,0.41,0.1,-0.035,0.41,0.11339392,-0.032335784,0.27,0.11339392,-0.032335784,0.27,0.12474874,-0.024748737,0.41,0.12474874,-0.024748737,0.41,0.11339392,-0.032335784,0.27,0.12474874,-0.024748737,0.27,0.13233578,-0.01339392,0.41,0.13233578,-0.01339392,0.41,0.12474874,-0.024748737,0.27,0.13233578,-0.01339392,0.27,0.135,0,0.41,0.135,0,0.41,0.13233578,-0.01339392,0.27,-0.1255,0.0455,0.27,-0.1255,-0.0455,0.27,-0.0345,-0.0455,0.27,-0.0345,0.0455,0.25,-0.1255,-0.0455,0.25,-0.1255,0.0455,0.25,-0.0345,0.0455,0.25,-0.0345,-0.0455,0.25,-0.0345,0.0455,0.27,-0.0345,0.0455,0.27,-0.0345,-0.0455,0.25,-0.0345,-0.0455,0.27,-0.1255,-0.0455,0.27,-0.1255,0.0455,0.25,-0.1255,0.0455,0.27,-0.1255,0.0455,0.27,-0.0345,0.0455,0.25,-0.0345,0.0455,0.27,-0.0345,-0.0455,0.41,-0.045,0,0.41,-0.047664218,0.01339392,0.41,-0.055251263,0.024748737,0.41,-0.06660608,0.032335784,0.41,-0.08,0.035,0.41,-0.09339392,0.032335784,0.41,-0.10474874,0.024748737,0.41,-0.112335786,0.01339392,0.41,-0.115,4.286264e-18,0.41,-0.112335786,-0.01339392,0.41,-0.10474874,-0.024748737,0.41,-0.09339392,-0.032335784,0.41,-0.08,-0.035,0.41,-0.06660608,-0.032335784,0.41,-0.055251263,-0.024748737,0.41,-0.047664218,-0.01339392,0.27,-0.047664218,-0.01339392,0.27,-0.055251263,-0.024748737,0.27,-0.06660608,-0.032335784,0.27,-0.08,-0.035,0.27,-0.09339392,-0.032335784,0.27,-0.10474874,-0.024748737,0.27,-0.112335786,-0.01339392,0.27,-0.115,4.286264e-18,0.27,-0.112335786,0.01339392,0.27,-0.10474874,0.024748737,0.27,-0.09339392,0.032335784,0.27,-0.08,0.035,0.27,-0.06660608,0.032335784,0.27,-0.055251263,0.024748737,0.27,-0.047664218,0.01339392,0.27,-0.045,0,0.27,-0.045,0,0.27,-0.047664218,0.01339392,0.41,-0.047664218,0.01339392,0.41,-0.045,0,0.27,-0.055251263,0.024748737,0.41,-0.055251263,0.024748737,0.27,-0.06660608,0.032335784,0.41,-0.06660608,0.032335784,0.27,-0.06660608,0.032335784,0.27,-0.08,0.035,0.41,-0.08,0.035,0.41,-0.06660608,0.032335784,0.27,-0.08,0.035,0.27,-0.09339392,0.032335784,0.41,-0.09339392,0.032335784,0.41,-0.08,0.035,0.41,-0.10474874,0.024748737,0.41,-0.09339392,0.032335784,0.41,-0.112335786,0.01339392,0.41,-0.115,4.286264e-18,0.41,-0.112335786,-0.01339392,0.41,-0.10474874,-0.024748737,0.41,-0.09339392,-0.032335784,0.41,-0.08,-0.035,0.41,-0.06660608,-0.032335784,0.27,-0.06660608,-0.032335784,0.27,-0.055251263,-0.024748737,0.41,-0.055251263,-0.024748737,0.41,-0.06660608,-0.032335784,0.27,-0.055251263,-0.024748737,0.27,-0.047664218,-0.01339392,0.41,-0.047664218,-0.01339392,0.41,-0.055251263,-0.024748737,0.27,-0.047664218,-0.01339392,0.27,-0.045,0,0.41,-0.045,0,0.41,-0.047664218,-0.01339392,0.365,0.147,0,0.315,0.147,-0.035,0.315,0.147,0.035,0.315,0.135,0.035,0.315,0.135,-0.035,0.365,0.135,0,0.315,-0.033,0,0.365,-0.033,0.035,0.365,-0.033,-0.035,0.365,-0.045,-0.035,0.365,-0.045,0.035,0.315,-0.045,0,-0.03,0.1,0.175,-0.03,0.1,0.16,-0.03,0.18,0.16,-0.03,0.18,0.175,-0.17,0.1,0.16,-0.17,0.1,0.175,-0.17,0.18,0.175,-0.17,0.18,0.16,-0.17,0.18,0.175,-0.03,0.18,0.175,-0.03,0.18,0.16,-0.17,0.18,0.16,-0.03,0.1,0.16,-0.03,0.1,0.175,-0.17,0.1,0.175,-0.03,0.1,0.175,-0.03,0.18,0.175,-0.17,0.18,0.175,-0.03,0.18,0.16,-0.085,0.1275,0.183,-0.085,0.1275,0.175,-0.085,0.1625,0.175,-0.085,0.1625,0.183,-0.155,0.1275,0.175,-0.155,0.1275,0.183,-0.155,0.1625,0.183,-0.155,0.1625,0.175,-0.155,0.1625,0.183,-0.085,0.1625,0.183,-0.085,0.1625,0.175,-0.155,0.1625,0.175,-0.085,0.1275,0.175,-0.085,0.1275,0.183,-0.155,0.1275,0.183,-0.085,0.1275,0.183,-0.085,0.1625,0.183,-0.155,0.1625,0.183,-0.085,0.1625,0.175],"indices":[0,1,2,0,2,3,0,3,4,0,4,5,0,5,6,0,6,7,8,9,10,8,10,11,8,11,12,8,12,13,8,13,14,8,14,15,16,17,18,16,18,19,20,21,22,20,22,23,24,25,26,24,26,27,12,11,28,12,28,29,11,10,30,11,30,28,10,9,31,10,31,30,9,8,32,9,32,31,33,34,35,33,35,36,37,38,39,37,39,40,41,42,43,41,43,44,45,46,47,45,47,48,41,49,50,41,50,42,51,52,53,51,53,54,49,41,44,49,44,55,56,57,58,56,58,59,60,61,62,60,62,63,64,65,66,64,66,67,60,68,69,60,69,61,70,71,72,70,72,73,68,60,63,68,63,74,75,76,77,75,77,78,75,78,79,75,79,80,75,80,81,75,81,82,75,82,83,75,83,84,75,84,85,75,85,86,75,86,87,75,87,88,75,88,89,75,89,90,91,92,93,91,93,94,91,94,95,91,95,96,91,96,97,91,97,98,91,98,99,91,99,100,91,100,101,91,101,102,91,102,103,91,103,104,91,104,105,91,105,106,107,108,109,107,109,110,108,111,112,108,112,109,111,113,114,111,114,112,115,116,117,115,117,118,119,120,121,119,121,122,101,100,123,101,123,124,100,99,125,100,125,123,99,98,126,99,126,125,98,97,127,98,127,126,97,96,128,97,128,127,96,95,129,96,129,128,95,94,130,95,130,129,94,93,131,94,131,130,132,133,134,132,134,135,136,137,138,136,138,139,140,141,142,140,142,143,144,145,146,144,146,147,148,149,150,148,150,151,152,153,154,152,154,155,148,156,157,148,157,149,158,159,160,158,160,161,156,148,151,156,151,162,163,164,165,163,165,166,163,166,167,163,167,168,163,168,169,163,169,170,163,170,171,163,171,172,163,172,173,163,173,174,163,174,175,163,175,176,163,176,177,163,177,178,179,180,181,179,181,182,179,182,183,179,183,184,179,184,185,179,185,186,179,186,187,179,187,188,179,188,189,179,189,190,179,190,191,179,191,192,179,192,193,179,193,194,195,196,197,195,197,198,196,199,200,196,200,197,199,201,202,199,202,200,203,204,205,203,205,206,207,208,209,207,209,210,189,188,211,189,211,212,188,187,213,188,213,211,187,186,214,187,214,213,186,185,215,186,215,214,185,184,216,185,216,215,184,183,217,184,217,216,183,182,218,183,218,217,182,181,219,182,219,218,220,221,222,220,222,223,224,225,226,224,226,227,228,229,230,228,230,231,232,233,234,235,236,237,237,236,233,237,233,232,236,235,234,236,234,233,235,237,232,235,232,234,238,239,240,241,242,243,243,242,239,243,239,238,242,241,240,242,240,239,241,243,238,241,238,240,244,245,246,244,246,247,248,249,250,248,250,251,252,253,254,252,254,255,248,256,257,248,257,249,258,259,260,258,260,261,256,248,251,256,251,262,263,264,265,263,265,266,267,268,269,267,269,270,271,272,273,271,273,274,267,275,276,267,276,268,277,278,279,277,279,280,275,267,270,275,270,281]}]}</script>
<script>(function(){
var R={stages:{},log:[],frames:0,turns:0,zooms:0,readbacks:0};window.v10rGlyphReport=R;
var out=document.getElementById('report'),cv=document.getElementById('glyph'),cfg=JSON.parse(document.getElementById('glyph-config').textContent);
function note(stage,ok,detail){R.stages[stage]={ok:ok,detail:detail};var line=(ok?'ok    ':'FAIL  ')+stage+': '+detail;var i=R.log.findIndex(function(l){return l.slice(6).indexOf(stage+':')===0;});if(i<0)R.log.push(line);else R.log[i]=line;if(out)out.textContent=R.log.join(String.fromCharCode(10));}
window.addEventListener('error',function(e){note('error',false,String(e.message));});
function fnv(h,b){for(var i=0;i<b.length;i++){h^=b[i];h=Math.imul(h,16777619)>>>0;}return h;}
function digest(m){var h=2166136261;m.parts.forEach(function(p){h=fnv(h,[p.blend?1:0]);h=fnv(h,new Uint8Array(new Float32Array(p.positions).buffer));h=fnv(h,new Uint8Array(p.colors));h=fnv(h,new Uint8Array(new Uint32Array(p.indices).buffer));});return('0000000'+h.toString(16)).slice(-8);}
function fromGltf(json,bin,format){var node=json.nodes[0],mesh=json.meshes[node.mesh];
function get(i){var a=json.accessors[i],v=json.bufferViews[a.bufferView],o=v.byteOffset||0,n=a.count*{VEC3:3,VEC4:4,SCALAR:1}[a.type],T={5126:Float32Array,5121:Uint8Array,5123:Uint16Array,5125:Uint32Array}[a.componentType];return Array.from(new T(bin.slice(o,o+n*T.BYTES_PER_ELEMENT).buffer));}
return{format:format,glyph:node.name,generator:json.asset.generator,parts:mesh.primitives.map(function(q){return{blend:json.materials[q.material].alphaMode==='BLEND',positions:get(q.attributes.POSITION),colors:get(q.attributes.COLOR_0),indices:get(q.indices)};})};}
function fromGlb(bytes){var dv=new DataView(bytes.buffer,bytes.byteOffset);if(dv.getUint32(0,true)!==0x46546c67)throw new Error('not a GLB (magic '+dv.getUint32(0,true).toString(16)+')');var jl=dv.getUint32(12,true);
return fromGltf(JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+jl))),bytes.slice(28+jl,28+jl+dv.getUint32(20+jl,true)),'glTF 2.0 binary (GLB)');}
function fromText(json){var uri=json.buffers[0].uri,b=atob(uri.slice(uri.indexOf(',')+1)),bin=new Uint8Array(b.length);for(var i=0;i<b.length;i++)bin[i]=b.charCodeAt(i);return fromGltf(json,bin,'glTF 2.0 JSON, embedded buffer');}
function fromMesh(json){return{format:json.format,glyph:json.glyph,generator:json.source,parts:json.primitives.map(function(p){var c=[];p.color.forEach(function(i){c.push.apply(c,p.palette[i]);});return{blend:p.material==='see-through',positions:p.positions,colors:c,indices:p.indices};})};}
function hex(buf){return Array.from(new Uint8Array(buf)).map(function(x){return('0'+x.toString(16)).slice(-2);}).join('');}
function load(){var src=new URLSearchParams(location.search).get('source')||cfg.source;
if(!src||src==='embedded'){var el=document.getElementById('glyph-mesh');if(!el)return Promise.reject(new Error('no embedded mesh and no source'));note('retrieve',true,'embedded mesh, no request ('+el.textContent.length+' characters)');return Promise.resolve(fromMesh(JSON.parse(el.textContent)));}
var url=new URL(cfg.files[src]?cfg.files[src].url:src,document.baseURI).href,want=cfg.files[src];
return fetch(url).then(function(res){if(!res.ok)throw new Error('HTTP '+res.status+' for '+url);return res.arrayBuffer().then(function(buf){
var line='HTTP '+res.status+', '+(res.headers.get('content-type')||'no type')+', '+buf.byteLength+' bytes from '+url;note('retrieve',true,line);
var check=crypto.subtle?crypto.subtle.digest('SHA-256',buf).then(function(h){var sha=hex(h);note('integrity',!want||sha===want.sha256,'sha256 '+sha.slice(0,16)+(want?(sha===want.sha256?' = published':' != published '+want.sha256.slice(0,16)):''));}):Promise.resolve(note('integrity',true,'SHA-256 unavailable here (no secure context); geometry digest still checked'));
return check.then(function(){var bytes=new Uint8Array(buf);if(src==='glb'||bytes[0]===0x67)return fromGlb(bytes);var json=JSON.parse(new TextDecoder().decode(bytes));return json.primitives?fromMesh(json):fromText(json);});});},function(e){throw new Error('the request did not complete for '+url+' ('+e.message+'): blocked by this page or host (network policy, consent, CORS) or the address is unreachable; no HTTP status reached the page');});}
function render(m){var tris=0,verts=0;m.parts.forEach(function(p){tris+=p.indices.length/3;verts+=p.positions.length/3;});
note('parse',true,m.format+', glyph "'+m.glyph+'", '+m.parts.length+' primitive(s), '+tris+' triangles, '+verts+' vertices');
var d=digest(m);note('identity',d===cfg.geometryDigest&&m.glyph===cfg.glyph,'geometry digest '+d+(d===cfg.geometryDigest?' = kernel':' != kernel '+cfg.geometryDigest));
var dpr=Math.min(window.devicePixelRatio||1,2),size=Math.round(cv.clientWidth*dpr)||480;cv.width=cv.height=size;
var gl=cv.getContext('webgl',{antialias:true});if(!gl){note('render',false,'no WebGL context in this page (WebGL 2: '+(!!document.createElement('canvas').getContext('webgl2'))+')');return;}
var dbg=gl.getExtension('WEBGL_debug_renderer_info'),who=dbg?gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
function sh(t,s){var x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);return x;}var pr=gl.createProgram();
gl.attachShader(pr,sh(gl.VERTEX_SHADER,'attribute vec3 p;attribute vec4 c;uniform vec3 r,u,d,o;uniform float s;varying vec4 v;void main(){vec3 q=p-o;gl_Position=vec4(dot(q,r)/s,dot(q,u)/s,-dot(q,d)/(s*8.0),1.0);v=c;}'));
gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,'precision mediump float;varying vec4 v;void main(){vec3 l=v.rgb;gl_FragColor=vec4(mix(l*12.92,1.055*pow(l,vec3(1.0/2.4))-0.055,step(0.0031308,l)),v.a);}'));
gl.linkProgram(pr);if(!gl.getProgramParameter(pr,gl.LINK_STATUS)){note('render',false,'shader link failed: '+gl.getProgramInfoLog(pr));return;}gl.useProgram(pr);
var wide=gl.getExtension('OES_element_index_uint'),lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];
var parts=m.parts.map(function(p){for(var i=0;i<p.positions.length;i++){var k=i%3;lo[k]=Math.min(lo[k],p.positions[i]);hi[k]=Math.max(hi[k],p.positions[i]);}
function buf(t,a){var x=gl.createBuffer();gl.bindBuffer(t,x);gl.bufferData(t,a,gl.STATIC_DRAW);return x;}var big=p.positions.length/3>65535;
return{p:buf(gl.ARRAY_BUFFER,new Float32Array(p.positions)),c:buf(gl.ARRAY_BUFFER,new Uint8Array(p.colors)),i:buf(gl.ELEMENT_ARRAY_BUFFER,big&&wide?new Uint32Array(p.indices):new Uint16Array(p.indices)),n:p.indices.length,t:big&&wide?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT,blend:p.blend};});
var o=[0,1,2].map(function(k){return(lo[k]+hi[k])/2;}),r0=Math.hypot(hi[0]-lo[0],hi[1]-lo[1],hi[2]-lo[2])/2*1.05,yaw=Math.PI/4,pitch=Math.atan(1/Math.SQRT2),zoom=1;
var L=function(n){return gl.getUniformLocation(pr,n);},ap=gl.getAttribLocation(pr,'p'),ac=gl.getAttribLocation(pr,'c'),bg=cfg.background;
function draw(){var d=[Math.cos(pitch)*Math.sin(yaw),Math.sin(pitch),Math.cos(pitch)*Math.cos(yaw)],rl=Math.hypot(d[2],d[0]),r=[d[2]/rl,0,-d[0]/rl],u=[d[1]*r[2]-d[2]*r[1],d[2]*r[0]-d[0]*r[2],d[0]*r[1]-d[1]*r[0]];
gl.viewport(0,0,size,size);gl.clearColor(bg[0],bg[1],bg[2],1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);
gl.uniform3fv(L('r'),r);gl.uniform3fv(L('u'),u);gl.uniform3fv(L('d'),d);gl.uniform3fv(L('o'),o);gl.uniform1f(L('s'),r0/zoom);
parts.forEach(function(q){gl.depthMask(!q.blend);if(q.blend){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);}else gl.disable(gl.BLEND);
gl.bindBuffer(gl.ARRAY_BUFFER,q.p);gl.enableVertexAttribArray(ap);gl.vertexAttribPointer(ap,3,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ARRAY_BUFFER,q.c);gl.enableVertexAttribArray(ac);gl.vertexAttribPointer(ac,4,gl.UNSIGNED_BYTE,true,0,0);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,q.i);gl.drawElements(gl.TRIANGLES,q.n,q.t,0);});gl.depthMask(true);R.frames++;
if(!R.readbacks){var px=new Uint8Array(size*size*4),hit=0,n=0;gl.readPixels(0,0,size,size,gl.RGBA,gl.UNSIGNED_BYTE,px);R.readbacks=1;for(var y=1;y<16;y++)for(var x=1;x<16;x++){var at=(Math.floor(size*y/16)*size+Math.floor(size*x/16))*4;n++;if(Math.abs(px[at]-bg[0]*255)+Math.abs(px[at+1]-bg[1]*255)+Math.abs(px[at+2]-bg[2]*255)>12)hit++;}R.covered=hit;R.sampled=n;R.drawn=hit>0&&gl.getError()===gl.NO_ERROR;}
note('render',R.drawn,gl.getParameter(gl.VERSION)+' on '+who+'; frame '+R.frames+'; '+R.covered+' of '+R.sampled+' sampled pixels showed the glyph (one readback, first frame only)');
R.view={yaw:+yaw.toFixed(3),pitch:+pitch.toFixed(3),zoom:+zoom.toFixed(3)};if(R.turns||R.zooms)note('interact',true,R.turns+' turn(s), '+R.zooms+' zoom step(s); now yaw '+R.view.yaw+', pitch '+R.view.pitch+', zoom '+R.view.zoom);}
var queued=0;function later(){if(!queued){queued=1;requestAnimationFrame(function(){queued=0;draw();});}}
function turn(dy,dp){yaw+=dy;pitch=Math.max(-1.5,Math.min(1.5,pitch+dp));R.turns++;later();}
function scale(f){zoom=Math.max(0.5,Math.min(6,zoom*f));R.zooms++;later();}
var pts={},pinch=0;cv.addEventListener('pointerdown',function(e){pts[e.pointerId]=[e.clientX,e.clientY];cv.setPointerCapture(e.pointerId);});
function up(e){delete pts[e.pointerId];pinch=0;}cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
cv.addEventListener('pointermove',function(e){var a=pts[e.pointerId];if(!a)return;var ids=Object.keys(pts);
if(ids.length===2){pts[e.pointerId]=[e.clientX,e.clientY];var p=pts[ids[0]],q=pts[ids[1]],dd=Math.hypot(p[0]-q[0],p[1]-q[1]);if(pinch)scale(dd/pinch);pinch=dd;return;}
turn(-(e.clientX-a[0])*0.01,(e.clientY-a[1])*0.01);pts[e.pointerId]=[e.clientX,e.clientY];});
cv.addEventListener('wheel',function(e){e.preventDefault();scale(e.deltaY<0?1.1:1/1.1);},{passive:false});
cv.addEventListener('keydown',function(e){var k={ArrowLeft:[0.1,0],ArrowRight:[-0.1,0],ArrowUp:[0,0.1],ArrowDown:[0,-0.1]}[e.key];if(k){e.preventDefault();turn(k[0],k[1]);}else if(e.key==='+'||e.key==='='){scale(1.1);}else if(e.key==='-'){scale(1/1.1);}});
document.querySelectorAll('[data-zoom]').forEach(function(b){b.addEventListener('click',function(){scale(+b.getAttribute('data-zoom'));});});
draw();document.body.setAttribute('data-glyph-ready',R.stages.render.ok?'3d':'failed');}
load().then(render).catch(function(e){note('load',false,e.message);document.body.setAttribute('data-glyph-ready','failed');});
})();</script>
</body>
</html>
```

## Viewer that loads the published file

The same viewer without the embedded geometry: it fetches the GLB from v10r.dev, so it also tests whether a preview may load a public resource.

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Heat Pump — v10r functional glyph in 3D</title>
<link rel="canonical" href="https://www.v10r.dev/showcases/3d/product-browser/heat-pump.glyph.html">
<style>body{margin:0;font:15px/1.45 system-ui,sans-serif;background:#f7f9fa;color:#3b434d}main{max-width:34rem;margin:0 auto;padding:1rem}canvas{display:block;width:100%;aspect-ratio:1;touch-action:none;cursor:grab;outline-offset:2px}button{font:inherit;padding:.25rem .8rem;border:1px solid #3b434d;border-radius:.35rem;background:transparent;color:inherit}pre{white-space:pre-wrap;font-size:12px;border-top:1px solid #3b434d33;padding-top:.5rem}</style>
</head>
<body>
<main>
<h1 style="font-size:1.15rem;margin:.2rem 0">Heat Pump: original 3D glyph</h1>
<p style="margin:.2rem 0">Velociraptor (v10r) 3D Product Browser. Drag or use the arrow keys to turn; wheel, pinch or the buttons to zoom. Geometry: the glyph kernel's own triangles.</p>
<canvas id="glyph" tabindex="0" aria-label="The glyph in 3D: drag to turn, wheel or pinch to zoom"></canvas>
<p><button type="button" data-zoom="0.8">−</button> <button type="button" data-zoom="1.25">+</button></p>
<pre id="report" aria-live="polite">starting…</pre>
<p style="font-size:12px">Source: https://www.v10r.dev/showcases/3d/product-browser/heat-pump</p>
</main>
<script type="application/json" id="glyph-config">{"glyph":"heat-pump","geometryDigest":"ea62bad6","source":"glb","background":[0.968,0.975,0.982],"files":{"glb":{"url":"https://www.v10r.dev/showcases/3d/product-browser/heat-pump.glyph.glb","form":"glTF 2.0 binary (GLB)","bytes":7116,"sha256":"99fa3a4a4512f74937a9eeb00602502c46a622ad730c8f6f2c05648c7a22df15"},"gltf":{"url":"https://www.v10r.dev/showcases/3d/product-browser/heat-pump.glyph.gltf","form":"glTF 2.0 JSON, buffer embedded as data URI","bytes":9086,"sha256":"4b2f331296426169bbc425bf00e5a1ead0ddacd3667edf905de2c278f1f9783d"},"mesh":{"url":"https://www.v10r.dev/showcases/3d/product-browser/heat-pump.glyph.mesh.json","form":"v10r.glyph-mesh/1","bytes":10935,"sha256":"5e0831239880494d3d5e260f901e9ade51f067bd4d259f24c1ec1929a99962ca"}}}</script>
<script>(function(){
var R={stages:{},log:[],frames:0,turns:0,zooms:0,readbacks:0};window.v10rGlyphReport=R;
var out=document.getElementById('report'),cv=document.getElementById('glyph'),cfg=JSON.parse(document.getElementById('glyph-config').textContent);
function note(stage,ok,detail){R.stages[stage]={ok:ok,detail:detail};var line=(ok?'ok    ':'FAIL  ')+stage+': '+detail;var i=R.log.findIndex(function(l){return l.slice(6).indexOf(stage+':')===0;});if(i<0)R.log.push(line);else R.log[i]=line;if(out)out.textContent=R.log.join(String.fromCharCode(10));}
window.addEventListener('error',function(e){note('error',false,String(e.message));});
function fnv(h,b){for(var i=0;i<b.length;i++){h^=b[i];h=Math.imul(h,16777619)>>>0;}return h;}
function digest(m){var h=2166136261;m.parts.forEach(function(p){h=fnv(h,[p.blend?1:0]);h=fnv(h,new Uint8Array(new Float32Array(p.positions).buffer));h=fnv(h,new Uint8Array(p.colors));h=fnv(h,new Uint8Array(new Uint32Array(p.indices).buffer));});return('0000000'+h.toString(16)).slice(-8);}
function fromGltf(json,bin,format){var node=json.nodes[0],mesh=json.meshes[node.mesh];
function get(i){var a=json.accessors[i],v=json.bufferViews[a.bufferView],o=v.byteOffset||0,n=a.count*{VEC3:3,VEC4:4,SCALAR:1}[a.type],T={5126:Float32Array,5121:Uint8Array,5123:Uint16Array,5125:Uint32Array}[a.componentType];return Array.from(new T(bin.slice(o,o+n*T.BYTES_PER_ELEMENT).buffer));}
return{format:format,glyph:node.name,generator:json.asset.generator,parts:mesh.primitives.map(function(q){return{blend:json.materials[q.material].alphaMode==='BLEND',positions:get(q.attributes.POSITION),colors:get(q.attributes.COLOR_0),indices:get(q.indices)};})};}
function fromGlb(bytes){var dv=new DataView(bytes.buffer,bytes.byteOffset);if(dv.getUint32(0,true)!==0x46546c67)throw new Error('not a GLB (magic '+dv.getUint32(0,true).toString(16)+')');var jl=dv.getUint32(12,true);
return fromGltf(JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+jl))),bytes.slice(28+jl,28+jl+dv.getUint32(20+jl,true)),'glTF 2.0 binary (GLB)');}
function fromText(json){var uri=json.buffers[0].uri,b=atob(uri.slice(uri.indexOf(',')+1)),bin=new Uint8Array(b.length);for(var i=0;i<b.length;i++)bin[i]=b.charCodeAt(i);return fromGltf(json,bin,'glTF 2.0 JSON, embedded buffer');}
function fromMesh(json){return{format:json.format,glyph:json.glyph,generator:json.source,parts:json.primitives.map(function(p){var c=[];p.color.forEach(function(i){c.push.apply(c,p.palette[i]);});return{blend:p.material==='see-through',positions:p.positions,colors:c,indices:p.indices};})};}
function hex(buf){return Array.from(new Uint8Array(buf)).map(function(x){return('0'+x.toString(16)).slice(-2);}).join('');}
function load(){var src=new URLSearchParams(location.search).get('source')||cfg.source;
if(!src||src==='embedded'){var el=document.getElementById('glyph-mesh');if(!el)return Promise.reject(new Error('no embedded mesh and no source'));note('retrieve',true,'embedded mesh, no request ('+el.textContent.length+' characters)');return Promise.resolve(fromMesh(JSON.parse(el.textContent)));}
var url=new URL(cfg.files[src]?cfg.files[src].url:src,document.baseURI).href,want=cfg.files[src];
return fetch(url).then(function(res){if(!res.ok)throw new Error('HTTP '+res.status+' for '+url);return res.arrayBuffer().then(function(buf){
var line='HTTP '+res.status+', '+(res.headers.get('content-type')||'no type')+', '+buf.byteLength+' bytes from '+url;note('retrieve',true,line);
var check=crypto.subtle?crypto.subtle.digest('SHA-256',buf).then(function(h){var sha=hex(h);note('integrity',!want||sha===want.sha256,'sha256 '+sha.slice(0,16)+(want?(sha===want.sha256?' = published':' != published '+want.sha256.slice(0,16)):''));}):Promise.resolve(note('integrity',true,'SHA-256 unavailable here (no secure context); geometry digest still checked'));
return check.then(function(){var bytes=new Uint8Array(buf);if(src==='glb'||bytes[0]===0x67)return fromGlb(bytes);var json=JSON.parse(new TextDecoder().decode(bytes));return json.primitives?fromMesh(json):fromText(json);});});},function(e){throw new Error('the request did not complete for '+url+' ('+e.message+'): blocked by this page or host (network policy, consent, CORS) or the address is unreachable; no HTTP status reached the page');});}
function render(m){var tris=0,verts=0;m.parts.forEach(function(p){tris+=p.indices.length/3;verts+=p.positions.length/3;});
note('parse',true,m.format+', glyph "'+m.glyph+'", '+m.parts.length+' primitive(s), '+tris+' triangles, '+verts+' vertices');
var d=digest(m);note('identity',d===cfg.geometryDigest&&m.glyph===cfg.glyph,'geometry digest '+d+(d===cfg.geometryDigest?' = kernel':' != kernel '+cfg.geometryDigest));
var dpr=Math.min(window.devicePixelRatio||1,2),size=Math.round(cv.clientWidth*dpr)||480;cv.width=cv.height=size;
var gl=cv.getContext('webgl',{antialias:true});if(!gl){note('render',false,'no WebGL context in this page (WebGL 2: '+(!!document.createElement('canvas').getContext('webgl2'))+')');return;}
var dbg=gl.getExtension('WEBGL_debug_renderer_info'),who=dbg?gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
function sh(t,s){var x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);return x;}var pr=gl.createProgram();
gl.attachShader(pr,sh(gl.VERTEX_SHADER,'attribute vec3 p;attribute vec4 c;uniform vec3 r,u,d,o;uniform float s;varying vec4 v;void main(){vec3 q=p-o;gl_Position=vec4(dot(q,r)/s,dot(q,u)/s,-dot(q,d)/(s*8.0),1.0);v=c;}'));
gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,'precision mediump float;varying vec4 v;void main(){vec3 l=v.rgb;gl_FragColor=vec4(mix(l*12.92,1.055*pow(l,vec3(1.0/2.4))-0.055,step(0.0031308,l)),v.a);}'));
gl.linkProgram(pr);if(!gl.getProgramParameter(pr,gl.LINK_STATUS)){note('render',false,'shader link failed: '+gl.getProgramInfoLog(pr));return;}gl.useProgram(pr);
var wide=gl.getExtension('OES_element_index_uint'),lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];
var parts=m.parts.map(function(p){for(var i=0;i<p.positions.length;i++){var k=i%3;lo[k]=Math.min(lo[k],p.positions[i]);hi[k]=Math.max(hi[k],p.positions[i]);}
function buf(t,a){var x=gl.createBuffer();gl.bindBuffer(t,x);gl.bufferData(t,a,gl.STATIC_DRAW);return x;}var big=p.positions.length/3>65535;
return{p:buf(gl.ARRAY_BUFFER,new Float32Array(p.positions)),c:buf(gl.ARRAY_BUFFER,new Uint8Array(p.colors)),i:buf(gl.ELEMENT_ARRAY_BUFFER,big&&wide?new Uint32Array(p.indices):new Uint16Array(p.indices)),n:p.indices.length,t:big&&wide?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT,blend:p.blend};});
var o=[0,1,2].map(function(k){return(lo[k]+hi[k])/2;}),r0=Math.hypot(hi[0]-lo[0],hi[1]-lo[1],hi[2]-lo[2])/2*1.05,yaw=Math.PI/4,pitch=Math.atan(1/Math.SQRT2),zoom=1;
var L=function(n){return gl.getUniformLocation(pr,n);},ap=gl.getAttribLocation(pr,'p'),ac=gl.getAttribLocation(pr,'c'),bg=cfg.background;
function draw(){var d=[Math.cos(pitch)*Math.sin(yaw),Math.sin(pitch),Math.cos(pitch)*Math.cos(yaw)],rl=Math.hypot(d[2],d[0]),r=[d[2]/rl,0,-d[0]/rl],u=[d[1]*r[2]-d[2]*r[1],d[2]*r[0]-d[0]*r[2],d[0]*r[1]-d[1]*r[0]];
gl.viewport(0,0,size,size);gl.clearColor(bg[0],bg[1],bg[2],1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);
gl.uniform3fv(L('r'),r);gl.uniform3fv(L('u'),u);gl.uniform3fv(L('d'),d);gl.uniform3fv(L('o'),o);gl.uniform1f(L('s'),r0/zoom);
parts.forEach(function(q){gl.depthMask(!q.blend);if(q.blend){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);}else gl.disable(gl.BLEND);
gl.bindBuffer(gl.ARRAY_BUFFER,q.p);gl.enableVertexAttribArray(ap);gl.vertexAttribPointer(ap,3,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ARRAY_BUFFER,q.c);gl.enableVertexAttribArray(ac);gl.vertexAttribPointer(ac,4,gl.UNSIGNED_BYTE,true,0,0);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,q.i);gl.drawElements(gl.TRIANGLES,q.n,q.t,0);});gl.depthMask(true);R.frames++;
if(!R.readbacks){var px=new Uint8Array(size*size*4),hit=0,n=0;gl.readPixels(0,0,size,size,gl.RGBA,gl.UNSIGNED_BYTE,px);R.readbacks=1;for(var y=1;y<16;y++)for(var x=1;x<16;x++){var at=(Math.floor(size*y/16)*size+Math.floor(size*x/16))*4;n++;if(Math.abs(px[at]-bg[0]*255)+Math.abs(px[at+1]-bg[1]*255)+Math.abs(px[at+2]-bg[2]*255)>12)hit++;}R.covered=hit;R.sampled=n;R.drawn=hit>0&&gl.getError()===gl.NO_ERROR;}
note('render',R.drawn,gl.getParameter(gl.VERSION)+' on '+who+'; frame '+R.frames+'; '+R.covered+' of '+R.sampled+' sampled pixels showed the glyph (one readback, first frame only)');
R.view={yaw:+yaw.toFixed(3),pitch:+pitch.toFixed(3),zoom:+zoom.toFixed(3)};if(R.turns||R.zooms)note('interact',true,R.turns+' turn(s), '+R.zooms+' zoom step(s); now yaw '+R.view.yaw+', pitch '+R.view.pitch+', zoom '+R.view.zoom);}
var queued=0;function later(){if(!queued){queued=1;requestAnimationFrame(function(){queued=0;draw();});}}
function turn(dy,dp){yaw+=dy;pitch=Math.max(-1.5,Math.min(1.5,pitch+dp));R.turns++;later();}
function scale(f){zoom=Math.max(0.5,Math.min(6,zoom*f));R.zooms++;later();}
var pts={},pinch=0;cv.addEventListener('pointerdown',function(e){pts[e.pointerId]=[e.clientX,e.clientY];cv.setPointerCapture(e.pointerId);});
function up(e){delete pts[e.pointerId];pinch=0;}cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
cv.addEventListener('pointermove',function(e){var a=pts[e.pointerId];if(!a)return;var ids=Object.keys(pts);
if(ids.length===2){pts[e.pointerId]=[e.clientX,e.clientY];var p=pts[ids[0]],q=pts[ids[1]],dd=Math.hypot(p[0]-q[0],p[1]-q[1]);if(pinch)scale(dd/pinch);pinch=dd;return;}
turn(-(e.clientX-a[0])*0.01,(e.clientY-a[1])*0.01);pts[e.pointerId]=[e.clientX,e.clientY];});
cv.addEventListener('wheel',function(e){e.preventDefault();scale(e.deltaY<0?1.1:1/1.1);},{passive:false});
cv.addEventListener('keydown',function(e){var k={ArrowLeft:[0.1,0],ArrowRight:[-0.1,0],ArrowUp:[0,0.1],ArrowDown:[0,-0.1]}[e.key];if(k){e.preventDefault();turn(k[0],k[1]);}else if(e.key==='+'||e.key==='='){scale(1.1);}else if(e.key==='-'){scale(1/1.1);}});
document.querySelectorAll('[data-zoom]').forEach(function(b){b.addEventListener('click',function(){scale(+b.getAttribute('data-zoom'));});});
draw();document.body.setAttribute('data-glyph-ready',R.stages.render.ok?'3d':'failed');}
load().then(render).catch(function(e){note('load',false,e.message);document.body.setAttribute('data-glyph-ready','failed');});
})();</script>
</body>
</html>
```

_The heat pump hierarchy is illustrative; the glyph shows what the class is, not a particular product._
