const express = require('express');
const router = express.Router();

const RAKUTEN_APP_ID = process.env.RAKUTEN_APP_ID || '';
const VACANT_SEARCH_URL = 'https://app.rakuten.co.jp/services/api/Travel/VacantHotelSearch/20131024';

// GET /api/rakuten/vacant?lat=&lng=&checkin=YYYY-MM-DD&checkout=YYYY-MM-DD&guests=N
// Returns hotels with vacancies from Rakuten Travel within 3 km of the given point.
// Rakuten's searchRadius only accepts 1, 2, or 3 (km) — always use 3 to maximise coverage.
router.get('/vacant', async (req, res) => {
  if (!RAKUTEN_APP_ID) {
    return res.status(503).json({
      error: 'RAKUTEN_APP_ID が設定されていません。.env に追加してください（webservice.rakuten.co.jp で無料取得）',
    });
  }

  const lat      = parseFloat(req.query.lat);
  const lng      = parseFloat(req.query.lng);
  const checkin  = req.query.checkin;   // YYYY-MM-DD
  const checkout = req.query.checkout;  // YYYY-MM-DD
  const guests   = Math.max(1, Math.min(9, parseInt(req.query.guests, 10) || 1));

  if (isNaN(lat) || isNaN(lng)) {
    return res.status(400).json({ error: 'lat と lng は必須です' });
  }
  if (!checkin || !checkout) {
    return res.status(400).json({ error: 'checkin と checkout は必須です (YYYY-MM-DD)' });
  }
  if (checkin >= checkout) {
    return res.status(400).json({ error: 'checkout は checkin より後の日付にしてください' });
  }

  // Rakuten expects YYYYMMDD format
  const checkinFmt  = checkin.replace(/-/g, '');
  const checkoutFmt = checkout.replace(/-/g, '');

  const params = new URLSearchParams({
    applicationId: RAKUTEN_APP_ID,
    format: 'json',
    datumType: '1',      // WGS84
    latitude: lat.toFixed(6),
    longitude: lng.toFixed(6),
    searchRadius: '3',   // maximum allowed by the API
    checkinDate: checkinFmt,
    checkoutDate: checkoutFmt,
    adultNum: String(guests),
    hits: '30',
    responseType: 'small',
  });

  try {
    const r = await fetch(`${VACANT_SEARCH_URL}?${params}`);
    const data = await r.json();

    if (data.error) {
      console.error('[Rakuten] API error:', data.error, data.error_description);
      return res.status(400).json({ error: data.error_description || data.error });
    }

    // Response: { hotels: [ [ {hotelBasicInfo:{...}}, {hotelRatingInfo:{...}} ], ... ] }
    const hotels = (data.hotels || []).map(hotelArr => {
      const info = hotelArr[0]?.hotelBasicInfo;
      if (!info) return null;
      return {
        hotelNo:       info.hotelNo,
        hotelName:     info.hotelName,
        lat:           parseFloat(info.latitude),
        lng:           parseFloat(info.longitude),
        minCharge:     info.hotelMinCharge ?? null,
        reviewAverage: info.reviewAverage ?? null,
      };
    }).filter(h => h && !isNaN(h.lat) && !isNaN(h.lng));

    res.json({ hotels, total: data.pagingInfo?.recordCount ?? hotels.length });
  } catch (err) {
    console.error('[Rakuten] fetch error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
