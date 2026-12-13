-- Modern Talent Hub — hide profile phone numbers from browsers (privacy fix).
-- Run AFTER the matching app release is live: the older app reads every column of a person's own profile
-- ("select *") and would treat everyone as signed out once this is applied. Safe to run more than once.
--
-- The policy "profiles_select_public_teacher" (0001) lets anyone, signed in or not, read every coach's
-- profiles ROW. Row level security cannot hide one COLUMN, so it also handed out the coach's phone number.
-- As in 0015 (payer phones), the fix is column-level privileges: everything except phone stays readable.
--
-- After this migration:
--   * No browser session (visitor, student, coach or admin) can select profiles.phone, filter on it, or
--     use "select *". Every other column stays readable exactly as before, limited to the same rows.
--   * People can still SAVE their own phone number: update privileges and policies are not touched.
--   * The server (service role) is unchanged. It shows a person their own number in Settings, and shows
--     coaches' numbers to administrators, after checking who is asking (lib/profile-phone.ts).
--   * No data is changed or deleted, and no policy is changed.
--
-- Fail-closed note: a column added to profiles later is NOT readable by browsers until it is added to the
-- grant below and to PROFILE_VISIBLE_COLUMNS (lib/profile-columns.ts).
--
-- To undo: grant select on profiles to anon, authenticated;

revoke select on profiles from anon, authenticated;
grant select (id, role, full_name, avatar_url, created_at, updated_at) on profiles to anon, authenticated;
