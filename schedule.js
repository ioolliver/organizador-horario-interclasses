export const courts = [
  { id: "poli", label: "Quadra poliesportiva", heading: "QUADRA POLIESPORTIVA", icon: "court" },
  { id: "volei", label: "Quadra vôlei", heading: "QUADRA DE VOLEI", icon: "net" },
  { id: "pebolim", label: "Pebolim", heading: "PEBOLIM", icon: "foosball" },
];

export const sports = {
  "futsal-m": { label: "Futsal masculino", court: "poli", duration: 25, groups: ["M"] },
  "futsal-f": { label: "Futsal feminino", court: "poli", duration: 25, groups: ["F"] },
  "handebol-m": { label: "Handebol masculino", court: "poli", duration: 25, groups: ["M"] },
  "handebol-f": { label: "Handebol feminino", court: "poli", duration: 25, groups: ["F"] },
  "basquete-m": { label: "Basquete masculino", court: "poli", duration: 25, groups: ["M"] },
  "basquete-f": { label: "Basquete feminino", court: "poli", duration: 25, groups: ["F"] },
  volei: { label: "Vôlei misto", court: "volei", duration: 50, groups: ["M", "F"] },
  pebolim: { label: "Pebolim", court: "pebolim", duration: 15, groups: ["M", "F"] },
  badminton: { label: "Badminton", court: "volei", duration: 25, groups: ["M", "F"] },
};

export const classes = [1, 2, 3].flatMap(year => ["ADM", "EDI", "ELO", "DS", "MA"].map(course => year + course));
export const toMinutes = time => {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
};
export const formatTime = (minutes, padded = false) => {
  const hour = String(Math.floor(minutes / 60));
  return (padded ? hour.padStart(2, "0") : hour) + ":" + String(minutes % 60).padStart(2, "0");
};
export const matchDuration = match => match.duration ?? sports[match.sport].duration;
export const endTime = match => toMinutes(match.time) + matchDuration(match);
export const winnerSources = match => match.teams.flat().flatMap(entry => typeof entry === "string" ? [] : [entry.winnerOf]);
export const matchIndex = matches => new Map(matches.map(match => [match.id, match]));
export const entryLabel = (entry, byId) => typeof entry === "string"
  ? entry
  : "Vencedor de " + (byId.get(entry.winnerOf)?.code ?? "jogo sem ID");
export const teamLabel = (team, byId) => team.map(entry => entryLabel(entry, byId)).join(" + ");
export const matchTitle = (match, byId) => match.teams.map(team => teamLabel(team, byId)).join(" x ");

export function dependsOn(match, sourceId, byId, visited = new Set()) {
  if (!match || visited.has(match.id)) return false;
  visited.add(match.id);
  return winnerSources(match).some(id => id === sourceId || dependsOn(byId.get(id), sourceId, byId, visited));
}
export const ordered = matches => matches.filter(match => match.time !== null).sort((a, b) => a.time.localeCompare(b.time));

export function suggestTime(matches, match, dayStart) {
  const { court } = sports[match.sport];
  const duration = matchDuration(match);
  let at = toMinutes(dayStart);
  for (const scheduled of ordered(matches).filter(item => sports[item.sport].court === court)) {
    if (at + duration <= toMinutes(scheduled.time)) break;
    at = Math.max(at, endTime(scheduled));
  }
  return at + duration <= 1440 ? formatTime(at, true) : "";
}

const possibleDependency = "POSSÍVEL CONFLITO DE DEPENDÊNCIA · ";

