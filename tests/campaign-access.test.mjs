import assert from "node:assert/strict";
import test from "node:test";
import { withDatabase } from "./fixtures/d1.mjs";
import { createD1CombatRollRepository } from "../worker/adapters/d1-combat-roll-repository.ts";

test("human identities receive campaign-scoped roles, characters, encounters, and sessions", async () => {
  await withWorker(async (worker, db) => {
    const danCookie = await login(worker, db, "identity-dan");
    const danCampaigns = await worker.fetch(request("/api/campaigns", { headers: { cookie: danCookie } }), { DB: db }, context());
    assert.equal(danCampaigns.status, 200);
    const danAccess = await danCampaigns.json();
    assert.equal(danAccess.identity.id, "identity-dan");
    assert.equal(danAccess.identity.displayName, "Dan");
    assert.equal(danAccess.identity.canCreateCampaigns, true);
    assert.equal(danAccess.items.length, 1);
    assert.equal(danAccess.items[0].name, "Force of Nature");
    assert.equal(danAccess.items[0].role, "player");
    assert.deepEqual(danAccess.items[0].characters.map(({ name, className }) => ({ name, className })), [
      { name: "Dar'eleth", className: "Paladin" },
    ]);
    assert.equal(danAccess.items[0].encounters.length, 1);
    const enchantedAction = danAccess.items[0].characters[0].combatActions.find((action) => action.id === "character-dareleth-longsword-v1");
    assert.equal(enchantedAction.extraDamage[0].damageType, "radiant", "campaign action editing receives the saved enchantment");

    const code = danAccess.items[0].encounters[0].code;
    const joined = await worker.fetch(request(`/api/encounters/${code}/join`, {
      method: "POST",
      headers: { cookie: danCookie },
      body: JSON.stringify({ campaignId: "campaign-force-of-nature", role: "dm", identityId: "identity-kevin" }),
    }), { DB: db }, context());
    assert.equal(joined.status, 200);
    const session = await joined.json();
    assert.equal(session.participantName, "Dan");
    assert.equal(session.role, "player", "the server resolves role from campaign membership");
    assert.equal(session.state.tokens.find((token) => token.name === "Dar'eleth").controlledByViewer, true);
    assert.equal(session.state.tokens.find((token) => token.name === "Jelton").controlledByViewer, false);
    const encounter = await db.prepare("SELECT id FROM encounters WHERE code=?").bind(code).first();
    const combat = createD1CombatRollRepository(db);
    const attacker = session.state.tokens.find((token) => token.name === "Dar'eleth");
    const target = session.state.tokens.find((token) => token.name === "Jelton");
    const extraDamage = [{ label: "Booming Blade", formula: { count: 2, sides: 8, modifier: 0 }, damageType: "thunder" }];
    const rollInput = { id: "mixed-projection", encounterId: encounter.id, operationId: "mixed-projection-op",
      participantId: session.participantId, authenticatedActorIdentityId: "identity-dan", attackerTokenId: attacker.id,
      targetTokenId: target.id, actionProfileId: enchantedAction.id, actionSource: "manual-character",
      actionSnapshotJson: JSON.stringify({ ...enchantedAction, damage: { count: 1, sides: 4, modifier: 5 }, extraDamage, attackerName: attacker.name, targetName: target.name }),
      rollMode: "normal", attackDiceJson: "[15]", keptD20: 15, blessDie: null, attackTotal: 24, outcome: "hit",
      dmPrivate: false, damageDiceJson: "[]", damageTotal: 0, inTurn: true, now: Date.now(),
    };
    await combat.createRoll(rollInput);
    await combat.recordDamage({ encounterId: encounter.id, rollId: "mixed-projection", proposalId: "mixed-projection-proposal",
      targetTokenId: target.id, damageDiceJson: "[4,8,7]", damageTotal: 24, now: Date.now() });
    const playerState = async () => {
      const headers = { "x-participant-id": session.participantId, "x-session-secret": session.sessionSecret };
      const response = await worker.fetch(request(`/api/encounters/${code}/state`, { headers }), { DB: db }, context());
      assert.equal(response.status, 200);
      return response.json();
    };
    const mixedRoll = (await playerState()).combatRolls.find((roll) => roll.id === "mixed-projection");
    assert.ok(mixedRoll, "a d4 weapon with d8 extra damage survives the server projection");
    assert.deepEqual(mixedRoll.damageDice, [4,8,7]);
    assert.deepEqual(mixedRoll.action.extraDamage, extraDamage);
    assert.equal(mixedRoll.damageTotal, 24);

    const cookie = await login(worker, db, "identity-kevin");
    const dm = await (await worker.fetch(request(`/api/encounters/${code}/join`, {
      method: "POST", headers: { cookie }, body: JSON.stringify({ campaignId: "campaign-force-of-nature" }),
    }), { DB: db }, context())).json();
    const rollId = "private-roll";
    const proposalId = "private-proposal";
    const encounterId = encounter.id;
    await combat.createRoll({ ...rollInput, id: rollId, operationId: "dm-op", participantId: dm.participantId,
      authenticatedActorIdentityId: "identity-kevin", dmPrivate: true });
    assert.equal((await playerState()).combatRolls.some((r) => r.id === rollId), false);
    await combat.releaseAttackOutcome({ encounterId, rollId, outcome: "hit", now: Date.now() });
    await combat.recordDamage({ encounterId, rollId, proposalId, targetTokenId: target.id,
      damageDiceJson: "[4,8,7]", damageTotal: 24, now: Date.now() });
    const pending = await playerState();
    assert.equal(pending.damageProposals.some((p) => p.id === proposalId), false);
    assert.equal(pending.combatRolls.find((r) => r.id === rollId).damageTotal, null);
    await combat.resolveProposal({ encounterId, proposalId, expectedStatus: "pending", status: "applied",
      method: "adjust", finalDamage: 9, participantId: dm.participantId, note: "DM only", historyActionId: null, now: Date.now() });
    const released = await playerState();
    const proposal = released.damageProposals.find((p) => p.id === proposalId);
    assert.deepEqual([proposal.rolledDamage, proposal.finalDamage, proposal.adjudicationNote, proposal.adjudicationMethod], [9, 9, null, null]);
    const summary = released.combatRolls.find((r) => r.id === rollId);
    assert.deepEqual([summary.attackDice, summary.damageDice, summary.damageTotal], [[], [], 9]);
  });
});

