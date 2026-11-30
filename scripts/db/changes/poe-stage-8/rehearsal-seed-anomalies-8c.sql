-- Negative rehearsal for the Stage 8C changes: anomalies M8 and M9 must refuse rather than absorb.
-- Run the full plan against it; the expected outcome is that it STOPS at M8, whose preflight
-- lists the keyless docs row. Run it again with `08-*` left out of the plan to see M9 stop at
-- VALIDATE on the incoherent proposal (the constraint stays NOT VALID). Synthetic data only.
\ir rehearsal-seed.sql

-- A docs document whose source location names no public page (R-5): no key is guessed.
INSERT INTO retrieval.document (id, user_id, title, source, source_uri, status, total_chunks, total_tokens, content_hash)
VALUES ('doc_keyless', 'system-docs', 'Keyless', 'docs', 'docs/blueprint/raw.md', 'ready', 1, 100, 'hash_keyless');
-- An executed proposal with no execution time (P-17): no timestamp is invented.
INSERT INTO ai.agent_proposal (id, conversation_id, message_id, status, risk_tier, payload, approved_by, approved_at, expires_at)
VALUES ('prp_incoherent', 'cnv_30', 'msg_30_2', 'executed', 'medium', '{}', 'usr_30', now(), now() + interval '1 day');
