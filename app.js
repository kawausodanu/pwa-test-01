const byId = (id) => document.getElementById(id);
const dayGrid = byId('calendar-days');
const todayOptions = byId('today-choices').querySelectorAll('[data-visit-type]');
const dateOptions = byId('date-choices').querySelectorAll('[data-visit-type]');
const removeVisitButton = byId('remove-visit');
const fileInput = byId('barcode-file');
const barcodeDialog = byId('barcode-dialog');
const monthlyFeeInput = byId('monthly-fee');
const defaultMonthlyFee = Number(monthlyFeeInput.defaultValue);
const appPath = new URL('.', location.href).pathname;
const monthlyFeeKey = `gym-log:${appPath}:monthly-fee`;

const monthFormat = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long' });
const dayFormat = new Intl.DateTimeFormat('ja-JP', { month: 'long', day: 'numeric', weekday: 'short' });
const fullDateFormat = new Intl.DateTimeFormat('ja-JP', {
  year: 'numeric', month: 'long', day: 'numeric', weekday: 'short',
});
const amountFormat = new Intl.NumberFormat('ja-JP');
const visitTypeLabels = {
  workout: '運動もした',
  sauna: 'サウナのみ',
  unclassified: '種類未設定',
};

let today = new Date();
let month = startOfMonth(today);
let selectedDay = null;
let visits = new Map();
let barcodeUrl = null;
let ready = false;
let savingVisit = false;
let savingCard = false;
let monthlyFee = defaultMonthlyFee;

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

function normalizeVisitType(value) {
  return value === 'workout' || value === 'sauna' ? value : 'unclassified';
}

async function loadVisits() {
  const records = new Map();
  await useStore('visits', 'readonly', (store) => {
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      records.set(cursor.key, normalizeVisitType(cursor.value));
      cursor.continue();
    };
    return request;
  });
  return records;
}

function showMessage(id, text = '', isError = false) {
  const element = byId(id);
  element.textContent = text;
  element.classList.toggle('is-error', isError);
  element.hidden = !text;
}

function readMonthlyFee() {
  try {
    const amount = Number(localStorage.getItem(monthlyFeeKey) ?? defaultMonthlyFee);
    const useSavedValue = monthlyFeeInput.value === String(monthlyFee);
    monthlyFee = Number.isSafeInteger(amount) && amount >= 0 ? amount : defaultMonthlyFee;
    if (useSavedValue) monthlyFeeInput.value = String(monthlyFee);
  } catch {
    showMessage('fee-message', '保存した月会費を読み込めませんでした。', true);
  }
}

function roundedCost(fee, days) {
  const divisor = BigInt(days);
  return (fee + divisor / 2n) / divisor;
}

function renderVisitCost(id, fee, total, addedVisit) {
  const cost = total === 0 ? null : roundedCost(fee, total);
  let note = '';
  if (cost === null && id === 'visit-cost') {
    note = '来館の記録後に表示されます';
  } else if (addedVisit && total > 1) {
    const decrease = roundedCost(fee, total - 1) - cost;
    if (decrease > 0n) note = `記録前より ${amountFormat.format(decrease)}円減`;
  }

  byId(id).textContent = cost === null ? '—' : `${amountFormat.format(cost)}円`;
  const costNote = byId(`${id}-note`);
  costNote.textContent = note;
  costNote.hidden = !note;
}

function renderCosts(monthTotal, addedDay, todayKey) {
  const fee = BigInt(monthlyFee);
  const displayedMonth = dateKey(month).slice(0, 7);
  const yearStart = dateKey(new Date(today.getFullYear(), 0, 1));
  const monthsPaid = today.getMonth() + 1;
  let yearTotal = 0;
  for (const key of visits.keys()) {
    if (key >= yearStart && key <= todayKey) yearTotal += 1;
  }

  const feePeriod = monthsPaid === 1 ? '1月分の会費' : `1〜${monthsPaid}月分の会費`;
  byId('visit-cost-label').textContent = `${monthFormat.format(month)}の1日あたり`;
  byId('year-cost-label').textContent = `${today.getFullYear()}年の1日あたり`;
  byId('year-cost-period').textContent = `${feePeriod}・来館${yearTotal}日`;
  renderVisitCost('visit-cost', fee, monthTotal, addedDay?.slice(0, 7) === displayedMonth);
  renderVisitCost('year-cost', fee * BigInt(monthsPaid), yearTotal, addedDay !== null && addedDay >= yearStart && addedDay <= todayKey);
}

byId('monthly-fee-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const reset = monthlyFeeInput.value === '';
  const amount = reset ? defaultMonthlyFee : monthlyFeeInput.valueAsNumber;
  if (!Number.isSafeInteger(amount) || amount < 0) {
    showMessage('fee-message', '月会費を0円以上の整数で入力してください。', true);
    return;
  }

  try {
    if (reset) localStorage.removeItem(monthlyFeeKey);
    else localStorage.setItem(monthlyFeeKey, String(amount));
  } catch {
    showMessage('fee-message', '月会費を保存できませんでした。', true);
    return;
  }

  monthlyFee = amount;
  monthlyFeeInput.value = String(amount);
  showMessage('fee-message', reset ? '月会費を初期値に戻しました' : '月会費を保存しました');
  renderCalendar();
});

