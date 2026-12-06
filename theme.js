// =======================================================
// 公開テーマ（期間限定の独自問題セット）
//
// ・過去問（data/questions.json / kk2-progress-v1）とは完全に別管理。
// ・data/themes.json に並べたテーマのうち active:true のものだけを表示する。
//   試験終了後は active:false にする（論理削除）。問題JSONも進捗も消さない。
// ・テーマごとに別の LocalStorage キー（manifest の progressKey）で進捗を持つ。
// ・出題・選択肢シャッフル・採点・結果表示は app.js の仕組みをそのまま使う。
// ・スタート画面では「過去問トレーニング」と各公開テーマを独立した学習モードとして
//   上部のタブで切り替える。現在モードは URL の ?mode=<テーマID> で保持する。
// =======================================================

const THEME_MANIFEST_URL = "data/themes.json";
const THEME_COUNT_OPTIONS = ["10", "20", "50", "100", "all"];
const THEME_DEFAULT_COUNT = "10";

const themeState = {
  themes: [] // { manifest, meta, questions, progress, ids:Set }
};

// -----------------------
// 読み込み
// -----------------------
async function initThemes() {
  try {
    const response = await fetch(THEME_MANIFEST_URL);
    if (!response.ok) return;

    const manifest = await response.json();
    if (!Array.isArray(manifest)) return;

    // active:false のテーマは読み込まない（データ・進捗は残したまま非表示）
    const activeEntries = manifest.filter(entry => entry && entry.active === true && entry.file);

    for (const entry of activeEntries) {
      try {
        const res = await fetch(`data/${entry.file}`);
        if (!res.ok) continue;

        const data = await res.json();
        if (!data || !data.meta || data.meta.active === false || !Array.isArray(data.questions)) {
          continue;
        }

        const questions = data.questions.map(question => ({
          ...question,
          __themeId: entry.id
        }));

        themeState.themes.push({
          manifest: entry,
          meta: data.meta,
          questions,
          ids: new Set(questions.map(question => question.id)),
          progress: loadThemeProgress(entry.progressKey)
        });
      } catch (error) {
        console.warn(`公開テーマ ${entry.id} を読み込めませんでした`, error);
      }
    }

  } catch (error) {
    // テーマが読めなくても過去問は通常どおり使える
    console.warn("公開テーマの一覧を読み込めませんでした", error);
  } finally {
    await initMocks();
    renderThemeSection();
    initModeSwitch();
  }
}

window.addEventListener("DOMContentLoaded", initThemes);

function findTheme(themeId) {
  return themeState.themes.find(theme => theme.manifest.id === themeId) ?? null;
}

// -----------------------
// 進捗（テーマ専用キー）
// -----------------------
function loadThemeProgress(key) {
  if (!key) return {};
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (error) {
    console.warn("公開テーマの進捗を読み込めませんでした", error);
    return {};
  }
}

function saveThemeProgress(theme) {
  if (!theme.manifest.progressKey) return;
  try {
    localStorage.setItem(theme.manifest.progressKey, JSON.stringify(theme.progress));
  } catch (error) {
    console.warn("公開テーマの進捗を保存できませんでした", error);
  }
}

function themeStageOf(theme, questionId) {
  const streak = theme.progress[questionId];

  if (streak === undefined) return "new";
  if (streak >= MAX_STREAK) return "triple";
  if (streak === 2) return "double";
  if (streak === 1) return "hit";
  return "miss";
}

function countThemeStages(theme) {
  const counts = { new: 0, miss: 0, hit: 0, double: 0, triple: 0 };
  theme.questions.forEach(question => {
    counts[themeStageOf(theme, question.id)] += 1;
  });
  return counts;
}

// app.js の結果処理から呼ばれる（テーマ問題のときだけ）
function applyThemeResult(themeId, questionId, isCorrect) {
  const theme = findTheme(themeId);
  if (!theme) return { before: "new", after: "new" };

  const before = themeStageOf(theme, questionId);
  const current = theme.progress[questionId] ?? 0;

  theme.progress[questionId] = isCorrect ? Math.min(current + 1, MAX_STREAK) : 0;

  return { before, after: themeStageOf(theme, questionId) };
}

