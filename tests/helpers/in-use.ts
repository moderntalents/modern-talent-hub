// A database already in use before Hubs & Communities, and everything in it that isn't the section's own.

import type { PGlite } from "@electric-sql/pglite";
import { as, createTestDb } from "./db";
import { completeAsExpected, newPayment } from "./payments";
import { ID, seedWorld } from "./seed";

export const query = async (d: PGlite, sql: string) => (await d.query<Record<string, unknown>>(sql)).rows;

/** A database in use: enrolments (free, paid, ended, cancelled), payments, wallets, a withdrawal, live classes, progress notes, messages and a report. */
export async function used(o: { videoTable?: boolean } = {}): Promise<PGlite> {
  const videoTable = o.videoTable ?? true;
  const d = await createTestDb({ upTo: "0041_zzz", include: (f) => videoTable || !f.startsWith("0037") });
  await seedWorld(d);
  await completeAsExpected(d, await newPayment(d, { student: ID.S7, checkout: "co-a", phone: "254700000000" }));
  await completeAsExpected(d, await newPayment(d, { checkout: "co-b" }));
  await newPayment(d, { student: ID.S5, checkout: "co-c" });
  await d.exec(`
    set session_replication_role = replica;
    update activities set price = 1000, billing = 'month' where id = '${ID.A1}';
    insert into subscriptions (student_id, activity_id, teacher_id, status, current_period_end) values
      ('${ID.S2}', '${ID.A2}', '${ID.T4}', 'active', now() - interval '3 days'), ('${ID.S7}', '${ID.A2}', '${ID.T4}', 'cancelled', null);
    insert into subscriptions (student_id, lesson_id, teacher_id, status) values ('${ID.S1}', '${ID.L1}', '${ID.T1}', 'active');
    insert into live_sessions (kind, lesson_id, activity_id, teacher_id, scheduled_at, duration_minutes, status) values
      ('activity', null, '${ID.A1}', '${ID.T2}', now(), 60, 'live'), ('lesson', '${ID.L1}', null, '${ID.T1}', now(), 45, 'ended');
    ${videoTable ? `insert into video_streams (bucket, storage_path, status) values ('activity-materials', 'a.mp4', 'ready'), ('lesson-materials', 'l.mp4', 'failed');` : ""}
    reset session_replication_role;`);
  await as(d, "service", async () => {
    await d.query("select save_progress_entry($1, $2, $3, null, current_date, 'Passing', null, 'Good work')", [ID.T2, ID.S1, ID.A1]);
    await d.query("select start_conversation_as_student($1, $2)", [ID.S1, ID.T2]);
  });
  return d;
}

const OURS = "(relname like 'hub%')";
/** Every row, rule, function, permission and trigger that isn't the section's own. Its additions are compared separately. */
export async function everything(d: PGlite) {
  const tables = (await query(d, `select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not ${OURS} order by 1`)).map((t) => String(t.relname));
  const rows: Record<string, unknown[]> = {};
  for (const t of tables) rows[t] = (await query(d, `select to_jsonb(x) - 'hub_id' as r from ${t} x order by 1`)).map((x) => x.r);
  return {
    rows,
    functions: await query(d, `select oid::regprocedure::text n, pg_get_functiondef(oid) f, proacl::text a from pg_proc where pronamespace = 'public'::regnamespace and prokind = 'f'
      and proname not like 'hub\\_%' and proname not in ('guard_hub_enrolments', 'activate_paid_hub_member') order by 1`),
    policies: await query(d, "select * from pg_policies order by schemaname, tablename, policyname"),
    triggers: await query(d, `select pg_get_triggerdef(t.oid) d, tgenabled from pg_trigger t join pg_class c on c.oid = tgrelid where not tgisinternal and not ${OURS} and tgname not like 'trg_hub\\_%' order by 1`),
    grants: await query(d, "select table_name, grantee, privilege_type from information_schema.role_table_grants where table_schema = 'public' and table_name not like 'hub%' order by 1, 2, 3"),
    columns: await query(d, "select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' and table_name not like 'hub%' and column_name <> 'hub_id' order by 1, 2"),
  };
}
export const constraints = async (d: PGlite) => new Map((await query(d, `select conrelid::regclass || ' ' || conname k, pg_get_constraintdef(o.oid) v from pg_constraint o join pg_class c on c.oid = conrelid
  where connamespace = 'public'::regnamespace and not ${OURS} order by 1`)).map((r) => [String(r.k), String(r.v)]));
