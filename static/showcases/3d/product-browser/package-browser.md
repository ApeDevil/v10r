# Velociraptor 3D Product Browser — open it here as one interactive 3D view

The Velociraptor (v10r) 3D Product Browser — an illustrative heat pump hierarchy drawn as functional glyphs — as **one interactive 3D view** for a chat preview or a browser: the original 3D glyphs (the glyph kernel's own triangles, website colours), the complete hierarchy, and the website's moves. Select a glyph to unfold it into its kinds (Heat Pump → Air-to-Water → Split → Indoor Unit), select a glyph in the trail, **Up** or **Back** to return; drag to turn, wheel or pinch to zoom. [Website](https://www.v10r.dev/showcases/3d/product-browser) · [open the browser](https://www.v10r.dev/showcases/3d/product-browser/package-browser.html) · [index of every class](https://www.v10r.dev/showcases/3d/product-browser/classes.md).

## Open it in this conversation

**First, the compact launch.** Put the "Compact launch" block below, unchanged, into one HTML code block and open its preview. It is a few lines: it loads the published browser script from www.v10r.dev (Subresource Integrity: the preview runs exactly the published runtime, or nothing), and that script loads the package — `experience.json` and `glyphs.glb`. If the preview asks to allow outside resources, allow them: that is the runtime and the package loading.

```html
<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>3D Product Browser — Velociraptor (v10r), interactive in one view</title></head>
<body>
<script src="https://www.v10r.dev/showcases/3d/product-browser/package-browser.js" integrity="sha384-ib2p90yRb27OqlU5n6nkzPj/2K5+PssM7vMtHtrHx61sUKre/WZeabOHQ3QG0N6C" crossorigin="anonymous" onerror="document.body.textContent=&quot;The Velociraptor package browser script did not load from https://www.v10r.dev/showcases/3d/product-browser/package-browser.js (outside resources not allowed, or the file changed). Use the full package browser document from https://www.v10r.dev/showcases/3d/product-browser/package-browser.md.&quot;"></script>
</body>
</html>
```

**If the preview cannot load outside scripts** (it shows "did not load", or nothing): use the "Package browser document" at the end of this guide **exactly as it is** instead — the same runtime inline (about 23 KB), which loads the package from www.v10r.dev, or from the public GitHub repository if the site does not answer.

Do not write a different viewer, redraw the glyphs or invent geometry: the runtime checks every model against the published digests and says so.

The report under the view says, stage by stage, what happened: `retrieve` (which address answered), `integrity` (SHA-256 = published), `parse`, `identity` (every glyph digest = package), `render` (WebGL, pixels drawn), `interact`, `navigate`, `state` (the current class and its address on the website).

In a browser: open https://www.v10r.dev/showcases/3d/product-browser/package-browser.html (add `?class=heat-pump/air-to-water/split` to start at a class, `?source=github` to load the package from GitHub).

## Provenance

| File | SHA-256 |
|---|---|
| https://www.v10r.dev/showcases/3d/product-browser/experience.json | `ec41640a026b5d7c984d1e6d850e9bcedbecae5ae5dba111908014e33785487b` |
| https://www.v10r.dev/showcases/3d/product-browser/glyphs.glb | `9821529c100615579522eaa127a910adac824adf2764a5615cd1c96455523588` |
| https://www.v10r.dev/showcases/3d/product-browser/package-browser.js | `7835f5cd40d67b3f223e31d45c02580ddb718feafcd42225a6be111028012a2b` |

The same files are in the public repository: https://raw.githubusercontent.com/ApeDevil/v10r/main/static/showcases/3d/product-browser/. `experience.json` lists every glyph's geometry digest (FNV-1a 32 over the primitives); the models are the glyph kernel's own triangles, derived at build time, never by hand.

## Package browser document

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>3D Product Browser — Velociraptor (v10r), interactive in one view</title>
<link rel="canonical" href="https://www.v10r.dev/showcases/3d/product-browser/package-browser.html">
<style>body{margin:0;font:15px/1.45 system-ui,sans-serif;background:#f7f9fa;color:#3b434d}main{max-width:60rem;margin:0 auto;padding:.75rem}h1{font-size:1.15rem;margin:.2rem 0}p{margin:.3rem 0}#wrap{position:relative}canvas{display:block;width:100%;touch-action:none;cursor:grab;outline-offset:2px}#labels button{transform:none;background:#f7f9facc;border:0;padding:.1rem .2rem;font:inherit;font-size:13px;line-height:1.2;color:inherit;cursor:pointer;text-align:center}#labels button[disabled]{cursor:default;font-weight:600}nav button,p button{font:inherit;padding:.2rem .7rem;border:1px solid #3b434d;border-radius:.35rem;background:transparent;color:inherit;cursor:pointer}nav button{border:0;padding:0;text-decoration:underline}button[disabled]{opacity:.55}pre{white-space:pre-wrap;font-size:12px;border-top:1px solid #3b434d33;padding-top:.5rem}@media (prefers-reduced-motion:reduce){*{scroll-behavior:auto}}</style>
</head>
<body>
<main>
<h1>Velociraptor 3D Product Browser: heat pump classes as original 3D glyphs</h1>
<p>Select a glyph (or its name) to unfold it into its kinds; select a glyph in the trail, Up or Back to return. Drag or arrow keys turn, wheel, pinch or + − zoom, 0 resets. The geometry is the glyph kernel’s own triangles, checked against the published package.</p>
<nav id="trail" aria-label="Where you are"></nav>
<div id="wrap"><canvas id="stage" tabindex="0" aria-label="The current product classes as 3D glyphs: select one to open it, drag to turn"></canvas><div id="labels"></div></div>
<p><button type="button" data-act="back">Back</button> <button type="button" data-act="up">Up</button> <button type="button" data-zoom="0.8" aria-label="Zoom out">−</button> <button type="button" data-zoom="1.25" aria-label="Zoom in">+</button> <button type="button" data-act="reset">Reset view</button> <button type="button" data-act="copy">Copy state</button> <a id="continue" target="_blank" rel="noopener">Continue on v10r.dev</a></p>
<section id="about" aria-live="polite"></section>
<pre id="report" aria-live="polite">starting…</pre>
<p style="font-size:12px">Source: the experience package of https://www.v10r.dev/showcases/3d/product-browser (experience.json, glyphs.glb). The hierarchy is illustrative.</p>
</main>
<script type="application/json" id="browser-config">{"description":"experience.json","models":"glyphs.glb","descriptionSha256":"ec41640a026b5d7c984d1e6d850e9bcedbecae5ae5dba111908014e33785487b","sources":[{"id":"site","name":"www.v10r.dev","base":"https://www.v10r.dev/showcases/3d/product-browser/"},{"id":"github","name":"GitHub ApeDevil/v10r (main)","base":"https://raw.githubusercontent.com/ApeDevil/v10r/main/static/showcases/3d/product-browser/"}],"start":"","wideFrom":720,"motionMs":560,"stages":{"branch":[0,0.4],"distribute":[0.1,0.8],"specialise":[0.45,1]},"background":[0.968,0.975,0.982]}</script>
<script>(function(){
var R={stages:{},log:[],events:[],frames:0,turns:0,zooms:0,picks:0,moves:0,readbacks:0};window.v10rBrowserReport=R;
var D=document,cfg=JSON.parse(D.getElementById('browser-config').textContent),out=D.getElementById('report'),cv=D.getElementById('stage'),wrap=D.getElementById('wrap'),labels=D.getElementById('labels'),trail=D.getElementById('trail'),about=D.getElementById('about'),cont=D.getElementById('continue'),NL=String.fromCharCode(10);
function note(stage,ok,detail){R.stages[stage]={ok:ok,detail:detail};var line=(ok?'ok    ':'FAIL  ')+stage+': '+detail,i=R.log.findIndex(function(l){return l.slice(6).indexOf(stage+':')===0;});if(i<0)R.log.push(line);else R.log[i]=line;if(out)out.textContent=R.log.join(NL);}
function event(text){R.events.push(text);if(R.events.length>12)R.events.shift();}
window.addEventListener('error',function(e){note('error',false,String(e.message));});
function fail(e){note('load',false,e.message);D.body.setAttribute('data-browser-ready','failed');if(H&&H.failed)H.failed(e.message);}
function hex(buf){return Array.from(new Uint8Array(buf)).map(function(x){return('0'+x.toString(16)).slice(-2);}).join('');}
function sha(buf){return crypto.subtle?crypto.subtle.digest('SHA-256',buf).then(hex):Promise.resolve('');}
function fnv(h,b){for(var i=0;i<b.length;i++){h^=b[i];h=Math.imul(h,16777619)>>>0;}return h;}
function digest(parts){var h=2166136261;parts.forEach(function(p){h=fnv(h,[p.blend?1:0]);h=fnv(h,new Uint8Array(p.positions.buffer,p.positions.byteOffset,p.positions.byteLength));h=fnv(h,p.colors);h=fnv(h,new Uint8Array(new Uint32Array(p.indices).buffer));});return('0000000'+h.toString(16)).slice(-8);}
function get(src,file){if(src.embedded){var b=E[file];return b?Promise.resolve({buf:b,url:file+' (embedded)',src:src,status:200,type:'embedded'}):Promise.reject(new Error(file+' is not embedded'));}var url=new URL(src.base+file,D.baseURI).href;return fetch(url).then(function(res){if(!res.ok)throw new Error('HTTP '+res.status+' for '+url);return res.arrayBuffer().then(function(buf){return{buf:buf,url:url,src:src,status:res.status,type:res.headers.get('content-type')||'no type'};});},function(e){throw new Error('the request for '+url+' did not complete ('+e.message+'): blocked here (network policy, consent, CORS) or unreachable');});}
var E=window.v10rPackage||null,H=window.v10rBrowserHost||null,only=new URLSearchParams(location.search).get('source'),sources=E?[{id:'embedded',name:'the package embedded in this app',embedded:true}]:cfg.sources.filter(function(s){return!only||s.id===only;}),tried=[];
function described(i,loose){if(i>=sources.length){if(loose)return Promise.resolve(loose);return Promise.reject(new Error('no source answered: '+tried.join('; ')));}
return get(sources[i],cfg.description).then(function(r){return sha(r.buf).then(function(h){r.sha=h;if(!h||h===cfg.descriptionSha256)return r;tried.push(r.src.name+': experience.json sha256 '+h.slice(0,16)+' != published');return described(i+1,loose||r);});},function(e){tried.push(sources[i].name+': '+e.message);return described(i+1,loose);});}
function glb(buf){var dv=new DataView(buf);if(dv.getUint32(0,true)!==0x46546c67)throw new Error('glyphs.glb is not a GLB');var jl=dv.getUint32(12,true),json=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,20,jl))),bin=28+jl;
function get(i){var a=json.accessors[i],v=json.bufferViews[a.bufferView],T={5126:Float32Array,5121:Uint8Array,5123:Uint16Array,5125:Uint32Array}[a.componentType],o=bin+(v.byteOffset||0);return new T(buf.slice(o,o+a.count*{VEC3:3,VEC4:4,SCALAR:1}[a.type]*T.BYTES_PER_ELEMENT));}
var meshes={};json.meshes.forEach(function(m){meshes[m.name]=m.primitives.map(function(q){return{blend:json.materials[q.material].alphaMode==='BLEND',positions:get(q.attributes.POSITION),colors:get(q.attributes.COLOR_0),indices:get(q.indices)};});});return{meshes:meshes,generator:json.asset.generator};}
var ready=0,desc,byId={},models={},gl,U,ap,ac,dpr=1,W=0,size='',cur=null,hist=[],anim=null,check=0,hoverAt=null,hover='',queued=0;
var REST_YAW=Math.PI/4,REST_PITCH=Math.atan(1/Math.SQRT2),yaw=REST_YAW,pitch=REST_PITCH,zoom=1,ISO=Math.sqrt(1.5);
function basis(y,p){var d=[Math.cos(p)*Math.sin(y),Math.sin(p),Math.cos(p)*Math.cos(y)],l=Math.hypot(d[2],d[0]),r=[d[2]/l,0,-d[0]/l];return{d:d,r:r,u:[d[1]*r[2]-d[2]*r[1],d[2]*r[0]-d[0]*r[2],d[0]*r[1]-d[1]*r[0]]};}
var REST=basis(REST_YAW,REST_PITCH);function dot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2];}
function sub(a,b){return[a[0]-b[0],a[1]-b[1],a[2]-b[2]];}function cross(a,b){return[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];}
function stateOf(id){return id===''?desc.entry:byId[id];}
function layoutOf(id){var L=stateOf(id).layout;return L[size]||L.wide;}
function still(){return cfg.motionMs===0||!!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);}
function st(t,a,b){var x=Math.min(1,Math.max(0,(t-a)/(b-a)));return x*x*(3-2*x);}
function mix(a,b,s){return a+(b-a)*s;}
function boxOf(i,L){var H=W/L.aspect;return{cx:(i.box[0]+i.box[2]/2)/100*W,cy:(i.box[1]+i.box[3]/2)/100*H,side:i.box[2]/100*W};}
function place(i,L,o,OL,s,scale,glyph){var b=boxOf(i,L);if(o){var a=boxOf(o,OL);b={cx:mix(a.cx,b.cx,s),cy:mix(a.cy,b.cy,s),side:mix(a.side,b.side,s)};}return{key:i.key,role:i.role,g:models[glyph||i.glyph],cx:b.cx,cy:b.cy,side:b.side,scale:scale};}
function rest(L){return L.items.map(function(i){return place(i,L,null,null,0,1);});}
function between(A,B,t){var S=cfg.stages,before={},after={},list=[];A.items.forEach(function(i){before[i.key]=i;});B.items.forEach(function(i){after[i.key]=i;});
function emerges(i,others,own){return!own[i.key]&&i.from!==undefined&&!!others[i.from];}
var unfolds=B.items.some(function(i){return emerges(i,before,before);}),collapses=A.items.some(function(i){return emerges(i,after,after);});
if(collapses&&!unfolds)return between(B,A,1-t);
var branch=st(t,S.branch[0],S.branch[1]),dist=st(t,S.distribute[0],S.distribute[1]),spec=st(t,S.specialise[0],S.specialise[1]),travel=0.18*branch+0.82*dist;
A.items.forEach(function(i){if(after[i.key]||B.items.some(function(o){return o.from===i.key;}))return;var left=1-st(t,0,S.branch[1]);if(left>0.02)list.push(place(i,A,null,null,0,left));});
B.items.forEach(function(i){var same=before[i.key],src=!same&&i.from!==undefined?before[i.from]:null;
if(same)list.push(place(i,B,same,A,dist,1));else if(src)list.push(place(i,B,src,A,travel,1,spec<0.5?src.glyph:i.glyph));else{var shown=st(t,S.specialise[0],1);if(shown>0.02)list.push(place(i,B,null,null,0,shown));}});return list;}
function project(it,B){var g=it.g,k=it.side/1.5*ISO*zoom*it.scale;return{k:k,ax:it.cx+dot(g.c,REST.r)*k,ay:it.cy-dot(g.c,REST.u)*k};}
function ray(g,O,V){for(var n=0,q=0;q<g.parts.length;q++){var p=g.parts[q],P=p.positions,I=p.indices;for(var t=0;t<I.length;t+=3,n++){
var a=[P[I[t]*3],P[I[t]*3+1],P[I[t]*3+2]],e1=sub([P[I[t+1]*3],P[I[t+1]*3+1],P[I[t+1]*3+2]],a),e2=sub([P[I[t+2]*3],P[I[t+2]*3+1],P[I[t+2]*3+2]],a),pv=cross(V,e2),det=dot(e1,pv);if(Math.abs(det)<1e-12)continue;
var tv=sub(O,a),u=dot(tv,pv)/det;if(u<0||u>1)continue;var qv=cross(tv,e1),v=dot(V,qv)/det;if(v<0||u+v>1)continue;if(dot(e2,qv)/det>0)return n;}}return-1;}
function pick(x,y){if(anim||cur===null)return null;var B=basis(yaw,pitch),items=rest(layoutOf(cur));for(var i=items.length-1;i>=0;i--){var it=items[i],m=project(it,B),a=(x-m.ax)/m.k,b=-(y-m.ay)/m.k;
var O=[0,1,2].map(function(n){return it.g.c[n]+B.r[n]*a+B.u[n]*b+B.d[n]*20;}),hit=ray(it.g,O,[-B.d[0],-B.d[1],-B.d[2]]);if(hit>=0)return{key:it.key,role:it.role,triangle:hit};}return null;}
R.aim=function(key){var B=basis(yaw,pitch),it=rest(layoutOf(cur)).filter(function(i){return i.key===key;})[0];if(!it)return null;var m=project(it,B);
for(var q=0;q<it.g.parts.length;q++){var p=it.g.parts[q],P=p.positions,I=p.indices;for(var t=0;t<I.length;t+=3){var c=[0,1,2].map(function(k){return(P[I[t]*3+k]+P[I[t+1]*3+k]+P[I[t+2]*3+k])/3;}),x=m.ax+dot(sub(c,it.g.c),B.r)*m.k,y=m.ay-dot(sub(c,it.g.c),B.u)*m.k,f=pick(x,y);if(f&&f.key===key)return{x:x,y:y};}}return null;};
function setup(){gl=cv.getContext('webgl',{antialias:true});if(!gl){note('render',false,'no WebGL context in this page');return false;}
function sh(t,s){var x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);return x;}var pr=gl.createProgram();
gl.attachShader(pr,sh(gl.VERTEX_SHADER,'attribute vec3 p;attribute vec4 c;uniform vec3 r,u,d,o;uniform vec2 a,v;uniform float k;varying vec4 w;void main(){vec3 q=p-o;vec2 s=a+vec2(dot(q,r),-dot(q,u))*k;gl_Position=vec4(s.x/v.x*2.0-1.0,1.0-s.y/v.y*2.0,-dot(q,d)*0.3,1.0);w=c;}'));
gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,'precision mediump float;varying vec4 w;uniform float h;void main(){vec3 l=w.rgb;vec3 s=mix(l*12.92,1.055*pow(l,vec3(1.0/2.4))-0.055,step(0.0031308,l));gl_FragColor=vec4(mix(s,vec3(1.0),h),w.a);}'));
gl.linkProgram(pr);if(!gl.getProgramParameter(pr,gl.LINK_STATUS)){note('render',false,'shader link failed: '+gl.getProgramInfoLog(pr));return false;}gl.useProgram(pr);
U={};['r','u','d','o','a','v','k','h'].forEach(function(n){U[n]=gl.getUniformLocation(pr,n);});ap=gl.getAttribLocation(pr,'p');ac=gl.getAttribLocation(pr,'c');gl.enable(gl.DEPTH_TEST);gl.getExtension('OES_element_index_uint');return true;}
function upload(g){if(g.buffers)return g.buffers;g.buffers=g.parts.map(function(p){function buf(t,a){var x=gl.createBuffer();gl.bindBuffer(t,x);gl.bufferData(t,a,gl.STATIC_DRAW);return x;}
return{p:buf(gl.ARRAY_BUFFER,p.positions),c:buf(gl.ARRAY_BUFFER,p.colors),i:buf(gl.ELEMENT_ARRAY_BUFFER,p.indices),n:p.indices.length,t:p.indices instanceof Uint32Array?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT,blend:p.blend};});return g.buffers;}
function fit(){var w=Math.round(wrap.clientWidth)||480,s=w>=cfg.wideFrom?'wide':'narrow';if(w===W&&s===size&&cv.width)return;W=w;size=s;dpr=Math.min(window.devicePixelRatio||1,2);
var H=Math.round(W/layoutOf(cur).aspect);cv.style.height=H+'px';cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);anim=null;check=1;controls();}
function draw(items){var B=basis(yaw,pitch),bg=cfg.background;gl.viewport(0,0,cv.width,cv.height);gl.clearColor(bg[0],bg[1],bg[2],1);gl.clear(gl.COLOR_BUFFER_BIT);
gl.uniform3fv(U.r,B.r);gl.uniform3fv(U.u,B.u);gl.uniform3fv(U.d,B.d);gl.uniform2f(U.v,cv.width,cv.height);
items.forEach(function(it){var m=project(it,B);gl.clear(gl.DEPTH_BUFFER_BIT);gl.uniform3fv(U.o,it.g.c);gl.uniform2f(U.a,m.ax*dpr,m.ay*dpr);gl.uniform1f(U.k,m.k*dpr);gl.uniform1f(U.h,it.key===hover?0.14:0);
upload(it.g).forEach(function(q){gl.depthMask(!q.blend);if(q.blend){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);}else gl.disable(gl.BLEND);
gl.bindBuffer(gl.ARRAY_BUFFER,q.p);gl.enableVertexAttribArray(ap);gl.vertexAttribPointer(ap,3,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ARRAY_BUFFER,q.c);gl.enableVertexAttribArray(ac);gl.vertexAttribPointer(ac,4,gl.UNSIGNED_BYTE,true,0,0);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,q.i);gl.drawElements(gl.TRIANGLES,q.n,q.t,0);});gl.depthMask(true);});R.frames++;}
function verify(){var w=cv.width,h=cv.height,px=new Uint8Array(w*h*4),bg=cfg.background,hit=0,n=0;gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,px);R.readbacks++;
for(var y=1;y<16;y++)for(var x=1;x<16;x++){var at=(Math.floor(h*y/16)*w+Math.floor(w*x/16))*4;n++;if(Math.abs(px[at]-bg[0]*255)+Math.abs(px[at+1]-bg[1]*255)+Math.abs(px[at+2]-bg[2]*255)>12)hit++;}
var who=gl.getExtension('WEBGL_debug_renderer_info');note('render',hit>0&&gl.getError()===gl.NO_ERROR,gl.getParameter(gl.VERSION)+' on '+(who?gl.getParameter(who.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER))+'; frame '+R.frames+'; '+hit+' of '+n+' sampled pixels show glyphs (one readback per settled state, '+R.readbacks+' so far)');}
function frame(now){queued=0;fit();var items;if(anim){if(!anim.start)anim.start=now;var t=(now-anim.start)/cfg.motionMs;if(t>=1){anim=null;check=1;}else items=between(anim.A,anim.B,t);}
if(!anim&&hoverAt){var f=pick(hoverAt[0],hoverAt[1]);hoverAt=null;var k=f?f.key:'';if(k!==hover){hover=k;}cv.style.cursor=f&&f.key!==cur?'pointer':'grab';}
draw(items||rest(layoutOf(cur)));if(check&&!anim){check=0;verify();}if(anim)later();
R.view={yaw:+yaw.toFixed(3),pitch:+pitch.toFixed(3),zoom:+zoom.toFixed(3)};if(R.turns||R.zooms)note('interact',true,R.turns+' turn(s), '+R.zooms+' zoom step(s), '+R.picks+' pick(s); now yaw '+R.view.yaw+', pitch '+R.view.pitch+', zoom '+R.view.zoom);}
function later(){if(!queued){queued=1;requestAnimationFrame(frame);}}
function label(id){return id===''?'Product classes':byId[id].label;}
function path(id){var p=[];for(var at=id;at;at=byId[at].parent)p.unshift(byId[at].label);return p.join(' › ');}
function el(tag,text,attrs){var e=D.createElement(tag);if(text)e.textContent=text;for(var k in attrs)e.setAttribute(k,attrs[k]);return e;}
function controls(){var L=layoutOf(cur),H=W/L.aspect,s=stateOf(cur);labels.replaceChildren();
L.items.forEach(function(i){if(i.role!=='shown'||!i.label)return;var here=i.key===cur,b=el('button',byId[i.key].label,{type:'button','data-class':i.key});if(here){b.setAttribute('aria-current','page');b.disabled=true;}
b.style.cssText='position:absolute;left:'+i.label[0]+'%;width:'+i.label[2]+'%;top:'+((i.label[1]+i.label[3])/100*H-30)+'px';b.addEventListener('click',function(){go(i.key,'open by button',true);});labels.append(b);});
trail.replaceChildren();var chain=[],at=cur;while(at){chain.unshift(at);at=byId[at].parent;}chain.unshift('');
chain.forEach(function(id,n){if(n)trail.append(' › ');if(id===cur)trail.append(el('strong',label(id),{'aria-current':'page'}));else{var b=el('button',label(id),{type:'button','data-trail':id});b.addEventListener('click',function(){go(id,'trail step',true);});trail.append(b);}});
about.replaceChildren();if(cur===''){about.append(el('p',desc.experience.summary),el('p',desc.experience.caveat));}else{var c=byId[cur];about.append(el('p',path(cur)+' — '+(c.children.length?c.children.length+' kinds: select one, or its glyph.':'no further kinds.')),el('p','The glyph shows: '+c.glyphShows));if(c.depiction!=='settled')about.append(el('p','Depiction '+c.depiction+(c.note?': '+c.note:'.')));}
cont.href=s.page;D.querySelector('[data-act=up]').disabled=cur==='';D.querySelector('[data-act=back]').disabled=!hist.length;
note('state',true,'class '+(cur||'(entry)')+' — '+(cur?path(cur):'Product classes')+'; continue at '+s.page);}
function go(id,how,push){if(id===cur||!(id===''||byId[id]))return;var prev=cur;if(push&&prev!==null){hist.push(prev);if(hist.length>40)hist.shift();}
cur=id;R.moves++;event(how+': '+(prev||'(entry)')+' -> '+(id||'(entry)'));note('navigate',true,R.moves+' move(s); last: '+R.events[R.events.length-1]);if(H&&H.moved)H.moved(id,how);
var A=prev===null?null:layoutOf(prev);cv.width=0;fit();anim=A&&!still()?{A:A,B:layoutOf(cur),start:0}:null;check=1;later();}
function up(){if(cur)go(byId[cur].parent,'up',true);}
R.open=function(id){if(!ready){cfg.start=id;return;}go(id,'host',true);};
function back(){if(hist.length)go(hist.pop(),'back',false);}
function turn(dy,dp){yaw+=dy;pitch=Math.max(-1.45,Math.min(1.45,pitch+dp));R.turns++;later();}
function scale(f){zoom=Math.max(0.6,Math.min(3,zoom*f));R.zooms++;later();}
function point(e){var r=cv.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top];}
function interact(){var pts={},pinch=0,press=null;
cv.addEventListener('pointerdown',function(e){pts[e.pointerId]=[e.clientX,e.clientY];press=Object.keys(pts).length===1?{x:e.clientX,y:e.clientY,moved:false}:null;try{cv.setPointerCapture(e.pointerId);}catch(x){}});
function lift(e){var was=pts[e.pointerId];delete pts[e.pointerId];pinch=0;if(e.type==='pointerup'&&was&&press&&!press.moved){var p=point(e),f=pick(p[0],p[1]);R.picks++;
if(f&&f.key!==cur){event('pick '+f.key+' (triangle '+f.triangle+')');go(f.key,f.role==='trail'?'trail glyph':'open by glyph',true);}else event(f?'pick '+f.key+' (shown already)':'pick: no glyph there');}press=null;}
cv.addEventListener('pointerup',lift);cv.addEventListener('pointercancel',lift);
cv.addEventListener('pointermove',function(e){var a=pts[e.pointerId];if(!a){hoverAt=point(e);later();return;}var ids=Object.keys(pts);
if(ids.length===2){pts[e.pointerId]=[e.clientX,e.clientY];var p=pts[ids[0]],q=pts[ids[1]],dd=Math.hypot(p[0]-q[0],p[1]-q[1]);if(pinch)scale(dd/pinch);pinch=dd;return;}
if(press&&!press.moved){if(Math.hypot(e.clientX-press.x,e.clientY-press.y)<6)return;press.moved=true;}
turn(-(e.clientX-a[0])*0.01,(e.clientY-a[1])*0.01);pts[e.pointerId]=[e.clientX,e.clientY];});
cv.addEventListener('pointerleave',function(){hover='';later();});
cv.addEventListener('wheel',function(e){e.preventDefault();scale(e.deltaY<0?1.1:1/1.1);},{passive:false});
cv.addEventListener('keydown',function(e){var k={ArrowLeft:[0.1,0],ArrowRight:[-0.1,0],ArrowUp:[0,0.1],ArrowDown:[0,-0.1]}[e.key];if(k){e.preventDefault();turn(k[0],k[1]);}else if(e.key==='+'||e.key==='=')scale(1.1);else if(e.key==='-')scale(1/1.1);else if(e.key==='0')reset();else if(e.key==='Escape'||e.key==='Backspace'){e.preventDefault();up();}});
D.querySelectorAll('[data-zoom]').forEach(function(b){b.addEventListener('click',function(){scale(+b.getAttribute('data-zoom'));});});
cont.addEventListener('click',function(e){if(H&&H.openLink){e.preventDefault();H.openLink(cont.href);}});D.querySelector('[data-act=up]').addEventListener('click',up);D.querySelector('[data-act=back]').addEventListener('click',back);D.querySelector('[data-act=reset]').addEventListener('click',reset);
D.querySelector('[data-act=copy]').addEventListener('click',function(){var text='v10r 3D Product Browser — '+(cur?path(cur):'Product classes')+' — '+stateOf(cur).page;
(navigator.clipboard?navigator.clipboard.writeText(text):Promise.reject(new Error('no clipboard'))).then(function(){event('state copied');},function(){about.append(el('p',text));event('state shown to copy');});});
if(window.ResizeObserver)new ResizeObserver(function(){later();}).observe(wrap);else window.addEventListener('resize',later);}
function reset(){yaw=REST_YAW;pitch=REST_PITCH;zoom=1;R.turns++;later();}
described(0,null).then(function(d){note('retrieve',true,'experience.json HTTP '+d.status+', '+d.type+', '+d.buf.byteLength+' bytes from '+d.url+' ('+d.src.name+')'+(tried.length?'; before: '+tried.join('; '):''));
desc=JSON.parse(new TextDecoder().decode(d.buf));desc.classes.forEach(function(c){byId[c.id]=c;});
return get(d.src,cfg.models).then(function(m){return sha(m.buf).then(function(h){var okD=!d.sha||d.sha===cfg.descriptionSha256,okM=!h||h===desc.models.sha256;
note('integrity',okD&&okM,(d.sha?'experience.json sha256 '+d.sha.slice(0,16)+(okD?' = published':' != published '+cfg.descriptionSha256.slice(0,16)):'SHA-256 unavailable here (no secure context)')+'; glyphs.glb '+(h?'sha256 '+h.slice(0,16)+(okM?' = package':' != package'):'unchecked')+', '+m.buf.byteLength+' bytes, '+m.type);
var parsed=glb(m.buf),tris=0,bad=[];desc.models.nodes.forEach(function(n){var parts=parsed.meshes[n.glyph];if(!parts){bad.push(n.glyph+' missing');return;}var dg=digest(parts);if(dg!==n.digest)bad.push(n.glyph+' '+dg+' != '+n.digest);
var lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];parts.forEach(function(p){tris+=p.indices.length/3;for(var i=0;i<p.positions.length;i++){var k=i%3;lo[k]=Math.min(lo[k],p.positions[i]);hi[k]=Math.max(hi[k],p.positions[i]);}});models[n.glyph]={parts:parts,c:[0,1,2].map(function(k){return(lo[k]+hi[k])/2;})};});
desc.classes.forEach(function(c){if(!models[c.glyph])bad.push(c.id+' has no model');});
note('parse',true,'glTF 2.0 binary, '+Object.keys(parsed.meshes).length+' glyph models, '+tris+' triangles; '+desc.classes.length+' classes; '+parsed.generator);
note('identity',!bad.length,bad.length?bad.join('; '):desc.models.nodes.length+' of '+desc.models.nodes.length+' glyph geometry digests = package (kernel)');
if(bad.length)throw new Error('the models are not the published ones');
if(!setup())throw new Error('nothing can be drawn here');var q=new URLSearchParams(location.search).get('class'),start=q!==null&&(q===''||byId[q])?q:cfg.start;if(start!==''&&!byId[start])start='';
interact();ready=1;go(start,'start',false);D.body.setAttribute('data-browser-ready','3d');});});}).catch(fail);
})();</script>
</body>
</html>
```

## What it is, and what it is not

- It is the original geometry and hierarchy, placed by the website's own layout and moved with the website's unfold stages (branch, distribute, specialise), run by a small Velociraptor-authored runtime. It is not the website application itself, and nothing streams from a server.
- What travels into the conversation: with the compact launch, a few lines of HTML; the runtime and the package are fetched by the preview from the publisher. With the full document, the runtime travels as text and only the package is fetched.
- Not carried: the shape-by-shape morph while a glyph specialises into a kind (the copy swaps half-way), functional motion (fans, flow), detail by size and the dark theme.
- The host does not see which class is selected unless the reader tells it: **Copy state** puts the class and its website address on the clipboard.

Acceptance prompt for a fresh conversation: "Check out the Velociraptor 3D Product Browser and open it here so I can explore its 3D models."

_The heat pump hierarchy is illustrative and incomplete on purpose; a glyph shows what a class is, not a particular product._
