const API_URL = 'https://script.google.com/macros/s/AKfycbyhju18w88U3BmRxtXIKao4iTfY46FgoV5DiM9GqAnhUj6Wii0orMp1w7mHzyLeqJMu/exec';
const STORAGE_KEY = 'bksy_auth_session';

let allRows = [];
let activeTab = 'urgent'; // 'urgent' | 'active' | 'archive'
let archiveFilter = 'all'; // 'all' | 'Non Aktif' | '80' | 'Meninggal'
let kodeByLingkungan = {};
let pendingAuthCallback = null;

const summaryInfo = document.getElementById('summaryInfo');
const statusMessage = document.getElementById('statusMessage');
const groupedContainer = document.getElementById('groupedContainer');
const tabsNav = document.getElementById('tabsNav');
const archiveSubtabs = document.getElementById('archiveSubtabs');

const loginBtn = document.getElementById('loginBtn');
const logoutBtn = document.getElementById('logoutBtn');
const exportImgBtn = document.getElementById('exportImgBtn');

const searchInput = document.getElementById('searchInput');
const wilayahFilter = document.getElementById('wilayahFilter');
const lingkunganFilter = document.getElementById('lingkunganFilter');

const authModal = document.getElementById('authModal');
const authForm = document.getElementById('authForm');
const authError = document.getElementById('authError');

const editModal = document.getElementById('editModal');
const editForm = document.getElementById('editForm');
const editLingkungan = document.getElementById('editLingkungan');
const editKode = document.getElementById('editKode');
const lingkunganList = document.getElementById('lingkunganList');
const overrideMeninggal = document.getElementById('overrideMeninggal');
const editKeterangan = document.getElementById('editKeterangan');

function getAuth() {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null');
  } catch {
    return null;
  }
}

function setAuth(auth) {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(auth));
}

function clearAuth() {
  sessionStorage.removeItem(STORAGE_KEY);
}

function isLoggedIn() {
  const auth = getAuth();
  return Boolean(auth && auth.username && auth.password);
}

function syncAccessUI() {
  const loggedIn = isLoggedIn();
  loginBtn.classList.toggle('hidden', loggedIn);
  logoutBtn.classList.toggle('hidden', !loggedIn);
  exportImgBtn.classList.toggle('hidden', !loggedIn);
  tabsNav.classList.toggle('hidden', !loggedIn);

  if (!loggedIn) {
    activeTab = 'urgent';
    archiveSubtabs.classList.add('hidden');
    document.querySelectorAll('.tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === 'urgent');
    });
    searchInput.placeholder = 'Cari nama atau lingkungan...';
  } else {
    archiveSubtabs.classList.toggle('hidden', activeTab !== 'archive');
    searchInput.placeholder = 'Cari nama, lingkungan, atau kode...';
  }
}

function requireAuth(callback) {
  const existing = getAuth();
  if (existing && existing.username && existing.password) {
    callback(existing);
    return;
  }
  pendingAuthCallback = callback;
  authError.textContent = '';
  document.getElementById('authUsername').value = '';
  document.getElementById('authPassword').value = '';
  authModal.classList.remove('hidden');
  document.getElementById('authUsername').focus();
}

function closeAuthModal() {
  authModal.classList.add('hidden');
  pendingAuthCallback = null;
}

loginBtn.addEventListener('click', () => {
  requireAuth(() => {
    syncAccessUI();
    renderView();
  });
});

logoutBtn.addEventListener('click', () => {
  clearAuth();
  syncAccessUI();
  renderView();
});

document.getElementById('closeAuthBtn').addEventListener('click', closeAuthModal);
document.getElementById('cancelAuthBtn').addEventListener('click', closeAuthModal);

authForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  authError.textContent = '';
  const username = document.getElementById('authUsername').value.trim();
  const password = document.getElementById('authPassword').value;

  const url = `${API_URL}?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`;
  try {
    const res = await fetch(url);
    const data = await res.json();
    if (!data.ok) {
      authError.textContent = data.error || 'Login gagal.';
      return;
    }
    const authObj = { username, password };
    setAuth(authObj);
    const cb = pendingAuthCallback;
    closeAuthModal();
    syncAccessUI();
    renderView();
    if (typeof cb === 'function') cb(authObj);
  } catch (err) {
    authError.textContent = 'Gagal verifikasi login: ' + err.message;
  }
});

