BEGIN;
CREATE TABLE IF NOT EXISTS public.job_ready_state (
 job_id BIGINT PRIMARY KEY REFERENCES public.rizenicreport(id) ON DELETE CASCADE,
 is_ready BOOLEAN NOT NULL DEFAULT FALSE,
 cycle BIGINT NOT NULL DEFAULT 0,
 ready_at TIMESTAMPTZ,
 updated_by TEXT,
 updated_name TEXT,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS public.job_ready_notifications (
 job_id BIGINT NOT NULL REFERENCES public.rizenicreport(id) ON DELETE CASCADE,
 cycle BIGINT NOT NULL,
 branch TEXT NOT NULL CHECK (branch IN ('navamin','rangsit')),
 retry_key UUID NOT NULL,
 send_status TEXT NOT NULL DEFAULT 'pending' CHECK (send_status IN ('pending','sending','sent','failed')),
 lease_at TIMESTAMPTZ,
 sent_at TIMESTAMPTZ,
 sent_by TEXT,
 sent_name TEXT,
 request_id TEXT,
 last_error TEXT,
 PRIMARY KEY (job_id,cycle)
);
CREATE UNIQUE INDEX IF NOT EXISTS job_ready_notifications_retry_idx ON public.job_ready_notifications(retry_key);
ALTER TABLE public.job_ready_notifications
 ADD COLUMN IF NOT EXISTS message_payload JSONB,
 ADD COLUMN IF NOT EXISTS first_attempt_at TIMESTAMPTZ;
COMMIT;
