// Hubs & Communities in the app: the forms, the real server actions, payment routes and guardian email, against the real
// database rules. Only Safaricom, file storage and the outgoing email are simulated.

import { after, before, beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { agesLabel, checkHub, checkSession, coverProblem, friendlyHubError, isMixedAges, reviewWarnings } from "../lib/hubs/rules";
import { sharedPath } from "../lib/share/rules";
import { createTestDb } from "./helpers/db";
import { fakeAdmin, fakeUserClient } from "./helpers/fake-admin";
import { nextReceipt, resetPayments, wallets } from "./helpers/payments";
import { ID, seedWorld } from "./helpers/seed";

const PHONE = "254700000000";
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const HUB = {
  categoryId: ID.A1, title: "Baking at home", summary: "Bread and cakes for complete beginners.", description: "Eight weeks of simple baking, one recipe at a time.",
  audience: "all", joinMode: "open", discussion: "members", meetingMode: "online", billing: "free",
};

describe("the forms", () => {
  const says = (o: Record<string, string>, pattern: RegExp) => {
    const r = checkHub(form({ ...HUB, ...o }));
    assert.ok(!r.ok && pattern.test(r.error), JSON.stringify([o, r]));
  };
  test("a complete form passes, and free means no price", () => {
    const r = checkHub(form({ ...HUB, price: "900" }));
    assert.ok(r.ok && r.values.price === 0 && r.values.capacity === null && r.values.min_age === null);
  });
  test("mistakes are explained", () => {
    says({ categoryId: "" }, /category/);
    says({ title: "ab" }, /title/);
    says({ summary: "short" }, /summary/);
    says({ audience: "babies" }, /who it is for/);
    says({ audience: "custom" }, /youngest/);
    says({ audience: "custom", minAge: "20", maxAge: "10" }, /oldest/);
    says({ billing: "month" }, /price/);
    says({ billing: "month", price: "99.5" }, /whole shillings/);
    says({ billing: "month", price: "250001" }, /250,000/);
    says({ billing: "lesson", price: "100" }, /pay/);
    says({ capacity: "1" }, /most people/);
    says({ kind: "shop", capacity: "0" }, /copies/);
  });
  test("a book or video needs no answers about joining or meeting", () => {
    const r = checkHub(form({ kind: "shop", categoryId: ID.A1, title: "My book", summary: HUB.summary, audience: "all", billing: "one-time", price: "500", capacity: "1", rights: "yes" }));
    assert.ok(r.ok && r.values.join_mode === "open" && r.values.discussion === "off" && r.values.capacity === 1 && r.values.rights === "yes");
    assert.deepEqual(reviewWarnings({ title: "KCSE maths", summary: "x", description: null, driving: false, min_age: 0, max_age: null, kind: "shop" }).length, 1);
  });
  test("sessions need a time, and meeting links must be secure", () => {
    const good = { title: "First", startsAt: "2027-02-01T10:00:00+03:00", duration: "60" };
    assert.ok(!checkSession(form({ ...good, live: "yes", duration: "300" })).ok);
    const r = checkSession(form(good));
    assert.ok(r.ok && r.values.starts_at === "2027-02-01T07:00:00.000Z");
    for (const bad of [{ startsAt: "" }, { duration: "5" }, { meetingUrl: "http://x.example" }, { meetingUrl: "javascript:alert(1)" }] as Record<string, string>[]) assert.ok(!checkSession(form({ ...good, ...bad })).ok, JSON.stringify(bad));
  });
  test("ages, warnings and errors read clearly", () => {
    assert.deepEqual([[0, null], [18, null], [13, 17], [0, 12], [9, 9]].map(([min_age, max_age]) => agesLabel({ min_age: min_age!, max_age })), ["All ages", "Ages 18 and over", "Ages 13–17", "Up to age 12", "Age 9"]);
    const h = { title: "Learner's licence class", summary: "Form 2 maths too", description: null, driving: false, min_age: 0, max_age: null };
    assert.equal(reviewWarnings(h).length, 3);
    assert.deepEqual(reviewWarnings({ ...h, title: "Chess", summary: "For fun", min_age: 13, max_age: 17 }), []);
    assert.ok(isMixedAges({ min_age: 13, max_age: 20 }) && !isMixedAges({ min_age: 18, max_age: null }));
    assert.equal(friendlyHubError("hubs:Sorry, this is full."), "Sorry, this is full.");
    assert.doesNotMatch(friendlyHubError('relation "hubs" does not exist'), /relation/);
    assert.ok(coverProblem({ name: "a.gif", size: 1 }) && coverProblem({ name: "a.png", size: 4e6 }) && !coverProblem({ name: "a.PNG", size: 10 }));
  });
});

let db: PGlite;
import * as nextServer from "next/server";
let visitor: string | null = null;
const prompts: string[] = [];
let mails: { to: string; text: string; html?: string }[] = [];
let mailWorks = true;
const stored = new Map<string, number>();
let actions: typeof import("../lib/hubs/actions");
let service: typeof import("../lib/hubs/service");
let decideHubConsent: (f: FormData) => Promise<void>;
let stkPush: (r: Request) => Promise<Response>;
let callback: (r: Request, c: { params: Promise<{ secret: string }> }) => Promise<Response>;
let wentTo = "";
const realFetch = globalThis.fetch;
const category: Record<string, string> = {};

const admin = () =>
  Object.assign(fakeAdmin(db), {
    storage: {
      from: (bucket: string) => {
        assert.equal(bucket, "hub-files");
        return {
          createSignedUploadUrl: async (path: string) => ({ data: { path, token: "upload-token" }, error: null }),
          createSignedUrls: async (paths: string[]) => ({ data: paths.map((path) => ({ path, signedUrl: stored.has(path) ? `https://files.invalid/${path}` : null })), error: null }),
          list: async (folder: string, o: { search: string }) => ({ data: [...stored].filter(([p]) => p === `${folder}/${o.search}`).map(([p, size]) => ({ name: p.split("/")[1], metadata: { size } })), error: null }),
          remove: async (paths: string[]) => (paths.forEach((p) => stored.delete(p)), { error: null }),
        };
      },
    },
  }) as unknown as import("../lib/hubs/service").Admin;

async function as<T>(who: string | null, run: () => Promise<T>): Promise<T> {
  visitor = who;
  try {
    return await run();
  } finally {
    visitor = null;
  }
}
async function live(o: Record<string, string> = {}): Promise<string> {
  const made = await as(ID.T1, () => actions.saveHubForm(null, form({ ...HUB, categoryId: category["Cooking & Baking"], ...o })));
  assert.ok(made.ok, JSON.stringify(made));
  assert.ok((await as(ID.T1, () => actions.hubAction(made.id, "submit"))).ok);
  assert.ok((await as(ID.ADMIN, () => actions.reviewHub(made.id, "approve", ""))).ok);
  return made.id;
}
const view = async (who: string, hub: string) => {
  const v = await service.viewHub(admin(), who, hub);
  assert.ok(v && !v.not_for_your_age);
  return v;
};

before(async () => {
  Object.assign(process.env, {
    MPESA_ENV: "sandbox", MPESA_CONSUMER_KEY: "test", MPESA_CONSUMER_SECRET: "test", MPESA_SHORTCODE: "174379", MPESA_PASSKEY: "test",
    MPESA_CALLBACK_SECRET: "test-callback-secret", MPESA_CALLBACK_URL: "https://example.invalid/api/mpesa/callback/test-callback-secret",
  });
  mock.method(console, "error", () => {});
  mock.module("next/server", { namedExports: { ...nextServer, after: () => {} } });
  mock.module("next/cache", { namedExports: { revalidatePath: () => {} } });
  mock.module("next/navigation", { namedExports: { redirect: (to: string) => { wentTo = to; }, notFound: () => { throw new Error("not found"); } } });
  mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => fakeUserClient(db, visitor) } });
  mock.module("@/lib/supabase/admin", { namedExports: { createAdminClient: () => admin() } });
  mock.module("@/lib/mailer", { namedExports: { isMailerConfigured: () => true, sendMail: async (m: (typeof mails)[number]) => { if (!mailWorks) throw new Error("smtp down"); mails.push(m); } } });
  actions = await import("../lib/hubs/actions");
  service = await import("../lib/hubs/service");
  ({ decideHubConsent } = await import("../app/guardian/hub/actions"));
  ({ POST: stkPush } = await import("../app/api/mpesa/stkpush/route"));
  ({ POST: callback } = (await import("../app/api/mpesa/callback/[secret]/route")) as unknown as { POST: typeof callback });
  globalThis.fetch = (async (input: unknown) => {
    const reply = (body: unknown) => new Response(JSON.stringify(body));
    if (String(input).includes("/oauth/")) return reply({ access_token: "test" });
    prompts.push(`hub-co-${prompts.length + 1}`);
    return reply({ ResponseCode: "0", CheckoutRequestID: prompts.at(-1), MerchantRequestID: `hub-mr-${prompts.length}` });
  }) as typeof fetch;
  db = await createTestDb();
  await seedWorld(db);
  await db.query("insert into platform_settings (key, value) values ('payments_enabled', 'true') on conflict (key) do update set value = 'true'");
  for (const c of (await db.query<{ id: string; name: string }>("select id, name from hub_categories")).rows) category[c.name] = c.id;
});
after(() => {
  globalThis.fetch = realFetch;
});
beforeEach(async () => {
  await resetPayments(db);
  await db.exec("delete from hubs; delete from auth_rate_limits");
  mails = [];
  mailWorks = true;
  stored.clear();
});