// Format tanggal singkat: misal "13 Dec 2026"
function formatShortExp(rawVal) {
  if (!rawVal) return '-';
  const d = new Date(String(rawVal).trim());
  if (!isNaN(d.getTime())) {
    const day = String(d.getDate()).padStart(2, '0');
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${day} ${months[d.getMonth()]} ${d.getFullYear()}`;
  }
  return String(rawVal).trim();
}

document.getElementById('refreshBtn').addEventListener('click', () => loadData());
const loadingSpinner = document.getElementById('loadingSpinner');
const refreshBtn = document.getElementById('refreshBtn');

function setBusy(busy, messageText) {
  if (typeof messageText === 'string') {
    statusMessage.textContent = messageText;
  }
  loadingSpinner.classList.toggle('hidden', !busy);
  if (refreshBtn) refreshBtn.disabled = busy;
}

async function loadData() {
  setBusy(true, 'Mengambil data dari Google Sheet...');
  const auth = getAuth() || { username: 'bksy', password: 'bela-rasa' };

  try {
    const url = `${API_URL}?username=${encodeURIComponent(auth.username)}&password=${encodeURIComponent(auth.password)}`;
    const res = await fetch(url);
    const data = await res.json();
    if (!data.ok) {
      setBusy(false, 'Gagal memuat data: ' + (data.error || 'Periksa akses Web App.'));
      return;
    }
    allRows = data.rows || [];
    rebuildLingkunganMap();
    populateFilters();
    syncAccessUI();
    renderView();
    setBusy(false, filteredCountText());
  } catch (err) {
    setBusy(false, 'Gagal memuat data: ' + err.message);
  }
}

function filteredCountText() {
  return getFilteredRows().length === 0
    ? 'Tidak ada data yang sesuai dengan filter saat ini.'
    : '';
}

function rebuildLingkunganMap() {
  kodeByLingkungan = {};
  allRows.forEach((r) => {
    if (r.lingkungan && r.kode && !kodeByLingkungan[r.lingkungan]) {
      kodeByLingkungan[r.lingkungan] = r.kode;
    }
  });

  lingkunganList.innerHTML = '';
  Object.keys(kodeByLingkungan).sort().forEach((lingk) => {
    const opt = document.createElement('option');
    opt.value = lingk;
    lingkunganList.appendChild(opt);
  });
}

function populateFilters() {
  const selectedW = wilayahFilter.value;
  const selectedL = lingkunganFilter.value;

  const wilayahSet = new Set();
  const lingkunganSet = new Set();

  allRows.forEach((r) => {
    if (r.wilayah) wilayahSet.add(r.wilayah);
    if (r.lingkungan && (!selectedW || r.wilayah === selectedW)) {
      lingkunganSet.add(r.lingkungan);
    }
  });

  wilayahFilter.innerHTML = '<option value="">Semua Wilayah</option>';
  [...wilayahSet].sort().forEach((w) => {
    const opt = document.createElement('option');
    opt.value = w;
    opt.textContent = w;
    if (w === selectedW) opt.selected = true;
    wilayahFilter.appendChild(opt);
  });

  lingkunganFilter.innerHTML = '<option value="">Semua Lingkungan</option>';
  [...lingkunganSet].sort().forEach((l) => {
    const opt = document.createElement('option');
    opt.value = l;
    opt.textContent = l;
    if (l === selectedL) opt.selected = true;
    lingkunganFilter.appendChild(opt);
  });
}

function normalizeStatus(st) {
  return String(st || '').trim().toLowerCase();
}

function isAyoRenewal(item) {
  const s = normalizeStatus(item.status);
  if (s === 'ayo renewal') return true;
  if (item.sisaHari !== null && item.sisaHari < 20 && item.sisaHari >= -30 && s !== 'meninggal') {
    return true;
  }
  return false;
}

function isArchiveStatus(st) {
  const s = normalizeStatus(st);
  return s === 'non aktif' || s === 'nonaktif' || s === '80' || s === 'meninggal';
}

function getFilteredRows() {
  const loggedIn = isLoggedIn();
  const effectiveTab = loggedIn ? activeTab : 'urgent';
  const q = searchInput.value.trim().toLowerCase();
  const wFilter = wilayahFilter.value;
  const lFilter = lingkunganFilter.value;

  return allRows.filter((r) => {
    const s = normalizeStatus(r.status);
    const isMeninggal = s === 'meninggal';

    if (effectiveTab === 'urgent') {
      if (isMeninggal) return false;
      if (r.sisaHari === null || r.sisaHari >= 20 || r.sisaHari < -30) return false;
    } else if (effectiveTab === 'active') {
      if (isArchiveStatus(r.status)) return false;
    } else if (effectiveTab === 'archive') {
      if (!isArchiveStatus(r.status)) return false;
      if (archiveFilter !== 'all') {
        if (archiveFilter === 'Non Aktif' && !(s === 'non aktif' || s === 'nonaktif')) return false;
        if (archiveFilter === '80' && s !== '80') return false;
        if (archiveFilter === 'Meninggal' && s !== 'meninggal') return false;
      }
    }

    if (wFilter && r.wilayah !== wFilter) return false;
    if (lFilter && r.lingkungan !== lFilter) return false;

    if (q) {
      const hay = loggedIn
        ? `${r.kode} ${r.wilayah} ${r.lingkungan} ${r.nama} ${r.keterangan}`.toLowerCase()
        : `${r.wilayah} ${r.lingkungan} ${r.nama}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });
}