function stageOfThemeQuestion(question) {
  const theme = findTheme(question.__themeId);
  return theme ? themeStageOf(theme, question.id) : "new";
}

function themeQuestionLabel(question) {
  const theme = findTheme(question.__themeId);
  const label = theme ? `${theme.manifest.label}「${theme.manifest.title}」` : "公開テーマ";
  return `${label}　第${question.questionNumber}問`;
}

function finishThemeSession(themeId) {
  const theme = findTheme(themeId);
  if (!theme) return;
  saveThemeProgress(theme);
  renderThemeSection();
}

// -----------------------
// 画面（公開テーマモードのパネル）
// -----------------------
function renderThemeSection() {
  const area = document.getElementById("theme-area");
  if (!area) return;

  if (themeState.themes.length === 0) {
    area.innerHTML = "";
    area.hidden = true;
    return;
  }

  // 既に描画済みなら数値だけ更新（選択状態を保つ）
  const alreadyRendered = themeState.themes.every(theme =>
    document.getElementById(`${theme.manifest.id}-panel`)
  );

  if (!alreadyRendered) {
    area.innerHTML = "";
    themeState.themes.forEach(theme => {
      area.appendChild(createThemePanel(theme));
    });
  }

  themeState.themes.forEach(updateThemePanel);
  applyModeVisibility();
}

// =======================================================
// 学習モード切替（過去問トレーニング ⇔ 公開テーマ）
//
// ・モードは「過去問（past）」と、active な各テーマ（テーマID）。
// ・選択中のモード以外の設定UI・進捗UIは hidden で完全に非表示にする。
// ・URL の ?mode=<テーマID> で現在モードを保持する（過去問はパラメータなし）。
//   旧リンク #theme-area や #<テーマID> で来た場合もテーマモードとして開く。
// ・active なテーマが無ければ切替UI自体を出さない。
// =======================================================
const MODE_PARAM = "mode";
const PAST_MODE = "past";
const PAST_LEAD_TEXT = document.getElementById("app-lead")?.textContent ?? "";

themeState.mode = PAST_MODE;

