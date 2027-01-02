import { isBuiltin } from 'node:module';
import ts from 'typescript';

export interface ScannedFile {
	path: string;
	source: string;
}

export interface CrossingSigns {
	opens: string[];
	accepts: string[];
	unjudgedPackages: string[];
}

const NETWORK_GLOBALS = new Set(['WebSocket', 'EventSource', 'XMLHttpRequest']);
const FETCH_HOLDERS = new Set(['globalThis', 'self', 'window', 'event', 'requestEvent']);

const NOTHING = /^$/;
const IP_PREDICATES = /^isIP(v4|v6)?$/;

/** Packages that can open a connection → the exported names that open none. Any other name opens one. */
const CONNECTING_IMPORTS: Readonly<Record<string, RegExp>> = {
	http: NOTHING,
	https: NOTHING,
	http2: NOTHING,
	net: IP_PREDICATES,
	tls: NOTHING,
	dgram: NOTHING,
	dns: NOTHING,
	'dns/promises': NOTHING,
	'@a2a-js/sdk/client': NOTHING,
	'@ai-sdk/google': NOTHING,
	'@ai-sdk/groq': NOTHING,
	'@ai-sdk/openai': NOTHING,
	'@aws-sdk/client-s3': /Command$|Exception$|^(NoSuchKey|NotFound)$/,
	'@better-auth/cimd': NOTHING,
	'@better-auth/cimd/node': NOTHING,
	'@better-auth/core/oauth2': /^(createAuthorizationURL|requestToResourceInput|verifyAccessTokenRequest)$/,
	'@modelcontextprotocol/client': /^(Client|SdkError|SdkErrorCode)$/,
	'@modelcontextprotocol/client/validators/ajv': /^AjvJsonSchemaValidator$/,
	'@neondatabase/serverless': /^neonConfig$/,
	'@upstash/redis': NOTHING,
	ai: /^(?!.*gateway)(?!\*$)/i,
	'@vercel/oidc': NOTHING,
	'better-auth': NOTHING,
	stripe: NOTHING,
	'web-push': NOTHING,
};

/** Packages judged to open no connection of their own in the server code that imports them. */
const PACKAGES_WITHOUT_A_CONNECTION: ReadonlySet<string> = new Set([
	'@a2a-js/sdk',
	'@a2ui/agent',
	'@a2ui/web_core',
	'@ag-ui/core',
	'@aws-sdk/s3-request-presigner',
	'@better-auth/oauth-provider',
	'@better-auth/passkey',
	'@modelcontextprotocol/ext-apps',
	'@modelcontextprotocol/server',
	'@shikijs/rehype',
	'@simplewebauthn/server',
	'@sveltejs/kit',
	'@upstash/ratelimit',
	'@valibot/to-json-schema',
	'@vercel/functions',
	'altcha-lib',
	'better-auth',
	'class-variance-authority',
	'clsx',
	'culori',
	'd3-force',
	'd3-hierarchy',
	'drizzle-orm',
	'exifreader',
	'fflate',
	'gray-matter',
	'hast-util-to-string',
	'manifold-3d',
	'qrcode',
	'rehype-sanitize',
	'rehype-slug',
	'rehype-stringify',
	'remark-directive',
	'remark-frontmatter',
	'remark-gfm',
	'remark-parse',
	'remark-rehype',
	'sharp',
	'shiki',
	'svelte',
	'sveltekit-superforms',
	'three',
	'unified',
	'unist-util-visit',
	'valibot',
	'web-vitals',
	'write-excel-file',
	'yaml',
	'zod',
]);

const CREDENTIAL_NAME =
	/^(proxy-)?authorization$|(^|[-_])(secret|token|signature|sig|password|hmac)([-_]|$)|(^|[-_])(api|access|auth|signing|client)[-_]?key$/i;

const SECRET_CHECKS = new Set([
	'secretsEqual',
	'timingSafeEqual',
	'verifyTicket',
	'constructEvent',
	'constructEventAsync',
	'verifyAccessTokenRequest',
]);

/** Where a presented credential is compared or opened; a caller holds the request, these files do not. */
const SECRET_CHECK_DEFINITIONS = new Set([
	'src/lib/server/security/secret-compare.ts',
	'src/lib/server/security/ticket.ts',
]);

