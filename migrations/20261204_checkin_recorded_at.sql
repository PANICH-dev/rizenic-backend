BEGIN;
ALTER TABLE public.rizenicreport
 ADD COLUMN IF NOT EXISTS arrival_checkin_recorded_at TIMESTAMPTZ,
 ADD COLUMN IF NOT EXISTS delivery_checkin_recorded_at TIMESTAMPTZ;
-- Leave historical timestamps unknown; never invent when an old check-in was recorded.
COMMIT;
