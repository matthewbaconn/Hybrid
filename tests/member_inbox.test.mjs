import test from "node:test";
import assert from "node:assert/strict";
import {route,attempt} from "./member_inbox.mjs";

const run={id:"123",url:"https://example.org/run"};
const complete={status:"complete",findings:false};
function mock(state,reply=()=>complete){
  const calls=[],events=[];
  return {calls,events,state,log:async line=>events.push(line),
    execute:async(owner,job)=>{calls.push([owner,job.phase]);return reply(owner,job)}};
}
for(const [state,winner,count] of [
  [{},"codex",0],
  [{codex:"down"},"antigravity",1],
  [{codex:"down",antigravity:"down"},"claude_code",2]
]){
  test(winner+" takes sweep and fixes",async()=>{
    const m=mock(state);
    await route({...run,failed:true},m);
    assert.deepEqual(m.calls,[[winner,"sweep"],[winner,"fix"]]);
    const logs=m.events.filter(line=>line.includes("handed"));
    assert.equal(logs.length,count*2);
    for(const line of logs) assert.match(line,/because down/);
    if(count) assert.match(logs[0],/Codex to Antigravity/);
    if(count===2) assert.match(logs[1],/Antigravity to Claude Code/);
  });
}
test("new findings restart with Codex after missed report",async()=>{
  const m=mock({},(owner,job)=>job.phase==="fix"?complete:owner==="codex"?
    {reason:"missed report deadline"}:{...complete,findings:true});
  await route(run,m);
  assert.deepEqual(m.calls,[["codex","sweep"],["antigravity","sweep"],["codex","fix"]]);
  assert.match(m.events[0],/missed report deadline/);
});
test("build follows caps and allowance",async()=>{
  const m=mock({codex:"capped",antigravity:"out of allowance"});
  await route({...run,build:true},m);
  assert.deepEqual(m.calls,[["claude_code","build"]]);
  assert.match(m.events[0],/capped/);
  assert.match(m.events[1],/out of allowance/);
});
test("Duet receives reporting only",async()=>{
  const m=mock({},()=>({reason:"down"}));
  await assert.rejects(route(run,m),/exhausted/);
  assert.equal(m.calls.length,3);
  assert.match(m.events.at(-1),/Claude Code to Duet .*report only/);
});
test("clean sweep ends without a fix",async()=>{
  const m=mock({});
  await route(run,m);
  assert.deepEqual(m.calls,[["codex","sweep"]]);
});

import {EventEmitter} from "node:events";
import {PassThrough} from "node:stream";
test("runner output, incomplete exit, unavailable command and deadline",async()=>{
  let killed=false;
  function invoke(output,code=0){
    return attempt("codex",{phase:"sweep",id:"run",brief:"check"},50,["test"],()=>{
      if(output==="blocked") throw Error("spawn denied");
      const child=Object.assign(new EventEmitter(),{
        stdout:new PassThrough(),stderr:new PassThrough(),stdin:new PassThrough(),
        kill(){killed=true}
      });
      child.stdin.on("finish",()=>{
        if(output===null) return;
        child.stdout.write(output);
        child.emit("close",code);
      });
      return child;
    });
  }
  assert.deepEqual(await invoke(JSON.stringify(complete)),complete);
  assert.equal((await invoke("")).reason,"missing report");
  assert.equal((await invoke("blocked")).reason,"down");
  assert.equal((await invoke("usage limit reached",1)).reason,"capped");
  assert.equal((await invoke(null)).reason,"missed report deadline");
  assert.equal(killed,true);
});
