-- Goals and risk limits, one row per account (amounts in the account's currency).
create table account_goal (
  account_id          text primary key references broker_account(id) on delete cascade,
  daily_max_loss      numeric check (daily_max_loss > 0),
  max_loss_per_trade  numeric check (max_loss_per_trade > 0),
  max_trades_per_day  integer check (max_trades_per_day between 1 and 1000),
  daily_profit_goal   numeric check (daily_profit_goal > 0),
  monthly_goal        numeric check (monthly_goal > 0),
  updated_at          timestamptz not null default now()
);
