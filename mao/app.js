// 毛概 50 题丝滑背诵室 · 核心交互逻辑
(function () {
  'use strict';

  const DATA = window.MAO_QUESTIONS || [];
  const EXAMS = window.MAO_EXAMS || [];
  const STRATEGY = window.MAO_STRATEGY || {};
  const STORE_KEY = 'mao_50_recite_progress_v1';

  const $ = (id) => document.getElementById(id);

  function loadProgress() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); }
    catch (e) { return {}; }
  }

  const state = {
    current: 1,
    mode: 'card',           // card | test | quiz | overview | exams | strategy
    answerVisible: false,   // 核心：默认严格全遮挡！
    mnemonicVisible: false,
    quickFilter: 'none',    // none | wrong | must | hot
    quiz: [],
    examTerm: 'all',
    examType: 'all',
    examOpenSet: new Set(),
    examAllOpen: false,
    strategySec: 'hot2026',
    progress: loadProgress()
  };

  const tags = ['全部章节', ...Array.from(new Set(DATA.map((x) => x.tag)))];

  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state.progress)); } catch (e) {}
    renderStats();
    renderList();
  }

  let toastTimer = null;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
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

  // ==================== 默写关键点智能提取与判分 ====================
  function extractKeypoints(answer) {
    // 去掉纯标题/结构性标签（如“实践层：”“总体内涵：”“具体内涵（三层…）：”），只保留实质得分短语
    const cleaned = (answer || '')
      .replace(/（[^）]{1,16}）/g, ' ')
      .replace(/\n+/g, '。');

    const raw = cleaned
      .split(/(?:[①②③④⑤⑥⑦⑧⑨⑩]|\d+\.|[。；;])/g)
      .map((s) => s.trim())
      .filter(Boolean);

    let pts = [];
    for (const part of raw) {
      // 去掉段首短标题前缀（如“总体内涵：”“实践层：”“原因：”）
      const stripped = part.replace(/^[^，。；：:]{1,10}[：:]\s*/, '').trim();
      if (!stripped) continue;
      // 拆分为精炼得分短句
      const chunks = stripped.split(/[，,、]/).map((s) => s.trim()).filter(Boolean);
      for (const c of chunks) {
        const nc = normalize(c);
        if (nc.length >= 4) pts.push(c);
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

  function scoreAnswer(input, answer) {
    const pts = extractKeypoints(answer);
    const ni = normalize(input);
    if (!ni) {
      return { score: 0, hits: pts.map((p) => ({ text: p, hit: false })), coverage: 0, charRate: 0 };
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
    const score = Math.round(Math.min(100, coverage * 80 + charRate * 20));
    return { score, hits, coverage, charRate };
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

  function setQuickFilter(type) {
    state.quickFilter = state.quickFilter === type ? 'none' : type;
    $('startWrong').classList.toggle('is-on', state.quickFilter === 'wrong');
    $('startMust').classList.toggle('is-on', state.quickFilter === 'must');
    $('startHot').classList.toggle('is-on', state.quickFilter === 'hot');

    const banner = $('filterBanner');
    if (state.quickFilter === 'none') {
      banner.hidden = true;
    } else {
      const labels = {
        wrong: '🔥 当前模式：只刷薄弱题（标为“不会/模糊”或默写低于 60 分的题目）',
        must: '⭐ 当前模式：只刷极高频必背题（近 8 学期反复考查核心题）',
        hot: '🎯 当前模式：只刷 2026 秋季时事押题重点（江泽民百年 / 入世 25 年 / 1956 七十周年 / 长征 90 年 / 十五五）'
      };
      $('filterBannerText').textContent = labels[state.quickFilter];
      banner.hidden = false;
    }

    const list = filteredData();
    if (list.length && !list.some((x) => x.id === state.current)) {
      state.current = list[0].id;
      state.answerVisible = false;
      state.mnemonicVisible = false;
    }
    if (state.mode === 'exams' || state.mode === 'strategy') switchMode('card');
    renderAll();
  }

  // ==================== 渲染统计与左侧题库 ====================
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
    $('statCurrent').textContent = state.current;
    $('progressBar').style.width = (DATA.length ? Math.round((done / DATA.length) * 100) : 0) + '%';
  }

  function renderList() {
    const list = filteredData();
    $('visibleCount').textContent = `${list.length} 题`;
    $('questionList').innerHTML = list.map((item) => {
      const p = state.progress[item.id] || {};
      const cls = p.status || '';
      const hotBadge = item.hot2026 ? '<span class="qhot">26热</span>' : '';
      return `
        <button class="qitem ${item.id === state.current ? 'active' : ''}" data-id="${item.id}" type="button">
          <div class="qtop">
            <span class="badge">${item.id}</span>
            <span class="qtag">${escapeHtml(item.tag)}</span>
            ${hotBadge}
            <span class="status-dot ${cls}"></span>
          </div>
          <div class="qt">${escapeHtml(item.q)}</div>
        </button>
      `;
    }).join('') || '<div class="qitem"><div class="qt">当前筛选下没有题目，点上方“显示全部 50 题”或换个关键词试试。</div></div>';
  }

  // ==================== 渲染当前背诵卡 & 默写区 ====================
  function renderCurrent() {
    const item = currentItem();
    const p = state.progress[item.id] || {};

    $('questionId').textContent = `第 ${item.id} 题 / 共 ${DATA.length} 题`;
    $('currentTag').textContent = item.tag;
    $('currentTier').textContent = item.tier + (item.hot2026 ? ' · 2026热点' : '');
    $('questionExams').innerHTML = (item.exams || [])
      .map((ex) => `<span class="exam-badge">${escapeHtml(ex)}</span>`)
      .join('');
    $('questionText').textContent = item.q;

    // 口诀（默认折叠不剧透）
    if (item.mnemonic) {
      $('mnemonicRow').hidden = false;
      $('mnemonicText').textContent = '口诀：' + item.mnemonic;
      $('mnemonicText').hidden = !state.mnemonicVisible;
      $('peekMnemonicBtn').textContent = state.mnemonicVisible ? '🙈 收起口诀' : '💡 偷看记忆口诀';
    } else {
      $('mnemonicRow').hidden = true;
    }

    // 核心：全遮挡答案区
    const box = $('answerBox');
    box.textContent = item.a;
    box.classList.toggle('masked', !state.answerVisible);
    $('toggleAnswer').textContent = state.answerVisible ? '🙈 遮挡答案 (Space)' : '👀 显示答案 (Space)';

    // 同步默写区
    $('testQuestionId').textContent = `第 ${item.id} 题 · ${item.tag}`;
    $('testQuestionText').textContent = item.q;
    $('testBestPill').textContent = Number.isFinite(p.bestScore) ? `历史最高 ${p.bestScore} 分` : '暂无默写记录';
    $('stdAnswer').textContent = item.a;
    $('stdAnswer').hidden = true;
  }

  function selectQuestion(id, targetMode) {
    state.current = id;
    state.answerVisible = false;    // 切题立刻重新全遮挡！
    state.mnemonicVisible = false;
    $('userAnswer').value = '';
    resetScore();
    if (targetMode) switchMode(targetMode);
    renderAll();

    // 左侧滚动对齐当前题
    const activeBtn = $('questionList').querySelector(`.qitem[data-id="${id}"]`);
    if (activeBtn) activeBtn.scrollIntoView({ block: 'nearest' });
  }

  function toggleAnswerVisibility() {
    state.answerVisible = !state.answerVisible;
    renderCurrent();
  }

  function nextQuestion(delta) {
    const list = filteredData();
    if (!list.length) return toast('当前筛选没有题目');
    const idx = list.findIndex((x) => x.id === state.current);
    const nextItem = list[(idx + delta + list.length) % list.length] || list[0];
    selectQuestion(nextItem.id);
  }

  function randomPick() {
    const list = filteredData();
    if (!list.length) return toast('当前筛选没有题目');
    let pool = list.filter((x) => x.id !== state.current);
    if (!pool.length) pool = list;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    selectQuestion(picked.id);
  }

  function markStatus(status) {
    const id = state.current;
    state.progress[id] = { ...(state.progress[id] || {}), status, last: Date.now() };
    save();
    const label = status === 'good' ? '✅ 已标为：会了' : status === 'mid' ? '🟡 已标为：模糊' : '🔴 已加入薄弱题池';
    toast(label);
    if ($('autoNext').checked) {
      setTimeout(() => nextQuestion(1), 220);
    }
  }

  // ==================== 默写检验 ====================
  function resetScore() {
    $('scoreRing').style.setProperty('--score', 0);
    $('scoreNum').textContent = '0';
    $('scoreTip').textContent = '先完成一次默写';
    $('keypoints').innerHTML = '';
    $('stdAnswer').hidden = true;
  }

  function checkCurrent() {
    const item = currentItem();
    const result = scoreAnswer($('userAnswer').value, item.a);
    $('scoreRing').style.setProperty('--score', result.score);
    $('scoreNum').textContent = result.score;
    $('scoreTip').textContent = result.score >= 85
      ? '很稳！得分主干基本覆盖'
      : result.score >= 60
        ? '有基础，补齐红色遗漏关键点就稳了'
        : '先看下方参考答案，再遮挡复述一遍';
    $('keypoints').innerHTML = result.hits
      .map((k) => `<span class="kp ${k.hit ? 'hit' : 'miss'}">${k.hit ? '✓' : '×'} ${escapeHtml(k.text)}</span>`)
      .join('');
    $('stdAnswer').hidden = false;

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
    if (!pool.length) return toast('当前筛选没有题目');
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    state.quiz = shuffled.slice(0, Math.min(n, shuffled.length));
    $('quizBox').innerHTML = state.quiz.map((item, i) => `
      <div class="quiz-card" data-qid="${item.id}">
        <h3>${i + 1}. ${escapeHtml(item.q)} <span style="color:var(--muted);font-weight:500">｜第 ${item.id} 题 · ${escapeHtml(item.tag)}</span></h3>
        <textarea placeholder="在这里默写关键得分点…"></textarea>
        <div class="quiz-result"></div>
      </div>
    `).join('');
    toast(`已生成 ${state.quiz.length} 题模拟小测`);
  }

  function submitQuiz() {
    if (!state.quiz.length) return toast('请先点击上方生成 5 / 10 / 20 题');
    let sum = 0;
    document.querySelectorAll('.quiz-card').forEach((card) => {
      const id = Number(card.dataset.qid);
      const item = DATA.find((x) => x.id === id);
      const ans = card.querySelector('textarea').value;
      const result = scoreAnswer(ans, item.a);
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
        <div style="margin-bottom:6px"><b>本题得分：${result.score} 分</b></div>
        <div class="keypoints" style="margin-bottom:8px">${missHtml || '<span class="kp hit">✓ 关键点覆盖很好！</span>'}</div>
        <div style="color:var(--muted);margin-bottom:4px">参考答案：</div>
        <div style="white-space:pre-wrap">${escapeHtml(item.a)}</div>
      `;
      card.querySelector('.quiz-result').classList.add('show');
    });
    save();
    toast(`交卷完成！平均分 ${Math.round(sum / state.quiz.length)} 分`);
  }

  // ==================== 50 题总览（默认全折叠） ====================
  function renderOverview() {
    const list = filteredData();
    $('overview').innerHTML = list.map((item) => {
      const p = state.progress[item.id] || {};
      const mark = p.status === 'good' ? '✅' : p.status === 'mid' ? '🟡' : p.status === 'bad' ? '🔴' : '▫️';
      return `
        <details class="detail">
          <summary>
            <span>${mark} ${item.id}. ${escapeHtml(item.q)}</span>
            <span class="qtag">${escapeHtml(item.tag)}</span>
          </summary>
          <div class="detail-body">${escapeHtml(item.a)}
            <div class="detail-actions">
              <button class="btn sm primary js-goto-q" data-qid="${item.id}" data-target="card" type="button">去背诵卡全遮挡默背</button>
              <button class="btn sm js-goto-q" data-qid="${item.id}" data-target="test" type="button">去默写检验</button>
            </div>
          </div>
        </details>
      `;
    }).join('');
  }

  // ==================== 往年真题（答案默认全遮挡） ====================
  function renderExams() {
    const terms = [{ id: 'all', label: '全部 8 学期' }, ...EXAMS.map((e) => ({ id: e.id, label: e.term }))];
    $('examTermTabs').innerHTML = terms.map((t) =>
      `<button class="chip ${state.examTerm === t.id ? 'active' : ''}" data-term="${t.id}" type="button">${t.label}</button>`
    ).join('');

    document.querySelectorAll('#examTypeTabs .chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.etype === state.examType);
    });
    $('toggleAllExamAns').textContent = state.examAllOpen ? '全部遮挡真题答案' : '展开全部真题答案';

    const q = normalize($('search').value);
    const papers = state.examTerm === 'all' ? EXAMS : EXAMS.filter((e) => e.id === state.examTerm);

    let html = '';
    papers.forEach((paper) => {
      const qs = paper.questions.filter((item) => {
        if (state.examType !== 'all' && item.type !== state.examType) return false;
        if (q && !normalize(item.prompt + item.answer + (item.materials || []).join('')).includes(q)) return false;
        return true;
      });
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
            const jumps = (item.qIds || []).map((qid) => {
              const target = DATA.find((x) => x.id === qid);
              return target
                ? `<button class="btn sm hot js-goto-q" data-qid="${qid}" data-target="card" type="button">→ 背第 ${qid} 题</button>`
                : '';
            }).join('');
            return `
              <article class="exam-q-card">
                <div class="exam-q-top">
                  <span class="exam-badge">${paper.term} · ${item.num}（${item.score}）</span>
                  <span class="qtag">${item.chapter}</span>
                </div>
                ${mats}
                <div class="exam-q-prompt">${escapeHtml(item.prompt)}</div>
                <div class="exam-q-footer">
                  <button class="btn sm js-toggle-exam-ans" data-eid="${item.id}" type="button">${isOpen ? '🙈 遮挡答案' : '👀 显示答案'}</button>
                  <div class="pills">${jumps}</div>
                </div>
                <div class="exam-ans-box ${isOpen ? '' : 'masked'} js-exam-ans-box" data-eid="${item.id}">${escapeHtml(item.answer)}</div>
              </article>
            `;
          }).join('')}
        </div>
      `;
    });

    $('examsContainer').innerHTML = html || '<div class="s-card">当前筛选下暂无匹配真题。</div>';
  }

  // ==================== 答题技巧 & 2026 押题 ====================
  function renderStrategy() {
    document.querySelectorAll('#strategyTabs .chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.ssec === state.strategySec);
    });
    const el = $('strategyContainer');
    const sec = state.strategySec;

    if (sec === 'hot2026') {
      el.innerHTML = (STRATEGY.hotspots2026 || []).map((h) => `
        <div class="s-card hotspot-item">
          <div class="exam-q-top">
            <span class="exam-badge">${h.badge}</span>
            <h3 style="margin:0">${h.event}</h3>
          </div>
          <div style="font-size:13.5px;color:var(--muted);margin:6px 0"><b>考卷材料高频词：</b>${h.keywords}</div>
          <div style="font-size:14.2px;line-height:1.7"><b>直接默写考点：</b>${h.targets}</div>
          <div class="jump-group">
            ${(h.qIds || []).map((qid) => {
              const target = DATA.find((x) => x.id === qid);
              return target ? `<button class="btn sm hot js-goto-q" data-qid="${qid}" data-target="card" type="button">开背第 ${qid} 题：${escapeHtml(target.q.slice(0, 16))}…</button>` : '';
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
          <h3>绕弯设问 → 教材原考点“一秒翻译表”</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>考卷复杂问法</th><th>真实对应考点</th><th>直达背诵</th></tr></thead>
              <tbody>
                ${(STRATEGY.decoders || []).map((d) => `
                  <tr>
                    <td><b>${d.tricky}</b></td>
                    <td>${d.real}</td>
                    <td><button class="btn sm hot js-goto-q" data-qid="${d.qId}" data-target="card" type="button">背第 ${d.qId} 题</button></td>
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
        <div class="s-card">
          <h3>一表秒杀：四大理论核心定位与“个性话语”对比</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>理论成果</th><th>回答的时代课题（个性必背）</th><th>精髓 / 灵魂 / 核心词</th><th>历史地位</th><th>开背</th></tr></thead>
              <tbody>
                ${(STRATEGY.theoryTable || []).map((r) => `
                  <tr>
                    <td><b>${r.name}</b></td>
                    <td style="color:var(--gold);font-weight:700">${r.q}</td>
                    <td>${r.core}</td>
                    <td>${r.status}</td>
                    <td><button class="btn sm hot js-goto-q" data-qid="${r.qId}" data-target="card" type="button">第 ${r.qId} 题</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
      return;
    }

    if (sec === 'qa') {
      el.innerHTML = (STRATEGY.qaList || []).map((item) => `
        <div class="s-card">
          <h3 style="color:var(--gold)">Q：${item.q}</h3>
          <div style="font-size:14.2px;line-height:1.75">${item.a}</div>
        </div>
      `).join('');
    }
  }

  // ==================== 模式切换 & 总渲染 ====================
  function switchMode(mode) {
    state.mode = mode;
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x.dataset.mode === mode));
    ['card', 'test', 'quiz', 'overview', 'exams', 'strategy'].forEach((m) => {
      $(m + 'Panel').classList.toggle('hidden-panel', m !== mode);
    });
    // 真题与答题技巧使用全宽，更清爽好读
    $('mainLayout').classList.toggle('full-width', mode === 'exams' || mode === 'strategy');

    if (mode === 'overview') renderOverview();
    if (mode === 'exams') renderExams();
    if (mode === 'strategy') renderStrategy();
    if (mode === 'card' || mode === 'test') renderCurrent();
  }

  function speakQuestion() {
    if (!('speechSynthesis' in window)) return toast('当前浏览器不支持语音朗读');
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

    // 模式切换
    document.querySelectorAll('.tab').forEach((btn) => {
      btn.addEventListener('click', () => switchMode(btn.dataset.mode));
    });

    // 顶部快捷按钮
    $('themeToggle').addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme') || 'dark';
      const next = cur === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('mao_recite_theme', next); } catch (e) {}
    });

    $('startRandom').addEventListener('click', () => {
      if (state.mode !== 'card' && state.mode !== 'test') switchMode('card');
      randomPick();
    });
    $('startHot').addEventListener('click', () => setQuickFilter('hot'));
    $('startMust').addEventListener('click', () => setQuickFilter('must'));
    $('startWrong').addEventListener('click', () => setQuickFilter('wrong'));
    $('clearQuickFilter').addEventListener('click', () => setQuickFilter('none'));

    $('resetProgress').addEventListener('click', () => {
      if (!Object.keys(state.progress).length) return toast('当前暂无进度记录');
      if (confirm('确定清空所有背诵与默写进度吗？')) {
        state.progress = {};
        save();
        resetScore();
        toast('已重置全部进度');
      }
    });

    // 搜索与章节筛选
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

    // 左侧题库点击
    $('questionList').addEventListener('click', (e) => {
      const btn = e.target.closest('.qitem[data-id]');
      if (!btn) return;
      selectQuestion(Number(btn.dataset.id));
    });

    // 背诵卡交互：点击答案区或按钮均显隐全遮挡答案
    $('answerBox').addEventListener('click', toggleAnswerVisibility);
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

    document.querySelectorAll('.grade[data-grade]').forEach((btn) => {
      btn.addEventListener('click', () => markStatus(btn.dataset.grade));
    });

    // 默写检验交互
    $('checkBtn').addEventListener('click', checkCurrent);
    $('clearAnswer').addEventListener('click', () => { $('userAnswer').value = ''; resetScore(); });
    $('copyStd').addEventListener('click', () => {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(currentItem().a).then(() => toast('已复制参考答案'));
      }
    });
    $('testPrevBtn').addEventListener('click', () => nextQuestion(-1));
    $('testNextBtn').addEventListener('click', () => nextQuestion(1));
    $('userAnswer').addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        checkCurrent();
      }
    });

    // 随机小测交互
    $('buildQuiz5').addEventListener('click', () => buildQuiz(5));
    $('buildQuiz10').addEventListener('click', () => buildQuiz(10));
    $('buildQuiz20').addEventListener('click', () => buildQuiz(20));
    $('submitQuiz').addEventListener('click', submitQuiz);

    // 50 题总览展开/折叠
    $('expandAllOverview').addEventListener('click', () => {
      $('overview').querySelectorAll('details').forEach((d) => { d.open = true; });
    });
    $('collapseAllOverview').addEventListener('click', () => {
      $('overview').querySelectorAll('details').forEach((d) => { d.open = false; });
    });

    // 往年真题交互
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

    // 答题技巧切换
    $('strategyTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.chip[data-ssec]');
      if (!btn) return;
      state.strategySec = btn.dataset.ssec;
      renderStrategy();
    });

    // 委托处理：真题答案显隐 & 任意位置直达背诵题
    document.body.addEventListener('click', (e) => {
      const toggleExam = e.target.closest('.js-toggle-exam-ans, .js-exam-ans-box');
      if (toggleExam) {
        const eid = toggleExam.dataset.eid;
        if (state.examAllOpen) {
          // 若当前为全部展开，转为单题管理并收起该题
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
        // 清除可能挡住目标题的筛选
        if (state.quickFilter !== 'none') {
          state.quickFilter = 'none';
          $('filterBanner').hidden = true;
          $('startWrong').classList.remove('is-on');
          $('startMust').classList.remove('is-on');
          $('startHot').classList.remove('is-on');
        }
        $('tagFilter').value = '全部章节';
        $('search').value = '';
        selectQuestion(qid, target);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });

    // 丝滑键盘快捷键（背诵卡主流程）
    document.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName || '').toLowerCase();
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
