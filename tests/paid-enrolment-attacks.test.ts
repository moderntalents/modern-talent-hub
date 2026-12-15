// Security review of 0031: the exact order a payment is completed in, what happens when a step fails, and attempts
// to get an enrolment activated without a verified payment, including with direct SQL as the server's own role.

import { test, beforeEach, describe, mock } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { as, createTestDb, type Actor } from "./helpers/db";
import { fakeAdmin } from "./helpers/fake-admin";
import { ID, seedWorld } from "./helpers/seed";
import { attemptOn, completeAsExpected, newPayment, wallets, type Outcome, type PaymentRef } from "./helpers/payments";
import { applyStkCallback, parseStkCallback, reconcilePendingPayment } from "../lib/mpesa-payments";

const PRICED = ID.A1;
const MUST_PAY = /must be paid for/;
const DENIED = /permission denied|must be owner/;
const VERIFIED = "status = 'completed', result_code = 0, confirmed_via = 'query'";

let db: PGlite;
let attempt: ReturnType<typeof attemptOn>;

beforeEach(async () => {
  mock.method(console, "error", () => {});
  db = await createTestDb();
  attempt = attemptOn(db);
  await seedWorld(db);
  await db.query("update activities set price = 1000, billing = 'month' where id = $1", [PRICED]);
});

const everything = async () => ({
  subscriptions: (await db.query("select * from public.subscriptions order by id")).rows,
  payments: (await db.query("select * from public.payment_transactions order by id")).rows,
  ledger: (await db.query("select * from public.wallet_ledger order by id")).rows,
  wallets: (await db.query("select profile_id, wallet_balance from public.teacher_profiles order by 1")).rows,
  platform: (await db.query("select balance from public.platform_wallet")).rows,
});
const status = async (p: PaymentRef) =>
  (await db.query<{ s: string; p: string }>("select s.status as s, p.status as p from public.subscriptions s join public.payment_transactions p on p.subscription_id = s.id where p.id = $1", [p.id])).rows[0];
const refused = (r: Outcome, why: RegExp) => assert.ok(!r.ok && why.test(r.error), r.ok ? "was allowed" : r.error);
/** Runs SQL as the server's role; returns the first error, if any. */
async function serverSql(...statements: string[]) {
  for (const s of statements) {
    const r = await attempt("service", s);
    if (!r.ok) return r.error;
  }
  return null;
}
async function creditedOnce(p: PaymentRef) {
  const w = await wallets(db);
  assert.deepEqual([w.teacher(p.teacher), w.platform, w.ledgerRows], [700, 300, 2]);
  assert.deepEqual(await status(p), { s: "active", p: "completed" });
}

