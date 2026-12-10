import { courts, sports, classes, toMinutes, formatTime, endTime, matchDuration, matchTitle, teamLabel, entryLabel, matchIndex, winnerSources, dependsOn, ordered, suggestTime, validate, previewConflicts, exportSchedule, exportCurrentState, personalLevels } from "./schedule.js?v=11";

const outlines = {
  whistle: '<path d="m14 7 6-4 2 3-6 4m-2-3H9a6 6 0 1 0 6 6v-2l3-2m-5 3a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-13 5h2m4 0h2"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M5 16v4h14v-4"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h2"/>',
  court: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 5v14M3 9h4v6H3m18-6h-4v6h4"/><circle cx="12" cy="12" r="2.6"/>',
  net: '<path d="M4 5v14M20 5v14M4 7h16v8H4m0-4h16M9 7v8m6-8v8"/>',
  foosball: '<path d="M3 7h18M3 17h18M7 4v6m5 4v6m5-16v6M4 12h2m12 0h2"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
  grip: '<path stroke-width="3" d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01"/>',
  edit: '<path d="m13 6 5 5m-13 8 4-.8L20 7l-4-4L5 14z"/>',
  remove: '<path d="m6 6 12 12M18 6 6 18"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  alert: '<path d="M10.3 4.8a2 2 0 0 1 3.4 0l7 12a2 2 0 0 1-1.7 3H5a2 2 0 0 1-1.7-3zM12 9v4m0 3h.01"/>',
};
const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + outlines[name] + '</svg>';
const $ = selector => document.querySelector(selector);
const storageKey = "etesp-interclasse-v1";
const phaseStyles = new Map([
  ["FINAL", "final"],
  ["SEMIFINAL", "semifinal"],
  ["QUARTAS DE FINAL", "quarterfinal"],
]);
let state = { matches: [], dayStart: "07:00", ignoreSportsConflicts: false, recoveries: [] };
try {
  const saved = JSON.parse(localStorage.getItem(storageKey));
  if (saved && Array.isArray(saved.matches)) state = { ...state, ...saved };
} catch {
  // A blocked or unreadable local store does not prevent organizing the current session.
}

let draftTeams = [[], []];
let editingId = null;
let editingRecoveryId = null;
let selectedGameId = null;
let drag = null;
let suppressDragClick = false;
let toastTimer;
const sportField = $("#sport");
const durationField = $("#match-duration");
const stageField = $("#match-stage");
const codeField = $("#match-code");
const form = $("#match-form");
const recoveryForm = $("#recovery-form");
const backlog = $("#backlog");
const allPendingTime = $("#all-pending-time");
const courtGrid = $("#courts");
const dragPreview = $("#drag-preview");

document.querySelectorAll("[data-icon]").forEach(node => node.innerHTML = icon(node.dataset.icon));
sportField.insertAdjacentHTML("beforeend", Object.entries(sports).map(([key, sport]) => '<option value="' + key + '">' + sport.label + '</option>').join(""));
$("#recovery-room").insertAdjacentHTML("beforeend", roomOptions(classes));
$("#recovery-sports").innerHTML = Object.entries(sports).map(([key, sport]) =>
  '<label><input type="checkbox" name="sports" value="' + key + '"> ' + sport.label + '</label>').join("");
$("#day-start").value = state.dayStart;
$("#ignore-sports-conflicts").checked = state.ignoreSportsConflicts;

function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    notify("O navegador não conseguiu salvar as alterações.");
  }
}

function notify(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3200);
}

function formError(message = "") {
  $("#form-error").textContent = message;
  $("#form-error").hidden = !message;
}

function roomOptions(rooms) {
  return [1, 2, 3].map(year => '<optgroup label="' + year + 'º ano">' +
    rooms.filter(room => room.startsWith(year)).map(room => '<option>' + room + '</option>').join("") + '</optgroup>').join("");
}

