// Review minor 2 (wave 2, mutant W2): when the stored table cannot be fetched, the chance pop-up says so in one plain line, never an empty picture.
import { h } from "preact";
import { render } from "preact-render-to-string";
import { describe, expect, it, vi } from "vitest";

vi.mock("./storedCache", () => ({
  loadStored: () => Promise.reject(new Error("offline")),
  loadDistribution: () => Promise.reject(new Error("offline")),
  storedOf: () => null,
  noteDataVersion: () => undefined,
}));

const { loadSourced, SourcedBody, STORED_FAILED } = await import("./Chance");

const source = { gameId: "g", playerId: 1, stat: "pts", line: 20.5, chance: 0.6, side: "over" as const };

describe("a failed fetch in the chance pop-up", () => {
  it("is the state 'failed', not an empty table", async () => {
    await expect(loadSourced(source)).resolves.toBe("failed");
  });
  it("renders the one plain line and nothing else", () => {
    const out = render(h(SourcedBody, { text: "60%", what: "x", range: null, sure: "s", source, state: "failed" }));
    expect(out).toContain(STORED_FAILED);
    expect(out).not.toContain("dotplot");
    expect(out).not.toMatch(/Half his nights|8 in 10 nights/);
  });
});
