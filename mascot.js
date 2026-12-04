/**
 * ==========================================================
 *  AI-SMOKING HERO • Weather Condition Engine & Chibi 3D SVG Mascot
 * ==========================================================
 */

window.MASCOT_STATES = {
  SUNNY: {
    code: 'SUNNY',
    label: 'ระดับ: ดีมาก (แจ่มใส)',
    shortSign: 'วันนี้อากาศดีมาก!<br>รักษ์โลกกันครับ ☀️',
    msg: 'วันนี้อากาศดีมากครับ!',
    bg: 'linear-gradient(135deg, #dcfce7 0%, #fef9c3 100%)',
    border: '#86efac',
    badgeBg: '#dcfce7',
    badgeColor: '#166534',
    img: 'assets/mascot/sunny.png'
  },
  CLOUDY: {
    code: 'CLOUDY',
    label: 'ระดับ: ดี (มีเมฆมาก)',
    shortSign: 'วันนี้มีเมฆมาก<br>อากาศสบายครับ ☁️',
    msg: 'วันนี้มีเมฆมากครับ',
    bg: 'linear-gradient(135deg, #e0f2fe 0%, #f1f5f9 100%)',
    border: '#bae6fd',
    badgeBg: '#e0f2fe',
    badgeColor: '#075985',
    img: 'assets/mascot/cloudy.png'
  },
  RAINY: {
    code: 'RAINY',
    label: 'ฝนตก • ความชื้นสูง',
    shortSign: 'ฝนตกแล้ว ☔<br>ระวังพื้นลื่นนะครับ',
    msg: 'ฝนตกแล้ว ระวังพื้นลื่นนะครับ',
    bg: 'linear-gradient(135deg, #dbeafe 0%, #e0f2fe 100%)',
    border: '#93c5fd',
    badgeBg: '#dbeafe',
    badgeColor: '#1e40af',
    img: 'assets/mascot/rainy.png'
  },
  WINDY: {
    code: 'WINDY',
    label: 'ลมแรง',
    shortSign: 'ลมแรง 🍃<br>ระวังสิ่งของปลิวครับ',
    msg: 'ลมแรง ระวังสิ่งของปลิวครับ',
    bg: 'linear-gradient(135deg, #ccfbf1 0%, #dcfce7 100%)',
    border: '#5eead4',
    badgeBg: '#ccfbf1',
    badgeColor: '#115e59',
    img: 'assets/mascot/windy.png'
  },
  PM25_HIGH: {
    code: 'PM25_HIGH',
    label: 'แจ้งเตือน: PM2.5 สูง',
    shortSign: 'ระวังฝุ่น PM2.5 😷<br>สวมหน้ากากนะครับ',
    msg: 'ระวังฝุ่น PM2.5 สวมหน้ากากก่อนออกนอกอาคารครับ',
    bg: 'linear-gradient(135deg, #ffedd5 0%, #fef3c7 100%)',
    border: '#fdba74',
    badgeBg: '#ffedd5',
    badgeColor: '#9a3412',
    img: 'assets/mascot/pm25_high.png'
  },
  GOOD_AIR: {
    code: 'GOOD_AIR',
    label: 'ระดับ: ดี',
    shortSign: 'รักษ์โลก<br>เริ่มได้ที่เรา 💚',
    msg: 'เยี่ยมมากครับ อากาศดี ดูแลสิ่งแวดล้อมกันต่อ!',
    bg: 'linear-gradient(135deg, #dcfce7 0%, #d1fae5 100%)',
    border: '#86efac',
    badgeBg: '#bbf7d0',
    badgeColor: '#14532d',
    img: 'assets/mascot/good_air.png'
  },
  DATA_UNAVAILABLE: {
    code: 'DATA_UNAVAILABLE',
    label: 'รอข้อมูลยืนยัน',
    shortSign: 'รักษ์โลก<br>เริ่มได้ที่เรา 💚',
    msg: 'ยังไม่มีข้อมูลล่าสุดหรือข้อมูลเก่าเกินกำหนดครับ',
    bg: 'linear-gradient(135deg, #f1f5f9 0%, #e2e8f0 100%)',
    border: '#cbd5e1',
    badgeBg: '#e2e8f0',
    badgeColor: '#475569',
    img: 'assets/mascot/data_unavailable.png'
  }
};

/**
 * คำนวณดัชนีคุณภาพอากาศมาตรฐานประเทศไทย (TH AQI — กรมควบคุมมลพิษ)
 * จาก PM2.5 เฉลี่ย 24 ชม. (µg/m³) และ PM10 เฉลี่ย 24 ชม. (µg/m³)
 */