function renderTeams() {
  const byId = matchIndex(state.matches);
  const picked = draftTeams.flat();
  const rooms = classes.filter(room => !picked.includes(room));
  const sources = state.matches.filter(match => match.code && match.id !== editingId &&
    !picked.some(entry => entry.winnerOf === match.id) && !dependsOn(match, editingId, byId));
  document.querySelectorAll(".team-field").forEach((field, index) => {
    const team = draftTeams[index];
    const winnerSelected = typeof team[0] === "object";
    const canAddWinner = !team.length && sources.length > 0;
    const canAddRoom = !winnerSelected && rooms.length > 0;
    const winnerOptions = canAddWinner ? '<optgroup label="Vencedores">' + sources.map(source =>
      '<option value="winner:' + source.id + '">Vencedor de ' + source.code + '</option>').join("") + '</optgroup>' : "";
    field.innerHTML = '<label for="team-' + index + '">Time ' + (index ? "B" : "A") + '</label>' +
      '<select id="team-' + index + '"' + (canAddRoom || canAddWinner ? "" : " disabled") + '>' +
      '<option value="">' + (canAddWinner ? "Adicionar turma ou vencedor" : winnerSelected ? "Vencedor selecionado" : "Adicionar turma") + '</option>' +
      (canAddRoom ? roomOptions(rooms) : "") + winnerOptions + '</select>' +
      (team.length ? '<div class="chips">' + team.map((entry, entryIndex) => {
        const label = entryLabel(entry, byId);
        return '<button type="button" class="chip" data-entry="' + entryIndex + '" aria-label="Remover ' + label + ' do time ' + (index ? "B" : "A") + '">' + label + icon("remove") + '</button>';
      }).join("") + '</div>' : "");
  });
}

function setSportFields(match) {
  const sport = sports[sportField.value];
  $("#sport-meta").hidden = !sport;
  $("#sport-meta").textContent = sport ? courts.find(court => court.id === sport.court).label : "";
  durationField.disabled = !sport;
  durationField.value = match ? matchDuration(match) : (sport?.duration ?? "");
}

function setEditor(match = null) {
  editingId = match?.id ?? null;
  draftTeams = match ? match.teams.map(team => [...team]) : [[], []];
  sportField.value = match?.sport ?? "";
  stageField.value = match?.stage ?? "";
  codeField.value = match?.code ?? "";
  $("#form-title").textContent = match ? "Editar confronto" : "Novo confronto";
  $("#submit-match").innerHTML = icon(match ? "check" : "plus") + (match ? " Salvar confronto" : " Adicionar confronto");
  $("#cancel-edit").hidden = !match;
  formError();
  renderTeams();
  setSportFields(match);
  if (match) {
    form.scrollIntoView({ block: "nearest" });
    sportField.focus({ preventScroll: true });
  }
}

function iconButton(type, id, name, label) {
  return '<button type="button" class="icon-button" data-action="' + type + '" data-id="' + id + '" aria-label="' + label + '" title="' + label + '">' + icon(name) + '</button>';
}

function matchLabel(match, byId) {
  const [first, second] = match.teams.map(team => teamLabel(team, byId));
  const code = match.code ? '<span class="match-badge code">' + match.code + '</span>' : "";
  const phaseStyle = phaseStyles.get(match.stage);
  const stage = phaseStyle ? '<span class="match-badge phase-' + phaseStyle + '">' + match.stage + '</span>' : "";
  return '<h3 class="match-title">' + first + ' <span class="versus">×</span> ' + second + '</h3>' +
    (code || stage ? '<div class="match-badges">' + code + stage + '</div>' : "");
}

function sportLabel(match) {
  return '<p class="match-sport">' + sports[match.sport].label + ' <span>·</span> ' + matchDuration(match) + ' min</p>';
}

function conflictList(alerts) {
  return '<ul class="conflicts">' + alerts.map(alert => '<li>' + icon("alert") + '<span>' + alert + '</span></li>').join("") + '</ul>';
}

function pendingPreview(match, time) {
  if (!time) return '<p class="preview-status">Escolha um horário para conferir os conflitos.</p>';
  const alerts = previewConflicts(state.matches, match, time, state.ignoreSportsConflicts, state.recoveries);
  if (!alerts.length) return '<p class="preview-status">' + icon("check") + ' Sem conflitos nesse horário</p>';
  return '<div class="preview-warning"><strong>Conflitos nesse horário</strong>' + conflictList(alerts) + '</div>';
}