function groupRows(rows) {
  const map = new Map();
  rows.forEach((r) => {
    const w = r.wilayah || 'Tanpa Wilayah';
    const l = r.lingkungan || 'Tanpa Lingkungan';
    if (!map.has(w)) map.set(w, new Map());
    const lingkMap = map.get(w);
    if (!lingkMap.has(l)) lingkMap.set(l, []);
    lingkMap.get(l).push(r);
  });
  return map;
}

function renderView() {
  const loggedIn = isLoggedIn();
  const filtered = getFilteredRows();
  const grouped = groupRows(filtered);

  summaryInfo.textContent = loggedIn
    ? `Total sheet: ${allRows.length} baris | Tampil: ${filtered.length} data`
    : `Jatuh Tempo (< 20 hr / s.d. -30 hr): ${filtered.length} data`;

  statusMessage.textContent = filtered.length === 0
    ? 'Tidak ada data yang sesuai dengan filter saat ini.'
    : '';

  groupedContainer.innerHTML = '';

  const sortedWilayah = [...grouped.keys()].sort();
  sortedWilayah.forEach((wilayah) => {
    const wEl = document.createElement('section');
    wEl.className = 'wilayah-block';

    const wTitle = document.createElement('h2');
    wTitle.className = 'wilayah-title';
    wTitle.textContent = `Wilayah: ${wilayah}`;
    wEl.appendChild(wTitle);

    const lingkMap = grouped.get(wilayah);
    const sortedLingk = [...lingkMap.keys()].sort();

    sortedLingk.forEach((lingk) => {
      const members = lingkMap.get(lingk);
      const kodeLingk = members.find((m) => m.kode)?.kode || '-';

      const lEl = document.createElement('div');
      lEl.className = 'lingkungan-block';

      const lHeader = document.createElement('div');
      lHeader.className = 'lingkungan-header';
      lHeader.innerHTML = loggedIn
        ? `
          <h3 class="lingkungan-title">${escapeHtml(lingk)}</h3>
          <span class="lingkungan-kode">Kode: ${escapeHtml(kodeLingk)}</span>
        `
        : `<h3 class="lingkungan-title">${escapeHtml(lingk)}</h3>`;
      lEl.appendChild(lHeader);

      const tableWrap = document.createElement('div');
      tableWrap.className = 'table-wrap';

      const table = document.createElement('table');
      table.className = 'member-table';
      table.innerHTML = loggedIn
        ? `
          <thead>
            <tr>
              <th>Nama</th>
              <th class="col-exp">Exp</th>
              <th class="col-aksi">Aksi</th>
            </tr>
          </thead>
          <tbody></tbody>
        `
        : `
          <thead>
            <tr>
              <th>Nama</th>
              <th class="col-exp">Exp</th>
            </tr>
          </thead>
          <tbody></tbody>
        `;

      const tbody = table.querySelector('tbody');
      members.forEach((item) => {
        const expShort = formatShortExp(item.expInput || item.expDisplay);
        const tr = document.createElement('tr');

        if (loggedIn) {
          const renewalBadge = isAyoRenewal(item)
            ? '<span class="renewal-tag">Ayo Renewal</span>'
            : '';
          const ketLine = item.keterangan
            ? `<span class="sub-ket">${escapeHtml(item.keterangan)}</span>`
            : '';

          tr.innerHTML = `
            <td>
              <strong>${escapeHtml(item.nama)}</strong>${renewalBadge}
              ${ketLine}
            </td>
            <td class="col-exp">${escapeHtml(expShort)}</td>
            <td class="col-aksi">
              <button type="button" class="btn btn-secondary btn-sm">Edit</button>
            </td>
          `;
          tr.querySelector('button').addEventListener('click', () => openEditModal(item.rowIndex));
        } else {
          tr.innerHTML = `
            <td><strong>${escapeHtml(item.nama)}</strong></td>
            <td class="col-exp">${escapeHtml(expShort)}</td>
          `;
        }

        tbody.appendChild(tr);
      });

      tableWrap.appendChild(table);
      lEl.appendChild(tableWrap);
      wEl.appendChild(lEl);
    });

    groupedContainer.appendChild(wEl);
  });
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Tab & Filter Listeners
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    activeTab = btn.dataset.tab;
    archiveSubtabs.classList.toggle('hidden', !isLoggedIn() || activeTab !== 'archive');
    renderView();
  });
});

