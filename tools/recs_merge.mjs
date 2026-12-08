// How tools/recs.mjs snapshot merges a day's parlays into recs.json (pure: no browser, no files; tests/recs.test.mjs).
// recs = {updated, days: [{day, made, parlays: [{id, tab, title, p, result, legs}]}]}, last 30 days kept.

// tabs saved on their own, not by the main snapshot: Fantasy 2.0 (fantasy2.json) and the Parlay Checker's next-day parlays
export const OWN_TABS = ['fantasy2', 'nextday'];

const order = recs => { recs.days = recs.days.sort((a, b) => (a.day < b.day ? -1 : 1)).slice(-30); return recs; };
const fresh = (old, keep) => keep.filter(c => !old.parlays.some(P => P.id === c.id && P.result !== 'pending'));

// one tab's parlays for one day: graded ones stay, the tab's pending ones are replaced, other tabs are untouched
export function mergeTab(recs, day, keep, tab, made = new Date().toISOString()) {
  const old = recs.days.find(d => d.day === day);
  if (old) old.parlays = old.parlays.filter(P => P.result !== 'pending' || P.tab !== tab).concat(fresh(old, keep));
  else recs.days.push({ day, made, parlays: keep });
  return order(recs);
}

// the main snapshot (My Parlay Picks, Fantasy, NBA Props, patterns, upsets): every pending parlay of the day is replaced
// except those of the tabs saved on their own; graded ones stay
export function mergeSnapshot(recs, day, keep, made = new Date().toISOString()) {
  const old = recs.days.find(d => d.day === day);
  if (old) old.parlays = old.parlays.filter(P => P.result !== 'pending' || OWN_TABS.includes(P.tab)).concat(fresh(old, keep));
  else recs.days.push({ day, made, parlays: keep });
  return order(recs);
}

// the Parlay Checker's next-day parlays as read from the page (window.__checker: {day, skipped, cards()}, each leg already
// given the feed's facts) -> {day, keep} to save as tab 'nextday', or {skip: why}. A card needs 2+ legs, each with a game
// and a market key; a chance outside (0, 1) is left out rather than saved. Its title is saved as "Next day · <title>": the
// cards reuse My Parlay Picks' titles and are saved under the same day, so the record, Past Slips and Chat tell them apart.
export const ndTitle = t => (/^next day\b/i.test(String(t)) ? String(t) : `Next day · ${t}`);
export function nextDayParlays(nd) {
  if (!nd || nd.err) return { skip: (nd && nd.err) || 'the checker tab could not be read' };
  if (nd.skipped) return { skip: 'the checker skipped its next-day parlays' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(nd.day || ''))) return { skip: 'no day for the next-day parlays' };
  const ok = L => L && L.gid && L.key && L.label && +L.p > 0 && +L.p < 1;
  const keep = (nd.cards || []).filter(c => c && /^nd-/.test(String(c.id)) && Array.isArray(c.legs) && c.legs.length >= 2 && c.legs.every(ok))
    .map(c => ({ id: c.id, tab: 'nextday', title: ndTitle(c.title || c.id), legs: c.legs, p: +c.p > 0 && +c.p < 1 ? +c.p : c.legs.reduce((a, L) => a * L.p, 1), result: 'pending' }));
  if (!keep.length) return { skip: 'no next-day parlays' };
  return { day: nd.day, keep };
}
