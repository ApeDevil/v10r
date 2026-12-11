#!/usr/bin/env bun
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import ts from 'typescript';

export type AliasPolicy = 'propagate' | 'keep';

export type ResidueKind = 'svelte' | 'generated' | 'text';

export interface SourceSpot {
	path: string;
	line: number;
	column: number;
	excerpt: string;
}

export interface Declaration extends SourceSpot {
	kind: string;
	exported: boolean;
	container: string;
	offset: number;
}

export type ReferenceRole = 'declaration' | 'import' | 're-export' | 'use';

export interface Reference extends SourceSpot {
	role: ReferenceRole;
	isWrite: boolean;
}

export interface RenameEdit extends SourceSpot {
	replacement: string;
	protected: boolean;
}

export interface Residue extends SourceSpot {
	kind: ResidueKind;
	protected: boolean;
	importsName: boolean;
}

export interface QueryScope {
	root: string;
	sourceFiles: string[];
	textFiles: string[];
	compilerOptions: ts.CompilerOptions;
	protectedPatterns: string[];
}

export type SymbolResolution =
	| { status: 'resolved'; declaration: Declaration; namesakes: Declaration[] }
	| { status: 'ambiguous'; candidates: Declaration[] }
	| { status: 'missing' };

const EXCERPT_WIDTH = 120;

const DEFAULT_LIMIT = 25;

const TEXT_EXTENSION = /\.(ts|js|mjs|cjs|svelte|md|json|ya?ml|css|html|txt|sql|toml)$/;

const GENERATED_SURFACES = [
	/^\.svelte-kit\//,
	/^docs\/pattern-library\//,
	/^src\/lib\/paraglide\//,
	/^mcp\/public-excerpts\.snapshot\.json$/,
	/^mcp\/server\.bundle\.js$/,
	/\.generated\./,
	/\.view\.html$/,
	/^pattern-library\/evidence\/verification-(ledger|projection)\.json$/,
	/^pattern-library\/reconciliation\/history\//,
	/^static\//,
];

const CODE_SOURCE_DIRS = ['mcp', 'scripts', 'pattern-library'];

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

export function isGeneratedSurface(path: string): boolean {
	return GENERATED_SURFACES.some((surface) => surface.test(path));
}

export function matchesProtectedPath(path: string, patterns: string[]): boolean {
	return patterns.some((pattern) => {
		const source = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
		return new RegExp(`^${source}$`).test(path);
	});
}

export function readProtectedPatterns(root: string): string[] {
	const file = join(root, '.github/goal-driver-protected-paths');
	if (!existsSync(file)) return [];
	return readFileSync(file, 'utf8')
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line && !line.startsWith('#'));
}

function excerptAt(lineText: string, column: number): string {
	const text = lineText.replace(/\t/g, ' ');
	if (text.length <= EXCERPT_WIDTH) return text.trim();
	const start = Math.max(0, Math.min(column - EXCERPT_WIDTH / 2, text.length - EXCERPT_WIDTH));
	return `${start > 0 ? '…' : ''}${text.slice(start, start + EXCERPT_WIDTH).trim()}…`;
}

function lineStarts(text: string): number[] {
	const starts = [0];
	for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
	return starts;
}

function spotIn(path: string, text: string, starts: number[], offset: number): SourceSpot {
	let low = 0;
	let high = starts.length - 1;
	while (low < high) {
		const mid = (low + high + 1) >> 1;
		if (starts[mid] <= offset) low = mid;
		else high = mid - 1;
	}
	const end = text.indexOf('\n', starts[low]);
	const lineText = text.slice(starts[low], end === -1 ? text.length : end);
	const column = offset - starts[low];
	return { path, line: low + 1, column: column + 1, excerpt: excerptAt(lineText, column) };
}

function wordOffsets(text: string, name: string): number[] {
	const escaped = name.replace(/\$/g, '\\$');
	const word = new RegExp(`(?<![\\w$])${escaped}(?![\\w$])`, 'g');
	return [...text.matchAll(word)].map((match) => match.index);
}

