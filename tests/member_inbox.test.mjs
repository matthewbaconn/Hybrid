import test from "node:test";
import assert from "node:assert/strict";
import {route,screens} from "./member_inbox.mjs";
test("only known screen names enter briefs",()=>{
  assert.deepEqual(screens(["sweep-Food-Today-Food-bad-failure"]),["Food","Today"]);
  assert.deepEqual(screens(["sweep-Plan-failure"]),["Plan","Logic"]);
  assert.deepEqual(screens(["untrusted"]),["Setup"]);
});
test("skip queued duplicates and use the shorter queue",async()=>{
  const sent=[];
  await route(["Plan","Today","Coach"],{id:"123",url:"test"},async(owner,body)=>{
    if(owner!=="queue") return {tasks:owner==="codex"?[{area:"Hybrid member sweep/Plan"}]:[]};
    assert.equal(body.params.name,"agent_queue");
    sent.push(body.params.arguments.owner);
    return {result:{content:[{text:JSON.stringify({task_id:sent.length,status:"queued"})}]}};
  });
  assert.deepEqual(sent,["antigravity","antigravity"]);
});
test("rejected tasks fail delivery",async()=>{
  await assert.rejects(route(["Food"],{id:"123"},async()=>({tasks:[]})),/Food/);
});
