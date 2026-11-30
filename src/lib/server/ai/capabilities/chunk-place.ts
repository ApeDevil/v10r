/**
 * A retrieved chunk's place, in the trace's vocabulary: where it sits in its document
 * (parent, level, position), which retriever produced it, the body hash the reader
 * checks for drift, and the public resource it indexes (key and page path). One projection, shared by every
 * lane that records `RankedChunk`s as grounding items — the docs prefetch and the desk
 * search — so a chunk reads the same whichever corpus it came from.
 *
 * Only the fields the retriever filled are written: a tier the kernel has not taught
 * yet (parent-child, graph) leaves them absent, which the inspector reads as "not recorded".
 */
import { resourcePath } from '#lib/search/resource-key.ts';
import type { RankedChunk } from '#lib/server/retrieval/index.ts';
import type { GroundingItem } from '#lib/types/turn-trace.ts';

export type ChunkPlace = Pick<
	GroundingItem,
	'parentId' | 'level' | 'position' | 'contentHash' | 'retriever' | 'path' | 'resourceKey'
>;

export function chunkPlace(chunk: RankedChunk): ChunkPlace {
	const place: ChunkPlace = { retriever: `tier-${chunk.tier}` };
	if (chunk.parentId) place.parentId = chunk.parentId;
	if (chunk.level) place.level = chunk.level;
	if (chunk.position !== undefined) place.position = chunk.position;
	if (chunk.contentHash) place.contentHash = chunk.contentHash;
	// The cited resource and the page it names come from the resource key, never from the
	// shape of the source location (a desk file's `desk_file_<id>` is no page).
	if (chunk.resourceKey) {
		place.resourceKey = chunk.resourceKey;
		const path = resourcePath(chunk.resourceKey);
		if (path) place.path = path;
	}
	return place;
}
