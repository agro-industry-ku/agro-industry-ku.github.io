/* ==========================================================================
 * ระบบทะเบียนเครื่องปรับอากาศ (Air Conditioner Asset Registry)
 * แหล่งข้อมูลกลางของเครื่องปรับอากาศทุกเครื่องในคณะ เชื่อมโยงทุกประวัติด้วย AC_Code
 * รองรับ: ทะเบียนกลาง, รายละเอียด 7 แท็บ, นำเข้า/ส่งออก Excel, PM/ล้าง/ซ่อม/เปลี่ยน,
 *       เปรียบเทียบก่อน-หลังอัตโนมัติ, คำนวณพลังงาน & รายงาน Green Office, Audit Log
 * ========================================================================== */
(function () {
  'use strict';

  var AC_TYPES = [
    'Split Type (ติดผนัง)',
    'Cassette Type (4 ทิศทาง)',
    'Ceiling / Duct (แขวนใต้ฝ้า)',
    'Floor Standing (ตั้งพื้น)',
    'VRF / VRV System',
    'Chiller / Precision AC',
    'อื่นๆ'
  ];
  var AC_STATUSES = [
    'ใช้งานปกติ',
    'รอซ่อม/พบปัญหา',
    'งดใช้งาน',
    'ปลดระวาง/เปลี่ยนเครื่องแล้ว'
  ];
  var AC_REFRIGERANTS = [
    { name: 'R-32', gwp: 675, note: 'สารทำความเย็นยุคใหม่ ค่า GWP ต่ำ (เป็นมิตรต่อสิ่งแวดล้อม/ไม่ทำลายโอโซน)' },
    { name: 'R-410A', gwp: 2088, note: 'ไม่ทำลายชั้นโอโซน (ODP=0) แต่มีค่า GWP ปานกลาง-สูง' },
    { name: 'R-22', gwp: 1810, note: 'สาร HCFC (มีผลทำลายโอโซน — เป้าหมายทยอยเปลี่ยนตามเกณฑ์ Green Office)' },
    { name: 'R-134a', gwp: 1430, note: 'สาร HFC (ODP=0)' },
    { name: 'R-290', gwp: 3, note: 'สารทำความเย็นธรรมชาติ GWP ต่ำมาก' },
    { name: 'อื่นๆ', gwp: '', note: '' }
  ];

  var AC_STATE = window.AC_STATE = {
    tab: 'registry', // registry | detail | activities | tickets | compare | energy | aiPlan
    detailCode: '',
    detailTab: 'general', // general | tech | pm | repair | beforeAfter | energy | docs
    data: null,
    filters: {
      q: '', b: '', fl: '', inv: '', ref: '', st: '',
      actType: '', actCode: '', actMonth: '', actStatus: '', actB: '',
      repBuilding: '',
      ticketStatus: 'รอตรวจสอบ', ticketQ: '',
      aiBuilding: '', aiYear: '', aiAgeGroup: 'ALL'
    },
    ticketExtraCodes: {},
    aiPlanResult: null,
    sort: { key: '', dir: 1 },
    chartOpen: true,
    chartType: 'bar',      // bar | hbar | doughnut | line
    chartDim: 'YEAR',      // BUILDING | YEAR | AGE | BTU
    chartMetric: 'COUNT',  // COUNT | COST
    simBefore: '',
    simAfter: ''
  };
  var AC_OVERVIEW_CHART = null;

  /* ---------- Helpers ---------- */
  function acCacheKey() { return 'go_cache_ac_v1'; }
  function acNormCode(s) { return String(s || '').trim().toUpperCase().replace(/\s+/g, ''); }
  function acModal(html) {
    document.getElementById('mBody').innerHTML = html;
    document.getElementById('mBg').classList.remove('hidden');
  }
  function acBName(bid) {
    if (!bid) return '-';
    var bs = (AC_STATE.data && AC_STATE.data.buildings) || (A && A.buildings) || [];
    var hit = bs.filter(function (b) { return b.id === bid; })[0];
    return hit ? hit.name : bid;
  }
  function acByCode(code) {
    var c = acNormCode(code);
    return ((AC_STATE.data && AC_STATE.data.assets) || []).filter(function (a) { return a.acCode === c; })[0] || null;
  }
  function acFloorOpts(bid, sel) {
    var fm = (AC_STATE.data && AC_STATE.data.floorsMap) || {};
    var arr = (bid && fm[bid] && fm[bid].length) ? fm[bid].slice() : ['ชั้น 1', 'ชั้น 2', 'ชั้น 3', 'ชั้น 4', 'ชั้น 5', 'ชั้น 6', 'ชั้น 7'];
    if (sel && arr.indexOf(sel) < 0) arr.unshift(sel);
    return '<option value="">— เลือกชั้น —</option>' + arr.map(function (f) {
      return '<option value="' + esc(f) + '"' + (f === sel ? ' selected' : '') + '>' + esc(f) + '</option>';
    }).join('');
  }
  function acDeptOpts(sel) {
    var list = (AC_STATE.data && AC_STATE.data.departments) || ['สำนักเลขานุการ'];
    var found = false;
    var h = '<option value="">— ไม่ระบุ / ส่วนกลาง —</option>' + list.map(function (x) {
      if (x === sel) found = true;
      return '<option value="' + esc(x) + '"' + (x === sel ? ' selected' : '') + '>' + esc(x) + '</option>';
    }).join('');
    if (sel && !found) h += '<option value="' + esc(sel) + '" selected>' + esc(sel) + '</option>';
    return h;
  }
  function acSuggestCode(bid, room) {
    var b = String(bid || 'B1').toUpperCase().replace(/[^A-Z0-9]/g, '');
    var rm = String(room || '').replace(/[^0-9A-Za-z]/g, '').substring(0, 4);
    var prefix = 'AC-' + b + '-' + (rm ? rm + '-' : '');
    var maxN = 0;
    ((AC_STATE.data && AC_STATE.data.assets) || []).forEach(function (a) {
      if (a.acCode.indexOf(prefix) === 0) {
        var n = parseInt(a.acCode.slice(prefix.length), 10);
        if (!isNaN(n) && n > maxN) maxN = n;
      }
    });
    return prefix + ('0' + (maxN + 1)).slice(-2);
  }
  function acStatusBadge(st) {
    if (st === 'ใช้งานปกติ') return '<span class="badge b-verified">' + esc(st) + '</span>';
    if (st === 'รอซ่อม/พบปัญหา') return '<span class="badge" style="background:#fee2e2;color:#b91c1c">' + esc(st) + '</span>';
    if (st === 'ปลดระวาง/เปลี่ยนเครื่องแล้ว') return '<span class="badge b-pending">' + esc(st) + '</span>';
    return '<span class="badge b-unlocked">' + esc(st || '-') + '</span>';
  }
  function acInvBadge(inv) {
    var isInv = String(inv || '').toLowerCase() === 'inverter';
    return '<span class="badge" style="background:' + (isInv ? '#d1fae5;color:#065f46' : '#ffedd5;color:#9a3412') + '">' + esc(inv || '-') + '</span>';
  }
  function acRefBadge(ref) {
    var r = String(ref || '').toUpperCase();
    var col = r === 'R-22' ? 'background:#fee2e2;color:#b91c1c' : (r === 'R-32' || r === 'R-290' ? 'background:#dcfce7;color:#15803d' : 'background:#e0f2fe;color:#0369a1');
    return '<span class="badge" style="' + col + '">' + esc(ref || '-') + '</span>';
  }
  function acActTypeBadge(tp) {
    var map = {
      PM: ['🛠️ PM ประจำรอบ', 'background:#dbeafe;color:#1d4ed8'],
      CLEAN: ['🧼 ล้างแอร์', 'background:#cffafe;color:#0e7490'],
      REPAIR: ['🔧 ซ่อมแซม', 'background:#fee2e2;color:#b91c1c'],
      REPLACE: ['🔄 เปลี่ยนเครื่อง', 'background:#f3e8ff;color:#6d28d9']
    };
    var x = map[tp] || [tp, 'background:#f1f5f9;color:#334155'];
    return '<span class="badge" style="' + x[1] + '">' + x[0] + '</span>';
  }
  function acYearBeNow() {
    var yCe = Number(String((AC_STATE.data && AC_STATE.data.today) || ymd(new Date())).substring(0, 4));
    return yCe + 543;
  }
  function acYearFromAssetNo(assetNo) {
    var s = String(assetNo || '').trim();
    if (!s) return null;
    // 1) ปี พ.ศ. 4 หลักในเลขครุภัณฑ์ เช่น /2565-01 หรือ -2566
    var m4 = s.match(/(?:^|[\s/.\-(])(25\d{2}|26\d{2})(?:$|[\s/.\-)])/);
    if (m4) return parseInt(m4[1], 10);
    // 2) ปีงบประมาณ พ.ศ. 2 หลักหลังเครื่องหมาย / เช่น /ผ.53-18, /ร.65-5, /บ.ง.62-1, /65-01, /ร.65(1)
    var m2 = s.match(/\/[^\d\r\n]{0,8}(\d{2})(?:[-/(\s]|$)/);
    if (m2) {
      var yy = parseInt(m2[1], 10);
      if (yy >= 35 && yy <= 79) return 2500 + yy;
    }
    // 3) ปีงบประมาณแบบมีอักษรย่อไทยนำหน้า เช่น ผ.53-18, ร.65-5, ง.60-1 (แม้ไม่มี /)
    var m3 = s.match(/[ก-ฮ]+\.\s*(\d{2})(?:[-/(\s]|$)/);
    if (m3) {
      var yy3 = parseInt(m3[1], 10);
      if (yy3 >= 35 && yy3 <= 79) return 2500 + yy3;
    }
    return null;
  }
  function acParseYearBeNum(installYear, assetNo) {
    var s = String(installYear || '').trim();
    var y = null;
    if (s) {
      var m4 = s.match(/(2[4-6]\d{2}|19\d{2}|20\d{2})/);
      if (m4) {
        y = parseInt(m4[1], 10);
      } else {
        // รองรับวันที่แบบ พ.ศ. 2 หลัก เช่น 15/06/65, 15 มิ.ย. 65 หรือเลข 2 หลักเดี่ยวๆ เช่น 65
        var m2 = s.match(/(?:^|[\/\-\s.])(\d{2})(?:\s|$)/);
        if (m2) {
          var yy = parseInt(m2[1], 10);
          if (yy >= 35 && yy <= 79) y = 2500 + yy;
        }
      }
    }
    if (!y && assetNo) y = acYearFromAssetNo(assetNo);
    if (!y) return null;
    if (y < 2400) y += 543;
    return y;
  }
  function acAgeYears(installYear, assetNo) {
    var y = acParseYearBeNum(installYear, assetNo);
    if (!y) return null;
    return Math.max(0, acYearBeNow() - y);
  }
  function acFormatExcelInstallDate(raw) {
    if (raw == null || raw === '') return '';
    if (typeof raw === 'number' && ((raw > 20000 && raw < 90000) || (raw > 200000 && raw < 275000))) {
      var dt = new Date(Math.round((raw - 25569) * 86400 * 1000));
      if (!isNaN(dt.getTime())) {
        var dd = ('0' + dt.getUTCDate()).slice(-2);
        var mm = ('0' + (dt.getUTCMonth() + 1)).slice(-2);
        var yr = dt.getUTCFullYear();
        if (yr < 2400) yr += 543;
        return dd + '/' + mm + '/' + yr;
      }
    }
    var s = String(raw).trim();
    if (/^\d{5,6}$/.test(s)) {
      var num = parseInt(s, 10);
      if ((num > 20000 && num < 90000) || (num > 200000 && num < 275000)) return acFormatExcelInstallDate(num);
    }
    var iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (iso) {
      var yr = parseInt(iso[1], 10);
      if (yr < 2400) yr += 543;
      return ('0' + iso[3]).slice(-2) + '/' + ('0' + iso[2]).slice(-2) + '/' + yr;
    }
    var slash = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (slash) {
      var p1 = parseInt(slash[1], 10), p2 = parseInt(slash[2], 10), syr = parseInt(slash[3], 10);
      var dd2 = p1, mm2 = p2;
      // ถ้าเป็นรูปแบบ US (MM/DD/YYYY เช่น 11/18/1999, 1/31/2024) และเป็นปี ค.ศ. ให้สลับเป็น DD/MM/พ.ศ.
      if (syr < 2400 && (p2 > 12 || (p1 <= 12 && p2 <= 31))) {
        mm2 = p1; dd2 = p2;
      }
      if (syr < 2400) syr += 543;
      return ('0' + dd2).slice(-2) + '/' + ('0' + mm2).slice(-2) + '/' + syr;
    }
    return s;
  }
  function acRefDefaultGwp(refName) {
    var hit = AC_REFRIGERANTS.filter(function (x) { return x.name.toUpperCase() === String(refName || '').toUpperCase(); })[0];
    return hit ? hit.gwp : '';
  }

  /* ---------- Energy & CO2 Calculation Engine ---------- */
  function acEnergyCfg() {
    var ec = (AC_STATE.data && AC_STATE.data.energyConfig) || {};
    return {
      electricRate: Number(ec.electricRate) || 4.2,
      co2Factor: Number(ec.co2Factor) || 0.4999,
      loadFactorPct: Number(ec.loadFactorPct) || 75
    };
  }
  function acCalcMetrics(a, customCfg) {
    var cfg = customCfg || acEnergyCfg();
    var btu = parseFloat(a && a.btu) || 0;
    var pW = parseFloat(a && a.powerW) || 0;
    var seer = parseFloat(a && a.seerEer) || 0;
    var curA = parseFloat(a && a.ratedCurrentA) || 0;
    var volt = parseFloat(a && a.voltageV) || 220;
    // คำนวณกำลังไฟฟ้า (W) ตามลำดับความแม่นยำ: ป้ายสเปก (powerW) -> BTU/(SEER*3.412) -> V*A*0.9 -> ประมาณจาก BTU
    var ratedW = pW;
    var powerSource = 'จากกำลังไฟฟ้าป้ายสเปก (W)';
    if (!ratedW && btu > 0 && seer > 0) {
      ratedW = Math.round(btu / (seer * 3.412));
      powerSource = 'คำนวณจาก BTU และ ' + ((a && a.efficiencyType) || 'SEER');
    } else if (!ratedW && curA > 0) {
      ratedW = Math.round(volt * curA * (volt >= 350 ? 1.732 * 0.85 : 0.9));
      powerSource = 'คำนวณจาก V × A';
    } else if (!ratedW && btu > 0) {
      ratedW = Math.round(btu / 11);
      powerSource = 'ประมาณการจากขนาด BTU';
    }
    var isInv = String((a && a.inverterType) || '').toLowerCase() === 'inverter';
    var baseLf = (Number(cfg.loadFactorPct) || 75) / 100;
    var effLf = isInv ? Math.max(0.45, Math.min(1, baseLf * 0.85)) : Math.max(0.55, Math.min(1, baseLf * 1.05));
    var kwRated = ratedW / 1000;
    var kwAvg = kwRated * effLf;
    var hrs = parseFloat(a && a.hoursPerDay);
    if (isNaN(hrs)) hrs = 8;
    var days = parseFloat(a && a.daysPerMonth);
    if (isNaN(days)) days = 22;
    var kwhDay = kwAvg * hrs;
    var kwhMonth = kwhDay * days;
    var kwhYear = kwhMonth * 12;
    var costMonth = kwhMonth * cfg.electricRate;
    var costYear = kwhYear * cfg.electricRate;
    var kgCo2Year = kwhYear * cfg.co2Factor;
    var chargeKg = parseFloat(a && a.refChargeKg) || 0;
    var gwp = parseFloat(a && a.gwpValue);
    if (isNaN(gwp)) gwp = parseFloat(acRefDefaultGwp(a && a.refrigerant)) || 0;
    var refCo2eKg = chargeKg * gwp;
    return {
      ratedW: ratedW,
      powerSource: powerSource,
      kwRated: kwRated,
      kwAvg: kwAvg,
      effLfPct: Math.round(effLf * 100),
      hrs: hrs,
      days: days,
      kwhDay: kwhDay,
      kwhMonth: kwhMonth,
      kwhYear: kwhYear,
      costMonth: costMonth,
      costYear: costYear,
      kgCo2Year: kgCo2Year,
      refCo2eKg: refCo2eKg,
      gwp: gwp
    };
  }
  function fmtN(n, dec) {
    return Number(n || 0).toLocaleString('th-TH', { minimumFractionDigits: dec || 0, maximumFractionDigits: dec || 0 });
  }
  function acReadFilePayload(file, cb) {
    if (!file) return cb(null);
    var isImg = /^image\//i.test(file.type || '');
    if (!isImg && file.size > 8 * 1024 * 1024) return toast('ไฟล์มีขนาดใหญ่เกิน 8 MB กรุณาย่อไฟล์ก่อนอัปโหลดครับ', 5500);
    var r = new FileReader();
    r.onload = function (ev) {
      var dataUrl = ev.target.result;
      if (isImg && file.size > 1100000) {
        var im = new Image();
        im.onload = function () {
          var maxW = 1600, sc = im.width > maxW ? (maxW / im.width) : 1;
          var cv = document.createElement('canvas');
          cv.width = Math.round(im.width * sc);
          cv.height = Math.round(im.height * sc);
          cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
          cb({ fileData: cv.toDataURL('image/jpeg', 0.85), fileName: file.name.replace(/\.[^.]+$/, '') + '.jpg', mimeType: 'image/jpeg' });
        };
        im.onerror = function () { cb({ fileData: dataUrl, fileName: file.name, mimeType: file.type }); };
        im.src = dataUrl;
      } else {
        cb({ fileData: dataUrl, fileName: file.name, mimeType: file.type || 'application/octet-stream' });
      }
    };
    r.readAsDataURL(file);
  }

  /* ---------- Lifecycle ---------- */
  window.initAcModule = function (silent) {
    var root = document.getElementById('v-ac');
    if (!root) return;
    if (!AC_STATE.data) {
      try {
        var cached = JSON.parse(localStorage.getItem(acCacheKey()) || 'null');
        if (cached && Array.isArray(cached.assets)) {
          AC_STATE.data = cached;
          renderAcShell();
        }
      } catch (e) {}
    } else {
      renderAcShell();
    }
    loadAcData(!!AC_STATE.data || !!silent);
  };
  window.loadAcData = function (silent, cb) {
    if (!PIN) return;
    if (!silent) loading(true, 'กำลังโหลดฐานข้อมูลเครื่องปรับอากาศ...');
    callApi('getAcData', { pin: PIN }).then(function (d) {
      if (!silent) loading(false);
      AC_STATE.data = d;
      try { localStorage.setItem(acCacheKey(), JSON.stringify(d)); } catch (e) {}
      renderAcShell();
      if (typeof cb === 'function') cb(d);
    }).catch(function (e) { if (!silent) fail(e); });
  };
  window.setAcTab = function (tab) {
    closeAcDrops();
    AC_STATE.tab = tab;
    renderAcShell();
  };
  window.closeAcDrops = function (exceptId) {
    document.querySelectorAll('.ac-drop-menu').forEach(function (el) {
      if (!exceptId || el.id !== exceptId) el.style.display = 'none';
    });
  };
  window.toggleAcDrop = function (id, ev) {
    if (ev && ev.stopPropagation) ev.stopPropagation();
    var el = document.getElementById(id);
    if (!el) return;
    var show = el.style.display !== 'block';
    closeAcDrops(id);
    el.style.display = show ? 'block' : 'none';
  };
  if (!window._acDropOutsideBound) {
    window._acDropOutsideBound = true;
    document.addEventListener('click', function () { closeAcDrops(); });
  }
  window.openAcDetail = function (acCode, dTab) {
    AC_STATE.detailCode = acNormCode(acCode);
    AC_STATE.detailTab = dTab || 'general';
    AC_STATE.tab = 'detail';
    renderAcShell();
    window.scrollTo(0, 0);
  };
  window.setAcDetailTab = function (dt) {
    AC_STATE.detailTab = dt;
    renderAcShell();
  };

  /* ---------- Main Shell ---------- */
  function renderAcShell() {
    var root = document.getElementById('v-ac');
    if (!root) return;
    var d = AC_STATE.data;
    if (!d) {
      root.innerHTML = '<div class="card center" style="padding:48px 20px"><div style="font-size:36px;margin-bottom:8px">❄️</div><b>กำลังโหลดระบบทะเบียนเครื่องปรับอากาศ...</b></div>';
      return;
    }

    var isDet = AC_STATE.tab === 'detail';
    var isAnalyze = (AC_STATE.tab === 'compare' || AC_STATE.tab === 'energy' || AC_STATE.tab === 'aiPlan' || AC_STATE.tab === 'costEval' || AC_STATE.tab === 'reports');
    var analyzeLbl = AC_STATE.tab === 'compare'
      ? '🔄 เปรียบเทียบก่อน-หลัง ▾'
      : (AC_STATE.tab === 'energy'
        ? '⚡ พลังงาน &amp; Green Office ▾'
        : (AC_STATE.tab === 'aiPlan'
          ? '🤖 รายปี &amp; AI แผน PM ▾'
          : (AC_STATE.tab === 'costEval'
            ? '💰 AI ประเมินซ่อม–เปลี่ยน ▾'
            : (AC_STATE.tab === 'reports' ? '📊 รายงานแอร์ (4 แบบ) ▾' : '📊 วิเคราะห์ &amp; รายงาน ▾'))));
    var dropMenuStyle = 'display:none;position:absolute;top:calc(100% + 6px);min-width:225px;background:#fff;border:1.5px solid #cbd5e1;border-radius:14px;padding:6px;box-shadow:0 14px 32px rgba(15,23,42,.16);z-index:90';
    var dropItemStyle = 'display:flex;align-items:center;gap:8px;width:100%;text-align:left;border:0;background:transparent;padding:9px 11px;border-radius:10px;font-size:13.5px;font-weight:700;color:#0f172a;cursor:pointer;font-family:inherit';

    var allTickets = d.facultyTickets || [];
    var pendingTkCount = allTickets.filter(function (t) { return t.syncStatus === 'รอตรวจสอบ'; }).length;
    var tkBadge = pendingTkCount > 0
      ? ' <span style="background:#ef4444;color:#fff;padding:1px 7px;border-radius:999px;font-size:11px;font-weight:800;margin-left:3px">' + pendingTkCount + '</span>'
      : ' (' + allTickets.length + ')';

    var topBar = '<div class="subnav-bar" style="flex-direction:column;align-items:stretch;gap:10px">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">' +
        '<div style="display:flex;align-items:center;gap:10px">' +
          '<span style="width:40px;height:40px;border-radius:12px;background:linear-gradient(135deg,#0284c7,#0d9488);color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:21px">❄️</span>' +
          '<div><div style="font-weight:800;font-size:16.5px;color:#0f172a">จัดการเครื่องปรับอากาศ • ฐานข้อมูลกลาง (SSOT)</div>' +
          '<div class="muted" style="font-size:12px">เชื่อมโยงรหัสเครื่อง (AC_Code) กับ PM ล้าง ซ่อม เปลี่ยน เปรียบเทียบก่อน-หลัง และ Green Office</div></div>' +
        '</div>' +
        '<div class="row wrap" style="gap:6px">' +
          '<button type="button" class="btn sm" onclick="openAcFormModal()">+ เพิ่มทะเบียนแอร์</button>' +
          '<button type="button" class="btn sm" style="background:linear-gradient(135deg,#0284c7,#6366f1)" onclick="openAcAiScannerModal()">🤖 AI สแกนป้ายแอร์</button>' +
          '<div style="position:relative;display:inline-block">' +
            '<button type="button" class="btn sm light" onclick="toggleAcDrop(\'acToolsDrop\',event)">🧰 เครื่องมือ ▾</button>' +
            '<div id="acToolsDrop" class="ac-drop-menu" style="' + dropMenuStyle + ';right:0">' +
              '<button type="button" style="' + dropItemStyle + '" onmouseover="this.style.background=\'#f0fdfa\'" onmouseout="this.style.background=\'transparent\'" onclick="closeAcDrops();if(typeof openBatchNfcModal===\'function\')openBatchNfcModal(\'AC\')">📶 เขียน NFC แอร์ (ยกชุด)</button>' +
              '<button type="button" style="' + dropItemStyle + '" onmouseover="this.style.background=\'#f0f9ff\'" onmouseout="this.style.background=\'transparent\'" onclick="closeAcDrops();openAcImportModal()">📤 Import ข้อมูลจาก Excel</button>' +
              '<button type="button" style="' + dropItemStyle + '" onmouseover="this.style.background=\'#ecfdf5\'" onmouseout="this.style.background=\'transparent\'" onclick="closeAcDrops();openAcExportModal()">📥 Export ข้อมูล (XLSX / XLS / CSV / Word / PDF / JSON)</button>' +
              '<div style="height:1px;background:#e2e8f0;margin:4px 6px"></div>' +
              '<button type="button" style="' + dropItemStyle + '" onmouseover="this.style.background=\'#f8fafc\'" onmouseout="this.style.background=\'transparent\'" onclick="closeAcDrops();loadAcData(false)">🔄 รีเฟรชฐานข้อมูล</button>' +
              '<button type="button" style="' + dropItemStyle + ';color:#b91c1c" onmouseover="this.style.background=\'#fef2f2\'" onmouseout="this.style.background=\'transparent\'" onclick="closeAcDrops();openAcClearAllModal()">🗑️ ล้างข้อมูลแอร์ทั้งหมด (ใช้ PIN)</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="subnav-pills">' +
        '<button type="button" class="btn sm ' + ((AC_STATE.tab === 'registry' || isDet) ? 'blue' : 'light') + '" onclick="setAcTab(\'registry\')">📋 ทะเบียนเครื่อง (' + d.assets.length + ')</button>' +
        '<button type="button" class="btn sm ' + (AC_STATE.tab === 'activities' ? 'blue' : 'light') + '" onclick="setAcTab(\'activities\')">🔧 ประวัติ PM / ซ่อม (' + d.activities.length + ')</button>' +
        '<button type="button" class="btn sm ' + (AC_STATE.tab === 'tickets' ? 'blue' : 'light') + '" onclick="setAcTab(\'tickets\')">📩 แจ้งซ่อมคณะ' + tkBadge + '</button>' +
        '<button type="button" class="btn sm ' + (AC_STATE.tab === 'costEval' ? 'blue' : 'light') + '" onclick="setAcTab(\'costEval\')">💰 AI ประเมินซ่อม–เปลี่ยน</button>' +
        '<button type="button" class="btn sm ' + (AC_STATE.tab === 'reports' ? 'blue' : 'light') + '" onclick="setAcTab(\'reports\')">📊 รายงาน (4 แบบ + AI)</button>' +
        '<div style="position:relative;display:inline-block">' +
          '<button type="button" class="btn sm ' + (isAnalyze ? 'blue' : 'light') + '" onclick="toggleAcDrop(\'acAnalyzeDrop\',event)">' + analyzeLbl + '</button>' +
          '<div id="acAnalyzeDrop" class="ac-drop-menu" style="' + dropMenuStyle + ';left:0">' +
            '<button type="button" style="' + dropItemStyle + (AC_STATE.tab === 'reports' ? ';background:#e0f2fe;color:#0369a1' : '') + '" onmouseover="this.style.background=\'#f0f9ff\'" onmouseout="this.style.background=\'' + (AC_STATE.tab === 'reports' ? '#e0f2fe' : 'transparent') + '\'" onclick="closeAcDrops();setAcTab(\'reports\')">📊 รายงานแอร์ (4 รูปแบบ + AI)</button>' +
            '<button type="button" style="' + dropItemStyle + (AC_STATE.tab === 'costEval' ? ';background:#fef3c7;color:#b45309' : '') + '" onmouseover="this.style.background=\'#fffbeb\'" onmouseout="this.style.background=\'' + (AC_STATE.tab === 'costEval' ? '#fef3c7' : 'transparent') + '\'" onclick="closeAcDrops();setAcTab(\'costEval\')">💰 AI ประเมินความคุ้มค่า ซ่อม vs เปลี่ยนใหม่</button>' +
            '<button type="button" style="' + dropItemStyle + (AC_STATE.tab === 'aiPlan' ? ';background:#ede9fe;color:#6d28d9' : '') + '" onmouseover="this.style.background=\'#f5f3ff\'" onmouseout="this.style.background=\'' + (AC_STATE.tab === 'aiPlan' ? '#ede9fe' : 'transparent') + '\'" onclick="closeAcDrops();setAcTab(\'aiPlan\')">🤖 วิเคราะห์รายปี &amp; AI แผน PM</button>' +
            '<button type="button" style="' + dropItemStyle + (AC_STATE.tab === 'compare' ? ';background:#e0f2fe;color:#0369a1' : '') + '" onmouseover="this.style.background=\'#f0f9ff\'" onmouseout="this.style.background=\'' + (AC_STATE.tab === 'compare' ? '#e0f2fe' : 'transparent') + '\'" onclick="closeAcDrops();setAcTab(\'compare\')">🔄 เปรียบเทียบก่อนและหลัง</button>' +
            '<button type="button" style="' + dropItemStyle + (AC_STATE.tab === 'energy' ? ';background:#ecfdf5;color:#047857' : '') + '" onmouseover="this.style.background=\'#ecfdf5\'" onmouseout="this.style.background=\'' + (AC_STATE.tab === 'energy' ? '#ecfdf5' : 'transparent') + '\'" onclick="closeAcDrops();setAcTab(\'energy\')">⚡ พลังงาน &amp; Green Office</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';

    var body = '';
    if (AC_STATE.tab === 'detail') body = renderAcDetailView();
    else if (AC_STATE.tab === 'activities') body = renderAcActivitiesHub();
    else if (AC_STATE.tab === 'tickets') body = renderAcTicketsHub();
    else if (AC_STATE.tab === 'costEval') body = renderAcCostEvalHub();
    else if (AC_STATE.tab === 'reports') body = renderAcReportsHub();
    else if (AC_STATE.tab === 'aiPlan') body = renderAcAiPlanHub();
    else if (AC_STATE.tab === 'compare') body = renderAcCompareHub();
    else if (AC_STATE.tab === 'energy') body = renderAcEnergyHub();
    else body = renderAcRegistryHub();

    root.innerHTML = topBar + body;
    if (AC_STATE.tab === 'registry' && AC_STATE.chartOpen) {
      setTimeout(drawAcOverviewChart, 0);
    }
  }

  /* ---------- 1. Central Asset Registry View ---------- */
  function acAssetCoreKey(s) {
    var m = String(s || '').toLowerCase().match(/(\d{7,})\s*\/\s*([^\s(),;]+)/);
    if (!m) return '';
    return m[1] + '/' + m[2].replace(/[.\s]+/g, '');
  }
  function acRepairStatusMaps() {
    var openMap = {}, anyMap = {};
    ((AC_STATE.data && AC_STATE.data.activities) || []).forEach(function (act) {
      if (act.actType === 'REPAIR') {
        anyMap[act.acCode] = (anyMap[act.acCode] || 0) + 1;
        if (act.status !== 'ดำเนินการแล้ว') openMap[act.acCode] = true;
      }
    });
    return { openMap: openMap, anyMap: anyMap };
  }
  function getFilteredAcAssets() {
    var d = AC_STATE.data, f = AC_STATE.filters;
    var q = String(f.q || '').trim().toLowerCase();
    var qCore = acAssetCoreKey(q);
    var rMaps = acRepairStatusMaps();
    return (d.assets || []).filter(function (a) {
      if (f.b && a.buildingId !== f.b) return false;
      if (f.fl && a.floor !== f.fl) return false;
      if (f.inv && a.inverterType !== f.inv) return false;
      if (f.ref && a.refrigerant !== f.ref) return false;
      if (f.st) {
        if (f.st === 'HAS_REPAIR') {
          if (!rMaps.anyMap[a.acCode]) return false;
        } else if (f.st === 'รอซ่อม/พบปัญหา') {
          if (a.status !== 'รอซ่อม/พบปัญหา' && !rMaps.openMap[a.acCode]) return false;
        } else if (a.status !== f.st) {
          return false;
        }
      }
      if (q) {
        var aCore = acAssetCoreKey(a.assetNo);
        if (qCore && aCore && (aCore === qCore || aCore.indexOf(qCore) === 0)) return true;
        var hay = [a.acCode, a.assetNo, a.name, a.room, a.position, a.brand, a.model, a.serialNo, a.refrigerant, a.dept, acBName(a.buildingId)].join(' ').toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  }

  window.toggleAcSort = function (key) {
    if (!AC_STATE.sort) AC_STATE.sort = { key: '', dir: 1 };
    if (AC_STATE.sort.key === key) AC_STATE.sort.dir *= -1;
    else { AC_STATE.sort.key = key; AC_STATE.sort.dir = 1; }
    refreshAcRegTableOnly();
  };
  function sortAcRows(rows, ec) {
    var s = AC_STATE.sort || {};
    if (!s.key) return rows;
    var dir = s.dir || 1;
    return rows.slice().sort(function (a, b) {
      var va, vb;
      if (s.key === 'acCode') { va = a.acCode || ''; vb = b.acCode || ''; }
      else if (s.key === 'assetNo') { va = a.assetNo || ''; vb = b.assetNo || ''; }
      else if (s.key === 'location') { va = acBName(a.buildingId) + ' ' + (a.floor || '') + ' ' + (a.room || ''); vb = acBName(b.buildingId) + ' ' + (b.floor || '') + ' ' + (b.room || ''); }
      else if (s.key === 'brand') { va = (a.brand || '') + ' ' + (a.model || ''); vb = (b.brand || '') + ' ' + (b.model || ''); }
      else if (s.key === 'year') { va = acParseYearBeNum(a.installYear, a.assetNo) || 9999; vb = acParseYearBeNum(b.installYear, b.assetNo) || 9999; return (va - vb) * dir; }
      else if (s.key === 'btu') { va = parseFloat(a.btu) || 0; vb = parseFloat(b.btu) || 0; return (va - vb) * dir; }
      else if (s.key === 'costMonth') { va = acCalcMetrics(a, ec).costMonth; vb = acCalcMetrics(b, ec).costMonth; return (va - vb) * dir; }
      else if (s.key === 'status') { va = a.status || ''; vb = b.status || ''; }
      else return 0;
      return String(va).localeCompare(String(vb), 'th') * dir;
    });
  }
  function acSortTh(key, label) {
    var s = AC_STATE.sort || {};
    var ic = s.key === key ? (s.dir > 0 ? ' ▲' : ' ▼') : ' ⇅';
    return '<th style="cursor:pointer;user-select:none;white-space:nowrap" onclick="toggleAcSort(\'' + key + '\')" title="คลิกเพื่อเรียงลำดับ">' + label + '<span style="opacity:' + (s.key === key ? '1' : '.38') + ';font-size:10.5px">' + ic + '</span></th>';
  }

  function renderAcRegistryTableHtml(rows) {
    if (!rows.length) {
      return '<div class="muted center" style="padding:38px 14px">' +
        '<div style="font-size:34px;margin-bottom:6px">❄️</div>' +
        '<b>ยังไม่มีข้อมูลเครื่องปรับอากาศตามเงื่อนไข</b><br>' +
        '<span style="font-size:13px">กดปุ่ม <b>“+ เพิ่มทะเบียนแอร์”</b> หรือ <b>“📤 นำเข้า Excel”</b> เพื่อเริ่มต้นฐานข้อมูลกลาง</span></div>';
    }
    var ec = acEnergyCfg();
    var sorted = sortAcRows(rows, ec);
    return '<div class="scroll" style="max-height:540px"><table class="tb"><thead><tr>' +
      acSortTh('acCode', 'รหัสเครื่อง') +
      acSortTh('assetNo', 'หมายเลขครุภัณฑ์') +
      acSortTh('location', 'อาคาร / ชั้น / ห้อง') +
      acSortTh('brand', 'ยี่ห้อ / รุ่น') +
      acSortTh('year', 'ปีซื้อ / อายุ') +
      acSortTh('btu', 'BTU &amp; สารฯ') +
      acSortTh('costMonth', 'ค่าไฟ/ด.') +
      acSortTh('status', 'สถานะ') +
      '<th>จัดการ</th>' +
    '</tr></thead><tbody>' +
    sorted.map(function (a) {
      var m = acCalcMetrics(a, ec);
      var yrBe = acParseYearBeNum(a.installYear, a.assetNo);
      var age = acAgeYears(a.installYear, a.assetNo);
      var ageBadge = age !== null
        ? (' <span class="badge" style="font-size:10.5px;' + (age >= 10 ? 'background:#ffedd5;color:#c2410c' : (age <= 3 ? 'background:#dcfce7;color:#15803d' : 'background:#e0f2fe;color:#0369a1')) + '">' + age + ' ปี</span>')
        : '';
      var yrTxt = a.installYear ? esc(a.installYear) : (yrBe ? ('พ.ศ. ' + yrBe) : '-');
      return '<tr style="cursor:pointer" onclick="openAcDetail(\'' + esc(a.acCode) + '\')">' +
        '<td title="' + esc(a.name || a.acType) + '"><div style="display:flex;align-items:center;gap:7px;white-space:nowrap">' +
          (a.photoUrl ? '<img src="' + esc(a.photoUrl) + '" style="width:32px;height:32px;border-radius:8px;object-fit:cover;border:1px solid #cbd5e1;flex:none">' : '<span style="width:32px;height:32px;border-radius:8px;background:#e0f2fe;display:inline-flex;align-items:center;justify-content:center;flex:none;font-size:15px">❄️</span>') +
          '<b style="color:#0369a1">' + esc(a.acCode) + '</b>' +
        '</div></td>' +
        '<td style="font-size:12px">' + (a.assetNo ? '<span style="color:#0f766e;font-weight:700;word-break:break-all">' + esc(a.assetNo) + '</span>' : '<span class="muted">-</span>') + '</td>' +
        '<td style="font-size:12.5px"><b>' + esc(acBName(a.buildingId)) + '</b> ' + esc(a.floor) +
          '<div>' + esc(a.room || '-') + '</div>' +
        '</td>' +
        '<td style="font-size:12.5px"><b>' + esc(a.brand || '-') + '</b>' + (a.model ? ' ' + esc(a.model) : '') +
          (a.serialNo ? '<div class="muted" style="font-size:11px">S/N: ' + esc(a.serialNo) + '</div>' : '') +
        '</td>' +
        '<td style="font-size:12px;white-space:nowrap">' + yrTxt + '<div>' + ageBadge + '</div></td>' +
        '<td style="font-size:12px;white-space:nowrap"><b>' + fmtN(a.btu) + ' BTU</b>' +
          '<div style="margin-top:2px">' + acInvBadge(a.inverterType) + ' ' + acRefBadge(a.refrigerant) + '</div>' +
        '</td>' +
        '<td style="font-size:12px;white-space:nowrap"><div style="color:#047857;font-weight:800">' + fmtN(m.costMonth, 0) + ' ฿</div>' +
          '<div class="muted" style="font-size:11px">' + fmtN(m.kwhMonth, 0) + ' kWh</div>' +
        '</td>' +
        '<td>' + acStatusBadge(a.status) + '</td>' +
        '<td onclick="event.stopPropagation()" style="white-space:nowrap">' +
          '<button type="button" class="btn sm blue" onclick="openAcDetail(\'' + esc(a.acCode) + '\')">🔍 รายละเอียด</button> ' +
          '<button type="button" class="btn sm" style="background:#0f766e" onclick="openAcNfcQrModal(\'' + esc(a.acCode) + '\')" title="QR &amp; เขียนสติกเกอร์ NFC">📶</button> ' +
          '<button type="button" class="btn sm light" onclick="openAcFormModal(\'' + esc(a.acCode) + '\')">✏️</button> ' +
          '<button type="button" class="btn sm" style="background:#fee2e2;color:#b91c1c" onclick="delAcAsset(\'' + esc(a.acCode) + '\')">🗑️</button>' +
        '</td>' +
      '</tr>';
    }).join('') + '</tbody></table></div>';
  }

  function renderAcOverviewChartCardHtml() {
    var open = !!AC_STATE.chartOpen;
    var ct = AC_STATE.chartType || 'bar';
    var dim = AC_STATE.chartDim || 'YEAR';
    var met = AC_STATE.chartMetric || 'COUNT';
    return '<div class="card" style="margin-bottom:14px;padding:12px 16px">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">' +
        '<div style="display:flex;align-items:center;gap:8px;cursor:pointer" onclick="toggleAcChartCard()">' +
          '<h3 style="margin:0;font-size:15.5px;color:#065f46">📊 กราฟภาพรวมเครื่องปรับอากาศ</h3>' +
          '<span class="badge b-verified">' + (open ? '▾ ซ่อนกราฟ' : '▸ กางดูกราฟ') + '</span>' +
        '</div>' +
        (open ? '<div class="row wrap" style="gap:6px;align-items:center">' +
          '<select class="input" style="width:auto;padding:5px 9px;font-size:12.5px" onchange="setAcChartOpt(\'chartDim\',this.value)">' +
            '<option value="YEAR"' + (dim === 'YEAR' ? ' selected' : '') + '>📅 แยกตามปีซื้อ (พ.ศ.)</option>' +
            '<option value="BUILDING"' + (dim === 'BUILDING' ? ' selected' : '') + '>🏢 แยกตามอาคาร</option>' +
            '<option value="AGE"' + (dim === 'AGE' ? ' selected' : '') + '>⏳ แยกตามกลุ่มอายุ</option>' +
            '<option value="BTU"' + (dim === 'BTU' ? ' selected' : '') + '>❄️ แยกตามขนาด BTU</option>' +
          '</select>' +
          '<select class="input" style="width:auto;padding:5px 9px;font-size:12.5px" onchange="setAcChartOpt(\'chartMetric\',this.value)">' +
            '<option value="COUNT"' + (met === 'COUNT' ? ' selected' : '') + '>จำนวนเครื่อง</option>' +
            '<option value="COST"' + (met === 'COST' ? ' selected' : '') + '>ค่าไฟ/ปี (บาท)</option>' +
          '</select>' +
          '<div class="row" style="gap:3px">' +
            '<button type="button" class="btn sm ' + (ct === 'bar' ? 'blue' : 'light') + '" style="padding:5px 8px;font-size:12px" onclick="setAcChartOpt(\'chartType\',\'bar\')" title="กราฟแท่งแนวตั้ง">📊 แท่ง</button>' +
            '<button type="button" class="btn sm ' + (ct === 'hbar' ? 'blue' : 'light') + '" style="padding:5px 8px;font-size:12px" onclick="setAcChartOpt(\'chartType\',\'hbar\')" title="กราฟแท่งแนวนอน">📶 แนวนอน</button>' +
            '<button type="button" class="btn sm ' + (ct === 'doughnut' ? 'blue' : 'light') + '" style="padding:5px 8px;font-size:12px" onclick="setAcChartOpt(\'chartType\',\'doughnut\')" title="กราฟโดนัท">🍩 โดนัท</button>' +
            '<button type="button" class="btn sm ' + (ct === 'line' ? 'blue' : 'light') + '" style="padding:5px 8px;font-size:12px" onclick="setAcChartOpt(\'chartType\',\'line\')" title="กราฟเส้น">📈 เส้น</button>' +
          '</div>' +
          '<button type="button" class="btn sm light" style="padding:5px 9px;font-size:12px" onclick="downloadAcChartPng()" title="บันทึกภาพกราฟเป็น PNG">📸 PNG</button>' +
        '</div>' : '') +
      '</div>' +
      (open ? '<div style="position:relative;height:250px;margin-top:10px"><canvas id="acOverviewCanvas"></canvas></div>' : '') +
    '</div>';
  }
  window.toggleAcChartCard = function () {
    AC_STATE.chartOpen = !AC_STATE.chartOpen;
    renderAcShell();
  };
  window.setAcChartOpt = function (k, v) {
    AC_STATE[k] = v;
    renderAcShell();
  };
  window.downloadAcChartPng = function () {
    var cv = document.getElementById('acOverviewCanvas');
    if (!cv) return toast('กรุณากางกราฟก่อนบันทึกภาพครับ');
    var out = document.createElement('canvas');
    out.width = cv.width; out.height = cv.height;
    var ctx = out.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(cv, 0, 0);
    var a = document.createElement('a');
    a.href = out.toDataURL('image/png');
    a.download = 'AC_Chart_' + (AC_STATE.chartDim || 'YEAR') + '_' + ((AC_STATE.data && AC_STATE.data.today) || 'chart') + '.png';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    toast('📸 บันทึกภาพกราฟ (PNG) แล้ว ✓');
  };
  function drawAcOverviewChart() {
    var cv = document.getElementById('acOverviewCanvas');
    if (!cv || typeof window.Chart === 'undefined') return;
    if (AC_OVERVIEW_CHART) { try { AC_OVERVIEW_CHART.destroy(); } catch (e) {} AC_OVERVIEW_CHART = null; }
    var list = getFilteredAcAssets();
    var ec = acEnergyCfg();
    var dim = AC_STATE.chartDim || 'YEAR';
    var met = AC_STATE.chartMetric || 'COUNT';
    var ct = AC_STATE.chartType || 'bar';

    var buckets = {};
    list.forEach(function (a) {
      var k = '';
      if (dim === 'BUILDING') k = a.buildingId ? acBName(a.buildingId) : 'ไม่ระบุอาคาร';
      else if (dim === 'YEAR') k = acExtractYearBe(a.installYear, a.assetNo);
      else if (dim === 'AGE') {
        var age = acAgeYears(a.installYear, a.assetNo);
        if (a.status === 'ปลดระวาง/เปลี่ยนเครื่องแล้ว' || a.status === 'งดใช้งาน') k = 'ปลดระวาง';
        else if (age === null) k = 'ไม่ระบุอายุ';
        else if (age <= 3) k = 'ใหม่ (0–3 ปี)';
        else if (age <= 9) k = '4–9 ปี';
        else k = 'เก่า (≥10 ปี)';
      } else {
        var btu = parseFloat(a.btu) || 0;
        if (!btu) k = 'ไม่ระบุ BTU';
        else if (btu <= 13000) k = '≤13,000 BTU';
        else if (btu <= 18000) k = '14k–18k BTU';
        else if (btu <= 25000) k = '19k–25k BTU';
        else if (btu <= 36000) k = '26k–36k BTU';
        else k = '>36,000 BTU';
      }
      var addVal = (met === 'COST') ? Math.round(acCalcMetrics(a, ec).costYear) : 1;
      buckets[k] = (buckets[k] || 0) + addVal;
    });

    var labels = Object.keys(buckets);
    if (dim === 'YEAR') {
      labels.sort(function (a, b) {
        if (a === 'ไม่ระบุปี') return 1;
        if (b === 'ไม่ระบุปี') return -1;
        return Number(a) - Number(b);
      });
    } else if (dim === 'AGE') {
      var ord = ['ใหม่ (0–3 ปี)', '4–9 ปี', 'เก่า (≥10 ปี)', 'ไม่ระบุอายุ', 'ปลดระวาง'];
      labels.sort(function (a, b) { return (ord.indexOf(a) < 0 ? 99 : ord.indexOf(a)) - (ord.indexOf(b) < 0 ? 99 : ord.indexOf(b)); });
    } else {
      labels.sort(function (a, b) { return buckets[b] - buckets[a]; });
    }
    var values = labels.map(function (k) { return buckets[k]; });
    var palette = ['#0284c7', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4', '#ec4899', '#14b8a6', '#f97316', '#6366f1', '#84cc16', '#64748b'];
    var colors = labels.map(function (_, i) { return palette[i % palette.length]; });
    var realType = (ct === 'hbar') ? 'bar' : ct;
    var unitLbl = (met === 'COST') ? 'ค่าไฟประมาณ (บาท/ปี)' : 'จำนวนเครื่องปรับอากาศ (เครื่อง)';

    AC_OVERVIEW_CHART = new window.Chart(cv.getContext('2d'), {
      type: realType,
      data: {
        labels: labels,
        datasets: [{
          label: unitLbl,
          data: values,
          backgroundColor: realType === 'line' ? 'rgba(2,132,199,0.18)' : colors,
          borderColor: realType === 'line' ? '#0284c7' : colors,
          borderWidth: realType === 'line' ? 2.5 : 1,
          borderRadius: realType === 'bar' ? 7 : 0,
          fill: realType === 'line',
          tension: 0.32
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        indexAxis: (ct === 'hbar') ? 'y' : 'x',
        plugins: {
          legend: { display: realType === 'doughnut', position: 'right' }
        },
        scales: realType === 'doughnut' ? {} : {
          y: { beginAtZero: true, grid: { color: '#f1f5f9' } },
          x: { grid: { display: false }, ticks: { autoSkip: false, maxRotation: 45, minRotation: 0 } }
        }
      }
    });
  }

  function renderAcRegistryHub() {
    var d = AC_STATE.data, f = AC_STATE.filters, ec = acEnergyCfg();
    var all = d.assets || [];
    var active = all.filter(function (a) { return a.status !== 'ปลดระวาง/เปลี่ยนเครื่องแล้ว' && a.status !== 'งดใช้งาน'; });
    var invCnt = active.filter(function (a) { return a.inverterType === 'Inverter'; }).length;
    var r22Cnt = active.filter(function (a) { return String(a.refrigerant).toUpperCase() === 'R-22'; }).length;
    var totalBtu = 0, totalKwhYr = 0, totalCostYr = 0, totalCo2Yr = 0;
    active.forEach(function (a) {
      totalBtu += parseFloat(a.btu) || 0;
      var m = acCalcMetrics(a, ec);
      totalKwhYr += m.kwhYear;
      totalCostYr += m.costYear;
      totalCo2Yr += m.kgCo2Year;
    });

    var kpis = '<div class="fire-kpis">' +
      '<div class="kpi k-blue"><div class="kpi-row"><div class="kpi-orb" style="background:linear-gradient(135deg,#0ea5e9,#0369a1)">❄️</div>' +
        '<div><div class="l">แอร์ในทะเบียนกลาง</div><div class="v">' + all.length + '</div><div class="sub" style="color:#0369a1">ใช้งาน ' + active.length + ' เครื่อง • ' + fmtN(totalBtu / 12000, 1) + ' ตัน</div></div></div></div>' +
      '<div class="kpi k-green"><div class="kpi-row"><div class="kpi-orb" style="background:linear-gradient(135deg,#22c55e,#15803d)">♻️</div>' +
        '<div><div class="l">เครื่อง Inverter</div><div class="v">' + invCnt + ' / ' + active.length + '</div><div class="sub" style="color:#15803d">' + (active.length ? Math.round(invCnt * 100 / active.length) : 0) + '% ของเครื่องใช้งาน</div></div></div></div>' +
      '<div class="kpi k-teal"><div class="kpi-row"><div class="kpi-orb" style="background:linear-gradient(135deg,#14b8a6,#0f766e)">⚡</div>' +
        '<div><div class="l">พลังงานไฟฟ้ารวม/ปี</div><div class="v" style="font-size:22px">' + fmtN(totalKwhYr, 0) + ' kWh</div><div class="sub" style="color:#0f766e">ประมาณ ' + fmtN(totalCostYr, 0) + ' บาท/ปี</div></div></div></div>' +
      '<div class="kpi k-orange"><div class="kpi-row"><div class="kpi-orb" style="background:linear-gradient(135deg,#fb923c,#ea580c)">🌍</div>' +
        '<div><div class="l">ก๊าซเรือนกระจก/ปี</div><div class="v" style="font-size:22px">' + fmtN(totalCo2Yr / 1000, 2) + ' tCO₂e</div><div class="sub" style="color:' + (r22Cnt ? '#b91c1c' : '#c2410c') + '">' + (r22Cnt ? '⚠️ ใช้ R-22 อยู่ ' + r22Cnt + ' เครื่อง' : '✓ ไม่มีเครื่องใช้สาร R-22') + '</div></div></div></div>' +
    '</div>';

    var fm = d.floorsMap || {};
    var flList = f.b && fm[f.b] ? fm[f.b] : [];
    var filtered = getFilteredAcAssets();

    return kpis + renderAcOverviewChartCardHtml() + '<div class="card">' +
      '<div class="sec-title">' +
        '<div><h3>📋 ทะเบียนเครื่องปรับอากาศ (Air Conditioner Asset Registry)</h3>' +
        '<div class="muted" style="font-size:12.5px">คลิกแถวใดก็ได้เพื่อเปิดดูรายละเอียดเครื่อง • แสดง ' + filtered.length + ' จาก ' + all.length + ' เครื่อง</div></div>' +
        '<div class="row wrap" style="gap:6px">' +
          '<button type="button" class="btn sm blue" onclick="openAcExportModal()">📥 Export</button>' +
          '<button type="button" class="btn sm light" onclick="openAcAuditLogModal()">🕘 ประวัติเปลี่ยนแปลง (' + (d.changeLogs || []).length + ')</button>' +
          '<button type="button" class="btn sm" onclick="openAcFormModal()">+ เพิ่มทะเบียนเครื่อง</button>' +
        '</div>' +
      '</div>' +
      '<div class="row wrap" style="gap:8px;margin-bottom:12px">' +
        '<input class="input" placeholder="ค้นหารหัสเครื่อง / หมายเลขครุภัณฑ์ / ห้อง / ยี่ห้อ / รุ่น / S/N..." style="flex:1;min-width:190px;padding:8px 12px;font-size:14px" value="' + esc(f.q) + '" oninput="AC_STATE.filters.q=this.value;refreshAcRegTableOnly()">' +
        '<select class="input" style="width:auto;padding:8px 10px;font-size:13.5px" onchange="AC_STATE.filters.b=this.value;AC_STATE.filters.fl=\'\';setAcTab(\'registry\')">' +
          '<option value="">ทุกอาคาร</option>' + (d.buildings || []).map(function (b) { return '<option value="' + esc(b.id) + '"' + (f.b === b.id ? ' selected' : '') + '>' + esc(b.name) + '</option>'; }).join('') +
        '</select>' +
        (flList.length ? '<select class="input" style="width:auto;padding:8px 10px;font-size:13.5px" onchange="AC_STATE.filters.fl=this.value;setAcTab(\'registry\')"><option value="">ทุกชั้น</option>' + flList.map(function (fl) { return '<option value="' + esc(fl) + '"' + (f.fl === fl ? ' selected' : '') + '>' + esc(fl) + '</option>'; }).join('') + '</select>' : '') +
        '<select class="input" style="width:auto;padding:8px 10px;font-size:13.5px" onchange="AC_STATE.filters.inv=this.value;setAcTab(\'registry\')">' +
          '<option value="">Inverter / Non-Inv</option><option value="Inverter"' + (f.inv === 'Inverter' ? ' selected' : '') + '>Inverter</option><option value="Non-Inverter"' + (f.inv === 'Non-Inverter' ? ' selected' : '') + '>Non-Inverter</option>' +
        '</select>' +
        '<select class="input" style="width:auto;padding:8px 10px;font-size:13.5px" onchange="AC_STATE.filters.ref=this.value;setAcTab(\'registry\')">' +
          '<option value="">ทุกสารทำความเย็น</option>' + AC_REFRIGERANTS.map(function (r) { return '<option value="' + esc(r.name) + '"' + (f.ref === r.name ? ' selected' : '') + '>' + esc(r.name) + '</option>'; }).join('') +
        '</select>' +
        '<select class="input" style="width:auto;padding:8px 10px;font-size:13.5px" onchange="AC_STATE.filters.st=this.value;setAcTab(\'registry\')">' +
          '<option value="">ทุกสถานะ</option>' + AC_STATUSES.map(function (s) { return '<option value="' + esc(s) + '"' + (f.st === s ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') +
          '<option value="HAS_REPAIR"' + (f.st === 'HAS_REPAIR' ? ' selected' : '') + '>🔧 เคยแจ้งซ่อม / มีประวัติซ่อม</option>' +
        '</select>' +
      '</div>' +
      '<div id="acRegTableWrap">' + renderAcRegistryTableHtml(filtered) + '</div>' +
    '</div>';
  }
  window.refreshAcRegTableOnly = function () {
    var wrap = document.getElementById('acRegTableWrap');
    if (wrap) wrap.innerHTML = renderAcRegistryTableHtml(getFilteredAcAssets());
    if (AC_STATE.chartOpen) drawAcOverviewChart();
  };

  /* ---------- 2. Machine Detail View (Exact 7 Tabs) ---------- */
  function renderAcDetailView() {
    var d = AC_STATE.data, a = acByCode(AC_STATE.detailCode);
    if (!a) {
      return '<div class="card center" style="padding:36px"><b>ไม่พบข้อมูลเครื่องปรับอากาศรหัส ' + esc(AC_STATE.detailCode) + '</b><br><button class="btn sm" style="margin-top:10px" onclick="setAcTab(\'registry\')">‹ กลับหน้าระเบียน</button></div>';
    }
    var m = acCalcMetrics(a);
    var age = acAgeYears(a.installYear, a.assetNo);
    var yrBeDisp = acParseYearBeNum(a.installYear, a.assetNo);
    var acts = (d.activities || []).filter(function (x) { return x.acCode === a.acCode; });
    var pmActs = acts.filter(function (x) { return x.actType === 'PM' || x.actType === 'CLEAN'; });
    var repActs = acts.filter(function (x) { return x.actType === 'REPAIR' || x.actType === 'REPLACE'; });
    var baList = getLinkedBeforeAfterFor(a.acCode);
    var cLogs = (d.changeLogs || []).filter(function (x) { return x.acCode === a.acCode; });

    var header = '<div class="card" style="margin-bottom:14px;padding:16px 18px">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">' +
        '<div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">' +
          (a.photoUrl
            ? '<a href="' + esc(a.photoUrl) + '" target="_blank"><img src="' + esc(a.photoUrl) + '" style="width:74px;height:74px;border-radius:16px;object-fit:cover;border:2px solid #bae6fd"></a>'
            : '<div style="width:74px;height:74px;border-radius:16px;background:linear-gradient(135deg,#e0f2fe,#ccfbf1);display:flex;align-items:center;justify-content:center;font-size:34px">❄️</div>') +
          '<div>' +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
              '<span style="background:#0369a1;color:#fff;font-weight:800;font-size:14px;padding:3px 11px;border-radius:999px">' + esc(a.acCode) + '</span>' +
              acStatusBadge(a.status) + acInvBadge(a.inverterType) + acRefBadge(a.refrigerant) +
            '</div>' +
            '<h2 style="margin:6px 0 2px;font-size:20px;color:#0f172a">' + esc(a.name || a.acType) + ' • ' + esc(a.brand || '-') + ' ' + esc(a.model) + '</h2>' +
            '<div class="muted" style="font-size:13.5px">📍 ' + esc(acBName(a.buildingId)) + ' ' + esc(a.floor) + ' • ' + esc(a.room || '-') + (a.position ? ' (' + esc(a.position) + ')' : '') + ' • <b>' + fmtN(a.btu) + ' BTU</b>' + (age !== null ? ' • อายุ ' + age + ' ปี' : '') + (a.assetNo ? ' • 🏷️ ครุภัณฑ์: <b>' + esc(a.assetNo) + '</b>' : '') + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="row wrap" style="gap:6px">' +
          '<button type="button" class="btn sm light" onclick="setAcTab(\'registry\')">‹ กลับทะเบียน</button>' +
          '<button type="button" class="btn sm" style="background:#0f766e" onclick="openAcNfcQrModal(\'' + esc(a.acCode) + '\')">📶 ป้าย NFC / QR</button>' +
          '<button type="button" class="btn sm orange" onclick="openAcRepairSlip({acCode:\'' + esc(a.acCode) + '\'})">📄 ใบแจ้งซ่อม</button>' +
          '<button type="button" class="btn sm blue" onclick="openAcActivityModal(null,\'' + esc(a.acCode) + '\')">+ บันทึก PM / ซ่อม / ล้าง / เปลี่ยน</button>' +
          '<button type="button" class="btn sm" onclick="openAcFormModal(\'' + esc(a.acCode) + '\')">✏️ แก้ไขทะเบียน</button>' +
        '</div>' +
      '</div>' +
    '</div>';

    var dTabs = [
      { id: 'general', lbl: 'ข้อมูลทั่วไป' },
      { id: 'tech', lbl: 'ข้อมูลทางเทคนิค' },
      { id: 'pm', lbl: 'ประวัติ PM (' + pmActs.length + ')' },
      { id: 'repair', lbl: 'ประวัติซ่อม (' + repActs.length + ')' },
      { id: 'beforeAfter', lbl: 'เปรียบเทียบก่อนและหลัง (' + baList.length + ')' },
      { id: 'energy', lbl: 'พลังงานและค่าไฟ' },
      { id: 'docs', lbl: 'เอกสารและรูปภาพ' }
    ];
    var tabStrip = '<div class="subnav-bar" style="padding:8px 12px;overflow-x:auto"><div class="subnav-pills" style="flex-wrap:nowrap;white-space:nowrap">' +
      dTabs.map(function (t) {
        return '<button type="button" class="btn sm ' + (AC_STATE.detailTab === t.id ? '' : 'light') + '" onclick="setAcDetailTab(\'' + t.id + '\')">' + esc(t.lbl) + '</button>';
      }).join('') +
    '</div></div>';

    var content = '';
    var dt = AC_STATE.detailTab;
    var acInfoRow = function (label, valHtml, isLast) {
      return '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:14px;padding:8px 0;' + (isLast ? '' : 'border-bottom:1px dashed #e2e8f0;') + '">' +
        '<span style="color:#64748b;font-size:12.5px;font-weight:700;white-space:nowrap;flex-shrink:0">' + label + '</span>' +
        '<div style="color:#0f172a;font-size:13px;font-weight:600;text-align:right;word-break:break-word;line-height:1.45">' + valHtml + '</div>' +
      '</div>';
    };
    if (dt === 'general') {
      var repHtml = '';
      if (a.replacesCode) {
        var oldA = acByCode(a.replacesCode);
        repHtml += '<div style="margin-top:6px;padding:6px 9px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:8px;font-size:12px;text-align:left">' +
          '<div>🔄 <b>ติดตั้งแทนเครื่องเดิม:</b> <a href="javascript:void(0)" style="color:#0284c7;font-weight:800" onclick="openAcDetail(\'' + esc(a.replacesCode) + '\')">' + esc(a.replacesCode) + '</a></div>' +
          (oldA && oldA.assetNo ? '<div style="color:#065f46;font-family:monospace;font-size:11.5px;margin-top:2px">🏷️ ครุภัณฑ์เก่า: ' + esc(oldA.assetNo) + '</div>' : '') +
        '</div>';
      }
      if (a.replacedByCode) {
        var newA = acByCode(a.replacedByCode);
        repHtml += '<div style="margin-top:6px;padding:6px 9px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;font-size:12px;text-align:left">' +
          '<div>➡️ <b>เปลี่ยนเป็นเครื่องใหม่:</b> <a href="javascript:void(0)" style="color:#0284c7;font-weight:800" onclick="openAcDetail(\'' + esc(a.replacedByCode) + '\')">' + esc(a.replacedByCode) + '</a></div>' +
          (newA && newA.assetNo ? '<div style="color:#1e40af;font-family:monospace;font-size:11.5px;margin-top:2px">🏷️ ครุภัณฑ์ใหม่: ' + esc(newA.assetNo) + '</div>' : '') +
        '</div>';
      }
      var instShow = a.installYear || (yrBeDisp ? ('พ.ศ. ' + yrBeDisp) : '-');
      var ageBadge = age !== null
        ? (' <span class="badge" style="margin-left:4px;' + (age >= 10 ? 'background:#ffedd5;color:#c2410c' : (age <= 3 ? 'background:#dcfce7;color:#15803d' : 'background:#e0f2fe;color:#0369a1')) + '">อายุ ' + age + ' ปี</span>')
        : '';
      var roomPos = esc(a.room || '-') + (a.position ? (' <span class="muted" style="font-weight:500">(' + esc(a.position) + ')</span>') : '');
      var fullLocParts = [acBName(a.buildingId), a.floor, a.room].filter(Boolean);
      var fullLocTxt = fullLocParts.join(' ') + (a.position ? (' • ' + a.position) : '');
      content = '<div class="card">' +
        '<div class="sec-title" style="margin-bottom:12px"><h3>📄 ข้อมูลทั่วไป &amp; สถานที่ติดตั้ง</h3><button type="button" class="btn sm light" onclick="openAcFormModal(\'' + esc(a.acCode) + '\')">✏️ แก้ไขข้อมูล</button></div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:14px;margin-bottom:14px">' +
          '<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:13px 16px">' +
            '<div style="font-weight:800;font-size:13.5px;color:#065f46;margin-bottom:8px;padding-bottom:7px;border-bottom:1.5px solid #d1fae5">🪪 ข้อมูลครุภัณฑ์ &amp; สถานะ</div>' +
            acInfoRow('รหัสประจำเครื่อง', '<span style="color:#0369a1;font-weight:800">' + esc(a.acCode) + '</span>', false) +
            acInfoRow('หมายเลขครุภัณฑ์', a.assetNo ? ('<span style="font-family:monospace;font-size:12.5px;color:#0f766e">' + esc(a.assetNo) + '</span>') : '<span class="muted">-</span>', false) +
            acInfoRow('ชื่อรายการ', esc(a.name || '-'), false) +
            acInfoRow('ชนิดเครื่องปรับอากาศ', esc(a.acType || '-'), false) +
            acInfoRow('สถานะปัจจุบัน', acStatusBadge(a.status) + repHtml, true) +
          '</div>' +
          '<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:13px 16px">' +
            '<div style="font-weight:800;font-size:13.5px;color:#0369a1;margin-bottom:8px;padding-bottom:7px;border-bottom:1.5px solid #bae6fd">📍 สถานที่ติดตั้ง &amp; การใช้งาน</div>' +
            acInfoRow('สถานที่ติดตั้ง', '<b style="color:#0369a1">' + esc(fullLocTxt || '-') + '</b>', false) +
            acInfoRow('อาคาร / ชั้น', '<b>' + esc(acBName(a.buildingId)) + '</b>' + (a.floor ? (' • ' + esc(a.floor)) : ''), false) +
            acInfoRow('ห้อง / ตำแหน่งติดตั้ง', roomPos, false) +
            acInfoRow('ภาควิชา / หน่วยงาน', esc(a.dept || '-'), false) +
            acInfoRow('วันที่ซื้อ / ติดตั้ง (พ.ศ.)', esc(instShow) + ageBadge, false) +
            acInfoRow('ชั่วโมง &amp; วันใช้งาน', esc(a.hoursPerDay) + ' ชม./วัน • ' + esc(a.daysPerMonth) + ' วัน/เดือน <span class="muted" style="font-weight:500">(' + fmtN(Number(a.hoursPerDay) * Number(a.daysPerMonth) * 12) + ' ชม./ปี)</span>', true) +
          '</div>' +
        '</div>' +
        (a.note ? '<div style="background:#fffbeb;border:1px solid #fde68a;border-radius:12px;padding:10px 14px;margin-bottom:14px;font-size:13px;color:#78350f"><b>📝 หมายเหตุ:</b> ' + esc(a.note) + '</div>' : '') +
        '<h4 style="margin:14px 0 8px;color:#065f46">🕘 ประวัติการแก้ไขเปลี่ยนแปลงข้อมูลทะเบียนเครื่องนี้ (' + cLogs.length + ')</h4>' +
        renderAcChangeLogTable(cLogs) +
      '</div>';
    } else if (dt === 'tech') {
      var refInfo = AC_REFRIGERANTS.filter(function (x) { return x.name === a.refrigerant; })[0];
      content = '<div class="card"><div class="sec-title" style="margin-bottom:12px"><h3>⚙️ ข้อมูลทางเทคนิค &amp; สารทำความเย็น</h3><button type="button" class="btn sm light" onclick="openAcFormModal(\'' + esc(a.acCode) + '\')">✏️ แก้ไขสเปก</button></div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:14px;margin-bottom:14px">' +
          '<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:13px 16px">' +
            '<div style="font-weight:800;font-size:13.5px;color:#0369a1;margin-bottom:8px;padding-bottom:7px;border-bottom:1.5px solid #bae6fd">❄️ ข้อมูลรุ่น &amp; ขนาดทำความเย็น</div>' +
            acInfoRow('ยี่ห้อ (Brand)', esc(a.brand || '-'), false) +
            acInfoRow('รุ่น (Model)', esc(a.model || '-'), false) +
            acInfoRow('Serial Number', esc(a.serialNo || '-'), false) +
            acInfoRow('ขนาดทำความเย็น (BTU/hr)', fmtN(a.btu) + ' BTU <span class="muted" style="font-weight:500">(' + fmtN((parseFloat(a.btu) || 0) / 12000, 2) + ' ตัน)</span>', false) +
            acInfoRow('ประเภทคอมเพรสเซอร์', acInvBadge(a.inverterType), true) +
          '</div>' +
          '<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:13px 16px">' +
            '<div style="font-weight:800;font-size:13.5px;color:#065f46;margin-bottom:8px;padding-bottom:7px;border-bottom:1.5px solid #d1fae5">⚡ ข้อมูลทางไฟฟ้า &amp; ประสิทธิภาพ</div>' +
            acInfoRow('แรงดันไฟฟ้า (Voltage)', esc(a.voltageV || '-') + ' V', false) +
            acInfoRow('กระแสไฟฟ้าพิกัด (Rated Current)', (a.ratedCurrentA ? esc(a.ratedCurrentA) + ' A' : '-'), false) +
            acInfoRow('กำลังไฟฟ้า (Power Input)', (a.powerW ? fmtN(a.powerW) + ' W' : ('ประมาณ ' + fmtN(m.ratedW) + ' W')), false) +
            acInfoRow('ประสิทธิภาพ (' + esc(a.efficiencyType || 'SEER') + ')', esc(a.seerEer || '-'), true) +
          '</div>' +
        '</div>' +
        '<div style="background:#f0f9ff;border:1.5px solid #bae6fd;border-radius:16px;padding:14px">' +
          '<div style="font-weight:800;color:#0369a1;margin-bottom:8px">🧪 ข้อมูลสารทำความเย็น &amp; ผลกระทบสิ่งแวดล้อม (Green Office)</div>' +
          '<div class="evid" style="background:#fff;margin:0;grid-template-columns:repeat(auto-fit,minmax(190px,1fr))">' +
            '<div><b>ชนิดสารทำความเย็น</b>' + acRefBadge(a.refrigerant) + '</div>' +
            '<div><b>ปริมาณสารที่บรรจุ</b>' + (a.refChargeKg ? esc(a.refChargeKg) + ' kg' : '-') + '</div>' +
            '<div><b>ค่า GWP (Global Warming Potential)</b>' + (m.gwp ? fmtN(m.gwp) : '-') + '</div>' +
            '<div><b>CO₂ เทียบเท่าในระบบ (tCO₂e)</b>' + (m.refCo2eKg ? fmtN(m.refCo2eKg / 1000, 3) + ' tCO₂e' : '-') + '</div>' +
          '</div>' +
          '<div style="font-size:13px;color:#334155;margin-top:8px">' + esc(a.refNote || (refInfo ? refInfo.note : '')) + '</div>' +
        '</div>' +
      '</div>';
    } else if (dt === 'pm') {
      content = '<div class="card"><div class="sec-title"><h3>🛠️ ประวัติการ PM และล้างแอร์ (' + pmActs.length + ')</h3>' +
        '<div class="row wrap" style="gap:6px">' +
          '<button type="button" class="btn sm light" onclick="openAcActivityModal(null,\'' + esc(a.acCode) + '\',\'CLEAN\')">🧼 + บันทึกล้างแอร์</button>' +
          '<button type="button" class="btn sm" onclick="openAcActivityModal(null,\'' + esc(a.acCode) + '\',\'PM\')">🛠️ + บันทึก PM</button>' +
        '</div></div>' + renderAcActivityTable(pmActs, true) + '</div>';
    } else if (dt === 'repair') {
      content = '<div class="card"><div class="sec-title"><h3>🔧 ประวัติการซ่อมและเปลี่ยนเครื่อง (' + repActs.length + ')</h3>' +
        '<div class="row wrap" style="gap:6px">' +
          '<button type="button" class="btn sm orange" onclick="openAcActivityModal(null,\'' + esc(a.acCode) + '\',\'REPAIR\')">🔧 + บันทึกซ่อม</button>' +
          '<button type="button" class="btn sm blue" onclick="openAcActivityModal(null,\'' + esc(a.acCode) + '\',\'REPLACE\')">🔄 + บันทึกเปลี่ยนเครื่อง</button>' +
        '</div></div>' + renderAcActivityTable(repActs, true) + '</div>';
    } else if (dt === 'beforeAfter') {
      content = '<div class="card"><div class="sec-title"><h3>🔄 เปรียบเทียบก่อนและหลัง (เชื่อมโยงทะเบียนอัตโนมัติ)</h3>' +
        '<button type="button" class="btn sm blue" onclick="openAcCompareModal(null,\'' + esc(a.acCode) + '\')">+ เพิ่มการเปรียบเทียบก่อน–หลัง</button></div>' +
        renderAcBeforeAfterListHtml(baList) + '</div>';
    } else if (dt === 'energy') {
      var ec = acEnergyCfg();
      content = '<div class="card"><div class="sec-title"><h3>⚡ การคำนวณพลังงานไฟฟ้า ค่าไฟ และคาร์บอนฟุตพริ้นท์</h3>' +
        '<button type="button" class="btn sm light" onclick="setAcTab(\'energy\')">⚙️ ตั้งค่าไฟ/ค่าสัมประสิทธิ์กลาง ›</button></div>' +
        '<div class="fire-kpis" style="margin-bottom:12px">' +
          '<div class="kpi k-blue"><div class="l">กำลังไฟฟ้าเฉลี่ย</div><div class="v">' + fmtN(m.kwAvg, 2) + ' kW</div><div class="sub">พิกัด ' + fmtN(m.kwRated, 2) + ' kW (โหลด ' + m.effLfPct + '%)</div></div>' +
          '<div class="kpi k-green"><div class="l">การใช้ไฟฟ้า/เดือน</div><div class="v">' + fmtN(m.kwhMonth, 1) + ' kWh</div><div class="sub">' + fmtN(m.kwhDay, 2) + ' kWh/วัน • ' + m.days + ' วัน/ด.</div></div>' +
          '<div class="kpi k-teal"><div class="l">ค่าไฟโดยประมาณ/ปี</div><div class="v">' + fmtN(m.costYear, 0) + ' ฿</div><div class="sub">' + fmtN(m.costMonth, 0) + ' บาท/เดือน (@' + ec.electricRate + ' ฿)</div></div>' +
          '<div class="kpi k-orange"><div class="l">ปล่อย CO₂ Scope 2/ปี</div><div class="v">' + fmtN(m.kgCo2Year, 1) + ' kg</div><div class="sub">' + fmtN(m.kwhYear, 0) + ' kWh/ปี × ' + ec.co2Factor + '</div></div>' +
        '</div>' +
        '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:14px;padding:12px 14px;font-size:13.5px;line-height:1.7">' +
          '<b>แหล่งที่มาค่าคำนวณ:</b> ' + esc(m.powerSource) + ' • โหลดเฉลี่ยคอมเพรสเซอร์ (' + esc(a.inverterType) + '): <b>' + m.effLfPct + '%</b><br>' +
          '<b>สูตรคำนวณ:</b> (' + fmtN(m.ratedW) + ' W ÷ 1,000) × ' + (m.effLfPct / 100).toFixed(2) + ' × ' + m.hrs + ' ชม./วัน × ' + m.days + ' วัน/เดือน × 12 เดือน = <b>' + fmtN(m.kwhYear, 1) + ' kWh/ปี</b>' +
        '</div>' +
      '</div>';
    } else if (dt === 'docs') {
      content = renderAcDocsTabHtml(a);
    }

    return header + tabStrip + content;
  }

  function renderAcChangeLogTable(logs) {
    if (!logs.length) return '<div class="muted center" style="padding:18px">ยังไม่มีประวัติการแก้ไขข้อมูล</div>';
    return '<div class="scroll" style="max-height:280px"><table class="tb" style="font-size:12.5px"><thead><tr><th>เวลา</th><th>การกระทำ</th><th>รายละเอียดที่เปลี่ยน</th><th>ผู้บันทึก</th></tr></thead><tbody>' +
      logs.map(function (l) {
        return '<tr><td style="white-space:nowrap">' + esc(l.changedAt) + '</td><td><b>' + esc(l.action) + '</b></td><td>' + esc(l.summary || '-') + '</td><td>' + esc(l.changedBy || '-') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  window.openAcAuditLogModal = function () {
    var logs = (AC_STATE.data && AC_STATE.data.changeLogs) || [];
    var h = '<h2 style="color:var(--em9);margin-bottom:10px">🕘 ประวัติการเปลี่ยนแปลงทะเบียนเครื่องปรับอากาศทั้งหมด</h2>' +
      '<div class="scroll" style="max-height:62vh"><table class="tb" style="font-size:12.5px"><thead><tr><th>เวลา</th><th>รหัสเครื่อง</th><th>การกระทำ</th><th>รายละเอียด</th><th>โดย</th></tr></thead><tbody>' +
      (logs.length ? logs.map(function (l) {
        return '<tr><td style="white-space:nowrap">' + esc(l.changedAt) + '</td><td><a href="javascript:void(0)" onclick="closeM();openAcDetail(\'' + esc(l.acCode) + '\')"><b>' + esc(l.acCode) + '</b></a></td><td>' + esc(l.action) + '</td><td>' + esc(l.summary) + '</td><td>' + esc(l.changedBy) + '</td></tr>';
      }).join('') : '<tr><td colspan="5" class="center muted">ยังไม่มีประวัติ</td></tr>') +
      '</tbody></table></div>';
    acModal(h);
  };

  /* ---------- Docs & Photos Tab (#8) ---------- */
  function renderAcDocsTabHtml(a) {
    var docs = Array.isArray(a.docs) ? a.docs : [];
    return '<div class="grid2" style="margin-bottom:14px">' +
      '<div class="card">' +
        '<div class="sec-title"><h3>📷 ภาพเครื่องปรับอากาศ</h3>' +
          '<label class="btn sm blue" style="cursor:pointer;margin:0">📤 อัปโหลดภาพ<input type="file" accept="image/*" class="hidden" onchange="uploadAcMediaFile(\'' + esc(a.acCode) + '\',\'PHOTO\',this)"></label>' +
        '</div>' +
        (a.photoUrl
          ? '<div style="text-align:center"><a href="' + esc(a.photoUrl) + '" target="_blank"><img src="' + esc(a.photoUrl) + '" style="max-width:100%;max-height:240px;border-radius:14px;border:1px solid #cbd5e1"></a>' +
            '<div style="margin-top:8px"><button type="button" class="btn sm light" style="color:#dc2626" onclick="delAcMedia(\'' + esc(a.acCode) + '\',\'\',\'PHOTO\')">🗑️ ลบภาพ</button></div></div>'
          : '<div class="muted center" style="padding:38px 12px;border:1.5px dashed #cbd5e1;border-radius:14px">ยังไม่มีภาพเครื่องปรับอากาศ</div>') +
      '</div>' +
      '<div class="card">' +
        '<div class="sec-title"><h3>🏷️ ภาพป้ายสเปก (Nameplate)</h3>' +
          '<label class="btn sm blue" style="cursor:pointer;margin:0">📤 อัปโหลดป้ายสเปก<input type="file" accept="image/*" class="hidden" onchange="uploadAcMediaFile(\'' + esc(a.acCode) + '\',\'NAMEPLATE\',this)"></label>' +
        '</div>' +
        (a.nameplateUrl
          ? '<div style="text-align:center"><a href="' + esc(a.nameplateUrl) + '" target="_blank"><img src="' + esc(a.nameplateUrl) + '" style="max-width:100%;max-height:240px;border-radius:14px;border:1px solid #cbd5e1"></a>' +
            '<div style="margin-top:8px"><button type="button" class="btn sm light" style="color:#dc2626" onclick="delAcMedia(\'' + esc(a.acCode) + '\',\'\',\'NAMEPLATE\')">🗑️ ลบภาพ</button></div></div>'
          : '<div class="muted center" style="padding:38px 12px;border:1.5px dashed #cbd5e1;border-radius:14px">ยังไม่มีภาพป้ายสเปก (แนะนำถ่ายเก็บไว้ใช้อ้างอิงรุ่น/BTU/Amp)</div>') +
      '</div>' +
    '</div>' +
    '<div class="card">' +
      '<div class="sec-title"><h3>📎 เอกสารประกอบ (คู่มือ / ใบรับประกัน / ใบเสนอราคา / เอกสารโครงการ)</h3>' +
        '<button type="button" class="btn sm" onclick="openAcUploadDocModal(\'' + esc(a.acCode) + '\')">+ อัปโหลดเอกสาร</button>' +
      '</div>' +
      (docs.length ? '<div class="scroll"><table class="tb"><thead><tr><th>ชื่อเอกสาร</th><th>หมวดหมู่</th><th>วันที่อัปโหลด</th><th>จัดการ</th></tr></thead><tbody>' +
        docs.map(function (doc) {
          return '<tr><td><b>' + esc(doc.title || doc.fileName) + '</b><div class="muted" style="font-size:11.5px">' + esc(doc.fileName || '') + '</div></td>' +
            '<td><span class="badge b-locked">' + esc(doc.category || 'เอกสาร') + '</span></td>' +
            '<td class="muted">' + esc(doc.uploadedAt || '-') + '</td>' +
            '<td style="white-space:nowrap"><a class="btn sm blue" href="' + esc(doc.url) + '" target="_blank">👁️ เปิดดู</a> <button type="button" class="btn sm" style="background:#fee2e2;color:#b91c1c" onclick="delAcMedia(\'' + esc(a.acCode) + '\',\'' + esc(doc.id) + '\',\'DOC\')">🗑️</button></td></tr>';
        }).join('') + '</tbody></table></div>'
      : '<div class="muted center" style="padding:26px">ยังไม่มีเอกสารแนบเพิ่มเติม</div>') +
    '</div>';
  }
  window.uploadAcMediaFile = function (acCode, targetType, input) {
    var f = input.files && input.files[0]; if (!f) return;
    acReadFilePayload(f, function (res) {
      if (!res) return;
      loading(true, 'กำลังอัปโหลดขึ้น Google Drive...');
      callApi('uploadAcMedia', { pin: PIN, acCode: acCode, targetType: targetType, fileData: res.fileData, fileName: res.fileName }).then(function () {
        loading(false); toast('อัปโหลดเรียบร้อย ✓'); loadAcData(true);
      }).catch(fail);
    });
    input.value = '';
  };
  window.openAcUploadDocModal = function (acCode) {
    window._acDocFile = null;
    var h = '<h2 style="color:var(--em9);margin-bottom:10px">📎 อัปโหลดเอกสารประกอบ (' + esc(acCode) + ')</h2>' +
      '<label class="field"><span>ชื่อเอกสาร</span><input id="acdTitle" class="input" placeholder="เช่น คู่มือการใช้งาน / ใบรับประกันคอมเพรสเซอร์"></label>' +
      '<label class="field"><span>หมวดหมู่</span><select id="acdCat" class="input"><option>คู่มือ / สเปก (Catalog)</option><option>ใบรับประกัน</option><option>เอกสารตรวจรับ / จัดซื้อ</option><option>รายงานการซ่อม / PM</option><option>เอกสารประกอบ Green Office</option></select></label>' +
      '<label class="field"><span>เลือกไฟล์ (PDF / รูปภาพ / Word / Excel ไม่เกิน 8 MB)</span><input type="file" class="input" accept=".pdf,image/*,.doc,.docx,.xls,.xlsx" onchange="acReadFilePayloadProxy(this)"></label>' +
      '<div id="acdInfo" class="muted" style="font-size:12.5px;margin-bottom:12px"></div>' +
      '<div class="row wrap" style="justify-content:flex-end"><button class="btn light" onclick="closeM()">ยกเลิก</button><button class="btn" onclick="submitAcDocModal(\'' + esc(acCode) + '\')">📤 อัปโหลดเอกสาร</button></div>';
    acModal(h);
  };
  window.acReadFilePayloadProxy = function (input) {
    var f = input.files && input.files[0]; if (!f) return;
    acReadFilePayload(f, function (res) {
      window._acDocFile = res;
      var el = document.getElementById('acdInfo');
      if (el && res) el.innerHTML = '✅ พร้อมอัปโหลด: <b>' + esc(res.fileName) + '</b>';
    });
  };
  window.submitAcDocModal = function (acCode) {
    if (!window._acDocFile) return toast('กรุณาเลือกไฟล์ก่อน');
    loading(true, 'กำลังอัปโหลดเอกสาร...');
    callApi('uploadAcMedia', {
      pin: PIN, acCode: acCode, targetType: 'DOC',
      title: document.getElementById('acdTitle').value.trim(),
      docCategory: document.getElementById('acdCat').value,
      fileData: window._acDocFile.fileData, fileName: window._acDocFile.fileName
    }).then(function () {
      loading(false); closeM(); window._acDocFile = null; toast('อัปโหลดเอกสารเรียบร้อย ✓'); loadAcData(true);
    }).catch(fail);
  };
  window.delAcMedia = function (acCode, docId, tType) {
    if (!confirm('ยืนยันลบไฟล์นี้?')) return;
    loading(true, 'กำลังลบ...');
    callApi('deleteAcMediaDoc', { pin: PIN, acCode: acCode, docId: docId, targetType: tType }).then(function () {
      loading(false); toast('ลบเรียบร้อย'); loadAcData(true);
    }).catch(fail);
  };

  /* ---------- Add / Edit Machine Form (#1-#7) ---------- */
  window.openAcFormModal = function (acCode) {
    var d = AC_STATE.data;
    var a = acCode ? acByCode(acCode) : null;
    var defB = (a && a.buildingId) || ((d.buildings && d.buildings[0]) ? d.buildings[0].id : 'B1');
    var defCode = a ? a.acCode : acSuggestCode(defB, '');
    var otherDatalistOpts = (d.assets || []).filter(function (x) { return !a || x.acCode !== a.acCode; }).map(function (x) {
      var lbl = (x.assetNo ? '[' + x.assetNo + '] ' : '') + acBName(x.buildingId) + ' ' + (x.floor || '') + ' ' + (x.room || '') + (x.btu ? ' • ' + x.btu + ' BTU' : '') + (x.brand ? ' • ' + x.brand : '');
      return '<option value="' + esc(x.acCode) + '">' + esc(lbl.trim()) + '</option>';
    }).join('');

    window._acFormScanPhoto = null;
    var h = '<h2 style="color:var(--em9);margin-bottom:10px">' + (a ? '✏️ แก้ไขทะเบียนเครื่อง ' + esc(a.acCode) : '❄️ เพิ่มเครื่องปรับอากาศเข้าทะเบียนกลาง') + '</h2>' +
      '<input type="hidden" id="acfOrigCode" value="' + esc(a ? a.acCode : '') + '">' +
      '<div style="border:1.5px solid #bae6fd;background:linear-gradient(135deg,#f0f9ff 0%,#ecfeff 100%);border-radius:14px;padding:11px 13px;margin-bottom:10px">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">' +
          '<div><div style="font-weight:800;font-size:14px;color:#0369a1">🤖 AI สแกนป้ายสเปกแอร์ (Nameplate / ฉลากเบอร์ 5) เติมข้อมูลอัตโนมัติ</div>' +
          '<div class="muted" style="font-size:12px">ถ่ายหรือเลือกรูปป้ายข้างคอยล์เย็น/คอยล์ร้อน AI จะอ่าน ยี่ห้อ รุ่น S/N BTU SEER และสารทำความเย็นให้ทันที</div></div>' +
          '<div class="row wrap" style="gap:6px">' +
            '<label class="btn sm blue" style="cursor:pointer;margin:0">📷 ถ่ายรูปป้าย<input type="file" accept="image/*" capture="environment" class="hidden" onchange="aiScanNameplateInForm(this)"></label>' +
            '<label class="btn sm light" style="cursor:pointer;margin:0">🖼️ เลือกรูป<input type="file" accept="image/*" class="hidden" onchange="aiScanNameplateInForm(this)"></label>' +
          '</div>' +
        '</div>' +
        '<div id="acfAiStatus" class="hidden" style="margin-top:8px;background:#fff;border:1px solid #cbd5e1;border-radius:10px;padding:8px 10px;font-size:12.5px"></div>' +
      '</div>' +
      '<div style="font-weight:800;color:#0369a1;margin:8px 0 6px">1. ข้อมูลทั่วไปและตำแหน่งติดตั้ง</div>' +
      '<div class="grid2" style="gap:9px">' +
        '<label class="field"><span>รหัสประจำเครื่อง (ไม่ซ้ำ) *</span><div style="display:flex;gap:6px"><input id="acfCode" class="input" value="' + esc(defCode) + '" oninput="this.dataset.manual=\'1\'" placeholder="เช่น AC-B1-304-01"><button type="button" class="btn sm light" title="แนะนำรหัส" onclick="acSuggestCodeInForm()">✨</button></div></label>' +
        '<label class="field"><span>หมายเลขครุภัณฑ์</span><input id="acfAssetNo" class="input" value="' + esc(a ? a.assetNo : '') + '" placeholder="เช่น B1000-41200010003/ร.53-5"></label>' +
        '<label class="field"><span>ชื่อเรียกเครื่องปรับอากาศ *</span><input id="acfName" class="input" value="' + esc(a ? a.name : '') + '" placeholder="เช่น แอร์ติดผนัง ฝั่งหน้าห้อง"></label>' +
        '<label class="field"><span>ชนิดแอร์</span><select id="acfType" class="input">' + AC_TYPES.map(function (t) { return '<option' + (a && a.acType === t ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('') + '</select></label>' +
        '<label class="field"><span>สถานะเครื่อง</span><select id="acfStatus" class="input">' + AC_STATUSES.map(function (s) { return '<option' + (a && a.status === s ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') + '</select></label>' +
        '<label class="field"><span>อาคาร *</span><select id="acfBuild" class="input" onchange="acOnFormBuildChange()">' +
          (d.buildings || []).map(function (b) { return '<option value="' + esc(b.id) + '"' + (b.id === defB ? ' selected' : '') + '>' + esc(b.name) + '</option>'; }).join('') +
        '</select></label>' +
        '<label class="field"><span>ชั้น</span><select id="acfFloor" class="input">' + acFloorOpts(defB, a ? a.floor : '') + '</select></label>' +
        '<label class="field"><span>ห้อง *</span><input id="acfRoom" class="input" value="' + esc(a ? a.room : '') + '" placeholder="เช่น ห้อง 304 / ห้องประชุม"></label>' +
        '<label class="field"><span>สถานที่ติดตั้ง / ตำแหน่งติดตั้ง</span><input id="acfPos" class="input" value="' + esc(a ? a.position : '') + '" placeholder="เช่น ผนังทิศเหนือ เหนือประตู / ห้องปฏิบัติการฝั่งซ้าย"></label>' +
        '<label class="field"><span>ภาควิชา / หน่วยงาน</span><select id="acfDept" class="input">' + acDeptOpts(a ? a.dept : '') + '</select></label>' +
        '<label class="field"><span>วันที่ / ปีที่ติดตั้ง (พ.ศ.)</span><input id="acfYear" type="text" class="input" value="' + esc(a ? a.installYear : '') + '" placeholder="เช่น 15/06/2565 หรือ 2565"></label>' +
      '</div>' +
      '<div style="font-weight:800;color:#0369a1;margin:10px 0 6px">2. ข้อมูลทางเทคนิค (สเปกเครื่อง &amp; ไฟฟ้า)</div>' +
      '<div class="grid2" style="gap:9px">' +
        '<label class="field"><span>ยี่ห้อ (Brand)</span><input id="acfBrand" class="input" value="' + esc(a ? a.brand : '') + '" placeholder="เช่น Daikin / Mitsubishi / Carrier"></label>' +
        '<label class="field"><span>รุ่น (Model)</span><input id="acfModel" class="input" value="' + esc(a ? a.model : '') + '" placeholder="เช่น FTKZ18VV2S"></label>' +
        '<label class="field"><span>Serial Number</span><input id="acfSerial" class="input" value="' + esc(a ? a.serialNo : '') + '" placeholder="S/N บนป้ายสเปก"></label>' +
        '<label class="field"><span>ขนาดทำความเย็น (BTU/hr) *</span><input id="acfBtu" type="number" class="input" value="' + esc(a ? a.btu : '') + '" placeholder="เช่น 18000 / 24000 / 36000"></label>' +
        '<label class="field"><span>ประเภทระบบ</span><select id="acfInv" class="input"><option value="Inverter"' + (!a || a.inverterType === 'Inverter' ? ' selected' : '') + '>Inverter (ประหยัดไฟ)</option><option value="Non-Inverter"' + (a && a.inverterType === 'Non-Inverter' ? ' selected' : '') + '>Non-Inverter (Fixed Speed)</option></select></label>' +
        '<label class="field"><span>แรงดันไฟฟ้า (V)</span><input id="acfVolt" type="number" class="input" value="' + esc(a ? a.voltageV : '220') + '" placeholder="220 หรือ 380"></label>' +
        '<label class="field"><span>กระแสไฟฟ้าพิกัด (A)</span><input id="acfAmp" type="number" step="0.01" class="input" value="' + esc(a ? a.ratedCurrentA : '') + '" placeholder="เช่น 7.5"></label>' +
        '<label class="field"><span>กำลังไฟฟ้า (W) <button type="button" class="btn sm light" style="padding:1px 7px;font-size:11px" onclick="acAutoEstimatePowerW()">ประมาณจาก BTU/SEER</button></span><input id="acfWatt" type="number" class="input" value="' + esc(a ? a.powerW : '') + '" placeholder="เช่น 1550"></label>' +
        '<label class="field"><span>ชนิดค่าประสิทธิภาพ</span><select id="acfEffType" class="input"><option value="SEER"' + (!a || a.efficiencyType === 'SEER' ? ' selected' : '') + '>SEER</option><option value="EER"' + (a && a.efficiencyType === 'EER' ? ' selected' : '') + '>EER</option></select></label>' +
        '<label class="field"><span>ค่า SEER / EER</span><input id="acfSeer" type="number" step="0.01" class="input" value="' + esc(a ? a.seerEer : '') + '" placeholder="เช่น 21.5"></label>' +
      '</div>' +
      '<div style="font-weight:800;color:#0369a1;margin:10px 0 6px">3. สารทำความเย็น ชั่วโมงใช้งาน และการเชื่อมโยงเครื่องเดิม/ใหม่</div>' +
      '<div class="grid2" style="gap:9px">' +
        '<label class="field"><span>ชนิดสารทำความเย็น</span><select id="acfRef" class="input" onchange="acOnRefChange(this.value)">' + AC_REFRIGERANTS.map(function (r) { return '<option value="' + esc(r.name) + '"' + (((a && a.refrigerant) || 'R-32') === r.name ? ' selected' : '') + '>' + esc(r.name) + '</option>'; }).join('') + '</select></label>' +
        '<label class="field"><span>ปริมาณสารฯ (kg) &amp; ค่า GWP</span><div style="display:flex;gap:6px"><input id="acfRefKg" type="number" step="0.01" class="input" value="' + esc(a ? a.refChargeKg : '') + '" placeholder="kg เช่น 1.1"><input id="acfGwp" type="number" class="input" value="' + esc(a ? a.gwpValue : '675') + '" placeholder="GWP"></div></label>' +
        '<label class="field"><span>ข้อมูลสารทำความเย็นเพิ่มเติม</span><input id="acfRefNote" class="input" value="' + esc(a ? a.refNote : '') + '" placeholder="หมายเหตุสารทำความเย็น"></label>' +
        '<label class="field"><span>ใช้งาน (ชม./วัน และ วัน/เดือน)</span><div style="display:flex;gap:6px"><input id="acfHrs" type="number" step="0.5" class="input" value="' + esc(a ? a.hoursPerDay : '8') + '" placeholder="ชม./วัน"><input id="acfDays" type="number" class="input" value="' + esc(a ? a.daysPerMonth : '22') + '" placeholder="วัน/เดือน"></div></label>' +
        '<datalist id="acfOtherAcList">' + otherDatalistOpts + '</datalist>' +
        '<label class="field"><span>เปลี่ยนแทนเครื่องเดิม (ถ้ามี) <small style="color:#059669;font-weight:600">• ปลดระวางเครื่องเก่าอัตโนมัติ</small></span>' +
          '<div style="display:flex;gap:5px"><input id="acfReplaces" list="acfOtherAcList" class="input" placeholder="พิมพ์ค้นหารหัสเครื่อง / เลขครุภัณฑ์ / ห้อง..." oninput="acUpdateLinkHint(\'acfReplaces\',\'acfReplacesHint\')" autocomplete="off"><button type="button" class="btn sm light" title="ล้างค่า" onclick="document.getElementById(\'acfReplaces\').value=\'\';acUpdateLinkHint(\'acfReplaces\',\'acfReplacesHint\')">✕</button></div>' +
          '<div id="acfReplacesHint" class="muted" style="font-size:11.5px;margin-top:3px"></div>' +
        '</label>' +
        '<label class="field"><span>ถูกเปลี่ยนเป็นเครื่องใหม่รหัส (ถ้าปลดระวาง)</span>' +
          '<div style="display:flex;gap:5px"><input id="acfReplacedBy" list="acfOtherAcList" class="input" placeholder="พิมพ์ค้นหารหัสเครื่องใหม่ / เลขครุภัณฑ์ / ห้อง..." oninput="acUpdateLinkHint(\'acfReplacedBy\',\'acfReplacedByHint\')" autocomplete="off"><button type="button" class="btn sm light" title="ล้างค่า" onclick="document.getElementById(\'acfReplacedBy\').value=\'\';acUpdateLinkHint(\'acfReplacedBy\',\'acfReplacedByHint\')">✕</button></div>' +
          '<div id="acfReplacedByHint" class="muted" style="font-size:11.5px;margin-top:3px"></div>' +
        '</label>' +
      '</div>' +
      '<label class="field"><span>หมายเหตุเพิ่มเติม</span><textarea id="acfNote" class="input" rows="2">' + esc(a ? a.note : '') + '</textarea></label>' +
      '<div class="row wrap" style="justify-content:flex-end">' +
        '<button type="button" class="btn light" onclick="closeM()">ยกเลิก</button>' +
        '<button type="button" class="btn" onclick="saveAcFormSubmit()">💾 บันทึกลงทะเบียนกลาง</button>' +
      '</div>';
    acModal(h);
    if (a && a.replacesCode) { document.getElementById('acfReplaces').value = a.replacesCode; acUpdateLinkHint('acfReplaces', 'acfReplacesHint'); }
    if (a && a.replacedByCode) { document.getElementById('acfReplacedBy').value = a.replacedByCode; acUpdateLinkHint('acfReplacedBy', 'acfReplacedByHint'); }
  };
  window.acResolveCodeInput = function (raw) {
    var v = String(raw || '').trim();
    if (!v) return '';
    var norm = acNormCode(v);
    var list = (AC_STATE.data && AC_STATE.data.assets) || [];
    var hit = list.filter(function (x) { return x.acCode === norm; })[0];
    if (hit) return hit.acCode;
    var vl = v.toLowerCase();
    var vCore = acAssetCoreKey(vl);
    var byAsset = list.filter(function (x) {
      if (!x.assetNo) return false;
      if (x.assetNo.toLowerCase() === vl) return true;
      return !!(vCore && acAssetCoreKey(x.assetNo) === vCore);
    })[0];
    return byAsset ? byAsset.acCode : norm;
  };
  window.acUpdateLinkHint = function (inputId, hintId) {
    var inp = document.getElementById(inputId);
    var hint = document.getElementById(hintId);
    if (!inp || !hint) return;
    var raw = inp.value.trim();
    if (!raw) { hint.innerHTML = ''; return; }
    var resolved = acResolveCodeInput(raw);
    var hit = acByCode(resolved);
    if (hit) {
      var extraBtn = (inputId === 'acfReplaces' && !document.getElementById('acfOrigCode').value)
        ? ' <button type="button" class="btn sm light" style="padding:1px 7px;font-size:11px;margin-left:4px" onclick="acApplyCodeFromOld(\'' + esc(hit.acCode) + '\')">✨ ตั้งรหัสต่อจากเครื่องเก่า</button>'
        : '';
      hint.innerHTML = '<span style="color:#059669;font-weight:700">✅ ' + esc(hit.acCode) + '</span>' + (hit.assetNo ? ' <span style="font-family:monospace;color:#0f766e">[' + esc(hit.assetNo) + ']</span>' : '') + ' • ' + esc(acBName(hit.buildingId) + ' ' + (hit.floor || '') + ' ' + (hit.room || '')) + (hit.btu ? ' (' + fmtN(hit.btu) + ' BTU)' : '') + extraBtn;
    } else {
      hint.innerHTML = '<span style="color:#d97706">⚠️ ยังไม่ตรงรหัสเครื่องในทะเบียน (กรุณาเลือกจากรายการที่แสดง)</span>';
    }
  };
  window.acApplyCodeFromOld = function (oldCode) {
    var oldA = acByCode(oldCode);
    if (!oldA) return;
    var yrVal = (document.getElementById('acfYear') && document.getElementById('acfYear').value) || '';
    var yrBe = acParseYearBeNum(yrVal, (document.getElementById('acfAssetNo') && document.getElementById('acfAssetNo').value) || '') || (new Date().getFullYear() + 543);
    var suf = String(yrBe).slice(-2);
    var base = oldA.acCode.replace(/-\d{2}$/, function (m) { return m.length === 3 ? m : ''; });
    var cand = oldA.acCode + '-' + suf;
    var i = 2;
    while (acByCode(cand)) { cand = oldA.acCode + '-' + suf + '-' + (i++); }
    var codeEl = document.getElementById('acfCode');
    if (codeEl) { codeEl.value = cand; codeEl.dataset.manual = '1'; }
    if (oldA.buildingId && document.getElementById('acfBuild')) {
      document.getElementById('acfBuild').value = oldA.buildingId;
      document.getElementById('acfFloor').innerHTML = acFloorOpts(oldA.buildingId, oldA.floor || '');
    }
    if (oldA.room && document.getElementById('acfRoom') && !document.getElementById('acfRoom').value.trim()) document.getElementById('acfRoom').value = oldA.room;
    if (oldA.position && document.getElementById('acfPos') && !document.getElementById('acfPos').value.trim()) document.getElementById('acfPos').value = oldA.position;
    if (oldA.dept && document.getElementById('acfDept') && !document.getElementById('acfDept').value) document.getElementById('acfDept').value = oldA.dept;
    toast('✨ ตั้งรหัสใหม่เป็น ' + cand + ' และดึงตำแหน่งห้องจากเครื่องเก่าแล้ว ✓');
  };
  window.acOnFormBuildChange = function () {
    var b = document.getElementById('acfBuild').value;
    document.getElementById('acfFloor').innerHTML = acFloorOpts(b, '');
    if (!document.getElementById('acfOrigCode').value && document.getElementById('acfCode').dataset.manual !== '1') {
      document.getElementById('acfCode').value = acSuggestCode(b, document.getElementById('acfRoom').value);
    }
  };
  window.acSuggestCodeInForm = function () {
    var b = document.getElementById('acfBuild').value;
    var r = document.getElementById('acfRoom').value;
    var c = document.getElementById('acfCode');
    c.dataset.manual = '0';
    c.value = acSuggestCode(b, r);
  };
  window.acOnRefChange = function (val) {
    var gwp = acRefDefaultGwp(val);
    if (gwp !== '') document.getElementById('acfGwp').value = gwp;
  };
  window.acAutoEstimatePowerW = function () {
    var btu = parseFloat(document.getElementById('acfBtu').value) || 0;
    var seer = parseFloat(document.getElementById('acfSeer').value) || 0;
    var v = parseFloat(document.getElementById('acfVolt').value) || 220;
    var a = parseFloat(document.getElementById('acfAmp').value) || 0;
    if (btu > 0 && seer > 0) document.getElementById('acfWatt').value = Math.round(btu / (seer * 3.412));
    else if (a > 0) document.getElementById('acfWatt').value = Math.round(v * a * 0.9);
    else if (btu > 0) document.getElementById('acfWatt').value = Math.round(btu / 11);
    else toast('กรอก BTU/SEER หรือ V/A ก่อนครับ');
  };
  window.saveAcFormSubmit = function () {
    var obj = {
      origCode: document.getElementById('acfOrigCode').value,
      acCode: acNormCode(document.getElementById('acfCode').value),
      assetNo: document.getElementById('acfAssetNo').value.trim(),
      name: document.getElementById('acfName').value.trim(),
      acType: document.getElementById('acfType').value,
      status: document.getElementById('acfStatus').value,
      buildingId: document.getElementById('acfBuild').value,
      floor: document.getElementById('acfFloor').value,
      room: document.getElementById('acfRoom').value.trim(),
      position: document.getElementById('acfPos').value.trim(),
      dept: document.getElementById('acfDept').value,
      installYear: document.getElementById('acfYear').value.trim(),
      brand: document.getElementById('acfBrand').value.trim(),
      model: document.getElementById('acfModel').value.trim(),
      serialNo: document.getElementById('acfSerial').value.trim(),
      btu: document.getElementById('acfBtu').value.trim(),
      inverterType: document.getElementById('acfInv').value,
      voltageV: document.getElementById('acfVolt').value.trim(),
      ratedCurrentA: document.getElementById('acfAmp').value.trim(),
      powerW: document.getElementById('acfWatt').value.trim(),
      efficiencyType: document.getElementById('acfEffType').value,
      seerEer: document.getElementById('acfSeer').value.trim(),
      refrigerant: document.getElementById('acfRef').value,
      refChargeKg: document.getElementById('acfRefKg').value.trim(),
      gwpValue: document.getElementById('acfGwp').value.trim(),
      refNote: document.getElementById('acfRefNote').value.trim(),
      hoursPerDay: document.getElementById('acfHrs').value.trim() || '8',
      daysPerMonth: document.getElementById('acfDays').value.trim() || '22',
      replacesCode: acResolveCodeInput(document.getElementById('acfReplaces').value),
      replacedByCode: acResolveCodeInput(document.getElementById('acfReplacedBy').value),
      note: document.getElementById('acfNote').value.trim()
    };
    if (!obj.acCode) return toast('กรุณากำหนดรหัสประจำเครื่อง');
    if (!obj.name) obj.name = obj.acType + (obj.room ? ' ' + obj.room : '');
    loading(true, 'กำลังบันทึกลงฐานข้อมูลกลาง...');
    callApi('saveAcAsset', { pin: PIN, asset: obj }).then(function (r) {
      var pendingScan = window._acFormScanPhoto;
      var saveNpChk = document.getElementById('acfSaveNameplateChk');
      if (pendingScan && saveNpChk && saveNpChk.checked) {
        loading(true, 'กำลังอัปโหลดภาพป้ายสเปกขึ้นทะเบียน...');
        return callApi('uploadAcMedia', {
          pin: PIN, acCode: r.acCode, targetType: 'NAMEPLATE',
          fileData: pendingScan.fileData, fileName: pendingScan.fileName
        }).then(function () { return r; }).catch(function () { return r; });
      }
      return r;
    }).then(function (r) {
      loading(false); closeM(); window._acFormScanPhoto = null;
      toast('บันทึกทะเบียน ' + r.acCode + ' เรียบร้อย ✓' + (r.autoRetiredCode ? (' (ปลดระวาง ' + r.autoRetiredCode + ' อัตโนมัติ)') : ''), 5000);
      if (AC_STATE.tab === 'detail') AC_STATE.detailCode = r.acCode;
      loadAcData(true);
    }).catch(fail);
  };
  window.delAcAsset = function (acCode) {
    if (!confirm('ยืนยันลบเครื่องปรับอากาศรหัส ' + acCode + ' ออกจากทะเบียนกลาง?\n(ประวัติกิจกรรมที่เชื่อมกับรหัสนี้จะถูกลบด้วย)')) return;
    loading(true, 'กำลังลบ...');
    callApi('deleteAcAsset', { pin: PIN, acCode: acCode }).then(function () {
      loading(false); toast('ลบ ' + acCode + ' เรียบร้อย');
      if (AC_STATE.tab === 'detail' && AC_STATE.detailCode === acCode) AC_STATE.tab = 'registry';
      loadAcData(true);
    }).catch(fail);
  };

  /* ---------- 3. Activities Hub & Modal (PM / ล้างแอร์ / ซ่อม / เปลี่ยนเครื่อง #10) ---------- */
  function acActStatusBadge(st) {
    if (st === 'ดำเนินการแล้ว') return '<span class="badge b-verified">✅ ดำเนินการแล้ว</span>';
    if (st === 'รออะไหล่/กำลังซ่อม') return '<span class="badge" style="background:#fee2e2;color:#b91c1c">🔧 รออะไหล่/กำลังซ่อม</span>';
    if (st === 'นัดหมายแล้ว') return '<span class="badge" style="background:#fef3c7;color:#b45309">📅 นัดหมายแล้ว</span>';
    return '<span class="badge b-pending">' + esc(st || '-') + '</span>';
  }
  function getFilteredAcActivities() {
    var d = AC_STATE.data || {}, f = AC_STATE.filters;
    return (d.activities || []).filter(function (r) {
      if (f.actType && r.actType !== f.actType) return false;
      if (f.actCode && r.acCode !== f.actCode) return false;
      if (f.actMonth && r.monthKey !== f.actMonth) return false;
      if (f.actStatus && r.status !== f.actStatus) return false;
      if (f.actB) {
        var a = acByCode(r.acCode);
        if (!a || a.buildingId !== f.actB) return false;
      }
      return true;
    });
  }
  function acBuildActivityExportRows(rows) {
    var typeMap = { PM: 'ตรวจบำรุงรักษา (PM)', CLEAN: 'ล้างแอร์', REPAIR: 'ซ่อมแซม', REPLACE: 'เปลี่ยนเครื่อง' };
    return (rows || []).map(function (r, idx) {
      var a = acByCode(r.acCode);
      var age = a ? acAgeYears(a.installYear, a.assetNo) : null;
      var yrBe = a ? acParseYearBeNum(a.installYear, a.assetNo) : null;
      var instTxt = a ? (a.installYear || (yrBe ? ('พ.ศ. ' + yrBe) : '')) : '';
      var locTxt = a ? ([acBName(a.buildingId), a.floor, a.room].filter(Boolean).join(' ') + (a.position ? (' (' + a.position + ')') : '')) : '-';
      var bm = r.beforeMetrics || {}, am = r.afterMetrics || {};
      var metParts = [];
      if (bm.currentA || am.currentA) metParts.push('Amp: ' + (bm.currentA || '-') + '→' + (am.currentA || '-') + 'A');
      if (bm.tempC || am.tempC) metParts.push('Temp: ' + (bm.tempC || '-') + '→' + (am.tempC || '-') + '°C');
      return {
        no: idx + 1,
        actDate: r.actDate || '',
        actTypeLabel: typeMap[r.actType] || r.actType || '',
        actStatus: r.status || '',
        acCode: r.acCode || '',
        assetNo: (a && a.assetNo) || '',
        location: locTxt,
        building: a ? acBName(a.buildingId) : '',
        floor: (a && a.floor) || '',
        room: (a && a.room) || '',
        brandModel: a ? (((a.brand || '') + ' ' + (a.model || '')).trim() || '-') : '-',
        btu: (a && a.btu) || '',
        installYear: instTxt,
        age: age == null ? '' : age,
        refrigerant: (a && a.refrigerant) || '',
        machineStatus: (a && a.status) || '',
        title: r.title || '',
        detail: r.detail || '',
        vendorTech: r.vendorTech || '',
        costBaht: parseFloat(r.costBaht) || 0,
        refReplacementCode: r.refReplacementCode || '',
        metrics: metParts.join(' | '),
        docUrl: r.docUrl || ''
      };
    });
  }
  window.exportAcActivitiesXlsx = function (onlyRepair) {
    var src = onlyRepair
      ? ((AC_STATE.data && AC_STATE.data.activities) || []).filter(function (r) { return r.actType === 'REPAIR'; })
      : getFilteredAcActivities();
    if (!src.length) return toast('ยังไม่มีข้อมูลประวัติซ่อม/PM ตามตัวกรองให้ Export');
    var rows = acBuildActivityExportRows(src);
    var hdr = ['ลำดับ', 'วันที่ดำเนินการ', 'ประเภทงาน', 'สถานะงาน', 'รหัสเครื่อง', 'หมายเลขครุภัณฑ์', 'สถานที่ติดตั้ง', 'อาคาร', 'ชั้น', 'ห้อง',
      'ยี่ห้อ / รุ่น', 'ขนาด BTU', 'วันที่ซื้อ/ติดตั้ง', 'อายุ(ปี)', 'สารทำความเย็น', 'สถานะเครื่องปัจจุบัน',
      'หัวข้องาน', 'อาการ / รายละเอียด', 'ช่าง / บริษัท', 'ค่าใช้จ่าย(บาท)', 'รหัสเครื่องใหม่ที่เปลี่ยน', 'ค่าตรวจวัดก่อน-หลัง', 'ลิงก์ไฟล์แนบ'];
    var totCost = 0;
    var aoa = [hdr].concat(rows.map(function (x) {
      totCost += x.costBaht;
      return [x.no, x.actDate, x.actTypeLabel, x.actStatus, x.acCode, x.assetNo, x.location, x.building, x.floor, x.room,
        x.brandModel, x.btu, x.installYear, x.age, x.refrigerant, x.machineStatus,
        x.title, x.detail, x.vendorTech, x.costBaht || '', x.refReplacementCode, x.metrics, x.docUrl];
    }));
    aoa.push(['รวม', rows.length + ' รายการ', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', totCost, '', '', '']);
    ensureXlsxLib(function () {
      var wb = window.XLSX.utils.book_new();
      var ws = window.XLSX.utils.aoa_to_sheet(aoa);
      window.XLSX.utils.book_append_sheet(wb, ws, onlyRepair ? 'ประวัติซ่อมแอร์ตามทะเบียน' : 'ประวัติPM-ซ่อมตามทะเบียน');
      window.XLSX.writeFile(wb, 'AC_Repair_PM_Registry_' + ((AC_STATE.data && AC_STATE.data.today) || ymd(new Date())) + '.xlsx');
      toast('📗 Export Excel ประวัติซ่อม/PM ตามทะเบียน (' + rows.length + ' รายการ) แล้ว ✓');
    });
  };
  function acBuildActivitiesReportHtml(rows) {
    var d = AC_STATE.data || {}, set = (A && A.settings) || {};
    var totCost = 0, cntOpen = 0, cntDone = 0;
    rows.forEach(function (x) {
      totCost += x.costBaht;
      if (x.actStatus === 'ดำเนินการแล้ว') cntDone++; else cntOpen++;
    });
    return '<div style="text-align:center;margin-bottom:10px">' +
      '<div style="font-size:16px;font-weight:800;color:#065f46">รายงานประวัติการซ่อมบำรุง / PM เครื่องปรับอากาศ (อ้างอิงข้อมูลตามทะเบียนกลาง)</div>' +
      '<div style="font-size:12px;color:#334155">' + esc(set.ORG_NAME || 'คณะอุตสาหกรรมเกษตร') + ' • ทั้งหมด ' + rows.length + ' รายการ (ดำเนินการแล้ว ' + cntDone + ' • รอดำเนินการ/กำลังซ่อม ' + cntOpen + ') • ค่าใช้จ่ายรวม ' + fmtN(totCost, 0) + ' บาท • วันที่พิมพ์ ' + esc(thaiDate(d.today)) + '</div>' +
    '</div>' +
    '<table><thead><tr>' +
      '<th>#</th><th>วันที่</th><th>ประเภท</th><th>สถานะงาน</th><th>รหัสเครื่อง / ครุภัณฑ์</th><th>สถานที่ติดตั้ง</th><th>ยี่ห้อ / BTU / อายุ</th><th>สถานะเครื่อง</th><th>หัวข้อ / อาการซ่อม</th><th>ช่าง / บริษัท</th><th>ค่าใช้จ่าย (฿)</th>' +
    '</tr></thead><tbody>' +
    rows.map(function (x) {
      return '<tr>' +
        '<td style="text-align:center">' + x.no + '</td>' +
        '<td style="white-space:nowrap">' + esc(x.actDate) + '</td>' +
        '<td style="text-align:center">' + esc(x.actTypeLabel) + '</td>' +
        '<td style="text-align:center;font-weight:700;color:' + (x.actStatus === 'ดำเนินการแล้ว' ? '#047857' : '#b91c1c') + '">' + esc(x.actStatus) + '</td>' +
        '<td><b>' + esc(x.acCode) + '</b>' + (x.assetNo ? '<br><span style="font-size:9px;color:#475569">' + esc(x.assetNo) + '</span>' : '') + '</td>' +
        '<td>' + esc(x.location) + '</td>' +
        '<td>' + esc(x.brandModel) + (x.btu ? '<br>' + fmtN(x.btu) + ' BTU' : '') + (x.age !== '' ? ' (' + x.age + ' ปี)' : '') + '</td>' +
        '<td style="text-align:center">' + esc(x.machineStatus || '-') + '</td>' +
        '<td><b>' + esc(x.title) + '</b>' + (x.detail ? '<br>' + esc(x.detail) : '') + '</td>' +
        '<td>' + esc(x.vendorTech || '-') + '</td>' +
        '<td style="text-align:right">' + (x.costBaht ? fmtN(x.costBaht, 0) : '-') + '</td>' +
      '</tr>';
    }).join('') +
    '<tr style="background:#f1f5f9;font-weight:800"><td colspan="10" style="text-align:right">รวมทั้งหมด (' + rows.length + ' รายการ)</td><td style="text-align:right">' + fmtN(totCost, 0) + ' ฿</td></tr>' +
    '</tbody></table>';
  }
  window.exportAcActivitiesWord = function () {
    var src = getFilteredAcActivities();
    if (!src.length) return toast('ยังไม่มีข้อมูลประวัติซ่อม/PM ตามตัวกรองให้ Export');
    var rows = acBuildActivityExportRows(src);
    var doc = '\uFEFF<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><style>@page{size:A4 landscape;margin:10mm}body{font-family:"TH Sarabun New","Sarabun",sans-serif;font-size:11pt;color:#0f172a}table{width:100%;border-collapse:collapse;font-size:9.5pt}th,td{border:1px solid #334155;padding:3px 5px;vertical-align:top}th{background:#e0f2fe;color:#0369a1;font-weight:bold;text-align:center}</style></head><body>' + acBuildActivitiesReportHtml(rows) + '</body></html>';
    downloadBlob('AC_Repair_PM_Registry_' + ((AC_STATE.data && AC_STATE.data.today) || ymd(new Date())) + '.doc', 'application/msword;charset=utf-8;', doc);
    toast('📝 Export Word ประวัติซ่อม/PM ตามทะเบียน (' + rows.length + ' รายการ) แล้ว ✓');
  };
  window.printAcActivitiesPdf = function () {
    var src = getFilteredAcActivities();
    if (!src.length) return toast('ยังไม่มีข้อมูลประวัติซ่อม/PM ตามตัวกรองให้พิมพ์');
    var rows = acBuildActivityExportRows(src);
    var w = window.open('', '_blank', 'width=1180,height=840');
    if (!w) return toast('กรุณาอนุญาต Pop-up เพื่อพิมพ์ / บันทึก PDF');
    w.document.write('<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>รายงานประวัติซ่อม/PM แอร์ตามทะเบียน</title>' +
      '<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700;800&display=swap" rel="stylesheet">' +
      '<style>*{box-sizing:border-box}body{font-family:"Sarabun",sans-serif;margin:8mm;color:#0f172a;font-size:10px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #334155;padding:3px 5px;vertical-align:top}th{background:#e0f2fe;color:#0369a1;font-weight:700;text-align:center}@media print{@page{size:A4 landscape;margin:7mm}body{margin:0}}</style></head><body>' +
      acBuildActivitiesReportHtml(rows) + '</body></html>');
    w.document.close();
    setTimeout(function () { try { w.focus(); w.print(); } catch (e) {} }, 450);
  };
  /* ---------- Electronic Repair Request Form (ใบแจ้งซ่อมอิเล็กทรอนิกส์ A4) ---------- */
  window.openAcRepairSlip = function (opts) {
    opts = opts || {};
    var d = AC_STATE.data || {}, set = (A && A.settings) || {};
    var act = opts.actId ? (d.activities || []).filter(function (x) { return x.id === opts.actId; })[0] : null;
    var tk = opts.reqNo ? (d.facultyTickets || []).filter(function (x) { return x.reqNo === opts.reqNo; })[0] : null;
    var code = (act && act.acCode) || opts.acCode || (tk && tk.matchedCodes && tk.matchedCodes[0]) || '';
    if (!code && tk) {
      var safeId = tk.reqNo.replace(/[^A-Z0-9]/gi, '_');
      var chk = document.querySelector('.ac-tk-chk-' + safeId + ':checked');
      if (chk) code = chk.value;
    }
    var a = code ? acByCode(code) : null;
    if (!act && !tk && a) {
      act = (d.activities || []).filter(function (x) { return x.acCode === a.acCode && x.actType === 'REPAIR'; })[0] || null;
    }
    var docNo = (tk && tk.reqNo) || (act && act.id) || ('REP-' + String(d.today || ymd(new Date())).replace(/-/g, '') + '-' + (a ? a.acCode : 'AC'));
    var repDate = (act && act.actDate) || (tk && (tk.reportedYmd || tk.reportedAt)) || d.today || ymd(new Date());
    var statusTxt = (act && act.status) || (tk && tk.syncStatus) || (a && a.status) || 'รอตรวจสอบ/ดำเนินการซ่อม';
    var titleTxt = (act && act.title) || (tk && tk.issueType) || 'แจ้งซ่อมเครื่องปรับอากาศ';
    var detailTxt = (act && act.detail) || (tk && tk.detail) || '';
    var vendorTxt = (act && act.vendorTech) || '';
    var costTxt = (act && act.costBaht) ? (fmtN(act.costBaht, 0) + ' บาท') : '-';
    var reporterTxt = (act && act.createdBy) || set.REPORT_INSPECTOR_NAME || '............................................';
    var verifierTxt = set.VERIFIER_NAME || '............................................';
    var rCnt = a ? (d.activities || []).filter(function (x) { return x.acCode === a.acCode && x.actType === 'REPAIR'; }).length : 0;
    var age = a ? acAgeYears(a.installYear, a.assetNo) : null;
    var yrBe = a ? acParseYearBeNum(a.installYear, a.assetNo) : null;
    var instTxt = a ? (a.installYear || (yrBe ? ('พ.ศ. ' + yrBe) : '-')) : '-';
    var locTxt = a
      ? ([acBName(a.buildingId), a.floor, a.room].filter(Boolean).join(' ') + (a.position ? (' (' + a.position + ')') : ''))
      : ((tk && tk.location) || '-');
    var base = (typeof inspectorBaseUrl === 'function') ? inspectorBaseUrl() : '';
    var qrTarget = a ? (base + '?form=AC&ac=' + encodeURIComponent(a.acCode)) : (base || window.location.href);
    var qrUrl = 'https://api.qrserver.com/v1/create-qr-code/?size=110x110&margin=4&data=' + encodeURIComponent(qrTarget);
    var bm = (act && act.beforeMetrics) || {}, am = (act && act.afterMetrics) || {};
    var metLine = (bm.currentA || am.currentA || bm.tempC || am.tempC)
      ? ('กระแสไฟ: ' + (bm.currentA || '-') + ' → ' + (am.currentA || '-') + ' A | อุณหภูมิลม: ' + (bm.tempC || '-') + ' → ' + (am.tempC || '-') + ' °C')
      : '-';

    var slipBody = '<div class="paper">' +
      '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;border-bottom:2.5px solid #0369a1;padding-bottom:10px;margin-bottom:12px">' +
        '<div>' +
          '<div style="font-size:11.5px;font-weight:700;color:#0369a1">AGRO SHIFT • GREEN OFFICE DIGITAL PLATFORM</div>' +
          '<div style="font-size:20px;font-weight:800;color:#0f172a;margin:2px 0">ใบแจ้งซ่อมเครื่องปรับอากาศอิเล็กทรอนิกส์</div>' +
          '<div style="font-size:13px;color:#334155">' + esc(set.ORG_NAME || 'คณะอุตสาหกรรมเกษตร มหาวิทยาลัยเกษตรศาสตร์') + '</div>' +
          '<div style="margin-top:6px;font-size:12.5px"><b>เลขที่เอกสาร:</b> <span style="color:#0369a1;font-weight:800">' + esc(docNo) + '</span> &nbsp;|&nbsp; <b>วันที่แจ้ง:</b> ' + esc(thaiDate(repDate)) + ' &nbsp;|&nbsp; <b>สถานะ:</b> ' + esc(statusTxt) + '</div>' +
        '</div>' +
        '<div style="text-align:center;flex:none">' +
          '<img src="' + qrUrl + '" style="width:76px;height:76px;border:1px solid #cbd5e1;border-radius:8px;padding:2px;background:#fff">' +
          '<div style="font-size:9.5px;color:#475569;margin-top:2px">สแกนดูทะเบียนเครื่อง</div>' +
        '</div>' +
      '</div>' +

      '<div class="sec-h">ส่วนที่ 1 : ข้อมูลครุภัณฑ์เครื่องปรับอากาศ (อ้างอิงจากฐานข้อมูลทะเบียนกลาง)</div>' +
      '<table><tbody>' +
        '<tr><th style="width:20%">รหัสประจำเครื่อง</th><td style="width:30%"><b>' + esc(a ? a.acCode : '-') + '</b></td><th style="width:20%">หมายเลขครุภัณฑ์</th><td style="width:30%;font-family:monospace"><b>' + esc((a && a.assetNo) || '-') + '</b></td></tr>' +
        '<tr><th>ชื่อรายการ / ชนิด</th><td>' + esc(a ? ((a.name || '-') + ' (' + (a.acType || '-') + ')') : '-') + '</td><th>สถานที่ติดตั้ง</th><td><b>' + esc(locTxt) + '</b></td></tr>' +
        '<tr><th>ภาควิชา / หน่วยงาน</th><td>' + esc((a && a.dept) || '-') + '</td><th>ยี่ห้อ / รุ่น / S/N</th><td>' + esc(a ? (((a.brand || '-') + ' ' + (a.model || '')).trim() + (a.serialNo ? (' (S/N: ' + a.serialNo + ')') : '')) : '-') + '</td></tr>' +
        '<tr><th>ขนาด BTU / ระบบ</th><td>' + esc(a ? (fmtN(a.btu) + ' BTU • ' + (a.inverterType || '-') + ' • ' + (a.refrigerant || '-')) : '-') + '</td><th>ปีซื้อ / อายุ / ซ่อมสะสม</th><td>' + esc(instTxt) + (age != null ? (' (อายุ ' + age + ' ปี)') : '') + ' • เคยซ่อม <b>' + rCnt + '</b> ครั้ง</td></tr>' +
      '</tbody></table>' +

      '<div class="sec-h" style="margin-top:12px">ส่วนที่ 2 : รายละเอียดอาการเสียและการแจ้งซ่อม</div>' +
      '<table><tbody>' +
        '<tr><th style="width:22%">หัวข้อ / อาการที่พบ</th><td colspan="3"><b>' + esc(titleTxt) + '</b></td></tr>' +
        '<tr><th>รายละเอียดปัญหา</th><td colspan="3" style="min-height:54px;white-space:pre-line">' + esc(detailTxt || '................................................................................................................................................') + '</td></tr>' +
        '<tr><th>ช่าง / บริษัทผู้ดำเนินการ</th><td style="width:28%">' + esc(vendorTxt || '-') + '</td><th style="width:22%">ค่าใช้จ่าย (ประมาณ/จริง)</th><td style="width:28%">' + esc(costTxt) + '</td></tr>' +
        '<tr><th>ค่าตรวจวัดก่อน–หลัง</th><td colspan="3">' + esc(metLine) + '</td></tr>' +
      '</tbody></table>' +

      '<div class="sec-h" style="margin-top:12px">ส่วนที่ 3 : บันทึกผลการตรวจสอบและซ่อมแซมของช่างผู้ปฏิบัติงาน</div>' +
      '<div style="border:1px solid #334155;padding:10px 12px;font-size:12.5px;line-height:1.9">' +
        '<div><b>ผลการดำเนินการ:</b> &nbsp; ☐ ดำเนินการซ่อมเสร็จสมบูรณ์ (ใช้งานได้ปกติ) &nbsp;&nbsp; ☐ รออะไหล่ / รอเสนอราคา &nbsp;&nbsp; ☐ ไม่คุ้มซ่อม (เสนอเปลี่ยนเครื่องใหม่)</div>' +
        '<div><b>สาเหตุที่ตรวจพบ / รายการอะไหล่ที่เปลี่ยน:</b> ........................................................................................................................</div>' +
        '<div>...........................................................................................................................................................................................</div>' +
        '<div><b>การจัดการสารทำความเย็น (Green Office):</b> &nbsp; ☐ ไม่มีการปล่อยสารทำความเย็นสู่บรรยากาศ &nbsp;&nbsp; ☐ ตรวจเช็กรอยรั่วเรียบร้อย</div>' +
      '</div>' +

      '<table style="margin-top:22px;border:0"><tr>' +
        '<td style="width:33.3%;border:0;text-align:center;line-height:1.75">ลงชื่อ............................................<br>( ' + esc(reporterTxt) + ' )<br><b>ผู้แจ้งซ่อม / ผู้บันทึก</b><br>วันที่ ' + esc(thaiDate(repDate)) + '</td>' +
        '<td style="width:33.3%;border:0;text-align:center;line-height:1.75">ลงชื่อ............................................<br>( ' + esc(vendorTxt || '............................................') + ' )<br><b>ช่างผู้ตรวจสอบ / ผู้ซ่อม</b><br>วันที่ ........../........../..........</td>' +
        '<td style="width:33.3%;border:0;text-align:center;line-height:1.75">ลงชื่อ............................................<br>( ' + esc(verifierTxt) + ' )<br><b>หัวหน้างาน / ผู้อนุมัติ</b><br>วันที่ ........../........../..........</td>' +
      '</tr></table>' +
      '<div style="margin-top:14px;font-size:10.5px;color:#64748b;text-align:right;border-top:1px dashed #cbd5e1;padding-top:5px">ออกเอกสารอิเล็กทรอนิกส์จากระบบ AGRO SHIFT Green Office • พิมพ์เมื่อ ' + esc(thaiDate(d.today)) + '</div>' +
    '</div>';

    window._acLastRepairSlipHtml = slipBody;
    window._acLastRepairSlipNo = docNo;
    var w = window.open('', '_blank', 'width=880,height=920');
    if (!w) return toast('กรุณาอนุญาต Pop-up เพื่อเปิดใบแจ้งซ่อมอิเล็กทรอนิกส์');
    w.document.write('<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>ใบแจ้งซ่อม ' + esc(docNo) + '</title>' +
      '<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700;800&display=swap" rel="stylesheet">' +
      '<style>*{box-sizing:border-box}body{font-family:"Sarabun",sans-serif;background:#f1f5f9;margin:0;padding:16px;color:#0f172a;font-size:13px}' +
      '.bar{max-width:790px;margin:0 auto 12px;display:flex;gap:8px;justify-content:flex-end}' +
      '.bar button{border:0;border-radius:10px;padding:8px 14px;font-family:inherit;font-weight:700;font-size:13px;cursor:pointer}' +
      '.paper{max-width:790px;margin:0 auto;background:#fff;padding:18mm 16mm;border-radius:10px;box-shadow:0 8px 28px rgba(15,23,42,.12)}' +
      '.sec-h{background:#e0f2fe;color:#0369a1;font-weight:800;padding:5px 10px;font-size:13px;border:1px solid #334155;border-bottom:0}' +
      'table{width:100%;border-collapse:collapse}th,td{border:1px solid #334155;padding:5px 8px;vertical-align:top;text-align:left}th{background:#f8fafc;font-weight:700}' +
      '@media print{@page{size:A4 portrait;margin:10mm}body{background:#fff;padding:0}.no-print{display:none!important}.paper{box-shadow:none;padding:0;border-radius:0;max-width:100%}}</style></head><body>' +
      '<div class="bar no-print">' +
        '<button style="background:#0284c7;color:#fff" onclick="window.print()">🖨️ พิมพ์ / บันทึกเป็น PDF</button>' +
        '<button style="background:#059669;color:#fff" onclick="window.opener&&window.opener.exportLastAcRepairSlipWord&&window.opener.exportLastAcRepairSlipWord()">📝 ดาวน์โหลด Word (.doc)</button>' +
      '</div>' + slipBody + '</body></html>');
    w.document.close();
  };
  window.exportLastAcRepairSlipWord = function () {
    if (!window._acLastRepairSlipHtml) return;
    var doc = '\uFEFF<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><style>@page{size:A4 portrait;margin:12mm}body{font-family:"TH Sarabun New","Sarabun",sans-serif;font-size:13pt;color:#0f172a}.sec-h{background:#e0f2fe;color:#0369a1;font-weight:bold;padding:4px 8px;border:1px solid #334155}table{width:100%;border-collapse:collapse}th,td{border:1px solid #334155;padding:4px 6px;vertical-align:top;text-align:left}th{background:#f8fafc;font-weight:bold}</style></head><body>' + window._acLastRepairSlipHtml + '</body></html>';
    downloadBlob('AC_Repair_Request_' + String(window._acLastRepairSlipNo || 'slip').replace(/[^A-Za-z0-9_-]/g, '') + '.doc', 'application/msword;charset=utf-8;', doc);
    toast('📝 ดาวน์โหลดใบแจ้งซ่อม Word (.doc) แล้ว ✓');
  };
  function renderAcActivityTable(rows, compact) {
    if (!rows.length) return '<div class="muted center" style="padding:26px">ยังไม่มีประวัติกิจกรรมตามเงื่อนไข</div>';
    return '<div class="scroll" style="max-height:460px"><table class="tb" style="font-size:13px"><thead><tr>' +
      '<th>วันที่</th>' + (compact ? '' : '<th>รหัสเครื่อง / ครุภัณฑ์ / ตำแหน่ง</th>') + '<th>ประเภท</th><th>หัวข้อ / รายละเอียด</th><th>ช่าง / ค่าใช้จ่าย</th><th>สถานะงาน</th><th>จัดการ</th>' +
    '</tr></thead><tbody>' +
    rows.map(function (r) {
      var a = acByCode(r.acCode);
      var bm = r.beforeMetrics || {}, am = r.afterMetrics || {};
      var metTxt = (bm.currentA || am.currentA) ? ('Amp: ' + (bm.currentA || '-') + '→' + (am.currentA || '-') + 'A') : '';
      return '<tr>' +
        '<td style="white-space:nowrap"><b>' + esc(thaiDate(r.actDate)) + '</b></td>' +
        (compact ? '' : '<td><a href="javascript:void(0)" onclick="openAcDetail(\'' + esc(r.acCode) + '\')"><b>' + esc(r.acCode) + '</b></a>' + (a && a.assetNo ? '<div style="font-size:11px;color:#0f766e;font-family:monospace">' + esc(a.assetNo) + '</div>' : '') + '<div class="muted" style="font-size:11.5px">' + esc(a ? acBName(a.buildingId) + ' ' + (a.floor || '') + ' ' + (a.room || '') : '') + '</div></td>') +
        '<td>' + acActTypeBadge(r.actType) + (r.refReplacementCode ? '<div class="muted" style="font-size:11px">→ ' + esc(r.refReplacementCode) + '</div>' : '') + '</td>' +
        '<td><b>' + esc(r.title) + '</b>' + (r.detail ? '<div class="muted" style="font-size:12px">' + esc(r.detail) + '</div>' : '') + (metTxt ? '<div class="muted" style="font-size:11px">📊 ' + esc(metTxt) + '</div>' : '') + '</td>' +
        '<td style="font-size:12px">' + esc(r.vendorTech || '-') + (r.costBaht ? '<div><b>' + fmtN(r.costBaht) + ' ฿</b></div>' : '') + '</td>' +
        '<td style="font-size:12px;white-space:nowrap">' + acActStatusBadge(r.status) + (r.docUrl ? '<div style="margin-top:3px"><a href="' + esc(r.docUrl) + '" target="_blank">📎 ไฟล์แนบ</a></div>' : '') + '</td>' +
        '<td style="white-space:nowrap"><button type="button" class="btn sm orange" title="ออกใบแจ้งซ่อมอิเล็กทรอนิกส์ (PDF/Word)" onclick="openAcRepairSlip({actId:\'' + esc(r.id) + '\'})">📄 ใบแจ้งซ่อม</button> <button type="button" class="btn sm light" onclick="openAcActivityModal(\'' + esc(r.id) + '\')">✏️</button> <button type="button" class="btn sm" style="background:#fee2e2;color:#b91c1c" onclick="delAcActivity(\'' + esc(r.id) + '\')">🗑️</button></td>' +
      '</tr>';
    }).join('') + '</tbody></table></div>';
  }
  function renderAcActivitiesHub() {
    var d = AC_STATE.data, f = AC_STATE.filters;
    var rows = getFilteredAcActivities();
    return '<div class="card">' +
      '<div class="sec-title"><div><h3>🔧 ประวัติ PM / ล้างแอร์ / ซ่อม / เปลี่ยนเครื่อง (' + rows.length + ' รายการ)</h3>' +
        '<div class="muted" style="font-size:12.5px">อ้างอิงเครื่องปรับอากาศจากฐานข้อมูลทะเบียนกลาง (AC_Registry) • Export ข้อมูลซ่อมพร้อมเลขครุภัณฑ์และรายละเอียดตามทะเบียนได้ทันที</div></div>' +
        '<div class="row wrap" style="gap:6px">' +
          '<button type="button" class="btn sm" style="background:#059669" onclick="exportAcActivitiesXlsx(false)">📗 Export Excel</button>' +
          '<button type="button" class="btn sm light" onclick="exportAcActivitiesWord()">📝 Word</button>' +
          '<button type="button" class="btn sm light" style="border-color:#6ee7b7;color:#065f46" onclick="printAcActivitiesPdf()">🖨️ PDF</button>' +
          '<button type="button" class="btn sm blue" onclick="openAcActivityModal()">+ บันทึกประวัติใหม่</button>' +
        '</div>' +
      '</div>' +
      '<div class="row wrap" style="gap:8px;margin-bottom:12px">' +
        '<select class="input" style="width:auto;padding:7px 10px;font-size:13.5px" onchange="AC_STATE.filters.actType=this.value;setAcTab(\'activities\')">' +
          '<option value="">ทุกประเภทกิจกรรม</option><option value="PM"' + (f.actType === 'PM' ? ' selected' : '') + '>🛠️ PM ประจำรอบ</option>' +
          '<option value="CLEAN"' + (f.actType === 'CLEAN' ? ' selected' : '') + '>🧼 ล้างแอร์</option><option value="REPAIR"' + (f.actType === 'REPAIR' ? ' selected' : '') + '>🔧 ซ่อมแซม</option><option value="REPLACE"' + (f.actType === 'REPLACE' ? ' selected' : '') + '>🔄 เปลี่ยนเครื่อง</option>' +
        '</select>' +
        '<select class="input" style="width:auto;padding:7px 10px;font-size:13.5px" onchange="AC_STATE.filters.actStatus=this.value;setAcTab(\'activities\')">' +
          '<option value="">ทุกสถานะงาน</option>' +
          '<option value="รออะไหล่/กำลังซ่อม"' + (f.actStatus === 'รออะไหล่/กำลังซ่อม' ? ' selected' : '') + '>🔧 รออะไหล่/กำลังซ่อม</option>' +
          '<option value="นัดหมายแล้ว"' + (f.actStatus === 'นัดหมายแล้ว' ? ' selected' : '') + '>📅 นัดหมายแล้ว</option>' +
          '<option value="ดำเนินการแล้ว"' + (f.actStatus === 'ดำเนินการแล้ว' ? ' selected' : '') + '>✅ ดำเนินการแล้ว</option>' +
        '</select>' +
        '<select class="input" style="width:auto;padding:7px 10px;font-size:13.5px" onchange="AC_STATE.filters.actB=this.value;setAcTab(\'activities\')">' +
          '<option value="">ทุกอาคาร</option>' + (d.buildings || []).map(function (b) { return '<option value="' + esc(b.id) + '"' + (f.actB === b.id ? ' selected' : '') + '>' + esc(b.name) + '</option>'; }).join('') +
        '</select>' +
        '<select class="input" style="width:auto;max-width:250px;padding:7px 10px;font-size:13.5px" onchange="AC_STATE.filters.actCode=this.value;setAcTab(\'activities\')">' +
          '<option value="">ทุกเครื่องในทะเบียน</option>' + (d.assets || []).map(function (a) { return '<option value="' + esc(a.acCode) + '"' + (f.actCode === a.acCode ? ' selected' : '') + '>' + esc(a.acCode + ' • ' + a.room) + '</option>'; }).join('') +
        '</select>' +
        '<input type="month" class="input" style="width:auto;padding:7px 10px;font-size:13.5px" value="' + esc(f.actMonth) + '" onchange="AC_STATE.filters.actMonth=this.value;setAcTab(\'activities\')">' +
        (f.actMonth ? '<button type="button" class="btn sm light" onclick="AC_STATE.filters.actMonth=\'\';setAcTab(\'activities\')">ล้างเดือน</button>' : '') +
      '</div>' + renderAcActivityTable(rows, false) +
    '</div>';
  }
  window.openAcActivityModal = function (actId, preCode, preType) {
    var d = AC_STATE.data;
    if (!d.assets.length) { toast('กรุณาเพิ่มเครื่องปรับอากาศในทะเบียนกลางก่อนครับ'); return openAcFormModal(); }
    var act = actId ? (d.activities || []).filter(function (x) { return x.id === actId; })[0] : null;
    var code = act ? act.acCode : (preCode || d.assets[0].acCode);
    var tp = act ? act.actType : (preType || 'PM');
    var bm = (act && act.beforeMetrics) || {}, am = (act && act.afterMetrics) || {};
    window._acActDoc = null;
    var actDatalistOpts = (d.assets || []).map(function (a) {
      var lbl = (a.assetNo ? '[' + a.assetNo + '] ' : '') + acBName(a.buildingId) + ' ' + (a.floor || '') + ' ' + (a.room || '') + (a.btu ? ' • ' + a.btu + ' BTU' : '') + (a.brand ? ' • ' + a.brand : '');
      return '<option value="' + esc(a.acCode) + '">' + esc(lbl.trim()) + '</option>';
    }).join('');

    var h = '<h2 style="color:var(--em9);margin-bottom:10px">' + (act ? '✏️ แก้ไขประวัติกิจกรรมแอร์' : '🔧 บันทึกประวัติ PM / ล้างแอร์ / ซ่อม / เปลี่ยนเครื่อง') + '</h2>' +
      '<input type="hidden" id="acaId" value="' + esc(act ? act.id : '') + '">' +
      '<datalist id="acaAllAcList">' + actDatalistOpts + '</datalist>' +
      '<div class="grid2" style="gap:9px">' +
        '<label class="field"><span>เลือกรหัสเครื่อง (พิมพ์ค้นหาได้) *</span>' +
          '<div style="display:flex;gap:5px"><input id="acaCode" list="acaAllAcList" class="input" value="' + esc(code) + '" placeholder="พิมพ์รหัสเครื่อง / เลขครุภัณฑ์ / ห้อง..." oninput="acUpdateLinkHint(\'acaCode\',\'acaCodeHint\')" autocomplete="off"><button type="button" class="btn sm light" title="ล้างค่า" onclick="document.getElementById(\'acaCode\').value=\'\';acUpdateLinkHint(\'acaCode\',\'acaCodeHint\')">✕</button></div>' +
          '<div id="acaCodeHint" class="muted" style="font-size:11.5px;margin-top:3px"></div>' +
        '</label>' +
        '<label class="field"><span>ประเภทกิจกรรม *</span><select id="acaType" class="input" onchange="document.getElementById(\'acaRepBox\').classList.toggle(\'hidden\',this.value!==\'REPLACE\')">' +
          '<option value="PM"' + (tp === 'PM' ? ' selected' : '') + '>🛠️ ตรวจบำรุงรักษา (PM)</option>' +
          '<option value="CLEAN"' + (tp === 'CLEAN' ? ' selected' : '') + '>🧼 ล้างเครื่องปรับอากาศ</option>' +
          '<option value="REPAIR"' + (tp === 'REPAIR' ? ' selected' : '') + '>🔧 แจ้งซ่อม / เปลี่ยนอะไหล่</option>' +
          '<option value="REPLACE"' + (tp === 'REPLACE' ? ' selected' : '') + '>🔄 เปลี่ยนเครื่องปรับอากาศใหม่</option>' +
        '</select></label>' +
        '<label class="field"><span>วันที่ดำเนินการ *</span><input id="acaDate" type="date" class="input" value="' + esc(act ? act.actDate : d.today) + '"></label>' +
        '<label class="field"><span>สถานะ</span><select id="acaStatus" class="input"><option' + (act && act.status === 'ดำเนินการแล้ว' ? ' selected' : '') + '>ดำเนินการแล้ว</option><option' + (act && act.status === 'รออะไหล่/กำลังซ่อม' ? ' selected' : '') + '>รออะไหล่/กำลังซ่อม</option><option' + (act && act.status === 'นัดหมายแล้ว' ? ' selected' : '') + '>นัดหมายแล้ว</option></select></label>' +
        '<label class="field"><span>หัวข้องาน *</span><input id="acaTitle" class="input" value="' + esc(act ? act.title : '') + '" placeholder="เช่น ล้างแอร์ใหญ่รอบ 6 เดือน / เปลี่ยนคาปาซิเตอร์"></label>' +
        '<label class="field"><span>ช่าง / บริษัท &amp; ค่าใช้จ่าย (บาท)</span><div style="display:flex;gap:6px"><input id="acaVendor" class="input" value="' + esc(act ? act.vendorTech : '') + '" placeholder="ชื่อช่าง/บริษัท"><input id="acaCost" type="number" class="input" value="' + esc(act ? act.costBaht : '') + '" placeholder="บาท"></div></label>' +
      '</div>' +
      '<div id="acaRepBox" class="' + (tp === 'REPLACE' ? '' : 'hidden') + '" style="background:#f5f3ff;border:1.5px solid #ddd6fe;border-radius:12px;padding:10px 12px;margin-bottom:10px">' +
        '<label class="field" style="margin:0"><span>รหัสเครื่องใหม่ที่ติดตั้งแทน (พิมพ์ค้นหาได้ — ระบบจะเชื่อมเปรียบเทียบก่อน-หลังอัตโนมัติ)</span>' +
          '<div style="display:flex;gap:5px"><input id="acaRepCode" list="acaAllAcList" class="input" value="' + esc(act ? (act.refReplacementCode || '') : '') + '" placeholder="พิมพ์รหัสเครื่องใหม่ / เลขครุภัณฑ์ / ห้อง..." oninput="acUpdateLinkHint(\'acaRepCode\',\'acaRepCodeHint\')" autocomplete="off"><button type="button" class="btn sm light" title="ล้างค่า" onclick="document.getElementById(\'acaRepCode\').value=\'\';acUpdateLinkHint(\'acaRepCode\',\'acaRepCodeHint\')">✕</button></div>' +
          '<div id="acaRepCodeHint" class="muted" style="font-size:11.5px;margin-top:3px"></div>' +
        '</label>' +
      '</div>' +
      '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:10px 12px;margin-bottom:10px">' +
        '<div style="font-weight:700;font-size:13px;color:#0369a1;margin-bottom:6px">📊 ค่าตรวจวัดก่อน-หลังทำกิจกรรม (ไม่บังคับ — เช่น กระแสไฟ/อุณหภูมิลม)</div>' +
        '<div class="grid2" style="gap:8px">' +
          '<div style="display:flex;gap:6px"><input id="acaBAmp" type="number" step="0.1" class="input" value="' + esc(bm.currentA || '') + '" placeholder="กระแสก่อน (A)"><input id="acaAAmp" type="number" step="0.1" class="input" value="' + esc(am.currentA || '') + '" placeholder="กระแสหลัง (A)"></div>' +
          '<div style="display:flex;gap:6px"><input id="acaBTemp" type="number" step="0.1" class="input" value="' + esc(bm.tempC || '') + '" placeholder="อุณหภูมิลมก่อน (°C)"><input id="acaATemp" type="number" step="0.1" class="input" value="' + esc(am.tempC || '') + '" placeholder="อุณหภูมิลมหลัง (°C)"></div>' +
        '</div>' +
      '</div>' +
      '<label class="field"><span>รายละเอียด / ผลการดำเนินงาน</span><textarea id="acaDetail" class="input" rows="2">' + esc(act ? act.detail : '') + '</textarea></label>' +
      '<div style="background:#f0f9ff;border:1px solid #bae6fd;border-radius:12px;padding:10px 12px;margin-bottom:10px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">' +
          '<div style="font-size:12.5px;font-weight:700;color:#0369a1">🤖 ถ่ายรูปสภาพแอร์ให้ AI ช่วยวิเคราะห์ + แนบหลักฐาน</div>' +
          '<label class="btn sm blue" style="cursor:pointer;margin:0">📷 ถ่าย/เลือกรูปให้ AI ดู<input type="file" accept="image/*" capture="environment" class="hidden" onchange="aiAnalyzeAcCondInModal(this)"></label>' +
        '</div>' +
        '<div id="acaAiMsg" style="font-size:12px;color:#475569;margin-top:4px">แนบภาพฟิลเตอร์ คอยล์ หรือหน้าจอ error code เพื่อบันทึกและให้ AI สรุปผลลงรายละเอียด</div>' +
      '</div>' +
      '<label class="field"><span>หรือแนบไฟล์เอกสาร / PDF (ถ้ามี)</span><input type="file" class="input" accept=".pdf,image/*" onchange="acReadActFile(this)"></label>' +
      '<div class="row wrap" style="justify-content:flex-end"><button class="btn light" onclick="closeM()">ยกเลิก</button><button class="btn" onclick="saveAcActivitySubmit()">💾 บันทึกประวัติ</button></div>';
    acModal(h);
    if (code) acUpdateLinkHint('acaCode', 'acaCodeHint');
    if (act && act.refReplacementCode) acUpdateLinkHint('acaRepCode', 'acaRepCodeHint');
  };
  window.acReadActFile = function (input) {
    var f = input.files && input.files[0]; if (!f) return;
    acReadFilePayload(f, function (res) { window._acActDoc = res; });
  };
  window.saveAcActivitySubmit = function () {
    var obj = {
      id: document.getElementById('acaId').value,
      acCode: acResolveCodeInput(document.getElementById('acaCode').value),
      actType: document.getElementById('acaType').value,
      actDate: document.getElementById('acaDate').value,
      status: document.getElementById('acaStatus').value,
      title: document.getElementById('acaTitle').value.trim(),
      vendorTech: document.getElementById('acaVendor').value.trim(),
      costBaht: document.getElementById('acaCost').value.trim(),
      refReplacementCode: acResolveCodeInput(document.getElementById('acaRepCode').value),
      beforeMetrics: { currentA: document.getElementById('acaBAmp').value.trim(), tempC: document.getElementById('acaBTemp').value.trim() },
      afterMetrics: { currentA: document.getElementById('acaAAmp').value.trim(), tempC: document.getElementById('acaATemp').value.trim() },
      detail: document.getElementById('acaDetail').value.trim()
    };
    if (!obj.acCode || !acByCode(obj.acCode)) return toast('⚠️ กรุณาเลือกหรือพิมพ์รหัสเครื่องที่ถูกต้องจากทะเบียนกลาง');
    if (!obj.title) obj.title = obj.actType;
    if (window._acActDoc) { obj.docData = window._acActDoc.fileData; obj.docFileName = window._acActDoc.fileName; }
    loading(true, 'กำลังบันทึกประวัติ...');
    callApi('saveAcActivity', { pin: PIN, activity: obj }).then(function () {
      loading(false); closeM(); window._acActDoc = null; toast('บันทึกประวัติเรียบร้อย ✓'); loadAcData(true);
    }).catch(fail);
  };
  window.delAcActivity = function (id) {
    if (!confirm('ยืนยันลบประวัติกิจกรรมนี้?')) return;
    loading(true, 'กำลังลบ...');
    callApi('deleteAcActivity', { pin: PIN, actId: id }).then(function () {
      loading(false); toast('ลบเรียบร้อย'); loadAcData(true);
    }).catch(fail);
  };

  /* ---------- 4. Auto-Linked Before/After Comparison (#11) ---------- */
  function getLinkedBeforeAfterFor(filterCode) {
    var d = AC_STATE.data;
    var items = (d.beforeAfter || []).map(function (b) { return Object.assign({ isAutoReg: false }, b); });
    // เพิ่มคู่เปรียบเทียบอัตโนมัติจากฟิลด์ replacesCode / replacedByCode ในทะเบียนกลาง (หากยังไม่ได้บันทึกซ้ำ)
    var seenPair = {};
    items.forEach(function (x) { seenPair[x.beforeCode + '|' + x.afterCode] = 1; });
    (d.assets || []).forEach(function (a) {
      if (a.replacedByCode && acByCode(a.replacedByCode)) {
        var pk = a.acCode + '|' + a.replacedByCode;
        if (!seenPair[pk]) {
          seenPair[pk] = 1;
          items.push({ id: 'AUTO-' + pk, isAutoReg: true, compareType: 'REPLACE_AC', compareDate: d.today, beforeCode: a.acCode, afterCode: a.replacedByCode, tariffBaht: acEnergyCfg().electricRate, note: 'เชื่อมอัตโนมัติจากทะเบียนกลาง (รหัสเครื่องใหม่)' });
        }
      }
    });
    if (filterCode) {
      items = items.filter(function (x) { return x.beforeCode === filterCode || x.afterCode === filterCode; });
    }
    return items;
  }
  function renderAcBeforeAfterListHtml(list) {
    if (!list.length) return '<div class="muted center" style="padding:26px">ยังไม่มีรายการเปรียบเทียบก่อนและหลัง — กดเพิ่ม หรือเชื่อมรหัสเปลี่ยนเครื่องในทะเบียนเพื่อสร้างอัตโนมัติ</div>';
    var ec = acEnergyCfg();
    return list.map(function (x) {
      var bA = acByCode(x.beforeCode), aA = acByCode(x.afterCode);
      var rate = parseFloat(x.tariffBaht) || ec.electricRate;
      var cCfg = Object.assign({}, ec, { electricRate: rate });
      var bm = bA ? acCalcMetrics(bA, cCfg) : null;
      var am = aA ? acCalcMetrics(aA, cCfg) : null;
      var saveKwh = (bm && am) ? (bm.kwhYear - am.kwhYear) : 0;
      var saveBaht = (bm && am) ? (bm.costYear - am.costYear) : 0;
      var saveCo2 = (bm && am) ? (bm.kgCo2Year - am.kgCo2Year) : 0;
      var pct = (bm && bm.kwhYear > 0) ? Math.round(saveKwh * 100 / bm.kwhYear) : 0;
      return '<div style="border:1.5px solid #bae6fd;border-radius:16px;padding:14px;margin-bottom:12px;background:#f8fafc">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">' +
          '<div><span class="badge b-locked">' + (x.isAutoReg ? '🔗 เชื่อมทะเบียนอัตโนมัติ' : '📊 บันทึกเปรียบเทียบ') + '</span> ' +
          '<b style="font-size:15px">' + esc(x.beforeCode) + ' ➜ ' + esc(x.afterCode) + '</b> ' +
          '<span class="muted" style="font-size:12px">' + esc(thaiDate(x.compareDate)) + '</span></div>' +
          '<div class="row wrap" style="gap:6px">' +
            '<span class="badge" style="background:' + (saveKwh >= 0 ? '#dcfce7;color:#065f46' : '#fee2e2;color:#b91c1c') + '">' + (saveKwh >= 0 ? 'ประหยัดพลังงาน ' + pct + '% (' + fmtN(saveBaht, 0) + ' ฿/ปี)' : 'ใช้เพิ่ม ' + fmtN(-saveKwh, 0) + ' kWh/ปี') + '</span>' +
            (x.isAutoReg ? '' : '<button type="button" class="btn sm" style="background:#fee2e2;color:#b91c1c" onclick="delAcCompare(\'' + esc(x.id) + '\')">🗑️</button>') +
          '</div>' +
        '</div>' +
        '<div class="scroll"><table class="tb" style="background:#fff;font-size:12.5px"><thead><tr><th>หัวข้อเปรียบเทียบ (ดึงสดจากทะเบียนกลาง)</th><th>ก่อน (Before: ' + esc(x.beforeCode) + ')</th><th>หลัง (After: ' + esc(x.afterCode) + ')</th><th>ผลต่าง (ประหยัด/เปลี่ยนแปลง)</th></tr></thead><tbody>' +
          '<tr><td>ยี่ห้อ / รุ่น / ประเภท</td><td>' + esc(bA ? (bA.brand + ' ' + bA.model + ' (' + bA.inverterType + ')') : '-') + '</td><td>' + esc(aA ? (aA.brand + ' ' + aA.model + ' (' + aA.inverterType + ')') : '-') + '</td><td>' + esc(bA && aA && bA.inverterType !== aA.inverterType ? bA.inverterType + ' → ' + aA.inverterType : '-') + '</td></tr>' +
          '<tr><td>ขนาด BTU / SEER(EER)</td><td>' + (bA ? fmtN(bA.btu) + ' / ' + esc(bA.seerEer || '-') : '-') + '</td><td>' + (aA ? fmtN(aA.btu) + ' / ' + esc(aA.seerEer || '-') : '-') + '</td><td>-</td></tr>' +
          '<tr><td>สารทำความเย็น (GWP)</td><td>' + (bA ? esc(bA.refrigerant) + ' (' + (bm ? bm.gwp : '-') + ')' : '-') + '</td><td>' + (aA ? esc(aA.refrigerant) + ' (' + (am ? am.gwp : '-') + ')' : '-') + '</td><td>' + (bm && am ? ('ลด GWP ' + fmtN(bm.gwp - am.gwp)) : '-') + '</td></tr>' +
          '<tr><td><b>พลังงานไฟฟ้า/ปี (kWh/yr)</b></td><td>' + (bm ? fmtN(bm.kwhYear, 0) : '-') + '</td><td>' + (am ? fmtN(am.kwhYear, 0) : '-') + '</td><td style="font-weight:800;color:#047857">' + fmtN(saveKwh, 0) + ' kWh/ปี (' + pct + '%)</td></tr>' +
          '<tr><td><b>ค่าไฟฟ้าโดยประมาณ/ปี</b></td><td>' + (bm ? fmtN(bm.costYear, 0) + ' ฿' : '-') + '</td><td>' + (am ? fmtN(am.costYear, 0) + ' ฿' : '-') + '</td><td style="font-weight:800;color:#047857">' + fmtN(saveBaht, 0) + ' บาท/ปี</td></tr>' +
          '<tr><td><b>ลดก๊าซเรือนกระจก (kgCO₂e/ปี)</b></td><td>' + (bm ? fmtN(bm.kgCo2Year, 1) : '-') + '</td><td>' + (am ? fmtN(am.kgCo2Year, 1) : '-') + '</td><td style="font-weight:800;color:#047857">' + fmtN(saveCo2, 1) + ' kgCO₂e/ปี</td></tr>' +
        '</tbody></table></div>' +
        (x.note ? '<div class="muted" style="font-size:12px;margin-top:6px">📝 ' + esc(x.note) + '</div>' : '') +
      '</div>';
    }).join('');
  }
  function acBuildCompareExportRows(items) {
    var ec = acEnergyCfg();
    return (items || []).map(function (x) {
      var bA = acByCode(x.beforeCode), aA = acByCode(x.afterCode);
      var rate = parseFloat(x.tariffBaht) || ec.electricRate;
      var cCfg = Object.assign({}, ec, { electricRate: rate });
      var bm = bA ? acCalcMetrics(bA, cCfg) : null;
      var am = aA ? acCalcMetrics(aA, cCfg) : null;
      var saveKwh = (bm && am) ? (bm.kwhYear - am.kwhYear) : 0;
      var saveBaht = (bm && am) ? (bm.costYear - am.costYear) : 0;
      var saveCo2 = (bm && am) ? (bm.kgCo2Year - am.kgCo2Year) : 0;
      var pct = (bm && bm.kwhYear > 0) ? Math.round(saveKwh * 100 / bm.kwhYear) : 0;
      var locA = aA || bA;
      var locTxt = locA ? [acBName(locA.buildingId), locA.floor, locA.room].filter(Boolean).join(' ') : '-';
      return {
        date: x.compareDate || '',
        location: locTxt,
        beforeCode: x.beforeCode || '',
        beforeAssetNo: (bA && bA.assetNo) || '',
        beforeSpec: bA ? ((bA.brand || '') + ' ' + (bA.model || '') + ' (' + bA.inverterType + ')').trim() : '-',
        beforeBtu: bA ? (parseFloat(bA.btu) || 0) : 0,
        beforeRef: bA ? ((bA.refrigerant || '-') + (bm ? ' (' + bm.gwp + ')' : '')) : '-',
        beforeKwhYr: bm ? Number(bm.kwhYear.toFixed(1)) : 0,
        beforeCostYr: bm ? Math.round(bm.costYear) : 0,
        beforeCo2Yr: bm ? Number(bm.kgCo2Year.toFixed(1)) : 0,
        afterCode: x.afterCode || '',
        afterAssetNo: (aA && aA.assetNo) || '',
        afterSpec: aA ? ((aA.brand || '') + ' ' + (aA.model || '') + ' (' + aA.inverterType + ')').trim() : '-',
        afterBtu: aA ? (parseFloat(aA.btu) || 0) : 0,
        afterRef: aA ? ((aA.refrigerant || '-') + (am ? ' (' + am.gwp + ')' : '')) : '-',
        afterKwhYr: am ? Number(am.kwhYear.toFixed(1)) : 0,
        afterCostYr: am ? Math.round(am.costYear) : 0,
        afterCo2Yr: am ? Number(am.kgCo2Year.toFixed(1)) : 0,
        saveKwhYr: Number(saveKwh.toFixed(1)),
        savePct: pct,
        saveBahtYr: Math.round(saveBaht),
        saveCo2Yr: Number(saveCo2.toFixed(1)),
        gwpDiff: (bm && am) ? (bm.gwp - am.gwp) : 0,
        note: x.note || ''
      };
    });
  }
  function acGetCompareExportItems(simOnly) {
    var d = AC_STATE.data || {};
    if (simOnly && AC_STATE.simBefore && AC_STATE.simAfter) {
      return [{ id: 'SIM', isAutoReg: true, compareDate: d.today, beforeCode: AC_STATE.simBefore, afterCode: AC_STATE.simAfter, tariffBaht: acEnergyCfg().electricRate, note: 'ผลจำลองเปรียบเทียบสดจากทะเบียนกลาง' }];
    }
    var list = getLinkedBeforeAfterFor('');
    if (list.length) return list;
    if (AC_STATE.simBefore && AC_STATE.simAfter) {
      return [{ id: 'SIM', isAutoReg: true, compareDate: d.today, beforeCode: AC_STATE.simBefore, afterCode: AC_STATE.simAfter, tariffBaht: acEnergyCfg().electricRate, note: 'ผลจำลองเปรียบเทียบสดจากทะเบียนกลาง' }];
    }
    return [];
  }
  function acBuildCompareReportHtml(rows) {
    var d = AC_STATE.data || {}, set = (A && A.settings) || {};
    var totBKwh = 0, totAKwh = 0, totSaveKwh = 0, totSaveBaht = 0, totSaveCo2 = 0;
    rows.forEach(function (r) {
      totBKwh += r.beforeKwhYr; totAKwh += r.afterKwhYr;
      totSaveKwh += r.saveKwhYr; totSaveBaht += r.saveBahtYr; totSaveCo2 += r.saveCo2Yr;
    });
    var totPct = totBKwh > 0 ? Math.round(totSaveKwh * 100 / totBKwh) : 0;
    return '<div style="text-align:center;margin-bottom:10px">' +
      '<div style="font-size:16px;font-weight:800;color:#065f46">รายงานเปรียบเทียบเครื่องปรับอากาศก่อนและหลังการเปลี่ยน (Before–After Comparison)</div>' +
      '<div style="font-size:12px;color:#334155">' + esc(set.ORG_NAME || 'คณะอุตสาหกรรมเกษตร') + ' • จำนวน ' + rows.length + ' คู่ • วันที่พิมพ์ ' + esc(thaiDate(d.today)) + '</div>' +
    '</div>' +
    '<div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-bottom:10px;font-size:12px">' +
      '<div style="background:#f0fdf4;border:1px solid #86efac;border-radius:8px;padding:6px 12px">⚡ ประหยัดไฟรวม: <b>' + fmtN(totSaveKwh, 0) + ' kWh/ปี (' + totPct + '%)</b></div>' +
      '<div style="background:#eff6ff;border:1px solid #93c5fd;border-radius:8px;padding:6px 12px">💰 ประหยัดค่าไฟรวม: <b>' + fmtN(totSaveBaht, 0) + ' บาท/ปี</b></div>' +
      '<div style="background:#ecfeff;border:1px solid #67e8f9;border-radius:8px;padding:6px 12px">🌍 ลดก๊าซเรือนกระจกรวม: <b>' + fmtN(totSaveCo2, 1) + ' kgCO₂e/ปี (' + fmtN(totSaveCo2 / 1000, 3) + ' tCO₂e)</b></div>' +
    '</div>' +
    '<table><thead><tr>' +
      '<th>#</th><th>วันที่</th><th>สถานที่ติดตั้ง</th>' +
      '<th>รหัส/ครุภัณฑ์เดิม (ก่อน)</th><th>BTU / สารฯ เดิม</th><th>ใช้ไฟเดิม (kWh/ปี)</th>' +
      '<th>รหัส/ครุภัณฑ์ใหม่ (หลัง)</th><th>BTU / สารฯ ใหม่</th><th>ใช้ไฟใหม่ (kWh/ปี)</th>' +
      '<th>ประหยัดไฟ (kWh/ปี)</th><th>%</th><th>ประหยัดค่าไฟ (บาท/ปี)</th><th>ลด CO₂ (kg/ปี)</th><th>หมายเหตุ</th>' +
    '</tr></thead><tbody>' +
    rows.map(function (r, idx) {
      var colSty = r.saveKwhYr >= 0 ? 'color:#047857;font-weight:700' : 'color:#b91c1c;font-weight:700';
      return '<tr>' +
        '<td style="text-align:center">' + (idx + 1) + '</td>' +
        '<td style="white-space:nowrap">' + esc(r.date || '-') + '</td>' +
        '<td>' + esc(r.location) + '</td>' +
        '<td><b>' + esc(r.beforeCode) + '</b>' + (r.beforeAssetNo ? '<br><span style="font-size:9px;color:#475569">' + esc(r.beforeAssetNo) + '</span>' : '') + '</td>' +
        '<td style="text-align:center">' + fmtN(r.beforeBtu) + '<br>' + esc(r.beforeRef) + '</td>' +
        '<td style="text-align:right">' + fmtN(r.beforeKwhYr, 0) + '</td>' +
        '<td><b>' + esc(r.afterCode) + '</b>' + (r.afterAssetNo ? '<br><span style="font-size:9px;color:#475569">' + esc(r.afterAssetNo) + '</span>' : '') + '</td>' +
        '<td style="text-align:center">' + fmtN(r.afterBtu) + '<br>' + esc(r.afterRef) + '</td>' +
        '<td style="text-align:right">' + fmtN(r.afterKwhYr, 0) + '</td>' +
        '<td style="text-align:right;' + colSty + '">' + fmtN(r.saveKwhYr, 0) + '</td>' +
        '<td style="text-align:center;' + colSty + '">' + r.savePct + '%</td>' +
        '<td style="text-align:right;' + colSty + '">' + fmtN(r.saveBahtYr, 0) + '</td>' +
        '<td style="text-align:right;' + colSty + '">' + fmtN(r.saveCo2Yr, 1) + '</td>' +
        '<td>' + esc(r.note || '-') + '</td>' +
      '</tr>';
    }).join('') +
    '<tr style="background:#f1f5f9;font-weight:800"><td colspan="5" style="text-align:right">รวมทั้งหมด (' + rows.length + ' คู่)</td>' +
      '<td style="text-align:right">' + fmtN(totBKwh, 0) + '</td><td colspan="2"></td>' +
      '<td style="text-align:right">' + fmtN(totAKwh, 0) + '</td>' +
      '<td style="text-align:right;color:#047857">' + fmtN(totSaveKwh, 0) + '</td>' +
      '<td style="text-align:center;color:#047857">' + totPct + '%</td>' +
      '<td style="text-align:right;color:#047857">' + fmtN(totSaveBaht, 0) + '</td>' +
      '<td style="text-align:right;color:#047857">' + fmtN(totSaveCo2, 1) + '</td><td></td>' +
    '</tr></tbody></table>';
  }
  window.exportAcCompareXlsx = function (simOnly) {
    var items = acGetCompareExportItems(simOnly);
    if (!items.length) return toast('ยังไม่มีรายการเปรียบเทียบให้ส่งออก');
    var rows = acBuildCompareExportRows(items);
    var hdr = ['ลำดับ', 'วันที่', 'สถานที่ติดตั้ง', 'รหัสเครื่องเดิม (ก่อน)', 'เลขครุภัณฑ์เดิม', 'สเปกเครื่องเดิม', 'BTU เดิม', 'สารฯ เดิม (GWP)', 'ใช้ไฟเดิม (kWh/ปี)', 'ค่าไฟเดิม (บาท/ปี)',
      'รหัสเครื่องใหม่ (หลัง)', 'เลขครุภัณฑ์ใหม่', 'สเปกเครื่องใหม่', 'BTU ใหม่', 'สารฯ ใหม่ (GWP)', 'ใช้ไฟใหม่ (kWh/ปี)', 'ค่าไฟใหม่ (บาท/ปี)',
      'ประหยัดไฟ (kWh/ปี)', 'ประหยัด (%)', 'ประหยัดค่าไฟ (บาท/ปี)', 'ลด CO2 (kgCO2e/ปี)', 'ลด GWP', 'หมายเหตุ'];
    var totBK = 0, totBC = 0, totAK = 0, totAC = 0, totSK = 0, totSC = 0, totCo2 = 0;
    var aoa = [hdr].concat(rows.map(function (r, idx) {
      totBK += r.beforeKwhYr; totBC += r.beforeCostYr; totAK += r.afterKwhYr; totAC += r.afterCostYr;
      totSK += r.saveKwhYr; totSC += r.saveBahtYr; totCo2 += r.saveCo2Yr;
      return [idx + 1, r.date, r.location, r.beforeCode, r.beforeAssetNo, r.beforeSpec, r.beforeBtu, r.beforeRef, r.beforeKwhYr, r.beforeCostYr,
        r.afterCode, r.afterAssetNo, r.afterSpec, r.afterBtu, r.afterRef, r.afterKwhYr, r.afterCostYr,
        r.saveKwhYr, r.savePct, r.saveBahtYr, r.saveCo2Yr, r.gwpDiff, r.note];
    }));
    aoa.push(['รวม', '', rows.length + ' คู่', '', '', '', '', '', Number(totBK.toFixed(1)), totBC, '', '', '', '', '', Number(totAK.toFixed(1)), totAC,
      Number(totSK.toFixed(1)), totBK > 0 ? Math.round(totSK * 100 / totBK) : 0, totSC, Number(totCo2.toFixed(1)), '', '']);
    ensureXlsxLib(function () {
      var wb = window.XLSX.utils.book_new();
      var ws = window.XLSX.utils.aoa_to_sheet(aoa);
      window.XLSX.utils.book_append_sheet(wb, ws, 'เปรียบเทียบก่อน-หลัง');
      window.XLSX.writeFile(wb, 'AC_BeforeAfter_Comparison_' + ((AC_STATE.data && AC_STATE.data.today) || ymd(new Date())) + '.xlsx');
      toast('📗 ส่งออกตารางเปรียบเทียบ (.xlsx) ' + rows.length + ' คู่แล้ว ✓');
    });
  };
  window.exportAcCompareWord = function (simOnly) {
    var items = acGetCompareExportItems(simOnly);
    if (!items.length) return toast('ยังไม่มีรายการเปรียบเทียบให้ส่งออก');
    var rows = acBuildCompareExportRows(items);
    var doc = '\uFEFF<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><style>@page{size:A4 landscape;margin:10mm}body{font-family:"TH Sarabun New","Sarabun",sans-serif;font-size:11pt;color:#0f172a}table{width:100%;border-collapse:collapse;font-size:9.5pt}th,td{border:1px solid #334155;padding:3px 5px}th{background:#e0f2fe;color:#0369a1;font-weight:bold;text-align:center}</style></head><body>' + acBuildCompareReportHtml(rows) + '</body></html>';
    downloadBlob('AC_BeforeAfter_Comparison_' + ((AC_STATE.data && AC_STATE.data.today) || ymd(new Date())) + '.doc', 'application/msword;charset=utf-8;', doc);
    toast('📝 ส่งออกรายงานเปรียบเทียบ (.doc) ' + rows.length + ' คู่แล้ว ✓');
  };
  window.printAcComparePdf = function (simOnly) {
    var items = acGetCompareExportItems(simOnly);
    if (!items.length) return toast('ยังไม่มีรายการเปรียบเทียบให้พิมพ์');
    var rows = acBuildCompareExportRows(items);
    var w = window.open('', '_blank', 'width=1180,height=840');
    if (!w) return toast('กรุณาอนุญาต Pop-up เพื่อพิมพ์ / บันทึก PDF');
    w.document.write('<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>รายงานเปรียบเทียบเครื่องปรับอากาศก่อน–หลัง</title>' +
      '<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700;800&display=swap" rel="stylesheet">' +
      '<style>*{box-sizing:border-box}body{font-family:"Sarabun",sans-serif;margin:8mm;color:#0f172a;font-size:10.5px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #334155;padding:4px 5px;vertical-align:top}th{background:#e0f2fe;color:#0369a1;font-weight:700;text-align:center}@media print{@page{size:A4 landscape;margin:7mm}body{margin:0}}</style></head><body>' +
      acBuildCompareReportHtml(rows) + '</body></html>');
    w.document.close();
    setTimeout(function () { try { w.focus(); w.print(); } catch (e) {} }, 450);
  };
  window.acOnSimCodeInput = function (which, raw) {
    var resolved = acResolveCodeInput(raw);
    if (!resolved || !acByCode(resolved)) return;
    if (which === 'B') AC_STATE.simBefore = resolved;
    else AC_STATE.simAfter = resolved;
    var box = document.getElementById('acSimResultWrap');
    var d = AC_STATE.data || {};
    if (box) {
      box.innerHTML = renderAcBeforeAfterListHtml([{ id: 'SIM', isAutoReg: true, compareDate: d.today, beforeCode: AC_STATE.simBefore, afterCode: AC_STATE.simAfter, tariffBaht: acEnergyCfg().electricRate, note: 'ผลจำลองเปรียบเทียบสดจากทะเบียนกลาง' }]);
    }
  };
  function renderAcCompareHub() {
    var d = AC_STATE.data;
    var list = getLinkedBeforeAfterFor('');
    var assets = d.assets || [];
    var simB = AC_STATE.simBefore || (assets[0] ? assets[0].acCode : '');
    var simA = AC_STATE.simAfter || (assets[1] ? assets[1].acCode : simB);
    AC_STATE.simBefore = simB;
    AC_STATE.simAfter = simA;
    var dlOpts = assets.map(function (a) {
      var lbl = (a.assetNo ? '[' + a.assetNo + '] ' : '') + acBName(a.buildingId) + ' ' + (a.room || '') + ' • ' + (a.btu || 0) + ' BTU (' + a.inverterType + ')';
      return '<option value="' + esc(a.acCode) + '">' + esc(lbl.trim()) + '</option>';
    }).join('');
    return '<div class="card" style="margin-bottom:14px">' +
      '<div class="sec-title"><div><h3>🔄 ระบบเปรียบเทียบก่อนและหลัง (เชื่อมข้อมูลทะเบียนกลางอัตโนมัติ)</h3>' +
        '<div class="muted" style="font-size:12.5px">เมื่อแก้ไขสเปกหรือชั่วโมงใช้งานในทะเบียนกลาง ค่าเปรียบเทียบพลังงาน/ค่าไฟ/CO₂ จะอัปเดตตามทันที</div></div>' +
        '<div class="row wrap" style="gap:6px">' +
          '<button type="button" class="btn sm" style="background:#059669" onclick="exportAcCompareXlsx(false)">📗 Excel รายการ</button>' +
          '<button type="button" class="btn sm light" onclick="exportAcCompareWord(false)">📝 Word (.doc)</button>' +
          '<button type="button" class="btn sm light" style="border-color:#6ee7b7;color:#065f46" onclick="printAcComparePdf(false)">🖨️ PDF รายการ</button>' +
          '<button type="button" class="btn sm blue" onclick="openAcCompareModal()">+ บันทึกคู่เปรียบเทียบก่อน–หลัง</button>' +
        '</div></div>' +
      (assets.length >= 2 ? '<div style="background:#f0fdf4;border:1.5px solid #86efac;border-radius:14px;padding:12px;margin-bottom:14px">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:8px">' +
          '<div style="font-weight:800;color:#065f46">🧪 จำลองเปรียบเทียบเร็ว (พิมพ์รหัสเครื่อง / เลขครุภัณฑ์ / ห้อง เพื่อเลือกได้เลย)</div>' +
          '<div class="row wrap" style="gap:5px">' +
            '<button type="button" class="btn sm light" style="padding:4px 8px;font-size:11.5px" onclick="exportAcCompareXlsx(true)">📗 Excel คู่นี้</button>' +
            '<button type="button" class="btn sm light" style="padding:4px 8px;font-size:11.5px" onclick="printAcComparePdf(true)">🖨️ PDF คู่นี้</button>' +
          '</div>' +
        '</div>' +
        '<datalist id="acSimAcList">' + dlOpts + '</datalist>' +
        '<div class="grid2" style="gap:8px;margin-bottom:8px">' +
          '<label class="field" style="margin:0"><span style="font-size:12px">เครื่องก่อน (Before / เดิม)</span><div style="display:flex;gap:5px"><input id="acSimBInp" list="acSimAcList" class="input" value="' + esc(simB) + '" placeholder="พิมพ์รหัสเครื่องเดิม / เลขครุภัณฑ์ / ห้อง..." oninput="acOnSimCodeInput(\'B\',this.value)" onchange="acOnSimCodeInput(\'B\',this.value)" autocomplete="off"><button type="button" class="btn sm light" title="ล้าง" onclick="document.getElementById(\'acSimBInp\').value=\'\';document.getElementById(\'acSimBInp\').focus()">✕</button></div></label>' +
          '<label class="field" style="margin:0"><span style="font-size:12px">เครื่องหลัง (After / ใหม่)</span><div style="display:flex;gap:5px"><input id="acSimAInp" list="acSimAcList" class="input" value="' + esc(simA) + '" placeholder="พิมพ์รหัสเครื่องใหม่ / เลขครุภัณฑ์ / ห้อง..." oninput="acOnSimCodeInput(\'A\',this.value)" onchange="acOnSimCodeInput(\'A\',this.value)" autocomplete="off"><button type="button" class="btn sm light" title="ล้าง" onclick="document.getElementById(\'acSimAInp\').value=\'\';document.getElementById(\'acSimAInp\').focus()">✕</button></div></label>' +
        '</div>' +
        '<div id="acSimResultWrap">' + renderAcBeforeAfterListHtml([{ id: 'SIM', isAutoReg: true, compareDate: d.today, beforeCode: simB, afterCode: simA, tariffBaht: acEnergyCfg().electricRate, note: 'ผลจำลองเปรียบเทียบสดจากทะเบียนกลาง' }]) + '</div>' +
      '</div>' : '') +
      '<h4 style="margin:6px 0 10px;color:#0369a1">📌 รายการเปรียบเทียบที่บันทึกไว้ &amp; เชื่อมโยงจากประวัติเปลี่ยนเครื่อง (' + list.length + ')</h4>' +
      renderAcBeforeAfterListHtml(list) +
    '</div>';
  }
  window.openAcCompareModal = function (cmpId, preCode) {
    var d = AC_STATE.data;
    if (!d.assets.length) { toast('กรุณาเพิ่มเครื่องในทะเบียนกลางก่อน'); return openAcFormModal(); }
    var bDef = preCode || AC_STATE.simBefore || d.assets[0].acCode;
    var aDef = AC_STATE.simAfter || (d.assets[1] && d.assets[1].acCode) || bDef;
    var dlOpts = d.assets.map(function (a) {
      var lbl = (a.assetNo ? '[' + a.assetNo + '] ' : '') + acBName(a.buildingId) + ' ' + (a.room || '') + ' • ' + (a.btu || 0) + ' BTU';
      return '<option value="' + esc(a.acCode) + '">' + esc(lbl.trim()) + '</option>';
    }).join('');
    var h = '<h2 style="color:var(--em9);margin-bottom:10px">🔄 เพิ่มการเปรียบเทียบก่อนและหลัง</h2>' +
      '<datalist id="acbaAllAcList">' + dlOpts + '</datalist>' +
      '<div class="grid2" style="gap:9px">' +
        '<label class="field"><span>เครื่องปรับอากาศ (ก่อน / เดิม) *</span>' +
          '<div style="display:flex;gap:5px"><input id="acbaB" list="acbaAllAcList" class="input" value="' + esc(bDef) + '" placeholder="พิมพ์รหัสเครื่อง / เลขครุภัณฑ์ / ห้อง..." oninput="acUpdateLinkHint(\'acbaB\',\'acbaBHint\')" autocomplete="off"><button type="button" class="btn sm light" title="ล้าง" onclick="document.getElementById(\'acbaB\').value=\'\';acUpdateLinkHint(\'acbaB\',\'acbaBHint\')">✕</button></div>' +
          '<div id="acbaBHint" class="muted" style="font-size:11.5px;margin-top:3px"></div>' +
        '</label>' +
        '<label class="field"><span>เครื่องปรับอากาศ (หลัง / ใหม่) *</span>' +
          '<div style="display:flex;gap:5px"><input id="acbaA" list="acbaAllAcList" class="input" value="' + esc(aDef) + '" placeholder="พิมพ์รหัสเครื่อง / เลขครุภัณฑ์ / ห้อง..." oninput="acUpdateLinkHint(\'acbaA\',\'acbaAHint\')" autocomplete="off"><button type="button" class="btn sm light" title="ล้าง" onclick="document.getElementById(\'acbaA\').value=\'\';acUpdateLinkHint(\'acbaA\',\'acbaAHint\')">✕</button></div>' +
          '<div id="acbaAHint" class="muted" style="font-size:11.5px;margin-top:3px"></div>' +
        '</label>' +
        '<label class="field"><span>วันที่เปรียบเทียบ</span><input id="acbaDate" type="date" class="input" value="' + esc(d.today) + '"></label>' +
        '<label class="field"><span>ค่าไฟอ้างอิง (บาท/หน่วย)</span><input id="acbaRate" type="number" step="0.01" class="input" value="' + acEnergyCfg().electricRate + '"></label>' +
      '</div>' +
      '<label class="field"><span>หมายเหตุ / ชื่อโครงการเปรียบเทียบ</span><input id="acbaNote" class="input" placeholder="เช่น โครงการเปลี่ยนแอร์ R-22 เป็น Inverter อาคาร 1"></label>' +
      '<div class="row wrap" style="justify-content:flex-end"><button class="btn light" onclick="closeM()">ยกเลิก</button><button class="btn" onclick="saveAcCompareSubmit()">💾 บันทึกการเปรียบเทียบ</button></div>';
    acModal(h);
    acUpdateLinkHint('acbaB', 'acbaBHint');
    acUpdateLinkHint('acbaA', 'acbaAHint');
  };
  window.saveAcCompareSubmit = function () {
    var obj = {
      compareType: 'REPLACE_AC',
      beforeCode: acResolveCodeInput(document.getElementById('acbaB').value),
      afterCode: acResolveCodeInput(document.getElementById('acbaA').value),
      compareDate: document.getElementById('acbaDate').value,
      tariffBaht: document.getElementById('acbaRate').value,
      note: document.getElementById('acbaNote').value.trim()
    };
    if (!obj.beforeCode || !acByCode(obj.beforeCode)) return toast('⚠️ กรุณาเลือกรหัสเครื่อง (ก่อน/เดิม) ให้ถูกต้อง');
    if (!obj.afterCode || !acByCode(obj.afterCode)) return toast('⚠️ กรุณาเลือกรหัสเครื่อง (หลัง/ใหม่) ให้ถูกต้อง');
    loading(true, 'กำลังบันทึกการเปรียบเทียบ...');
    callApi('saveAcBeforeAfter', { pin: PIN, item: obj }).then(function () {
      loading(false); closeM(); toast('บันทึกการเปรียบเทียบเรียบร้อย ✓'); loadAcData(true);
    }).catch(fail);
  };
  window.delAcCompare = function (id) {
    if (!confirm('ยืนยันลบรายการเปรียบเทียบนี้?')) return;
    loading(true, 'กำลังลบ...');
    callApi('deleteAcBeforeAfter', { pin: PIN, compareId: id }).then(function () {
      loading(false); toast('ลบเรียบร้อย'); loadAcData(true);
    }).catch(fail);
  };

  /* ---------- 5. Energy & Green Office Report Hub (#12) ---------- */
  function buildAcEnergyGreenReportHtml(filterBid) {
    var d = AC_STATE.data, ec = acEnergyCfg();
    var set = (A && A.settings) || {};
    var org = set.ORG_NAME || 'คณะอุตสาหกรรมเกษตร';
    var active = (d.assets || []).filter(function (a) {
      if (filterBid && a.buildingId !== filterBid) return false;
      return a.status !== 'ปลดระวาง/เปลี่ยนเครื่องแล้ว' && a.status !== 'งดใช้งาน';
    });
    var bMap = {};
    var refCounts = {};
    var oldNonInv = [];
    var totKwhYr = 0, totCostYr = 0, totCo2Yr = 0, totBtu = 0;

    active.forEach(function (a) {
      var m = acCalcMetrics(a, ec);
      totKwhYr += m.kwhYear; totCostYr += m.costYear; totCo2Yr += m.kgCo2Year;
      totBtu += parseFloat(a.btu) || 0;
      var bid = a.buildingId || 'OTHER';
      if (!bMap[bid]) bMap[bid] = { cnt: 0, inv: 0, btu: 0, kwhYr: 0, costYr: 0, co2Yr: 0 };
      bMap[bid].cnt++;
      if (a.inverterType === 'Inverter') bMap[bid].inv++;
      bMap[bid].btu += parseFloat(a.btu) || 0;
      bMap[bid].kwhYr += m.kwhYear; bMap[bid].costYr += m.costYear; bMap[bid].co2Yr += m.kgCo2Year;

      var rf = a.refrigerant || 'ไม่ระบุ';
      if (!refCounts[rf]) refCounts[rf] = { cnt: 0, kg: 0, gwp: m.gwp };
      refCounts[rf].cnt++; refCounts[rf].kg += parseFloat(a.refChargeKg) || 0;

      var age = acAgeYears(a.installYear);
      if (String(a.refrigerant).toUpperCase() === 'R-22' || a.inverterType === 'Non-Inverter' || (age !== null && age >= 10)) {
        oldNonInv.push({ a: a, age: age, m: m });
      }
    });

    var baList = getLinkedBeforeAfterFor('');
    var saveKwhAll = 0, saveBahtAll = 0, saveCo2All = 0;
    baList.forEach(function (x) {
      var bA = acByCode(x.beforeCode), aA = acByCode(x.afterCode);
      if (bA && aA) {
        var bm = acCalcMetrics(bA, ec), am = acCalcMetrics(aA, ec);
        saveKwhAll += (bm.kwhYear - am.kwhYear);
        saveBahtAll += (bm.costYear - am.costYear);
        saveCo2All += (bm.kgCo2Year - am.kgCo2Year);
      }
    });

    var bRows = Object.keys(bMap).map(function (bid) {
      var x = bMap[bid];
      return '<tr><td><b>' + esc(acBName(bid)) + '</b></td><td style="text-align:center">' + x.cnt + '</td><td style="text-align:center">' + x.inv + ' (' + Math.round(x.inv * 100 / x.cnt) + '%)</td><td style="text-align:right">' + fmtN(x.btu) + '</td><td style="text-align:right">' + fmtN(x.kwhYr, 0) + '</td><td style="text-align:right">' + fmtN(x.costYr, 0) + '</td><td style="text-align:right">' + fmtN(x.co2Yr / 1000, 2) + '</td></tr>';
    }).join('');

    var rRows = Object.keys(refCounts).map(function (rf) {
      var x = refCounts[rf];
      return '<tr><td><b>' + esc(rf) + '</b></td><td style="text-align:center">' + x.cnt + '</td><td style="text-align:right">' + fmtN(x.kg, 2) + '</td><td style="text-align:center">' + (x.gwp || '-') + '</td></tr>';
    }).join('');

    var signHtml = '<table style="width:100%;margin-top:20px;border:0"><tr>' +
      '<td style="width:50%;border:0;text-align:center;line-height:1.7">ลงชื่อ..................................................ผู้จัดทำข้อมูลพลังงาน<br>(' + esc(set.REPORT_INSPECTOR_NAME || '............................................') + ')<br>วันที่ ' + esc(thaiDate(d.today)) + '</td>' +
      '<td style="width:50%;border:0;text-align:center;line-height:1.7">ลงชื่อ..................................................ผู้ทวนสอบ (Green Office)<br>(' + esc(set.VERIFIER_NAME || '............................................') + ')<br>วันที่ .......................................</td>' +
    '</tr></table>';

    return '<div class="paper" style="box-shadow:none;border:0;padding:8px 10px;max-width:980px;font-family:Sarabun,sans-serif">' +
      '<div style="text-align:right;font-size:11.5px;font-weight:700;color:#475569">รายงานประกอบสำนักงานสีเขียว (Green Office) • หมวดการใช้พลังงาน &amp; สารทำความเย็น</div>' +
      '<div style="text-align:center;margin:4px 0 10px"><div style="font-size:17px;font-weight:800">รายงานสรุปทะเบียนเครื่องปรับอากาศ พลังงานไฟฟ้า และก๊าซเรือนกระจก</div>' +
        '<div style="font-size:14.5px;font-weight:700">' + esc(org) + ' มหาวิทยาลัยเกษตรศาสตร์ • ขอบเขต: ' + esc(filterBid ? acBName(filterBid) : 'ทุกอาคาร') + '</div></div>' +
      '<div style="border-top:1.5px solid #0f172a;border-bottom:1px solid #64748b;padding:6px 4px;margin-bottom:10px;font-size:12.5px">' +
        '<b>เครื่องที่ใช้งาน:</b> ' + active.length + ' เครื่อง (' + fmtN(totBtu / 12000, 1) + ' ตันความเย็น) &nbsp;|&nbsp; ' +
        '<b>พลังงานรวม/ปี:</b> ' + fmtN(totKwhYr, 0) + ' kWh (' + fmtN(totCostYr, 0) + ' บาท) &nbsp;|&nbsp; ' +
        '<b>Scope 2:</b> ' + fmtN(totCo2Yr / 1000, 2) + ' tCO₂e/ปี &nbsp;|&nbsp; ' +
        '<b>ประหยัดจากปรับปรุงก่อน-หลัง:</b> ' + fmtN(saveKwhAll, 0) + ' kWh/ปี (' + fmtN(saveBahtAll, 0) + ' ฿)' +
      '</div>' +
      '<div style="font-weight:800;font-size:13.5px;margin:8px 0 5px">1. สรุปการใช้พลังงานไฟฟ้าของเครื่องปรับอากาศแยกตามอาคาร</div>' +
      '<table style="font-size:12px"><thead><tr><th>อาคาร</th><th>จำนวนเครื่อง</th><th>Inverter (%)</th><th>BTU รวม</th><th>พลังงาน (kWh/ปี)</th><th>ค่าไฟ/ปี (บาท)</th><th>tCO₂e/ปี</th></tr></thead><tbody>' +
        (bRows || '<tr><td colspan="7" class="center">ไม่มีข้อมูล</td></tr>') +
        '<tr style="background:#f1f5f9;font-weight:800"><td>รวมทั้งหมด</td><td style="text-align:center">' + active.length + '</td><td style="text-align:center">-</td><td style="text-align:right">' + fmtN(totBtu) + '</td><td style="text-align:right">' + fmtN(totKwhYr, 0) + '</td><td style="text-align:right">' + fmtN(totCostYr, 0) + '</td><td style="text-align:right">' + fmtN(totCo2Yr / 1000, 2) + '</td></tr>' +
      '</tbody></table>' +
      '<div class="grid2" style="margin-top:12px;gap:12px">' +
        '<div><div style="font-weight:800;font-size:13px;margin-bottom:5px">2. บัญชีสารทำความเย็น (Green Office)</div>' +
          '<table style="font-size:12px"><thead><tr><th>ชนิดสารฯ</th><th>จำนวนเครื่อง</th><th>ปริมาณรวม (kg)</th><th>GWP</th></tr></thead><tbody>' + (rRows || '<tr><td colspan="4" class="center">-</td></tr>') + '</tbody></table></div>' +
        '<div><div style="font-weight:800;font-size:13px;margin-bottom:5px">3. กลุ่มเป้าหมายปรับปรุง / เปลี่ยน Inverter (' + oldNonInv.length + ' เครื่อง)</div>' +
          '<table style="font-size:12px"><thead><tr><th>รหัสเครื่อง</th><th>อาคาร/ห้อง</th><th>เหตุผล (R-22 / Non-Inv / ≥10 ปี)</th></tr></thead><tbody>' +
          (oldNonInv.slice(0, 12).map(function (x) {
            var why = [];
            if (String(x.a.refrigerant).toUpperCase() === 'R-22') why.push('สาร R-22');
            if (x.a.inverterType === 'Non-Inverter') why.push('Non-Inverter');
            if (x.age !== null && x.age >= 10) why.push('อายุ ' + x.age + ' ปี');
            return '<tr><td style="font-weight:700">' + esc(x.a.acCode) + '</td><td>' + esc(acBName(x.a.buildingId) + ' ' + x.a.room) + '</td><td>' + esc(why.join(', ')) + '</td></tr>';
          }).join('') || '<tr><td colspan="3" class="center">ไม่มีกลุ่มเป้าหมาย ✓</td></tr>') +
          '</tbody></table></div>' +
      '</div>' +
      signHtml +
    '</div>';
  }

  function renderAcEnergyHub() {
    var d = AC_STATE.data, ec = acEnergyCfg(), f = AC_STATE.filters;
    return '<div class="card" style="margin-bottom:14px">' +
      '<div class="sec-title"><div><h3>⚡ เชื่อมข้อมูลทะเบียนกับระบบคำนวณพลังงาน &amp; รายงาน Green Office</h3>' +
        '<div class="muted" style="font-size:12.5px">คำนวณตรงจากสเปกและชั่วโมง/วันใช้งานในทะเบียนกลาง (ค่าไฟ ' + ec.electricRate + ' ฿/kWh • Factor ' + ec.co2Factor + ' kgCO₂e/kWh)</div></div>' +
        '<div class="row wrap" style="gap:6px">' +
          '<button type="button" class="btn sm blue" onclick="printAcGreenReport()">🖨️ PDF (A4)</button>' +
          '<button type="button" class="btn sm" onclick="exportAcXlsx()">📗 Excel (.xlsx)</button>' +
          '<button type="button" class="btn sm light" onclick="exportAcExcel()">📊 Excel (.xls)</button>' +
          '<button type="button" class="btn sm light" onclick="exportAcWord()">📝 Word (.doc)</button>' +
          '<button type="button" class="btn sm light" onclick="exportAcCsv()">📄 CSV (.csv)</button>' +
          '<button type="button" class="btn sm light" onclick="exportAcJson()">📦 JSON</button>' +
        '</div>' +
      '</div>' +
      '<div class="row wrap" style="gap:10px;background:#f8fafc;padding:12px;border-radius:14px;border:1px solid #e2e8f0;margin-bottom:12px">' +
        '<label style="font-size:13px;font-weight:700">ค่าไฟ (บาท/kWh): <input id="aceRate" type="number" step="0.01" class="input" style="width:90px;padding:5px 8px;font-size:13.5px" value="' + ec.electricRate + '"></label>' +
        '<label style="font-size:13px;font-weight:700">TGO Factor (kgCO₂e/kWh): <input id="aceCo2" type="number" step="0.0001" class="input" style="width:105px;padding:5px 8px;font-size:13.5px" value="' + ec.co2Factor + '"></label>' +
        '<label style="font-size:13px;font-weight:700">Load Factor พื้นฐาน (%): <input id="aceLf" type="number" min="20" max="100" class="input" style="width:80px;padding:5px 8px;font-size:13.5px" value="' + ec.loadFactorPct + '"></label>' +
        '<button type="button" class="btn sm" onclick="saveAcEnergySettings()">💾 บันทึกเกณฑ์คำนวณ</button>' +
        '<select class="input" style="width:auto;margin-left:auto;padding:6px 10px;font-size:13.5px" onchange="AC_STATE.filters.repBuilding=this.value;setAcTab(\'energy\')">' +
          '<option value="">ทุกอาคาร</option>' + (d.buildings || []).map(function (b) { return '<option value="' + esc(b.id) + '"' + (f.repBuilding === b.id ? ' selected' : '') + '>' + esc(b.name) + '</option>'; }).join('') +
        '</select>' +
      '</div>' +
    '</div>' +
    '<div class="card" style="overflow-x:auto">' + buildAcEnergyGreenReportHtml(f.repBuilding) + '</div>';
  }
  window.saveAcEnergySettings = function () {
    var payload = {
      pin: PIN,
      electricRate: parseFloat(document.getElementById('aceRate').value) || 4.2,
      co2Factor: parseFloat(document.getElementById('aceCo2').value) || 0.4999,
      loadFactorPct: parseFloat(document.getElementById('aceLf').value) || 75
    };
    loading(true, 'กำลังบันทึกเกณฑ์คำนวณ...');
    callApi('saveAcEnergyConfig', payload).then(function (cfg) {
      loading(false); AC_STATE.data.energyConfig = cfg; toast('อัปเดตเกณฑ์คำนวณพลังงานแล้ว ✓'); renderAcShell();
    }).catch(fail);
  };
  window.printAcGreenReport = function () {
    var html = buildAcEnergyGreenReportHtml(AC_STATE.filters.repBuilding);
    var w = window.open('', '_blank', 'width=980,height=840');
    if (!w) return toast('กรุณาอนุญาต Pop-up เพื่อพิมพ์ / บันทึก PDF');
    w.document.write('<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>รายงานพลังงานเครื่องปรับอากาศ Green Office</title>' +
      '<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700;800&display=swap" rel="stylesheet">' +
      '<style>*{box-sizing:border-box}body{font-family:"Sarabun",sans-serif;margin:8mm;color:#0f172a;font-size:12.5px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #334155;padding:4px 6px}th{background:#f1f5f9;font-weight:700}.grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px}@media print{@page{size:A4 portrait;margin:9mm}body{margin:0}}</style></head><body>' + html + '</body></html>');
    w.document.close();
    setTimeout(function () { try { w.focus(); w.print(); } catch (e) {} }, 450);
  };

  /* ---------- 6. Multi-Format Export (XLSX / XLS / CSV / Word / PDF / JSON) & Excel Import (#9) ---------- */
  var AC_EXPORT_COLS = [
    { key: 'acCode', label: 'รหัสเครื่อง', group: 'basic', align: 'left', val: function (a) { return a.acCode || ''; } },
    { key: 'assetNo', label: 'หมายเลขครุภัณฑ์', group: 'basic', align: 'left', val: function (a) { return a.assetNo || ''; } },
    { key: 'name', label: 'ชื่อเรียก', group: 'basic', align: 'left', val: function (a) { return a.name || ''; } },
    { key: 'acType', label: 'ชนิดแอร์', group: 'basic', align: 'left', val: function (a) { return a.acType || ''; } },
    { key: 'location', label: 'สถานที่ติดตั้ง', group: 'basic', align: 'left', val: function (a) { return [acBName(a.buildingId), a.floor, a.room].filter(Boolean).join(' ') + (a.position ? (' (' + a.position + ')') : ''); } },
    { key: 'building', label: 'อาคาร', group: 'basic', align: 'left', val: function (a) { return acBName(a.buildingId); } },
    { key: 'floor', label: 'ชั้น', group: 'basic', align: 'center', val: function (a) { return a.floor || ''; } },
    { key: 'room', label: 'ห้อง', group: 'basic', align: 'left', val: function (a) { return a.room || ''; } },
    { key: 'position', label: 'ตำแหน่งติดตั้ง', group: 'basic', align: 'left', val: function (a) { return a.position || ''; } },
    { key: 'dept', label: 'หน่วยงาน', group: 'basic', align: 'left', val: function (a) { return a.dept || ''; } },

    { key: 'brand', label: 'ยี่ห้อ', group: 'spec', align: 'left', val: function (a) { return a.brand || ''; } },
    { key: 'model', label: 'รุ่น', group: 'spec', align: 'left', val: function (a) { return a.model || ''; } },
    { key: 'serialNo', label: 'Serial Number', group: 'spec', align: 'left', val: function (a) { return a.serialNo || ''; } },
    { key: 'btu', label: 'ขนาด BTU', group: 'spec', align: 'right', sumKey: 'btu', val: function (a) { return a.btu || ''; } },
    { key: 'installYear', label: 'วันที่ซื้อ/ติดตั้ง', group: 'spec', align: 'center', val: function (a, m, age, instTxt) { return instTxt; } },
    { key: 'age', label: 'อายุ(ปี)', group: 'spec', align: 'center', val: function (a, m, age) { return age == null ? '' : age; } },
    { key: 'inverterType', label: 'ประเภท Inverter', group: 'spec', align: 'center', val: function (a) { return a.inverterType || ''; } },

    { key: 'voltageV', label: 'แรงดันไฟฟ้า(V)', group: 'energy', align: 'right', val: function (a) { return a.voltageV || ''; } },
    { key: 'ratedCurrentA', label: 'กระแสพิกัด(A)', group: 'energy', align: 'right', val: function (a) { return a.ratedCurrentA || ''; } },
    { key: 'powerW', label: 'กำลังไฟฟ้า(W)', group: 'energy', align: 'right', val: function (a, m) { return a.powerW || m.ratedW || ''; } },
    { key: 'efficiencyType', label: 'ชนิดประสิทธิภาพ', group: 'energy', align: 'center', val: function (a) { return a.efficiencyType || ''; } },
    { key: 'seerEer', label: 'SEER/EER', group: 'energy', align: 'right', val: function (a) { return a.seerEer || ''; } },
    { key: 'refrigerant', label: 'สารทำความเย็น', group: 'energy', align: 'center', val: function (a) { return a.refrigerant || ''; } },
    { key: 'refChargeKg', label: 'ปริมาณสาร(kg)', group: 'energy', align: 'right', val: function (a) { return a.refChargeKg || ''; } },
    { key: 'gwp', label: 'GWP', group: 'energy', align: 'right', val: function (a, m) { return m.gwp || ''; } },
    { key: 'refNote', label: 'ข้อมูลสารทำความเย็น', group: 'energy', align: 'left', val: function (a) { return a.refNote || ''; } },
    { key: 'hoursPerDay', label: 'ชั่วโมง/วัน', group: 'energy', align: 'right', val: function (a) { return a.hoursPerDay || ''; } },
    { key: 'daysPerMonth', label: 'วัน/เดือน', group: 'energy', align: 'right', val: function (a) { return a.daysPerMonth || ''; } },
    { key: 'kwhMonth', label: 'kWh/เดือน', group: 'energy', align: 'right', sumKey: 'kwhMonth', val: function (a, m) { return Number(m.kwhMonth.toFixed(1)); } },
    { key: 'costMonth', label: 'ค่าไฟ/เดือน(บาท)', group: 'energy', align: 'right', sumKey: 'costMonth', val: function (a, m) { return Math.round(m.costMonth); } },
    { key: 'kwhYear', label: 'kWh/ปี', group: 'energy', align: 'right', sumKey: 'kwhYear', val: function (a, m) { return Number(m.kwhYear.toFixed(1)); } },
    { key: 'costYear', label: 'ค่าไฟ/ปี(บาท)', group: 'energy', align: 'right', sumKey: 'costYear', val: function (a, m) { return Math.round(m.costYear); } },
    { key: 'kgCo2Year', label: 'kgCO2e/ปี', group: 'energy', align: 'right', sumKey: 'kgCo2Year', val: function (a, m) { return Number(m.kgCo2Year.toFixed(1)); } },

    { key: 'status', label: 'สถานะ', group: 'status', align: 'center', val: function (a) { return a.status || ''; } },
    { key: 'replacesCode', label: 'แทนเครื่องเดิม', group: 'status', align: 'left', val: function (a) { return a.replacesCode || ''; } },
    { key: 'replacedByCode', label: 'เปลี่ยนเป็นเครื่อง', group: 'status', align: 'left', val: function (a) { return a.replacedByCode || ''; } },
    { key: 'note', label: 'หมายเหตุ', group: 'status', align: 'left', val: function (a) { return a.note || ''; } }
  ];
  var AC_EXPORT_GROUPS = [
    { id: 'basic', title: '🏢 ข้อมูลหลักและสถานที่' },
    { id: 'spec', title: '❄️ สเปกเครื่องและอายุ' },
    { id: 'energy', title: '⚡ ไฟฟ้า สารทำความเย็น และพลังงาน' },
    { id: 'status', title: '📋 สถานะและประวัติเปลี่ยน' }
  ];
  var AC_EXPORT_PRESETS = {
    ALL: AC_EXPORT_COLS.map(function (c) { return c.key; }),
    CORE: ['acCode', 'assetNo', 'building', 'floor', 'room', 'brand', 'btu', 'age', 'inverterType', 'refrigerant', 'status'],
    ASSET: ['acCode', 'assetNo', 'name', 'acType', 'building', 'floor', 'room', 'dept', 'installYear', 'age', 'status'],
    ENERGY: ['acCode', 'building', 'room', 'btu', 'inverterType', 'refrigerant', 'gwp', 'hoursPerDay', 'daysPerMonth', 'kwhMonth', 'costMonth', 'kwhYear', 'costYear', 'kgCo2Year'],
    NONE: []
  };

  function acGetSavedExportColKeys() {
    if (Array.isArray(AC_STATE.exportCols) && AC_STATE.exportCols.length) return AC_STATE.exportCols.slice();
    try {
      var raw = localStorage.getItem('ac_export_cols_v2');
      if (raw) {
        var arr = JSON.parse(raw);
        if (Array.isArray(arr) && arr.length) {
          AC_STATE.exportCols = arr;
          return arr.slice();
        }
      }
    } catch (e) {}
    return AC_EXPORT_PRESETS.CORE.slice();
  }
  function acSaveExportColKeys(keys) {
    AC_STATE.exportCols = (keys || []).slice();
    try { localStorage.setItem('ac_export_cols_v2', JSON.stringify(AC_STATE.exportCols)); } catch (e) {}
  }
  function acResolveExportCols(colKeys) {
    if (!Array.isArray(colKeys) || !colKeys.length) return AC_EXPORT_COLS;
    var map = {};
    colKeys.forEach(function (k) { map[k] = 1; });
    var picked = AC_EXPORT_COLS.filter(function (c) { return map[c.key]; });
    return picked.length ? picked : AC_EXPORT_COLS;
  }
  function acExportHeaders(colKeys) {
    return acResolveExportCols(colKeys).map(function (c) { return c.label; });
  }
  function acGetExportList(scopeSpec) {
    var d = AC_STATE.data || {};
    var all = d.assets || [];
    if (scopeSpec === true || scopeSpec === 'FILTERED') return getFilteredAcAssets();
    if (typeof scopeSpec === 'string') {
      if (scopeSpec === 'HAS_REPAIR') {
        var rm = acRepairStatusMaps();
        return all.filter(function (a) { return !!rm.anyMap[a.acCode]; });
      }
      if (scopeSpec.indexOf('BLDG:') === 0) {
        var bid = scopeSpec.slice(5);
        return all.filter(function (a) { return a.buildingId === bid; });
      }
      if (scopeSpec.indexOf('YEAR:') === 0) {
        var yr = scopeSpec.slice(5);
        return all.filter(function (a) { return acExtractYearBe(a.installYear, a.assetNo) === yr; });
      }
      if (scopeSpec.indexOf('STATUS:') === 0) {
        var st = scopeSpec.slice(7);
        if (st === 'รอซ่อม/พบปัญหา') {
          var rm2 = acRepairStatusMaps();
          return all.filter(function (a) { return a.status === st || !!rm2.openMap[a.acCode]; });
        }
        return all.filter(function (a) { return a.status === st; });
      }
    }
    return all;
  }
  function acAssetsToExportRows(list, colKeys) {
    var ec = acEnergyCfg();
    var cols = acResolveExportCols(colKeys);
    return (list || []).map(function (a) {
      var m = acCalcMetrics(a, ec);
      var age = acAgeYears(a.installYear, a.assetNo);
      var yrBe = acParseYearBeNum(a.installYear, a.assetNo);
      var instTxt = a.installYear || (yrBe ? ('พ.ศ. ' + yrBe) : '');
      return cols.map(function (c) { return c.val(a, m, age, instTxt); });
    });
  }
  function acExportRowArrays(scopeSpec, colKeys) {
    return acAssetsToExportRows(acGetExportList(scopeSpec), colKeys);
  }
  function acExportFileTag(scopeSpec) {
    if (scopeSpec === true || scopeSpec === 'FILTERED') return '_Filtered';
    if (typeof scopeSpec === 'string' && scopeSpec.indexOf(':') > 0) {
      return '_' + scopeSpec.split(':')[1].replace(/[^A-Za-z0-9ก-ฮ_-]/g, '');
    }
    return '';
  }

  window.acExpGetSelectedCols = function () {
    var chks = document.querySelectorAll('.ac-exp-col-chk');
    if (!chks.length) return acGetSavedExportColKeys();
    var picked = [];
    chks.forEach(function (el) { if (el.checked) picked.push(el.value); });
    return picked;
  };
  window.acExpUpdateColCount = function () {
    var picked = window.acExpGetSelectedCols();
    if (picked.length) acSaveExportColKeys(picked);
    var el = document.getElementById('acExpColCount');
    if (el) {
      el.textContent = 'เลือกแล้ว ' + picked.length + ' / ' + AC_EXPORT_COLS.length + ' หัวข้อ';
      el.style.background = picked.length ? '#dcfce7' : '#fee2e2';
      el.style.color = picked.length ? '#15803d' : '#b91c1c';
    }
  };
  window.acExpApplyPreset = function (presetKey) {
    var set = {};
    (AC_EXPORT_PRESETS[presetKey] || []).forEach(function (k) { set[k] = 1; });
    document.querySelectorAll('.ac-exp-col-chk').forEach(function (el) { el.checked = !!set[el.value]; });
    window.acExpUpdateColCount();
  };
  window.acExpToggleGroup = function (grpId) {
    var chks = document.querySelectorAll('.ac-exp-col-chk[data-grp="' + grpId + '"]');
    var allOn = true;
    chks.forEach(function (el) { if (!el.checked) allOn = false; });
    chks.forEach(function (el) { el.checked = !allOn; });
    window.acExpUpdateColCount();
  };
  window.acRunExportAction = function (fmt) {
    var scope = (document.getElementById('acExpScope') && document.getElementById('acExpScope').value) || 'ALL';
    var split = (document.getElementById('acExpSplit') && document.getElementById('acExpSplit').value) || 'NONE';
    if (fmt === 'pdf_green') { closeM(); return printAcGreenReport(); }
    if (fmt === 'json') { closeM(); return exportAcJson(scope); }
    var cols = window.acExpGetSelectedCols();
    if (!cols.length) return toast('⚠️ กรุณาเลือกหัวข้อที่จะส่งออกอย่างน้อย 1 หัวข้อ', 3500);
    acSaveExportColKeys(cols);
    closeM();
    if (fmt === 'xlsx') return exportAcXlsx(scope, split, cols);
    if (fmt === 'xls') return exportAcExcel(scope, cols);
    if (fmt === 'csv') return exportAcCsv(scope, cols);
    if (fmt === 'word') return exportAcWord(scope, cols);
    if (fmt === 'pdf_list') return printAcFullListPdf(scope, cols);
  };

  window.openAcExportModal = function () {
    var d = AC_STATE.data || {};
    var all = d.assets || [];
    var allCnt = all.length;
    var filCnt = getFilteredAcAssets().length;

    // นับจำนวนแยกตามอาคาร & ปี พ.ศ.
    var bCnt = {}, yCnt = {}, sCnt = {};
    all.forEach(function (a) {
      var bk = a.buildingId || '';
      if (bk) bCnt[bk] = (bCnt[bk] || 0) + 1;
      var yk = acExtractYearBe(a.installYear, a.assetNo);
      yCnt[yk] = (yCnt[yk] || 0) + 1;
      var sk = a.status || 'ใช้งานปกติ';
      sCnt[sk] = (sCnt[sk] || 0) + 1;
    });
    var bOpts = (d.buildings || []).filter(function (b) { return bCnt[b.id]; }).map(function (b) {
      return '<option value="BLDG:' + esc(b.id) + '">🏢 เฉพาะ ' + esc(b.name) + ' (' + bCnt[b.id] + ' เครื่อง)</option>';
    }).join('');
    var yOpts = Object.keys(yCnt).sort(function (a, b) {
      if (a === 'ไม่ระบุปี') return 1;
      if (b === 'ไม่ระบุปี') return -1;
      return Number(b) - Number(a);
    }).map(function (y) {
      return '<option value="YEAR:' + esc(y) + '">📅 เฉพาะปี ' + esc(y) + ' (' + yCnt[y] + ' เครื่อง)</option>';
    }).join('');
    var sOpts = Object.keys(sCnt).map(function (s) {
      return '<option value="STATUS:' + esc(s) + '">⚙️ เฉพาะสถานะ: ' + esc(s) + ' (' + sCnt[s] + ' เครื่อง)</option>';
    }).join('');

    var savedMap = {};
    var savedKeys = acGetSavedExportColKeys();
    savedKeys.forEach(function (k) { savedMap[k] = 1; });

    var colGroupsHtml = AC_EXPORT_GROUPS.map(function (g) {
      var items = AC_EXPORT_COLS.filter(function (c) { return c.group === g.id; });
      return '<div style="margin-bottom:8px">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px">' +
          '<span style="font-weight:800;font-size:12px;color:#0f172a">' + g.title + '</span>' +
          '<button type="button" style="border:none;background:none;color:#0284c7;font-size:11.5px;font-weight:700;cursor:pointer;padding:0" onclick="acExpToggleGroup(\'' + g.id + '\')">เลือก/ยกเลิกกลุ่มนี้</button>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(145px,1fr));gap:4px 8px">' +
          items.map(function (c) {
            return '<label style="display:flex;align-items:center;gap:5px;font-size:12px;color:#334155;cursor:pointer;padding:3px 5px;border-radius:6px;background:#fff;border:1px solid #e2e8f0">' +
              '<input type="checkbox" class="ac-exp-col-chk" data-grp="' + g.id + '" value="' + c.key + '"' + (savedMap[c.key] ? ' checked' : '') + ' onchange="acExpUpdateColCount()" style="accent-color:#059669;width:14px;height:14px;margin:0">' +
              '<span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="' + esc(c.label) + '">' + esc(c.label) + '</span>' +
            '</label>';
          }).join('') +
        '</div>' +
      '</div>';
    }).join('');

    var h = '<div style="padding-right:24px">' +
        '<h2 style="margin:0 0 6px;color:#065f46;font-size:20px">📥 Export ข้อมูลทะเบียนเครื่องปรับอากาศ</h2>' +
        '<div class="muted" style="font-size:13px;margin-bottom:10px">เลือกขอบเขต • <b>ติ๊กเลือกหัวข้อที่จะ Export ได้เอง</b> • แยกชีตอัตโนมัติใน Excel (.xlsx) ได้</div>' +
      '</div>' +
      '<div class="grid2" style="gap:10px;margin-bottom:10px">' +
        '<label class="field" style="margin:0"><span>1. ขอบเขตข้อมูล (ทั้งหมด หรือ เลือกแยก)</span>' +
          '<select id="acExpScope" class="input" style="font-size:13px;padding:8px 10px">' +
            '<option value="ALL">📋 ทะเบียนแอร์ทั้งหมด (' + allCnt + ' เครื่อง)</option>' +
            (filCnt !== allCnt ? '<option value="FILTERED">🔍 เฉพาะรายการที่กรองอยู่ขณะนี้ (' + filCnt + ' เครื่อง)</option>' : '') +
            (Object.keys(acRepairStatusMaps().anyMap).length ? '<option value="HAS_REPAIR">🔧 เฉพาะเครื่องที่มีประวัติซ่อม (' + Object.keys(acRepairStatusMaps().anyMap).length + ' เครื่อง)</option>' : '') +
            (bOpts ? '<optgroup label="แยกตามอาคาร">' + bOpts + '</optgroup>' : '') +
            (yOpts ? '<optgroup label="แยกตามปีติดตั้ง (พ.ศ.)">' + yOpts + '</optgroup>' : '') +
            (sOpts ? '<optgroup label="แยกตามสถานะ">' + sOpts + '</optgroup>' : '') +
          '</select>' +
        '</label>' +
        '<label class="field" style="margin:0"><span>2. การจัดชีตสำหรับ Excel (.xlsx)</span>' +
          '<select id="acExpSplit" class="input" style="font-size:13px;padding:8px 10px">' +
            '<option value="NONE">📄 รวมทุกเครื่องในชีตเดียว (+ ชีตประวัติ PM)</option>' +
            '<option value="BUILDING">🏢 แยกชีตอัตโนมัติตามอาคาร (1 อาคาร = 1 ชีต)</option>' +
            '<option value="YEAR">📅 แยกชีตอัตโนมัติตามปีติดตั้ง พ.ศ. (1 ปี = 1 ชีต)</option>' +
            '<option value="STATUS">⚙️ แยกชีตอัตโนมัติตามสถานะ</option>' +
          '</select>' +
        '</label>' +
      '</div>' +
      '<div style="background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:14px;padding:10px 12px;margin-bottom:12px">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:7px">' +
          '<span style="font-weight:800;font-size:13px;color:#065f46">3. เลือกหัวข้อที่ต้องการ Export (ใช้กับ Excel / CSV / Word / PDF รายการ)</span>' +
          '<span id="acExpColCount" class="badge" style="background:#dcfce7;color:#15803d;font-size:11.5px">เลือกแล้ว ' + savedKeys.length + ' / ' + AC_EXPORT_COLS.length + ' หัวข้อ</span>' +
        '</div>' +
        '<div class="row wrap" style="gap:5px;margin-bottom:8px">' +
          '<button type="button" class="btn sm light" style="padding:4px 8px;font-size:11.5px" onclick="acExpApplyPreset(\'ALL\')">✅ ทั้งหมด (' + AC_EXPORT_COLS.length + ')</button>' +
          '<button type="button" class="btn sm light" style="padding:4px 8px;font-size:11.5px" onclick="acExpApplyPreset(\'CORE\')">⭐ ข้อมูลสำคัญ (' + AC_EXPORT_PRESETS.CORE.length + ')</button>' +
          '<button type="button" class="btn sm light" style="padding:4px 8px;font-size:11.5px" onclick="acExpApplyPreset(\'ASSET\')">🏷️ บัญชีครุภัณฑ์ (' + AC_EXPORT_PRESETS.ASSET.length + ')</button>' +
          '<button type="button" class="btn sm light" style="padding:4px 8px;font-size:11.5px" onclick="acExpApplyPreset(\'ENERGY\')">⚡ พลังงาน/Green (' + AC_EXPORT_PRESETS.ENERGY.length + ')</button>' +
          '<button type="button" class="btn sm light" style="padding:4px 8px;font-size:11.5px;color:#dc2626;border-color:#fecaca" onclick="acExpApplyPreset(\'NONE\')">✕ ล้างทั้งหมด</button>' +
        '</div>' +
        '<div style="max-height:195px;overflow-y:auto;padding-right:4px">' + colGroupsHtml + '</div>' +
      '</div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin-bottom:10px">' +
        '<button type="button" class="btn" style="padding:11px 9px;background:linear-gradient(135deg,#15803d,#047857)" onclick="acRunExportAction(\'xlsx\')">📗 Excel แท้ (.xlsx)<div style="font-size:11px;font-weight:500;opacity:.92;margin-top:2px">ตามหัวข้อที่เลือก • แยกชีตได้</div></button>' +
        '<button type="button" class="btn blue" style="padding:11px 9px" onclick="acRunExportAction(\'xls\')">📊 Excel (.xls)<div style="font-size:11px;font-weight:500;opacity:.92;margin-top:2px">ตามหัวข้อที่เลือก (ไว)</div></button>' +
        '<button type="button" class="btn light" style="padding:11px 9px" onclick="acRunExportAction(\'csv\')">📄 CSV (.csv)<div style="font-size:11px;font-weight:500;color:#64748b;margin-top:2px">ตามหัวข้อที่เลือก (UTF-8)</div></button>' +
        '<button type="button" class="btn light" style="padding:11px 9px;border-color:#93c5fd;color:#1d4ed8" onclick="acRunExportAction(\'word\')">📝 Word (.doc)<div style="font-size:11px;font-weight:500;color:#475569;margin-top:2px">รายงาน + ตารางหัวข้อที่เลือก</div></button>' +
        '<button type="button" class="btn light" style="padding:11px 9px;border-color:#6ee7b7;color:#065f46" onclick="acRunExportAction(\'pdf_list\')">📋 PDF รายการ<div style="font-size:11px;font-weight:500;color:#475569;margin-top:2px">A4 แนวนอนตามหัวข้อที่เลือก</div></button>' +
        '<button type="button" class="btn light" style="padding:11px 9px;border-color:#fca5a5;color:#b91c1c" onclick="acRunExportAction(\'pdf_green\')">🖨️ PDF สรุป Green Office<div style="font-size:11px;font-weight:500;color:#475569;margin-top:2px">หน้าสรุปผู้บริหาร (A4)</div></button>' +
        '<button type="button" class="btn light" style="padding:11px 9px;border-color:#fdba74;color:#c2410c" onclick="closeM();exportAcActivitiesXlsx(true)">🔧 Excel ประวัติซ่อม<div style="font-size:11px;font-weight:500;color:#475569;margin-top:2px">ข้อมูลซ่อม + ทะเบียนเครื่อง</div></button>' +
        '<button type="button" class="btn light" style="padding:11px 9px" onclick="acRunExportAction(\'json\')">📦 JSON (.json)<div style="font-size:11px;font-weight:500;color:#64748b;margin-top:2px">สำรองข้อมูลดิบทั้งหมด</div></button>' +
      '</div>' +
      '<div class="row" style="justify-content:flex-end"><button type="button" class="btn light sm" onclick="closeM()">ปิด</button></div>';
    acModal(h);
  };

  window.exportAcXlsx = function (scopeSpec, splitBy, colKeys) {
    var d = AC_STATE.data;
    var list = acGetExportList(scopeSpec);
    if (!list.length) return toast('ยังไม่มีข้อมูลทะเบียนแอร์ให้ส่งออก');
    var hdr = acExportHeaders(colKeys);
    ensureXlsxLib(function () {
      var wb = window.XLSX.utils.book_new();
      var usedNames = {};
      var safeSheetName = function (raw) {
        var nm = String(raw || 'อื่นๆ').replace(/[\\/?*[\]:]/g, ' ').trim().substring(0, 28) || 'อื่นๆ';
        var base = nm, idx = 2;
        while (usedNames[nm]) { nm = base.substring(0, 25) + '_' + (idx++); }
        usedNames[nm] = 1;
        return nm;
      };
      var sheetCount = 0;
      if (splitBy && splitBy !== 'NONE') {
        var wsAll = window.XLSX.utils.aoa_to_sheet([hdr].concat(acAssetsToExportRows(list, colKeys)));
        window.XLSX.utils.book_append_sheet(wb, wsAll, safeSheetName('รวมทั้งหมด'));
        sheetCount++;
        var groups = {};
        list.forEach(function (a) {
          var gk = splitBy === 'BUILDING'
            ? (a.buildingId ? acBName(a.buildingId) : 'ไม่ระบุอาคาร')
            : (splitBy === 'YEAR'
              ? ('ปี ' + acExtractYearBe(a.installYear, a.assetNo))
              : (a.status || 'ใช้งานปกติ'));
          if (!groups[gk]) groups[gk] = [];
          groups[gk].push(a);
        });
        Object.keys(groups).sort().forEach(function (gk) {
          var wsG = window.XLSX.utils.aoa_to_sheet([hdr].concat(acAssetsToExportRows(groups[gk], colKeys)));
          window.XLSX.utils.book_append_sheet(wb, wsG, safeSheetName(gk));
          sheetCount++;
        });
      } else {
        var ws1 = window.XLSX.utils.aoa_to_sheet([hdr].concat(acAssetsToExportRows(list, colKeys)));
        window.XLSX.utils.book_append_sheet(wb, ws1, safeSheetName('ทะเบียนแอร์'));
        sheetCount++;
      }
      var acts = (d.activities || []).map(function (x) {
        return [x.actDate || '', x.acCode || '', x.actType || '', x.title || '', x.detail || '', x.vendorTech || '', x.costBaht || '', x.status || ''];
      });
      var ws2 = window.XLSX.utils.aoa_to_sheet([['วันที่', 'รหัสเครื่อง', 'ประเภทงาน', 'หัวข้อ', 'รายละเอียด', 'ช่าง/ผู้ดำเนินการ', 'ค่าใช้จ่าย(บาท)', 'สถานะ']].concat(acts));
      window.XLSX.utils.book_append_sheet(wb, ws2, safeSheetName('ประวัติPM-ซ่อม'));
      sheetCount++;
      window.XLSX.writeFile(wb, 'AC_Asset_Registry' + acExportFileTag(scopeSpec) + '_' + (d.today || ymd(new Date())) + '.xlsx');
      toast('📗 ส่งออก Excel (.xlsx) ' + list.length + ' เครื่อง • ' + hdr.length + ' หัวข้อ (' + sheetCount + ' ชีต) แล้ว ✓');
    });
  };

  window.exportAcExcel = function (scopeSpec, colKeys) {
    var d = AC_STATE.data, rows = acExportRowArrays(scopeSpec, colKeys);
    if (!rows.length) return toast('ยังไม่มีข้อมูลทะเบียนแอร์ให้ส่งออก');
    var hdr = acExportHeaders(colKeys);
    var tbl = '<table border="1"><thead><tr>' +
      hdr.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') +
      '</tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr>' + r.map(function (v) { return '<td>' + esc(v) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table>';
    var doc = '\uFEFF<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"><style>body{font-family:Sarabun,sans-serif}th{background:#0369a1;color:#fff;font-weight:bold}td,th{border:1px solid #334155;padding:4px 6px}</style></head><body>' + tbl + '</body></html>';
    downloadBlob('AC_Asset_Registry' + acExportFileTag(scopeSpec) + '_' + (d.today || ymd(new Date())) + '.xls', 'application/vnd.ms-excel;charset=utf-8;', doc);
    toast('📥 ส่งออก Excel (.xls) ' + rows.length + ' เครื่อง • ' + hdr.length + ' หัวข้อแล้ว ✓');
  };

  window.exportAcCsv = function (scopeSpec, colKeys) {
    var d = AC_STATE.data, rows = acExportRowArrays(scopeSpec, colKeys);
    if (!rows.length) return toast('ยังไม่มีข้อมูลทะเบียนแอร์ให้ส่งออก');
    var hdr = acExportHeaders(colKeys);
    var all = [hdr].concat(rows);
    var safeCell = (typeof safeSpreadsheetCell === 'function') ? safeSpreadsheetCell : function (x) { return String(x == null ? '' : x); };
    var csv = '\uFEFF' + all.map(function (r) {
      return r.map(function (v) { return '"' + safeCell(v).replace(/"/g, '""') + '"'; }).join(',');
    }).join('\r\n');
    downloadBlob('AC_Asset_Registry' + acExportFileTag(scopeSpec) + '_' + (d.today || ymd(new Date())) + '.csv', 'text/csv;charset=utf-8;', csv);
    toast('📄 ส่งออกไฟล์ CSV ' + rows.length + ' เครื่อง • ' + hdr.length + ' หัวข้อแล้ว ✓');
  };

  window.exportAcWord = function (scopeSpec, colKeys) {
    var d = AC_STATE.data, rows = acExportRowArrays(scopeSpec, colKeys);
    if (!rows.length) return toast('ยังไม่มีข้อมูลทะเบียนแอร์ให้ส่งออก');
    var repHtml = buildAcEnergyGreenReportHtml(AC_STATE.filters.repBuilding);
    var hdr = acExportHeaders(colKeys);
    var listTbl = '<h3 style="margin-top:16px;font-size:14pt;color:#065f46">4. รายการทะเบียนเครื่องปรับอากาศ (' + rows.length + ' เครื่อง • ' + hdr.length + ' หัวข้อที่เลือก)</h3>' +
      '<table><thead><tr><th>#</th>' + hdr.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r, idx) { return '<tr><td>' + (idx + 1) + '</td>' + r.map(function (v) { return '<td>' + esc(v) + '</td>'; }).join('') + '</tr>'; }).join('') +
      '</tbody></table>';
    var doc = '\uFEFF<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><style>@page{size:A4 landscape;margin:10mm}body{font-family:"TH Sarabun New","Sarabun",sans-serif;font-size:11pt;color:#0f172a}table{width:100%;border-collapse:collapse;margin:8px 0;font-size:9pt}th,td{border:1px solid #334155;padding:3px 4px}th{background:#e0f2fe;color:#0369a1;font-weight:bold}</style></head><body>' + repHtml + listTbl + '</body></html>';
    downloadBlob('AC_Full_Registry_Report' + acExportFileTag(scopeSpec) + '_' + (d.today || ymd(new Date())) + '.doc', 'application/msword;charset=utf-8;', doc);
    toast('📝 ส่งออกไฟล์ Word (.doc) ' + rows.length + ' เครื่อง • ' + hdr.length + ' หัวข้อแล้ว ✓');
  };

  window.printAcFullListPdf = function (scopeSpec, colKeys) {
    var d = AC_STATE.data || {}, set = (A && A.settings) || {};
    var list = acGetExportList(scopeSpec);
    if (!list.length) return toast('ยังไม่มีข้อมูลทะเบียนแอร์ให้พิมพ์');
    var cols = acResolveExportCols(colKeys);
    var ec = acEnergyCfg();
    var sums = { btu: 0, kwhMonth: 0, costMonth: 0, kwhYear: 0, costYear: 0, kgCo2Year: 0 };
    var hasSumCol = cols.some(function (c) { return !!c.sumKey; });
    var trs = list.map(function (a, i) {
      var m = acCalcMetrics(a, ec);
      var age = acAgeYears(a.installYear, a.assetNo);
      var yrBe = acParseYearBeNum(a.installYear, a.assetNo);
      var instTxt = a.installYear || (yrBe ? ('พ.ศ. ' + yrBe) : '');
      sums.btu += parseFloat(a.btu) || 0;
      sums.kwhMonth += m.kwhMonth; sums.costMonth += m.costMonth;
      sums.kwhYear += m.kwhYear; sums.costYear += m.costYear; sums.kgCo2Year += m.kgCo2Year;
      return '<tr><td style="text-align:center">' + (i + 1) + '</td>' +
        cols.map(function (c) {
          var v = c.val(a, m, age, instTxt);
          var disp = (v === '' || v == null) ? '-' : (c.sumKey ? fmtN(v, (c.sumKey === 'btu' || c.sumKey === 'costMonth' || c.sumKey === 'costYear') ? 0 : 1) : String(v));
          var sty = c.align === 'right' ? 'text-align:right' : (c.align === 'center' ? 'text-align:center' : '');
          return '<td' + (sty ? (' style="' + sty + '"') : '') + '>' + (c.key === 'acCode' ? ('<b>' + esc(disp) + '</b>') : esc(disp)) + '</td>';
        }).join('') +
      '</tr>';
    }).join('');
    var tfoot = hasSumCol
      ? ('<tr style="background:#f1f5f9;font-weight:800"><td style="text-align:center">รวม</td>' +
          cols.map(function (c, idx) {
            if (c.sumKey) {
              var dec = (c.sumKey === 'btu' || c.sumKey === 'costMonth' || c.sumKey === 'costYear') ? 0 : 1;
              return '<td style="text-align:right">' + fmtN(sums[c.sumKey], dec) + '</td>';
            }
            return '<td>' + (idx === 0 ? (list.length + ' เครื่อง') : '') + '</td>';
          }).join('') +
        '</tr>')
      : '';
    var fontSz = cols.length > 18 ? '8.5px' : (cols.length > 11 ? '10px' : '11.5px');
    var w = window.open('', '_blank', 'width=1180,height=840');
    if (!w) return toast('กรุณาอนุญาต Pop-up เพื่อพิมพ์ / บันทึก PDF');
    w.document.write('<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>ทะเบียนรายการเครื่องปรับอากาศ</title>' +
      '<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700;800&display=swap" rel="stylesheet">' +
      '<style>*{box-sizing:border-box}body{font-family:"Sarabun",sans-serif;margin:8mm;color:#0f172a;font-size:' + fontSz + '}table{width:100%;border-collapse:collapse}th,td{border:1px solid #334155;padding:4px 5px;vertical-align:middle;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:170px;line-height:1.35}th{background:#e0f2fe;color:#0369a1;font-weight:700;text-align:center}@media print{@page{size:A4 landscape;margin:6mm}body{margin:0}}</style></head><body>' +
      '<div style="text-align:center;margin-bottom:8px"><div style="font-size:15.5px;font-weight:800">ทะเบียนรายการเครื่องปรับอากาศ (Air Conditioner Asset Registry)</div>' +
      '<div style="font-size:12px">' + esc(set.ORG_NAME || 'คณะอุตสาหกรรมเกษตร') + ' • ' + list.length + ' เครื่อง • ' + cols.length + ' หัวข้อ • วันที่พิมพ์ ' + esc(thaiDate(d.today)) + '</div></div>' +
      '<table><thead><tr><th>#</th>' + cols.map(function (c) { return '<th>' + esc(c.label) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      trs + tfoot +
      '</tbody></table></body></html>');
    w.document.close();
    setTimeout(function () { try { w.focus(); w.print(); } catch (e) {} }, 450);
  };

  window.exportAcJson = function (scopeSpec) {
    var d = AC_STATE.data || {};
    var list = acGetExportList(scopeSpec);
    if (!list.length) return toast('ยังไม่มีข้อมูลทะเบียนแอร์ให้ส่งออก');
    var payload = {
      exportedAt: new Date().toISOString(),
      today: d.today || ymd(new Date()),
      energyConfig: acEnergyCfg(),
      totalAssets: list.length,
      assets: list,
      activities: d.activities || []
    };
    downloadBlob('AC_Asset_Registry' + acExportFileTag(scopeSpec) + '_' + (d.today || ymd(new Date())) + '.json', 'application/json;charset=utf-8;', JSON.stringify(payload, null, 2));
    toast('📦 ส่งออกไฟล์ JSON (' + list.length + ' เครื่อง) แล้ว ✓');
  };

  window.downloadAcTemplateCsv = function () {
    var hdr = ['รหัสประจำเครื่อง', 'หมายเลขครุภัณฑ์', 'ชื่อเครื่อง', 'ชนิดแอร์', 'อาคาร', 'ชั้น', 'ห้อง', 'ตำแหน่งติดตั้ง', 'หน่วยงาน',
      'ยี่ห้อ', 'รุ่น', 'Serial Number', 'ขนาด BTU', 'วันที่ติดตั้ง', 'ประเภท Inverter', 'แรงดันไฟฟ้า', 'กระแสไฟฟ้าพิกัด', 'กำลังไฟฟ้า', 'ชนิดประสิทธิภาพ', 'SEER/EER',
      'สารทำความเย็น', 'ปริมาณสารทำความเย็น(kg)', 'GWP', 'ชั่วโมง/วัน', 'วัน/เดือน', 'สถานะ'];
    var ex = ['AC-B1-101-01', 'B1000-41200010003/ร.53-5', 'แอร์ติดผนัง ห้องสำนักงาน 101', 'Split Type (ติดผนัง)', 'อาคาร 1', 'ชั้น 1', 'ห้อง 101', 'ผนังด้านซ้าย', 'สำนักเลขานุการ',
      'Daikin', 'FTKZ18VV2S', 'SN12345678', '18000', '2566', 'Inverter', '220', '7.4', '1450', 'SEER', '22.5',
      'R-32', '1.1', '675', '8', '22', 'ใช้งานปกติ'];
    var csv = hdr.join(',') + '\r\n' + ex.map(function (v) { return '"' + v + '"'; }).join(',');
    downloadBlob('AC_Import_Template.csv', 'text/csv;charset=utf-8;', csv);
    toast('📥 ดาวน์โหลดไฟล์ต้นแบบ Excel/CSV แล้ว');
  };

  function ensureXlsxLib(cb) {
    if (window.XLSX) return cb();
    var s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
    s.onload = cb;
    s.onerror = function () { toast('โหลดตัวอ่าน .xlsx ไม่สำเร็จ (สามารถนำเข้าเป็นไฟล์ .csv ได้ทันที)', 5000); };
    document.head.appendChild(s);
  }
  function parseCsvGrid(text) {
    var rows = [], row = [], cur = '', inQ = false;
    text = String(text || '').replace(/^\ufeff/, '');
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (inQ) {
        if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; }
        else if (c === '"') inQ = false;
        else cur += c;
      } else {
        if (c === '"') inQ = true;
        else if (c === ',') { row.push(cur); cur = ''; }
        else if (c === '\r' || c === '\n') {
          if (c === '\r' && text[i + 1] === '\n') i++;
          row.push(cur); if (row.some(function (x) { return x.trim() !== ''; })) rows.push(row);
          row = []; cur = '';
        } else cur += c;
      }
    }
    row.push(cur);
    if (row.some(function (x) { return x.trim() !== ''; })) rows.push(row);
    return rows;
  }
  function mapExcelObjToAc(rowObj, rowIdx, seqMap) {
    var d = AC_STATE.data;
    var norm = {};
    var normKeys = [];
    Object.keys(rowObj || {}).forEach(function (k) {
      var nk = String(k).trim().toLowerCase().replace(/[\s()\[\].:_-]+/g, '');
      var val = rowObj[k] == null ? '' : rowObj[k];
      if (nk && norm[nk] === undefined) {
        norm[nk] = (typeof val === 'number') ? val : String(val).trim();
        normKeys.push(nk);
      }
    });
    var pick = function (keys, fuzzy) {
      for (var i = 0; i < keys.length; i++) {
        var kk = keys[i].toLowerCase().replace(/[\s()\[\].:_-]+/g, '');
        if (norm[kk] !== undefined && norm[kk] !== '') return norm[kk];
      }
      if (fuzzy) {
        for (var j = 0; j < keys.length; j++) {
          var fk = keys[j].toLowerCase().replace(/[\s()\[\].:_-]+/g, '');
          for (var m = 0; m < normKeys.length; m++) {
            if (normKeys[m].indexOf(fk) >= 0 && norm[normKeys[m]] !== '') return norm[normKeys[m]];
          }
        }
      }
      return '';
    };
    var pickStr = function (keys, fuzzy) {
      var v = pick(keys, fuzzy);
      return v == null ? '' : String(v).trim();
    };
    var rawAssetNo = pickStr(['หมายเลขครุภัณฑ์', 'เลขครุภัณฑ์', 'เลขที่ครุภัณฑ์', 'รหัสครุภัณฑ์', 'ครุภัณฑ์', 'assetno', 'assetid'], true);
    var rawRoom = pickStr(['ห้อง', 'สถานที่', 'room', 'location'], true);
    var rawB = pickStr(['อาคาร', 'ตึก', 'building', 'buildingid'], true);
    // ถ้าไม่มีคอลัมน์อาคาร ให้แกะจากข้อความห้อง/สถานที่ (เช่น "ห้อง 5216 อก.5") หรือเลขครุภัณฑ์ (เช่น "FA05")
    if (!rawB) {
      var bInRoom = rawRoom.match(/(?:อาคาร\s*|อก\.?\s*)(\d+)/i);
      var bInAsset = rawAssetNo.match(/FA0?(\d+)/i);
      if (bInRoom) rawB = 'อาคาร ' + bInRoom[1];
      else if (bInAsset) rawB = 'อาคาร ' + bInAsset[1];
    }
    var bid = rawB;
    var bDigits = rawB.match(/\d+/);
    (d.buildings || []).forEach(function (b) {
      if (b.id.toLowerCase() === rawB.toLowerCase() || b.name.toLowerCase() === rawB.toLowerCase()) bid = b.id;
      else if (bDigits && (b.id === ('B' + bDigits[0]) || b.name.indexOf(bDigits[0]) >= 0)) bid = b.id;
    });
    var rawFloor = pickStr(['ชั้น', 'floor'], true);
    // ถ้าไม่มีคอลัมน์ชั้น ให้แกะจากเลขห้อง 4 หลัก (เช่น 5216 -> ชั้น 2, 5111 -> ชั้น 1, 5314 -> ชั้น 3)
    if (!rawFloor) {
      var fInRoom = rawRoom.match(/ชั้น\s*(\d+)/i);
      var rm4 = rawRoom.match(/\b(\d)(\d)\d{2}\b/);
      if (fInRoom) rawFloor = 'ชั้น ' + fInRoom[1];
      else if (rm4 && parseInt(rm4[2], 10) >= 1 && parseInt(rm4[2], 10) <= 9) rawFloor = 'ชั้น ' + rm4[2];
    }
    var rawBrand = pickStr(['ยี่ห้อ', 'แบรนด์', 'brand'], true);
    var rawModel = pickStr(['รุ่น', 'model'], true);
    var rawName = pickStr(['ชื่อเครื่อง', 'ชื่อเรียก', 'รายการ', 'ชื่อ', 'name'], true);
    var rawBtu = pickStr(['ขนาดbtu', 'btu', 'บีทียู', 'ขนาดความเย็น', 'ขนาด'], true).replace(/,/g, '');
    var btuM = rawBtu.match(/\d{4,6}/);
    if (btuM) rawBtu = btuM[0];

    var rawCode = acNormCode(pickStr(['รหัสประจำเครื่อง', 'รหัสเครื่อง', 'รหัสแอร์', 'ac_code', 'accode', 'code'], false));
    // ถ้าไฟล์ Excel ยังไม่มีคอลัมน์รหัสประจำเครื่อง ให้สร้างรหัส AC-B... ให้อัตโนมัติ (เฉพาะแถวที่มีข้อมูลจริง)
    if (!rawCode && (rawAssetNo || rawBrand || rawRoom || rawName || rawBtu)) {
      var bTag = String(bid || 'B1').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'B1';
      var rTag = String(rawRoom || '').replace(/[^0-9A-Za-z]/g, '').substring(0, 4).toUpperCase();
      var pfx = 'AC-' + bTag + '-' + (rTag ? (rTag + '-') : '');
      seqMap[pfx] = (seqMap[pfx] || 0) + 1;
      rawCode = pfx + ('0' + seqMap[pfx]).slice(-2);
    }

    var rawInv = pickStr(['ประเภทinverter', 'inverter', 'ระบบ', 'คอมเพรสเซอร์'], true);
    var invType = /non|ธรรมดา|fixed|ไม่/i.test(rawInv) ? 'Non-Inverter' : 'Inverter';

    return {
      acCode: rawCode,
      assetNo: rawAssetNo,
      name: rawName || ((rawBrand ? (rawBrand + ' ') : '') + (rawBtu ? (rawBtu + ' BTU') : 'เครื่องปรับอากาศ')),
      acType: pickStr(['ชนิดแอร์', 'ประเภทแอร์', 'ชนิด', 'ลักษณะ', 'actype'], true) || 'Split Type (ติดผนัง)',
      buildingId: bid,
      floor: rawFloor,
      room: rawRoom,
      position: pickStr(['ตำแหน่งติดตั้ง', 'ตำแหน่ง', 'จุดติดตั้ง', 'position'], true),
      dept: pickStr(['หน่วยงาน', 'ภาควิชา', 'สังกัด', 'ฝ่าย', 'dept'], true),
      brand: rawBrand,
      model: rawModel,
      serialNo: pickStr(['serialnumber', 'serial', 's/n', 'sn', 'หมายเลขเครื่อง'], true),
      btu: rawBtu,
      installYear: acFormatExcelInstallDate(pick(['วันที่ซื้อสินทรัพย์', 'วันที่ซื้อ', 'วันซื้อ', 'วันที่ได้มา', 'วันที่ตรวจรับ', 'วันที่ติดตั้ง', 'วันติดตั้ง', 'วันเดือนปีที่ติดตั้ง', 'วันที่รับ', 'installdate', 'purchasedate', 'ปีติดตั้ง', 'ปีที่ติดตั้ง', 'ปีงบประมาณ', 'installyear'], true)),
      inverterType: invType,
      voltageV: pickStr(['แรงดันไฟฟ้า', 'แรงดัน', 'voltage', 'volt'], true) || '220',
      ratedCurrentA: pickStr(['กระแสไฟฟ้าพิกัด', 'กระแสพิกัด', 'กระแส', 'amp', 'ratedcurrent'], true),
      powerW: pickStr(['กำลังไฟฟ้า', 'กำลังไฟ', 'วัตต์', 'watt', 'powerw'], true),
      efficiencyType: pickStr(['ชนิดประสิทธิภาพ', 'efficiencytype'], true) || 'SEER',
      seerEer: pickStr(['seer', 'eer', 'ประสิทธิภาพ'], true),
      refrigerant: pickStr(['สารทำความเย็น', 'น้ำยาแอร์', 'น้ำยา', 'refrigerant'], true) || 'R-32',
      refChargeKg: pickStr(['ปริมาณสาร', 'น้ำหนักสาร', 'refchargekg'], true),
      gwpValue: pickStr(['gwp', 'gwpvalue'], true),
      hoursPerDay: pickStr(['ชั่วโมง/วัน', 'ชั่วโมงใช้งาน', 'hoursperday'], true) || '8',
      daysPerMonth: pickStr(['วัน/เดือน', 'จำนวนวันใช้งาน', 'dayspermonth'], true) || '22',
      status: pickStr(['สถานะ', 'สภาพ', 'status'], true) || 'ใช้งานปกติ',
      note: pickStr(['หมายเหตุ', 'note', 'remark'], true)
    };
  }
  function detectHeaderAndBuildObjs(grid) {
    if (!grid || !grid.length) return { headers: [], objs: [] };
    var kw = ['รหัส', 'ครุภัณฑ์', 'อาคาร', 'ห้อง', 'สถานที่', 'ยี่ห้อ', 'รุ่น', 'btu', 'บีทียู', 'ติดตั้ง', 'ซื้อสินทรัพย์', 'วันที่ซื้อ', 'serial', 'ชื่อ', 'สถานะ', 'น้ำยา', 'สารทำความเย็น'];
    var bestRow = 0, bestScore = -1;
    var scanMax = Math.min(grid.length, 15);
    for (var r = 0; r < scanMax; r++) {
      var row = grid[r] || [];
      var score = 0;
      for (var c = 0; c < row.length; c++) {
        var cell = String(row[c] == null ? '' : row[c]).trim().toLowerCase();
        if (!cell) continue;
        for (var k = 0; k < kw.length; k++) {
          if (cell.indexOf(kw[k]) >= 0) { score++; break; }
        }
      }
      if (score > bestScore) { bestScore = score; bestRow = r; }
    }
    var hdr = (grid[bestRow] || []).map(function (h, i) { return String(h == null ? '' : h).trim() || ('COL_' + i); });
    var objs = [];
    for (var i = bestRow + 1; i < grid.length; i++) {
      var rr = grid[i] || [];
      if (!rr.some(function (x) { return String(x == null ? '' : x).trim() !== ''; })) continue;
      var o = {};
      hdr.forEach(function (h, idx) { o[h] = rr[idx] == null ? '' : rr[idx]; });
      objs.push(o);
    }
    return { headers: hdr, objs: objs };
  }
  window.openAcImportModal = function () {
    window._acImportItems = [];
    var h = '<h2 style="color:var(--em9);margin-bottom:8px">📤 Import ข้อมูลทะเบียนเครื่องปรับอากาศจาก Excel</h2>' +
      '<div class="muted" style="font-size:13px;margin-bottom:10px">รองรับไฟล์ <b>.xlsx, .xls, .csv</b> (ตรวจสอบรหัสประจำเครื่องซ้ำอัตโนมัติ) <button type="button" class="btn sm light" onclick="downloadAcTemplateCsv()">📥 โหลดไฟล์ต้นแบบ Import</button></div>' +
      '<div class="grid2" style="gap:10px;margin-bottom:10px">' +
        '<label class="field" style="margin:0"><span>1. เลือกไฟล์ Excel / CSV</span><input type="file" class="input" accept=".xlsx,.xls,.csv" onchange="acParseImportFile(this)" style="padding:9px"></label>' +
        '<label class="field" style="margin:0"><span>2. กรณีพบรหัสเครื่องซ้ำในระบบ</span><select id="aciMode" class="input"><option value="SKIP_DUP">ข้ามรหัสที่ซ้ำ (เพิ่มเฉพาะเครื่องใหม่)</option><option value="UPSERT">อัปเดตข้อมูลทับรหัสเดิม (พร้อมบันทึก Audit Log)</option></select></label>' +
      '</div>' +
      '<div id="aciPreview" style="background:#f8fafc;border:1px dashed #cbd5e1;border-radius:14px;padding:14px;margin-bottom:12px" class="muted center">กรุณาเลือกไฟล์ Excel เพื่อดูตัวอย่างและตรวจสอบรหัสซ้ำ</div>' +
      '<div class="row wrap" style="justify-content:flex-end"><button class="btn light" onclick="closeM()">ยกเลิก</button><button type="button" id="aciSubmitBtn" class="btn" disabled onclick="submitAcImport()">📤 ยืนยัน Import ข้อมูล</button></div>';
    acModal(h);
  };
  window.acParseImportFile = function (input) {
    var f = input.files && input.files[0]; if (!f) return;
    var isCsv = /\.csv$/i.test(f.name);
    var handleGrid = function (objs, detectedHeaders) {
      var seqMap = {};
      var mapped = objs.map(function (o, idx) { return mapExcelObjToAc(o, idx, seqMap); }).filter(function (x) { return x.acCode; });
      var seenInFile = {}, dupInFile = 0, dupInDb = 0;
      var existMap = {};
      ((AC_STATE.data && AC_STATE.data.assets) || []).forEach(function (a) { existMap[a.acCode] = 1; });
      var clean = [];
      mapped.forEach(function (it) {
        if (seenInFile[it.acCode]) { dupInFile++; return; }
        seenInFile[it.acCode] = 1;
        if (existMap[it.acCode]) dupInDb++;
        clean.push(it);
      });
      window._acImportItems = clean;
      var btn = document.getElementById('aciSubmitBtn');
      if (btn) btn.disabled = !clean.length;
      var box = document.getElementById('aciPreview');
      if (box) {
        box.className = '';
        if (!clean.length) {
          box.innerHTML = '<div style="color:#b91c1c;font-weight:700;margin-bottom:6px">⚠️ ไม่พบแถวข้อมูลแอร์ที่นำเข้าได้ (0 เครื่อง)</div>' +
            '<div class="muted" style="font-size:12px">หัวคอลัมน์ที่ตรวจพบในไฟล์: <code>' + esc((detectedHeaders || []).filter(function (h) { return h.indexOf('COL_') !== 0; }).join(', ') || '(ไม่พบหัวตาราง)') + '</code></div>';
          return;
        }
        box.innerHTML = '<div style="margin-bottom:8px;font-weight:700;color:#065f46">พบข้อมูลพร้อมนำเข้า <b>' + clean.length + '</b> เครื่อง' +
          (dupInDb ? ' • พบซ้ำในฐานข้อมูล <b>' + dupInDb + '</b> เครื่อง' : '') +
          (dupInFile ? ' • ตัดซ้ำในไฟล์ <b>' + dupInFile + '</b> แถว' : '') + '</div>' +
          '<div class="scroll" style="max-height:220px"><table class="tb" style="font-size:12px"><thead><tr><th>รหัส</th><th>เลขครุภัณฑ์</th><th>อาคาร/ห้อง</th><th>ยี่ห้อ/รุ่น</th><th>BTU</th><th>ติดตั้ง</th></tr></thead><tbody>' +
          clean.slice(0, 30).map(function (it) {
            return '<tr><td><b>' + esc(it.acCode) + '</b>' + (existMap[it.acCode] ? ' <span class="badge b-unlocked">ซ้ำ</span>' : '') + '</td><td>' + esc(it.assetNo || '-') + '</td><td>' + esc(acBName(it.buildingId) + ' ' + it.room) + '</td><td>' + esc(it.brand + ' ' + it.model) + '</td><td>' + esc(it.btu || '-') + '</td><td>' + esc(it.installYear || '-') + '</td></tr>';
          }).join('') + '</tbody></table></div>';
      }
    };
    if (isCsv) {
      var r = new FileReader();
      r.onload = function (ev) {
        var grid = parseCsvGrid(ev.target.result);
        if (grid.length < 2) return toast('ไม่พบแถวข้อมูลในไฟล์ CSV');
        var det = detectHeaderAndBuildObjs(grid);
        handleGrid(det.objs, det.headers);
      };
      r.readAsText(f, 'UTF-8');
    } else {
      ensureXlsxLib(function () {
        var r = new FileReader();
        r.onload = function (ev) {
          var wb = window.XLSX.read(ev.target.result, { type: 'array' });
          var allObjs = [], lastHeaders = [];
          wb.SheetNames.forEach(function (sn) {
            var ws = wb.Sheets[sn];
            var grid = window.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
            if (grid.length < 2) return;
            var det = detectHeaderAndBuildObjs(grid);
            if (det.objs.length) {
              lastHeaders = det.headers;
              det.objs.forEach(function (o) {
                if (!o['อาคาร'] && !o['ตึก'] && !o['Building'] && /อาคาร|อก\.?\s*\d|ตึก/i.test(sn)) o['อาคาร'] = sn;
                allObjs.push(o);
              });
            }
          });
          handleGrid(allObjs, lastHeaders);
        };
        r.readAsArrayBuffer(f);
      });
    }
  };
  window.submitAcImport = function () {
    var items = window._acImportItems || [];
    if (!items.length) return;
    var mode = (document.getElementById('aciMode') && document.getElementById('aciMode').value) || 'SKIP_DUP';
    loading(true, 'กำลังนำเข้า ' + items.length + ' รายการ...');
    callApi('importAcAssets', { pin: PIN, mode: mode, items: items }).then(function (r) {
      loading(false); closeM(); window._acImportItems = [];
      toast('✅ นำเข้าสำเร็จ: เพิ่มใหม่ ' + r.added + ' • อัปเดต ' + r.updated + ' • ข้าม ' + r.skipped, 6000);
      loadAcData(true);
    }).catch(fail);
  };

  /* ---------- 7. AI AC Nameplate Scanner & AC NFC/QR ---------- */
  window.openAcAiScannerModal = function () {
    window._acFormScanPhoto = null;
    var h = '<div style="padding-right:26px">' +
        '<h2 style="margin:0 0 6px;color:#0369a1;font-size:20px">🤖 AI สแกนป้ายสเปกเครื่องปรับอากาศ</h2>' +
        '<div class="muted" style="font-size:13.5px;margin-bottom:12px">ถ่ายรูปหรือเลือกรูปป้าย Nameplate / ฉลากประหยัดไฟเบอร์ 5 เพื่ออ่านค่าและเพิ่มเข้าทะเบียนแอร์อัตโนมัติ</div>' +
      '</div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px">' +
        '<label class="btn big" style="background:linear-gradient(135deg,#0284c7,#0369a1);padding:14px 10px;font-size:15px;cursor:pointer;margin:0">📷 ถ่ายรูปป้ายสเปกแอร์<input type="file" accept="image/*" capture="environment" class="hidden" onchange="runAcStandaloneScan(this)"></label>' +
        '<label class="btn big light" style="padding:14px 10px;font-size:15px;cursor:pointer;margin:0">🖼️ เลือกรูปจากเครื่อง<input type="file" accept="image/*" class="hidden" onchange="runAcStandaloneScan(this)"></label>' +
      '</div>' +
      '<div id="acStandScanOut" style="background:#f8fafc;border:1.5px dashed #cbd5e1;border-radius:14px;padding:18px;text-align:center" class="muted">รอภาพถ่ายป้ายสเปก... (ถ่ายให้เห็นตัวอักษรชัดเจน แสงพอเหมาะ)</div>';
    acModal(h);
  };

  window.runAcStandaloneScan = function (input) {
    var f = input.files && input.files[0]; if (!f) return;
    acReadFilePayload(f, function (res) {
      if (!res) return;
      window._acFormScanPhoto = res;
      var out = document.getElementById('acStandScanOut');
      if (out) out.innerHTML = '⏳ กำลังส่งภาพให้ Gemini AI อ่านข้อมูลป้ายสเปก...';
      callApi('analyzeAcPhoto', { pin: PIN, payload: { mode: 'NAMEPLATE', photoData: res.fileData } }).then(function (ai) {
        if (!ai.hasAi) {
          if (out) out.innerHTML = '<div style="color:#92400e;font-weight:700">' + esc(ai.message) + '</div>' +
            '<div style="margin-top:10px"><button type="button" class="btn sm" onclick="openAcFormWithAi(null)">กรอกข้อมูลต่อ &amp; แนบภาพนี้</button></div>';
          return;
        }
        window._acLastAiScan = ai;
        var rows = [
          ['ยี่ห้อ / รุ่น', (ai.brand || '-') + ' ' + (ai.model || '')],
          ['Serial Number', ai.serialNo || '-'],
          ['ขนาด BTU', ai.btu ? fmtN(ai.btu) + ' BTU' : '-'],
          ['ระบบ / ชนิด', (ai.inverterType || '-') + ' • ' + (ai.acType || '-')],
          ['ไฟฟ้า / SEER', [ai.voltageV ? ai.voltageV + 'V' : '', ai.ratedCurrentA ? ai.ratedCurrentA + 'A' : '', ai.powerW ? ai.powerW + 'W' : '', ai.seerEer ? (ai.efficiencyType + ' ' + ai.seerEer) : ''].filter(Boolean).join(' • ') || '-'],
          ['สารทำความเย็น', (ai.refrigerant || '-') + (ai.refChargeKg ? ' (' + ai.refChargeKg + ' kg)' : '') + (ai.gwpValue ? ' • GWP ' + ai.gwpValue : '')]
        ];
        if (out) {
          out.className = '';
          out.style.textAlign = 'left';
          out.innerHTML = '<div style="display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap;margin-bottom:10px">' +
            '<img src="' + res.fileData + '" style="width:110px;height:110px;object-fit:cover;border-radius:12px;border:1.5px solid #bae6fd">' +
            '<div style="flex:1;min-width:210px">' +
              '<div style="font-weight:800;color:#065f46;margin-bottom:4px">✨ AI อ่านข้อมูลจากป้ายสเปกแล้ว:</div>' +
              '<div style="font-size:12.5px;color:#334155;margin-bottom:6px">' + esc(ai.summary || '') + '</div>' +
              (ai.warnings ? '<div style="font-size:12px;color:#b91c1c;font-weight:700">⚠️ ' + esc(ai.warnings) + '</div>' : '') +
            '</div></div>' +
            '<table class="tb" style="background:#fff;font-size:12.5px;margin-bottom:12px"><tbody>' +
            rows.map(function (r) { return '<tr><th style="width:130px">' + esc(r[0]) + '</th><td><b>' + esc(r[1]) + '</b></td></tr>'; }).join('') +
            '</tbody></table>' +
            '<div class="row wrap" style="justify-content:flex-end;gap:8px">' +
              '<button type="button" class="btn light" onclick="openAcAiScannerModal()">ถ่ายใหม่</button>' +
              '<button type="button" class="btn" onclick="openAcFormWithAi(window._acLastAiScan)">✅ นำเข้าฟอร์มเพิ่มทะเบียนแอร์ ➜</button>' +
            '</div>';
        }
      }).catch(function (e) {
        if (out) out.innerHTML = '<div style="color:#b91c1c;font-weight:700">วิเคราะห์ไม่สำเร็จ: ' + esc(e) + '</div>';
      });
    });
    input.value = '';
  };

  window.openAcFormWithAi = function (ai) {
    var savedPhoto = window._acFormScanPhoto;
    openAcFormModal();
    window._acFormScanPhoto = savedPhoto;
    if (ai) applyAiToAcForm(ai);
    var st = document.getElementById('acfAiStatus');
    if (st && savedPhoto) {
      st.classList.remove('hidden');
      st.innerHTML = '<label style="display:flex;align-items:center;gap:6px;font-weight:700;color:#065f46;cursor:pointer"><input type="checkbox" id="acfSaveNameplateChk" checked> ✅ เติมค่าจาก AI แล้ว • บันทึกภาพที่ถ่ายเป็น "ภาพป้ายสเปก (Nameplate)" อัตโนมัติเมื่อกดบันทึก</label>';
    }
  };

  function applyAiToAcForm(ai) {
    var setVal = function (id, val) {
      var el = document.getElementById(id);
      if (!el || !val) return;
      el.value = val;
      el.style.borderColor = '#10b981';
      el.style.background = '#f0fdf4';
    };
    setVal('acfBrand', ai.brand);
    setVal('acfModel', ai.model);
    setVal('acfSerial', ai.serialNo);
    setVal('acfBtu', ai.btu);
    if (ai.acType) setVal('acfType', ai.acType);
    if (ai.inverterType) setVal('acfInv', ai.inverterType);
    setVal('acfVolt', ai.voltageV);
    setVal('acfAmp', ai.ratedCurrentA);
    setVal('acfWatt', ai.powerW);
    if (ai.efficiencyType) setVal('acfEffType', ai.efficiencyType);
    setVal('acfSeer', ai.seerEer);
    if (ai.refrigerant) {
      setVal('acfRef', ai.refrigerant);
      acOnRefChange(ai.refrigerant);
    }
    setVal('acfRefKg', ai.refChargeKg);
    if (ai.gwpValue) setVal('acfGwp', ai.gwpValue);
    setVal('acfYear', ai.installYear);
    var nmEl = document.getElementById('acfName');
    if (nmEl && !nmEl.value && ai.brand) nmEl.value = (ai.acType || 'แอร์') + ' ' + ai.brand + (ai.btu ? (' ' + ai.btu + ' BTU') : '');
  }

  window.aiScanNameplateInForm = function (input) {
    var f = input.files && input.files[0]; if (!f) return;
    acReadFilePayload(f, function (res) {
      if (!res) return;
      window._acFormScanPhoto = res;
      var st = document.getElementById('acfAiStatus');
      if (st) {
        st.classList.remove('hidden');
        st.innerHTML = '⏳ กำลังให้ Gemini AI อ่านข้อมูลจากป้ายสเปก...';
      }
      callApi('analyzeAcPhoto', { pin: PIN, payload: { mode: 'NAMEPLATE', photoData: res.fileData } }).then(function (ai) {
        if (!ai.hasAi) {
          if (st) st.innerHTML = '<div style="color:#92400e">' + esc(ai.message) + '</div>' +
            '<label style="display:flex;align-items:center;gap:6px;margin-top:4px;font-weight:700"><input type="checkbox" id="acfSaveNameplateChk" checked> บันทึกภาพนี้เป็นภาพป้ายสเปก</label>';
          return;
        }
        applyAiToAcForm(ai);
        if (st) {
          st.innerHTML = '<div style="display:flex;gap:10px;align-items:center">' +
            '<img src="' + res.fileData + '" style="width:46px;height:46px;object-fit:cover;border-radius:8px;border:1px solid #cbd5e1">' +
            '<div><b style="color:#065f46">🤖 เติมข้อมูลจาก AI แล้ว:</b> ' + esc(ai.summary) + (ai.warnings ? ' <span style="color:#dc2626">(' + esc(ai.warnings) + ')</span>' : '') +
            '<label style="display:flex;align-items:center;gap:6px;margin-top:3px;font-weight:700;color:#0369a1;cursor:pointer"><input type="checkbox" id="acfSaveNameplateChk" checked> บันทึกภาพนี้เป็น "ภาพป้ายสเปก (Nameplate)" ในทะเบียน</label></div></div>';
        }
        toast('🤖 อ่านป้ายสเปกและเติมค่าลงฟอร์มให้แล้ว! โปรดตรวจทานก่อนบันทึก', 4500);
      }).catch(function (e) {
        if (st) st.innerHTML = '<span style="color:#b91c1c">AI อ่านภาพไม่สำเร็จ: ' + esc(e) + '</span>';
      });
    });
    input.value = '';
  };

  window.aiAnalyzeAcCondInModal = function (input) {
    var f = input.files && input.files[0]; if (!f) return;
    acReadFilePayload(f, function (res) {
      if (!res) return;
      window._acActDoc = res;
      var msg = document.getElementById('acaAiMsg');
      if (msg) msg.innerHTML = '⏳ กำลังเตรียมภาพและวิเคราะห์สภาพแอร์...';
      var code = (document.getElementById('acaCode') && document.getElementById('acaCode').value) || '';
      callApi('analyzeAcPhoto', { pin: PIN, payload: { mode: 'CONDITION', acCode: code, photoData: res.fileData } }).then(function (ai) {
        if (!ai.hasAi) {
          if (msg) msg.innerHTML = '📎 แนบไฟล์ภาพแล้ว (' + esc(res.fileName) + ') — ' + esc(ai.message);
          return;
        }
        var det = document.getElementById('acaDetail');
        if (det) {
          var line = '[AI วิเคราะห์สภาพ: ' + ai.status + '] ' + ai.summary + (ai.issueNote ? (' (' + ai.issueNote + ')') : '');
          det.value = det.value ? (det.value + '\n' + line) : line;
        }
        if (msg) {
          var isBad = ai.status === 'พบปัญหา';
          msg.innerHTML = '<span class="badge ' + (isBad ? 'b-unlocked' : 'b-verified') + '">🤖 ' + esc(ai.status) + '</span> <b>' + esc(ai.summary) + '</b> • แนบภาพ ' + esc(res.fileName) + ' แล้ว';
        }
      }).catch(function () {
        if (msg) msg.innerHTML = '📎 แนบภาพ ' + esc(res.fileName) + ' แล้ว (ใช้แนบเป็นหลักฐานได้ปกติ)';
      });
    });
    input.value = '';
  };

  window.openAcNfcQrModal = function (acCode) {
    var a = acByCode(acCode);
    if (!a) return toast('ไม่พบข้อมูลเครื่อง ' + acCode);
    var base = (typeof inspectorBaseUrl === 'function') ? inspectorBaseUrl() : '';
    var url = base + '?form=AC&ac=' + encodeURIComponent(a.acCode);
    var qrUrl = 'https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=6&data=' + encodeURIComponent(url);
    var h = '<div class="row wrap" style="gap:16px;align-items:center">' +
      '<div style="flex:1;min-width:220px">' +
        '<h2 style="margin:0 0 6px;color:#0369a1">❄️ ' + esc(a.acCode) + ' • ป้าย QR &amp; NFC</h2>' +
        '<div class="muted" style="font-size:13.5px;margin-bottom:10px">' + esc(a.name || a.acType) + ' • ' + esc(acBName(a.buildingId) + ' ' + a.floor + ' ' + a.room) + '</div>' +
        '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:10px;font-size:12.5px;margin-bottom:10px">' +
          '<b>ลิงก์สำหรับเขียนสติกเกอร์ NFC / สแกน QR:</b><br><code style="word-break:break-all;color:#0f766e">' + esc(url) + '</code>' +
          (typeof window.nfcByteHintHtml === 'function' ? window.nfcByteHintHtml(url) : '') +
        '</div>' +
        '<div class="row wrap" style="gap:8px">' +
          '<button type="button" class="btn sm" style="background:#0f766e" onclick="openNfcTagModal({title:\'เขียน NFC เครื่องปรับอากาศ ' + esc(a.acCode) + '\',subtitle:\'' + esc(acBName(a.buildingId) + ' ' + a.room) + '\',url:\'' + esc(url) + '\',itemId:\'' + esc(a.acCode) + '\'})">📶 เขียนสติกเกอร์ NFC จุดนี้</button>' +
          '<a class="btn sm blue" target="_blank" href="' + esc(url) + '">📱 ทดสอบเปิดหน้ามือถือ</a>' +
        '</div>' +
      '</div>' +
      '<div style="text-align:center;background:#f0f9ff;border:1.5px solid #bae6fd;border-radius:16px;padding:14px">' +
        '<div style="font-weight:800;color:#0369a1;font-size:13px;margin-bottom:6px">สแกนดูสเปก / แจ้งซ่อมแอร์</div>' +
        '<img src="' + qrUrl + '" style="width:170px;height:170px;border-radius:10px;background:#fff">' +
      '</div>' +
    '</div>';
    acModal(h);
  };

  /* ---------- Faculty Maintenance Email Sync & 3-Level Smart AC Matching ---------- */
  function acRepairCountByCode() {
    var map = {};
    ((AC_STATE.data && AC_STATE.data.activities) || []).forEach(function (act) {
      if (act.actType === 'REPAIR') {
        map[act.acCode] = (map[act.acCode] || 0) + 1;
      }
    });
    return map;
  }

  function renderAcTicketsHub() {
    var d = AC_STATE.data || {};
    var tickets = d.facultyTickets || [];
    var assets = d.assets || [];
    var botOn = !!d.acGmailBotEnabled;
    var fSt = AC_STATE.filters.ticketStatus || 'รอตรวจสอบ';
    var fQ = String(AC_STATE.filters.ticketQ || '').trim().toLowerCase();
    var repairCount = acRepairCountByCode();

    var cntPending = tickets.filter(function (t) { return t.syncStatus === 'รอตรวจสอบ'; }).length;
    var cntDone = tickets.filter(function (t) { return t.syncStatus === 'บันทึกประวัติซ่อมแล้ว'; }).length;
    var cntIgnored = tickets.filter(function (t) { return t.syncStatus === 'ปิด/ไม่เกี่ยวข้อง'; }).length;

    var shown = tickets.filter(function (t) {
      if (fSt !== 'ALL' && t.syncStatus !== fSt) return false;
      if (fQ) {
        var hay = [t.reqNo, t.location, t.issueType, t.detail, (t.extractedCodes || []).join(' '), (t.matchedCodes || []).join(' ')].join(' ').toLowerCase();
        if (hay.indexOf(fQ) < 0) return false;
      }
      return true;
    });

    var headerCard = '<div class="card" style="background:linear-gradient(135deg,#f0f9ff 0%,#ecfeff 100%);border:1.5px solid #bae6fd">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px">' +
        '<div>' +
          '<h3 style="margin:0 0 4px;color:#0369a1">📩 ซิงค์ใบแจ้งซ่อมแอร์จากระบบแจ้งซ่อมคณะ (Gmail อัตโนมัติ)</h3>' +
          '<div class="muted" style="font-size:12.5px">ดึงอีเมลแจ้งซ่อม <code>[REQ-2026-xxxx]</code> เฉพาะงานแอร์ • เทียบกับทะเบียนแอร์อัจฉริยะ 3 ระดับ • กันซ้ำ 3 ชั้น (ReqNo + Gmail Label + สถานะบันทึก)</div>' +
        '</div>' +
        '<div class="row wrap" style="gap:8px">' +
          '<button type="button" class="btn sm blue" onclick="syncAcFacultyTicketsNow()">🔄 ดึงเมลแจ้งซ่อมจาก Gmail ทันที</button>' +
          '<button type="button" class="btn sm ' + (botOn ? '' : 'light') + '" style="' + (botOn ? 'background:#059669' : '') + '" onclick="toggleAcGmailBotNow(' + (!botOn) + ')">' +
            (botOn ? '🤖 บอทอัตโนมัติ (15 นาที): เปิดอยู่' : '🤖 เปิดบอทดึงอัตโนมัติ (ทุก 15 นาที)') +
          '</button>' +
        '</div>' +
      '</div>' +
      '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-top:12px;padding-top:10px;border-top:1px solid #bae6fd">' +
        '<div class="row wrap" style="gap:6px">' +
          '<button type="button" class="btn sm ' + (fSt === 'รอตรวจสอบ' ? 'blue' : 'light') + '" onclick="setAcTicketFilter(\'รอตรวจสอบ\')">🟡 รอตรวจสอบ (' + cntPending + ')</button>' +
          '<button type="button" class="btn sm ' + (fSt === 'บันทึกประวัติซ่อมแล้ว' ? 'blue' : 'light') + '" onclick="setAcTicketFilter(\'บันทึกประวัติซ่อมแล้ว\')">✅ บันทึกแล้ว (' + cntDone + ')</button>' +
          '<button type="button" class="btn sm ' + (fSt === 'ปิด/ไม่เกี่ยวข้อง' ? 'blue' : 'light') + '" onclick="setAcTicketFilter(\'ปิด/ไม่เกี่ยวข้อง\')">⚪ ปิด/ข้าม (' + cntIgnored + ')</button>' +
          '<button type="button" class="btn sm ' + (fSt === 'ALL' ? 'blue' : 'light') + '" onclick="setAcTicketFilter(\'ALL\')">📋 ทั้งหมด (' + tickets.length + ')</button>' +
        '</div>' +
        '<input type="search" value="' + esc(AC_STATE.filters.ticketQ || '') + '" oninput="setAcTicketSearch(this.value)" placeholder="ค้นหาเลขที่ REQ / ห้อง / อาการ..." style="max-width:260px;padding:7px 11px;border-radius:10px;border:1.5px solid #cbd5e1;font-size:13px">' +
      '</div>' +
    '</div>';

    if (!shown.length) {
      return headerCard + '<div class="card center muted" style="padding:44px 18px">' +
        '<div style="font-size:36px;margin-bottom:8px">📭</div>' +
        '<b>' + (tickets.length ? 'ไม่พบใบแจ้งซ่อมตามตัวกรองที่เลือก' : 'ยังไม่มีใบแจ้งซ่อมแอร์ที่ดึงจาก Gmail') + '</b><br>' +
        '<span style="font-size:13px">กดปุ่ม <b>“🔄 ดึงเมลแจ้งซ่อมจาก Gmail ทันที”</b> เพื่อดึงอีเมลแจ้งซ่อมแอร์จากคณะเข้ามาเทียบกับทะเบียนกลาง</span>' +
      '</div>';
    }

    var allAssetOpts = '<option value="">— + เพิ่ม/เลือกเครื่องแอร์อื่นจากทะเบียนกลาง —</option>' + assets.map(function (a) {
      return '<option value="' + esc(a.acCode) + '">' + esc(a.acCode + ' • ' + acBName(a.buildingId) + ' ' + (a.room || '') + ' (' + (a.brand || '') + ' ' + (a.btu || '') + ' BTU)') + '</option>';
    }).join('');

    var cards = shown.map(function (tk) {
      var isPending = tk.syncStatus === 'รอตรวจสอบ';
      var isDone = tk.syncStatus === 'บันทึกประวัติซ่อมแล้ว';
      var lvlBadge = tk.matchLevel === 'EXACT_CODE'
        ? '<span class="badge" style="background:#dcfce7;color:#15803d">🟢 จับคู่ระดับ 1: ตรงรหัสเครื่อง/ครุภัณฑ์</span>'
        : (tk.matchLevel === 'ROOM_MATCH'
          ? '<span class="badge" style="background:#fef3c7;color:#b45309">🟡 จับคู่ระดับ 2: ตรงอาคาร+ห้อง (ผู้แจ้งไม่ได้ระบุเลขเครื่อง)</span>'
          : '<span class="badge" style="background:#f1f5f9;color:#475569">⚪ จับคู่ระดับ 3: ยังไม่ตรงทะเบียน (เลือกเครื่องเอง)</span>');
      var stBadge = isDone
        ? '<span class="badge b-verified">✅ บันทึกประวัติซ่อมแล้ว</span>'
        : (isPending
          ? '<span class="badge" style="background:#ffedd5;color:#c2410c">⏳ รอตรวจสอบ</span>'
          : '<span class="badge b-pending">ปิด/ไม่เกี่ยวข้อง</span>');

      var extraCodes = (AC_STATE.ticketExtraCodes && AC_STATE.ticketExtraCodes[tk.reqNo]) || [];
      var candidateCodes = [];
      (tk.matchedCodes || []).concat(extraCodes).forEach(function (c) {
        if (c && candidateCodes.indexOf(c) < 0) candidateCodes.push(c);
      });
      // จับคู่สดเพิ่มเติมด้วยเลขแกนกลางครุภัณฑ์ (เช่น B1000-41200010003/ร.53-5 ↔ 2-B1001-FA05-41200010003/ร.53-5)
      if (isPending) {
        var coreSet = {};
        var rawParts = (tk.extractedCodes || []).slice();
        var rxDet = /(\d{7,}\/[^\s(),;]+)/gi, dm;
        while ((dm = rxDet.exec(String(tk.detail || ''))) !== null) rawParts.push(dm[1]);
        rawParts.forEach(function (p) { var ck = acAssetCoreKey(p); if (ck) coreSet[ck] = 1; });
        if (Object.keys(coreSet).length) {
          assets.forEach(function (a) {
            var acCore = acAssetCoreKey(a.assetNo);
            if (acCore && coreSet[acCore] && candidateCodes.indexOf(a.acCode) < 0) {
              candidateCodes.push(a.acCode);
            }
          });
        }
      }

      var safeId = tk.reqNo.replace(/[^A-Z0-9]/gi, '_');
      var compareHtml = '';
      if (isPending) {
        var autoCheck = (tk.matchLevel === 'EXACT_CODE') || (candidateCodes.length === 1);
        var unitCards = candidateCodes.map(function (code) {
          var a = acByCode(code);
          if (!a) return '';
          var age = acAgeYears(a.installYear);
          var rCnt = repairCount[a.acCode] || 0;
          var checkedAttr = (autoCheck || extraCodes.indexOf(code) >= 0) ? ' checked' : '';
          return '<label style="display:flex;align-items:flex-start;gap:10px;padding:10px 12px;border:1.5px solid #cbd5e1;border-radius:12px;background:#fff;cursor:pointer">' +
            '<input type="checkbox" class="ac-tk-chk-' + safeId + '" value="' + esc(a.acCode) + '"' + checkedAttr + ' style="margin-top:3px;width:17px;height:17px;accent-color:#0284c7">' +
            '<div style="flex:1;min-width:0">' +
              '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">' +
                '<b style="color:#0369a1">' + esc(a.acCode) + '</b>' +
                acStatusBadge(a.status) + acInvBadge(a.inverterType) + acRefBadge(a.refrigerant) +
                '<span class="badge" style="background:' + (rCnt >= 3 ? '#fee2e2;color:#b91c1c' : '#f1f5f9;color:#334155') + '">🔧 เคยซ่อม ' + rCnt + ' ครั้ง</span>' +
              '</div>' +
              '<div style="font-size:12.5px;color:#334155;margin-top:3px">' +
                esc((a.brand || '-') + ' ' + (a.model || '') + (a.btu ? (' • ' + fmtN(a.btu) + ' BTU') : '')) +
                ' • ' + esc(acBName(a.buildingId) + ' ' + (a.floor || '') + ' ' + (a.room || '')) +
                (age !== null ? (' • อายุ ~' + age + ' ปี') : '') +
              '</div>' +
              ((a.assetNo || a.serialNo) ? '<div class="muted" style="font-size:11.5px">' + (a.assetNo ? '🏷️ ครุภัณฑ์: <b>' + esc(a.assetNo) + '</b>' : '') + (a.assetNo && a.serialNo ? ' • ' : '') + (a.serialNo ? 'S/N: ' + esc(a.serialNo) : '') + '</div>' : '') +
            '</div>' +
            '<button type="button" class="btn sm light" onclick="event.preventDefault();openAcDetail(\'' + esc(a.acCode) + '\',\'repair\')">ดูประวัติ</button>' +
          '</label>';
        }).filter(Boolean).join('');

        compareHtml = '<div style="margin-top:10px;padding:12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px">' +
          '<div style="font-weight:800;font-size:13px;color:#0f172a;margin-bottom:8px">🔍 ข้อมูลแอร์ในทะเบียนกลางที่เทียบได้ (' + candidateCodes.length + ' เครื่อง):</div>' +
          (tk.matchLevel === 'ROOM_MATCH' && candidateCodes.length > 1
            ? '<div style="font-size:12px;color:#b45309;background:#fffbeb;border:1px solid #fde68a;padding:7px 10px;border-radius:8px;margin-bottom:8px">💡 ผู้แจ้งไม่ได้ระบุเลขเครื่อง ระบบดึงแอร์ทั้งหมดในห้องนี้มาเทียบให้ — กรุณาติ๊กเลือกเฉพาะเครื่องที่เสียก่อนกดบันทึกครับ</div>'
            : '') +
          (unitCards
            ? '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:8px">' + unitCards + '</div>'
            : '<div class="muted" style="font-size:12.5px;margin-bottom:6px">ยังไม่พบเครื่องแอร์ที่ตรงอัตโนมัติ กรุณาเลือกเครื่องจากรายการด้านล่างครับ</div>') +
          '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:10px">' +
            '<select id="acTkAddSel_' + safeId + '" style="flex:1;min-width:220px;padding:7px 10px;border-radius:10px;border:1.5px solid #cbd5e1;font-size:12.5px" onchange="addAcTicketCandidate(\'' + esc(tk.reqNo) + '\', this.value); this.value=\'\';">' +
              allAssetOpts +
            '</select>' +
            '<button type="button" class="btn sm" style="background:#059669" onclick="linkAcTicketNow(\'' + esc(tk.reqNo) + '\')">✅ บันทึกเข้าประวัติซ่อม</button>' +
            '<button type="button" class="btn sm orange" onclick="openAcRepairSlip({reqNo:\'' + esc(tk.reqNo) + '\'})">📄 ใบแจ้งซ่อม</button>' +
            '<button type="button" class="btn sm light" onclick="ignoreAcTicketNow(\'' + esc(tk.reqNo) + '\')">✕ ปิด/ไม่เกี่ยวข้อง</button>' +
          '</div>' +
        '</div>';
      } else if (isDone) {
        compareHtml = '<div style="margin-top:10px;padding:10px 12px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
          '<b style="color:#15803d;font-size:12.5px">🔗 เชื่อมบันทึกประวัติซ่อมแล้วกับเครื่อง:</b>' +
          (tk.matchedCodes || []).map(function (c) {
            return '<button type="button" class="btn sm light" style="border-color:#86efac;color:#15803d" onclick="openAcDetail(\'' + esc(c) + '\',\'repair\')">❄️ ' + esc(c) + '</button>';
          }).join('') +
          '<button type="button" class="btn sm orange" style="margin-left:auto" onclick="openAcRepairSlip({reqNo:\'' + esc(tk.reqNo) + '\'})">📄 พิมพ์ใบแจ้งซ่อม</button>' +
        '</div>';
      }

      return '<div class="card" style="border-left:4px solid ' + (isDone ? '#10b981' : (isPending ? '#0284c7' : '#94a3b8')) + '">' +
        '<div style="display:flex;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;gap:8px">' +
          '<div>' +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
              '<span style="font-weight:900;font-size:15.5px;color:#0f172a">' + esc(tk.reqNo) + '</span>' +
              stBadge + lvlBadge +
            '</div>' +
            '<div class="muted" style="font-size:12.5px;margin-top:4px">📅 ' + esc(tk.reportedAt || tk.reportedYmd || '-') + ' • 📍 <b>' + esc(tk.location || '-') + '</b> • ⚠️ ' + esc(tk.issueType || 'แอร์มีปัญหา') + '</div>' +
          '</div>' +
          '<div class="muted" style="font-size:11.5px">ซิงค์เมื่อ: ' + esc(tk.syncedAt || '-') + '</div>' +
        '</div>' +
        '<div style="margin-top:8px;padding:9px 12px;background:#fffbeb;border:1px solid #fde68a;border-radius:10px;font-size:13px;white-space:pre-line;color:#1e293b">' +
          esc(tk.detail || '(ไม่มีรายละเอียดเพิ่มเติม)') +
        '</div>' +
        ((tk.extractedCodes && tk.extractedCodes.length)
          ? '<div style="margin-top:6px;font-size:12px;color:#0369a1">🏷️ รหัสที่แกะได้จากเมล: ' + tk.extractedCodes.map(function (x) { return '<code style="background:#e0f2fe;padding:1px 6px;border-radius:6px;margin-right:4px">' + esc(x) + '</code>'; }).join('') + '</div>'
          : '') +
        compareHtml +
      '</div>';
    }).join('');

    return headerCard + cards;
  }

  window.setAcTicketFilter = function (st) {
    AC_STATE.filters.ticketStatus = st;
    renderAcShell();
  };
  window.setAcTicketSearch = function (val) {
    AC_STATE.filters.ticketQ = val;
    renderAcShell();
  };
  window.addAcTicketCandidate = function (reqNo, acCode) {
    if (!reqNo || !acCode) return;
    if (!AC_STATE.ticketExtraCodes) AC_STATE.ticketExtraCodes = {};
    var arr = AC_STATE.ticketExtraCodes[reqNo] || [];
    if (arr.indexOf(acCode) < 0) arr.push(acCode);
    AC_STATE.ticketExtraCodes[reqNo] = arr;
    renderAcShell();
  };
  window.syncAcFacultyTicketsNow = function () {
    loading(true, 'กำลังดึงอีเมลแจ้งซ่อมแอร์จาก Gmail และเทียบทะเบียน...');
    callApi('syncAcFacultyTickets', { pin: PIN }).then(function (r) {
      loading(false);
      if (AC_STATE.data && Array.isArray(r.tickets)) AC_STATE.data.facultyTickets = r.tickets;
      toast('📩 ซิงค์เสร็จสิ้น: ดึงใบแจ้งซ่อมใหม่ ' + (r.added || 0) + ' ใบ (ข้ามซ้ำ ' + (r.skipped || 0) + ' ใบ)', 4500);
      loadAcData(true);
    }).catch(fail);
  };
  window.toggleAcGmailBotNow = function (enable) {
    loading(true, enable ? 'กำลังเปิดบอทดึงเมลอัตโนมัติ (ทุก 15 นาที)...' : 'กำลังปิดบอทดึงเมลอัตโนมัติ...');
    callApi('toggleAcGmailBot', { pin: PIN, enable: !!enable }).then(function (r) {
      loading(false);
      if (AC_STATE.data) AC_STATE.data.acGmailBotEnabled = !!r.botEnabled;
      toast(r.botEnabled ? '🤖 เปิดบอทดึงเมลแจ้งซ่อมแอร์อัตโนมัติ (ทุก 15 นาที) แล้ว!' : '⏸️ ปิดบอทดึงเมลอัตโนมัติแล้ว', 4000);
      renderAcShell();
    }).catch(fail);
  };
  window.linkAcTicketNow = function (reqNo) {
    var safeId = reqNo.replace(/[^A-Z0-9]/gi, '_');
    var chks = document.querySelectorAll('.ac-tk-chk-' + safeId + ':checked');
    var codes = [];
    chks.forEach(function (el) { if (el.value) codes.push(el.value); });
    if (!codes.length) return toast('กรุณาติ๊กเลือกเครื่องปรับอากาศอย่างน้อย 1 เครื่องก่อนกดบันทึกครับ', 4000);
    if (!confirm('ยืนยันบันทึกใบแจ้งซ่อม ' + reqNo + ' เข้าประวัติซ่อมของเครื่อง ' + codes.join(', ') + ' และเปลี่ยนสถานะเครื่องเป็น "รอซ่อม/พบปัญหา"?')) return;
    loading(true, 'กำลังบันทึกประวัติซ่อมและเชื่อมโยงทะเบียนแอร์...');
    callApi('linkAcFacultyTicket', { pin: PIN, payload: { reqNo: reqNo, acCodes: codes } }).then(function () {
      loading(false);
      toast('✅ บันทึกใบแจ้งซ่อม ' + reqNo + ' เข้าประวัติแอร์เรียบร้อยแล้ว!', 4000);
      loadAcData(false);
    }).catch(fail);
  };
  window.openAcClearAllModal = function () {
    var cnt = ((AC_STATE.data && AC_STATE.data.assets) || []).length;
    var logCnt = ((AC_STATE.data && AC_STATE.data.changeLogs) || []).length;
    if (!cnt && !logCnt) return toast('ยังไม่มีข้อมูลทะเบียนแอร์หรือประวัติเปลี่ยนแปลงให้ลบครับ');
    var h = '<div style="padding-right:24px">' +
        '<h2 style="margin:0 0 6px;color:#b91c1c;font-size:20px">🗑️ ล้างข้อมูลทะเบียนแอร์ทั้งหมด</h2>' +
        '<div style="background:#fef2f2;border:1.5px solid #fecaca;border-radius:12px;padding:10px 12px;color:#991b1b;font-size:13px;margin-bottom:12px">' +
          '⚠️ การดำเนินการนี้จะลบเครื่องปรับอากาศทั้งหมด <b>' + cnt + ' เครื่อง</b> (<code>AC_Registry</code>) และล้าง <b>ประวัติการเปลี่ยนแปลง ' + logCnt + ' รายการ</b> (<code>AC_ChangeLog</code>) ออกทั้งหมด (ไม่สามารถย้อนกลับได้)' +
        '</div>' +
      '</div>' +
      '<label style="display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:700;color:#334155;margin-bottom:12px;cursor:pointer">' +
        '<input type="checkbox" id="acClrAlsoActs" style="width:17px;height:17px;accent-color:#dc2626">' +
        '<span>ลบประวัติ PM / ซ่อม / เปรียบเทียบก่อน–หลังทั้งหมดด้วย</span>' +
      '</label>' +
      '<label class="field"><span>กรอกรหัส PIN ผู้ดูแลระบบเพื่อยืนยัน *</span>' +
        '<input type="password" inputmode="numeric" id="acClrPin" class="input" placeholder="กรอกรหัส PIN ผู้ดูแล..." autocomplete="off" onkeydown="if(event.key===\'Enter\')submitAcClearAll()">' +
      '</label>' +
      '<div class="row wrap" style="justify-content:flex-end;gap:8px">' +
        '<button type="button" class="btn light" onclick="closeM()">ยกเลิก</button>' +
        '<button type="button" class="btn" style="background:#dc2626" onclick="submitAcClearAll()">🗑️ ยืนยันล้างข้อมูลทั้งหมด</button>' +
      '</div>';
    acModal(h);
    setTimeout(function () { var el = document.getElementById('acClrPin'); if (el) el.focus(); }, 100);
  };
  window.submitAcClearAll = function () {
    var p = (document.getElementById('acClrPin') && document.getElementById('acClrPin').value.trim()) || '';
    if (!p) return toast('กรุณากรอกรหัส PIN ผู้ดูแลก่อนครับ');
    var also = !!(document.getElementById('acClrAlsoActs') && document.getElementById('acClrAlsoActs').checked);
    loading(true, 'กำลังตรวจสอบรหัส PIN และล้างข้อมูลทะเบียนแอร์...');
    callApi('clearAllAcAssets', { pin: PIN, confirmPin: p, alsoActivities: also }).then(function (r) {
      loading(false); closeM();
      toast('🗑️ ล้างทะเบียนแอร์เรียบร้อยแล้ว (' + (r.deletedCount || 0) + ' เครื่อง)', 5000);
      loadAcData(false);
    }).catch(fail);
  };

  window.ignoreAcTicketNow = function (reqNo) {
    if (!confirm('ต้องการปิด/ข้ามใบแจ้งซ่อม ' + reqNo + ' (ไม่บันทึกเข้าประวัติแอร์)?')) return;
    loading(true, 'กำลังอัปเดตสถานะใบแจ้งซ่อม...');
    callApi('ignoreAcFacultyTicket', { pin: PIN, reqNo: reqNo }).then(function () {
      loading(false);
      toast('ปิดใบแจ้งซ่อม ' + reqNo + ' แล้ว');
      loadAcData(true);
    }).catch(fail);
  };

  /* ---------- Yearly AC Analytics, Predictive Risk & AI PM / Replacement Planner ---------- */
  function acExtractYearBe(installYear, assetNo) {
    var y = acParseYearBeNum(installYear, assetNo);
    return y ? String(y) : 'ไม่ระบุปี';
  }

  function acBuildPredictiveDataset(filterBid) {
    var d = AC_STATE.data || {};
    var ec = acEnergyCfg();
    var allAssets = (d.assets || []).filter(function (a) { return !filterBid || a.buildingId === filterBid; });
    var acts = d.activities || [];
    var tickets = d.facultyTickets || [];
    var todayMs = new Date((d.today || new Date().toISOString().slice(0, 10)) + 'T00:00:00').getTime();

    var repairMap = {}, lastPmMap = {}, ticketMap = {};
    acts.forEach(function (x) {
      if (x.actType === 'REPAIR') repairMap[x.acCode] = (repairMap[x.acCode] || 0) + 1;
      if (x.actType === 'PM' || x.actType === 'CLEAN') {
        if (!lastPmMap[x.acCode] || String(x.actDate) > String(lastPmMap[x.acCode])) lastPmMap[x.acCode] = x.actDate;
      }
    });
    tickets.forEach(function (tk) {
      if (tk.syncStatus === 'รอตรวจสอบ') {
        (tk.matchedCodes || []).forEach(function (c) { ticketMap[c] = (ticketMap[c] || 0) + 1; });
      }
    });

    var enriched = allAssets.map(function (a) {
      var yrBe = acExtractYearBe(a.installYear, a.assetNo);
      var age = acAgeYears(a.installYear, a.assetNo);
      var isRetired = a.status === 'ปลดระวาง/เปลี่ยนเครื่องแล้ว' || a.status === 'งดใช้งาน';
      var isNew = !isRetired && ((age !== null && age <= 3) || !!a.replacesCode);
      var isOld = !isRetired && age !== null && age >= 10;
      var ageGroup = isRetired ? 'RETIRED' : (isNew ? 'NEW' : (isOld ? 'OLD' : 'MID'));
      var m = acCalcMetrics(a, ec);
      var rCnt = (repairMap[a.acCode] || 0) + (ticketMap[a.acCode] || 0);
      var lastPm = lastPmMap[a.acCode] || '';
      var daysSincePm = lastPm ? Math.max(0, Math.round((todayMs - new Date(lastPm + 'T00:00:00').getTime()) / 86400000)) : 999;

      // คำนวณคะแนนความเสี่ยง (0-100) จากข้อมูลจริง
      var score = 0, reasons = [];
      if (!isRetired) {
        if (age !== null && age >= 12) { score += 32; reasons.push('อายุมาก ' + age + ' ปี'); }
        else if (age !== null && age >= 8) { score += 18; reasons.push('อายุ ' + age + ' ปี'); }
        if (String(a.refrigerant || '').toUpperCase() === 'R-22') { score += 26; reasons.push('สาร R-22'); }
        if (a.inverterType === 'Non-Inverter') { score += 18; reasons.push('Non-Inverter'); }
        if (rCnt >= 3) { score += 28; reasons.push('ซ่อมซ้ำ ' + rCnt + ' ครั้ง'); }
        else if (rCnt >= 1) { score += 12; reasons.push('เคยซ่อม ' + rCnt + ' ครั้ง'); }
        if (a.status === 'รอซ่อม/พบปัญหา') { score += 15; reasons.push('สถานะรอซ่อม'); }
        if (daysSincePm > 180) { score += 12; reasons.push(lastPm ? ('เกินรอบล้าง ' + daysSincePm + ' วัน') : 'ยังไม่มีประวัติ PM'); }
      }
      score = Math.min(100, score);

      // ประเมินผลประหยัดหากเปลี่ยนเป็น Inverter R-32 เบอร์ 5 (~30% สำหรับ Non-Inv หรือ ~20% สำหรับเครื่องเก่า >=10 ปี)
      var savePct = (a.inverterType === 'Non-Inverter') ? 0.30 : ((age !== null && age >= 10) ? 0.20 : 0.12);
      var estSaveBahtYr = isRetired ? 0 : Math.round(m.costYear * savePct);
      var estSaveCo2KgYr = isRetired ? 0 : Math.round(m.kgCo2Year * savePct);

      return {
        a: a, yrBe: yrBe, age: age, ageGroup: ageGroup, isRetired: isRetired,
        m: m, rCnt: rCnt, lastPm: lastPm, daysSincePm: daysSincePm,
        riskScore: score, reasons: reasons,
        estSaveBahtYr: estSaveBahtYr, estSaveCo2KgYr: estSaveCo2KgYr
      };
    });

    // สรุปรายปี
    var byYearMap = {};
    enriched.forEach(function (x) {
      if (!byYearMap[x.yrBe]) byYearMap[x.yrBe] = { yr: x.yrBe, cnt: 0, active: 0, retired: 0, inv: 0, nonInv: 0, r22: 0, btu: 0, costYr: 0 };
      var b = byYearMap[x.yrBe];
      b.cnt++;
      if (x.isRetired) b.retired++;
      else {
        b.active++;
        if (x.a.inverterType === 'Inverter') b.inv++; else b.nonInv++;
        if (String(x.a.refrigerant || '').toUpperCase() === 'R-22') b.r22++;
        b.btu += parseFloat(x.a.btu) || 0;
        b.costYr += x.m.costYear;
      }
    });
    var yearRows = Object.keys(byYearMap).sort(function (a, b) {
      if (a === 'ไม่ระบุปี') return 1;
      if (b === 'ไม่ระบุปี') return -1;
      return Number(b) - Number(a);
    }).map(function (k) { return byYearMap[k]; });

    var activeList = enriched.filter(function (x) { return !x.isRetired; });
    var replaceCandidates = activeList.filter(function (x) { return x.riskScore >= 30; })
      .sort(function (a, b) { return b.riskScore - a.riskScore || b.estSaveBahtYr - a.estSaveBahtYr; });
    var pmOverdue = activeList.filter(function (x) { return x.daysSincePm > 180; })
      .sort(function (a, b) { return b.riskScore - a.riskScore; });

    // แผน PM รายไตรมาสอัตโนมัติ (Fallback & Base) + รายการงาน PM แยกประเภท (ล้างแอร์ / ตรวจเครื่องเสี่ยง / ตรวจน้ำยา-กระแสไฟ / ล้างฟิลเตอร์)
    var qSize = Math.max(1, Math.ceil(activeList.length / 2));
    var autoPmPlan = [
      { quarter: 'Q1 (ม.ค.–มี.ค.)', taskType: '🧼 ล้างแอร์ + 🔍 ตรวจเครื่องเสี่ยง', focus: 'กลุ่มเสี่ยงสูง / ซ่อมบ่อย / ห้องเรียนหลัก (ก่อนเข้าหน้าร้อน)', targetCount: Math.min(activeList.length, Math.max(pmOverdue.length, Math.ceil(activeList.length * 0.4))) + ' เครื่อง', action: 'ล้างคอยล์เย็น-คอยล์ร้อน ตรวจแรงดันน้ำยา เช็กคาปาซิเตอร์และกระแสไฟก่อนฤดูร้อน' },
      { quarter: 'Q2 (เม.ย.–มิ.ย.)', taskType: '🌬️ ล้างฟิลเตอร์ + 💧 เช็กท่อน้ำทิ้ง', focus: 'เครื่องใช้งานหนักช่วงหน้าร้อน & กลุ่มที่เหลือรอบแรก', targetCount: Math.min(activeList.length, qSize) + ' เครื่อง', action: 'ล้างแผ่นกรอง เป่าท่อน้ำทิ้ง วัดอุณหภูมิลมออก (ΔT ≥ 8–10°C) ป้องกันแอร์ไม่เย็น/น้ำหยด' },
      { quarter: 'Q3 (ก.ค.–ก.ย.)', taskType: '🧼 ล้างใหญ่รอบที่ 2 + 🔌 เช็กไฟ/ฉนวน', focus: 'รอบบำรุงรักษาครั้งที่ 2 (ครบ 6 เดือนจาก Q1)', targetCount: Math.min(activeList.length, qSize) + ' เครื่อง', action: 'ล้างใหญ่ชุดรอบ Q1 + ตรวจฉนวนหุ้มท่อน้ำยา จุดยึดคอยล์ร้อน และเบรกเกอร์ช่วงหน้าฝน' },
      { quarter: 'Q4 (ต.ค.–ธ.ค.)', taskType: '🧪 ตรวจประสิทธิภาพ + 📊 สรุปงบเปลี่ยนแอร์', focus: 'รอบบำรุงรักษาครั้งที่ 2 + เครื่องเก่า ≥10 ปี', targetCount: Math.min(activeList.length, Math.ceil(activeList.length * 0.5)) + ' เครื่อง', action: 'ล้างใหญ่ชุดรอบ Q2 + วัดแอมป์เทียบป้ายสเปก และสรุปรายชื่อเครื่องควรเปลี่ยนเสนอของบปีถัดไป' }
    ];
    var autoPmChecklist = [
      { category: '🧼 ล้างแอร์ใหญ่ (Deep Clean)', frequency: 'ทุก 6 เดือน (ก่อนหน้าร้อน & ปลายฝน)', items: 'ล้างแผงคอยล์เย็น-คอยล์ร้อน, ล้างพัดลมกรงกระรอก, เป่าล้างท่อน้ำทิ้ง, ตรวจถาดน้ำทิ้ง' },
      { category: '🔍 ตรวจเช็กเครื่องเสี่ยงสูง (Risk Inspection)', frequency: 'ทุก 3 เดือน (เครื่องอายุ ≥10 ปี / ซ่อมซ้ำ)', items: 'วัดกระแสไฟ (Clamp Meter), เช็กค่าคาปาซิเตอร์, ฟังเสียงคอมเพรสเซอร์/ลูกปืนพัดลม, เช็กขั้วสายไฟไหม้' },
      { category: '🧪 ตรวจรอยรั่วสารทำความเย็น (Green Office)', frequency: 'ทุก 6 เดือน (เน้นกลุ่ม R-22 / R-410A)', items: 'ตรวจคราบน้ำมันตามข้อต่อแฟร์, วัดแรงดันน้ำยา, ตรวจสภาพฉนวนหุ้มท่อทองแดงไม่ให้ฉีกขาด' },
      { category: '🌬️ ล้างแผ่นกรองอากาศ (Filter Clean)', frequency: 'ทุก 1–2 เดือน (ห้องเรียน/ห้องประชุม/ห้องคอม)', items: 'ถอดล้างฟิลเตอร์ฝุ่น ลดภาระคอมเพรสเซอร์และประหยัดไฟได้ 5–10%' }
    ];

    // สร้างคิวงาน PM รายเครื่องแบบพร้อมลงมือทำ (Actionable PM Worklist)
    var pmWorklist = activeList.map(function (x) {
      var task = '🧼 ล้างแอร์ตามรอบ 6 เดือน', actKind = 'CLEAN', urgency = 'ปกติ', pri = 3;
      if (x.a.status === 'รอซ่อม/พบปัญหา' || x.rCnt >= 2 || x.riskScore >= 55) {
        task = '🔍 ตรวจเช็กเครื่องเสี่ยงสูง (วัดแอมป์/น้ำยา/คอมเพรสเซอร์) + ล้างใหญ่';
        actKind = 'PM'; urgency = 'เร่งด่วนมาก'; pri = 1;
      } else if (String(x.a.refrigerant || '').toUpperCase() === 'R-22' || (x.age !== null && x.age >= 10)) {
        task = '🧪 ตรวจเช็กรั่วซึมน้ำยา & ประสิทธิภาพเครื่องเก่า + ล้างคอยล์';
        actKind = 'PM'; urgency = 'ควรทำใน Q1'; pri = 2;
      } else if (x.daysSincePm > 180) {
        task = '🧼 ล้างแอร์ใหญ่ (เกินรอบ 6 เดือน / ยังไม่เคยบันทึก PM)';
        actKind = 'CLEAN'; urgency = 'ครบกำหนดล้าง'; pri = 2;
      } else if (parseFloat(x.a.hoursPerDay) >= 8) {
        task = '🌬️ ล้างแผ่นกรองฟิลเตอร์ & เป่าท่อน้ำทิ้ง (ใช้งานหนัก)';
        actKind = 'CLEAN'; urgency = 'ตามรอบ'; pri = 3;
      }
      return {
        acCode: x.a.acCode, assetNo: x.a.assetNo || '', location: acBName(x.a.buildingId) + ' ' + (x.a.room || ''),
        age: x.age, riskScore: x.riskScore, lastPm: x.lastPm || 'ยังไม่เคยบันทึก',
        task: task, actKind: actKind, urgency: urgency, pri: pri,
        recommendedQ: pri === 1 ? 'Q1 (ด่วน)' : (pri === 2 ? 'Q1–Q2' : 'Q2–Q3')
      };
    }).sort(function (a, b) { return a.pri - b.pri || b.riskScore - a.riskScore; });

    var autoRisks = [];
    var r22Units = activeList.filter(function (x) { return String(x.a.refrigerant || '').toUpperCase() === 'R-22'; });
    var repeatUnits = activeList.filter(function (x) { return x.rCnt >= 2; });
    var oldUnits = activeList.filter(function (x) { return x.age !== null && x.age >= 10; });
    if (repeatUnits.length) {
      autoRisks.push({ severity: 'HIGH', title: 'เครื่องที่แจ้งซ่อมซ้ำ (' + repeatUnits.length + ' เครื่อง) เสี่ยงพังซ้ำช่วงหน้าร้อน', detail: 'เช่น ' + repeatUnits.slice(0, 4).map(function (x) { return x.a.acCode + ' (' + (x.a.room || '-') + ' ซ่อม ' + x.rCnt + ' ครั้ง)'; }).join(', '), preventAction: 'เข้าตรวจเช็กคอมเพรสเซอร์/แผงบอร์ดล่วงหน้า หรือจัดลำดับเปลี่ยนเครื่องใหม่' });
    }
    if (r22Units.length) {
      autoRisks.push({ severity: 'HIGH', title: 'พบแอร์สารทำความเย็น R-22 จำนวน ' + r22Units.length + ' เครื่อง', detail: 'สาร R-22 ทำลายชั้นโอโซน อะไหล่หายากและค่าไฟสูง (มีผลต่อเกณฑ์ Green Office)', preventAction: 'จัดทำแผนทยอยเปลี่ยนเป็น Inverter R-32 พร้อมดูดเก็บน้ำยาแอร์ระบบปิด' });
    }
    if (oldUnits.length) {
      autoRisks.push({ severity: 'MED', title: 'แอร์อายุ ≥ 10 ปี จำนวน ' + oldUnits.length + ' เครื่อง เริ่มเสื่อมประสิทธิภาพ', detail: 'กินไฟสูงกว่าเครื่องใหม่ 20–30% และมีโอกาสเสียกะทันหันสูง', preventAction: 'จัดลำดับตั้งงบเปลี่ยนปีละ 20–30% โดยเริ่มจากห้องที่เปิดใช้งานมากที่สุด' });
    }
    if (pmOverdue.length) {
      autoRisks.push({ severity: 'MED', title: 'ยังไม่มีประวัติ PM / เกินรอบล้าง 6 เดือน จำนวน ' + pmOverdue.length + ' เครื่อง', detail: 'ฟิลเตอร์อุดตันทำให้กินไฟเพิ่มขึ้น 10–15% และแอร์ไม่เย็น', preventAction: 'จัดคิวล้างแอร์ในไตรมาสที่ 1 และบันทึกประวัติในแท็บ PM ทุกครั้ง' });
    }

    return {
      enriched: enriched, yearRows: yearRows, activeList: activeList,
      replaceCandidates: replaceCandidates, pmOverdue: pmOverdue,
      autoPmPlan: autoPmPlan, autoPmChecklist: autoPmChecklist, pmWorklist: pmWorklist, autoRisks: autoRisks,
      counts: {
        newCnt: enriched.filter(function (x) { return x.ageGroup === 'NEW'; }).length,
        midCnt: enriched.filter(function (x) { return x.ageGroup === 'MID'; }).length,
        oldCnt: enriched.filter(function (x) { return x.ageGroup === 'OLD'; }).length,
        retCnt: enriched.filter(function (x) { return x.ageGroup === 'RETIRED'; }).length
      }
    };
  }

  function renderAcAiPlanHub() {
    var d = AC_STATE.data || {};
    var f = AC_STATE.filters;
    var ds = acBuildPredictiveDataset(f.aiBuilding);
    var ai = AC_STATE.aiPlanResult && AC_STATE.aiPlanResult.analysis;

    var shownUnits = ds.enriched.filter(function (x) {
      if (f.aiYear && x.yrBe !== f.aiYear) return false;
      if (f.aiAgeGroup && f.aiAgeGroup !== 'ALL' && x.ageGroup !== f.aiAgeGroup) return false;
      return true;
    });

    var topBar = '<div class="card" style="background:linear-gradient(135deg,#f5f3ff 0%,#eff6ff 100%);border:1.5px solid #c4b5fd">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">' +
        '<div>' +
          '<h3 style="margin:0 0 4px;color:#5b21b6">🤖 วิเคราะห์แอร์รายปี (เก่า/ใหม่/เพิ่งเปลี่ยน) &amp; AI วางแผน PM / เปลี่ยนเครื่อง</h3>' +
          '<div class="muted" style="font-size:12.5px">วิเคราะห์จากข้อมูลจริง ' + ds.enriched.length + ' เครื่อง • คาดการณ์ความเสี่ยงล่วงหน้า • Export Excel / Word / PDF ได้ทันที</div>' +
        '</div>' +
        '<div class="row wrap" style="gap:6px">' +
          '<button type="button" class="btn sm" style="background:linear-gradient(135deg,#7c3aed,#2563eb)" onclick="runAcAiPlanAnalysis()">🤖 ให้ Gemini AI วิเคราะห์จัดแผน</button>' +
          '<button type="button" class="btn sm" style="background:#059669" onclick="exportAcAiPlanXlsx()">📗 Excel (.xlsx)</button>' +
          '<button type="button" class="btn sm light" onclick="exportAcAiPlanWord()">📝 Word (.doc)</button>' +
          '<button type="button" class="btn sm blue" onclick="printAcAiPlanPdf()">🖨️ PDF (A4)</button>' +
        '</div>' +
      '</div>' +
      '<div class="row wrap" style="gap:8px;margin-top:12px;padding-top:10px;border-top:1px solid #ddd6fe">' +
        '<select class="input" style="width:auto;padding:6px 10px;font-size:13px" onchange="AC_STATE.filters.aiBuilding=this.value;AC_STATE.aiPlanResult=null;renderAcShell()">' +
          '<option value="">ทุกอาคาร</option>' + (d.buildings || []).map(function (b) { return '<option value="' + esc(b.id) + '"' + (f.aiBuilding === b.id ? ' selected' : '') + '>' + esc(b.name) + '</option>'; }).join('') +
        '</select>' +
        '<select class="input" style="width:auto;padding:6px 10px;font-size:13px" onchange="AC_STATE.filters.aiYear=this.value;renderAcShell()">' +
          '<option value="">ทุกปีติดตั้ง (พ.ศ.)</option>' + ds.yearRows.map(function (r) { return '<option value="' + esc(r.yr) + '"' + (f.aiYear === r.yr ? ' selected' : '') + '>ปี ' + esc(r.yr) + ' (' + r.cnt + ' เครื่อง)</option>'; }).join('') +
        '</select>' +
        '<div class="row wrap" style="gap:5px">' +
          '<button type="button" class="btn sm ' + (f.aiAgeGroup === 'ALL' ? 'blue' : 'light') + '" onclick="AC_STATE.filters.aiAgeGroup=\'ALL\';renderAcShell()">ทั้งหมด (' + ds.enriched.length + ')</button>' +
          '<button type="button" class="btn sm ' + (f.aiAgeGroup === 'NEW' ? 'blue' : 'light') + '" onclick="AC_STATE.filters.aiAgeGroup=\'NEW\';renderAcShell()">🟢 ใหม่/เพิ่งเปลี่ยน (' + ds.counts.newCnt + ')</button>' +
          '<button type="button" class="btn sm ' + (f.aiAgeGroup === 'MID' ? 'blue' : 'light') + '" onclick="AC_STATE.filters.aiAgeGroup=\'MID\';renderAcShell()">🔵 4–9 ปี (' + ds.counts.midCnt + ')</button>' +
          '<button type="button" class="btn sm ' + (f.aiAgeGroup === 'OLD' ? 'blue' : 'light') + '" onclick="AC_STATE.filters.aiAgeGroup=\'OLD\';renderAcShell()">🟠 เก่า ≥10 ปี (' + ds.counts.oldCnt + ')</button>' +
          '<button type="button" class="btn sm ' + (f.aiAgeGroup === 'RETIRED' ? 'blue' : 'light') + '" onclick="AC_STATE.filters.aiAgeGroup=\'RETIRED\';renderAcShell()">⚪ ปลดระวาง/เปลี่ยนแล้ว (' + ds.counts.retCnt + ')</button>' +
        '</div>' +
      '</div>' +
    '</div>';

    var kpis = '<div class="fire-kpis">' +
      '<div class="kpi k-green" style="cursor:pointer" onclick="AC_STATE.filters.aiAgeGroup=\'NEW\';renderAcShell()"><div class="l">🟢 ใหม่ / เพิ่งเปลี่ยน (0–3 ปี)</div><div class="v">' + ds.counts.newCnt + '</div><div class="sub">เครื่องรุ่นใหม่ / เปลี่ยนแทนเครื่องเดิม</div></div>' +
      '<div class="kpi k-blue" style="cursor:pointer" onclick="AC_STATE.filters.aiAgeGroup=\'MID\';renderAcShell()"><div class="l">🔵 ใช้งานปกติ (4–9 ปี)</div><div class="v">' + ds.counts.midCnt + '</div><div class="sub">เน้นล้าง PM ตามรอบ 6 เดือน</div></div>' +
      '<div class="kpi k-orange" style="cursor:pointer" onclick="AC_STATE.filters.aiAgeGroup=\'OLD\';renderAcShell()"><div class="l">🟠 เก่าควรวางแผนเปลี่ยน (≥10 ปี)</div><div class="v">' + ds.counts.oldCnt + '</div><div class="sub">กลุ่มเป้าหมายเปลี่ยนเป็น Inverter R-32</div></div>' +
      '<div class="kpi k-teal" style="cursor:pointer" onclick="AC_STATE.filters.aiAgeGroup=\'RETIRED\';renderAcShell()"><div class="l">⚪ ปลดระวาง / เปลี่ยนออกแล้ว</div><div class="v">' + ds.counts.retCnt + '</div><div class="sub">เก็บประวัติเทียบประหยัดไฟก่อน–หลัง</div></div>' +
    '</div>';

    // 1. ตารางสรุปแอร์แยกตามปีติดตั้ง
    var maxYrCnt = Math.max.apply(null, [1].concat(ds.yearRows.map(function (r) { return r.cnt; })));
    var yrTbl = '<div class="card">' +
      '<h3 style="margin:0 0 10px;color:#0369a1">📊 1. สรุปจำนวนเครื่องปรับอากาศแยกตามปีติดตั้ง (พ.ศ.)</h3>' +
      '<div class="scroll" style="max-height:290px"><table class="tb"><thead><tr>' +
        '<th>ปีติดตั้ง (พ.ศ.)</th><th>จำนวนเครื่อง</th><th>สัดส่วน</th><th>ใช้งาน / ปลดระวาง</th><th>Inverter / Non-Inv</th><th>R-22</th><th>BTU รวม</th><th>ค่าไฟ/ปี (ประมาณ)</th>' +
      '</tr></thead><tbody>' +
      (ds.yearRows.map(function (r) {
        var pct = Math.round((r.cnt / maxYrCnt) * 100);
        return '<tr style="cursor:pointer" onclick="AC_STATE.filters.aiYear=\'' + esc(r.yr) + '\';renderAcShell()">' +
          '<td><b style="color:#0369a1">' + esc(r.yr) + '</b></td>' +
          '<td><b>' + r.cnt + '</b> เครื่อง</td>' +
          '<td style="min-width:120px"><div style="height:10px;background:#e2e8f0;border-radius:99px;overflow:hidden"><div style="width:' + pct + '%;height:100%;background:linear-gradient(90deg,#0284c7,#10b981)"></div></div></td>' +
          '<td>ใช้งาน ' + r.active + (r.retired ? ' • <span class="muted">ปลดระวาง ' + r.retired + '</span>' : '') + '</td>' +
          '<td>' + r.inv + ' / ' + r.nonInv + '</td>' +
          '<td>' + (r.r22 ? '<span class="badge" style="background:#fee2e2;color:#b91c1c">' + r.r22 + '</span>' : '-') + '</td>' +
          '<td>' + fmtN(r.btu) + '</td>' +
          '<td>' + fmtN(r.costYr, 0) + ' ฿</td>' +
        '</tr>';
      }).join('') || '<tr><td colspan="8" class="center muted">ยังไม่มีข้อมูลแอร์</td></tr>') +
      '</tbody></table></div>' +
      '<div style="margin-top:12px">' +
        '<div style="font-weight:800;font-size:13.5px;color:#0f172a;margin-bottom:6px">📋 รายชื่อเครื่องตามตัวกรองที่เลือก (' + shownUnits.length + ' เครื่อง — คลิกแถวเพื่อดูรายละเอียด)</div>' +
        '<div class="scroll" style="max-height:260px"><table class="tb" style="font-size:12.5px"><thead><tr>' +
          '<th>รหัสเครื่อง / ครุภัณฑ์</th><th>อาคาร / ห้อง</th><th>ติดตั้ง / อายุ</th><th>สเปก</th><th>ซ่อม / PM</th><th>คะแนนความเสี่ยง</th><th>สถานะ</th>' +
        '</tr></thead><tbody>' +
        (shownUnits.slice(0, 80).map(function (x) {
          var rcCol = x.riskScore >= 55 ? 'background:#fee2e2;color:#b91c1c' : (x.riskScore >= 30 ? 'background:#fef3c7;color:#b45309' : 'background:#dcfce7;color:#15803d');
          return '<tr style="cursor:pointer" onclick="openAcDetail(\'' + esc(x.a.acCode) + '\')">' +
            '<td><b style="color:#0369a1">' + esc(x.a.acCode) + '</b>' + (x.a.assetNo ? '<div class="muted" style="font-size:11px">🏷️ ' + esc(x.a.assetNo) + '</div>' : '') + '</td>' +
            '<td>' + esc(acBName(x.a.buildingId) + ' ' + (x.a.room || '')) + '</td>' +
            '<td>' + esc(x.a.installYear || (x.yrBe !== 'ไม่ระบุปี' ? ('พ.ศ. ' + x.yrBe + '*') : '-')) + (x.age !== null ? ' <b>(' + x.age + ' ปี)</b>' : '') + (x.a.replacesCode ? '<div style="font-size:11px;color:#059669">🔄 แทน ' + esc(x.a.replacesCode) + '</div>' : '') + '</td>' +
            '<td>' + esc((x.a.brand || '-') + ' ' + fmtN(x.a.btu) + ' BTU') + ' ' + acInvBadge(x.a.inverterType) + ' ' + acRefBadge(x.a.refrigerant) + '</td>' +
            '<td>ซ่อม ' + x.rCnt + ' ครั้ง<div class="muted" style="font-size:11px">PM: ' + esc(x.lastPm || 'ยังไม่เคยบันทึก') + '</div></td>' +
            '<td><span class="badge" style="' + rcCol + '">' + x.riskScore + '/100</span>' + (x.reasons.length ? '<div class="muted" style="font-size:11px">' + esc(x.reasons.slice(0, 2).join(', ')) + '</div>' : '') + '</td>' +
            '<td>' + acStatusBadge(x.a.status) + '</td>' +
          '</tr>';
        }).join('') || '<tr><td colspan="7" class="center muted">ไม่พบเครื่องตามตัวกรอง</td></tr>') +
        '</tbody></table></div>' +
      '</div>' +
    '</div>';

    // 2. แผน PM + แผนเปลี่ยนแอร์ + คาดการณ์ความเสี่ยงล่วงหน้า (Gemini AI + ระบบคำนวณจริง)
    var pmList = (ai && Array.isArray(ai.pmPlan) && ai.pmPlan.length) ? ai.pmPlan : ds.autoPmPlan;
    var pmCheck = (ai && Array.isArray(ai.pmChecklist) && ai.pmChecklist.length) ? ai.pmChecklist : ds.autoPmChecklist;
    var riskList = (ai && Array.isArray(ai.riskPredictions) && ai.riskPredictions.length) ? ai.riskPredictions : ds.autoRisks;
    var repList = (ai && Array.isArray(ai.replacePlan) && ai.replacePlan.length)
      ? ai.replacePlan
      : ds.replaceCandidates.slice(0, 12).map(function (x, i) {
          return {
            priority: i + 1,
            acCode: x.a.acCode,
            location: acBName(x.a.buildingId) + ' ' + (x.a.room || ''),
            reason: x.reasons.join(' • ') || 'เริ่มเสื่อมประสิทธิภาพ',
            estSaveBahtYr: fmtN(x.estSaveBahtYr, 0) + ' บาท/ปี',
            estSaveCo2KgYr: fmtN(x.estSaveCo2KgYr, 0) + ' kg/ปี'
          };
        });

    var aiBanner = ai
      ? '<div style="background:linear-gradient(135deg,#ecfdf5,#eff6ff);border:1.5px solid #6ee7b7;border-radius:14px;padding:12px 14px;margin-bottom:12px">' +
          '<div style="font-weight:800;color:#065f46;margin-bottom:4px">✨ บทวิเคราะห์จาก Gemini AI (อัปเดต ' + esc(AC_STATE.aiPlanResult.generatedAt || '') + ')</div>' +
          '<div style="font-size:13.5px;color:#0f172a;line-height:1.6">' + esc(ai.executiveSummary || '') + '</div>' +
        '</div>'
      : '<div style="background:#f8fafc;border:1px dashed #cbd5e1;border-radius:12px;padding:10px 12px;margin-bottom:12px;font-size:12.5px;color:#475569">' +
          '💡 กำลังแสดง <b>แผนคำนวณความเสี่ยงอัตโนมัติจากข้อมูลจริง</b> — กดปุ่ม <b>“🤖 ให้ Gemini AI วิเคราะห์จัดแผน”</b> ด้านบนเพื่อให้ AI สรุปเชิงลึกและปรับแผนให้อัจฉริยะยิ่งขึ้นครับ' +
        '</div>';

    var aiCard = '<div class="card">' +
      '<h3 style="margin:0 0 10px;color:#5b21b6">🤖 2. แผน PM รายไตรมาส • แผนเปลี่ยนแอร์ • คาดการณ์ความเสี่ยงล่วงหน้า</h3>' +
      aiBanner +
      '<div style="font-weight:800;font-size:14px;color:#b91c1c;margin-bottom:8px">⚠️ คาดการณ์เหตุการณ์และความเสี่ยงล่วงหน้า (Predictive Alerts)</div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:9px;margin-bottom:14px">' +
        (riskList.map(function (rk) {
          var isHi = String(rk.severity || '').toUpperCase() === 'HIGH';
          return '<div style="padding:11px 12px;border-radius:12px;border:1.5px solid ' + (isHi ? '#fca5a5;background:#fef2f2' : '#fde68a;background:#fffbeb') + '">' +
            '<div style="font-weight:800;font-size:13px;color:' + (isHi ? '#991b1b' : '#92400e') + '">' + (isHi ? '🔴 ' : '🟡 ') + esc(rk.title) + '</div>' +
            '<div style="font-size:12px;color:#334155;margin-top:4px">' + esc(rk.detail) + '</div>' +
            '<div style="font-size:12px;color:#065f46;font-weight:700;margin-top:5px">✅ แนวทางป้องกัน: ' + esc(rk.preventAction) + '</div>' +
          '</div>';
        }).join('') || '<div class="muted">ยังไม่พบความเสี่ยงสูงในขณะนี้ ✓</div>') +
      '</div>' +
      '<div style="font-weight:800;font-size:14px;color:#0369a1;margin-bottom:8px">📅 แผนบำรุงรักษาและล้างแอร์รายไตรมาส (PM Schedule Q1–Q4)</div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:9px;margin-bottom:14px">' +
        pmList.map(function (pm) {
          return '<div style="padding:11px 12px;border-radius:12px;border:1.5px solid #bae6fd;background:#f0f9ff">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px"><b style="color:#0369a1">' + esc(pm.quarter) + '</b><span class="badge b-locked">' + esc(pm.targetCount) + '</span></div>' +
            (pm.taskType ? '<div style="font-size:11.5px;color:#0f766e;font-weight:800;margin-top:3px">' + esc(pm.taskType) + '</div>' : '') +
            '<div style="font-size:12px;font-weight:700;color:#0f172a;margin-top:4px">🎯 ' + esc(pm.focus) + '</div>' +
            '<div style="font-size:12px;color:#334155;margin-top:4px">' + esc(pm.action) + '</div>' +
          '</div>';
        }).join('') +
      '</div>' +
      '<div style="font-weight:800;font-size:14px;color:#0f766e;margin-bottom:8px">🧰 รายการงาน PM มาตรฐานที่แนะนำ (ล้างแอร์ • ตรวจเครื่องเสี่ยง • ตรวจน้ำยา • ล้างฟิลเตอร์)</div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:8px;margin-bottom:14px">' +
        pmCheck.map(function (ck) {
          return '<div style="padding:10px 12px;border-radius:12px;border:1px solid #cbd5e1;background:#f8fafc">' +
            '<div style="font-weight:800;font-size:12.5px;color:#0f172a">' + esc(ck.category) + '</div>' +
            '<div style="font-size:11.5px;color:#0284c7;font-weight:700;margin-top:2px">⏱️ ความถี่: ' + esc(ck.frequency) + '</div>' +
            '<div style="font-size:12px;color:#334155;margin-top:4px">' + esc(ck.items) + '</div>' +
          '</div>';
        }).join('') +
      '</div>' +
      '<div style="font-weight:800;font-size:14px;color:#1d4ed8;margin-bottom:8px">🛠️ คิวงาน PM รายเครื่องตามลำดับความเสี่ยง (แสดง 25 ลำดับแรก — กดบันทึกงานได้ทันที)</div>' +
      '<div class="scroll" style="max-height:290px;margin-bottom:14px"><table class="tb" style="font-size:12.5px"><thead><tr>' +
        '<th>ความเร่งด่วน</th><th>รหัสเครื่อง</th><th>อาคาร / ห้อง</th><th>งาน PM ที่ AI แนะนำ</th><th>รอบแนะนำ</th><th>PM ล่าสุด</th><th>ดำเนินการ</th>' +
      '</tr></thead><tbody>' +
      (ds.pmWorklist.slice(0, 25).map(function (w) {
        var uCol = w.pri === 1 ? 'background:#fee2e2;color:#b91c1c' : (w.pri === 2 ? 'background:#fef3c7;color:#b45309' : 'background:#e0f2fe;color:#0369a1');
        return '<tr>' +
          '<td><span class="badge" style="' + uCol + '">' + esc(w.urgency) + '</span></td>' +
          '<td><b style="color:#0369a1;cursor:pointer" onclick="openAcDetail(\'' + esc(w.acCode) + '\')">' + esc(w.acCode) + '</b>' + (w.age !== null ? '<div class="muted" style="font-size:11px">อายุ ' + w.age + ' ปี • เสี่ยง ' + w.riskScore + '</div>' : '') + '</td>' +
          '<td>' + esc(w.location) + '</td>' +
          '<td>' + esc(w.task) + '</td>' +
          '<td><b>' + esc(w.recommendedQ) + '</b></td>' +
          '<td class="muted">' + esc(w.lastPm) + '</td>' +
          '<td><button type="button" class="btn sm" style="background:#0284c7;padding:4px 9px;font-size:11.5px" onclick="openAcActivityModal(null,\'' + esc(w.acCode) + '\',\'' + esc(w.actKind) + '\')">+ บันทึก PM</button></td>' +
        '</tr>';
      }).join('') || '<tr><td colspan="7" class="center muted">ไม่มีคิวงาน PM</td></tr>') +
      '</tbody></table></div>' +
      '<div style="font-weight:800;font-size:14px;color:#047857;margin-bottom:8px">🔄 แผนจัดลำดับเปลี่ยนเครื่องปรับอากาศ (Replacement Priority &amp; ROI)</div>' +
      '<div class="scroll" style="max-height:300px"><table class="tb" style="font-size:12.5px"><thead><tr>' +
        '<th>ลำดับ</th><th>รหัสเครื่อง</th><th>อาคาร / ห้อง</th><th>เหตุผลที่ควรเปลี่ยนก่อน</th><th>คาดการณ์ประหยัดค่าไฟ</th><th>ลด CO₂</th>' +
      '</tr></thead><tbody>' +
      (repList.map(function (r) {
        return '<tr style="cursor:pointer" onclick="openAcDetail(\'' + esc(r.acCode) + '\')">' +
          '<td><b>#' + esc(r.priority) + '</b></td>' +
          '<td><b style="color:#0369a1">' + esc(r.acCode) + '</b></td>' +
          '<td>' + esc(r.location) + '</td>' +
          '<td>' + esc(r.reason) + '</td>' +
          '<td style="color:#047857;font-weight:700">' + esc(r.estSaveBahtYr) + '</td>' +
          '<td>' + esc(r.estSaveCo2KgYr) + '</td>' +
        '</tr>';
      }).join('') || '<tr><td colspan="6" class="center muted">ยังไม่มีเครื่องที่เข้าเกณฑ์เร่งด่วนในการเปลี่ยน ✓</td></tr>') +
      '</tbody></table></div>' +
    '</div>';

    return topBar + kpis + yrTbl + aiCard;
  }

  window.runAcAiPlanAnalysis = function () {
    var f = AC_STATE.filters;
    var ds = acBuildPredictiveDataset(f.aiBuilding);
    if (!ds.enriched.length) return toast('ยังไม่มีข้อมูลเครื่องปรับอากาศให้วิเคราะห์ครับ');
    var payload = {
      scope: f.aiBuilding ? acBName(f.aiBuilding) : 'ทุกอาคาร',
      counts: ds.counts,
      totalActive: ds.activeList.length,
      yearBreakdown: ds.yearRows.slice(0, 15).map(function (r) {
        return { yearBe: r.yr, count: r.cnt, active: r.active, retired: r.retired, inverter: r.inv, nonInverter: r.nonInv, r22: r.r22, estCostBahtYr: Math.round(r.costYr) };
      }),
      topRiskUnits: ds.replaceCandidates.slice(0, 20).map(function (x) {
        return {
          acCode: x.a.acCode, assetNo: x.a.assetNo || '', location: acBName(x.a.buildingId) + ' ' + (x.a.room || ''),
          installYear: x.a.installYear || '', ageYears: x.age, btu: x.a.btu, inverter: x.a.inverterType,
          refrigerant: x.a.refrigerant, repairCount: x.rCnt, lastPm: x.lastPm || 'none',
          riskScore: x.riskScore, estSaveBahtYr: x.estSaveBahtYr, estSaveCo2KgYr: x.estSaveCo2KgYr
        };
      })
    };
    loading(true, '🤖 กำลังให้ Gemini AI วิเคราะห์ข้อมูลแอร์รายปีและจัดแผน PM / เปลี่ยนเครื่อง...');
    callApi('analyzeAcAiPlan', { pin: PIN, payload: { summary: payload } }).then(function (r) {
      loading(false);
      if (!r.hasAi) {
        toast(r.message || 'ยังไม่ได้ตั้งค่า Gemini API Key', 5500);
        return;
      }
      AC_STATE.aiPlanResult = r;
      toast('✨ Gemini AI วิเคราะห์และจัดแผน PM / เปลี่ยนแอร์เรียบร้อยแล้ว!', 4000);
      renderAcShell();
    }).catch(fail);
  };

  function buildAcAiPlanReportHtml() {
    var d = AC_STATE.data || {}, set = (A && A.settings) || {};
    var f = AC_STATE.filters;
    var ds = acBuildPredictiveDataset(f.aiBuilding);
    var ai = AC_STATE.aiPlanResult && AC_STATE.aiPlanResult.analysis;
    var pmList = (ai && Array.isArray(ai.pmPlan) && ai.pmPlan.length) ? ai.pmPlan : ds.autoPmPlan;
    var riskList = (ai && Array.isArray(ai.riskPredictions) && ai.riskPredictions.length) ? ai.riskPredictions : ds.autoRisks;
    var repList = (ai && Array.isArray(ai.replacePlan) && ai.replacePlan.length)
      ? ai.replacePlan
      : ds.replaceCandidates.slice(0, 15).map(function (x, i) {
          return { priority: i + 1, acCode: x.a.acCode, location: acBName(x.a.buildingId) + ' ' + (x.a.room || ''), reason: x.reasons.join(', '), estSaveBahtYr: fmtN(x.estSaveBahtYr, 0) + ' บาท/ปี', estSaveCo2KgYr: fmtN(x.estSaveCo2KgYr, 0) + ' kg/ปี' };
        });
    return '<div style="font-family:Sarabun,sans-serif;color:#0f172a;line-height:1.5">' +
      '<h2 style="text-align:center;margin:0 0 4px">รายงานวิเคราะห์เครื่องปรับอากาศรายปี &amp; แผน PM / เปลี่ยนเครื่อง (AI Predictive Plan)</h2>' +
      '<div style="text-align:center;font-size:13px;margin-bottom:12px">' + esc(set.ORG_NAME || 'คณะอุตสาหกรรมเกษตร') + ' • ขอบเขต: ' + esc(f.aiBuilding ? acBName(f.aiBuilding) : 'ทุกอาคาร') + ' • วันที่ ' + esc(thaiDate(d.today)) + '</div>' +
      (ai && ai.executiveSummary ? '<div style="background:#f0fdf4;border:1px solid #86efac;padding:9px 12px;margin-bottom:12px"><b>บทวิเคราะห์ผู้บริหาร (Gemini AI):</b> ' + esc(ai.executiveSummary) + '</div>' : '') +
      '<p><b>สรุปกลุ่มอายุ:</b> ใหม่/เพิ่งเปลี่ยน (0–3 ปี) ' + ds.counts.newCnt + ' เครื่อง | 4–9 ปี ' + ds.counts.midCnt + ' เครื่อง | เก่า ≥10 ปี ' + ds.counts.oldCnt + ' เครื่อง | ปลดระวาง/เปลี่ยนแล้ว ' + ds.counts.retCnt + ' เครื่อง</p>' +
      '<h3>1. สรุปจำนวนเครื่องแยกตามปีติดตั้ง (พ.ศ.)</h3>' +
      '<table><thead><tr><th>ปีติดตั้ง</th><th>จำนวนทั้งหมด</th><th>ใช้งาน</th><th>ปลดระวาง</th><th>Inverter</th><th>Non-Inv</th><th>R-22</th><th>ค่าไฟ/ปี (บาท)</th></tr></thead><tbody>' +
      ds.yearRows.map(function (r) { return '<tr><td>' + esc(r.yr) + '</td><td>' + r.cnt + '</td><td>' + r.active + '</td><td>' + r.retired + '</td><td>' + r.inv + '</td><td>' + r.nonInv + '</td><td>' + r.r22 + '</td><td>' + fmtN(r.costYr, 0) + '</td></tr>'; }).join('') +
      '</tbody></table>' +
      '<h3>2. แผน PM และล้างแอร์รายไตรมาส (Q1–Q4)</h3>' +
      '<table><thead><tr><th>ไตรมาส</th><th>กลุ่มเป้าหมาย</th><th>จำนวน</th><th>แนวทางดำเนินการ</th></tr></thead><tbody>' +
      pmList.map(function (pm) { return '<tr><td><b>' + esc(pm.quarter) + '</b></td><td>' + esc(pm.focus) + '</td><td>' + esc(pm.targetCount) + '</td><td>' + esc(pm.action) + '</td></tr>'; }).join('') +
      '</tbody></table>' +
      '<h3>3. แผนจัดลำดับเปลี่ยนเครื่องปรับอากาศ (Replacement Priority)</h3>' +
      '<table><thead><tr><th>ลำดับ</th><th>รหัสเครื่อง</th><th>อาคาร/ห้อง</th><th>เหตุผล</th><th>ประหยัดค่าไฟ/ปี</th><th>ลด CO₂/ปี</th></tr></thead><tbody>' +
      (repList.map(function (r) { return '<tr><td>' + esc(r.priority) + '</td><td><b>' + esc(r.acCode) + '</b></td><td>' + esc(r.location) + '</td><td>' + esc(r.reason) + '</td><td>' + esc(r.estSaveBahtYr) + '</td><td>' + esc(r.estSaveCo2KgYr) + '</td></tr>'; }).join('') || '<tr><td colspan="6">ไม่มีรายการเร่งด่วน</td></tr>') +
      '</tbody></table>' +
      '<h3>4. คาดการณ์ความเสี่ยงล่วงหน้า (Predictive Risk Alerts)</h3>' +
      '<ul>' + riskList.map(function (rk) { return '<li><b>[' + esc(rk.severity) + '] ' + esc(rk.title) + ':</b> ' + esc(rk.detail) + ' — <i>ป้องกัน: ' + esc(rk.preventAction) + '</i></li>'; }).join('') + '</ul>' +
    '</div>';
  }

  window.exportAcAiPlanXlsx = function () {
    var f = AC_STATE.filters;
    var ds = acBuildPredictiveDataset(f.aiBuilding);
    if (!ds.enriched.length) return toast('ยังไม่มีข้อมูลแอร์ให้ส่งออก');
    var ai = AC_STATE.aiPlanResult && AC_STATE.aiPlanResult.analysis;
    var pmList = (ai && Array.isArray(ai.pmPlan) && ai.pmPlan.length) ? ai.pmPlan : ds.autoPmPlan;
    var riskList = (ai && Array.isArray(ai.riskPredictions) && ai.riskPredictions.length) ? ai.riskPredictions : ds.autoRisks;
    ensureXlsxLib(function () {
      var wb = window.XLSX.utils.book_new();
      var wsYr = window.XLSX.utils.aoa_to_sheet([['ปีติดตั้ง (พ.ศ.)', 'จำนวนทั้งหมด', 'ใช้งาน', 'ปลดระวาง', 'Inverter', 'Non-Inverter', 'R-22', 'BTU รวม', 'ค่าไฟ/ปี(บาท)']].concat(
        ds.yearRows.map(function (r) { return [r.yr, r.cnt, r.active, r.retired, r.inv, r.nonInv, r.r22, r.btu, Math.round(r.costYr)]; })
      ));
      window.XLSX.utils.book_append_sheet(wb, wsYr, 'สรุปรายปี');

      var wsRisk = window.XLSX.utils.aoa_to_sheet([['รหัสเครื่อง', 'หมายเลขครุภัณฑ์', 'อาคาร', 'ห้อง', 'วันที่ติดตั้ง', 'อายุ(ปี)', 'กลุ่มอายุ', 'BTU', 'Inverter', 'สารฯ', 'จำนวนซ่อม', 'PM ล่าสุด', 'คะแนนความเสี่ยง', 'เหตุผล', 'ประหยัดถ้าเปลี่ยน(บ./ปี)', 'ลดCO2(kg/ปี)']].concat(
        ds.enriched.map(function (x) {
          return [x.a.acCode, x.a.assetNo || '', acBName(x.a.buildingId), x.a.room || '', x.a.installYear || '', x.age == null ? '' : x.age, x.ageGroup, x.a.btu || '', x.a.inverterType, x.a.refrigerant, x.rCnt, x.lastPm || '', x.riskScore, x.reasons.join(', '), x.estSaveBahtYr, x.estSaveCo2KgYr];
        })
      ));
      window.XLSX.utils.book_append_sheet(wb, wsRisk, 'ประเมินความเสี่ยงรายเครื่อง');

      var wsPm = window.XLSX.utils.aoa_to_sheet(
        [['ไตรมาส', 'ประเภทงาน', 'กลุ่มเป้าหมาย', 'จำนวน', 'แผนงาน PM']].concat(
          pmList.map(function (pm) { return [pm.quarter, pm.taskType || '', pm.focus, pm.targetCount, pm.action]; })
        ).concat([[], ['ระดับความเสี่ยง', 'หัวข้อคาดการณ์ล่วงหน้า', 'รายละเอียด', 'แนวทางป้องกัน']]).concat(
          riskList.map(function (rk) { return [rk.severity, rk.title, rk.detail, rk.preventAction]; })
        )
      );
      window.XLSX.utils.book_append_sheet(wb, wsPm, 'แผนPMและคาดการณ์AI');
      var wsQueue = window.XLSX.utils.aoa_to_sheet([['ความเร่งด่วน', 'รหัสเครื่อง', 'หมายเลขครุภัณฑ์', 'อาคาร/ห้อง', 'อายุ(ปี)', 'คะแนนความเสี่ยง', 'งาน PM ที่แนะนำ', 'รอบแนะนำ', 'PM ล่าสุด']].concat(
        ds.pmWorklist.map(function (w) { return [w.urgency, w.acCode, w.assetNo, w.location, w.age == null ? '' : w.age, w.riskScore, w.task, w.recommendedQ, w.lastPm]; })
      ));
      window.XLSX.utils.book_append_sheet(wb, wsQueue, 'คิวงานPMรายเครื่อง');
      window.XLSX.writeFile(wb, 'AC_Yearly_AI_PM_Plan_' + ((AC_STATE.data && AC_STATE.data.today) || 'report') + '.xlsx');
      toast('📗 ส่งออกแผน AI & สรุปรายปี (.xlsx 3 ชีต) เรียบร้อย ✓');
    });
  };

  window.exportAcAiPlanWord = function () {
    var html = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><style>body{font-family:Sarabun,sans-serif;font-size:13px}table{border-collapse:collapse;width:100%;margin-bottom:12px}th,td{border:1px solid #334155;padding:5px 7px;text-align:left}th{background:#f1f5f9}</style></head><body>' + buildAcAiPlanReportHtml() + '</body></html>';
    downloadBlob('AC_Yearly_AI_PM_Plan_' + ((AC_STATE.data && AC_STATE.data.today) || 'report') + '.doc', 'application/msword;charset=utf-8;', html);
    toast('📝 ส่งออกไฟล์ Word (.doc) แผน AI & สรุปรายปีแล้ว ✓');
  };

  window.printAcAiPlanPdf = function () {
    var w = window.open('', '_blank', 'width=980,height=840');
    if (!w) return toast('กรุณาอนุญาต Pop-up เพื่อพิมพ์ / บันทึก PDF');
    w.document.write('<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>แผน PM และวิเคราะห์แอร์รายปี (AI)</title>' +
      '<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700;800&display=swap" rel="stylesheet">' +
      '<style>*{box-sizing:border-box}body{font-family:"Sarabun",sans-serif;margin:10mm;color:#0f172a;font-size:12.5px}table{width:100%;border-collapse:collapse;margin-bottom:12px}th,td{border:1px solid #334155;padding:4px 6px}th{background:#f1f5f9}@media print{@page{size:A4 portrait;margin:9mm}body{margin:0}}</style></head><body>' +
      buildAcAiPlanReportHtml() + '</body></html>');
    w.document.close();
    setTimeout(function () { try { w.focus(); w.print(); } catch (e) {} }, 450);
  };

  /* ==========================================================================
     8. AI ประเมินความคุ้มค่า: ซ่อมต่อ vs เปลี่ยนแอร์ใหม่ (Repair vs Replace)
     ========================================================================== */
  var AC_COST_EVAL = {
    acCode: '',
    repairCostNow: 4500,
    newUnitCost: 24500,
    savePct: 30,
    aiText: '',
    aiLoading: false
  };

  function acDefaultNewUnitCost(btu) {
    var b = parseFloat(btu) || 18000;
    if (b <= 13500) return 18500;
    if (b <= 19500) return 24500;
    if (b <= 26000) return 32500;
    if (b <= 38000) return 48000;
    return 62000;
  }

  function acCalcRepairVsReplace(asset, repairNow, newCapex, savePct) {
    var m = acCalcMetrics(asset);
    var age = acAgeYears(asset.installYear, asset.assetNo);
    var acts = ((AC_STATE.data && AC_STATE.data.activities) || []).filter(function (x) { return x.acCode === asset.acCode && x.actType === 'REPAIR'; });
    var histRepairCost = acts.reduce(function (s, x) { return s + (parseFloat(x.costBaht) || 0); }, 0);
    var repairCount = acts.length;
    var isInv = String(asset.inverterType || '').toLowerCase() === 'inverter';
    var isR22 = String(asset.refrigerant || '').toUpperCase().indexOf('22') >= 0;

    var curElecYr = Math.round(m.costYear || 0);
    var saveRate = Math.max(5, Math.min(60, Number(savePct) || (isInv ? 18 : 32))) / 100;
    var newElecYr = Math.round(curElecYr * (1 - saveRate));
    var elecSaveYr = Math.max(0, curElecYr - newElecYr);
    var co2SaveYr = Math.round((m.kgCo2Year || 0) * saveRate);

    // คาดการณ์ค่าซ่อมบำรุงต่อเนื่อง 5 ปีของเครื่องเก่า (ยิ่งอายุเยอะ/ซ่อมบ่อย โอกาสเสียซ้ำสูง)
    var annualOldRepairEst = (age != null && age >= 10) ? Math.max(2500, Math.round(repairNow * 0.45)) : (repairCount >= 2 ? 2200 : 1200);
    var lcc5Repair = Math.round(repairNow + (annualOldRepairEst * 4) + (curElecYr * 5));
    var lcc5Replace = Math.round(newCapex + (newElecYr * 5));
    var diff5Yr = lcc5Repair - lcc5Replace; // > 0 แปลว่าเปลี่ยนใหม่ประหยัดกว่าใน 5 ปี
    var netExtraCapex = Math.max(0, newCapex - repairNow);
    var annualTotalSave = elecSaveYr + annualOldRepairEst;
    var paybackYears = annualTotalSave > 0 ? (netExtraCapex / annualTotalSave) : 99;

    // เกณฑ์ฟันธงเบื้องต้น
    var scoreReplace = 0;
    if (age != null && age >= 10) scoreReplace += 30;
    else if (age != null && age >= 7) scoreReplace += 15;
    if (!isInv) scoreReplace += 20;
    if (isR22) scoreReplace += 20;
    if (repairCount >= 2 || histRepairCost >= newCapex * 0.35) scoreReplace += 20;
    if (repairNow >= newCapex * 0.35) scoreReplace += 20;
    if (paybackYears <= 3.5 || diff5Yr > 5000) scoreReplace += 25;

    var verdict = scoreReplace >= 55 ? 'REPLACE' : (scoreReplace >= 35 ? 'CONSIDER' : 'REPAIR');
    var verdictText = verdict === 'REPLACE'
      ? 'แนะนำให้เปลี่ยนแอร์ใหม่ (Inverter เบอร์ 5) คุ้มค่ากว่า'
      : (verdict === 'CONSIDER' ? 'ก้ำกึ่ง — พิจารณาตามงบประมาณ (ถ้ามีงบแนะนำเปลี่ยนใหม่)' : 'แนะนำให้ซ่อมบำรุงใช้งานต่อ คุ้มค่ากว่าในระยะสั้น');

    return {
      asset: asset, m: m, age: age, isInv: isInv, isR22: isR22,
      repairCount: repairCount, histRepairCost: histRepairCost,
      repairNow: repairNow, newCapex: newCapex, savePct: Math.round(saveRate * 100),
      curElecYr: curElecYr, newElecYr: newElecYr, elecSaveYr: elecSaveYr, co2SaveYr: co2SaveYr,
      annualOldRepairEst: annualOldRepairEst, lcc5Repair: lcc5Repair, lcc5Replace: lcc5Replace,
      diff5Yr: diff5Yr, paybackYears: paybackYears, scoreReplace: Math.min(100, scoreReplace),
      verdict: verdict, verdictText: verdictText
    };
  }

  function buildAcCostEvalAutoText(ev) {
    var a = ev.asset;
    return [
      '1. ข้อสรุปคำแนะนำ: ' + ev.verdictText + ' (คะแนนความเหมาะสมในการเปลี่ยนใหม่ ' + ev.scoreReplace + '/100)',
      '2. การวิเคราะห์ความคุ้มค่าทางการเงินและพลังงาน: เครื่อง ' + a.acCode + ' (' + (a.brand || '-') + ' ' + (a.btu || '-') + ' BTU, อายุ ' + (ev.age != null ? ev.age + ' ปี' : 'ไม่ระบุ') + ') มีประวัติซ่อมแล้ว ' + ev.repairCount + ' ครั้ง (ค่าซ่อมสะสม ' + ev.histRepairCost.toLocaleString() + ' บาท) หากซ่อมรอบนี้ ' + ev.repairNow.toLocaleString() + ' บาท ต้นทุนรวม 5 ปี (ค่าซ่อม+ค่าไฟ) ประมาณ ' + ev.lcc5Repair.toLocaleString() + ' บาท เทียบกับการเปลี่ยนแอร์ Inverter ใหม่ ' + ev.newCapex.toLocaleString() + ' บาท ที่มีต้นทุนรวม 5 ปีประมาณ ' + ev.lcc5Replace.toLocaleString() + ' บาท ช่วยประหยัดค่าไฟปีละ ' + ev.elecSaveYr.toLocaleString() + ' บาท คืนทุนใน ' + (ev.paybackYears < 30 ? ev.paybackYears.toFixed(1) + ' ปี' : 'มากกว่า 10 ปี') + ' และประหยัดรวม 5 ปี ' + (ev.diff5Yr >= 0 ? ev.diff5Yr.toLocaleString() + ' บาท' : '0 บาท'),
      '3. ผลกระทบด้านสิ่งแวดล้อมและเกณฑ์ Green Office: การเปลี่ยนเป็นเครื่องปรับอากาศระบบ Inverter ฉลากประหยัดไฟเบอร์ 5 (สารทำความเย็น R-32) จะช่วยลดการปล่อยก๊าซเรือนกระจกได้ประมาณ ' + ev.co2SaveYr.toLocaleString() + ' kgCO2e/ปี' + (ev.isR22 ? ' และช่วยเลิกใช้สารทำความเย็น R-22 ที่ทำลายชั้นโอโซนตามนโยบาย Green Office' : ' สนับสนุนเป้าหมายการลดใช้พลังงานของสำนักงานสีเขียว')
    ].join('\n');
  }

  function renderAcCostEvalHub() {
    var assets = (AC_STATE.data && AC_STATE.data.assets) || [];
    if (!assets.length) return '<div class="card center" style="padding:36px">ยังไม่มีข้อมูลทะเบียนเครื่องปรับอากาศ</div>';
    var sorted = assets.slice().sort(function (a, b) {
      var aa = acAgeYears(a.installYear, a.assetNo) || 0;
      var bb = acAgeYears(b.installYear, b.assetNo) || 0;
      return bb - aa;
    });
    if (!AC_COST_EVAL.acCode || !assets.some(function (x) { return x.acCode === AC_COST_EVAL.acCode; })) {
      AC_COST_EVAL.acCode = sorted[0].acCode;
      AC_COST_EVAL.newUnitCost = acDefaultNewUnitCost(sorted[0].btu);
      AC_COST_EVAL.savePct = String(sorted[0].inverterType || '').toLowerCase() === 'inverter' ? 18 : 32;
    }
    var cur = assets.filter(function (x) { return x.acCode === AC_COST_EVAL.acCode; })[0] || sorted[0];
    var ev = acCalcRepairVsReplace(cur, AC_COST_EVAL.repairCostNow, AC_COST_EVAL.newUnitCost, AC_COST_EVAL.savePct);
    var vBg = ev.verdict === 'REPLACE' ? '#dcfce7' : (ev.verdict === 'CONSIDER' ? '#fef3c7' : '#e0f2fe');
    var vCol = ev.verdict === 'REPLACE' ? '#166534' : (ev.verdict === 'CONSIDER' ? '#92400e' : '#075985');

    return '<div class="card" style="margin-bottom:14px">' +
      '<div class="sec-title"><h3>💰 AI ประเมินความคุ้มค่า: ซ่อมต่อ vs เปลี่ยนแอร์ใหม่ (5-Year LCC &amp; Payback)</h3></div>' +
      '<div class="row wrap" style="gap:10px;background:#f8fafc;padding:12px;border-radius:14px;border:1px solid #e2e8f0;margin-bottom:12px;align-items:flex-end">' +
        '<label style="font-size:13px;font-weight:700;flex:1;min-width:260px">เลือกเครื่องปรับอากาศ (เรียงอายุมากไปน้อย):' +
          '<select id="acCeSelect" class="input" style="margin-top:4px;font-size:13.5px;font-weight:700" onchange="onAcCostEvalSelect(this.value)">' +
            sorted.map(function (a) {
              var ag = acAgeYears(a.installYear, a.assetNo);
              return '<option value="' + esc(a.acCode) + '"' + (a.acCode === cur.acCode ? ' selected' : '') + '>' +
                esc(a.acCode) + ' — ' + esc(a.building || '') + ' ' + esc(a.room || '') + ' (' + esc(a.btu || '-') + ' BTU' + (ag != null ? ', ' + ag + ' ปี' : '') + ', ' + esc(a.inverterType || 'Non-Inv') + ')' +
              '</option>';
            }).join('') +
          '</select>' +
        '</label>' +
        '<label style="font-size:13px;font-weight:700;width:155px">ค่าซ่อมรอบนี้ (บาท):' +
          '<input type="number" class="input" min="0" step="500" value="' + AC_COST_EVAL.repairCostNow + '" style="margin-top:4px" onchange="updateAcCostEvalField(\'repairCostNow\',this.value)">' +
        '</label>' +
        '<label style="font-size:13px;font-weight:700;width:175px">งบซื้อ+ติดตั้งใหม่ (บาท):' +
          '<input type="number" class="input" min="5000" step="500" value="' + AC_COST_EVAL.newUnitCost + '" style="margin-top:4px" onchange="updateAcCostEvalField(\'newUnitCost\',this.value)">' +
        '</label>' +
        '<label style="font-size:13px;font-weight:700;width:140px">ประหยัดไฟ (%):' +
          '<input type="number" class="input" min="5" max="60" step="1" value="' + AC_COST_EVAL.savePct + '" style="margin-top:4px" onchange="updateAcCostEvalField(\'savePct\',this.value)">' +
        '</label>' +
      '</div>' +

      '<div style="background:' + vBg + ';border:1.5px solid ' + vCol + ';border-radius:14px;padding:12px 16px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">' +
        '<div><div style="font-size:12px;font-weight:700;color:' + vCol + '">ผลประเมินเบื้องต้น (คะแนนความคุ้มค่าเปลี่ยนใหม่ ' + ev.scoreReplace + '/100)</div>' +
        '<div style="font-size:17px;font-weight:900;color:' + vCol + '">' + esc(ev.verdictText) + '</div></div>' +
        '<div class="row wrap" style="gap:8px">' +
          '<button type="button" id="acCeAiBtn" class="btn sm" style="background:linear-gradient(135deg,#7c3aed,#2563eb);color:#fff;border:0" onclick="runAcCostEvalAi()">' + (AC_COST_EVAL.aiLoading ? '⏳ AI กำลังวิเคราะห์...' : '✨ ให้ AI ฟันธง &amp; เขียนเหตุผลขออนุมัติ') + '</button>' +
          '<button type="button" class="btn sm blue" onclick="printAcCostEvalPdf()">🖨️ พิมพ์บันทึกประเมิน (PDF)</button>' +
          '<button type="button" class="btn sm light" onclick="exportAcCostEvalWord()">📝 Word (.doc)</button>' +
        '</div>' +
      '</div>' +

      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:10px;margin-bottom:14px">' +
        '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:10px 12px"><div class="muted" style="font-size:11.5px">ประวัติเครื่องนี้</div><div style="font-size:16px;font-weight:900">อายุ ' + (ev.age != null ? ev.age + ' ปี' : '-') + ' • ซ่อม ' + ev.repairCount + ' ครั้ง</div><div class="muted" style="font-size:11.5px">ค่าซ่อมสะสม ' + ev.histRepairCost.toLocaleString() + ' บ. • ' + esc(cur.refrigerant || '-') + '</div></div>' +
        '<div style="background:#fef2f2;border:1px solid #fecaca;border-radius:12px;padding:10px 12px"><div class="muted" style="font-size:11.5px">ต้นทุนรวม 5 ปี (ซ่อมใช้ต่อ)</div><div style="font-size:18px;font-weight:900;color:#b91c1c">' + ev.lcc5Repair.toLocaleString() + ' บ.</div><div class="muted" style="font-size:11.5px">ค่าไฟเดิม ' + ev.curElecYr.toLocaleString() + ' บ./ปี</div></div>' +
        '<div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;padding:10px 12px"><div class="muted" style="font-size:11.5px">ต้นทุนรวม 5 ปี (เปลี่ยน Inverter)</div><div style="font-size:18px;font-weight:900;color:#15803d">' + ev.lcc5Replace.toLocaleString() + ' บ.</div><div class="muted" style="font-size:11.5px">ค่าไฟใหม่ ' + ev.newElecYr.toLocaleString() + ' บ./ปี</div></div>' +
        '<div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;padding:10px 12px"><div class="muted" style="font-size:11.5px">จุดคุ้มทุน (Payback)</div><div style="font-size:18px;font-weight:900;color:#1d4ed8">' + (ev.paybackYears < 30 ? ev.paybackYears.toFixed(1) + ' ปี' : '> 10 ปี') + '</div><div class="muted" style="font-size:11.5px">ลดค่าไฟ ' + ev.elecSaveYr.toLocaleString() + ' บ./ปี</div></div>' +
        '<div style="background:#f0fdfa;border:1px solid #99f6e4;border-radius:12px;padding:10px 12px"><div class="muted" style="font-size:11.5px">ลดคาร์บอน (Green Office)</div><div style="font-size:18px;font-weight:900;color:#0f766e">-' + ev.co2SaveYr.toLocaleString() + ' kgCO₂e/ปี</div><div class="muted" style="font-size:11.5px">ส่วนต่าง 5 ปี: ' + (ev.diff5Yr >= 0 ? 'คุ้มกว่า ' + ev.diff5Yr.toLocaleString() + ' บ.' : 'ซ่อมถูกกว่า ' + Math.abs(ev.diff5Yr).toLocaleString() + ' บ.') + '</div></div>' +
      '</div>' +

      '<div style="background:#faf5ff;border:1px solid #ddd6fe;border-radius:12px;padding:12px">' +
        '<div style="font-size:13px;font-weight:800;color:#5b21b6;margin-bottom:6px">📝 ความเห็นทางวิชาการและเหตุผลประกอบการขออนุมัติ (แก้ไขได้ก่อนพิมพ์)</div>' +
        '<textarea id="acCeAiText" class="input" rows="6" style="width:100%;font-size:13px;line-height:1.65" oninput="AC_COST_EVAL.aiText=this.value">' + esc(AC_COST_EVAL.aiText || buildAcCostEvalAutoText(ev)) + '</textarea>' +
      '</div>' +
    '</div>';
  }

  window.onAcCostEvalSelect = function (code) {
    var assets = (AC_STATE.data && AC_STATE.data.assets) || [];
    var hit = assets.filter(function (x) { return x.acCode === code; })[0];
    AC_COST_EVAL.acCode = code;
    if (hit) {
      AC_COST_EVAL.newUnitCost = acDefaultNewUnitCost(hit.btu);
      AC_COST_EVAL.savePct = String(hit.inverterType || '').toLowerCase() === 'inverter' ? 18 : 32;
    }
    AC_COST_EVAL.aiText = '';
    renderAcShell();
  };
  window.updateAcCostEvalField = function (k, v) {
    AC_COST_EVAL[k] = Number(v) || 0;
    AC_COST_EVAL.aiText = '';
    renderAcShell();
  };
  window.runAcCostEvalAi = function () {
    var assets = (AC_STATE.data && AC_STATE.data.assets) || [];
    var cur = assets.filter(function (x) { return x.acCode === AC_COST_EVAL.acCode; })[0];
    if (!cur) return;
    var ev = acCalcRepairVsReplace(cur, AC_COST_EVAL.repairCostNow, AC_COST_EVAL.newUnitCost, AC_COST_EVAL.savePct);
    AC_COST_EVAL.aiLoading = true;
    renderAcShell();
    callApi('aiWriteCustomReport', {
      pin: PIN,
      payload: {
        reportType: 'ac_repair_vs_replace',
        title: 'ประเมินความคุ้มค่า ซ่อมต่อ vs เปลี่ยนแอร์ใหม่: ' + cur.acCode,
        contextData: {
          acCode: cur.acCode, brand: cur.brand, model: cur.model, building: cur.building, room: cur.room,
          btu: cur.btu, ageYears: ev.age, inverterType: cur.inverterType, refrigerant: cur.refrigerant,
          pastRepairCount: ev.repairCount, pastRepairTotalBaht: ev.histRepairCost,
          repairCostNowBaht: ev.repairNow, newUnitCapexBaht: ev.newCapex,
          currentElecBahtYr: ev.curElecYr, newElecBahtYr: ev.newElecYr,
          elecSaveBahtYr: ev.elecSaveYr, co2SaveKgYr: ev.co2SaveYr,
          lcc5YrRepairBaht: ev.lcc5Repair, lcc5YrReplaceBaht: ev.lcc5Replace,
          diff5YrBaht: ev.diff5Yr, paybackYears: Number(ev.paybackYears.toFixed(2)),
          preliminaryVerdict: ev.verdictText
        }
      }
    }).then(function (res) {
      AC_COST_EVAL.aiText = (res && res.ok && res.data && res.data.hasAi && res.data.text) ? res.data.text : buildAcCostEvalAutoText(ev);
      toast(res && res.data && res.data.hasAi ? '✨ AI วิเคราะห์และร่างความเห็นเรียบร้อย ✓' : '✅ สร้างความเห็นประเมินจากสูตรคำนวณจริงเรียบร้อย');
    }).catch(function () {
      AC_COST_EVAL.aiText = buildAcCostEvalAutoText(ev);
    }).finally(function () {
      AC_COST_EVAL.aiLoading = false;
      renderAcShell();
    });
  };
  function buildAcCostEvalPrintHtml() {
    var assets = (AC_STATE.data && AC_STATE.data.assets) || [];
    var cur = assets.filter(function (x) { return x.acCode === AC_COST_EVAL.acCode; })[0];
    if (!cur) return '';
    var ev = acCalcRepairVsReplace(cur, AC_COST_EVAL.repairCostNow, AC_COST_EVAL.newUnitCost, AC_COST_EVAL.savePct);
    var org = (typeof A !== 'undefined' && A && A.settings && A.settings.ORG_NAME) || 'คณะอุตสาหกรรมเกษตร';
    var txt = AC_COST_EVAL.aiText || buildAcCostEvalAutoText(ev);
    return '<div style="font-family:Sarabun,sans-serif;color:#0f172a">' +
      '<div style="text-align:right;font-size:11.5px;color:#475569">แบบประเมินความคุ้มค่าเครื่องปรับอากาศ • Green Office</div>' +
      '<h2 style="text-align:center;margin:4px 0">รายงานประเมินความคุ้มค่าการซ่อมบำรุงเทียบกับการเปลี่ยนเครื่องปรับอากาศใหม่</h2>' +
      '<div style="text-align:center;font-size:14px;font-weight:700;margin-bottom:12px">' + esc(org) + ' มหาวิทยาลัยเกษตรศาสตร์</div>' +
      '<table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:12px">' +
        '<tr><th style="width:24%;background:#f1f5f9">รหัสเครื่อง / ครุภัณฑ์</th><td><b>' + esc(cur.acCode) + '</b>' + (cur.assetNo ? ' (' + esc(cur.assetNo) + ')' : '') + '</td><th style="width:22%;background:#f1f5f9">อาคาร / ห้อง</th><td>' + esc(cur.building || '-') + ' ' + esc(cur.room || '') + '</td></tr>' +
        '<tr><th style="background:#f1f5f9">ยี่ห้อ / รุ่น / ขนาด</th><td>' + esc(cur.brand || '-') + ' ' + esc(cur.model || '') + ' (' + esc(cur.btu || '-') + ' BTU)</td><th style="background:#f1f5f9">ระบบ / อายุ / น้ำยา</th><td>' + esc(cur.inverterType || '-') + ' • อายุ ' + (ev.age != null ? ev.age + ' ปี' : '-') + ' • ' + esc(cur.refrigerant || '-') + '</td></tr>' +
        '<tr><th style="background:#f1f5f9">ประวัติซ่อมสะสม</th><td>' + ev.repairCount + ' ครั้ง (' + ev.histRepairCost.toLocaleString() + ' บาท)</td><th style="background:#f1f5f9">ผลสรุปเบื้องต้น</th><td><b>' + esc(ev.verdictText) + '</b></td></tr>' +
      '</table>' +
      '<table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:12px"><thead><tr style="background:#f1f5f9"><th>รายการเปรียบเทียบ (ระยะเวลา 5 ปี)</th><th style="text-align:right">ทางเลือกที่ 1: ซ่อมใช้งานต่อ</th><th style="text-align:right">ทางเลือกที่ 2: เปลี่ยน Inverter ใหม่</th></tr></thead><tbody>' +
        '<tr><td>งบลงทุน / ค่าซ่อมรอบนี้</td><td style="text-align:right">' + ev.repairNow.toLocaleString() + ' บาท</td><td style="text-align:right">' + ev.newCapex.toLocaleString() + ' บาท</td></tr>' +
        '<tr><td>ประมาณการค่าไฟต่อปี</td><td style="text-align:right">' + ev.curElecYr.toLocaleString() + ' บาท/ปี</td><td style="text-align:right">' + ev.newElecYr.toLocaleString() + ' บาท/ปี (ประหยัด ' + ev.elecSaveYr.toLocaleString() + ' บ./ปี)</td></tr>' +
        '<tr><td><b>ต้นทุนรวมตลอด 5 ปี (5-Year LCC)</b></td><td style="text-align:right;color:#b91c1c"><b>' + ev.lcc5Repair.toLocaleString() + ' บาท</b></td><td style="text-align:right;color:#15803d"><b>' + ev.lcc5Replace.toLocaleString() + ' บาท</b></td></tr>' +
        '<tr><td>ระยะเวลาคืนทุน / ลดคาร์บอน</td><td colspan="2" style="text-align:center"><b>คืนทุนประมาณ ' + (ev.paybackYears < 30 ? ev.paybackYears.toFixed(1) + ' ปี' : '> 10 ปี') + ' • ลดก๊าซเรือนกระจก ' + ev.co2SaveYr.toLocaleString() + ' kgCO₂e/ปี</b></td></tr>' +
      '</tbody></table>' +
      '<div style="border:1.5px solid #334155;border-radius:8px;padding:10px 14px;background:#f8fafc;white-space:pre-line;font-size:13px;line-height:1.65"><b>ความเห็นทางวิชาการและข้อเสนอแนะ:</b>\n' + esc(txt) + '</div>' +
      '<table style="width:100%;border:0;margin-top:28px;font-size:13px"><tr><td style="border:0;text-align:center;width:50%">ลงชื่อ.............................................ผู้ประเมิน<br>(.............................................)</td><td style="border:0;text-align:center;width:50%">ลงชื่อ.............................................ผู้อนุมัติ<br>(.............................................)</td></tr></table>' +
    '</div>';
  }
  window.printAcCostEvalPdf = function () {
    var w = window.open('', '_blank', 'width=960,height=840');
    if (!w) return toast('กรุณาอนุญาต Pop-up เพื่อพิมพ์ PDF');
    w.document.write('<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>ประเมินซ่อม-เปลี่ยนแอร์</title><link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700;800&display=swap" rel="stylesheet"><style>body{font-family:Sarabun,sans-serif;margin:10mm}table{border-collapse:collapse}th,td{border:1px solid #334155;padding:5px 7px}@media print{@page{size:A4 portrait;margin:9mm}body{margin:0}}</style></head><body>' + buildAcCostEvalPrintHtml() + '</body></html>');
    w.document.close();
    setTimeout(function () { try { w.focus(); w.print(); } catch (e) {} }, 400);
  };
  window.exportAcCostEvalWord = function () {
    var doc = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><style>body{font-family:Sarabun,sans-serif}table{border-collapse:collapse;width:100%}th,td{border:1px solid #334155;padding:5px}</style></head><body>' + buildAcCostEvalPrintHtml() + '</body></html>';
    downloadBlob('AC_Repair_vs_Replace_' + (AC_COST_EVAL.acCode || 'eval') + '.doc', 'application/msword;charset=utf-8;', doc);
  };

  /* ==========================================================================
     9. รายงานแอร์ 4 รูปแบบ (Dropdown) + ตัวเลือก AI เขียนสรุปรายงาน
     ========================================================================== */
  var AC_REP_STATE = { mode: 'std', building: '', status: '', onlyPhoto: false, includeAi: false, aiText: '', aiLoading: false, showEditor: false };

  function buildAcReportDataObj() {
    var d = AC_STATE.data || { assets: [], activities: [] };
    var org = (typeof A !== 'undefined' && A && A.settings && A.settings.ORG_NAME) || 'คณะอุตสาหกรรมเกษตร';
    var assets = (d.assets || []).filter(function (a) {
      if (AC_REP_STATE.building && a.building !== AC_REP_STATE.building) return false;
      if (AC_REP_STATE.status && a.status !== AC_REP_STATE.status) return false;
      if (AC_REP_STATE.mode === 'photo' && AC_REP_STATE.onlyPhoto) {
        if (!a.photoUrl && !a.nameplateUrl) return false;
      }
      return true;
    });
    var acts = (d.activities || []).filter(function (act) {
      if (!AC_REP_STATE.building) return true;
      return assets.some(function (a) { return a.acCode === act.acCode; });
    });
    var invCnt = 0, r22Cnt = 0, oldCnt = 0, repStatCnt = 0, totCostYr = 0, totCo2Yr = 0, photoCnt = 0;
    var byBuild = {};
    assets.forEach(function (a) {
      var m = acCalcMetrics(a);
      var ag = acAgeYears(a.installYear, a.assetNo);
      var isInv = String(a.inverterType || '').toLowerCase() === 'inverter';
      var isR22 = String(a.refrigerant || '').toUpperCase().indexOf('22') >= 0;
      if (isInv) invCnt++;
      if (isR22) r22Cnt++;
      if (ag != null && ag >= 10) oldCnt++;
      if (a.status === 'รอซ่อม' || a.status === 'ชำรุด' || a.status === 'พบปัญหา') repStatCnt++;
      if (a.photoUrl || a.nameplateUrl) photoCnt++;
      totCostYr += (m.costYear || 0);
      totCo2Yr += (m.kgCo2Year || 0);
      var bn = a.building || 'ไม่ระบุอาคาร';
      if (!byBuild[bn]) byBuild[bn] = { name: bn, total: 0, inv: 0, r22: 0, old: 0, costYr: 0 };
      byBuild[bn].total++;
      if (isInv) byBuild[bn].inv++;
      if (isR22) byBuild[bn].r22++;
      if (ag != null && ag >= 10) byBuild[bn].old++;
      byBuild[bn].costYr += (m.costYear || 0);
    });
    var opsCount = { PM: 0, CLEAN: 0, REPAIR: 0, REPLACE: 0 }, opsCost = { PM: 0, CLEAN: 0, REPAIR: 0, REPLACE: 0 };
    var totalOpsCost = 0;
    acts.forEach(function (x) {
      var t = x.actType || 'PM';
      if (opsCount[t] === undefined) { opsCount[t] = 0; opsCost[t] = 0; }
      opsCount[t]++;
      var cb = parseFloat(x.costBaht) || 0;
      opsCost[t] += cb;
      totalOpsCost += cb;
    });
    var scope = (AC_REP_STATE.building || 'ทุกอาคาร') + (AC_REP_STATE.status ? ' • สถานะ: ' + AC_REP_STATE.status : '');
    var aiBox = (AC_REP_STATE.includeAi && AC_REP_STATE.aiText.trim())
      ? '<div style="margin-top:12px;border:1.5px solid #7c3aed;background:#faf5ff;border-radius:10px;padding:10px 14px;page-break-inside:avoid"><div style="font-size:13px;font-weight:800;color:#5b21b6;margin-bottom:4px">✨ บทสรุปวิเคราะห์และข้อเสนอแนะ (AI / ผู้รับผิดชอบ)</div><div style="font-size:12.5px;line-height:1.65;white-space:pre-line">' + esc(AC_REP_STATE.aiText) + '</div></div>'
      : '';
    var sig = '<table style="width:100%;border:0;margin-top:24px;font-size:13px;page-break-inside:avoid"><tr><td style="border:0;text-align:center;width:50%">ลงชื่อ.............................................ผู้จัดทำรายงาน<br>(.............................................)</td><td style="border:0;text-align:center;width:50%">ลงชื่อ.............................................ผู้รับรอง<br>(.............................................)</td></tr></table>';
    var html = '';

    if (AC_REP_STATE.mode === 'summary') {
      var invPct = assets.length ? Math.round((invCnt / assets.length) * 100) : 0;
      var bRows = Object.keys(byBuild).map(function (k, i) {
        var b = byBuild[k];
        return '<tr style="' + (i % 2 ? 'background:#fafafa' : '') + '"><td style="font-weight:700">' + esc(b.name) + '</td><td style="text-align:center;font-weight:700">' + b.total + '</td><td style="text-align:center;color:#065f46">' + b.inv + '</td><td style="text-align:center;color:' + (b.r22 ? '#dc2626' : '#64748b') + '">' + b.r22 + '</td><td style="text-align:center;color:' + (b.old ? '#d97706' : '#64748b') + '">' + b.old + '</td><td style="text-align:right">' + Math.round(b.costYr).toLocaleString() + ' บ.</td></tr>';
      }).join('');
      html = '<div style="font-family:Sarabun,sans-serif;color:#0f172a">' +
        '<div style="text-align:right;font-size:11.5px;color:#475569">รายงานสรุปภาพรวมผู้บริหาร • Green Office</div>' +
        '<h2 style="text-align:center;margin:4px 0">รายงานสรุปภาพรวมเครื่องปรับอากาศและพลังงานไฟฟ้า</h2>' +
        '<div style="text-align:center;font-size:14px;font-weight:700;margin-bottom:10px">' + esc(org) + ' • ขอบเขต: ' + esc(scope) + '</div>' +
        '<table style="width:100%;border-collapse:collapse;margin-bottom:12px"><tr>' +
          '<td style="text-align:center;background:#f8fafc;padding:8px"><div style="font-size:11px">ทั้งหมด</div><div style="font-size:20px;font-weight:900">' + assets.length + '</div><div style="font-size:11px">เครื่อง</div></td>' +
          '<td style="text-align:center;background:#f0fdf4;padding:8px"><div style="font-size:11px">Inverter</div><div style="font-size:20px;font-weight:900;color:#15803d">' + invPct + '%</div><div style="font-size:11px">' + invCnt + ' เครื่อง</div></td>' +
          '<td style="text-align:center;background:#fef2f2;padding:8px"><div style="font-size:11px">อายุ ≥ 10 ปี / R-22</div><div style="font-size:20px;font-weight:900;color:#dc2626">' + oldCnt + ' / ' + r22Cnt + '</div><div style="font-size:11px">เครื่องเสี่ยง</div></td>' +
          '<td style="text-align:center;background:#eff6ff;padding:8px"><div style="font-size:11px">ค่าไฟประมาณการ/ปี</div><div style="font-size:18px;font-weight:900;color:#1d4ed8">' + Math.round(totCostYr).toLocaleString() + '</div><div style="font-size:11px">บาท/ปี</div></td>' +
          '<td style="text-align:center;background:#f0fdfa;padding:8px"><div style="font-size:11px">ก๊าซเรือนกระจก</div><div style="font-size:18px;font-weight:900;color:#0f766e">' + (totCo2Yr / 1000).toFixed(1) + '</div><div style="font-size:11px">tCO₂e/ปี</div></td>' +
        '</tr></table>' +
        '<div style="font-size:13.5px;font-weight:800;margin:8px 0 4px">สรุปจำนวนและค่าไฟประมาณการแยกตามอาคาร</div>' +
        '<table style="width:100%;border-collapse:collapse;font-size:12.5px"><thead><tr style="background:#f1f5f9"><th>อาคาร</th><th>ทั้งหมด</th><th>Inverter</th><th>น้ำยา R-22</th><th>อายุ ≥ 10 ปี</th><th>ค่าไฟประมาณการ/ปี</th></tr></thead><tbody>' + (bRows || '<tr><td colspan="6" style="text-align:center">ไม่มีข้อมูล</td></tr>') + '</tbody></table>' +
        aiBox + sig + '</div>';
    } else if (AC_REP_STATE.mode === 'ops') {
      html = '<div style="font-family:Sarabun,sans-serif;color:#0f172a">' +
        '<div style="text-align:right;font-size:11.5px;color:#475569">รายงานสรุปผลการดำเนินการ • Green Office</div>' +
        '<h2 style="text-align:center;margin:4px 0">รายงานสรุปผลการดำเนินการบำรุงรักษา ล้าง ซ่อม และเปลี่ยนเครื่องปรับอากาศ</h2>' +
        '<div style="text-align:center;font-size:14px;font-weight:700;margin-bottom:10px">' + esc(org) + ' • ขอบเขต: ' + esc(scope) + '</div>' +
        '<table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:12px"><thead><tr style="background:#f1f5f9"><th>ประเภทการดำเนินการ</th><th style="text-align:center">จำนวนครั้ง</th><th style="text-align:right">ค่าใช้จ่ายรวม (บาท)</th></tr></thead><tbody>' +
          '<tr><td>🧼 ล้างแอร์ (CLEAN)</td><td style="text-align:center;font-weight:700">' + opsCount.CLEAN + '</td><td style="text-align:right">' + Math.round(opsCost.CLEAN).toLocaleString() + '</td></tr>' +
          '<tr><td>🔍 บำรุงรักษาเชิงป้องกัน (PM)</td><td style="text-align:center;font-weight:700">' + opsCount.PM + '</td><td style="text-align:right">' + Math.round(opsCost.PM).toLocaleString() + '</td></tr>' +
          '<tr><td>🔧 ซ่อมบำรุง (REPAIR)</td><td style="text-align:center;font-weight:700;color:#b91c1c">' + opsCount.REPAIR + '</td><td style="text-align:right;color:#b91c1c">' + Math.round(opsCost.REPAIR).toLocaleString() + '</td></tr>' +
          '<tr><td>♻️ เปลี่ยนเครื่องใหม่ (REPLACE)</td><td style="text-align:center;font-weight:700;color:#15803d">' + opsCount.REPLACE + '</td><td style="text-align:right;color:#15803d">' + Math.round(opsCost.REPLACE).toLocaleString() + '</td></tr>' +
          '<tr style="background:#f8fafc;font-weight:800"><td>รวมการดำเนินการทั้งหมด</td><td style="text-align:center">' + acts.length + ' ครั้ง</td><td style="text-align:right">' + Math.round(totalOpsCost).toLocaleString() + ' บาท</td></tr>' +
        '</tbody></table>' +
        '<div style="font-size:13.5px;font-weight:800;margin:8px 0 4px">รายการดำเนินการล่าสุด (สูงสุด 30 รายการ)</div>' +
        '<table style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr style="background:#f1f5f9"><th>วันที่</th><th>รหัสแอร์</th><th>ประเภท</th><th>รายละเอียด / ช่าง</th><th>สถานะ</th><th style="text-align:right">ค่าใช้จ่าย (บ.)</th></tr></thead><tbody>' +
        (acts.length ? acts.slice(0, 30).map(function (x) {
          return '<tr><td style="white-space:nowrap">' + esc(x.actDate || '-') + '</td><td style="font-weight:700">' + esc(x.acCode || '-') + '</td><td style="text-align:center">' + esc(x.actType || '-') + '</td><td>' + esc(x.detail || x.summary || '-') + (x.vendorTech ? ' (' + esc(x.vendorTech) + ')' : '') + '</td><td style="text-align:center">' + esc(x.status || '-') + '</td><td style="text-align:right">' + (parseFloat(x.costBaht) ? Math.round(parseFloat(x.costBaht)).toLocaleString() : '-') + '</td></tr>';
        }).join('') : '<tr><td colspan="6" style="text-align:center;padding:14px">ยังไม่มีประวัติการดำเนินการ</td></tr>') +
        '</tbody></table>' + aiBox + sig + '</div>';
    } else if (AC_REP_STATE.mode === 'photo') {
      var cards = assets.map(function (a, i) {
        var phs = [];
        if (a.photoUrl) phs.push({ lbl: 'ภาพตัวเครื่อง', url: a.photoUrl });
        if (a.nameplateUrl) phs.push({ lbl: 'ป้าย Nameplate', url: a.nameplateUrl });
        var m = acCalcMetrics(a);
        return '<div style="border:1.5px solid #334155;border-radius:10px;padding:10px 12px;margin-bottom:10px;page-break-inside:avoid">' +
          '<div style="display:flex;justify-content:space-between;border-bottom:1px solid #e2e8f0;padding-bottom:5px;margin-bottom:6px">' +
            '<div><b>' + (i + 1) + '. ' + esc(a.acCode) + '</b> — ' + esc(a.building || '-') + ' ' + esc(a.room || '') + '</div>' +
            '<span style="font-weight:800;font-size:12px;color:' + (a.status === 'ใช้งานปกติ' ? '#065f46' : '#b91c1c') + '">' + esc(a.status || 'ใช้งานปกติ') + '</span>' +
          '</div>' +
          '<div style="font-size:12px;color:#334155"><b>ยี่ห้อ/รุ่น:</b> ' + esc(a.brand || '-') + ' ' + esc(a.model || '') + ' • <b>ขนาด:</b> ' + esc(a.btu || '-') + ' BTU • <b>ระบบ:</b> ' + esc(a.inverterType || '-') + ' • <b>น้ำยา:</b> ' + esc(a.refrigerant || '-') + ' • <b>ค่าไฟประมาณ:</b> ' + Math.round(m.costYear || 0).toLocaleString() + ' บ./ปี</div>' +
          (phs.length
            ? '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px">' + phs.map(function (p) {
                return '<a href="' + esc(p.url) + '" target="_blank" style="display:block;border:1px solid #cbd5e1;border-radius:8px;overflow:hidden;width:185px;text-decoration:none;color:#334155"><img src="' + esc(p.url) + '" style="width:185px;height:132px;object-fit:cover;display:block" loading="lazy"><div style="font-size:11px;text-align:center;padding:3px;background:#f8fafc;font-weight:700">' + p.lbl + '</div></a>';
              }).join('') + '</div>'
            : '<div style="margin-top:8px;padding:10px;border:1.5px dashed #cbd5e1;border-radius:8px;text-align:center;color:#94a3b8;font-size:12px">📷 ยังไม่มีภาพถ่ายประกอบของเครื่องนี้</div>') +
        '</div>';
      }).join('');
      html = '<div style="font-family:Sarabun,sans-serif;color:#0f172a"><div style="text-align:right;font-size:11.5px;color:#475569">รายงานภาพถ่ายเครื่องปรับอากาศ • Green Office</div><h2 style="text-align:center;margin:4px 0">รายงานภาพถ่ายหลักฐานและทะเบียนเครื่องปรับอากาศ</h2><div style="text-align:center;font-size:13.5px;font-weight:700;margin-bottom:10px">' + esc(org) + ' • ' + esc(scope) + ' (ทั้งหมด ' + assets.length + ' เครื่อง • มีภาพถ่าย ' + photoCnt + ' เครื่อง)</div>' + (cards || '<div style="text-align:center;padding:20px">ไม่พบรายการ</div>') + aiBox + sig + '</div>';
    } else {
      html = '<div style="font-family:Sarabun,sans-serif;color:#0f172a"><div style="text-align:right;font-size:11.5px;color:#475569">ทะเบียนเครื่องปรับอากาศ • Green Office</div><h2 style="text-align:center;margin:4px 0">รายงานทะเบียนเครื่องปรับอากาศมาตรฐาน</h2><div style="text-align:center;font-size:13.5px;font-weight:700;margin-bottom:10px">' + esc(org) + ' • ' + esc(scope) + ' (' + assets.length + ' เครื่อง)</div>' +
        '<table style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr style="background:#f1f5f9"><th>ลำดับ</th><th>รหัสแอร์</th><th>อาคาร / ห้อง</th><th>ยี่ห้อ / รุ่น</th><th>BTU</th><th>ระบบ</th><th>น้ำยา</th><th>อายุ(ปี)</th><th>ค่าไฟ/ปี(บ.)</th><th>สถานะ</th></tr></thead><tbody>' +
        (assets.length ? assets.map(function (a, i) {
          var m = acCalcMetrics(a), ag = acAgeYears(a.installYear, a.assetNo);
          return '<tr style="' + (i % 2 ? 'background:#fafafa' : '') + '"><td style="text-align:center">' + (i + 1) + '</td><td style="font-weight:700">' + esc(a.acCode) + '</td><td>' + esc(a.building || '-') + ' ' + esc(a.room || '') + '</td><td>' + esc(a.brand || '-') + ' ' + esc(a.model || '') + '</td><td style="text-align:right">' + (a.btu ? Number(a.btu).toLocaleString() : '-') + '</td><td style="text-align:center">' + esc(a.inverterType || '-') + '</td><td style="text-align:center">' + esc(a.refrigerant || '-') + '</td><td style="text-align:center">' + (ag != null ? ag : '-') + '</td><td style="text-align:right">' + Math.round(m.costYear || 0).toLocaleString() + '</td><td style="text-align:center">' + esc(a.status || '-') + '</td></tr>';
        }).join('') : '<tr><td colspan="10" style="text-align:center;padding:16px">ไม่พบรายการ</td></tr>') +
        '</tbody></table>' + aiBox + sig + '</div>';
    }
    return { html: html, assets: assets, acts: acts, scope: scope, invCnt: invCnt, r22Cnt: r22Cnt, oldCnt: oldCnt, repStatCnt: repStatCnt, totCostYr: totCostYr, totCo2Yr: totCo2Yr, opsCount: opsCount, totalOpsCost: totalOpsCost };
  }

  function renderAcReportsHub() {
    var d = AC_STATE.data || { assets: [] };
    var blds = [];
    (d.assets || []).forEach(function (a) { if (a.building && blds.indexOf(a.building) < 0) blds.push(a.building); });
    blds.sort();
    var rep = buildAcReportDataObj();
    return '<div class="card" style="margin-bottom:14px">' +
      '<div class="sec-title"><h3>📊 รายงานเครื่องปรับอากาศ (4 รูปแบบ + AI เขียนสรุป)</h3></div>' +
      '<div class="row wrap" style="gap:10px;background:#f8fafc;padding:12px;border-radius:14px;border:1px solid #e2e8f0;margin-bottom:10px;align-items:center">' +
        '<label style="font-size:13.5px;font-weight:800">รูปแบบรายงาน: ' +
          '<select class="input" style="width:auto;min-width:255px;padding:6px 10px;font-weight:700;border-color:#0284c7;background:#f0f9ff;color:#0c4a6e" onchange="AC_REP_STATE_SET(\'mode\',this.value)">' +
            '<option value="std"' + (AC_REP_STATE.mode === 'std' ? ' selected' : '') + '>📋 แบบตารางทะเบียนแอร์มาตรฐาน</option>' +
            '<option value="photo"' + (AC_REP_STATE.mode === 'photo' ? ' selected' : '') + '>📸 แบบรายงานพร้อมรูปถ่ายเครื่องปรับอากาศ</option>' +
            '<option value="summary"' + (AC_REP_STATE.mode === 'summary' ? ' selected' : '') + '>📊 แบบรายงานสรุปภาพรวมผู้บริหาร</option>' +
            '<option value="ops"' + (AC_REP_STATE.mode === 'ops' ? ' selected' : '') + '>📑 แบบรายงานสรุปผลการดำเนินการ (PM/ล้าง/ซ่อม)</option>' +
          '</select>' +
        '</label>' +
        (AC_REP_STATE.mode === 'photo' ? '<label style="display:inline-flex;align-items:center;gap:5px;font-size:13px;font-weight:700;color:#0f766e;background:#f0fdfa;border:1px solid #99f6e4;padding:5px 10px;border-radius:10px;cursor:pointer"><input type="checkbox"' + (AC_REP_STATE.onlyPhoto ? ' checked' : '') + ' onchange="AC_REP_STATE_SET(\'onlyPhoto\',this.checked)"> เฉพาะที่มีรูปถ่าย</label>' : '') +
        '<label style="font-size:13px;font-weight:700">อาคาร: <select class="input" style="width:auto;padding:6px 10px" onchange="AC_REP_STATE_SET(\'building\',this.value)"><option value="">ทุกอาคาร</option>' + blds.map(function (b) { return '<option value="' + esc(b) + '"' + (AC_REP_STATE.building === b ? ' selected' : '') + '>' + esc(b) + '</option>'; }).join('') + '</select></label>' +
        '<label style="font-size:13px;font-weight:700">สถานะ: <select class="input" style="width:auto;padding:6px 10px" onchange="AC_REP_STATE_SET(\'status\',this.value)"><option value="">ทุกสถานะ</option><option value="ใช้งานปกติ"' + (AC_REP_STATE.status === 'ใช้งานปกติ' ? ' selected' : '') + '>ใช้งานปกติ</option><option value="รอซ่อม"' + (AC_REP_STATE.status === 'รอซ่อม' ? ' selected' : '') + '>รอซ่อม</option><option value="ชำรุด"' + (AC_REP_STATE.status === 'ชำรุด' ? ' selected' : '') + '>ชำรุด</option></select></label>' +
      '</div>' +
      '<div style="background:#f5f3ff;border:1px solid #ddd6fe;border-radius:12px;padding:10px 12px;margin-bottom:10px">' +
        '<div class="row wrap" style="gap:8px;align-items:center;justify-content:space-between">' +
          '<div class="row wrap" style="gap:8px;align-items:center">' +
            '<button type="button" class="btn sm" style="background:linear-gradient(135deg,#7c3aed,#2563eb);color:#fff;border:0" onclick="generateAcAiReportText()">' + (AC_REP_STATE.aiLoading ? '⏳ AI กำลังเขียนสรุป...' : '✨ ให้ AI เขียนสรุปรายงาน') + '</button>' +
            '<label style="display:inline-flex;align-items:center;gap:5px;font-size:13px;font-weight:700;color:#4c1d95;cursor:pointer"><input type="checkbox"' + (AC_REP_STATE.includeAi ? ' checked' : '') + ' onchange="AC_REP_STATE_SET(\'includeAi\',this.checked)"> แนบบทสรุป AI ลงในรายงาน</label>' +
          '</div>' +
          '<button type="button" class="btn sm light" onclick="AC_REP_STATE_SET(\'showEditor\',!AC_REP_STATE.showEditor)">✏️ แก้ไขข้อความสรุป</button>' +
        '</div>' +
        (AC_REP_STATE.showEditor ? '<textarea class="input" rows="5" style="width:100%;margin-top:8px;font-size:13px;line-height:1.6" oninput="AC_REP_STATE.aiText=this.value">' + esc(AC_REP_STATE.aiText) + '</textarea>' : '') +
      '</div>' +
      '<div class="row wrap" style="gap:8px">' +
        '<button type="button" class="btn sm blue" onclick="printAcCustomReportPdf()">🖨️ พิมพ์ / บันทึก PDF</button>' +
        '<button type="button" class="btn sm light" onclick="exportAcCustomReportWord()">📝 ดาวน์โหลด Word (.doc)</button>' +
      '</div>' +
    '</div>' +
    '<div class="card" style="overflow-x:auto"><style>.ac-rep-preview table{border-collapse:collapse} .ac-rep-preview th,.ac-rep-preview td{border:1px solid #334155;padding:5px 6px}</style><div class="ac-rep-preview">' + rep.html + '</div></div>';
  }

  window.AC_REP_STATE_SET = function (k, v) { AC_REP_STATE[k] = v; renderAcShell(); };
  window.generateAcAiReportText = function () {
    var r = buildAcReportDataObj();
    AC_REP_STATE.aiLoading = true; AC_REP_STATE.showEditor = true;
    renderAcShell();
    var fallbackTxt = [
      '1. ภาพรวมเครื่องปรับอากาศ (' + r.scope + '): มีจำนวนทั้งหมด ' + r.assets.length + ' เครื่อง เป็นระบบ Inverter ' + r.invCnt + ' เครื่อง, น้ำยา R-22 จำนวน ' + r.r22Cnt + ' เครื่อง, อายุ ≥ 10 ปี จำนวน ' + r.oldCnt + ' เครื่อง ประมาณการค่าไฟรวม ' + Math.round(r.totCostYr).toLocaleString() + ' บาท/ปี (ก๊าซเรือนกระจก ' + (r.totCo2Yr / 1000).toFixed(1) + ' tCO2e/ปี)',
      '2. ผลการดำเนินการบำรุงรักษา: บันทึกงานรวม ' + r.acts.length + ' ครั้ง (ล้าง ' + r.opsCount.CLEAN + ' • PM ' + r.opsCount.PM + ' • ซ่อม ' + r.opsCount.REPAIR + ' • เปลี่ยน ' + r.opsCount.REPLACE + ') ค่าใช้จ่ายรวม ' + Math.round(r.totalOpsCost).toLocaleString() + ' บาท',
      '3. ข้อเสนอแนะตามเกณฑ์ Green Office: วางแผนล้างแอร์ตามรอบทุก 6 เดือน ตั้งอุณหภูมิ 25°C และจัดลำดับเปลี่ยนเครื่องเก่าอายุ ≥ 10 ปี หรือใช้น้ำยา R-22 เป็นระบบ Inverter เบอร์ 5 เพื่อลดค่าไฟและลดคาร์บอนในระยะยาว'
    ].join('\n');
    callApi('aiWriteCustomReport', {
      pin: PIN,
      payload: {
        reportType: AC_REP_STATE.mode === 'ops' ? 'ac_ops' : 'ac_summary',
        title: 'รายงานเครื่องปรับอากาศ (' + r.scope + ')',
        contextData: {
          scope: r.scope, totalUnits: r.assets.length, inverterUnits: r.invCnt, r22Units: r.r22Cnt,
          age10PlusUnits: r.oldCnt, repairStatusUnits: r.repStatCnt,
          estElecBahtYr: Math.round(r.totCostYr), estCo2TonYr: Number((r.totCo2Yr / 1000).toFixed(2)),
          opsCount: r.opsCount, totalOpsCostBaht: Math.round(r.totalOpsCost)
        }
      }
    }).then(function (res) {
      AC_REP_STATE.aiText = (res && res.ok && res.data && res.data.hasAi && res.data.text) ? res.data.text : fallbackTxt;
      AC_REP_STATE.includeAi = true;
      toast(res && res.data && res.data.hasAi ? '✨ สร้างบทสรุปด้วย Gemini AI เรียบร้อย ✓' : '✅ สร้างบทสรุปอัตโนมัติจากข้อมูลจริงเรียบร้อย');
    }).catch(function () {
      AC_REP_STATE.aiText = fallbackTxt; AC_REP_STATE.includeAi = true;
    }).finally(function () {
      AC_REP_STATE.aiLoading = false; renderAcShell();
    });
  };
  window.printAcCustomReportPdf = function () {
    var r = buildAcReportDataObj();
    var w = window.open('', '_blank', 'width=980,height=840');
    if (!w) return toast('กรุณาอนุญาต Pop-up เพื่อพิมพ์ PDF');
    w.document.write('<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>รายงานเครื่องปรับอากาศ</title><link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700;800&display=swap" rel="stylesheet"><style>body{font-family:Sarabun,sans-serif;margin:10mm;color:#0f172a}table{border-collapse:collapse}th,td{border:1px solid #334155;padding:4px 6px}@media print{@page{size:A4 portrait;margin:9mm}body{margin:0}}</style></head><body>' + r.html + '</body></html>');
    w.document.close();
    setTimeout(function () { try { w.focus(); w.print(); } catch (e) {} }, 420);
  };
  window.exportAcCustomReportWord = function () {
    var r = buildAcReportDataObj();
    var doc = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><style>body{font-family:Sarabun,sans-serif}table{border-collapse:collapse;width:100%}th,td{border:1px solid #334155;padding:5px}</style></head><body>' + r.html + '</body></html>';
    downloadBlob('AC_Report_' + AC_REP_STATE.mode + '.doc', 'application/msword;charset=utf-8;', doc);
  };
})();
