// Joining activities. A priced activity is never joined for free, whether payments are on or off: the website
// refuses it and so does the database (0031). The app's real action, route and page run against the real rules.

import { test, before, beforeEach, describe, mock } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb, readMigration, type Actor } from "./helpers/db";
import { ID, seedWorld } from "./helpers/seed";
import { attemptOn, completeAsExpected, completeVerified, newPayment, newStudent, wallets } from "./helpers/payments";
import { joinOption } from "../lib/enrolment";

const MIGRATION = "0031_guard_paid_enrolments.sql";
const PRICED = ID.A1; // KSh 1000. S1 is active in it, S5 is waiting to pay, S7 has nothing to do with it.
const FREE = ID.A2; // KSh 0
const MUST_PAY = /must be paid for/;
const NO_MOVE = /cannot be moved/;

let db: PGlite;
let attempt: ReturnType<typeof attemptOn>;
let visitor: string | null;

// Just enough of the Supabase client for this action, route and page.
const clientFor = (actor: () => Actor) => ({
  auth: { getUser: async () => ({ data: { user: visitor ? { id: visitor } : null } }) },
  from(table: string) {
    const where: [string, unknown][] = [];
    let columns = "*";
    let write: { row: Record<string, unknown>; conflict?: string } | null = null;
    const run = async () => {
      const bind = (v: unknown) => (typeof v === "boolean" ? JSON.stringify(v) : v);
      let sql = `select ${columns} from ${table}${where.length ? ` where ${where.map(([c], i) => `${c} = $${i + 1}`).join(" and ")}` : ""}`;
      let params = where.map(([, v]) => v);
      if (write) {
        const keys = Object.keys(write.row);
        params = Object.values(write.row).map(bind);
        sql = `insert into ${table} (${keys}) values (${keys.map((_, i) => `$${i + 1}`)})`;
        if (write.conflict) sql += ` on conflict (${write.conflict}) do update set ${keys.map((k) => `${k} = excluded.${k}`)}`;
      }
      const r = await attempt(actor(), sql, params);
      // supabase-js returns numeric columns as numbers.
      const data = r.ok ? r.rows.map((x) => ("price" in x ? { ...x, price: Number(x.price) } : x)) : null;
      return { data, error: r.ok ? null : { message: r.error } };
    };
    const one = async () => {
      const r = await run();
      return { data: r.data?.[0] ?? null, error: r.error };
    };
    const query = {
      select: (c: string) => ((columns = c.replace(/,\s*\w+\([^)]*\)/g, "")), query),
      upsert: (row: Record<string, unknown>, o: { onConflict: string }) => ((write = { row, conflict: o.onConflict }), query),
      eq: (c: string, v: unknown) => (where.push([c, v]), query),
      single: one,
      maybeSingle: one,
      then: (ok: (r: Awaited<ReturnType<typeof run>>) => unknown, bad: (e: unknown) => unknown) => run().then(ok, bad),
    };
    return query;
  },
});

const enrolment = async (student: string, activity: string) =>
  (await db.query<{ status: string }>("select status from subscriptions where student_id = $1 and activity_id = $2", [student, activity])).rows[0]?.status ?? null;

/** Every enrolment, payment, ledger entry and wallet, exactly as stored. */
const everything = async () => ({
  subscriptions: (await db.query("select * from subscriptions order by id")).rows,
  payments: (await db.query("select * from payment_transactions order by id")).rows,
  ledger: (await db.query("select * from wallet_ledger order by id")).rows,
  wallets: await wallets(db),
});

const setPayments = (on: boolean) =>
  db.query(
    "insert into platform_settings (key, value) values ('payments_enabled', $1::jsonb) on conflict (key) do update set value = excluded.value",
    [String(on)],
  );

/** What the website did before this change: the server itself marks the student as enrolled. */
const OLD_WEBSITE_ENROL = `insert into subscriptions (student_id, activity_id, teacher_id, status) values ($1, $2, $3, 'active')
  on conflict (student_id, activity_id) do update set teacher_id = excluded.teacher_id, status = excluded.status returning id`;

let enrolFree: (id: string) => Promise<{ error?: string }>;
let stkPush: (r: Request) => Promise<Response>;
let ActivityPage: (p: { params: Promise<{ activityId: string }> }) => Promise<unknown>;

