// Numbers nobody can do (Dec 30, 2026): a test saved 3 miles after 3 minutes and 1,310 lb where 135 was typed over 10. The installed
// iPhone app can't be changed from here, so the server checks what any app sends before it is saved. Only values past world records
// are caught: everything a person could really do goes through untouched. tests/number_sense.mjs
const FASTEST = {run: 220, bike: 60, swim: 700, other: 60};   // seconds a mile, each a little faster than the world's best
const HEAVY = /leg press|sled|calf|hip thrust|hack|belt squat|rack pull|carry/i;   // machines and short lifts that do go past 1,200 lb

// true when the distance can't have been covered in that time. Minutes are whole, so half a minute is given back.
export const tooFast = (type, mi, minutes) => mi >= .5 && minutes > 0 && (minutes + .5) * 60 / mi < (FASTEST[type] || 60);

/* A typed workout gets a message, so the person can correct it (the form stays open with what they typed). One the phone coach saved
   by itself (cid) may have waited offline, where a refusal would throw the workout away: it is kept, without the distance nobody measured. */
export function checkWorkout({type, mi, minutes, avg_hr}, {auto = false, route = false} = {}){
  if (auto) return {mi: !route && tooFast(type, mi, minutes) ? 0 : mi};
  if (mi > 200) return {mi, err: "That distance is too long. Check the number."};
  if (minutes > 2880) return {mi, err: "That time is too long. Check the minutes."};
  if (avg_hr > 250) return {mi, err: "That heart rate is too high. Check the number."};
  if (mi >= .5 && minutes > 360 && minutes / mi > 120) return {mi, err: "That time is too long for that distance. Check both numbers."};   // 3 miles in 30 hours
  return tooFast(type, mi, minutes) ? {mi, err: "That distance is too far for that time. Check both numbers."} : {mi};
}
export const checkLift = (ex, lb) => lb > 1200 && !HEAVY.test(ex) ? "Check the weight for " + String(ex).trim().slice(0, 60) + ". It looks like a typing slip." : "";
