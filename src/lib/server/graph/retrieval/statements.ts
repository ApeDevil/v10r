/**
 * The Cypher that removes one document from its owner's retrieval graph, as plain strings with
 * no runtime imports: the app (`deleteDocumentGraph`) and the reconciliation script
 * (`scripts/db/neo4j-reconcile.ts`, which runs outside Vite) execute the same statements, so
 * the procedure rehearsed is the procedure the app performs. Parameters: `$documentId`,
 * `$ownerId`. Run in order; each is idempotent.
 */
export const DOCUMENT_REMOVAL_STATEMENTS: readonly string[] = [
	// 1. The document's chunks and their MENTIONS.
	`MATCH (c:Chunk {documentId: $documentId, ownerId: $ownerId}) DETACH DELETE c`,
	// 2. Its contribution to each RELATED_TO edge; the weight is re-derived from the surviving
	//    contributions, and an edge no surviving document supports goes.
	`MATCH (:Entity {ownerId: $ownerId})-[r:RELATED_TO]->(:Entity {ownerId: $ownerId})
	 WHERE $documentId IN r.sourceDocumentIds
	 WITH r, r.sourceDocumentIds AS ids, coalesce(r.sourceWeights, []) AS ws
	 WITH r, ids, ws, [i IN range(0, size(ids) - 1) WHERE ids[i] <> $documentId] AS keep
	 SET r.sourceDocumentIds = [i IN keep | ids[i]],
	     r.sourceWeights = [i IN keep | ws[i]],
	     r.weight = CASE WHEN size(keep) = 0 THEN null
	                ELSE reduce(m = ws[keep[0]], i IN keep | CASE WHEN ws[i] > m THEN ws[i] ELSE m END) END
	 WITH r WHERE size(r.sourceDocumentIds) = 0
	 DELETE r`,
	// 3. Its contribution to each entity; the shown type and description are rebuilt from the
	//    latest surviving contribution, and an entity no surviving document supports goes.
	`MATCH (n:Entity {ownerId: $ownerId})
	 WHERE $documentId IN n.sourceDocumentIds
	 WITH n, n.sourceDocumentIds AS ids, coalesce(n.sourceTypes, []) AS ts, coalesce(n.sourceDescriptions, []) AS ds
	 WITH n, ids, ts, ds, [i IN range(0, size(ids) - 1) WHERE ids[i] <> $documentId] AS keep
	 SET n.sourceDocumentIds = [i IN keep | ids[i]],
	     n.sourceTypes = [i IN keep | ts[i]],
	     n.sourceDescriptions = [i IN keep | ds[i]],
	     n.type = CASE WHEN size(keep) = 0 THEN null ELSE ts[keep[size(keep) - 1]] END,
	     n.description = CASE WHEN size(keep) = 0 THEN null ELSE ds[keep[size(keep) - 1]] END
	 WITH n WHERE size(n.sourceDocumentIds) = 0
	 DETACH DELETE n`,
	// 4. Entities from before provenance was recorded that no chunk mentions any more.
	`MATCH (e:Entity {ownerId: $ownerId})
	 WHERE e.sourceDocumentIds IS NULL AND NOT (e)<-[:MENTIONS]-()
	 DETACH DELETE e`,
];
