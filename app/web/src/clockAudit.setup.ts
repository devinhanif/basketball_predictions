// Wall-clock audit tool (test-only). With PH_FAKE_NOW=<ISO instant> in the environment every test file runs with Date faked to that instant, so a
// test that reads today's date can be shown to fail (or not) at, for example, 00:30 Eastern. Without it nothing changes.
//   PH_FAKE_NOW=2026-12-02T05:30:00Z npx vitest run     (00:30 Eastern)      PH_FAKE_NOW=2026-12-02T04:30:00Z npx vitest run   (23:30 Eastern, Dec 1)
import { vi } from "vitest";

const fake = process.env["PH_FAKE_NOW"];
if (fake !== undefined && fake !== "") {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(fake));
}
