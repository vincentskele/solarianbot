const element = (id) => document.getElementById(id);
const track = element('roster');
const select = element('select');
const previous = element('previous');
const next = element('next');
const fallbackArt = 'art/favicon.png';
const sharedSessionDismissed = 'solarian:shared-session-dismissed';
let profile;
let solarians = [];
let cards = [];
let activeIndex = 0;
let selectedMint;
let scrollFrame;
let scrollTimer;
let centeringCard = false;
let wheelDistance = 0;
let lastWheelTime = -Infinity;
let battle;

function showScreen(id) {
  if (!profile) id = 'login';
  document.body.dataset.screen = id;
  for (const screen of ['login', 'menu', 'emptyRoster', 'picker', 'battle', 'howTo', 'map', 'admin', 'adminChat']) {
    element(screen).hidden = screen !== id;
  }
  const heading = element(id).querySelector('h1');
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

function embark() {
  if (!profile) return showScreen('login');
  if (!solarians.length) return showScreen('emptyRoster');
  openPicker();
}

element('home').addEventListener('click', () => showScreen('menu'));
document.querySelectorAll('[data-back]').forEach((button) => {
  button.addEventListener('click', () => showScreen(button.dataset.back));
});
element('embark').addEventListener('click', embark);
element('howToEmbark').addEventListener('click', embark);
element('openHowTo').addEventListener('click', () => showScreen('howTo'));
element('openMap').addEventListener('click', () => {
  const explorer = solarians.find(({ mint }) => mint === selectedMint);
  element('pilotChip').textContent = explorer ? explorer.name : 'Choose an explorer in the hangar';
  showScreen('map');
});
element('retryRoster').addEventListener('click', async () => {
  element('retryRoster').disabled = true;
  try { await loadProfile(); } finally { element('retryRoster').disabled = false; }
});

const destinations = {
  dustfall: ['Dustfall Outpost', 'A weathered trading post on the edge of charted space. Friendly frequencies flicker through the dust.', 'Low', '1.2 AU', 'Supply Cache'],
  verdant: ['Verdant Moon', 'A lush moon broadcasting an unfamiliar signal from beneath its canopy.', 'Moderate', '3.8 AU', 'Ancient Components'],
  rift: ['Glass Rift', 'Shattered crystal fields conceal a route into uncharted space.', 'High', '6.4 AU', 'Rare Salvage'],
  citadel: ['Silent Citadel', 'An abandoned station waits in the shadow of a distant world.', 'High', '8.1 AU', 'Lost Technology'],
  crown: ['The Solar Crown', 'A mysterious signal at the furthest edge of the navigation array.', 'Unknown', '12.0 AU', 'Unknown'],
};
function inspectDestination(id) {
  const values = destinations[id];
  ['destinationName', 'destinationDescription', 'destinationDanger', 'destinationDistance', 'destinationReward']
    .forEach((field, index) => { element(field).textContent = values[index]; });
  document.querySelectorAll('[data-destination]').forEach((node) => {
    const selected = node.dataset.destination === id;
    node.classList.toggle('selected', selected);
    node.setAttribute('aria-pressed', String(selected));
  });
  element('mapStatus').textContent = 'Map preview · Expedition gameplay is coming soon.';
}
document.querySelectorAll('[data-destination]').forEach((node) => {
  node.addEventListener('click', () => inspectDestination(node.dataset.destination));
});
inspectDestination('dustfall');

function highlight(index) {
  if (index < 0 || index >= cards.length) return;
  cards[activeIndex]?.classList.remove('active');
  cards[activeIndex]?.setAttribute('aria-pressed', 'false');
  activeIndex = index;
  cards[index].classList.add('active');
  cards[index].setAttribute('aria-pressed', 'true');
  element('position').textContent = `${index + 1} / ${cards.length}`;
  previous.disabled = index === 0;
  next.disabled = index === cards.length - 1;
  select.disabled = false;
  select.textContent = `Embark with ${solarians[index].name}`;
}

function centerCard(index, smooth = true) {
  if (!cards[index]) return;
  if (scrollFrame) {
    cancelAnimationFrame(scrollFrame);
    scrollFrame = undefined;
  }
  highlight(index);
  const viewport = track.getBoundingClientRect();
  const card = cards[index].getBoundingClientRect();
  const delta = card.left + card.width / 2 - viewport.left - viewport.width / 2;
  const animate = smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  centeringCard = animate;
  track.scrollTo({
    left: track.scrollLeft + delta,
    behavior: animate ? 'smooth' : 'auto',
  });
}

function highlightCenteredCard() {
  if (!cards.length || element('picker').hidden) return;
  const viewport = track.getBoundingClientRect();
  const center = viewport.left + viewport.width / 2;
  let nearestIndex = activeIndex;
  let nearestDistance = Infinity;
  cards.forEach((card, index) => {
    const bounds = card.getBoundingClientRect();
    const distance = Math.abs(bounds.left + bounds.width / 2 - center);
    if (distance < nearestDistance) {
      nearestIndex = index;
      nearestDistance = distance;
    }
  });
  if (nearestIndex !== activeIndex) highlight(nearestIndex);
}

function displayImage(solarian, image) {
  if (solarian.imageUrl?.startsWith('/api/solarians/')) {
    image.src = solarian.imageUrl.slice(1);
    return;
  }
  try {
    const url = new URL(solarian.imageUrl);
    image.src = url.protocol === 'https:' ? url.href : fallbackArt;
  } catch {
    image.src = fallbackArt;
  }
}

function buildCard(solarian, index) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'character';
  card.setAttribute('aria-pressed', 'false');
  const image = document.createElement('img');
  image.alt = '';
  image.loading = 'lazy';
  image.addEventListener('error', () => { image.src = fallbackArt; }, { once: true });
  displayImage(solarian, image);
  const name = document.createElement('strong');
  name.textContent = solarian.name;
  const subtitle = document.createElement('small');
  subtitle.textContent = solarian.mintNumber ? `${solarian.title} · #${solarian.mintNumber}` : solarian.title;
  const stats = document.createElement('span');
  stats.className = 'character-stats';
  for (const [label, value] of [['Level', solarian.level], ['Luck', solarian.luck]]) {
    const stat = document.createElement('span');
    stat.textContent = `${label} ${value ?? '—'}`;
    stats.append(stat);
  }
  card.append(image, name, subtitle, stats);
  card.addEventListener('click', () => centerCard(index));
  return card;
}

