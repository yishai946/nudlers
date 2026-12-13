-- scrape_events.triggered_by used to store credentials.username || credentials.id for
-- manual / single-account scrapes, i.e. usually the user's ID number, unencrypted and
-- shown in the sync history. New rows store the account nickname or 'manual'
-- (getAuditSource). Replace every value that is not one of the system sources.
UPDATE scrape_events
SET triggered_by = 'manual'
WHERE triggered_by IS NOT NULL
  AND triggered_by NOT IN ('sync-all-stream', 'messaging_cron', 'unknown', 'manual');