describe("joining", () => {
  test("nobody signed out, or acting on nonsense ids, gets anywhere", async () => {
    const hub = await live();
    assert.deepEqual(await as(null, () => actions.joinHub(hub, true)), { ok: false, message: "Please sign in again." });
    assert.ok(!(await as(ID.S1, () => actions.joinHub("1 or 1=1", true))).ok);
    assert.ok(!(await as(ID.S1, () => actions.saveHubForm(null, form({ ...HUB, categoryId: category["Life Skills"] })))).ok);
    assert.ok(!(await as(ID.T1, () => actions.reviewHub(hub, "suspend", "x"))).ok);
  });

  test("an adult joins at once; the guardian of an under-18 is emailed and decides with a button", async () => {
    const hub = await live();
    assert.deepEqual(await as(ID.S1, () => actions.joinHub(hub, false)), { ok: true, status: "active" });
    assert.equal(mails.length, 0);
    assert.deepEqual(await as(ID.S2, () => actions.joinHub(hub, false)), { ok: true, status: "awaiting_guardian" });
    assert.equal(mails[0].to, "g2@test.invalid");
    const token = /\/guardian\/hub\?token=([\w-]+)/.exec(mails[0].text)![1];
    assert.equal((await db.query("select 1 from hub_consents where token_hash = $1", [token])).rows.length, 0, "only a hash is kept");
    assert.equal((await view(ID.S2, hub)).access, false, "sending the email approves nothing");
    await decideHubConsent(form({ token: "made-up", decision: "approved" }));
    assert.equal(wentTo, "/guardian/done?r=invalid");
    await decideHubConsent(form({ token, decision: "approved" }));
    assert.equal(wentTo, "/guardian/done?r=hub-approved");
    assert.equal((await view(ID.S2, hub)).access, true);
  });

  test("a title can't add anything to the guardian's email", async () => {
    const hub = await live({ title: '<a href="https://evil.example">Click</a>' });
    await as(ID.S2, () => actions.joinHub(hub, false));
    assert.ok(!mails[0].html!.includes("<a href=\"https://evil"));
  });

  test("when the email fails the request waits, says so and can be sent again", async () => {
    const hub = await live();
    mailWorks = false;
    const r = await as(ID.S2, () => actions.joinHub(hub, false));
    assert.ok(r.ok && /couldn't send/.test(r.note ?? ""));
    assert.equal((await view(ID.S2, hub)).guardian_emailed, false);
    mailWorks = true;
    const again = await as(ID.S2, () => actions.resendGuardianEmail(hub));
    assert.ok(again.ok && again.sentTo !== "g2@test.invalid", "the address is masked");
  });

  test("a guardian gets at most five emails a day, even if the child cancels and asks again", async () => {
    const hub = await live();
    for (let i = 0; i < 8; i++) {
      const r = await as(ID.S2, () => actions.joinHub(hub, false));
      assert.ok(r.ok && r.status === "awaiting_guardian");
      assert.equal(!!r.note, i >= 5, `ask ${i + 1}: ${r.note}`);
      if (r.note) assert.match(r.note, /tomorrow/);
      if (i < 7) assert.ok((await as(ID.S2, () => actions.leaveHub(hub))).ok);
    }
    assert.equal(mails.length, 5);
    assert.equal((await view(ID.S2, hub)).guardian_emailed, false, "the page doesn't say that an email went out");
  });
});

describe("what members share", () => {
  test("phone numbers and emails are taken out of messages", async () => {
    const hub = await live();
    await as(ID.S1, () => actions.joinHub(hub, false));
    assert.ok((await as(ID.S1, () => actions.postInHub(hub, "Call me on 0712 345 678 or me@example.com"))).ok);
    const [post] = (await view(ID.S1, hub)).posts!;
    assert.doesNotMatch(post.body, /712|example\.com/);
    assert.ok(!(await as(ID.S7, () => actions.postInHub(hub, "Hello"))).ok);
    assert.ok((await as(ID.S1, () => actions.removePost(post.id))).ok);
  });

  test("files: only the organiser uploads, what arrived is checked, and only members get a link", async () => {
    const hub = await live();
    const pdf = { name: "Recipe one.pdf", size: 100, type: "application/pdf" };
    assert.ok(!(await as(ID.T2, () => actions.prepareHubUpload(hub, "material", pdf))).ok);
    assert.ok(!(await as(ID.T1, () => actions.prepareHubUpload(hub, "material", { name: "x.exe", size: 5 }))).ok);
    const start = await as(ID.T1, () => actions.prepareHubUpload(hub, "material", pdf));
    assert.ok(start.ok && start.path.startsWith(`${hub}/`));
    assert.ok(!(await as(ID.T1, () => actions.finishHubUpload(hub, "material", start.path, pdf))).ok, "nothing arrived yet");
    stored.set(start.path, 60 * 1024 * 1024);
    assert.ok(!(await as(ID.T1, () => actions.finishHubUpload(hub, "material", start.path, pdf))).ok, "its real size counts");
    assert.equal(stored.size, 0);
    stored.set(start.path, 100);
    stored.set(`${ID.L1}/other.pdf`, 100);
    assert.ok(!(await as(ID.T1, () => actions.finishHubUpload(hub, "material", `${ID.L1}/other.pdf`, pdf))).ok, "not from another folder");
    assert.ok((await as(ID.T1, () => actions.finishHubUpload(hub, "material", start.path, pdf))).ok);
    assert.equal((await view(ID.S1, hub)).materials, undefined);
    await as(ID.S1, () => actions.joinHub(hub, false));
    const [file] = (await view(ID.S1, hub)).materials!;
    assert.match(file.url!, /^https:\/\/files\.invalid\//);
    assert.ok((await as(ID.T1, () => actions.removeMaterial(hub, file.id))).ok);
    assert.ok(!stored.has(start.path));
    assert.ok(!(await as(ID.T1, () => actions.addLink(hub, "Bad", "javascript:alert(1)"))).ok);
  });
});

describe("paying", () => {
  const pay = async (who: string, body: object) => {
    const res = await as(who, () => stkPush(new Request("https://x.invalid", { method: "POST", body: JSON.stringify({ phoneNumber: PHONE, ...body }) })));
    return { status: res.status, body: (await res.json()) as { error?: string; transactionId?: string } };
  };
  const confirm = async (transaction: string, amount: number) => {
    const { rows: [t] } = await db.query<{ checkout_request_id: string; merchant_request_id: string }>("select checkout_request_id, merchant_request_id from payment_transactions where id = $1", [transaction]);
    return callback(
      new Request("https://x.invalid", { method: "POST", body: JSON.stringify({ Body: { stkCallback: { MerchantRequestID: t.merchant_request_id, CheckoutRequestID: t.checkout_request_id, ResultCode: 0, ResultDesc: "ok",
        CallbackMetadata: { Item: [{ Name: "Amount", Value: amount }, { Name: "MpesaReceiptNumber", Value: nextReceipt() }, { Name: "TransactionDate", Value: 20270101120000 }, { Name: "PhoneNumber", Value: Number(PHONE) }] } } } }) }),
      { params: Promise.resolve({ secret: "test-callback-secret" }) },
    );
  };

  test("the existing M-Pesa route takes the payment, once it is allowed, and the money is split as usual", async () => {
    const hub = await live({ billing: "month", price: "1000" });
    assert.match((await pay(ID.S1, { hubId: hub })).body.error!, /Join first/);
    assert.match((await pay(ID.S1, { hubId: "nonsense" })).body.error!, /not found/);
    assert.equal((await pay(ID.S1, { hubId: hub, activityId: ID.A1 })).status, 400);
    assert.deepEqual(await as(ID.S1, () => actions.joinHub(hub, false)), { ok: true, status: "awaiting_payment" });
    const started = await pay(ID.S1, { hubId: hub, price: 1, amount: 1 });
    assert.ok(started.body.transactionId, JSON.stringify(started));
    assert.equal((await db.query<{ a: string }>("select amount::text a from payment_transactions")).rows[0].a, "1000.00");
    assert.equal((await view(ID.S1, hub)).access, false, "asking for the PIN opens nothing");
    assert.equal((await view(ID.S1, hub)).open_payment?.status, "pending");
    await confirm(started.body.transactionId!, 1000);
    assert.equal((await view(ID.S1, hub)).access, true);
    const w = await wallets(db);
    assert.deepEqual([w.teacher(ID.T1), w.platform], [700, 300]);
    assert.equal((await pay(ID.S1, { hubId: hub })).status, 404, "nobody pays twice");
    const list = await service.getActiveHubs(admin() as never, ID.S1);
    assert.ok(list.some((e) => e.href === `/student/hubs/${hub}` && e.title === HUB.title));
  });

  test("a video for sale: an adult pays with M-Pesa and can then open it, and nobody else can", async () => {
    const made = await as(ID.T1, () => actions.saveHubForm(null, form({ kind: "shop", categoryId: category["Videos"], title: "Karate at home", summary: "Ten short lessons to follow.", description: HUB.description, audience: "all", billing: "one-time", price: "600", rights: "yes" })));
    assert.ok(made.ok, JSON.stringify(made));
    assert.ok(!(await as(ID.T1, () => actions.hubAction(made.id, "submit"))).ok, "no file yet");
    const video = { name: "Lesson one.mp4", size: 100, type: "video/mp4" };
    const start = await as(ID.T1, () => actions.prepareHubUpload(made.id, "material", video));
    assert.ok(start.ok);
    stored.set(start.path, 100);
    assert.ok((await as(ID.T1, () => actions.finishHubUpload(made.id, "material", start.path, video))).ok);
    assert.ok((await as(ID.T1, () => actions.hubAction(made.id, "submit"))).ok);
    assert.ok((await as(ID.ADMIN, () => actions.reviewHub(made.id, "approve", ""))).ok);
    const child = await as(ID.S2, () => actions.joinHub(made.id, false));
    assert.ok(!child.ok && /Only adults can buy/.test(child.message));
    assert.match((await pay(ID.S2, { hubId: made.id })).body.error!, /can't pay/);
    await as(ID.S1, () => actions.joinHub(made.id, false));
    assert.doesNotMatch(JSON.stringify(await view(ID.S1, made.id)), /files\.invalid/);
    const started = await pay(ID.S1, { hubId: made.id });
    await confirm(started.body.transactionId!, 600);
    assert.match((await view(ID.S1, made.id)).materials![0].url!, /^https:\/\/files\.invalid\//);
    assert.doesNotMatch(JSON.stringify([await view(ID.S7, made.id), await service.getPublicHub(admin(), made.id)]), /files\.invalid|Lesson one/);
    const w = await wallets(db);
    assert.deepEqual([w.teacher(ID.T1), w.platform], [420, 180]);
    assert.equal((await pay(ID.S1, { hubId: made.id })).status, 404, "nobody pays twice");
  });

  test("a free hub takes no money, and an under-18 can't pay before the guardian's yes", async () => {
    const free = await live();
    await as(ID.S1, () => actions.joinHub(free, false));
    assert.ok((await pay(ID.S1, { hubId: free })).body.error);
    const paid = await live({ billing: "one-time", price: "500" });
    await as(ID.S2, () => actions.joinHub(paid, false));
    assert.match((await pay(ID.S2, { hubId: paid })).body.error!, /approval/);
  });

  test("a fault in the database is never shown to the person paying", async () => {
    const hub = await live({ billing: "month", price: "1000" });
    await as(ID.S1, () => actions.joinHub(hub, false));
    await db.exec("alter function hub_payment_item(uuid, uuid) rename to hub_payment_item_gone");
    try {
      assert.equal((await pay(ID.S1, { hubId: hub })).body.error, "Something went wrong. Please try again.");
    } finally {
      await db.exec("alter function hub_payment_item_gone(uuid, uuid) rename to hub_payment_item");
    }
  });
});

describe("live classes", () => {
  test("only people in the hub get into its live class", async () => {
    const live1 = await import("../lib/live/actions");
    const hub = await live();
    assert.ok((await as(ID.T1, () => actions.saveSessionForm(hub, null, form({ title: "Live", startsAt: "2027-02-01T10:00:00+03:00", duration: "60", live: "yes" })))).ok);
    const { rows: [s] } = await db.query<{ id: string }>("update live_sessions set status = 'live', room_name = 'r', started_at = now() where hub_id = $1 returning id", [hub]);
    process.env.DAILY_API_KEY = "test";
    process.env.DAILY_DOMAIN = "test";
    const why = async (who: string) => {
      const r = await as(who, () => live1.joinLiveSession(s.id));
      return r.ok ? "in" : r.message;
    };
    assert.match(await why(ID.S1), /Join this group/);
    assert.match(await why(ID.T2), /only host your own/);
    await as(ID.S1, () => actions.joinHub(hub, false));
    assert.doesNotMatch(await why(ID.S1), /Join this group/);
    assert.equal(await service.hubLiveClass(admin(), ID.S7, s.id), null);
    assert.equal((await service.hubLiveClass(admin(), ID.S1, s.id))?.id, s.id);
  });
});

describe("the shared page", () => {
  test("contact details and links typed into the text are hidden, and nothing private is there", async () => {
    const hub = await live({ description: "Write to me@example.com or 0712345678, or see https://chat.example/join-us today.", area: "Kilimani", schedule: "Mondays" });
    await as(ID.S1, () => actions.joinHub(hub, false));
    const shown = JSON.stringify(await service.getPublicHub(admin(), hub));
    assert.doesNotMatch(shown, /example\.com|712345678|chat\.example|Kilimani|Mondays|Student|members/);
    assert.equal(await service.getPublicHub(admin(), "x"), null);
    assert.equal(sharedPath(`/hub/${hub}`), `/hub/${hub}`);
    assert.equal(sharedPath(`/hub/${hub}/x`), null);
  });

  test("it holds no join, pay or database code of its own", () => {
    assert.doesNotMatch(readFileSync("app/hub/[hubId]/page.tsx", "utf8"), /supabase|SubscribeForm|JoinPanel|mpesa|getSignedUrl/i);
  });
});

test("each dashboard has the third button, beside the two that were there", () => {
  for (const [area, subjects, activities] of [["student", "/student/subjects", "/student/marketplace"], ["teacher", "/teacher/lessons", "/teacher/activities"]]) {
    const page = readFileSync(`app/${area}/page.tsx`, "utf8");
    const at = [subjects, activities, `/${area}/hubs`].map((h) => page.indexOf(`<Link href="${h}"`));
    assert.ok(at.every((i) => i > 0) && at[0] < at[1] && at[1] < at[2], area);
    assert.match(page, /Hubs &amp; Communities/);
  }
  assert.match(readFileSync("app/admin/page.tsx", "utf8"), /\/admin\/hubs/);
});

test("closing an account removes the person's hubs on every path", () => {
  assert.match(readFileSync("app/account/actions.ts", "utf8"), /await removeUserHubs\(admin, user\.id\)/);
});
