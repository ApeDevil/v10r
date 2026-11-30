/**
 * Unsafe-logging gate (POE row 26, Stage 8A). A server log line may say what `describeFailure`,
 * `describeAiFailure`, `errorDiagnostic` or `stackFrames` say about a failure — never the failure
 * itself. Syntax-aware (TypeScript AST, not a regex over text): inside every `console.*` call in
 * server code it flags
 *
 *  - a caught value logged bare (`console.error('x', err)`): Node prints its message, cause chain
 *    and every own property — an SDK error's request body and headers included;
 *  - `.message`, `.stack`, `.cause` read off anything;
 *  - `String(x)` / `JSON.stringify(x)` / a template `${x}` of a caught value;
 *
 * unless the expression sits inside one of the safe builders. A caught value is a `catch (x)`
 * binding or the parameter of a `.catch(...)` / promise-rejection callback.
 *
 * Scope: server code only (`src/lib/server/**`, `src/routes/**` server modules, `src/hooks*.ts`).
 * Browser consoles are not server logs. Tests are excluded. A real exception goes in ALLOWED with
 * its reason; the allowance must shrink, never silently grow (a stale entry fails too).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const SAFE_BUILDERS = new Set([
	'describeFailure',
	'describeAiFailure',
	'errorDiagnostic',
	'aiDiagnostic',
	'stackFrames',
]);
const UNSAFE_PROPERTIES = new Set(['message', 'stack', 'cause']);
const CONSOLE_METHODS = new Set(['log', 'info', 'warn', 'error', 'debug', 'trace']);

/** `file: excerpt` → why it is safe. Keep each one justified. */
const ALLOWED: Record<string, string> = {};

function serverFiles(dir: string, out: string[] = []): string[] {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			if (entry.name === 'node_modules' || entry.name === 'paraglide') continue;
			serverFiles(path, out);
		} else if (/\.ts$/.test(entry.name) && !/\.(?:test|spec)\.ts$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
			const rel = relative(ROOT, path);
			const server =
				rel.startsWith('src/lib/server/') ||
				/^src\/hooks[^/]*\.ts$/.test(rel) ||
				(rel.startsWith('src/routes/') && /(?:\+server|\+page\.server|\+layout\.server|\.server)\.ts$/.test(rel));
			if (server) out.push(path);
		}
	}
	return out;
}

/** Names bound to a caught value anywhere in the file. */
function caughtNames(source: ts.SourceFile): Set<string> {
	const names = new Set<string>();
	const visit = (node: ts.Node) => {
		if (ts.isCatchClause(node) && node.variableDeclaration && ts.isIdentifier(node.variableDeclaration.name)) {
			names.add(node.variableDeclaration.name.text);
		}
		if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
			const method = node.expression.name.text;
			const handler = method === 'catch' ? node.arguments[0] : method === 'then' ? node.arguments[1] : undefined;
			if (handler && (ts.isArrowFunction(handler) || ts.isFunctionExpression(handler))) {
				const param = handler.parameters[0];
				if (param && ts.isIdentifier(param.name)) names.add(param.name.text);
			}
		}
		ts.forEachChild(node, visit);
	};
	visit(source);
	return names;
}

function calleeName(node: ts.CallExpression): string | undefined {
	const e = node.expression;
	if (ts.isIdentifier(e)) return e.text;
	if (ts.isPropertyAccessExpression(e)) return e.name.text;
	return undefined;
}

function isConsoleCall(node: ts.Node): node is ts.CallExpression {
	return (
		ts.isCallExpression(node) &&
		ts.isPropertyAccessExpression(node.expression) &&
		ts.isIdentifier(node.expression.expression) &&
		node.expression.expression.text === 'console' &&
		CONSOLE_METHODS.has(node.expression.name.text)
	);
}

/** Unsafe sub-expressions of one console argument (not descending into safe builders). */
function unsafeIn(arg: ts.Node, caught: Set<string>): ts.Node[] {
	const found: ts.Node[] = [];
	const visit = (node: ts.Node) => {
		if (ts.isCallExpression(node) && SAFE_BUILDERS.has(calleeName(node) ?? '')) return;
		if (ts.isPropertyAccessExpression(node) && UNSAFE_PROPERTIES.has(node.name.text)) {
			found.push(node);
			return;
		}
		if (ts.isIdentifier(node) && caught.has(node.text)) {
			const parent = node.parent;
			// `err.code`-style reads of a caught value are as foreign as the value itself, except
			// `err instanceof X` and `typeof err`, which only decide.
			const decides =
				(ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword) ||
				ts.isTypeOfExpression(parent);
			if (!decides) found.push(node);
			return;
		}
		ts.forEachChild(node, visit);
	};
	visit(arg);
	return found;
}

function violations(): string[] {
	const out: string[] = [];
	for (const file of serverFiles(join(ROOT, 'src'))) {
		const text = readFileSync(file, 'utf8');
		if (!text.includes('console.')) continue;
		const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
		const caught = caughtNames(source);
		const visit = (node: ts.Node) => {
			if (isConsoleCall(node)) {
				for (const arg of node.arguments) {
					for (const bad of unsafeIn(arg, caught)) {
						const { line } = source.getLineAndCharacterOfPosition(bad.getStart());
						out.push(`${relative(ROOT, file)}:${line + 1}: ${bad.getText().slice(0, 60)}`);
					}
				}
			}
			ts.forEachChild(node, visit);
		};
		visit(source);
	}
	return out;
}

function key(v: string): string {
	// `file:line: excerpt` → `file: excerpt`, so an allowance survives unrelated edits above it.
	return v.replace(/:\d+: /, ': ');
}

describe('unsafe-logging gate', () => {
	const found = violations();

	it('no server log line prints a raw error, its message, stack or cause', () => {
		const unexplained = found.filter((v) => !(key(v) in ALLOWED));
		expect(unexplained, 'log `describeFailure(err, { … })` instead (#lib/server/errors)').toEqual([]);
	});

	it('the allowance is not stale', () => {
		const present = new Set(found.map(key));
		expect(Object.keys(ALLOWED).filter((k) => !present.has(k))).toEqual([]);
	});

	it('negative control: the scanner flags each unsafe form and passes each safe one', () => {
		const source = ts.createSourceFile(
			'x.ts',
			`try {} catch (err) {
				console.error('a', err);
				console.warn(\`b \${err}\`);
				console.error('c', String(err));
				console.log('d', thing.message);
				console.error('e', JSON.stringify(err));
				console.error('f', err.code);
				console.error('ok', describeFailure(err, { id }));
				console.error('ok', err instanceof Error);
			}
			p.catch((reason) => console.error('g', reason));`,
			ts.ScriptTarget.Latest,
			true,
		);
		const caught = caughtNames(source);
		const flagged: string[] = [];
		const visit = (node: ts.Node) => {
			if (isConsoleCall(node))
				for (const arg of node.arguments) flagged.push(...unsafeIn(arg, caught).map((n) => n.getText()));
			ts.forEachChild(node, visit);
		};
		visit(source);
		expect(flagged).toEqual(['err', 'err', 'err', 'thing.message', 'err', 'err', 'reason']);
	});
});
