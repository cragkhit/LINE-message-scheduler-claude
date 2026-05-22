/* ---- State ---- */
const state = {
  messages: [],
  contacts: [],
  confirmCallback: null,
  apiKey: sessionStorage.getItem('apiKey') || '',
};

/* ---- API helpers ---- */
async function api(method, path, body) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (state.apiKey) opts.headers['X-Api-Key'] = state.apiKey;
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch('/api' + path, opts);

  if (res.status === 401) {
    showApiKeyPrompt();
    throw new Error('Authentication required');
  }

  const json = await res.json();
  if (!json.success) throw new Error(json.error || 'Request failed');
  return json;
}

function showApiKeyPrompt() {
  const key = window.prompt('This server requires an API key. Enter your ADMIN_API_KEY:');
  if (key) {
    state.apiKey = key.trim();
    sessionStorage.setItem('apiKey', state.apiKey);
    // Retry by reloading the current page section
    navigateTo(document.querySelector('.page.active')?.id?.replace('page-', '') || 'dashboard');
  }
}

const GET = (path) => api('GET', path);
const POST = (path, body) => api('POST', path, body);
const PUT = (path, body) => api('PUT', path, body);
const PATCH = (path, body) => api('PATCH', path, body);
const DELETE = (path) => api('DELETE', path);

/* ---- Toast ---- */
function toast(message, type = 'default') {
  const container = document.getElementById('toastContainer');
  const el = document.createElement('div');
  el.className = `toast ${type}`;

  const icon = type === 'success'
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>'
    : type === 'error'
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>'
      : '';

  el.innerHTML = icon + `<span>${message}</span>`;
  container.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

/* ---- Confirm dialog ---- */
function confirm(title, message, callback) {
  document.getElementById('confirmTitle').textContent = title;
  document.getElementById('confirmMessage').textContent = message;
  state.confirmCallback = callback;
  openModal('confirmModal');
}

document.getElementById('doConfirm').addEventListener('click', () => {
  closeModal('confirmModal');
  if (state.confirmCallback) state.confirmCallback();
  state.confirmCallback = null;
});

document.getElementById('cancelConfirm').addEventListener('click', () => closeModal('confirmModal'));
document.getElementById('closeConfirmModal').addEventListener('click', () => closeModal('confirmModal'));

/* ---- Modals ---- */
function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) backdrop.classList.remove('open');
  });
});

/* ---- Navigation ---- */
function navigateTo(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.getElementById('page-' + page).classList.add('active');
  document.querySelector(`[data-page="${page}"]`).classList.add('active');

  if (page === 'dashboard') loadDashboard();
  if (page === 'messages') loadMessages();
  if (page === 'contacts') loadContacts();
}

document.querySelectorAll('.nav-item[data-page]').forEach(btn => {
  btn.addEventListener('click', () => navigateTo(btn.dataset.page));
});

