import { posix } from 'node:path';
import ts from 'typescript';

export type ModuleTexts = ReadonlyMap<string, string>;

export interface LinkedName {
	source: string;
	local: string;
	typeOnly: boolean;
}

export interface ModuleLink {
	form: 'import' | 're-export' | 'dynamic' | 'named-by-string';
	specifier: string;
	target: string | null;
	names: LinkedName[];
	star: boolean;
	namespace: boolean;
	typeOnly: boolean;
	start: number;
	end: number;
}

export interface ModuleShape {
	path: string;
	links: ModuleLink[];
	ownExports: LinkedName[];
	ownStatements: number;
}

export type ImportGraph = ReadonlyMap<string, ModuleShape>;

const ALIASES: readonly (readonly [string, string])[] = [
	['#lib/', 'src/lib/'],
	['#patterns/', 'pattern-library/'],
];

const SCRIPT_BLOCK = /(<script\b[^>]*>)([\s\S]*?)<\/script>/g;

const LOCAL_SPECIFIER = /^(\.{1,2}\/|#lib\/|#patterns\/|src\/|pattern-library\/)/;

export function resolveModule(from: string, specifier: string, texts: ModuleTexts): string | null {
	if (texts.has(specifier)) return specifier;
	const alias = ALIASES.find(([prefix]) => specifier.startsWith(prefix));
	if (!alias && !specifier.startsWith('.')) return null;
	const base = alias
		? alias[1] + specifier.slice(alias[0].length)
		: posix.normalize(posix.join(posix.dirname(from), specifier));
	const candidates = [base, `${base}.ts`, base.replace(/\.js$/, '.ts'), `${base}/index.ts`];
	return candidates.find((candidate) => texts.has(candidate)) ?? null;
}

function scriptOnly(path: string, text: string): string {
	if (!path.endsWith('.svelte')) return text;
	let kept = '';
	let position = 0;
	for (const block of text.matchAll(SCRIPT_BLOCK)) {
		const start = block.index + block[1].length;
		kept += text.slice(position, start).replace(/[^\n]/g, ' ') + block[2];
		position = start + block[2].length;
	}
	return kept + text.slice(position).replace(/[^\n]/g, ' ');
}

const isExported = (statement: ts.Statement) =>
	ts.canHaveModifiers(statement) &&
	(ts.getModifiers(statement) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);

const isDefault = (statement: ts.Statement) =>
	ts.canHaveModifiers(statement) &&
	(ts.getModifiers(statement) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword);

function boundNames(name: ts.BindingName): string[] {
	if (ts.isIdentifier(name)) return [name.text];
	return name.elements.flatMap((element) => (ts.isBindingElement(element) ? boundNames(element.name) : []));
}

function declaredExports(statement: ts.Statement): LinkedName[] {
	const named = (name: string, typeOnly: boolean) => ({ source: name, local: name, typeOnly });
	if (ts.isExportAssignment(statement)) return [named('default', false)];
	if (!isExported(statement)) return [];
	if (isDefault(statement)) return [named('default', false)];
	if (ts.isVariableStatement(statement))
		return statement.declarationList.declarations.flatMap((declaration) =>
			boundNames(declaration.name).map((name) => named(name, false)),
		);
	if (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement))
		return [named(statement.name.text, true)];
	if (
		(ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement) || ts.isEnumDeclaration(statement)) &&
		statement.name
	)
		return [named(statement.name.text, false)];
	return [];
}

function specifierNames(
	elements: readonly (ts.ImportSpecifier | ts.ExportSpecifier)[],
	clauseTypeOnly: boolean,
): LinkedName[] {
	return elements.map((element) => ({
		source: (element.propertyName ?? element.name).text,
		local: element.name.text,
		typeOnly: clauseTypeOnly || element.isTypeOnly,
	}));
}

