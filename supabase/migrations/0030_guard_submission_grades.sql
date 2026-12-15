-- Modern Talent Hub — students can't mark their own assignments.
-- Run after 0028_hide_profile_phone.sql (it does not depend on 0029). Safe to run more than once. Changes no data.
--
-- The gap: the student policies on assignment_submissions (0001) check WHOSE row it is, not which columns are
-- filled in. With their own login, and skipping the website, a student could hand in work that already carried
-- a grade, or add feedback and a "marked on" date to work that hadn't been marked.
--
-- The rule, for every call made with a visitor's or user's key:
--   * new work always arrives unmarked;
--   * grade, feedback and graded_at can be changed only by the teacher of that lesson, and never by the
--     student whose work it is;
--   * a submission can't be moved to another student or another assignment (which would move its grade).
--
-- As with guard_profile_role (0004) and guard_teacher_privileged_columns (0012), the service role, the SQL
-- Editor and the database's own actions are unaffected. Who can see or reach a row is still decided by the
-- existing policies, which are unchanged.

create or replace function guard_submission_grades()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') not in ('anon', 'authenticated') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.grade is not null or new.feedback is not null or new.graded_at is not null then
      raise exception 'Only the teacher of this lesson can mark an assignment.';
    end if;
    return new;
  end if;

  if new.id is distinct from old.id
     or new.student_id is distinct from old.student_id
     or new.assignment_id is distinct from old.assignment_id then
    raise exception 'A submission cannot be moved to another student or assignment.';
  end if;

  if (new.grade is distinct from old.grade
      or new.feedback is distinct from old.feedback
      or new.graded_at is distinct from old.graded_at)
     and (
       old.student_id = auth.uid()
       or not exists (
         select 1 from assignments a join lessons l on l.id = a.lesson_id
         where a.id = old.assignment_id and l.teacher_id = auth.uid()
       )
     ) then
    raise exception 'Only the teacher of this lesson can mark an assignment.';
  end if;

  return new;
end;
$$;

-- Only the trigger uses it.
revoke all on function guard_submission_grades() from public, anon, authenticated;

drop trigger if exists trg_guard_submission_grades on assignment_submissions;
create trigger trg_guard_submission_grades
  before insert or update on assignment_submissions
  for each row execute function guard_submission_grades();
