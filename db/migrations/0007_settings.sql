-- Zone to show times in (calendar days, journal, goals). Null = the default for the broker.
-- Kept apart from time_zone, which is the zone the broker's statement timestamps are written in.
alter table broker_account add column display_zone text;