/* ---- Format helpers ---- */
function formatDate(str) {
  if (!str) return '—';
  const d = new Date(str.endsWith('Z') ? str : str + 'Z');
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function statusBadge(status) {
  const labels = { pending: 'Pending', sent: 'Sent', failed: 'Failed', cancelled: 'Cancelled' };
  return `<span class="badge badge-${status}">${labels[status] || status}</span>`;
}

function typeBadge(type) {
  return `<span class="badge badge-${type}">${type}</span>`;
}

/* ---- LINE connection status ---- */
async function checkLineStatus() {
  try {
    const data = await fetch('/api/health').then(r => r.json());
    const dot = document.getElementById('lineStatusDot');
    const text = document.getElementById('lineStatusText');

    // If server requires an API key and we don't have one yet, prompt early.
    if (data.authRequired && !state.apiKey) showApiKeyPrompt();

    if (data.line && data.line.valid) {
      dot.className = 'status-dot ok';
      const name = data.line.botInfo?.displayName || 'Connected';
      text.textContent = name;
    } else {
      dot.className = 'status-dot error';
      text.textContent = 'No LINE token';
    }
  } catch {
    document.getElementById('lineStatusDot').className = 'status-dot error';
    document.getElementById('lineStatusText').textContent = 'Server error';
  }
}

/* ============================================================
   DASHBOARD
   ============================================================ */
async function loadDashboard() {
  try {
    const [msgRes, contactRes] = await Promise.all([GET('/messages'), GET('/contacts')]);
    state.messages = msgRes.data;
    state.contacts = contactRes.data;

    const total = state.messages.length;
    const pending = state.messages.filter(m => m.status === 'pending').length;
    const sent = state.messages.filter(m => m.status === 'sent').length;
    const failed = state.messages.filter(m => m.status === 'failed').length;

    document.getElementById('statTotal').textContent = total;
    document.getElementById('statPending').textContent = pending;
    document.getElementById('statSent').textContent = sent;
    document.getElementById('statFailed').textContent = failed;

    const recent = state.messages.slice(0, 10);
    const tbody = document.getElementById('dashMessagesBody');
    if (recent.length === 0) {
      tbody.innerHTML = `<tr><td colspan="4"><div class="empty-state">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
        <h3>No messages yet</h3>
        <p>Schedule your first LINE message above</p>
      </div></td></tr>`;
    } else {
      tbody.innerHTML = recent.map(m => `
        <tr>
          <td><strong>${escHtml(m.recipient_name)}</strong></td>
          <td><span class="truncate" title="${escHtml(m.message)}">${escHtml(m.message)}</span></td>
          <td class="text-sm text-muted">${formatDate(m.scheduled_at)}</td>
          <td>${statusBadge(m.status)}</td>
        </tr>
      `).join('');
    }
  } catch (err) {
    toast('Failed to load dashboard: ' + err.message, 'error');
  }
}

document.getElementById('dashRefreshBtn').addEventListener('click', loadDashboard);
document.getElementById('dashNewMessageBtn').addEventListener('click', openMessageModal);

/* ============================================================
   MESSAGES
   ============================================================ */
async function loadMessages() {
  try {
    const res = await GET('/messages');
    state.messages = res.data;
    renderMessages();
  } catch (err) {
    toast('Failed to load messages: ' + err.message, 'error');
  }
}

function renderMessages() {
  const filter = document.getElementById('msgFilterStatus').value;
  const list = filter ? state.messages.filter(m => m.status === filter) : state.messages;
  const tbody = document.getElementById('messagesBody');

  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6"><div class="empty-state">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
      <h3>No messages found</h3>
      <p>Try a different filter or schedule a new message</p>
    </div></td></tr>`;
    return;
  }

  tbody.innerHTML = list.map(m => `
    <tr>
      <td>
        <div><strong>${escHtml(m.recipient_name)}</strong></div>
        <div class="text-sm text-muted truncate" style="max-width:160px">${escHtml(m.recipient_id)}</div>
      </td>
      <td>${typeBadge(m.recipient_type)}</td>
      <td><span class="truncate" title="${escHtml(m.message)}">${escHtml(m.message)}</span></td>
      <td class="text-sm text-muted">${formatDate(m.scheduled_at)}</td>
      <td>
        ${statusBadge(m.status)}
        ${m.error_message ? `<div class="text-sm" style="color:var(--danger);margin-top:3px" title="${escHtml(m.error_message)}">⚠ ${escHtml(m.error_message.substring(0, 40))}${m.error_message.length > 40 ? '…' : ''}</div>` : ''}
      </td>
      <td>
        <div class="actions">
          ${m.status === 'pending' ? `<button class="btn btn-ghost btn-sm" onclick="cancelMessage(${m.id})">Cancel</button>` : ''}
          <button class="btn btn-ghost btn-sm" style="color:var(--danger)" onclick="deleteMessage(${m.id})">Delete</button>
        </div>
      </td>
    </tr>
  `).join('');
}

document.getElementById('msgFilterStatus').addEventListener('change', renderMessages);
document.getElementById('msgNewBtn').addEventListener('click', openMessageModal);

async function cancelMessage(id) {
  confirm('Cancel Message', 'Are you sure you want to cancel this scheduled message?', async () => {
    try {
      await PATCH(`/messages/${id}/cancel`);
      toast('Message cancelled', 'success');
      await loadMessages();
    } catch (err) {
      toast('Failed to cancel: ' + err.message, 'error');
    }
  });
}

async function deleteMessage(id) {
  confirm('Delete Message', 'This will permanently delete the message record. Continue?', async () => {
    try {
      await DELETE(`/messages/${id}`);
      toast('Message deleted', 'success');
      await loadMessages();
    } catch (err) {
      toast('Failed to delete: ' + err.message, 'error');
    }
  });
}

/* ============================================================
   CONTACTS
   ============================================================ */
async function loadContacts() {
  try {
    const res = await GET('/contacts');
    state.contacts = res.data;
    renderContacts();
  } catch (err) {
    toast('Failed to load contacts: ' + err.message, 'error');
  }
}

function renderContacts() {
  const tbody = document.getElementById('contactsBody');
  if (state.contacts.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5"><div class="empty-state">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>
      <h3>No contacts yet</h3>
      <p>Add your LINE friends and groups to get started</p>
    </div></td></tr>`;
    return;
  }

  tbody.innerHTML = state.contacts.map(c => `
    <tr>
      <td><strong>${escHtml(c.name)}</strong></td>
      <td><code style="font-size:12px;background:var(--surface-2);padding:2px 6px;border-radius:4px">${escHtml(c.line_id)}</code></td>
      <td>${typeBadge(c.type)}</td>
      <td class="text-sm text-muted">${formatDate(c.created_at)}</td>
      <td>
        <div class="actions">
          <button class="btn btn-ghost btn-sm" onclick="editContact(${c.id})">Edit</button>
          <button class="btn btn-ghost btn-sm" style="color:var(--danger)" onclick="deleteContact(${c.id})">Delete</button>
        </div>
      </td>
    </tr>
  `).join('');
}

