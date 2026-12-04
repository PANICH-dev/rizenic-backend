BEGIN;
ALTER TABLE public.job_followups
 ADD COLUMN IF NOT EXISTS messages_purged_at TIMESTAMPTZ,
 ADD COLUMN IF NOT EXISTS messages_purged_count BIGINT NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS job_followups_retention_idx
 ON public.job_followups(closed_at,id)
 WHERE status='closed' AND messages_purged_at IS NULL;
COMMIT;
