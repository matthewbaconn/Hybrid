/* Comments on a friend's shared workout (Dec 22, 2026). Only api/community.mjs uses this. The rules, each tested in tests/community.mjs:
   - Friends only: the workout's owner and the owner's friends read and write. Someone who sees a workout through a club sees no
     comments, so a club nickname never gets linked to a name.
   - A comment shows while its writer is still a friend of the owner with their profile on. A block hides it both ways.
   - You delete your own; the workout's owner deletes any on theirs. "Friends can comment" off hides them all and stops new ones.
   - Apple 1.2: word filter, no links, report (hidden for everyone at the first one until we decide), block.
   - Never given to the AI, never in a log. */
import { badComment } from "./community_words.mjs";
const MAX = 200, HOLD = 200;
const LINK = /https?:|www\.|\b[a-z0-9-]{2,}\.(com|net|org|io|app|ly|gg|tv|info|xyz|link|site|shop|store|ru|cc)\b/i;
const cut = (t, n) => { const a = [...String(t || "")]; return a.length > n ? a.slice(0, n - 1).join("").trimEnd() + "…" : a.join(""); };
const WHAT = {run: "run", bike: "ride", swim: "swim"};
/* two short lines (tests/notif_copy.mjs). xs = [{kind, name, text}], newest last, all on one workout */
export function commentPush(x){
  const last = x.xs[x.xs.length - 1], n = x.xs.length, w = WHAT[x.type] || "workout", url = "./#post=" + x.sid, tag = "co-" + String(x.sid).slice(0, 8);
  const first = t => { const v = String(t || "").trim().split(/\s+/)[0] || "Someone"; return v.length > 14 ? v.slice(0, 13) + "…" : v; };
  if (last.kind === "reply") return {title: first(last.name) + " replied", body: "\u201c" + cut(last.text, 86) + "\u201d", url, tag};
  const long = first(last.name) + " commented on your " + w;
  if (n === 1) return {title: long.length <= 34 ? long : first(last.name) + " commented", body: "\u201c" + cut(last.text, 86) + "\u201d", url, tag};
  const who = [...new Set(x.xs.map(c => first(c.name)))], rest = who.slice(0, 2);
  return {title: n + " comments on your " + w, body: who.length === 1 ? "From " + who[0] + "." : who.length === 2 ? rest.join(" and ") + "." : rest.join(", ") + " and " + (who.length - 2) + " more.", url, tag};
}
export const COMMENT_SOCIAL = {comment: "n_comments", reply: "n_comments"};

