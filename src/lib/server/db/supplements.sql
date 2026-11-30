-- Schema supplements: what the Drizzle schema cannot declare, applied after it on every database.
--
-- drizzle-kit neither creates nor introspects functions and triggers, so a `db:push` leaves these
-- alone. They are applied by `db:supplements` (part of `db:setup`), by the PGlite test setup, by
-- the rehearsal harness when it builds the target schema, and in production by the Stage 8B
-- migration that introduces them (scripts/db/changes/poe-stage-8/). Idempotent: run it any time.
--
-- APPEND-ONLY POLICY (Stage 8B, P-23). A provenance record is written once. A BEFORE UPDATE
-- trigger refuses any change to a row except to the columns listed as the trigger's arguments:
-- derived caches (`col`), and the erasure of a historical actor (`col:erase`: only to NULL, so
-- an actor is never reassigned; `actor-attribution.ts`). Deletion stays
-- allowed: retention ages these tables out, and that is the only way their rows leave.
--
--   admin.audit_log          nothing may change
--   jobs.job_execution       nothing may change
--   ai.agent_proposal_step   nothing may change (receipts)
--   ai.agent_proposal_revert_step  nothing may change (receipts)
--   blog.revision            author_id (erasure only), author_attribution (its transition is
--                            enforced by revision_actor_attribution below), search_vector (derived)
--
-- Not covered, on purpose: `showcase.audit_log` is a type specimen, not an audit trail (P-24);
-- `ai.turn` is redacted in place by retention (bodies → NULL), so it is not append-only.
--
-- ACTOR ATTRIBUTION TRANSITIONS (Stage 8C). `auth.actor_attribution` says who is answerable for a
-- historical act (`actor-attribution.ts`); the CHECKs make each (reference, attribution) pair a legal
-- SHAPE, and `admin.enforce_actor_attribution()` makes each CHANGE a legal TRANSITION. Each trigger
-- argument names one pair as `ref:attribution`:
--
--   INSERT   the act is recorded now: `known` (with its actor) or not yet happened (NULL). A new row
--            can never claim `erased`, `system` or `unknown`: those are facts about history.
--   UPDATE   NULL → `known` (with an actor) or `system`   the act happens (revocation, resolution, expiry)
--            `known` → `erased` with the reference cleared  the actor's account is erased
--            anything else changes nothing in the pair     `erased`, `system` and `unknown` are terminal;
--                                                          a recorded actor is never reassigned, never
--                                                          un-recorded, never turned into another state
--
-- `unknown` is written only by migration M2 for legacy rows, before this trigger exists (M7/M8).
--
-- WHAT THIS ENFORCES, AND WHAT IT DOES NOT. These triggers bind ordinary INSERT and UPDATE
-- statements from any session: the application cannot rewrite a protected record except through
-- the transitions above, whichever code path it takes. They are NOT immutability against a
-- privileged database owner: the owner can disable or drop a trigger, and TRUNCATE and
-- `session_replication_role = replica` bypass row triggers. DELETE stays permitted on purpose:
-- retention and authorized erasure remove rows. The policy is "no silent rewrite through the
-- application's normal write path", not "tamper-proof storage".

CREATE OR REPLACE FUNCTION admin.enforce_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
	arg text;
	col text;
	exempt text[] := '{}';
	before jsonb := to_jsonb(OLD);
	after jsonb := to_jsonb(NEW);