test("encounter entry rejects identities outside the selected campaign", async () => {
  await withWorker(async (worker, db) => {
    const encounter = await db.prepare(
      "SELECT code FROM encounters WHERE campaign_id = 'campaign-force-of-nature' ORDER BY id LIMIT 1",
    ).first();
    const unknown = await worker.fetch(request(`/api/encounters/${encounter.code}/join`, {
      method: "POST",
      body: JSON.stringify({ campaignId: "campaign-force-of-nature" }),
    }), { DB: db }, context());
    assert.equal(unknown.status, 401);
    const danCookie = await login(worker, db, "identity-dan");
    const wrongCampaign = await worker.fetch(request(`/api/encounters/${encounter.code}/join`, {
      method: "POST",
      headers: { cookie: danCookie },
      body: JSON.stringify({ campaignId: "campaign-another" }),
    }), { DB: db }, context());
    assert.equal(wrongCampaign.status, 403);
  });
});

test("DM-created encounters stay in the selected campaign and retain character relationships", async () => {
  await withWorker(async (worker, db) => {
    const kevinCookie = await login(worker, db, "identity-kevin");
    const encounter = await db.prepare(
      "SELECT code FROM encounters WHERE campaign_id = 'campaign-force-of-nature' ORDER BY id LIMIT 1",
    ).first();
    const joined = await worker.fetch(request(`/api/encounters/${encounter.code}/join`, {
      method: "POST",
      headers: { cookie: kevinCookie },
      body: JSON.stringify({ campaignId: "campaign-force-of-nature" }),
    }), { DB: db }, context());
    const session = await joined.json();
    const created = await worker.fetch(request(`/api/encounters/${encounter.code}/command`, {
      method: "POST",
      body: JSON.stringify({
        participantId: session.participantId,
        sessionSecret: session.sessionSecret,
        command: "create-scenario",
        payload: { name: "Campaign Relationship Test", mode: "party" },
      }),
    }), { DB: db }, context());
    assert.equal(created.status, 200);
    const result = await created.json();
    const row = await db.prepare("SELECT id, campaign_id FROM encounters WHERE code = ?")
      .bind(result.scenario.code).first();
    assert.equal(row.campaign_id, "campaign-force-of-nature");
    const tokens = await db.prepare(
      "SELECT campaign_character_id FROM tokens WHERE encounter_id = ? ORDER BY campaign_character_id",
    ).bind(row.id).all();
    assert.deepEqual(tokens.results.map(({ campaign_character_id }) => campaign_character_id), [
      "character-dareleth", "character-jelton", "character-malichar",
    ]);
  });
});