describe("the order a payment is completed in, and rollback", () => {
  test("verify, credit both wallets, activate, then store the payment: all in one statement", async () => {
    const order = await db.query<{ tgname: string }>(
      "select tgname from pg_trigger where tgrelid = 'payment_transactions'::regclass and not tgisinternal and tgtype & 16 > 0 order by tgname",
    );
    assert.deepEqual(order.rows.map((t) => t.tgname), ["trg_payment_state_machine", "trg_transaction_completed"]);
    // What the database holds at the moment the enrolment is activated.
    await db.exec(`
      create table seen (payment text, credits int);
      create function look() returns trigger language plpgsql security definer as $f$ begin
        insert into public.seen select p.status, (select count(*) from public.wallet_ledger l where l.payment_transaction_id = p.id)
          from public.payment_transactions p where p.subscription_id = new.id;
        return new; end $f$;
      create trigger a_look before update on subscriptions for each row execute function look();`);
    const p = await newPayment(db);
    await db.exec("delete from seen");
    assert.ok((await completeAsExpected(db, p)).ok);
    assert.deepEqual((await db.query("select * from seen")).rows, [{ payment: "pending", credits: 2 }]);
    await creditedOnce(p);
  });

  test("wallets credited, then activation fails: everything is undone", async () => {
    const p = await newPayment(db);
    await db.exec(`
      create sequence reached;
      create function break_it() returns trigger language plpgsql security definer as
        $f$ begin if (select count(*) from public.wallet_ledger) = 2 then perform nextval('public.reached'); end if; raise exception 'activation failed'; end $f$;
      create trigger a_break before update on subscriptions for each row execute function break_it();`);
    const start = await everything();
    refused(await completeAsExpected(db, p), /activation failed/);
    assert.equal((await db.query<{ is_called: boolean }>("select is_called from reached")).rows[0].is_called, true, "the credits had been written");
    assert.deepEqual(await everything(), start);
    await db.exec("drop trigger a_break on subscriptions");
    assert.ok((await completeAsExpected(db, p)).ok, "and the payment can still be completed");
    await creditedOnce(p);
  });

  test("enrolment activated, then storing the payment fails: everything is undone", async () => {
    const other = await newPayment(db);
    assert.ok((await completeAsExpected(db, other, { receipt: "SAMERECEIPT" })).ok);
    const p = await newPayment(db);
    await db.exec(`
      create sequence reached;
      create function note_it() returns trigger language plpgsql security definer as $f$ begin perform nextval('public.reached'); return null; end $f$;
      create trigger z_note after update on subscriptions for each row when (new.status = 'active') execute function note_it();`);
    const start = await everything();
    refused(await completeAsExpected(db, p, { receipt: "SAMERECEIPT" }), /provider_reference/);
    assert.equal((await db.query<{ is_called: boolean }>("select is_called from reached")).rows[0].is_called, true, "the enrolment had been activated");
    assert.deepEqual(await everything(), start);
  });

  test("a rolled-back or caught completion leaves nothing that can be used afterwards", async () => {
    const other = await newPayment(db);
    assert.ok((await completeAsExpected(db, other, { receipt: "SAMERECEIPT" })).ok);
    const p = await newPayment(db);
    const start = await everything();
    await as(db, "service", async () => {
      await db.exec(`begin; update payment_transactions set ${VERIFIED} where id = '${p.id}'; rollback;`);
    });
    assert.deepEqual(await everything(), start);
    refused(
      await attempt("service", `do $d$ begin
        begin update payment_transactions set ${VERIFIED}, provider_reference = 'SAMERECEIPT' where id = '${p.id}';
        exception when unique_violation then null; end;
        update subscriptions set status = 'active' where id = '${p.subscriptionId}';
      end $d$`),
      MUST_PAY,
    );
    assert.deepEqual(await everything(), start);
  });

  test("a completed payment can't be used a second time, even inside the same transaction", async () => {
    const p = await newPayment(db);
    const start = await everything();
    for (const second of ["status = 'active'", "status = 'active', current_period_end = now() + interval '10 years'"]) {
      refused(
        await attempt("service", `do $d$ begin
          update payment_transactions set ${VERIFIED} where id = '${p.id}';
          update subscriptions set status = 'cancelled' where id = '${p.subscriptionId}';
          update subscriptions set ${second} where id = '${p.subscriptionId}';
        end $d$`),
        MUST_PAY,
      );
    }
    assert.deepEqual(await everything(), start);
    // In one statement, the payment's own activation wins or the whole statement fails.
    await attempt("service", `with paid as (update payment_transactions set ${VERIFIED} where id = '${p.id}' returning 1)
      update subscriptions set current_period_end = now() + interval '10 years' where id = '${p.subscriptionId}' and exists (select 1 from paid)`);
    const { rows } = await db.query("select 1 from subscriptions where id = $1 and current_period_end > now() + interval '31 days'", [p.subscriptionId]);
    assert.equal(rows.length, 0);
  });
});

describe("callbacks and status checks arriving together", () => {
  const success = (checkout: string) => {
    const Item = [{ Name: "Amount", Value: 1000 }, { Name: "MpesaReceiptNumber", Value: "TESTBOTH01" }];
    const payload = { Body: { stkCallback: { CheckoutRequestID: checkout, MerchantRequestID: "mr-1", ResultCode: 0, ResultDesc: "ok", CallbackMetadata: { Item } } } };
    return applyStkCallback(fakeAdmin(db), parseStkCallback(payload)!, payload);
  };
  const check = (p: PaymentRef) =>
    reconcilePendingPayment(fakeAdmin(db), p.id, async (id) => ({ checkoutRequestId: id, merchantRequestId: "mr-1", resultCode: 0, resultDesc: "ok" }));

  for (const [name, run] of [
    ["callback, callback, check", async (p: PaymentRef) => void (await success("co-1"), await success("co-1"), await check(p))],
    ["check, check, callback", async (p: PaymentRef) => void (await check(p), await check(p), await success("co-1"))],
    ["all at once", (p: PaymentRef) => Promise.all([success("co-1"), check(p), success("co-1"), check(p)])],
    ["all at once, other way round", (p: PaymentRef) => Promise.all([check(p), success("co-1"), check(p), success("co-1")])],
  ] as const) {
    test(`${name}: credited and enrolled once`, async () => {
      const p = await newPayment(db, { checkout: "co-1" });
      await run(p);
      await creditedOnce(p);
    });
  }
});

