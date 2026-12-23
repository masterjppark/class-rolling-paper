/**
 * 우리 반 롤링페이퍼 — Google Apps Script 백엔드
 *
 * 1) 구글 시트의 [확장 프로그램 > Apps Script] 또는 script.google.com 에서 새 프로젝트를 엽니다.
 * 2) 이 파일 내용을 Code.gs 에 붙여 넣습니다.
 * 3) 아래 INITIAL_ADMIN_PASSWORD 를 원하는 관리자 비밀번호로 바꿉니다.
 * 4) 함수 목록에서 setup 을 선택해 한 번 실행합니다. (권한 승인 필요)
 *    시트에 연결되지 않은 단독 프로젝트라면 '롤링페이퍼 데이터' 스프레드시트를 새로 만들어 씁니다.
 * 5) [배포 > 새 배포 > 웹 앱]  실행 사용자: 나 / 액세스: 모든 사용자  로 배포하고
 *    나온 웹 앱 URL(…/exec)을 프론트엔드의 config.js 에 넣습니다.
 */

const INITIAL_ADMIN_PASSWORD = 'admin1234'; // setup() 실행 전에 꼭 바꾸세요

const SHEETS = {
  Teachers: ['id', 'name', 'className', 'salt', 'hash', 'roomCode', 'roomOpen', 'title', 'createdAt'],
  Students: ['id', 'teacherId', 'name', 'order'],
  Messages: ['id', 'teacherId', 'studentId', 'fromName', 'content', 'color', 'createdAt'],
};

const MAX_CONTENT = 400;
const MAX_NAME = 20;
const COLORS = ['cream', 'pink', 'mint', 'sky', 'lemon', 'lilac', 'peach', 'cocoa'];

/* ───────────────────────── 최초 설정 ───────────────────────── */

function setup() {
  let ss = SpreadsheetApp.getActive();
  if (!ss) {
    const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
    ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.create('롤링페이퍼 데이터');
    PropertiesService.getScriptProperties().setProperty('SHEET_ID', ss.getId());
  }
  Object.keys(SHEETS).forEach(function (name) {
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    sh.getRange(1, 1, 1, SHEETS[name].length).setValues([SHEETS[name]]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange(1, 1, sh.getMaxRows(), SHEETS[name].length).setNumberFormat('@'); // 모두 텍스트로 저장
  });
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('SECRET')) p.setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid());
  if (!p.getProperty('ADMIN_HASH')) {
    const salt = Utilities.getUuid();
    p.setProperties({ ADMIN_SALT: salt, ADMIN_HASH: hash_(INITIAL_ADMIN_PASSWORD, salt) });
  }
  const first = ss.getSheetByName('Sheet1') || ss.getSheetByName('시트1');
  if (first && ss.getSheets().length > 1) ss.deleteSheet(first);
  Logger.log('설정 완료! 데이터 시트: ' + ss.getUrl());
}

/** 관리자 비밀번호를 잊었을 때: INITIAL_ADMIN_PASSWORD 를 새 값으로 바꾸고 이 함수를 실행 */
function resetAdminPassword() {
  const salt = Utilities.getUuid();
  PropertiesService.getScriptProperties().setProperties({ ADMIN_SALT: salt, ADMIN_HASH: hash_(INITIAL_ADMIN_PASSWORD, salt) });
  Logger.log('관리자 비밀번호를 초기화했습니다.');
}

/* ───────────────────────── 웹 앱 진입점 ───────────────────────── */

function doGet() {
  return json_({ ok: true, data: 'rolling-paper api' });
}