before(async () => {
  const user = clientFor(() => (visitor ? { id: visitor } : "anon"));
  mock.module("next/cache", { namedExports: { revalidatePath: () => {} } });
  const stop = () => {
    throw new Error("left the page");
  };
  mock.module("next/navigation", { namedExports: { notFound: stop, redirect: stop, useRouter: stop, usePathname: stop, useSearchParams: stop } });
  mock.module("next/link", { defaultExport: stop });
  mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => user } });
  mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => clientFor(() => "service") } });
  mock.module("@/lib/auth", { namedExports: { getSessionProfile: async () => ({ user: { id: visitor } }) } });
  mock.module("@/lib/messaging-gate", { namedExports: { getAccountStatus: async () => ({ messaging: { kind: "unavailable" } }) } });
  ({ enrolFree } = await import("../app/student/marketplace/[activityId]/actions"));
  ({ POST: stkPush } = await import("../app/api/mpesa/stkpush/route"));
  ({ default: ActivityPage } = await import("../app/student/marketplace/[activityId]/page"));
});

beforeEach(async () => {
  mock.method(console, "error", () => {});
  db = await createTestDb();
  attempt = attemptOn(db);
  await seedWorld(db);
  await db.query("update activities set price = 1000, billing = 'month' where id = $1", [PRICED]);
  visitor = ID.S7;
});

describe("what a student is offered", () => {
  test("price 0 is free; a price means pay, or wait while payments are off", () => {
    assert.deepEqual(
      [joinOption(0, true), joinOption(0, false), joinOption(1000, true), joinOption(1000, false)],
      ["free", "free", "pay", "opening_soon"],
    );
  });

  // The page's own output: all the text it prints, and what it tells the join box.
  async function page(activityId: string) {
    const texts: string[] = [];
    let join: unknown;
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (typeof node === "string" || typeof node === "number") return void texts.push(String(node));
      const props = (node as { props?: Record<string, unknown> } | null)?.props;
      if (!props) return;
      if ("join" in props) join = props.join;
      walk(props.children);
    };
    walk(await ActivityPage({ params: Promise.resolve({ activityId }) }));
    return { text: texts.join(" "), join };
  }

  for (const on of [true, false]) {
    test(`the activity page keeps showing the price with payments ${on ? "ON" : "OFF"}`, async () => {
      await setPayments(on);
      const priced = await page(PRICED);
      assert.match(priced.text, /1,000/);
      assert.doesNotMatch(priced.text, /Free/);
      assert.equal(priced.join, on ? "pay" : "opening_soon");
      const free = await page(FREE);
      assert.match(free.text, /Free/);
      assert.equal(free.join, "free");
    });
  }
});

