/* 롤링페이퍼 한 장(A4) 만들기 · 자동 맞춤 · PDF/인쇄 */
window.Paper = (function () {
  const W = 793, H = 1122; // A4 @96dpi (인쇄 시 한 장을 넘지 않도록 1px 작게)
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let fontsPromise;
  function fontsReady() {
    if (!fontsPromise) {
      fontsPromise = Promise.all([
        document.fonts.load('24px "Gaegu"', '가나다'),
        document.fonts.load('bold 24px "Gaegu"', '가나다'),
        document.fonts.load('60px "Black Han Sans"', '가나다'),
        document.fonts.load('16px "Pretendard Variable"', '가나다'),
      ]).catch(() => {}).then(() => document.fonts.ready);
    }
    return fontsPromise;
  }

  /* ── 꾸미기 재료 (SVG 스티커) ── */
  const svg = s => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24">${s}</svg>`);
  const ST = {
    star: svg('<path d="M12 2l2.9 6.3 6.9.7-5.2 4.6 1.5 6.8L12 17l-6.1 3.4 1.5-6.8L2.2 9l6.9-.7z" fill="#ffcf4d" stroke="#e0a800" stroke-width=".8" stroke-linejoin="round"/>'),
    heart: svg('<path d="M12 21s-7.5-4.6-9.3-9.2C1.4 8.4 3.6 5 7 5c2 0 3.3 1.1 5 3 1.7-1.9 3-3 5-3 3.4 0 5.6 3.4 4.3 6.8C19.5 16.4 12 21 12 21z" fill="#ff8fab"/><path d="M7 8.5c-1 .3-1.8 1.2-1.9 2.3" stroke="#fff" stroke-width="1.3" fill="none" stroke-linecap="round" opacity=".8"/>'),
    flower: svg('<g fill="#b4befe"><circle cx="12" cy="6" r="4"/><circle cx="17.7" cy="10.2" r="4"/><circle cx="15.5" cy="17" r="4"/><circle cx="8.5" cy="17" r="4"/><circle cx="6.3" cy="10.2" r="4"/></g><circle cx="12" cy="12" r="3.6" fill="#ffd166"/>'),
    leaf: svg('<path d="M4 20C4 10 10 4 20 4c0 10-6 16-16 16z" fill="#8fdcc8"/><path d="M4 20L15 9" stroke="#3aa08c" stroke-width="1.3" stroke-linecap="round"/>'),
    sparkle: svg('<path d="M12 1c1 6 4 10 11 11-7 1-10 5-11 11-1-6-4-10-11-11 7-1 10-5 11-11z" fill="#7cc4ff"/>'),
    smile: svg('<circle cx="12" cy="12" r="10" fill="#ffd166"/><circle cx="8.5" cy="10" r="1.3" fill="#6b4a1f"/><circle cx="15.5" cy="10" r="1.3" fill="#6b4a1f"/><path d="M7.5 14c1.2 2.2 7.8 2.2 9 0" stroke="#6b4a1f" stroke-width="1.5" fill="none" stroke-linecap="round"/>'),
    clover: svg('<g fill="#7bd88f"><circle cx="12" cy="7" r="4.2"/><circle cx="17" cy="12" r="4.2"/><circle cx="12" cy="17" r="4.2"/><circle cx="7" cy="12" r="4.2"/></g><circle cx="12" cy="12" r="1.6" fill="#4caf63"/>'),
  };
  const CLIP = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="48" height="120" viewBox="0 0 16 40"><path d="M11 12v18a4 4 0 0 1-8 0V7a3 3 0 0 1 6 0v21a1.5 1.5 0 0 1-3 0V12" fill="none" stroke="#8792a8" stroke-width="1.9" stroke-linecap="round"/></svg>');
  const STK = Object.keys(ST);
  const washi = (c) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="52" viewBox="0 0 120 26"><defs><pattern id="p" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="16" fill="${c}"/><rect x="8" width="8" height="16" fill="#ffffff" fill-opacity=".55"/></pattern></defs><rect width="120" height="26" fill="url(#p)"/></svg>`);
  const TAPES = ['rgba(255,255,255,.62)', 'rgba(255,207,112,.6)', 'rgba(127,216,201,.6)', 'rgba(255,159,181,.55)', 'rgba(124,196,255,.55)', 'rgba(180,190,254,.6)'];
  const PINS = ['#ff6b8b', '#3b63f6', '#2bb39a', '#f59e0b', '#a78bfa'];
  const VARIANTS = ['tape', 'pin', 'clip', 'fold', 'lined', 'tape2', 'tape', 'pin'];

  /** 같은 쪽지는 늘 같은 모양이 되도록 고정된 난수 */
  function rnd(seed) { const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); }
  function pick(arr, seed) { return arr[Math.floor(rnd(seed) * arr.length) % arr.length]; }

  function build(d) {
    const el = document.createElement('div');
    el.className = 'paper';
    const year = new Date().getFullYear();
    el.innerHTML = `
      <div class="p-corner"></div><div class="p-corner2"></div>
      <img class="p-washi a" src="${washi('#9fe3d4')}" alt=""><img class="p-washi b" src="${washi('#ffb3c4')}" alt="">
      <div class="p-inner">
        <header class="p-head">
          <div class="p-head-l">
            <div class="p-tag">${esc(d.className || '')} · ROLLING PAPER · ${year}</div>
            <h1 class="p-name">${esc(d.studentName)}<span class="p-to">에게</span>
              <img class="p-hs s1" src="${ST.star}" alt=""><img class="p-hs s2" src="${ST.heart}" alt=""><img class="p-hs s3" src="${ST.sparkle}" alt="">
            </h1>
          </div>
          ${d.title ? `<div class="p-stamp">${esc(d.title)}<img class="p-stamp-st" src="${ST.flower}" alt=""></div>` : ''}
        </header>
        <div class="p-board"></div>
        <footer class="p-foot"><img src="${ST.leaf}" alt=""><img src="${ST.clover}" alt="">
          <span>${esc(d.className || '')} ${d.teacherName ? '담임 ' + esc(d.teacherName) + ' 선생님과 ' : ''}친구들이 · ${d.messages.length}장의 마음</span></footer>
      </div>`;
    return el;
  }

  function makeNote(m, i) {
    const n = document.createElement('div');
    const v = VARIANTS[Math.floor(rnd(i + 11) * VARIANTS.length)];
    n.className = 'note v-' + v + ' ' + (m.color || 'cream');
    // 방향: 대부분 -4° ~ 4°, 가끔 크게(±7°) 기울임. 너무 곧은 각도는 피함
    let r = (rnd(i + 1) * 2 - 1) * (rnd(i + 3) < 0.25 ? 7 : 4);
    if (Math.abs(r) < 1.5) r = (rnd(i + 5) < 0.5 ? -1 : 1) * (1.5 + rnd(i + 7) * 2);
    n.style.transform = `rotate(${r.toFixed(2)}deg)`;
    // 폭과 위치를 조금씩 달리해 손으로 붙인 느낌
    const w = 84 + rnd(i + 21) * 16;
    n.style.width = w.toFixed(1) + '%';
    n.style.marginLeft = ((100 - w) * rnd(i + 31)).toFixed(1) + '%';
    n.style.setProperty('--tape', pick(TAPES, i + 41));
    n.style.setProperty('--pin', pick(PINS, i + 51));
    let html = esc(m.content) + (m.fromName ? `<span class="from">- ${esc(m.fromName)}</span>` : '');
    if (v === 'pin') html += '<span class="n-pin"></span>';
    if (v === 'clip') html += `<img class="n-clip" src="${CLIP}" alt="">`;
    if (rnd(i + 61) < 0.42) {
      const side = rnd(i + 71) < 0.5 ? 'left' : 'right';
      const sz = 22 + Math.round(rnd(i + 81) * 12);
      html += `<img class="n-sticker" src="${ST[pick(STK, i + 91)]}" alt="" style="${side}:-${Math.round(sz / 3)}px;bottom:-${Math.round(sz / 3)}px;width:${sz}px;height:${sz}px;transform:rotate(${Math.round((rnd(i + 101) * 2 - 1) * 25)}deg)">`;
    }
    n.innerHTML = html;
    return n;
  }

  function layout(board, msgs, cols, fs) {
    board.innerHTML = '';
    board.style.setProperty('--fs', fs + 'px');
    const colEls = [];
    for (let i = 0; i < cols; i++) {
      const c = document.createElement('div');
      c.className = 'p-col';
      board.appendChild(c);
      colEls.push(c);
    }
    msgs.forEach((m, i) => {
      const n = makeNote(m, i);
      let best = colEls[0];
      colEls.forEach(c => { if (c.offsetHeight < best.offsetHeight) best = c; });
      best.appendChild(n);
    });
    return Math.max.apply(null, colEls.map(c => c.offsetHeight));
  }

  /** 쪽지 사이 빈자리에 작은 반짝이 뿌리기 (쪽지 뒤쪽) */
  function sprinkle(board) {
    const layer = document.createElement('div');
    layer.className = 'p-sprinkle';
    const W2 = board.clientWidth, H2 = board.clientHeight;
    const notes = Array.from(board.querySelectorAll('.note')).map(n => {
      const r = n.getBoundingClientRect(), b = board.getBoundingClientRect();
      return { l: r.left - b.left - 8, t: r.top - b.top - 8, r: r.right - b.left + 8, b: r.bottom - b.top + 8 };
    });
    let placed = 0;
    for (let k = 0; k < 400 && placed < 14; k++) {
      const s = 12 + Math.round(rnd(k + 500) * 14);
      const x = rnd(k + 600) * (W2 - s), y = rnd(k + 700) * (H2 - s);
      if (notes.some(o => x + s > o.l && x < o.r && y + s > o.t && y < o.b)) continue;
      const img = document.createElement('img');
      img.src = ST[pick(['sparkle', 'star', 'heart', 'sparkle', 'flower'], k + 800)];
      img.alt = '';
      img.style.cssText = `left:${x.toFixed(0)}px;top:${y.toFixed(0)}px;width:${s}px;height:${s}px;transform:rotate(${Math.round(rnd(k + 900) * 60 - 30)}deg)`;
      layer.appendChild(img);
      placed++;
    }
    board.prepend(layer);
  }

  /** 종이 안에 모든 쪽지가 들어가도록 단 수와 글자 크기를 조절 */
  function fit(paper, msgs) {
    const board = paper.querySelector('.p-board');
    if (!msgs.length) {
      board.innerHTML = '<div class="p-empty">아직 쪽지가 없어요</div>';
      return;
    }
    const avail = board.clientHeight - 14;
    const n = msgs.length;
    const start = n <= 3 ? 2 : n <= 8 ? 3 : n <= 18 ? 4 : 5;
    // 단 수별로 들어가는 가장 큰 글자를 찾고, 그중 글자가 가장 큰 배치를 고릅니다 (최대 26px)
    let best = null;
    for (let cols = Math.max(2, start - 1); cols <= Math.min(6, start + 1); cols++) {
      for (let fs = 26; fs >= 9; fs--) {
        if (best && fs <= best.fs) break;
        if (layout(board, msgs, cols, fs) <= avail) { best = { cols: cols, fs: fs }; break; }
      }
    }
    if (best) layout(board, msgs, best.cols, best.fs);
    else layout(board, msgs, 6, 9);
    board.classList.add('spread'); // 남는 세로 공간을 쪽지 사이에 고르게 나눔
    sprinkle(board);
  }

  function sortMsgs(msgs) {
    return msgs.slice().sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  }

  /** 미리보기: container 너비에 맞춰 축소해서 보여 줌 */
  async function render(container, d) {
    await fontsReady();
    container.innerHTML = '';
    const cw = container.clientWidth || W;
    const holder = document.createElement('div');
    holder.className = 'paper-holder';
    const scaler = document.createElement('div');
    scaler.className = 'paper-scaler';
    holder.appendChild(scaler);
    container.appendChild(holder);
    const paper = build(Object.assign({}, d, { messages: sortMsgs(d.messages) }));
    scaler.appendChild(paper);
    fit(paper, sortMsgs(d.messages));
    const k = Math.min(1, cw / W);
    scaler.style.transform = `scale(${k})`;
    holder.style.width = W * k + 'px';
    holder.style.height = H * k + 'px';
    return paper;
  }

  function loadScript(src) {
    return new Promise((ok, no) => {
      if (document.querySelector(`script[src="${src}"]`)) return ok();
      const s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = () => no(new Error('PDF 도구를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'));
      document.head.appendChild(s);
    });
  }

  async function libs() {
    await loadScript('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js');
    await loadScript('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js');
  }

  /** list: [{className, studentName, title, teacherName, messages}] → 1인 1쪽 PDF */
  async function toPdf(list, filename, onProgress) {
    await Promise.all([libs(), fontsReady()]);
    const stage = document.createElement('div');
    stage.style.cssText = `position:absolute;left:-${W * 3}px;top:0;width:${W}px;`;
    document.body.appendChild(stage);
    try {
      const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
      for (let i = 0; i < list.length; i++) {
        const d = list[i];
        const msgs = sortMsgs(d.messages);
        const paper = build(Object.assign({}, d, { messages: msgs }));
        stage.appendChild(paper);
        fit(paper, msgs);
        const canvas = await window.html2canvas(paper, { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false, width: W, height: H });
        if (i) pdf.addPage();
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, 297);
        stage.removeChild(paper);
        if (onProgress) onProgress(i + 1, list.length);
      }
      pdf.save(filename);
    } finally {
      stage.remove();
    }
  }

  /** 브라우저 인쇄 (프린터로 바로 또는 'PDF로 저장') */
  async function print(list) {
    await fontsReady();
    let area = document.getElementById('printArea');
    if (!area) { area = document.createElement('div'); area.id = 'printArea'; document.body.appendChild(area); }
    area.innerHTML = '';
    list.forEach(d => {
      const msgs = sortMsgs(d.messages);
      const paper = build(Object.assign({}, d, { messages: msgs }));
      area.appendChild(paper);
      fit(paper, msgs);
    });
    window.print();
  }

  return { render, toPdf, print, fontsReady };
})();
