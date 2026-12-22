import { createHash } from 'node:crypto';
import { hostModule, pageRuntime } from './page-runtime.ts';

export const LOADING_STRATEGIES = ['eager', 'lazy', 'adaptive', 'hybrid'] as const;
export type LoadingStrategy = (typeof LOADING_STRATEGIES)[number];

export interface WorldShape {
	available: number;
	featureBytes: number;
	sharedFraction: number;
	contextSize: number;
	commonCount: number;
	initWork: number;
	idleWork: boolean;
	suspendAfterSteps: number;
	suspendAfterMs: number;
	changedFeatures: readonly number[];
}

export interface WorldFile {
	path: string;
	body: string;
	contentType: string;
	immutable: boolean;
}

export interface FeatureEntry {
	id: number;
	context: number;
	chunk: string;
	library: string | null;
}

export interface WorldBuild {
	files: Map<string, WorldFile>;
	features: FeatureEntry[];
	libraries: Map<number, string>;
	runtimeBytes: Record<LoadingStrategy, number>;
	rawFeatureBytes: number;
	rawLibraryBytes: number;
}

function seededRandom(seed: number): () => number {
	let state = seed >>> 0 || 1;
	return () => {
		state ^= state << 13;
		state ^= state >>> 17;
		state ^= state << 5;
		return (state >>> 0) / 4294967296;
	};
}

export function codeBody(label: string, bytes: number, seed: number): string {
	const random = seededRandom(seed);
	const constant = () => Math.floor(random() * 2147483647);
	const lines: string[] = [];
	let length = 0;
	while (length < bytes || lines.length === 0) {
		const index = lines.length;
		const line = `function ${label}_${index}(a){let x=a|0,y=${constant()};x=Math.imul(x,${constant()})+${constant() % 65535}|0;y^=x>>>${1 + (constant() % 30)};return x^y^${constant()}}`;
		lines.push(line);
		length += line.length + 1;
	}
	const table = Array.from({ length: Math.min(lines.length, 64) }, (_, index) => `${label}_${index}`).join(',');
	return `${lines.join('\n')}\nconst ${label}_table=[${table}];`;
}

function contentHash(body: string): string {
	return createHash('sha256').update(body).digest('hex').slice(0, 10);
}

function libraryScope(context: number, bytes: number): string {
	const label = `l${context}`;
	return `(()=>{${codeBody(label, bytes, 7919 * (context + 1))}\nreturn{entry(x){let y=x|0;for(const f of ${label}_table)y=f(y);return y}}})()`;
}

function featureScope(id: number, bytes: number, revision: number, initWork: number, hasLibrary: boolean): string {
	const label = `f${id}`;
	const libraryCall = hasLibrary ? 'library.entry(y)' : 'y';
	return `((host)=>{${codeBody(label, bytes, 104729 * (id + 1) + revision)}
return{id:${id},create(){host.spin(${initWork});let timer=0;if(host.idleWork)timer=setInterval(()=>host.tick(${id}),250);return{use(x){let y=x^${id};for(const f of ${label}_table)y=f(y);y=${libraryCall};return y|0},dispose(){clearInterval(timer)}}}}})(globalThis.__supplyHost)`;
}

function asModuleFile(path: string, body: string): WorldFile {
	return { path, body, contentType: 'text/javascript; charset=utf-8', immutable: true };
}

function hashedPath(folder: string, name: string, body: string): string {
	return `/${folder}/${name}.${contentHash(body)}.js`;
}

