/* 毛概备考手账 · 交互逻辑（纯原生 JS，零外部依赖） */
(function () {
  'use strict';

  const KNOWLEDGE = window.MAO_KNOWLEDGE || [];
  const EXAMS = window.MAO_EXAMS || [];
  const STRATEGY = window.MAO_STRATEGY || {};

  const STORAGE_KEY = 'mao_mastered_v1';

  // 构建卡片索引
  const cardIndex = new Map();
  KNOWLEDGE.forEach((ch) => {
    ch.cards.forEach((card) => {
      cardIndex.set(card.id, { chapter: ch, card });
    });
  });

  // 状态管理
  const state = {
    tab: 'study',
    chapterId: KNOWLEDGE[0] ? KNOWLEDGE[0].id : 'intro',
    studyMode: 'full',       // 'full' | 'quick'
    studyFilter: 'all',      // 'all' | 'must' | 'hot' | 'unmastered'
    maskActive: false,
    examTerm: 'all',
    examType: 'all',
    examChapter: 'all',
    allAnswersOpen: false,
    openAnswers: new Set(),
    strategySection: 'hot2026',
    quizPool: 'must',
    quizItems: [],
    quizPos: 0,
    quizRevealed: false,
    quizShowMnemonic: false,
    mastered: loadMastered()
  };

  function loadMastered() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return new Set(raw ? JSON.parse(raw) : []);
    } catch (e) {
      return new Set();
    }
  }

  function saveMastered() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(state.mastered)));
    } catch (e) {}
  }

  function stripHtml(html) {
    const tmp = document.createElement('div');
    tmp.innerHTML = html || '';
    return (tmp.textContent || tmp.innerText || '').replace(/\s+/g, ' ').trim();
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2000);
  }

  // ==================== 导航与路由 ====================
  function setTab(tabName) {
    if (!['study', 'exams', 'strategy', 'quiz'].includes(tabName)) tabName = 'study';
    state.tab = tabName;

    document.querySelectorAll('.nav-tab, .m-nav-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.tab === tabName);
    });
    document.querySelectorAll('.view').forEach((v) => {
      const active = v.id === 'view-' + tabName;
      v.hidden = !active;
      v.classList.toggle('is-active', active);
    });

    if (tabName === 'study') renderStudy();
    if (tabName === 'exams') renderExams();
    if (tabName === 'strategy') renderStrategy();
    if (tabName === 'quiz') {
      if (!state.quizItems.length) buildQuizDeck();
      renderQuiz();
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function jumpToCard(cardId) {
    const entry = cardIndex.get(cardId);
    if (!entry) return;
    state.chapterId = entry.chapter.id;
    state.studyFilter = 'all';
    document.querySelectorAll('#view-study .filter-chips .chip').forEach((c) => {
      c.classList.toggle('is-active', c.dataset.filter === 'all');
    });
    setTab('study');
    requestAnimationFrame(() => {
      const target = document.getElementById('card-' + cardId);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.classList.remove('is-flash');
        void target.offsetWidth;
        target.classList.add('is-flash');
      }
    });
  }

  // ==================== 背诵进度 ====================
  function renderProgress() {
    let total = 0, done = 0, mustTotal = 0, mustDone = 0;
    KNOWLEDGE.forEach((ch) => {
      ch.cards.forEach((c) => {
        total++;
        const isDone = state.mastered.has(c.id);
        if (isDone) done++;
        if (c.level === 'must') {
          mustTotal++;
          if (isDone) mustDone++;
        }
      });
    });
    const pct = total ? Math.round((done / total) * 100) : 0;
    document.getElementById('progressText').textContent = `${done} / ${total}`;
    document.getElementById('progressFill').style.width = pct + '%';
    document.getElementById('mustProgressText').textContent = `极高频必背 ${mustDone}/${mustTotal}`;
  }

  // ==================== 视图一：背诵知识 ====================
  function renderSidebar() {
    const nav = document.getElementById('chapterList');
    nav.innerHTML = KNOWLEDGE.map((ch) => {
      const doneCount = ch.cards.filter((c) => state.mastered.has(c.id)).length;
      const active = ch.id === state.chapterId ? 'is-active' : '';
      const hotHtml = ch.isHot2026 ? `<span class="hot-dot">热</span>` : '';
      return `
        <button class="ch-nav-btn ${active}" data-ch="${ch.id}" type="button">
          <span class="ch-nav-left">
            <i class="dot tier-${ch.tier}"></i>
            <span class="ch-nav-name">${ch.shortTitle}</span>
          </span>
          <span class="ch-nav-right">
            ${hotHtml}
            <span class="ch-count">${doneCount}/${ch.cards.length}</span>
          </span>
        </button>
      `;
    }).join('');
  }

  function renderStudy() {
    renderProgress();
    renderSidebar();

    const container = document.getElementById('chapterContent');
    const isGlobalFilter = state.studyFilter !== 'all';

    // 当使用“极高频必背 / 2026热点 / 待巩固”筛选时，跨全书展示或展示当前章
    const chaptersToShow = isGlobalFilter
      ? KNOWLEDGE
      : KNOWLEDGE.filter((ch) => ch.id === state.chapterId);

    let html = '';
    let renderedCount = 0;

    chaptersToShow.forEach((ch) => {
      const filteredCards = ch.cards.filter((c) => {
        if (state.studyFilter === 'must') return c.level === 'must';
        if (state.studyFilter === 'hot') return ch.isHot2026;
        if (state.studyFilter === 'unmastered') return !state.mastered.has(c.id);
        return true;
      });
      if (!filteredCards.length) return;
      renderedCount += filteredCards.length;

      const tierClass = ch.tier === 1 ? 'badge-tier1' : (ch.tier === 2 ? 'badge-tier2' : 'badge-tier3');
      const hotBoxHtml = (!isGlobalFilter && ch.hot2026Box) ? `
        <div class="callout callout-hot">
          <div class="callout-title">🔥 ${ch.hot2026Box.title}</div>
          <div>${ch.hot2026Box.angle}</div>
          <ul>${ch.hot2026Box.mapping.map((m) => `<li>${m}</li>`).join('')}</ul>
        </div>
      ` : '';

      html += `
        <div class="chapter-hero">
          <div class="chapter-hero-top">
            <span class="badge ${tierClass}">${ch.tierLabel}</span>
            ${ch.hotTag ? `<span class="badge badge-hot">2026 · ${ch.hotTag}</span>` : ''}
          </div>
          <h1>${ch.title}</h1>
          ${!isGlobalFilter ? `<div class="callout callout-tip"><strong>考情提示：</strong>${ch.examTip}</div>` : ''}
          ${hotBoxHtml}
        </div>
        <div class="cards-stack" style="margin-bottom: 24px;">
          ${filteredCards.map((c) => renderKnowledgeCard(ch, c)).join('')}
        </div>
      `;
    });

    if (!renderedCount) {
      html = `
        <div class="empty-box">
          <p style="font-size:16px;font-weight:600;margin:0 0 6px;">当前筛选下暂无知识点</p>
          <p style="margin:0;">${state.studyFilter === 'unmastered' ? '太强了！所有知识点都已标记掌握 🎉' : '请切换其他筛选条件查看。'}</p>
        </div>
      `;
    }

    container.innerHTML = html;
  }

  function renderKnowledgeCard(ch, c) {
    const isMastered = state.mastered.has(c.id);
    const levelBadge = c.level === 'must'
      ? '<span class="badge badge-tier1">极高频必背</span>'
      : (c.level === 'imp' ? '<span class="badge badge-tier2">核心重点</span>' : '<span class="badge badge-tier3">掌握脉络</span>');

    const examBadges = (c.exams || []).map((ex) => `<span class="badge badge-exam">${ex}</span>`).join('');
    const contentHtml = state.studyMode === 'quick' ? `<p>${c.quick}</p>` : c.body;
    const mnemonicHtml = c.mnemonic
      ? `<div class="mnemonic-bar"><b>记忆口诀</b><span>${c.mnemonic}</span></div>`
      : '';

    return `
      <article id="card-${c.id}" class="k-card ${isMastered ? 'is-mastered' : ''}">
        <div class="k-card-head">
          <div class="k-card-title-wrap">
            <div class="k-card-badges">${levelBadge}${examBadges}</div>
            <h2 class="k-card-title">${c.title}</h2>
          </div>
          <div class="k-card-actions">
            ${state.maskActive ? `<button class="mini-btn js-reveal-card" data-card="${c.id}" type="button">揭示</button>` : ''}
            <button class="mini-btn js-master ${isMastered ? 'is-done' : ''}" data-card="${c.id}" type="button">
              ${isMastered ? '✓ 已掌握' : '标为掌握'}
            </button>
          </div>
        </div>
        ${mnemonicHtml}
        <div class="k-card-body">${contentHtml}</div>
      </article>
    `;
  }

  // ==================== 视图二：往年真题 ====================
  function renderExamTermTabs() {
    const el = document.getElementById('termTabs');
    const items = [{ id: 'all', label: '全部 8 学期' }].concat(
      EXAMS.map((e) => ({ id: e.id, label: e.term }))
    );
    el.innerHTML = items.map((it) => `
      <button class="term-tab ${state.examTerm === it.id ? 'is-active' : ''}" data-term="${it.id}" type="button">${it.label}</button>
    `).join('');
  }

  function renderExams() {
    renderExamTermTabs();
    const list = document.getElementById('examList');
    const papers = state.examTerm === 'all' ? EXAMS : EXAMS.filter((e) => e.id === state.examTerm);

    let html = '';
    let totalShown = 0;

    papers.forEach((paper) => {
      const qs = paper.questions.filter((q) => {
        if (state.examType !== 'all' && q.type !== state.examType) return false;
        if (state.examChapter !== 'all' && q.chapter !== state.examChapter) return false;
        return true;
      });
      if (!qs.length) return;
      totalShown += qs.length;

      html += `
        <section class="exam-paper">
          <div class="exam-paper-head">
            <h2>${paper.title}</h2>
            <span class="exam-paper-meta">${paper.meta}</span>
          </div>
          ${qs.map((q) => renderQuestionCard(paper, q)).join('')}
        </section>
      `;
    });

    if (!totalShown) {
      html = '<div class="empty-box">当前筛选条件下暂无对应真题，试试切换学期或章节。</div>';
    }
    list.innerHTML = html;

    const btn = document.getElementById('toggleAllAnswers');
    btn.textContent = state.allAnswersOpen ? '收起全部参考答案' : '展开全部参考答案';
  }

  function renderQuestionCard(paper, q) {
    const isOpen = state.allAnswersOpen || state.openAnswers.has(q.id);
    const typeClass = q.type === 'short' ? 'q-type-short' : 'q-type-material';
    const matsHtml = (q.materials && q.materials.length)
      ? `<div class="q-materials">${q.materials.map((m) => `<p>${m}</p>`).join('')}</div>`
      : '';

    const jumpBtns = (q.cardIds || []).map((cid) => {
      const info = cardIndex.get(cid);
      if (!info) return '';
      return `<button class="jump-btn js-jump" data-card="${cid}" type="button">→ ${info.chapter.code}：${info.card.title.slice(0, 14)}${info.card.title.length > 14 ? '…' : ''}</button>`;
    }).join('');

    return `
      <article class="q-card" id="q-${q.id}">
        <div class="q-card-top">
          <div class="q-meta-left">
            <span class="badge ${typeClass}">${q.num} · ${q.score}</span>
            <span class="badge badge-exam">${paper.term}</span>
            <span class="badge badge-tier3">${q.chapter}</span>
          </div>
        </div>
        ${matsHtml}
        <div class="q-prompt">${q.prompt}</div>
        <div class="q-footer">
          <button class="mini-btn js-toggle-ans" data-qid="${q.id}" type="button">
            ${isOpen ? '收起参考答案 ▲' : '查看参考答案与得分点 ▼'}
          </button>
          <div class="jump-links">${jumpBtns}</div>
        </div>
        <div class="q-answer" ${isOpen ? '' : 'hidden'}>${q.answer}</div>
      </article>
    `;
  }

  // ==================== 视图三：答题技巧 ====================
  function renderStrategy() {
    document.querySelectorAll('#strategyNav .chip').forEach((c) => {
      c.classList.toggle('is-active', c.dataset.ssec === state.strategySection);
    });
    const el = document.getElementById('strategyContent');
    const sec = state.strategySection;

    if (sec === 'hot2026') {
      el.innerHTML = `
        <div class="callout callout-hot" style="margin:0 0 16px;">
          <div class="callout-title">2026 秋季考场一秒映射原则</div>
          <div>材料题读题时先抓<strong>周年事件 / 领导人讲话关键词</strong>，1 秒锁定下方对应章节得分词，按“亮明核心词 + 紧扣材料 + 拔高尾句”分点写足！</div>
        </div>
        ${STRATEGY.hotspots2026.map((h) => `
          <div class="hotspot-card">
            <div class="hotspot-head">
              <span class="badge badge-hot">${h.badge}</span>
              <h3>${h.event}</h3>
            </div>
            <div class="hotspot-meta"><strong>考卷材料高频词：</strong>${h.keywords}</div>
            <div style="margin-bottom:10px;font-size:14.3px;"><strong>直接默写考点：</strong>${h.targets}</div>
            <div class="jump-links">
              ${h.cardIds.map((cid) => {
                const info = cardIndex.get(cid);
                return info ? `<button class="jump-btn js-jump" data-card="${cid}" type="button">直达：${info.card.title}</button>` : '';
              }).join('')}
            </div>
          </div>
        `).join('')}
      `;
      return;
    }

    if (sec === 'formulas') {
      el.innerHTML = `
        <div class="strategy-grid" style="margin-bottom:18px;">
          ${STRATEGY.formulas.map((f) => `
            <div class="s-card">
              <h3>${f.title}</h3>
              <ul>${f.points.map((p) => `<li>${p}</li>`).join('')}</ul>
            </div>
          `).join('')}
        </div>
        <div class="s-card">
          <h3>高难/绕弯设问 → 教材原考点“翻译对照表”</h3>
          <p style="font-size:13.5px;color:var(--text-2);margin:0 0 10px;">毛概喜欢把设问说法复杂化，学会剥去外壳直接默写对应主干：</p>
          <div class="table-wrap">
            <table>
              <thead><tr><th>考卷绕弯问法</th><th>真实对应考点（直接默写）</th><th>直达</th></tr></thead>
              <tbody>
                ${STRATEGY.decoders.map((d) => `
                  <tr>
                    <td><strong>${d.tricky}</strong></td>
                    <td>${d.real}</td>
                    <td><button class="jump-btn js-jump" data-card="${d.cardId}" type="button">去背诵</button></td>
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
          <h3>一表秒杀：四大理论成果核心定位与“个性话语”对比</h3>
          <p style="font-size:13.5px;color:var(--text-2);margin:0 0 10px;">凡问历史地位与意义，下表<strong>“回答的时代课题”与“历史地位个性词”</strong>必须答准；共性话语统一套用“马列主义中国化时代化成果 + 集体智慧结晶 + 党和国家长期坚持的指导思想”。</p>
          <div class="table-wrap">
            <table>
              <thead><tr><th>理论成果</th><th>回答的时代课题（个性必背）</th><th>精髓 / 灵魂 / 核心词</th><th>历史地位（个性必背）</th><th>关键里程碑</th></tr></thead>
              <tbody>
                ${STRATEGY.theoryTable.map((r) => `
                  <tr>
                    <td><strong>${r.name}</strong></td>
                    <td><span class="kw">${r.question}</span></td>
                    <td>${r.core}</td>
                    <td>${r.status}</td>
                    <td>${r.milestone}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
      return;
    }

    if (sec === 'radar') {
      el.innerHTML = `
        <div class="s-card">
          <h3>近 8 学期真题高频考点星级雷达（2021秋 – 2026春）</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>考频星级</th><th>章节</th><th>高频核心考点</th><th>考查次数与学期</th><th>直达</th></tr></thead>
              <tbody>
                ${STRATEGY.radar.map((r) => `
                  <tr>
                    <td><span class="stars">${'★'.repeat(r.stars)}${'☆'.repeat(5 - r.stars)}</span></td>
                    <td><span class="badge badge-tier3">${r.chapter}</span></td>
                    <td><strong>${r.topic}</strong></td>
                    <td><strong>${r.count} 次</strong>（${r.years}）</td>
                    <td><button class="jump-btn js-jump" data-card="${r.cardId}" type="button">去背诵</button></td>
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
      const ov = STRATEGY.overview;
      el.innerHTML = `
        <div class="strategy-grid" style="margin-bottom:16px;">
          <div class="s-card">
            <h3>试卷结构与时间分配（${ov.totalScore} / ${ov.duration}）</h3>
            <ul>
              ${ov.breakdown.map((b) => `<li><strong>${b.type}（${b.count}，${b.time}）：</strong>${b.rule}</li>`).join('')}
            </ul>
          </div>
          <div class="s-card">
            <h3>章节投入产出比三梯队</h3>
            <ul>
              ${ov.tiers.map((t) => `<li><strong>${t.level}（${t.chapters}）：</strong>${t.desc}</li>`).join('')}
            </ul>
          </div>
        </div>
        ${STRATEGY.qaList.map((item) => `
          <div class="qa-item">
            <div class="qa-q">Q：${item.q}</div>
            <div class="qa-a">${item.a}</div>
          </div>
        `).join('')}
      `;
      return;
    }

    if (sec === 'mnemonics') {
      const items = [];
      KNOWLEDGE.forEach((ch) => {
        ch.cards.forEach((c) => {
          if (c.mnemonic) items.push({ ch, c });
        });
      });
      el.innerHTML = `
        <div class="mnemonic-grid">
          ${items.map(({ ch, c }) => `
            <div class="mn-card">
              <div>
                <div class="mn-card-ch">${ch.code}</div>
                <div class="mn-card-title">${c.title}</div>
              </div>
              <div class="mn-card-text">${c.mnemonic}</div>
              <div><button class="jump-btn js-jump" data-card="${c.id}" type="button">查看完整知识点 →</button></div>
            </div>
          `).join('')}
        </div>
      `;
    }
  }

  // ==================== 视图四：抽题自测 ====================
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function buildQuizDeck() {
    let items = [];
    if (state.quizPool === 'exams') {
      EXAMS.forEach((paper) => {
        paper.questions.filter((q) => q.type === 'short').forEach((q) => {
          items.push({
            kind: 'exam',
            id: q.id,
            badge: `${paper.term} · ${q.num}`,
            chapter: q.chapter,
            title: q.prompt,
            mnemonic: '',
            answerHtml: q.answer,
            cardId: q.cardIds && q.cardIds[0]
          });
        });
      });
    } else {
      KNOWLEDGE.forEach((ch) => {
        ch.cards.forEach((c) => {
          if (state.quizPool === 'must' && c.level !== 'must') return;
          if (state.quizPool === 'unmastered' && state.mastered.has(c.id)) return;
          if (state.quizPool === 'hot' && !ch.isHot2026) return;
          items.push({
            kind: 'card',
            id: c.id,
            badge: c.level === 'must' ? '极高频必背' : (c.level === 'imp' ? '核心重点' : '掌握脉络'),
            chapter: ch.code,
            exams: c.exams || [],
            title: c.title,
            mnemonic: c.mnemonic || '',
            answerHtml: `<div style="margin-bottom:10px;padding:10px 12px;border-radius:8px;background:var(--bg-subtle);font-size:14px;"><strong>速通版：</strong>${c.quick}</div>${c.body}`,
            cardId: c.id
          });
        });
      });
    }
    state.quizItems = shuffle(items);
    state.quizPos = 0;
    state.quizRevealed = false;
    state.quizShowMnemonic = false;
  }

  function renderQuiz() {
    document.querySelectorAll('#quizPoolFilters .chip').forEach((c) => {
      c.classList.toggle('is-active', c.dataset.pool === state.quizPool);
    });
    const stat = document.getElementById('quizStat');
    const stage = document.getElementById('quizStage');

    if (!state.quizItems.length) {
      stat.textContent = '0 / 0';
      stage.innerHTML = `
        <div class="empty-box">
          <p style="font-size:16px;font-weight:600;margin:0 0 8px;">当前题池暂无待练题目</p>
          <p style="margin:0 0 14px;">${state.quizPool === 'unmastered' ? '所有知识点都已标为已掌握！可以切换到“极高频必背”或“历年简答真题”再刷一轮。' : '请切换题池。'}</p>
          <button class="btn-outline" id="quizReshuffle" type="button">重新抽题</button>
        </div>
      `;
      return;
    }

    const cur = state.quizItems[state.quizPos % state.quizItems.length];
    stat.textContent = `第 ${state.quizPos + 1} / ${state.quizItems.length} 题`;

    const isMastered = cur.cardId && state.mastered.has(cur.cardId);
    const examTags = (cur.exams || []).map((e) => `<span class="badge badge-exam">${e}</span>`).join('');

    stage.innerHTML = `
      <div class="quiz-card">
        <div class="quiz-card-meta">
          <span class="badge badge-tier1">${cur.badge}</span>
          <span class="badge badge-tier3">${cur.chapter}</span>
          ${examTags}
          ${isMastered ? '<span class="badge" style="background:var(--green-soft);color:var(--green);border:1px solid var(--green-border);">已掌握</span>' : ''}
        </div>
        <h2 class="quiz-question">${cur.title}</h2>

        ${cur.mnemonic && !state.quizRevealed ? `
          <div style="margin-bottom:14px;">
            ${state.quizShowMnemonic
              ? `<div class="mnemonic-bar"><b>口诀提示</b><span>${cur.mnemonic}</span></div>`
              : `<button class="mini-btn" id="quizPeekMnemonic" type="button">偷看口诀提示</button>`
            }
          </div>
        ` : ''}

        ${!state.quizRevealed ? `
          <div style="padding:20px 0 8px;">
            <button class="btn-primary" id="quizRevealBtn" type="button">显示得分要点与参考答案 <kbd style="background:rgba(255,255,255,0.2);color:#fff;border-color:rgba(255,255,255,0.35);">Space</kbd></button>
          </div>
        ` : `
          <div class="quiz-answer-box k-card-body">
            ${cur.mnemonic ? `<div class="mnemonic-bar"><b>记忆口诀</b><span>${cur.mnemonic}</span></div>` : ''}
            ${cur.answerHtml}
          </div>
          <div class="quiz-actions">
            <div class="quiz-rate-group">
              <button class="btn-again" id="quizAgainBtn" type="button">还模糊 · 稍后再练 (1)</button>
              <button class="btn-good" id="quizGoodBtn" type="button">记住了${cur.cardId ? ' · 标为掌握' : ''} (2)</button>
            </div>
            <div style="display:flex;gap:8px;align-items:center;">
              ${cur.cardId ? `<button class="jump-btn js-jump" data-card="${cur.cardId}" type="button">跳去原文</button>` : ''}
              <button class="mini-btn" id="quizNextBtn" type="button">下一题 →</button>
            </div>
          </div>
        `}
      </div>
    `;
  }

  function advanceQuiz(requeue) {
    if (!state.quizItems.length) return;
    if (requeue) {
      const cur = state.quizItems[state.quizPos];
      const insertAt = Math.min(state.quizItems.length, state.quizPos + 3);
      state.quizItems.splice(insertAt, 0, cur);
    }
    state.quizPos = (state.quizPos + 1) % state.quizItems.length;
    state.quizRevealed = false;
    state.quizShowMnemonic = false;
    renderQuiz();
  }

  // ==================== 全站检索 ====================
  function openSearch() {
    const modal = document.getElementById('searchModal');
    const input = document.getElementById('searchInput');
    modal.hidden = false;
    input.value = '';
    renderSearchResults('');
    setTimeout(() => input.focus(), 20);
  }

  function closeSearch() {
    document.getElementById('searchModal').hidden = true;
  }

  function renderSearchResults(query) {
    const box = document.getElementById('searchResults');
    const q = query.trim().toLowerCase();
    if (!q) {
      box.innerHTML = `
        <div class="search-empty">
          试试搜索：<strong>独立自主</strong>、<strong>WTO</strong>、<strong>群众路线</strong>、<strong>基本路线</strong>、<strong>三个有利于</strong>、<strong>全面协调可持续</strong>、<strong>1956</strong>
        </div>
      `;
      return;
    }

    const hits = [];

    KNOWLEDGE.forEach((ch) => {
      ch.cards.forEach((c) => {
        const text = stripHtml(c.title + ' ' + (c.mnemonic || '') + ' ' + c.quick + ' ' + c.body);
        if (text.toLowerCase().includes(q)) {
          hits.push({
            type: '知识点',
            badgeClass: 'badge-tier1',
            title: `${ch.code} · ${c.title}`,
            snippet: stripHtml(c.quick),
            action: () => jumpToCard(c.id)
          });
        }
      });
    });

    EXAMS.forEach((paper) => {
      paper.questions.forEach((item) => {
        const text = stripHtml(item.prompt + ' ' + (item.materials || []).join(' ') + ' ' + item.answer);
        if (text.toLowerCase().includes(q)) {
          hits.push({
            type: paper.term + '真题',
            badgeClass: 'badge-teal',
            title: `${item.num} · ${item.prompt.split('\n')[0]}`,
            snippet: stripHtml(item.answer),
            action: () => {
              state.examTerm = paper.id;
              state.examType = 'all';
              state.examChapter = 'all';
              document.getElementById('examChapterSelect').value = 'all';
              state.openAnswers.add(item.id);
              setTab('exams');
              requestAnimationFrame(() => {
                const el = document.getElementById('q-' + item.id);
                if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
              });
            }
          });
        }
      });
    });

    if (!hits.length) {
      box.innerHTML = `<div class="search-empty">未找到包含“${query}”的考点或真题。</div>`;
      return;
    }

    box.innerHTML = hits.slice(0, 18).map((h, i) => `
      <button class="search-item" data-idx="${i}" type="button">
        <div class="search-item-head">
          <span class="badge ${h.badgeClass}">${h.type}</span>
          <span>${h.title}</span>
        </div>
        <div class="search-item-snippet">${h.snippet}</div>
      </button>
    `).join('');

    box.querySelectorAll('.search-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.idx);
        closeSearch();
        hits[idx].action();
      });
    });
  }

  // ==================== 背诵遮罩 & 主题 ====================
  function toggleMask(force) {
    state.maskActive = typeof force === 'boolean' ? force : !state.maskActive;
    document.body.classList.toggle('mask-active', state.maskActive);
    document.getElementById('maskToggle').classList.toggle('is-active', state.maskActive);
    document.getElementById('maskHint').hidden = !state.maskActive;
    // 清空临时揭示状态
    document.querySelectorAll('.is-revealed').forEach((el) => el.classList.remove('is-revealed'));
    document.querySelectorAll('.is-card-revealed').forEach((el) => el.classList.remove('is-card-revealed'));
    if (state.tab === 'study') renderStudy();
    showToast(state.maskActive ? '已开启背诵遮罩：点击模糊词可单独揭示' : '已关闭背诵遮罩');
  }

  function toggleTheme() {
    const cur = document.documentElement.getAttribute('data-theme') || 'light';
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('mao_theme', next); } catch (e) {}
  }

  // ==================== 抽屉（移动端章节目录） ====================
  function setDrawer(open) {
    const drawer = document.getElementById('chapterDrawer');
    const backdrop = document.getElementById('drawerBackdrop');
    drawer.classList.toggle('is-open', open);
    backdrop.hidden = !open;
  }

  // ==================== 事件绑定 ====================
  function bindEvents() {
    // 顶部与底部主导航
    document.querySelectorAll('.nav-tab, .m-nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => setTab(btn.dataset.tab));
    });
    document.getElementById('brandLink').addEventListener('click', (e) => {
      e.preventDefault();
      setTab('study');
    });

    // 移动端抽屉
    document.getElementById('drawerBtn').addEventListener('click', () => {
      if (state.tab !== 'study') setTab('study');
      setDrawer(true);
    });
    document.getElementById('drawerBackdrop').addEventListener('click', () => setDrawer(false));

    // 章节切换
    document.getElementById('chapterList').addEventListener('click', (e) => {
      const btn = e.target.closest('.ch-nav-btn');
      if (!btn) return;
      state.chapterId = btn.dataset.ch;
      state.studyFilter = 'all';
      document.querySelectorAll('#view-study .filter-chips .chip').forEach((c) => {
        c.classList.toggle('is-active', c.dataset.filter === 'all');
      });
      renderStudy();
      setDrawer(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    // 阅读模式切换（完整精背 / 极简速通）
    document.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.studyMode = btn.dataset.mode;
        document.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
        renderStudy();
      });
    });

    // 知识点筛选
    document.querySelectorAll('#view-study .filter-chips .chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.studyFilter = btn.dataset.filter;
        document.querySelectorAll('#view-study .filter-chips .chip').forEach((c) => c.classList.toggle('is-active', c === btn));
        renderStudy();
      });
    });

    // 重置进度
    document.getElementById('resetProgressBtn').addEventListener('click', () => {
      if (!state.mastered.size) return;
      if (confirm('确定清空已掌握的背诵打卡记录吗？')) {
        state.mastered.clear();
        saveMastered();
        renderStudy();
        showToast('已重置掌握进度');
      }
    });

    // 知识区卡片按钮 + 遮罩点击揭示
    document.body.addEventListener('click', (e) => {
      // 点击被遮罩的关键词单独揭示
      if (state.maskActive) {
        const masked = e.target.closest('.kw, .hl');
        if (masked) {
          masked.classList.toggle('is-revealed');
          return;
        }
      }

      // 揭示整卡
      const revealBtn = e.target.closest('.js-reveal-card');
      if (revealBtn) {
        const cardEl = document.getElementById('card-' + revealBtn.dataset.card);
        if (cardEl) {
          const revealed = cardEl.classList.toggle('is-card-revealed');
          revealBtn.textContent = revealed ? '重新遮罩' : '揭示';
        }
        return;
      }

      // 标记掌握
      const masterBtn = e.target.closest('.js-master');
      if (masterBtn) {
        const id = masterBtn.dataset.card;
        const nowMastered = !state.mastered.has(id);
        if (nowMastered) state.mastered.add(id);
        else state.mastered.delete(id);
        saveMastered();

        if (state.studyFilter === 'unmastered') {
          renderStudy();
        } else {
          const cardEl = document.getElementById('card-' + id);
          if (cardEl) cardEl.classList.toggle('is-mastered', nowMastered);
          masterBtn.classList.toggle('is-done', nowMastered);
          masterBtn.textContent = nowMastered ? '✓ 已掌握' : '标为掌握';
          renderProgress();
          renderSidebar();
        }
        return;
      }

      // 展开/收起单道真题答案
      const ansBtn = e.target.closest('.js-toggle-ans');
      if (ansBtn) {
        const qid = ansBtn.dataset.qid;
        const card = document.getElementById('q-' + qid);
        const ans = card && card.querySelector('.q-answer');
        if (ans) {
          const willOpen = ans.hidden;
          ans.hidden = !willOpen;
          ansBtn.textContent = willOpen ? '收起参考答案 ▲' : '查看参考答案与得分点 ▼';
          if (willOpen) state.openAnswers.add(qid);
          else state.openAnswers.delete(qid);
        }
        return;
      }

      // 直达知识点卡片
      const jumpBtn = e.target.closest('.js-jump');
      if (jumpBtn) {
        jumpToCard(jumpBtn.dataset.card);
        return;
      }
    });

    // 真题视图筛选
    document.getElementById('termTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.term-tab');
      if (!btn) return;
      state.examTerm = btn.dataset.term;
      renderExams();
    });
    document.getElementById('examTypeFilters').addEventListener('click', (e) => {
      const btn = e.target.closest('.chip');
      if (!btn) return;
      state.examType = btn.dataset.qtype;
      document.querySelectorAll('#examTypeFilters .chip').forEach((c) => c.classList.toggle('is-active', c === btn));
      renderExams();
    });
    document.getElementById('examChapterSelect').addEventListener('change', (e) => {
      state.examChapter = e.target.value;
      renderExams();
    });
    document.getElementById('toggleAllAnswers').addEventListener('click', () => {
      state.allAnswersOpen = !state.allAnswersOpen;
      if (!state.allAnswersOpen) state.openAnswers.clear();
      renderExams();
    });

    // 答题技巧子导航
    document.getElementById('strategyNav').addEventListener('click', (e) => {
      const btn = e.target.closest('.chip');
      if (!btn) return;
      state.strategySection = btn.dataset.ssec;
      renderStrategy();
    });

    // 抽题自测事件
    document.getElementById('quizPoolFilters').addEventListener('click', (e) => {
      const btn = e.target.closest('.chip');
      if (!btn) return;
      state.quizPool = btn.dataset.pool;
      buildQuizDeck();
      renderQuiz();
    });
    document.getElementById('quizStage').addEventListener('click', (e) => {
      if (e.target.closest('#quizPeekMnemonic')) {
        state.quizShowMnemonic = true;
        renderQuiz();
      } else if (e.target.closest('#quizRevealBtn')) {
        state.quizRevealed = true;
        renderQuiz();
      } else if (e.target.closest('#quizAgainBtn')) {
        advanceQuiz(true);
        showToast('已加入稍后复习队列');
      } else if (e.target.closest('#quizGoodBtn')) {
        const cur = state.quizItems[state.quizPos % state.quizItems.length];
        if (cur && cur.cardId) {
          state.mastered.add(cur.cardId);
          saveMastered();
          renderProgress();
        }
        advanceQuiz(false);
        showToast('已掌握！继续下一题');
      } else if (e.target.closest('#quizNextBtn')) {
        advanceQuiz(false);
      } else if (e.target.closest('#quizReshuffle')) {
        buildQuizDeck();
        renderQuiz();
      }
    });

    // 顶部工具按钮
    document.getElementById('maskToggle').addEventListener('click', () => toggleMask());
    document.getElementById('themeToggle').addEventListener('click', toggleTheme);
    document.getElementById('searchTrigger').addEventListener('click', openSearch);
    document.getElementById('searchBackdrop').addEventListener('click', closeSearch);
    document.getElementById('searchClose').addEventListener('click', closeSearch);
    document.getElementById('searchInput').addEventListener('input', (e) => renderSearchResults(e.target.value));

    // 全局快捷键
    document.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName || '').toLowerCase();
      const inInput = tag === 'input' || tag === 'textarea' || tag === 'select';

      if (e.key === 'Escape') {
        closeSearch();
        setDrawer(false);
        return;
      }
      if (inInput) return;

      if (e.key === '/') {
        e.preventDefault();
        openSearch();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleMask();
      } else if (state.tab === 'quiz') {
        if (e.code === 'Space' && !state.quizRevealed) {
          e.preventDefault();
          state.quizRevealed = true;
          renderQuiz();
        } else if (state.quizRevealed && e.key === '1') {
          advanceQuiz(true);
          showToast('已加入稍后复习队列');
        } else if (state.quizRevealed && e.key === '2') {
          const cur = state.quizItems[state.quizPos % state.quizItems.length];
          if (cur && cur.cardId) {
            state.mastered.add(cur.cardId);
            saveMastered();
            renderProgress();
          }
          advanceQuiz(false);
          showToast('已掌握！');
        }
      }
    });
  }

  // 初始化
  bindEvents();
  renderStudy();
})();
