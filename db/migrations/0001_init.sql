-- Ledgerline v1 schema. Every row below app_user hangs off broker_account.user_id,
-- and every query in src/lib/data filters by it.

create table app_user (
  id            text primary key,
  email         text not null unique check (email = lower(email)),
  password_hash text not null,
  created_at    timestamptz not null default now()
);

create table session (
  id_hash     text primary key,            -- sha256 of the cookie value; the raw value is never stored
  user_id     text not null references app_user(id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  user_agent  text
);
create index session_user_idx on session(user_id);

create table login_attempt (
  id   bigint generated always as identity primary key,
  key  text not null,                      -- 'ip:<hash>' or 'email:<hash>'
  at   timestamptz not null default now(),
  ok   boolean not null
);
create index login_attempt_key_at_idx on login_attempt(key, at);

create table broker_account (
  id          text primary key,
  user_id     text not null references app_user(id) on delete cascade,
  name        text not null check (length(name) between 1 and 60),
  connector   text not null check (connector in ('delta_india', 'schwab', 'tos_csv')),
  currency    text not null check (currency in ('INR', 'USD')),
  time_zone   text not null,
  created_at  timestamptz not null default now()
);
create index broker_account_user_idx on broker_account(user_id);

create table broker_secret (
  account_id   text primary key references broker_account(id) on delete cascade,
  key_version  smallint not null,
  iv           bytea not null,
  ciphertext   bytea not null,
  tag          bytea not null,
  expires_at   timestamptz,                -- Schwab refresh token expiry
  updated_at   timestamptz not null default now()
);

create table import_batch (
  id           text primary key,
  account_id   text not null references broker_account(id) on delete cascade,
  at           timestamptz not null default now(),
  source       text not null check (source in ('csv', 'api')),
  file_name    text,
  fills_found  integer not null,
  fills_added  integer not null,
  duplicates   integer not null,
  warnings     text[] not null default '{}'
);
create index import_batch_account_idx on import_batch(account_id, at desc);

create table fill (
  id               text primary key,
  account_id       text not null references broker_account(id) on delete cascade,
  broker_fill_id   text not null,
  order_id         text,
  time             timestamptz not null,
  symbol           text not null,
  instrument       text not null check (instrument in ('future', 'perpetual', 'option', 'stock')),
  option           jsonb,
  side             text not null check (side in ('buy', 'sell')),
  qty              numeric not null check (qty > 0),
  price            numeric not null,
  multiplier       numeric not null,
  fee              numeric not null check (fee >= 0),
  position_effect  text check (position_effect in ('open', 'close')),
  order_type       text,
  source           text not null check (source in ('csv', 'api', 'seed')),
  import_id        text references import_batch(id) on delete set null,
  unique (account_id, broker_fill_id)
);
create index fill_account_time_idx on fill(account_id, time);

create table cash_event (
  id               text primary key,
  account_id       text not null references broker_account(id) on delete cascade,
  broker_event_id  text not null,
  time             timestamptz not null,
  kind             text not null check (kind in ('funding', 'expiration', 'assignment', 'exercise', 'fee', 'other')),
  symbol           text,
  qty              numeric,
  amount           numeric not null,
  description      text not null default '',
  unique (account_id, broker_event_id)
);
create index cash_event_account_time_idx on cash_event(account_id, time);

create table trade_journal (
  account_id      text not null references broker_account(id) on delete cascade,
  trade_key       text not null,
  notes           text not null default '' check (length(notes) <= 20000),
  tags            text[] not null default '{}',
  planned_stop    numeric,
  planned_target  numeric,
  updated_at      timestamptz not null default now(),
  primary key (account_id, trade_key)
);

create table sync_run (
  id           text primary key,
  account_id   text not null references broker_account(id) on delete cascade,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  status       text not null check (status in ('running', 'ok', 'error')),
  fills_added  integer not null default 0,
  error        text
);
create index sync_run_account_idx on sync_run(account_id, started_at desc);
