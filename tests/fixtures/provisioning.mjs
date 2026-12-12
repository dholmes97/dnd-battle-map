export function manifest(overrides = {}) {
  return {
    version: 2, campaignId: "campaign-force-of-nature", expectedVersion: 7, expectedDraftUpdatedAt: null,
    idempotencyKey: "gmail-primary-message-1-revision-1",
    revision: 1,
    operation: "create",
    source: { provider: "gmail", mailboxKey: "primary", messageId: "message-1", threadId: "thread-1", sender: "kevin@example.com" },
    scenario: { name: "Sunken Chapel", briefing: "Briefing" },
    settings: { strictMovement: false },
    party: { include: true, sourceScenarioCode: "EMBER-KEEP", placements: [] },
    map: {
      id: "sunken-chapel-v1",
      assetId: "map-main",
      name: "Sunken Chapel",
      description: "Flooded chapel",
      biome: "dungeon",
      mood: "torchlight",
      width: 24,
      height: 16,
      fog: { mode: "off", sharedPolygon: [{ x: 0, y: 0 }, { x: 24, y: 0 }, { x: 24, y: 16 }, { x: 0, y: 16 }], walls: [], doors: [], circles: [] },
      labels: [],
      notes: [],
    },
    handouts: [],
    creatures: [],
    assumptions: [],
    reviewWarnings: [],
    ...overrides,
  };
}

export function jpeg(width, height) {
  const bytes = new Uint8Array(21);
  bytes.set([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 0x03]);
  return bytes;
}