test("authorized humans create campaigns, add invited players, and seed a first encounter", async () => {
  await withWorker(async (worker, db) => {
    const danCookie = await login(worker, db, "identity-dan");
    const created = await worker.fetch(request("/api/campaigns", {
      method: "POST",
      headers: { cookie: danCookie },
      body: JSON.stringify({
        name: "Lantern Coast",
        players: [{
          identityId: "identity-barry",
          character: { name: "Old Rowan", className: "Ranger", maxHp: 31, armorClass: 15, speed: 30 },
        }],
      }),
    }), { DB: db }, context());
    assert.equal(created.status, 201);
    const access = await created.json();
    const campaign = access.items.find((item) => item.name === "Lantern Coast");
    assert.equal(campaign.role, "dm");
    assert.deepEqual(campaign.members.map((member) => member.identity.displayName), ["Dan", "Barry"]);
    assert.equal(campaign.members.find((member) => member.identity.id === "identity-barry").characters[0].name, "Old Rowan");

    const added = await worker.fetch(request(`/api/campaigns/${campaign.id}/members`, {
      method: "POST",
      headers: { cookie: danCookie },
      body: JSON.stringify({ identityId: "identity-scott", character: { name: "Mara", className: "Wizard", maxHp: 22, armorClass: 12, speed: 30 } }),
    }), { DB: db }, context());
    assert.equal(added.status, 201);

    const encounter = await worker.fetch(request(`/api/campaigns/${campaign.id}/encounters`, {
      method: "POST",
      headers: { cookie: danCookie },
      body: JSON.stringify({ name: "The Drowned Beacon" }),
    }), { DB: db }, context());
    assert.equal(encounter.status, 201);
    const encounterResult = await encounter.json();
    const tokens = await db.prepare(
      `SELECT name, hp, max_hp, armor_class, campaign_character_id FROM tokens
       WHERE encounter_id = (SELECT id FROM encounters WHERE code = ?) ORDER BY name`,
    ).bind(encounterResult.scenario.code).all();
    assert.deepEqual(tokens.results.map(({ name, hp, max_hp, armor_class }) => ({ name, hp, max_hp, armor_class })), [
      { name: "Mara", hp: 22, max_hp: 22, armor_class: 12 },
      { name: "Old Rowan", hp: 31, max_hp: 31, armor_class: 15 },
    ]);
    assert.ok(tokens.results.every((token) => token.campaign_character_id));
  });
});

