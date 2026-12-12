import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import test from "node:test";
import { Miniflare } from "miniflare";
import { archiveAuth } from "../worker/archive-auth.ts";

const hash = x => createHash("sha256").update(x).digest("hex");
const origin = "https://dnd.fridaylunchcrew.com/api/auth/archive/";

test("the archive only gets a revocable, proof-bound grant for a real player", async t => {
  const mf = new Miniflare({modules:true,script:"export default { fetch() { return new Response() } }",
    compatibilityDate:"2026-05-22", d1Databases:["DB"]});
  t.after(() => mf.dispose());
  const DB = await mf.getD1Database("DB");
  const raw = randomBytes(32).toString("hex");
  const verifier = randomBytes(32).toString("hex"), state = hash("state");
  const start = (cookie="", attempt="") => archiveAuth(new Request(origin+"start?state="+state+
    "&challenge="+hash(verifier)+attempt,{headers:{cookie}}), {DB}, "start");
  const post = (action,data) => archiveAuth(new Request(origin+action,{method:"POST",
    headers:{"content-type":"application/json"},body:JSON.stringify(data)}), {DB}, action);
  await DB.exec(`CREATE TABLE operation_leases(key TEXT PRIMARY KEY, lease_token TEXT, expires_at INTEGER);
CREATE TABLE auth_sessions(token_hash TEXT PRIMARY KEY,identity_id TEXT, revoked_at INTEGER, expires_at INTEGER);
CREATE TABLE campaign_memberships(identity_id TEXT, campaign_id TEXT);
CREATE TABLE campaigns(id TEXT PRIMARY KEY, deleted_at INTEGER);
INSERT INTO campaigns VALUES('campaign-force-of-nature',NULL);
CREATE TABLE auth_accounts(identity_id TEXT, provider TEXT);
INSERT INTO auth_accounts VALUES('test','google');
INSERT INTO campaign_memberships VALUES('test','campaign-force-of-nature');`);
  await DB.prepare("INSERT INTO auth_sessions VALUES(?, 'test', NULL, ?)").bind(hash(raw),Date.now()+60000).run();
  assert.match((await start()).headers.get("location"),/^https:\/\/dnd\.fridaylunchcrew\.com\/api\/auth\/google\/start/);
  const launch = async () => {
    const url = new URL((await start("dnd_session="+raw,"&attempt=1")).headers.get("location"));
    assert.equal(url.origin+url.pathname, "https://d-and-d-campaign.vercel.app/api/ask/callback");
    assert.equal(url.searchParams.get("state"),state);
    assert.equal(url.href.includes(raw),false);
    return url.searchParams.get("code");
  };
  const code = await launch();
  assert.equal((await post("exchange",{code,verifier:hash("different")})).status,401);
  const both = await Promise.all([post("exchange",{code,verifier}),post("exchange",{code,verifier})]);
  assert.deepEqual(both.map(r=>r.status).sort(),[200,401]);
  const {grant} = await both.find(r=>r.ok).json();
  assert.notEqual(grant,raw);
  assert.equal((await post("check",{grant:raw})).status,401);
  assert.deepEqual(await (await post("check",{grant})).json(),{player:hash("force-archive:test")});
  await DB.exec("UPDATE campaigns SET deleted_at=1");
  assert.equal(await launch(),null);
  assert.equal((await post("check",{grant})).status,401);
  await DB.exec("UPDATE campaigns SET deleted_at=NULL");
  assert.equal((await post("check",{grant})).status,200);
  await post("logout",{grant});
  assert.equal((await post("check",{grant})).status,401);
  const fresh=await launch();
  await DB.exec("UPDATE operation_leases SET expires_at=1");
  assert.equal((await post("exchange",{code:fresh,verifier})).status,401);
  const second = await (await post("exchange",{code:await launch(),verifier})).json();
  await DB.exec("UPDATE auth_sessions SET revoked_at=1");
  assert.equal((await post("check",second)).status,401);
  assert.equal(await launch(),null);
  await DB.exec("UPDATE auth_sessions SET revoked_at=NULL; DELETE FROM campaign_memberships;");
  assert.equal(await launch(),null);
  assert.equal((await post("check",second)).status,401);
  assert.equal((await archiveAuth(new Request("https://example.org/api/auth/archive/start"),{DB},"start")).status,404);
});
