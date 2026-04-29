const STORAGE_KEYS = {
  workbooks: "quiz-spa-workbooks-v2",
  activeWorkbookId: "quiz-spa-active-workbook-id-v2",
  legacyActiveQuiz: "quiz-spa-active-quiz",
  legacyActiveKey: "quiz-spa-active-key",
  theme: "quiz-spa-theme"
};

const NEW_WORKBOOK_VALUE = "__new__";

const sampleQuestions = [
  {
    id: 1,
    type: "multiple",
    question: "示例问题：Web 的核心标准是什么？",
    options: ["HTML", "JSON", "XML", "YAML"],
    answer: "HTML",
    explanation: "HTML 是超文本标记语言，用于描述网页结构，是 Web 的核心标准之一。"
  },
  {
    id: 2,
    type: "boolean",
    question: "JavaScript 是由微软开发的吗？",
    answer: "F",
    explanation: "JavaScript 是由网景公司 Netscape 的 Brendan Eich 开发的。"
  },
  {
    id: 3,
    type: "multiple",
    question: "CSS 主要负责网页中的哪一层？",
    options: ["结构", "表现", "数据存储", "网络协议"],
    answer: "表现",
    explanation: "CSS 负责页面表现层，包括布局、颜色、字体、动画等视觉样式。"
  }
];

let workbooks = [];
let baseQuestions = [];
let questions = [];
let currentIndex = 0;
let quizKey = "";
let progress = {};
let retryMode = false;
let activeWorkbookId = "";
let pendingClearSource = "desktop";
let syncingTextarea = false;

const el = {
  importTextarea: document.getElementById("importTextarea"),
  importTextareaMobile: document.getElementById("importTextareaMobile"),
  importBtn: document.getElementById("importBtn"),
  importBtnMobile: document.getElementById("importBtnMobile"),
  clearImportBtn: document.getElementById("clearImportBtn"),
  clearImportBtnMobile: document.getElementById("clearImportBtnMobile"),
  saveTargetSelect: document.getElementById("saveTargetSelect"),
  saveTargetSelectMobile: document.getElementById("saveTargetSelectMobile"),
  workbookNameInput: document.getElementById("workbookNameInput"),
  workbookNameInputMobile: document.getElementById("workbookNameInputMobile"),
  activeWorkbookLabel: document.getElementById("activeWorkbookLabel"),
  workbookList: document.getElementById("workbookList"),
  darkToggle: document.getElementById("darkToggle"),
  darkToggleMobile: document.getElementById("darkToggleMobile"),
  sideNav: document.getElementById("sideNav"),
  mobileNav: document.getElementById("mobileNav"),
  quizMeta: document.getElementById("quizMeta"),
  resetBtn: document.getElementById("resetBtn"),
  quizView: document.getElementById("quizView"),
  resultView: document.getElementById("resultView"),
  questionCard: document.getElementById("questionCard"),
  typeBadge: document.getElementById("typeBadge"),
  statusBadge: document.getElementById("statusBadge"),
  questionText: document.getElementById("questionText"),
  optionsWrap: document.getElementById("optionsWrap"),
  explanationPanel: document.getElementById("explanationPanel"),
  explanationText: document.getElementById("explanationText"),
  prevBtn: document.getElementById("prevBtn"),
  nextBtn: document.getElementById("nextBtn"),
  progressBar: document.getElementById("progressBar"),
  progressText: document.getElementById("progressText"),
  toast: document.getElementById("toast"),
  accuracyText: document.getElementById("accuracyText"),
  answeredText: document.getElementById("answeredText"),
  wrongText: document.getElementById("wrongText"),
  wrongList: document.getElementById("wrongList"),
  retryWrongBtn: document.getElementById("retryWrongBtn"),
  backToQuizBtn: document.getElementById("backToQuizBtn"),
  clearModal: document.getElementById("clearModal"),
  clearWorkbookName: document.getElementById("clearWorkbookName"),
  clearWorkbookTarget: document.getElementById("clearWorkbookTarget"),
  clearSaveNewBtn: document.getElementById("clearSaveNewBtn"),
  clearAppendBtn: document.getElementById("clearAppendBtn"),
  clearDiscardBtn: document.getElementById("clearDiscardBtn"),
  clearCancelBtn: document.getElementById("clearCancelBtn")
};