describe("the website's enrolment request", () => {
  for (const on of [true, false]) {
    test(`a priced activity is refused with payments ${on ? "ON" : "OFF"}, for a new and a waiting student`, async () => {
      await setPayments(on);
      const start = await everything();
      for (const student of [ID.S7, ID.S5]) {
        visitor = student;
        assert.match((await enrolFree(PRICED)).error ?? "", /has a price/);
      }
      assert.deepEqual(await everything(), start);
    });

    test(`a KSh 0 activity can be joined with payments ${on ? "ON" : "OFF"}`, async () => {
      await setPayments(on);
      assert.deepEqual(await enrolFree(FREE), {});
      assert.equal(await enrolment(ID.S7, FREE), "active");
      assert.deepEqual(await enrolFree(FREE), {}, "asking again is harmless");
    });
  }

  test("signed-out visitors, students who aren't cleared, and unpublished activities are refused", async () => {
    visitor = null;
    assert.match((await enrolFree(FREE)).error ?? "", /Sign in/);
    for (const student of [ID.S3, ID.S4, ID.S6]) {
      visitor = student;
      assert.match((await enrolFree(FREE)).error ?? "", /isn't ready/);
      assert.equal(await enrolment(student, FREE), null);
    }
    visitor = ID.S7;
    assert.ok((await enrolFree(ID.A3)).error);
    assert.equal(await enrolment(ID.S7, ID.A3), null);
  });

  test("with payments OFF, a direct payment request is refused and records nothing", async () => {
    await setPayments(false);
    const start = await everything();
    const r = await stkPush(new Request("http://x/api/mpesa/stkpush", { method: "POST", body: JSON.stringify({ activityId: PRICED, phoneNumber: "0700000000" }) }));
    assert.equal(r.status, 403);
    assert.match((await r.json()).error, /opening soon/);
    assert.deepEqual(await everything(), start);
  });
});

describe("the database rule", () => {
  for (const on of [true, false]) {
    test(`the old website's free enrolment is refused with payments ${on ? "ON" : "OFF"}`, async () => {
      await setPayments(on);
      const start = await everything();
      for (const student of [ID.S7, ID.S5]) {
        const r = await attempt("service", OLD_WEBSITE_ENROL, [student, PRICED, ID.T2]);
        assert.ok(!r.ok && MUST_PAY.test(r.error));
      }
      assert.deepEqual(await everything(), start);
      assert.ok((await attempt("service", OLD_WEBSITE_ENROL, [ID.S7, FREE, ID.T4])).ok, "KSh 0 still works");
    });
  }

  test("students, coaches, admins and signed-out visitors can't activate an enrolment directly", async () => {
    const start = await everything();
    for (const who of [{ id: ID.S5 }, { id: ID.S7 }, { id: ID.T2 }, { id: ID.ADMIN }, "anon"] as Actor[]) {
      const ins = await attempt(who, "insert into subscriptions (student_id, activity_id, teacher_id, status) values ($1, $2, $3, 'active') returning id", [ID.S7, PRICED, ID.T2]);
      assert.ok(!ins.ok);
      const upd = await attempt(who, "update subscriptions set status = 'active' where student_id = $1 returning id", [ID.S5]);
      assert.ok(!upd.ok || upd.rows.length === 0);
    }
    assert.deepEqual(await everything(), start);
  });

  test("an earlier payment doesn't allow a later direct activation", async () => {
    const paid = await newPayment(db, { activity: PRICED });
    assert.ok((await completeAsExpected(db, paid)).ok);
    assert.ok((await attempt("service", "update subscriptions set status = 'cancelled' where id = $1", [paid.subscriptionId])).ok);
    const r = await attempt("service", "update subscriptions set status = 'active' where id = $1", [paid.subscriptionId]);
    assert.ok(!r.ok && MUST_PAY.test(r.error));
  });

  test("an active enrolment can't be moved to a priced activity or to another student", async () => {
    const free = await newStudent(db);
    assert.ok((await attempt("service", OLD_WEBSITE_ENROL, [free, FREE, ID.T4])).ok);
    const move = await attempt("service", "update subscriptions set activity_id = $1 where student_id = $2", [PRICED, free]);
    assert.ok(!move.ok && NO_MOVE.test(move.error));
    const give = await attempt("service", "update subscriptions set student_id = $1 where student_id = $2 and activity_id = $3", [free, ID.S1, PRICED]);
    assert.ok(!give.ok && NO_MOVE.test(give.error));
  });

  for (const on of [true, false]) {
    for (const via of ["callback", "query"] as const) {
      test(`a completed payment (${via}) still enrols the student and credits 70/30, payments ${on ? "ON" : "OFF"}`, async () => {
        const p = await newPayment(db, { activity: PRICED, amount: 1000 });
        await setPayments(on);
        const w = await wallets(db);
        const r = await completeAsExpected(db, p, { via });
        assert.ok(r.ok, r.ok ? "" : r.error);
        assert.equal(await enrolment(p.student, PRICED), "active");
        const after = await wallets(db);
        assert.deepEqual([after.teacher(ID.T2) - w.teacher(ID.T2), after.platform - w.platform, after.ledgerRows - w.ledgerRows], [700, 300, 2]);
      });
    }
  }

  test("a payment that expired and is then confirmed still enrols the student", async () => {
    const p = await newPayment(db, { activity: PRICED });
    assert.ok((await attempt("service", "update payment_transactions set status = 'expired', result_code = 1037 where id = $1", [p.id])).ok);
    const r = await completeAsExpected(db, p, { via: "query" });
    assert.ok(r.ok, r.ok ? "" : r.error);
    assert.equal(await enrolment(p.student, PRICED), "active");
  });

  test("starting and cancelling an enrolment still work", async () => {
    const start = await attempt({ id: ID.S7 }, "insert into subscriptions (student_id, activity_id, teacher_id, status) values ($1, $2, $3, 'pending_payment') returning id", [ID.S7, PRICED, ID.T2]);
    assert.ok(start.ok);
    assert.ok((await attempt("service", "update subscriptions set status = 'cancelled' where student_id = $1", [ID.S1])).ok);
    assert.equal(await enrolment(ID.S1, PRICED), "cancelled");
  });

  test("raising a price later doesn't affect students already enrolled", async () => {
    visitor = ID.S7;
    await enrolFree(FREE);
    await db.query("update activities set price = 500 where id = $1", [FREE]);
    assert.ok((await attempt("service", "update subscriptions set current_period_end = now() where student_id = $1", [ID.S7])).ok);
    assert.equal(await enrolment(ID.S7, FREE), "active");
  });

  test("nobody can call the rule's function", async () => {
    for (const who of ["anon", { id: ID.S1 }, { id: ID.T2 }] as Actor[]) {
      const r = await attempt(who, "select has_function_privilege('guard_paid_enrolments()', 'execute') as can");
      assert.ok(r.ok && r.rows[0].can === false);
    }
  });
});

describe("only a verified payment being completed activates a paid enrolment", () => {
  const activate = "update subscriptions set status = 'active' where id = $1";
  const refused = (r: Awaited<ReturnType<typeof attempt>>, why = MUST_PAY) => assert.ok(!r.ok && why.test(r.error), r.ok ? "was allowed" : r.error);

  for (const state of ["pending", "failed", "cancelled", "expired", "review", "completed"] as const) {
    test(`another trigger can't activate an enrolment whose payment is ${state}`, async () => {
      const p = await newPayment(db, { activity: PRICED });
      if (state === "completed") {
        assert.ok((await completeAsExpected(db, p)).ok);
        await db.query("update subscriptions set status = 'cancelled' where id = $1", [p.subscriptionId]);
      } else if (state !== "pending") await db.query("update payment_transactions set status = $2 where id = $1", [p.id, state]);
      // Written by the database owner, so it has every right except the one that matters.
      await db.exec(`
        create table side_door (subscription_id uuid);
        create function side_door() returns trigger language plpgsql security definer as
          $f$ begin update public.subscriptions set status = 'active' where id = new.subscription_id; return new; end $f$;
        create trigger side_door after insert on side_door for each row execute function side_door();`);
      const start = await everything();
      refused(await attempt("service", "insert into side_door values ($1)", [p.subscriptionId]));
      assert.deepEqual(await everything(), start);
    });
  }

  test("a trigger on the payments table itself can't do it when a payment fails", async () => {
    const p = await newPayment(db, { activity: PRICED });
    await db.exec(`
      create function on_fail() returns trigger language plpgsql security definer as
        $f$ begin update public.subscriptions set status = 'active' where id = new.subscription_id; return new; end $f$;
      create trigger zz_on_fail before update on payment_transactions for each row when (new.status = 'failed') execute function on_fail();`);
    refused(await attempt("service", "update payment_transactions set status = 'failed', result_code = 1032 where id = $1", [p.id]));
    assert.equal(await enrolment(p.student, PRICED), "pending_payment");
  });

  test("the server key can't do it with a temporary trigger or temporary look-alike tables", async () => {
    const p = await newPayment(db, { activity: PRICED });
    const start = await everything();
    for (const sql of [
      "create temp table door (id uuid)",
      `create function pg_temp.door() returns trigger language plpgsql as
         $f$ begin update public.subscriptions set status = 'active' where id = new.id; return new; end $f$`,
      "create trigger door after insert on door for each row execute function pg_temp.door()",
      "create temp table activities as select id, 0::numeric as price from public.activities",
      "create temp table payment_transactions as select * from public.payment_transactions",
      `create temp table wallet_ledger as select id as payment_transaction_id, 'payment_credit'::text as entry_type, amount from public.payment_transactions`,
    ]) {
      const r = await attempt("service", sql);
      assert.ok(r.ok, r.ok ? "" : r.error);
    }
    refused(await attempt("service", "insert into door values ($1)", [p.subscriptionId]));
    refused(await attempt("service", "update public.subscriptions set status = 'active' where id = $1", [p.subscriptionId]));
    await db.exec("drop table pg_temp.activities, pg_temp.payment_transactions, pg_temp.wallet_ledger");
    assert.deepEqual(await everything(), start);
  });

  test("nobody can forge the ledger entries the rule relies on", async () => {
    const p = await newPayment(db, { activity: PRICED });
    for (const who of ["service", "anon", { id: p.student }, { id: ID.T2 }, { id: ID.ADMIN }] as Actor[]) {
      refused(
        await attempt(who, "insert into wallet_ledger (account_type, entry_type, amount, balance_after, payment_transaction_id) values ('platform', 'payment_credit', 1000, 1000, $1)", [p.id]),
        /permission denied/,
      );
    }
    refused(await attempt("service", activate, [p.subscriptionId]));
  });

  test("a payment without a verified result completes nothing and enrols nobody", async () => {
    const p = await newPayment(db, { activity: PRICED });
    const start = await everything();
    for (const set of [
      "status = 'completed'",
      "status = 'completed', result_code = 0",
      "status = 'completed', result_code = 1032, confirmed_via = 'query'",
      "status = 'completed', result_code = 0, confirmed_via = 'callback', callback_amount = 1000",
      "status = 'completed', result_code = 0, confirmed_via = 'query', needs_review = true",
    ]) {
      assert.ok(!(await attempt("service", `update payment_transactions set ${set} where id = $1`, [p.id])).ok, set);
    }
    assert.ok(!(await completeVerified(db, p.id, { callbackAmount: 1 })).ok, "wrong amount");
    assert.deepEqual(await everything(), start);
  });

  test("students, coaches, admins and visitors can't complete a payment", async () => {
    const p = await newPayment(db, { activity: PRICED });
    const start = await everything();
    for (const who of [{ id: p.student }, { id: ID.T2 }, { id: ID.ADMIN }, "anon"] as Actor[]) {
      refused(await attempt(who, "update payment_transactions set status = 'completed', result_code = 0, confirmed_via = 'query' where id = $1", [p.id]), /permission denied/);
    }
    assert.deepEqual(await everything(), start);
  });

  test("one student's payment doesn't activate anyone else's enrolment", async () => {
    const mine = await newPayment(db, { activity: PRICED });
    const other = await newPayment(db, { activity: PRICED });
    assert.ok((await completeAsExpected(db, mine)).ok);
    assert.equal(await enrolment(other.student, PRICED), "pending_payment");
    refused(await attempt("service", activate, [other.subscriptionId]));
  });

  test("a waiting enrolment can't be moved to a dearer activity before paying", async () => {
    const p = await newPayment(db, { activity: FREE, amount: 1 });
    refused(await attempt("service", "update subscriptions set activity_id = $2 where id = $1", [p.subscriptionId, PRICED]), NO_MOVE);
  });

  test("paid time can be shortened but only a new payment can add more", async () => {
    const p = await newPayment(db, { activity: PRICED });
    assert.ok((await completeAsExpected(db, p)).ok);
    const end = async () => (await db.query<{ e: Date }>("select current_period_end e from subscriptions where id = $1", [p.subscriptionId])).rows[0].e;
    const first = await end();
    for (const more of ["now() + interval '1 year'", "null"]) {
      refused(await attempt("service", `update subscriptions set current_period_end = ${more} where id = $1`, [p.subscriptionId]));
    }
    assert.deepEqual(await end(), first);
    assert.ok((await attempt("service", "update subscriptions set current_period_end = now() - interval '1 day' where id = $1", [p.subscriptionId])).ok);
    assert.ok((await completeAsExpected(db, await newPayment(db, { activity: PRICED, student: p.student }))).ok);
    assert.ok((await end()) > new Date());
  });
});

describe("nothing existing changes", () => {
  test("applying 0031, twice, leaves enrolments, payments, ledger and wallets exactly as they were", async () => {
    db = await createTestDb({ include: (f) => f < MIGRATION });
    attempt = attemptOn(db);
    await seedWorld(db);
    await db.query("update activities set price = 1000 where id = $1", [PRICED]);
    assert.ok((await completeAsExpected(db, await newPayment(db, { activity: PRICED }))).ok);
    await newPayment(db, { activity: PRICED });
    assert.ok((await attempt("service", OLD_WEBSITE_ENROL, [ID.S7, PRICED, ID.T2])).ok, "before 0031 the gap exists");
    const start = await everything();
    await db.exec(readMigration(MIGRATION));
    await db.exec(readMigration(MIGRATION));
    assert.deepEqual(await everything(), start);
    assert.equal(await enrolment(ID.S7, PRICED), "active", "someone already enrolled for free stays enrolled");
  });

  test("turning payments off and on changes none of them", async () => {
    await completeAsExpected(db, await newPayment(db, { activity: PRICED }));
    const start = await everything();
    for (const on of [true, false, true]) {
      await setPayments(on);
      assert.deepEqual(await everything(), start);
    }
  });
});