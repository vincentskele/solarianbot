let expeditionBoard;
let expeditionRefresh;
let postingCrew = false;
let previousAssignment;
const boardScreens = ['expedition', 'map', 'picker'];
const initialBoardMessage = 'Loading the community expedition…';
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const pointsFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

function node(tag, content, className) {
  const item = document.createElement(tag);
  if (content != null) item.textContent = content;
  if (className) item.className = className;
  return item;
}

function points(value) {
  return pointsFormat.format(value);
}

function duration(ms) {
  if (ms <= 0) return '0m';
  const minutes = Math.ceil(ms / 60_000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (days) return `${days}d ${hours % 24}h`;
  if (hours) return `${hours}h ${minutes % 60}m`;
  return `${minutes}m`;
}

function progressBar(value, max, label) {
  const progress = node('progress');
  progress.max = max;
  progress.value = Math.min(max, value);
  progress.setAttribute('aria-label', label);
  return progress;
}

function setList(id, children, emptyText) {
  element(id).replaceChildren(...(children.length ? children : [node('li', emptyText, 'muted')]));
}

function renderCampaign(board) {
  const { round, tracks, phases, phase, phaseTarget, now } = board;
  const fraction = Object.values(round.totals)
    .reduce((sum, total) => sum + Math.min(1, total / round.goal), 0) / Object.keys(tracks).length;
  const percentage = Math.floor(fraction * 100);
  const phaseOpen = now >= board.nextPhaseAt;
  const showWarden = phaseOpen && phase === phases.length - 1;
  element('roundName').textContent = `Round ${round.number} · The Outer Reach`;
  element('roundTime').textContent = `${duration(round.endsAt - now)} left · Ends ${dateFormat.format(round.endsAt)}`;
  element('phaseName').textContent = round.success ? 'Dust Warden defeated' : phases[phase].name;
  element('communitySummary').textContent =
    `${board.activeCount} Solarians active · ${board.activePlayers} players on shift · ${round.contributors} contributors`;
  element('campaignWarden').hidden = !showWarden;
  element('campaignWarden').classList.toggle('warden-disabled', round.success);

  let status = 'Expedition complete. Join or keep contributing until the round closes.';
  if (!round.success && board.needs) {
    status = `${tracks[board.needs]} needs the most help. All three targets are needed for this milestone.`;
  } else if (!round.success) {
    status = 'Milestone targets met.';
  }
  if (!phaseOpen) status += ` This stage opens ${dateFormat.format(board.nextPhaseAt)}.`;
  element('phaseStatus').textContent = status;
  element('communityProgress').replaceChildren(
    node('strong', `${percentage}% of round work complete`),
    progressBar(percentage, 100, 'Overall expedition work'),
  );
  const warden = element('wardenProgress');
  warden.hidden = !showWarden;
  if (!warden.hidden) {
    const core = Math.min(100, Math.ceil((1 - fraction) * phases.length * 100));
    warden.replaceChildren(node('strong', `Warden core integrity · ${core}%`),
      progressBar(core, 100, 'Warden core integrity'));
  }
  element('workTracks').replaceChildren(...Object.entries(tracks).map(([track, label]) => {
    const item = node('li');
    const heading = node('div', null, 'expedition-row');
    const total = round.totals[track];
    heading.append(node('strong', label), node('span', `${points(total)} / ${points(phaseTarget)} pts`));
    item.append(heading, progressBar(total, phaseTarget, `${label} progress toward this milestone`));
    return item;
  }));
  element('phaseSteps').replaceChildren(...phases.map(({ name, lore }, index) => {
    const step = node('li', name, lore ? 'phase-done' : index === phase ? 'phase-current' : 'muted');
    if (lore) step.append(node('small', lore));
    else if (index === phase) step.setAttribute('aria-current', 'step');
    return step;
  }));
}

function renderCrew(board) {
  const { you, rank, crew, crewLimit, tracks } = board;
  const position = rank ? ` · Rank #${rank}` : '';
  element('personalSummary').textContent =
    `${crew.length} / ${crewLimit} deployed · ${points(you?.points || 0)} pts${position}`;
  element('resupplyCrew').disabled = postingCrew || !crew.length;
  const list = element('deployedCrew');
  const signature = JSON.stringify([crew, crew.map(({ expiresAt }) => expiresAt <= board.now), postingCrew]);
  if (list.dataset.signature === signature) return;
  list.dataset.signature = signature;
  setList('deployedCrew', crew.map((member) => {
    const row = node('li', null, 'expedition-row');
    const details = node('div');
    const running = member.expiresAt > board.now;
    details.append(node('strong', member.name),
      node('small', `${member.title} · ${tracks[member.track]}`),
      node('small', running ? `Works until ${dateFormat.format(Math.min(member.expiresAt, board.round.endsAt))}` : 'Shift ended · Resupply to resume'));
    const recall = node('button', 'Recall', 'secondary compact');
    recall.type = 'button';
    recall.disabled = postingCrew;
    recall.setAttribute('aria-label', `Recall ${member.name}`);
    recall.addEventListener('click', () => changeCrew({ type: 'recall', mint: member.mint }));
    row.append(details, recall);
    return row;
  }), 'Your hangar is ready for its first deployment.');
}

function renderHistory(history) {
  const section = element('expeditionHistory');
  const signature = JSON.stringify(history);
  if (section.dataset.signature === signature) return;
  section.dataset.signature = signature;
  const attended = history.filter(({ you }) => you);
  const victories = attended.filter(({ success }) => success).length;
  const best = Math.max(0, ...attended.map(({ you }) => you.points));
  const roundsPlayed = `${attended.length} round${attended.length === 1 ? '' : 's'} played`;
  const badges = `${victories} victory badge${victories === 1 ? '' : 's'}`;
  element('careerSummary').textContent = attended.length
    ? `${roundsPlayed} · ${badges} · Best ${points(best)} pts`
    : 'Your completed rounds and victory badges appear here.';
  section.replaceChildren(...history.map((result) => {
    const entry = node('details');
    const outcome = result.success ? 'Succeeded' : 'Ended before completion';
    entry.append(node('summary', `Round ${result.number} · ${outcome}`),
      node('p', `${result.milestones} / 4 milestones · ${result.contributors} contributors`));
    if (result.you) {
      entry.append(node('p', `Your contribution: ${points(result.you.points)} pts · ${Object.keys(result.you.titles).join(', ')}`));
      if (result.success) entry.append(node('p', 'Victory badge · Dust Warden defeated', 'victory-badge'));
    }
    for (const lore of result.discoveries || []) entry.append(node('p', lore, 'muted'));
    return entry;
  }));
}

function renderTitles(board) {
  const list = element('titleStandings');
  const existing = new Map([...list.children].map((row) => [row.dataset.title, row]));
  const ordered = board.titleStandings.map(({ title, points: total, active, deployed }) => {
    let row = existing.get(title);
    if (!row) {
      row = node('li');
      row.dataset.title = title;
      const details = node('details');
      const summary = node('summary', null, 'expedition-row');
      const label = node('span', null, 'title-label');
      const description = node('span');
      description.append(node('strong', title), node('small', board.roles[title].output));
      label.append(description);
      summary.append(label, node('span'));
      details.append(summary, node('ul', null, 'title-deployments'));
      row.append(details);
    }
    row.querySelector('summary').lastElementChild.textContent = `${points(total)} pts · ${active} active`;
    const deployments = row.querySelector('.title-deployments');
    const signature = JSON.stringify(deployed);
    if (deployments.dataset.signature !== signature) {
      deployments.dataset.signature = signature;
      const entries = deployed.map(({ solarian, explorer, track, active, you, recipientId }) => {
        const member = node('li', null, 'expedition-row');
        const description = node('div');
        description.append(node('strong', solarian),
          node('small', `${explorer}${you ? ' (you)' : ''} · ${board.tracks[track]}${active ? '' : ' · Shift ended'}`));
        member.append(description);
        if (recipientId) {
          const dm = node('button', 'DM', 'secondary compact');
          dm.type = 'button';
          dm.setAttribute('aria-label', `Direct message ${explorer}`);
          dm.addEventListener('click', () => openExpeditionDm(recipientId, explorer));
          member.append(dm);
        }
        return member;
      });
      deployments.replaceChildren(...(entries.length ? entries : [node('li', 'No Solarians deployed.', 'muted')]));
    }
    return row;
  });
  if (ordered.some((row, index) => list.children[index] !== row)) {
    const focused = list.contains(document.activeElement) ? document.activeElement : null;
    list.replaceChildren(...ordered);
    focused?.focus({ preventScroll: true });
  }
}

function renderBoard(board) {
  element('expeditionContent').hidden = false;
  renderCampaign(board);
  renderCrew(board);
  renderTitles(board);
  setList('expeditionLeaders', board.leaders.map(({ name, you, points: total }, index) => {
    const row = node('li', null, 'expedition-row');
    row.append(node('span', `#${index + 1} ${name}${you ? ' (you)' : ''}`), node('strong', `${points(total)} pts`));
    return row;
  }), 'Contributions appear once the crew starts working.');
  setList('expeditionActivity', board.activity.map(({ text, at }) => {
    const row = node('li', text);
    const time = node('time', dateFormat.format(at));
    time.dateTime = new Date(at).toISOString();
    row.append(time);
    return row;
  }), 'The crew is assembling at Dustfall Outpost.');
  renderHistory(board.history);
}

function renderMapActivity() {
  const board = expeditionBoard;
  if (!board) {
    element('mapStatus').textContent = initialBoardMessage;
    return;
  }
  let selectedDestination;
  for (const button of document.querySelectorAll('[data-destination]')) {
    const index = board.phases.findIndex(({ site }) => site === button.dataset.destination);
    const isNext = index === board.phase && !board.round.success;
    const unlocked = index < 0 ? board.round.success : index < board.phase || (index === board.phase && board.now >= board.nextPhaseAt);
    let status = unlocked ? 'Route unlocked' : 'Route locked';
    if (isNext) status = unlocked ? 'Current objective' : 'Next objective';
    button.classList.toggle('locked', !unlocked);
    button.querySelector('small').textContent = status;
    if (button.dataset.destination === destinationId) selectedDestination = { index, status };
  }
  const { index, status } = selectedDestination;
  element('destinationObjective').textContent = board.phases[index]?.name || 'Complete the expedition';
  element('mapStatus').textContent = board.phases[index]?.lore || status;
}

function renderAssignment() {
  const board = expeditionBoard;
  const solarian = solarians[activeIndex];
  const role = board && solarian && Object.hasOwn(board.roles, solarian.title) ? board.roles[solarian.title] : null;
  const trackSelect = element('assignmentTrack');
  const button = element('select');
  trackSelect.disabled = !role || postingCrew;
  button.disabled = !role || postingCrew;
  if (!role) {
    trackSelect.replaceChildren();
    previousAssignment = undefined;
    button.textContent = 'Deploy Solarian';
    element('assignmentHint').textContent = board ? 'This Solarian has no recognized title.' : initialBoardMessage;
    return;
  }
  const assigned = board.crew.find(({ mint }) => mint === solarian.mint);
  const key = `${board.round.number}:${solarian.mint}`;
  const current = key === previousAssignment ? trackSelect.value : assigned?.track || role.track;
  if (key !== previousAssignment) {
    trackSelect.replaceChildren(...Object.entries(board.tracks).map(([track, label]) =>
      new Option(`${label} · ${role.track === track ? '2' : '1'} pts/hr`, track)));
    trackSelect.value = current;
    previousAssignment = key;
    element('selectionStatus').textContent = '';
  }
  const unchanged = assigned?.track === current && assigned.expiresAt > board.now;
  button.disabled = postingCrew || unchanged;
  button.textContent = unchanged ? 'Already on this shift' : assigned ? 'Update Assignment' : 'Deploy Solarian';
  const need = board.needs ? ` Community needs ${board.tracks[board.needs]}.` : '';
  element('assignmentHint').textContent = `${role.job}. ${board.tracks[role.track]} specialty.${need}`;
}

function acceptBoard(board) {
  expeditionBoard = board;
  renderBoard(board);
  renderAssignment();
  renderMapActivity();
}

async function loadExpedition() {
  if (expeditionRefresh || postingCrew) return;
  if (!expeditionBoard) element('expeditionStatus').textContent = initialBoardMessage;
  expeditionRefresh = (async () => {
    try {
      const response = await fetch('api/account/expedition', { headers: accountHeaders, redirect: 'error' });
      if (!response.ok) throw new Error(response.status === 401 ? 'Sign in again to view the expedition.' : 'Could not refresh the expedition.');
      const board = await response.json();
      if (postingCrew) return;
      acceptBoard(board);
      if (!element('refreshExpedition').hidden || element('expeditionStatus').textContent === initialBoardMessage) {
        const previousError = element('expeditionStatus').textContent;
        element('expeditionStatus').textContent = '';
        if (element('selectionStatus').textContent === previousError) element('selectionStatus').textContent = '';
      }
      element('refreshExpedition').hidden = true;
    } catch (error) {
      if (postingCrew) return;
      element('expeditionStatus').textContent = error.message;
      element('refreshExpedition').hidden = false;
      if (!expeditionBoard) {
        element('selectionStatus').textContent = error.message;
        element('mapStatus').textContent = error.message;
      }
    }
  })();
  try { await expeditionRefresh; } finally { expeditionRefresh = null; }
}

async function changeCrew(action) {
  if (!expeditionBoard || postingCrew) return;
  const status = element(action.type === 'deploy' ? 'selectionStatus' : 'expeditionStatus');
  postingCrew = true;
  element('refreshExpedition').hidden = true;
  status.textContent = '';
  renderCrew(expeditionBoard);
  renderAssignment();
  try {
    await expeditionRefresh;
    const response = await fetch('api/account/expedition', {
      method: 'POST', redirect: 'error',
      headers: { ...accountHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...action, round: expeditionBoard.round.number }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (result.board) acceptBoard(result.board);
      throw new Error(result.message || (response.status === 401 ? 'Sign in again to update your crew.' : 'Could not update your crew.'));
    }
    acceptBoard(result);
    if (action.type === 'deploy') {
      selectedMint = action.mint;
      localStorage.setItem(`solarian:selected:${profile.id}`, selectedMint);
      showScreen('expedition');
    }
    const messages = { deploy: 'Assignment saved.', recall: 'Solarian recalled.', resupply: 'Crew resupplied.' };
    element('expeditionStatus').textContent = messages[action.type];
  } catch (error) {
    status.textContent = error.message;
  } finally {
    postingCrew = false;
    renderCrew(expeditionBoard);
    renderAssignment();
  }
}

window.addEventListener('solarian:screen', ({ detail }) => {
  if (!boardScreens.includes(detail)) return;
  if (detail === 'picker') previousAssignment = undefined;
  loadExpedition();
});
window.addEventListener('solarian:destination', renderMapActivity);
window.addEventListener('solarian:roster-selection', renderAssignment);
element('assignmentTrack').addEventListener('change', renderAssignment);
element('refreshExpedition').addEventListener('click', loadExpedition);
element('resupplyCrew').addEventListener('click', () => changeCrew({ type: 'resupply' }));
element('select').addEventListener('click', () => changeCrew({
  type: 'deploy', mint: solarians[activeIndex].mint, track: element('assignmentTrack').value,
}));
setInterval(() => {
  if (!document.hidden && boardScreens.includes(document.body.dataset.screen)) loadExpedition();
}, 15_000);

const dmDialog = element('expeditionDm');
const dmForm = element('expeditionDmForm');
const dmMessages = element('expeditionDmMessages');
const dmStatus = element('expeditionDmStatus');
const dmSend = dmForm.querySelector('button');
const dmInput = element('expeditionDmInput');
let directThread;

async function dmRequest(thread, message) {
  const response = await fetch(`api/account/direct/${thread.id}`, {
    method: message === undefined ? 'GET' : 'POST',
    headers: { ...accountHeaders, 'Content-Type': 'application/json' },
    ...(message === undefined ? {} : { body: JSON.stringify({ message }) }),
    redirect: 'error',
    signal: AbortSignal.any([thread.controller.signal, AbortSignal.timeout(12000)]),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || 'Volt direct messages are unavailable.');
  return result;
}

async function refreshExpeditionDm(thread) {
  if (thread.loading || thread.sending || document.hidden) return;
  thread.loading = true;
  try {
    const rows = await dmRequest(thread);
    if (thread !== directThread || thread.sending) return;
    const signature = JSON.stringify(rows);
    if (signature !== thread.signature) {
      const scrollToEnd = !thread.signature || dmMessages.scrollHeight - dmMessages.scrollTop - dmMessages.clientHeight < 64;
      dmMessages.replaceChildren(...rows.map((row) => {
        const item = node('li');
        item.append(node('strong', row.username), node('span', row.message));
        return item;
      }));
      if (scrollToEnd) dmMessages.scrollTop = dmMessages.scrollHeight;
      thread.signature = signature;
    }
    dmSend.disabled = false;
    if (!thread.sendError) dmStatus.textContent = rows.length ? '' : 'No messages yet.';
  } catch (error) {
    if (thread === directThread) {
      dmSend.disabled = true;
      dmStatus.textContent = error.message;
    }
  } finally {
    thread.loading = false;
  }
}

function openExpeditionDm(id, explorer) {
  if (!/^\d{15,25}$/.test(id) || dmDialog.open) return;
  const thread = { id, controller: new AbortController() };
  directThread = thread;
  element('expeditionDmHeading').textContent = `DM · ${explorer}`;
  dmMessages.replaceChildren();
  dmForm.reset();
  dmInput.readOnly = false;
  dmStatus.textContent = 'Connecting to Volt…';
  dmSend.disabled = true;
  dmDialog.showModal();
  refreshExpeditionDm(thread);
  thread.timer = setInterval(() => refreshExpeditionDm(thread), 5000);
}

dmDialog.addEventListener('close', () => {
  if (!directThread) return;
  directThread.controller.abort();
  clearInterval(directThread.timer);
  directThread = undefined;
  dmMessages.replaceChildren();
  dmForm.reset();
});
dmForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const thread = directThread;
  const message = dmInput.value.trim();
  if (!thread || !message || dmSend.disabled) return;
  thread.sending = true;
  thread.sendError = false;
  dmSend.disabled = true;
  dmInput.readOnly = true;
  dmStatus.textContent = 'Sending…';
  try {
    await dmRequest(thread, message);
    if (thread === directThread) {
      dmForm.reset();
      dmStatus.textContent = '';
    }
  } catch (error) {
    if (thread === directThread) {
      dmStatus.textContent = error.message;
      thread.sendError = true;
    }
  } finally {
    thread.sending = false;
    if (thread === directThread) {
      dmSend.disabled = false;
      dmInput.readOnly = false;
      refreshExpeditionDm(thread);
    }
  }
});