function normalizeText(value) {
  return String(value ?? "").trim();
}

function getProgressKey(key = quizKey) {
  return `quiz-spa-progress-${key}`;
}

function workbookProgressKey(workbookId) {
  return `workbook-${workbookId}`;
}

function createId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function getDefaultWorkbookName() {
  return `习题册 ${new Date().toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}`;
}

function validateAndNormalize(raw) {
  if (!Array.isArray(raw)) {
    throw new Error("JSON 顶层必须是题目数组，例如：[ { ... }, { ... } ]。");
  }
  if (raw.length === 0) {
    throw new Error("题目数组不能为空。");
  }

  const seenIds = new Set();
  return raw.map((item, index) => {
    const row = index + 1;
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error(`第 ${row} 题必须是对象。`);
    }

    const id = normalizeText(item.id || row);
    const type = normalizeText(item.type).toLowerCase();
    const question = normalizeText(item.question);
    const answer = normalizeText(item.answer);
    const explanation = normalizeText(item.explanation);

    if (!id) throw new Error(`第 ${row} 题缺少 id。`);
    if (seenIds.has(id)) throw new Error(`题目 id 重复：${id}。`);
    seenIds.add(id);
    if (!["multiple", "boolean"].includes(type)) {
      throw new Error(`第 ${row} 题 type 只能是 multiple 或 boolean。`);
    }
    if (!question) throw new Error(`第 ${row} 题缺少 question。`);
    if (!answer) throw new Error(`第 ${row} 题缺少 answer。`);
    if (!explanation) throw new Error(`第 ${row} 题缺少 explanation。`);

    if (type === "multiple") {
      if (!Array.isArray(item.options) || item.options.length < 2) {
        throw new Error(`第 ${row} 题是选择题，options 至少需要 2 个选项。`);
      }
      const options = item.options.map(normalizeText);
      if (options.some(option => !option)) {
        throw new Error(`第 ${row} 题 options 中不能有空选项。`);
      }
      if (!options.includes(answer)) {
        throw new Error(`第 ${row} 题 answer 必须和 options 中某一项完全一致。`);
      }
      return { id, type, question, options, answer, explanation };
    }

    const booleanAnswer = answer.toUpperCase();
    if (!["T", "F"].includes(booleanAnswer)) {
      throw new Error(`第 ${row} 题是判断题，answer 只能是 T 或 F。`);
    }
    return { id, type, question, options: ["T", "F"], answer: booleanAnswer, explanation };
  });
}

function loadProgress() {
  try {
    progress = JSON.parse(localStorage.getItem(getProgressKey()) || "{}");
  } catch {
    progress = {};
  }
}

function saveProgress() {
  localStorage.setItem(getProgressKey(), JSON.stringify(progress));
}

function loadWorkbooks() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEYS.workbooks) || "[]");
    workbooks = Array.isArray(parsed)
      ? parsed.map(normalizeWorkbook).filter(Boolean)
      : [];
  } catch {
    workbooks = [];
  }

  if (!workbooks.length) {
    migrateLegacyQuiz();
  }

  if (!workbooks.length) {
    const now = new Date().toISOString();
    workbooks = [{
      id: createId("wb"),
      name: "示例习题册",
      questions: validateAndNormalize(sampleQuestions),
      createdAt: now,
      updatedAt: now
    }];
    saveWorkbooks();
  }
}

function normalizeWorkbook(workbook) {
  try {
    if (!workbook || typeof workbook !== "object") return null;
    const id = normalizeText(workbook.id) || createId("wb");
    const name = normalizeText(workbook.name) || "未命名习题册";
    const questions = validateAndNormalize(workbook.questions || []);
    return {
      id,
      name,
      questions,
      createdAt: workbook.createdAt || new Date().toISOString(),
      updatedAt: workbook.updatedAt || new Date().toISOString()
    };
  } catch {
    return null;
  }
}

function migrateLegacyQuiz() {
  const legacyQuiz = localStorage.getItem(STORAGE_KEYS.legacyActiveQuiz);
  if (!legacyQuiz) return;

  try {
    const questionsFromLegacy = validateAndNormalize(JSON.parse(legacyQuiz));
    const now = new Date().toISOString();
    workbooks = [{
      id: createId("wb"),
      name: "迁移的习题册",
      questions: questionsFromLegacy,
      createdAt: now,
      updatedAt: now
    }];
    saveWorkbooks();
  } catch {
    localStorage.removeItem(STORAGE_KEYS.legacyActiveQuiz);
    localStorage.removeItem(STORAGE_KEYS.legacyActiveKey);
  }
}

