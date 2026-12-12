import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { canLaunchAttack, EncounterDock, TokenWheel } from "@/app/encounter-dock";
import { createEncounter, createToken, participant } from "../fixtures/encounter";

describe("Nightfall turn controls", () => {
  it("shows one portrait per initiative slot even when the group is expanded", async () => {
    const token = createToken();
    const summon = createToken({ id: "wolf", kind: "summon", summonerTokenId: token.id });
    const select = vi.fn();
    render(
      <EncounterDock
        token={token}
        activeOrder={0}
        onSelect={select}
        onActions={vi.fn()}
        rows={[
          { type: "group", key: "pack", tokens: [summon, token], label: "Group", expanded: true },
          { type: "token", token, grouped: true },
          { type: "token", token: summon, grouped: true },
        ]}
      >
        End Group Turn
      </EncounterDock>,
    );
    const slot = screen.getByRole("button", { name: /Group × 2/ });
    expect(slot.getAttribute("aria-current")).toBe("step");
    expect(screen.getAllByRole("button")).toHaveLength(2);
    await userEvent.click(slot);
    expect(select).toHaveBeenCalledWith(token);
  });

  it("respects unavailable attacks and HP and supports directional keyboard selection", async () => {
    const token = createToken({ hp: null, maxHp: null });
    const onChoose = vi.fn();
    const onClose = vi.fn();
    render(
      <TokenWheel
        token={token}
        point={{ x: 2, y: 20 }}
        onChoose={onChoose}
        onClose={onClose}
        canAttack={canLaunchAttack(token, participant, createEncounter(participant, [token]))}
      />,
    );
    for (const name of ["HP", "Attack"])
      expect(screen.getByRole("button", { name }).hasAttribute("disabled")).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Spell" }));
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(onChoose).toHaveBeenCalledWith("effect");
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
  });
});