document.getElementById('contactNewBtn').addEventListener('click', () => openContactModal());

function openContactModal(contact = null) {
  document.getElementById('contactModalTitle').textContent = contact ? 'Edit Contact' : 'Add Contact';
  document.getElementById('contactEditId').value = contact ? contact.id : '';
  document.getElementById('contactName').value = contact ? contact.name : '';
  document.getElementById('contactLineId').value = contact ? contact.line_id : '';
  document.getElementById('contactType').value = contact ? contact.type : 'user';
  openModal('contactModal');
}

function editContact(id) {
  const contact = state.contacts.find(c => c.id === id);
  if (contact) openContactModal(contact);
}

async function deleteContact(id) {
  const contact = state.contacts.find(c => c.id === id);
  confirm('Delete Contact', `Delete "${contact?.name}"? This won't affect already-scheduled messages.`, async () => {
    try {
      await DELETE(`/contacts/${id}`);
      toast('Contact deleted', 'success');
      await loadContacts();
    } catch (err) {
      toast('Failed to delete: ' + err.message, 'error');
    }
  });
}

document.getElementById('closeContactModal').addEventListener('click', () => closeModal('contactModal'));
document.getElementById('cancelContactModal').addEventListener('click', () => closeModal('contactModal'));

document.getElementById('submitContactBtn').addEventListener('click', async () => {
  const id = document.getElementById('contactEditId').value;
  const name = document.getElementById('contactName').value.trim();
  const lineId = document.getElementById('contactLineId').value.trim();
  const type = document.getElementById('contactType').value;

  if (!name || !lineId) return toast('Name and LINE ID are required', 'error');

  const btn = document.getElementById('submitContactBtn');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>';

  try {
    if (id) {
      await PUT(`/contacts/${id}`, { name, line_id: lineId, type });
      toast('Contact updated', 'success');
    } else {
      await POST('/contacts', { name, line_id: lineId, type });
      toast('Contact added', 'success');
    }
    closeModal('contactModal');
    await loadContacts();
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Save Contact';
  }
});

/* ============================================================
   MESSAGE MODAL
   ============================================================ */
