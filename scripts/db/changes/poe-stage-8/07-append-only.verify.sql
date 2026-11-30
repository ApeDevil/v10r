SELECT 'triggers_missing', (5 - count(*))::text FROM information_schema.triggers WHERE trigger_name LIKE '%append_only' AND event_manipulation = 'UPDATE';