export function createSymbolQuery(scope: QueryScope) {
	const absolute = (path: string) => (isAbsolute(path) ? path : join(scope.root, path));
	const relativePath = (path: string) => relative(scope.root, path);
	const texts = new Map<string, { text: string; starts: number[] }>();
	const textOf = (path: string) => {
		let entry = texts.get(path);
		if (!entry) {
			const text = readFileSync(absolute(path), 'utf8');
			entry = { text, starts: lineStarts(text) };
			texts.set(path, entry);
		}
		return entry;
	};
	const spot = (path: string, offset: number) => {
		const { text, starts } = textOf(path);
		return spotIn(path, text, starts, offset);
	};
	const isProtected = (path: string) => matchesProtectedPath(path, scope.protectedPatterns);

	const rootNames = scope.sourceFiles.map(absolute);
	const host: ts.LanguageServiceHost = {
		getScriptFileNames: () => rootNames,
		getScriptVersion: () => '0',
		getScriptSnapshot: (file) =>
			existsSync(file) ? ts.ScriptSnapshot.fromString(readFileSync(file, 'utf8')) : undefined,
		getCurrentDirectory: () => scope.root,
		getCompilationSettings: () => scope.compilerOptions,
		getDefaultLibFileName: ts.getDefaultLibFilePath,
		fileExists: ts.sys.fileExists,
		readFile: ts.sys.readFile,
		readDirectory: ts.sys.readDirectory,
		directoryExists: ts.sys.directoryExists,
		getDirectories: ts.sys.getDirectories,
	};
	const service = ts.createLanguageService(host);
	const inScope = (file: string) => !file.includes('/node_modules/') && !file.endsWith('.d.ts');

	function declarations(name: string): Declaration[] {
		return service
			.getNavigateToItems(name, undefined, undefined, true)
			.filter((item) => item.name === name && item.matchKind === 'exact' && inScope(item.fileName))
			.map((item) => {
				const path = relativePath(item.fileName);
				const { text } = textOf(path);
				const spanText = text.slice(item.textSpan.start, item.textSpan.start + item.textSpan.length);
				const at = wordOffsets(spanText, name)[0] ?? 0;
				const offset = item.textSpan.start + at;
				return {
					...spot(path, offset),
					kind: item.kind,
					exported: item.kindModifiers.split(',').includes('export'),
					container: item.containerName,
					offset,
				};
			})
			.sort((a, b) => a.path.localeCompare(b.path) || a.offset - b.offset);
	}

	function resolve(name: string, within?: string): SymbolResolution {
		const all = declarations(name).filter((candidate) => !within || candidate.path.includes(within));
		if (all.length === 0) return { status: 'missing' };
		if (all.length === 1) return { status: 'resolved', declaration: all[0], namesakes: [] };
		const exportedTopLevel = all.filter((candidate) => candidate.exported && candidate.container === '');
		if (exportedTopLevel.length === 1) {
			return {
				status: 'resolved',
				declaration: exportedTopLevel[0],
				namesakes: all.filter((candidate) => candidate !== exportedTopLevel[0]),
			};
		}
		return { status: 'ambiguous', candidates: all };
	}

	function declarationAt(path: string, line: number, column: number): Declaration {
		const { text, starts } = textOf(path);
		const offset = starts[line - 1] + column - 1;
		const info = service.getQuickInfoAtPosition(absolute(path), offset);
		return {
			...spotIn(path, text, starts, offset),
			kind: info?.kind ?? 'unknown',
			exported: (info?.kindModifiers ?? '').split(',').includes('export'),
			container: '',
			offset,
		};
	}

	function residue(name: string, covered: Set<string>): Residue[] {
		const found: Residue[] = [];
		const importOf = new RegExp(`import\\s[^;]*?(?<![\\w$])${name.replace(/\$/g, '\\$')}(?![\\w$])[^;]*?from`);
		for (const path of scope.textFiles) {
			const { text } = textOf(path);
			if (!text.includes(name)) continue;
			const offsets = wordOffsets(text, name).filter((offset) => !covered.has(`${path}:${offset}`));
			if (offsets.length === 0) continue;
			const kind: ResidueKind = isGeneratedSurface(path) ? 'generated' : path.endsWith('.svelte') ? 'svelte' : 'text';
			const importsName = kind === 'svelte' && importOf.test(text);
			for (const offset of offsets)
				found.push({ ...spot(path, offset), kind, protected: isProtected(path), importsName });
		}
		return found;
	}

	function roleOf(
		fileName: string,
		position: number,
		isDefinition: boolean,
		isDeclarationFile: boolean,
	): ReferenceRole {
		if (isDefinition && isDeclarationFile) return 'declaration';
		const source = service.getProgram()?.getSourceFile(fileName);
		let node: ts.Node | undefined = source;
		while (node) {
			const child: ts.Node | undefined = node
				.getChildren(source)
				.find((c) => c.getStart(source) <= position && position < c.end);
			if (!child) break;
			node = child;
		}
		for (let at = node; at; at = at.parent) {
			if (ts.isImportDeclaration(at)) return 'import';
			if (ts.isExportDeclaration(at)) return 're-export';
			if (ts.isStatement(at)) break;
		}
		return 'use';
	}

	function references(name: string, declaration: Declaration) {
		const groups = service.findReferences(absolute(declaration.path), declaration.offset) ?? [];
		const found: Reference[] = [];
		const covered = new Set<string>();
		for (const group of groups) {
			for (const entry of group.references) {
				const path = relativePath(entry.fileName);
				const key = `${path}:${entry.textSpan.start}`;
				if (covered.has(key)) continue;
				covered.add(key);
				found.push({
					...spot(path, entry.textSpan.start),
					role: roleOf(entry.fileName, entry.textSpan.start, entry.isDefinition ?? false, path === declaration.path),
					isWrite: entry.isWriteAccess,
				});
			}
		}
		found.sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line || a.column - b.column);
		return {
			references: found.filter((reference) => !isGeneratedSurface(reference.path)),
			generatedReferences: found.filter((reference) => isGeneratedSurface(reference.path)).length,
			residue: residue(name, covered),
		};
	}

	function renamePreview(name: string, declaration: Declaration, newName: string, alias: AliasPolicy) {
		const file = absolute(declaration.path);
		const info = service.getRenameInfo(file, declaration.offset, { allowRenameOfImportPath: false });
		if (!info.canRename) return { status: 'refused' as const, reason: info.localizedErrorMessage };
		const locations =
			service.findRenameLocations(file, declaration.offset, false, false, {
				providePrefixAndSuffixTextForRename: alias === 'keep',
			}) ?? [];
		const covered = new Set<string>();
		const edits: RenameEdit[] = locations.map((location) => {
			const path = relativePath(location.fileName);
			covered.add(`${path}:${location.textSpan.start}`);
			return {
				...spot(path, location.textSpan.start),
				replacement: `${location.prefixText ?? ''}${newName}${location.suffixText ?? ''}`,
				protected: isProtected(path),
			};
		});
		edits.sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line || a.column - b.column);
		return {
			status: 'previewed' as const,
			edits: edits.filter((edit) => !isGeneratedSurface(edit.path)),
			generatedEdits: edits.filter((edit) => isGeneratedSurface(edit.path)).length,
			residue: residue(name, covered),
		};
	}

	return { declarations, resolve, declarationAt, references, renamePreview };
}

