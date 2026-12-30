// What the administrator sees next to Approve, and that a guardian can tell which request they answered.

import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { reviewFacts, type HubCard } from "../lib/hubs/rules";

const HUB: HubCard & { discussion: "members" } = {
  id: "1", kind: "community", title: "Chess", summary: "Games", status: "pending", category: "Chess", category_id: "2", icon: "", driving: false, physical: false,
  audience: "all", min_age: 0, max_age: null, price: 0, billing: "free", meeting_mode: "online", area: null, schedule: null, join_mode: "approval", cover_path: null,
  capacity: 20, members: 1, organiser: { id: "3", by_mth: false, name: "Coach", avatar_url: null, specialty: null }, discussion: "members",
};
const facts = (over: Partial<HubCard> = {}) => Object.fromEntries(reviewFacts({ ...HUB, ...over }));

test("a hub or community: price, ages, joining, places and where it meets", () => {
  assert.deepEqual(facts(), {
    Price: "Free", "Who it's for": "All ages", "How people join": "The organiser accepts each person; under-18s need a parent or guardian's yes first",
    Places: "20 (1 taken)", "Where it meets": "Online", "Usual times": "Not given", "Group discussion": "Members can write",
  });
  const adults = facts({ min_age: 18, join_mode: "open", price: 1500, billing: "month", capacity: null, meeting_mode: "in_person", area: "Westlands", schedule: "Saturdays" });
  assert.deepEqual([adults.Price, adults["Who it's for"], adults["How people join"], adults.Places, adults["Where it meets"], adults["Usual times"]],
    ["KSh 1,500/month", "Ages 18 and over", "At once", "No limit", "In person: Westlands", "Saturdays"]);
  assert.equal(facts({ meeting_mode: "in_person" })["Where it meets"], "In person (no area given)");
});

test("a book or video: price, ages, copies and how buyers get it", () => {
  const book = { kind: "shop", physical: true, price: 500, billing: "one-time", capacity: 10, members: 2 } as const;
  assert.deepEqual(facts(book), { Price: "KSh 500 one-time", "Suitable for": "All ages", "Who can buy": "Adults only", Copies: "10 (2 sold)", "How buyers get it": "Collection or delivery by the seller" });
  assert.deepEqual([facts({ ...book, physical: false, capacity: null }).Copies, facts({ ...book, physical: false })["How buyers get it"]], ["No limit", "It opens in the app"]);
});

test("the guardian's last page says which request was answered, and the account texts are as they were", async () => {
  mock.module("@/components/legal/LegalPage", { namedExports: { LegalPage: () => null, P: () => null } });
  const Page = (await import("../app/guardian/done/page")).default;
  const shown = async (r?: string) => {
    const page = (await Page({ searchParams: Promise.resolve({ r }) })) as unknown as { props: { title: string; children: { props: { children: string } } } };
    return [page.props.title, page.props.children.props.children];
  };
  assert.deepEqual(await shown("approved"), ["Thank you — approved", "The young person can now use Modern Talent Hub. They just need to press “check again” on their waiting screen, or sign in again."]);
  assert.deepEqual(await shown("declined-removed"), ["Declined — account removed", "You declined. The account has been removed and cannot be used."]);
  assert.equal((await shown("declined-locked"))[0], "Declined");
  const [yes, next] = await shown("hub-approved");
  assert.equal(yes, "Saved — they may join this group");
  assert.match(next, /organiser still has to accept them, or there is a price to pay/);
  assert.equal((await shown("hub-declined"))[0], "Saved — they won't join this group");
});