document.querySelectorAll('.subtab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.subtab-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    archiveFilter = btn.dataset.archive;
    renderView();
  });
});

searchInput.addEventListener('input', renderView);
wilayahFilter.addEventListener('change', () => {
  populateFilters();
  renderView();
});
lingkunganFilter.addEventListener('change', renderView);

// Modal Edit & Override Meninggal (Hanya saat sudah Masuk)
function openEditModal(rowIndex) {
  requireAuth(() => {
    const item = allRows.find((r) => r.rowIndex === rowIndex);
    if (!item) return;

    document.getElementById('editRowIndex').value = item.rowIndex;
    document.getElementById('editWilayah').value = item.wilayah;
    editLingkungan.value = item.lingkungan;
    editKode.value = item.kode;
    document.getElementById('editNama').value = item.nama;
    document.getElementById('editTglLahir').value = item.tglLahirInput;
    document.getElementById('editExp').value = item.expInput;
    document.getElementById('currentSheetStatus').textContent = item.status || '-';

    const alreadyMeninggal = normalizeStatus(item.status) === 'meninggal';
    overrideMeninggal.checked = alreadyMeninggal;
    editKeterangan.value = item.keterangan;

    editModal.classList.remove('hidden');
  });
}

editLingkungan.addEventListener('input', () => {
  const val = editLingkungan.value.trim();
  if (kodeByLingkungan[val]) {
    editKode.value = kodeByLingkungan[val];
  }
});

function closeEditModal() {
  editModal.classList.add('hidden');
}

document.getElementById('closeModalBtn').addEventListener('click', closeEditModal);
document.getElementById('cancelEditBtn').addEventListener('click', closeEditModal);

editForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const rowIndex = Number(document.getElementById('editRowIndex').value);
  const isOverride = overrideMeninggal.checked;
  const keterangan = editKeterangan.value.trim();

  if (isOverride && !keterangan) {
    alert('Harap isi kolom Keterangan (misalnya tanggal meninggal) saat meng-override status menjadi Meninggal.');
    editKeterangan.focus();
    return;
  }

  const payloadData = {
    wilayah: document.getElementById('editWilayah').value.trim(),
    lingkungan: editLingkungan.value.trim(),
    kode: editKode.value.trim(),
    nama: document.getElementById('editNama').value.trim(),
    tglLahir: document.getElementById('editTglLahir').value,
    exp: document.getElementById('editExp').value,
    overrideMeninggal: isOverride,
    keterangan
  };

  requireAuth(async (auth) => {
    try {
      const res = await fetch(API_URL, {
        method: 'POST',
        body: JSON.stringify({ auth, action: 'update', rowIndex, data: payloadData })
      });
      const data = await res.json();
      if (!data.ok) {
        if ((data.error || '').toLowerCase().includes('ditolak')) {
          clearAuth();
          syncAccessUI();
        }
        alert('Gagal menyimpan: ' + (data.error || 'Terjadi kesalahan'));
        return;
      }
      closeEditModal();
      await loadData();
    } catch (err) {
      alert('Error koneksi: ' + err.message);
    }
  });
});

