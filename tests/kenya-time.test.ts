// Dates people see must be in Kenyan time, whatever clock the server uses.
process.env.TZ = "UTC";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { kenyaDate, kenyaDateTime } from "../lib/kenya-time";

test("a payment made at 00:30 in Kenya shows that day and time, not the evening before", () => {
  const iso = "2027-01-01T21:30:00+00:00"; // 2 January, 00:30 in Nairobi
  assert.match(kenyaDate(iso), /^0?2\/0?1\/2027$/);
  assert.match(kenyaDateTime(iso), /^0?2\/0?1\/2027/);
  assert.match(kenyaDateTime(iso), /(12|00|0):30:00/);
});

test("an afternoon payment shows three hours later than UTC", () => {
  assert.match(kenyaDateTime("2027-01-02T10:15:00Z"), /(1|13):15:00/);
});

test("no page formats a date without saying which time zone", () => {
  const root = join(__dirname, "..");
  const missing: string[] = [];
  for (const dir of ["app", "components", "lib"]) {
    for (const name of readdirSync(join(root, dir), { recursive: true }) as string[]) {
      if (!/\.tsx?$/.test(name)) continue;
      const source = readFileSync(join(root, dir, name), "utf8");
      for (const m of source.matchAll(/new Date\([^;]*?\)\s*\.toLocale(?:Date|Time)?String\(([^)]*)\)/g)) {
        if (!/timeZone|KENYA/.test(m[1])) missing.push(`${dir}/${name}: ${m[0]}`);
      }
    }
  }
  assert.deepEqual(missing, []);
});