function saveWorkbooks() {
  localStorage.setItem(STORAGE_KEYS.workbooks, JSON.stringify(workbooks));
}

function getActiveWorkbook() {
  return workbooks.find(workbook => workbook.id === activeWorkbookId) || workbooks[0];
}

function activateWorkbook(workbookId, options = {}) {
  const workbook = workbooks.find(item => item.id === workbookId) || workbooks[0];
  if (!workbook) return;

  activeWorkbookId = workbook.id;
  localStorage.setItem(STORAGE_KEYS.activeWorkbookId, activeWorkbookId);
  baseQuestions = validateAndNormalize(workbook.questions);
  questions = baseQuestions;
  quizKey = workbookProgressKey(workbook.id);
  retryMode = false;
  currentIndex = options.keepIndex ? Math.min(currentIndex, questions.length - 1) : 0;
  loadProgress();
  renderWorkbookControls();
  render();
}

function createWorkbook(name, nextQuestions) {
  const now = new Date().toISOString();
  const workbook = {
    id: createId("wb"),
    name: normalizeText(name) || getDefaultWorkbookName(),
    questions: nextQuestions,
    createdAt: now,
    updatedAt: now
  };
  workbooks.unshift(workbook);
  saveWorkbooks();
  activateWorkbook(workbook.id);
  return { workbook, adjustedCount: 0 };
}

function appendToWorkbook(workbookId, nextQuestions) {
  const workbook = workbooks.find(item => item.id === workbookId);
  if (!workbook) {
    throw new Error("没有找到要追加的习题册。");
  }

  const mergeResult = mergeQuestions(workbook.questions, nextQuestions);
  workbook.questions = mergeResult.questions;
  workbook.updatedAt = new Date().toISOString();
  saveWorkbooks();
  activateWorkbook(workbook.id, { keepIndex: true });
  return { workbook, adjustedCount: mergeResult.adjustedCount };
}

function mergeQuestions(existingQuestions, newQuestions) {
  const usedIds = new Set(existingQuestions.map(question => String(question.id)));
  let adjustedCount = 0;
  const appended = newQuestions.map((question, index) => {
    let nextId = String(question.id);
    if (usedIds.has(nextId)) {
      const baseId = nextId;
      let suffix = 2;
      while (usedIds.has(`${baseId}-${suffix}`)) {
        suffix += 1;
      }
      nextId = `${baseId}-${suffix}`;
      adjustedCount += 1;
    }
    usedIds.add(nextId);
    return { ...question, id: nextId };
  });

  return {
    questions: [...existingQuestions, ...appended],
    adjustedCount
  };
}

function renderWorkbookControls() {
  const targetOptions = [
    `<option value="${NEW_WORKBOOK_VALUE}">新建习题册</option>`,
    ...workbooks.map(workbook => `<option value="${escapeAttribute(workbook.id)}">追加到：${escapeHtml(workbook.name)}</option>`)
  ].join("");

  el.saveTargetSelect.innerHTML = targetOptions;
  el.saveTargetSelectMobile.innerHTML = targetOptions;

  const active = getActiveWorkbook();
  if (active) {
    el.activeWorkbookLabel.textContent = `当前：${active.name} · ${active.questions.length} 题`;
  }
  el.saveTargetSelect.value = NEW_WORKBOOK_VALUE;
  el.saveTargetSelectMobile.value = NEW_WORKBOOK_VALUE;

  el.clearWorkbookTarget.innerHTML = workbooks
    .map(workbook => `<option value="${escapeAttribute(workbook.id)}">${escapeHtml(workbook.name)} · ${workbook.questions.length} 题</option>`)
    .join("");
  el.clearAppendBtn.disabled = workbooks.length === 0;
  el.clearAppendBtn.classList.toggle("opacity-40", workbooks.length === 0);
  el.clearAppendBtn.classList.toggle("cursor-not-allowed", workbooks.length === 0);

  el.workbookList.innerHTML = workbooks.map(workbook => {
    const current = workbook.id === activeWorkbookId ? "current" : "";
    return `
      <button class="workbook-item paper-btn ${current} px-3 py-3 text-left text-sm font-black" type="button" data-workbook-id="${escapeAttribute(workbook.id)}">
        <span class="block">${escapeHtml(workbook.name)}</span>
        <span class="mt-1 block text-xs muted-text">${workbook.questions.length} 题</span>
      </button>
    `;
  }).join("");
}

