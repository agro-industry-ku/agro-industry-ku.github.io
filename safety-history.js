/* ==========================================================================
 * ระบบประวัติซ่อม / เติมสาร / ทดแทน / เปลี่ยนอุปกรณ์ความปลอดภัยรายตัว
 * รองรับ: ถังดับเพลิง (FIRE), ตู้ดับเพลิง (FHC), ป้ายทางออกฉุกเฉิน (EXIT)
 * ========================================================================== */
(function () {
  'use strict';

  var SRV_TYPES = {
    REFILL: { key: 'REFILL', label: '🧪 เติมสารเคมี / อัดแรงดัน / ทดสอบถัง', short: 'เติมสาร/อัดแรงดัน', bg: '#dcfce7', color: '#065f46' },
    TEMP_REPLACE: { key: 'TEMP_REPLACE', label: '🔁 นำอุปกรณ์มาทดแทนชั่วคราว (ระหว่างส่งเติม/ซ่อม)', short: 'ทดแทนชั่วคราว', bg: '#fef3c7', color: '#92400e' },
    REPAIR: { key: 'REPAIR', label: '🔧 ซ่อมบำรุง / เปลี่ยนอะไหล่ (เกจ์/สลัก/สาย/แบต/หลอด)', short: 'ซ่อม/เปลี่ยนอะไหล่', bg: '#ffedd5', color: '#9a3412' },
    NEW_REPLACE: { key: 'NEW_REPLACE', label: '🆕 เปลี่ยนอุปกรณ์ตัวใหม่ / ทดแทนถาวร', short: 'เปลี่ยนอุปกรณ์ใหม่', bg: '#dbeafe', color: '#1d4ed8' }
  };

  var HIST_STATE = window.SAFETY_HIST_STATE = {
    kind: 'FIRE',
    itemId: '',
    tab: 'timeline', // timeline | service | inspect
    services: [],
    inspections: []
  };

  function srvMeta(tp) {
    return SRV_TYPES[String(tp || 'REPAIR').toUpperCase()] || SRV_TYPES.REPAIR;
  }
  function srvBadge(tp) {
    var m = srvMeta(tp);
    return '<span class="badge" style="background:' + m.bg + ';color:' + m.color + '">' + esc(m.short) + '</span>';
  }
  function readFilePayload(file, cb) {
    if (!file) return cb(null);
    var isImg = /^image\//i.test(file.type || '');
    if (!isImg && file.size > 8 * 1024 * 1024) return toast('ไฟล์ขนาดใหญ่เกิน 8 MB กรุณาย่อไฟล์ก่อนอัปโหลดครับ', 5500);
    var r = new FileReader();
    r.onload = function (ev) {
      var dataUrl = ev.target.result;
      if (isImg && file.size > 1100000) {
        var im = new Image();
        im.onload = function () {
          var maxW = 1400, sc = im.width > maxW ? (maxW / im.width) : 1;
          var cv = document.createElement('canvas');
          cv.width = Math.round(im.width * sc);
          cv.height = Math.round(im.height * sc);
          cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
          cb({ fileData: cv.toDataURL('image/jpeg', 0.85), fileName: file.name.replace(/\.[^.]+$/, '') + '.jpg' });
        };
        im.onerror = function () { cb({ fileData: dataUrl, fileName: file.name }); };
        im.src = dataUrl;
      } else {
        cb({ fileData: dataUrl, fileName: file.name });
      }
    };
    r.readAsDataURL(file);
  }

  window.openSafetyHistoryModal = function (itemId, optKind, defaultTab) {
    var hit = findFireItem(itemId, optKind);
    if (!hit) return toast('ไม่พบข้อมูลอุปกรณ์ ' + itemId);
    HIST_STATE.kind = hit.kind;
    HIST_STATE.itemId = hit.e.id;
    HIST_STATE.tab = defaultTab || 'timeline';

    loading(true, 'กำลังดึงประวัติตรวจและประวัติซ่อมของ ' + hit.e.id + '...');
    callApi('getSafetyServiceLogs', { pin: PIN, kind: hit.kind, itemId: hit.e.id }).then(function (r) {
      loading(false);
      HIST_STATE.services = (r && r.services) || [];
      HIST_STATE.inspections = (r && r.inspections) || [];
      renderSafetyHistoryModal();
    }).catch(function (err) {
      loading(false);
      // fallback ใช้ inspections ที่โหลดอยู่แล้วในเครื่องกรณี GAS ยังไม่อัปเดต
      HIST_STATE.services = [];
      HIST_STATE.inspections = ((hit.store && hit.store.inspections) || []).filter(function (x) {
        return fireInspItemId(x, hit.cfg) === hit.e.id;
      });
      renderSafetyHistoryModal();
      toast('หมายเหตุ: ยังไม่ได้เชื่อมต่อประวัติซ่อมบน Google Apps Script (' + err + ')', 5000);
    });
  };

  window.setSafetyHistoryTab = function (tab) {
    HIST_STATE.tab = tab;
    renderSafetyHistoryModal();
  };

  function renderSafetyHistoryModal() {
    var hit = findFireItem(HIST_STATE.itemId, HIST_STATE.kind);
    if (!hit) return;
    var e = hit.e, cfg = hit.cfg, k = hit.kind;
    var srvs = HIST_STATE.services || [];
    var insps = HIST_STATE.inspections || [];
    var totalCost = srvs.reduce(function (sum, x) { return sum + (parseFloat(x.costBaht) || 0); }, 0);
    var tab = HIST_STATE.tab || 'timeline';

    var bodyHtml = '';
    if (tab === 'service') {
      bodyHtml = srvs.length
        ? '<div class="scroll" style="max-height:48vh"><table class="tb" style="font-size:12.5px"><thead><tr>' +
            '<th>วันที่</th><th>ประเภทงาน</th><th>รายละเอียด / อะไหล่ / ทดแทน</th><th>บริษัท / ช่าง</th><th>ครบกำหนดใหม่ / สถานะ</th><th>ค่าใช้จ่าย</th><th>จัดการ</th>' +
          '</tr></thead><tbody>' +
          srvs.map(function (s) {
            return '<tr>' +
              '<td style="white-space:nowrap"><b>' + esc(thaiDate(s.serviceDate)) + '</b><div class="muted" style="font-size:11px">' + esc(s.id) + '</div></td>' +
              '<td>' + srvBadge(s.serviceType) + (s.replacementCode ? '<div style="font-size:11.5px;margin-top:3px">🔁 รหัสทดแทน/ใหม่: <b>' + esc(s.replacementCode) + '</b></div>' : '') + '</td>' +
              '<td>' + esc(s.detail || '-') + (s.proofUrl ? '<div><a href="' + esc(s.proofUrl) + '" target="_blank" style="font-size:11.5px;color:#0284c7;font-weight:700">📎 ดูหลักฐานแนบ</a></div>' : '') + '</td>' +
              '<td>' + esc(s.vendor || '-') + '</td>' +
              '<td>' + (s.newDueDate ? ('<div>ครบกำหนดใหม่: <b>' + esc(thaiDate(s.newDueDate)) + '</b></div>') : '') + (s.resultStatus ? fireBadge(s.resultStatus) : '-') + '</td>' +
              '<td style="text-align:right;white-space:nowrap">' + (s.costBaht ? Number(s.costBaht).toLocaleString('th-TH') + ' ฿' : '-') + '</td>' +
              '<td style="white-space:nowrap">' +
                '<button type="button" class="btn sm light" onclick="openSafetyServiceForm(\'' + esc(e.id) + '\',\'' + k + '\',\'' + esc(s.id) + '\')">✏️</button> ' +
                '<button type="button" class="btn sm" style="background:#fee2e2;color:#b91c1c" onclick="delSafetyServiceItem(\'' + esc(s.id) + '\')">🗑️</button>' +
              '</td></tr>';
          }).join('') + '</tbody></table></div>'
        : '<div class="muted center" style="padding:30px 12px">ยังไม่มีประวัติการซ่อม / เติมสาร / ทดแทน / เปลี่ยน สำหรับ ' + esc(e.id) + '<br><button type="button" class="btn sm orange" style="margin-top:10px" onclick="openSafetyServiceForm(\'' + esc(e.id) + '\',\'' + k + '\')">+ บันทึกซ่อม / เติม / ทดแทนรายการแรก</button></div>';
    } else if (tab === 'inspect') {
      bodyHtml = insps.length
        ? '<div class="scroll" style="max-height:48vh"><table class="tb" style="font-size:12.5px"><thead><tr>' +
            '<th>เดือน</th><th>วันที่ตรวจจริง</th><th>ผู้ตรวจ</th>' + cfg.colShort.map(function (c) { return '<th style="text-align:center">' + esc(c) + '</th>'; }).join('') + '<th>ผลตรวจ</th><th>หมายเหตุ / หลักฐาน</th>' +
          '</tr></thead><tbody>' +
          insps.map(function (r) {
            var pUrls = parsePhotoUrls(r.photoUrl);
            return '<tr>' +
              '<td style="white-space:nowrap"><b>' + esc(r.monthKey) + '</b></td>' +
              '<td style="white-space:nowrap">' + esc(thaiDate(r.inspectDate)) + '</td>' +
              '<td>' + esc(r.inspector || '-') + '</td>' +
              cfg.cols.map(function (ck) {
                var ok = r[ck] === 'ปกติ';
                return '<td style="text-align:center;font-weight:800;color:' + (ok ? '#065f46' : '#dc2626') + '">' + (ok ? '✓' : '✗') + '</td>';
              }).join('') +
              '<td>' + fireBadge(r.result) + '</td>' +
              '<td>' + esc(r.note || '-') +
                (r.aiNote ? '<div style="font-size:11px;color:#0369a1">🤖 ' + esc(r.aiNote.replace(/^AI:\s*/, '')) + '</div>' : '') +
                (pUrls.length ? '<div style="margin-top:3px">' + pUrls.map(function (u, idx) { return '<a href="' + esc(u) + '" target="_blank" style="font-size:11.5px;margin-right:6px">📸 รูป' + (pUrls.length > 1 ? (idx + 1) : '') + '</a>'; }).join('') + '</div>' : '') +
              '</td></tr>';
          }).join('') + '</tbody></table></div>'
        : '<div class="muted center" style="padding:30px">ยังไม่มีประวัติการตรวจรายเดือนสำหรับ ' + esc(e.id) + '</div>';
    } else {
      // Combined Timeline (Service + Monthly Inspection)
      var events = [];
      srvs.forEach(function (s) {
        events.push({ kind: 'SRV', date: s.serviceDate || '', sortKey: (s.serviceDate || '') + '|' + (s.createdAt || ''), item: s });
      });
      insps.forEach(function (r) {
        events.push({ kind: 'INSP', date: r.inspectDate || '', sortKey: (r.inspectDate || '') + '|' + (r.submittedAt || ''), item: r });
      });
      events.sort(function (a, b) { return String(b.sortKey).localeCompare(String(a.sortKey)); });

      bodyHtml = events.length
        ? '<div class="scroll" style="max-height:48vh">' + events.map(function (ev) {
          if (ev.kind === 'SRV') {
            var s = ev.item, m = srvMeta(s.serviceType);
            return '<div style="border:1.5px solid #fdba74;background:#fff7ed;border-radius:14px;padding:10px 12px;margin-bottom:8px">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">' +
                '<div>' + srvBadge(s.serviceType) + ' <b>' + esc(thaiDate(s.serviceDate)) + '</b>' +
                (s.replacementCode ? ' • <span style="color:#b45309;font-weight:800">🔁 ตัวทดแทน/ใหม่: ' + esc(s.replacementCode) + '</span>' : '') + '</div>' +
                '<div class="row wrap" style="gap:5px">' +
                  (s.resultStatus ? fireBadge(s.resultStatus) : '') +
                  '<button type="button" class="btn sm light" style="padding:2px 8px;font-size:11.5px" onclick="openSafetyServiceForm(\'' + esc(e.id) + '\',\'' + k + '\',\'' + esc(s.id) + '\')">✏️</button>' +
                '</div>' +
              '</div>' +
              '<div style="font-size:13px;color:#0f172a;margin-top:4px">' + esc(s.detail || '-') + '</div>' +
              '<div class="muted" style="font-size:12px;margin-top:3px">' +
                (s.vendor ? '🏢 ' + esc(s.vendor) + ' • ' : '') +
                (s.newDueDate ? '📅 ครบกำหนดใหม่: <b>' + esc(thaiDate(s.newDueDate)) + '</b> • ' : '') +
                (s.costBaht ? '💰 ' + Number(s.costBaht).toLocaleString('th-TH') + ' บาท • ' : '') +
                (s.proofUrl ? '<a href="' + esc(s.proofUrl) + '" target="_blank" style="color:#0284c7;font-weight:700">📎 หลักฐาน</a>' : '') +
              '</div>' +
            '</div>';
          } else {
            var r = ev.item, pUrls = parsePhotoUrls(r.photoUrl), iss = fireIssueSummary(r, cfg);
            var isBad = r.result !== 'พร้อมใช้';
            return '<div style="border:1.5px solid ' + (isBad ? '#fecaca;background:#fef2f2' : '#bbf7d0;background:#f0fdf4') + ';border-radius:14px;padding:10px 12px;margin-bottom:8px">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">' +
                '<div><span class="badge b-locked">📋 ตรวจประจำเดือน</span> <b>' + esc(thaiDate(r.inspectDate)) + '</b> <span class="muted" style="font-size:12px">(รอบ ' + esc(r.monthKey) + ')</span></div>' +
                fireBadge(r.result) +
              '</div>' +
              '<div style="font-size:12.5px;margin-top:4px">ผู้ตรวจ: <b>' + esc(r.inspector || '-') + '</b> • ' +
                cfg.cols.map(function (ck, idx) { return esc(cfg.colShort[idx]) + ':' + (r[ck] === 'ปกติ' ? '✓' : '✗'); }).join(' | ') +
              '</div>' +
              (iss ? '<div style="font-size:12px;color:#b91c1c;font-weight:700;margin-top:2px">⚠️ ' + esc(iss) + '</div>' : '') +
              (pUrls.length ? '<div style="margin-top:4px">' + pUrls.map(function (u, idx) { return '<a href="' + esc(u) + '" target="_blank" style="font-size:12px;margin-right:8px">📸 ดูรูปหลักฐาน' + (pUrls.length > 1 ? ' #' + (idx + 1) : '') + '</a>'; }).join('') + '</div>' : '') +
            '</div>';
          }
        }).join('') + '</div>'
        : '<div class="muted center" style="padding:30px">ยังไม่มีประวัติการตรวจหรือซ่อมบำรุงสำหรับ ' + esc(e.id) + '</div>';
    }

    var h = '<div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:10px;padding-right:26px;margin-bottom:10px">' +
        '<div>' +
          '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
            '<span style="background:#0f766e;color:#fff;font-weight:800;font-size:14px;padding:3px 11px;border-radius:999px">' + cfg.icon + ' ' + esc(e.id) + '</span>' +
            fireBadge(e.status) +
          '</div>' +
          '<h2 style="margin:6px 0 2px;font-size:19px;color:#0f172a">📜 ประวัติการตรวจเช็ค ซ่อม เติมสาร และทดแทนรายตัว</h2>' +
          '<div class="muted" style="font-size:13px">' + esc(e.type) + ' (' + esc(fireItemSize(e)) + ') • <b>' + esc(fireBName(e.buildingId)) + ' ' + esc(e.floor) + '</b> — ' + esc(e.location) + ' • ครบกำหนดบริการ: <b>' + esc(thaiDate(e.dueDate)) + '</b></div>' +
        '</div>' +
        '<div class="row wrap" style="gap:6px">' +
          '<button type="button" class="btn sm orange" onclick="openSafetyServiceForm(\'' + esc(e.id) + '\',\'' + k + '\')">+ บันทึกซ่อม / เติม / ทดแทน</button>' +
          '<button type="button" class="btn sm blue" onclick="printSafetyItemHistory()">🖨️ PDF</button>' +
          '<button type="button" class="btn sm light" onclick="exportSafetyItemHistoryExcel()">📊 Excel</button>' +
        '</div>' +
      '</div>' +
      '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:12px">' +
        '<div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;padding:8px 10px;text-align:center"><div style="font-size:12px;color:#15803d;font-weight:700">📋 ตรวจประจำเดือน</div><div style="font-size:20px;font-weight:800;color:#065f46">' + insps.length + ' ครั้ง</div></div>' +
        '<div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:12px;padding:8px 10px;text-align:center"><div style="font-size:12px;color:#c2410c;font-weight:700">🔧 ซ่อม / เติม / ทดแทน</div><div style="font-size:20px;font-weight:800;color:#9a3412">' + srvs.length + ' ครั้ง</div></div>' +
        '<div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;padding:8px 10px;text-align:center"><div style="font-size:12px;color:#1d4ed8;font-weight:700">💰 ค่าซ่อมบำรุงสะสม</div><div style="font-size:20px;font-weight:800;color:#1e40af">' + totalCost.toLocaleString('th-TH') + ' ฿</div></div>' +
      '</div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">' +
        '<button type="button" class="btn sm ' + (tab === 'timeline' ? 'blue' : 'light') + '" onclick="setSafetyHistoryTab(\'timeline\')">📜 Timeline รวม (' + (srvs.length + insps.length) + ')</button>' +
        '<button type="button" class="btn sm ' + (tab === 'service' ? 'blue' : 'light') + '" onclick="setSafetyHistoryTab(\'service\')">🔧 ประวัติซ่อม / เติม / ทดแทน / เปลี่ยน (' + srvs.length + ')</button>' +
        '<button type="button" class="btn sm ' + (tab === 'inspect' ? 'blue' : 'light') + '" onclick="setSafetyHistoryTab(\'inspect\')">📋 ประวัติตรวจรายเดือน (' + insps.length + ')</button>' +
      '</div>' +
      bodyHtml;

    document.getElementById('mBody').innerHTML = h;
    document.getElementById('mBg').classList.remove('hidden');
  }

  window.openSafetyServiceForm = function (itemId, optKind, serviceId) {
    var hit = findFireItem(itemId, optKind);
    if (!hit) return toast('ไม่พบข้อมูลอุปกรณ์');
    var e = hit.e, k = hit.kind, cfg = hit.cfg;
    var s = serviceId ? (HIST_STATE.services || []).filter(function (x) { return x.id === serviceId; })[0] : null;
    window._safetySrvProof = null;
    var todayStr = (hit.store && hit.store.today) || ymd(new Date());
    var defType = s ? s.serviceType : (e.status === 'แจ้งซ่อม' ? 'REPAIR' : 'REFILL');

    var h = '<div style="display:flex;justify-content:space-between;align-items:center;padding-right:26px;margin-bottom:10px">' +
        '<h2 style="margin:0;color:var(--em9);font-size:19px">' + (s ? '✏️ แก้ไขประวัติซ่อม / เติม / ทดแทน' : '🔧 บันทึกประวัติซ่อม / เติมสาร / ทดแทน / เปลี่ยน') + ' • ' + esc(e.id) + '</h2>' +
        '<button type="button" class="btn sm light" onclick="openSafetyHistoryModal(\'' + esc(e.id) + '\',\'' + k + '\')">‹ ดูประวัติรวม</button>' +
      '</div>' +
      '<input type="hidden" id="srvEditId" value="' + esc(s ? s.id : '') + '">' +
      '<div class="grid2" style="gap:10px">' +
        '<label class="field"><span>ประเภทการดำเนินการ *</span><select id="srvType" class="input" onchange="onSafetySrvTypeChange()">' +
          Object.keys(SRV_TYPES).map(function (tk) {
            return '<option value="' + tk + '"' + (defType === tk ? ' selected' : '') + '>' + esc(SRV_TYPES[tk].label) + '</option>';
          }).join('') +
        '</select></label>' +
        '<label class="field"><span>วันที่ดำเนินการ *</span><input id="srvDate" type="date" class="input" value="' + esc(s ? s.serviceDate : todayStr) + '"></label>' +
        '<label class="field"><span>บริษัท / ผู้รับเหมา / ช่าง</span><input id="srvVendor" class="input" value="' + esc(s ? s.vendor : '') + '" placeholder="เช่น บริษัท ไฟร์เซฟตี้ จำกัด / ช่างประจำคณะ"></label>' +
        '<label class="field"><span>ค่าใช้จ่าย (บาท)</span><input id="srvCost" type="number" class="input" value="' + esc(s ? s.costBaht : '') + '" placeholder="0"></label>' +
        '<label class="field"><span>รหัสตัวทดแทน / รหัสใหม่ (กรณีทดแทนหรือเปลี่ยน)</span><input id="srvRepCode" class="input" value="' + esc(s ? s.replacementCode : '') + '" placeholder="เช่น FE-SPARE-01 หรือเลขถังสำรอง"></label>' +
        '<label class="field"><span>วันครบกำหนดบริการใหม่ <button type="button" class="btn sm light" style="padding:1px 7px;font-size:11px" onclick="addSrvDueYears(1)">+1 ปี</button> <button type="button" class="btn sm light" style="padding:1px 7px;font-size:11px" onclick="addSrvDueYears(5)">+5 ปี</button></span>' +
          '<input id="srvNewDue" type="date" class="input" value="' + esc(s ? s.newDueDate : '') + '"></label>' +
      '</div>' +
      '<label class="field"><span>รายละเอียดการซ่อม / เติมสาร / อะไหล่ที่เปลี่ยน *</span><textarea id="srvDetail" class="input" rows="2" placeholder="เช่น เติมผงเคมีแห้งและอัดแรงดันใหม่ / เปลี่ยนเกจ์วัดแรงดัน / วางถังสำรอง FE-SPARE-02 ชั่วคราว">' + esc(s ? s.detail : '') + '</textarea></label>' +
      '<div class="grid2" style="gap:10px">' +
        '<label class="field"><span>อัปเดตสถานะในทะเบียนหลังบันทึก</span><select id="srvResStatus" class="input">' +
          '<option value="พร้อมใช้"' + ((!s || s.resultStatus === 'พร้อมใช้') ? ' selected' : '') + '>✓ พร้อมใช้ (ปิดงานซ่อม/เติมเสร็จแล้ว)</option>' +
          '<option value="แจ้งซ่อม"' + (s && s.resultStatus === 'แจ้งซ่อม' ? ' selected' : '') + '>🔧 แจ้งซ่อม (อยู่ระหว่างรอดำเนินการ)</option>' +
          '<option value="รอตรวจ"' + (s && s.resultStatus === 'รอตรวจ' ? ' selected' : '') + '>⏳ รอตรวจ</option>' +
          '<option value=""' + (s && !s.resultStatus ? ' selected' : '') + '>— ไม่เปลี่ยนสถานะปัจจุบัน —</option>' +
        '</select></label>' +
        '<label class="field"><span>แนบภาพ / ใบรับรอง / ใบส่งซ่อม (ถ้ามี)</span>' +
          (s && s.proofUrl ? '<div style="font-size:11.5px;margin-bottom:3px"><a href="' + esc(s.proofUrl) + '" target="_blank">📎 ดูไฟล์เดิม</a></div>' : '') +
          '<input type="file" class="input" accept="image/*,.pdf" onchange="onSafetySrvProofChange(this)" style="padding:8px">' +
          '<div id="srvProofInfo" class="muted" style="font-size:11.5px"></div>' +
        '</label>' +
      '</div>' +
      '<div class="row wrap" style="justify-content:flex-end;margin-top:8px">' +
        '<button type="button" class="btn light" onclick="openSafetyHistoryModal(\'' + esc(e.id) + '\',\'' + k + '\')">ยกเลิก</button>' +
        '<button type="button" class="btn" onclick="submitSafetyServiceForm(\'' + esc(e.id) + '\',\'' + k + '\')">💾 บันทึกประวัติ</button>' +
      '</div>';

    document.getElementById('mBody').innerHTML = h;
    document.getElementById('mBg').classList.remove('hidden');
  };

  window.onSafetySrvTypeChange = function () {
    var t = document.getElementById('srvType').value;
    var st = document.getElementById('srvResStatus');
    if (t === 'TEMP_REPLACE' && st) st.value = 'พร้อมใช้';
  };
  window.addSrvDueYears = function (yrs) {
    var base = (document.getElementById('srvDate') && document.getElementById('srvDate').value) || ymd(new Date());
    var dt = new Date(base + 'T00:00:00');
    dt.setFullYear(dt.getFullYear() + Number(yrs));
    document.getElementById('srvNewDue').value = ymd(dt);
  };
  window.onSafetySrvProofChange = function (input) {
    var f = input.files && input.files[0];
    if (!f) { window._safetySrvProof = null; return; }
    readFilePayload(f, function (res) {
      window._safetySrvProof = res;
      var el = document.getElementById('srvProofInfo');
      if (el && res) el.innerHTML = '✅ พร้อมแนบไฟล์: <b>' + esc(res.fileName) + '</b>';
    });
  };
  window.submitSafetyServiceForm = function (itemId, optKind) {
    var obj = {
      id: document.getElementById('srvEditId').value,
      equipKind: optKind,
      equipId: itemId,
      serviceType: document.getElementById('srvType').value,
      serviceDate: document.getElementById('srvDate').value,
      vendor: document.getElementById('srvVendor').value.trim(),
      costBaht: document.getElementById('srvCost').value.trim(),
      replacementCode: document.getElementById('srvRepCode').value.trim(),
      newDueDate: document.getElementById('srvNewDue').value,
      detail: document.getElementById('srvDetail').value.trim(),
      resultStatus: document.getElementById('srvResStatus').value
    };
    if (!obj.detail) return toast('กรุณาระบุรายละเอียดการดำเนินการครับ');
    if (window._safetySrvProof) {
      obj.proofData = window._safetySrvProof.fileData;
      obj.proofFileName = window._safetySrvProof.fileName;
    }
    loading(true, 'กำลังบันทึกประวัติซ่อมบำรุง...');
    callApi('saveSafetyServiceLog', { pin: PIN, log: obj }).then(function () {
      loading(false);
      window._safetySrvProof = null;
      toast('บันทึกประวัติ ' + itemId + ' เรียบร้อย ✓');
      loadFire(function () {
        openSafetyHistoryModal(itemId, optKind, 'timeline');
      }, true);
    }).catch(fail);
  };
  window.delSafetyServiceItem = function (serviceId) {
    if (!confirm('ยืนยันลบรายการประวัติซ่อมบำรุงนี้?')) return;
    loading(true, 'กำลังลบ...');
    callApi('deleteSafetyServiceLog', { pin: PIN, serviceId: serviceId }).then(function () {
      loading(false);
      toast('ลบรายการแล้ว');
      openSafetyHistoryModal(HIST_STATE.itemId, HIST_STATE.kind, 'service');
    }).catch(fail);
  };

  function buildSafetyItemReportHtml() {
    var hit = findFireItem(HIST_STATE.itemId, HIST_STATE.kind);
    if (!hit) return '';
    var e = hit.e, cfg = hit.cfg;
    var org = (A && A.settings && A.settings.ORG_NAME) || 'คณะอุตสาหกรรมเกษตร';
    var srvs = HIST_STATE.services || [];
    var insps = HIST_STATE.inspections || [];

    var srvRows = srvs.length ? srvs.map(function (s, i) {
      return '<tr><td style="text-align:center">' + (i + 1) + '</td><td style="text-align:center">' + esc(thaiDate(s.serviceDate)) + '</td><td>' + esc(srvMeta(s.serviceType).short) + '</td><td>' + esc(s.detail) + (s.replacementCode ? ' (ทดแทน/ใหม่: ' + esc(s.replacementCode) + ')' : '') + '</td><td>' + esc(s.vendor || '-') + '</td><td style="text-align:center">' + esc(s.newDueDate ? thaiDate(s.newDueDate) : '-') + '</td><td style="text-align:right">' + esc(s.costBaht ? Number(s.costBaht).toLocaleString('th-TH') : '-') + '</td></tr>';
    }).join('') : '<tr><td colspan="7" style="text-align:center">ไม่มีประวัติซ่อม / เติมสาร / ทดแทน</td></tr>';

    var inspRows = insps.length ? insps.map(function (r, i) {
      return '<tr><td style="text-align:center">' + (i + 1) + '</td><td style="text-align:center">' + esc(thaiDate(r.inspectDate)) + '</td><td style="text-align:center">' + esc(r.monthKey) + '</td><td>' + esc(r.inspector) + '</td>' +
        cfg.cols.map(function (ck) { return '<td style="text-align:center">' + (r[ck] === 'ปกติ' ? '✓' : '✗') + '</td>'; }).join('') +
        '<td style="text-align:center;font-weight:700">' + esc(r.result) + '</td><td>' + esc(r.note || '-') + '</td></tr>';
    }).join('') : '<tr><td colspan="' + (6 + cfg.cols.length) + '" style="text-align:center">ไม่มีประวัติตรวจรายเดือน</td></tr>';

    return '<div class="paper" style="box-shadow:none;border:0;padding:8px 10px;font-family:Sarabun,sans-serif">' +
      '<div style="text-align:right;font-size:11.5px;font-weight:700;color:#475569">ประวัติอุปกรณ์รายตัว • สำนักงานสีเขียว (Green Office)</div>' +
      '<div style="text-align:center;margin:4px 0 10px"><div style="font-size:17px;font-weight:800">ทะเบียนประวัติการตรวจเช็คและซ่อมบำรุง' + esc(cfg.noun) + '</div>' +
      '<div style="font-size:14.5px;font-weight:700">' + esc(org) + ' มหาวิทยาลัยเกษตรศาสตร์</div></div>' +
      '<div style="border:1px solid #334155;border-radius:6px;padding:8px 10px;margin-bottom:10px;font-size:13px">' +
        '<b>รหัส:</b> ' + esc(e.id) + ' &nbsp;|&nbsp; <b>ประเภท:</b> ' + esc(e.type) + ' (' + esc(fireItemSize(e)) + ') &nbsp;|&nbsp; <b>สถานะ:</b> ' + esc(e.status) + '<br>' +
        '<b>ตำแหน่งติดตั้ง:</b> ' + esc(fireBName(e.buildingId) + ' ' + e.floor + ' • ' + e.location) + ' &nbsp;|&nbsp; <b>วันครบกำหนดบริการ:</b> ' + esc(thaiDate(e.dueDate)) +
      '</div>' +
      '<div style="font-weight:800;font-size:13.5px;margin:8px 0 4px">1. ประวัติการซ่อม เติมสาร ทดแทน และเปลี่ยนอุปกรณ์</div>' +
      '<table style="font-size:12px"><thead><tr><th>ลำดับ</th><th>วันที่</th><th>ประเภท</th><th>รายละเอียด / รหัสทดแทน</th><th>บริษัท/ช่าง</th><th>ครบกำหนดใหม่</th><th>ค่าใช้จ่าย (฿)</th></tr></thead><tbody>' + srvRows + '</tbody></table>' +
      '<div style="font-weight:800;font-size:13.5px;margin:12px 0 4px">2. ประวัติการตรวจเช็คประจำเดือน</div>' +
      '<table style="font-size:12px"><thead><tr><th>ลำดับ</th><th>วันที่ตรวจ</th><th>รอบเดือน</th><th>ผู้ตรวจ</th>' + cfg.colShort.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '<th>ผลสรุป</th><th>หมายเหตุ</th></tr></thead><tbody>' + inspRows + '</tbody></table>' +
    '</div>';
  }
  window.printSafetyItemHistory = function () {
    var html = buildSafetyItemReportHtml();
    if (html) openCleanPrint('ประวัติอุปกรณ์_' + HIST_STATE.itemId, html);
  };
  window.exportSafetyItemHistoryExcel = function () {
    var html = buildSafetyItemReportHtml();
    if (!html) return;
    var doc = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"><style>body{font-family:Sarabun,sans-serif}table{border-collapse:collapse}th,td{border:1px solid #334155;padding:5px}th{background:#f1f5f9}</style></head><body>' + html + '</body></html>';
    downloadBlob('History_' + HIST_STATE.itemId + '.xls', 'application/vnd.ms-excel;charset=utf-8;', doc);
    toast('📊 ดาวน์โหลดประวัติ ' + HIST_STATE.itemId + ' แล้ว');
  };
})();
