import { describe, expect, it } from "vitest";
import { ageNote, deskStamp, american, bookName, dollars, lineText, num, pct, pctBounded, chanceText, tipTime } from "./format";
import { parse } from "./router";

describe("dollars", () => {
  it("formats to the cent with separators and a real minus sign", () => {
    expect(dollars(24.5)).toBe("$24.50");
    expect(dollars(1234)).toBe("$1,234.00");
    expect(dollars(1234567.891)).toBe("$1,234,567.89");
    expect(dollars(-7)).toBe("−$7.00");
    expect(dollars(0.004)).toBe("$0.00");
    expect(dollars(-0.004)).toBe("$0.00");
  });
  it("signs a net result on request, never signs zero", () => {
    expect(dollars(7, { signed: true })).toBe("+$7.00");
    expect(dollars(-40, { signed: true })).toBe("−$40.00");
    expect(dollars(0, { signed: true })).toBe("$0.00");
    expect(dollars(-0, { signed: true })).toBe("$0.00");
  });
  it("shows a missing number as missing, never as $0.00", () => {
    for (const x of [null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(dollars(x)).toBe("—");
      expect(dollars(x, { signed: true })).toBe("—");
    }
  });
});

describe("format", () => {
  it("names books and exchanges as people write them", () => {
    expect(bookName("draftkings")).toBe("DraftKings");
    expect(bookName("kalshi")).toBe("Kalshi");
    expect(bookName("polymarket_us")).toBe("Polymarket US");
    expect(bookName("some_new_book")).toBe("Some new book");
  });

  it("formats probabilities and prices", () => {
    expect(pct(0.3649)).toBe("36%");
    expect(pct(0.3649, 1)).toBe("36.5%");
    expect(american(-110)).toBe("-110");
    expect(american(145)).toBe("+145");
    expect(lineText(24.5)).toBe("24.5");
    expect(lineText(24)).toBe("24");
    expect(num(26.04)).toBe("26");
    expect(num(26.6)).toBe("26.6");
  });

  it("a checked chance prints exact; only a model-only chance keeps the grid's bounds (Devin, 2026-12-03)", () => {
    expect(pctBounded(0.95)).toBe("95%");
    expect(pctBounded(0.05)).toBe("5%");
    expect(pctBounded(0.62)).toBe("62%");
    expect(chanceText(0.97, 0, true)).toBe("95%+");
    expect(chanceText(0.03, 0, true)).toBe("<5%");
    expect(chanceText(0.62, 0, true)).toBe("62%");
  });

  it("shows tip times in Eastern time", () => {
    expect(tipTime("2024-11-13T00:30:00Z")).toBe("7:30 PM ET");
  });
});

describe("router", () => {
  it("parses hashes", () => {
    expect(parse("")).toEqual({ name: "today", date: null });
    expect(parse("#/?date=2024-11-12")).toEqual({ name: "today", date: "2024-11-12" });
    expect(parse("#/game/0022400001")).toEqual({ name: "game", id: "0022400001" });
    expect(parse("#/swipe?date=2024-11-20")).toEqual({ name: "swipe", date: "2024-11-20" });
    expect(parse("#/picks")).toEqual({ name: "picks" });
    expect(parse("#/nonsense")).toEqual({ name: "notfound", hash: "#/nonsense" });
  });
});

describe("F20: the banner shows its age", () => {
  const now = new Date("2026-10-17T12:00:00Z");
  it("is silent while the data is fresh", () => {
    expect(ageNote("2026-10-16T20:00:00Z", now)).toBeNull();
    expect(ageNote("2026-10-16T06:00:00Z", now)).toBeNull(); // 30 h exactly
  });
  it("counts days once it is old", () => {
    expect(ageNote("2026-10-16T05:00:00Z", now)).toBe("This data is 1 day old.");
    expect(ageNote("2026-10-15T08:00:00Z", now)).toBe("This data is 2 days old.");
    expect(ageNote("not a time", now)).toBeNull();
  });
});

describe("deskStamp", () => {
  it("names the weekday in Eastern time, from the file's own built-at", () => {
    expect(deskStamp("2026-11-09T00:45:12Z")).toBe("Sun, Nov 8, 7:45 PM ET");
  });
});