function setImportText(text) {
  syncingTextarea = true;
  el.importTextarea.value = text;
  el.importTextareaMobile.value = text;
  syncingTextarea = false;
}

function syncImportText(source) {
  if (syncingTextarea) return;
  syncingTextarea = true;
  if (source === "desktop") {
    el.importTextareaMobile.value = el.importTextarea.value;
  } else {
    el.importTextarea.value = el.importTextareaMobile.value;
  }
  syncingTextarea = false;
}

function getImportText(source) {
  return normalizeText(source === "mobile" ? el.importTextareaMobile.value : el.importTextarea.value);
}

function getImportName(source) {
  return normalizeText(source === "mobile" ? el.workbookNameInputMobile.value : el.workbookNameInput.value);
}

function getImportTarget(source) {
  return source === "mobile" ? el.saveTargetSelectMobile.value : el.saveTargetSelect.value;
}

function applyTheme(theme) {
  const isDark = theme === "dark";
  document.documentElement.classList.toggle("dark", isDark);
  localStorage.setItem(STORAGE_KEYS.theme, theme);
  el.darkToggle.textContent = isDark ? "日间" : "夜间";
  el.darkToggleMobile.textContent = isDark ? "日间" : "夜间";
}

function toggleTheme() {
  applyTheme(document.documentElement.classList.contains("dark") ? "light" : "dark");
}

function getAnswerRecord(questionId) {
  return progress[questionId] || null;
}

function getQuestionStatus(question) {
  const record = getAnswerRecord(question.id);
  if (!record) return "unanswered";
  if (record.correct) return "correct";
  return "wrong";
}

function answerQuestion(selected) {
  const question = questions[currentIndex];
  const existingRecord = getAnswerRecord(question.id);
  if (existingRecord && existingRecord.correct) return;

  const isCorrect = selected === question.answer;
  progress[question.id] = {
    selected,
    correct: isCorrect,
    lastAnsweredAt: new Date().toISOString()
  };
  saveProgress();

  if (isCorrect) {
    fireConfetti();
  } else {
    el.questionCard.classList.remove("animate-shake");
    void el.questionCard.offsetWidth;
    el.questionCard.classList.add("animate-shake");
  }
  render();
}

function fireConfetti() {
  if (typeof confetti !== "function") return;
  confetti({
    particleCount: 110,
    spread: 70,
    origin: { y: 0.68 },
    colors: ["#4F9D69", "#B9D1E5", "#F2C166", "#C9655A"]
  });
}

function navClass(status, compact = false, current = false) {
  const classes = ["nav-dot"];
  if (compact) classes.push("shrink-0", "px-4", "py-3");
  if (status === "correct") classes.push("correct");
  if (status === "wrong") classes.push("wrong");
  if (current) classes.push("current");
  return classes.join(" ");
}

function renderNavigation() {
  const buttons = questions.map((question, index) => {
    const status = getQuestionStatus(question);
    return `<button class="${navClass(status, false, index === currentIndex)}" type="button" data-nav-index="${index}" aria-label="跳转到第 ${index + 1} 题">${index + 1}</button>`;
  }).join("");

  const mobileButtons = questions.map((question, index) => {
    const status = getQuestionStatus(question);
    return `<button class="${navClass(status, true, index === currentIndex)}" type="button" data-nav-index="${index}" aria-label="跳转到第 ${index + 1} 题">${index + 1}</button>`;
  }).join("");

  el.sideNav.innerHTML = buttons;
  el.mobileNav.innerHTML = mobileButtons;
}