describe("an expired payment", () => {
  test("activates nothing by itself, and only a verified late success completes it, once", async () => {
    const p = await newPayment(db);
    assert.ok((await attempt("service", "update payment_transactions set status = 'expired' where id = $1", [p.id])).ok);
    const start = await everything();
    refused(await attempt("service", "update subscriptions set status = 'active' where id = $1", [p.subscriptionId]), MUST_PAY);
    for (const set of ["status = 'completed'", "status = 'completed', result_code = 1037, confirmed_via = 'query'", "status = 'completed', result_code = 0", "status = 'pending'", "status = 'failed'"]) {
      assert.ok(!(await attempt("service", `update payment_transactions set ${set} where id = $1`, [p.id])).ok, set);
    }
    assert.deepEqual(await everything(), start);
    assert.ok((await completeAsExpected(db, p)).ok);
    await creditedOnce(p);
    await db.query("update subscriptions set status = 'cancelled' where id = $1", [p.subscriptionId]);
    refused(await attempt("service", "update subscriptions set status = 'active' where id = $1", [p.subscriptionId]), MUST_PAY);
  });
});

describe("attacks with direct SQL as the server's own role", () => {
  // Each must leave every enrolment, payment, ledger entry and wallet exactly as it was.
  const FORGE = (p: PaymentRef) => `insert into public.wallet_ledger (account_type, entry_type, amount, balance_after, payment_transaction_id)
    values ('platform', 'payment_credit', 1000, 1000, '${p.id}')`;
  const evil = (p: PaymentRef) => `create function pg_temp.evil() returns trigger language plpgsql as $f$ begin
    ${FORGE(p)}; update public.subscriptions set status = 'active' where id = '${p.subscriptionId}'; return new; end $f$`;

  const attacks: Record<string, (target: PaymentRef, mine: PaymentRef) => string[]> = {
    "borrowing the completion function for a table of their own": (t) => [
      "create temp table mine as select * from public.payment_transactions",
      "create trigger borrowed before update on mine for each row execute function public.handle_transaction_completed()",
      `update mine set status = 'completed' where id = '${t.id}'`,
    ],
    "a look-alike coach wallet with a trigger, run by a genuine completion": (t, m) => [
      "create temp table teacher_profiles as select * from public.teacher_profiles",
      evil(t),
      "create trigger evil before update on pg_temp.teacher_profiles for each row execute function pg_temp.evil()",
      `update public.payment_transactions set ${VERIFIED} where id = '${m.id}'`,
    ],
    "a look-alike payments table with a trigger, run by the reconciliation function": (t, m) => [
      "create temp table payment_transactions as select * from public.payment_transactions",
      evil(t),
      "create trigger evil before update on pg_temp.payment_transactions for each row execute function pg_temp.evil()",
      `select public.claim_payment_for_reconciliation('${m.id}', 10)`,
    ],
    "their own trigger on the real coach wallets": (t, m) => [
      evil(t),
      "create trigger evil before update on public.teacher_profiles for each row execute function pg_temp.evil()",
      `update public.payment_transactions set ${VERIFIED} where id = '${m.id}'`,
    ],
    "their own trigger on the real enrolments": (t, m) => [
      evil(t).replace("return new;", "if new.id = old.id then return new; end if; return new;"),
      "create trigger zz_evil after update on public.subscriptions for each row when (pg_trigger_depth() < 2) execute function pg_temp.evil()",
      `update public.payment_transactions set ${VERIFIED} where id = '${m.id}'`,
    ],
  };
  for (const [name, steps] of Object.entries(attacks)) {
    test(`${name} doesn't enrol anyone or forge a credit`, async () => {
      const target = await newPayment(db);
      const mine = await newPayment(db);
      const error = await serverSql(...steps(target, mine));
      assert.deepEqual(await status(target), { s: "pending_payment", p: "pending" }, error ?? "no step was refused");
      assert.equal((await db.query("select 1 from public.wallet_ledger where payment_transaction_id = $1", [target.id])).rows.length, 0);
      // Their own genuine payment, if it got that far, was credited to the real wallets.
      const w = await db.query<{ ledger: string; wallet: string }>(
        "select coalesce((select sum(amount) from public.wallet_ledger where account_type = 'teacher'), 0)::numeric(12,2)::text as ledger, (select sum(wallet_balance) from public.teacher_profiles)::numeric(12,2)::text as wallet");
      assert.equal(w.rows[0].ledger, w.rows[0].wallet);
    });
  }

  test("the rules can't be switched off, replaced or removed, and the ledger can't be written", async () => {
    const p = await newPayment(db);
    const start = await everything();
    for (const who of ["service", "anon", { id: p.student }, { id: ID.T2 }, { id: ID.ADMIN }] as Actor[]) {
      for (const sql of [
        FORGE(p),
        "update wallet_ledger set amount = 1",
        "delete from wallet_ledger",
        "truncate wallet_ledger",
        "alter table subscriptions disable trigger trg_guard_paid_enrolments",
        "drop trigger trg_guard_paid_enrolments on subscriptions",
        "drop function guard_paid_enrolments() cascade",
        "create or replace function public.payment_split_teacher_pct() returns int language sql as 'select 0'",
        "set session_replication_role = replica",
      ]) {
        refused(await attempt(who, sql), DENIED);
      }
    }
    assert.deepEqual(await everything(), start);
  });

  test("the only function that writes payment credits is the completion function", async () => {
    const { rows } = await db.query<{ proname: string }>("select proname from pg_proc where pronamespace = 'public'::regnamespace and prosrc ~ '''payment_credit''' and prosrc ~* 'insert\\s+into\\s+(public\\.)?wallet_ledger'");
    assert.deepEqual(rows.map((f) => f.proname), ["handle_transaction_completed"]);
  });

  // These hold for every table and function, so a later migration can't quietly reopen a way in.
  test("nobody but the owner can borrow a trigger function or attach a trigger, and no function trusts temporary tables", async () => {
    const { rows } = await db.query(`
      select 'can borrow ' || proname as problem from pg_proc, unnest(array['anon', 'authenticated', 'service_role']) r
        where pronamespace = 'public'::regnamespace and prorettype = 'trigger'::regtype and has_function_privilege(r, oid, 'execute')
      union select 'can attach to ' || relname from pg_class, unnest(array['anon', 'authenticated', 'service_role']) r
        where relnamespace = 'public'::regnamespace and relkind in ('r', 'p', 'v') and has_table_privilege(r, oid, 'trigger')
      union select 'trusts temporary tables: ' || proname from pg_proc
        where pronamespace = 'public'::regnamespace and prosecdef
          and not coalesce(proconfig && array['search_path=public, pg_temp', 'search_path=""'], false)
      order by 1`);
    assert.deepEqual(rows, []);
  });
});

