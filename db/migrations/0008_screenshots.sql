-- Chart screenshots on a trade or a journal day. Stored in the database (small, resized on upload).
create table screenshot (
  id          text primary key,
  account_id  text not null references broker_account(id) on delete cascade,
  trade_key   text,
  day         date,
  mime        text not null check (mime in ('image/png', 'image/jpeg', 'image/webp')),
  bytes       bytea not null check (octet_length(bytes) between 1 and 1572864),
  width       integer not null check (width between 1 and 10000),
  height      integer not null check (height between 1 and 10000),
  caption     text not null default '' check (char_length(caption) <= 200),
  created_at  timestamptz not null default now(),
  check ((trade_key is null) <> (day is null))
);
create index screenshot_trade on screenshot (account_id, trade_key) where trade_key is not null;
create index screenshot_day on screenshot (account_id, day) where day is not null;