function renderQuestion() {
  const question = questions[currentIndex];
  const record = getAnswerRecord(question.id);
  const status = getQuestionStatus(question);
  const answered = Boolean(record);
  const active = getActiveWorkbook();
  const name = active ? active.name : "当前题库";

  el.quizMeta.textContent = `${retryMode ? "错题重练" : name} · ${currentIndex + 1} / ${questions.length}`;
  el.typeBadge.textContent = question.type === "multiple" ? "选择题" : "判断题";
  el.questionText.textContent = question.question;

  el.statusBadge.className = "status-pill px-4 py-2 text-sm font-black";
  if (status === "correct") {
    el.statusBadge.classList.add("correct");
    el.statusBadge.textContent = "已答对";
  } else if (status === "wrong") {
    el.statusBadge.classList.add("wrong");
    el.statusBadge.textContent = "需重试";
  } else {
    el.statusBadge.textContent = "未作答";
  }

  const isBoolean = question.type === "boolean";
  el.optionsWrap.className = isBoolean ? "mt-10 grid grid-cols-2 gap-5" : "mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-4";
  el.optionsWrap.innerHTML = question.options.map(option => {
    const selected = answered && record.selected === option;
    const classes = ["quiz-option"];
    if (isBoolean) classes.push("boolean");
    if (answered && selected && record.correct) classes.push("correct");
    if (answered && selected && !record.correct) classes.push("wrong");
    if (record && record.correct) classes.push("locked");

    const label = isBoolean ? option : escapeHtml(option);
    return `<button class="${classes.join(" ")}" type="button" data-answer="${escapeAttribute(option)}">${label}</button>`;
  }).join("");

  if (record && record.correct) {
    el.explanationText.textContent = question.explanation;
    el.explanationPanel.classList.remove("hidden");
    el.explanationPanel.classList.add("animate-fadeUp");
  } else {
    el.explanationPanel.classList.add("hidden");
    el.explanationPanel.classList.remove("animate-fadeUp");
    el.explanationText.textContent = "";
  }
}

function renderProgress() {
  const answeredCount = questions.filter(question => getAnswerRecord(question.id)).length;
  const correctCount = questions.filter(question => getQuestionStatus(question) === "correct").length;
  const percent = questions.length ? Math.round((answeredCount / questions.length) * 100) : 0;
  el.progressBar.style.width = `${percent}%`;
  el.progressText.textContent = `已答 ${answeredCount} / ${questions.length} · 正确 ${correctCount}`;
  el.prevBtn.disabled = currentIndex === 0;
  el.nextBtn.textContent = currentIndex === questions.length - 1 ? "查看报告" : "下一题";
}

function render() {
  if (!questions.length) return;
  el.resultView.classList.add("hidden");
  el.quizView.classList.remove("hidden");
  renderNavigation();
  renderQuestion();
  renderProgress();
}

function renderResults() {
  const answeredQuestions = questions.filter(question => getAnswerRecord(question.id));
  const correctQuestions = questions.filter(question => getQuestionStatus(question) === "correct");
  const wrongQuestions = questions.filter(question => getQuestionStatus(question) === "wrong");
  const accuracy = answeredQuestions.length ? Math.round((correctQuestions.length / answeredQuestions.length) * 100) : 0;

  el.quizView.classList.add("hidden");
  el.resultView.classList.remove("hidden");
  el.accuracyText.textContent = `${accuracy}%`;
  el.answeredText.textContent = `${answeredQuestions.length}/${questions.length}`;
  el.wrongText.textContent = `${wrongQuestions.length}`;
  el.retryWrongBtn.disabled = wrongQuestions.length === 0;
  el.retryWrongBtn.classList.toggle("opacity-40", wrongQuestions.length === 0);
  el.retryWrongBtn.classList.toggle("cursor-not-allowed", wrongQuestions.length === 0);

  if (wrongQuestions.length === 0) {
    el.wrongList.innerHTML = `<p class="paper-sheet p-4 font-bold success-text">没有错题，状态很漂亮。</p>`;
    return;
  }

  el.wrongList.innerHTML = wrongQuestions.map(question => {
    const record = getAnswerRecord(question.id);
    return `
      <article class="paper-sheet wrong-sheet p-4">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <h4 class="font-serif text-lg font-bold">第 ${baseQuestions.findIndex(item => item.id === question.id) + 1} 题：${escapeHtml(question.question)}</h4>
          <button class="paper-btn px-4 py-2 text-sm font-black" type="button" data-review-id="${escapeAttribute(question.id)}">查看</button>
        </div>
        <p class="mt-3 text-sm font-bold danger-text">你的答案：${escapeHtml(record.selected)} · 正确答案：${escapeHtml(question.answer)}</p>
      </article>
    `;
  }).join("");
}

