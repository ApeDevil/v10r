/**
 * ACTOR ATTRIBUTION — what a historical actor reference (who granted, who resolved, who wrote)
 * says about the actor, stored beside the nullable reference.
 *
 * - `known`   the reference names the actor; the column is NOT NULL.
 * - `system`  no person acted (a scheduled expiry); the column is NULL.
 * - `erased`  the actor's account was erased (GDPR Art 17); the column is NULL. Erasure sets it
 *             explicitly: the reference FKs are RESTRICT, so a path that forgets fails instead
 *             of silently forgetting who acted.
 * - `unknown` the act predates attribution and no actor was recorded (a legacy NULL). Never
 *             inferred into one of the others.
 *
 * No synthetic user and no reassignment: an erased actor is never replaced by another person
 * (Stage 8B ruling: authorship and grant provenance are never handed to an admin).
 * Persistence ontology: docs/blueprint/architecture/pattern-ontology-engineering/stage-8b.md.
 */
import { authSchema } from './_better-auth';

export const actorAttributionEnum = authSchema.enum('actor_attribution', ['known', 'system', 'erased', 'unknown']);
export type ActorAttribution = (typeof actorAttributionEnum.enumValues)[number];
