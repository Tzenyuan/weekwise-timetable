// Pure read helpers over store data. No DOM, no storage.

// Monday 00:00 local to the next Monday 00:00 (end exclusive).
export function weekBounds(now) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
  return { start, end };
}

// Minutes of focus sessions that ended this week. courseId undefined = all sessions.
export function focusMinutes(data, { courseId, now = new Date() } = {}) {
  const { start, end } = weekBounds(now);
  let total = 0;
  for (const s of data.focusSessions ?? []) {
    if (courseId !== undefined && s.courseId !== courseId) continue;
    const t = new Date(s.endedAt).getTime();
    if (Number.isNaN(t) || t < start.getTime() || t >= end.getTime()) continue;
    total += s.minutes;
  }
  return total;
}
