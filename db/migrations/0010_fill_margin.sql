-- Delta futures: the leverage on the order and the margin held on the position
-- right after each fill (account currency). Null for brokers that don't say.
alter table fill add column if not exists leverage numeric;
alter table fill add column if not exists margin numeric;
