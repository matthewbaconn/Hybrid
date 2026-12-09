const FIRST_ID = 85000000;
export function workoutNotifications(dates, time, now = new Date()) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return [];
  const limit = new Date(now); limit.setDate(limit.getDate() + 30);
  return [...new Set(dates)].sort().flatMap(day => {
    const at = new Date(day + 'T' + time + ':00');
    if (!(at > now && at <= limit)) return [];
    return [{id:FIRST_ID + Math.round(Date.parse(day + 'T00:00:00Z') / 86400000),
      title:'Mileset', body:'Your reminder is ready.', schedule:{at}}];
  });
}

export function reminderManager(plugin) {
  let chain = Promise.resolve(), last = '';
  function sync(dates, time) {
    const notifications = workoutNotifications(dates, time);
    const key = JSON.stringify(notifications);
    const job = chain.then(async () => {
      if (key === last) return;
      const { notifications: pending } = await plugin.getPending();
      const ours = pending.filter(n => n.id >= FIRST_ID && n.id < FIRST_ID + 100000);
      if (ours.length) await plugin.cancel({notifications:ours.map(({id}) => ({id}))});
      if (notifications.length) {
        if ((await plugin.checkPermissions()).display !== 'granted') throw new Error('Allow notifications for Mileset in iPhone Settings.');
        await plugin.schedule({notifications});
      }
      last = key;
    });
    chain = job.catch(() => { last = ''; });
    return job;
  }
  return { sync, async authorize() { return (await plugin.requestPermissions()).display === 'granted'; } };
}

