/*
 * Pure functions for hour-based votes: storing keys, grouping by day and finding
 * the best time slot per day for the ranking. No React, so they are easy to test.
 *
 * A slot [start, end) counts the people who said "Bevorzugt" or "Notfalls" for EVERY
 * hour in it. Per day the best slot has the most people, then the longest
 * duration, then the most "Bevorzugt", then the earliest start.
 */

import { HOURS, toHourRuns, formatHourRange, formatHourRangeShort } from '../constants/hours';
import { formatDateCompact } from './dateHelpers';

export const voteKey = (dateIso, hour, participantId) => `${dateIso}_${hour}_${participantId}`;

export const parseVoteKey = (key) => {
  const [dateIso, hour, participantId] = key.split('_');
  return { dateIso, hour: Number(hour), participantId };
};

const isAvailable = (status) => status === 'preferred' || status === 'maybe';

// Flache Stimmen { "2027-03-13_18_<id>": "preferred" } -> { datum: { personId: { stunde: status } } }
export const indexVotes = (votes) => {
  const byDate = {};
  Object.entries(votes).forEach(([key, status]) => {
    if (!status) return;
    const { dateIso, hour, participantId } = parseVoteKey(key);
    if (!byDate[dateIso]) byDate[dateIso] = {};
    const day = byDate[dateIso];
    if (!day[participantId]) day[participantId] = {};
    day[participantId][hour] = status;
  });
  return byDate;
};

// Stärkster Status einer Person an einem Tag (für Kalenderfarben und "Meine Tage")
export const strongestStatus = (hourMap) => {
  const statuses = Object.values(hourMap || {});
  if (statuses.includes('preferred')) return 'preferred';
  if (statuses.includes('maybe')) return 'maybe';
  if (statuses.includes('unavailable')) return 'unavailable';
  return null;
};

// Verfügbare Stunden einer Person als Text, z. B. "14–18, 20–24"
export const availableHoursText = (hourMap) => {
  const hours = Object.entries(hourMap || {})
    .filter(([, status]) => isAvailable(status))
    .map(([hour]) => Number(hour));
  return toHourRuns(hours)
    .map(([a, b]) => formatHourRangeShort(a, b))
    .join(', ');
};

/*
 * Bestes Zeitfenster eines Tages.
 * dayVotes: { personId: { stunde: status } } für diesen Tag
 * minHours: kürzere Fenster zählen nicht
 * requiredId: nur Fenster, in denen diese Person kann ("Nur meine")
 */
export const findBestWindow = (dayVotes, { minHours = 1, requiredId = null } = {}) => {
  const people = Object.keys(dayVotes || {});
  let best = null;

  HOURS.forEach((start) => {
    let attendees = people;
    let preferredIds = people;
    for (let end = start + 1; end <= HOURS[HOURS.length - 1] + 1; end++) {
      const hour = end - 1;
      attendees = attendees.filter((id) => isAvailable(dayVotes[id][hour]));
      if (attendees.length === 0) break;
      if (requiredId && !attendees.includes(requiredId)) break;
      preferredIds = preferredIds.filter((id) => dayVotes[id][hour] === 'preferred');

      const length = end - start;
      if (length < minHours) continue;

      const candidate = {
        start,
        end,
        attendees,
        preferredIds: preferredIds.filter((id) => attendees.includes(id)),
      };
      if (!best || compareWindows(candidate, best) < 0) best = candidate;
    }
  });

  return best;
};

// Negativ = a ist besser
const compareWindows = (a, b) => {
  if (b.attendees.length !== a.attendees.length) return b.attendees.length - a.attendees.length;
  const lengthA = a.end - a.start;
  const lengthB = b.end - b.start;
  if (lengthB !== lengthA) return lengthB - lengthA;
  if (b.preferredIds.length !== a.preferredIds.length) {
    return b.preferredIds.length - a.preferredIds.length;
  }
  return a.start - b.start;
};

/*
 * Ergebnis für einen Tag: bestes Fenster plus, wer wie abgestimmt hat.
 * Gibt null zurück, wenn es kein passendes Fenster gibt.
 */
export const buildDayResult = (dateIso, dayVotes, participants, activeCount, options) => {
  const window = findBestWindow(dayVotes, options);
  if (!window) return null;

  const { start, end, attendees, preferredIds } = window;
  const windowHours = HOURS.filter((h) => h >= start && h < end);

  const details = participants.map((p) => {
    const hourMap = dayVotes?.[p.id];
    let status;
    if (attendees.includes(p.id)) {
      status = preferredIds.includes(p.id) ? 'preferred' : 'maybe';
    } else if (hourMap && windowHours.some((h) => hourMap[h] === 'unavailable')) {
      status = 'unavailable';
    } else if (hourMap && Object.keys(hourMap).length > 0) {
      status = 'partial'; // hat an dem Tag abgestimmt, aber nicht für das ganze Fenster
    }
    return { ...p, status, hoursText: availableHoursText(hourMap) };
  });

  const count = (key) => details.filter((d) => d.status === key).length;
  const totalParticipants = participants.length;
  const availableCount = attendees.length;

  return {
    iso: dateIso,
    key: `${dateIso}_${start}`,
    start,
    end,
    label: formatDateCompact(dateIso),
    timeLabel: formatHourRange(start, end),
    hoursCount: end - start,
    preferred: preferredIds.length,
    maybe: availableCount - preferredIds.length,
    unavailable: count('unavailable'),
    partial: count('partial'),
    availableCount,
    totalParticipants,
    activeVotersCount: activeCount,
    silentCount: Math.max(0, totalParticipants - activeCount),
    // "Alle können" nur, wenn wirklich alle im Space abgestimmt haben und können.
    // Können alle, die bisher abgestimmt haben, aber jemand fehlt noch: "Alle bisher".
    isPerfect: totalParticipants > 0 && availableCount === totalParticipants,
    isAllSoFar:
      activeCount > 0 && availableCount === activeCount && availableCount < totalParticipants,
    details,
  };
};

// Gleich gut: nur das Datum entscheidet noch (dann gibt es mehrere Favoriten, "Gleichstand")
export const isSameRank = (a, b) =>
  a.availableCount === b.availableCount && a.hoursCount === b.hoursCount && a.preferred === b.preferred;

// Reihenfolge der Ergebnisliste über alle Tage
export const compareResults = (a, b) => {
  if (b.availableCount !== a.availableCount) return b.availableCount - a.availableCount;
  if (b.hoursCount !== a.hoursCount) return b.hoursCount - a.hoursCount;
  if (b.preferred !== a.preferred) return b.preferred - a.preferred;
  return a.iso.localeCompare(b.iso);
};

/*
 * Ranking über alle kommenden Tage.
 * Nur Personen, die noch im Space sind, zählen.
 */
export const computeRanking = (votesByDate, participants, todayIso, options = {}) => {
  const participantIds = new Set(participants.map((p) => p.id));
  const activeIds = new Set();
  Object.values(votesByDate).forEach((day) => {
    Object.keys(day).forEach((id) => {
      if (participantIds.has(id)) activeIds.add(id);
    });
  });

  const results = [];
  Object.keys(votesByDate)
    .filter((iso) => iso >= todayIso)
    .forEach((iso) => {
      const dayVotes = {};
      Object.entries(votesByDate[iso]).forEach(([id, hourMap]) => {
        if (participantIds.has(id)) dayVotes[id] = hourMap;
      });
      const result = buildDayResult(iso, dayVotes, participants, activeIds.size, options);
      if (result) results.push(result);
    });

  results.sort(compareResults);
  return { results, activeCount: activeIds.size };
};
