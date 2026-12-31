/* ตัวเชื่อม Google Sheets API + ตัววาดเอกสาร แบบฟอร์ม 5.4 (3) */
var THAI_M = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];

function esc(s){
  return String(s==null?'':s).replace(/[&<>"']/g,function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
  });
}
function thaiDate(ymd){
  if(!ymd) return '........................';
  var p=String(ymd).substring(0,10).split('-'); if(p.length<3) return ymd;
  return Number(p[2])+' '+THAI_M[Number(p[1])-1]+' '+(Number(p[0])+543);
}

function isTrustedGasUrl(url){
  return /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec(?:[?#].*)?$/i.test(String(url||'').trim());
}

function getApiUrl(){
  var q = new URLSearchParams(location.search).get('api');
  if(q && isTrustedGasUrl(q)){ localStorage.setItem('go_api_url', q.trim()); return q.trim(); }
  if(window.GREEN_OFFICE_API_URL && window.GREEN_OFFICE_API_URL.trim()){
    return window.GREEN_OFFICE_API_URL.trim();
  }
  var saved = localStorage.getItem('go_api_url') || '';
  return isTrustedGasUrl(saved) ? saved : '';
}

function setApiUrl(url){
  var u = String(url||'').trim();
  if(!u){ localStorage.removeItem('go_api_url'); return; }
  if(!isTrustedGasUrl(u)) return;
  localStorage.setItem('go_api_url', u);
}

function safeSpreadsheetCell(v){
  var s = String(v == null ? '' : v);
  return /^[=+\-@\t\r]/.test(s) ? ("'" + s) : s;
}

function callApi(action, payload){
  var url = getApiUrl();
  if(!url) return Promise.reject('ยังไม่ได้ตั้งค่าลิงก์ฐานข้อมูล Google Sheets (API URL)');
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(Object.assign({ action: action }, payload || {}))
  })
  .then(function(res){ return res.json(); })
  .then(function(json){
    if(!json || !json.ok) throw new Error((json && json.error) || 'เกิดข้อผิดพลาดจาก Google Sheets API');
    return json.data;
  });
}

function renderPaper(d){
  var h='<div class="paper">';
  h+='<div class="formno">แบบฟอร์ม 5.4 (3)</div>';
  h+='<div class="h t1">รายงานการตรวจสอบร่องรอยสัตว์พาหะนำโรค</div>';
  h+='<div class="h" style="margin-bottom:8px">'+esc(d.buildingFullName)+(d.orgName?' &nbsp;'+esc(d.orgName):'')+'</div>';
  h+='<table><thead><tr><th style="width:74px;white-space:nowrap">ลำดับที่</th><th>สถานที่</th><th style="width:52px">นก</th><th style="width:52px">หนู</th><th style="width:68px">แมลงสาบ</th><th style="width:52px">ยุง</th><th style="width:160px">การจัดการแก้ไข</th></tr></thead><tbody>';
  var last=null;
  (d.items||[]).forEach(function(it){
    var flCell = (it.floor && it.floor!==last) ? esc(it.floor) : '';
    if(it.floor && it.floor!==last) last=it.floor;
    h+='<tr><td class="no" style="font-weight:700;white-space:nowrap">'+flCell+'</td><td>'+esc(it.location)+'</td>';
    ['bird','rat','roach','mosq'].forEach(function(k){ var v=it[k]||''; h+='<td class="c'+(v==='P'?' p':'')+'">'+esc(v)+'</td>'; });
    h+='<td>'+esc(it.action)+'</td></tr>';
  });
  h+='</tbody></table>';
  h+='<div class="sign" style="align-items:flex-start;justify-content:space-between;margin-top:26px">';
  [d.left,d.right].forEach(function(p, idx){
    if(!p) return;
    var lbl = idx===0 ? 'ผู้ตรวจ..................................................' : 'ทวนสอบโดย..................................................';
    h+='<div style="flex:1;text-align:center">'+(p.signImg?'<img src="'+p.signImg+'" style="height:48px;display:block;margin:0 auto -6px">':'')+
       lbl+'<br>('+esc(p.name||'........................................')+')'+
       (p.position?'<br>'+esc(p.position):'')+'<br>วันที่ '+esc(thaiDate(p.date))+'</div>';
  });
  h+='<table style="width:auto;margin-top:0;font-size:13.5px;flex:none"><tr><td class="c" style="width:32px;font-weight:700">P</td><td style="padding:3px 10px">พบสัตว์พาหะ</td></tr><tr><td class="c" style="width:32px;font-weight:700">x</td><td style="padding:3px 10px">ไม่พบสัตว์พาหะ</td></tr></table>';
  h+='</div></div>';
  return h;
}
