(() => {
  const get = (id) => document.getElementById(id);
  const panel = get('commsPanel');
  const toggle = get('commsToggle');
  const room = get('commsRoom');
  const messages = get('commsMessages');
  const status = get('commsStatus');
  const input = get('commsInput');
  const send = get('commsForm').querySelector('button');
  let timer;
  let revision = 0;
  let loading = false;
  let lastMessages = '';
  let configured = false;

  async function request(resource, options = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (location.pathname === '/expeditions/' && !sessionStorage.getItem('solarian:shared-session-dismissed')) {
      const token = localStorage.getItem('token');
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    const response = await fetch(`api/account/chat/${resource}`, {
      ...options, headers, cache: 'no-store', signal: AbortSignal.timeout(12000),
    });
    const result = await response.json();
    if (response.status === 403) {
      messages.replaceChildren();
      lastMessages = '';
    }
    if (response.status === 401) {
      get('commsLogin').hidden = false;
    }
    if (!response.ok) throw new Error(result.message || 'Comms unavailable. Please retry.');
    get('commsLogin').hidden = true;
    return result;
  }

  async function refresh() {
    if (loading || panel.hidden || document.hidden) return;
    loading = true;
    const current = revision;
    try {
      const rows = await request(`messages?room=${encodeURIComponent(room.value)}`);
      if (current !== revision || panel.hidden) return;
      const key = JSON.stringify(rows);
      if (key !== lastMessages) {
        const nearBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 70;
        const firstLoad = !lastMessages;
        messages.replaceChildren(...rows.map((row) => {
          const item = document.createElement('li');
          const author = document.createElement('strong');
          author.textContent = row.username;
          const text = document.createElement('span');
          text.textContent = row.message;
          item.append(author, text);
          return item;
        }));
        lastMessages = key;
        if (nearBottom || firstLoad) messages.scrollTop = messages.scrollHeight;
      }
      status.textContent = rows.length ? '' : 'Channel clear. Send the first transmission.';
    } catch (error) {
      if (current === revision) status.textContent = error.message;
    } finally { loading = false; }
  }

  function close() {
    panel.hidden = true;
    revision += 1;
    clearInterval(timer);
    toggle.setAttribute('aria-expanded', 'false');
    toggle.focus();
  }
  async function open() {
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    status.textContent = 'Connecting to Volt…';
    get('closeComms').focus();
    clearInterval(timer);
    const current = ++revision;
    try {
      const [rooms, settings] = await Promise.all([request('rooms'), request('settings')]);
      if (current !== revision) return;
      const selected = configured ? room.value : String(settings.defaultRoom);
      room.replaceChildren(...rooms.map((entry) => {
        const option = document.createElement('option');
        option.value = entry.id;
        option.textContent = entry.name;
        return option;
      }));
      if ([...room.options].some((option) => option.value === selected)) room.value = selected;
      configured = true;
      lastMessages = '';
      messages.replaceChildren();
      if (!rooms.length) {
        status.textContent = 'No channels are enabled in-game.';
        return;
      }
      await refresh();
      if (current === revision) timer = setInterval(refresh, 5000);
    } catch (error) { if (current === revision) status.textContent = error.message; }
  }
  window.addEventListener('solarian:authenticated', () => { toggle.hidden = false; });
  window.addEventListener('solarian:chat-settings', () => {
    configured = false;
    if (!panel.hidden) open();
  });
  toggle.addEventListener('click', () => panel.hidden ? open() : close());
  get('closeComms').addEventListener('click', close);
  get('commsLogin').addEventListener('click', () => {
    close();
    showScreen('login');
    get('voltUsername').focus();
  });
  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.preventDefault(); close(); }
  });
  room.addEventListener('change', () => {
    revision += 1;
    lastMessages = '';
    messages.replaceChildren();
    status.textContent = 'Tuning channel…';
    refresh();
  });
  get('commsForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const message = input.value.trim();
    if (!message || send.disabled) return;
    send.disabled = true;
    try {
      await request(`messages?room=${encodeURIComponent(room.value)}`, {
        method: 'POST', body: JSON.stringify({ message }),
      });
      input.value = '';
      status.textContent = 'Transmission sent.';
      await refresh();
    } catch (error) { status.textContent = error.message; }
    finally { send.disabled = false; }
  });
})();
