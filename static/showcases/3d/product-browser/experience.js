(()=>{let model;const load=async()=>{const el=document.getElementById('glyph-models');
const bytes=el?Uint8Array.from(atob(el.textContent.trim()),c=>c.charCodeAt(0)):new Uint8Array(await (await fetch(new URL('glyphs.glb',document.baseURI))).arrayBuffer());
const dv=new DataView(bytes.buffer),jl=dv.getUint32(12,true);return{bytes,gltf:JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+jl))),bin:20+jl+8};};
const arr=(m,i)=>{const a=m.gltf.accessors[i],v=m.gltf.bufferViews[a.bufferView],o=m.bin+v.byteOffset,n=a.count*({VEC3:3,VEC4:4,SCALAR:1})[a.type];
const T={5126:Float32Array,5121:Uint8Array,5123:Uint16Array,5125:Uint32Array}[a.componentType];return new T(m.bytes.buffer.slice(o,o+n*T.BYTES_PER_ELEMENT));};
const VS='attribute vec3 p;attribute vec4 c;uniform vec3 r,u,d,o;uniform float s,k;varying vec4 v;void main(){vec3 q=p-o;gl_Position=vec4(dot(q,r)/s*k,dot(q,u)/s,-dot(q,d)/(s*4.0),1.0);v=c;}';
const FS='precision mediump float;varying vec4 v;void main(){vec3 l=v.rgb;vec3 c=mix(l*12.92,1.055*pow(l,vec3(1.0/2.4))-0.055,step(0.0031308,l));gl_FragColor=vec4(c,v.a);}';
function view(m,box,glyph){const gltf=m.gltf,mesh=gltf.meshes.find(x=>x.name===glyph);if(!mesh)return;const cv=document.createElement('canvas');cv.width=cv.height=440;cv.className='turn-canvas';
cv.setAttribute('aria-label','Drag to turn the glyph');box.append(cv);const gl=cv.getContext('webgl',{antialias:true});if(!gl){cv.remove();return;}
const sh=(t,src)=>{const x=gl.createShader(t);gl.shaderSource(x,src);gl.compileShader(x);return x;};const pr=gl.createProgram();gl.attachShader(pr,sh(gl.VERTEX_SHADER,VS));gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,FS));gl.linkProgram(pr);gl.useProgram(pr);
if(gl.getExtension('OES_element_index_uint')===null&&mesh.primitives.some(q=>gltf.accessors[q.indices].componentType===5125))return;
const parts=mesh.primitives.map(q=>{const b=(t,a)=>{const x=gl.createBuffer();gl.bindBuffer(t,x);gl.bufferData(t,a,gl.STATIC_DRAW);return x;};const pa=gltf.accessors[q.attributes.POSITION],ia=gltf.accessors[q.indices];
return{p:b(gl.ARRAY_BUFFER,arr(m,q.attributes.POSITION)),c:b(gl.ARRAY_BUFFER,arr(m,q.attributes.COLOR_0)),i:b(gl.ELEMENT_ARRAY_BUFFER,arr(m,q.indices)),n:ia.count,t:ia.componentType,blend:gltf.materials[q.material].alphaMode==='BLEND',min:pa.min,max:pa.max};});
const lo=[0,1,2].map(k=>Math.min(...parts.map(q=>q.min[k]))),hi=[0,1,2].map(k=>Math.max(...parts.map(q=>q.max[k])));const o=lo.map((x,k)=>(x+hi[k])/2);
const s=Math.hypot(hi[0]-lo[0],hi[1]-lo[1],hi[2]-lo[2])/2*1.05;const bg=(getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g)||[255,255,255]).map(Number).map(x=>x/255);
let yaw=Math.PI/4,pitch=Math.atan(1/Math.SQRT2);const L=n=>gl.getUniformLocation(pr,n),ap=gl.getAttribLocation(pr,'p'),ac=gl.getAttribLocation(pr,'c');
function draw(){const d=[Math.cos(pitch)*Math.sin(yaw),Math.sin(pitch),Math.cos(pitch)*Math.cos(yaw)];const r=[d[2],0,-d[0]],rl=Math.hypot(r[0],r[2]);r[0]/=rl;r[2]/=rl;
const u=[d[1]*r[2]-d[2]*r[1],d[2]*r[0]-d[0]*r[2],d[0]*r[1]-d[1]*r[0]];gl.viewport(0,0,cv.width,cv.height);gl.clearColor(bg[0],bg[1],bg[2],1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
gl.uniform3fv(L('r'),r);gl.uniform3fv(L('u'),u);gl.uniform3fv(L('d'),d);gl.uniform3fv(L('o'),o);gl.uniform1f(L('s'),s);gl.uniform1f(L('k'),cv.height/cv.width);gl.enable(gl.DEPTH_TEST);
for(const q of parts){gl.depthMask(!q.blend);if(q.blend){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);}else gl.disable(gl.BLEND);
gl.bindBuffer(gl.ARRAY_BUFFER,q.p);gl.enableVertexAttribArray(ap);gl.vertexAttribPointer(ap,3,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ARRAY_BUFFER,q.c);gl.enableVertexAttribArray(ac);gl.vertexAttribPointer(ac,4,gl.UNSIGNED_BYTE,true,0,0);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,q.i);gl.drawElements(gl.TRIANGLES,q.n,q.t,0);}gl.depthMask(true);}
const turn=(dy,dp)=>{yaw+=dy;pitch=Math.max(-1.4,Math.min(1.4,pitch+dp));draw();};let drag;
cv.addEventListener('pointerdown',e=>{drag=[e.clientX,e.clientY];cv.setPointerCapture(e.pointerId);});cv.addEventListener('pointerup',()=>{drag=undefined;});
cv.addEventListener('pointermove',e=>{if(!drag)return;turn(-(e.clientX-drag[0])*0.01,(e.clientY-drag[1])*0.01);drag=[e.clientX,e.clientY];});
cv.tabIndex=0;cv.addEventListener('keydown',e=>{const k={ArrowLeft:[0.1,0],ArrowRight:[-0.1,0],ArrowUp:[0,0.1],ArrowDown:[0,-0.1]}[e.key];if(!k)return;e.preventDefault();turn(k[0],k[1]);});draw();box.dataset.ready='3d';}
for(const box of document.querySelectorAll('.turn')){const b=document.createElement('button');b.type='button';b.textContent='Turn in 3D';box.hidden=false;box.append(b);
b.addEventListener('click',async()=>{b.disabled=true;try{model??=await load();}catch{b.textContent='3D unavailable';return;}b.remove();box.previousElementSibling.style.display='none';view(model,box,box.dataset.glyph);});}})();
