-- Undoes 0038_revision_centre.sql. Run by hand, only if needed, and only after the website is back on the earlier
-- release. It DELETES the question bank and every student's practice results. It refuses if any student has taken
-- a test: in that case leave the tables where they are (the earlier website simply doesn't use them).
begin;
do $$
begin
  if exists (select 1 from revision_attempts) then
    raise exception 'Students have practice results. Nothing was removed.';
  end if;
end;
$$;
drop table revision_ai_jobs, revision_topic_progress, revision_attempt_items, revision_attempts,
  revision_assignments, revision_assessment_questions, revision_assessments, revision_editors, revision_review_events,
  revision_answer_keys, revision_options, revision_questions, revision_outcomes, revision_topics,
  revision_sub_strands, revision_strands;
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'revision\_%' or p.proname like '\_revision\_%' or p.proname = 'delete_user_revision') loop
    execute format('drop function %s', r.sig);
  end loop;
end;
$$;
-- The "revision-images" storage bucket is left in place: empty and remove it in the dashboard if wanted.
commit;