window.THAI_AQI_LEVELS = [
  {
    level: 1, min: 0, max: 25, range: '0–25', pm25Range: '0–15.0', pm10Range: '0–50',
    label: 'คุณภาพอากาศดีมาก', short: 'ดีมาก',
    color: '#0ea5e9', bg: 'linear-gradient(135deg, #e0f2fe 0%, #f0f9ff 100%)', border: '#7dd3fc',
    badgeBg: '#0ea5e9', badgeColor: '#ffffff', textColor: '#0369a1',
    advice: 'คุณภาพอากาศดีมาก เหมาะสำหรับกิจกรรมกลางแจ้งและการท่องเที่ยว'
  },
  {
    level: 2, min: 26, max: 50, range: '26–50', pm25Range: '15.1–25.0', pm10Range: '51–80',
    label: 'คุณภาพอากาศดี', short: 'ดี',
    color: '#22c55e', bg: 'linear-gradient(135deg, #dcfce7 0%, #d1fae5 100%)', border: '#86efac',
    badgeBg: '#16a34a', badgeColor: '#ffffff', textColor: '#166534',
    advice: 'คุณภาพอากาศดี สามารถทำกิจกรรมกลางแจ้งและท่องเที่ยวได้ตามปกติ'
  },
  {
    level: 3, min: 51, max: 100, range: '51–100', pm25Range: '25.1–37.5', pm10Range: '81–120',
    label: 'คุณภาพอากาศปานกลาง', short: 'ปานกลาง',
    color: '#eab308', bg: 'linear-gradient(135deg, #fef9c3 0%, #fef3c7 100%)', border: '#fde047',
    badgeBg: '#ca8a04', badgeColor: '#ffffff', textColor: '#854d0e',
    advice: 'ประชาชนทั่วไปทำกิจกรรมกลางแจ้งได้ตามปกติ • กลุ่มเสี่ยงควรลดระยะเวลากิจกรรมกลางแจ้งหากมีอาการเบื้องต้น'
  },
  {
    level: 4, min: 101, max: 200, range: '101–200', pm25Range: '37.6–75.0', pm10Range: '121–180',
    label: 'คุณภาพอากาศมีผลกระทบต่อสุขภาพ', short: 'มีผลกระทบ',
    color: '#f97316', bg: 'linear-gradient(135deg, #ffedd5 0%, #fed7aa 100%)', border: '#fdba74',
    badgeBg: '#ea580c', badgeColor: '#ffffff', textColor: '#9a3412',
    advice: 'ควรเฝ้าระวังสุขภาพ ลดระยะเวลากิจกรรมกลางแจ้ง หรือสวมหน้ากากป้องกัน (N95) โดยเฉพาะกลุ่มเสี่ยง'
  },
  {
    level: 5, min: 201, max: 9999, range: '>200', pm25Range: '>75.0', pm10Range: '>180',
    label: 'คุณภาพอากาศมีผลกระทบต่อสุขภาพมาก', short: 'มีผลกระทบมาก',
    color: '#ef4444', bg: 'linear-gradient(135deg, #fee2e2 0%, #fecaca 100%)', border: '#fca5a5',
    badgeBg: '#dc2626', badgeColor: '#ffffff', textColor: '#991b1b',
    advice: 'หลีกเลี่ยงกิจกรรมกลางแจ้งและพื้นที่มลพิษสูง สวมอุปกรณ์ป้องกันตนเอง หากมีอาการทางสุขภาพควรพบแพทย์'
  }
];

window.calcThaiAqi = function (pm25_24, pm10_24) {
  function interp(c, bps) {
    if (isNaN(c) || c === null || c === undefined || c < 0) return NaN;
    for (var i = 0; i < bps.length; i++) {
      var b = bps[i];
      if (c <= b[1]) {
        if (b[1] === b[0]) return b[2];
        return Math.round(((b[3] - b[2]) / (b[1] - b[0])) * (c - b[0]) + b[2]);
      }
    }
    var last = bps[bps.length - 1];
    return Math.max(201, Math.round(201 + (c - last[1]) * last[4]));
  }
  var subPm25 = interp(pm25_24, [
    [0, 15.0, 0, 25],
    [15.0, 25.0, 26, 50],
    [25.0, 37.5, 51, 100],
    [37.5, 75.0, 101, 200, 1.5]
  ]);
  var subPm10 = interp(pm10_24, [
    [0, 50, 0, 25],
    [50, 80, 26, 50],
    [80, 120, 51, 100],
    [120, 180, 101, 200, 1.0]
  ]);
  if (isNaN(subPm25) && isNaN(subPm10)) return null;
  var aqi, dominant;
  if (isNaN(subPm10) || (!isNaN(subPm25) && subPm25 >= subPm10)) {
    aqi = subPm25; dominant = 'PM2.5 (24 ชม.)';
  } else {
    aqi = subPm10; dominant = 'PM10 (24 ชม.)';
  }
  var tier = THAI_AQI_LEVELS[0];
  for (var j = 0; j < THAI_AQI_LEVELS.length; j++) {
    if (aqi >= THAI_AQI_LEVELS[j].min && aqi <= THAI_AQI_LEVELS[j].max) { tier = THAI_AQI_LEVELS[j]; break; }
  }
  return Object.assign({}, tier, {
    aqi: aqi, dominant: dominant,
    subPm25: isNaN(subPm25) ? null : subPm25,
    subPm10: isNaN(subPm10) ? null : subPm10,
    pm25_24: isNaN(pm25_24) ? null : pm25_24,
    pm10_24: isNaN(pm10_24) ? null : pm10_24
  });
};

