-- Robinhood accounts (activity-report CSV import).
alter table broker_account drop constraint broker_account_connector_check;
alter table broker_account add constraint broker_account_connector_check
  check (connector in ('delta_india', 'schwab', 'tos_csv', 'robinhood_csv'));