BEGIN
	-- An argument `col` may change freely (a derived cache); `col:erase` may only become NULL
	-- (a historical actor's erasure, never a reassignment).
	FOREACH arg IN ARRAY coalesce(TG_ARGV, '{}') LOOP
		col := split_part(arg, ':', 1);
		IF arg LIKE '%:erase' AND after -> col IS DISTINCT FROM before -> col AND after -> col <> 'null'::jsonb THEN
			RAISE EXCEPTION '%.%.% may only be erased (set to NULL), never reassigned', TG_TABLE_SCHEMA, TG_TABLE_NAME, col
				USING ERRCODE = 'restrict_violation';
		END IF;
		exempt := exempt || col;
	END LOOP;
	IF (after - exempt) IS DISTINCT FROM (before - exempt) THEN
		RAISE EXCEPTION '%.% is append-only: a written row may not be modified', TG_TABLE_SCHEMA, TG_TABLE_NAME
			USING ERRCODE = 'restrict_violation';
	END IF;
	RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION admin.enforce_actor_attribution() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
	arg text;
	ref text;
	attr text;
	r0 text;
	r1 text;
	a0 text;
	a1 text;
BEGIN
	FOREACH arg IN ARRAY coalesce(TG_ARGV, '{}') LOOP
		ref := split_part(arg, ':', 1);
		attr := split_part(arg, ':', 2);
		r1 := to_jsonb(NEW) ->> ref;
		a1 := to_jsonb(NEW) ->> attr;
		IF TG_OP = 'INSERT' THEN
			IF a1 IS NOT NULL AND a1 <> 'known' THEN
				RAISE EXCEPTION '%.%.% cannot be recorded as % on a new row: only an actor who acted now (known) is recorded',
					TG_TABLE_SCHEMA, TG_TABLE_NAME, attr, a1 USING ERRCODE = 'restrict_violation';
			END IF;
			CONTINUE;
		END IF;
		r0 := to_jsonb(OLD) ->> ref;
		a0 := to_jsonb(OLD) ->> attr;
		IF r0 IS NOT DISTINCT FROM r1 AND a0 IS NOT DISTINCT FROM a1 THEN
			CONTINUE;
		END IF;
		IF a0 IS NULL AND ((a1 = 'known' AND r1 IS NOT NULL) OR (a1 = 'system' AND r1 IS NULL)) THEN
			CONTINUE; -- the act happens now
		END IF;
		IF a0 = 'known' AND a1 = 'erased' AND r0 IS NOT NULL AND r1 IS NULL THEN
			CONTINUE; -- the actor's account is erased
		END IF;
		RAISE EXCEPTION '%.%: historical actor % (%) may not change to % (%): an actor is only recorded once, and only erased after',
			TG_TABLE_SCHEMA, TG_TABLE_NAME, ref, coalesce(a0, 'none'), coalesce(a1, 'none'),
			CASE WHEN r1 IS NULL THEN 'no reference' ELSE 'a reference' END
			USING ERRCODE = 'restrict_violation';
	END LOOP;
	RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS audit_log_append_only ON admin.audit_log;
CREATE TRIGGER audit_log_append_only BEFORE UPDATE ON admin.audit_log
	FOR EACH ROW EXECUTE FUNCTION admin.enforce_append_only();

DROP TRIGGER IF EXISTS job_execution_append_only ON jobs.job_execution;
CREATE TRIGGER job_execution_append_only BEFORE UPDATE ON jobs.job_execution
	FOR EACH ROW EXECUTE FUNCTION admin.enforce_append_only();

DROP TRIGGER IF EXISTS agent_proposal_step_append_only ON ai.agent_proposal_step;
CREATE TRIGGER agent_proposal_step_append_only BEFORE UPDATE ON ai.agent_proposal_step
	FOR EACH ROW EXECUTE FUNCTION admin.enforce_append_only();

DROP TRIGGER IF EXISTS agent_proposal_revert_step_append_only ON ai.agent_proposal_revert_step;
CREATE TRIGGER agent_proposal_revert_step_append_only BEFORE UPDATE ON ai.agent_proposal_revert_step
	FOR EACH ROW EXECUTE FUNCTION admin.enforce_append_only();

DROP TRIGGER IF EXISTS revision_append_only ON blog.revision;
CREATE TRIGGER revision_append_only BEFORE UPDATE ON blog.revision
	FOR EACH ROW EXECUTE FUNCTION admin.enforce_append_only('author_id:erase', 'author_attribution', 'search_vector');

DROP TRIGGER IF EXISTS grant_actor_attribution ON auth."grant";
CREATE TRIGGER grant_actor_attribution BEFORE INSERT OR UPDATE ON auth."grant"
	FOR EACH ROW EXECUTE FUNCTION admin.enforce_actor_attribution('granted_by:granted_by_attribution', 'revoked_by:revoked_by_attribution');

DROP TRIGGER IF EXISTS grant_request_actor_attribution ON auth.grant_request;
CREATE TRIGGER grant_request_actor_attribution BEFORE INSERT OR UPDATE ON auth.grant_request
	FOR EACH ROW EXECUTE FUNCTION admin.enforce_actor_attribution('resolved_by:resolved_by_attribution');

DROP TRIGGER IF EXISTS post_actor_attribution ON blog.post;
CREATE TRIGGER post_actor_attribution BEFORE INSERT OR UPDATE ON blog.post
	FOR EACH ROW EXECUTE FUNCTION admin.enforce_actor_attribution('author_id:author_attribution');

DROP TRIGGER IF EXISTS revision_actor_attribution ON blog.revision;
CREATE TRIGGER revision_actor_attribution BEFORE INSERT OR UPDATE ON blog.revision
	FOR EACH ROW EXECUTE FUNCTION admin.enforce_actor_attribution('author_id:author_attribution');
