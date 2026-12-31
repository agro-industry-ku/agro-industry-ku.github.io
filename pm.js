/* ==========================================================================
 * ระบบจัดการบำรุงรักษา (Preventive Maintenance - Extensible Registry)
 * ระยะที่ 1: ระบบ PM ลิฟต์ (Category = 'ELEVATOR')
 * ออกแบบโครงสร้าง Registry กลาง เพื่อให้เพิ่มหมวด PM ประเภทอื่นในอนาคตได้
 * โดยไม่ต้องเขียน UI หรือโครงสร้างฐานข้อมูลใหม่ทั้งหมด
 * ========================================================================== */
(function () {
  'use strict';

  /* ---------- 1. Extensible Category Registry ---------- */
  var PM_REGISTRY = {
    ELEVATOR: {
      key: 'ELEVATOR',
      enabled: true, // ระยะที่ 1: เปิดใช้งานเฉพาะ PM ลิฟต์เท่านั้น
      icon: '🛗',
      label: 'PM ลิฟต์',
      fullTitle: 'ระบบบริหารจัดการบำรุงรักษาลิฟต์ (Elevator PM)',
      assetNoun: 'ลิฟต์',
      codeLbl: 'รหัสลิฟต์',
      codePrefix: 'ELV',
      codePh: 'เช่น ELV-B1-01',
      namePh: 'เช่น ลิฟต์โดยสาร อาคาร 1 (ตัวที่ 1)',
      docPrefix: 'Elevator_PM',
      greenOfficeRef: 'หมวดการบำรุงรักษาระบบอาคารและสิ่งอำนวยความสะดวก (Green Office)',
      specsFields: [
        { key: 'brandModel', label: 'ยี่ห้อ / รุ่น', placeholder: 'เช่น Mitsubishi / Schindler / Kone' },
        { key: 'capacity', label: 'น้ำหนักบรรทุก / ความจุ', placeholder: 'เช่น 1,000 กก. (13 คน)' },
        { key: 'floorsServed', label: 'ชั้นที่ให้บริการ', placeholder: 'เช่น ชั้น 1 - ชั้น 6' },
        { key: 'serialNo', label: 'หมายเลขเครื่อง / ครุภัณฑ์', placeholder: 'เช่น SN-882104' }
      ],
      checklist: [
        { key: 'drive', label: 'ระบบขับเคลื่อน มอเตอร์ และสลิง/รอก', short: 'มอเตอร์/สลิง' },
        { key: 'doors', label: 'ประตูลิฟต์ เซนเซอร์กันหนีบ และรางเลื่อน', short: 'ประตู/เซนเซอร์' },
        { key: 'brake', label: 'ระบบเบรก อุปกรณ์ช่วยฉุกเฉิน (ARD) และปุ่มกด/อินเตอร์คอม', short: 'เบรก/ฉุกเฉิน' },
        { key: 'cabin', label: 'แสงสว่าง พัดลมระบายอากาศ และความสะอาดห้องโดยสาร/บ่อลิฟต์', short: 'ไฟ/ระบายอากาศ' },
        { key: 'safety', label: 'ป้ายคำแนะนำ ป้ายน้ำหนักบรรทุก และสติกเกอร์ตรวจรับรอง', short: 'ป้าย/รับรอง' }
      ],
      statuses: ['ใช้งานปกติ', 'เฝ้าระวัง/มีข้อบกพร่อง', 'ปิดปรับปรุง/งดใช้ชั่วคราว']
    }
    /* ตัวอย่างการต่อยอดในระยะถัดไป (ยังปิดไว้ตามขอบเขตระยะที่ 1):
    AIRCON: { key: 'AIRCON', enabled: false, icon: '❄️', label: 'PM เครื่องปรับอากาศ', ... },
    VEHICLE: { key: 'VEHICLE', enabled: false, icon: '🚗', label: 'PM รถยนต์', ... }
    */
  };

  var PM_STATE = window.PM_STATE = {
    category: 'ELEVATOR',
    tab: 'dash', // dash | assets | logs | docs | issues | reports
    data: null,
    selYear: '',
    selMonth: '',
    reportMode: 'month', // month | year
    filters: {
      assetQ: '', assetB: '', assetSt: '',
      logAsset: '', logRes: '', logYear: '', logMonth: '',
      docYear: '', docMonth: '', docAsset: '', docState: 'ALL',
      issStatus: 'OPEN', issSev: '', issAsset: '',
      repAsset: ''
    }
  };

  var PM_CYCLES = [
    { v: 'MONTHLY', label: 'ทุกเดือน (12 ครั้ง/ปี)' },
    { v: 'QUARTERLY', label: 'ทุกไตรมาส (มี.ค./มิ.ย./ก.ย./ธ.ค.)' },
    { v: 'SEMIANNUAL', label: 'ทุก 6 เดือน (มิ.ย./ธ.ค.)' },
    { v: 'YEARLY', label: 'ปีละ 1 ครั้ง (ธ.ค.)' }
  ];

  var PM_ISSUE_STATUSES = ['รอดำเนินการ', 'แจ้งบริษัทแล้ว', 'กำลังแก้ไข', 'แก้ไขแล้ว'];
  var PM_SEVERITIES = ['ต่ำ', 'ปานกลาง', 'สูง', 'เร่งด่วน'];

  function getEnabledCats() {
    return Object.keys(PM_REGISTRY).filter(function (k) { return PM_REGISTRY[k] && PM_REGISTRY[k].enabled; });
  }
  function curCfg() {
    return PM_REGISTRY[PM_STATE.category] || PM_REGISTRY.ELEVATOR;
  }
  function cacheKey() {
    return 'go_cache_pm_' + PM_STATE.category + '_v1';
  }
  function pmThaiMonth(mk) {
    var p = String(mk || '').split('-');
    if (p.length !== 2) return mk || '-';
    return (THAI_M[Number(p[1]) - 1] || p[1]) + ' ' + (Number(p[0]) + 543);
  }
  function pmBName(bid) {
    if (!bid) return '-';
    var bs = (PM_STATE.data && PM_STATE.data.buildings) || (A && A.buildings) || [];
    var hit = bs.filter(function (b) { return b.id === bid; })[0];
    return hit ? hit.name : bid;
  }
  function pmAssetById(id) {
    var list = (PM_STATE.data && PM_STATE.data.assets) || [];
    return list.filter(function (a) { return a.id === id; })[0] || null;
  }
  function pmAssetLabel(a) {
    if (!a) return '-';
    return a.code + ' • ' + a.name;
  }
  function pmExpectedMonthsForYear(cycle, yrCE, todayYmd) {
    var curY = Number(String(todayYmd || '').substring(0, 4)) || new Date().getFullYear();
    var curM = Number(String(todayYmd || '').substring(5, 7)) || (new Date().getMonth() + 1);
    var maxM = (yrCE < curY) ? 12 : (yrCE === curY ? curM : 0);
    var base = [];
    if (cycle === 'QUARTERLY') base = [3, 6, 9, 12];
    else if (cycle === 'SEMIANNUAL') base = [6, 12];
    else if (cycle === 'YEARLY') base = [12];
    else base = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    return base.filter(function (m) { return m <= maxM; });
  }
  function pmComputeMissingAlerts(yrCE) {
    var d = PM_STATE.data;
    if (!d) return [];
    var assets = (d.assets || []).filter(function (a) { return a.status !== 'ปิดปรับปรุง/งดใช้ชั่วคราว'; });
    var logs = d.logs || [];
    var logMap = {};
    logs.forEach(function (l) { logMap[l.assetId + '|' + l.monthKey] = l; });
    var out = [];
    assets.forEach(function (a) {
      var expMonths = pmExpectedMonthsForYear(a.pmCycle || 'MONTHLY', Number(yrCE), d.today);
      expMonths.forEach(function (m) {
        var mk = yrCE + '-' + ('0' + m).slice(-2);
        var log = logMap[a.id + '|' + mk] || null;
        if (!log) {
          out.push({
            kind: 'NO_LOG',
            asset: a,
            monthNum: m,
            monthKey: mk,
            monthText: pmThaiMonth(mk),
            log: null,
            label: 'ยังไม่มีบันทึก PM และยังไม่ได้รับเอกสาร'
          });
        } else if (!log.docFileUrl) {
          out.push({
            kind: 'NO_DOC',
            asset: a,
            monthNum: m,
            monthKey: mk,
            monthText: pmThaiMonth(mk),
            log: log,
            label: 'บันทึก PM แล้ว • ค้างอัปโหลดเอกสารบริษัท'
          });
        }
      });
    });
    out.sort(function (a, b) {
      if (a.monthKey !== b.monthKey) return a.monthKey > b.monthKey ? -1 : 1;
      return String(a.asset.code).localeCompare(String(b.asset.code));
    });
    return out;
  }
  function pmModal(html) {
    document.getElementById('mBody').innerHTML = html;
    document.getElementById('mBg').classList.remove('hidden');
  }
  function pmStatusBadge(st) {
    if (st === 'ใช้งานปกติ' || st === 'ปกติ' || st === 'แก้ไขแล้ว') {
      return '<span class="badge b-verified">' + esc(st) + '</span>';
    }
    if (st === 'เฝ้าระวัง/มีข้อบกพร่อง' || st === 'พบข้อบกพร่อง' || st === 'กำลังแก้ไข' || st === 'แจ้งบริษัทแล้ว') {
      return '<span class="badge b-unlocked">' + esc(st) + '</span>';
    }
    if (st === 'ปิดปรับปรุง/งดใช้ชั่วคราว' || st === 'รอแก้ไข' || st === 'รอดำเนินการ') {
      return '<span class="badge" style="background:#fee2e2;color:#b91c1c">' + esc(st) + '</span>';
    }
    return '<span class="badge b-pending">' + esc(st || '-') + '</span>';
  }
  function pmSevBadge(sev) {
    var map = {
      'เร่งด่วน': 'background:#dc2626;color:#fff',
      'สูง': 'background:#fee2e2;color:#b91c1c',
      'ปานกลาง': 'background:#fef3c7;color:#92400e',
      'ต่ำ': 'background:#e0f2fe;color:#0369a1'
    };
    return '<span class="badge" style="' + (map[sev] || 'background:#f1f5f9;color:#475569') + '">' + esc(sev || 'ปานกลาง') + '</span>';
  }
  function pmSuggestAssetCode(buildingId) {
    var cfg = curCfg();
    var bTag = buildingId ? String(buildingId).toUpperCase() : 'GEN';
    var prefix = cfg.codePrefix + '-' + bTag + '-';
    var maxN = 0;
    ((PM_STATE.data && PM_STATE.data.assets) || []).forEach(function (a) {
      var c = String(a.code || '').toUpperCase();
      if (c.indexOf(prefix) === 0) {
        var n = parseInt(c.slice(prefix.length), 10);
        if (!isNaN(n) && n > maxN) maxN = n;
      }
    });
    return prefix + ('0' + (maxN + 1)).slice(-2);
  }
  function pmYearsList() {
    var set = {};
    var curY = Number(((PM_STATE.data && PM_STATE.data.thisYear) || new Date().getFullYear()));
    set[curY] = 1;
    set[curY - 1] = 1;
    ((PM_STATE.data && PM_STATE.data.logs) || []).forEach(function (l) {
      if (l.yearCE > 2000) set[l.yearCE] = 1;
    });
    ((PM_STATE.data && PM_STATE.data.issues) || []).forEach(function (x) {
      var y = Number(String(x.monthKey || x.foundDate || '').substring(0, 4));
      if (y > 2000) set[y] = 1;
    });
    return Object.keys(set).map(Number).sort(function (a, b) { return b - a; });
  }
  function pmOpenPrint(title, bodyHtml, isLandscape) {
    var w = window.open('', '_blank', 'width=1020,height=840');
    if (!w) return toast('กรุณาอนุญาตให้เบราว์เซอร์เปิด Pop-up เพื่อพิมพ์ / บันทึก PDF');
    var pageCss = isLandscape ? '@page{size:A4 landscape;margin:8mm 9mm}' : '@page{size:A4 portrait;margin:9mm 10mm}';
    w.document.write('<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>' + esc(title) + '</title>' +
      '<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700;800&display=swap" rel="stylesheet">' +
      '<style>*{box-sizing:border-box}body{font-family:"Sarabun",sans-serif;color:#0f172a;margin:8mm;font-size:12.5px;line-height:1.35;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
      '.paper{max-width:' + (isLandscape ? '1100px' : '820px') + ';margin:0 auto}' +
      'table{width:100%;border-collapse:collapse}th,td{border:1px solid #334155;padding:4px 6px;vertical-align:middle}' +
      'th{background:#f1f5f9;font-weight:700;text-align:center}' +
      '@media print{' + pageCss + 'body{margin:0}}</style></head><body>' + bodyHtml + '</body></html>');
    w.document.close();
    setTimeout(function () { try { w.focus(); w.print(); } catch (e) {} }, 450);
  }
  function pmReadFileAsPayload(file, cb) {
    if (!file) return cb(null);
    var isImg = /^image\//i.test(file.type || '');
    if (!isImg && file.size > 8 * 1024 * 1024) {
      return toast('ไฟล์ขนาดใหญ่เกิน 8 MB กรุณาย่อไฟล์ก่อนอัปโหลดครับ', 5500);
    }
    var reader = new FileReader();
    reader.onload = function (ev) {
      var dataUrl = ev.target.result;
      if (isImg && file.size > 1100000) {
        var img = new Image();
        img.onload = function () {
          var maxW = 1600, sc = img.width > maxW ? (maxW / img.width) : 1;
          var cv = document.createElement('canvas');
          cv.width = Math.round(img.width * sc);
          cv.height = Math.round(img.height * sc);
          cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
          cb({ fileData: cv.toDataURL('image/jpeg', 0.85), fileName: file.name.replace(/\.[^.]+$/, '') + '.jpg', mimeType: 'image/jpeg' });
        };
        img.onerror = function () { cb({ fileData: dataUrl, fileName: file.name, mimeType: file.type }); };
        img.src = dataUrl;
      } else {
        cb({ fileData: dataUrl, fileName: file.name, mimeType: file.type || 'application/octet-stream' });
      }
    };
    reader.readAsDataURL(file);
  }

  /* ---------- 2. Data Loading ---------- */
  window.initPmModule = function (silent) {
    var root = document.getElementById('v-pm');
    if (!root) return;
    if (!PM_STATE.data) {
      try {
        var cached = JSON.parse(localStorage.getItem(cacheKey()) || 'null');
        if (cached && cached.assets) {
          PM_STATE.data = cached;
          initDefaultPmDates(cached);
          renderPmShell();
        }
      } catch (e) {}
    } else {
      renderPmShell();
    }
    loadPmData(!!PM_STATE.data || !!silent);
  };

  function initDefaultPmDates(d) {
    if (!d) return;
    if (!PM_STATE.selMonth) PM_STATE.selMonth = d.thisMonth || ymd(new Date()).substring(0, 7);
    if (!PM_STATE.selYear) PM_STATE.selYear = String(d.thisYear || PM_STATE.selMonth.substring(0, 4));
    if (!PM_STATE.filters.logYear) PM_STATE.filters.logYear = PM_STATE.selYear;
    if (!PM_STATE.filters.docYear) PM_STATE.filters.docYear = PM_STATE.selYear;
  }

  window.loadPmData = function (silent, cb) {
    if (!PIN) return;
    if (!silent) loading(true, 'กำลังโหลดข้อมูล ' + curCfg().label + '...');
    callApi('getPmData', { pin: PIN, category: PM_STATE.category }).then(function (d) {
      if (!silent) loading(false);
      PM_STATE.data = d;
      initDefaultPmDates(d);
      try { localStorage.setItem(cacheKey(), JSON.stringify(d)); } catch (e) {}
      renderPmShell();
      if (typeof cb === 'function') cb(d);
    }).catch(function (e) {
      if (!silent) fail(e);
    });
  };

  window.setPmTab = function (tab) {
    closePmDrops();
    PM_STATE.tab = tab;
    renderPmShell();
  };
  window.closePmDrops = function (exceptId) {
    document.querySelectorAll('.pm-drop-menu').forEach(function (el) {
      if (!exceptId || el.id !== exceptId) el.style.display = 'none';
    });
  };
  window.togglePmDrop = function (id, ev) {
    if (ev && ev.stopPropagation) ev.stopPropagation();
    var el = document.getElementById(id);
    if (!el) return;
    var show = el.style.display !== 'block';
    closePmDrops(id);
    el.style.display = show ? 'block' : 'none';
  };
  if (!window._pmDropOutsideBound) {
    window._pmDropOutsideBound = true;
    document.addEventListener('click', function () { closePmDrops(); });
  }

  window.setPmCategory = function (cat) {
    if (!PM_REGISTRY[cat] || !PM_REGISTRY[cat].enabled) return;
    PM_STATE.category = cat;
    PM_STATE.data = null;
    initPmModule(false);
  };

  /* ---------- 3. Main Shell Renderer ---------- */
  function renderPmShell() {
    var root = document.getElementById('v-pm');
    if (!root) return;
    var cfg = curCfg();
    var enabledCats = getEnabledCats();
    var d = PM_STATE.data;
    if (!d) {
      root.innerHTML = '<div class="card center" style="padding:48px 20px"><div style="font-size:34px;margin-bottom:8px">' + cfg.icon + '</div><b>กำลังโหลดข้อมูล ' + esc(cfg.label) + '...</b></div>';
      return;
    }

    var yrCE = Number(PM_STATE.selYear || d.thisYear);
    var alerts = pmComputeMissingAlerts(yrCE);
    var openIssues = (d.issues || []).filter(function (x) { return x.status !== 'แก้ไขแล้ว'; });

    var catSwitchHtml = enabledCats.length > 1
      ? '<div class="subnav-pills">' + enabledCats.map(function (k) {
        var c = PM_REGISTRY[k];
        return '<button type="button" class="btn sm ' + (k === PM_STATE.category ? '' : 'light') + '" onclick="setPmCategory(\'' + k + '\')">' + c.icon + ' ' + esc(c.label) + '</button>';
      }).join('') + '</div>'
      : '<div style="display:flex;align-items:center;gap:10px">' +
          '<span style="width:38px;height:38px;border-radius:12px;background:linear-gradient(135deg,#0f766e,#059669);color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:20px">' + cfg.icon + '</span>' +
          '<div><div style="font-weight:800;font-size:16px;color:#064e3b">จัดการบำรุงรักษา • ' + esc(cfg.label) + '</div>' +
          '<div class="muted" style="font-size:12px">ระยะที่ 1: ระบบบำรุงรักษาลิฟต์ (รองรับการเพิ่มหมวด PM อื่นในอนาคต)</div></div>' +
        '</div>';

    var tabs = [
      { id: 'dash', label: '📊 ภาพรวม' + (alerts.length ? ' (' + alerts.length + ')' : '') },
      { id: 'assets', label: cfg.icon + ' ทะเบียน' + cfg.assetNoun + ' (' + (d.assets || []).length + ')' },
      { id: 'issues', label: '🔧 ข้อบกพร่อง' + (openIssues.length ? ' (' + openIssues.length + ')' : '') }
    ];
    var docTabs = [
      { id: 'logs', label: '📝 บันทึก PM & อัปโหลดรายงาน' },
      { id: 'docs', label: '🗂️ คลังเอกสารย้อนหลัง' },
      { id: 'reports', label: '📄 รายงาน & ส่งออก Green Office' }
    ];
    var isDocGrp = (PM_STATE.tab === 'logs' || PM_STATE.tab === 'docs' || PM_STATE.tab === 'reports');
    var docGrpLbl = PM_STATE.tab === 'logs'
      ? '📝 บันทึก PM &amp; อัปโหลด ▾'
      : (PM_STATE.tab === 'docs' ? '🗂️ คลังเอกสารย้อนหลัง ▾' : (PM_STATE.tab === 'reports' ? '📄 รายงาน Green Office ▾' : '🗂️ บันทึก &amp; เอกสารรายงาน ▾'));
    var pmDropStyle = 'display:none;position:absolute;top:calc(100% + 6px);min-width:240px;background:#fff;border:1.5px solid #cbd5e1;border-radius:14px;padding:6px;box-shadow:0 14px 32px rgba(15,23,42,.16);z-index:90';
    var pmItemStyle = 'display:flex;align-items:center;gap:8px;width:100%;text-align:left;border:0;background:transparent;padding:9px 11px;border-radius:10px;font-size:13.5px;font-weight:700;color:#0f172a;cursor:pointer;font-family:inherit';

    var navHtml = '<div class="subnav-bar" style="flex-direction:column;align-items:stretch;gap:10px">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">' +
        catSwitchHtml +
        '<div class="row wrap" style="gap:6px">' +
          '<button type="button" class="btn sm" onclick="openPmLogModal()">+ บันทึก PM เดือนนี้</button>' +
          '<button type="button" class="btn sm blue" onclick="openPmQuickUploadModal()">📤 อัปโหลดรายงานบริษัท</button>' +
          '<button type="button" class="btn sm light" onclick="loadPmData(false)" title="รีเฟรชข้อมูล">🔄 รีเฟรช</button>' +
        '</div>' +
      '</div>' +
      '<div class="subnav-pills">' +
        tabs.map(function (t) {
          var on = PM_STATE.tab === t.id;
          return '<button type="button" class="btn sm ' + (on ? 'blue' : 'light') + '" onclick="setPmTab(\'' + t.id + '\')">' + esc(t.label) + '</button>';
        }).join('') +
        '<div style="position:relative;display:inline-block">' +
          '<button type="button" class="btn sm ' + (isDocGrp ? 'blue' : 'light') + '" onclick="togglePmDrop(\'pmDocsDrop\',event)">' + docGrpLbl + '</button>' +
          '<div id="pmDocsDrop" class="pm-drop-menu" style="' + pmDropStyle + ';left:0">' +
            docTabs.map(function (dt) {
              var active = PM_STATE.tab === dt.id;
              return '<button type="button" style="' + pmItemStyle + (active ? ';background:#e0f2fe;color:#0369a1' : '') + '" onmouseover="this.style.background=\'#f0fdf4\'" onmouseout="this.style.background=\'' + (active ? '#e0f2fe' : 'transparent') + '\'" onclick="closePmDrops();setPmTab(\'' + dt.id + '\')">' + esc(dt.label) + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';

    var bodyHtml = '';
    if (PM_STATE.tab === 'dash') bodyHtml = renderPmDashboard(yrCE, alerts, openIssues);
    else if (PM_STATE.tab === 'assets') bodyHtml = renderPmAssets();
    else if (PM_STATE.tab === 'logs') bodyHtml = renderPmLogs();
    else if (PM_STATE.tab === 'docs') bodyHtml = renderPmDocsArchive();
    else if (PM_STATE.tab === 'issues') bodyHtml = renderPmIssues();
    else if (PM_STATE.tab === 'reports') bodyHtml = renderPmReports();

    root.innerHTML = navHtml + bodyHtml;
  }

  /* ---------- 4. Tab 1: Dashboard & Missing Document Alerts ---------- */
  function renderPmDashboard(yrCE, alerts, openIssues) {
    var d = PM_STATE.data, cfg = curCfg();
    var mk = PM_STATE.selMonth || d.thisMonth;
    var assets = d.assets || [];
    var activeAssets = assets.filter(function (a) { return a.status !== 'ปิดปรับปรุง/งดใช้ชั่วคราว'; });
    var logs = d.logs || [];
    var monthLogs = logs.filter(function (l) { return l.monthKey === mk; });
    var monthDoneIds = {};
    var monthDocIds = {};
    monthLogs.forEach(function (l) {
      monthDoneIds[l.assetId] = 1;
      if (l.docFileUrl) monthDocIds[l.assetId] = 1;
    });
    var doneCnt = activeAssets.filter(function (a) { return !!monthDoneIds[a.id]; }).length;
    var docCnt = activeAssets.filter(function (a) { return !!monthDocIds[a.id]; }).length;
    var activeTotal = activeAssets.length;
    var donePct = activeTotal ? Math.round(doneCnt * 100 / activeTotal) : 0;
    var urgentIss = openIssues.filter(function (x) { return x.severity === 'เร่งด่วน' || x.severity === 'สูง'; }).length;

    var yrs = pmYearsList();
    var yrOpts = yrs.map(function (y) { return '<option value="' + y + '"' + (y === yrCE ? ' selected' : '') + '>พ.ศ. ' + (y + 543) + '</option>'; }).join('');

    var kpis = '<div class="fire-kpis">' +
      '<div class="kpi k-blue"><div class="kpi-row"><div class="kpi-orb" style="background:linear-gradient(135deg,#0ea5e9,#0369a1)">' + cfg.icon + '</div>' +
        '<div><div class="l">' + cfg.assetNoun + 'ทั้งหมด</div><div class="v">' + assets.length + '</div><div class="sub" style="color:#0369a1">ใช้งานปกติ ' + activeTotal + ' ตัว</div></div></div></div>' +
      '<div class="kpi k-green"><div class="kpi-row"><div class="kpi-orb" style="background:linear-gradient(135deg,#22c55e,#15803d)">✓</div>' +
        '<div style="flex:1"><div class="l">PM เดือน ' + esc(pmThaiMonth(mk)) + '</div><div class="v">' + doneCnt + ' / ' + activeTotal + '</div>' +
        '<div class="kprog-wrap"><div class="kprog"><div style="width:' + donePct + '%"></div></div><span class="kpct">' + donePct + '%</span></div></div></div></div>' +
      '<div class="kpi k-teal"><div class="kpi-row"><div class="kpi-orb" style="background:linear-gradient(135deg,#14b8a6,#0f766e)">📄</div>' +
        '<div><div class="l">รายงานบริษัทเดือนนี้</div><div class="v">' + docCnt + ' / ' + activeTotal + '</div><div class="sub" style="color:' + (alerts.length ? '#b91c1c' : '#0f766e') + '">ค้างรับปีนี้ ' + alerts.length + ' รายการ</div></div></div></div>' +
      '<div class="kpi k-orange"><div class="kpi-row"><div class="kpi-orb" style="background:linear-gradient(135deg,#fb923c,#ea580c)">🔧</div>' +
        '<div><div class="l">ข้อบกพร่องค้างแก้ไข</div><div class="v">' + openIssues.length + '</div><div class="sub" style="color:#c2410c">' + (urgentIss ? ('ด่วน/สูง ' + urgentIss + ' รายการ') : 'ติดตามจนกว่าจะแล้วเสร็จ') + '</div></div></div></div>' +
    '</div>';

    // Missing Document Alerts Card
    var alertCardBody = '';
    if (!assets.length) {
      alertCardBody = '<div class="center muted" style="padding:26px 12px">' +
        '<div style="font-size:32px;margin-bottom:6px">' + cfg.icon + '</div>' +
        '<b>ยังไม่มีข้อมูล' + cfg.assetNoun + 'ในระบบทะเบียน</b><br>' +
        '<span style="font-size:13px">เริ่มต้นโดยกดเพิ่มทะเบียน' + cfg.assetNoun + ' เพื่อใช้งานระบบ PM ประจำเดือนและแจ้งเตือนเอกสาร</span><br>' +
        '<button type="button" class="btn sm" style="margin-top:10px" onclick="openPmAssetModal()">+ เพิ่มข้อมูล' + cfg.assetNoun + 'แรก</button>' +
      '</div>';
    } else if (!alerts.length) {
      alertCardBody = '<div style="background:#f0fdf4;border:1.5px solid #86efac;border-radius:14px;padding:14px 16px;color:#065f46;font-weight:700">' +
        '🎉 ยอดเยี่ยม! ได้รับบันทึกและเอกสารรายงาน PM ปี พ.ศ. ' + (yrCE + 543) + ' ครบทุกเดือนที่ถึงกำหนดแล้ว</div>';
    } else {
      alertCardBody = alerts.slice(0, 14).map(function (al) {
        var isNoLog = al.kind === 'NO_LOG';
        return '<div class="fire-alert-item ' + (isNoLog ? 'urg' : 'warn') + '">' +
          '<div>' +
            '<div style="font-weight:800;color:' + (isNoLog ? '#991b1b' : '#92400e') + '">' + (isNoLog ? '🔴' : '🟠') + ' ' + esc(al.asset.code) + ' — ' + esc(al.asset.name) + '</div>' +
            '<div style="font-size:12.5px;color:#334155">เดือน: <b>' + esc(al.monthText) + '</b> • ' + esc(pmBName(al.asset.buildingId)) + ' • ' + esc(al.label) + '</div>' +
          '</div>' +
          '<div class="row wrap" style="gap:5px;flex:none">' +
            (isNoLog ? '<button type="button" class="btn sm light" onclick="openPmLogModal(null,\'' + esc(al.asset.id) + '\',\'' + esc(al.monthKey) + '\')">📝 บันทึก PM</button>' : '') +
            '<button type="button" class="btn sm blue" onclick="openPmQuickUploadModal(\'' + esc(al.log ? al.log.id : '') + '\',\'' + esc(al.asset.id) + '\',\'' + esc(al.monthKey) + '\')">📤 อัปโหลดเอกสาร</button>' +
          '</div>' +
        '</div>';
      }).join('') + (alerts.length > 14 ? '<div class="muted center" style="font-size:12.5px;margin-top:6px">แสดง 14 รายการล่าสุดจากทั้งหมด ' + alerts.length + ' รายการ (ดูทั้งหมดได้ที่แท็บ "คลังเอกสารย้อนหลัง")</div>' : '');
    }

    // Open Issues Card
    var issCardBody = !openIssues.length
      ? '<div class="center muted" style="padding:26px 10px">✅ ไม่มีข้อบกพร่องค้างแก้ไขในขณะนี้</div>'
      : openIssues.slice(0, 6).map(function (it) {
        var ast = pmAssetById(it.assetId);
        return '<div class="fire-alert-item warn">' +
          '<div>' +
            '<div style="font-weight:800;color:#0f172a">' + esc(it.title) + ' ' + pmSevBadge(it.severity) + '</div>' +
            '<div style="font-size:12.5px;color:#475569">' + esc(ast ? ast.code : it.assetId) + ' • พบ ' + esc(thaiDate(it.foundDate)) + ' • ' + pmStatusBadge(it.status) + '</div>' +
          '</div>' +
          '<button type="button" class="btn sm light" onclick="openPmIssueModal(\'' + esc(it.id) + '\')">ติดตาม/แก้ไข</button>' +
        '</div>';
      }).join('');

    // 12-Month Matrix for selected Year
    var logMap = {};
    logs.forEach(function (l) { logMap[l.assetId + '|' + l.monthKey] = l; });
    var curYm = d.thisMonth || ymd(new Date()).substring(0, 7);
    var matrixHtml = '';
    if (assets.length) {
      matrixHtml = '<div class="scroll"><table class="tb" style="font-size:12.5px"><thead><tr>' +
        '<th style="min-width:170px">ลิฟต์ / อาคาร</th>' +
        SHORT_M.map(function (m) { return '<th style="text-align:center;min-width:54px">' + m + '</th>'; }).join('') +
        '</tr></thead><tbody>' +
        assets.map(function (a) {
          var tds = '';
          for (var m = 1; m <= 12; m++) {
            var mKey = yrCE + '-' + ('0' + m).slice(-2);
            var l = logMap[a.id + '|' + mKey];
            var exp = pmExpectedMonthsForYear(a.pmCycle || 'MONTHLY', yrCE, d.today).indexOf(m) >= 0;
            if (l) {
              var hasDoc = !!l.docFileUrl;
              var isBad = l.overallResult !== 'ปกติ';
              var bg = isBad ? '#ffedd5' : (hasDoc ? '#dcfce7' : '#e0f2fe');
              var col = isBad ? '#c2410c' : (hasDoc ? '#065f46' : '#0369a1');
              var ic = (isBad ? '🔧' : '✅') + (hasDoc ? '📄' : '');
              tds += '<td style="text-align:center;padding:4px"><button type="button" onclick="openPmLogModal(\'' + esc(l.id) + '\')" title="' + esc(pmThaiMonth(mKey) + ': ' + l.overallResult + (hasDoc ? ' (มีไฟล์)' : ' (ยังไม่แนบไฟล์)')) + '" style="background:' + bg + ';color:' + col + ';border:1px solid rgba(0,0,0,.08);border-radius:8px;padding:4px 6px;font-size:12px;font-weight:800;width:100%">' + ic + '</button></td>';
            } else if (exp && a.status !== 'ปิดปรับปรุง/งดใช้ชั่วคราว' && mKey <= curYm) {
              tds += '<td style="text-align:center;padding:4px"><button type="button" onclick="openPmLogModal(null,\'' + esc(a.id) + '\',\'' + esc(mKey) + '\')" title="ยังไม่ได้รับเอกสาร PM เดือน ' + esc(pmThaiMonth(mKey)) + ' — คลิกเพื่อบันทึก" style="background:#fef2f2;color:#dc2626;border:1px dashed #fca5a5;border-radius:8px;padding:4px 6px;font-size:12px;font-weight:800;width:100%">⚠️</button></td>';
            } else {
              tds += '<td style="text-align:center;color:#cbd5e1">—</td>';
            }
          }
          return '<tr><td><b>' + esc(a.code) + '</b><div class="muted" style="font-size:11.5px">' + esc(a.name) + ' • ' + esc(pmBName(a.buildingId)) + '</div></td>' + tds + '</tr>';
        }).join('') +
      '</tbody></table></div>' +
      '<div class="row wrap" style="gap:8px;margin-top:10px;font-size:12px">' +
        '<span class="legend-pill" style="background:#dcfce7;color:#065f46">✅📄 PM ปกติ + มีรายงานบริษัท</span>' +
        '<span class="legend-pill" style="background:#e0f2fe;color:#0369a1">✅ บันทึก PM แล้ว (รอแนบไฟล์)</span>' +
        '<span class="legend-pill" style="background:#ffedd5;color:#c2410c">🔧 พบข้อบกพร่อง</span>' +
        '<span class="legend-pill" style="background:#fef2f2;color:#dc2626">⚠️ ค้างรับเอกสาร / ยังไม่บันทึก PM</span>' +
      '</div>';
    } else {
      matrixHtml = '<div class="muted center" style="padding:20px">เพิ่มข้อมูลลิฟต์ในทะเบียนเพื่อดูตารางติดตาม 12 เดือน</div>';
    }

    return '<div class="card" style="padding:12px 16px;margin-bottom:14px">' +
        '<div class="row wrap" style="justify-content:space-between;gap:10px">' +
          '<div style="font-weight:800;color:#064e3b">📅 ตัวกรองภาพรวม</div>' +
          '<div class="row wrap" style="gap:8px">' +
            '<label style="font-size:13.5px;font-weight:700">เดือนประเมิน: <input type="month" class="input" style="width:auto;padding:5px 10px;font-size:13.5px" value="' + esc(mk) + '" onchange="PM_STATE.selMonth=this.value;PM_STATE.selYear=this.value.substring(0,4);setPmTab(\'dash\')"></label>' +
            '<label style="font-size:13.5px;font-weight:700">ดูภาพรวมปี: <select class="input" style="width:auto;padding:5px 10px;font-size:13.5px" onchange="PM_STATE.selYear=this.value;setPmTab(\'dash\')">' + yrOpts + '</select></label>' +
          '</div>' +
        '</div>' +
      '</div>' +
      kpis +
      '<div class="grid2" style="margin-bottom:16px">' +
        '<div class="card"><div class="sec-title"><h3>🔔 แจ้งเตือนเดือนที่ยังไม่ได้รับเอกสาร PM (' + alerts.length + ')</h3><button type="button" class="btn sm light" onclick="setPmTab(\'docs\')">ดูคลังเอกสาร ›</button></div><div class="scroll" style="max-height:310px">' + alertCardBody + '</div></div>' +
        '<div class="card"><div class="sec-title"><h3>🔧 ข้อบกพร่อง &amp; การแก้ไขล่าสุด</h3><button type="button" class="btn sm light" onclick="setPmTab(\'issues\')">จัดการทั้งหมด ›</button></div><div class="scroll" style="max-height:310px">' + issCardBody + '</div></div>' +
      '</div>' +
      '<div class="card"><div class="sec-title"><h3>📆 ตารางติดตามการ PM ลิฟต์รายเดือน ประจำปี พ.ศ. ' + (yrCE + 543) + '</h3><button type="button" class="btn sm blue" onclick="PM_STATE.reportMode=\'year\';setPmTab(\'reports\')">📊 ออกรายงานประจำปี ›</button></div>' + matrixHtml + '</div>';
  }

  /* ---------- 5. Tab 2: Elevator Registry (PM_Assets) ---------- */
  function renderPmAssets() {
    var d = PM_STATE.data, cfg = curCfg(), f = PM_STATE.filters;
    var q = String(f.assetQ || '').trim().toLowerCase();
    var rows = (d.assets || []).filter(function (a) {
      if (f.assetB && a.buildingId !== f.assetB) return false;
      if (f.assetSt && a.status !== f.assetSt) return false;
      if (q) {
        var hay = (a.code + ' ' + a.name + ' ' + a.location + ' ' + a.vendor + ' ' + JSON.stringify(a.specs || {})).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });

    var bOpts = '<option value="">ทุกอาคาร</option>' + (d.buildings || []).map(function (b) {
      return '<option value="' + esc(b.id) + '"' + (f.assetB === b.id ? ' selected' : '') + '>' + esc(b.name) + '</option>';
    }).join('');
    var stOpts = '<option value="">ทุกสถานะ</option>' + cfg.statuses.map(function (s) {
      return '<option value="' + esc(s) + '"' + (f.assetSt === s ? ' selected' : '') + '>' + esc(s) + '</option>';
    }).join('');

    var tbl = rows.length
      ? '<div class="scroll" style="max-height:520px"><table class="tb"><thead><tr>' +
          '<th>รหัส</th><th>ชื่อลิฟต์ / รุ่น</th><th>อาคาร / ตำแหน่ง</th><th>รายละเอียดทางเทคนิค</th><th>บริษัทผู้ดูแล / รอบ PM</th><th>สถานะ</th><th>จัดการ</th>' +
        '</tr></thead><tbody>' +
        rows.map(function (a) {
          var sp = a.specs || {};
          var cyc = (PM_CYCLES.filter(function (c) { return c.v === a.pmCycle; })[0] || {}).label || a.pmCycle;
          return '<tr>' +
            '<td><b style="color:#0f766e">' + esc(a.code) + '</b></td>' +
            '<td><b>' + esc(a.name) + '</b>' + (sp.brandModel ? '<div class="muted" style="font-size:12px">' + esc(sp.brandModel) + '</div>' : '') + '</td>' +
            '<td><b>' + esc(pmBName(a.buildingId)) + '</b>' + (a.floor ? ' • ' + esc(a.floor) : '') + (a.location ? '<div class="muted" style="font-size:12px">' + esc(a.location) + '</div>' : '') + '</td>' +
            '<td style="font-size:12.5px">' +
              (sp.capacity ? '<div>ความจุ: ' + esc(sp.capacity) + '</div>' : '') +
              (sp.floorsServed ? '<div>ให้บริการ: ' + esc(sp.floorsServed) + '</div>' : '') +
              (sp.serialNo ? '<div class="muted">S/N: ' + esc(sp.serialNo) + '</div>' : '') +
            '</td>' +
            '<td style="font-size:12.5px"><b>' + esc(a.vendor || '-') + '</b>' +
              (a.vendorPhone ? '<div>📞 ' + esc(a.vendorPhone) + '</div>' : '') +
              (a.contractNo ? '<div class="muted">สัญญา: ' + esc(a.contractNo) + '</div>' : '') +
              '<div class="muted">' + esc(cyc) + '</div></td>' +
            '<td>' + pmStatusBadge(a.status) + '</td>' +
            '<td style="white-space:nowrap">' +
              '<button type="button" class="btn sm" onclick="openPmLogModal(null,\'' + esc(a.id) + '\')">📝 บันทึก PM</button> ' +
              '<button type="button" class="btn sm light" onclick="openPmAssetModal(\'' + esc(a.id) + '\')">✏️</button> ' +
              '<button type="button" class="btn sm" style="background:#fee2e2;color:#b91c1c" onclick="delPmAsset(\'' + esc(a.id) + '\')">🗑️</button>' +
            '</td></tr>';
        }).join('') + '</tbody></table></div>'
      : '<div class="muted center" style="padding:36px 14px">ยังไม่มีข้อมูล' + cfg.assetNoun + 'ตามเงื่อนไข — กด <b>“+ เพิ่มข้อมูล' + cfg.assetNoun + '”</b> เพื่อเริ่มต้น</div>';

    return '<div class="card">' +
      '<div class="sec-title"><h3>' + cfg.icon + ' ทะเบียนข้อมูล' + cfg.assetNoun + '</h3>' +
        '<button type="button" class="btn sm" onclick="openPmAssetModal()">+ เพิ่มข้อมูล' + cfg.assetNoun + '</button>' +
      '</div>' +
      '<div class="row wrap" style="gap:8px;margin-bottom:12px">' +
        '<input class="input" placeholder="ค้นหารหัส / ชื่อลิฟต์ / ยี่ห้อ / บริษัทผู้ดูแล..." style="flex:1;min-width:190px;padding:8px 12px;font-size:14px" value="' + esc(f.assetQ) + '" oninput="PM_STATE.filters.assetQ=this.value;renderPmTableArea()">' +
        '<select class="input" style="width:auto;padding:8px 12px;font-size:14px" onchange="PM_STATE.filters.assetB=this.value;setPmTab(\'assets\')">' + bOpts + '</select>' +
        '<select class="input" style="width:auto;padding:8px 12px;font-size:14px" onchange="PM_STATE.filters.assetSt=this.value;setPmTab(\'assets\')">' + stOpts + '</select>' +
      '</div>' +
      '<div id="pmAssetsTblWrap">' + tbl + '</div>' +
    '</div>';
  }
  window.renderPmTableArea = function () {
    // อัปเดตเฉพาะตารางตอนพิมพ์ค้นหา เพื่อไม่ให้ช่อง input เสีย focus
    var d = PM_STATE.data, cfg = curCfg(), f = PM_STATE.filters;
    var wrap = document.getElementById('pmAssetsTblWrap');
    if (!wrap || !d) return;
    var q = String(f.assetQ || '').trim().toLowerCase();
    var rows = (d.assets || []).filter(function (a) {
      if (f.assetB && a.buildingId !== f.assetB) return false;
      if (f.assetSt && a.status !== f.assetSt) return false;
      if (q && (a.code + ' ' + a.name + ' ' + a.location + ' ' + a.vendor + ' ' + JSON.stringify(a.specs || {})).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    if (!rows.length) {
      wrap.innerHTML = '<div class="muted center" style="padding:28px">ไม่พบข้อมูลที่ค้นหา</div>';
      return;
    }
    wrap.innerHTML = '<div class="scroll" style="max-height:520px"><table class="tb"><thead><tr>' +
      '<th>รหัส</th><th>ชื่อลิฟต์ / รุ่น</th><th>อาคาร / ตำแหน่ง</th><th>รายละเอียดทางเทคนิค</th><th>บริษัทผู้ดูแล / รอบ PM</th><th>สถานะ</th><th>จัดการ</th>' +
    '</tr></thead><tbody>' +
    rows.map(function (a) {
      var sp = a.specs || {};
      var cyc = (PM_CYCLES.filter(function (c) { return c.v === a.pmCycle; })[0] || {}).label || a.pmCycle;
      return '<tr>' +
        '<td><b style="color:#0f766e">' + esc(a.code) + '</b></td>' +
        '<td><b>' + esc(a.name) + '</b>' + (sp.brandModel ? '<div class="muted" style="font-size:12px">' + esc(sp.brandModel) + '</div>' : '') + '</td>' +
        '<td><b>' + esc(pmBName(a.buildingId)) + '</b>' + (a.floor ? ' • ' + esc(a.floor) : '') + (a.location ? '<div class="muted" style="font-size:12px">' + esc(a.location) + '</div>' : '') + '</td>' +
        '<td style="font-size:12.5px">' +
          (sp.capacity ? '<div>ความจุ: ' + esc(sp.capacity) + '</div>' : '') +
          (sp.floorsServed ? '<div>ให้บริการ: ' + esc(sp.floorsServed) + '</div>' : '') +
          (sp.serialNo ? '<div class="muted">S/N: ' + esc(sp.serialNo) + '</div>' : '') +
        '</td>' +
        '<td style="font-size:12.5px"><b>' + esc(a.vendor || '-') + '</b>' +
          (a.vendorPhone ? '<div>📞 ' + esc(a.vendorPhone) + '</div>' : '') +
          (a.contractNo ? '<div class="muted">สัญญา: ' + esc(a.contractNo) + '</div>' : '') +
          '<div class="muted">' + esc(cyc) + '</div></td>' +
        '<td>' + pmStatusBadge(a.status) + '</td>' +
        '<td style="white-space:nowrap">' +
          '<button type="button" class="btn sm" onclick="openPmLogModal(null,\'' + esc(a.id) + '\')">📝 บันทึก PM</button> ' +
          '<button type="button" class="btn sm light" onclick="openPmAssetModal(\'' + esc(a.id) + '\')">✏️</button> ' +
          '<button type="button" class="btn sm" style="background:#fee2e2;color:#b91c1c" onclick="delPmAsset(\'' + esc(a.id) + '\')">🗑️</button>' +
        '</td></tr>';
    }).join('') + '</tbody></table></div>';
  };

  window.openPmAssetModal = function (assetId) {
    var d = PM_STATE.data, cfg = curCfg();
    var a = assetId ? pmAssetById(assetId) : null;
    var sp = (a && a.specs) || {};
    var defB = (a && a.buildingId) || ((d.buildings && d.buildings[0]) ? d.buildings[0].id : 'B1');
    var defCode = a ? a.code : pmSuggestAssetCode(defB);
    var specsHtml = cfg.specsFields.map(function (sf) {
      return '<label class="field"><span>' + esc(sf.label) + '</span>' +
        '<input id="pmaSpec_' + esc(sf.key) + '" class="input" value="' + esc(sp[sf.key] || '') + '" placeholder="' + esc(sf.placeholder || '') + '"></label>';
    }).join('');
    var h = '<h2 style="color:var(--em9);margin-bottom:12px">' + (a ? '✏️ แก้ไขข้อมูล' + cfg.assetNoun + ' ' + esc(a.code) : (cfg.icon + ' เพิ่ม' + cfg.assetNoun + 'ใหม่')) + '</h2>' +
      '<input type="hidden" id="pmaEditId" value="' + esc(a ? a.id : '') + '">' +
      '<div class="grid2" style="gap:10px">' +
        '<label class="field"><span>' + cfg.codeLbl + ' *</span>' +
          '<div style="display:flex;gap:6px"><input id="pmaCode" class="input" value="' + esc(defCode) + '" placeholder="' + esc(cfg.codePh) + '" oninput="this.dataset.manual=\'1\'">' +
          (a ? '' : '<button type="button" class="btn sm light" title="สร้างรหัสอัตโนมัติ" onclick="var i=document.getElementById(\'pmaCode\');i.dataset.manual=\'0\';i.value=pmSuggestCodeProxy()">✨</button>') +
          '</div></label>' +
        '<label class="field"><span>ชื่อ' + cfg.assetNoun + ' *</span><input id="pmaName" class="input" value="' + esc(a ? a.name : '') + '" placeholder="' + esc(cfg.namePh) + '"></label>' +
        '<label class="field"><span>อาคาร</span><select id="pmaBuild" class="input" onchange="if(!document.getElementById(\'pmaEditId\').value && document.getElementById(\'pmaCode\').dataset.manual!==\'1\'){document.getElementById(\'pmaCode\').value=pmSuggestCodeProxy();}">' +
          (d.buildings || []).map(function (b) { return '<option value="' + esc(b.id) + '"' + (b.id === defB ? ' selected' : '') + '>' + esc(b.name) + '</option>'; }).join('') +
        '</select></label>' +
        '<label class="field"><span>ตำแหน่ง / โซนติดตั้ง</span><input id="pmaLoc" class="input" value="' + esc(a ? a.location : '') + '" placeholder="เช่น โถงกลางชั้น 1 / ปีกตะวันออก"></label>' +
        specsHtml +
        '<label class="field"><span>บริษัท / ผู้รับเหมา PM</span><input id="pmaVendor" class="input" value="' + esc(a ? a.vendor : '') + '" placeholder="เช่น บริษัท มิตซูบิชิ เอลเลเวเตอร์ จำกัด"></label>' +
        '<label class="field"><span>เบอร์ติดต่อบริษัท / ช่างฉุกเฉิน</span><input id="pmaPhone" class="input" value="' + esc(a ? a.vendorPhone : '') + '" placeholder="เช่น 02-xxx-xxxx / 08x-xxx-xxxx"></label>' +
        '<label class="field"><span>เลขที่สัญญา / รอบ PM</span><div style="display:flex;gap:6px">' +
          '<input id="pmaContract" class="input" style="flex:1" value="' + esc(a ? a.contractNo : '') + '" placeholder="เลขที่สัญญา">' +
          '<select id="pmaCycle" class="input" style="flex:1">' + PM_CYCLES.map(function (c) { return '<option value="' + c.v + '"' + (((a && a.pmCycle) || 'MONTHLY') === c.v ? ' selected' : '') + '>' + esc(c.label) + '</option>'; }).join('') + '</select>' +
        '</div></label>' +
        '<label class="field"><span>สถานะปัจจุบัน</span><select id="pmaStatus" class="input">' +
          cfg.statuses.map(function (s) { return '<option' + (a && a.status === s ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') +
        '</select></label>' +
      '</div>' +
      '<div class="row wrap" style="margin-top:14px;justify-content:flex-end">' +
        '<button type="button" class="btn light" onclick="closeM()">ยกเลิก</button>' +
        '<button type="button" class="btn" onclick="savePmAssetForm()">💾 บันทึกข้อมูล' + cfg.assetNoun + '</button>' +
      '</div>';
    pmModal(h);
  };
  window.pmSuggestCodeProxy = function () {
    var b = document.getElementById('pmaBuild');
    return pmSuggestAssetCode(b ? b.value : 'B1');
  };
  window.savePmAssetForm = function () {
    var cfg = curCfg();
    var specs = {};
    cfg.specsFields.forEach(function (sf) {
      var el = document.getElementById('pmaSpec_' + sf.key);
      if (el) specs[sf.key] = el.value.trim();
    });
    var obj = {
      id: document.getElementById('pmaEditId').value,
      category: PM_STATE.category,
      code: document.getElementById('pmaCode').value.trim(),
      name: document.getElementById('pmaName').value.trim(),
      buildingId: document.getElementById('pmaBuild').value,
      floor: specs.floorsServed || '',
      location: document.getElementById('pmaLoc').value.trim(),
      vendor: document.getElementById('pmaVendor').value.trim(),
      vendorPhone: document.getElementById('pmaPhone').value.trim(),
      contractNo: document.getElementById('pmaContract').value.trim(),
      pmCycle: document.getElementById('pmaCycle').value,
      status: document.getElementById('pmaStatus').value,
      specs: specs
    };
    if (!obj.code || !obj.name) return toast('กรุณากรอกรหัสและชื่อ' + cfg.assetNoun);
    loading(true, 'กำลังบันทึกทะเบียน...');
    callApi('savePmAsset', { pin: PIN, asset: obj }).then(function () {
      loading(false); closeM(); toast('บันทึกข้อมูล ' + obj.code + ' เรียบร้อย ✓');
      loadPmData(true);
    }).catch(fail);
  };
  window.delPmAsset = function (id) {
    var a = pmAssetById(id);
    if (!confirm('ยืนยันลบข้อมูล ' + (a ? a.code + ' (' + a.name + ')' : id) + '?\n(ประวัติ PM และรายการติดตามปัญหาของลิฟต์นี้จะถูกลบด้วย)')) return;
    loading(true, 'กำลังลบข้อมูล...');
    callApi('deletePmAsset', { pin: PIN, assetId: id, category: PM_STATE.category }).then(function () {
      loading(false); toast('ลบข้อมูลเรียบร้อย ✓'); loadPmData(true);
    }).catch(fail);
  };

  /* ---------- 6. Tab 3: Monthly PM Logs & Report Upload ---------- */
  function renderPmLogs() {
    var d = PM_STATE.data, cfg = curCfg(), f = PM_STATE.filters;
    var assets = d.assets || [];
    var yrs = pmYearsList();
    var rows = (d.logs || []).filter(function (l) {
      if (f.logYear && String(l.yearCE) !== String(f.logYear)) return false;
      if (f.logMonth && String(l.monthNum) !== String(Number(f.logMonth))) return false;
      if (f.logAsset && l.assetId !== f.logAsset) return false;
      if (f.logRes && l.overallResult !== f.logRes) return false;
      return true;
    });

    var tbl = rows.length
      ? '<div class="scroll" style="max-height:520px"><table class="tb"><thead><tr>' +
          '<th>เดือน / ปี</th><th>' + cfg.assetNoun + '</th><th>วันที่ตรวจ PM</th><th>ช่าง/บริษัท &amp; ผู้ตรวจ</th><th>ผลตรวจ</th><th>เอกสารรายงานบริษัท</th><th>จัดการ</th>' +
        '</tr></thead><tbody>' +
        rows.map(function (l) {
          var a = pmAssetById(l.assetId);
          var hasDoc = !!l.docFileUrl;
          var docCell = hasDoc
            ? '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">' +
                '<button type="button" class="btn sm blue" onclick="openPmDocPreview(\'' + esc(l.id) + '\')">👁️ ดูไฟล์</button>' +
                '<button type="button" class="btn sm light" onclick="openPmQuickUploadModal(\'' + esc(l.id) + '\',\'' + esc(l.assetId) + '\',\'' + esc(l.monthKey) + '\')">🔄 แทนที่</button>' +
              '</div><div class="muted" style="font-size:11.5px;margin-top:2px">' + esc(l.docFileName || 'รายงาน PM') + '</div>'
            : '<button type="button" class="btn sm orange" onclick="openPmQuickUploadModal(\'' + esc(l.id) + '\',\'' + esc(l.assetId) + '\',\'' + esc(l.monthKey) + '\')">📤 อัปโหลดรายงาน</button>';
          return '<tr>' +
            '<td><b>' + esc(pmThaiMonth(l.monthKey)) + '</b></td>' +
            '<td><b>' + esc(a ? a.code : l.assetId) + '</b><div class="muted" style="font-size:12px">' + esc(a ? a.name : '-') + '</div></td>' +
            '<td>' + esc(thaiDate(l.pmDate)) + '</td>' +
            '<td style="font-size:12.5px"><div>ช่าง: <b>' + esc(l.vendorTech || '-') + '</b></div><div class="muted">ผู้ร่วมตรวจ: ' + esc(l.inspector || '-') + '</div></td>' +
            '<td>' + pmStatusBadge(l.overallResult) + (l.summaryNote ? '<div class="muted" style="font-size:11.5px;max-width:210px">' + esc(l.summaryNote) + '</div>' : '') + '</td>' +
            '<td>' + docCell + '</td>' +
            '<td style="white-space:nowrap">' +
              '<button type="button" class="btn sm light" onclick="openPmLogModal(\'' + esc(l.id) + '\')">✏️ แก้ไข</button> ' +
              '<button type="button" class="btn sm" style="background:#fee2e2;color:#b91c1c" onclick="delPmLog(\'' + esc(l.id) + '\')">🗑️</button>' +
            '</td></tr>';
        }).join('') + '</tbody></table></div>'
      : '<div class="muted center" style="padding:36px 14px">ยังไม่มีบันทึกการ PM ในเงื่อนไขที่เลือก — กด <b>“+ บันทึก PM ประจำเดือน”</b> เพื่อเริ่มต้น</div>';

    return '<div class="card">' +
      '<div class="sec-title"><h3>📝 บันทึกการ PM ประจำเดือน &amp; รายงานบริษัท</h3>' +
        '<div class="row wrap" style="gap:6px">' +
          '<button type="button" class="btn sm blue" onclick="openPmQuickUploadModal()">📤 อัปโหลดรายงานบริษัท</button>' +
          '<button type="button" class="btn sm" onclick="openPmLogModal()">+ บันทึก PM ประจำเดือน</button>' +
        '</div>' +
      '</div>' +
      '<div class="row wrap" style="gap:8px;margin-bottom:12px">' +
        '<select class="input" style="width:auto;padding:7px 12px;font-size:14px" onchange="PM_STATE.filters.logYear=this.value;setPmTab(\'logs\')">' +
          '<option value="">ทุกปี</option>' + yrs.map(function (y) { return '<option value="' + y + '"' + (String(f.logYear) === String(y) ? ' selected' : '') + '>พ.ศ. ' + (y + 543) + '</option>'; }).join('') +
        '</select>' +
        '<select class="input" style="width:auto;padding:7px 12px;font-size:14px" onchange="PM_STATE.filters.logMonth=this.value;setPmTab(\'logs\')">' +
          '<option value="">ทุกเดือน</option>' + THAI_M.map(function (m, i) { return '<option value="' + (i + 1) + '"' + (String(f.logMonth) === String(i + 1) ? ' selected' : '') + '>' + m + '</option>'; }).join('') +
        '</select>' +
        '<select class="input" style="width:auto;max-width:240px;padding:7px 12px;font-size:14px" onchange="PM_STATE.filters.logAsset=this.value;setPmTab(\'logs\')">' +
          '<option value="">ทุก' + cfg.assetNoun + '</option>' + assets.map(function (a) { return '<option value="' + esc(a.id) + '"' + (f.logAsset === a.id ? ' selected' : '') + '>' + esc(pmAssetLabel(a)) + '</option>'; }).join('') +
        '</select>' +
        '<select class="input" style="width:auto;padding:7px 12px;font-size:14px" onchange="PM_STATE.filters.logRes=this.value;setPmTab(\'logs\')">' +
          '<option value="">ทุกผลตรวจ</option><option value="ปกติ"' + (f.logRes === 'ปกติ' ? ' selected' : '') + '>ปกติ</option>' +
          '<option value="พบข้อบกพร่อง"' + (f.logRes === 'พบข้อบกพร่อง' ? ' selected' : '') + '>พบข้อบกพร่อง</option>' +
          '<option value="รอแก้ไข"' + (f.logRes === 'รอแก้ไข' ? ' selected' : '') + '>รอแก้ไข</option>' +
        '</select>' +
      '</div>' +
      tbl +
    '</div>';
  }

  window.openPmLogModal = function (logId, preAssetId, preMonthKey) {
    var d = PM_STATE.data, cfg = curCfg();
    var assets = d.assets || [];
    if (!assets.length) {
      toast('กรุณาเพิ่มข้อมูล' + cfg.assetNoun + 'ในทะเบียนก่อนครับ');
      return openPmAssetModal();
    }
    var log = logId ? (d.logs || []).filter(function (l) { return l.id === logId; })[0] : null;
    var assetId = log ? log.assetId : (preAssetId || assets[0].id);
    var ast = pmAssetById(assetId);
    var mk = log ? log.monthKey : (preMonthKey || PM_STATE.selMonth || d.thisMonth);
    var pmDate = log ? log.pmDate : d.today;
    var defTech = log ? log.vendorTech : (ast ? ast.vendor : '');
    var defInsp = log ? log.inspector : ((d.people && d.people.reportInspectorName) || '');

    var chkMap = {};
    if (log && Array.isArray(log.checklist)) {
      log.checklist.forEach(function (c) { chkMap[c.key] = c; });
    }
    var chkRows = cfg.checklist.map(function (c) {
      var cur = chkMap[c.key] || { status: 'ปกติ', note: '' };
      return '<tr>' +
        '<td style="font-weight:600">' + esc(c.label) + '</td>' +
        '<td style="width:145px"><select class="input pm-chk-st" data-k="' + esc(c.key) + '" onchange="pmOnChecklistChange()" style="padding:5px 8px;font-size:13px">' +
          ['ปกติ', 'พบข้อบกพร่อง', 'ไม่ได้ตรวจ'].map(function (s) { return '<option' + (cur.status === s ? ' selected' : '') + '>' + s + '</option>'; }).join('') +
        '</select></td>' +
        '<td><input class="input pm-chk-note" data-k="' + esc(c.key) + '" value="' + esc(cur.note || '') + '" placeholder="หมายเหตุ" style="padding:5px 8px;font-size:13px"></td>' +
      '</tr>';
    }).join('');

    window._pmModalDocPayload = null;
    var hasBadInit = log ? (log.overallResult !== 'ปกติ') : false;

    var h = '<h2 style="color:var(--em9);margin-bottom:10px">' + (log ? '✏️ แก้ไขบันทึกการ PM ประจำเดือน' : '📝 บันทึกการ PM ประจำเดือน') + '</h2>' +
      '<input type="hidden" id="pmlId" value="' + esc(log ? log.id : '') + '">' +
      '<div class="grid2" style="gap:10px">' +
        '<label class="field"><span>เลือก' + cfg.assetNoun + ' *</span><select id="pmlAsset" class="input" onchange="pmOnLogAssetChange(this.value)">' +
          assets.map(function (a) { return '<option value="' + esc(a.id) + '"' + (a.id === assetId ? ' selected' : '') + '>' + esc(pmAssetLabel(a)) + '</option>'; }).join('') +
        '</select></label>' +
        '<label class="field"><span>ประจำเดือน / ปี *</span><input id="pmlMonth" type="month" class="input" value="' + esc(mk) + '"></label>' +
        '<label class="field"><span>วันที่เข้าทำ PM *</span><input id="pmlDate" type="date" class="input" value="' + esc(pmDate) + '"></label>' +
        '<label class="field"><span>บริษัท / ช่างผู้ตรวจ PM</span><input id="pmlTech" class="input" value="' + esc(defTech) + '" placeholder="ชื่อบริษัท หรือ ชื่อช่าง"></label>' +
        '<label class="field"><span>ผู้ร่วมตรวจ / ผู้รับรองฝั่งคณะ</span><input id="pmlInsp" class="input" value="' + esc(defInsp) + '" placeholder="ชื่อเจ้าหน้าที่ผู้ตรวจรับงาน"></label>' +
        '<label class="field"><span>สรุปผลการตรวจสอบ *</span><select id="pmlResult" class="input" onchange="pmToggleAutoIssueBox()">' +
          ['ปกติ', 'พบข้อบกพร่อง', 'รอแก้ไข'].map(function (s) { return '<option' + (log && log.overallResult === s ? ' selected' : '') + '>' + s + '</option>'; }).join('') +
        '</select></label>' +
      '</div>' +
      '<div style="margin:8px 0 12px;border:1.5px solid #cbd5e1;border-radius:14px;padding:12px;background:#f8fafc">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px">' +
          '<b style="font-size:14px;color:#065f46">รายการตรวจสอบ (PM Checklist)</b>' +
          '<button type="button" class="btn sm light" onclick="pmMarkAllChecklistOk()">✓ ตั้งค่าปกติทั้งหมด</button>' +
        '</div>' +
        '<table class="tb" style="background:#fff"><thead><tr><th>หัวข้อตรวจสอบ</th><th>สถานะ</th><th>หมายเหตุ</th></tr></thead><tbody>' + chkRows + '</tbody></table>' +
      '</div>' +
      '<label class="field"><span>สรุปรายละเอียด / ข้อเสนอแนะจากช่าง</span><textarea id="pmlNote" class="input" rows="2" placeholder="ระบุสภาพรวมหรือรายการอะไหล่/งานที่ทำเพิ่มเติม">' + esc(log ? log.summaryNote : '') + '</textarea></label>' +
      '<div style="border:1.5px dashed #93c5fd;border-radius:14px;padding:12px;background:#eff6ff;margin-bottom:12px">' +
        '<div style="font-weight:800;font-size:14px;color:#1e40af;margin-bottom:6px">📤 แนบเอกสารรายงานจากบริษัทหลังการ PM (PDF / รูปภาพ / Word)</div>' +
        (log && log.docFileUrl ? '<div style="font-size:12.5px;margin-bottom:6px;color:#065f46">ไฟล์ปัจจุบัน: <b>' + esc(log.docFileName || 'เอกสาร PM') + '</b> (<a href="' + esc(log.docFileUrl) + '" target="_blank">เปิดดู</a>)</div>' : '') +
        '<input type="file" id="pmlFile" accept=".pdf,image/*,.doc,.docx,.xls,.xlsx" onchange="pmHandleLogFileSelect(this)" style="font-size:13.5px">' +
        '<div id="pmlFileInfo" class="muted" style="font-size:12px;margin-top:4px">รองรับ PDF หรือรูปถ่ายรายงานไม่เกิน 8 MB (เก็บถาวรใน Google Drive แยกตามปี)</div>' +
      '</div>' +
      '<div id="pmlAutoIssueBox" class="' + (hasBadInit ? '' : 'hidden') + '" style="border:1.5px solid #fdba74;border-radius:14px;padding:12px;background:#fff7ed;margin-bottom:12px">' +
        '<label style="display:flex;align-items:center;gap:8px;font-weight:800;color:#9a3412;cursor:pointer;margin-bottom:8px">' +
          '<input type="checkbox" id="pmlAutoIssChk" ' + (!log && hasBadInit ? 'checked' : '') + '> 🔧 สร้างรายการติดตามแก้ไขข้อบกพร่องอัตโนมัติในแท็บติดตามปัญหา' +
        '</label>' +
        '<div class="grid2" style="gap:8px">' +
          '<label class="field" style="margin:0"><span>หัวข้อข้อบกพร่อง</span><input id="pmlIssTitle" class="input" placeholder="เช่น เซนเซอร์ประตูลิฟต์หน่วง / ไฟห้องโดยสารดับ"></label>' +
          '<label class="field" style="margin:0"><span>ระดับ &amp; กำหนดแล้วเสร็จ</span><div style="display:flex;gap:6px">' +
            '<select id="pmlIssSev" class="input">' + PM_SEVERITIES.map(function (s) { return '<option' + (s === 'สูง' ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select>' +
            '<input id="pmlIssDue" type="date" class="input" value="">' +
          '</div></label>' +
        '</div>' +
      '</div>' +
      '<div class="row wrap" style="justify-content:flex-end">' +
        '<button type="button" class="btn light" onclick="closeM()">ยกเลิก</button>' +
        '<button type="button" class="btn" onclick="savePmLogForm()">💾 บันทึกการ PM</button>' +
      '</div>';
    pmModal(h);
  };
  window.pmOnLogAssetChange = function (aid) {
    var a = pmAssetById(aid), el = document.getElementById('pmlTech');
    if (a && el && !el.value) el.value = a.vendor || '';
  };
  window.pmMarkAllChecklistOk = function () {
    document.querySelectorAll('.pm-chk-st').forEach(function (s) { s.value = 'ปกติ'; });
    var r = document.getElementById('pmlResult'); if (r) r.value = 'ปกติ';
    pmToggleAutoIssueBox();
  };
  window.pmOnChecklistChange = function () {
    var anyBad = false;
    var badNames = [];
    var cfg = curCfg();
    document.querySelectorAll('.pm-chk-st').forEach(function (s) {
      if (s.value === 'พบข้อบกพร่อง') {
        anyBad = true;
        var k = s.getAttribute('data-k');
        var item = cfg.checklist.filter(function (c) { return c.key === k; })[0];
        if (item) badNames.push(item.short);
      }
    });
    var r = document.getElementById('pmlResult');
    if (r && anyBad && r.value === 'ปกติ') r.value = 'พบข้อบกพร่อง';
    var t = document.getElementById('pmlIssTitle');
    if (t && anyBad && !t.value) t.value = 'พบข้อบกพร่อง: ' + badNames.join(', ');
    pmToggleAutoIssueBox();
  };
  window.pmToggleAutoIssueBox = function () {
    var r = document.getElementById('pmlResult'), box = document.getElementById('pmlAutoIssueBox');
    if (r && box) box.classList.toggle('hidden', r.value === 'ปกติ');
  };
  window.pmHandleLogFileSelect = function (input) {
    var f = input.files && input.files[0];
    if (!f) { window._pmModalDocPayload = null; return; }
    var info = document.getElementById('pmlFileInfo');
    if (info) info.textContent = '⏳ กำลังเตรียมไฟล์: ' + f.name + '...';
    pmReadFileAsPayload(f, function (res) {
      window._pmModalDocPayload = res;
      if (info && res) info.innerHTML = '✅ พร้อมอัปโหลด: <b>' + esc(res.fileName) + '</b>';
    });
  };
  window.savePmLogForm = function () {
    var cfg = curCfg();
    var checklist = [];
    document.querySelectorAll('.pm-chk-st').forEach(function (s) {
      var k = s.getAttribute('data-k');
      var nEl = document.querySelector('.pm-chk-note[data-k="' + k + '"]');
      var meta = cfg.checklist.filter(function (c) { return c.key === k; })[0];
      checklist.push({ key: k, label: meta ? meta.label : k, status: s.value, note: nEl ? nEl.value.trim() : '' });
    });
    var log = {
      id: document.getElementById('pmlId').value,
      category: PM_STATE.category,
      assetId: document.getElementById('pmlAsset').value,
      monthKey: document.getElementById('pmlMonth').value,
      pmDate: document.getElementById('pmlDate').value,
      vendorTech: document.getElementById('pmlTech').value.trim(),
      inspector: document.getElementById('pmlInsp').value.trim(),
      overallResult: document.getElementById('pmlResult').value,
      checklist: checklist,
      summaryNote: document.getElementById('pmlNote').value.trim()
    };
    if (window._pmModalDocPayload) {
      log.docData = window._pmModalDocPayload.fileData;
      log.docFileName = window._pmModalDocPayload.fileName;
      log.docMime = window._pmModalDocPayload.mimeType;
    }
    var autoChk = document.getElementById('pmlAutoIssChk');
    if (log.overallResult !== 'ปกติ' && autoChk && autoChk.checked) {
      var itTitle = (document.getElementById('pmlIssTitle') && document.getElementById('pmlIssTitle').value.trim()) || ('พบข้อบกพร่องจากการ PM (' + pmThaiMonth(log.monthKey) + ')');
      log.autoIssue = {
        title: itTitle,
        detail: log.summaryNote,
        severity: (document.getElementById('pmlIssSev') && document.getElementById('pmlIssSev').value) || 'ปานกลาง',
        dueDate: (document.getElementById('pmlIssDue') && document.getElementById('pmlIssDue').value) || ''
      };
    }
    if (!log.assetId || !log.monthKey) return toast('กรุณาเลือกลิฟต์และเดือน/ปี');
    loading(true, window._pmModalDocPayload ? 'กำลังบันทึกและอัปโหลดเอกสารขึ้น Google Drive...' : 'กำลังบันทึกการ PM...');
    callApi('savePmLog', { pin: PIN, log: log }).then(function () {
      loading(false); closeM(); window._pmModalDocPayload = null;
      toast('บันทึกการ PM เรียบร้อย ✓');
      loadPmData(true);
    }).catch(fail);
  };
  window.delPmLog = function (id) {
    if (!confirm('ยืนยันลบบันทึกการ PM รายการนี้?')) return;
    loading(true, 'กำลังลบ...');
    callApi('deletePmLog', { pin: PIN, logId: id }).then(function () {
      loading(false); toast('ลบบันทึก PM เรียบร้อย'); loadPmData(true);
    }).catch(fail);
  };

  /* ---------- Quick Upload Contractor Report Modal ---------- */
  window.openPmQuickUploadModal = function (logId, preAssetId, preMonthKey) {
    var d = PM_STATE.data, cfg = curCfg();
    var assets = d.assets || [];
    if (!assets.length) {
      toast('กรุณาเพิ่มข้อมูล' + cfg.assetNoun + 'ในทะเบียนก่อนครับ');
      return openPmAssetModal();
    }
    var assetId = preAssetId || assets[0].id;
    var mk = preMonthKey || PM_STATE.selMonth || d.thisMonth;
    window._pmQuickFile = null;
    var h = '<h2 style="color:var(--em9);margin-bottom:8px">📤 อัปโหลดเอกสารรายงานจากบริษัทหลังการ PM</h2>' +
      '<div class="muted" style="font-size:13.5px;margin-bottom:12px">รองรับไฟล์ PDF, รูปถ่ายสแกนรายงาน, Word หรือ Excel — เอกสารจะจัดเก็บแยกตามเดือนและปีใน Google Drive อัตโนมัติ</div>' +
      '<input type="hidden" id="pmuLogId" value="' + esc(logId || '') + '">' +
      '<div class="grid2" style="gap:10px">' +
        '<label class="field"><span>เลือก' + cfg.assetNoun + ' *</span><select id="pmuAsset" class="input">' +
          assets.map(function (a) { return '<option value="' + esc(a.id) + '"' + (a.id === assetId ? ' selected' : '') + '>' + esc(pmAssetLabel(a)) + '</option>'; }).join('') +
        '</select></label>' +
        '<label class="field"><span>เดือน/ปีของรายงาน PM *</span><input id="pmuMonth" type="month" class="input" value="' + esc(mk) + '"></label>' +
        '<label class="field"><span>วันที่ตรวจ (กรณีสร้างรายการใหม่)</span><input id="pmuDate" type="date" class="input" value="' + esc(d.today) + '"></label>' +
        '<label class="field"><span>ผลการ PM ตามรายงาน</span><select id="pmuRes" class="input"><option value="ปกติ">ปกติ</option><option value="พบข้อบกพร่อง">พบข้อบกพร่อง</option><option value="รอแก้ไข">รอแก้ไข</option></select></label>' +
      '</div>' +
      '<label class="field"><span>เลือกไฟล์รายงานจากบริษัท * (ไม่เกิน 8 MB)</span>' +
        '<input type="file" id="pmuFile" class="input" accept=".pdf,image/*,.doc,.docx,.xls,.xlsx" onchange="pmHandleQuickFile(this)" style="padding:10px">' +
      '</label>' +
      '<div id="pmuFileInfo" class="muted" style="font-size:12.5px;margin-bottom:12px">กรุณาเลือกไฟล์ PDF หรือรูปภาพ</div>' +
      '<div class="row wrap" style="justify-content:flex-end">' +
        '<button type="button" class="btn light" onclick="closeM()">ยกเลิก</button>' +
        '<button type="button" class="btn blue" onclick="submitPmQuickUpload()">📤 อัปโหลดเอกสารขึ้นระบบ</button>' +
      '</div>';
    pmModal(h);
  };
  window.pmHandleQuickFile = function (input) {
    var f = input.files && input.files[0];
    if (!f) { window._pmQuickFile = null; return; }
    var info = document.getElementById('pmuFileInfo');
    if (info) info.textContent = '⏳ กำลังเตรียมไฟล์...';
    pmReadFileAsPayload(f, function (res) {
      window._pmQuickFile = res;
      if (info && res) info.innerHTML = '✅ พร้อมอัปโหลด: <b>' + esc(res.fileName) + '</b>';
    });
  };
  window.submitPmQuickUpload = function () {
    if (!window._pmQuickFile) return toast('กรุณาเลือกไฟล์รายงานก่อนครับ');
    var payload = {
      pin: PIN,
      category: PM_STATE.category,
      logId: document.getElementById('pmuLogId').value,
      assetId: document.getElementById('pmuAsset').value,
      monthKey: document.getElementById('pmuMonth').value,
      pmDate: document.getElementById('pmuDate').value,
      overallResult: document.getElementById('pmuRes').value,
      fileData: window._pmQuickFile.fileData,
      fileName: window._pmQuickFile.fileName,
      mimeType: window._pmQuickFile.mimeType
    };
    loading(true, 'กำลังอัปโหลดเอกสารขึ้น Google Drive...');
    callApi('uploadPmDoc', payload).then(function () {
      loading(false); closeM(); window._pmQuickFile = null;
      toast('📤 อัปโหลดรายงาน PM เรียบร้อยแล้ว ✓');
      loadPmData(true);
    }).catch(fail);
  };
  window.openPmDocPreview = function (logId) {
    var l = ((PM_STATE.data && PM_STATE.data.logs) || []).filter(function (x) { return x.id === logId; })[0];
    if (!l || !l.docFileUrl) return toast('ไม่พบไฟล์แนบ');
    var a = pmAssetById(l.assetId);
    var previewUrl = l.docFileId ? ('https://drive.google.com/file/d/' + encodeURIComponent(l.docFileId) + '/preview') : l.docFileUrl;
    var h = '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:10px;padding-right:28px">' +
      '<div><h2 style="margin:0;color:var(--em9);font-size:18px">📄 ' + esc(l.docFileName || 'รายงานผลการ PM') + '</h2>' +
      '<div class="muted" style="font-size:13px">' + esc(a ? pmAssetLabel(a) : l.assetId) + ' • เดือน ' + esc(pmThaiMonth(l.monthKey)) + '</div></div>' +
      '<a class="btn sm blue" href="' + esc(l.docFileUrl) + '" target="_blank">↗ เปิด / ดาวน์โหลดจาก Google Drive</a>' +
    '</div>' +
    '<iframe src="' + esc(previewUrl) + '" style="width:100%;height:66vh;border:1px solid #cbd5e1;border-radius:14px;background:#f8fafc"></iframe>';
    pmModal(h);
  };

  /* ---------- 7. Tab 4: Document Archive by Month & Year + Missing Docs ---------- */
  function renderPmDocsArchive() {
    var d = PM_STATE.data, cfg = curCfg(), f = PM_STATE.filters;
    var yrs = pmYearsList();
    var yrFilter = (f.docYear !== undefined && f.docYear !== null) ? String(f.docYear) : String(PM_STATE.selYear || d.thisYear);
    var alertYr = Number(yrFilter || PM_STATE.selYear || d.thisYear);
    var alerts = pmComputeMissingAlerts(alertYr);

    var docs = (d.logs || []).filter(function (l) {
      if (yrFilter && String(l.yearCE) !== String(yrFilter)) return false;
      if (f.docMonth && String(l.monthNum) !== String(Number(f.docMonth))) return false;
      if (f.docAsset && l.assetId !== f.docAsset) return false;
      if (f.docState === 'HAS_DOC' && !l.docFileUrl) return false;
      if (f.docState === 'NO_DOC' && l.docFileUrl) return false;
      return true;
    });

    // จัดกลุ่มแยกตามเดือน (ปี/เดือน)
    var groups = {};
    docs.forEach(function (l) {
      if (!groups[l.monthKey]) groups[l.monthKey] = [];
      groups[l.monthKey].push(l);
    });
    var monthKeys = Object.keys(groups).sort().reverse();

    var archiveHtml = '';
    if (f.docState !== 'MISSING_ONLY') {
      archiveHtml = monthKeys.length ? monthKeys.map(function (mk) {
        var items = groups[mk];
        return '<div style="border:1.5px solid #e2e8f0;border-radius:16px;padding:12px 14px;margin-bottom:12px;background:#f8fafc">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px">' +
            '<b style="font-size:15px;color:#064e3b">📁 ' + esc(pmThaiMonth(mk)) + ' <span class="muted" style="font-size:12.5px">(' + items.length + ' รายการ)</span></b>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:10px">' +
          items.map(function (l) {
            var a = pmAssetById(l.assetId);
            var hasDoc = !!l.docFileUrl;
            return '<div style="background:#fff;border:1.5px solid ' + (hasDoc ? '#a7f3d0' : '#fde68a') + ';border-radius:14px;padding:10px 12px">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px">' +
                '<b style="color:#0f766e">' + esc(a ? a.code : l.assetId) + '</b>' +
                pmStatusBadge(l.overallResult) +
              '</div>' +
              '<div style="font-size:13px;font-weight:700;color:#1e293b">' + esc(a ? a.name : '-') + '</div>' +
              '<div class="muted" style="font-size:12px;margin:3px 0 8px">ตรวจเมื่อ ' + esc(thaiDate(l.pmDate)) + ' • ช่าง: ' + esc(l.vendorTech || '-') + '</div>' +
              (hasDoc
                ? '<div style="font-size:12px;color:#065f46;margin-bottom:8px;word-break:break-all">📎 ' + esc(l.docFileName || 'PM_Report') + '</div>' +
                  '<div class="row wrap" style="gap:6px"><button type="button" class="btn sm blue" onclick="openPmDocPreview(\'' + esc(l.id) + '\')">👁️ เปิดดูไฟล์</button><button type="button" class="btn sm light" onclick="openPmQuickUploadModal(\'' + esc(l.id) + '\',\'' + esc(l.assetId) + '\',\'' + esc(l.monthKey) + '\')">🔄 เปลี่ยน</button></div>'
                : '<div style="font-size:12px;color:#b45309;font-weight:700;margin-bottom:8px">⏳ ยังไม่อัปโหลดไฟล์รายงานบริษัท</div>' +
                  '<button type="button" class="btn sm orange" onclick="openPmQuickUploadModal(\'' + esc(l.id) + '\',\'' + esc(l.assetId) + '\',\'' + esc(l.monthKey) + '\')">📤 อัปโหลดเอกสาร</button>') +
            '</div>';
          }).join('') + '</div></div>';
      }).join('') : '<div class="muted center" style="padding:26px">ยังไม่มีเอกสารจัดเก็บในปีที่เลือก</div>';
    }

    var missingFiltered = alerts.filter(function (al) {
      if (f.docMonth && String(al.monthNum) !== String(Number(f.docMonth))) return false;
      if (f.docAsset && al.asset.id !== f.docAsset) return false;
      return true;
    });
    var missingBox = '<div class="card" style="border:2px solid #fca5a5;background:#fef2f2;margin-bottom:14px">' +
      '<div class="sec-title"><h3>🔔 เดือนที่ยังไม่ได้รับเอกสาร PM ปี พ.ศ. ' + (alertYr + 543) + ' (' + missingFiltered.length + ' รายการ)</h3></div>' +
      (missingFiltered.length
        ? '<div class="scroll" style="max-height:260px">' + missingFiltered.map(function (al) {
            return '<div class="fire-alert-item ' + (al.kind === 'NO_LOG' ? 'urg' : 'warn') + '" style="background:#fff">' +
              '<div><b>' + esc(al.monthText) + '</b> • ' + esc(al.asset.code) + ' (' + esc(al.asset.name) + ')<div class="muted" style="font-size:12px">' + esc(al.label) + '</div></div>' +
              '<button type="button" class="btn sm blue" onclick="openPmQuickUploadModal(\'' + esc(al.log ? al.log.id : '') + '\',\'' + esc(al.asset.id) + '\',\'' + esc(al.monthKey) + '\')">📤 อัปโหลดรายงาน</button>' +
            '</div>';
          }).join('') + '</div>'
        : '<div style="color:#065f46;font-weight:700">✅ ได้รับเอกสารรายงาน PM ครบตามรอบแล้ว</div>') +
    '</div>';

    return missingBox + '<div class="card">' +
      '<div class="sec-title"><h3>🗂️ คลังจัดเก็บเอกสารย้อนหลังแยกตามเดือนและปี</h3>' +
        '<button type="button" class="btn sm blue" onclick="openPmQuickUploadModal()">📤 อัปโหลดเอกสารใหม่</button>' +
      '</div>' +
      '<div class="row wrap" style="gap:8px;margin-bottom:12px">' +
        '<select class="input" style="width:auto;padding:7px 12px;font-size:14px" onchange="PM_STATE.filters.docYear=this.value;setPmTab(\'docs\')">' +
          '<option value=""' + (yrFilter === '' ? ' selected' : '') + '>ทุกปี (ย้อนหลังทั้งหมด)</option>' +
          yrs.map(function (y) { return '<option value="' + y + '"' + (yrFilter === String(y) ? ' selected' : '') + '>ปี พ.ศ. ' + (y + 543) + '</option>'; }).join('') +
        '</select>' +
        '<select class="input" style="width:auto;padding:7px 12px;font-size:14px" onchange="PM_STATE.filters.docMonth=this.value;setPmTab(\'docs\')">' +
          '<option value="">ทุกเดือน</option>' + THAI_M.map(function (m, i) { return '<option value="' + (i + 1) + '"' + (String(f.docMonth) === String(i + 1) ? ' selected' : '') + '>' + m + '</option>'; }).join('') +
        '</select>' +
        '<select class="input" style="width:auto;max-width:240px;padding:7px 12px;font-size:14px" onchange="PM_STATE.filters.docAsset=this.value;setPmTab(\'docs\')">' +
          '<option value="">ทุก' + cfg.assetNoun + '</option>' + (d.assets || []).map(function (a) { return '<option value="' + esc(a.id) + '"' + (f.docAsset === a.id ? ' selected' : '') + '>' + esc(pmAssetLabel(a)) + '</option>'; }).join('') +
        '</select>' +
        '<select class="input" style="width:auto;padding:7px 12px;font-size:14px" onchange="PM_STATE.filters.docState=this.value;setPmTab(\'docs\')">' +
          '<option value="ALL"' + (f.docState === 'ALL' ? ' selected' : '') + '>แสดงทั้งหมด</option>' +
          '<option value="HAS_DOC"' + (f.docState === 'HAS_DOC' ? ' selected' : '') + '>เฉพาะที่มีไฟล์แนบ</option>' +
          '<option value="NO_DOC"' + (f.docState === 'NO_DOC' ? ' selected' : '') + '>บันทึกแล้วแต่ยังไม่มีไฟล์</option>' +
        '</select>' +
      '</div>' +
      archiveHtml +
    '</div>';
  }

  /* ---------- 8. Tab 5: Defects & Resolution Tracking ---------- */
  function renderPmIssues() {
    var d = PM_STATE.data, cfg = curCfg(), f = PM_STATE.filters;
    var all = d.issues || [];
    var cntPending = all.filter(function (x) { return x.status === 'รอดำเนินการ'; }).length;
    var cntProc = all.filter(function (x) { return x.status === 'แจ้งบริษัทแล้ว' || x.status === 'กำลังแก้ไข'; }).length;
    var cntDone = all.filter(function (x) { return x.status === 'แก้ไขแล้ว'; }).length;

    var rows = all.filter(function (x) {
      if (f.issStatus === 'OPEN' && x.status === 'แก้ไขแล้ว') return false;
      else if (f.issStatus && f.issStatus !== 'OPEN' && f.issStatus !== 'ALL' && x.status !== f.issStatus) return false;
      if (f.issSev && x.severity !== f.issSev) return false;
      if (f.issAsset && x.assetId !== f.issAsset) return false;
      return true;
    });

    var today = d.today || ymd(new Date());
    var tbl = rows.length
      ? '<div class="scroll" style="max-height:520px"><table class="tb"><thead><tr>' +
          '<th>วันที่พบ / รหัส</th><th>' + cfg.assetNoun + '</th><th>ข้อบกพร่อง / รายละเอียด</th><th>ความสำคัญ</th><th>ผู้รับผิดชอบ / กำหนดเสร็จ</th><th>สถานะ &amp; การแก้ไข</th><th>จัดการ</th>' +
        '</tr></thead><tbody>' +
        rows.map(function (it) {
          var a = pmAssetById(it.assetId);
          var over = it.dueDate && it.status !== 'แก้ไขแล้ว' && it.dueDate < today;
          return '<tr>' +
            '<td style="white-space:nowrap"><b>' + esc(thaiDate(it.foundDate)) + '</b><div class="muted" style="font-size:11.5px">' + esc(it.id) + '</div></td>' +
            '<td><b>' + esc(a ? a.code : it.assetId) + '</b><div class="muted" style="font-size:12px">' + esc(a ? a.name : '-') + '</div></td>' +
            '<td><b>' + esc(it.title) + '</b>' + (it.detail ? '<div class="muted" style="font-size:12px">' + esc(it.detail) + '</div>' : '') + '</td>' +
            '<td>' + pmSevBadge(it.severity) + '</td>' +
            '<td style="font-size:12.5px"><div>' + esc(it.assignedTo || '-') + '</div>' +
              (it.dueDate ? '<div style="color:' + (over ? '#dc2626;font-weight:800' : '#64748b') + '">กำหนด: ' + esc(thaiDate(it.dueDate)) + (over ? ' (เกินกำหนด!)' : '') + '</div>' : '') +
            '</td>' +
            '<td>' + pmStatusBadge(it.status) +
              (it.resolvedDate ? '<div class="muted" style="font-size:11.5px">เสร็จ: ' + esc(thaiDate(it.resolvedDate)) + '</div>' : '') +
              (it.resolveNote ? '<div style="font-size:11.5px;color:#065f46">' + esc(it.resolveNote) + '</div>' : '') +
              (it.proofUrl ? '<div><a href="' + esc(it.proofUrl) + '" target="_blank" style="font-size:11.5px;font-weight:700;color:#0284c7">📎 หลักฐานแก้ไข</a></div>' : '') +
            '</td>' +
            '<td style="white-space:nowrap">' +
              '<button type="button" class="btn sm blue" onclick="openPmIssueModal(\'' + esc(it.id) + '\')">✏️ อัปเดตแก้ไข</button> ' +
              '<button type="button" class="btn sm" style="background:#fee2e2;color:#b91c1c" onclick="delPmIssue(\'' + esc(it.id) + '\')">🗑️</button>' +
            '</td></tr>';
        }).join('') + '</tbody></table></div>'
      : '<div class="muted center" style="padding:36px 14px">✅ ไม่พบรายการข้อบกพร่องในหมวดที่เลือก</div>';

    return '<div class="fire-kpis">' +
        '<div class="kpi k-blue"><div class="kpi-row"><div class="kpi-orb" style="background:#0284c7">📋</div><div><div class="l">ข้อบกพร่องทั้งหมด</div><div class="v">' + all.length + '</div></div></div></div>' +
        '<div class="kpi k-orange"><div class="kpi-row"><div class="kpi-orb" style="background:#dc2626">!</div><div><div class="l">รอดำเนินการ</div><div class="v">' + cntPending + '</div></div></div></div>' +
        '<div class="kpi k-teal"><div class="kpi-row"><div class="kpi-orb" style="background:#d97706">⚙️</div><div><div class="l">แจ้งบริษัท / กำลังซ่อม</div><div class="v">' + cntProc + '</div></div></div></div>' +
        '<div class="kpi k-green"><div class="kpi-row"><div class="kpi-orb" style="background:#16a34a">✓</div><div><div class="l">แก้ไขเสร็จแล้ว</div><div class="v">' + cntDone + '</div></div></div></div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="sec-title"><h3>🔧 บันทึกข้อบกพร่อง &amp; ติดตามการแก้ไขปัญหา</h3>' +
          '<button type="button" class="btn sm" onclick="openPmIssueModal()">+ แจ้งข้อบกพร่องใหม่</button>' +
        '</div>' +
        '<div class="row wrap" style="gap:8px;margin-bottom:12px">' +
          '<select class="input" style="width:auto;padding:7px 12px;font-size:14px" onchange="PM_STATE.filters.issStatus=this.value;setPmTab(\'issues\')">' +
            '<option value="OPEN"' + (f.issStatus === 'OPEN' ? ' selected' : '') + '>เฉพาะที่ยังไม่ปิดงาน</option>' +
            '<option value="ALL"' + (f.issStatus === 'ALL' ? ' selected' : '') + '>ทั้งหมด</option>' +
            PM_ISSUE_STATUSES.map(function (s) { return '<option value="' + esc(s) + '"' + (f.issStatus === s ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') +
          '</select>' +
          '<select class="input" style="width:auto;padding:7px 12px;font-size:14px" onchange="PM_STATE.filters.issSev=this.value;setPmTab(\'issues\')">' +
            '<option value="">ทุกระดับความสำคัญ</option>' +
            PM_SEVERITIES.map(function (s) { return '<option value="' + esc(s) + '"' + (f.issSev === s ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') +
          '</select>' +
          '<select class="input" style="width:auto;max-width:240px;padding:7px 12px;font-size:14px" onchange="PM_STATE.filters.issAsset=this.value;setPmTab(\'issues\')">' +
            '<option value="">ทุก' + cfg.assetNoun + '</option>' + (d.assets || []).map(function (a) { return '<option value="' + esc(a.id) + '"' + (f.issAsset === a.id ? ' selected' : '') + '>' + esc(pmAssetLabel(a)) + '</option>'; }).join('') +
          '</select>' +
        '</div>' +
        tbl +
      '</div>';
  }

  window.openPmIssueModal = function (issueId, preAssetId) {
    var d = PM_STATE.data, cfg = curCfg();
    var assets = d.assets || [];
    if (!assets.length) {
      toast('กรุณาเพิ่มข้อมูล' + cfg.assetNoun + 'ในทะเบียนก่อนครับ');
      return openPmAssetModal();
    }
    var it = issueId ? (d.issues || []).filter(function (x) { return x.id === issueId; })[0] : null;
    var assetId = it ? it.assetId : (preAssetId || assets[0].id);
    var ast = pmAssetById(assetId);
    window._pmIssProof = null;

    var h = '<h2 style="color:var(--em9);margin-bottom:10px">' + (it ? '🔧 ติดตาม / อัปเดตการแก้ไขข้อบกพร่อง' : '🔧 บันทึกผลการตรวจสอบและข้อบกพร่อง') + '</h2>' +
      '<input type="hidden" id="pmiId" value="' + esc(it ? it.id : '') + '">' +
      '<input type="hidden" id="pmiLogId" value="' + esc(it ? it.logId : '') + '">' +
      '<div class="grid2" style="gap:10px">' +
        '<label class="field"><span>เลือก' + cfg.assetNoun + ' *</span><select id="pmiAsset" class="input">' +
          assets.map(function (a) { return '<option value="' + esc(a.id) + '"' + (a.id === assetId ? ' selected' : '') + '>' + esc(pmAssetLabel(a)) + '</option>'; }).join('') +
        '</select></label>' +
        '<label class="field"><span>วันที่พบข้อบกพร่อง *</span><input id="pmiFound" type="date" class="input" value="' + esc(it ? it.foundDate : d.today) + '"></label>' +
        '<label class="field"><span>หัวข้อข้อบกพร่อง *</span><input id="pmiTitle" class="input" value="' + esc(it ? it.title : '') + '" placeholder="เช่น เสียงดังผิดปกติขณะจอดชั้น / ปุ่มฉุกเฉินไม่ทำงาน"></label>' +
        '<label class="field"><span>ระดับความสำคัญ</span><select id="pmiSev" class="input">' +
          PM_SEVERITIES.map(function (s) { return '<option' + (((it && it.severity) || 'ปานกลาง') === s ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') +
        '</select></label>' +
      '</div>' +
      '<label class="field"><span>รายละเอียดอาการ / จุดที่พบ</span><textarea id="pmiDetail" class="input" rows="2">' + esc(it ? it.detail : '') + '</textarea></label>' +
      '<div style="border:1.5px solid #bbf7d0;border-radius:14px;padding:12px;background:#f0fdf4;margin-bottom:12px">' +
        '<div style="font-weight:800;font-size:14px;color:#065f46;margin-bottom:8px">🛠️ ติดตามการแก้ไขปัญหา</div>' +
        '<div class="grid2" style="gap:10px">' +
          '<label class="field" style="margin:0"><span>สถานะการแก้ไข</span><select id="pmiStatus" class="input">' +
            PM_ISSUE_STATUSES.map(function (s) { return '<option' + (it && it.status === s ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') +
          '</select></label>' +
          '<label class="field" style="margin:0"><span>ผู้รับผิดชอบ / บริษัทผู้แก้ไข</span><input id="pmiAssign" class="input" value="' + esc(it ? it.assignedTo : (ast ? ast.vendor : '')) + '"></label>' +
          '<label class="field" style="margin:0"><span>กำหนดแล้วเสร็จ</span><input id="pmiDue" type="date" class="input" value="' + esc(it ? it.dueDate : '') + '"></label>' +
          '<label class="field" style="margin:0"><span>วันที่แก้ไขเสร็จจริง</span><input id="pmiResolved" type="date" class="input" value="' + esc(it ? it.resolvedDate : '') + '"></label>' +
        '</div>' +
        '<label class="field" style="margin-top:8px"><span>บันทึกผลการแก้ไข / อะไหล่ที่เปลี่ยน</span><textarea id="pmiResolveNote" class="input" rows="2" placeholder="ระบุผลการซ่อมบำรุงหลังแก้ไขเสร็จ">' + esc(it ? it.resolveNote : '') + '</textarea></label>' +
        '<label class="field" style="margin:0"><span>แนบหลักฐานการแก้ไข (ภาพ/PDF)</span>' +
          (it && it.proofUrl ? '<div style="font-size:12px;margin-bottom:4px"><a href="' + esc(it.proofUrl) + '" target="_blank">📎 ดูหลักฐานเดิมที่แนบไว้</a></div>' : '') +
          '<input type="file" accept=".pdf,image/*" onchange="pmHandleIssueProof(this)" style="font-size:13px">' +
          '<div id="pmiProofInfo" class="muted" style="font-size:12px"></div>' +
        '</label>' +
      '</div>' +
      '<div class="row wrap" style="justify-content:flex-end">' +
        '<button type="button" class="btn light" onclick="closeM()">ยกเลิก</button>' +
        '<button type="button" class="btn" onclick="savePmIssueForm()">💾 บันทึกข้อมูล</button>' +
      '</div>';
    pmModal(h);
  };
  window.pmHandleIssueProof = function (input) {
    var f = input.files && input.files[0];
    if (!f) { window._pmIssProof = null; return; }
    var info = document.getElementById('pmiProofInfo');
    if (info) info.textContent = '⏳ กำลังเตรียมไฟล์...';
    pmReadFileAsPayload(f, function (res) {
      window._pmIssProof = res;
      if (info && res) info.innerHTML = '✅ พร้อมแนบไฟล์: <b>' + esc(res.fileName) + '</b>';
    });
  };
  window.savePmIssueForm = function () {
    var obj = {
      id: document.getElementById('pmiId').value,
      logId: document.getElementById('pmiLogId').value,
      category: PM_STATE.category,
      assetId: document.getElementById('pmiAsset').value,
      foundDate: document.getElementById('pmiFound').value,
      title: document.getElementById('pmiTitle').value.trim(),
      severity: document.getElementById('pmiSev').value,
      detail: document.getElementById('pmiDetail').value.trim(),
      status: document.getElementById('pmiStatus').value,
      assignedTo: document.getElementById('pmiAssign').value.trim(),
      dueDate: document.getElementById('pmiDue').value,
      resolvedDate: document.getElementById('pmiResolved').value,
      resolveNote: document.getElementById('pmiResolveNote').value.trim()
    };
    if (window._pmIssProof) {
      obj.proofData = window._pmIssProof.fileData;
      obj.proofFileName = window._pmIssProof.fileName;
    }
    if (!obj.title) return toast('กรุณากรอกหัวข้อข้อบกพร่อง');
    loading(true, 'กำลังบันทึกข้อบกพร่อง...');
    callApi('savePmIssue', { pin: PIN, issue: obj }).then(function () {
      loading(false); closeM(); window._pmIssProof = null;
      toast('บันทึกข้อมูลเรียบร้อย ✓');
      loadPmData(true);
    }).catch(fail);
  };
  window.delPmIssue = function (id) {
    if (!confirm('ยืนยันลบรายการข้อบกพร่องนี้?')) return;
    loading(true, 'กำลังลบ...');
    callApi('deletePmIssue', { pin: PIN, issueId: id }).then(function () {
      loading(false); toast('ลบรายการเรียบร้อย'); loadPmData(true);
    }).catch(fail);
  };

  /* ---------- 9. Tab 6: Monthly & Annual Reports + Excel/PDF Export (Green Office) ---------- */
  function buildPmMonthlyReportHtml(mk, assetFilterId) {
    var d = PM_STATE.data, cfg = curCfg();
    var set = (A && A.settings) || {};
    var org = set.ORG_NAME || 'คณะอุตสาหกรรมเกษตร';
    var assets = (d.assets || []).filter(function (a) { return !assetFilterId || a.id === assetFilterId; });
    var logsMap = {};
    (d.logs || []).forEach(function (l) {
      if (l.monthKey === mk && !logsMap[l.assetId]) logsMap[l.assetId] = l;
    });
    var monthIssues = (d.issues || []).filter(function (x) {
      if (assetFilterId && x.assetId !== assetFilterId) return false;
      return x.monthKey === mk || String(x.foundDate || '').substring(0, 7) === mk;
    });

    var done = 0, docs = 0, bad = 0;
    assets.forEach(function (a) {
      var l = logsMap[a.id];
      if (l) { done++; if (l.docFileUrl) docs++; if (l.overallResult !== 'ปกติ') bad++; }
    });
    var sym = function (v) {
      if (!v) return '<span style="color:#94a3b8">-</span>';
      if (v === 'ปกติ') return '<span style="color:#065f46;font-weight:800">✓</span>';
      if (v === 'พบข้อบกพร่อง') return '<span style="color:#dc2626;font-weight:800">✗</span>';
      return '<span style="color:#64748b">-</span>';
    };

    var rowsHtml = assets.length ? assets.map(function (a, i) {
      var l = logsMap[a.id];
      var chkObj = {};
      if (l && Array.isArray(l.checklist)) l.checklist.forEach(function (c) { chkObj[c.key] = c.status; });
      return '<tr>' +
        '<td style="text-align:center">' + (i + 1) + '</td>' +
        '<td style="text-align:center;font-weight:700">' + esc(a.code) + '</td>' +
        '<td><b>' + esc(a.name) + '</b><div style="font-size:11px;color:#475569">' + esc(pmBName(a.buildingId)) + (a.location ? ' • ' + esc(a.location) : '') + '</div></td>' +
        '<td style="text-align:center">' + (l ? esc(thaiDate(l.pmDate)) : '<span style="color:#dc2626">ยังไม่บันทึก</span>') + '</td>' +
        '<td>' + esc((l && l.vendorTech) || a.vendor || '-') + '</td>' +
        cfg.checklist.map(function (c) { return '<td style="text-align:center">' + sym(chkObj[c.key]) + '</td>'; }).join('') +
        '<td style="text-align:center;font-weight:700;color:' + (l ? (l.overallResult === 'ปกติ' ? '#065f46' : '#b91c1c') : '#64748b') + '">' + esc(l ? l.overallResult : 'รอตรวจ') + '</td>' +
        '<td style="text-align:center">' + (l && l.docFileUrl ? '<span style="color:#065f46;font-weight:700">✓ มีเอกสาร</span>' : '<span style="color:#dc2626">ค้างรับไฟล์</span>') + '</td>' +
      '</tr>';
    }).join('') : '<tr><td colspan="' + (7 + cfg.checklist.length) + '" style="text-align:center;padding:16px">ไม่มีรายการในทะเบียน</td></tr>';

    var issTbl = '<div style="font-weight:800;font-size:13.5px;margin:12px 0 6px">สรุปข้อบกพร่องและการติดตามแก้ไขประจำเดือน</div>' +
      '<table><thead><tr><th style="width:42px">ลำดับ</th><th>รหัส' + cfg.assetNoun + '</th><th>หัวข้อข้อบกพร่อง</th><th>ระดับ</th><th>สถานะ</th><th>วันที่/ผลการแก้ไข</th></tr></thead><tbody>' +
      (monthIssues.length ? monthIssues.map(function (x, i) {
        var a = pmAssetById(x.assetId);
        return '<tr><td style="text-align:center">' + (i + 1) + '</td><td style="text-align:center;font-weight:700">' + esc(a ? a.code : x.assetId) + '</td><td>' + esc(x.title) + '</td><td style="text-align:center">' + esc(x.severity) + '</td><td style="text-align:center;font-weight:700">' + esc(x.status) + '</td><td>' + esc((x.resolvedDate ? thaiDate(x.resolvedDate) + ' ' : '') + (x.resolveNote || '-')) + '</td></tr>';
      }).join('') : '<tr><td colspan="6" style="text-align:center;color:#065f46">ไม่พบข้อบกพร่องในเดือนนี้ ✓</td></tr>') +
      '</tbody></table>';

    var signHtml = '<table style="width:100%;margin-top:22px;border:0"><tr>' +
      '<td style="width:50%;border:0;text-align:center;line-height:1.7">ลงชื่อ..................................................ผู้ตรวจรับ / จัดทำรายงาน<br>(' + esc(set.REPORT_INSPECTOR_NAME || '............................................') + ')<br>' + (set.REPORT_INSPECTOR_POSITION ? esc(set.REPORT_INSPECTOR_POSITION) + '<br>' : '') + 'วันที่ ' + esc(thaiDate(d.today)) + '</td>' +
      '<td style="width:50%;border:0;text-align:center;line-height:1.7">ลงชื่อ..................................................ผู้ทวนสอบ (Green Office)<br>(' + esc(set.VERIFIER_NAME || '............................................') + ')<br>' + (set.VERIFIER_POSITION ? esc(set.VERIFIER_POSITION) + '<br>' : '') + 'วันที่ .......................................</td>' +
    '</tr></table>';

    return '<div class="paper" style="box-shadow:none;border:0;padding:8px 10px;font-family:Sarabun,sans-serif">' +
      '<div style="text-align:right;font-size:11.5px;font-weight:700;color:#475569">เอกสารประกอบการตรวจประเมินสำนักงานสีเขียว (Green Office)</div>' +
      '<div style="text-align:center;margin:4px 0 10px"><div style="font-size:17px;font-weight:800">รายงานสรุปการบำรุงรักษาเชิงป้องกัน (PM) ' + esc(cfg.assetNoun) + ' ประจำเดือน</div>' +
        '<div style="font-size:14.5px;font-weight:700">' + esc(org) + ' มหาวิทยาลัยเกษตรศาสตร์ • ประจำเดือน ' + esc(pmThaiMonth(mk)) + '</div></div>' +
      '<div style="border-top:1.5px solid #0f172a;border-bottom:1px solid #64748b;padding:6px 4px;margin-bottom:10px;font-size:13px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px">' +
        '<span><b>หมวดอุปกรณ์:</b> ' + esc(cfg.label) + '</span>' +
        '<span><b>สรุป:</b> ทั้งหมด <b>' + assets.length + '</b> ตัว • ทำ PM แล้ว <b>' + done + '</b> • แนบเอกสารบริษัท <b>' + docs + '</b> • พบข้อบกพร่อง <b>' + bad + '</b></span>' +
      '</div>' +
      '<table style="font-size:12px"><thead><tr><th rowspan="2" style="width:36px">ลำดับ</th><th rowspan="2">รหัส</th><th rowspan="2">ชื่อ / อาคาร / ตำแหน่ง</th><th rowspan="2">วันที่ทำ PM</th><th rowspan="2">บริษัทผู้ดูแล</th><th colspan="' + cfg.checklist.length + '">หัวข้อการตรวจสอบ</th><th rowspan="2">ผลสรุป</th><th rowspan="2">รายงานบริษัท</th></tr>' +
      '<tr>' + cfg.checklist.map(function (c) { return '<th style="font-size:11px">' + esc(c.short) + '</th>'; }).join('') + '</tr></thead><tbody>' + rowsHtml + '</tbody></table>' +
      '<div style="font-size:11.5px;color:#334155;margin-top:6px"><b>หมายเหตุสัญลักษณ์:</b> ✓ = ปกติ • ✗ = พบข้อบกพร่อง • - = ไม่ได้ตรวจ/รอตรวจ</div>' +
      issTbl + signHtml + '</div>';
  }

  function buildPmAnnualReportHtml(yrCE, assetFilterId) {
    var d = PM_STATE.data, cfg = curCfg();
    var set = (A && A.settings) || {};
    var org = set.ORG_NAME || 'คณะอุตสาหกรรมเกษตร';
    var assets = (d.assets || []).filter(function (a) { return !assetFilterId || a.id === assetFilterId; });
    var logsMap = {};
    (d.logs || []).forEach(function (l) {
      if (Number(l.yearCE) === Number(yrCE)) logsMap[l.assetId + '|' + l.monthNum] = l;
    });
    var yrIssues = (d.issues || []).filter(function (x) {
      if (assetFilterId && x.assetId !== assetFilterId) return false;
      return String(x.monthKey || x.foundDate || '').indexOf(yrCE + '-') === 0;
    });
    var totalExp = 0, totalDone = 0, totalDocs = 0;
    assets.forEach(function (a) {
      var exp = pmExpectedMonthsForYear(a.pmCycle || 'MONTHLY', Number(yrCE), d.today);
      totalExp += exp.length;
      for (var m = 1; m <= 12; m++) {
        var l = logsMap[a.id + '|' + m];
        if (l) { totalDone++; if (l.docFileUrl) totalDocs++; }
      }
    });
    var resolvedYr = yrIssues.filter(function (x) { return x.status === 'แก้ไขแล้ว'; }).length;

    var matrixRows = assets.length ? assets.map(function (a, i) {
      var cells = '', cntDone = 0, cntDoc = 0;
      for (var m = 1; m <= 12; m++) {
        var l = logsMap[a.id + '|' + m];
        var exp = pmExpectedMonthsForYear(a.pmCycle || 'MONTHLY', Number(yrCE), d.today).indexOf(m) >= 0;
        if (l) {
          cntDone++; if (l.docFileUrl) cntDoc++;
          var sym = (l.overallResult === 'ปกติ' ? '✓' : '!') + (l.docFileUrl ? '📄' : '');
          cells += '<td style="text-align:center;font-weight:700;background:' + (l.overallResult === 'ปกติ' ? (l.docFileUrl ? '#dcfce7' : '#e0f2fe') : '#ffedd5') + '">' + sym + '</td>';
        } else if (exp && a.status !== 'ปิดปรับปรุง/งดใช้ชั่วคราว') {
          cells += '<td style="text-align:center;color:#dc2626;background:#fef2f2;font-weight:700">✗</td>';
        } else {
          cells += '<td style="text-align:center;color:#94a3b8">-</td>';
        }
      }
      return '<tr><td style="text-align:center">' + (i + 1) + '</td><td style="font-weight:700">' + esc(a.code) + '</td><td>' + esc(a.name) + ' (' + esc(pmBName(a.buildingId)) + ')</td>' + cells + '<td style="text-align:center;font-weight:700">' + cntDone + '/' + cntDoc + '</td></tr>';
    }).join('') : '<tr><td colspan="16" style="text-align:center;padding:16px">ไม่มีข้อมูลในทะเบียน</td></tr>';

    var issTbl = '<div style="font-weight:800;font-size:13.5px;margin:12px 0 6px">สรุปข้อบกพร่องและการแก้ไขตลอดปี พ.ศ. ' + (Number(yrCE) + 543) + ' (' + yrIssues.length + ' รายการ • แก้ไขแล้ว ' + resolvedYr + ')</div>' +
      '<table><thead><tr><th>ลำดับ</th><th>วันที่พบ</th><th>รหัส' + cfg.assetNoun + '</th><th>หัวข้อข้อบกพร่อง</th><th>สถานะ</th><th>รายละเอียดการแก้ไข</th></tr></thead><tbody>' +
      (yrIssues.length ? yrIssues.map(function (x, i) {
        var a = pmAssetById(x.assetId);
        return '<tr><td style="text-align:center">' + (i + 1) + '</td><td style="text-align:center">' + esc(thaiDate(x.foundDate)) + '</td><td style="text-align:center;font-weight:700">' + esc(a ? a.code : x.assetId) + '</td><td>' + esc(x.title) + '</td><td style="text-align:center;font-weight:700">' + esc(x.status) + '</td><td>' + esc(x.resolveNote || '-') + '</td></tr>';
      }).join('') : '<tr><td colspan="6" style="text-align:center;color:#065f46">ไม่พบข้อบกพร่องในปีนี้ ✓</td></tr>') + '</tbody></table>';

    var signHtml = '<table style="width:100%;margin-top:20px;border:0"><tr>' +
      '<td style="width:50%;border:0;text-align:center;line-height:1.7">ลงชื่อ..................................................ผู้จัดทำรายงาน<br>(' + esc(set.REPORT_INSPECTOR_NAME || '............................................') + ')<br>วันที่ ' + esc(thaiDate(d.today)) + '</td>' +
      '<td style="width:50%;border:0;text-align:center;line-height:1.7">ลงชื่อ..................................................ผู้ทวนสอบ (Green Office)<br>(' + esc(set.VERIFIER_NAME || '............................................') + ')<br>วันที่ .......................................</td>' +
    '</tr></table>';

    return '<div class="paper" style="box-shadow:none;border:0;padding:8px 10px;max-width:1080px;font-family:Sarabun,sans-serif">' +
      '<div style="text-align:right;font-size:11.5px;font-weight:700;color:#475569">เอกสารสรุปประจำปี • สำนักงานสีเขียว (Green Office)</div>' +
      '<div style="text-align:center;margin:4px 0 10px"><div style="font-size:17px;font-weight:800">รายงานสรุปผลการบำรุงรักษาเชิงป้องกัน (PM) ' + esc(cfg.assetNoun) + ' ประจำปี พ.ศ. ' + (Number(yrCE) + 543) + '</div>' +
        '<div style="font-size:14.5px;font-weight:700">' + esc(org) + ' มหาวิทยาลัยเกษตรศาสตร์</div></div>' +
      '<div style="border-top:1.5px solid #0f172a;border-bottom:1px solid #64748b;padding:6px 4px;margin-bottom:10px;font-size:13px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px">' +
        '<span><b>รอบตามแผนที่ถึงกำหนด:</b> ' + totalExp + ' ครั้ง</span>' +
        '<span><b>บันทึก PM แล้ว:</b> ' + totalDone + ' ครั้ง (' + (totalExp ? Math.round(totalDone * 100 / totalExp) : 0) + '%)</span>' +
        '<span><b>แนบรายงานบริษัทแล้ว:</b> ' + totalDocs + ' ฉบับ (' + (totalExp ? Math.round(totalDocs * 100 / totalExp) : 0) + '%)</span>' +
        '<span><b>ข้อบกพร่องแก้ไขแล้ว:</b> ' + resolvedYr + ' / ' + yrIssues.length + '</span>' +
      '</div>' +
      '<table style="font-size:11.5px"><thead><tr><th>ลำดับ</th><th>รหัส</th><th>ชื่อ' + cfg.assetNoun + ' / อาคาร</th>' +
        SHORT_M.map(function (m) { return '<th>' + m + '</th>'; }).join('') +
        '<th>PM/เอกสาร</th></tr></thead><tbody>' + matrixRows + '</tbody></table>' +
      '<div style="font-size:11.5px;color:#334155;margin-top:6px"><b>สัญลักษณ์:</b> ✓📄 = PM ปกติ+มีไฟล์ • ✓ = บันทึก PM (ยังไม่มีไฟล์) • ! = พบข้อบกพร่อง • ✗ = ยังไม่ได้รับเอกสาร PM</div>' +
      issTbl + signHtml + '</div>';
  }

  function renderPmReports() {
    var d = PM_STATE.data, cfg = curCfg(), f = PM_STATE.filters;
    var isAnnual = PM_STATE.reportMode === 'year';
    var mk = PM_STATE.selMonth || d.thisMonth;
    var yrCE = Number(PM_STATE.selYear || d.thisYear);
    var yrs = pmYearsList();
    var previewHtml = isAnnual ? buildPmAnnualReportHtml(yrCE, f.repAsset) : buildPmMonthlyReportHtml(mk, f.repAsset);

    return '<div class="card" style="margin-bottom:14px">' +
      '<div class="sec-title"><h3>📄 รายงานสรุปประจำเดือน / ประจำปี &amp; Export Green Office</h3>' +
        '<div class="row wrap" style="gap:6px">' +
          '<button type="button" class="btn sm ' + (!isAnnual ? '' : 'light') + '" onclick="PM_STATE.reportMode=\'month\';setPmTab(\'reports\')">📅 รายงานประจำเดือน</button>' +
          '<button type="button" class="btn sm ' + (isAnnual ? '' : 'light') + '" onclick="PM_STATE.reportMode=\'year\';setPmTab(\'reports\')">📆 รายงานประจำปี</button>' +
        '</div>' +
      '</div>' +
      '<div class="row wrap" style="gap:10px;background:#f8fafc;padding:12px;border-radius:14px;border:1px solid #e2e8f0;margin-bottom:12px">' +
        (isAnnual
          ? '<label style="font-size:13.5px;font-weight:700">เลือกปี พ.ศ.: <select class="input" style="width:auto;padding:6px 10px;font-size:14px" onchange="PM_STATE.selYear=this.value;setPmTab(\'reports\')">' + yrs.map(function (y) { return '<option value="' + y + '"' + (y === yrCE ? ' selected' : '') + '>พ.ศ. ' + (y + 543) + '</option>'; }).join('') + '</select></label>'
          : '<label style="font-size:13.5px;font-weight:700">เลือกเดือน/ปี: <input type="month" class="input" style="width:auto;padding:6px 10px;font-size:14px" value="' + esc(mk) + '" onchange="PM_STATE.selMonth=this.value;setPmTab(\'reports\')"></label>') +
        '<label style="font-size:13.5px;font-weight:700">เลือกลิฟต์: <select class="input" style="width:auto;max-width:250px;padding:6px 10px;font-size:14px" onchange="PM_STATE.filters.repAsset=this.value;setPmTab(\'reports\')">' +
          '<option value="">ทุกตัว (ทั้งหมด)</option>' + (d.assets || []).map(function (a) { return '<option value="' + esc(a.id) + '"' + (f.repAsset === a.id ? ' selected' : '') + '>' + esc(pmAssetLabel(a)) + '</option>'; }).join('') +
        '</select></label>' +
      '</div>' +
      '<div class="row wrap" style="gap:8px">' +
        '<button type="button" class="btn sm blue" onclick="exportPmPdf()">🖨️ Export PDF / พิมพ์ (A4)</button>' +
        '<button type="button" class="btn sm" onclick="exportPmExcel()">📊 Export Excel (.xls)</button>' +
        '<button type="button" class="btn sm light" onclick="exportPmCsv()">📄 Export CSV (.csv)</button>' +
      '</div>' +
    '</div>' +
    '<div class="card" style="overflow-x:auto">' + previewHtml + '</div>';
  }

  window.exportPmPdf = function () {
    var d = PM_STATE.data, cfg = curCfg(), f = PM_STATE.filters;
    var isAnnual = PM_STATE.reportMode === 'year';
    var mk = PM_STATE.selMonth || d.thisMonth;
    var yrCE = Number(PM_STATE.selYear || d.thisYear);
    var html = isAnnual ? buildPmAnnualReportHtml(yrCE, f.repAsset) : buildPmMonthlyReportHtml(mk, f.repAsset);
    pmOpenPrint(cfg.docPrefix + '_' + (isAnnual ? yrCE : mk), html, isAnnual);
  };
  window.exportPmExcel = function () {
    var d = PM_STATE.data, cfg = curCfg(), f = PM_STATE.filters;
    var isAnnual = PM_STATE.reportMode === 'year';
    var mk = PM_STATE.selMonth || d.thisMonth;
    var yrCE = Number(PM_STATE.selYear || d.thisYear);
    var html = isAnnual ? buildPmAnnualReportHtml(yrCE, f.repAsset) : buildPmMonthlyReportHtml(mk, f.repAsset);
    var doc = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"><style>body{font-family:Sarabun,sans-serif}table{border-collapse:collapse}th,td{border:1px solid #334155;padding:5px}</style></head><body>' + html + '</body></html>';
    downloadBlob(cfg.docPrefix + '_' + (isAnnual ? 'Annual_' + (yrCE + 543) : mk) + '.xls', 'application/vnd.ms-excel;charset=utf-8;', doc);
    toast('📊 ดาวน์โหลดไฟล์ Excel เรียบร้อยแล้ว');
  };
  window.exportPmCsv = function () {
    var d = PM_STATE.data, cfg = curCfg(), f = PM_STATE.filters;
    var isAnnual = PM_STATE.reportMode === 'year';
    var mk = PM_STATE.selMonth || d.thisMonth;
    var yrCE = Number(PM_STATE.selYear || d.thisYear);
    var assets = (d.assets || []).filter(function (a) { return !f.repAsset || a.id === f.repAsset; });
    var lines = [];
    if (isAnnual) {
      lines.push(['รหัส', 'ชื่อ', 'อาคาร'].concat(SHORT_M).join(','));
      var lm = {};
      (d.logs || []).forEach(function (l) { if (Number(l.yearCE) === yrCE) lm[l.assetId + '|' + l.monthNum] = l; });
      assets.forEach(function (a) {
        var r = [a.code, a.name, pmBName(a.buildingId)];
        for (var m = 1; m <= 12; m++) {
          var l = lm[a.id + '|' + m];
          r.push(l ? (l.overallResult + (l.docFileUrl ? '+เอกสาร' : '(รอไฟล์)')) : 'ค้างรับ');
        }
        var safeC = (typeof safeSpreadsheetCell === 'function') ? safeSpreadsheetCell : function (x) { return String(x == null ? '' : x); };
        lines.push(r.map(function (v) { return '"' + safeC(v).replace(/"/g, '""') + '"'; }).join(','));
      });
    } else {
      lines.push(['รหัส', 'ชื่อ', 'อาคาร', 'วันที่ทำ PM', 'บริษัทผู้ตรวจ', 'ผลสรุป', 'เอกสารบริษัท', 'หมายเหตุ'].join(','));
      var lmap = {};
      (d.logs || []).forEach(function (l) { if (l.monthKey === mk && !lmap[l.assetId]) lmap[l.assetId] = l; });
      assets.forEach(function (a) {
        var l = lmap[a.id];
        var r = [a.code, a.name, pmBName(a.buildingId), l ? l.pmDate : '', l ? (l.vendorTech || a.vendor) : a.vendor, l ? l.overallResult : 'ยังไม่ตรวจ', l && l.docFileUrl ? (l.docFileName || 'มีเอกสาร') : 'ค้างรับ', l ? l.summaryNote : ''];
        var safeC = (typeof safeSpreadsheetCell === 'function') ? safeSpreadsheetCell : function (x) { return String(x == null ? '' : x); };
        lines.push(r.map(function (v) { return '"' + safeC(v).replace(/"/g, '""') + '"'; }).join(','));
      });
    }
    downloadBlob(cfg.docPrefix + '_' + (isAnnual ? 'Annual_' + (yrCE + 543) : mk) + '.csv', 'text/csv;charset=utf-8;', lines.join('\r\n'));
    toast('📄 ดาวน์โหลดไฟล์ CSV เรียบร้อยแล้ว');
  };
})();
