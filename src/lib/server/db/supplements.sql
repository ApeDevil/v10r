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
--   blog.revision            author_id (erasure only), author_attribution, search_vector (derived)
--
-- Not covered, on purpose: `showcase.audit_log` is a type specimen, not an audit trail (P-24);
-- `ai.turn` is redacted in place by retention (bodies → NULL), so it is not append-only.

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