window.evaluateWeatherCondition = function (d, cfg) {
  var srcRows = (d && d.allRows && d.allRows.length) ? d.allRows : ((d && d.rows) ? d.rows : []);
  if (!srcRows.length) {
    return { state: MASCOT_STATES.DATA_UNAVAILABLE, metrics: {} };
  }
  var last = srcRows[srcRows.length - 1];
  var hdr = (d.headers || []).map(function (h) { return String(h).toLowerCase(); });
  var dc = d.dateCol || 0;
  var dateStr = String(last[dc] || '');

  var findNum = function (keys) {
    for (var i = 0; i < hdr.length; i++) {
      for (var k = 0; k < keys.length; k++) {
        if (hdr[i].indexOf(keys[k]) >= 0) {
          for (var r = srcRows.length - 1; r >= 0; r--) {
            var raw = srcRows[r][i];
            if (raw === '' || raw === null || raw === undefined || raw === '-') continue;
            var v = parseFloat(raw);
            if (!isNaN(v)) return v;
          }
        }
      }
    }
    return NaN;
  };
  var findText = function (keys) {
    for (var i = 0; i < hdr.length; i++) {
      for (var k = 0; k < keys.length; k++) {
        if (hdr[i].indexOf(keys[k]) >= 0) {
          for (var r = srcRows.length - 1; r >= 0; r--) {
            var s = String(srcRows[r][i] || '').trim().toLowerCase();
            if (s && s !== '-') return s;
          }
        }
      }
    }
    return '';
  };

  var pm25 = findNum(['pm2.5', 'pm25', 'ฝุ่น']);
  var pm25_24 = NaN;
  for (var pi = 0; pi < hdr.length; pi++) {
    if ((hdr[pi].indexOf('pm2.5') >= 0 || hdr[pi].indexOf('pm25') >= 0) && (hdr[pi].indexOf('24') >= 0)) {
      for (var pr = srcRows.length - 1; pr >= 0; pr--) {
        var pv = parseFloat(srcRows[pr][pi]);
        if (!isNaN(pv)) { pm25_24 = pv; break; }
      }
      if (!isNaN(pm25_24)) break;
    }
  }
  if (isNaN(pm25_24)) pm25_24 = pm25;
  var pm10 = findNum(['pm10', 'pm 10']);
  var thaiAqi = window.calcThaiAqi ? window.calcThaiAqi(pm25_24, pm10) : null;
  if (isNaN(pm25) && d.numeric && d.numeric.length) {
    for (var r = srcRows.length - 1; r >= 0; r--) {
      var firstVal = parseFloat(srcRows[r][d.numeric[0]]);
      if (!isNaN(firstVal) && hdr[d.numeric[0]].indexOf('o3') < 0) { pm25 = firstVal; break; }
    }
  }
  var temp = findNum(['temp', 'อุณหภูมิ']);
  var hum = findNum(['humid', 'ความชื้น']);
  var wind = findNum(['wind', 'ลม']);
  var rainTxt = findText(['rain', 'ฝน']);
  var condTxt = findText(['condition', 'weather', 'สภาพอากาศ', 'สถานะ']);
  var allTxt = last.join(' ').toLowerCase();

  var maxAgeH = Number(cfg && cfg.WEATHER_MAX_AGE_HOURS);
  if (isNaN(maxAgeH) || maxAgeH <= 0) maxAgeH = 48;
  var parsedTime = Date.parse(dateStr.replace(' ', 'T'));
  if (!isNaN(parsedTime)) {
    var ageHours = (Date.now() - parsedTime) / 36e5;
    if (ageHours > maxAgeH) {
      return { state: MASCOT_STATES.DATA_UNAVAILABLE, metrics: { pm25: pm25, temp: temp, hum: hum, wind: wind, dateStr: dateStr, stale: true } };
    }
  }

  var hasAnyMetric = !isNaN(pm25) || !isNaN(pm10) || !isNaN(temp) || !isNaN(hum) || !isNaN(wind) || condTxt !== '';
  if (!hasAnyMetric) {
    return { state: MASCOT_STATES.DATA_UNAVAILABLE, metrics: { dateStr: dateStr } };
  }

  var pmLimit = Number(cfg && cfg.PM25_THRESHOLD);
  if (isNaN(pmLimit) || pmLimit <= 0) pmLimit = 37.5;
  var windLimit = Number(cfg && cfg.WIND_THRESHOLD);
  if (isNaN(windLimit) || windLimit <= 0) windLimit = 8;

  var isRain = rainTxt === 'true' || rainTxt === '1' || rainTxt === 'yes' || rainTxt.indexOf('ฝน') >= 0 ||
               condTxt.indexOf('rain') >= 0 || condTxt.indexOf('ฝน') >= 0 || allTxt.indexOf('ฝนตก') >= 0;
  var isCloudy = condTxt.indexOf('cloud') >= 0 || condTxt.indexOf('เมฆ') >= 0;
  var isSunny = condTxt.indexOf('sun') >= 0 || condTxt.indexOf('clear') >= 0 || condTxt.indexOf('แดด') >= 0 || condTxt.indexOf('แจ่มใส') >= 0;

  var state;
  if ((thaiAqi && thaiAqi.aqi >= 101) || (!isNaN(pm25) && pm25 >= pmLimit)) state = MASCOT_STATES.PM25_HIGH;
  else if (isRain) state = MASCOT_STATES.RAINY;
  else if (!isNaN(wind) && wind >= windLimit) state = MASCOT_STATES.WINDY;
  else if (isCloudy) state = MASCOT_STATES.CLOUDY;
  else if (isSunny) state = MASCOT_STATES.SUNNY;
  else state = MASCOT_STATES.GOOD_AIR;

  return { state: state, thaiAqi: thaiAqi, metrics: { pm25: pm25, pm25_24: pm25_24, pm10: pm10, temp: temp, hum: hum, wind: wind, dateStr: dateStr } };
};

/**
 * สร้างภาพ 3D Chibi SVG ของ AI-SMOKING HERO + น้องต้นอ่อน (Sprout Buddy)
 * รักษาเอกลักษณ์ต้นฉบับครบ 100%: หมวก AI-SMOKING HERO, ผมใบไม้เขียว-ฟ้า, แก้มชมพู, ชุดชมพู โลโก้ AI, ผ้าคลุมน้ำเงินเขียว, ถุงมือ-รองเท้าขาว
 */
