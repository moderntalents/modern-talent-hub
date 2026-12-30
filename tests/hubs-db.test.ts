// Hubs & Communities in the database (0042): who may see, join, organise and pay, run against the real migrations.

import { before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { as, createTestDb, rejects } from "./helpers/db";
import { ID, seedWorld } from "./helpers/seed";
import { attemptOn, completeVerified, raised, resetPayments, wallets } from "./helpers/payments";

let db: PGlite;
const cat: Record<string, string> = {};
const YOUNG = "bbbbbbbb-0000-4000-8000-0000000000a1"; // 8 years old, account approved by a guardian

/** Calls one of the section's functions as the server does. */
async function fn<T = unknown>(name: string, ...args: unknown[]): Promise<T> {
  const r = await as(db, "service", () => db.query<{ r: T }>(`select ${name}(${args.map((_, i) => `$${i + 1}`).join(",")}) as r`,
    args.map((a) => (a !== null && typeof a === "object" ? JSON.stringify(a) : a))));
  return r.rows[0].r;
}
const refused = (p: Promise<unknown>, message: RegExp) => assert.rejects(p, (e: Error) => /hubs:/.test(e.message) && message.test(e.message));

const FORM = {
  title: "Coding for beginners", summary: "Learn to build your first web page.", description: "Six friendly weekly sessions, from nothing to your own page.",
  outline: "Week 1: hello", audience: "all", min_age: null, max_age: null, requirements: "", join_mode: "open", capacity: null,
  discussion: "members", meeting_mode: "online", area: "", schedule: "Saturdays, 10 am", price: 0, billing: "free",
};
const input = (o: object = {}) => ({ ...FORM, category_id: cat["Computer & Digital Skills"], ...o });

async function draft(o: object = {}, organiser: string = ID.T1): Promise<string> {
  return (await fn<{ id: string }>("hub_save", organiser, null, input(o))).id;
}
async function live(o: object = {}, organiser: string = ID.T1): Promise<string> {
  const id = await draft(o, organiser);
  const status = await fn("hub_organiser_action", organiser, id, "submit");
  if (status === "pending") await fn("hub_review", ID.ADMIN, id, "approve", null);
  return id;
}
type View = Record<string, unknown> & { posts?: Record<string, unknown>[]; sessions?: unknown[]; materials?: unknown[] };
const view = (user: string, hub: string) => fn<View | null>("hub_view", user, hub);
const join = (user: string, hub: string, confirmed = false) => fn<string>("hub_join", user, hub, confirmed);
const memberId = async (user: string, hub: string) =>
  (await db.query<{ id: string }>("select id from hub_members where profile_id = $1 and hub_id = $2", [user, hub])).rows[0].id;
async function guardianSays(user: string, hub: string, decision = "approved") {
  const hash = crypto.randomUUID();
  await fn("hub_consent_start", user, hub, hash);
  return fn<string>("hub_consent_decide", hash, decision);
}

before(async () => {
  db = await createTestDb();
  await seedWorld(db);
  await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${YOUNG}', 'young@test.invalid', '{"role":"student","full_name":"Little Akinyi Otieno"}');
    insert into age_records (profile_id, date_of_birth, guardian_email, consent_status) values ('${YOUNG}', (now() - interval '8 years 30 days')::date, 'gy@test.invalid', 'granted');`);
  for (const c of (await db.query<{ id: string; name: string }>("select id, name from hub_categories")).rows) cat[c.name] = c.id;
});
beforeEach(async () => {
  await resetPayments(db);
  await db.exec("delete from hubs");
});

// ---- Isolation

test("browsers can't touch any hub table, function or file directly", async () => {
  await live();
  const tables = (await db.query<{ t: string }>("select relname t from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace and relname like 'hub%'")).rows;
  assert.equal(tables.length, 9);
  for (const actor of ["anon", { id: ID.T1 }, { id: ID.ADMIN }] as const) {
    for (const { t } of tables) assert.ok(await rejects(db, actor, `select * from ${t}`), t);
  }
  const open = await db.query(`select p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
    and (p.proname like 'hub\\_%' or p.proname in ('guard_hub_enrolments', 'activate_paid_hub_member'))
    and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')
      or not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))`);
  assert.deepEqual(open.rows, []);
  assert.deepEqual((await db.query("select public from storage.buckets where id = 'hub-files'")).rows, [{ public: false }]);
  assert.equal((await db.query("select 1 from pg_policies where qual like '%hub-files%' or with_check like '%hub-files%'")).rows.length, 0);
});

test("the starting categories cover both kinds, and driving starts at 18", async () => {
  const list = await fn<{ kind: string; name: string; min_age: number; driving: boolean }[]>("hub_category_list", ID.S1);
  assert.equal(list.filter((c) => c.kind === "hub").length, 12);
  assert.equal(list.filter((c) => c.kind === "community").length, 9);
  assert.deepEqual(list.filter((c) => c.kind === "shop").map((c) => c.name), ["Printed Books", "Digital Books", "Videos"]);
  assert.deepEqual(list.filter((c) => c.driving).map((c) => [c.name, c.min_age]), [["Driving Instruction", 18]]);
});

// ---- Organising

test("only approved coaches and administrators can create, and only their own is theirs", async () => {
  await refused(draft({}, ID.S1), /approved/);
  await refused(draft({}, ID.T3), /approved/);
  const hub = await draft();
  assert.equal(await fn("hub_manage_view", ID.T2, hub), null);
  for (const name of ["hub_save", "hub_organiser_action", "hub_set_cover"]) {
    const last = name === "hub_save" ? input() : name === "hub_set_cover" ? null : "submit";
    await refused(fn(name, ID.T2, hub, last), /isn't available/);
  }
  assert.equal((await fn<unknown[]>("hub_manage_list", ID.T2)).length, 0);
  assert.equal((await fn<unknown[]>("hub_manage_list", ID.T1)).length, 1);
  assert.ok(await fn("hub_manage_view", ID.ADMIN, hub), "administrators have oversight");
});

test("nothing is listed until an administrator approves it, and an organiser can't approve their own", async () => {
  const hub = await draft();
  assert.equal(await view(ID.S1, hub), null);
  assert.equal(await fn("hub_organiser_action", ID.T1, hub, "submit"), "pending");
  assert.equal((await fn<unknown[]>("hub_browse", ID.S1)).length, 0);
  assert.equal(await fn("hub_public", hub), null);
  await refused(fn("hub_review", ID.T1, hub, "approve", null), /Administrator/);
  await refused(fn("hub_review", ID.ADMIN, hub, "changes", " "), /note/);
  assert.equal(await fn("hub_review", ID.ADMIN, hub, "changes", "Please add times."), "draft");
  await fn("hub_organiser_action", ID.T1, hub, "submit");
  assert.equal(await fn("hub_review", ID.ADMIN, hub, "approve", null), "published");
  assert.equal((await fn<unknown[]>("hub_browse", ID.S1)).length, 1);
});

test("a live hub whose title, ages, category or requirements change goes back for approval; other edits don't", async () => {
  const hub = await live();
  const save = (o: object, who: string = ID.T1) => fn<{ back_for_approval: boolean }>("hub_save", who, hub, input(o));
  assert.equal((await save({ schedule: "Sundays" })).back_for_approval, false);
  for (const o of [{ title: "Another thing" }, { audience: "adults" }, { requirements: "A laptop" }, { category_id: cat["First Aid"] }]) {
    assert.equal((await save(o)).back_for_approval, true, JSON.stringify(o));
    await fn("hub_review", ID.ADMIN, hub, "approve", null);
  }
  assert.equal((await save({}, ID.ADMIN)).back_for_approval, false);
  await refused(save({ category_id: cat["Book Club"] }), /can't be turned into/);
});

test("losing approval as a coach takes the hub off the lists", async () => {
  const hub = await live();
  await db.exec(`update teacher_profiles set approved = false where profile_id = '${ID.T1}'`);
  try {
    assert.equal((await fn<unknown[]>("hub_browse", ID.S1)).length, 0);
    assert.equal(await fn("hub_manage_view", ID.T1, hub), null);
  } finally {
    await db.exec(`update teacher_profiles set approved = true where profile_id = '${ID.T1}'`);
  }
});

test("closing stops new people but keeps members; drafts can be deleted, hubs with members can't", async () => {
  const hub = await live();
  await join(ID.S1, hub);
  await fn("hub_organiser_action", ID.T1, hub, "close");
  await refused(join(ID.S7, hub), /isn't open/);
  assert.equal((await view(ID.S1, hub))?.access, true);
  await refused(fn("hub_organiser_action", ID.T1, hub, "delete"), /can't be done/);
  assert.equal(await fn("hub_organiser_action", ID.T1, hub, "reopen"), "published");
  assert.equal(await fn("hub_organiser_action", ID.T1, await draft(), "delete"), "deleted");
});

test("hubs run by an administrator are free, because they have no wallet", async () => {
  await refused(draft({ price: 500, billing: "month" }, ID.ADMIN), /free/);
  const hub = await live({}, ID.ADMIN);
  const card = (await fn<{ organiser: { name: string } }[]>("hub_browse", ID.S1))[0];
  assert.equal(card.organiser.name, "Modern Talent Hub");
  assert.ok(hub);
});

// ---- Ages, driving and guardians

test("driving is for adults whatever is typed, and children never see or join it", async () => {
  for (const o of [{ audience: "all" }, { audience: "teenagers" }, { audience: "custom", min_age: 17, max_age: 30 }]) {
    await refused(draft({ category_id: cat["Driving Instruction"], ...o }), /18 and over/);
    await refused(draft({ category_id: cat["Driving Instruction"], ...o }, ID.ADMIN), /18 and over/);
  }
  await refused(fn("hub_save_category", ID.ADMIN, cat["Driving Instruction"], { name: "Driving Instruction", icon: "🚗", min_age: 16, requirements: "", active: true }), /18 and over/);
  assert.ok(await rejects(db, "service", "update hub_categories set min_age = 10 where is_driving"));
  const hub = await live({ category_id: cat["Driving Instruction"], audience: "adults" });
  for (const child of [ID.S2, YOUNG]) {
    assert.equal((await fn<unknown[]>("hub_browse", child)).length, 0);
    assert.equal((await view(child, hub))?.not_for_your_age, true);
    await refused(join(child, hub, true), /age group/);
  }
  await refused(join(ID.S1, hub), /requirements/);
  assert.equal(await join(ID.S1, hub, true), "active");
});

test("people see only what is for their age", async () => {
  await live({ audience: "children", title: "Kids" });
  await live({ audience: "teenagers", title: "Teens" });
  await live({ audience: "adults", title: "Grown-ups" });
  await live({ audience: "custom", min_age: 30, max_age: null, title: "Over 30" });
  await live({ audience: "all", title: "Everyone" });
  const seen = async (u: string) => (await fn<{ title: string }[]>("hub_browse", u)).map((h) => h.title).sort();
  assert.deepEqual(await seen(YOUNG), ["Everyone", "Kids"]);
  assert.deepEqual(await seen(ID.S2), ["Everyone", "Teens"]);
  assert.deepEqual(await seen(ID.S1), ["Everyone", "Grown-ups", "Over 30"]);
  for (const locked of [ID.S3, ID.S4, ID.S6]) assert.deepEqual(await seen(locked), []);
});

test("raising a category's youngest age applies at once to hubs already in it", async () => {
  const hub = await live({ category_id: cat["First Aid"] });
  const save = (min_age: number) => fn("hub_save_category", ID.ADMIN, cat["First Aid"], { name: "First Aid", icon: "⛑️", min_age, requirements: "", active: true });
  await save(18);
  try {
    await refused(join(ID.S2, hub), /age group/);
  } finally {
    await save(0);
  }
});

test("someone under 18 waits for their guardian, every time, and the organiser isn't told who they are", async () => {
  const hub = await live();
  assert.equal(await join(ID.S2, hub), "awaiting_guardian");
  assert.equal((await view(ID.S2, hub))?.access, false);
  const seen = await fn<{ awaiting_guardian: number; people: unknown[] }>("hub_manage_view", ID.T1, hub);
  assert.equal(seen.awaiting_guardian, 1);
  assert.deepEqual(seen.people, []);
  assert.equal(await fn("hub_consent_start", ID.S2, hub, "h1"), "g2@test.invalid");
  assert.equal(await fn("hub_consent_start", ID.S2, hub, "h2"), "g2@test.invalid");
  assert.equal(await fn("hub_consent_decide", "h1", "approved"), "expired", "a newer email replaces the older one");
  assert.equal((await fn<{ child: string }>("hub_consent_view", "h2")).child, "Student Two");
  assert.equal(await fn("hub_consent_decide", "h2", "approved"), "approved");
  assert.equal(await fn("hub_consent_decide", "h2", "declined"), "used");
  assert.equal((await view(ID.S2, hub))?.access, true);
  await fn("hub_leave", ID.S2, hub);
  assert.equal((await view(ID.S2, hub))?.access, false);
  assert.equal(await join(ID.S2, hub), "awaiting_guardian");
});

test("a guardian's no is final for the child, and a wrong or missing link does nothing", async () => {
  const hub = await live();
  await join(ID.S2, hub);
  assert.equal(await fn("hub_consent_decide", "nonsense", "approved"), "invalid");
  assert.equal(await guardianSays(ID.S2, hub, "declined"), "declined");
  await refused(join(ID.S2, hub), /said no/);
  await refused(fn("hub_decide_member", ID.T1, await memberId(ID.S2, hub), "allow_again"), /already changed/);
  assert.equal(await fn("hub_decide_member", ID.ADMIN, await memberId(ID.S2, hub), "allow_again"), "left");
});

test("no more than five guardian emails a day", async () => {
  const hub = await live();
  await join(ID.S2, hub);
  for (let i = 0; i < 5; i++) await fn("hub_consent_start", ID.S2, hub, `t${i}`);
  await refused(fn("hub_consent_start", ID.S2, hub, "t6"), /tomorrow/);
});

test("teachers and administrators don't join as members, and an unapproved account can't", async () => {
  const hub = await live();
  for (const who of [ID.T2, ID.ADMIN]) await refused(join(who, hub), /student accounts/);
  for (const who of [ID.S3, ID.S4, ID.S6]) await refused(join(who, hub), /setting up/);
});

// ---- Joining by the organiser's rules

test("approval first: the organiser accepts, declines or removes, and no one else can", async () => {
  const hub = await live({ join_mode: "approval" });
  assert.equal(await join(ID.S1, hub), "awaiting_organiser");
  assert.equal(await join(ID.S7, hub), "awaiting_organiser");
  const s1 = await memberId(ID.S1, hub);
  await refused(fn("hub_decide_member", ID.T2, s1, "accept"), /isn't available/);
  assert.equal(await fn("hub_decide_member", ID.T1, s1, "accept"), "active");
  assert.equal(await fn("hub_decide_member", ID.T1, await memberId(ID.S7, hub), "decline"), "declined");
  await refused(join(ID.S7, hub), /not accepted/);
  assert.equal(await fn("hub_decide_member", ID.T1, s1, "remove"), "removed");
  assert.equal((await view(ID.S1, hub))?.access, false);
  await refused(join(ID.S1, hub), /not accepted/);
  await fn("hub_decide_member", ID.T1, s1, "allow_again");
  assert.equal(await join(ID.S1, hub), "awaiting_organiser");
});

test("a full hub takes nobody else", async () => {
  const hub = await live({ capacity: 2 });
  await join(ID.S1, hub);
  await join(ID.S2, hub); // waiting for the guardian holds a place
  await refused(join(ID.S7, hub), /full/);
  await fn("hub_leave", ID.S1, hub);
  assert.equal(await join(ID.S7, hub), "active");
});

// ---- Privacy

test("sessions, files and messages are only for members, and members see short names", async () => {
  const hub = await live();
  await fn("hub_save_session", ID.T1, hub, null, { title: "First meeting", starts_at: new Date(Date.now() + 864e5).toISOString(), duration_minutes: 60, place: "", meeting_url: "https://meet.example/abc", notes: "" });
  await fn("hub_add_material", ID.T1, hub, { title: "Notes", storage_path: `${hub}/notes.pdf`, file_type: "application/pdf", file_size: 10 });
  await refused(fn("hub_add_material", ID.T1, hub, { title: "Not mine", storage_path: `${ID.L1}/x.pdf` }), /belong/);
  await join(ID.S1, hub);
  await join(ID.S2, hub);
  await guardianSays(ID.S2, hub);
  await fn("hub_write_post", ID.S2, hub, "Hello all");
  await refused(fn("hub_write_post", ID.S7, hub, "Let me in"), /can't write/);
  const outside = await view(ID.S7, hub);
  for (const key of ["sessions", "materials", "posts"]) assert.ok(!(key in outside!), key);
  assert.ok(!JSON.stringify(outside).includes("meet.example"));
  const inside = await view(ID.S1, hub);
  assert.equal(inside!.sessions!.length, 1);
  assert.equal(inside!.posts![0].author, "Student", "an under-18's surname stays private");
  assert.ok(!("people" in inside!));
  await fn("hub_write_post", ID.S1, hub, "Hi");
  assert.equal((await view(ID.S2, hub))!.posts![0].author, "Student O.");
});

test("the organiser sees names and where people are in joining, never contact details, ages or guardians", async () => {
  const hub = await live();
  await join(ID.S2, hub);
  await guardianSays(ID.S2, hub);
  const people = (await fn<{ people: object[]; events: unknown }>("hub_manage_view", ID.T1, hub));
  assert.deepEqual(Object.keys(people.people[0]).sort(), ["at", "delivery", "id", "message_id", "name", "paid_up", "status", "under_18"]);
  assert.ok((people.people as { message_id: unknown }[]).every((p) => p.message_id === null), "no way to write first to an under-18");
  assert.ok(!/test\.invalid|2012/.test(JSON.stringify(people)));
  assert.equal(people.events, null, "the record of who did what is for administrators");
});

test("the shared link shows the offering and nothing private", async () => {
  const hub = await live({ area: "Westlands, Nairobi", capacity: 20 });
  await join(ID.S1, hub);
  const shown = await fn<Record<string, unknown>>("hub_public", hub);
  assert.equal(shown.title, FORM.title);
  for (const key of ["schedule", "area", "members", "capacity", "people", "posts", "sessions", "materials", "status"]) assert.ok(!(key in shown), key);
  assert.ok(!/Student|Westlands|Saturdays/.test(JSON.stringify(shown)));
  await fn("hub_review", ID.ADMIN, hub, "suspend", "Checking");
  assert.equal(await fn("hub_public", hub), null);
});

test("announcements only: members read, the organiser writes", async () => {
  const hub = await live({ discussion: "organiser" });
  await join(ID.S1, hub);
  await refused(fn("hub_write_post", ID.S1, hub, "Hi"), /can't write/);
  await fn("hub_write_post", ID.T1, hub, "Welcome");
  assert.equal((await view(ID.S1, hub))!.posts!.length, 1);
});

// ---- Reports

test("a reported message in a group with under-18s is hidden until an administrator decides", async () => {
  const hub = await live();
  await join(ID.S1, hub);
  await join(ID.S7, hub);
  const post = await fn<string>("hub_write_post", ID.S7, hub, "Something bad");
  await refused(fn("hub_report", ID.S5, hub, post, "bullying", ""), /isn't available/);
  await fn("hub_report", ID.S1, hub, post, "bullying", "Please look");
  assert.equal((await view(ID.S1, hub))!.posts!.length, 0);
  const seen = await fn<{ reports: { id: string; reporter: string; post: string }[] }>("hub_admin_overview", ID.ADMIN);
  assert.equal(seen.reports[0].post, "Something bad");
  assert.ok(!JSON.stringify(await fn("hub_manage_view", ID.T1, hub)).includes("Please look"), "the organiser never sees the report");
  await refused(fn("hub_admin_overview", ID.T1), /Administrator/);
  await refused(fn("hub_resolve_report", ID.T1, seen.reports[0].id, "no_action"), /Administrator/);
  await fn("hub_remove_post", ID.S7, post); // the author can't destroy the evidence
  assert.equal((await db.query("select 1 from hub_posts where id = $1", [post])).rows.length, 1);
  await fn("hub_resolve_report", ID.ADMIN, seen.reports[0].id, "post_removed");
  assert.equal((await fn<{ reports: unknown[] }>("hub_admin_overview", ID.ADMIN)).reports.length, 0);
});

test("suspending shuts everyone out except administrators", async () => {
  const hub = await live();
  await join(ID.S1, hub);
  await fn("hub_report", ID.S1, hub, null, "safety", "Worried");
  const [report] = (await fn<{ reports: { id: string }[] }>("hub_admin_overview", ID.ADMIN)).reports;
  await fn("hub_resolve_report", ID.ADMIN, report.id, "hub_suspended");
  assert.equal(await view(ID.S1, hub), null);
  assert.equal((await fn<unknown[]>("hub_mine", ID.S1)).length, 0);
  await refused(fn("hub_save", ID.T1, hub, input()), /suspended/);
  await refused(fn("hub_write_post", ID.T1, hub, "Hello"), /can't write/);
  assert.equal(await fn("hub_review", ID.ADMIN, hub, "restore", null), "published");
  assert.equal((await view(ID.S1, hub))?.access, true);
});

// ---- Paying

const PAID = { price: 1000, billing: "month" };
async function pay(user: string, hub: string, teacher: string = ID.T1, amount = 1000) {
  // As the payment route does it: from the person's own session, leaving an earlier enrolment as it is.
  await as(db, { id: user }, () => db.query(
    "insert into subscriptions (student_id, hub_id, teacher_id, status) values ($1, $2, $3, 'pending_payment') on conflict (student_id, hub_id) do nothing", [user, hub, teacher]));
  const sub = await db.query<{ id: string }>("select id from subscriptions where student_id = $1 and hub_id = $2", [user, hub]);
  const p = await db.query<{ id: string }>(
    `insert into payment_transactions (subscription_id, student_id, teacher_id, amount, provider, status) values ($1, $2, $3, $4, 'mpesa', 'pending') returning id`,
    [sub.rows[0].id, user, teacher, amount]);
  return { sub: sub.rows[0].id, done: await completeVerified(db, p.rows[0].id, { callbackAmount: amount }) };
}

test("a paid hub opens only after a verified payment, split 70/30 into the existing wallets", async () => {
  const hub = await live(PAID);
  assert.equal(await join(ID.S1, hub), "awaiting_payment");
  assert.equal((await view(ID.S1, hub))?.access, false);
  assert.equal((await fn<{ price: number }>("hub_payment_item", ID.S1, hub)).price, 1000);
  const { done, sub } = await pay(ID.S1, hub);
  assert.ok(done.ok, JSON.stringify(done));
  const w = await wallets(db);
  assert.equal(w.teacher(ID.T1), 700);
  assert.equal(w.platform, 300);
  assert.equal((await view(ID.S1, hub))?.access, true);
  const days = await db.query<{ d: number }>("select round(extract(epoch from current_period_end - now()) / 86400)::int d from subscriptions where id = $1", [sub]);
  assert.equal(days.rows[0].d, 30);
});

test("when the month ends the hub closes for them until they pay again; nothing is taken automatically", async () => {
  const hub = await live(PAID);
  await join(ID.S1, hub);
  const { sub } = await pay(ID.S1, hub);
  await db.exec(`set session_replication_role = replica; update subscriptions set current_period_end = now() - interval '1 minute' where id = '${sub}'; reset session_replication_role;`);
  const seen = await view(ID.S1, hub);
  assert.deepEqual([seen?.access, seen?.expired], [false, true]);
  assert.ok((await pay(ID.S1, hub)).done.ok);
  assert.equal((await view(ID.S1, hub))?.access, true);
});

test("nobody can pay before joining, or give themselves a paid place", async () => {
  const hub = await live(PAID);
  const svc = attemptOn(db);
  const add = (user: string, status: string, teacher: string = ID.T1) => svc({ id: user }, "insert into subscriptions (student_id, hub_id, teacher_id, status) values ($1, $2, $3, $4)", [user, hub, teacher, status]);
  assert.ok(raised(await add(ID.S1, "pending_payment"), /has not joined/));
  await refused(fn("hub_payment_item", ID.S1, hub), /can't pay/);
  await join(ID.S1, hub);
  assert.ok(!(await add(ID.S1, "active")).ok);
  assert.ok(raised(await add(ID.S1, "pending_payment", ID.T2), /does not match/));
  assert.ok((await add(ID.S1, "pending_payment")).ok);
  assert.ok(raised(await svc("service", "update subscriptions set status = 'active' where hub_id = $1", [hub]), /must be paid/));
  await svc({ id: ID.S1 }, "update subscriptions set status = 'active' where hub_id = $1", [hub]);
  assert.equal((await view(ID.S1, hub))?.access, false);
});

test("an under-18 can't pay until the guardian agrees; a payment that lands after leaving needs a new yes", async () => {
  const hub = await live(PAID);
  await join(ID.S2, hub);
  await refused(fn("hub_payment_item", ID.S2, hub), /can't pay/);
  await guardianSays(ID.S2, hub);
  assert.ok(await fn("hub_payment_item", ID.S2, hub));
  await as(db, { id: ID.S2 }, () => db.query("insert into subscriptions (student_id, hub_id, teacher_id, status) values ($1, $2, $3, 'pending_payment')", [ID.S2, hub, ID.T1]));
  await fn("hub_leave", ID.S2, hub);
  const sub = (await db.query<{ id: string }>("select id from subscriptions where hub_id = $1", [hub])).rows[0].id;
  const p = (await db.query<{ id: string }>("insert into payment_transactions (subscription_id, student_id, teacher_id, amount, provider, status) values ($1, $2, $3, 1000, 'mpesa', 'pending') returning id", [sub, ID.S2, ID.T1])).rows[0].id;
  assert.ok((await completeVerified(db, p, { callbackAmount: 1000 })).ok);
  assert.equal((await view(ID.S2, hub))?.member_status, "awaiting_guardian");
  assert.equal((await view(ID.S2, hub))?.access, false);
  await guardianSays(ID.S2, hub);
  assert.equal((await view(ID.S2, hub))?.access, true, "the payment still counts");
});

test("people who joined free stay free when a price is added", async () => {
  const hub = await live();
  await join(ID.S1, hub);
  await fn("hub_save", ID.T1, hub, input(PAID));
  assert.equal((await view(ID.S1, hub))?.access, true);
  assert.equal(await join(ID.S7, hub), "awaiting_payment");
  await fn("hub_save", ID.T1, hub, input());
  assert.equal((await view(ID.S7, hub))?.access, true);
});

test("members and the organiser can use private messages, as in activities, but progress and revision stay closed", async () => {
  const hub = await live(PAID);
  await join(ID.S7, hub);
  assert.equal(await fn("messaging_relationship", ID.S7, ID.T1), false, "not before they are in");
  assert.ok((await pay(ID.S7, hub)).done.ok);
  assert.equal(await fn("messaging_relationship", ID.S7, ID.T1), true);
  assert.equal(await fn("messaging_relationship", ID.S7, ID.T2), false, "only their own organiser");
  assert.equal(await fn("messaging_active_subscription", ID.S7, ID.T1, ID.A1), false, "never counts as an activity");
  const free = await live();
  await join(ID.S2, free);
  assert.equal(await fn("messaging_relationship", ID.S2, ID.T1), false, "not before the guardian's yes");
  await guardianSays(ID.S2, free);
  const chat = await fn<string>("start_conversation_as_student", ID.S2, ID.T1);
  assert.equal(await fn("messaging_can_send", ID.T1, chat), "awaiting_student", "a coach never writes first to an under-18");
  await fn("hub_leave", ID.S2, free);
  assert.equal(await fn("messaging_can_send", ID.S2, chat), "closed");
  assert.equal(await fn("revision_teaches", ID.T1, ID.S7), false);
  assert.equal((await db.query("select * from progress_roster($1) where student_id = $2", [ID.T1, ID.S7])).rows.length, 0);
});

test("activities and lessons are still paid for and joined as before", async () => {
  const svc = attemptOn(db);
  await db.exec(`update activities set price = 0, billing = 'free' where id = '${ID.A2}'`);
  assert.ok((await svc("service", "insert into subscriptions (student_id, activity_id, teacher_id, status) values ($1, $2, $3, 'active')", [ID.S7, ID.A2, ID.T4])).ok);
  assert.ok(raised(await svc("service", "insert into subscriptions (student_id, activity_id, lesson_id, teacher_id, status) values ($1, $2, $3, $4, 'pending_payment')", [ID.S7, ID.A1, ID.L1, ID.T2]), /one_parent/));
  assert.ok(raised(await svc("service", "insert into subscriptions (student_id, teacher_id, status) values ($1, $2, 'pending_payment')", [ID.S7, ID.T2]), /one_parent/));
});

// ---- Live classes

test("a session can be held as a live class, which follows it and is never seen by outsiders", async () => {
  const hub = await live();
  const s = { title: "Live baking", starts_at: "2027-03-01T10:00:00Z", duration_minutes: 60, place: "", meeting_url: "", notes: "" };
  const id = await fn<string>("hub_save_session", ID.T1, hub, null, { ...s, live: true });
  const row = async () => (await db.query<{ kind: string; teacher_id: string; duration_minutes: number }>("select kind, teacher_id, duration_minutes from live_sessions where hub_id = $1", [hub])).rows;
  assert.deepEqual(await row(), [{ kind: "hub", teacher_id: ID.T1, duration_minutes: 60 }]);
  await fn("hub_save_session", ID.T1, hub, id, { ...s, duration_minutes: 90, live: true });
  assert.equal((await row())[0].duration_minutes, 90);
  for (const who of [ID.S1, ID.S7, ID.T2]) assert.equal((await as(db, { id: who }, () => db.query("select id from live_sessions where hub_id is not null"))).rows.length, 0);
  await refused(fn("hub_save_session", ID.T1, hub, id, { ...s, duration_minutes: 300, live: true }), /240/);
  await db.query("update live_sessions set status = 'live' where hub_id = $1", [hub]);
  await refused(fn("hub_delete_session", ID.T1, hub, id), /End the live class/);
  await db.query("update live_sessions set status = 'scheduled' where hub_id = $1", [hub]);
  await fn("hub_delete_session", ID.T1, hub, id);
  assert.equal((await row()).length, 0);
  await refused(fn("hub_save_session", ID.ADMIN, await live({}, ID.ADMIN), null, { ...s, live: true }), /Only a coach/);
  assert.ok(await rejects(db, "service", "insert into live_sessions (kind, teacher_id, scheduled_at, duration_minutes) values ('hub', $1, now(), 60)", [ID.T1]));
});

// ---- Books and videos

const BOOK = { title: "Cooking for students", summary: "Forty cheap meals for one pan.", price: 800, billing: "one-time", rights: "yes" };
const printed = (o: object = {}) => live({ ...BOOK, category_id: cat["Printed Books"], outline: "Collect in Westlands, or I send it by parcel at your cost.", ...o });
async function digital(o: object = {}): Promise<string> {
  const id = await draft({ ...BOOK, category_id: cat["Digital Books"], ...o });
  await fn("hub_add_material", ID.T1, id, { title: "The book.pdf", storage_path: `${id}/book.pdf`, file_type: "application/pdf", file_size: 10 });
  await fn("hub_organiser_action", ID.T1, id, "submit");
  await fn("hub_review", ID.ADMIN, id, "approve", null);
  return id;
}
const BUYER = "Student One, 0700 000 000, Westlands";

test("only adult, approved sellers can list, and they must say the work is theirs to sell", async () => {
  const listing = { ...BOOK, category_id: cat["Digital Books"] };
  await refused(draft({ ...listing, rights: "" }), /allowed to sell/);
  await refused(draft({ ...listing, billing: "month" }), /one-time/);
  await refused(draft({ ...listing, category_id: cat["Printed Books"], outline: "" }), /collection or delivery/);
  await refused(draft(listing, ID.S1), /approved/);
  await db.exec(`update age_records set date_of_birth = '2012-01-01', consent_status = 'granted', guardian_email = 'x@test.invalid' where profile_id = '${ID.T1}'`);
  try {
    await refused(draft(listing), /Only adults can sell/);
    await refused(draft(PAID), /Only adults can sell/);
  } finally {
    await db.exec(`update age_records set date_of_birth = '1985-01-01', consent_status = 'not_required', guardian_email = null where profile_id = '${ID.T1}'`);
  }
});

test("a digital book opens only for people who paid, and is always a private file", async () => {
  const id = await draft({ ...BOOK, category_id: cat["Digital Books"] });
  await refused(fn("hub_organiser_action", ID.T1, id, "submit"), /upload the book/);
  await refused(fn("hub_add_material", ID.T1, id, { title: "Link", url: "https://files.example/book" }), /upload the file itself/);
  const book = await digital();
  await join(ID.S1, book);
  const before = await view(ID.S1, book);
  assert.ok(!before!.access && !("materials" in before!));
  assert.ok((await pay(ID.S1, book, ID.T1, 800)).done.ok);
  const after = await view(ID.S1, book);
  assert.equal(after!.materials!.length, 1);
  assert.equal(after!.paid_until, null, "bought once, kept");
  const w = await wallets(db);
  assert.deepEqual([w.teacher(ID.T1), w.platform], [560, 240], "the same split as activities");
  assert.equal(await fn("messaging_relationship", ID.S1, ID.T1), true);
  const file = (after!.materials![0] as { id: string }).id;
  await refused(fn("hub_delete_material", ID.T1, book, file), /People buy this file/);
  await refused(fn("hub_decide_member", ID.T1, await memberId(ID.S1, book), "remove"), /bought this/);
  await refused(fn("hub_leave", ID.S1, book), /already have this/);
  assert.ok(!("materials" in (await fn<object>("hub_public", book))));
});

test("under-18s can look at items for their age but never buy", async () => {
  const book = await digital();
  assert.equal((await fn<unknown[]>("hub_browse", ID.S2, "shop")).length, 1);
  await refused(join(ID.S2, book), /Only adults can buy/);
  await refused(fn("hub_payment_item", ID.S2, book), /can't pay/);
  assert.ok(raised(await attemptOn(db)({ id: ID.S2 }, "insert into subscriptions (student_id, hub_id, teacher_id, status) values ($1, $2, $3, 'pending_payment')", [ID.S2, book, ID.T1]), /has not joined/));
});

test("a printed book: the buyer says where, and only that seller and administrators see it, once it is paid for", async () => {
  const book = await printed({ capacity: 1 });
  await refused(join(ID.S1, book), /name, phone number/);
  assert.equal(await fn("hub_join", ID.S1, book, true, BUYER), "awaiting_payment");
  const people = async (who: string) => (await fn<{ people: { delivery: string | null }[] } | null>("hub_manage_view", who, book))?.people;
  assert.equal((await people(ID.T1))![0].delivery, null, "not before payment");
  await refused(fn("hub_join", ID.S7, book, true, BUYER), /sold out/);
  assert.ok((await pay(ID.S1, book, ID.T1, 800)).done.ok);
  assert.equal((await people(ID.T1))![0].delivery, BUYER);
  assert.equal((await people(ID.ADMIN))![0].delivery, BUYER);
  assert.equal(await people(ID.T2), undefined);
  assert.ok(!JSON.stringify([await view(ID.S7, book), await fn("hub_public", book)]).includes("0700"));
  await fn("hub_report", ID.S1, book, null, "not_received", "It never came");
  assert.equal((await fn<{ reports: { reason: string }[] }>("hub_admin_overview", ID.ADMIN)).reports[0].reason, "not_received");
});

test("the last copy goes to whoever pays first, and an unpaid order holds a copy for one day", async () => {
  const book = await printed({ capacity: 1 });
  await fn("hub_join", ID.S1, book, true, BUYER);
  await db.exec("set session_replication_role = replica; update hub_members set updated_at = now() - interval '2 days'; reset session_replication_role;");
  assert.equal(await fn("hub_join", ID.S7, book, true, BUYER), "awaiting_payment");
  assert.ok((await pay(ID.S7, book, ID.T1, 800)).done.ok);
  await refused(fn("hub_payment_item", ID.S1, book), /sold out/);
});

// ---- Closing an account, and undoing the migration

test("closing an account clears the person and their hubs, but keeps payment records", async () => {
  const free = await live();
  const paid = await live(PAID);
  await fn("hub_add_material", ID.T1, paid, { title: "File", storage_path: `${paid}/a.pdf`, file_type: "application/pdf", file_size: 1 });
  await join(ID.S1, paid);
  await pay(ID.S1, paid);
  assert.deepEqual(await fn("hub_remove_user", ID.T1), [`${paid}/a.pdf`]);
  assert.equal((await db.query("select 1 from hubs where id = $1", [free])).rows.length, 0);
  assert.deepEqual((await db.query("select status, description from hubs where id = $1", [paid])).rows, [{ status: "suspended", description: null }]);
  assert.equal((await db.query("select 1 from payment_transactions")).rows.length, 1);
  await fn("hub_remove_user", ID.S1);
  assert.equal((await db.query("select 1 from hub_members")).rows.length, 0);
});

test("the rollback refuses while payments exist, and otherwise puts everything back", async () => {
  const own = await createTestDb();
  await seedWorld(own);
  const sql = readFileSync("supabase/rollback/0042_hubs_and_communities_rollback.sql", "utf8");
  const shape = (d: PGlite) => d.query(`select table_name || '.' || column_name as x from information_schema.columns where table_schema = 'public'
    union all select conname || pg_get_constraintdef(oid) from pg_constraint where conrelid in ('subscriptions'::regclass, 'live_sessions'::regclass, 'video_streams'::regclass)
    union all select prosrc || proconfig::text || coalesce(proacl::text, '') from pg_proc where proname = 'messaging_active_subscription'
    union all select tgname from pg_trigger where tgrelid = 'subscriptions'::regclass and not tgisinternal
    union all select proname from pg_proc where pronamespace = 'public'::regnamespace order by 1`).then((r) => r.rows);
  const earlier = await createTestDb({ upTo: "0041_zzz" });
  await own.exec(sql);
  assert.deepEqual(await shape(own), await shape(earlier));
  const hub = await live(PAID);
  await join(ID.S1, hub);
  await pay(ID.S1, hub);
  await assert.rejects(db.exec(sql), /can't be undone/);
  await db.exec("rollback");
  assert.ok(await fn("hub_view", ID.S1, hub));
});
