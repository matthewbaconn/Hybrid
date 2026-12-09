import assert from 'node:assert/strict';
import { healthMarks } from './health.mjs';
const date = '2026-12-04', run = {date,kind:'run'}, lift = {date,kind:'lift'};
const day = () => ({sessions:[{type:'easy',title:'Easy run'},{type:'lift',title:'Strength'}]});
const match = (rows, activities=[], done={}) => healthMarks(rows, day, activities, done, () => ({}));
assert.deepEqual(Object.keys(match([run,run,lift])), [date+'-0',date+'-1']);
assert.deepEqual(match([run],[{date,type:'run',source:'garmin'}]), {});
assert.deepEqual(match([run],[{date,type:'run',source:'strava'}]), {});
assert.deepEqual(match([run],[],{[date+'-0']:1}), {});
assert.deepEqual(match([]), {});
assert.deepEqual(healthMarks([run],()=>({sessions:[day().sessions[0],day().sessions[0]]}),[],{},()=>({})), {});
console.log('Passed Health workout matching, ambiguity, duplicate and empty-read checks.');

