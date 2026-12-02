SELECT 'append_only_triggers_missing', (5 - count(*))::text FROM information_schema.triggers WHERE trigger_name LIKE '%append_only' AND event_manipulation = 'UPDATE'
UNION ALL SELECT 'attribution_triggers_missing', (8 - count(*))::text FROM information_schema.triggers WHERE trigger_name LIKE '%actor_attribution' AND event_manipulation IN ('INSERT', 'UPDATE');
