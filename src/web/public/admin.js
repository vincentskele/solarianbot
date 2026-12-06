(() => {
  const get = (id) => document.getElementById(id);
  let rooms = [];
  let allowed = false;
  async function request(route, options = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (location.pathname === '/expeditions/' && !sessionStorage.getItem('solarian:shared-session-dismissed')) {
      const token = localStorage.getItem('token');
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    const response = await fetch(`api/account/admin/${route}`, {
      ...options, headers, cache: 'no-store', signal: AbortSignal.timeout(12000),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Command center unavailable.');
    return data;
  }
  async function verify() {
    allowed = false;
    get('openAdmin').hidden = true;
    try {
      allowed = (await request('check')).isAdmin === true;
      get('openAdmin').hidden = !allowed;
    } catch { /* Fail closed; the server checks every control request too. */ }
  }
  window.addEventListener('solarian:authenticated', verify);
  get('openAdmin').addEventListener('click', async () => {
    await verify();
    if (allowed) showScreen('admin');
  });
  function updateDefault() {
    const selected = get('adminDefaultRoom').value;
    const visible = new Set([...get('adminChannelList').querySelectorAll('input:checked')].map((input) => input.value));
    get('adminDefaultRoom').replaceChildren(...rooms.filter((room) => visible.has(String(room.id))).map((room) => {
      const option = document.createElement('option');
      option.value = room.id;
      option.textContent = room.name;
      return option;
    }));
    if (visible.has(selected)) get('adminDefaultRoom').value = selected;
    get('saveAdminChat').disabled = visible.size === 0;
  }
  get('openAdminChat').addEventListener('click', async () => {
    showScreen('adminChat');
    get('saveAdminChat').disabled = true;
    get('adminChannelList').replaceChildren();
    get('adminDefaultRoom').replaceChildren();
    get('adminChatStatus').textContent = 'Receiving channel configuration…';
    try {
      const data = await request('chat');
      rooms = data.rooms;
      get('adminChannelList').replaceChildren(...rooms.map((room) => {
        const label = document.createElement('label');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.value = room.id;
        checkbox.checked = !data.settings.hiddenRooms.includes(room.id);
        checkbox.addEventListener('change', updateDefault);
        label.append(checkbox, document.createTextNode(room.name));
        return label;
      }));
      updateDefault();
      if (rooms.some((room) => room.id === data.settings.defaultRoom && !data.settings.hiddenRooms.includes(room.id))) {
        get('adminDefaultRoom').value = data.settings.defaultRoom;
      }
      get('adminChatStatus').textContent = '';
    } catch (error) { get('adminChatStatus').textContent = error.message; }
  });
  get('adminChatForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    get('saveAdminChat').disabled = true;
    try {
      const hiddenRooms = [...get('adminChannelList').querySelectorAll('input:not(:checked)')].map((input) => Number(input.value));
      await request('chat', { method: 'PUT', body: JSON.stringify({ defaultRoom: Number(get('adminDefaultRoom').value), hiddenRooms }) });
      get('adminChatStatus').textContent = 'Directive saved. Comms will use the updated channel configuration.';
      window.dispatchEvent(new Event('solarian:chat-settings'));
    } catch (error) { get('adminChatStatus').textContent = error.message; }
    finally { updateDefault(); }
  });
})();