window.stripOuterWhite = function (img) {
  try {
    if (!img || img.dataset.stripped || !img.naturalWidth) return;
    var w = img.naturalWidth, h = img.naturalHeight;
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    var im = ctx.getImageData(0, 0, w, h), d = im.data;

    var vis = new Uint8Array(w * h);
    var q = new Int32Array(w * h);
    var head = 0, tail = 0;
    function isBg(p) {
      var i = p * 4;
      if (d[i + 3] < 25) return true;
      var r = d[i], g = d[i + 1], b = d[i + 2];
      var mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
      var mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
      return mn >= 200 && (mx - mn) <= 32;
    }
    function push(p) {
      if (!vis[p] && isBg(p)) { vis[p] = 1; q[tail++] = p; }
    }
    for (var x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (var y = 1; y < h - 1; y++) { push(y * w); push(y * w + (w - 1)); }

    while (head < tail) {
      var p = q[head++];
      d[p * 4 + 3] = 0;
      var px = p % w, py = (p - px) / w;
      if (px > 0) push(p - 1);
      if (px + 1 < w) push(p + 1);
      if (py > 0) push(p - w);
      if (py + 1 < h) push(p + w);
    }
    // ลบขอบขาวบางๆ 1px รอบตัวการ์ตูนให้เนียนขึ้น
    for (var j = 0; j < w * h; j++) {
      if (!vis[j]) continue;
      d[j * 4 + 3] = 0;
    }
    ctx.putImageData(im, 0, 0);
    img.dataset.stripped = '1';
    img.src = c.toDataURL('image/png');
  } catch (e) {}
};

window.buildHeroSvg = function (code, withSprout) {
  var bodyAnim = code === 'GOOD_AIR' ? 'hero-jump' : (code === 'WINDY' ? 'hero-lean' : 'hero-bob');
  return '<div class="hero-svg ' + bodyAnim + '" style="width:100%;height:100%;display:flex;align-items:center;justify-content:center">' +
    '<img src="hero-admin.png?v=8" alt="AGRO-INDUSTRY.KU" onload="if(window.stripOuterWhite)stripOuterWhite(this)" style="width:100%;height:100%;object-fit:contain" onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src=\'hero-admin.jpg?v=8\';}else{this.parentNode.innerHTML=window._buildHeroFallbackSvg(\'' + code + '\',' + (!!withSprout) + ');}">' +
    '</div>';
};

window._buildHeroFallbackSvg = function (code, withSprout) {
  var bodyAnim = code === 'GOOD_AIR' ? 'hero-jump' : (code === 'WINDY' ? 'hero-lean' : 'hero-bob');
  var capeAnim = code === 'WINDY' ? 'cape-wind' : 'cape-flow';

  var defs = '<defs>' +
    '<radialGradient id="hSkin" cx="45%" cy="35%" r="62%"><stop offset="0%" stop-color="#fff4eb"/><stop offset="68%" stop-color="#ffd5bc"/><stop offset="100%" stop-color="#f6ae88"/></radialGradient>' +
    '<linearGradient id="hSuit" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#ff8ac4"/><stop offset="55%" stop-color="#f4549d"/><stop offset="100%" stop-color="#db2777"/></linearGradient>' +
    '<linearGradient id="hCape" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0f766e"/><stop offset="55%" stop-color="#115e59"/><stop offset="100%" stop-color="#083344"/></linearGradient>' +
    '<linearGradient id="hHairG" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#d9f99d"/><stop offset="55%" stop-color="#a3e635"/><stop offset="100%" stop-color="#65a30d"/></linearGradient>' +
    '<linearGradient id="hHairB" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#14b8a6"/><stop offset="55%" stop-color="#0d9488"/><stop offset="100%" stop-color="#0f766e"/></linearGradient>' +
    '<linearGradient id="hCapBand" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#0e7490"/><stop offset="50%" stop-color="#0891b2"/><stop offset="100%" stop-color="#155e75"/></linearGradient>' +
    '<linearGradient id="hCanTop" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ffffff"/><stop offset="60%" stop-color="#e2e8f0"/><stop offset="100%" stop-color="#cbd5e1"/></linearGradient>' +
    '</defs>';

  var env = '';
  if (code === 'SUNNY') {
    env += '<g class="sun-spin" style="transform-origin:152px 30px"><circle cx="152" cy="30" r="13" fill="#fde047" stroke="#f59e0b" stroke-width="2"/>' +
      '<path d="M152 10v4M152 46v4M132 30h4M168 30h4M138 16l3 3M163 41l3 3M166 16l-3 3M141 41l-3 3" stroke="#f59e0b" stroke-width="2.4" stroke-linecap="round"/></g>';
  } else if (code === 'RAINY') {
    env += '<g class="rain-drop1"><line x1="22" y1="26" x2="16" y2="42" stroke="#38bdf8" stroke-width="2.6" stroke-linecap="round"/><line x1="154" y1="30" x2="148" y2="46" stroke="#38bdf8" stroke-width="2.6" stroke-linecap="round"/></g>' +
      '<g class="rain-drop2"><line x1="44" y1="20" x2="38" y2="36" stroke="#0284c7" stroke-width="2.6" stroke-linecap="round"/></g>' +
      '<ellipse class="puddle-splash" cx="88" cy="166" rx="55" ry="6" fill="#7dd3fc" opacity=".7"/>';
  } else if (code === 'PM25_HIGH') {
    env += '<g class="dust-float"><circle cx="20" cy="52" r="5" fill="#fb923c" opacity=".55"/><circle cx="156" cy="48" r="6" fill="#ea580c" opacity=".5"/><circle cx="24" cy="108" r="4" fill="#f59e0b" opacity=".5"/></g>';
  }

  // ตา + ปาก (ขยิบตาขวา + ยิ้มกว้างเห็นฟันเหมือนรูปต้นฉบับ)
  var eyesMouth = '';
  if (code === 'PM25_HIGH') {
    eyesMouth = '<g class="eye-blink"><ellipse cx="67" cy="76" rx="5.5" ry="6.8" fill="#1e293b"/><circle cx="69" cy="73" r="2.2" fill="#fff"/>' +
      '<ellipse cx="97" cy="76" rx="5.5" ry="6.8" fill="#1e293b"/><circle cx="99" cy="73" r="2.2" fill="#fff"/></g>' +
      '<rect x="63" y="83" width="38" height="17" rx="8" fill="#fff" stroke="#0284c7" stroke-width="2.2"/>' +
      '<line x1="48" y1="86" x2="63" y2="89" stroke="#fff" stroke-width="2.4"/><line x1="115" y1="86" x2="101" y2="89" stroke="#fff" stroke-width="2.4"/>';
  } else if (code === 'DATA_UNAVAILABLE') {
    eyesMouth = '<path d="M61 76h12M91 76h12" stroke="#1e293b" stroke-width="3" stroke-linecap="round"/><circle cx="82" cy="90" r="4" fill="none" stroke="#1e293b" stroke-width="2.2"/>';
  } else {
    eyesMouth = '<g class="eye-blink"><ellipse cx="67" cy="75" rx="6.2" ry="7.8" fill="#0f172a"/>' +
      '<circle cx="69.5" cy="71.5" r="2.6" fill="#fff"/><circle cx="65" cy="78" r="1.2" fill="#fff"/></g>' +
      // ขยิบตาขวา (<) แบบผู้ชายขี้เล่นในรูปต้นฉบับ
      '<path d="M103 70 L92 75.5 L103 80" fill="none" stroke="#0f172a" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>' +
      // ปากอ้ายิ้มกว้าง + ฟันขาว + ลิ้นชมพู
      '<path d="M72 86 Q83 88 94 86 Q92 99 82 99 Q73 99 72 86 Z" fill="#991b1b" stroke="#0f172a" stroke-width="2" stroke-linejoin="round"/>' +
      '<path d="M74 86.5 Q83 88.5 92 86.5 L91 89.5 Q83 91 75 89.5 Z" fill="#ffffff"/>' +
      '<ellipse cx="82" cy="95.5" rx="5.5" ry="2.8" fill="#fb7185"/>';
  }

  // แขนขวา: ชูนิ้วโป้ง + ขีดประกายสีเหลือง 3 เส้น (หรือถือร่ม/ถือโล่ตามสภาพอากาศ)
  var rightArm = '';
  if (code === 'RAINY') {
    rightArm = '<path d="M104 114q14 2 18-10" fill="none" stroke="url(#hSuit)" stroke-width="11" stroke-linecap="round"/>' +
      '<circle cx="123" cy="102" r="8" fill="#fff" stroke="#0f172a" stroke-width="2.2"/>' +
      '<g class="umb-sway"><line x1="123" y1="102" x2="123" y2="28" stroke="#334155" stroke-width="3"/>' +
      '<path d="M79 32q44-28 84 0Z" fill="#0ea5e9" stroke="#0369a1" stroke-width="2.2"/></g>';
  } else if (code === 'PM25_HIGH') {
    rightArm = '<path d="M104 114q12 2 16-6" fill="none" stroke="url(#hSuit)" stroke-width="11" stroke-linecap="round"/>' +
      '<g transform="translate(111,92)"><path d="M18 0L36 8v14c0 12-8 20-18 24C8 42 0 34 0 22V8Z" fill="#10b981" stroke="#064e3b" stroke-width="2.2"/><path d="M11 22l5 5 10-10" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/></g>';
  } else {
    rightArm = '<g class="arm-wave">' +
      '<path d="M102 114 L123 99" fill="none" stroke="url(#hSuit)" stroke-width="12" stroke-linecap="round"/>' +
      '<path d="M102 114 L123 99" fill="none" stroke="#0f172a" stroke-width="14" stroke-linecap="round" opacity=".12"/>' +
      // ถุงมือขาวชูนิ้วโป้ง
      '<rect x="116" y="83" width="18" height="19" rx="7" fill="#fff" stroke="#0f172a" stroke-width="2.3"/>' +
      '<path d="M121 84 V72 Q121 67 125.5 67 Q130 67 130 72 V84" fill="#fff" stroke="#0f172a" stroke-width="2.3"/>' +
      '<line x1="126" y1="88" x2="133" y2="88" stroke="#cbd5e1" stroke-width="2" stroke-linecap="round"/>' +
      '<line x1="126" y1="93" x2="133" y2="93" stroke="#cbd5e1" stroke-width="2" stroke-linecap="round"/>' +
      // ขีดประกายสีเหลือง 3 เส้นเหมือนรูปต้นฉบับ
      '<polygon points="134,64 146,52 150,58" fill="#facc15"/>' +
      '<polygon points="138,72 154,67 155,74" fill="#facc15"/>' +
      '<polygon points="137,80 152,82 150,88" fill="#facc15"/>' +
      '</g>';
  }

  var sprout = withSprout ? (
    '<g class="hero-bob" transform="translate(128,120)">' +
      '<ellipse cx="20" cy="42" rx="16" ry="4.5" fill="#15803d" opacity=".25"/>' +
      '<ellipse cx="20" cy="29" rx="14" ry="13" fill="#fff" stroke="#15803d" stroke-width="2"/>' +
      '<path d="M8 32q12 9 24 0v5q-12 7-24 0Z" fill="#22c55e"/>' +
      '<circle cx="15" cy="26" r="2" fill="#1e293b"/><circle cx="25" cy="26" r="2" fill="#1e293b"/>' +
      '<path d="M17 30q3 3 6 0" fill="none" stroke="#be123c" stroke-width="1.8" stroke-linecap="round"/>' +
      '<line x1="20" y1="16" x2="20" y2="8" stroke="#15803d" stroke-width="2.5" stroke-linecap="round"/>' +
      '<path d="M20 10c-3-8-13-7-12 0c1 5 9 5 12 0Z" fill="#84cc16" stroke="#15803d" stroke-width="1.6"/>' +
      '<path d="M20 10c3-8 13-7 12 0c-1 5-9 5-12 0Z" fill="#4ade80" stroke="#15803d" stroke-width="1.6"/>' +
    '</g>'
  ) : '';

  return '<svg class="hero-svg" viewBox="0 0 ' + (withSprout ? '178' : '165') + ' 172" xmlns="http://www.w3.org/2000/svg">' +
    defs + env +
    '<ellipse cx="83" cy="162" rx="46" ry="6" fill="#0f172a" opacity=".16"/>' +
    '<g class="' + bodyAnim + '">' +
      // ผ้าคลุมยาวสยายไปทางซ้ายแบบฮีโร่ผู้ชาย
      '<path class="' + capeAnim + '" d="M62 103 L14 142 Q42 156 76 146 Q106 154 128 142 L103 103 Z" fill="url(#hCape)" stroke="#0f172a" stroke-width="2.5" stroke-linejoin="round"/>' +
      '<path d="M58 110 Q42 132 28 143" fill="none" stroke="#134e4a" stroke-width="3" stroke-linecap="round" opacity=".6"/>' +
      // ขากางเกงสีชมพู + รองเท้าบูทฮีโร่สีขาวขอบหนา
      '<path d="M63 131 L58 149 H75 L78 133 Z" fill="url(#hSuit)" stroke="#0f172a" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<path d="M88 133 L91 149 H108 L103 131 Z" fill="url(#hSuit)" stroke="#0f172a" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<path d="M52 145 H78 V160 H48 Q44 160 44 155 Q44 145 52 145 Z" fill="#fff" stroke="#0f172a" stroke-width="2.5" stroke-linejoin="round"/>' +
      '<path d="M88 145 H114 Q122 145 122 155 Q122 160 118 160 H88 Z" fill="#fff" stroke="#0f172a" stroke-width="2.5" stroke-linejoin="round"/>' +
      '<path d="M48 156 H76 M90 156 H118" stroke="#cbd5e1" stroke-width="2" stroke-linecap="round"/>' +
      // ลำตัวชุดฮีโร่สีชมพู + โล่ขาว + ใบไม้ AI กลางอก
      '<path d="M59 104 Q83 100 106 104 L104 136 Q83 141 61 136 Z" fill="url(#hSuit)" stroke="#0f172a" stroke-width="2.4" stroke-linejoin="round"/>' +
      '<path d="M66 107 Q83 105 100 107 Q103 125 83 135 Q63 125 66 107 Z" fill="#fff"/>' +
      '<path d="M83 109 C91 109 95 114 95 120 C95 126 90 130 83 130" fill="none" stroke="#0f766e" stroke-width="3.2" stroke-linecap="round"/>' +
      '<path d="M83 130 C76 130 71 126 71 120 C71 114 75 109 83 109" fill="none" stroke="#84cc16" stroke-width="3.2" stroke-linecap="round"/>' +
      '<text x="83" y="124" text-anchor="middle" font-size="11.5" font-weight="900" fill="#0f766e" font-family="sans-serif">AI</text>' +
      // กระดุมมรกตกลัดผ้าคลุมตรงคอ
      '<circle cx="83" cy="104" r="5" fill="#22c55e" stroke="#0f172a" stroke-width="2.2"/>' +
      // แขนซ้ายกำหมัดเท้าสะเอว
      '<path d="M62 110 Q48 118 58 128" fill="none" stroke="url(#hSuit)" stroke-width="11" stroke-linecap="round"/>' +
      '<ellipse cx="64" cy="127" rx="9" ry="8" fill="#fff" stroke="#0f172a" stroke-width="2.3"/>' +
      rightArm +
      // ใบหน้ากลมโต + แก้มชมพู
      '<ellipse cx="83" cy="76" rx="35" ry="29" fill="url(#hSkin)" stroke="#0f172a" stroke-width="2.5"/>' +
      '<ellipse cx="58" cy="84" rx="7" ry="5" fill="#fb7185" opacity=".72"/>' +
      '<ellipse cx="107" cy="84" rx="7" ry="5" fill="#fb7185" opacity=".72"/>' +
      // คิ้วผู้ชายเข้มน่ารัก
      '<path d="M61 63 Q67 59 72 62" fill="none" stroke="#0f172a" stroke-width="2.6" stroke-linecap="round"/>' +
      '<path d="M93 62 Q99 58 104 62" fill="none" stroke="#0f172a" stroke-width="2.6" stroke-linecap="round"/>' +
      eyesMouth +
      // ผมใบไม้ด้านซ้าย (สีเขียวตอง) + ด้านขวา (สีฟ้าอมเขียว)
      '<path d="M41 49 Q34 43 44 40 Q52 39 54 46 Z" fill="#0d9488" stroke="#0f172a" stroke-width="2"/>' +
      '<path d="M37 72 C34 52 55 42 84 42 C72 56 54 66 37 72 Z" fill="url(#hHairG)" stroke="#0f172a" stroke-width="2.3" stroke-linejoin="round"/>' +
      '<path d="M48 63 L64 52 M46 58 L54 55 M56 58 L62 60" fill="none" stroke="#65a30d" stroke-width="1.8" stroke-linecap="round"/>' +
      '<path d="M84 41 C106 37 125 46 123 66 C113 67 104 62 96 55 C91 50 86 46 84 41 Z" fill="url(#hHairB)" stroke="#0f172a" stroke-width="2.3" stroke-linejoin="round"/>' +
      '<path d="M97 44 L106 54 M109 45 L117 55" fill="none" stroke="#a3e635" stroke-width="2" stroke-linecap="round"/>' +
      // หมวกฝากระป๋องสีเงินมีห่วงเปิดกระป๋องด้านบน + แถบ AI-SMOKING HERO เอียงเท่ๆ
      '<g transform="rotate(-7 82 32)">' +
        '<path d="M46 21 V39 Q82 47 118 39 V21 Z" fill="url(#hCapBand)" stroke="#0f172a" stroke-width="2.4" stroke-linejoin="round"/>' +
        '<path d="M46 37 Q82 45 118 37" fill="none" stroke="#f8fafc" stroke-width="3"/>' +
        '<ellipse cx="82" cy="21" rx="36" ry="10.5" fill="url(#hCanTop)" stroke="#0f172a" stroke-width="2.4"/>' +
        '<ellipse cx="82" cy="21" rx="30" ry="7.2" fill="none" stroke="#94a3b8" stroke-width="1.8"/>' +
        // ห่วงเปิดฝากระป๋อง
        '<ellipse cx="98" cy="19.5" rx="7.5" ry="3.2" fill="#e2e8f0" stroke="#334155" stroke-width="1.6"/>' +
        '<circle cx="101" cy="19.5" r="1.8" fill="#94a3b8"/>' +
        '<text x="82" y="34.5" text-anchor="middle" font-size="6.4" font-weight="900" fill="#ffffff" font-family="sans-serif" letter-spacing=".1">AGRO-INDUSTRY.KU</text>' +
      '</g>' +
    '</g>' +
    sprout +
    '</svg>';
};

/**
 * แถบสถานะสีเขียวมิ้นต์ในการ์ดคุณภาพอากาศ (พร้อมน้องสไปรท์ใบไม้เด้งดึ๋งแบบภาพตัวอย่าง)
 */
window.speakThaiAqi = function (aqi, btnEl) {
  if (!aqi) return;
  if (!('speechSynthesis' in window)) {
    if (window.toast) toast('เบราว์เซอร์นี้ไม่รองรับเสียงพูดภาษาไทย');
    return;
  }
  var synth = window.speechSynthesis;
  var box = document.getElementById('wMascot');
  var imgWrap = box ? box.querySelector('.w-mascot-anim') : null;
  if (synth.speaking) {
    synth.cancel();
    if (imgWrap) imgWrap.classList.remove('mascot-talking');
    if (btnEl) btnEl.textContent = '🔊 ให้น้องรายงาน';
    return;
  }
  var pmTxt = aqi.pm25_24 != null ? (' ค่าพีเอ็ม 2.5 เฉลี่ย 24 ชั่วโมง ' + aqi.pm25_24 + ' ไมโครกรัมต่อลูกบาศก์เมตร') : '';
  var intro = aqi.level >= 5 ? 'เตือนภัยวิกฤตครับ! ' : (aqi.level >= 4 ? 'แจ้งเตือนฝุ่นสูงครับ! ' : 'สวัสดีครับ น้องกรีนออฟฟิศ คณะอุตสาหกรรมเกษตร รายงานคุณภาพอากาศครับ ');
  var text = intro + 'ดัชนีคุณภาพอากาศ ทีเอชเอคิวไอ ' + aqi.aqi + ' อยู่ในระดับ ' + aqi.label + pmTxt + ' แนวทางการป้องกัน ' + aqi.advice + ' ครับ';

  if (!document.getElementById('mascotTalkCss')) {
    var st = document.createElement('style');
    st.id = 'mascotTalkCss';
    st.textContent = '@keyframes mascotTalk{0%,100%{transform:translateY(0) scale(1) rotate(0deg)}25%{transform:translateY(-6px) scale(1.06) rotate(-3deg)}50%{transform:translateY(-2px) scale(1.03) rotate(2deg)}75%{transform:translateY(-7px) scale(1.07) rotate(3deg)}} .mascot-talking{animation:mascotTalk .52s ease-in-out infinite!important;filter:drop-shadow(0 0 12px rgba(16,185,129,.55))}';
    document.head.appendChild(st);
  }
  var u = new SpeechSynthesisUtterance(text);
  u.lang = 'th-TH';
  u.rate = 1.03;
  u.pitch = 1.08;
  var voices = synth.getVoices ? synth.getVoices() : [];
  var thVoice = voices.filter(function (v) { return /th/i.test(v.lang); })[0];
  if (thVoice) u.voice = thVoice;
  u.onstart = function () {
    if (imgWrap) imgWrap.classList.add('mascot-talking');
    if (btnEl) btnEl.textContent = '⏹️ หยุดพูด';
  };
  u.onend = u.onerror = function () {
    if (imgWrap) imgWrap.classList.remove('mascot-talking');
    if (btnEl) btnEl.textContent = '🔊 ให้น้องรายงาน';
  };
  synth.cancel();
  synth.speak(u);
};

window.renderHeroMascotBox = function (el, evalRes, d) {
  if (!el) return;
  var st = evalRes.state, m = evalRes.metrics || {}, aqi = evalRes.thaiAqi || null;
  var useAqiTheme = aqi && st.code !== 'DATA_UNAVAILABLE';
  el.style.background = useAqiTheme ? aqi.bg : st.bg;
  el.style.borderColor = useAqiTheme ? aqi.border : st.border;

  var metricSpans = '';
  if (d && d.numeric && d.rows && d.rows.length) {
    var srcRows = (d.allRows && d.allRows.length) ? d.allRows : d.rows;
    metricSpans = d.numeric.slice(0, 6).map(function (col) {
      var val = '';
      for (var i = srcRows.length - 1; i >= 0; i--) {
        var v = srcRows[i][col];
        if (v !== '' && v !== null && v !== undefined && v !== '-') { val = v; break; }
      }
      if (val === '') return '';
      return '<span>' + esc(d.headers[col]) + ': <b>' + esc(val) + '</b></span>';
    }).filter(Boolean).join('');
  }

  var aqiBase = useAqiTheme ? ('aqi-' + aqi.level) : '';
  var moodBase = aqiBase || ((st.code === 'PM25_HIGH') ? 'air-pm25' : ((st.code === 'RAINY' || st.code === 'WINDY') ? 'air-rain' : 'air-good'));
  var oldFallback = (st.code === 'PM25_HIGH') ? 'air-pm25.png?v=8' : ((st.code === 'RAINY' || st.code === 'WINDY') ? 'air-rain.png?v=8' : 'air-good.png?v=8');
  var spriteColor = useAqiTheme ? aqi.color : (st.code === 'PM25_HIGH' ? '#fb923c' : (st.code === 'RAINY' ? '#38bdf8' : '#22c55e'));
  var fallbackSvg = '<svg width="58" height="58" viewBox="0 0 60 60" class="hero-bob" style="flex:none">' +
    '<circle cx="30" cy="34" r="19" fill="' + spriteColor + '"/>' +
    '<circle cx="24" cy="31" r="2.3" fill="#064e3b"/><circle cx="36" cy="31" r="2.3" fill="#064e3b"/>' +
    '<ellipse cx="20" cy="35" rx="3" ry="1.8" fill="#fda4af" opacity=".75"/><ellipse cx="40" cy="35" rx="3" ry="1.8" fill="#fda4af" opacity=".75"/>' +
    (st.code === 'PM25_HIGH'
      ? '<rect x="21" y="35" width="18" height="9" rx="4" fill="#fff" stroke="#0284c7" stroke-width="1.4"/>'
      : '<path d="M25 37q5 5 10 0" fill="none" stroke="#064e3b" stroke-width="2.2" stroke-linecap="round"/>') +
    '<path d="M30 15c-2-8-12-8-11-1c1 5 8 5 11 1Z" fill="#84cc16"/><path d="M30 15c2-8 12-8 11-1c-1 5-8 5-11 1Z" fill="#16a34a"/>' +
    '</svg>';
  var moodAnim = (useAqiTheme && aqi.level >= 4) || st.code === 'PM25_HIGH' ? 'mood-warn' : ((useAqiTheme && aqi.level === 3) || st.code === 'RAINY' || st.code === 'WINDY' ? 'mood-sway' : 'mood-jump');
  var clickZoom = useAqiTheme
    ? 'if(window.zoomAqiMascot){zoomAqiMascot(' + aqi.level + ');}else if(window.burstEcoSparks){var r=this.getBoundingClientRect();burstEcoSparks(r.left+r.width/2,r.top+16,8);}'
    : 'if(window.burstEcoSparks){var r=this.getBoundingClientRect();burstEcoSparks(r.left+r.width/2,r.top+16,8);}';
  var spriteImg = '<div class="w-mascot-anim ' + moodAnim + '" onclick="' + clickZoom + '" title="คลิกเพื่อขยายดูน้องการ์ตูนและรายละเอียด TH AQI" style="width:76px;height:76px;flex:none;display:flex;align-items:center;justify-content:center;cursor:pointer;transition:transform .2s" onmouseover="this.style.transform=\'scale(1.12)\'" onmouseout="this.style.transform=\'\'">' +
    '<img src="' + moodBase + '.png?v=12" alt="' + esc(useAqiTheme ? aqi.label : st.label) + '" onload="if(window.stripOuterWhite)stripOuterWhite(this)" style="width:100%;height:100%;object-fit:contain" onerror="if(!this.dataset.fb){this.dataset.fb=1;this.src=\'' + moodBase + '.jpg?v=12\';}else if(this.dataset.fb==1){this.dataset.fb=2;this.src=\'' + oldFallback + '\';}else{this.parentNode.outerHTML=decodeURIComponent(\'' + encodeURIComponent(fallbackSvg) + '\');}">' +
    '</div>';

  window._CUR_HERO_AQI = aqi;
  var speakBtn = useAqiTheme
    ? '<button type="button" onclick="event.stopPropagation();speakThaiAqi(window._CUR_HERO_AQI, this)" style="margin-left:auto;border:1px solid ' + aqi.border + ';background:rgba(255,255,255,.88);color:' + aqi.textColor + ';font-family:inherit;font-size:12px;font-weight:800;padding:3px 10px;border-radius:999px;cursor:pointer">🔊 ให้น้องรายงาน</button>'
    : '';
  var topRow = useAqiTheme
    ? '<div class="hero-top">' +
        '<span style="display:inline-flex;align-items:center;gap:6px;padding:3px 11px;border-radius:999px;background:' + aqi.badgeBg + ';color:' + aqi.badgeColor + ';font-size:13.5px;font-weight:800;box-shadow:0 2px 6px rgba(0,0,0,.12)">TH AQI ' + aqi.aqi + ' • ' + esc(aqi.short) + '</span>' +
        '<b style="font-size:14.5px;color:' + aqi.textColor + '">' + esc(aqi.label) + '</b>' +
        '<span class="muted" style="font-size:12px">(ตัวชี้วัดหลัก: ' + esc(aqi.dominant) + ')</span>' +
        speakBtn +
      '</div>' +
      '<div style="font-size:12.5px;color:' + aqi.textColor + ';margin-top:3px;line-height:1.45">💡 <b>แนวทางป้องกัน:</b> ' + esc(aqi.advice) + '</div>'
    : '<div class="hero-top">' +
        '<b style="font-size:15px;color:#064e3b">' + esc(st.label) + '</b>' +
        '<span class="hero-badge" style="background:' + st.badgeBg + ';color:' + st.badgeColor + '">KU TOWER • ' + esc(st.msg) + '</span>' +
      '</div>';

  el.innerHTML = spriteImg +
    '<div class="hero-info">' +
      topRow +
      (metricSpans ? '<div class="w-inline-metrics">' + metricSpans + '</div>' : '') +
    '</div>';
  el.classList.remove('hidden');
};

document.addEventListener('DOMContentLoaded', function () {
  var lg = document.querySelector('.lg-hero-img');
  if (lg && lg.complete && window.stripOuterWhite) window.stripOuterWhite(lg);
});