function doPost(e) {
  let out;
  try {
    const req = JSON.parse(e.postData.contents || '{}');
    const fn = ACTIONS[req.action];
    if (!fn) throw new Error('알 수 없는 요청입니다.');
    out = { ok: true, data: fn(req) };
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  return json_(out);
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ───────────────────────── 요청 처리 ───────────────────────── */

const ACTIONS = {
  /* ---- 공개 ---- */
  listTeachers: function () {
    return rows_('Teachers')
      .map(function (t) { return { id: t.id, name: t.name, className: t.className }; })
      .sort(function (a, b) { return String(a.className).localeCompare(String(b.className), 'ko'); });
  },

  teacherLogin: function (req) {
    guardAttempts_('t:' + req.teacherId);
    const t = findTeacher_(req.teacherId);
    if (!t || hash_(req.password || '', t.salt) !== t.hash) {
      failAttempt_('t:' + req.teacherId);
      throw new Error('비밀번호가 맞지 않습니다.');
    }
    return { token: sign_({ r: 't', id: t.id, h: String(t.hash).slice(0, 10), exp: Date.now() + 12 * 3600e3 }) };
  },

  roomGet: function (req) {
    const t = teacherByCode_(req.code);
    const students = rows_('Students')
      .filter(function (s) { return s.teacherId === t.id; })
      .sort(byOrder_)
      .map(function (s) { return { id: s.id, name: s.name }; });
    return { className: t.className, teacherName: t.name, title: t.title, open: isOpen_(t), students: students };
  },

  roomPost: function (req) {
    const t = teacherByCode_(req.code);
    if (!isOpen_(t)) throw new Error('지금은 작성할 수 없어요. 선생님께 문의하세요.');
    const content = clean_(req.content, MAX_CONTENT);
    if (!content) throw new Error('내용을 입력해 주세요.');
    if (hasBadWord_(content + ' ' + String(req.fromName || ''))) throw new Error('쓸 수 없는 표현(욕설·비속어)이 있어요. 고쳐서 다시 써 주세요.');
    const student = rows_('Students').filter(function (s) { return s.id === req.studentId && s.teacherId === t.id; })[0];
    if (!student) throw new Error('받는 친구를 다시 선택해 주세요.');
    return withLock_(function () {
      append_('Messages', {
        id: newId_(), teacherId: t.id, studentId: student.id,
        fromName: clean_(req.fromName, MAX_NAME),
        content: content,
        color: COLORS.indexOf(req.color) >= 0 ? req.color : 'cream',
        createdAt: new Date().toISOString(),
      });
      return true;
    });
  },

  /* ---- 담임교사 ---- */
  teacherGet: function (req) {
    const t = authTeacher_(req.token);
    const students = rows_('Students').filter(function (s) { return s.teacherId === t.id; }).sort(byOrder_)
      .map(function (s) { return { id: s.id, name: s.name, order: s.order }; });
    const messages = rows_('Messages').filter(function (m) { return m.teacherId === t.id; })
      .map(function (m) { return { id: m.id, studentId: m.studentId, fromName: m.fromName, content: m.content, color: m.color, createdAt: m.createdAt }; });
    return {
      teacher: { id: t.id, name: t.name, className: t.className, roomCode: t.roomCode, roomOpen: isOpen_(t), title: t.title },
      students: students,
      messages: messages,
    };
  },

  teacherAddStudents: function (req) {
    const t = authTeacher_(req.token);
    const names = (req.names || []).map(function (n) { return clean_(n, MAX_NAME); }).filter(Boolean);
    if (!names.length) throw new Error('추가할 이름이 없습니다.');
    return withLock_(function () {
      const mine = rows_('Students').filter(function (s) { return s.teacherId === t.id; });
      const exists = {};
      mine.forEach(function (s) { exists[s.name] = true; });
      let order = mine.reduce(function (m, s) { return Math.max(m, Number(s.order) || 0); }, 0);
      const toAdd = [];
      names.forEach(function (n) {
        if (exists[n]) return;
        exists[n] = true;
        toAdd.push({ id: newId_(), teacherId: t.id, name: n, order: ++order });
      });
      appendMany_('Students', toAdd);
      return { added: toAdd.length, skipped: names.length - toAdd.length };
    });
  },

  teacherRenameStudent: function (req) {
    const t = authTeacher_(req.token);
    const name = clean_(req.name, MAX_NAME);
    if (!name) throw new Error('이름을 입력해 주세요.');
    return withLock_(function () {
      const s = rows_('Students').filter(function (x) { return x.id === req.id && x.teacherId === t.id; })[0];
      if (!s) throw new Error('학생을 찾을 수 없습니다.');
      update_('Students', s._row, { name: name });
      return true;
    });
  },

  teacherDeleteStudent: function (req) {
    const t = authTeacher_(req.token);
    return withLock_(function () {
      const ids = req.ids || [req.id];
      deleteWhere_('Messages', function (m) { return m.teacherId === t.id && ids.indexOf(m.studentId) >= 0; });
      deleteWhere_('Students', function (s) { return s.teacherId === t.id && ids.indexOf(s.id) >= 0; });
      return true;
    });
  },

  teacherDeleteMessage: function (req) {
    const t = authTeacher_(req.token);
    return withLock_(function () {
      deleteWhere_('Messages', function (m) { return m.teacherId === t.id && m.id === req.id; });
      return true;
    });
  },

  teacherUpdateRoom: function (req) {
    const t = authTeacher_(req.token);
    return withLock_(function () {
      const patch = {};
      if ('roomOpen' in req) patch.roomOpen = req.roomOpen ? 'Y' : 'N';
      if ('title' in req) patch.title = clean_(req.title, 40);
      if ('className' in req) patch.className = clean_(req.className, 30) || t.className;
      if (req.newCode) patch.roomCode = uniqueCode_();
      update_('Teachers', t._row, patch);
      return true;
    });
  },

  teacherChangePassword: function (req) {
    const t = authTeacher_(req.token);
    if (hash_(req.oldPassword || '', t.salt) !== t.hash) throw new Error('현재 비밀번호가 맞지 않습니다.');
    checkPassword_(req.newPassword);
    return withLock_(function () {
      const salt = Utilities.getUuid();
      const h = hash_(req.newPassword, salt);
      update_('Teachers', t._row, { salt: salt, hash: h });
      return { token: sign_({ r: 't', id: t.id, h: h.slice(0, 10), exp: Date.now() + 12 * 3600e3 }) };
    });
  },

  /* ---- 관리자 ---- */
  adminLogin: function (req) {
    guardAttempts_('admin');
    const p = PropertiesService.getScriptProperties();
    if (hash_(req.password || '', p.getProperty('ADMIN_SALT')) !== p.getProperty('ADMIN_HASH')) {
      failAttempt_('admin');
      throw new Error('관리자 비밀번호가 맞지 않습니다.');
    }
    return { token: sign_({ r: 'a', h: p.getProperty('ADMIN_HASH').slice(0, 10), exp: Date.now() + 4 * 3600e3 }) };
  },

  adminListTeachers: function (req) {
    authAdmin_(req.token);
    const sc = {}, mc = {};
    rows_('Students').forEach(function (s) { sc[s.teacherId] = (sc[s.teacherId] || 0) + 1; });
    rows_('Messages').forEach(function (m) { mc[m.teacherId] = (mc[m.teacherId] || 0) + 1; });
    return rows_('Teachers').map(function (t) {
      return { id: t.id, name: t.name, className: t.className, roomCode: t.roomCode, roomOpen: isOpen_(t), students: sc[t.id] || 0, messages: mc[t.id] || 0 };
    });
  },

  adminAddTeachers: function (req) {
    authAdmin_(req.token);
    const list = (req.teachers || []).map(function (x) {
      return { name: clean_(x.name, MAX_NAME), className: clean_(x.className, 30), password: String(x.password || '') };
    }).filter(function (x) { return x.name; });
    if (!list.length) throw new Error('추가할 교사가 없습니다.');
    list.forEach(function (x) { checkPassword_(x.password); });
    return withLock_(function () {
      const toAdd = list.map(function (x) {
        const salt = Utilities.getUuid();
        return {
          id: newId_(), name: x.name, className: x.className, salt: salt, hash: hash_(x.password, salt),
          roomCode: uniqueCode_(), roomOpen: 'Y', title: '1년 동안 고마웠어!', createdAt: new Date().toISOString(),
        };
      });
      appendMany_('Teachers', toAdd);
      return { added: toAdd.length };
    });
  },

  adminUpdateTeacher: function (req) {
    authAdmin_(req.token);
    return withLock_(function () {
      const t = findTeacher_(req.id);
      if (!t) throw new Error('교사를 찾을 수 없습니다.');
      const patch = {};
      if (req.name) patch.name = clean_(req.name, MAX_NAME);
      if ('className' in req) patch.className = clean_(req.className, 30);
      if (req.password) {
        checkPassword_(req.password);
        patch.salt = Utilities.getUuid();
        patch.hash = hash_(req.password, patch.salt);
      }
      update_('Teachers', t._row, patch);
      return true;
    });
  },

  adminDeleteTeacher: function (req) {
    authAdmin_(req.token);
    return withLock_(function () {
      deleteWhere_('Messages', function (m) { return m.teacherId === req.id; });
      deleteWhere_('Students', function (s) { return s.teacherId === req.id; });
      deleteWhere_('Teachers', function (t) { return t.id === req.id; });
      return true;
    });
  },

  adminChangePassword: function (req) {
    authAdmin_(req.token);
    checkPassword_(req.newPassword);
    const salt = Utilities.getUuid();
    const h = hash_(req.newPassword, salt);
    PropertiesService.getScriptProperties().setProperties({ ADMIN_SALT: salt, ADMIN_HASH: h });
    return { token: sign_({ r: 'a', h: h.slice(0, 10), exp: Date.now() + 4 * 3600e3 }) };
  },
};

/* ───────────────────────── 인증 ───────────────────────── */

function authTeacher_(token) {
  const o = verify_(token, 't');
  const t = findTeacher_(o.id);
  if (!t || String(t.hash).slice(0, 10) !== o.h) throw new Error('다시 로그인해 주세요.');
  return t;
}

function authAdmin_(token) {
  const o = verify_(token, 'a');
  if (PropertiesService.getScriptProperties().getProperty('ADMIN_HASH').slice(0, 10) !== o.h) throw new Error('다시 로그인해 주세요.');
  return o;
}

function sign_(payload) {
  const p = Utilities.base64EncodeWebSafe(JSON.stringify(payload), Utilities.Charset.UTF_8);
  return p + '.' + Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(p, secret_()));
}

function verify_(token, role) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) throw new Error('로그인이 필요합니다.');
  if (Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(parts[0], secret_())) !== parts[1]) {
    throw new Error('로그인이 필요합니다.');
  }
  const o = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString('UTF-8'));
  if (o.r !== role) throw new Error('권한이 없습니다.');
  if (o.exp < Date.now()) throw new Error('로그인이 만료되었습니다. 다시 로그인해 주세요.');
  return o;
}