document.getElementById('deleteRowBtn').addEventListener('click', async () => {
  const rowIndex = Number(document.getElementById('editRowIndex').value);
  const nama = document.getElementById('editNama').value;
  if (!confirm(`Yakin ingin menghapus data "${nama}" (baris ${rowIndex}) dari Google Sheet?`)) {
    return;
  }

  requireAuth(async (auth) => {
    try {
      const res = await fetch(API_URL, {
        method: 'POST',
        body: JSON.stringify({ auth, action: 'delete', rowIndex })
      });
      const data = await res.json();
      if (!data.ok) {
        if ((data.error || '').toLowerCase().includes('ditolak')) {
          clearAuth();
          syncAccessUI();
        }
        alert('Gagal menghapus: ' + (data.error || 'Terjadi kesalahan'));
        return;
      }
      closeEditModal();
      await loadData();
    } catch (err) {
      alert('Error koneksi: ' + err.message);
    }
  });
});

// Export Hasil Filter ke Gambar (Hanya setelah Masuk)
exportImgBtn.addEventListener('click', async () => {
  if (!isLoggedIn()) {
    requireAuth(() => exportImgBtn.click());
    return;
  }

  const filtered = getFilteredRows();
  if (filtered.length === 0) {
    alert('Tidak ada data yang difilter untuk di-export.');
    return;
  }

  const grouped = groupRows(filtered);
  const exportContainer = document.getElementById('exportSheetContainer');

  const activeTabLabel = document.querySelector('.tab-btn.active')?.textContent.trim() || '';
  const wLabel = wilayahFilter.value || 'Semua Wilayah';
  const lLabel = lingkunganFilter.value || 'Semua Lingkungan';

  let html = `
    <div class="export-header">
      <h2>DATA BKSY KATEDRAL JAKARTA</h2>
      <p>Filter: ${escapeHtml(activeTabLabel)} | Wilayah: ${escapeHtml(wLabel)} | Lingkungan: ${escapeHtml(lLabel)}</p>
    </div>
  `;

  [...grouped.keys()].sort().forEach((w) => {
    html += `<div class="export-wilayah"><div class="export-wilayah-title">${escapeHtml(w)}</div>`;
    const lingkMap = grouped.get(w);
    [...lingkMap.keys()].sort().forEach((l) => {
      const members = lingkMap.get(l);
      const kodeLingk = members.find((m) => m.kode)?.kode || '-';
      html += `
        <div class="export-lingkungan-header">
          <span>${escapeHtml(l)}</span>
          <span>Kode: ${escapeHtml(kodeLingk)}</span>
        </div>
      `;
      members.forEach((item) => {
        const expShort = formatShortExp(item.expInput || item.expDisplay);
        const renewalLabel = isAyoRenewal(item) ? ' (Ayo Renewal)' : '';
        html += `
          <div class="export-row">
            <span>${escapeHtml(item.nama)}${escapeHtml(renewalLabel)}</span>
            <strong>Exp: ${escapeHtml(expShort)}</strong>
          </div>
        `;
      });
    });
    html += `</div>`;
  });

  exportContainer.innerHTML = html;

  try {
    const canvas = await html2canvas(exportContainer, { scale: 2, backgroundColor: '#ffffff' });
    const link = document.createElement('a');
    link.download = `BKSY_${wLabel.replace(/\s+/g, '_')}_${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  } catch (err) {
    alert('Gagal membuat gambar: ' + err.message);
  }
});

syncAccessUI();
loadData();