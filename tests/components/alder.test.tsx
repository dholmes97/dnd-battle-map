import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, afterEach } from "vitest";
import { AlderLaunch } from "@/app/alder-launch";
import { HeroSheet } from "@/app/hero-sheet";
import { HeroHall } from "@/app/hero-hall";
import { TableChecks, Rulings } from "@/app/table-checks";
import { Bestiary, SessionPlanner } from "@/app/session-planner";
import { Rulebook } from "@/app/rulebook";
import { emptyJournal, emptyPlan } from "@/shared/journal";
import { preset } from "@/shared/hero";
import type { CampaignAccessSummary } from "@/shared/campaigns";
import type { EncounterState, SharedToken } from "@/shared/contracts";

const ids = ["a", "b", "c"].map((id) => ({ id, displayName: "Player " + id }));
const hero = preset("Fighter");
const campaign: CampaignAccessSummary = {
  id: "c",
  slug: "bell",
  name: "Bell",
  membershipId: "m",
  role: "player",
  scoreMethod: "array",
  heroRevision: 1,
  characters: [{ id: "a", name: hero.name, className: "Fighter", artAsset: null, hero }],
  encounters: [],
};
const token = { id: "a", kind: "character", controlledByViewer: true, name: "Bram", hero } as SharedToken;
const button = (name: string) => screen.getByRole("button", { name });
afterEach(() => vi.unstubAllGlobals());