export function readModule(path: string, text: string, texts: ModuleTexts): ModuleShape {
	const file = ts.createSourceFile(`${path}.ts`, scriptOnly(path, text), ts.ScriptTarget.Latest, true);
	const links: ModuleLink[] = [];
	const ownExports: LinkedName[] = [];
	const linkSpecifiers = new Set<ts.Node>();
	let ownStatements = 0;

	for (const statement of file.statements) {
		const from = (ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) && statement.moduleSpecifier;
		if (from && ts.isStringLiteral(from)) {
			linkSpecifiers.add(from);
			const link: ModuleLink = {
				form: ts.isImportDeclaration(statement) ? 'import' : 're-export',
				specifier: from.text,
				target: resolveModule(path, from.text, texts),
				names: [],
				star: false,
				namespace: false,
				typeOnly: false,
				start: statement.getStart(file),
				end: statement.getEnd(),
			};
			if (ts.isImportDeclaration(statement)) {
				const clause = statement.importClause;
				link.typeOnly = clause?.isTypeOnly ?? false;
				if (clause?.name) link.names.push({ source: 'default', local: clause.name.text, typeOnly: link.typeOnly });
				const bindings = clause?.namedBindings;
				if (bindings && ts.isNamespaceImport(bindings)) link.namespace = true;
				else if (bindings) link.names.push(...specifierNames(bindings.elements, link.typeOnly));
			} else {
				link.typeOnly = statement.isTypeOnly;
				const clause = statement.exportClause;
				if (!clause) link.star = true;
				else if (ts.isNamespaceExport(clause)) link.namespace = true;
				else link.names.push(...specifierNames(clause.elements, link.typeOnly));
			}
			links.push(link);
			continue;
		}
		ownStatements++;
		if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause))
			ownExports.push(
				...specifierNames(statement.exportClause.elements, statement.isTypeOnly).map((name) => ({
					...name,
					source: name.local,
				})),
			);
		else ownExports.push(...declaredExports(statement));
	}
	if (path.endsWith('.svelte')) ownExports.push({ source: 'default', local: 'default', typeOnly: false });

	const nameByString = (specifier: string, form: ModuleLink['form'], start: number, end: number) =>
		links.push({
			form,
			specifier,
			target: resolveModule(path, specifier, texts),
			names: [],
			star: false,
			namespace: true,
			typeOnly: false,
			start,
			end,
		});
	const visit = (node: ts.Node) => {
		if (ts.isStringLiteralLike(node) && LOCAL_SPECIFIER.test(node.text) && !linkSpecifiers.has(node)) {
			const call = node.parent;
			const dynamic = ts.isCallExpression(call) && call.expression.kind === ts.SyntaxKind.ImportKeyword;
			nameByString(node.text, dynamic ? 'dynamic' : 'named-by-string', node.getStart(file), node.getEnd());
		}
		ts.forEachChild(node, visit);
	};
	visit(file);
	if (path.endsWith('.svelte')) {
		const markup = text.replace(SCRIPT_BLOCK, (block) => ' '.repeat(block.length));
		for (const match of markup.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g))
			nameByString(match[1], 'dynamic', match.index, match.index + match[0].length);
	}
	return { path, links, ownExports, ownStatements };
}

export interface ModuleTree {
	texts: ModuleTexts;
	graph: ImportGraph;
}

export function readImportGraph(texts: ModuleTexts): ImportGraph {
	return new Map([...texts].map(([path, text]) => [path, readModule(path, text, texts)]));
}

export const readTree = (texts: ModuleTexts): ModuleTree => ({ texts, graph: readImportGraph(texts) });

export interface ImportSite {
	importer: string;
	link: ModuleLink;
}

export function importSites(graph: ImportGraph): Map<string, ImportSite[]> {
	const sites = new Map<string, ImportSite[]>();
	for (const [importer, shape] of graph)
		for (const link of shape.links) {
			if (!link.target) continue;
			const known = sites.get(link.target);
			if (known) known.push({ importer, link });
			else sites.set(link.target, [{ importer, link }]);
		}
	return sites;
}

export interface ExportOrigin {
	path: string;
	name: string;
	typeOnly: boolean;
}

export function exportOrigins(
	graph: ImportGraph,
	path: string,
	seen: readonly string[] = [],
): Map<string, ExportOrigin> {
	const shape = graph.get(path);
	const origins = new Map<string, ExportOrigin>();
	if (!shape || seen.includes(path)) return origins;
	const trail = [...seen, path];
	for (const link of shape.links) {
		if (link.form !== 're-export') continue;
		const upstream = link.target ? exportOrigins(graph, link.target, trail) : null;
		if (link.star)
			for (const [name, origin] of upstream ?? []) {
				if (name !== 'default' && !origins.has(name))
					origins.set(name, { ...origin, typeOnly: origin.typeOnly || link.typeOnly });
			}
	}
	for (const link of shape.links) {
		if (link.form !== 're-export') continue;
		const upstream = link.target ? exportOrigins(graph, link.target, trail) : null;
		for (const name of link.names) {
			const origin = upstream?.get(name.source) ?? {
				path: link.target ?? link.specifier,
				name: name.source,
				typeOnly: false,
			};
			origins.set(name.local, { ...origin, typeOnly: origin.typeOnly || name.typeOnly });
		}
	}
	for (const own of shape.ownExports) origins.set(own.local, { path, name: own.local, typeOnly: own.typeOnly });
	return origins;
}