export function buildWorld(shape: WorldShape): WorldBuild {
	const files = new Map<string, WorldFile>();
	const ownBytes = Math.max(64, Math.round(shape.featureBytes * (1 - shape.sharedFraction)));
	const libraryBytes = Math.round(shape.featureBytes * shape.sharedFraction);
	const contexts = Math.ceil(shape.available / shape.contextSize);
	const libraries = new Map<number, string>();
	const libraryScopes = new Map<number, string>();
	if (libraryBytes > 0) {
		for (let context = 0; context < contexts; context++) {
			const scope = libraryScope(context, libraryBytes);
			libraryScopes.set(context, scope);
			const body = `export const library=${scope};\n`;
			const path = hashedPath('lib', `l${context}`, body);
			files.set(path, asModuleFile(path, body));
			libraries.set(context, path);
		}
	}
	const changed = new Set(shape.changedFeatures);
	const featureScopes: string[] = [];
	const features: FeatureEntry[] = [];
	for (let id = 0; id < shape.available; id++) {
		const context = Math.floor(id / shape.contextSize);
		const libraryPath = libraries.get(context) ?? null;
		const scope = featureScope(id, ownBytes, changed.has(id) ? 1 : 0, shape.initWork, libraryPath !== null);
		featureScopes.push(scope);
		const importLine = libraryPath ? `import{library}from'${libraryPath}';\n` : '';
		const body = `${importLine}export const feature=${scope};\n`;
		const path = hashedPath('f', `f${id}`, body);
		files.set(path, asModuleFile(path, body));
		features.push({ id, context, chunk: path, library: libraryPath });
	}

	const eagerBundle = [
		...[...libraryScopes].map(([context, scope]) => `const library${context}=${scope};`),
		...featureScopes.map(
			(scope, id) =>
				`const feature${id}=${scope.replace('library.entry', `library${Math.floor(id / shape.contextSize)}.entry`)};`,
		),
		`export const features=[${featureScopes.map((_, id) => `feature${id}`).join(',')}];`,
	].join('\n');
	const eagerPath = hashedPath('app', 'eager-bundle', eagerBundle);
	files.set(eagerPath, asModuleFile(eagerPath, eagerBundle));

	const common = features.slice(0, shape.commonCount);
	const commonLibraries = [...new Set(common.map((entry) => entry.library).filter((path) => path !== null))];
	const hybridBundle = [
		...commonLibraries.map((path, index) => `import{library as library${index}}from'${path}';`),
		...common.map((entry) => {
			const libraryIndex = entry.library ? commonLibraries.indexOf(entry.library) : -1;
			const scope = featureScopes[entry.id];
			return `const feature${entry.id}=${libraryIndex >= 0 ? scope.replace('library.entry', `library${libraryIndex}.entry`) : scope};`;
		}),
		`export const features={${common.map((entry) => `${entry.id}:feature${entry.id}`).join(',')}};`,
	].join('\n');
	const hybridPath = hashedPath('app', 'hybrid-bundle', hybridBundle);
	files.set(hybridPath, asModuleFile(hybridPath, hybridBundle));

	const host = hostModule(shape.idleWork);
	const hostPath = hashedPath('app', 'host', host);
	files.set(hostPath, asModuleFile(hostPath, host));
	const runtimeBytes = {} as Record<LoadingStrategy, number>;
	for (const strategy of LOADING_STRATEGIES) {
		const runtime = pageRuntime({
			strategy,
			hostModule: hostPath,
			chunks: strategy === 'eager' ? [] : features.map((entry) => entry.chunk),
			contextSize: shape.contextSize,
			startupModule: strategy === 'eager' ? eagerPath : strategy === 'hybrid' ? hybridPath : null,
			suspendAfterSteps: shape.suspendAfterSteps,
			suspendAfterMs: shape.suspendAfterMs,
		});
		const runtimePath = hashedPath('app', `runtime-${strategy}`, runtime);
		files.set(runtimePath, asModuleFile(runtimePath, runtime));
		runtimeBytes[strategy] = Buffer.byteLength(runtime);
		files.set(`/${strategy}.html`, {
			path: `/${strategy}.html`,
			body: `<!doctype html><html><head><meta charset="utf-8"><title>${strategy}</title><script>performance.setResourceTimingBufferSize(100000)</script><script type="module" src="${runtimePath}"></script></head><body><main id="desk"></main></body></html>`,
			contentType: 'text/html; charset=utf-8',
			immutable: false,
		});
	}

	return {
		files,
		features,
		libraries,
		runtimeBytes,
		rawFeatureBytes: features.reduce((sum, entry) => sum + Buffer.byteLength(files.get(entry.chunk)?.body ?? ''), 0),
		rawLibraryBytes: [...libraries.values()].reduce(
			(sum, path) => sum + Buffer.byteLength(files.get(path)?.body ?? ''),
			0,
		),
	};
}