function syncAllPendingTime() {
  const inputs = [...backlog.querySelectorAll("[data-pending-game]")];
  const firstTime = inputs[0]?.value ?? "";
  const sharedTime = inputs.every(input => input.value === firstTime) ? firstTime : "";
  $("#bulk-pending-time").hidden = !inputs.length;
  if (allPendingTime.value !== sharedTime) allPendingTime.value = sharedTime;
}

function renderPersonalNote(match, open) {
  const options = [...personalLevels].map(([value, label]) =>
    '<option value="' + value + '">' + label + '</option>').join("");
  return '<details class="personal-note" data-personal-match="' + match.id + '"' + (open ? ' open' : '') + '>' +
    '<summary><span>Anotação pessoal</span><span class="personal-level" hidden></span>' +
    '<span class="personal-note-preview" hidden></span></summary>' +
    '<div class="personal-note-fields">' +
    '<label>Nível de restrição<select data-personal-field="personalLevel"><option value="">Sem etiqueta</option>' + options + '</select></label>' +
    '<label>Anotação<textarea data-personal-field="personalNote" rows="2" placeholder="Ex. Tem que acontecer entre 9:30 e 11:00"></textarea></label>' +
    '</div></details>';
}

function updatePersonalNoteSummary(details, match) {
  const level = details.querySelector(".personal-level");
  level.textContent = personalLevels.get(match.personalLevel) ?? "";
  level.dataset.level = match.personalLevel ?? "";
  level.hidden = !level.textContent;
  const preview = details.querySelector(".personal-note-preview");
  preview.textContent = match.personalNote?.trim() ?? "";
  preview.hidden = !preview.textContent;
}

function renderBacklog() {
  const byId = matchIndex(state.matches);
  const pending = state.matches.filter(match => match.time === null);
  const openNotes = new Set([...backlog.querySelectorAll("[data-personal-match][open]")]
    .map(details => details.dataset.personalMatch));
  $("#pending-count").textContent = pending.length;
  backlog.innerHTML = pending.length ? pending.map(match => {
    const time = match.pendingTime ?? suggestTime(state.matches, match, state.dayStart);
    return '<article class="pending-card">' + matchLabel(match, byId) + sportLabel(match) +
      '<div class="pending-controls"><input id="pick-' + match.id + '" type="time" data-pending-game="' + match.id + '" aria-label="Horário de ' + matchTitle(match, byId) + '" value="' + time + '" required>' +
      '<button type="button" class="button schedule" data-action="schedule" data-id="' + match.id + '">Agendar</button>' +
      iconButton("edit", match.id, "edit", "Editar confronto") + iconButton("delete", match.id, "trash", "Excluir confronto") + '</div>' +
      '<div class="pending-preview" role="status">' + pendingPreview(match, time) + '</div>' +
      renderPersonalNote(match, openNotes.has(match.id)) + '</article>';
  }).join("") : '<div class="pending-empty">' + icon("list") + '<p>Nenhum confronto a agendar.</p></div>';
  for (const details of backlog.querySelectorAll("[data-personal-match]")) {
    const match = byId.get(details.dataset.personalMatch);
    details.querySelector("select").value = match.personalLevel ?? "";
    details.querySelector("textarea").value = match.personalNote ?? "";
    updatePersonalNoteSummary(details, match);
  }
  syncAllPendingTime();
}

function recoveryError(message = "") {
  $("#recovery-error").textContent = message;
  $("#recovery-error").hidden = !message;
}

function setRecoveryEditor(recovery = null) {
  editingRecoveryId = recovery?.id ?? null;
  $("#recovery-room").value = recovery?.room ?? "";
  $("#recovery-start").value = recovery?.start ?? "";
  $("#recovery-end").value = recovery?.end ?? "";
  for (const checkbox of recoveryForm.querySelectorAll('input[name="sports"]')) {
    checkbox.checked = recovery?.sports?.includes(checkbox.value) ?? false;
  }
  $("#submit-recovery").innerHTML = recovery ? icon("check") + " Salvar recuperação" : icon("plus") + " Adicionar recuperação";
  $("#cancel-recovery").hidden = !recovery;
  recoveryError();
  if (recovery) $("#recovery-room").focus();
}

