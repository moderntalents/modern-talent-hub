-- Undoes 0044_games_centre.sql. Run by hand, only if needed, and only after the website is back on the earlier release.
-- It deletes the Games Centre's own tables (rooms, results, reports, guardians' answers about calls). Nothing else in
-- the database is touched: 0044 changed nothing that was there before.
begin;

do $$ begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists "game players hear their own room" on realtime.messages';
  end if;
end $$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as name from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'game\_%'
  loop execute format('drop function %s cascade', f.name); end loop;
end $$;

drop table game_events, game_avoid, game_restrictions, game_reports, game_call_consents, game_signals, game_call_members,
  game_match_players, game_matches, game_invites, game_players, game_rooms, game_settings;

commit;