test("empty encounter reads, unchanged polls, and authentication before version checks", async () => {
  await withWorker(async (worker, db) => {
    const { id, code } = await db.prepare("SELECT id, code FROM encounters LIMIT 1").first();
    await db.prepare("DELETE FROM effects WHERE encounter_id = ?").bind(id).run();
    await db.prepare("DELETE FROM tokens WHERE encounter_id = ?").bind(id).run();
    const cookie = await login(worker, db, "identity-dan");
    const joined = await worker.fetch(request(`/api/encounters/${code}/join`, {
      method: "POST", headers: { cookie }, body: JSON.stringify({ campaignId: "campaign-force-of-nature" }),
    }), { DB: db }, context());
    const session = await joined.json();
    const headers = {
      "x-operation-id": "empty-scenario-check",
      "x-participant-id": session.participantId,
      "x-session-secret": session.sessionSecret,
    };
    const read = (route, DB = db, auth = headers) =>
      worker.fetch(request(`/api/encounters/${code}/${route}`, { headers: auth }), { DB }, context());

    const response = await read("state");
    assert.equal(response.status, 200);
    assert.match(response.headers.get("x-request-id"), /^[a-f0-9-]{36}$/);
    assert.equal(response.headers.get("x-operation-id"), "empty-scenario-check");
    assert.match(response.headers.get("server-timing"), /request;dur=.*projection;dur=/);
    const state = await response.json();
    assert.equal(state.encounter.code, code);
    assert.deepEqual(state.tokens, []);

    const queries = [];
    const probe = { batch: db.batch.bind(db), prepare(sql) { queries.push(sql); return db.prepare(sql); } };
    const route = `events?since=${state.encounter.version}`;
    assert.equal((await read(route, probe)).status, 204);
    assert.doesNotMatch(queries.join(" "), /map_package_json|setup_json|dm_briefing|journal_json|FROM tokens/i);
    assert.equal(queries.filter((sql) => /^\s*SELECT/i.test(sql)).length, 1);
    assert.equal((await read(route, db, {})).status, 401);
    assert.equal((await read(route, db, { ...headers, "x-session-secret": "wrong" })).status, 401);
    await db.prepare("UPDATE encounters SET version = version + 1 WHERE id = ?").bind(id).run();
    const changed = await read(route);
    assert.equal(changed.status, 200);
    assert.equal((await changed.json()).encounter.version, state.encounter.version + 1);
  });
});

function request(path, init = {}) {
  return new Request(`http://localhost${path}`, {
    ...init,
    headers: { "CF-Connecting-IP": "192.0.2.44", "content-type": "application/json", ...(init.headers ?? {}) },
  });
}

function context() {
  return { waitUntil() {}, passThroughOnException() {} };
}

async function login(worker, db, identityId) {
  const response = await worker.fetch(request("/api/auth/dev-login", {
    method: "POST",
    body: JSON.stringify({ identityId }),
  }), { DB: db }, context());
  assert.equal(response.status, 200);
  return response.headers.get("set-cookie").split(";", 1)[0];
}