window.addEventListener('storage', (event) => {
  if (event.storageArea !== localStorage || (event.key !== monthlyFeeKey && event.key !== null)) return;
  readMonthlyFee();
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
  const todayKey = dateKey(today);
  const todayType = visits.get(todayKey);
  const todayRecorded = Boolean(todayType);
  byId('today-choices').hidden = todayRecorded;
  byId('check-in-help').textContent = todayRecorded
    ? '今日の記録はカレンダーから編集できます'
    : '受付でスキャンしたら、今日の来館を記録';
  showMessage('today-record', todayRecorded ? `今日の来館を記録済み · ${visitTypeLabels[todayType]}` : '');
  for (const button of todayOptions) button.disabled = !ready || savingVisit;

  byId('day-detail').hidden = selectedDay === null;
  if (selectedDay) {
    const dateType = visits.get(selectedDay);
    const label = dateType ? visitTypeLabels[dateType] : '来館記録なし';
    const disabled = !ready || savingVisit || selectedDay > todayKey;
    byId('selected-date').textContent = `${dayFormat.format(dateFromKey(selectedDay))} · ${label}`;
    for (const button of dateOptions) {
      const selected = button.dataset.visitType === dateType;
      button.setAttribute('aria-pressed', String(selected));
      button.disabled = disabled || selected;
    }
    removeVisitButton.hidden = !dateType;
    removeVisitButton.disabled = disabled;
  }
}

function renderCalendar(addedDay = null) {
  const fragment = document.createDocumentFragment();
  const year = month.getFullYear();
  const monthNumber = month.getMonth();
  const daysInMonth = new Date(year, monthNumber + 1, 0).getDate();
  const todayKey = dateKey(today);
  let total = 0;
  let hasUnclassified = false;

  for (let offset = 0; offset < month.getDay(); offset += 1) {
    const placeholder = document.createElement('span');
    placeholder.setAttribute('aria-hidden', 'true');
    fragment.append(placeholder);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = new Date(year, monthNumber, day);
    const key = dateKey(date);
    const type = visits.get(key);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = type ? `day visited ${type}` : 'day';
    button.dataset.date = key;
    button.textContent = String(day);
    button.disabled = !ready || key > todayKey;
    button.setAttribute('aria-label', `${fullDateFormat.format(date)}、${type ? visitTypeLabels[type] : '来館記録なし'}`);
    button.setAttribute('aria-pressed', String(key === selectedDay));
    if (key === todayKey) button.setAttribute('aria-current', 'date');
    if (type) total += 1;
    if (type === 'unclassified') hasUnclassified = true;
    fragment.append(button);
  }

  byId('month-title').textContent = monthFormat.format(month);
  byId('month-count').textContent = String(total);
  byId('unclassified-key').hidden = !hasUnclassified;
  byId('next-month').disabled = month >= startOfMonth(today);
  dayGrid.replaceChildren(fragment);
  renderVisitButtons();
  renderCosts(total, addedDay, todayKey);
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

async function saveVisit(key, type, messageId) {
  if (!ready || savingVisit || key > dateKey(today)) return;
  const checkIn = messageId === 'visit-message';
  savingVisit = true;
  showMessage(messageId);
  renderVisitButtons();
  let addedDay = null;
  try {
    const previousValue = await useStore('visits', 'readwrite', (store) => {
      const request = store.get(key);
      request.onsuccess = () => {
        if (type === null) store.delete(key);
        else if (!checkIn || request.result === undefined) store.put(type, key);
      };
      return request;
    });
    const existed = previousValue !== undefined;
    if (type) {
      visits.set(key, checkIn && existed ? normalizeVisitType(previousValue) : type);
      if (!existed) addedDay = key;
    } else {
      visits.delete(key);
    }
    if (!checkIn) {
      const message = type === null ? '来館記録を取り消しました'
        : existed ? '来館の種類を変更しました' : '来館を記録しました';
      showMessage(messageId, message);
    }
  } catch {
    showMessage(messageId, '来館記録を保存できませんでした。', true);
  } finally {
    savingVisit = false;
    renderCalendar(addedDay);
  }
}

for (const button of todayOptions) {
  button.addEventListener('click', () => {
    updateDate();
    const key = dateKey(today);
    month = startOfMonth(today);
    selectedDay = null;
    showMessage('edit-message');
    renderCalendar();
    if (!visits.has(key)) saveVisit(key, button.dataset.visitType, 'visit-message');
  });
}

function editSelectedVisit(type) {
  const key = selectedDay;
  updateDate();
  if (!key || key > dateKey(today)) return;
  showMessage('visit-message');
  saveVisit(key, type, 'edit-message');
}

for (const button of dateOptions) {
  button.addEventListener('click', () => editSelectedVisit(button.dataset.visitType));
}
removeVisitButton.addEventListener('click', () => editSelectedVisit(null));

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
  readMonthlyFee();
  updateDate();
  renderCalendar();

  try {
    const [records, barcode] = await Promise.all([
      loadVisits(),
      useStore('card', 'readonly', (store) => store.get('barcode')),
    ]);
    visits = records;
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
    const records = await loadVisits();
    if (!savingVisit) visits = records;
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