function packageOf(specifier: string): string {
	return specifier
		.split('/')
		.slice(0, specifier.startsWith('@') ? 2 : 1)
		.join('/');
}

function importedNames(node: ts.ImportDeclaration | ts.ExportDeclaration): string[] {
	if (ts.isExportDeclaration(node)) {
		if (node.isTypeOnly) return [];
		const clause = node.exportClause;
		if (!clause || !ts.isNamedExports(clause)) return ['*'];
		return clause.elements.filter((element) => !element.isTypeOnly).map((e) => (e.propertyName ?? e.name).text);
	}
	const clause = node.importClause;
	if (!clause) return ['*'];
	if (clause.isTypeOnly) return [];
	const names = clause.name ? ['default'] : [];
	const bindings = clause.namedBindings;
	if (bindings && ts.isNamespaceImport(bindings)) names.push('*');
	if (bindings && ts.isNamedImports(bindings)) {
		names.push(...bindings.elements.filter((e) => !e.isTypeOnly).map((e) => (e.propertyName ?? e.name).text));
	}
	return names;
}

function bindsName(binding: ts.BindingName | undefined, name: string): boolean {
	if (!binding) return false;
	if (ts.isIdentifier(binding)) return binding.text === name;
	return binding.elements.some((element) => ts.isBindingElement(element) && bindsName(element.name, name));
}

function declaresName(statement: ts.Statement, name: string): boolean {
	if (ts.isVariableStatement(statement)) {
		return statement.declarationList.declarations.some((declaration) => bindsName(declaration.name, name));
	}
	return ts.isFunctionDeclaration(statement) && statement.name?.text === name;
}

function isRequestHandler(node: ts.SignatureDeclaration): boolean {
	const named = ts.isFunctionDeclaration(node) ? node.name?.text : undefined;
	const holder = node.parent;
	const assigned =
		(ts.isVariableDeclaration(holder) || ts.isPropertyAssignment(holder)) && ts.isIdentifier(holder.name)
			? holder.name.text
			: undefined;
	return /^(load|handle|GET|POST|PUT|PATCH|DELETE)$/.test(named ?? assigned ?? '');
}

/** Whether `name` at `node` was handed in by a caller, whose own `fetch` is then the one to judge. */
function isHandedIn(node: ts.Node, name: string): boolean {
	for (let scope = node.parent; scope; scope = scope.parent) {
		if (ts.isFunctionLike(scope) && scope.parameters.some((parameter) => bindsName(parameter.name, name))) {
			return !isRequestHandler(scope);
		}
		if ((ts.isBlock(scope) || ts.isSourceFile(scope)) && scope.statements.some((s) => declaresName(s, name))) {
			return true;
		}
	}
	return false;
}

function isGlobalFetch(node: ts.Identifier): boolean {
	if (node.text !== 'fetch') return false;
	const parent = node.parent;
	if (ts.isTypeQueryNode(parent) || ts.isTypeNode(parent)) return false;
	if (ts.isPropertyAccessExpression(parent) && parent.name === node) {
		return ts.isIdentifier(parent.expression) && FETCH_HOLDERS.has(parent.expression.text);
	}
	const namesAMember =
		(ts.isPropertyAssignment(parent) ||
			ts.isPropertySignature(parent) ||
			ts.isMethodDeclaration(parent) ||
			ts.isMethodSignature(parent) ||
			ts.isPropertyDeclaration(parent) ||
			ts.isParameter(parent) ||
			ts.isVariableDeclaration(parent) ||
			ts.isFunctionDeclaration(parent)) &&
		parent.name === node;
	if (namesAMember || ts.isBindingElement(parent)) return ts.isBindingElement(parent) && parent.initializer === node;
	return !isHandedIn(node, 'fetch');
}

function calledName(node: ts.CallExpression): string | null {
	if (ts.isIdentifier(node.expression)) return node.expression.text;
	return ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : null;
}

function readsCredential(node: ts.CallExpression): string | null {
	if (!ts.isPropertyAccessExpression(node.expression) || node.expression.name.text !== 'get') return null;
	const [name] = node.arguments;
	if (!name || !ts.isStringLiteralLike(name) || !CREDENTIAL_NAME.test(name.text)) return null;
	return /(headers|searchParams)$/i.test(node.expression.expression.getText()) ? name.text : null;
}