function secret_() {
  const s = PropertiesService.getScriptProperties().getProperty('SECRET');
  if (!s) throw new Error('서버 설정이 끝나지 않았습니다. Apps Script에서 setup()을 실행하세요.');
  return s;
}

function hash_(pw, salt) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + pw, Utilities.Charset.UTF_8);
  return Utilities.base64Encode(bytes);
}

function checkPassword_(pw) {
  if (!pw || String(pw).length < 4) throw new Error('비밀번호는 4자 이상이어야 합니다.');
}

/** 비밀번호 연속 실패 시 10분 잠금 */
function guardAttempts_(key) {
  const n = Number(CacheService.getScriptCache().get('fail:' + key) || 0);
  if (n >= 10) throw new Error('비밀번호를 여러 번 틀려 10분 동안 잠겼습니다.');
}
function failAttempt_(key) {
  const c = CacheService.getScriptCache();
  c.put('fail:' + key, String(Number(c.get('fail:' + key) || 0) + 1), 600);
}

/* ───────────────────────── 시트 도우미 ───────────────────────── */

let SS_CACHE = null;
function ss_() {
  if (SS_CACHE) return SS_CACHE;
  SS_CACHE = SpreadsheetApp.getActive();
  if (!SS_CACHE) {
    const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
    if (!id) throw new Error('시트가 없습니다. Apps Script에서 setup()을 실행하세요.');
    SS_CACHE = SpreadsheetApp.openById(id);
  }
  return SS_CACHE;
}

