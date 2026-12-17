export const scope = `(a.level IN ('root','national') OR a.level='region' AND city.region=a.region OR a.level='city' AND a.city_id=city.id)`;
export const eligible = `handles_case(a.duty,m.kind,EXISTS(SELECT FROM appeals WHERE case_id=m.id))`;
export const independent = `NOT EXISTS (SELECT FROM moderation_events prev WHERE prev.case_id=m.id AND prev.actor_id=a.user_id AND (
 (m.kind='account' AND prev.action='report') OR
 (prev.action IN ('approve','reject','hide','restore','dismiss','request_block') AND EXISTS(SELECT FROM appeals WHERE case_id=m.id))))`;
export const canHandle = `${scope} AND ${eligible} AND (a.level IN ('root','national') OR m.level='city' OR m.level=a.level) AND (m.decision IS NOT NULL OR ${independent})`;
