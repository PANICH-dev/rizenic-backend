BEGIN;
CREATE TABLE IF NOT EXISTS public.job_followups (
 id BIGSERIAL PRIMARY KEY,
 job_id BIGINT REFERENCES public.rizenicreport(id) ON DELETE SET NULL,
 job_reference TEXT NOT NULL,
 car_plate TEXT NOT NULL DEFAULT '',
 branch TEXT NOT NULL CHECK(branch IN ('navamin','rangsit')),
 title TEXT NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 200),
 description TEXT NOT NULL CHECK(length(btrim(description)) BETWEEN 1 AND 5000),
 created_by TEXT NOT NULL,
 assignee_id TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','in_progress','review','closed')),
 due_date DATE,
 version INTEGER NOT NULL DEFAULT 1,
 created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 closed_at TIMESTAMPTZ,
 closed_by TEXT
);
CREATE TABLE IF NOT EXISTS public.job_followup_messages (
 id BIGSERIAL PRIMARY KEY,
 followup_id BIGINT NOT NULL REFERENCES public.job_followups(id) ON DELETE CASCADE,
 author_id TEXT NOT NULL,
 message TEXT NOT NULL CHECK(length(btrim(message)) BETWEEN 1 AND 5000),
 action TEXT NOT NULL DEFAULT 'reply' CHECK(action IN ('created','reply','acknowledge','submit','return','close')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS public.job_followup_reads (
 followup_id BIGINT NOT NULL REFERENCES public.job_followups(id) ON DELETE CASCADE,
 employee_id TEXT NOT NULL,
 seen_version INTEGER NOT NULL,
 read_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(followup_id,employee_id)
);
CREATE INDEX IF NOT EXISTS job_followups_assignee_idx ON public.job_followups(assignee_id,status,updated_at DESC);
CREATE INDEX IF NOT EXISTS job_followups_creator_idx ON public.job_followups(created_by,status,updated_at DESC);
CREATE INDEX IF NOT EXISTS job_followups_branch_idx ON public.job_followups(branch,status,updated_at DESC);
CREATE INDEX IF NOT EXISTS job_followups_job_idx ON public.job_followups(job_id);
CREATE INDEX IF NOT EXISTS job_followup_messages_thread_idx ON public.job_followup_messages(followup_id,id);
COMMIT;