function trackedFiles(root: string): string[] {
	return execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
		.split('\0')
		.filter(Boolean);
}

export function repositoryScope(root: string): QueryScope {
	const configPath = join(root, 'tsconfig.json');
	const config = ts.readConfigFile(configPath, ts.sys.readFile);
	const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root, undefined, configPath);
	const tracked = trackedFiles(root);
	const codeOutsideConfig = tracked
		.filter((path) => CODE_SOURCE_DIRS.some((dir) => path.startsWith(`${dir}/`)) && /\.ts$/.test(path))
		.map((path) => join(root, path));
	const sourceFiles = [...new Set([...parsed.fileNames.filter((file) => /\.tsx?$/.test(file)), ...codeOutsideConfig])];
	return {
		root,
		sourceFiles,
		textFiles: tracked.filter((path) => TEXT_EXTENSION.test(path) && existsSync(join(root, path))),
		compilerOptions: { ...parsed.options, noEmit: true },
		protectedPatterns: readProtectedPatterns(root),
	};
}

const USAGE = `Read-only compiler symbol query. Never writes a file.

  bun scripts/quality/symbol-query.ts locate <name>
  bun scripts/quality/symbol-query.ts refs <name> [--in <path>] [--at <path:line:col>]
  bun scripts/quality/symbol-query.ts rename <name> <newName> [--in <path>] [--at <path:line:col>] [--alias propagate|keep]

  --in <path>   keep declarations whose path contains <path>
  --at <spot>   use the declaration at an exact position instead of resolving the name
  --alias       propagate (default): importers take the new name; keep: importers alias it (\`new as old\`)
  --limit <n>   rows printed per section (default 25); totals always print
  --json        print the full result as JSON instead

Usage note: docs/blueprint/code-garden/symbol-query.md`;

