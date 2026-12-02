-- Negative rehearsal: production-shaped anomalies each Stage 8B change must refuse rather than
-- absorb. Appended to rehearsal-seed.sql (\ir) so the harness can run the plan against it;
-- the expected outcome is that the plan STOPS at the first change whose preflight lists a
-- violation (M4 here). Synthetic data only.
\ir rehearsal-seed.sql

-- A post filed in another user's folder (P-5): M4's preflight counts it, VALIDATE refuses it.
INSERT INTO blog.post (id, slug, author_id, folder_id) VALUES ('post_intruder', 'post-intruder', 'usr_1', 'pf_root');
-- A delivery in a removed status (P-15): M6 refuses the swap.
INSERT INTO notifications.notification_deliveries (id, notification_id, channel, status) VALUES ('dlv_skipped', 'ntf_1', 'email', 'skipped');