function openPicker() {
  showScreen('picker');
  element('pickerHeading').focus({ preventScroll: true });
  cards = solarians.map(buildCard);
  track.replaceChildren(...cards);
  centerCard(Math.max(0, solarians.findIndex(({ mint }) => mint === selectedMint)), false);
}

previous.addEventListener('click', () => centerCard(activeIndex - 1));
next.addEventListener('click', () => centerCard(activeIndex + 1));
track.addEventListener('scroll', () => {
  if (!centeringCard && !scrollFrame) {
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = undefined;
      highlightCenteredCard();
    });
  }
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(() => {
    centeringCard = false;
    highlightCenteredCard();
  }, 100);
}, { passive: true });
track.addEventListener('pointerdown', () => { centeringCard = false; }, { passive: true });
track.addEventListener('wheel', (event) => {
  if (event.ctrlKey || event.metaKey || event.defaultPrevented) return;
  const { deltaMode, deltaX, deltaY } = event;
  // Leave horizontal gestures and Shift+wheel to the browser's native scrolling.
  if (event.shiftKey || Math.abs(deltaX) >= Math.abs(deltaY)) {
    centeringCard = false;
    wheelDistance = 0;
    return;
  }

  const direction = Math.sign(deltaY);
  const target = activeIndex + direction;
  if (!event.cancelable || !cards[target]) {
    wheelDistance = 0;
    return;
  }

  event.preventDefault();
  const threshold = 60;
  if (event.timeStamp - lastWheelTime > 160 || Math.sign(wheelDistance) !== direction) {
    wheelDistance = 0;
  }
  lastWheelTime = event.timeStamp;
  const unit = deltaMode === 1 ? 20 : deltaMode === 2 ? threshold : 1;
  wheelDistance += deltaY * unit;
  if (Math.abs(wheelDistance) >= threshold) {
    wheelDistance = 0;
    centerCard(target);
  }
}, { passive: false });
track.addEventListener('keydown', (event) => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  centerCard(activeIndex + (event.key === 'ArrowLeft' ? -1 : 1));
});
window.addEventListener('resize', () => {
  if (!element('picker').hidden) centerCard(activeIndex, false);
});