function openMessageModal() {
  // Reset form
  document.getElementById('msgContactSelect').value = '';
  document.getElementById('msgRecipientId').value = '';
  document.getElementById('msgRecipientType').value = 'user';
  document.getElementById('msgRecipientName').value = '';
  document.getElementById('msgText').value = '';
  document.getElementById('msgCharCount').textContent = '0 / 5000';
  document.getElementById('msgSendNow').checked = false;
  document.getElementById('scheduleGroup').style.display = 'block';
  document.getElementById('submitMessageBtn').textContent = 'Schedule Message';

  // Set default scheduled time to 1 hour from now
  const future = new Date(Date.now() + 3600 * 1000);
  const local = new Date(future.getTime() - future.getTimezoneOffset() * 60000)
    .toISOString().slice(0, 16);
  document.getElementById('msgScheduledAt').value = local;

  // Populate contact dropdown
  const sel = document.getElementById('msgContactSelect');
  sel.innerHTML = '<option value="">— Choose from contacts —</option>' +
    state.contacts.map(c =>
      `<option value="${c.id}" data-id="${escAttr(c.line_id)}" data-type="${c.type}" data-name="${escAttr(c.name)}">${escHtml(c.name)} (${c.type})</option>`
    ).join('');

  openModal('messageModal');
}

// Populate fields when contact is selected from dropdown
document.getElementById('msgContactSelect').addEventListener('change', function () {
  const opt = this.options[this.selectedIndex];
  if (opt.value) {
    document.getElementById('msgRecipientId').value = opt.dataset.id;
    document.getElementById('msgRecipientType').value = opt.dataset.type;
    document.getElementById('msgRecipientName').value = opt.dataset.name;
  }
});

// Toggle schedule field
document.getElementById('msgSendNow').addEventListener('change', function () {
  const schedGroup = document.getElementById('scheduleGroup');
  const btn = document.getElementById('submitMessageBtn');
  if (this.checked) {
    schedGroup.style.display = 'none';
    btn.textContent = 'Send Now';
  } else {
    schedGroup.style.display = 'block';
    btn.textContent = 'Schedule Message';
  }
});

// Char counter
document.getElementById('msgText').addEventListener('input', function () {
  const len = this.value.length;
  const counter = document.getElementById('msgCharCount');
  counter.textContent = `${len} / 5000`;
  counter.className = 'char-counter' + (len > 4900 ? ' over' : len > 4500 ? ' near' : '');
});

document.getElementById('closeMessageModal').addEventListener('click', () => closeModal('messageModal'));
document.getElementById('cancelMessageModal').addEventListener('click', () => closeModal('messageModal'));

document.getElementById('submitMessageBtn').addEventListener('click', async () => {
  const recipientId = document.getElementById('msgRecipientId').value.trim();
  const recipientType = document.getElementById('msgRecipientType').value;
  const recipientName = document.getElementById('msgRecipientName').value.trim();
  const message = document.getElementById('msgText').value.trim();
  const sendNow = document.getElementById('msgSendNow').checked;
  const scheduledAt = document.getElementById('msgScheduledAt').value;

  if (!recipientId) return toast('Recipient ID is required', 'error');
  if (!recipientName) return toast('Recipient name is required', 'error');
  if (!message) return toast('Message text is required', 'error');
  if (!sendNow && !scheduledAt) return toast('Scheduled time is required', 'error');

  const btn = document.getElementById('submitMessageBtn');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> ' + (sendNow ? 'Sending…' : 'Scheduling…');

  try {
    const payload = {
      recipient_id: recipientId,
      recipient_name: recipientName,
      recipient_type: recipientType,
      message,
      send_now: sendNow,
    };

    if (!sendNow) {
      // Convert local datetime to UTC ISO string
      payload.scheduled_at = new Date(scheduledAt).toISOString();
    }

    await POST('/messages', payload);
    toast(sendNow ? 'Message sent!' : 'Message scheduled!', 'success');
    closeModal('messageModal');

    // Reload relevant page
    const activePage = document.querySelector('.page.active').id.replace('page-', '');
    if (activePage === 'dashboard') loadDashboard();
    else if (activePage === 'messages') loadMessages();
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = document.getElementById('msgSendNow').checked ? 'Send Now' : 'Schedule Message';
  }
});

/* ---- Security: escape HTML ---- */
function escHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escAttr(str) {
  if (!str) return '';
  return String(str).replace(/"/g, '&quot;');
}

/* ---- Auto-refresh pending messages every 60s ---- */
setInterval(() => {
  const activePage = document.querySelector('.page.active')?.id?.replace('page-', '');
  if (activePage === 'dashboard') loadDashboard();
  else if (activePage === 'messages') loadMessages();
}, 60000);

/* ---- Init ---- */
checkLineStatus();
loadDashboard();
