"use client";
import { useState } from "react";
import { credits, adaptations } from "@/shared/credits";
import type { Scene } from "@/shared/journal";
import type { EncounterState } from "@/shared/contracts";
import type { EncounterSync } from "./use-encounter-sync";

export type UploadCard = (file: File, title: string) => Promise<string | undefined>;
const crossing = "/alder/crossing-v1.webp";
function cards(scene: Scene) {
  return [
    {
      title: "The last ferry",
      text: "One boat is still out on the river. The keeper needs your help to sound the bell before dusk. What brings you to this crossing?",
      art: crossing,
    },
    {
      title: "Make a choice",
      text: "Say what you want and how you try it. Ask what you see or hear. The DM may call for a roll. If you miss, try a different approach.",
      art: "/alder/rogue-v1.webp",
    },
    {
      title: "Your first roll",
      text: "Open the book on the map. For a check, roll a d20 and add your modifier. A 7 plus 5 gives 12. Against difficulty 10, that works!",
      art: "/alder/fighter-v1.webp",
    },
    {
      title: "Your first turn",
      text: "Move up to your speed. Take an action. Use a bonus action only if a feature gives you one. Save a reaction for its trigger. If you hit, pause before rolling damage.",
      art: "/alder/cleric-v1.webp",
    },
    { title: "A quiet clue", text: scene.clue, art: crossing, secret: true },
    {
      title: "Back on shore",
      text: "What became of the ferry? Tell us one detail your hero will remember. What question should the next adventure answer?",
      art: crossing,
    },
    { title: scene.title, text: scene.read, art: crossing },
    {
      title: "Pick your hero",
      text: "Fighter · Stand your ground with a greatsword. Rogue · Search for traps and strike from cover. Cleric · Heal a friend or bless the party. Pick a ready hero or build your own.",
      art: "/alder/fighter-v1.webp",
      portraits: true,
    },
    {
      title: "The waterworks",
      text: "Follow the river channel. Two bridges lead across. The winch sits to the east. Look for a way out at the north wall.",
      art: "/assets/full-map-seeds/alder-waterworks-01.jpg",
      map: true,
    },
  ];
}
export async function illustrate(card: ReturnType<typeof cards>[number]) {
  const image = new Image();
  image.src = card.art;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = 1400;
  canvas.height = 1160;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Image tools unavailable.");
  const scale = Math.max(1400 / image.width, 600 / image.height);
  ctx.fillStyle = "#07191f";
  ctx.fillRect(0, 0, 1400, 1160);
  if (card.portraits) {
    const party = await Promise.all(
      ["fighter", "rogue", "cleric"].map(async (c) => {
        const img = new Image();
        img.src = "/alder/" + c + "-v1.webp";
        await img.decode();
        return img;
      }),
    );
    party.forEach((img, i) => ctx.drawImage(img, (i * 1400) / 3, 0, 1400 / 3, 1400 / 3));
  } else if (card.map) {
    ctx.drawImage(image, 340, 24, 720, 480);
  } else ctx.drawImage(image, 0, (600 - image.height * scale) * 0.37, 1400, image.height * scale);
  const shade = ctx.createLinearGradient(0, 180, 0, 620);
  shade.addColorStop(0, "#07191f00");
  shade.addColorStop(1, "#07191f");
  if (!card.map) {
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 1400, 1160);
  }
  ctx.strokeStyle = "#d5b06c";
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, 1352, 1112);
  ctx.fillStyle = "#ffe3ad";
  ctx.font = "bold 66px Georgia";
  ctx.fillText(card.title, 80, 550, 1240);
  function lines(text: string, start: number, size: number) {
    ctx!.font = `${size}px Georgia`;
    let line = "",
      y = start;
    for (const word of text.split(/\s+/)) {
      if (line && ctx!.measureText(line + " " + word).width > 1230) {
        ctx!.fillText(line, 80, y, 1230);
        line = "";
        y += size * 1.28;
      }
      line += (line ? " " : "") + word;
    }
    ctx!.fillText(line, 80, y, 1230);
  }
  ctx.fillStyle = "#fff4dc";
  lines(card.text, 637, card.text.length > 250 ? 34 : 46);
  ctx.fillStyle = "#bec9bf";
  lines(credits["5.2.1"] + " " + adaptations, 1038, 19);
  return new Promise<File>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(new File([blob], "crossing.jpg", { type: "image/jpeg" }))
          : reject(Error("Unable to prepare handout.")),
      "image/jpeg",
      0.9,
    ),
  );
}

