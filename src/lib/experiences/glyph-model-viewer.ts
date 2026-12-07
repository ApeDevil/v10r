/**
 * The **glyph model viewer**: the script of the one-glyph viewer document (`glyph-model-files.ts`),
 * small enough to travel inside a chat preview. It reads one glyph's geometry from any of its
 * published forms — the mesh embedded in the document, or a fetched GLB, glTF or mesh file — and
 * turns it with WebGL 1 (drag, arrow keys) and zooms it (wheel, pinch, + and −).
 *
 * It is also the diagnosis: every stage of the delivery chain writes one line to `#report` and to
 * `window.v10rGlyphReport` — retrieval (address, HTTP status, type, bytes, SHA-256 against the
 * published one), parsing (format, node, triangles), identity (the geometry digest against the
 * kernel's), rendering (WebGL context, renderer, frames, pixels that differ from the background)
 * and interaction (turns, zoom). A reader that sees the report knows which stage failed, and why.
 *
 * Bounded work: input only marks the view changed, and one frame per animation frame draws it; the
 * render check reads the frame back once, in one call, on the first frame — never while turning
 * (the #55 review found 225 single-pixel readbacks per drawn frame; `readbacks` counts them now).
 *
 * Plain ES2017 in a string, no dependency, no `${` or backslash in its source (so it embeds as is).
 * Geometry digest: FNV-1a 32 over, per primitive, a blend byte, the float32 positions, the
 * RGBA bytes and the uint32 indices (little-endian) — the same as `geometryDigest`.
 */
export const GLYPH_VIEWER_SCRIPT = `(function(){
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
})();`;