interface Options {
	positional: string[];
	within?: string;
	at?: string;
	alias: AliasPolicy;
	limit: number;
	json: boolean;
}

export function parseArguments(argv: string[]): Options {
	const options: Options = { positional: [], alias: 'propagate', limit: DEFAULT_LIMIT, json: false };
	for (let i = 0; i < argv.length; i++) {
		const argument = argv[i];
		if (argument === '--in') options.within = argv[++i];
		else if (argument === '--at') options.at = argv[++i];
		else if (argument === '--alias') {
			const value = argv[++i];
			if (value !== 'propagate' && value !== 'keep') throw new Error(`--alias must be propagate or keep, not ${value}`);
			options.alias = value;
		} else if (argument === '--limit') options.limit = Number(argv[++i]);
		else if (argument === '--json') options.json = true;
		else options.positional.push(argument);
	}
	return options;
}

function printSection<T extends SourceSpot>(title: string, rows: T[], limit: number, describe: (row: T) => string) {
	console.log(`\n${title}: ${rows.length} in ${new Set(rows.map((row) => row.path)).size} files`);
	for (const row of rows.slice(0, limit)) console.log(`  ${row.path}:${row.line}:${row.column}  ${describe(row)}`);
	if (rows.length > limit) console.log(`  … ${rows.length - limit} more (--limit, or --json)`);
}

const RESIDUE_TITLES: Record<ResidueKind, string> = {
	svelte: 'Unresolved, .svelte files (the compiler cannot see them; [imports it] files first)',
	generated: 'Unresolved, generated surfaces (rebuild them, never edit)',
	text: 'Text residue (comments, strings, docs, data; the compiler cannot see these)',
};

function printResidue(rows: Residue[], limit: number) {
	for (const kind of ['svelte', 'generated', 'text'] as const) {
		const ofKind = rows.filter((row) => row.kind === kind);
		const byFile = new Map<string, Residue[]>();
		for (const row of ofKind) byFile.set(row.path, [...(byFile.get(row.path) ?? []), row]);
		const firsts = [...byFile.values()]
			.sort((a, b) => Number(b[0].importsName) - Number(a[0].importsName) || a[0].path.localeCompare(b[0].path))
			.map((hits) => ({ ...hits[0], more: hits.length - 1 }));
		console.log(`\n${RESIDUE_TITLES[kind]}: ${ofKind.length} in ${byFile.size} files`);
		for (const row of firsts.slice(0, limit)) {
			const marks = `${row.importsName ? '[imports it] ' : ''}${row.protected ? '[protected] ' : ''}`;
			const more = row.more ? ` (+${row.more} in file)` : '';
			console.log(`  ${row.path}:${row.line}:${row.column}${more}  ${marks}${row.excerpt}`);
		}
		if (firsts.length > limit) console.log(`  … ${firsts.length - limit} more files (--limit, or --json)`);
	}
}