export function StoryCards({
  scene,
  upload,
  state,
  sync,
  setup,
}: {
  scene: Scene;
  upload: UploadCard;
  state: EncounterState;
  sync: EncounterSync;
  setup: boolean;
}) {
  const [index, setIndex] = useState(0),
    [recipient, setRecipient] = useState(""),
    [instant, setInstant] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [caption, setCaption] = useState<string | null>(null);
  const templates = cards(scene),
    card = { ...templates[index], text: caption ?? templates[index].text };
  const blocked = busy || !card.title.trim() || !card.text.trim();
  const share = async (send: boolean) => {
    if (blocked || (send && card.secret && !recipient)) return;
    setBusy(true);
    setMessage("Painting the handout…");
    try {
      const id = await upload(await illustrate(card), card.title);
      if (!id) throw Error("Could not prepare this card. Check the handout library.");
      if (send) {
        const result = await sync.runOptimisticCommand(
          "send-chat-message",
          { recipientName: recipient || null, message: card.text, showImmediately: instant, handoutId: id },
          (s) => s,
        );
        if (!result) throw Error("Saved to the library. Try sending again from chat.");
      }
      setMessage(send ? `Sent to ${recipient || "everyone"}.` : "Prepared in the handout library.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Unable to prepare card.");
    } finally {
      setBusy(false);
      setInstant(false);
    }
  };
  return (
    <div className="al-stack">
      <label>
        Illustrated handout
        <select
          disabled={busy}
          value={index}
          onChange={(e) => {
            setCaption(null);
            setIndex(+e.target.value);
            setRecipient("");
            setInstant(false);
            setMessage("");
          }}
        >
          {templates.map((t, i) => (
            <option key={i} value={i}>
              {t.title}
              {t.secret ? " · private" : ""}
            </option>
          ))}
        </select>
      </label>
      <div
        className="al-banner"
        style={{
          backgroundImage: `linear-gradient(0deg,#07191f 0%,#07191fba 65%,#07191f11),url(${card.art})`,
        }}
      >
        <h3>{card.title}</h3>
        <p>{card.text}</p>
      </div>
      <label>
        Caption
        <textarea rows={3} value={card.text} maxLength={420} onChange={(e) => setCaption(e.target.value)} />
      </label>
      <p>Chat includes this same text. Unsent cards stay in the DM library.</p>
      {!setup && (
        <>
          <label>
            Send to
            <select disabled={busy} value={recipient} onChange={(e) => setRecipient(e.target.value)}>
              <option value="">{card.secret ? "Choose one player" : "Everyone"}</option>
              {state.table?.players.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <label className="al-check">
            <input
              disabled={busy}
              type="checkbox"
              checked={instant}
              onChange={(e) => setInstant(e.target.checked)}
            />{" "}
            Show immediately to connected recipients
          </label>
        </>
      )}
      <div className="al-wrap">
        <button disabled={blocked} onClick={() => void share(false)}>
          Prepare only
        </button>
        {!setup && (
          <button
            className="al-gold"
            disabled={blocked || (card.secret && !recipient)}
            onClick={() => void share(true)}
          >
            Send to {recipient || "everyone"}
          </button>
        )}
      </div>
      <p role="status">{message}</p>
    </div>
  );
}
