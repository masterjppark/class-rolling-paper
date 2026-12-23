/* 공통: API 호출, 체험 모드(목업), 유틸리티 */
(function () {
  const API_URL = (window.APP_CONFIG && window.APP_CONFIG.API_URL || '').trim();
  const DEMO = !API_URL;

  async function api(action, params) {
    const body = Object.assign({ action: action }, params || {});
    if (DEMO) return Mock.call(body);
    let res;
    try {
      res = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // CORS 사전 요청을 피하기 위해
        body: JSON.stringify(body),
      });
    } catch (e) {
      throw new Error('서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.');
    }
    const out = await res.json();
    if (!out.ok) throw new Error(out.error || '오류가 발생했어요.');
    return out.data;
  }

  /* ───────── 체험 모드: 브라우저 localStorage 에 저장하는 가짜 서버 ───────── */
  const Mock = (function () {
    const KEY = 'rp_demo_db_v1';
    const COLORS = ['cream', 'pink', 'mint', 'sky', 'lemon', 'lilac', 'peach', 'cocoa'];
    const rid = () => 'i' + Math.random().toString(36).slice(2, 12);
    const code = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');

    function seed() {
      const tid = 'demo-teacher';
      const names = ['김하늘', '이도윤', '박서연', '최지호', '정하린', '강민준', '윤서아', '조예준'];
      const students = names.map((n, i) => ({ id: 'st' + i, teacherId: tid, name: n, order: i + 1 }));
      const samples = [
        '1년 동안 같은 모둠이어서 정말 즐거웠어! 중학교 가서도 연락하자 😊',
        '체육 시간에 같이 피구한 거 진짜 재밌었어. 너 덕분에 이겼어!',
        '항상 먼저 인사해 줘서 고마웠어. 너는 정말 다정한 친구야.',
        '수학 모르는 거 알려줘서 고마워~ 너 설명 최고!',
        '내년에도 같은 반 되면 좋겠다. 건강하게 지내!',
        '너의 웃음소리 덕분에 교실이 늘 밝았어.',
        '현장체험학습 때 같이 다닌 거 잊지 못할 거야!',
      ];
      const messages = [];
      students.slice(0, 3).forEach((s, si) => {
        samples.forEach((c, i) => {
          if ((i + si) % 3 === 2 && si) return;
          messages.push({ id: rid(), teacherId: tid, studentId: s.id, fromName: i % 2 ? names[(i + 3) % 8] : '', content: c, color: COLORS[(i + si) % 8], createdAt: new Date().toISOString() });
        });
      });
      return {
        admin: 'admin',
        teachers: [{ id: tid, name: '김담임', className: '6학년 1반', password: '1234', roomCode: 'DEMO26', roomOpen: true, title: '1년 동안 고마웠어!' }],
        students: students,
        messages: messages,
      };
    }
    function load() {
      try { return JSON.parse(localStorage.getItem(KEY)) || seed(); } catch (e) { return seed(); }
    }
    function save(db) { localStorage.setItem(KEY, JSON.stringify(db)); }
    function fail(msg) { throw new Error(msg); }
    function teacherOf(db, token) {
      const id = String(token || '').replace(/^t:/, '');
      return db.teachers.find(t => t.id === id) || fail('다시 로그인해 주세요.');
    }
    function admin(db, token) { if (token !== 'a:' + db.admin) fail('다시 로그인해 주세요.'); }
    function byCode(db, c) {
      return db.teachers.find(t => t.roomCode === String(c || '').trim().toUpperCase()) || fail('방 코드를 다시 확인해 주세요.');
    }
    const clean = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

    const A = {
      listTeachers: db => db.teachers.map(t => ({ id: t.id, name: t.name, className: t.className })),
      teacherLogin: (db, r) => {
        const t = db.teachers.find(x => x.id === r.teacherId);
        if (!t || t.password !== r.password) fail('비밀번호가 맞지 않습니다.');
        return { token: 't:' + t.id };
      },
      roomGet: (db, r) => {
        const t = byCode(db, r.code);
        return { className: t.className, teacherName: t.name, title: t.title, open: t.roomOpen, students: db.students.filter(s => s.teacherId === t.id).sort((a, b) => a.order - b.order).map(s => ({ id: s.id, name: s.name })) };
      },
      roomPost: (db, r) => {
        const t = byCode(db, r.code);
        if (!t.roomOpen) fail('지금은 작성할 수 없어요. 선생님께 문의하세요.');
        const content = clean(r.content, 400);
        if (!content) fail('내용을 입력해 주세요.');
        if (window.RP_FILTER && RP_FILTER.check(content, r.fromName).level === 'block') fail('쓸 수 없는 표현(욕설·비속어)이 있어요. 고쳐서 다시 써 주세요.');
        const s = db.students.find(x => x.id === r.studentId && x.teacherId === t.id) || fail('받는 친구를 다시 선택해 주세요.');
        db.messages.push({ id: rid(), teacherId: t.id, studentId: s.id, fromName: clean(r.fromName, 20), content: content, color: COLORS.includes(r.color) ? r.color : 'cream', createdAt: new Date().toISOString() });
        return true;
      },
      teacherGet: (db, r) => {
        const t = teacherOf(db, r.token);
        return {
          teacher: { id: t.id, name: t.name, className: t.className, roomCode: t.roomCode, roomOpen: t.roomOpen, title: t.title },
          students: db.students.filter(s => s.teacherId === t.id).sort((a, b) => a.order - b.order),
          messages: db.messages.filter(m => m.teacherId === t.id),
        };
      },
      teacherAddStudents: (db, r) => {
        const t = teacherOf(db, r.token);
        const mine = db.students.filter(s => s.teacherId === t.id);
        let order = mine.reduce((m, s) => Math.max(m, s.order), 0);
        const have = new Set(mine.map(s => s.name));
        let added = 0;
        (r.names || []).map(n => clean(n, 20)).filter(Boolean).forEach(n => {
          if (have.has(n)) return;
          have.add(n); added++;
          db.students.push({ id: rid(), teacherId: t.id, name: n, order: ++order });
        });
        return { added: added, skipped: (r.names || []).length - added };
      },
      teacherRenameStudent: (db, r) => {
        const t = teacherOf(db, r.token);
        const s = db.students.find(x => x.id === r.id && x.teacherId === t.id) || fail('학생을 찾을 수 없습니다.');
        s.name = clean(r.name, 20) || s.name;
        return true;
      },
      teacherDeleteStudent: (db, r) => {
        const t = teacherOf(db, r.token);
        const ids = r.ids || [r.id];
        db.messages = db.messages.filter(m => !(m.teacherId === t.id && ids.includes(m.studentId)));
        db.students = db.students.filter(s => !(s.teacherId === t.id && ids.includes(s.id)));
        return true;
      },
      teacherDeleteMessage: (db, r) => {
        const t = teacherOf(db, r.token);
        db.messages = db.messages.filter(m => !(m.teacherId === t.id && m.id === r.id));
        return true;
      },
      teacherUpdateRoom: (db, r) => {
        const t = teacherOf(db, r.token);
        if ('roomOpen' in r) t.roomOpen = !!r.roomOpen;
        if ('title' in r) t.title = clean(r.title, 40);
        if ('className' in r) t.className = clean(r.className, 30) || t.className;
        if (r.newCode) t.roomCode = code();
        return true;
      },
      teacherChangePassword: (db, r) => {
        const t = teacherOf(db, r.token);
        if (t.password !== r.oldPassword) fail('현재 비밀번호가 맞지 않습니다.');
        if (!r.newPassword || r.newPassword.length < 4) fail('비밀번호는 4자 이상이어야 합니다.');
        t.password = r.newPassword;
        return { token: 't:' + t.id };
      },
      adminLogin: (db, r) => {
        if (r.password !== db.admin) fail('관리자 비밀번호가 맞지 않습니다.');
        return { token: 'a:' + db.admin };
      },
      adminListTeachers: (db, r) => {
        admin(db, r.token);
        return db.teachers.map(t => ({ id: t.id, name: t.name, className: t.className, roomCode: t.roomCode, roomOpen: t.roomOpen, students: db.students.filter(s => s.teacherId === t.id).length, messages: db.messages.filter(m => m.teacherId === t.id).length }));
      },
      adminAddTeachers: (db, r) => {
        admin(db, r.token);
        const list = (r.teachers || []).filter(x => clean(x.name, 20));
        if (!list.length) fail('추가할 교사가 없습니다.');
        list.forEach(x => { if (!x.password || String(x.password).length < 4) fail('비밀번호는 4자 이상이어야 합니다.'); });
        list.forEach(x => db.teachers.push({ id: rid(), name: clean(x.name, 20), className: clean(x.className, 30), password: String(x.password), roomCode: code(), roomOpen: true, title: '1년 동안 고마웠어!' }));
        return { added: list.length };
      },
      adminUpdateTeacher: (db, r) => {
        admin(db, r.token);
        const t = db.teachers.find(x => x.id === r.id) || fail('교사를 찾을 수 없습니다.');
        if (r.name) t.name = clean(r.name, 20);
        if ('className' in r) t.className = clean(r.className, 30);
        if (r.password) {
          if (r.password.length < 4) fail('비밀번호는 4자 이상이어야 합니다.');
          t.password = r.password;
        }
        return true;
      },
      adminDeleteTeacher: (db, r) => {
        admin(db, r.token);
        db.messages = db.messages.filter(m => m.teacherId !== r.id);
        db.students = db.students.filter(s => s.teacherId !== r.id);
        db.teachers = db.teachers.filter(t => t.id !== r.id);
        return true;
      },
      adminChangePassword: (db, r) => {
        admin(db, r.token);
        if (!r.newPassword || r.newPassword.length < 4) fail('비밀번호는 4자 이상이어야 합니다.');
        db.admin = r.newPassword;
        return { token: 'a:' + db.admin };
      },
    };

    return {
      async call(body) {
        await new Promise(r => setTimeout(r, 150));
        const fn = A[body.action] || fail('알 수 없는 요청입니다.');
        const db = load();
        const out = fn(db, body);
        save(db);
        return JSON.parse(JSON.stringify(out));
      },
      reset() { localStorage.removeItem(KEY); },
    };
  })();

  /* ───────── 유틸리티 ───────── */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.from((root || document).querySelectorAll(sel)); }

  function toast(msg, type) {
    let box = $('#toasts');
    if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
    const el = document.createElement('div');
    el.className = 'toast ' + (type || '');
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.classList.add('out'), 2600);
    setTimeout(() => el.remove(), 3000);
  }

  async function busy(btn, fn) {
    if (btn) { btn.disabled = true; btn.dataset.label = btn.innerHTML; btn.innerHTML = '<span class="spin"></span>'; }
    try { return await fn(); }
    catch (e) { toast(e.message, 'err'); throw e; }
    finally { if (btn) { btn.disabled = false; btn.innerHTML = btn.dataset.label; } }
  }

  function baseUrl() {
    return location.href.replace(/[#?].*$/, '').replace(/[^/]*$/, '');
  }

  function demoBanner() {
    if (!DEMO) return;
    const b = document.createElement('div');
    b.className = 'demo-banner';
    b.innerHTML = '체험 모드 · 데이터가 이 브라우저에만 저장돼요 (관리자 <b>admin</b> / 김담임 <b>1234</b> / 방 코드 <b>DEMO26</b>) <button type="button">초기화</button>';
    b.querySelector('button').onclick = () => { Mock.reset(); sessionStorage.clear(); location.reload(); };
    document.body.prepend(b);
  }

  const COLORS = [
    { key: 'cream', label: '크림' }, { key: 'pink', label: '분홍' }, { key: 'mint', label: '민트' }, { key: 'sky', label: '하늘' },
    { key: 'lemon', label: '레몬' }, { key: 'lilac', label: '라일락' }, { key: 'peach', label: '복숭아' }, { key: 'cocoa', label: '코코아' },
  ];

  window.RP = { api, DEMO, esc, $, $$, toast, busy, baseUrl, COLORS };
  document.addEventListener('DOMContentLoaded', demoBanner);
})();