function renderRecoveries() {
  const recoveries = [...state.recoveries].sort((a, b) => a.start.localeCompare(b.start) || a.room.localeCompare(b.room));
  $("#recovery-count").textContent = recoveries.length;
  const list = $("#recovery-list");
  list.hidden = !recoveries.length;
  list.innerHTML = recoveries.map(recovery => {
    const time = formatTime(toMinutes(recovery.start)) + "–" + formatTime(toMinutes(recovery.end));
    const label = recovery.room + ", " + time;
    const modalities = (recovery.sports ?? []).map(key => sports[key].label);
    const scope = modalities.length ? modalities.join(", ") : "Todas as modalidades";
    return '<li><div class="recovery-item"><strong>' + recovery.room + '</strong><span class="recovery-time">' + time + '</span>' +
      '<span class="recovery-scope">' + scope + '</span></div>' +
      iconButton("edit-recovery", recovery.id, "edit", "Editar recuperação de " + label) +
      iconButton("delete-recovery", recovery.id, "trash", "Excluir recuperação de " + label) + '</li>';
  }).join("");
}

function renderGame(match, byId, alerts, canSwap) {
  const grip = canSwap ? '<button type="button" class="icon-button game-grip" aria-label="Trocar horário de ' + matchTitle(match, byId) + ' às ' + formatTime(toMinutes(match.time)) + '" aria-pressed="false" aria-describedby="swap-hint" title="Trocar horário">' + icon("grip") + '</button>' : '';
  return '<article class="game' + (alerts.length ? ' conflict' : '') + '" data-match="' + match.id + '">' +
    '<div class="game-top">' + grip + '<span class="time-label">' + icon("clock") + '<span>' + formatTime(toMinutes(match.time)) + '–' + formatTime(endTime(match)) + '</span></span>' +
    iconButton("edit", match.id, "edit", "Editar confronto") +
    iconButton("unschedule", match.id, "remove", "Voltar para A agendar") + '</div>' +
    matchLabel(match, byId) + sportLabel(match) +
    '<div class="game-edit"><label for="time-' + match.id + '">Alterar início</label><input id="time-' + match.id + '" type="time" data-game="' + match.id + '" value="' + match.time + '" required></div>' +
    (alerts.length ? conflictList(alerts) : "") + '</article>';
}

function renderAgenda() {
  const byId = matchIndex(state.matches);
  selectedGameId = null;
  const schedule = ordered(state.matches);
  const startTimes = [...new Set(schedule.map(match => match.time))];
  const rows = startTimes.length ? startTimes : [null];
  courtGrid.style.setProperty("--court-rows", rows.length + 1);
  const { byMatch, count } = validate(state.matches, state.ignoreSportsConflicts, state.recoveries);
  const status = $("#agenda-status");
  status.className = "agenda-status" + (count ? " warning" : "");
  status.innerHTML = count
    ? icon("alert") + '<strong>' + count + (count === 1 ? " conflito encontrado" : " conflitos encontrados") + '</strong><span>Confira os jogos marcados em vermelho.</span>'
    : icon(schedule.length ? "check" : "calendar") + '<strong>' + (schedule.length ? "Sem conflitos" : "Agenda vazia") + '</strong><span>' +
      (schedule.length ? schedule.length + (schedule.length === 1 ? " jogo agendado" : " jogos agendados") : 'Adicione um confronto e escolha o horário em “A agendar”.') + '</span>';
  $("#copy").disabled = !schedule.length;
  $("#swap-hint").hidden = true;
  courtGrid.innerHTML = courts.map(court => {
    const matches = schedule.filter(match => sports[match.sport].court === court.id);
    const matchesByTime = new Map();
    for (const match of matches) {
      if (!matchesByTime.has(match.time)) matchesByTime.set(match.time, []);
      matchesByTime.get(match.time).push(match);
    }
    const canSwap = matchesByTime.size > 1;
    if (canSwap) $("#swap-hint").hidden = false;
    const slots = rows.map((time, index) => {
      const games = matchesByTime.get(time);
      if (games) {
        return '<div class="court-slot">' + games.map(match => renderGame(match, byId, byMatch.get(match.id) ?? [], canSwap)).join("") + '</div>';
      }
      if (!index && !matches.length) {
        return '<div class="court-slot"><div class="court-empty"><span>' + icon("clock") + '</span><p>Nenhum jogo agendado</p></div></div>';
      }
      return '<div class="court-slot" aria-hidden="true"></div>';
    }).join("");
    return '<section class="court-column ' + court.id + '" aria-labelledby="court-' + court.id + '">' +
      '<div class="court-head"><span class="court-icon">' + icon(court.icon) + '</span><h3 id="court-' + court.id + '">' + court.label + '</h3><span class="court-count" aria-label="' + matches.length + ' jogos">' + matches.length + '</span></div>' +
      slots + '</section>';
  }).join("");
}

