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

  function build(d) {
    const el = document.createElement('div');
    el.className = 'paper';
    const year = new Date().getFullYear();
    el.innerHTML = `
      <div class="p-corner"></div><div class="p-corner2"></div>
      <div class="p-inner">
        <header class="p-head">
          <div>
            <div class="p-tag">${esc(d.className || '')} · ROLLING PAPER · ${year}</div>
            <h1 class="p-name">${esc(d.studentName)}<span class="p-to">에게</span></h1>
          </div>
          ${d.title ? `<div class="p-stamp">${esc(d.title)}</div>` : ''}
        </header>
        <div class="p-board"></div>
        <footer class="p-foot">${esc(d.className || '')} ${d.teacherName ? '담임 ' + esc(d.teacherName) + ' 선생님과 ' : ''}친구들이 · ${d.messages.length}장의 마음</footer>
      </div>`;
    return el;
  }

  function rot(i) { return ((i * 37) % 7 - 3) * 0.45; }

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
      const n = document.createElement('div');
      n.className = 'note ' + (m.color || 'cream');
      n.style.transform = `rotate(${rot(i)}deg)`;
      n.innerHTML = esc(m.content) + (m.fromName ? `<span class="from">- ${esc(m.fromName)}</span>` : '');
      let best = colEls[0];
      colEls.forEach(c => { if (c.offsetHeight < best.offsetHeight) best = c; });
      best.appendChild(n);
    });
    return Math.max.apply(null, colEls.map(c => c.offsetHeight));
  }

  /** 종이 안에 모든 쪽지가 들어가도록 단 수와 글자 크기를 조절 */
  function fit(paper, msgs) {
    const board = paper.querySelector('.p-board');
    if (!msgs.length) {
      board.innerHTML = '<div class="p-empty">아직 쪽지가 없어요</div>';
      return;
    }
    const avail = board.clientHeight - 6;
    const n = msgs.length;
    const start = n <= 2 ? 1 : n <= 6 ? 2 : n <= 15 ? 3 : 4;
    // 단 수별로 들어가는 가장 큰 글자를 찾고, 그중 글자가 가장 큰 배치를 고릅니다
    let best = null;
    for (let cols = Math.max(1, start - 1); cols <= Math.min(6, start + 2); cols++) {
      for (let fs = 34; fs >= 9; fs--) {
        if (best && fs <= best.fs) break;
        if (layout(board, msgs, cols, fs) <= avail) { best = { cols: cols, fs: fs }; break; }
      }
    }
    if (best) layout(board, msgs, best.cols, best.fs);
    else layout(board, msgs, 6, 9);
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
