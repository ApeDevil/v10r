/**
 * Remark plugin that transforms directive nodes into embed placeholders and pushes each
 * EmbedDescriptor to vfile.data.embeds.
 */

import type { Root } from 'mdast';
import { visit } from 'unist-util-visit';
import type { VFile } from 'vfile';
import type { EmbedDescriptor } from '#lib/server/blog/types.ts';
import { type SyntaxDefinition, syntaxes } from './index';

type DirectiveNode = {
	type: 'textDirective' | 'leafDirective' | 'containerDirective';
	name: string;
	attributes?: Record<string, string | undefined>;
	children?: Array<{ type: string; value?: string; children?: unknown[] }>;
	data?: { hName?: string; hProperties?: Record<string, unknown>; hChildren?: unknown[] };
};

const directiveTypeMap: Record<SyntaxDefinition['directive'], string> = {
	text: 'textDirective',
	leaf: 'leafDirective',
	container: 'containerDirective',
};

const syntaxLookup = new Map<string, SyntaxDefinition>();
for (const def of Object.values(syntaxes)) {
	const key = `${directiveTypeMap[def.directive]}:${def.name}`;
	syntaxLookup.set(key, def);
}

let embedCounter = 0;
function nextEmbedId(): string {
	return `embed-${++embedCounter}-${Date.now().toString(36)}`;
}

export function remarkDirectiveHandlers() {
	return (tree: Root, file: VFile) => {
		const embeds: EmbedDescriptor[] = (file.data.embeds as EmbedDescriptor[]) ?? [];
		file.data.embeds = embeds;

		visit(tree, (node) => {
			const directive = node as unknown as DirectiveNode;
			if (
				directive.type !== 'textDirective' &&
				directive.type !== 'leafDirective' &&
				directive.type !== 'containerDirective'
			) {
				return;
			}

			const key = `${directive.type}:${directive.name}`;
			const def = syntaxLookup.get(key);

			if (!def) {
				// Unknown directive — leave as-is (remark-rehype will pass it through)
				return;
			}

			const attrs: Record<string, string> = {};
			for (const [k, v] of Object.entries(directive.attributes ?? {})) {
				if (v !== undefined) attrs[k] = v;
			}

			const missing = def.requiredAttrs.filter((a) => !attrs[a]);
			if (missing.length > 0) {
				if (!directive.data) directive.data = {};
				const data = directive.data;
				data.hName = 'div';
				data.hProperties = {
					class: 'embed-warning',
					'data-embed-kind': def.embedKind,
				};
				data.hChildren = [
					{
						type: 'element',
						tagName: 'p',
						properties: {},
						children: [
							{
								type: 'text',
								value: `Missing required attributes: ${missing.join(', ')} for ::${def.name}`,
							},
						],
					},
				];
				return;
			}

			const embedId = nextEmbedId();

			const descriptor: EmbedDescriptor = {
				id: embedId,
				kind: def.embedKind,
				attrs,
			};

			embeds.push(descriptor);

			if (!directive.data) directive.data = {};
			const data = directive.data;
			data.hName = 'div';
			data.hProperties = {
				'data-embed-id': embedId,
				'data-embed-kind': def.embedKind,
				'data-embed-attrs': JSON.stringify(attrs),
			};

			// For container directives, children are kept (remark-rehype will process them)
			// For leaf/text directives, no children
			if (!def.hasContent) {
				data.hChildren = [];
			}
		});
	};
}