function handleNext() {
  if (currentIndex === questions.length - 1) {
    renderResults();
    return;
  }
  currentIndex += 1;
  render();
}

function handlePrev() {
  if (currentIndex > 0) {
    currentIndex -= 1;
    render();
  }
}

function parseImportText(source) {
  const text = getImportText(source);
  if (!text) {
    throw new Error("请先粘贴题目 JSON。");
  }
  const parsed = JSON.parse(text);
  return { text, questions: validateAndNormalize(parsed) };
}

function handleTextImport(source = "desktop") {
  try {
    const { questions: nextQuestions } = parseImportText(source);
    const target = getImportTarget(source);
    if (target === NEW_WORKBOOK_VALUE) {
      const name = getImportName(source);
      const { workbook } = createWorkbook(name, nextQuestions);
      setImportText("");
      showToast(`已创建「${workbook.name}」，共 ${workbook.questions.length} 道题。`, "success");
      return;
    }

    const { workbook, adjustedCount } = appendToWorkbook(target, nextQuestions);
    const suffix = adjustedCount ? `，其中 ${adjustedCount} 个重复 id 已自动加后缀` : "";
    setImportText("");
    showToast(`已追加 ${nextQuestions.length} 道题到「${workbook.name}」${suffix}。`, "success");
  } catch (error) {
    const message = error instanceof SyntaxError ? "JSON 语法不正确，请检查逗号、引号和中括号。" : error.message;
    showToast(message, "error");
  }
}

function requestClearText(source = "desktop") {
  pendingClearSource = source;
  const text = getImportText(source);
  if (!text) {
    setImportText("");
    showToast("文本框已经是空的。", "success");
    return;
  }
  el.clearWorkbookName.value = getImportName(source) || getDefaultWorkbookName();
  const active = getActiveWorkbook();
  if (active) el.clearWorkbookTarget.value = active.id;
  el.clearModal.classList.remove("hidden");
  el.clearModal.classList.add("flex");
}

function closeClearModal() {
  el.clearModal.classList.add("hidden");
  el.clearModal.classList.remove("flex");
}

function savePendingTextAsNewAndClear() {
  try {
    const { questions: nextQuestions } = parseImportText(pendingClearSource);
    const name = normalizeText(el.clearWorkbookName.value) || getDefaultWorkbookName();
    const { workbook } = createWorkbook(name, nextQuestions);
    setImportText("");
    closeClearModal();
    showToast(`已保存为「${workbook.name}」，文本框已清空。`, "success");
  } catch (error) {
    const message = error instanceof SyntaxError ? "JSON 语法不正确，请检查逗号、引号和中括号。" : error.message;
    showToast(message, "error");
  }
}

function appendPendingTextAndClear() {
  try {
    const target = el.clearWorkbookTarget.value;
    const { questions: nextQuestions } = parseImportText(pendingClearSource);
    const { workbook, adjustedCount } = appendToWorkbook(target, nextQuestions);
    const suffix = adjustedCount ? `，${adjustedCount} 个重复 id 已自动加后缀` : "";
    setImportText("");
    closeClearModal();
    showToast(`已加入「${workbook.name}」${suffix}，文本框已清空。`, "success");
  } catch (error) {
    const message = error instanceof SyntaxError ? "JSON 语法不正确，请检查逗号、引号和中括号。" : error.message;
    showToast(message, "error");
  }
}

function discardPendingText() {
  setImportText("");
  closeClearModal();
  showToast("文本框已清空，未保存这段题目。", "success");
}

function resetProgress() {
  if (!window.confirm("确定清空当前习题册的答题记录吗？")) return;
  progress = {};
  localStorage.removeItem(getProgressKey());
  retryMode = false;
  questions = baseQuestions;
  currentIndex = 0;
  render();
  showToast("进度已清空。", "success");
}

function retryWrongQuestions() {
  const wrongQuestions = baseQuestions.filter(question => getQuestionStatus(question) === "wrong");
  if (!wrongQuestions.length) {
    showToast("当前没有错题需要重练。", "success");
    return;
  }
  retryMode = true;
  questions = wrongQuestions;
  currentIndex = 0;
  render();
}

