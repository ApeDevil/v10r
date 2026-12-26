import { BRAND_NAME } from '#lib/branding.ts';
import { escapeXmlAttr, escapeXmlText } from '#lib/utils/xml.ts';
import { isCardDescription, pageSummary } from './page-summary.ts';

const HEADER_DESCRIPTION = /<header class="page-header[^>]*>[\s\S]*?<p class="description[^>]*>([^<]*)<\/p>/;

const ENTITIES: Readonly<Record<string, string>> = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&amp;': '&' };

function headerDescription(html: string): string | undefined {
	const [, text] = HEADER_DESCRIPTION.exec(html) ?? [];
	return text?.replace(/&(?:lt|gt|quot|amp);/g, (entity) => ENTITIES[entity]).trim() || undefined;
}

/**
 * The document with the head a reader without scripts needs. A page that states no description takes
 * the one its header draws, or its summary. A page drawn only in the browser arrives as an empty
 * shell, so it also gets its title and, for a reader without scripts, a heading and that sentence.
 */
export function withPageHead(html: string, path: string): string {
	const headEnd = html.indexOf('</head>');
	if (headEnd === -1) return html;
	const head = html.slice(0, headEnd);
	const isShell = !head.includes('<title>');
	const describes = head.includes('<meta name="description"');
	if (describes && !isShell) return html;

	const drawn = headerDescription(html);
	const summary = pageSummary(path);
	const description = drawn && !(summary && isCardDescription(drawn)) ? drawn : (summary?.description ?? drawn);
	const added = [
		...(isShell ? [`<title>${escapeXmlText(summary ? `${summary.title} - ${BRAND_NAME}` : BRAND_NAME)}</title>`] : []),
		...(description && !describes ? [`<meta name="description" content="${escapeXmlAttr(description)}" />`] : []),
	].join('\n\t\t');
	const body = html.slice(headEnd);
	const words =
		isShell && summary
			? `<noscript><h1>${escapeXmlText(summary.title)}</h1><p>${escapeXmlText(summary.description)}</p></noscript>`
			: '';
	return `${head}${added}${words ? body.replace(/<body[^>]*>/, (tag) => `${tag}\n\t\t${words}`) : body}`;
}