function renderSchedule() {
  renderBacklog();
  renderAgenda();
}

form.addEventListener("change", event => {
  formError();
  if (event.target === sportField) setSportFields();
  const field = event.target.closest("[data-side]");
  if (!field || !event.target.value) return;
  const side = Number(field.dataset.side);
  const value = event.target.value;
  draftTeams[side].push(value.startsWith("winner:") ? { winnerOf: value.slice("winner:".length) } : value);
  renderTeams();
  const select = document.getElementById("team-" + side);
  if (select.disabled) select.nextElementSibling?.querySelector("button")?.focus();
  else select.focus();
});

form.addEventListener("click", event => {
  const chip = event.target.closest("button[data-entry]");
  if (!chip) return;
  const side = Number(chip.closest("[data-side]").dataset.side);
  draftTeams[side].splice(Number(chip.dataset.entry), 1);
  renderTeams();
  document.getElementById("team-" + side).focus();
});

codeField.addEventListener("input", () => formError());

form.addEventListener("submit", event => {
  event.preventDefault();
  if (draftTeams.some(team => !team.length)) {
    formError("Selecione turmas ou um vencedor para cada time.");
    document.getElementById("team-" + draftTeams.findIndex(team => !team.length)).focus();
    return;
  }
  const code = codeField.value.toUpperCase();
  if (code && state.matches.some(match => match.id !== editingId && match.code === code)) {
    formError("Já existe um jogo com o ID " + code + ".");
    codeField.focus();
    return;
  }
  if (!code && editingId && state.matches.some(match => winnerSources(match).includes(editingId))) {
    formError("Este ID está em uso por outro confronto. Você pode renomeá-lo.");
    codeField.focus();
    return;
  }
  const fields = { sport: sportField.value, duration: durationField.valueAsNumber, teams: draftTeams, code, stage: stageField.value };
  if (editingId) Object.assign(state.matches.find(match => match.id === editingId), fields);
  else state.matches.push({ id: crypto.randomUUID(), ...fields, time: null });
  const message = editingId ? "Confronto atualizado." : "Confronto adicionado.";
  setEditor();
  renderSchedule();
  notify(message);
  persist();
});

$("#cancel-edit").addEventListener("click", () => setEditor());

recoveryForm.addEventListener("input", () => recoveryError());
recoveryForm.addEventListener("submit", event => {
  event.preventDefault();
  const data = new FormData(recoveryForm);
  const fields = {
    room: data.get("room"),
    start: data.get("start"),
    end: data.get("end"),
    sports: data.getAll("sports"),
  };
  if (fields.start >= fields.end) {
    recoveryError("O horário de fim deve ser depois do início.");
    $("#recovery-end").focus();
    return;
  }
  const message = editingRecoveryId ? "Recuperação atualizada." : "Recuperação adicionada.";
  if (editingRecoveryId) Object.assign(state.recoveries.find(recovery => recovery.id === editingRecoveryId), fields);
  else state.recoveries.push({ id: crypto.randomUUID(), ...fields });
  setRecoveryEditor();
  renderRecoveries();
  renderSchedule();
  $("#recovery-room").focus();
  notify(message);
  persist();
});