function reviewQuestion(id) {
  const targetIndex = baseQuestions.findIndex(question => question.id === id);
  if (targetIndex === -1) return;
  retryMode = false;
  questions = baseQuestions;
  currentIndex = targetIndex;
  render();
}

function showToast(message, type) {
  el.toast.textContent = message;
  el.toast.className = "pointer-events-none fixed left-1/2 top-5 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 rounded-md border px-4 py-3 text-sm font-semibold";
  el.toast.style.background = type === "error" ? "var(--red-soft)" : "var(--green-soft)";
  el.toast.style.borderColor = type === "error" ? "rgba(201, 101, 90, 0.45)" : "rgba(79, 157, 105, 0.45)";
  el.toast.style.color = type === "error" ? "var(--red)" : "var(--green)";
  el.toast.style.boxShadow = "var(--shadow-1), var(--shadow-2), var(--shadow-3)";
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => {
    el.toast.classList.add("hidden");
  }, 3600);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttribute(value) {
  return escapeHtml(value).replaceAll("\n", " ");
}

function bindEvents() {
  el.importTextarea.addEventListener("input", () => syncImportText("desktop"));
  el.importTextareaMobile.addEventListener("input", () => syncImportText("mobile"));
  el.importBtn.addEventListener("click", () => handleTextImport("desktop"));
  el.importBtnMobile.addEventListener("click", () => handleTextImport("mobile"));
  el.clearImportBtn.addEventListener("click", () => requestClearText("desktop"));
  el.clearImportBtnMobile.addEventListener("click", () => requestClearText("mobile"));
  el.clearSaveNewBtn.addEventListener("click", savePendingTextAsNewAndClear);
  el.clearAppendBtn.addEventListener("click", appendPendingTextAndClear);
  el.clearDiscardBtn.addEventListener("click", discardPendingText);
  el.clearCancelBtn.addEventListener("click", closeClearModal);
  el.clearModal.addEventListener("click", event => {
    if (event.target === el.clearModal) closeClearModal();
  });

  el.darkToggle.addEventListener("click", toggleTheme);
  el.darkToggleMobile.addEventListener("click", toggleTheme);
  el.resetBtn.addEventListener("click", resetProgress);
  el.prevBtn.addEventListener("click", handlePrev);
  el.nextBtn.addEventListener("click", handleNext);
  el.retryWrongBtn.addEventListener("click", retryWrongQuestions);
  el.backToQuizBtn.addEventListener("click", () => {
    retryMode = false;
    questions = baseQuestions;
    currentIndex = Math.min(currentIndex, questions.length - 1);
    render();
  });

  el.optionsWrap.addEventListener("click", event => {
    const button = event.target.closest("[data-answer]");
    if (!button) return;
    answerQuestion(button.dataset.answer);
  });

  document.addEventListener("click", event => {
    const navButton = event.target.closest("[data-nav-index]");
    if (navButton) {
      currentIndex = Number(navButton.dataset.navIndex);
      render();
      return;
    }

    const reviewButton = event.target.closest("[data-review-id]");
    if (reviewButton) {
      reviewQuestion(reviewButton.dataset.reviewId);
      return;
    }

    const workbookButton = event.target.closest("[data-workbook-id]");
    if (workbookButton) {
      activateWorkbook(workbookButton.dataset.workbookId);
    }
  });

  document.addEventListener("keydown", event => {
    if (event.target.matches("input, textarea, select")) return;
    if (event.key === "Escape" && !el.clearModal.classList.contains("hidden")) closeClearModal();
    if (event.key === "ArrowLeft") handlePrev();
    if (event.key === "ArrowRight") handleNext();
    if (event.key.toLowerCase() === "t" && questions[currentIndex]?.type === "boolean") answerQuestion("T");
    if (event.key.toLowerCase() === "f" && questions[currentIndex]?.type === "boolean") answerQuestion("F");
  });
}

function init() {
  const savedTheme = localStorage.getItem(STORAGE_KEYS.theme);
  const preferredTheme = savedTheme || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  applyTheme(preferredTheme);

  loadWorkbooks();
  const savedActiveId = localStorage.getItem(STORAGE_KEYS.activeWorkbookId);
  const initialWorkbook = workbooks.find(workbook => workbook.id === savedActiveId) || workbooks[0];
  renderWorkbookControls();
  bindEvents();
  activateWorkbook(initialWorkbook.id);
}

init();