function describeDeclaration(declaration: Declaration) {
	const container = declaration.container ? `, in ${declaration.container}` : '';
	return `[${declaration.kind}${declaration.exported ? ', exported' : ''}${container}]  ${declaration.excerpt}`;
}

function main(argv: string[]): number {
	const options = parseArguments(argv);
	const [command, name, newName] = options.positional;
	if (!command || !name || !['locate', 'refs', 'rename'].includes(command)) {
		console.log(USAGE);
		return command ? 1 : 0;
	}
	if (command === 'rename' && (!newName || !IDENTIFIER.test(newName))) {
		console.error(`rename needs a valid identifier as <newName>, got ${newName ?? 'nothing'}`);
		return 1;
	}
	const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
	const started = performance.now();
	const query = createSymbolQuery(repositoryScope(root));
	const elapsed = () => Math.round(performance.now() - started);

	if (command === 'locate') {
		const found = query.declarations(name).filter((d) => !options.within || d.path.includes(options.within));
		if (options.json) console.log(JSON.stringify({ declarations: found, ms: elapsed() }, null, 1));
		else {
			printSection(`Declarations named ${name}`, found, options.limit, describeDeclaration);
			console.log(`\n${elapsed()} ms`);
		}
		return found.length ? 0 : 3;
	}

	let declaration: Declaration;
	let namesakes: Declaration[] = [];
	if (options.at) {
		const [path, line, column] = options.at.split(':');
		declaration = query.declarationAt(path, Number(line), Number(column));
	} else {
		const resolution = query.resolve(name, options.within);
		if (resolution.status === 'missing') {
			console.error(`No declaration named ${name}${options.within ? ` under ${options.within}` : ''}.`);
			return 3;
		}
		if (resolution.status === 'ambiguous') {
			if (options.json) console.log(JSON.stringify(resolution, null, 1));
			else {
				printSection(
					`Ambiguous: ${name} is declared more than once`,
					resolution.candidates,
					options.limit,
					describeDeclaration,
				);
				console.log('\nNarrow with --in <path> or --at <path:line:col>.');
			}
			return 2;
		}
		declaration = resolution.declaration;
		namesakes = resolution.namesakes;
	}

	const header = () => {
		console.log(
			`Symbol ${name} at ${declaration.path}:${declaration.line}:${declaration.column}  ${describeDeclaration(declaration)}`,
		);
		if (namesakes.length)
			console.log(`Other declarations with this name: ${namesakes.length} (\`locate ${name}\` lists them).`);
	};

	if (command === 'refs') {
		const result = query.references(name, declaration);
		if (options.json) console.log(JSON.stringify({ declaration, namesakes, ...result, ms: elapsed() }, null, 1));
		else {
			header();
			printSection('Compiler references', result.references, options.limit, (row) => {
				return `${row.role === 'use' ? '' : `[${row.role}] `}${row.excerpt}`;
			});
			if (result.generatedReferences) {
				console.log(`  (${result.generatedReferences} more in generated SvelteKit type proxies, left out)`);
			}
			printResidue(result.residue, options.limit);
			console.log(`\n${elapsed()} ms. Only the compiler references are verified; the rest needs reading.`);
		}
		return 0;
	}

	const result = query.renamePreview(name, declaration, newName, options.alias);
	if (result.status === 'refused') {
		console.error(`The compiler refuses to rename ${name}: ${result.reason}`);
		return 1;
	}
	if (options.json)
		console.log(JSON.stringify({ declaration, alias: options.alias, ...result, ms: elapsed() }, null, 1));
	else {
		header();
		printSection(`Compiler rename edits (alias ${options.alias}), preview only`, result.edits, options.limit, (row) => {
			return `${row.protected ? '[protected] ' : ''}${row.excerpt}  →  ${row.replacement}`;
		});
		if (result.generatedEdits)
			console.log(`  (${result.generatedEdits} more in generated SvelteKit type proxies, left out)`);
		printResidue(result.residue, options.limit);
		console.log(`\n${elapsed()} ms. Nothing was written.`);
	}
	return 0;
}

if (import.meta.main) process.exit(main(process.argv.slice(2)));
