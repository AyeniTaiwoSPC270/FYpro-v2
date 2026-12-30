-- The PostHog endpoint "site_numbers", which the admin page and the Telegram bot read
-- (api/_lib/posthog.js). This is a copy. Changing it here changes nothing: update the endpoint
-- in PostHog too, then raise VERSION in api/_lib/posthog.js.
--
-- One row per thing counted: kind, name, views (or times), visitors, visits.
-- Only the relaunched app (23 December 2026 onwards), only the live site, never our own devices.
WITH e AS (
  SELECT
    event,
    timestamp,
    person_id,
    properties.$session_id AS session_id,
    replaceRegexpOne(coalesce(properties.$pathname, ''), '^/verify/.+$', '/verify') AS path,
    coalesce(properties.$device_type, 'Not known') AS device,
    coalesce(nullIf(session.$entry_utm_source, ''), nullIf(session.$entry_referring_domain, ''), '$direct') AS source,
    multiIf(
      event = 'workflow_step_started' AND properties.step = 'defense_prep', 'defense_simulator',
      event = 'workflow_step_started', toString(properties.step),
      event = 'section_drafted', 'chapter_draft',
      event = 'chapter_checked', 'chapter_check',
      event = 'comment_fixed', 'comment_fix',
      event = 'corrections_added', 'supervisor_corrections',
      event = 'slides_made', 'project_slides',
      event IN ('word_downloaded', 'word_imported', 'citation_added', 'figure_added', 'slides_downloaded', 'report_downloaded', 'certificate_downloaded'), event,
      ''
    ) AS tool,
    coalesce(toString(properties.tool), '') AS failed_tool
  FROM events
  WHERE timestamp >= greatest(toDateTime('2026-12-23 00:15:00'), toStartOfDay(now()) - toIntervalDay(toInt({variables.days}) - 1))
    AND properties.$host = 'www.fypro.com.ng'
    AND person_id NOT IN (
      SELECT person_id FROM events
      WHERE timestamp >= toDateTime('2026-12-23 00:15:00') AND properties.visitor = 'team'
    )
)
SELECT kind, name, views, visitors, visits FROM (
  SELECT 'total' AS kind, 'all' AS name, countIf(event = '$pageview') AS views, uniq(person_id) AS visitors, uniq(session_id) AS visits FROM e
  UNION ALL
  SELECT 'day' AS kind, toString(toDate(timestamp)) AS name, countIf(event = '$pageview') AS views, uniq(person_id) AS visitors, uniq(session_id) AS visits FROM e GROUP BY name
  UNION ALL
  SELECT 'page' AS kind, path AS name, count() AS views, uniq(person_id) AS visitors, uniq(session_id) AS visits FROM e WHERE event = '$pageview' GROUP BY name ORDER BY views DESC LIMIT 12
  UNION ALL
  SELECT 'source' AS kind, source AS name, countIf(event = '$pageview') AS views, uniq(person_id) AS visitors, uniq(session_id) AS visits FROM e GROUP BY name ORDER BY visits DESC LIMIT 20
  UNION ALL
  SELECT 'device' AS kind, device AS name, countIf(event = '$pageview') AS views, uniq(person_id) AS visitors, uniq(session_id) AS visits FROM e GROUP BY name
  UNION ALL
  SELECT 'tool' AS kind, tool AS name, count() AS views, uniq(person_id) AS visitors, uniq(session_id) AS visits FROM e WHERE tool != '' GROUP BY name
  UNION ALL
  SELECT 'failed' AS kind, failed_tool AS name, count() AS views, uniq(person_id) AS visitors, uniq(session_id) AS visits FROM e WHERE event = 'tool_failed' GROUP BY name
  UNION ALL
  SELECT 'step' AS kind, event AS name, count() AS views, uniq(person_id) AS visitors, uniq(session_id) AS visits FROM e WHERE event IN ('signed_up', 'setup_finished', 'paywall_shown', 'payment_initiated', 'payment_closed', 'payment_failed', 'payment_completed', 'defense_left_early', 'defense_simulator_completed') GROUP BY name
)
ORDER BY kind, views DESC, name
LIMIT 500
