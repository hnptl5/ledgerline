-- Daily journal: one entry per account per trading day, plus the user's own rules.
create table trading_rule (
  id           text primary key,
  user_id      text not null references app_user(id) on delete cascade,
  text         text not null check (length(text) between 1 and 200),
  position     integer not null default 0,
  archived_at  timestamptz,
  created_at   timestamptz not null default now()
);
create index trading_rule_user_idx on trading_rule(user_id, position);

create table journal_day (
  account_id  text not null references broker_account(id) on delete cascade,
  day         date not null,
  plan        text not null default '' check (length(plan) <= 20000),
  review      text not null default '' check (length(review) <= 20000),
  rating      smallint check (rating between 1 and 5),
  mood        text check (mood in ('calm', 'focused', 'tired', 'anxious', 'frustrated', 'overconfident', 'impatient')),
  followed    text[] not null default '{}',
  updated_at  timestamptz not null default now(),
  primary key (account_id, day)
);
