// Run after npm run build. Uses a fresh, isolated Miniflare database.
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { withDatabase } from "../tests/fixtures/d1.mjs";
import { defaultFogConfig } from "../shared/fog-of-war.ts";
import { LIVE_PREVIEW_BROADCAST_INTERVAL_MS as broadcast } from "../shared/live-motion.ts";
import { LIVE_POLL_MOTION_DELAY_MS as poll } from "../shared/live-polling.ts";
import worker from "../dist/server/index.js";

await withDatabase(async db => {
  let statements = 0, writes = 0;
  const env = { DB: {
    prepare(sql) {
      statements++;
      if (/^\s*(INSERT|UPDATE|DELETE)/i.test(sql)) writes++;
      return db.prepare(sql);
    },
    batch: db.batch.bind(db),
  }};
  const ctx = { waitUntil() {}, passThroughOnException() {} };
  const encounter = await db.prepare("SELECT * FROM encounters WHERE code='EMBER-KEEP'").first();
  const {grid_width: width, grid_height: height} = encounter;
  const fog = { ...defaultFogConfig(width, height), mode: "dynamic",
    walls: Array.from({length: 48}, (_, i) => ({
      id: "wall-" + i, x1: i%12+1, x2: i%12+1.6, y1: height-1-Math.floor(i/12), y2: height-1-Math.floor(i/12),
    })) };
  const setup = { format:"dnd-map-setup", version:1, walls:[], portals:[], labels:[], notes:[], fog };
  await db.prepare("UPDATE encounters SET active_map_setup_json=? WHERE id=?").bind(JSON.stringify(setup), encounter.id).run();
  const base = "http://localhost/api/encounters/EMBER-KEEP/";
  const sessions = [];
  for (const name of ["kevin","dan","barry","scott"]) {
    const login = await worker.fetch(new Request("http://localhost/api/auth/dev-login", {
      method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify({identityId:"identity-"+name}),
    }), env, ctx);
    const join = await worker.fetch(new Request(base+"join", { method:"POST",
      headers:{"content-type":"application/json",cookie:login.headers.get("set-cookie").split(";")[0]},
      body:JSON.stringify({campaignId:encounter.campaign_id}),
    }),env,ctx);
    assert.equal(join.status,200);
    sessions.push(await join.json());
  }
  const [dm,...players] = sessions;
  assert.equal(players[0].state.encounter.fogVisibility.mode,"dynamic");
  const tokenId = players[0].state.tokens.find(t => t.controlledByViewer).id;
  const {version} = await db.prepare("SELECT version FROM encounters WHERE id=?").bind(encounter.id).first();
  const duration = 6000;
  const timings = [], ages = [];
  async function stream(send, interval, start) {
    let hash = "", delivered = 0;
    for (let i=0; i*interval < duration; i++) {
      await sleep(Math.max(0,start+i*interval-performance.now()));
      const before = performance.now();
      const response = await worker.fetch(send(i,hash),env,ctx);
      assert.ok(response.ok, String(response.status));
      if (response.status !== 204) {
        const result = await response.json();
        if (result.kind === "previews") {
          hash = result.previewHash;
          if (result.previews.length) {
            delivered++;
            ages.push(Date.now()-result.previews[0].updatedAt);
          }
        }
      }
      timings.push(performance.now()-before);
    }
    return delivered;
  }
  statements = writes = 0;
  const start = performance.now();
  const delivered = await Promise.all([
    stream(i => new Request(base+"preview", { method:"POST", headers:{"content-type":"application/json"},
      body:JSON.stringify({participantId:dm.participantId,sessionSecret:dm.sessionSecret,tokenId,x:4+2*Math.sin(i*broadcast/500),y:4,altitude:0}),
    }), broadcast, start),
    ...players.map(p => stream((_,hash) => new Request(base+"events?since="+version+"&previewHash="+hash,{
      headers:{"x-participant-id":p.participantId,"x-session-secret":p.sessionSecret},
    }),poll,start+30)),
  ]);
  assert.ok(delivered.slice(1).every(n=>n>0), JSON.stringify(delivered));
  const p95 = values => values.sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1];
  console.log("BENCHMARK", JSON.stringify({duration,broadcast,poll,requests:timings.length,statements,writes,
    delivered:delivered.slice(1),p95HandlerMs:p95(timings),p95SampleAgeMs:p95(ages)}));
});