/** What one server file does that only a declared crossing may do. `guards` are the declared guard functions. */
export function crossingSigns(file: ScannedFile, guards: ReadonlySet<string> = new Set()): CrossingSigns {
	const source = ts.createSourceFile(file.path, file.source, ts.ScriptTarget.Latest, true);
	const signs: CrossingSigns = { opens: [], accepts: [], unjudgedPackages: [] };

	const judgeImport = (specifier: string, names: readonly string[]) => {
		if (names.length === 0 || /^(\.|#|\$|virtual:)/.test(specifier)) return;
		const bare = specifier.replace(/^node:/, '');
		const quiet = CONNECTING_IMPORTS[bare];
		if (quiet) {
			signs.opens.push(...names.filter((name) => !quiet.test(name)).map((name) => `${specifier} (${name})`));
		} else if (!isBuiltin(specifier) && !PACKAGES_WITHOUT_A_CONNECTION.has(packageOf(specifier))) {
			signs.unjudgedPackages.push(specifier);
		}
	};

	const visit = (node: ts.Node): void => {
		if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
			if (ts.isStringLiteral(node.moduleSpecifier)) judgeImport(node.moduleSpecifier.text, importedNames(node));
			return;
		}
		if (ts.isIdentifier(node) && isGlobalFetch(node)) signs.opens.push('fetch');
		if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && NETWORK_GLOBALS.has(node.expression.text)) {
			signs.opens.push(`new ${node.expression.text}`);
		}
		if (ts.isCallExpression(node)) {
			const [argument] = node.arguments;
			if (node.expression.kind === ts.SyntaxKind.ImportKeyword && argument && ts.isStringLiteralLike(argument)) {
				judgeImport(argument.text, ['*']);
			}
			const name = calledName(node);
			if (name === 'sendBeacon') signs.opens.push('sendBeacon');
			if (name && (SECRET_CHECKS.has(name) || guards.has(name)) && !SECRET_CHECK_DEFINITIONS.has(file.path)) {
				signs.accepts.push(name);
			}
			const credential = readsCredential(node);
			if (credential) signs.accepts.push(`reads ${credential}`);
		}
		ts.forEachChild(node, visit);
	};
	visit(source);
	return signs;
}

export interface PolicyHosts {
	hosts: string[];
	/** Names whose values the policy spreads in, with the module each comes from. */
	imported: { name: string; from: string }[];
}

/** The outside hosts one directive of the content security policy names in the build configuration. */
export function policyHosts(configuration: string, directive: string): PolicyHosts {
	const source = ts.createSourceFile('vite.config.ts', configuration, ts.ScriptTarget.Latest, true);
	const origins = new Map<string, string>();
	for (const statement of source.statements) {
		if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
		for (const name of importedNames(statement)) origins.set(name, statement.moduleSpecifier.text);
	}
	const found: PolicyHosts = { hosts: [], imported: [] };
	const read = (node: ts.Node): void => {
		if (ts.isStringLiteralLike(node)) {
			const host = /^(?:https?|wss?):\/\/([^/:]+)/.exec(node.text)?.[1];
			if (host) found.hosts.push(host);
			else if (!/^(self|none|data:|blob:|unsafe-inline|wasm-unsafe-eval|sha256-.*)$/.test(node.text)) {
				throw new Error(`The gate cannot read the ${directive} entry "${node.text}".`);
			}
		}
		const from = ts.isIdentifier(node) ? origins.get(node.text) : undefined;
		if (from && ts.isIdentifier(node)) found.imported.push({ name: node.text, from });
		ts.forEachChild(node, read);
	};
	let seen = false;
	const visit = (node: ts.Node): void => {
		if (ts.isPropertyAssignment(node) && ts.isStringLiteral(node.name) && node.name.text === directive) {
			seen = true;
			read(node.initializer);
			return;
		}
		ts.forEachChild(node, visit);
	};
	visit(source);
	if (!seen) throw new Error(`The build configuration has no ${directive} directive.`);
	return found;
}
