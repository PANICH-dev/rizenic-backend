const BATCH_SIZE=50;
// Calendar months in Thailand, measured from closure, never from case/message creation.
const PURGE_SQL=`WITH eligible AS (
 SELECT id FROM public.job_followups
 WHERE status='closed' AND closed_at IS NOT NULL AND messages_purged_at IS NULL
 AND closed_at <= ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Bangkok' - INTERVAL '3 months') AT TIME ZONE 'Asia/Bangkok')
 ORDER BY closed_at,id LIMIT $1 FOR UPDATE SKIP LOCKED
), removed AS (
 DELETE FROM public.job_followup_messages m USING eligible e
 WHERE m.followup_id=e.id RETURNING m.followup_id
), counts AS (
 SELECT followup_id,COUNT(*)::bigint AS deleted_count FROM removed GROUP BY followup_id
)
UPDATE public.job_followups f
 SET messages_purged_at=CURRENT_TIMESTAMP,messages_purged_count=COALESCE(c.deleted_count,0)
 FROM eligible e LEFT JOIN counts c ON c.followup_id=e.id WHERE f.id=e.id
 RETURNING f.id,f.messages_purged_count`;
async function purgeClosedChats(pool){const rows=(await pool.query(PURGE_SQL,[BATCH_SIZE])).rows;return{cases:rows.length,messages:rows.reduce((sum,r)=>sum+Number(r.messages_purged_count||0),0),hasMore:rows.length===BATCH_SIZE};}
module.exports={purgeClosedChats,PURGE_SQL,BATCH_SIZE};
