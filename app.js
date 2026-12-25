const byId = (id) => document.getElementById(id);
const dayGrid = byId('calendar-days');
const todayButton = byId('record-today');
const dateButton = byId('edit-visit');
const fileInput = byId('barcode-file');
const barcodeDialog = byId('barcode-dialog');
const annualFeeInput = byId('annual-fee');
const appPath = new URL('.', location.href).pathname;
const annualFeeKey = `gym-log:${appPath}:annual-fee`;

const monthFormat = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long' });
const dayFormat = new Intl.DateTimeFormat('ja-JP', { month: 'long', day: 'numeric', weekday: 'short' });
const fullDateFormat = new Intl.DateTimeFormat('ja-JP', {
  year: 'numeric', month: 'long', day: 'numeric', weekday: 'short',
});
const amountFormat = new Intl.NumberFormat('ja-JP');

let today = new Date();
let month = startOfMonth(today);
let selectedDay = null;
let visits = new Set();
let barcodeUrl = null;
let ready = false;
let savingVisit = false;
let savingCard = false;
let annualFee = null;

function startOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function dateKey(date) {
  const monthNumber = String(date.getMonth() + 1).padStart(2, '0');
  const dayNumber = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${monthNumber}-${dayNumber}`;
}

function dateFromKey(key) {
  const [year, monthNumber, dayNumber] = key.split('-').map(Number);
  return new Date(year, monthNumber - 1, dayNumber);
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(`gym-log:${appPath}`, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('visits');
      request.result.createObjectStore('card');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const database = openDatabase();

async function useStore(name, mode, operation) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(name, mode);
    const request = operation(transaction.objectStore(name));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error);
  });
}

function showMessage(id, text = '', isError = false) {
  const element = byId(id);
  element.textContent = text;
  element.classList.toggle('is-error', isError);
  element.hidden = !text;
}

function readAnnualFee() {
  try {
    const value = localStorage.getItem(annualFeeKey);
    const amount = value === null ? null : Number(value);
    const previousValue = annualFee === null ? '' : String(annualFee);
    annualFee = Number.isSafeInteger(amount) && amount >= 0 ? amount : null;
    if (annualFeeInput.value === previousValue) annualFeeInput.value = annualFee ?? '';
  } catch {
    showMessage('fee-message', '保存した年間費を読み込めませんでした。', true);
  }
}

function renderVisitCost(total, addedVisit) {
  const cost = annualFee === null || total === 0 ? null : Math.round(annualFee / total);
  let note = '';
  if (annualFee === null) {
    note = '年間費を保存すると表示されます';
  } else if (cost === null) {
    note = '来館の記録後に表示されます';
  } else if (addedVisit && total > 1) {
    const decrease = Math.round(annualFee / (total - 1)) - cost;
    if (decrease > 0) note = `記録前より ${amountFormat.format(decrease)}円減`;
  }

  byId('visit-cost-label').textContent = `${monthFormat.format(month)}の1日あたり`;
  byId('visit-cost').textContent = cost === null ? '—' : `${amountFormat.format(cost)}円`;
  const costNote = byId('visit-cost-note');
  costNote.textContent = note;
  costNote.hidden = !note;
}

byId('annual-fee-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const amount = annualFeeInput.value === '' ? null : annualFeeInput.valueAsNumber;
  if (amount !== null && (!Number.isSafeInteger(amount) || amount < 0)) {
    showMessage('fee-message', '年間費を0円以上の整数で入力してください。', true);
    return;
  }

  try {
    if (amount === null) localStorage.removeItem(annualFeeKey);
    else localStorage.setItem(annualFeeKey, String(amount));
  } catch {
    showMessage('fee-message', '年間費を保存できませんでした。', true);
    return;
  }

  annualFee = amount;
  annualFeeInput.value = amount ?? '';
  showMessage('fee-message', amount === null ? '年間費の設定を解除しました' : '年間費を保存しました');
  renderCalendar();
});

window.addEventListener('storage', (event) => {
  if (event.storageArea !== localStorage || (event.key !== annualFeeKey && event.key !== null)) return;
  readAnnualFee();
  renderCalendar();
});

function updateDate() {
  const now = new Date();
  const currentMonth = startOfMonth(now);
  const previousMonth = startOfMonth(today);
  const followingToday = month.getTime() === previousMonth.getTime();
  if (month > currentMonth || (followingToday && currentMonth.getTime() !== previousMonth.getTime())) {
    month = currentMonth;
    selectedDay = null;
  }
  today = now;
  byId('today').dateTime = dateKey(today);
  byId('today').textContent = dayFormat.format(today);
}

function renderVisitButtons() {
  const todayRecorded = visits.has(dateKey(today));
  todayButton.disabled = !ready || savingVisit || todayRecorded;
  todayButton.textContent = todayRecorded ? '✓ 今日の来館を記録済み' : '今日の来館を記録';
  byId('check-in-help').textContent = todayRecorded
    ? '今日の記録はカレンダーから編集できます'
    : '受付でスキャンしたら来館を記録';

  byId('day-detail').hidden = selectedDay === null;
  if (selectedDay) {
    byId('selected-date').textContent = dayFormat.format(dateFromKey(selectedDay));
    dateButton.textContent = visits.has(selectedDay) ? '来館記録を取り消す' : '来館を記録';
    dateButton.disabled = !ready || savingVisit || selectedDay > dateKey(today);
  }
}

function renderCalendar(addedDay = null) {
  const fragment = document.createDocumentFragment();
  const year = month.getFullYear();
  const monthNumber = month.getMonth();
  const daysInMonth = new Date(year, monthNumber + 1, 0).getDate();
  const todayKey = dateKey(today);
  let total = 0;

  for (let offset = 0; offset < month.getDay(); offset += 1) {
    const placeholder = document.createElement('span');
    placeholder.setAttribute('aria-hidden', 'true');
    fragment.append(placeholder);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = new Date(year, monthNumber, day);
    const key = dateKey(date);
    const visited = visits.has(key);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = visited ? 'day visited' : 'day';
    button.dataset.date = key;
    button.textContent = String(day);
    button.disabled = !ready || key > todayKey;
    button.setAttribute('aria-label', `${fullDateFormat.format(date)}、${visited ? '来館あり' : '来館記録なし'}`);
    button.setAttribute('aria-pressed', String(key === selectedDay));
    if (key === todayKey) button.setAttribute('aria-current', 'date');
    if (visited) total += 1;
    fragment.append(button);
  }

  byId('month-title').textContent = monthFormat.format(month);
  byId('month-count').textContent = String(total);
  byId('next-month').disabled = month >= startOfMonth(today);
  dayGrid.replaceChildren(fragment);
  renderVisitButtons();
  renderVisitCost(total, addedDay !== null && addedDay.slice(0, 7) === dateKey(month).slice(0, 7));
}

function moveMonth(offset) {
  updateDate();
  const next = new Date(month.getFullYear(), month.getMonth() + offset, 1);
  if (next > startOfMonth(today)) return;
  month = next;
  selectedDay = null;
  showMessage('edit-message');
  renderCalendar();
}

byId('previous-month').addEventListener('click', () => moveMonth(-1));
byId('next-month').addEventListener('click', () => moveMonth(1));

dayGrid.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-date]');
  if (!button || button.disabled) return;
  dayGrid.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
  selectedDay = button.dataset.date;
  button.setAttribute('aria-pressed', 'true');
  showMessage('edit-message');
  renderVisitButtons();
  byId('day-detail').scrollIntoView({ block: 'nearest' });
});

async function saveVisit(key, visited, messageId) {
  if (!ready || savingVisit || key > dateKey(today)) return;
  savingVisit = true;
  showMessage(messageId);
  renderVisitButtons();
  let addedDay = null;
  try {
    await useStore('visits', 'readwrite', (store) => (
      visited ? store.put(true, key) : store.delete(key)
    ));
    if (visited) {
      if (!visits.has(key)) addedDay = key;
      visits.add(key);
    } else {
      visits.delete(key);
    }
    showMessage(messageId, visited ? '来館を記録しました' : '来館記録を取り消しました');
  } catch {
    showMessage(messageId, '来館記録を保存できませんでした。', true);
  } finally {
    savingVisit = false;
    renderCalendar(addedDay);
  }
}

todayButton.addEventListener('click', () => {
  updateDate();
  const key = dateKey(today);
  month = startOfMonth(today);
  selectedDay = null;
  showMessage('edit-message');
  renderCalendar();
  if (!visits.has(key)) saveVisit(key, true, 'visit-message');
});

dateButton.addEventListener('click', () => {
  const key = selectedDay;
  updateDate();
  if (!key || key > dateKey(today)) return;
  showMessage('visit-message');
  saveVisit(key, !visits.has(key), 'edit-message');
});

function displayBarcode(url) {
  const previousUrl = barcodeUrl;
  barcodeUrl = url;
  for (const image of [byId('barcode-image'), byId('enlarged-barcode')]) {
    if (url) image.src = url;
    else image.removeAttribute('src');
  }
  byId('empty-card').hidden = Boolean(url);
  byId('saved-card').hidden = !url;
  if (previousUrl) URL.revokeObjectURL(previousUrl);
}

function setCardBusy(busy) {
  savingCard = busy;
  byId('add-card').disabled = !ready || busy;
  byId('change-card').disabled = busy;
  byId('remove-card').disabled = busy;
}

for (const id of ['add-card', 'change-card']) {
  byId(id).addEventListener('click', () => fileInput.click());
}

for (const id of ['show-barcode', 'expand-card']) {
  byId(id).addEventListener('click', () => barcodeDialog.showModal());
}

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  fileInput.value = '';
  if (!file || !ready || savingCard) return;
  const url = URL.createObjectURL(file);
  const probe = new Image();
  setCardBusy(true);
  showMessage('card-message');

  try {
    probe.src = url;
    await probe.decode();
  } catch {
    URL.revokeObjectURL(url);
    setCardBusy(false);
    showMessage('card-message', '画像を開けませんでした。PNGまたはJPEG画像を選んでください。', true);
    return;
  }

  try {
    await useStore('card', 'readwrite', (store) => store.put(file, 'barcode'));
    displayBarcode(url);
    showMessage('card-message', 'バーコード画像を保存しました');
  } catch {
    URL.revokeObjectURL(url);
    showMessage('card-message', '画像を保存できませんでした。', true);
  } finally {
    setCardBusy(false);
  }
});

byId('remove-card').addEventListener('click', async () => {
  if (!ready || savingCard) return;
  setCardBusy(true);
  try {
    await useStore('card', 'readwrite', (store) => store.delete('barcode'));
    displayBarcode(null);
    showMessage('card-message', 'バーコード画像を削除しました');
  } catch {
    showMessage('card-message', '画像を削除できませんでした。', true);
  } finally {
    setCardBusy(false);
  }
});

async function initialize() {
  readAnnualFee();
  updateDate();
  renderCalendar();

  try {
    const [dates, barcode] = await Promise.all([
      useStore('visits', 'readonly', (store) => store.getAllKeys()),
      useStore('card', 'readonly', (store) => store.get('barcode')),
    ]);
    visits = new Set(dates);
    if (barcode) displayBarcode(URL.createObjectURL(barcode));
    ready = true;
    setCardBusy(false);
    renderCalendar();
  } catch {
    const error = byId('storage-error');
    error.textContent = '端末内の保存領域を開けませんでした。Safariまたはホーム画面から開き直してください。';
    error.hidden = false;
  }
}

document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !ready || savingVisit) return;
  updateDate();
  try {
    const dates = await useStore('visits', 'readonly', (store) => store.getAllKeys());
    if (!savingVisit) visits = new Set(dates);
  } catch {
    showMessage('visit-message', '保存された来館記録を読み込めませんでした。', true);
  }
  renderCalendar();
});

initialize();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js')
    .then((registration) => {
      if (registration.active && navigator.onLine) return registration.update();
    })
    .catch((error) => {
      console.error('オフライン起動の準備ができませんでした。', error);
    });
}