$("#cancel-recovery").addEventListener("click", () => {
  setRecoveryEditor();
  $("#recovery-room").focus();
});

document.querySelector(".workspace").addEventListener("click", event => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const match = state.matches.find(item => item.id === button.dataset.id);
  switch (button.dataset.action) {
    case "edit-recovery":
      setRecoveryEditor(state.recoveries.find(recovery => recovery.id === button.dataset.id));
      return;
    case "delete-recovery": {
      const recovery = state.recoveries.find(item => item.id === button.dataset.id);
      if (!window.confirm("Excluir a recuperação de " + recovery.room + "?")) return;
      state.recoveries = state.recoveries.filter(item => item !== recovery);
      if (editingRecoveryId === recovery.id) setRecoveryEditor();
      renderRecoveries();
      renderSchedule();
      $("#recovery-room").focus();
      notify("Recuperação excluída.");
      persist();
      return;
    }
    case "edit":
      setEditor(match);
      return;
    case "delete":
      if (state.matches.some(item => winnerSources(item).includes(match.id)) ||
        draftTeams.flat().some(entry => entry.winnerOf === match.id)) {
        notify("O vencedor de " + match.code + " está em uso em outro confronto.");
        return;
      }
      if (!window.confirm("Excluir o confronto " + matchTitle(match, matchIndex(state.matches)) + "?")) return;
      state.matches = state.matches.filter(item => item !== match);
      if (editingId === match.id) setEditor();
      else renderTeams();
      notify("Confronto excluído.");
      break;
    case "schedule": {
      const time = document.getElementById("pick-" + match.id);
      if (!time.reportValidity()) return;
      match.time = time.value;
      delete match.pendingTime;
      notify("Jogo agendado.");
      break;
    }
    case "unschedule":
      match.time = null;
      notify("Jogo movido para A agendar.");
      break;
  }
  persist();
  renderSchedule();
});

allPendingTime.addEventListener("input", () => {
  const time = allPendingTime.value;
  if (!time) return;
  for (const match of state.matches) {
    if (match.time === null) match.pendingTime = time;
  }
  persist();
  renderBacklog();
});

backlog.addEventListener("input", event => {
  const field = event.target.dataset.personalField;
  if (field) {
    const details = event.target.closest("[data-personal-match]");
    const match = state.matches.find(item => item.id === details.dataset.personalMatch);
    match[field] = event.target.value;
    updatePersonalNoteSummary(details, match);
    persist();
    return;
  }
  const matchId = event.target.dataset.pendingGame;
  if (!matchId) return;
  const match = state.matches.find(item => item.id === matchId);
  match.pendingTime = event.target.value;
  const preview = event.target.closest(".pending-card").querySelector(".pending-preview");
  preview.innerHTML = pendingPreview(match, match.pendingTime);
  syncAllPendingTime();
  persist();
});

$("#day-start").addEventListener("change", event => {
  if (!event.target.value) {
    event.target.value = state.dayStart;
    return;
  }
  state.dayStart = event.target.value;
  persist();
  renderBacklog();
});

$("#ignore-sports-conflicts").addEventListener("change", event => {
  state.ignoreSportsConflicts = event.target.checked;
  persist();
  renderSchedule();
});

function selectGame(card) {
  const previous = courtGrid.querySelector(".swap-selected");
  previous?.classList.remove("swap-selected");
  previous?.querySelector(".game-grip").setAttribute("aria-pressed", "false");
  selectedGameId = card?.dataset.match ?? null;
  card?.classList.add("swap-selected");
  card?.querySelector(".game-grip").setAttribute("aria-pressed", "true");
}

