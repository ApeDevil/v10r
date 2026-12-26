import { error } from '@sveltejs/kit';
import { buildLlmsArea, llmsAreas } from '#lib/server/docs/llms-txt.ts';
import { getManifest } from '#lib/server/docs/manifest.ts';
import type { EntryGenerator, RequestHandler } from './$types';

export const prerender = true;

export const entries: EntryGenerator = () => llmsAreas(getManifest()).map(({ id }) => ({ area: id }));

export const GET: RequestHandler = ({ params }) => {
	const area = llmsAreas(getManifest()).find(({ id }) => id === params.area);
	if (!area) error(404, 'Area not found');
	return new Response(buildLlmsArea(area), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
