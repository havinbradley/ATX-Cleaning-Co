import 'server-only';
import { sql } from './db';

/** Requests a crew can see: offered to them or to everyone, still open, not in the past. */
export async function openRequests(crewId: number) {
  return sql`select j.*, c.name as client_name, c.bedrooms, c.bathrooms, c.sqft,
      exists(select 1 from job_suggestions s where s.job_id = j.id and s.crew_id = ${crewId}) as i_suggested
    from jobs j left join clients c on c.id = j.client_id
    where j.status in ('requested','suggested')
      and (j.offered_to_crew_id is null or j.offered_to_crew_id = ${crewId})
      and j.starts_at > now() - interval '12 hours'
    order by j.starts_at`;
}
