import { describe, it, expect } from "vitest";
import { getFilteredPortals } from "../../src/utils/get-filtered-portals";
import Portals from "../../src/data/portals";

const names = (portals) => portals.map((p) => p.name);

// Pre-existing mismatch, documented rather than fixed here: portals.json splits Power
// Platform into _Admin/_Maker entries, while the defaults map (and the preferences toggle)
// still key on the un-suffixed Power_Platform_Portal — so those two are
// filtered out for everyone and their preference toggle controls nothing.
const UNREACHABLE_BY_DEFAULT = ["Power_Platform_Portal_Admin", "Power_Platform_Portal_Maker"];
const defaultVisible = names(Portals).filter((n) => !UNREACHABLE_BY_DEFAULT.includes(n));

describe("getFilteredPortals", () => {
  it("returns every default-on portal when settings carry no preferences", () => {
    expect(names(getFilteredPortals({}))).toEqual(defaultVisible);
  });

  it("tolerates undefined settings", () => {
    expect(names(getFilteredPortals(undefined))).toEqual(defaultVisible);
  });

  it("hides a portal turned off in portalLinks", () => {
    const result = getFilteredPortals({ portalLinks: { Azure_Portal: false } });

    expect(names(result)).not.toContain("Azure_Portal");
    expect(names(result)).toContain("M365_Portal");
  });
});
