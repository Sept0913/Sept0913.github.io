// 毛概背诵 · 50 题完全遮挡背诵、默写判分、小测与往年真题
(function () {
  'use strict';

  const DATA = window.MAO_QUESTIONS || [];
  const EXAMS = window.MAO_EXAMS || [];
  const STRATEGY = window.MAO_STRATEGY || {};
  const STORE_KEY = 'mao_68_recite_progress_v2';

  const $ = (id) => document.getElementById(id);

  function loadProgress() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); }
    catch (e) { return {}; }
  }

  const state = {
    current: 1,
    mode: 'card',           // card | test | quiz | overview | exams | strategy
    answerVisible: false,   // 默认完全不渲染答案正文，零透底零高度泄露
    mnemonicVisible: false,
    quickFilter: 'none',    // none | must | hot | wrong
    quiz: [],
    examTerm: 'all',
    examType: 'all',
    examOpenSet: new Set(),
    examAllOpen: false,
    strategySec: 'hot2026',
    progress: loadProgress()
  };

  const tags = ['全部章节', ...Array.from(new Set(DATA.map((x) => x.tag)))];

  function pad2(n) { return String(n).padStart(2, '0'); }

  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state.progress)); } catch (e) {}
    renderStats();
    renderList();
  }

  let toastTimer = null;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 1700);
  }

  function escapeHtml(s) {
    return (s || '').toString().replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function normalize(s) {
    return (s || '').toString().replace(/[，。、“”‘’；：！？（）()《》【】\[\]\s\-_—·,.!?;:]/g, '').toLowerCase();
  }

  function currentItem() {
    return DATA.find((x) => x.id === state.current) || DATA[0];
  }

  // ==================== 答案结构化层次排版与核心得分词高亮 ====================
  function highlightPhrases(escapedText, phrases) {
    if (!phrases || !phrases.length) return escapedText;
    // 长短语优先匹配，避免子串互相截断
    const sorted = Array.from(new Set(phrases.filter(Boolean)))
      .sort((a, b) => b.length - a.length);
    const escRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // 第一条/核心短语用荧光高亮，其余用朱红加粗或交替增强层次
    const hlSet = new Set(sorted.slice(0, Math.max(1, Math.ceil(sorted.length / 3))));
    const pattern = new RegExp(sorted.map((p) => escRegex(escapeHtml(p))).join('|'), 'g');
    return escapedText.replace(pattern, (m) => {
      const cls = hlSet.has(m) || m.length >= 12 ? 'ans-hl' : 'ans-kw';
      return `<mark class="${cls}">${m}</mark>`;
    });
  }

  function formatInline(raw, phrases) {
    let html = escapeHtml(raw);
    // 自动给段首/条首短标题加粗（如“实践层：”“总体内涵：”“第一要义：”）
    const leadMatch = html.match(/^([^，。；：:（）()]{1,12}(?:（[^）]{1,12}）)?[：:])(\s*)/);
    if (leadMatch) {
      const lead = leadMatch[1];
      const rest = html.slice(leadMatch[0].length);
      return `<span class="ans-lead">${lead}</span>${highlightPhrases(rest, phrases)}`;
    }
    return highlightPhrases(html, phrases);
  }

  function formatRichAnswer(answer, phrases) {
    const lines = (answer || '').split(/\n+/).map((l) => l.trim()).filter(Boolean);
    const blocks = lines.map((line) => {
      // 小节标题（以冒号结尾的独立短行）
      if (/[：:]$/.test(line) && line.length <= 28) {
        return `<div class="ans-heading">${escapeHtml(line.replace(/[：:]$/, ''))}</div>`;
      }
      // 编号条目：（1） / 1. / ① / ·
      const itemMatch = line.match(/^(?:（(\d+)）|(\d+)\.|([①②③④⑤⑥⑦⑧⑨⑩])|·)\s*(.+)$/);
      if (itemMatch) {
        const num = itemMatch[1] || itemMatch[2] || itemMatch[3] || '·';
        const content = itemMatch[4];
        return `<div class="ans-item"><span class="ans-num">${escapeHtml(num)}</span><div class="ans-text">${formatInline(content, phrases)}</div></div>`;
      }
      // 普通概述段落
      return `<p class="ans-para">${formatInline(line, phrases)}</p>`;
    });
    return `<div class="ans-block">${blocks.join('')}</div>`;
  }

  // ==================== 默写关键点提取与智能判分 ====================
  function extractKeypoints(answer, curatedHl) {
    if (curatedHl && curatedHl.length >= 3) {
      return curatedHl.slice(0, 20);
    }
    const cleaned = (answer || '')
      .replace(/（[^）]{1,18}）/g, ' ')
      .replace(/\n+/g, '。');

    const raw = cleaned
      .split(/(?:[①②③④⑤⑥⑦⑧⑨⑩]|\d+\.|[。；;])/g)
      .map((s) => s.trim())
      .filter(Boolean);

    const pts = [];
    for (const part of raw) {
      const stripped = part.replace(/^[^，。；：:]{1,10}[：:]\s*/, '').trim();
      if (!stripped) continue;
      const chunks = stripped.split(/[，,、]/).map((s) => s.trim()).filter(Boolean);
      for (const c of chunks) {
        if (normalize(c).length >= 4) pts.push(c);
      }
    }

    const seen = new Set();
    return pts.filter((p) => {
      const n = normalize(p);
      if (seen.has(n)) return false;
      seen.add(n);
      return true;
    }).slice(0, 20);
  }

  function bigrams(str) {
    const set = new Set();
    for (let i = 0; i < str.length - 1; i++) set.add(str.slice(i, i + 2));
    return set;
  }

  function scoreAnswer(input, answer, curatedHl) {
    const pts = extractKeypoints(answer, curatedHl);
    const ni = normalize(input);
    if (!ni) {
      return { score: 0, hits: pts.map((p) => ({ text: p, hit: false })) };
    }
    const inChars = new Set(ni.split(''));
    const inBigrams = bigrams(ni);

    const hits = pts.map((p) => {
      const np = normalize(p);
      let hit = ni.includes(np) || (np.includes(ni) && ni.length >= 6);
      if (!hit && np.length >= 4) {
        const pChars = Array.from(new Set(np.split('')));
        const charRatio = pChars.filter((c) => inChars.has(c)).length / pChars.length;
        const pBg = Array.from(bigrams(np));
        const bgRatio = pBg.length ? pBg.filter((b) => inBigrams.has(b)).length / pBg.length : 0;
        if (charRatio >= 0.62 || bgRatio >= 0.42) hit = true;
      }
      return { text: p, hit };
    });

    const hitCount = hits.filter((x) => x.hit).length;
    const coverage = pts.length ? hitCount / pts.length : 0;
    const ansChars = Array.from(new Set(normalize(answer).split('')));
    const charRate = ansChars.length ? ansChars.filter((c) => inChars.has(c)).length / ansChars.length : 0;
    const score = Math.round(Math.min(100, coverage * 85 + charRate * 15));
    return { score, hits };
  }

  // ==================== 筛选逻辑 ====================
  function isWeakItem(item) {
    const p = state.progress[item.id] || {};
    return p.status === 'bad' || p.status === 'mid' || (Number.isFinite(p.bestScore) && p.bestScore < 60);
  }

  function filteredData() {
    const q = normalize($('search').value);
    const tag = $('tagFilter').value;
    return DATA.filter((item) => {
      if (state.quickFilter === 'wrong' && !isWeakItem(item)) return false;
      if (state.quickFilter === 'must' && item.tier !== '极高频') return false;
      if (state.quickFilter === 'hot' && !item.hot2026) return false;
      if (tag && tag !== '全部章节' && item.tag !== tag) return false;
      if (q && !normalize(item.q + item.a + item.tag + (item.mnemonic || '')).includes(q)) return false;
      return true;
    });
  }

  function setQuickFilter(qf) {
    state.quickFilter = qf;
    document.querySelectorAll('#quickFilterGroup .qpill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.qf === qf);
    });
    const list = filteredData();
    if (list.length && !list.some((x) => x.id === state.current)) {
      state.current = list[0].id;
      state.answerVisible = false;
      state.mnemonicVisible = false;
    }
    renderAll();
  }

  // ==================== 统计与左侧列表 ====================
  function renderStats() {
    const values = DATA.map((x) => state.progress[x.id] || {});
    const done = values.filter((x) => x.status === 'good').length;
    const weak = DATA.filter((x) => isWeakItem(x)).length;
    const scored = values.filter((x) => Number.isFinite(x.bestScore));
    const avg = scored.length ? Math.round(scored.reduce((s, x) => s + x.bestScore, 0) / scored.length) : 0;

    $('statTotal').textContent = DATA.length;
    $('statDone').textContent = done;
    $('statWeak').textContent = weak;
    $('statBest').textContent = avg + '%';
    $('progressBar').style.width = (DATA.length ? Math.round((done / DATA.length) * 100) : 0) + '%';
  }

  function renderList() {
    const list = filteredData();
    $('visibleCount').textContent = `共 ${list.length} 题`;
    $('questionList').innerHTML = list.map((item) => {
      const p = state.progress[item.id] || {};
      const cls = p.status || '';
      const shortTag = item.tag.replace(/（.*?）|\(.*?\)/g, '');
      return `
        <button class="qitem ${item.id === state.current ? 'active' : ''}" data-id="${item.id}" type="button">
          <span class="qnum">${pad2(item.id)}</span>
          <span class="qbody">
            <span class="qtext">${escapeHtml(item.q)}</span>
            <span class="qsub">${escapeHtml(shortTag)}${item.hot2026 ? ' · 2026热点' : ''}</span>
          </span>
          <span class="status-dot ${cls}" title="${cls === 'good' ? '已掌握' : cls === 'mid' ? '模糊' : cls === 'bad' ? '薄弱' : '未背'}"></span>
        </button>
      `;
    }).join('') || '<div style="padding:20px 12px;text-align:center;color:var(--text-3);font-size:13px;">当前筛选下暂无题目</div>';
  }

  // ==================== 当前题目渲染（零泄露遮挡） ====================
  function renderCurrent() {
    const item = currentItem();
    const p = state.progress[item.id] || {};

    $('questionId').textContent = `${pad2(item.id)} / ${DATA.length}`;
    $('currentTag').textContent = item.tag;
    $('currentTier').textContent = item.tier + (item.hot2026 ? ' · 2026热点' : '');
    $('questionExams').innerHTML = (item.exams || [])
      .map((ex) => `<span class="exam-chip">${escapeHtml(ex)}</span>`)
      .join('');
    $('questionText').textContent = item.q;

    if (item.mnemonic) {
      $('mnemonicRow').hidden = false;
      $('mnemonicText').textContent = item.mnemonic;
      $('mnemonicText').hidden = !state.mnemonicVisible;
      $('peekMnemonicBtn').textContent = state.mnemonicVisible ? '收起口诀' : '查看记忆口诀';
    } else {
      $('mnemonicRow').hidden = true;
    }

    // 核心：未显示答案时，完全清空并隐藏正文 DOM，只展示固定高度的不透明遮挡板
    const cover = $('answerCover');
    const revealed = $('answerRevealed');
    const answerText = $('answerText');

    if (state.answerVisible) {
      cover.hidden = true;
      answerText.innerHTML = formatRichAnswer(item.a, item.hl);
      revealed.hidden = false;
      $('toggleAnswer').textContent = '收起答案';
    } else {
      answerText.innerHTML = '';
      revealed.hidden = true;
      cover.hidden = false;
      $('toggleAnswer').textContent = '查看答案';
    }

    // 同步默写区
    $('testQuestionId').textContent = `${pad2(item.id)} / ${DATA.length} · ${item.tag}`;
    $('testQuestionText').textContent = item.q;
    $('testBestPill').textContent = Number.isFinite(p.bestScore) ? `历史最高 ${p.bestScore} 分` : '暂无默写记录';
  }

  function selectQuestion(id, targetMode) {
    state.current = id;
    state.answerVisible = false;
    state.mnemonicVisible = false;
    $('userAnswer').value = '';
    resetScore();
    if (targetMode) switchMode(targetMode);
    renderAll();
    setDrawer(false);

    const activeBtn = $('questionList').querySelector(`.qitem[data-id="${id}"]`);
    if (activeBtn) activeBtn.scrollIntoView({ block: 'nearest' });
  }

  function toggleAnswerVisibility() {
    state.answerVisible = !state.answerVisible;
    renderCurrent();
  }

  function nextQuestion(delta) {
    const list = filteredData();
    if (!list.length) return toast('当前筛选下没有题目');
    const idx = list.findIndex((x) => x.id === state.current);
    const nextItem = list[(idx + delta + list.length) % list.length] || list[0];
    selectQuestion(nextItem.id);
  }

  function randomPick() {
    const list = filteredData();
    if (!list.length) return toast('当前筛选下没有题目');
    let pool = list.filter((x) => x.id !== state.current);
    if (!pool.length) pool = list;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    selectQuestion(picked.id);
  }

  function markStatus(status) {
    const id = state.current;
    state.progress[id] = { ...(state.progress[id] || {}), status, last: Date.now() };
    save();
    toast(status === 'good' ? '已标记为：会了' : status === 'mid' ? '已标记为：模糊' : '已加入薄弱题池');
    if ($('autoNext').checked) {
      setTimeout(() => nextQuestion(1), 180);
    }
  }

  // ==================== 默写检验 ====================
  function resetScore() {
    $('scorePanel').hidden = true;
    $('scoreRing').style.setProperty('--score', 0);
    $('scoreNum').textContent = '0';
    $('keypoints').innerHTML = '';
    $('stdAnswer').textContent = '';
  }

  function checkCurrent() {
    const item = currentItem();
    const result = scoreAnswer($('userAnswer').value, item.a, item.hl);
    $('scorePanel').hidden = false;
    $('scoreRing').style.setProperty('--score', result.score);
    $('scoreNum').textContent = result.score;
    $('scoreTip').textContent = result.score >= 85
      ? '主干要点覆盖很稳'
      : result.score >= 60
        ? '基础不错，补全红色遗漏要点即可拿满'
        : '建议先对照参考答案梳理逻辑，再复述一遍';
    $('keypoints').innerHTML = result.hits
      .map((k) => `<span class="kp ${k.hit ? 'hit' : 'miss'}">${k.hit ? '✓' : '×'} ${escapeHtml(k.text)}</span>`)
      .join('');
    $('stdAnswer').innerHTML = formatRichAnswer(item.a, item.hl);

    const old = state.progress[item.id] || {};
    const newStatus = result.score >= 85 ? 'good' : result.score >= 60 ? 'mid' : 'bad';
    state.progress[item.id] = {
      ...old,
      bestScore: Math.max(old.bestScore || 0, result.score),
      status: old.status === 'good' ? 'good' : newStatus,
      last: Date.now()
    };
    save();
    $('testBestPill').textContent = `历史最高 ${state.progress[item.id].bestScore} 分`;
  }

  // ==================== 随机小测 ====================
  function buildQuiz(n) {
    const pool = filteredData();
    if (!pool.length) return toast('当前筛选下没有题目');
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    state.quiz = shuffled.slice(0, Math.min(n, shuffled.length));
    $('quizBox').innerHTML = state.quiz.map((item, i) => `
      <div class="quiz-item" data-qid="${item.id}">
        <h3>${i + 1}. ${escapeHtml(item.q)} <span class="tag-pill" style="margin-left:6px">第 ${pad2(item.id)} 题</span></h3>
        <textarea placeholder="默写得分要点…"></textarea>
        <div class="quiz-result"></div>
      </div>
    `).join('');
    toast(`已抽取 ${state.quiz.length} 题`);
  }

  function submitQuiz() {
    if (!state.quiz.length) return toast('请先点击上方抽取题目');
    let sum = 0;
    document.querySelectorAll('.quiz-item').forEach((card) => {
      const id = Number(card.dataset.qid);
      const item = DATA.find((x) => x.id === id);
      const ans = card.querySelector('textarea').value;
      const result = scoreAnswer(ans, item.a, item.hl);
      sum += result.score;
      const p = state.progress[id] || {};
      state.progress[id] = {
        ...p,
        bestScore: Math.max(p.bestScore || 0, result.score),
        status: result.score >= 85 ? 'good' : result.score >= 60 ? 'mid' : 'bad',
        last: Date.now()
      };
      const missHtml = result.hits.filter((x) => !x.hit).slice(0, 6)
        .map((x) => `<span class="kp miss">× ${escapeHtml(x.text)}</span>`).join('');
      card.querySelector('.quiz-result').innerHTML = `
        <div style="margin-bottom:8px;font-weight:600">本题得分：${result.score} 分</div>
        <div class="keypoints" style="margin-bottom:10px">${missHtml || '<span class="kp hit">✓ 关键点覆盖完整</span>'}</div>
        <div style="font-size:12px;color:var(--text-3);margin-bottom:6px">参考答案</div>
        ${formatRichAnswer(item.a, item.hl)}
      `;
      card.querySelector('.quiz-result').classList.add('show');
    });
    save();
    toast(`交卷完成，平均分 ${Math.round(sum / state.quiz.length)} 分`);
  }

  // ==================== 50 题总览 ====================
  function renderOverview() {
    const list = filteredData();
    $('overview').innerHTML = list.map((item) => {
      const p = state.progress[item.id] || {};
      const dotCls = p.status || '';
      return `
        <details class="ov-detail">
          <summary>
            <span style="display:flex;align-items:center;gap:10px">
              <span class="status-dot ${dotCls}" style="margin:0"></span>
              <span class="qnum">${pad2(item.id)}</span>
              <span>${escapeHtml(item.q)}</span>
            </span>
            <span class="tag-pill">${escapeHtml(item.tag)}</span>
          </summary>
          <div class="ov-body">${formatRichAnswer(item.a, item.hl)}
            <div class="ov-actions">
              <button class="jump-btn js-goto-q" data-qid="${item.id}" data-target="card" type="button">去背诵卡</button>
              <button class="jump-btn js-goto-q" data-qid="${item.id}" data-target="test" type="button">去默写</button>
            </div>
          </div>
        </details>
      `;
    }).join('');
  }

  // ==================== 往年真题（100% 不透明遮挡） ====================
  function renderExams() {
    const terms = [{ id: 'all', label: '全部 8 学期' }, ...EXAMS.map((e) => ({ id: e.id, label: e.term }))];
    $('examTermTabs').innerHTML = terms.map((t) =>
      `<button class="chip ${state.examTerm === t.id ? 'active' : ''}" data-term="${t.id}" type="button">${t.label}</button>`
    ).join('');

    document.querySelectorAll('#examTypeTabs .chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.etype === state.examType);
    });
    $('toggleAllExamAns').textContent = state.examAllOpen ? '收起全部答案' : '展开全部答案';

    const papers = state.examTerm === 'all' ? EXAMS : EXAMS.filter((e) => e.id === state.examTerm);
    let html = '';

    papers.forEach((paper) => {
      const qs = paper.questions.filter((item) => state.examType === 'all' || item.type === state.examType);
      if (!qs.length) return;

      html += `
        <div class="exam-paper">
          <div class="exam-paper-head">
            <h3>${escapeHtml(paper.title)}</h3>
            <span class="exam-paper-meta">${escapeHtml(paper.meta)}</span>
          </div>
          ${qs.map((item) => {
            const isOpen = state.examAllOpen || state.examOpenSet.has(item.id);
            const mats = (item.materials && item.materials.length)
              ? `<div class="exam-materials">${item.materials.map((m) => `<p>${escapeHtml(m)}</p>`).join('')}</div>`
              : '';
            const jumps = (item.qIds || []).map((qid) =>
              `<button class="jump-btn js-goto-q" data-qid="${qid}" data-target="card" type="button">背第 ${pad2(qid)} 题</button>`
            ).join('');

            const relatedHl = (item.qIds || []).flatMap((qid) => {
              const qObj = DATA.find((x) => x.id === qid);
              return (qObj && qObj.hl) ? qObj.hl : [];
            });
            const answerBlock = isOpen
              ? `<div class="exam-ans">
                   <div class="answer-revealed-head">
                     <span>参考答案</span>
                     <button class="subtle-link js-toggle-exam-ans" data-eid="${item.id}" type="button">收起答案</button>
                   </div>
                   ${formatRichAnswer(item.answer, relatedHl)}
                 </div>`
              : `<button class="exam-cover js-toggle-exam-ans" data-eid="${item.id}" type="button">
                   <svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
                   <span>查看参考答案</span>
                 </button>`;

            return `
              <article class="exam-card">
                <div class="exam-card-top">
                  <span class="tag-pill accent">${paper.term} · ${item.num} · ${item.score}</span>
                  <span class="tag-pill">${item.chapter}</span>
                </div>
                ${mats}
                <div class="exam-prompt">${escapeHtml(item.prompt)}</div>
                ${jumps ? `<div class="exam-footer"><div class="pill-row">${jumps}</div></div>` : ''}
                ${answerBlock}
              </article>
            `;
          }).join('')}
        </div>
      `;
    });

    $('examsContainer').innerHTML = html || '<div class="s-card">暂无匹配真题。</div>';
  }

  // ==================== 答题技巧 ====================
  function renderStrategy() {
    document.querySelectorAll('#strategyTabs .chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.ssec === state.strategySec);
    });
    const el = $('strategyContainer');
    const sec = state.strategySec;

    if (sec === 'hot2026') {
      el.innerHTML = (STRATEGY.hotspots2026 || []).map((h) => `
        <div class="s-card hotspot">
          <div class="exam-card-top">
            <span class="tag-pill accent">${h.badge}</span>
            <h3 style="margin:0">${h.event}</h3>
          </div>
          <div style="font-size:13px;color:var(--text-2);margin:6px 0"><strong>材料关键词：</strong>${h.keywords}</div>
          <div style="font-size:14px;line-height:1.75"><strong>对应默写考点：</strong>${h.targets}</div>
          <div class="pill-row" style="margin-top:10px">
            ${(h.qIds || []).map((qid) => {
              const t = DATA.find((x) => x.id === qid);
              return t ? `<button class="jump-btn js-goto-q" data-qid="${qid}" data-target="card" type="button">第 ${pad2(qid)} 题 · ${escapeHtml(t.q.slice(0, 14))}…</button>` : '';
            }).join('')}
          </div>
        </div>
      `).join('');
      return;
    }

    if (sec === 'formulas') {
      el.innerHTML = `
        <div class="s-grid">
          ${(STRATEGY.formulas || []).map((f) => `
            <div class="s-card">
              <h3>${f.title}</h3>
              <ul>${f.items.map((x) => `<li>${x}</li>`).join('')}</ul>
            </div>
          `).join('')}
        </div>
        <div class="s-card">
          <h3>绕弯设问 → 教材原考点翻译表</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>考卷绕弯问法</th><th>实际考查知识点</th><th>直达</th></tr></thead>
              <tbody>
                ${(STRATEGY.decoders || []).map((d) => `
                  <tr>
                    <td><strong>${d.tricky}</strong></td>
                    <td>${d.real}</td>
                    <td><button class="jump-btn js-goto-q" data-qid="${d.qId}" data-target="card" type="button">第 ${pad2(d.qId)} 题</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
      return;
    }

    if (sec === 'compare') {
      el.innerHTML = `
        <div class="table-wrap">
          <table>
            <thead><tr><th>理论成果</th><th>回答的时代课题（个性必背）</th><th>精髓 / 灵魂 / 核心</th><th>历史地位</th><th>直达</th></tr></thead>
            <tbody>
              ${(STRATEGY.theoryTable || []).map((r) => `
                <tr>
                  <td><strong>${r.name}</strong></td>
                  <td style="color:var(--accent);font-weight:600">${r.q}</td>
                  <td>${r.core}</td>
                  <td>${r.status}</td>
                  <td><button class="jump-btn js-goto-q" data-qid="${r.qId}" data-target="card" type="button">第 ${pad2(r.qId)} 题</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
      return;
    }

    if (sec === 'qa') {
      el.innerHTML = (STRATEGY.qaList || []).map((item) => `
        <div class="s-card">
          <h3 style="color:var(--accent)">Q：${item.q}</h3>
          <div style="font-size:14px;line-height:1.78">${item.a}</div>
        </div>
      `).join('');
    }
  }

  // ==================== 模式切换与抽屉 ====================
  function switchMode(mode) {
    state.mode = mode;
    document.querySelectorAll('.nav-tab, .m-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });
    ['card', 'test', 'quiz', 'overview', 'exams', 'strategy'].forEach((m) => {
      $(m + 'Panel').classList.toggle('hidden-panel', m !== mode);
    });
    $('mainLayout').classList.toggle('full-width', mode === 'exams' || mode === 'strategy');

    if (mode === 'overview') renderOverview();
    if (mode === 'exams') renderExams();
    if (mode === 'strategy') renderStrategy();
    if (mode === 'card' || mode === 'test') renderCurrent();
  }

  function setDrawer(open) {
    $('bankSidebar').classList.toggle('is-open', open);
    $('drawerBackdrop').hidden = !open;
  }

  function speakQuestion() {
    if (!('speechSynthesis' in window)) return toast('当前浏览器不支持朗读');
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(currentItem().q);
    u.lang = 'zh-CN';
    u.rate = 0.95;
    speechSynthesis.speak(u);
  }

  function renderAll() {
    renderStats();
    renderList();
    renderCurrent();
    if (state.mode === 'overview') renderOverview();
    if (state.mode === 'exams') renderExams();
    if (state.mode === 'strategy') renderStrategy();
  }

  // ==================== 事件绑定 ====================
  function init() {
    $('tagFilter').innerHTML = tags.map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('');

    document.querySelectorAll('.nav-tab, .m-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchMode(btn.dataset.mode));
    });
    $('brandHome').addEventListener('click', (e) => { e.preventDefault(); switchMode('card'); });

    $('drawerToggle').addEventListener('click', () => {
      if (state.mode === 'exams' || state.mode === 'strategy') switchMode('card');
      setDrawer(true);
    });
    $('drawerBackdrop').addEventListener('click', () => setDrawer(false));

    $('themeToggle').addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme') || 'light';
      const next = cur === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('mao_ui_theme', next); } catch (e) {}
    });

    $('randomTopBtn').addEventListener('click', () => {
      if (state.mode !== 'card' && state.mode !== 'test') switchMode('card');
      randomPick();
    });

    $('resetProgress').addEventListener('click', () => {
      if (!Object.keys(state.progress).length) return toast('当前暂无进度记录');
      if (confirm('确定清空全部背诵与默写记录？')) {
        state.progress = {};
        save();
        resetScore();
        toast('已重置全部进度');
      }
    });

    $('search').addEventListener('input', () => renderAll());
    $('tagFilter').addEventListener('change', () => {
      const list = filteredData();
      if (list.length && !list.some((x) => x.id === state.current)) {
        state.current = list[0].id;
        state.answerVisible = false;
        state.mnemonicVisible = false;
      }
      renderAll();
    });

    $('quickFilterGroup').addEventListener('click', (e) => {
      const btn = e.target.closest('.qpill[data-qf]');
      if (!btn) return;
      setQuickFilter(btn.dataset.qf);
    });

    $('questionList').addEventListener('click', (e) => {
      const btn = e.target.closest('.qitem[data-id]');
      if (!btn) return;
      selectQuestion(Number(btn.dataset.id));
    });

    // 背诵卡
    $('answerCover').addEventListener('click', toggleAnswerVisibility);
    $('hideAnswerInline').addEventListener('click', toggleAnswerVisibility);
    $('toggleAnswer').addEventListener('click', toggleAnswerVisibility);
    $('peekMnemonicBtn').addEventListener('click', () => {
      state.mnemonicVisible = !state.mnemonicVisible;
      renderCurrent();
    });
    $('prevBtn').addEventListener('click', () => nextQuestion(-1));
    $('nextBtn').addEventListener('click', () => nextQuestion(1));
    $('randomBtn').addEventListener('click', randomPick);
    $('speakBtn').addEventListener('click', speakQuestion);
    $('goTestBtn').addEventListener('click', () => switchMode('test'));

    document.querySelectorAll('.grade-btn[data-grade]').forEach((btn) => {
      btn.addEventListener('click', () => markStatus(btn.dataset.grade));
    });

    // 默写
    $('checkBtn').addEventListener('click', checkCurrent);
    $('clearAnswer').addEventListener('click', () => { $('userAnswer').value = ''; resetScore(); });
    $('copyStd').addEventListener('click', () => {
      if (navigator.clipboard) navigator.clipboard.writeText(currentItem().a).then(() => toast('已复制参考答案'));
    });
    $('testPrevBtn').addEventListener('click', () => nextQuestion(-1));
    $('testNextBtn').addEventListener('click', () => nextQuestion(1));
    $('userAnswer').addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        checkCurrent();
      }
    });

    // 小测
    $('buildQuiz5').addEventListener('click', () => buildQuiz(5));
    $('buildQuiz10').addEventListener('click', () => buildQuiz(10));
    $('buildQuiz20').addEventListener('click', () => buildQuiz(20));
    $('submitQuiz').addEventListener('click', submitQuiz);

    // 总览
    $('expandAllOverview').addEventListener('click', () => {
      $('overview').querySelectorAll('details').forEach((d) => { d.open = true; });
    });
    $('collapseAllOverview').addEventListener('click', () => {
      $('overview').querySelectorAll('details').forEach((d) => { d.open = false; });
    });

    // 真题
    $('examTermTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.chip[data-term]');
      if (!btn) return;
      state.examTerm = btn.dataset.term;
      renderExams();
    });
    $('examTypeTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.chip[data-etype]');
      if (!btn) return;
      state.examType = btn.dataset.etype;
      renderExams();
    });
    $('toggleAllExamAns').addEventListener('click', () => {
      state.examAllOpen = !state.examAllOpen;
      if (!state.examAllOpen) state.examOpenSet.clear();
      renderExams();
    });

    // 技巧
    $('strategyTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.chip[data-ssec]');
      if (!btn) return;
      state.strategySec = btn.dataset.ssec;
      renderStrategy();
    });

    // 委托点击：真题显隐 & 跳题
    document.body.addEventListener('click', (e) => {
      const toggleExam = e.target.closest('.js-toggle-exam-ans');
      if (toggleExam) {
        const eid = toggleExam.dataset.eid;
        if (state.examAllOpen) {
          state.examAllOpen = false;
          EXAMS.forEach((p) => p.questions.forEach((q) => state.examOpenSet.add(q.id)));
          state.examOpenSet.delete(eid);
        } else if (state.examOpenSet.has(eid)) {
          state.examOpenSet.delete(eid);
        } else {
          state.examOpenSet.add(eid);
        }
        renderExams();
        return;
      }

      const gotoBtn = e.target.closest('.js-goto-q');
      if (gotoBtn) {
        const qid = Number(gotoBtn.dataset.qid);
        const target = gotoBtn.dataset.target || 'card';
        if (state.quickFilter !== 'none') setQuickFilter('none');
        $('tagFilter').value = '全部章节';
        $('search').value = '';
        selectQuestion(qid, target);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });

    // 快捷键
    document.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName || '').toLowerCase();
      if (e.key === 'Escape') { setDrawer(false); return; }
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if (state.mode === 'card') {
        if (e.code === 'Space') {
          e.preventDefault();
          toggleAnswerVisibility();
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          nextQuestion(1);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          nextQuestion(-1);
        } else if (e.key === '1') {
          e.preventDefault();
          markStatus('good');
        } else if (e.key === '2') {
          e.preventDefault();
          markStatus('mid');
        } else if (e.key === '3') {
          e.preventDefault();
          markStatus('bad');
        }
      }
    });

    renderAll();
  }

  init();
})();