async function withWorker(run) {
  await withDatabase(async (db) => {
    const workerUrl = new URL("../dist/server/index.js", import.meta.url);
    workerUrl.searchParams.set("campaign-access-test", `${process.pid}-${Date.now()}-${Math.random()}`);
    const { default: worker } = await import(workerUrl.href);
    await run(worker, db);
  });
}
test("Alder Crossing runs privately for a different DM, freezes heroes and separates check audiences",async()=>{
  await withWorker(async(worker,db)=>{
    const cookies={};
    for(const name of ["dan","barry","kevin"])cookies[name]=await login(worker,db,"identity-"+name);
    const call=async(name,path,body,status=200)=>{
      const r=await worker.fetch(request(path,{method:body?"POST":"GET",headers:{cookie:cookies[name],"content-type":"application/json"},body:body?JSON.stringify(body):undefined}),{DB:db},context());
      const data=await r.json();
      assert.equal(r.status,status,JSON.stringify(data).slice(0,240));
      return data;
    };
    const {createdId,items}=await call("dan","/api/campaigns",{name:"River Watch",starter:"roll",players:["barry","kevin"].map(p=>({identityId:"identity-"+p,character:null}))},201);
    const campaign=items.find(c=>c.id===createdId);
    assert.equal(campaign.scoreMethod,"roll");
    const base="/api/encounters/"+campaign.encounters[0].code;
    const join=name=>call(name,base+"/join",{campaignId:campaign.id});
    const dm=await join("dan"),first=await join("barry"),second=await join("kevin");
    const command=(session,command,payload,status=200)=>call(session.participantName.toLowerCase(),base+"/command",{participantId:session.participantId,sessionSecret:session.sessionSecret,command,payload},status);
    const log=(s,event,status)=>command(s,"journal",{event},status);
    assert.equal(dm.state.encounter.mapPackage?.id,"alder-waterworks-v1");
    assert.equal(dm.state.encounter.mapPackage.notes.length,2);
    assert.equal(dm.state.tokens.length,3);
    assert.equal(dm.state.journal.plan.scenes.length,4);
    assert.equal(first.state.journal.plan,undefined);
    assert.equal(first.state.tokens.length,2);
    assert.equal(first.state.tokens.filter(t=>t.hero).length,1);
    const token=first.state.tokens.find(t=>t.hero);
    assert.equal(token.hero.career,"Fighter");
    assert.equal(token.maxHp,13);
    assert.equal(first.state.combatActions.length,3);
    assert.equal(first.state.table.dm,"Dan");
    const whisper={message:"Look to the river",recipientName:"Kevin"};
    await command(first,"send-chat-message",whisper,403);
    await command(dm,"send-chat-message",whisper);
    assert.equal((await join("kevin")).state.chatMessages.length,1);
    assert.equal((await join("barry")).state.chatMessages.length,0);
    await log(first,{type:"ruling",text:"DM",private:true},403);
    await log(dm,{type:"ruling",text:"A mystery",private:true});
    const event={type:"request",tokenId:token.id,test:"Athletics",dc:12,mode:"advantage",private:true,reason:"Lever",reveal:false,modifier:0};
    const {state}=await log(dm,event),check=state.journal.checks[0];
    assert.equal(check.modifier,5);
    const player=(await join("barry")).state;
    assert.equal(player.journal.rulings.length,0);
    assert.equal(player.journal.checks[0].dc,null);
    assert.equal((await join("kevin")).state.journal.checks.length,0);
    const answer={type:"answer",id:check.id,manual:[3,11]};
    await log(second,answer,403);
    assert.equal((await log(first,answer)).state.journal.checks[0].total,16);
    assert.equal((await log(first,{...answer,manual:[]})).state.journal.checks[0].total,16);
    const spend={type:"resource",tokenId:token.id,index:1,delta:1};
    await log(second,spend,403);
    assert.equal((await log(first,spend)).state.journal.spent[token.id][1],1);
    const heroPath="/api/campaigns/"+createdId+"/hero";
    const edit=async(input,status)=>(await call("barry",heroPath,input,status)).items?.find(c=>c.id===createdId);
    const roll={intent:"finish",hero:{...token.hero,level:3,rolls:Array(6).fill([6,6,6,6])},revision:0};
    const drafted=await edit(roll);
    assert.equal(drafted.heroDraft.level,1);
    assert.equal(drafted.heroDraft.rolls.length,6);
    assert.equal(drafted.members.find(m=>m.identity.displayName==="Kevin").characters[0].maxHp,undefined);
    await edit(roll,409);
    const saved=await edit({intent:"activate",revision:1,hero:{...drafted.heroDraft,name:"Wren",rolls:[]}});
    assert.deepEqual(saved.characters[0].hero.rolls,drafted.heroDraft.rolls);
    const award={intent:"advance",characterId:token.campaignCharacterId,revision:2};
    await call("dan",heroPath,{...award,intent:"lower"},409);
    await edit(award,409);
    await call("dan",heroPath,award);
    assert.equal((await join("barry")).state.tokens.find(t=>t.hero).name,token.name);
    await log(dm,{type:"refresh",tokenId:token.id});
    const updated=await join("barry");
    assert.equal(updated.state.tokens.find(t=>t.hero).hero.level,2);
    assert.equal(updated.state.tokens.find(t=>t.hero).name,"Wren");
    const levelTwo = updated.state.tokens.find(t=>t.hero).hero;
    const privateBuild = await edit({intent:"draft",revision:3,hero:{...levelTwo,name:"Private Wren"}});
    const lower = {...award,intent:"lower",revision:levelTwo.revision,hero:{...levelTwo,level:3,rolls:[]}};
    await edit(lower,409);
    const reduced = (await call("dan",heroPath,lower)).items.find(c=>c.id===createdId);
    const lowered = reduced.characters.find(c=>c.id===token.campaignCharacterId);
    assert.deepEqual(lowered.hero,{...levelTwo,level:1,revision:4});
    assert.equal(lowered.maxHp,saved.characters[0].maxHp);
    assert.equal(reduced.heroDraft,undefined);
    await call("dan",heroPath,lower,409);
    const own = (await call("barry","/api/campaigns")).items.find(c=>c.id===createdId);
    assert.deepEqual(own.heroDraft,{...privateBuild.heroDraft,level:1});
    assert.equal((await join("barry")).state.tokens.find(t=>t.hero).hero.level,2);
    await log(dm,{type:"refresh",tokenId:token.id});
    const imported=(await join("barry")).state.tokens.find(t=>t.hero);
    assert.deepEqual(imported.hero,lowered.hero);
    assert.equal(imported.hp,lowered.maxHp);
    const restored = (await call("dan",heroPath,{...award,revision:4})).items.find(c=>c.id===createdId);
    assert.deepEqual(restored.characters.find(c=>c.id===token.campaignCharacterId).hero,{...levelTwo,revision:5});
    await log(dm,{type:"refresh",tokenId:token.id});
    const attempt={attackerTokenId:token.id,targetTokenId:first.state.tokens.find(t=>!t.hero).id,rollMode:"normal"};
    await command(updated,"roll-attack",{...attempt,operationId:crypto.randomUUID(),actionProfileId:updated.state.combatActions[0].id},404);
    const latest=await join("barry");
    const attack=await command(latest,"roll-attack",{...attempt,operationId:crypto.randomUUID(),actionProfileId:latest.state.combatActions[0].id});
    assert.equal(attack.state.combatRolls[0].action.name,"Greatsword");
    const other=await call("dan","/api/campaigns/"+createdId+"/encounters",{name:"The far bank"},201);
    const secondRoom=await call("barry","/api/encounters/"+other.scenario.code+"/join",{campaignId:createdId});
    assert.equal(secondRoom.state.tokens.find(t=>t.hero).hero.level,2);
    assert.deepEqual(secondRoom.state.journal.spent,{});
    await log(dm,{type:"ruling",text:"Water is shallow",private:false});
    const next=await call("barry","/api/encounters/"+other.scenario.code+"/join",{campaignId:createdId});
    assert.deepEqual(next.state.journal.rulings.map(r=>r.text),["Water is shallow"]);
    assert.equal(next.state.journal.checks.length,0);
    assert.equal(next.state.journal.plan,undefined);
    const plan={...dm.state.journal.plan,current:1};
    const savedPlan=await log(dm,{type:"plan",plan});
    assert.equal(savedPlan.state.journal.plan.revision,1);
    await log(dm,{type:"plan",plan},409);
    const ready={intent:"quick",revision:0,career:"Cleric",name:"Iris",pronouns:"she",motive:"The boat"};
    const quick=await call("kevin",heroPath,ready);
    assert.equal(quick.items.find(c=>c.id===createdId).characters[0].hero.name,"Iris");
    const catalog=await call("dan","/api/creatures?edition=5.2.1");
    assert.equal(catalog.items.length,3);
    const wolf=catalog.items.find(c=>c.id==="alder-24-wolf");
    const placed=await command(dm,"create-token",{name:"Pack",kind:"monster",size:wolf.size,speed:40,armorClass:12,hp:11,maxHp:11,artAsset:wolf.artAsset,catalogCreatureId:wolf.id,x:7,y:7});
    const wolfId=placed.state.tokens.find(t=>t.name==="Pack").id;
    assert.ok(placed.state.combatActions.find(a=>a.applicableTokenIds.includes(wolfId)&&a.name==="Bite"));
  });
});

