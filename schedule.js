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
  volei: { label: "Vôlei misto", court: "volei", duration: 60, groups: ["M", "F"] },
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
export const endTime = match => toMinutes(match.time) + sports[match.sport].duration;
export const matchTitle = match => match.teams.map(team => team.join(" + ")).join(" x ");
export const ordered = matches => matches.filter(match => match.time !== null).sort((a, b) => a.time.localeCompare(b.time));

export function suggestTime(matches, sport, dayStart) {
  const { court, duration } = sports[sport];
  let at = toMinutes(dayStart);
  for (const match of ordered(matches).filter(match => sports[match.sport].court === court)) {
    if (at + duration <= toMinutes(match.time)) break;
    at = Math.max(at, endTime(match));
  }
  return at + duration <= 1440 ? formatTime(at, true) : "";
}

export function validate(matches, allowFoosball, recoveries = []) {
  const schedule = ordered(matches);
  const recoveryWindows = recoveries.map(recovery => ({
    room: recovery.room,
    start: toMinutes(recovery.start),
    end: toMinutes(recovery.end),
  }));
  const byMatch = new Map();
  let count = 0;
  const flag = (match, message) => {
    if (!byMatch.has(match.id)) byMatch.set(match.id, []);
    byMatch.get(match.id).push(message);
  };
  for (const [index, first] of schedule.entries()) {
    const firstSport = sports[first.sport];
    const firstStart = toMinutes(first.time);
    const end = endTime(first);
    const rooms = first.teams.flat();
    for (const recovery of recoveryWindows) {
      if (rooms.includes(recovery.room) && firstStart < recovery.end && recovery.start < end) {
        count++;
        flag(first, recovery.room + " em recuperação das " + formatTime(recovery.start) + " às " + formatTime(recovery.end));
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
      const shared = [...new Set(rooms.filter(room => second.teams.flat().includes(room)))];
      const foosballException = allowFoosball && (first.sport === "pebolim" || second.sport === "pebolim");
      const consecutive = start === end && shared.length && firstSport.groups.some(group => secondSport.groups.includes(group));
      const reasons = [];
      if (start < end && sameCourt) reasons.push("Quadra ocupada");
      if (start < end && !sameCourt && shared.length && !foosballException) {
        reasons.push(shared.join(", ") + " em duas quadras ao mesmo tempo");
      }
      if (consecutive) reasons.push(shared.join(", ") + " em jogos seguidos sem intervalo");
      if (!reasons.length) continue;
      for (const reason of reasons) {
        count++;
        flag(first, reason + " · " + secondSport.label + " às " + formatTime(start));
        flag(second, reason + " · " + firstSport.label + " às " + formatTime(firstStart));
      }
    }
  }
  return { byMatch, count };
}

export function exportSchedule(matches) {
  const schedule = ordered(matches);
  return courts.map(court => [
    court.heading,
    ...schedule.filter(match => sports[match.sport].court === court.id)
      .map(match => formatTime(toMinutes(match.time)) + " - " + matchTitle(match)),
  ].join("\n")).join("\n\n");
}