select.addEventListener('click', () => {
  const solarian = solarians[activeIndex];
  selectedMint = solarian.mint;
  localStorage.setItem(`solarian:selected:${profile.id}`, selectedMint);
  startBattle(solarian);
});

function randomBetween(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function combatLog(message) {
  const item = document.createElement('li');
  item.textContent = message;
  element('battleLog').prepend(item);
}

function updateBattle() {
  const playerPercent = Math.max(0, battle.playerHealth / battle.playerMax * 100);
  const bossPercent = Math.max(0, battle.bossHealth / battle.bossMax * 100);
  element('playerHealthText').textContent = `${battle.playerHealth} / ${battle.playerMax}`;
  element('bossHealthText').textContent = `${battle.bossHealth} / ${battle.bossMax}`;
  element('playerHealthBar').style.width = `${playerPercent}%`;
  element('bossHealthBar').style.width = `${bossPercent}%`;
  element('turnCounter').textContent = `Turn ${battle.turn}`;
  const hullFull = battle.playerHealth === battle.playerMax;
  element('battleRepair').disabled = !battle.repairAvailable || battle.busy || hullFull;
  element('repairHint').textContent = !battle.repairAvailable
    ? 'Charge spent'
    : hullFull ? 'Hull already full' : '1 charge · restore hull';
  for (const id of ['battleAttack', 'battleGuard']) element(id).disabled = battle.busy;
}

function finishBattle(won) {
  battle.finished = true;
  battle.busy = true;
  updateBattle();
  element('battleActions').hidden = true;
  element('battleResult').hidden = false;
  element('resultEyebrow').textContent = won ? 'Expedition Complete' : 'Expedition Failed';
  element('resultTitle').textContent = won ? 'Warden Defeated' : 'Hull Breached';
  element('resultMessage').textContent = won
    ? `${battle.solarian.name} recovered the Dustfall core and returned to the outpost.`
    : `${battle.solarian.name} escaped the outpost. Repair, recalibrate, and try again.`;
  element('battlefield').classList.add(won ? 'victory' : 'defeat');
}

function bossTurn(guarding) {
  if (battle.finished) return;
  const rawDamage = randomBetween(7, 12);
  const damage = guarding ? Math.ceil(rawDamage / 3) : rawDamage;
  battle.playerHealth = Math.max(0, battle.playerHealth - damage);
  combatLog(guarding
    ? `Your shield absorbs the blast. The Warden deals only ${damage} damage.`
    : `The Dust Warden fires back for ${damage} damage.`);
  if (!battle.playerHealth) return finishBattle(false);
  battle.turn += 1;
  battle.busy = false;
  updateBattle();
}

function takeBattleAction(action) {
  if (!battle || battle.busy || battle.finished) return;
  battle.busy = true;
  updateBattle();
  let guarding = false;
  if (action === 'attack') {
    const levelBonus = Math.min(4, Math.floor((Number(battle.solarian.level) || 0) / 10));
    const damage = randomBetween(9, 14) + levelBonus;
    battle.bossHealth = Math.max(0, battle.bossHealth - damage);
    combatLog(`${battle.solarian.name} lands a Pulse Strike for ${damage} damage.`);
    if (!battle.bossHealth) return finishBattle(true);
  } else if (action === 'guard') {
    guarding = true;
    combatLog(`${battle.solarian.name} raises a shield and braces for impact.`);
  } else if (action === 'repair') {
    battle.repairAvailable = false;
    const restored = Math.min(16, battle.playerMax - battle.playerHealth);
    battle.playerHealth += restored;
    combatLog(`Field repair restores ${restored} hull.`);
  }
  window.setTimeout(() => bossTurn(guarding), 450);
}

function startBattle(solarian) {
  const level = Math.max(0, Number(solarian.level) || 0);
  const playerMax = 58 + Math.min(12, Math.floor(level / 5));
  battle = {
    solarian,
    playerMax,
    playerHealth: playerMax,
    bossMax: 72,
    bossHealth: 72,
    turn: 1,
    repairAvailable: true,
    busy: false,
    finished: false,
  };
  displayImage(solarian, element('battleSolarianArt'));
  element('battleSolarianName').textContent = solarian.name;
  element('battleLog').replaceChildren();
  element('battleActions').hidden = false;
  element('battleResult').hidden = true;
  element('battlefield').classList.remove('victory', 'defeat');
  combatLog(`The Dust Warden blocks the route. ${solarian.name} moves first.`);
  updateBattle();
  showScreen('battle');
}

element('battleAttack').addEventListener('click', () => takeBattleAction('attack'));
element('battleGuard').addEventListener('click', () => takeBattleAction('guard'));
element('battleRepair').addEventListener('click', () => takeBattleAction('repair'));
element('battleRetry').addEventListener('click', () => startBattle(battle.solarian));
element('changeExplorer').addEventListener('click', openPicker);

element('logout').addEventListener('click', async () => {
  try {
    const response = await fetch('auth/logout', { method: 'POST' });
    if (!response.ok) throw new Error('Sign-out failed');
    sessionStorage.setItem(sharedSessionDismissed, 'true');
    location.replace('./');
  } catch {
    element('logout').textContent = 'Retry sign out';
  }
});

element('voltLogin').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button');
  const payload = Object.fromEntries(new FormData(form));
  button.disabled = true;
  element('loginStatus').textContent = '';
  try {
    const response = await fetch('auth/volt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(result.message || 'Volt sign-in is unavailable right now.');
    }
    form.reset();
    await loadProfile();
  } catch (error) {
    element('loginStatus').textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

async function loadProfile() {
  const login = new URLSearchParams(location.search).get('login');
  if (login) {
    history.replaceState(null, '', './');
    const messages = {
      unavailable: 'Discord sign-in is not configured yet.',
      denied: 'This Discord account does not have the RoboDAO role required by Volt.',
      retry: 'Discord sign-in could not finish. Please try again.',
    };
    element('loginStatus').textContent = messages[login] || messages.retry;
    showScreen('login');
    return;
  }
  try {
    let response = await fetch('api/account/solarians');
    if (response.status === 401 && location.pathname === '/expeditions/' &&
        !sessionStorage.getItem(sharedSessionDismissed)) {
      const config = await fetch('api/account/config');
      const { sharedOrigin } = config.ok ? await config.json() : {};
      if (sharedOrigin === location.origin) {
        const token = localStorage.getItem('token');
        if (token) {
          response = await fetch('api/account/solarians', {
            headers: { Authorization: `Bearer ${token}` },
            redirect: 'error',
          });
        }
      }
    }
    if (response.status === 401) {
      profile = undefined;
      element('account').hidden = true;
      showScreen('login');
      return;
    }
    if (!response.ok) throw new Error('Your linked wallet roster is unavailable. Refresh to retry.');
    ({ profile, solarians } = await response.json());
    selectedMint = localStorage.getItem(`solarian:selected:${profile.id}`);
    element('account').hidden = false;
    element('profileName').textContent = profile.name;
    window.dispatchEvent(new Event('solarian:authenticated'));
    element('menuStatus').textContent = `${profile.name} · ${solarians.length} Solarians in hangar`;
    element('menuStatus').classList.add('online');
    showScreen('menu');
  } catch (error) {
    element('loginStatus').textContent = error.message;
    showScreen('login');
  }
}

document.body.dataset.screen = 'login';
loadProfile();
