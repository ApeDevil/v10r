/**
 * retrieval-shared — the identities and policies every retrieval caller agrees on without
 * pulling the retrieval machinery in: which owner and collection hold the project docs,
 * where generated pattern pages live. The policy leaves (`embed-config`,
 * `graph-write-config`) stay reachable by file, like every `*-config` leaf.
 */
export * from './corpus-identity';
