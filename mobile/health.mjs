// Return only local completion marks. Same-day provider activities take precedence.
const kinds = { easy: 'run', long: 'run', workout: 'run', race: 'run', lift: 'lift', bike: 'bike', swim: 'swim', walk: 'walk' };
export function healthMarks(workouts, dayOf, activities, alreadyDone, matches) {
  const marks = {};
  for (const {date, kind} of workouts) {
    const day = dayOf(date);
    if (!day || activities.some(a => a.date === date && (a.type === kind || (kind === 'walk' && /walk/i.test(a.sport || a.name))))) continue;
    const indices = day.sessions.flatMap((s, i) => kinds[s.type] === kind && !s.multi ? [i] : []);
    // Without a session identity, never guess between double workouts of the same sport.
    if (indices.length !== 1) continue;
    const i = indices[0], key = date + '-' + i;
    if (!alreadyDone[key] && !matches(date)[i]) marks[key] = JSON.stringify([day.sessions[i].type, day.sessions[i].title]);
  }
  return marks;
}