export function validate(matches, ignoreSportsConflicts, recoveries = []) {
  const isIgnored = match => ignoreSportsConflicts && (match.sport === "pebolim" || match.sport === "badminton");
  const schedule = ordered(matches.filter(match => !isIgnored(match)));
  const byId = matchIndex(matches);
  const definiteRooms = new Map(matches.map(match => [match.id, match.teams.flat().filter(entry => typeof entry === "string")]));
  const possibleRooms = new Map();
  function collectRooms(match, visiting = new Set()) {
    if (!match || visiting.has(match.id)) return [];
    if (possibleRooms.has(match.id)) return possibleRooms.get(match.id);
    visiting.add(match.id);
    const rooms = [...new Set([
      ...definiteRooms.get(match.id),
      ...winnerSources(match).flatMap(id => collectRooms(byId.get(id), visiting)),
    ])];
    visiting.delete(match.id);
    possibleRooms.set(match.id, rooms);
    return rooms;
  }
  const recoveryWindows = recoveries.map(recovery => ({
    room: recovery.room,
    sports: recovery.sports ?? [],
    start: toMinutes(recovery.start),
    end: toMinutes(recovery.end),
  }));
  const byMatch = new Map();
  const bySource = new Map();
  let count = 0;
  const flag = (match, message) => {
    if (!byMatch.has(match.id)) byMatch.set(match.id, []);
    byMatch.get(match.id).push(message);
  };
  for (const [index, first] of schedule.entries()) {
    const firstSport = sports[first.sport];
    const firstStart = toMinutes(first.time);
    const end = endTime(first);
    const rooms = collectRooms(first);
    const firstSources = winnerSources(first);
    for (const sourceId of firstSources) {
      const source = byId.get(sourceId);
      if (source && isIgnored(source)) continue;
      const sourceName = source?.code ?? "jogo de origem";
      if (!source?.time || endTime(source) > firstStart) {
        count++;
        flag(first, !source?.time ? "Agende " + sourceName + " antes deste jogo."
          : sourceName + " só termina às " + formatTime(endTime(source)) + ".");
        if (source?.time) {
          if (!bySource.has(source.id)) bySource.set(source.id, []);
          const dependent = first.code || matchTitle(first, byId);
          bySource.get(source.id).push(dependent + " depende deste jogo e começa às " + formatTime(firstStart) + ", antes do seu término às " + formatTime(endTime(source)) + ".");
        }
      }
    }
    for (const recovery of recoveryWindows) {
      const appliesToSport = !recovery.sports.length || recovery.sports.includes(first.sport);
      if (appliesToSport && rooms.includes(recovery.room) && firstStart < recovery.end && recovery.start < end) {
        count++;
        const prefix = definiteRooms.get(first.id).includes(recovery.room) ? "" : possibleDependency;
        flag(first, prefix + recovery.room + " em recuperação das " + formatTime(recovery.start) + " às " + formatTime(recovery.end));
      }
    }
    if (end > 1440) {
      count++;
      flag(first, "O jogo termina depois da meia-noite.");
    }
    for (let next = index + 1; next < schedule.length; next++) {
      const second = schedule[next];
      const start = toMinutes(second.time);
      if (start > end) break;
      const secondSport = sports[second.sport];
      const sameCourt = firstSport.court === secondSport.court;
      const secondRooms = collectRooms(second);
      const shared = rooms.filter(room => secondRooms.includes(room));
      const fixed = definiteRooms.get(first.id).filter(room => definiteRooms.get(second.id).includes(room));
      const possible = shared.filter(room => !fixed.includes(room));
      const labels = [];
      if (fixed.length) labels.push(fixed.join(", "));
      if (possible.length) labels.push(possibleDependency + possible.join(", "));
      const consecutive = start === end && shared.length && firstSport.groups.some(group => secondSport.groups.includes(group));
      const reasons = [];
      if (start < end && sameCourt) reasons.push("Quadra ocupada");
      if (start < end && !sameCourt && shared.length) {
        reasons.push(...labels.map(label => label + " em duas quadras ao mesmo tempo"));
      }
      if (consecutive) {
        const consecutiveLabels = winnerSources(second).includes(first.id) ? ["Vencedor de " + first.code] : labels;
        reasons.push(...consecutiveLabels.map(label => label + " em jogos seguidos sem intervalo"));
      }
      if (!reasons.length) continue;
      for (const reason of reasons) {
        count++;
        flag(first, reason + " · " + secondSport.label + " às " + formatTime(start));
        flag(second, reason + " · " + firstSport.label + " às " + formatTime(firstStart));
      }
    }
  }
  return { byMatch, bySource, count };
}

export function previewConflicts(matches, match, time, ignoreSportsConflicts, recoveries = []) {
  const proposed = matches.map(item => item.id === match.id ? { ...item, time } : item);
  const { byMatch, bySource } = validate(proposed, ignoreSportsConflicts, recoveries);
  return [...(byMatch.get(match.id) ?? []), ...(bySource.get(match.id) ?? [])];
}

export function exportSchedule(matches) {
  const schedule = ordered(matches);
  const byId = matchIndex(matches);
  return courts.map(court => [
    court.heading,
    ...schedule.filter(match => sports[match.sport].court === court.id)
      .map(match => {
        const labels = [match.code, match.stage].filter(Boolean);
        const suffix = labels.length ? " [" + labels.join(" · ") + "]" : "";
        const modality = sports[match.sport].label.toLocaleUpperCase("pt-BR");
        return modality + " - " + formatTime(toMinutes(match.time)) + " - " + matchTitle(match, byId) + suffix;
      }),
  ].join("\n")).join("\n\n");
}
