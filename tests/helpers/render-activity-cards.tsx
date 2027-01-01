// Run by activity-cards.test.ts as its own program, because the tests load React's server half, which can't draw
// buttons. Reads a list of cards and prints the HTML of each. Only the router and the server action are stand-ins.
import { mock } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

async function main() {
  mock.module("next/navigation", { namedExports: { useRouter: () => ({ push() {} }) } });
  mock.module("@/app/student/marketplace/[activityId]/actions", { namedExports: { enrolFree: async () => ({}) } });
  const { ActivityCard } = await import("../../components/activities/ActivityCard");
  const cards = JSON.parse(process.argv[2]) as Parameters<typeof ActivityCard>[0][];
  process.stdout.write(JSON.stringify(cards.map((c) => renderToStaticMarkup(<ActivityCard {...c} />))));
}
void main();
