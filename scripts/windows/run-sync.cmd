@echo off
rem Runs one Delta sync and appends to logs\delta-sync.log. Called by Task Scheduler.
cd /d "%~dp0..\.."
if not exist logs mkdir logs
"C:\Program Files\nodejs\node.exe" --conditions=react-server --env-file=.env.sync scripts\sync-delta.ts >> logs\delta-sync.log 2>&1
