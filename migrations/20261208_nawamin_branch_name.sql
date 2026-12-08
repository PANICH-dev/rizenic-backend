BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- Branch names only. Stable LINE/webhook keys, notes and customer data are not renamed.
CREATE TEMP TABLE renamed_branch_counts (
    table_schema TEXT,
    table_name TEXT,
    column_name TEXT,
    updated_rows BIGINT
) ON COMMIT DROP;

DO $$
DECLARE
    target RECORD;
    affected BIGINT;
BEGIN
    FOR target IN
        SELECT c.table_schema, c.table_name, c.column_name
        FROM information_schema.columns AS c
        JOIN information_schema.tables AS t
          ON t.table_schema = c.table_schema AND t.table_name = c.table_name
        WHERE c.table_schema = 'public'
          AND t.table_type = 'BASE TABLE'
          AND c.column_name IN ('branch_name', 'emp_branch')
          AND c.data_type IN ('text', 'character varying', 'character')
          AND c.is_generated = 'NEVER'
        ORDER BY c.table_name, c.column_name
    LOOP
        EXECUTE format(
            'UPDATE %I.%I SET %I = $1 WHERE lower(btrim(%I)) = $2',
            target.table_schema, target.table_name, target.column_name, target.column_name
        ) USING 'Nawamin', 'navamin';
        GET DIAGNOSTICS affected = ROW_COUNT;
        IF affected > 0 THEN
            INSERT INTO renamed_branch_counts VALUES (
                target.table_schema, target.table_name, target.column_name, affected
            );
        END IF;
    END LOOP;
END;
$$;

SELECT * FROM renamed_branch_counts ORDER BY table_name, column_name;
COMMIT;