function sheet_(name) {
  const sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('시트가 없습니다. Apps Script에서 setup()을 실행하세요.');
  return sh;
}

function rows_(name) {
  const values = sheet_(name).getDataRange().getValues();
  const head = values.shift() || [];
  return values.map(function (r, i) {
    const o = { _row: i + 2 };
    head.forEach(function (k, j) { o[k] = r[j] instanceof Date ? r[j].toISOString() : String(r[j]); });
    return o;
  });
}

function toRow_(name, obj) {
  return SHEETS[name].map(function (k) { return obj[k] === undefined ? '' : safe_(obj[k]); });
}

function append_(name, obj) {
  sheet_(name).appendRow(toRow_(name, obj));
}

function appendMany_(name, list) {
  if (!list.length) return;
  const sh = sheet_(name);
  sh.getRange(sh.getLastRow() + 1, 1, list.length, SHEETS[name].length)
    .setValues(list.map(function (o) { return toRow_(name, o); }));
}

function update_(name, row, patch) {
  const sh = sheet_(name);
  SHEETS[name].forEach(function (k, j) {
    if (k in patch) sh.getRange(row, j + 1).setValue(safe_(patch[k]));
  });
}

function deleteWhere_(name, pred) {
  const sh = sheet_(name);
  rows_(name).filter(pred).map(function (r) { return r._row; })
    .sort(function (a, b) { return b - a; })
    .forEach(function (row) { sh.deleteRow(row); });
}