function swapGames(firstId, secondId, restoreFocus = false) {
  const first = state.matches.find(match => match.id === firstId);
  const second = state.matches.find(match => match.id === secondId);
  if (sports[first.sport].court !== sports[second.sport].court) {
    notify("Escolha outro jogo da mesma quadra.");
    return;
  }
  if (first.time === second.time) {
    notify("Esses jogos já têm o mesmo horário de início.");
    return;
  }
  [first.time, second.time] = [second.time, first.time];
  renderSchedule();
  if (restoreFocus) courtGrid.querySelector('[data-match="' + firstId + '"] .game-grip').focus();
  notify("Horários trocados.");
  persist();
}

courtGrid.addEventListener("click", event => {
  const grip = event.target.closest(".game-grip");
  if (!grip || (suppressDragClick && event.detail)) return;
  const card = grip.closest(".game");
  if (!selectedGameId) {
    selectGame(card);
    notify("Selecione outro jogo da mesma quadra.");
  } else if (selectedGameId === card.dataset.match) {
    selectGame(null);
  } else {
    swapGames(selectedGameId, card.dataset.match, event.detail === 0);
  }
});

courtGrid.addEventListener("keydown", event => {
  if (event.key === "Escape") selectGame(null);
});

courtGrid.addEventListener("pointerdown", event => {
  if (!event.isPrimary || event.button !== 0) return;
  suppressDragClick = false;
  const grip = event.target.closest(".game-grip");
  if (!grip && (event.pointerType !== "mouse" || event.target.closest("button, input, label"))) return;
  const card = event.target.closest(".game");
  if (!card?.querySelector(".game-grip")) return;
  if (!grip) event.preventDefault();
  (grip ?? card).setPointerCapture(event.pointerId);
  drag = { card, court: card.closest(".court-column"), pointerId: event.pointerId, x: event.clientX, y: event.clientY, target: null, moved: false };
});

function dropTarget(event) {
  const card = document.elementFromPoint(event.clientX, event.clientY)?.closest(".game");
  return card && card !== drag.card && card.closest(".court-column") === drag.court ? card : null;
}

courtGrid.addEventListener("pointermove", event => {
  if (event.pointerId !== drag?.pointerId) return;
  if (!drag.moved) {
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
    drag.moved = true;
    selectGame(null);
    drag.card.classList.add("drag-source");
    dragPreview.textContent = drag.card.querySelector(".match-title").textContent;
    dragPreview.hidden = false;
  }
  dragPreview.style.left = Math.max(8, Math.min(event.clientX + 12, innerWidth - dragPreview.offsetWidth - 8)) + "px";
  dragPreview.style.top = Math.max(8, event.clientY - dragPreview.offsetHeight - 12) + "px";
  const target = dropTarget(event);
  if (target === drag.target) return;
  drag.target?.classList.remove("drop-target");
  target?.classList.add("drop-target");
  drag.target = target;
});

function finishDrag(event) {
  if (event.pointerId !== drag?.pointerId) return;
  const { card, moved, target } = drag;
  const drop = moved && event.type === "pointerup" ? dropTarget(event) : null;
  drag = null;
  suppressDragClick = moved;
  card.classList.remove("drag-source");
  target?.classList.remove("drop-target");
  dragPreview.hidden = true;
  if (drop) swapGames(card.dataset.match, drop.dataset.match);
}

for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) courtGrid.addEventListener(type, finishDrag);

courtGrid.addEventListener("change", event => {
  if (!event.target.matches("[data-game]")) return;
  const match = state.matches.find(item => item.id === event.target.dataset.game);
  if (!event.target.value) {
    event.target.value = match.time;
    return;
  }
  match.time = event.target.value;
  persist();
  renderSchedule();
  document.getElementById("time-" + match.id).focus({ preventScroll: true });
});

$("#export-state").addEventListener("click", () => {
  const data = JSON.stringify(exportCurrentState(state), null, 2);
  const url = URL.createObjectURL(new Blob([data + "\n"], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "interclasse-etesp-estado.json";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

$("#copy").addEventListener("click", async () => {
  const value = exportSchedule(state.matches);
  try {
    await navigator.clipboard.writeText(value);
    notify("Horários copiados.");
  } catch {
    const textarea = $("#copy-text");
    textarea.value = value;
    $("#copy-dialog").showModal();
    textarea.select();
  }
});

setEditor();
renderRecoveries();
renderSchedule();