describe("first session tools", () => {
  it("keeps the adventure disposable until the DM explicitly creates a party", async () => {
    const user = userEvent.setup(),
      create = vi.fn(async () => true);
    render(<AlderLaunch create={create} pending={false} error="" candidates={ids} />);
    await user.click(button("Try a practice scene"));
    await user.click(button("I’ll look for another way across"));
    await user.click(button("Leave bread and back away"));
    await user.click(button("Practice again"));
    await user.keyboard("{Escape}");
    expect(create).not.toHaveBeenCalled();
    await user.click(button("Start an adventure"));
    const checks = screen.getAllByRole("checkbox");
    await user.click(checks[0]);
    await user.click(checks[1]);
    expect(button("Create starter campaign").hasAttribute("disabled")).toBe(true);
    await user.click(checks[0]);
    await user.selectOptions(screen.getByRole("combobox"), "array");
    await user.click(button("Create starter campaign"));
    expect(create).toHaveBeenCalledWith({
      name: "Alder Crossing",
      starter: "array",
      players: [
        { identityId: "c", character: null },
        { identityId: "a", character: null },
      ],
    });
  });
  it("previews the previous level for a DM, allows cancellation and never submits the build", async () => {
    const user = userEvent.setup();
    const dm: CampaignAccessSummary = {
      ...campaign, role: "dm",
      characters: [{ ...campaign.characters[0], hero: { ...hero, level: 2, revision: 7 } }],
    };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({ error: "The sheet changed in another window." }, { status: 409 }),
    );
    vi.stubGlobal("fetch", fetcher);
    render(<HeroHall campaign={dm} />);
    await user.click(button("Bram Ironbank · Lv 2 sheet"));
    await user.click(button("Level down"));
    expect(screen.getByText("Max HP 22 → 13")).toBeTruthy();
    expect(screen.getByText("Action Surge 1 → 0")).toBeTruthy();
    await user.click(button("Keep level"));
    expect(fetcher).not.toHaveBeenCalled();
    await user.click(button("Level down"));
    await user.click(button("Lower level"));
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
      intent: "lower", characterId: "a", revision: 7,
    });
    expect(await screen.findByText("The sheet changed in another window.")).toBeTruthy();
    expect(button("Keep level")).toBeTruthy();
  });
  it("keeps both level changes off the player's sheet", async () => {
    render(<HeroHall campaign={{
      ...campaign, characters: [{ ...campaign.characters[0], hero: { ...hero, level: 2 } }],
    }} />);
    await userEvent.click(button("Bram Ironbank · Lv 2 sheet"));
    expect(screen.queryByRole("button", { name: /Level (up|down)/ })).toBeNull();
    expect(button("Print / Save PDF")).toBeTruthy();
  });
  it("shows origin spells, manual reminders and credit on portable sheets", () => {
    render(<HeroSheet hero={{ ...preset("Cleric"), level: 3 }} />);
    expect(screen.getByText(/Only one spell slot/)).toBeTruthy();
    expect(screen.getByText(/WIS 17/)).toBeTruthy();
    expect(screen.getByText(/Wizards of the Coast LLC/)).toBeTruthy();
    expect(screen.getByText(/Sanctuary ·/)).toBeTruthy();
    expect(
      screen
        .getAllByRole("link", { hidden: true })
        .some((a) => a.getAttribute("href") === "/rules/srd-5.2.1.pdf#page=113"),
    ).toBe(true);
  });
  it("switches scores rather than duplicating a high roll and saves a resumable build", async () => {
    const user = userEvent.setup();
    const save = vi.fn(),
      fetcher = vi.fn(async () => Response.json({ items: [campaign] }));
    vi.stubGlobal("fetch", fetcher);
    render(<HeroHall campaign={campaign} onAccess={save} />);
    await user.click(button("Build a hero"));
    await user.click(button("3 · Abilities"));
    await user.selectOptions(screen.getByLabelText("DEX base score"), "0");
    expect(
      within(screen.getByLabelText("STR base score"))
        .getByRole("option", { selected: true })
        .getAttribute("value"),
    ).toBe("2");
    await user.click(button("Save private draft"));
    expect(save).toHaveBeenCalled();
    await user.click(button("4 · Review"));
    expect(button("Activate Bram Ironbank")).toBeTruthy();
    await user.keyboard("{Escape}");
    await user.click(button("Play now"));
    await user.click(screen.getByRole("button", { name: /Cleric.*Keep friends/ }));
    expect(button("Choose Nessa Goldwake")).toBeTruthy();
  });
  it("the sheet holder can enter two physical dice for a request, never DM controls", async () => {
    const record = vi.fn(async () => true),
      user = userEvent.setup();
    const j = emptyJournal();
    j.checks.push({
      id: "check",
      tokenId: token.id,
      name: "Bram",
      mode: "advantage",
      test: "Athletics",
      modifier: 5,
      explanation: "STR +3 +2 Soldier",
      dc: null,
      reveal: false,
      private: true,
      total: null,
      dice: [],
      manual: false,
      reason: "Lever",
    });
    render(<TableChecks j={j} actors={[token]} dm={false} record={record} />);
    expect(screen.queryByText("Request roll")).toBeNull();
    await user.click(button("Use my dice"));
    await user.type(screen.getByLabelText("Die 1"), "15");
    expect(button("Record roll").hasAttribute("disabled")).toBe(true);
    await user.type(screen.getByLabelText("Die 2"), "4");
    await user.click(button("Record roll"));
    expect(record).toHaveBeenCalledWith({ type: "answer", id: "check", manual: [15, 4] });
  });
  it("keeps a private ruling private by default and allows a shared call", async () => {
    const user = userEvent.setup(),
      record = vi.fn(async () => true);
    render(<Rulings record={record} j={emptyJournal()} dm />);
    await user.type(screen.getByRole("textbox"), "Safe");
    await user.click(button("Save privately"));
    expect(record).toHaveBeenCalledWith({ type: "ruling", private: true, text: "Safe" });
    await user.click(screen.getByRole("checkbox"));
    await user.type(screen.getByRole("textbox"), "Yes");
    await user.click(button("Share with the table"));
    expect(record).toHaveBeenCalledWith({ type: "ruling", private: false, text: "Yes" });
  });
  it("keeps changes local until the DM saves the plan", async () => {
    const user = userEvent.setup(),
      record = vi.fn(async () => true),
      save = vi.fn();
    render(
      <SessionPlanner
        plan={emptyPlan()}
        setup
        save={save}
        record={record}
        onCheck={vi.fn()}
        onHandout={vi.fn()}
      />,
    );
    await user.click(button("+ Add scene"));
    expect(save.mock.calls[0][0].scenes).toHaveLength(2);
    expect(record).not.toHaveBeenCalled();
    await user.click(button("Save plan & position"));
    expect(record).toHaveBeenCalledWith({ type: "plan", plan: emptyPlan() });
  });
  it("shows the cost of hidden creatures and switches between pinned sources", async () => {
    const user = userEvent.setup();
    render(
      <Bestiary
        state={
          {
            tokens: [
              token,
              { ...token, hero: undefined, kind: "monster", catalogCreatureId: "alder-24-rat", hidden: true },
            ],
          } as EncounterState
        }
      />,
    );
    expect(screen.getByText(/25 XP left/)).toBeTruthy();
    await user.selectOptions(screen.getByRole("combobox"), "5.2.1");
    expect(within(screen.getAllByRole("article")[0]).getByText(/DEX save/)).toBeTruthy();
  });
  it("searches local pages and opens the selected edition", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ pages: ["first", "Grappled", "third"] })),
    );
    const user = userEvent.setup();
    render(<Rulebook />);
    await user.click(await screen.findByText("Grappled"));
    expect(screen.getByRole("link", { name: /p. 2/ }).getAttribute("href")).toBe(
      "/rules/srd-5.2.1.pdf#page=2",
    );
    await user.selectOptions(screen.getByRole("combobox"), "5.1");
    expect((await screen.findByRole("link", { name: /p. 2/ })).getAttribute("href")).toBe(
      "/rules/srd-5.1.pdf#page=2",
    );
  });
});