/* 욕설·비속어 거르기 — assets/filter.js 의 BLOCK·ALLOW 와 같은 목록을 유지하세요.
   띄어쓰기·숫자·기호를 끼워 넣어도 걸리도록 한글·영문 글자만 남겨 비교합니다. */
const BLOCK_WORDS = [
    '시발', '씨발', '씨빨', '시빨', '씨바', '씨팔', '시팔', '쓰발', 'ㅅㅂ', 'ㅆㅂ', 'ㅅ발', '시ㅂ', '씨ㅂ',
    '씹새', '씹할', '씹창', '씹년', '씹놈',
    '병신', '븅신', '빙신', '병쉰', 'ㅂㅅ', '등신',
    '좆', '존나', '졸라', 'ㅈㄴ', 'ㅈㄹ', '지랄', '염병', '엠창', '엿먹',
    '개새끼', '개새', '개색', '개쌔', '새끼', '쌔끼', '색히', '섀끼',
    '니미', '느금', '니애미', '애미',
    '미친놈', '미친년', '미친새', '미친개', '또라이', '똘아이', '썅', '쌍년', '쌍놈',
    'fuck', 'shit', 'bitch', 'ssibal', 'sibal', 'tlqkf', 'qudtls',
  ];
const ALLOW_WORDS = ['시발점', '시발역', '시바견', '새끼손가락', '새끼발가락', '애비뉴', '느그적', '바보온달'];
function hasBadWord_(text) {
  let s = String(text || '').toLowerCase().replace(/[^가-힣ㄱ-ㅎㅏ-ㅣa-z]/g, '');
  ALLOW_WORDS.forEach(function (w) { s = s.split(w).join(''); });
  return BLOCK_WORDS.some(function (w) { return s.indexOf(w) >= 0; });
}

/** 수식으로 해석되지 않도록 */
function safe_(v) {
  if (typeof v !== 'string') return v;
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

function clean_(v, max) {
  return String(v == null ? '' : v).replace(/\r\n?/g, '\n').trim().slice(0, max);
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function findTeacher_(id) {
  return rows_('Teachers').filter(function (t) { return t.id === id; })[0];
}

function teacherByCode_(code) {
  code = String(code || '').trim().toUpperCase();
  const t = rows_('Teachers').filter(function (x) { return String(x.roomCode).toUpperCase() === code; })[0];
  if (!code || !t) throw new Error('방 코드를 다시 확인해 주세요.');
  return t;
}

function isOpen_(t) {
  return t.roomOpen !== 'N';
}

function byOrder_(a, b) {
  return (Number(a.order) || 0) - (Number(b.order) || 0);
}

function newId_() {
  return 'i' + Utilities.getUuid().replace(/-/g, '').slice(0, 11);
}

function uniqueCode_() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const used = {};
  rows_('Teachers').forEach(function (t) { used[String(t.roomCode).toUpperCase()] = true; });
  let code;
  do {
    code = '';
    for (let i = 0; i < 6; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
  } while (used[code]);
  return code;
}