function readRequestedMode() {
  const params = new URLSearchParams(window.location.search);
  const fromQuery = params.get(MODE_PARAM);
  if (fromQuery) return fromQuery;

  const hash = decodeURIComponent(window.location.hash.replace(/^#/, ""));
  if (hash === "theme-area") return "theme";       // 旧リンク互換：先頭のテーマへ
  if (hash.startsWith("theme-")) return hash;

  return PAST_MODE;
}

function resolveMode(requested) {
  if (!requested || requested === PAST_MODE) return PAST_MODE;
  if (requested === MOCK_MODE) return mockState.ready ? MOCK_MODE : PAST_MODE;
  if (requested === "theme") return themeState.themes[0]?.manifest.id ?? PAST_MODE;
  return findTheme(requested) ? requested : PAST_MODE;
}

function modeUrl(mode) {
  const url = new URL(window.location.href);
  url.hash = "";
  if (mode === PAST_MODE) {
    url.searchParams.delete(MODE_PARAM);
  } else {
    url.searchParams.set(MODE_PARAM, mode);
  }
  return url.pathname + url.search;
}

// テーマモード指定で開いたとき、テーマ読込完了まで過去問UIを出さない（ちらつき防止）
if (readRequestedMode() !== PAST_MODE) {
  document.documentElement.classList.add("mode-pending");
}

function initModeSwitch() {
  buildModeSwitch();

  const requested = readRequestedMode();
  const mode = resolveMode(requested);

  // 無効なモード（active:false のテーマなど）が指定されていたら URL から外す
  const needsCleanUrl = requested !== mode || window.location.hash !== "";
  setMode(mode, { history: needsCleanUrl ? "replace" : "none" });

  document.documentElement.classList.remove("mode-pending");

  window.addEventListener("popstate", () => {
    setMode(resolveMode(readRequestedMode()), { history: "none" });
  });
}

function buildModeSwitch() {
  const nav = document.getElementById("mode-switch");
  const link = document.getElementById("theme-nav");
  if (!nav) return;

  // 過去問タブ以外（以前に描いたテーマタブ）を作り直す
  nav.querySelectorAll("[data-theme-tab]").forEach(tab => tab.remove());

  if (themeState.themes.length === 0 && !mockState.ready) {
    nav.hidden = true;
    if (link) link.hidden = true;
    return;
  }

  themeState.themes.forEach(theme => {
    const id = theme.manifest.id;
    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = "mode-tab mode-tab-theme";
    tab.id = `mode-tab-${id}`;
    tab.dataset.mode = id;
    tab.dataset.themeTab = "";
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", `${id}-panel`);
    tab.innerHTML =
      `<span class="mode-tab-main">${escapeThemeHtml(theme.manifest.label)}対策</span>` +
      `<span class="mode-tab-sub">${escapeThemeHtml(theme.manifest.title)}・${theme.questions.length}問</span>`;
    nav.appendChild(tab);

    const panel = document.getElementById(`${id}-panel`);
    if (panel) {
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-labelledby", tab.id);
    }
  });

  if (mockState.ready) {
    const tab = document.createElement("button");
    tab.type = "button"; tab.className = "mode-tab mode-tab-mock"; tab.id = "mode-tab-mock-2026";
    tab.dataset.mode = MOCK_MODE; tab.dataset.themeTab = ""; tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", "mode-mock-2026");
    tab.innerHTML = '<span class="mode-tab-main">2026年度模試</span><span class="mode-tab-sub">第1〜7回・700問</span>';
    nav.appendChild(tab);
  }

  if (!nav.dataset.bound) {
    nav.dataset.bound = "1";
    nav.addEventListener("click", event => {
      const tab = event.target.closest("[data-mode]");
      if (!tab) return;
      setMode(tab.dataset.mode, { history: "push" });
    });
    nav.addEventListener("keydown", handleModeTabKeydown);
  }

  nav.hidden = false;

  // ヘッダーの案内リンクは「先頭テーマのモードへ切替」として動作させる
  if (link && themeState.themes.length) {
    const first = themeState.themes[0];
    const anchor = link.querySelector("a");
    anchor.href = modeUrl(first.manifest.id);
    anchor.textContent = `${first.manifest.label}「${first.manifest.title}」の対策はこちら →`;
    if (!anchor.dataset.bound) {
      anchor.dataset.bound = "1";
      anchor.addEventListener("click", event => {
        event.preventDefault();
        setMode(first.manifest.id, { history: "push" });
        document.getElementById("mode-switch")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }
}

function handleModeTabKeydown(event) {
  const tabs = [...document.querySelectorAll("#mode-switch [role='tab']")];
  const index = tabs.indexOf(document.activeElement);
  if (index === -1) return;

  let next = null;
  if (event.key === "ArrowRight") next = tabs[(index + 1) % tabs.length];
  if (event.key === "ArrowLeft") next = tabs[(index - 1 + tabs.length) % tabs.length];
  if (event.key === "Home") next = tabs[0];
  if (event.key === "End") next = tabs[tabs.length - 1];
  if (!next) return;

  event.preventDefault();
  next.focus();
  setMode(next.dataset.mode, { history: "push" });
}

function setMode(mode, { history = "push" } = {}) {
  const resolved = resolveMode(mode);
  const changed = resolved !== themeState.mode;
  themeState.mode = resolved;

  applyModeVisibility();

  if (history === "push" && changed) {
    window.history.pushState({ mode: resolved }, "", modeUrl(resolved));
  } else if (history === "replace" || (history === "push" && !changed)) {
    window.history.replaceState({ mode: resolved }, "", modeUrl(resolved));
  }
}

// 現在モード以外の設定UI・進捗UIを完全に非表示にする
function applyModeVisibility() {
  const mode = resolveMode(themeState.mode);
  const isPast = mode === PAST_MODE;
  const isMock = mode === MOCK_MODE;
  document.getElementById("mode-mock-2026").hidden = !isMock;

  const pastPanel = document.getElementById("mode-past");
  if (pastPanel) pastPanel.hidden = !isPast;

  const area = document.getElementById("theme-area");
  if (area) area.hidden = isPast || isMock || themeState.themes.length === 0;

  themeState.themes.forEach(theme => {
    const panel = document.getElementById(`${theme.manifest.id}-panel`);
    if (panel) panel.hidden = theme.manifest.id !== mode;
  });

  document.querySelectorAll("#mode-switch [role='tab']").forEach(tab => {
    const selected = tab.dataset.mode === mode;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    tab.classList.toggle("is-active", selected);
  });

  const link = document.getElementById("theme-nav");
  if (link) link.hidden = !isPast || themeState.themes.length === 0;

  const lead = document.getElementById("app-lead");
  if (lead) {
    const theme = findTheme(mode);
    lead.textContent = isMock ? "2026年度模試700問すべてをトリプルにするのが目標です。" : theme
      ? `公開テーマ「${theme.manifest.title}」${theme.questions.length}問すべてをトリプルにするのが目標です。`
      : PAST_LEAD_TEXT;
  }

  document.body.dataset.mode = isPast ? PAST_MODE : isMock ? "mock" : "theme";
}

// 公開テーマ専用の絞り込み。既存進捗の形式・保存キーには触れない。
const THEME_STAGE_OPTIONS = [
  ["new", "未出題"], ["miss", "ミス"], ["hit", "ヒット"],
  ["double", "ダブル"], ["triple", "トリプル"]
];
const THEME_RANGES = Array.from({ length: 10 }, (_, index) => ({
  start: index * 10 + 1,
  end: (index + 1) * 10
}));

function themeCategories(theme) {
  return [...new Set(theme.questions.map(question => question.category || "その他"))];
}

function filterThemeQuestions(theme, genres, ranges, stages) {
  const selectedGenres = new Set(genres);
  const selectedStages = new Set(stages);
  return theme.questions.filter(question => {
    const number = Number(question.questionNumber);
    return selectedGenres.has(question.category || "その他") &&
      ranges.some(range => number >= range.start && number <= range.end) &&
      selectedStages.has(themeStageOf(theme, question.id));
  });
}

function readThemeFilters(panel, id) {
  const values = kind => [...panel.querySelectorAll(`input[name="${id}-${kind}"]:checked`)]
    .map(input => input.value);
  return {
    genres: values("genre"),
    ranges: values("range").map(value => {
      const [start, end] = value.split("-").map(Number);
      return { start, end };
    }),
    stages: values("stage")
  };
}

function themeFilteredPool(theme, panel) {
  const filters = readThemeFilters(panel, theme.manifest.id);
  return filterThemeQuestions(theme, filters.genres, filters.ranges, filters.stages);
}

function createThemePanel(theme) {
  const id = theme.manifest.id;
  const total = theme.questions.length;
  const categories = themeCategories(theme);
  const totalPerCategory = Object.fromEntries(categories.map(category => [
    category, theme.questions.filter(question => (question.category || "その他") === category).length
  ]));

  const section = document.createElement("section");
  section.className = "theme-panel-root";
  section.id = `${id}-panel`;
  section.setAttribute("aria-labelledby", `${id}-heading`);
  section.hidden = true;

  section.innerHTML = `
    <section class="panel theme-panel theme-intro">
    <p class="theme-eyebrow">
      <span class="theme-badge">期間限定</span>
      <span>${escapeThemeHtml(theme.manifest.label)}</span>
    </p>
    <h2 id="${id}-heading" class="theme-title">${escapeThemeHtml(theme.manifest.title)}</h2>
    <p class="panel-desc theme-desc">${escapeThemeHtml(theme.meta.description || "")}</p>
    <p class="panel-desc theme-desc">本試験では公開テーマから10問程度の出題が見込まれます。この${total}問は過去問ではない独自問題で、進捗は過去問とは別に記録されます。</p>

    <div class="theme-progress">
      <div class="panel-head">
        <h3 class="theme-subtitle">公開テーマの進捗</h3>
        <p id="${id}-headline" class="mastery-headline theme-headline"></p>
        <button type="button" id="${id}-reset" class="btn-ghost btn-small">テーマの進捗を消す</button>
      </div>

      <div class="mastery-bar" id="${id}-bar" role="progressbar"
           aria-label="公開テーマのトリプル到達率" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
        <span class="mastery-seg seg-triple" data-seg="triple"></span>
        <span class="mastery-seg seg-double" data-seg="double"></span>
        <span class="mastery-seg seg-hit" data-seg="hit"></span>
        <span class="mastery-seg seg-miss" data-seg="miss"></span>
        <span class="mastery-seg seg-new" data-seg="new"></span>
      </div>

      <ul class="mastery-legend">
        <li><span class="dot dot-triple"></span>トリプル<b data-count="triple">0</b></li>
        <li><span class="dot dot-double"></span>ダブル<b data-count="double">0</b></li>
        <li><span class="dot dot-hit"></span>ヒット<b data-count="hit">0</b></li>
        <li><span class="dot dot-miss"></span>ミス<b data-count="miss">0</b></li>
        <li><span class="dot dot-new"></span>未出題<b data-count="new">0</b></li>
      </ul>
    </div>
    </section>

    <section class="panel theme-filter-card">
      <div class="panel-head theme-filter-head">
        <h3 id="${id}-genre-heading" class="panel-title">出題ジャンル</h3>
        <span class="panel-note">複数選択可</span>
        <button type="button" data-theme-toggle="genre" class="btn-ghost btn-small">すべて解除</button>
      </div>
      <div class="chip-group" role="group" aria-labelledby="${id}-genre-heading">
        ${categories.map((category, index) => `
          <input type="checkbox" id="${id}-genre-${index}" name="${id}-genre" value="${escapeThemeHtml(category)}" checked>
          <label class="chip" for="${id}-genre-${index}">${escapeThemeHtml(category)}<span class="chip-count">${totalPerCategory[category]}</span></label>
        `).join("")}
      </div>
    </section>

    <section class="panel theme-filter-card">
      <div class="panel-head theme-filter-head">
        <h3 id="${id}-range-heading" class="panel-title">出題範囲</h3>
        <span class="panel-note">複数選択可</span>
        <button type="button" data-theme-toggle="range" class="btn-ghost btn-small">すべて解除</button>
      </div>
      <p class="panel-desc">問題番号を10問ずつ選べます。ジャンルとは独立して絞り込めます。</p>
      <div class="chip-group" role="group" aria-labelledby="${id}-range-heading">
        ${THEME_RANGES.map(range => `
          <input type="checkbox" id="${id}-range-${range.start}-${range.end}" name="${id}-range" value="${range.start}-${range.end}" checked>
          <label class="chip" for="${id}-range-${range.start}-${range.end}">${range.start}〜${range.end}</label>
        `).join("")}
      </div>
    </section>

    <section class="panel theme-filter-card">
      <div class="panel-head theme-filter-head">
        <h3 id="${id}-stage-heading" class="panel-title">出題状態</h3>
        <span class="panel-note">複数選択可</span>
        <button type="button" data-theme-toggle="stage" class="btn-ghost btn-small">すべて解除</button>
      </div>
      <p class="panel-desc">未出題・ミスなど、学習履歴の状態を組み合わせて指定できます。</p>
      <div class="chip-group" role="group" aria-labelledby="${id}-stage-heading">
        ${THEME_STAGE_OPTIONS.map(([value, label]) => `
          <input type="checkbox" id="${id}-stage-${value}" name="${id}-stage" value="${value}" checked>
          <label class="chip" for="${id}-stage-${value}">${label}<span class="chip-count" data-stage-filter-count="${value}">0</span></label>
        `).join("")}
      </div>
    </section>

    <section class="panel theme-filter-card theme-order-card" aria-labelledby="${id}-order-heading">
      <div class="panel-head">
        <h3 id="${id}-order-heading" class="panel-title">出題順</h3>
        <span class="panel-note">1つ選択</span>
      </div>
      <div class="chip-group" role="radiogroup" aria-labelledby="${id}-order-heading">
        <input type="radio" id="${id}-order-number" name="${id}-order" value="number">
        <label class="chip" for="${id}-order-number">問題番号順</label>
        <input type="radio" id="${id}-order-random" name="${id}-order" value="random" checked>
        <label class="chip" for="${id}-order-random">ランダム</label>
      </div>
      <p class="panel-desc">どちらも条件に合う問題からランダムに抽出します。番号順は抽出後に小さい問題番号から、ランダムは抽出順のまま出題します。選択肢は毎回シャッフルします。</p>
    </section>

    <section class="panel theme-filter-card">
      <div class="panel-head">
        <h3 class="panel-title">出題問数</h3>
        <p class="panel-note" id="${id}-available" aria-live="polite"></p>
      </div>
      <div class="chip-group" role="radiogroup" aria-label="公開テーマの出題問数">
        ${THEME_COUNT_OPTIONS.map(value => `
          <input type="radio" id="${id}-count-${value}" name="${id}-count" value="${value}" ${value === THEME_DEFAULT_COUNT ? "checked" : ""}>
          <label class="chip${value === "all" ? " chip-wide" : ""}" for="${id}-count-${value}">${value === "all" ? `対象すべて<span class="chip-count" data-count-all>0</span>` : `${value}問`}</label>
        `).join("")}
      </div>
    </section>

    <div id="${id}-error" class="alert" role="alert" hidden></div>

    <button type="button" id="${id}-start" class="btn-primary btn-block theme-start">開始する</button>
  `;

  section.querySelector(`#${id}-reset`).addEventListener("click", () => resetThemeProgress(id));
  section.querySelector(`#${id}-start`).addEventListener("click", () => startTheme(id));
  section.addEventListener("change", event => {
    if ([`${id}-genre`, `${id}-range`, `${id}-stage`].includes(event.target.name)) {
      updateThemePanel(theme);
    }
  });
  section.querySelectorAll("[data-theme-toggle]").forEach(button => {
    button.addEventListener("click", () => {
      const group = button.dataset.themeToggle;
      const inputs = [...section.querySelectorAll(`input[name="${id}-${group}"]`)];
      const allChecked = inputs.every(input => input.checked);
      inputs.forEach(input => { input.checked = !allChecked; });
      updateThemePanel(theme);
    });
  });

  return section;
}

function updateThemePanel(theme) {
  const id = theme.manifest.id;
  const panel = document.getElementById(`${id}-panel`);
  if (!panel) return;

  const counts = countThemeStages(theme);
  const total = theme.questions.length;

  ["triple", "double", "hit", "miss", "new"].forEach(key => {
    panel.querySelector(`[data-seg="${key}"]`).style.width = `${(counts[key] / total) * 100}%`;
    panel.querySelector(`[data-count="${key}"]`).textContent = String(counts[key]);
  });

  const triplePercent = Math.round((counts.triple / total) * 100);
  document.getElementById(`${id}-headline`).textContent =
    `トリプル ${counts.triple} / ${total}　（${triplePercent}%）`;

  const bar = document.getElementById(`${id}-bar`);
  bar.setAttribute("aria-valuenow", String(triplePercent));
  bar.setAttribute(
    "aria-valuetext",
    `公開テーマ全${total}問中、トリプル${counts.triple}問、ダブル${counts.double}問、` +
    `ヒット${counts.hit}問、ミス${counts.miss}問、未出題${counts.new}問`
  );

  const filters = readThemeFilters(panel, id);
  const available = filterThemeQuestions(theme, filters.genres, filters.ranges, filters.stages).length;
  const stageSource = filterThemeQuestions(
    theme, filters.genres, filters.ranges, THEME_STAGE_OPTIONS.map(([value]) => value)
  );
  THEME_STAGE_OPTIONS.forEach(([key]) => {
    panel.querySelector(`[data-stage-filter-count="${key}"]`).textContent =
      String(stageSource.filter(question => themeStageOf(theme, question.id) === key).length);
  });
  panel.querySelector(`#${id}-available`).textContent = `選択条件に該当：${available}問`;

  ["genre", "range", "stage"].forEach(group => {
    const options = [...panel.querySelectorAll(`input[name="${id}-${group}"]`)];
    const toggle = panel.querySelector(`[data-theme-toggle="${group}"]`);
    toggle.textContent = options.every(input => input.checked) ? "すべて解除" : "すべて選択";
  });

  const countInputs = [...panel.querySelectorAll(`input[name="${id}-count"]`)];
  countInputs.forEach(input => {
    input.disabled = input.value === "all" ? available === 0 : Number(input.value) > available;
  });
  panel.querySelector("[data-count-all]").textContent = String(available);
  const selected = panel.querySelector(`input[name="${id}-count"]:checked`);
  if (!selected || selected.disabled) {
    // 対象数が減ったときは「対象すべて」を選ぶ。条件を広げた後も再選択できる。
    const fallback = countInputs.find(input => input.value === "all" && !input.disabled) ??
      countInputs.find(input => !input.disabled);
    if (fallback) fallback.checked = true;
  }

  document.getElementById(`${id}-start`).disabled = available === 0;
  hideThemeError(id);
}

function resetThemeProgress(themeId) {
  const theme = findTheme(themeId);
  if (!theme) return;

  const answered = theme.questions.length - countThemeStages(theme).new;
  if (answered === 0) return;

  const ok = window.confirm(
    `公開テーマ「${theme.manifest.title}」の${answered}問分の進捗を消して、未出題に戻します。` +
    "過去問の進捗は消えません。よろしいですか。"
  );
  if (!ok) return;

  // このテーマのキーだけを空にする（過去問の kk2-progress-v1 には触れない）
  theme.progress = {};
  saveThemeProgress(theme);
  updateThemePanel(theme);
}

// -----------------------
// 出題開始
// -----------------------
function startTheme(themeId, override = {}) {
  const theme = findTheme(themeId);
  if (!theme) return;

  const panel = document.getElementById(`${themeId}-panel`);
  const countValue = override.count ??
    panel.querySelector(`input[name="${themeId}-count"]:checked`)?.value ?? THEME_DEFAULT_COUNT;
  const pool = themeFilteredPool(theme, panel);

  if (pool.length === 0) {
    showThemeError(themeId, "選択したジャンル・範囲・状態に該当する問題がありません。");
    return;
  }

  const questionCount = countValue === "all" ? pool.length : Number(countValue);
  if (pool.length < questionCount) {
    showThemeError(themeId, `選択した条件には${pool.length}問しかありません。出題問数を${pool.length}問以下にしてください。`);
    return;
  }

  state.session = { kind: "theme", themeId };
  const order = panel.querySelector(`input[name="${themeId}-order"]:checked`)?.value ?? "random";
  state.questions = selectSessionQuestions(pool, questionCount, order, "theme")
    .map(question => ({
      ...question,
      displayChoices: shuffle(question.choices)
    }));
  state.answers = {};
  state.currentIndex = 0;

  showScreen("screen-quiz");
  renderQuestion();
  scrollPageTopImmediately();
}

function showThemeError(themeId, message) {
  const area = document.getElementById(`${themeId}-error`);
  if (!area) return;
  area.textContent = message;
  area.hidden = false;
}

function hideThemeError(themeId) {
  const area = document.getElementById(`${themeId}-error`);
  if (!area) return;
  area.textContent = "";
  area.hidden = true;
}

function escapeThemeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
