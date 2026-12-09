import assert from 'node:assert/strict';
import {workoutNotifications, reminderManager} from './reminders.mjs';
const now = new Date('2026-12-09T10:00:00');
const notes = workoutNotifications(['2026-12-08','2026-12-10','2026-12-10','2027-03-01'], '09:00', now);
assert.equal(notes.length, 1); assert.equal(notes[0].body, 'Your reminder is ready.');
assert.deepEqual(workoutNotifications(['2026-12-10'], '', now), []);
let cancelled, asked = 0, scheduled = 0;
const manager = reminderManager({getPending: async () => ({notifications:[notes[0],{id:123}]}),
  cancel:async v=>{cancelled=v.notifications},requestPermissions:async()=>{asked++;return {display:'denied'}},schedule:async()=>scheduled++});
await manager.sync([], ''); assert.equal(asked,0); assert.equal(scheduled,0); assert.deepEqual(cancelled,[{id:notes[0].id}]);
assert.equal(await manager.authorize(),false);
console.log('Passed reminder defaults, permission, deduplication, date window and cancellation checks.');

