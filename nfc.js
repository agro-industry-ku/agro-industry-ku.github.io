/* ==========================================================================
 * ระบบจัดการ NFC Tag (Web NFC Writer / Reader & NFC Tools Fallback)
 * ใช้คู่กับสติกเกอร์ NFC (แนะนำ Anti-Metal NTAG215 สำหรับถังดับเพลิง/ตัวเครื่องเหล็ก)
 * รองรับ: เขียนลงสติกเกอร์ผ่าน Chrome บน Android, ทดสอบอ่าน NFC,
 *       เขียนต่อเนื่องยกชุด, และคัดลอก URL ไปเขียนด้วยแอป NFC Tools บน iPhone
 * ========================================================================== */
(function () {
  'use strict';

  var NFC_WRITTEN_KEY = 'go_nfc_written_v1';

  function hasWebNfc() {
    return typeof window !== 'undefined' && 'NDEFReader' in window && window.isSecureContext;
  }
  function byteLenUtf8(str) {
    try {
      if (window.TextEncoder) return new TextEncoder().encode(String(str || '')).length;
    } catch (e) {}
    return unescape(encodeURIComponent(String(str || ''))).length;
  }
  function loadWrittenMap() {
    try { return JSON.parse(localStorage.getItem(NFC_WRITTEN_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function markWritten(id, url) {
    if (!id) return;
    try {
      var m = loadWrittenMap();
      m[id] = { url: url, at: new Date().toLocaleString('th-TH') };
      localStorage.setItem(NFC_WRITTEN_KEY, JSON.stringify(m));
    } catch (e) {}
  }

  function showModal(html) {
    if (typeof document !== 'undefined' && document.getElementById('mBody')) {
      document.getElementById('mBody').innerHTML = html;
      document.getElementById('mBg').classList.remove('hidden');
    }
  }

  window.nfcByteHintHtml = function (url) {
    var bytes = byteLenUtf8(url) + 12; // เผื่อ NDEF header overhead ~12 bytes
    var chipNote = bytes <= 137
      ? '✅ ใช้ได้กับ <b>NTAG213</b> (144 B) และ <b>NTAG215</b> (504 B)'
      : (bytes <= 492
        ? '⚠️ ยาว ' + bytes + ' bytes — ต้องใช้ <b>NTAG215</b> (504 B) หรือ NTAG216 เท่านั้น (NTAG213 จุไม่พอ)'
        : '🚨 ยาวเกิน 492 bytes — ควรใช้รูปย่อคำหรือใช้สแกน QR แทน');
    return '<div style="font-size:12px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:7px 10px;margin:8px 0;color:#334155">' +
      'ขนาดข้อมูล URL: <b>~' + bytes + ' bytes</b> • ' + chipNote +
    '</div>';
  };

  function withNfcViaParam(u) {
    var s = String(u || '').trim();
    if (!s || /form=SOS|[?&]sos=/i.test(s)) return s;
    s = s.replace(/([?&])via=[^&]*&?/gi, '$1').replace(/[?&]$/, '');
    return s + (s.indexOf('?') >= 0 ? '&' : '?') + 'via=nfc';
  }

  /* ---------- 1. เขียน URL ลง NFC 1 จุด ---------- */
  window.openNfcTagModal = function (opts) {
    opts = opts || {};
    var url = withNfcViaParam(opts.url || '');
    var title = opts.title || 'เขียนสติกเกอร์ NFC';
    var subtitle = opts.subtitle || '';
    var itemId = opts.itemId || '';
    if (!url) return toast('ไม่พบลิงก์สำหรับเขียนลง NFC');

    var written = loadWrittenMap()[itemId];
    var webOk = hasWebNfc();
    var h = '<div style="padding-right:26px">' +
        '<h2 style="margin:0 0 4px;color:#0f766e;font-size:19px">📶 ' + esc(title) + '</h2>' +
        (subtitle ? '<div class="muted" style="font-size:13px;margin-bottom:8px">' + esc(subtitle) + '</div>' : '') +
      '</div>' +
      (written ? '<div style="background:#dcfce7;border:1px solid #86efac;color:#065f46;border-radius:10px;padding:7px 10px;font-size:12.5px;font-weight:700;margin-bottom:8px">✅ เคยเขียนลง NFC แล้วเมื่อ ' + esc(written.at) + '</div>' : '') +
      '<div style="background:#f0f9ff;border:1.5px solid #bae6fd;border-radius:14px;padding:12px;margin-bottom:10px">' +
        '<div style="font-weight:800;font-size:13.5px;color:#0369a1;margin-bottom:4px">🔗 ลิงก์ (URL) ที่จะบันทึกในแผ่นสติกเกอร์ NFC:</div>' +
        '<input id="nfcTargetUrl" class="input" readonly value="' + esc(url) + '" style="font-size:12.5px;padding:8px 10px;background:#fff;color:#0f172a">' +
        window.nfcByteHintHtml(url) +
        '<div class="row wrap" style="gap:8px;margin-top:6px">' +
          '<button type="button" class="btn sm blue" onclick="writeWebNfcNow(document.getElementById(\'nfcTargetUrl\').value,\'' + esc(itemId) + '\')">📶 แตะ NFC เพื่อเขียนทันที (Android)</button>' +
          '<button type="button" class="btn sm light" onclick="testReadWebNfcNow()">🔍 ทดสอบอ่าน NFC</button>' +
          '<button type="button" class="btn sm" style="background:#0f766e" onclick="copyNfcUrlNow(document.getElementById(\'nfcTargetUrl\').value)">📋 คัดลอกลิงก์</button>' +
        '</div>' +
        '<div id="nfcStatusBox" style="margin-top:10px;font-size:13px;font-weight:700;padding:8px 10px;border-radius:10px;background:#fff;border:1px dashed #94a3b8;color:#475569">' +
          (webOk ? 'พร้อมเขียน: กดปุ่ม <b>📶 แตะ NFC เพื่อเขียนทันที</b> แล้วนำสติกเกอร์มาแตะด้านหลังมือถือ' : 'ℹ️ เบราว์เซอร์นี้ไม่รองรับการเขียน Web NFC โดยตรง (เช่น iPhone/คอมพิวเตอร์) — ให้คัดลอกลิงก์ด้านบนไปเขียนด้วยแอป <b>NFC Tools</b> ในมือถือแทนครับ') +
        '</div>' +
      '</div>' +
      '<div style="background:#fffbeb;border:1px solid #fde68a;border-radius:12px;padding:10px 12px;font-size:12.5px;color:#78350f;line-height:1.6">' +
        '<b>💡 คำแนะนำหน้างาน (สำคัญ):</b><br>' +
        '• <b>ถังดับเพลิง / เครื่องแอร์โลหะ:</b> ใช้สติกเกอร์ชนิด <b>Anti-Metal NTAG215</b> หรือแปะหลังป้ายพลาสติกคล้องคอถัง<br>' +
        '• <b>วิธีเขียนบน iPhone / เครื่องทั่วไป:</b> โหลดแอปฟรี <b>NFC Tools</b> ➔ เลือก Write ➔ Add a record ➔ <b>URL / URI</b> ➔ วางลิงก์ที่คัดลอก ➔ กด Write แล้วแตะสติกเกอร์' +
      '</div>';
    showModal(h);
  };

  window.copyNfcUrlNow = function (u) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(u).then(function () { toast('📋 คัดลอกลิงก์สำหรับเขียน NFC แล้ว'); });
    } else {
      prompt('คัดลอกลิงก์:', u);
    }
  };

  window.writeWebNfcNow = function (url, itemId, onDone) {
    if (!hasWebNfc()) {
      return toast('⚠️ ต้องใช้ Chrome บน Android (ผ่าน HTTPS) เพื่อเขียน NFC จากเว็บโดยตรง — แนะนำคัดลอกลิงก์ไปเขียนในแอป NFC Tools ครับ', 6000);
    }
    var stBox = document.getElementById('nfcStatusBox');
    var setSt = function (msg, bg, col) {
      if (stBox) {
        stBox.innerHTML = msg;
        if (bg) stBox.style.background = bg;
        if (col) stBox.style.color = col;
      }
    };
    setSt('⏳ กรุณานำสติกเกอร์ NFC มาแตะค้างไว้ด้านหลังโทรศัพท์ (1–2 วินาที)...', '#e0f2fe', '#0369a1');
    try {
      var ndef = new NDEFReader();
      ndef.write({ records: [{ recordType: 'url', data: url }] }).then(function () {
        markWritten(itemId, url);
        setSt('✅ เขียนลิงก์ลงสติกเกอร์ NFC สำเร็จแล้ว! (' + (itemId || 'OK') + ')', '#dcfce7', '#065f46');
        toast('✅ เขียนสติกเกอร์ NFC สำเร็จแล้ว!', 4000);
        if (typeof onDone === 'function') onDone();
      }).catch(function (err) {
        setSt('❌ เขียนไม่สำเร็จ: ' + esc(err && err.message ? err.message : err) + ' (ลองแตะใหม่หรือตรวจว่าชิปไม่ถูกล็อก)', '#fee2e2', '#b91c1c');
      });
    } catch (e) {
      setSt('❌ ไม่สามารถเปิดตัวเขียน NFC: ' + esc(e && e.message ? e.message : e), '#fee2e2', '#b91c1c');
    }
  };

  window.testReadWebNfcNow = function () {
    if (!hasWebNfc()) return toast('ใช้ Chrome บน Android (HTTPS) เพื่อทดสอบอ่าน NFC ครับ', 5000);
    var stBox = document.getElementById('nfcStatusBox');
    if (stBox) {
      stBox.style.background = '#fef3c7';
      stBox.style.color = '#92400e';
      stBox.innerHTML = '📡 กำลังรอสแกนอ่าน... นำสติกเกอร์ NFC มาแตะด้านหลังโทรศัพท์ได้เลย';
    }
    try {
      var ndef = new NDEFReader();
      ndef.scan().then(function () {
        ndef.onreading = function (ev) {
          var dec = new TextDecoder();
          var foundUrls = [];
          (ev.message && ev.message.records || []).forEach(function (rec) {
            if (rec.recordType === 'url' || rec.recordType === 'text') {
              foundUrls.push(dec.decode(rec.data));
            }
          });
          var txt = foundUrls.join(' | ') || '(ไม่พบข้อความ/URL ในแผ่น)';
          if (stBox) {
            stBox.style.background = '#ecfdf5';
            stBox.style.color = '#065f46';
            stBox.innerHTML = '🔍 อ่านได้จากสติกเกอร์:<br><code style="word-break:break-all">' + esc(txt) + '</code>';
          }
          toast('🔍 อ่าน NFC สำเร็จ');
        };
      }).catch(function (e) {
        if (stBox) stBox.innerHTML = '❌ อ่านไม่สำเร็จ: ' + esc(e);
      });
    } catch (e) {
      toast('เปิดตัวอ่าน NFC ไม่สำเร็จ: ' + e);
    }
  };

  /* ---------- 2. ศูนย์เขียนสติกเกอร์ NFC ยกชุด (Batch Writer) ---------- */
  window.openBatchNfcModal = function (defaultCat) {
    var cat = defaultCat || ((typeof FIRE_KIND !== 'undefined' && CUR_VIEW === 'fire') ? FIRE_KIND : 'FIRE');
    var getItemsForCat = function (c) {
      var base = (typeof inspectorBaseUrl === 'function') ? inspectorBaseUrl() : '';
      if (c === 'AC') {
        var acs = (window.AC_STATE && AC_STATE.data && AC_STATE.data.assets) || [];
        return acs.map(function (a) {
          return {
            id: a.acCode,
            label: a.acCode + ' • ' + (a.name || a.room || ''),
            url: withNfcViaParam(base + '?form=AC&ac=' + encodeURIComponent(a.acCode))
          };
        });
      }
      var store = (typeof FIRE_STORE !== 'undefined' && FIRE_STORE[c]) || (typeof FIRE !== 'undefined' && c === FIRE_KIND ? FIRE : null);
      var cfg = (typeof FIRE_CFG !== 'undefined' && FIRE_CFG[c]) || { listKey: 'exts', qrParam: 'form=FIRE&ext=' };
      var list = (store && (store[cfg.listKey] || store.exts || store.cabs || store.exits)) || [];
      return list.map(function (e) {
        return {
          id: e.id,
          label: e.id + ' • ' + (e.floor || '') + ' ' + (e.location || ''),
          url: withNfcViaParam(base + '?' + cfg.qrParam + encodeURIComponent(e.id))
        };
      });
    };

    window._batchNfcGetItems = getItemsForCat;
    var h = '<div style="padding-right:26px">' +
        '<h2 style="margin:0 0 4px;color:#0f766e;font-size:19px">📶 ศูนย์เขียนสติกเกอร์ NFC ยกชุด (ต่อเนื่องหลายจุด)</h2>' +
        '<div class="muted" style="font-size:13px;margin-bottom:10px">เลือกรายการทีละจุด แล้วแตะสติกเกอร์ NFC ด้านหลังมือถือ Chrome (Android) เพื่อเขียนรวดเดียว</div>' +
      '</div>' +
      '<div class="row wrap" style="gap:6px;margin-bottom:10px">' +
        ['FIRE', 'FHC', 'EXIT', 'AC'].map(function (c) {
          var lbl = c === 'FIRE' ? '🧯 ถังดับเพลิง' : (c === 'FHC' ? '🚒 ตู้ FHC' : (c === 'EXIT' ? '🚪 ป้าย EXIT' : '❄️ แอร์'));
          return '<button type="button" class="btn sm ' + (c === cat ? 'blue' : 'light') + '" onclick="openBatchNfcModal(\'' + c + '\')">' + lbl + '</button>';
        }).join('') +
      '</div>' +
      '<div id="nfcStatusBox" style="margin-bottom:10px;font-size:13px;font-weight:700;padding:8px 12px;border-radius:12px;background:#f0f9ff;border:1px solid #bae6fd;color:#0369a1">' +
        (hasWebNfc() ? '✅ พร้อมใช้งาน Web NFC — กดปุ่ม <b>📶 เขียน</b> ด้านขวาของรายการ แล้วแตะแผ่นสติกเกอร์' : 'ℹ️ เปิดหน้านี้ด้วย <b>Chrome บน Android</b> เพื่อแตะเขียนโดยตรง (หรือกดคัดลอกลิงก์ไปเขียนในแอป NFC Tools บน iPhone)') +
      '</div>' +
      '<div id="batchNfcListBox" class="scroll" style="max-height:52vh"></div>';
    showModal(h);
    renderBatchNfcRows(cat);
  };

  window.renderBatchNfcRows = function (cat) {
    var box = document.getElementById('batchNfcListBox');
    if (!box || !window._batchNfcGetItems) return;
    var items = window._batchNfcGetItems(cat);
    var wMap = loadWrittenMap();
    if (!items.length) {
      box.innerHTML = '<div class="muted center" style="padding:26px">ยังไม่มีข้อมูลในหมวดนี้ (ลองเปิดแท็บของหมวดนั้นก่อนเพื่อโหลดรายการ)</div>';
      return;
    }
    box.innerHTML = '<table class="tb" style="font-size:12.5px"><thead><tr><th>รหัส / จุดติดตั้ง</th><th>สถานะ NFC</th><th>เขียน / คัดลอก</th></tr></thead><tbody>' +
      items.map(function (it) {
        var done = wMap[it.id];
        return '<tr>' +
          '<td><b>' + esc(it.label) + '</b><div class="muted" style="font-size:11px;word-break:break-all">' + esc(it.url) + '</div></td>' +
          '<td style="white-space:nowrap">' + (done ? '<span class="badge b-verified">✓ เขียนแล้ว</span>' : '<span class="badge b-pending">ยังไม่เขียน</span>') + '</td>' +
          '<td style="white-space:nowrap">' +
            '<button type="button" class="btn sm blue" onclick="writeWebNfcNow(\'' + esc(it.url) + '\',\'' + esc(it.id) + '\',function(){renderBatchNfcRows(\'' + cat + '\')})">📶 เขียน</button> ' +
            '<button type="button" class="btn sm light" onclick="copyNfcUrlNow(\'' + esc(it.url) + '\')">📋</button>' +
          '</td></tr>';
      }).join('') + '</tbody></table>';
  };

  /* ---------- 3. อ่าน NFC จากแอปมือถือ (index.html) ---------- */
  window.startMobNfcScan = function (onFoundUrl) {
    if (!hasWebNfc()) {
      return toast('💡 บน iPhone หรือเบราว์เซอร์นี้ สามารถเอาหัวมือถือไปแตะสติกเกอร์ NFC จากหน้าจอปกติได้เลย (ไม่ต้องเปิดกล้อง) เพื่อเปิดจุดตรวจอัตโนมัติครับ', 6500);
    }
    toast('📶 นำด้านหลังมือถือไปแตะที่สติกเกอร์ NFC ได้เลย...', 5000);
    try {
      var ndef = new NDEFReader();
      ndef.scan().then(function () {
        ndef.onreading = function (ev) {
          var dec = new TextDecoder();
          var val = '';
          (ev.message && ev.message.records || []).forEach(function (rec) {
            if (!val && (rec.recordType === 'url' || rec.recordType === 'text')) {
              val = dec.decode(rec.data);
            }
          });
          if (val && typeof onFoundUrl === 'function') {
            onFoundUrl(val);
          } else {
            toast('ไม่พบลิงก์ในแผ่น NFC นี้');
          }
        };
      }).catch(function (e) {
        toast('เปิด NFC ไม่สำเร็จ: ' + e, 5000);
      });
    } catch (e) {
      toast('ไม่สามารถใช้งาน NFC: ' + e, 5000);
    }
  };
})();