export function comments(H){
  const {bad, all, clean, SEEN, FROM, PHOTO, FRIENDS, NOT_BLOCKED, seeShare, rel, ping, flush, later, limitBurst, rand, now, cleanText, nickKey} = H;
  // what ?1 may read: c = the comment, cp = its writer's profile, s = the shared workout
  const VIS = "c.hidden = 0 AND cp.status = 'on' AND (c.user_id = s.user_id OR " + FRIENDS("c.user_id", "s.user_id") + ") AND " + NOT_BLOCKED("?1", "c.user_id") + " AND NOT EXISTS (SELECT 1 FROM community_reports cr WHERE cr.comment_id = c.id AND cr.reporter_id = ?1)";
  const ON = " FROM community_comments c JOIN community_profiles cp ON cp.user_id = c.user_id WHERE c.share_id = s.id AND " + VIS;
  /* two extra columns for every shared workout: how many comments, and the newest one. NULL = comments are off */
  const COLS = "CASE WHEN p.comments = 1 THEN (SELECT COUNT(*)" + ON + ") END AS cn, CASE WHEN p.comments = 1 THEN (SELECT json_object('n', cp.name, 't', c.text, 'me', c.user_id = ?1)" + ON + " ORDER BY c.created DESC, c.rowid DESC LIMIT 1) END AS cl";
  const okText = t => t && !badComment(t, nickKey) ? t : null;
  const onPost = r => { if (r.cn == null) return {comments: null}; let l = null; try { l = JSON.parse(r.cl); } catch(e){} const t = l && okText(l.t); return {comments: r.cn, ...(t ? {last: {name: clean(l.n, "Athlete"), text: t, you: !!l.me}} : {})}; };
  // one comment ?1 may read right now, or null: the bell, the pushes, a report and a block all ask this
  const one = (env, me, id) => env.DB.prepare("SELECT c.id, c.share_id AS sid, c.user_id AS uid, c.text, c.created, s.user_id AS owner, cp.name, COALESCE(a.type_set, a.type) AS type" + FROM + " JOIN community_comments c ON c.share_id = s.id JOIN community_profiles cp ON cp.user_id = c.user_id" + SEEN + " AND p.comments = 1 AND " + VIS + " AND c.id = ?2 AND (s.user_id = ?1 OR " + FRIENDS("?1", "s.user_id") + ")").bind(me, String(id || "")).first();
  const need = async (env, me, id) => { const c = await one(env, me, id); if (!c) throw bad(404, "That comment isn't there anymore."); return c; };
  /* the workout, for its owner and the owner's friends only */
  const open = async (env, me, sid) => {
    const s = await seeShare(env, me, sid); if (s.uid !== me && await rel(env, me, s.uid) !== "friends") throw bad(404, "That workout isn't shared anymore.");
    return {...s, on: s.cn != null};
  };
  const list = async (env, me, s) => ({sid: s.sid, on: s.on, mine: s.uid === me, who: clean(s.pname, "Athlete"), type: s.type, title: clean(s.title, null), items: !s.on ? [] : (await all(env.DB.prepare("SELECT c.id, c.user_id AS uid, c.text, c.created, cp.name, CASE WHEN c.user_id = ?1 OR " + FRIENDS("?1", "c.user_id") + " THEN cp.handle END AS handle, " + PHOTO("?1", "c.user_id") + " AS photo FROM community_shares s JOIN community_comments c ON c.share_id = s.id JOIN community_profiles cp ON cp.user_id = c.user_id WHERE s.id = ?2 AND " + VIS + " ORDER BY c.created, c.rowid LIMIT " + HOLD).bind(me, s.sid)))
    .map(c => ({id: c.id, name: clean(c.name, "Athlete"), handle: c.handle || null, photo: c.photo || null, text: okText(c.text), at: c.created, you: c.uid === me, owner: c.uid === s.uid})).filter(c => c.text)});

  async function route(env, ctx, M, at, b, me){
    if (M !== "POST") return null;
    if (at === "/comments") return list(env, me, await open(env, me, b.sid));
    if (at === "/comments-on"){ await env.DB.prepare("UPDATE community_profiles SET comments = ? WHERE user_id = ?").bind(b.on === false ? 0 : 1, me).run(); return {ok: true, comments: b.on !== false}; }
    if (at === "/comment-delete"){ await env.DB.prepare("DELETE FROM community_comments WHERE id = ?1 AND (user_id = ?2 OR share_id IN (SELECT id FROM community_shares WHERE user_id = ?2))").bind(String(b.id || ""), me).run(); return {ok: true}; }
    if (at !== "/comment") return null;
    await limitBurst(env, "comm-c:" + me);
    const s = await open(env, me, b.sid); if (!s.on) throw bad(403, "Comments are off for this workout.");
    const t = cleanText(b.text, 2000);
    if (!/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(t)) throw bad(400, "Write something first.");
    if (t.length > MAX) throw bad(400, "Keep it under " + MAX + " characters.");
    if (LINK.test(t)) throw bad(400, "Links can't go in comments.");
    if (badComment(t, nickKey)) throw bad(400, "That has a word we don't allow. Change it and send it again.");
    // a double tap or a retry on a bad connection posts once
    const same = await env.DB.prepare("SELECT 1 FROM community_comments WHERE share_id = ? AND user_id = ? AND text = ? AND created > ?").bind(s.sid, me, t, new Date(Date.now() - 60e3).toISOString()).first();
    if (!same){
      const id = rand(12), r = await env.DB.prepare("INSERT INTO community_comments (id, share_id, user_id, text, created) SELECT ?1, ?2, ?3, ?4, ?5 WHERE (SELECT COUNT(*) FROM community_comments WHERE share_id = ?2) < " + HOLD).bind(id, s.sid, me, t, now()).run();
      if (!r.meta.changes) throw bad(400, "This workout has all the comments it can hold.");
      // the owner hears about a friend's comment; when the owner answers, the friends who wrote there hear about that. Nobody else.
      const to = s.uid !== me ? [s.uid] : (await all(env.DB.prepare("SELECT user_id FROM community_comments WHERE share_id = ? AND user_id != ? GROUP BY user_id ORDER BY MAX(created) DESC LIMIT 20").bind(s.sid, me))).map(x => x.user_id);
      await later(ctx, (async () => { for (const u of to) await ping(env, u, s.uid !== me ? "comment" : "reply", me, id); for (const u of to.slice(0, 5)) await flush(env, u); })());
    }
    return list(env, me, s);
  }
  return {COLS, onPost, one, need, route,
    news: (sid, type, xs) => commentPush({sid, type, xs}), okText,
    wipe: (env, id) => [env.DB.prepare("DELETE FROM community_comments WHERE user_id = ?1 OR share_id IN (SELECT id FROM community_shares WHERE user_id = ?1)").bind(id)],
    block: (env, a, b) => env.DB.prepare("DELETE FROM community_comments WHERE (user_id = ?1 AND share_id IN (SELECT id FROM community_shares WHERE user_id = ?2)) OR (user_id = ?2 AND share_id IN (SELECT id FROM community_shares WHERE user_id = ?1))").bind(a, b)};
}
