// Rakuten Travel vacancy integration.
// Loaded as a plain <script> tag — all exported names are globals.
// Reads/writes lastResults, originLat, originLng from the inline script's globals.

let _rakutenHotels = [];   // raw Rakuten response for current search
let _vacancyMap = {};      // hotel card index -> matched Rakuten hotel object

// ── Haversine (km) ──────────────────────────────────────────────────────────
function _haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ── Cross-reference ──────────────────────────────────────────────────────────
// Match each Google Places hotel in lastResults to the nearest Rakuten hotel
// within 350m. Called after Rakuten API returns.
function _matchVacancy() {
  _vacancyMap = {};
  const rows = window.lastResults || [];
  for (let idx = 0; idx < rows.length; idx++) {
    const loc = rows[idx].location;
    if (!loc) continue;
    const gLat = loc.lat();
    const gLng = loc.lng();
    let best = null;
    let bestDist = 0.35; // km threshold
    for (const rh of _rakutenHotels) {
      const d = _haversineKm(gLat, gLng, rh.lat, rh.lng);
      if (d < bestDist) { bestDist = d; best = rh; }
    }
    if (best) _vacancyMap[idx] = best;
  }
}

// ── DOM updates ──────────────────────────────────────────────────────────────
function _updateBadges() {
  const rows = window.lastResults || [];
  for (let idx = 0; idx < rows.length; idx++) {
    const rh = _vacancyMap[idx];

    // Vacancy badge inside the meta row
    const badge = document.getElementById(`rakuten-badge-${idx}`);
    if (badge) {
      if (rh) {
        const priceStr = rh.minCharge
          ? ` <span class="rakuten-price">¥${rh.minCharge.toLocaleString()}~/泊</span>`
          : '';
        badge.innerHTML = `<span class="vacancy-badge has-vacancy">有空室</span>${priceStr}`;
      } else {
        badge.innerHTML = '';
      }
    }

    // Rakuten booking button — upgrade from search link to direct hotel page
    const btn = document.getElementById(`rakuten-book-${idx}`);
    if (btn && rh) {
      const hotelUrl = `https://travel.rakuten.co.jp/hotel/${rh.hotelNo}/`;
      btn.setAttribute('onclick', `window.open('${hotelUrl}', '_blank'); event.stopPropagation();`);
      btn.textContent = '楽天で予約 ✓';
      btn.style.color = '#155724';
      btn.style.borderColor = '#28a745';
    }
  }
}

// ── Vacancy-only filter ──────────────────────────────────────────────────────
function applyVacancyOnlyFilter() {
  const vacancyOnly = document.getElementById('vacancyOnly')?.checked;
  document.querySelectorAll('.hotel-card').forEach(card => {
    const idx = parseInt(card.dataset.index, 10);
    card.style.display = (vacancyOnly && !_vacancyMap[idx]) ? 'none' : '';
  });
}

// ── Main entry point ─────────────────────────────────────────────────────────
async function checkRakutenVacancy() {
  const lat = window.originLat;
  const lng = window.originLng;
  if (!lat || !lng) {
    _setRakutenStatus('先にホテル検索を実行してください。', false);
    return;
  }

  const checkin  = document.getElementById('checkinDate').value;
  const checkout = document.getElementById('checkoutDate').value;
  const guests   = document.getElementById('guestCount').value || '1';

  if (!checkin || !checkout) {
    _setRakutenStatus('チェックイン・チェックアウト日を選択してください。', false);
    return;
  }
  if (checkin >= checkout) {
    _setRakutenStatus('チェックアウトはチェックイン翌日以降にしてください。', false);
    return;
  }

  const btn = document.getElementById('vacancyCheckBtn');
  if (btn) btn.disabled = true;
  _setRakutenStatus('楽天トラベルで空室を確認中…', true);

  try {
    const url = `/api/rakuten/vacant?lat=${lat}&lng=${lng}&checkin=${checkin}&checkout=${checkout}&guests=${guests}`;
    const res = await fetch(url);
    const data = await res.json();
    if (data.error) throw new Error(data.error);

    _rakutenHotels = data.hotels || [];
    _matchVacancy();
    _updateBadges();
    applyVacancyOnlyFilter();

    const count = Object.keys(_vacancyMap).length;
    const msg = count > 0
      ? `空室確認完了: ${count} 件で空室あり（楽天トラベル・3km圏内）`
      : `楽天トラベルで該当ホテルの空室が確認できませんでした（3km圏内、${_rakutenHotels.length} 件検索済み）`;
    _setRakutenStatus(msg, count > 0);
  } catch (err) {
    _setRakutenStatus(`エラー: ${err.message}`, false);
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ── Called by renderTable() when a new search clears old results ──────────────
function resetVacancyState() {
  _rakutenHotels = [];
  _vacancyMap = {};
  const s = document.getElementById('rakutenStatus');
  if (s) s.textContent = '';
  const cb = document.getElementById('vacancyOnly');
  if (cb) cb.checked = false;
}

function _setRakutenStatus(msg, ok) {
  const el = document.getElementById('rakutenStatus');
  if (el) { el.textContent = msg; el.className = 'status' + (ok ? ' ok' : ''); }
}
