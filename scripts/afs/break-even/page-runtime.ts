import type { LoadingStrategy } from './fixture-world.ts';

export interface RuntimeConfig {
	strategy: LoadingStrategy;
	hostModule: string;
	chunks: readonly string[];
	contextSize: number;
	startupModule: string | null;
	suspendAfterSteps: number;
	suspendAfterMs: number;
}

export function hostModule(idleWork: boolean): string {
	return `const host={idleWork:${idleWork},ticks:0,sink:0,spin(units){let x=1;for(let i=0;i<units;i++)x=Math.imul(x^i,2654435761)|0;host.sink^=x},tick(){host.ticks++;host.spin(20000)}};
globalThis.__supplyHost=host;
`;
}

export function pageRuntime(config: RuntimeConfig): string {
	const startupImport = config.startupModule
		? `import{features as startup}from'${config.startupModule}';`
		: 'const startup={};';
	return `import'${config.hostModule}';
${startupImport}
const STRATEGY=${JSON.stringify(config.strategy)};
const CHUNKS=${JSON.stringify(config.chunks)};
const CONTEXT=${config.contextSize};
const SUSPEND_AFTER_STEPS=${config.suspendAfterSteps};
const SUSPEND_AFTER_MS=${config.suspendAfterMs};
const host=globalThis.__supplyHost;
const modules=new Map(Object.entries(startup).map(([id,f])=>[Number(id),f]));
const pending=new Map();
const instances=new Map();
const prefetchedContexts=new Set();
const record={imports:0,prefetched:0,created:0,disposed:0,loaderMs:0,failures:0};
let suspendTimer=0;
const out=document.getElementById('desk');
function load(id){
let p=pending.get(id);
if(!p){record.imports++;p=import(CHUNKS[id]).then(m=>{modules.set(id,m.feature);pending.delete(id);return m.feature});pending.set(id,p)}
return p}
function prefetchContext(id){
const context=Math.floor(id/CONTEXT);
if(prefetchedContexts.has(context))return;
prefetchedContexts.add(context);
setTimeout(()=>{const end=Math.min(CHUNKS.length,(context+1)*CONTEXT);for(let j=context*CONTEXT;j<end;j++){if(!modules.has(j)&&!pending.has(j)){record.prefetched++;load(j).catch(()=>{record.failures++})}}},0)}
function dispose(id){const entry=instances.get(id);entry.instance.dispose();instances.delete(id);record.disposed++}
function suspendIdle(step){
for(const [id,entry] of instances)if(step-entry.last>SUSPEND_AFTER_STEPS)dispose(id);
clearTimeout(suspendTimer);
suspendTimer=setTimeout(()=>{let newest=-1,keep=-1;for(const [id,entry] of instances)if(entry.last>newest){newest=entry.last;keep=id}for(const id of [...instances.keys()])if(id!==keep)dispose(id)},SUSPEND_AFTER_MS)}
async function use(id,input,step){
const t0=performance.now();
let feature=modules.get(id);
const fetched=!feature;
if(!feature)feature=await load(id);
const t1=performance.now();
let entry=instances.get(id);
const created=!entry;
if(!entry){entry={instance:feature.create(),last:step};instances.set(id,entry);record.created++}
const t2=performance.now();
entry.last=step;
const result=entry.instance.use(input);
out.textContent=String(result);
const t3=performance.now();
if(STRATEGY==='adaptive'){prefetchContext(id);suspendIdle(step)}
record.loaderMs+=performance.now()-t3;
return{feature:id,result,waitMs:t1-t0,createMs:t2-t1,useMs:t3-t2,totalMs:t3-t0,fetched,created}}
async function run(plan){
const steps=[];let digest=2166136261;
for(let step=0;step<plan.steps.length;step++){
const {feature,input}=plan.steps[step];
const outcome=await use(feature,input,step);
digest=Math.imul(digest^outcome.result,16777619)>>>0;
steps.push(outcome);
if(plan.thinkMs>0)await new Promise(r=>setTimeout(r,plan.thinkMs))}
return{steps,digest}}
function snapshot(){
const entries=[...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')].map(e=>({name:new URL(e.name).pathname,start:e.startTime,end:e.responseEnd,transfer:e.transferSize,encoded:e.encodedBodySize,decoded:e.decodedBodySize}));
return{ticks:host.ticks,active:instances.size,retained:modules.size,record:{...record},entries}}
globalThis.__supply={readyAt:performance.now(),strategy:STRATEGY,run,snapshot};
`;
}
