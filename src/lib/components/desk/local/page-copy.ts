import { renderDocument } from '#lib/utils/markdown.ts';
import type { AssetId } from '#lib/workspace/identity.ts';
import { startDownload } from '#lib/workspace/start-download.ts';
import { shownText } from './typed-text.ts';

export interface DrawnText {
	title: string;
	content: string;
	language: string;
	pictureAt: (target: string) => AssetId | null;
	readPicture: (picture: AssetId) => Promise<Blob | null>;
}

const MOST_PICTURE_BYTES = 50_000_000;
const PRINT_LIFETIME_MS = 600_000;
const DRAWN_PICTURE = / data-asset="([^"]*)"/g;

const LOOK = `
:root { color-scheme: light dark; }
body { max-width: 44rem; margin: 2rem auto; padding: 0 1rem; font: 1rem/1.6 system-ui, sans-serif; overflow-wrap: break-word; }
h1, h2, h3, h4 { line-height: 1.25; break-after: avoid; }
img { max-width: 100%; height: auto; }
table { border-collapse: collapse; }
th, td { padding: 0.3rem 0.6rem; border: 1px solid; text-align: start; vertical-align: top; }
pre { overflow-x: auto; white-space: pre-wrap; }
blockquote { margin-inline: 0; padding-inline-start: 1rem; border-inline-start: 3px solid; }
@media print { :root { color-scheme: light; } body { max-width: none; margin: 0; padding: 0; } tr, img { break-inside: avoid; } }
`;

const escaped = (text: string) => text.replace(/[&<>"]/g, (sign) => `&#${sign.charCodeAt(0)};`);

const addressOf = (picture: Blob) =>
	new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result));
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(picture);
	});

/** One file that needs nothing else: its pictures are inside, and it can ask no server for anything. */
export async function pageOf({ title, content, language, pictureAt, readPicture }: DrawnText): Promise<string> {
	const drawn = renderDocument(shownText(content), () => null, pictureAt);
	const addresses = new Map<string, string>();
	let bytes = 0;
	for (const [, id] of drawn.matchAll(DRAWN_PICTURE)) {
		if (addresses.has(id)) continue;
		const picture = await readPicture(id as AssetId);
		bytes += picture?.size ?? 0;
		addresses.set(id, picture && bytes <= MOST_PICTURE_BYTES ? ` src="${await addressOf(picture)}"` : '');
	}
	const body = drawn.replace(DRAWN_PICTURE, (_, id: string) => addresses.get(id) ?? '');
	return `<!doctype html>
<html lang="${escaped(language)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<title>${escaped(title)}</title>
<style>${LOOK}</style>
</head>
<body>
${body}
</body>
</html>
`;
}

export async function downloadPage(text: DrawnText): Promise<void> {
	startDownload(new Blob([await pageOf(text)], { type: 'text/html' }), `${text.title}.html`);
}

/** Opens the browser's print window, which can also make a PDF. */
export async function printPage(text: DrawnText): Promise<void> {
	const frame = document.createElement('iframe');
	frame.title = text.title;
	frame.ariaHidden = 'true';
	frame.style.cssText = 'position:fixed;inset:auto 0 0 auto;width:0;height:0;border:0';
	frame.srcdoc = await pageOf(text);
	frame.onload = () => {
		const page = frame.contentWindow;
		if (!page) return frame.remove();
		page.addEventListener('afterprint', () => setTimeout(() => frame.remove()));
		page.focus();
		page.print();
	};
	document.body.append(frame);
	setTimeout(() => frame.remove(), PRINT_LIFETIME_MS);
}