test("only the DM can trash the confirmed copy, restore it within 30 days and retire its old sessions", async () => {
  await withWorker(async (worker, db) => {
    const dm = await login(worker, db, "identity-dan");
    const player = await login(worker, db, "identity-barry");
    async function call(cookie, path, method = "GET", data, status = 200, headers = {}) {
      const response = await worker.fetch(request(path, {
        headers: { cookie, "content-type": "application/json", ...headers },
        method, body: JSON.stringify(data),
      }), { DB: db }, context());
      const result = await response.json();
      assert.equal(response.status, status, JSON.stringify(result).slice(0, 200));
      return result;
    }
    const create = async () => {
      const result = await call(dm, "/api/campaigns", "POST", {
        name: "The Red River", starter: "roll",
        players: ["barry", "kevin"].map(p => ({ identityId: "identity-" + p, character: null })),
      }, 201);
      return result.items.find(c => c.id === result.createdId);
    };
    const original = await create();
    const copy = await create();
    const path = "/api/campaigns/" + copy.id;
    const base = "/api/encounters/" + copy.encounters[0].code;
    const join = () => call(player, base + "/join", "POST", { campaignId: copy.id });
    const session = await join();
    const confirmation = { name: copy.name, confirmSlug: copy.slug };
    await call(player, path, "DELETE", confirmation, 403);
    await call(dm, path, "DELETE", {}, 400);
    await call(dm, path, "DELETE", { ...confirmation, confirmSlug: original.slug }, 409);
    const deleted = await call(dm, path, "DELETE", confirmation);
    assert.ok(deleted.items.some(c => c.id === original.id));
    assert.ok(!deleted.items.some(c => c.id === copy.id));
    const [entry] = deleted.trash;
    assert.equal(entry.id, copy.id);
    assert.equal(entry.encounterCount, 1);
    assert.equal(entry.expiresAt - entry.deletedAt, 30 * 86400000);
    const listing = await call(player, "/api/campaigns");
    assert.ok(!listing.items.some(c => c.id === copy.id));
    assert.deepEqual(listing.trash, []);
    assert.ok(!(await call(player, "/api/encounters")).items.some(e => e.code === copy.encounters[0].code));
    await call(player, base + "/join", "POST", { campaignId: copy.id }, 404);
    await call(dm, path, "PATCH", { name: "Renamed" }, 404);
    await call(dm, path + "/encounters", "POST", { name: "Ghost" }, 404);
    const sessionBody = { participantId: session.participantId, sessionSecret: session.sessionSecret };
    await call(player, base + "/command", "POST", { ...sessionBody, command: "undo", payload: {} }, 404);
    const restore = { deletedAt: entry.deletedAt };
    await call(player, path + "/restore", "POST", restore, 403);
    await call(dm, path + "/restore", "POST", { deletedAt: entry.deletedAt - 1 }, 409);
    const restored = await call(dm, path + "/restore", "POST", restore);
    assert.deepEqual(restored.trash, []);
    assert.deepEqual(restored.items.find(c => c.id === copy.id).encounters, copy.encounters);
    await call(player, base + "/command", "POST", { ...sessionBody, command: "undo", payload: {} }, 401);
    const rejoined = await join();
    assert.deepEqual(rejoined.state.tokens.map(t => t.id), session.state.tokens.map(t => t.id));

    const { purgeExpiredCampaign } = await import("../worker/adapters/d1-campaign-trash.ts");
    const { reconcileStorageLifecycle } = await import("../worker/adapters/d1-storage-lifecycle.ts");
    const encounter = await db.prepare("SELECT id FROM encounters WHERE campaign_id = ?").bind(copy.id).first();
    await db.prepare(`INSERT INTO handouts (id, encounter_id, title, display_key, thumbnail_key, mime_type,
      width, height, display_bytes, thumbnail_bytes, created_by, created_at, updated_at)
      VALUES ('test-proof', ?, 'Evidence', 'display-proof', 'thumb-proof', 'image/webp', 20, 20, 100, 100, 'DM', 1, 1)`)
      .bind(encounter.id).run();
    const [again] = (await call(dm, path, "DELETE", confirmation)).trash;
    const present = () => db.prepare("SELECT id FROM campaigns WHERE id = ?").bind(copy.id).first();
    await purgeExpiredCampaign(db, again.expiresAt - 1);
    assert.ok(await present());
    await db.prepare("UPDATE campaigns SET deleted_at = 1 WHERE id = ?").bind(copy.id).run();
    await call(dm, path + "/restore", "POST", { deletedAt: 1 }, 409);
    await purgeExpiredCampaign(db, Date.now());
    assert.equal(await present(), null);
    assert.ok(await db.prepare("SELECT id FROM campaigns WHERE id = ?").bind(original.id).first());
    assert.equal(await db.prepare("SELECT id FROM handouts WHERE id='test-proof'").first(), null);
    const removed = [];
    await reconcileStorageLifecycle(db, { delete: async key => removed.push(key) });
    assert.deepEqual(removed.sort(), ["display-proof", "thumb-proof"]);
  });
});