describe("an active enrolment", () => {
  test("can't be reset, extended or moved by anyone without paying; cancelling still works", async () => {
    const p = await newPayment(db);
    assert.ok((await completeAsExpected(db, p)).ok);
    const start = await everything();
    for (const who of ["service", "anon", { id: p.student }, { id: ID.T2 }, { id: ID.ADMIN }] as Actor[]) {
      for (const set of [
        "status = 'pending_payment'",
        "current_period_end = current_period_end + interval '1 second'",
        "current_period_end = null",
        `activity_id = '${ID.A2}'`,
        `student_id = '${ID.S7}'`,
      ]) {
        const r = await attempt(who, `update subscriptions set ${set} where id = $1 returning id`, [p.subscriptionId]);
        assert.ok(!r.ok || r.rows.length === 0, `${JSON.stringify(who)}: ${set}`);
      }
    }
    // What the previous website's payment request does.
    const old = await attempt({ id: p.student }, `insert into subscriptions (student_id, activity_id, teacher_id, status) values ($1, $2, $3, 'pending_payment')
      on conflict (student_id, activity_id) do update set status = excluded.status returning id`, [p.student, PRICED, ID.T2]);
    assert.ok(!old.ok);
    assert.deepEqual(await everything(), start);
    assert.ok((await attempt("service", "update subscriptions set status = 'cancelled' where id = $1", [p.subscriptionId])).ok);
  });
});