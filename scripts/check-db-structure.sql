-- Check table structure
SELECT table_name FROM information_schema.tables WHERE table_schema = 'public';

-- Check columns for users table
SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'users' AND table_schema = 'public';

-- Check existing indexes
SELECT indexname, tablename FROM pg_indexes WHERE schemaname = 'public';