test("live deltas refresh catalog changes and remove a non-owned token moved behind shared fog", async () => {
  const { computeStateDigests, encodeSectionDigestsHeader } = await import("../shared/state-delta.ts");
  await withWorker(async (worker, db) => {
    const base = "/api/encounters/EMBER-KEEP";
    const setup = {
      format: "dnd-map-setup", version: 1, walls: [], portals: [], labels: [], notes: [],
      fog: { mode: "shared", walls: [], doors: [], circles: [],
        sharedPolygon: [{x:0,y:0},{x:4,y:0},{x:4,y:4},{x:0,y:4}] },
    };
    await db.prepare("UPDATE encounters SET active_map_setup_json=?, strict_movement=0 WHERE code='EMBER-KEEP'")
      .bind(JSON.stringify(setup)).run();
    const join = async (identity) => {
      const cookie = await login(worker, db, identity);
      const response = await worker.fetch(request(base + "/join", { method: "POST", headers: { cookie },
        body: JSON.stringify({ campaignId: "campaign-force-of-nature" }) }), { DB: db }, context());
      assert.equal(response.status, 200);
      return response.json();
    };
    const headers = session => ({
      "x-participant-id": session.participantId, "x-session-secret": session.sessionSecret,
      "x-state-delta": "1", "x-known-version": String(session.state.encounter.version),
      "x-state-digests": encodeSectionDigestsHeader(computeStateDigests(session.state)),
    });
    const dm = await join("identity-kevin");
    const image = dm.state.mapImages[0];
    await db.prepare("UPDATE map_images SET name='Updated terrain' WHERE id=?").bind(image.id).run();
    const refresh = await worker.fetch(request(base + "/state", { headers: headers(dm) }), { DB: db }, context());
    const delta = await refresh.json();
    assert.equal(delta.kind, "delta");
    assert.equal(delta.mapImages.find(item => item.id === image.id).name, "Updated terrain");
    const player = await join("identity-dan");
    assert.equal(player.state.encounter.fogVisibility.mode, "shared");
    const target = player.state.tokens.find(t => !t.controlledByViewer && t.kind !== "spell-effect");
    assert.ok(target);
    const preview = async (version, x) => {
      const sent = await worker.fetch(request(base + "/preview", { method: "POST",
        body: JSON.stringify({ participantId: dm.participantId, sessionSecret: dm.sessionSecret,
          tokenId: target.id, x, y: 2 }) }), { DB: db }, context());
      assert.equal(sent.status, 200);
      const poll = await worker.fetch(request(base + "/events?since=" + version + "&previewHash=previous",
        { headers: headers(player) }), { DB: db }, context());
      assert.equal(poll.status, 200);
      return (await poll.json()).previews;
    };
    assert.equal((await preview(player.state.encounter.version, 6)).length, 1);
    assert.deepEqual(await preview(player.state.encounter.version, 2), [], "cached sight filters the destination");
    const moved = await worker.fetch(request(base + "/move", { method: "POST", headers: headers(player),
      body: JSON.stringify({ participantId: player.participantId, sessionSecret: player.sessionSecret,
        tokenId: target.id, x: 2, y: 2 }) }), { DB: db }, context());
    assert.equal(moved.status, 200);
    const { state } = await moved.json();
    assert.equal(state.kind, "delta");
    assert.equal(state.tokenPatch, undefined);
    assert.ok(!state.tokens.some(t => t.id === target.id));
    assert.deepEqual(await preview(state.encounter.version, 6), [], "the new version hides the committed origin");
  });
});
