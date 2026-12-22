import { describe, expect, it } from "vitest";
import {
  REPLACED_COPY_KEY,
  bigStore,
  isBigKey,
  resetBigStoreForTests,
} from "./bigStore";
import {
  freeUpSpace,
  keptCopies,
  loadData,
  saveData,
  storageUsage,
} from "./storage";

describe("the big store (Step 124)", () => {
  it("holds the data and safety copies; small settings stay in localStorage", () => {
    expect(isBigKey("premium-planner:data")).toBe(true);
    expect(isBigKey("premium-planner:copy-before-upgrade-v29")).toBe(true);
    expect(isBigKey("premium-planner:copy-before-import")).toBe(true);
    expect(isBigKey("premium-planner:unreadable-copy")).toBe(true);
    expect(isBigKey("premium-planner:sync")).toBe(false);
    expect(isBigKey("premium-planner:phone-size")).toBe(false);
  });

  it("works like localStorage, so saving and loading are unchanged", () => {
    resetBigStoreForTests();
    const { data } = loadData();
    data.settings.name = "Test Person";
    expect(saveData(data)).toBe(true);
    expect(
      JSON.parse(bigStore.getItem("premium-planner:data")).settings.name,
    ).toBe("Test Person");
    expect(loadData().data.settings.name).toBe("Test Person");
    expect(bigStore.keys()).toEqual(["premium-planner:data"]);
    expect(storageUsage().data).toBeGreaterThan(0);
    bigStore.clear();
    expect(bigStore.getItem("premium-planner:data")).toBeNull();
  });
});

describe("copies kept aside (Step 178)", () => {
  it("are listed, and freeing up space doesn't remove them", () => {
    resetBigStoreForTests();
    const { data } = loadData();
    bigStore.setItem("premium-planner:unreadable-copy", "{broken");
    bigStore.setItem(REPLACED_COPY_KEY, JSON.stringify(data));
    freeUpSpace();
    const copies = keptCopies();
    expect(copies.map((c) => c.key)).toEqual([
      "premium-planner:unreadable-copy",
      REPLACED_COPY_KEY,
    ]);
    expect(copies[0].data).toBeNull();
    expect(copies[1].data).toEqual(data);
    bigStore.clear();
  });
});
