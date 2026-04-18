/*
  DuoPratic - script principal (versão simplificada)
  Arquivo único para facilitar manutenção por iniciantes.
*/

/* =========================
   BLOCO 1: Base e utilidades
   ========================= */
const API_BASE_URL = (() => {
    if (window.location.protocol === "file:") {
        return "http://localhost:3000/api";
    }

    const configuredBaseUrl = window.DUOPRATIC_API_BASE_URL;

    if (configuredBaseUrl) {
        return `${configuredBaseUrl.replace(/\/$/, "")}/api`;
    }

    const isLocalhost = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
    if (isLocalhost && window.location.port !== "3000") {
        return "http://localhost:3000/api";
    }

    return `${window.location.origin}/api`;
})();
const USER_STORAGE_KEY = "duopratic_usuario";
const TOKEN_STORAGE_KEY = "duopratic_token";
const TOP_THREE_TRACKER_KEY = "duopratic_top3_tracker";
const STUDY_TRACKED_PAGES = new Set(["aluno.html", "disciplina.html", "exercicio.html"]);
const STUDY_HEARTBEAT_INTERVAL_MS = 30000;
const STUDY_SUMMARY_REFRESH_MS = 60000;
const EXERCISE_FOCUS_STORAGE_KEY = "duopratic_exercise_focus_mode";

let cachedExercises = [];
let pendingProfilePhoto = null;
let teacherSummaryCache = null;
let adminCatalogCache = null;
let adminUsersCache = null;
const assistantRuntimeState = {
    currentExercise: null,
    lastAttemptResult: null
};
const exerciseMediaRuntimeState = {
    autoOpenedByKey: new Set()
};
const studyTrackerState = {
    sessionId: null,
    intervalId: null,
    starting: false,
    lastSummarySync: 0,
    liveSeconds: 0,
    liveTimerId: null,
    lastTickAt: 0,
    renderedTimeLabel: "",
    renderedSequenceLabel: "",
    renderedLevelLabel: ""
};

const BROKEN_SLUG_REPLACEMENTS = [
    [/exerc\?cios/gi, "exercicios"],
    [/exerc\?cio/gi, "exercicio"],
    [/m\?dulos/gi, "modulos"],
    [/m\?dulo/gi, "modulo"],
    [/perfil-p\?blico/gi, "perfil-publico"],
    [/perfil-público/gi, "perfil-publico"]
];

const LEGACY_KEY_ALIASES = {
    exercicios: ["exerc?cios"],
    exercicio: ["exerc?cio"],
    modulos: ["m?dulos"],
    modulo: ["m?dulo"],
    conteudo: ["conte?do"],
    conteudos: ["conte?dos"]
};

const MOJIBAKE_REPLACEMENTS = [
    [/Ã¡/g, "á"],
    [/Ã¢/g, "â"],
    [/Ã£/g, "ã"],
    [/Ãª/g, "ê"],
    [/Ã©/g, "é"],
    [/Ã­/g, "í"],
    [/Ã³/g, "ó"],
    [/Ã´/g, "ô"],
    [/Ãº/g, "ú"],
    [/Ã§/g, "ç"],
    [/Ã/g, "Á"],
    [/Ã‰/g, "É"],
    [/Ã“/g, "Ó"],
    [/Ã‡/g, "Ç"],
    [/Âº/g, "º"],
    [/Âª/g, "ª"],
    [/�/g, ""]
];

const BASIC_TEXT_REPLACEMENTS = [
    [/\bInicio\b/g, "Início"],
    [/\binicio\b/g, "início"],
    [/\bDescricao\b/g, "Descrição"],
    [/\bdescricao\b/g, "descrição"],
    [/\bNao\b/g, "Não"],
    [/\bnao\b/g, "não"],
    [/\bHa\b/g, "Há"],
    [/\bha\b/g, "há"],
    [/\bPossivel\b/g, "Possível"],
    [/\bpossivel\b/g, "possível"],
    [/\bSessao\b/g, "Sessão"],
    [/\bsessao\b/g, "sessão"],
    [/\bUsuario\b/g, "Usuário"],
    [/\busuario\b/g, "usuário"],
    [/\bUsuarios\b/g, "Usuários"],
    [/\busuarios\b/g, "usuários"],
    [/\bCodigo\b/g, "Código"],
    [/\bcodigo\b/g, "código"],
    [/\bPosicao\b/g, "Posição"],
    [/\bposicao\b/g, "posição"],
    [/\bNivel\b/g, "Nível"],
    [/\bnivel\b/g, "nível"],
    [/\bVisao\b/g, "Visão"],
    [/\bvisao\b/g, "visão"],
    [/\bRevisao\b/g, "Revisão"],
    [/\brevisao\b/g, "revisão"],
    [/\bAcademico\b/g, "Acadêmico"],
    [/\bacademico\b/g, "acadêmico"],
    [/\bExercicio\b/g, "Exercício"],
    [/\bexercicio\b/g, "exercício"],
    [/\bExercicios\b/g, "Exercícios"],
    [/\bexercicios\b/g, "exercícios"],
    [/\bModulo\b/g, "Módulo"],
    [/\bmodulo\b/g, "módulo"],
    [/\bModulos\b/g, "Módulos"],
    [/\bmodulos\b/g, "módulos"],
    [/\bConteudo\b/g, "Conteúdo"],
    [/\bconteudo\b/g, "conteúdo"],
    [/\bMatematica\b/g, "Matemática"],
    [/\bPortugues\b/g, "Português"],
    [/\bHistoria\b/g, "História"],
    [/\bCiencias\b/g, "Ciências"],
    [/\bQuestao\b/g, "Questão"],
    [/\bquestao\b/g, "questão"],
    [/\bConfiguracoes\b/g, "Configurações"],
    [/\bconfiguracoes\b/g, "configurações"]
];

function sanitizeBrokenSlug(value = "") {
    let sanitized = String(value);
    BROKEN_SLUG_REPLACEMENTS.forEach(([pattern, replacement]) => {
        sanitized = sanitized.replace(pattern, replacement);
    });
    return sanitized;
}

function decodeMojibake(text = "") {
    let normalized = String(text);
    MOJIBAKE_REPLACEMENTS.forEach(([pattern, replacement]) => {
        normalized = normalized.replace(pattern, replacement);
    });
    return normalized;
}

function normalizeDisplayText(text = "") {
    let normalized = decodeMojibake(String(text));
    BASIC_TEXT_REPLACEMENTS.forEach(([pattern, replacement]) => {
        normalized = normalized.replace(pattern, replacement);
    });
    return normalized;
}

function addBrokenKeyAliases(value) {
    if (typeof value === "string") {
        return decodeMojibake(value);
    }

    if (Array.isArray(value)) {
        return value.map((item) => addBrokenKeyAliases(item));
    }

    if (value && typeof value === "object") {
        Object.keys(value).forEach((key) => {
            value[key] = addBrokenKeyAliases(value[key]);
        });

        Object.entries(LEGACY_KEY_ALIASES).forEach(([goodKey, oldKeys]) => {
            if (value[goodKey] == null) {
                return;
            }
            oldKeys.forEach((oldKey) => {
                if (value[oldKey] == null) {
                    value[oldKey] = value[goodKey];
                }
            });
        });
    }

    return value;
}

function normalizeTextNodes(root) {
    if (!root) {
        return;
    }

    const blockedTags = ["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "INPUT"];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
            const parent = node.parentElement;
            return parent && !blockedTags.includes(parent.tagName)
                ? NodeFilter.FILTER_ACCEPT
                : NodeFilter.FILTER_REJECT;
        }
    });

    let node = walker.nextNode();
    while (node) {
        const fixedText = normalizeDisplayText(node.nodeValue);
        if (fixedText !== node.nodeValue) {
            node.nodeValue = fixedText;
        }
        node = walker.nextNode();
    }
}

function normalizeElementAttributes(root) {
    if (!root || !root.querySelectorAll) {
        return;
    }

    root.querySelectorAll("[placeholder], [title], [aria-label]").forEach((element) => {
        ["placeholder", "title", "aria-label"].forEach((attributeName) => {
            const value = element.getAttribute(attributeName);
            if (!value) {
                return;
            }

            const fixedText = normalizeDisplayText(value);
            if (fixedText !== value) {
                element.setAttribute(attributeName, fixedText);
            }
        });
    });
}

function normalizeStaticLinks(root) {
    if (!root || !root.querySelectorAll) {
        return;
    }

    root.querySelectorAll("a[href]").forEach((link) => {
        const originalHref = link.getAttribute("href");
        const fixedHref = normalizeAppLink(originalHref);
        if (fixedHref && fixedHref !== originalHref) {
            link.setAttribute("href", fixedHref);
        }
    });
}

function startTextNormalization() {
    const root = document.body;
    if (!root) {
        return;
    }

    const normalizeAll = () => {
        normalizeTextNodes(root);
        normalizeElementAttributes(root);
        normalizeStaticLinks(root);
    };

    normalizeAll();

    const observer = new MutationObserver((mutations) => {
        const hasChanges = mutations.some(
            (mutation) => mutation.type === "characterData" || mutation.addedNodes.length > 0
        );
        if (hasChanges) {
            normalizeAll();
        }
    });

    observer.observe(root, { subtree: true, childList: true, characterData: true });
}

function getUniqueValues(items, key) {
    return [...new Set(items.map((item) => item[key]).filter(Boolean))];
}

function getUserInitial(name = "") {
    return name.trim().charAt(0).toUpperCase() || "D";
}

function formatDateLabel(dateValue) {
    if (!dateValue) {
        return "Agora";
    }

    const date = new Date(dateValue);
    return Number.isNaN(date.getTime())
        ? "Agora"
        : new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }).format(date);
}

function formatDateTimeLabel(dateValue) {
    if (!dateValue) {
        return "Agora";
    }

    const date = new Date(dateValue);
    return Number.isNaN(date.getTime())
        ? "Agora"
        : new Intl.DateTimeFormat("pt-BR", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        }).format(date);
}

function formatDateTimeInputValue(dateValue) {
    if (!dateValue) {
        return "";
    }

    const date = new Date(dateValue);

    if (Number.isNaN(date.getTime())) {
        return "";
    }

    const localDate = new Date(date.getTime() - (date.getTimezoneOffset() * 60000));
    return localDate.toISOString().slice(0, 16);
}

function getProfileBadges(profile) {
    const badges = [];

    if (profile.posicao === 1) {
        badges.push("Lider da turma");
    }
    if ((profile.mediaAcertos || 0) >= 80) {
        badges.push("Mestre dos acertos");
    }
    if ((profile.sequência || 0) >= 5) {
        badges.push("Sequência forte");
    }
    if ((profile.pontos || 0) >= 300) {
        badges.push("Pontuador em destaque");
    }
    if ((profile.totalTentativas || 0) >= 10) {
        badges.push("Ritmo constante");
    }

    return badges;
}

function setAvatarElement(element, user) {
    if (!element || !user) {
        return;
    }

    if (user.fotoPerfil) {
        element.style.backgroundImage = `url("${user.fotoPerfil}")`;
        element.classList.add("has-photo");
        element.textContent = "";
        return;
    }

    element.style.backgroundImage = "";
    element.classList.remove("has-photo");
    element.textContent = getUserInitial(user.nome);
}

function saveLoggedUser(user) {
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
}

function saveAuthToken(token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
}

function getLoggedUser() {
    const storedUser = localStorage.getItem(USER_STORAGE_KEY);

    if (!storedUser) {
        return null;
    }

    try {
        return JSON.parse(storedUser);
    } catch (_error) {
        localStorage.removeItem(USER_STORAGE_KEY);
        return null;
    }
}

function getAuthToken() {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
}

function clearAuthData() {
    localStorage.removeItem(USER_STORAGE_KEY);
    localStorage.removeItem(TOKEN_STORAGE_KEY);
}

function getTopThreeTracker() {
    const rawTracker = localStorage.getItem(TOP_THREE_TRACKER_KEY);

    if (!rawTracker) {
        return {};
    }

    try {
        return JSON.parse(rawTracker);
    } catch (_error) {
        localStorage.removeItem(TOP_THREE_TRACKER_KEY);
        return {};
    }
}

function saveTopThreeTracker(tracker) {
    localStorage.setItem(TOP_THREE_TRACKER_KEY, JSON.stringify(tracker));
}

function shouldCelebrateTopThreeEntry(classId, userId, position) {
    if (!classId || !userId) {
        return false;
    }

    const tracker = getTopThreeTracker();
    const trackerKey = `${userId}:${classId}`;
    const normalizedPosition = Number.isFinite(Number(position)) ? Number(position) : 999;
    const previousPosition = Number(tracker[trackerKey] || 999);
    const shouldCelebrate = normalizedPosition <= 3 && previousPosition > 3;

    tracker[trackerKey] = normalizedPosition;
    saveTopThreeTracker(tracker);

    return shouldCelebrate;
}

function getCurrentPageName() {
    const pageName = window.location.pathname.split("/").pop();
    return sanitizeBrokenSlug((pageName || "index.html").toLowerCase());
}

function buildPagePath(pageName) {
    const sanitizedPageName = sanitizeBrokenSlug(pageName);
    return getCurrentPageName() === "index.html" ? `pages/${sanitizedPageName}` : sanitizedPageName;
}

function getOnboardingPath() {
    return buildPagePath("onboarding.html");
}

function requiresOnboarding(user) {
    return Boolean(user && user.perfil === "aluno" && !user.onboardingConcluido);
}

function normalizeAppLink(target) {
    if (!target || /^(?:[a-z]+:|#|\/)/i.test(target)) {
        return target;
    }

    const queryIndex = target.indexOf("?");
    const hashIndex = target.indexOf("#");
    let pathEnd = target.length;

    if (queryIndex >= 0) {
        pathEnd = Math.min(pathEnd, queryIndex);
    }
    if (hashIndex >= 0) {
        pathEnd = Math.min(pathEnd, hashIndex);
    }

    const rawPath = target.slice(0, pathEnd);
    let suffix = target.slice(pathEnd);
    const hashOnlyIndex = suffix.indexOf("#");
    if (hashOnlyIndex >= 0) {
        const baseSuffix = suffix.slice(0, hashOnlyIndex);
        const hash = suffix.slice(hashOnlyIndex);
        suffix = `${baseSuffix}${sanitizeBrokenSlug(hash)}`;
    }
    const sanitizedPath = sanitizeBrokenSlug(rawPath);

    if (sanitizedPath.startsWith("pages/")) {
        return getCurrentPageName() === "index.html"
            ? `${sanitizedPath}${suffix}`
            : `../${sanitizedPath}${suffix}`;
    }

    if (/^[^/]+\.html$/i.test(sanitizedPath)) {
        return `${buildPagePath(sanitizedPath)}${suffix}`;
    }

    return target;
}

function getStudyPageLabel(pageName = getCurrentPageName()) {
    const normalizedName = sanitizeBrokenSlug(pageName);
    if (normalizedName === "exercicio.html") {
        return "exercicio";
    }

    if (normalizedName === "aluno.html") {
        return "painel-aluno";
    }

    return "estudo";
}

function shouldTrackStudyTime() {
    const user = getLoggedUser();
    return Boolean(user && user.perfil === "aluno" && STUDY_TRACKED_PAGES.has(getCurrentPageName()));
}

function formatStudyTime(totalSeconds = 0) {
    const totalMinutes = Math.max(0, Math.floor(Number(totalSeconds || 0) / 60));

    if (totalMinutes < 60) {
        return `${totalMinutes}min`;
    }

    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return minutes > 0 ? `${hours}h ${minutes}min` : `${hours}h`;
}

function retriggerAnimationClass(element, className, duration = 900) {
    if (!element) {
        return;
    }

    element.classList.remove(className);
    void element.offsetWidth;
    element.classList.add(className);
    window.setTimeout(() => {
        element.classList.remove(className);
    }, duration);
}

function highlightStudyTimeTargets(targets) {
    targets.forEach((target) => {
        retriggerAnimationClass(target, "is-live-updated");

        const card = target.closest(".home-stat-card, .stat-block");
        if (card) {
            retriggerAnimationClass(card, "is-study-updated", 1000);
        }
    });
}

function syncHomeProgressBadge(sequenceLabel, levelLabel, { animate = false } = {}) {
    const sequenceTarget = document.getElementById("homeSequence");
    const levelTarget = document.getElementById("homeLevel");
    const badge = document.querySelector(".progress-badge");
    const changedTargets = [];

    if (sequenceTarget && sequenceLabel) {
        sequenceTarget.textContent = sequenceLabel;
        if (animate && studyTrackerState.renderedSequenceLabel && studyTrackerState.renderedSequenceLabel !== sequenceLabel) {
            changedTargets.push(sequenceTarget);
        }
        studyTrackerState.renderedSequenceLabel = sequenceLabel;
    }

    if (levelTarget && levelLabel) {
        levelTarget.textContent = levelLabel;
        if (animate && studyTrackerState.renderedLevelLabel && studyTrackerState.renderedLevelLabel !== levelLabel) {
            changedTargets.push(levelTarget);
        }
        studyTrackerState.renderedLevelLabel = levelLabel;
    }

    if (animate && changedTargets.length > 0) {
        changedTargets.forEach((target) => retriggerAnimationClass(target, "is-progress-updated"));
        if (badge) {
            retriggerAnimationClass(badge, "is-badge-updated", 1000);
        }
    }
}

function triggerTopThreeCelebration() {
    const overviewCard = document.querySelector("[data-overview-position-card]");
    const overviewBadge = document.querySelector("[data-overview-position-badge]");
    const rankingTargets = document.querySelectorAll(
        "#studentWeeklyRankingList .ranking-row.is-current-user.is-top-1, " +
        "#studentWeeklyRankingList .ranking-row.is-current-user.is-top-2, " +
        "#studentWeeklyRankingList .ranking-row.is-current-user.is-top-3, " +
        "#studentOverallRankingList .ranking-row.is-current-user.is-top-1, " +
        "#studentOverallRankingList .ranking-row.is-current-user.is-top-2, " +
        "#studentOverallRankingList .ranking-row.is-current-user.is-top-3"
    );

    if (overviewCard) {
        retriggerAnimationClass(overviewCard, "is-top-three-celebration", 1800);
    }

    if (overviewBadge) {
        retriggerAnimationClass(overviewBadge, "is-top-three-badge-burst", 1500);
    }

    rankingTargets.forEach((target) => {
        retriggerAnimationClass(target, "is-top-three-celebration", 1800);
    });
}

function renderLiveStudyTime({ animate = false } = {}) {
    const formattedTime = formatStudyTime(studyTrackerState.liveSeconds);
    const targets = [
        document.getElementById("homeStudyTime"),
        document.getElementById("studentStudyTime")
    ].filter(Boolean);
    const hasChanged = studyTrackerState.renderedTimeLabel
        && studyTrackerState.renderedTimeLabel !== formattedTime;

    targets.forEach((target) => {
        target.textContent = formattedTime;
    });

    if (animate && hasChanged && targets.length > 0) {
        highlightStudyTimeTargets(targets);
    }

    studyTrackerState.renderedTimeLabel = formattedTime;
}

function stopLiveStudyClock() {
    if (studyTrackerState.liveTimerId) {
        window.clearInterval(studyTrackerState.liveTimerId);
        studyTrackerState.liveTimerId = null;
    }
}

function startLiveStudyClock() {
    if (!shouldTrackStudyTime() || studyTrackerState.liveTimerId || !studyTrackerState.sessionId) {
        return;
    }

    studyTrackerState.lastTickAt = Date.now();
    studyTrackerState.liveTimerId = window.setInterval(() => {
        if (!studyTrackerState.sessionId || document.visibilityState !== "visible") {
            return;
        }

        const now = Date.now();
        const elapsedSeconds = Math.max(0, Math.floor((now - studyTrackerState.lastTickAt) / 1000));

        if (elapsedSeconds > 0) {
            studyTrackerState.liveSeconds += elapsedSeconds;
            studyTrackerState.lastTickAt = now;
            renderLiveStudyTime({ animate: true });
        }
    }, 1000);
}

function stopStudyHeartbeat() {
    if (studyTrackerState.intervalId) {
        window.clearInterval(studyTrackerState.intervalId);
        studyTrackerState.intervalId = null;
    }
}

function postStudyEvent(endpoint, payload = {}, { keepalive = false, ignoreErrors = false } = {}) {
    const token = getAuthToken();

    if (!token) {
        return Promise.resolve(null);
    }

    const request = fetch(`${API_BASE_URL}/estudo/${endpoint}`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload),
        keepalive
    });

    if (ignoreErrors) {
        request.catch(() => {});
        return Promise.resolve(null);
    }

    return request.then(async (response) => {
        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
            throw new Error(data.message || "Não foi possível atualizar a sessão de estudo.");
        }

        return data;
    });
}

function syncStudySummaryIfNeeded() {
    if (Date.now() - studyTrackerState.lastSummarySync < STUDY_SUMMARY_REFRESH_MS) {
        return;
    }

    studyTrackerState.lastSummarySync = Date.now();
    loadStudentSummary();
}

function ensureStudyHeartbeat() {
    if (studyTrackerState.intervalId || !studyTrackerState.sessionId) {
        return;
    }

    studyTrackerState.intervalId = window.setInterval(async () => {
        if (!studyTrackerState.sessionId || document.visibilityState !== "visible") {
            return;
        }

        try {
            const data = await postStudyEvent("ping", { id_sessao: studyTrackerState.sessionId });
            if (data?.sessao?.segundos_estudados != null) {
                studyTrackerState.liveSeconds = Number(data.sessao.segundos_estudados || 0);
                studyTrackerState.lastTickAt = Date.now();
                renderLiveStudyTime({ animate: true });
            }
            syncStudySummaryIfNeeded();
        } catch (error) {
            console.error("Erro ao atualizar sessao de estudo:", error.message);
        }
    }, STUDY_HEARTBEAT_INTERVAL_MS);
}

async function startStudySession() {
    if (!shouldTrackStudyTime() || studyTrackerState.sessionId || studyTrackerState.starting) {
        return;
    }

    studyTrackerState.starting = true;

    try {
        const data = await postStudyEvent("iniciar", {
            pagina: getStudyPageLabel()
        });

        studyTrackerState.sessionId = data?.sessao?.id_sessao || null;
        studyTrackerState.lastSummarySync = Date.now();
        ensureStudyHeartbeat();
        startLiveStudyClock();
    } catch (error) {
        console.error("Erro ao iniciar sessao de estudo:", error.message);
    } finally {
        studyTrackerState.starting = false;
    }
}

function finalizeStudySession({ keepalive = false } = {}) {
    const sessionId = studyTrackerState.sessionId;

    if (!sessionId) {
        stopStudyHeartbeat();
        stopLiveStudyClock();
        return Promise.resolve();
    }

    studyTrackerState.sessionId = null;
    stopStudyHeartbeat();
    stopLiveStudyClock();

    return postStudyEvent(
        "finalizar",
        { id_sessao: sessionId },
        { keepalive, ignoreErrors: true }
    );
}

function initializeStudyTracking() {
    if (!shouldTrackStudyTime()) {
        return;
    }

    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") {
            void finalizeStudySession();
            return;
        }

        studyTrackerState.lastTickAt = Date.now();
        void startStudySession();
    });

    window.addEventListener("pagehide", () => {
        void finalizeStudySession({ keepalive: true });
    });

    window.addEventListener("beforeunload", () => {
        void finalizeStudySession({ keepalive: true });
    });

    if (document.visibilityState === "visible") {
        void startStudySession();
    }
}

function getScopedTabButtons(scope) {
    return Array.from(scope.querySelectorAll(".class-tab")).filter((button) => {
        const buttonScope = button.closest("[data-tab-scope]");

        if (buttonScope) {
            return buttonScope === scope;
        }

        return button.closest(".card") === scope;
    });
}

function getScopedTabPanels(scope) {
    return Array.from(scope.querySelectorAll(".class-panel")).filter((panel) => {
        const panelScope = panel.closest("[data-tab-scope]");

        if (panelScope) {
            return panelScope === scope;
        }

        return panel.closest(".card") === scope;
    });
}

function activateScopedTab(scope, targetId) {
    if (!scope || !targetId) {
        return;
    }

    getScopedTabButtons(scope).forEach((button) => {
        button.classList.toggle("is-active", button.dataset.tabTarget === targetId);
    });

    getScopedTabPanels(scope).forEach((panel) => {
        panel.classList.toggle("is-active", panel.dataset.tabPanel === targetId);
    });
}

function bindClassTabs() {
    document.querySelectorAll(".class-tabs").forEach((tabGroup) => {
        const buttons = tabGroup.querySelectorAll(".class-tab");

        buttons.forEach((button) => {
            button.addEventListener("click", () => {
                const targetId = button.dataset.tabTarget;
                const scope = tabGroup.closest("[data-tab-scope], .card");

                activateScopedTab(scope, targetId);
            });
        });
    });
}

function syncStudentDashboardTabsWithHash() {
    if (document.body.dataset.pageRole !== "aluno") {
        return;
    }

    const scope = document.querySelector(".student-workspace-card[data-tab-scope]");
    const hashValue = sanitizeBrokenSlug(window.location.hash.replace("#", "").toLowerCase());
    const targetId = {
        disciplinas: "student-tracks",
        exercicios: "student-practice",
        turma: "student-community"
    }[hashValue];

    if (!scope || !targetId) {
        return;
    }

    activateScopedTab(scope, targetId);
}

function bindClassCodeButtons() {
    [
        document.getElementById("teacherClassCodeButton"),
        document.getElementById("studentClassCodeButton")
    ].filter(Boolean).forEach((button) => {
        button.addEventListener("click", async () => {
            const classCode = button.dataset.classCode;
            const className = button.dataset.className;

            if (!classCode) {
                return;
            }

            await showInfoModal({
                title: `Codigo da turma ${className || ""}`.trim(),
                message: `Use o codigo ${classCode} para entrar rapidamente nessa turma.`,
                icon: "\u{1F510}",
                tone: "edit"
            });
        });
    });
}

function bindTeacherInviteButton() {
    const button = document.getElementById("teacherInviteButton");

    if (!button) {
        return;
    }

    button.addEventListener("click", async () => {
        const classCode = button.dataset.classCode;
        const className = button.dataset.className;
        const inviteLink = button.dataset.inviteLink;

        if (!classCode) {
            return;
        }

        await showInfoModal({
            title: `Convite da turma ${className || ""}`.trim(),
            message: `Código: ${classCode}\nLink: ${inviteLink || "Não disponível"}`,
            icon: "\u{1F517}",
            tone: "edit"
        });
    });
}

function renderCompactClassCards(items, audience, selectedId = "") {
    if (!items.length) {
        return audience === "teacher"
            ? '<p class="empty-state">Você ainda não criou nenhuma turma.</p>'
            : '<p class="empty-state">Nenhuma turma vinculada ainda.</p>';
    }

    return items.map((turma) => `
        <button class="class-mini-card ${String(selectedId) === String(turma.id_turma) ? "is-active" : ""}" type="button" data-class-id="${turma.id_turma}">
            <div class="class-mini-topline">
                <strong>${turma.nome_turma}</strong>
                <span>${audience === "teacher" ? `${turma.total_alunos} alunos` : turma.professor_nome}</span>
            </div>
            <div class="class-mini-meta">
                <span class="class-code-badge">${turma.codigo_entrada}</span>
                <span>${turma.ano_letivo}</span>
            </div>
        </button>
    `).join("");
}

function updateClassOverview(audience, turma, rankingGeral = [], desafioAtivo = null, totalAvisos = null) {
    const target = audience === "teacher"
        ? document.getElementById("teacherClassOverview")
        : document.getElementById("studentClassOverview");
    const eyebrowTarget = audience === "teacher"
        ? document.getElementById("teacherClassContextEyebrow")
        : document.getElementById("studentClassContextEyebrow");
    const titleTarget = audience === "teacher"
        ? document.getElementById("teacherClassContextTitle")
        : document.getElementById("studentClassContextTitle");
    const descriptionTarget = audience === "teacher"
        ? document.getElementById("teacherClassContextDescription")
        : document.getElementById("studentClassContextDescription");
    const codeButton = audience === "teacher"
        ? document.getElementById("teacherClassCodeButton")
        : document.getElementById("studentClassCodeButton");
    const inviteButton = document.getElementById("teacherInviteButton");

    if (!target) {
        return;
    }

    if (!turma) {
        if (eyebrowTarget) {
            eyebrowTarget.textContent = audience === "teacher" ? "Central da turma" : "Minha turma";
        }
        if (titleTarget) {
            titleTarget.textContent = "Selecione uma turma para acompanhar";
        }
        if (descriptionTarget) {
            descriptionTarget.textContent = audience === "teacher"
                ? "Veja ranking, desafio e mensagens da turma em uma tela só."
                : "Veja ranking, colegas, desafio e canal de mensagens em um espaço mais organizado.";
        }
        if (codeButton) {
            codeButton.disabled = true;
            codeButton.dataset.classCode = "";
            codeButton.dataset.className = "";
        }
        if (inviteButton && audience === "teacher") {
            inviteButton.disabled = true;
            inviteButton.dataset.classCode = "";
            inviteButton.dataset.className = "";
            inviteButton.dataset.inviteLink = "";
        }

        target.innerHTML = `
            <div class="class-overview-card">
                <span>Turma</span>
                <strong>Selecione uma turma</strong>
            </div>
            <div class="class-overview-card">
                <span>${audience === "teacher" ? "Alunos" : "Professor"}</span>
                <strong>--</strong>
            </div>
            <div class="class-overview-card">
                <span>Desafio</span>
                <strong>--</strong>
            </div>
            <div class="class-overview-card">
                <span>${audience === "teacher" ? "Engajamento" : "Minha posicao"}</span>
                <strong>--</strong>
            </div>
            <div class="class-overview-card">
                <span>Mensagens</span>
                <strong>--</strong>
            </div>
        `;
        return;
    }

    const challengeLabel = desafioAtivo?.titulo || "Sem desafio ativo";
    const challengeCountLabel = desafioAtivo ? "1 desafio ativo" : "0 desafios";
    const announcementLabel = totalAvisos === null ? "--" : `${totalAvisos} ${totalAvisos === 1 ? "aviso" : "avisos"}`;
    const announcementHint = totalAvisos === null
        ? "Mensagens aguardando carga"
        : totalAvisos > 0
            ? "Avisos publicados para a turma"
            : "Nenhum aviso publicado";
    const secondaryValue = audience === "teacher"
        ? `${rankingGeral.length} alunos`
        : (turma.professor_nome || "--");
    const loggedUser = getLoggedUser();
    const currentUserEntry = loggedUser
        ? rankingGeral.find((item) => Number(item.id) === Number(loggedUser.id))
        : null;
    const activeStudents = rankingGeral.filter((item) => Number(item.totalTentativas || 0) > 0).length;
    const leader = rankingGeral[0] || null;
    const engagementLabel = rankingGeral.length > 0
        ? `${activeStudents}/${rankingGeral.length} ativos`
        : "Sem alunos";
    const engagementHint = rankingGeral.length > 0
        ? `${Math.round((activeStudents / rankingGeral.length) * 100)}% da turma com atividade`
        : "Aguardando atividade da turma";
    const positionMedal = currentUserEntry?.posicao === 1
        ? "\u{1F947} Ouro"
        : currentUserEntry?.posicao === 2
            ? "\u{1F948} Prata"
            : currentUserEntry?.posicao === 3
                ? "\u{1F949} Bronze"
                : "";
    const positionMedalClass = currentUserEntry?.posicao === 1
        ? "is-gold"
        : currentUserEntry?.posicao === 2
            ? "is-silver"
            : currentUserEntry?.posicao === 3
                ? "is-bronze"
                : "";
    const positionLabel = currentUserEntry ? `Posição ${currentUserEntry.posicao}` : "--";
    const positionHint = currentUserEntry
        ? `${currentUserEntry.pontos} pts acumulados`
        : "Sua posição aparece quando houver ranking";
    const teacherLeaderHint = leader
        ? `Lider: ${leader.nome} com ${leader.pontos} pts`
        : engagementHint;
    const shouldCelebrateTopThree = audience === "student"
        && shouldCelebrateTopThreeEntry(turma.id_turma, loggedUser?.id, currentUserEntry?.posicao);

    if (eyebrowTarget) {
        eyebrowTarget.textContent = audience === "teacher" ? "Turma selecionada" : "Minha turma";
    }
    if (titleTarget) {
        titleTarget.textContent = audience === "teacher"
            ? `${turma.nome_turma} pronta para acompanhamento`
            : `${turma.nome_turma} com ${turma.professor_nome || "seu professor"}`;
    }
    if (descriptionTarget) {
        descriptionTarget.textContent = audience === "teacher"
            ? "Acompanhe o ritmo da turma, veja quem está na frente e organize mensagens e desafios."
            : `Continue acompanhando colegas, desafio e mensagens com a orientação de ${turma.professor_nome || "seu professor"}.`;
    }
    if (codeButton) {
        codeButton.disabled = false;
        codeButton.dataset.classCode = turma.codigo_entrada || "";
        codeButton.dataset.className = turma.nome_turma || "";
    }
    if (inviteButton && audience === "teacher") {
        const inviteLinkUrl = new URL(normalizeAppLink("turmas-aluno.html"), window.location.href);
        inviteLinkUrl.searchParams.set("codigo", turma.codigo_entrada || "");
        inviteButton.disabled = false;
        inviteButton.dataset.classCode = turma.codigo_entrada || "";
        inviteButton.dataset.className = turma.nome_turma || "";
        inviteButton.dataset.inviteLink = inviteLinkUrl.toString();
    }

    target.innerHTML = `
        <div class="class-overview-card">
            <span>Turma</span>
            <strong>${turma.nome_turma}</strong>
        </div>
        <div class="class-overview-card">
            <span>${audience === "teacher" ? "Alunos" : "Professor"}</span>
            <strong>${secondaryValue}</strong>
        </div>
        <div class="class-overview-card ${desafioAtivo ? "is-highlight" : ""}">
            <span>Desafio</span>
            <strong>${challengeLabel}</strong>
            <small>${challengeCountLabel}</small>
        </div>
        <div class="class-overview-card ${audience === "teacher" && activeStudents > 0 ? "is-highlight" : ""}" ${audience === "student" ? 'data-overview-position-card="true"' : ""}>
            <span>${audience === "teacher" ? "Engajamento" : "Minha posicao"}</span>
            <strong>${audience === "teacher" ? engagementLabel : positionLabel}</strong>
            ${audience === "student" && positionMedal ? `<small class="overview-medal-badge ${positionMedalClass}" data-overview-position-badge="true">${positionMedal}</small>` : ""}
            <small>${audience === "teacher" ? teacherLeaderHint : positionHint}</small>
        </div>
        <div class="class-overview-card">
            <span>Mensagens</span>
            <strong>${announcementLabel}</strong>
            <small>${announcementHint}</small>
        </div>
    `;

    if (shouldCelebrateTopThree) {
        window.setTimeout(() => {
            triggerTopThreeCelebration();
        }, 80);
    }
}

function bindClassPicker({
    audience,
    items,
    listElement,
    selectElement,
    searchElement,
    announcementSelect,
    challengeSelect,
    activitySelect
}) {
    if (!listElement || !selectElement) {
        return;
    }

    const applySelection = (classId) => {
        if (!classId) {
            return;
        }

        selectElement.value = String(classId);

        if (announcementSelect) {
            announcementSelect.value = String(classId);
        }

        if (challengeSelect) {
            challengeSelect.value = String(classId);
        }

        if (activitySelect) {
            activitySelect.value = String(classId);
        }

        if (audience === "teacher") {
            loadClassCommunity(Number(classId), "teacher");
            loadClassAnnouncements(Number(classId), "teacher");
            loadClassChallenge(Number(classId), "teacher");
            loadClassActivities(Number(classId), "teacher");
        } else {
            loadClassCommunity(Number(classId), "student");
            loadClassAnnouncements(Number(classId), "student");
            loadClassChallenge(Number(classId), "student");
            loadClassActivities(Number(classId), "student");
        }

        renderList(searchElement?.value || "");
    };

    const renderList = (searchTerm = "") => {
        const normalized = searchTerm.trim().toLowerCase();
        const filteredItems = items.filter((turma) => {
            const searchable = [
                turma.nome_turma,
                turma.codigo_entrada,
                turma.professor_nome,
                turma.ano_letivo
            ].join(" ").toLowerCase();
            return !normalized || searchable.includes(normalized);
        });

        listElement.innerHTML = renderCompactClassCards(filteredItems, audience, selectElement.value);

        listElement.querySelectorAll(".class-mini-card").forEach((button) => {
            button.addEventListener("click", () => {
                applySelection(button.dataset.classId);
            });
        });
    };

    selectElement.onchange = () => {
        if (selectElement.value) {
            applySelection(selectElement.value);
        }
    };

    if (searchElement) {
        searchElement.oninput = () => {
            renderList(searchElement.value);
        };
    }

    renderList(searchElement?.value || "");
}

function getDashboardPathByRole(role) {
    const target = {
        aluno: "aluno.html",
        professor: "professor.html",
        administrador: "administrador.html"
    }[role] || "aluno.html";

    return buildPagePath(target);
}

function getClassesPathByRole(role) {
    const target = {
        aluno: "turmas-aluno.html",
        professor: "turmas-professor.html",
        administrador: "administrador.html"
    }[role] || "turmas-aluno.html";

    return buildPagePath(target);
}

function buildExercisePath(discipline = "", difficulty = "", exerciseId = "") {
    const params = new URLSearchParams();

    if (exerciseId) {
        params.set("id", exerciseId);
    }

    if (discipline) {
        params.set("disciplina", discipline);
    }

    if (difficulty) {
        params.set("dificuldade", difficulty);
    }

    const query = params.toString();
    const target = buildPagePath("exercicio.html");
    return query ? `${target}?${query}` : target;
}

function buildDisciplinePath(disciplineId = "", disciplineName = "") {
    const params = new URLSearchParams();

    if (disciplineId) {
        params.set("id", disciplineId);
    } else if (disciplineName) {
        params.set("nome", disciplineName);
    }

    const query = params.toString();
    const target = buildPagePath("disciplina.html");
    return query ? `${target}?${query}` : buildPagePath("aluno.html");
}

function buildStudentExercisesPath(discipline = "", difficulty = "") {
    const params = new URLSearchParams();

    if (discipline) {
        params.set("disciplina", discipline);
    }

    if (difficulty) {
        params.set("dificuldade", difficulty);
    }

    const query = params.toString();
    const target = buildPagePath("aluno.html");
    return query ? `${target}?${query}#exercicios` : `${target}#exercicios`;
}

function getDisciplineVisual(name = "") {
    const normalized = name.toLowerCase();

    if (normalized.includes("mat")) {
        return "\u{1F4D0}";
    }
    if (normalized.includes("port")) {
        return "\u{1F4DD}";
    }
    if (normalized.includes("hist")) {
        return "\u{1F30D}";
    }
    if (normalized.includes("ci")) {
        return "\u{1F52C}";
    }

    return "\u{1F4DA}";
}

function updateHomeDynamicContent(user, exercises = [], disciplines = []) {
    const searchTitle = document.getElementById("homeSearchTitle");
    const searchDescription = document.getElementById("homeSearchDescription");
    const searchInput = document.getElementById("homeSearchInput");
    const searchExamples = document.getElementById("homeSearchExamples");
    const challengeTitle = document.getElementById("homeChallengeTitle");
    const challengeDescription = document.getElementById("homeChallengeDescription");
    const challengeLink = document.getElementById("homeChallengeLink");
    const featuresTitle = document.getElementById("homeFeaturesTitle");
    const featuresGrid = document.getElementById("homeFeaturesGrid");

    if (!searchTitle || !searchDescription || !searchInput || !searchExamples || !challengeTitle || !challengeDescription || !challengeLink || !featuresTitle || !featuresGrid) {
        return;
    }

    if (!user) {
        return;
    }

    const disciplineNames = disciplines.map((item) => item.nome).filter(Boolean);
    const sampleQuestions = exercises.slice(0, 3).map((item) => item.disciplina || item.aula || "Trilha");
    const firstExercise = exercises[0] || null;

    if (user.perfil === "aluno") {
        featuresTitle.textContent = "O que acelera seu estudo";
        featuresGrid.innerHTML = `
            <article class="feature-card">
                <h3>\u{1F916} Assistente com IA</h3>
                <p>Ajuda imediata para entender conceitos, revisar conteúdos e orientar seus próximos passos.</p>
            </article>
            <article class="feature-card">
                <h3>\u{1F9ED} Trilhas personalizadas</h3>
                <p>Disciplinas organizadas por nível, com exercicios e progresso visível em cada etapa.</p>
            </article>
            <article class="feature-card">
                <h3>\u{1F3C6} Ritmo e ranking</h3>
                <p>Acompanhe pontos, sequência de estudos e sua evolução dentro da turma.</p>
            </article>
        `;
        searchTitle.textContent = "Pergunte ao seu assistente de estudo";
        searchDescription.textContent = "Use a IA para revisar dúvidas, pedir explicações e acelerar a prática das disciplinas. Estamos aqui para ajudar.";
        searchInput.placeholder = firstExercise
            ? `Ex: Me ajude com ${firstExercise.disciplina.toLowerCase()}`
            : "Ex: Me ajude a revisar a matéria de hoje";
        searchExamples.innerHTML = (sampleQuestions.length > 0 ? sampleQuestions : ["Matemática", "Português", "História"])
            .map((item) => `<span>${getDisciplineVisual(item)} ${item}</span>`)
            .join("");
        challengeTitle.textContent = "\u{1F3AF} Desafio recomendado";
        if (firstExercise) {
            challengeDescription.textContent = `Pratique agora em ${firstExercise.disciplina}: ${firstExercise.enunciado}`;
            challengeLink.href = `${buildPagePath("exercicio.html")}?id=${firstExercise.id_exercicio}&disciplina=${encodeURIComponent(firstExercise.disciplina)}${firstExercise.nivel_dificuldade ? `&dificuldade=${encodeURIComponent(firstExercise.nivel_dificuldade)}` : ""}`;
            challengeLink.textContent = "Responder agora";
        } else {
            challengeDescription.textContent = "Escolha uma trilha para praticar, ganhar pontos e manter sua evolução.";
            challengeLink.href = buildStudentExercisesPath();
            challengeLink.textContent = "Abrir prática";
        }
        return;
    }

    if (user.perfil === "professor") {
        featuresTitle.textContent = "O que fortalece sua rotina docente";
        featuresGrid.innerHTML = `
            <article class="feature-card">
                <h3>\u{1F4CA} Leitura da turma</h3>
                <p>Entenda quem avançou, quem precisa de reforço e quais disciplinas merecem atenção.</p>
            </article>
            <article class="feature-card">
                <h3>\u{1F3EB} Comunidade organizada</h3>
                <p>Crie turmas, publique desafios e acompanhe ranking, canal de mensagens e participação dos alunos.</p>
            </article>
            <article class="feature-card">
                <h3>\u{1F9E0} Decisao com dados</h3>
                <p>Use indicadores reais para planejar revisões, atividades e próximos passos pedagógicos.</p>
            </article>
        `;
        searchTitle.textContent = "Pergunte ao DuoPratic sobre sua turma";
        searchDescription.textContent = "Use a IA para interpretar desempenho, planejar revisões e identificar prioridades da turma.";
        searchInput.placeholder = "Ex: Qual disciplina precisa de mais reforço nesta semana?";
        searchExamples.innerHTML = [
            "Quem concluiu menos atividades?",
            "Qual turma precisa de reforço?",
            "Que tema revisar primeiro?"
        ].map((item) => `<span>${item}</span>`).join("");
        challengeTitle.textContent = "\u{1F4CC} Visão rápida do dia";
        challengeDescription.textContent = disciplineNames.length > 0
            ? `Acompanhe o engajamento das disciplinas ativas: ${disciplineNames.slice(0, 3).join(", ")}.`
            : "Assim que houver atividades nas turmas, esta area mostra os focos de acompanhamento.";
        challengeLink.href = buildPagePath("professor.html");
        challengeLink.textContent = "Abrir painel docente";
        return;
    }

    featuresTitle.textContent = "O que você vê no painel";
    featuresGrid.innerHTML = `
        <article class="feature-card">
            <h3>\u{1F4C8} Números gerais</h3>
            <p>Veja usuários, tentativas e atividade da plataforma em um lugar só.</p>
        </article>
        <article class="feature-card">
            <h3>\u{1F5C2}\u{FE0F} Conteúdo publicado</h3>
            <p>Organize disciplinas, módulos, aulas e exercícios de forma simples.</p>
        </article>
        <article class="feature-card">
            <h3>\u{1F6E1}\u{FE0F} Situação da plataforma</h3>
            <p>Acompanhe engajamento das disciplinas e uso geral do sistema.</p>
        </article>
    `;
    searchTitle.textContent = "Pergunte ao DuoPratic sobre o painel";
    searchDescription.textContent = "Consulte indicadores da plataforma e uso das disciplinas.";
    searchInput.placeholder = "Ex: Quantas disciplinas estão ativas e com engajamento?";
    searchExamples.innerHTML = [
        "Quais perfis mais crescem?",
        "Qual disciplina tem mais uso?",
        "Como está o catálogo hoje?"
    ].map((item) => `<span>${item}</span>`).join("");
    challengeTitle.textContent = "\u{1F4CC} Resumo do painel";
    challengeDescription.textContent = disciplineNames.length > 0
        ? `${disciplineNames.length} disciplinas ativas com acompanhamento no painel.`
        : "Assim que houver dados, o painel mostra um resumo geral aqui.";
    challengeLink.href = buildPagePath("administrador.html");
    challengeLink.textContent = "Abrir painel admin";
}

function setAssistantResponse(element, message, state = "success") {
    if (!element) {
        return;
    }

    element.textContent = message;
    element.classList.remove("is-hidden", "is-loading", "is-error", "is-success");

    if (state === "loading") {
        element.classList.add("is-loading");
        return;
    }

    if (state === "error") {
        element.classList.add("is-error");
        return;
    }

    element.classList.add("is-success");
}

async function requestAiAssistant(payload) {
    const token = getAuthToken();

    if (!token) {
        throw new Error("Entre na sua conta para usar o assistente com IA do DuoPratic.");
    }

    return fetchJson(`${API_BASE_URL}/ia/perguntar`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
    });
}

function collectHomeAiContext() {
    const user = getLoggedUser();
    const disciplineCards = [...document.querySelectorAll("#disciplinasGrid .disciplina-card h3")];
    const points = document.getElementById("homePoints")?.textContent?.trim() || "";
    const studyTime = document.getElementById("homeStudyTime")?.textContent?.trim() || "";
    const exercisesDone = document.getElementById("homeExercisesDone")?.textContent?.trim() || "";
    const challengeDescription = document.getElementById("homeChallengeDescription")?.textContent?.trim() || "";

    const summaryParts = [];
    if (points) {
        summaryParts.push(`Pontos: ${points}`);
    }
    if (studyTime) {
        summaryParts.push(`Tempo estudado: ${studyTime}`);
    }
    if (exercisesDone) {
        summaryParts.push(`Exercícios feitos: ${exercisesDone}`);
    }

    return {
        pagina: "home",
        perfil: user?.perfil || "visitante",
        disciplinasVisiveis: disciplineCards.map((item) => item.textContent.trim()).filter(Boolean),
        resumoTela: summaryParts.join(" | "),
        desafioAtual: challengeDescription
    };
}

async function submitJson(url, payload) {
    return fetchJson(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
    });
}

async function fetchJson(url, options = {}) {
    const response = await fetch(sanitizeBrokenSlug(url), options);
    const data = addBrokenKeyAliases(await response.json().catch(() => ({})));

    if (!response.ok) {
        throw new Error(data.message || "Não foi possível carregar os dados.");
    }

    return data;
}

async function uploadLessonVideoFile(file, token) {
    const uploadData = new FormData();
    uploadData.append("video", file);

    const response = await fetchJson(`${API_BASE_URL}/editor/upload-video`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${token}`
        },
        body: uploadData
    });

    return String(response.url || "").trim();
}

function setMessage(elementId, message, isError = false) {
    const element = document.getElementById(elementId);

    if (!element) {
        return;
    }

    element.textContent = message;
    element.style.color = isError ? "#b91c1c" : "#115e59";
}

function reportAuthStatus(message, isError = false) {
    const statusElement = document.getElementById("authApiStatus");
    if (!statusElement) {
        return;
    }
    setMessage("authApiStatus", message, isError);
}

async function renderAuthApiStatus() {
    if (!document.getElementById("authApiStatus")) {
        return;
    }

    reportAuthStatus("Verificando servidor local...");

    try {
        const data = await fetchJson(`${API_BASE_URL}/health`);
        reportAuthStatus(data.message || "Servidor local online.");
    } catch (_error) {
        reportAuthStatus("Servidor offline. Abra o backend com: node server.js", true);
    }
}

function buildModalFieldMarkup(field) {
    const value = field.value ?? "";
    const placeholder = field.placeholder ? ` placeholder="${field.placeholder}"` : "";
    const required = field.required ? " required" : "";

    if (field.type === "custom-select") {
        return `
            <label class="app-modal-field">
                <span>${field.label}</span>
                <select name="${field.name}"${required}>
                    ${field.optionsMarkup || ""}
                </select>
            </label>
        `;
    }

    if (field.type === "textarea") {
        return `
            <label class="app-modal-field">
                <span>${field.label}</span>
                <textarea name="${field.name}" rows="${field.rows || 4}"${placeholder}${required}>${value}</textarea>
            </label>
        `;
    }

    return `
        <label class="app-modal-field">
            <span>${field.label}</span>
            <input name="${field.name}" type="${field.type || "text"}" value="${value}"${placeholder}${required}>
        </label>
    `;
}

function getModalVisual(icon = "\u{2728}", tone = "default") {
    const tones = {
        default: { icon, badgeClass: "is-default" },
        edit: { icon: icon || "\u{270F}\u{FE0F}", badgeClass: "is-edit" },
        danger: { icon: icon || "\u{26A0}\u{FE0F}", badgeClass: "is-danger" },
        reward: { icon: icon || "\u{1F3C6}", badgeClass: "is-reward" }
    };

    return tones[tone] || tones.default;
}

function showFormModal({ title, description = "", fields = [], submitLabel = "Salvar", icon = "\u{2728}", tone = "edit" }) {
    return new Promise((resolve) => {
        const visual = getModalVisual(icon, tone);
        const overlay = document.createElement("div");
        overlay.className = "app-modal-overlay";
        overlay.innerHTML = `
            <div class="app-modal-card">
                <div class="app-modal-glow"></div>
                <div class="app-modal-header">
                    <div class="app-modal-heading">
                        <span class="app-modal-badge ${visual.badgeClass}">${visual.icon}</span>
                        <h3>${title}</h3>
                        ${description ? `<p>${description}</p>` : ""}
                    </div>
                    <button class="app-modal-close" type="button" aria-label="Fechar">x</button>
                </div>
                <form class="app-modal-form">
                    ${fields.map((field) => buildModalFieldMarkup(field)).join("")}
                    <div class="app-modal-actions">
                        <button class="comment-action-button is-secondary app-modal-cancel" type="button">Cancelar</button>
                        <button class="comment-action-button" type="submit">${submitLabel}</button>
                    </div>
                </form>
            </div>
        `;

        const cleanup = (result) => {
            overlay.remove();
            resolve(result);
        };

        overlay.querySelector(".app-modal-close")?.addEventListener("click", () => cleanup(null));
        overlay.querySelector(".app-modal-cancel")?.addEventListener("click", () => cleanup(null));
        overlay.addEventListener("click", (event) => {
            if (event.target === overlay) {
                cleanup(null);
            }
        });

        overlay.querySelector(".app-modal-form")?.addEventListener("submit", (event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);
            cleanup(Object.fromEntries(formData.entries()));
        });

        document.body.appendChild(overlay);
        overlay.querySelector("input, textarea")?.focus();
    });
}

function showConfirmModal({ title, message, confirmLabel = "Confirmar", icon = "\u{26A0}\u{FE0F}", tone = "danger" }) {
    return new Promise((resolve) => {
        const visual = getModalVisual(icon, tone);
        const overlay = document.createElement("div");
        overlay.className = "app-modal-overlay";
        overlay.innerHTML = `
            <div class="app-modal-card app-modal-confirm">
                <div class="app-modal-glow"></div>
                <div class="app-modal-header">
                    <div class="app-modal-heading">
                        <span class="app-modal-badge ${visual.badgeClass}">${visual.icon}</span>
                        <h3>${title}</h3>
                        <p>${message}</p>
                    </div>
                    <button class="app-modal-close" type="button" aria-label="Fechar">x</button>
                </div>
                <div class="app-modal-actions">
                    <button class="comment-action-button is-secondary app-modal-cancel" type="button">Cancelar</button>
                    <button class="comment-action-button is-danger app-modal-confirm-button" type="button">${confirmLabel}</button>
                </div>
            </div>
        `;

        const cleanup = (result) => {
            overlay.remove();
            resolve(result);
        };

        overlay.querySelector(".app-modal-close")?.addEventListener("click", () => cleanup(false));
        overlay.querySelector(".app-modal-cancel")?.addEventListener("click", () => cleanup(false));
        overlay.querySelector(".app-modal-confirm-button")?.addEventListener("click", () => cleanup(true));
        overlay.addEventListener("click", (event) => {
            if (event.target === overlay) {
                cleanup(false);
            }
        });

        document.body.appendChild(overlay);
        overlay.querySelector(".app-modal-confirm-button")?.focus();
    });
}

function showInfoModal({ title, message, icon = "\u{1F510}", tone = "edit" }) {
    return new Promise((resolve) => {
        const visual = getModalVisual(icon, tone);
        const overlay = document.createElement("div");
        overlay.className = "app-modal-overlay";
        overlay.innerHTML = `
            <div class="app-modal-card app-modal-confirm">
                <div class="app-modal-glow"></div>
                <div class="app-modal-header">
                    <div class="app-modal-heading">
                        <span class="app-modal-badge ${visual.badgeClass}">${visual.icon}</span>
                        <h3>${title}</h3>
                        <p>${message}</p>
                    </div>
                    <button class="app-modal-close" type="button" aria-label="Fechar">x</button>
                </div>
                <div class="app-modal-actions">
                    <button class="comment-action-button app-modal-confirm-button" type="button">Fechar</button>
                </div>
            </div>
        `;

        const cleanup = () => {
            overlay.remove();
            resolve();
        };

        overlay.querySelector(".app-modal-close")?.addEventListener("click", cleanup);
        overlay.querySelector(".app-modal-confirm-button")?.addEventListener("click", cleanup);
        overlay.addEventListener("click", (event) => {
            if (event.target === overlay) {
                cleanup();
            }
        });

        document.body.appendChild(overlay);
        overlay.querySelector(".app-modal-confirm-button")?.focus();
    });
}

function populateExerciseFilters(disciplineFilter, difficultyFilter, exercises, selectedDiscipline = "", selectedDifficulty = "") {
    if (disciplineFilter) {
        const disciplines = getUniqueValues(exercises, "disciplina");
        disciplineFilter.innerHTML = '<option value="">Todas as disciplinas</option>' +
            disciplines.map((item) => `<option value="${item}">${item}</option>`).join("");
        disciplineFilter.value = selectedDiscipline;
    }

    if (difficultyFilter) {
        const difficulties = getUniqueValues(exercises, "nivel_dificuldade");
        difficultyFilter.innerHTML = '<option value="">Todas as dificuldades</option>' +
            difficulties.map((item) => `<option value="${item}">${item.charAt(0).toUpperCase()}${item.slice(1)}</option>`).join("");
        difficultyFilter.value = selectedDifficulty;
    }
}

function filterExercises(exercises, selectedDiscipline = "", selectedDifficulty = "") {
    return exercises.filter((item) => {
        const disciplineMatches = !selectedDiscipline || item.disciplina === selectedDiscipline;
        const difficultyMatches = !selectedDifficulty || item.nivel_dificuldade === selectedDifficulty;
        return disciplineMatches && difficultyMatches;
    });
}

function formatExerciseDifficultyLabel(value = "") {
    const normalized = String(value || "").toLowerCase();
    const labels = {
        facil: "Facil",
        medio: "Medio",
        dificil: "Dificil"
    };

    if (!normalized) {
        return "Nivel";
    }

    return labels[normalized] || `${normalized.charAt(0).toUpperCase()}${normalized.slice(1)}`;
}

function truncateSummaryText(text = "", maxLength = 160) {
    const normalized = String(text || "").replace(/\s+/g, " ").trim();

    if (!normalized) {
        return "";
    }

    if (normalized.length <= maxLength) {
        return normalized;
    }

    return `${normalized.slice(0, Math.max(0, maxLength - 1)).trim()}...`;
}

function escapeHtml(value = "") {
    return String(value || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/\"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function formatLessonTextToHtml(rawText = "") {
    const blocks = String(rawText || "")
        .split(/\n{2,}/)
        .map((part) => part.trim())
        .filter(Boolean);

    if (blocks.length === 0) {
        return "";
    }

    return blocks.map((block) => {
        const lines = block.split(/\n+/).map((line) => line.trim()).filter(Boolean);
        const looksLikeList = lines.length > 1 && lines.every((line) => /^[-*]|\d+[.)]/.test(line));

        if (looksLikeList) {
            const items = lines.map((line) => {
                const cleanLine = line.replace(/^[-*]\s*/, "").replace(/^\d+[.)]\s*/, "");
                return `<li>${escapeHtml(cleanLine)}</li>`;
            }).join("");
            return `<ul>${items}</ul>`;
        }

        return `<p>${escapeHtml(block).replace(/\n/g, "<br>")}</p>`;
    }).join("");
}

function getEmbeddedVideoUrl(rawUrl = "") {
    const value = String(rawUrl || "").trim();
    if (!value) {
        return "";
    }

    try {
        const parsed = new URL(value, window.location.href);
        const hostname = parsed.hostname.replace(/^www\./i, "").toLowerCase();

        if (hostname === "youtube.com" || hostname === "m.youtube.com") {
            const videoId = parsed.searchParams.get("v");
            if (videoId) {
                return `https://www.youtube.com/embed/${videoId}`;
            }
        }

        if (hostname === "youtu.be") {
            const shortId = parsed.pathname.split("/").filter(Boolean)[0];
            if (shortId) {
                return `https://www.youtube.com/embed/${shortId}`;
            }
        }

        if (hostname === "vimeo.com") {
            const vimeoId = parsed.pathname.split("/").filter(Boolean)[0];
            if (vimeoId) {
                return `https://player.vimeo.com/video/${vimeoId}`;
            }
        }

        return parsed.toString();
    } catch (_error) {
        return value;
    }
}

function resolveLessonUrl(rawUrl = "") {
    const value = String(rawUrl || "").trim();

    if (!value) {
        return "";
    }

    if (/^(?:[a-z]+:|\/\/|#|\/)/i.test(value)) {
        return value;
    }

    if (value.startsWith("assets/") || value.startsWith("uploads/")) {
        return getCurrentPageName() === "index.html" ? value : `../${value}`;
    }

    return value;
}

function isDirectVideoFileUrl(rawUrl = "") {
    return /\.(mp4|webm|ogg|mov|m4v)(?:[?#].*)?$/i.test(String(rawUrl || "").trim());
}

function renderExerciseMedia(exercise = {}) {
    const mediaOpenLink = document.getElementById("exerciseMediaOpenLink");
    const mediaEmpty = document.getElementById("exerciseMediaEmpty");
    const mediaLabel = document.getElementById("exerciseMediaLabel");
    const mediaDescription = document.getElementById("exerciseMediaDescription");
    const mediaPlayer = document.getElementById("exerciseMediaPlayer");
    const lessonTextCard = document.getElementById("exerciseLessonText");

    if (!mediaEmpty || !mediaLabel || !mediaDescription || !mediaPlayer || !lessonTextCard) {
        return;
    }

    const lessonType = String(exercise.tipo_conteudo || "").toLowerCase();
    const lessonUrl = resolveLessonUrl(exercise.conteudo_url || "");
    const lessonText = String(exercise.conteudo_texto || "").trim();
    const hasExternalContent = lessonUrl.length > 0;
    const hasVideoLesson = lessonType === "video" && hasExternalContent;

    mediaLabel.textContent = exercise.aula
        ? `${exercise.aula} - ${hasVideoLesson ? "video" : "conteudo"}`
        : "Conteudo de apoio para esta atividade";

    mediaPlayer.classList.add("is-hidden");
    mediaPlayer.innerHTML = "";
    lessonTextCard.classList.add("is-hidden");
    lessonTextCard.innerHTML = "";
    mediaEmpty.classList.add("is-hidden");

    if (mediaOpenLink) {
        if (hasExternalContent) {
            mediaOpenLink.href = lessonUrl;
            mediaOpenLink.target = "_blank";
            mediaOpenLink.rel = "noopener noreferrer";
            mediaOpenLink.textContent = hasVideoLesson ? "Abrir video em nova guia" : "Abrir conteudo em nova guia";
            mediaOpenLink.classList.remove("is-hidden");
        } else {
            mediaOpenLink.href = "#";
            mediaOpenLink.classList.add("is-hidden");
        }
    }

    if (lessonText) {
        lessonTextCard.innerHTML = formatLessonTextToHtml(lessonText);
        lessonTextCard.classList.remove("is-hidden");
    }

    if (!hasExternalContent) {
        if (lessonText) {
            mediaDescription.textContent = "Resumo da aula disponivel para leitura logo abaixo.";
            return;
        }

        mediaEmpty.classList.remove("is-hidden");
        mediaDescription.textContent = "Esta atividade ainda nao possui aula vinculada. Professor ou admin pode adicionar video, texto ou link no painel de conteudo.";
        return;
    }

    if (lessonType === "video") {
        if (isDirectVideoFileUrl(lessonUrl)) {
            mediaPlayer.innerHTML = `<video controls preload="metadata" src="${escapeHtml(lessonUrl)}"></video>`;
            mediaPlayer.classList.remove("is-hidden");
            mediaDescription.textContent = "Video incorporado para assistir sem sair da pratica.";
            return;
        }

        const embedUrl = getEmbeddedVideoUrl(lessonUrl);
        mediaPlayer.innerHTML = `<iframe src="${escapeHtml(embedUrl)}" title="Video da aula" loading="lazy" allow=\"accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share\" allowfullscreen></iframe>`;
        mediaPlayer.classList.remove("is-hidden");
        mediaDescription.textContent = "Video incorporado para assistir sem sair da pratica.";
        return;
    }

    if (lessonText) {
        mediaDescription.textContent = "Aula em texto disponivel. Se quiser, voce tambem pode abrir o material original em nova guia.";
        return;
    }

    mediaEmpty.classList.remove("is-hidden");
    mediaDescription.textContent = "Esta atividade possui material externo. Abra em nova guia para consultar o conteudo.";
}

function getExerciseGuidanceContent(exercise, progress = {}) {
    const disciplineName = exercise.disciplina || "sua disciplina";
    const assistantContent = getAssistantContent(exercise);
    const total = Math.max(1, Number(progress.total) || 1);
    const current = Math.min(total, Math.max(1, Number(progress.current) || 1));
    const completed = Math.max(0, Number(progress.completed) || 0);
    const difficultyLabel = formatExerciseDifficultyLabel(exercise.nivel_dificuldade);
    const strategySteps = String(assistantContent.strategy || "")
        .split("\n")
        .map((step) => step.trim())
        .filter(Boolean);

    const hints = [
        assistantContent.hint,
        strategySteps.length > 0
            ? `Plano rapido: ${strategySteps.slice(0, 2).join(" ")}`
            : "Plano rapido: organize os dados principais e responda em etapas curtas.",
        `Checklist final: ${assistantContent.explain}`
    ];

    return {
        goalChip: `Questao ${current}/${total} - ${difficultyLabel}`,
        goalText: `Foque em ${disciplineName}, avance uma etapa por vez e valide a resposta antes de enviar.`,
        hints,
        initialHint: "Abra uma dica por vez para manter o desafio e fortalecer seu raciocinio.",
        initialNextStep: `Progresso da trilha: ${completed} de ${total} questoes concluidas.`,
        reviewGuide: assistantContent.explain
    };
}

function renderExerciseGuidance(exercise, progress = {}) {
    const hintStatus = document.getElementById("exerciseHintStatus");
    const hintText = document.getElementById("exerciseHintText");
    const goalChip = document.getElementById("exerciseGoalChip");
    const goalText = document.getElementById("exerciseGoalText");
    const hintButtons = [
        document.getElementById("exerciseHintStep1"),
        document.getElementById("exerciseHintStep2"),
        document.getElementById("exerciseHintStep3")
    ];

    if (!hintStatus || !hintText || !goalChip || !goalText || hintButtons.some((button) => !button)) {
        return;
    }

    const content = getExerciseGuidanceContent(exercise, progress);
    goalChip.textContent = content.goalChip;
    goalText.textContent = content.goalText;
    hintStatus.textContent = "Pronto para liberar dica 1";
    hintText.textContent = content.initialHint;

    const revealHint = (index) => {
        hintText.textContent = content.hints[index] || content.hints[0];
        hintStatus.textContent = `Dica ${index + 1} liberada`;

        hintButtons.forEach((button, buttonIndex) => {
            button.classList.toggle("is-active", buttonIndex === index);
            if (buttonIndex <= index + 1) {
                button.disabled = false;
            }
        });
    };

    hintButtons.forEach((button, index) => {
        button.disabled = index > 0;
        button.classList.remove("is-active");
        button.onclick = () => {
            revealHint(index);
        };
    });
}

function renderExerciseResolution(exercise, attemptResult = null, progress = {}) {
    const feedbackNextStep = document.getElementById("exerciseFeedbackNextStep");
    const resolutionCard = document.getElementById("exerciseResolution");
    const resolutionText = document.getElementById("exerciseResolutionText");

    if (!feedbackNextStep || !resolutionCard || !resolutionText) {
        return;
    }

    const content = getExerciseGuidanceContent(exercise, progress);

    if (!attemptResult) {
        feedbackNextStep.textContent = content.initialNextStep;
        resolutionCard.classList.add("is-hidden");
        return;
    }

    if (attemptResult.acertou) {
        feedbackNextStep.textContent = "Resposta correta. Excelente ritmo! Avance para o proximo exercicio.";
        resolutionCard.classList.add("is-hidden");
        return;
    }

    feedbackNextStep.textContent = "Resposta incorreta. Use as dicas progressivas e tente novamente antes de avancar.";
    resolutionText.textContent = content.reviewGuide;
    resolutionCard.classList.remove("is-hidden");
}

function getAssistantContent(exercise) {
    const discipline = (exercise.disciplina || "").toLowerCase();
    const statement = (exercise.enunciado || "").toLowerCase();
    const difficulty = exercise.nivel_dificuldade || "medio";

    let intro = "Vamos quebrar essa questão em partes menores para você ganhar clareza antes de responder.";
    let hint = "Comece destacando os dados do enunciado e anote o que exatamente a questão esta pedindo como resposta final.";
    let strategy = "1. Separe os dados principais.\n2. Identifique a operação ou conceito central.\n3. Resolva por etapas e revise o resultado.";
    let explain = "Leia o enunciado com calma, localize as informacoes importantes e compare o resultado encontrado com o que a questão pede.";
    let modelAnswer = "Uma boa resposta-modelo comeca organizando os dados do enunciado, mostra o raciocinio principal e fecha com uma conclusao objetiva.";
    let suggestions = ["Identificar dados", "Montar passo a passo", "Revisar resposta"];

    if (discipline.includes("mat")) {
        intro = "Essa questão de matemática fica mais simples quando você transforma o texto em uma conta ou expressao.";
        hint = statement.includes("equa")
            ? "Procure os coeficientes principais da equacao e organize a conta antes de substituir valores."
            : "Identifique quais numeros do enunciado se relacionam e qual operação une esses dados.";
        strategy = "1. Escreva os valores principais.\n2. Monte a expressao ou formula.\n3. Resolva com calma e confira se o resultado faz sentido.";
        explain = statement.includes("segundo grau")
            ? "Em equacoes do segundo grau, o foco e identificar a, b e c, calcular o discriminante e depois encontrar as raizes."
            : "Em matemática, vale muito transformar o enunciado em simbolos ou pequenas contas antes de tentar responder.";
        modelAnswer = statement.includes("segundo grau")
            ? "Resposta-modelo: identifique os coeficientes da equacao, calcule o delta, encontre as duas raizes e apresente o resultado final de forma objetiva."
            : "Resposta-modelo: escreva os dados do problema, monte a conta principal, resolva cada etapa e finalize com o valor pedido no enunciado.";
        suggestions = ["Separar coeficientes", "Montar a formula", "Conferir o resultado"];
    } else if (discipline.includes("port")) {
        intro = "Aqui o melhor caminho e voltar ao texto e procurar pistas que sustentem a resposta.";
        hint = "Busque palavras-chave e tente localizar no texto o trecho que justifica sua interpretacao.";
        strategy = "1. Leia a pergunta primeiro.\n2. Volte ao texto e marque trechos importantes.\n3. Responda usando a ideia central.";
        explain = "Em português, a melhor resposta normalmente nasce da interpretacao do contexto, do tema e das pistas do proprio texto.";
        modelAnswer = "Resposta-modelo: apresente a ideia central do texto, use um trecho como apoio e conclua com a interpretacao pedida pela pergunta.";
        suggestions = ["Buscar ideia central", "Marcar palavras-chave", "Justificar a resposta"];
    } else if (discipline.includes("hist")) {
        intro = "Nessa questão, pense em contexto historico: tempo, acontecimento, causa e consequencia.";
        hint = "Pergunte a si mesmo: isso aconteceu quando, por que aconteceu e o que mudou depois?";
        strategy = "1. Localize o periodo historico.\n2. Identifique o acontecimento principal.\n3. Relacione causa, contexto e impacto.";
        explain = "Questoes de história ficam mais claras quando você liga o fato ao periodo e entende o motivo e o efeito daquele evento.";
        modelAnswer = "Resposta-modelo: situe o periodo historico, cite o acontecimento principal e explique sua causa ou consequencia mais importante.";
        suggestions = ["Localizar periodo", "Pensar em causas", "Relacionar consequencias"];
    } else if (discipline.includes("ci")) {
        intro = "Em ciências, vale observar o fenomeno, o conceito e a relacao entre causa e efeito.";
        hint = "Tente identificar qual processo natural, biologico, fisico ou quimico a questão quer que você reconheca.";
        strategy = "1. Descubra o conceito central.\n2. Relacione o fenomeno com sua explicação.\n3. Compare com exemplos conhecidos.";
        explain = "Questoes de ciências costumam cobrar entendimento de processos, entao conectar conceito e exemplo ajuda bastante.";
        modelAnswer = "Resposta-modelo: nomeie o processo ou conceito, explique como ele acontece e relacione com o efeito observado na questão.";
        suggestions = ["Reconhecer o processo", "Ligar causa e efeito", "Pensar em exemplo real"];
    }

    if (difficulty === "dificil") {
        hint += " Como esta em nivel dificil, tente revisar cada etapa antes de concluir.";
    }

    return { intro, hint, strategy, explain, modelAnswer, suggestions };
}

async function handleExerciseAssistantAction(mode) {
    const responseElement = document.getElementById("assistantResponse");
    const exercise = assistantRuntimeState.currentExercise;

    if (!responseElement || !exercise) {
        return;
    }

    const fallbackContent = getAssistantContent(exercise);
    setAssistantResponse(responseElement, "O DuoPratic está pensando na melhor orientação para esta questão...", "loading");

    try {
        const data = await requestAiAssistant({
            mode,
            contexto: {
                pagina: "exercicio",
                disciplina: exercise.disciplina || "",
                aula: exercise.aula || "",
                dificuldade: exercise.nivel_dificuldade || "",
                enunciado: exercise.enunciado || "",
                feedbackTentativa: assistantRuntimeState.lastAttemptResult?.feedback || "",
                respostaAluno: assistantRuntimeState.lastAttemptResult?.resposta || ""
            }
        });

        setAssistantResponse(responseElement, data.resposta || "A IA não retornou uma orientação agora.");
    } catch (error) {
        const localSupport = fallbackContent[mode] || fallbackContent.hint;
        setAssistantResponse(
            responseElement,
            `${error.message}\n\nEnquanto isso, segue uma orientação local:\n${localSupport}`,
            "error"
        );
    }
}

function renderExerciseAssistant(exercise, attemptResult = null) {
    const introElement = document.getElementById("assistantIntro");
    const responseElement = document.getElementById("assistantResponse");
    const suggestionsElement = document.getElementById("assistantSuggestions");
    const actionButtons = document.querySelectorAll(".assistant-action");
    const modelAnswerButton = document.getElementById("assistantModelAnswerButton");

    if (!introElement || !responseElement || !suggestionsElement || actionButtons.length === 0) {
        return;
    }

    const content = getAssistantContent(exercise);
    assistantRuntimeState.currentExercise = exercise;
    assistantRuntimeState.lastAttemptResult = attemptResult;
    introElement.textContent = content.intro;
    setAssistantResponse(responseElement, "Selecione uma ajuda para receber orientações sobre a questão atual.");
    suggestionsElement.innerHTML = content.suggestions.map((item) => `<span>${item}</span>`).join("");

    if (modelAnswerButton) {
        if (attemptResult && attemptResult.acertou === false) {
            modelAnswerButton.classList.remove("is-hidden");
        } else {
            modelAnswerButton.classList.add("is-hidden");
        }
    }

    actionButtons.forEach((button) => {
        button.onclick = async () => {
            const mode = button.dataset.assistantMode || "hint";
            await handleExerciseAssistantAction(mode);
        };
    });

    if (attemptResult && attemptResult.acertou === false) {
        setAssistantResponse(
            responseElement,
            `${attemptResult.feedback} Se quiser, clique em "Resposta orientada" para ver uma explicação mais completa.`
        );
    }
}

function bindHomeAssistant() {
    const input = document.getElementById("homeSearchInput");
    const searchButton = document.getElementById("homeSearchButton");
    const voiceButton = document.getElementById("homeVoiceButton");
    const responseElement = document.getElementById("homeAiResponse");
    const exampleChips = document.querySelectorAll("#homeSearchExamples span");

    if (!input || !searchButton || !responseElement) {
        return;
    }

    const submitHomeQuestion = async () => {
        const question = input.value.trim();

        if (!question) {
            setAssistantResponse(responseElement, "Digite uma pergunta para conversar com a IA do DuoPratic.", "error");
            return;
        }

        if (!getAuthToken()) {
            setAssistantResponse(responseElement, "Entre na sua conta para usar o assistente com IA com seguranca.", "error");
            return;
        }

        setAssistantResponse(responseElement, "O DuoPratic esta montando uma resposta para a sua pergunta...", "loading");

        try {
            const data = await requestAiAssistant({
                mode: "chat",
                mensagem: question,
                contexto: collectHomeAiContext()
            });

            setAssistantResponse(responseElement, data.resposta || "A IA não retornou uma resposta agora.");
        } catch (error) {
            setAssistantResponse(responseElement, error.message, "error");
        }
    };

    searchButton.addEventListener("click", () => {
        void submitHomeQuestion();
    });

    input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            event.preventDefault();
            void submitHomeQuestion();
        }
    });

    exampleChips.forEach((chip) => {
        chip.addEventListener("click", () => {
            input.value = chip.textContent.trim();
            input.focus();
        });
    });

    if (voiceButton) {
        voiceButton.addEventListener("click", () => {
            const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

            if (!Recognition) {
                setAssistantResponse(responseElement, "Seu navegador não oferece suporte ao ditado por voz aqui. Use o campo de texto para perguntar.", "error");
                return;
            }

            const recognition = new Recognition();
            recognition.lang = "pt-BR";
            recognition.interimResults = false;
            recognition.maxAlternatives = 1;

            setAssistantResponse(responseElement, "Estou ouvindo sua pergunta...", "loading");

            recognition.onresult = (voiceEvent) => {
                const transcript = voiceEvent.results?.[0]?.[0]?.transcript || "";
                input.value = transcript;
                void submitHomeQuestion();
            };

            recognition.onerror = () => {
                setAssistantResponse(responseElement, "Não conseguimos capturar sua voz agora. Tente novamente ou escreva a pergunta.", "error");
            };

            recognition.start();
        });
    }
}

function bindExerciseAssistantToggle() {
    const toggle = document.getElementById("exerciseAssistantToggle");
    const card = document.getElementById("assistantCard");
    const details = card?.querySelector(".assistant-collapsible");
    const mobileQuery = window.matchMedia("(max-width: 960px)");

    if (!toggle || !card || !details) {
        return;
    }

    const syncAssistantStateWithViewport = () => {
        if (mobileQuery.matches) {
            card.classList.add("is-collapsed");
            details.removeAttribute("open");
            toggle.classList.remove("is-active");
            return;
        }

        card.classList.remove("is-collapsed");
        details.setAttribute("open", "open");
        toggle.classList.add("is-active");
    };

    syncAssistantStateWithViewport();
    if (mobileQuery.addEventListener) {
        mobileQuery.addEventListener("change", syncAssistantStateWithViewport);
    } else if (mobileQuery.addListener) {
        mobileQuery.addListener(syncAssistantStateWithViewport);
    }

    toggle.addEventListener("click", () => {
        const isCollapsed = card.classList.contains("is-collapsed");

        if (isCollapsed) {
            card.classList.remove("is-collapsed");
            details.setAttribute("open", "open");
            toggle.classList.add("is-active");
            card.scrollIntoView({ behavior: "smooth", block: "center" });
        } else {
            card.classList.add("is-collapsed");
            details.removeAttribute("open");
            toggle.classList.remove("is-active");
        }
    });
}

function bindExerciseFocusMode() {
    const focusToggleButton = document.getElementById("exerciseFocusToggle");
    const focusDock = document.getElementById("exerciseFocusDock");
    const focusOverlay = document.getElementById("exerciseFocusOverlay");
    const openSessionButton = document.getElementById("exerciseFocusSessionButton");
    const openAssistantButton = document.getElementById("exerciseFocusAssistantButton");
    const closeSessionButton = document.getElementById("exerciseSessionFocusClose");
    const closeAssistantButton = document.getElementById("exerciseAssistantFocusClose");
    const sessionCard = document.querySelector(".exercise-session-card");
    const assistantCard = document.getElementById("assistantCard");
    const assistantDetails = assistantCard?.querySelector(".assistant-collapsible");
    const exerciseForm = document.getElementById("exerciseForm");

    if (
        !exerciseForm ||
        !focusToggleButton ||
        !focusDock ||
        !focusOverlay ||
        !openSessionButton ||
        !openAssistantButton ||
        !sessionCard ||
        !assistantCard
    ) {
        return;
    }

    const closePanels = () => {
        sessionCard.classList.remove("is-focus-open");
        assistantCard.classList.remove("is-focus-open");
        focusOverlay.classList.add("is-hidden");
        focusOverlay.classList.remove("is-active");
    };

    const openPanel = (target) => {
        if (!document.body.classList.contains("exercise-focus-mode")) {
            return;
        }

        if (target === "session") {
            sessionCard.classList.add("is-focus-open");
            assistantCard.classList.remove("is-focus-open");
        } else {
            assistantCard.classList.add("is-focus-open");
            sessionCard.classList.remove("is-focus-open");
            if (assistantDetails) {
                assistantDetails.setAttribute("open", "open");
            }
        }

        focusOverlay.classList.remove("is-hidden");
        focusOverlay.classList.add("is-active");
    };

    const syncFocusButton = (enabled) => {
        focusToggleButton.textContent = enabled ? "Sair do foco" : "Modo foco";
        focusToggleButton.setAttribute("aria-pressed", enabled ? "true" : "false");
        focusDock.classList.toggle("is-hidden", !enabled);
    };

    const setFocusMode = (enabled, persist = true) => {
        document.body.classList.toggle("exercise-focus-mode", enabled);
        syncFocusButton(enabled);
        closePanels();

        if (enabled && assistantDetails) {
            assistantDetails.removeAttribute("open");
        }

        if (!persist) {
            return;
        }

        try {
            window.localStorage.setItem(EXERCISE_FOCUS_STORAGE_KEY, enabled ? "1" : "0");
        } catch (_error) {
            // ignore storage errors
        }
    };

    let shouldStartFocused = false;
    try {
        shouldStartFocused = window.localStorage.getItem(EXERCISE_FOCUS_STORAGE_KEY) === "1";
    } catch (_error) {
        shouldStartFocused = false;
    }

    setFocusMode(shouldStartFocused, false);

    focusToggleButton.addEventListener("click", () => {
        const enabled = document.body.classList.contains("exercise-focus-mode");
        setFocusMode(!enabled);
    });

    openSessionButton.addEventListener("click", () => {
        openPanel("session");
    });

    openAssistantButton.addEventListener("click", () => {
        openPanel("assistant");
    });

    if (closeSessionButton) {
        closeSessionButton.addEventListener("click", closePanels);
    }
    if (closeAssistantButton) {
        closeAssistantButton.addEventListener("click", closePanels);
    }
    focusOverlay.addEventListener("click", closePanels);

    window.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && document.body.classList.contains("exercise-focus-mode")) {
            closePanels();
        }
    });
}

function setProfileSettingsPanelOpen(isOpen) {
    const settingsPanel = document.getElementById("profileSettingsPanel");
    const settingsOverlay = document.getElementById("profileSettingsOverlay");

    if (!settingsPanel || !settingsOverlay) {
        return;
    }

    settingsPanel.classList.toggle("is-open", isOpen);
    settingsPanel.setAttribute("aria-hidden", isOpen ? "false" : "true");
    settingsOverlay.classList.toggle("is-hidden", !isOpen);
    document.body.classList.toggle("profile-settings-open", isOpen);
}

function bindProfileSettingsPanel() {
    const settingsToggle = document.getElementById("profileSettingsToggle");
    const settingsClose = document.getElementById("profileSettingsClose");
    const settingsPanel = document.getElementById("profileSettingsPanel");
    const settingsOverlay = document.getElementById("profileSettingsOverlay");

    if (!settingsToggle || !settingsClose || !settingsPanel || !settingsOverlay) {
        return;
    }

    setProfileSettingsPanelOpen(false);

    settingsToggle.addEventListener("click", () => {
        setProfileSettingsPanelOpen(true);
    });

    settingsClose.addEventListener("click", () => {
        setProfileSettingsPanelOpen(false);
    });

    settingsOverlay.addEventListener("click", () => {
        setProfileSettingsPanelOpen(false);
    });

    window.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && settingsPanel.classList.contains("is-open")) {
            setProfileSettingsPanelOpen(false);
        }
    });
}

async function fetchAuthenticatedUser() {
    const token = getAuthToken();

    if (!token) {
        return null;
    }

    try {
        const data = await fetchJson(`${API_BASE_URL}/auth/me`, {
            headers: { Authorization: `Bearer ${token}` }
        });

        if (data.usuario) {
            saveLoggedUser(data.usuario);
            return data.usuario;
        }

        return null;
    } catch (_error) {
        clearAuthData();
        return null;
    }
}



/* =========================
   BLOCO 2: Dashboard e conteúdo
   ========================= */
function redirectToUserDashboard(user) {
    window.location.href = requiresOnboarding(user)
        ? getOnboardingPath()
        : getDashboardPathByRole(user.perfil);
}

function updateHomeLinksForLoggedUser() {
    const user = getLoggedUser();
    const body = document.body;
    const welcomeSection = document.querySelector(".welcome-section");
    const homePanelLink = document.getElementById("homePanelLink");
    const homeNavStart = document.getElementById("homeNavStart");
    const homeNavDisciplines = document.getElementById("homeNavDisciplines");
    const homeNavChallenges = document.getElementById("homeNavChallenges");
    const homeAdminWorkspace = document.getElementById("homeAdminWorkspace");

    if (!user) {
        if (body) {
            body.classList.remove("home-authenticated", "home-student-authenticated", "home-admin-authenticated");
            body.classList.add("home-visitor");
        }

    if (homeNavStart) {
        homeNavStart.textContent = "Visão geral";
        homeNavStart.href = "#inicio";
    }

        if (homeNavDisciplines) {
            homeNavDisciplines.textContent = "Trilhas";
            homeNavDisciplines.href = "#disciplinas";
        }

    if (homeNavChallenges) {
        homeNavChallenges.textContent = "Comunidade";
        homeNavChallenges.href = "#desafio";
    }

        if (homePanelLink) {
            homePanelLink.classList.add("is-hidden");
        }

        if (homeAdminWorkspace) {
            homeAdminWorkspace.classList.add("is-hidden");
        }

        return;
    }

    if (body) {
        body.classList.remove("home-visitor");
        body.classList.add("home-authenticated");
        body.classList.toggle("home-student-authenticated", user.perfil === "aluno");
        body.classList.toggle("home-admin-authenticated", user.perfil === "administrador");
    }

    if (welcomeSection) {
        welcomeSection.classList.add("is-compact");
    }

    const dashboardPath = getDashboardPathByRole(user.perfil);
    const homeProfileNavLink = document.getElementById("homeProfileNavLink");
    const guestActions = document.getElementById("guestActions");
    const loggedUserShortcut = document.getElementById("loggedUserShortcut");
    const homeProfileAvatar = document.getElementById("homeProfileAvatar");
    const homeProfileName = document.getElementById("homeProfileName");
    const homeProfileRole = document.getElementById("homeProfileRole");
    const loggedHomeStats = document.getElementById("loggedHomeStats");
    const dashboardProfileLink = document.getElementById("dashboardProfileLink");
    const profilePanelLink = document.getElementById("profilePanelLink");
    const homeDisciplinesLink = document.getElementById("homeDisciplinesLink");
    const homeChallengeLink = document.getElementById("homeChallengeLink");
    const homeAssistantLink = document.getElementById("homeAssistantLink");
    const publicProfileClassesLink = document.getElementById("publicProfileClassesLink");
    const homeAdminPanelLink = document.getElementById("homeAdminPanelLink");
    const homeAdminStudentLink = document.getElementById("homeAdminStudentLink");
    const roleLabel = user.perfil.charAt(0).toUpperCase() + user.perfil.slice(1);
    const isAdmin = user.perfil === "administrador";

    if (homeNavStart) {
        homeNavStart.textContent = "Início";
        homeNavStart.href = "#inicio";
    }

    if (homeNavDisciplines) {
        homeNavDisciplines.textContent = isAdmin ? "Catálogo" : "Disciplinas";
        homeNavDisciplines.href = "#disciplinas";
    }

    if (homeNavChallenges) {
        homeNavChallenges.textContent = isAdmin ? "Painel" : "Desafios";
        homeNavChallenges.href = isAdmin ? "#homeAdminWorkspace" : "#desafio";
    }

    if (homePanelLink) {
        homePanelLink.classList.remove("is-hidden");
        homePanelLink.href = dashboardPath;
    }

    if (homeProfileNavLink) {
        homeProfileNavLink.classList.remove("is-hidden");
        homeProfileNavLink.textContent = isAdmin ? "Painel" : "Turmas";
        homeProfileNavLink.href = getClassesPathByRole(user.perfil);
    }

    if (guestActions) {
        guestActions.classList.add("is-hidden");
    }

    if (loggedUserShortcut) {
        loggedUserShortcut.classList.remove("is-hidden");
        loggedUserShortcut.href = buildPagePath("perfil.html");
    }

    if (homeProfileAvatar) {
        setAvatarElement(homeProfileAvatar, user);
    }

    if (homeProfileName) {
        homeProfileName.textContent = user.nome;
    }

    if (homeProfileRole) {
        homeProfileRole.textContent = `${roleLabel} - abrir perfil`;
    }

    if (loggedHomeStats) {
        loggedHomeStats.classList.toggle("is-hidden", user.perfil !== "aluno");
    }

    if (dashboardProfileLink) {
        dashboardProfileLink.href = buildPagePath("perfil.html");
    }

    if (profilePanelLink) {
        profilePanelLink.href = dashboardPath;
    }

    if (homeDisciplinesLink) {
        homeDisciplinesLink.href = user.perfil === "aluno" ? buildStudentExercisesPath() : dashboardPath;
    }

    if (homeChallengeLink) {
        homeChallengeLink.href = user.perfil === "aluno" ? buildStudentExercisesPath() : dashboardPath;
    }

    if (homeAssistantLink) {
        homeAssistantLink.href = user.perfil === "aluno" ? buildStudentExercisesPath() : dashboardPath;
        homeAssistantLink.classList.toggle("is-hidden", isAdmin);
    }

    if (publicProfileClassesLink) {
        publicProfileClassesLink.href = getClassesPathByRole(user.perfil);
    }

    if (homeAdminWorkspace) {
        homeAdminWorkspace.classList.toggle("is-hidden", !isAdmin);
    }

    if (homeAdminPanelLink) {
        homeAdminPanelLink.href = buildPagePath("administrador.html");
    }

    if (homeAdminStudentLink) {
        homeAdminStudentLink.href = buildPagePath("aluno.html");
    }
}

function updateDashboardUser() {
    const dashboardBody = document.querySelector(".dashboard-body");
    const user = getLoggedUser();
    const pageRole = dashboardBody?.dataset.pageRole;
    const isAdminViewingStudentPage = pageRole === "aluno" && user?.perfil === "administrador";

    if (!dashboardBody) {
        return;
    }

    if (!user) {
        window.location.href = buildPagePath("login.html");
        return;
    }

    if (pageRole && user.perfil !== pageRole && !isAdminViewingStudentPage) {
        redirectToUserDashboard(user);
        return;
    }

    const firstName = user.nome.split(" ")[0];
    const dashboardMode = isAdminViewingStudentPage ? "admin_student_view" : user.perfil;
    const config = {
        aluno: ["Olá, " + firstName, "Espaço do aluno", "Seu estudo de hoje está organizado e pronto para começar.", `Continue suas trilhas, acompanhe seu desempenho e use a IA para acelerar sua aprendizagem, ${user.nome}.`, "0%", "média de acertos"],
        professor: ["Olá, professor " + firstName, "Espaço do professor", "Sua turma está pronta para ser acompanhada com mais clareza.", `Analise desempenho, dificuldades e oportunidades de reforço para orientar melhor seus alunos, ${user.nome}.`, "0", "alunos ativos"],
        administrador: ["Olá, " + firstName, "Painel do administrador", "Edite o conteúdo da plataforma em um só lugar.", `Cadastre e organize disciplinas, módulos, aulas e exercícios do DuoPratic, ${user.nome}.`, "Painel", "edição ativa"],
        admin_student_view: ["Visão de aluno (admin)", "Acompanhamento do aluno", "Você está vendo a experiência do aluno como administrador.", "Use esta tela para conferir navegação e conteúdo publicado sem trocar de conta.", "Admin", "modo de revisão"]
    }[dashboardMode] || [];

    const ids = ["dashboardWelcome", "dashboardProfile", "dashboardHeroTitle", "dashboardHeroDescription", "dashboardHeroMetricValue", "dashboardHeroMetricLabel"];
    ids.forEach((id, index) => {
        const element = document.getElementById(id);
        if (element) {
            element.textContent = config[index];
        }
    });

    const userNameElement = document.getElementById("dashboardUserName");
    if (userNameElement) {
        userNameElement.textContent = user.nome;
    }
}

function updateProfilePage() {
    const user = getLoggedUser();
    const profileForm = document.getElementById("profileForm");

    if (!profileForm) {
        return;
    }

    if (!user) {
        window.location.href = buildPagePath("login.html");
        return;
    }

    const values = {
        profileName: user.nome || "",
        profileEmail: user.email || "",
        profileBio: user.bio || "",
        profileCardName: user.nome || "Sua conta",
        profileCardRole: user.perfil.charAt(0).toUpperCase() + user.perfil.slice(1),
        profileCardEmail: user.email || "",
        profileCreatedAt: formatDateLabel(user.dataCriacao),
        profileAccessLabel: `Painel de ${user.perfil}`
    };

    Object.entries(values).forEach(([id, value]) => {
        const element = document.getElementById(id);

        if (!element) {
            return;
        }

        if ("value" in element) {
            element.value = value;
        } else {
            element.textContent = value;
        }
    });

    setAvatarElement(document.getElementById("profileAvatarPreview"), user);
    setProfileSettingsPanelOpen(false);
}

async function loadPublicProfile() {
    const page = document.getElementById("publicProfilePage");

    if (!page) {
        return;
    }

    const user = getLoggedUser();

    if (!user) {
        window.location.href = buildPagePath("login.html");
        return;
    }

    const params = new URLSearchParams(window.location.search);
    const profileId = Number(params.get("id"));

    if (!profileId) {
        setMessage("publicProfileMessage", "Perfil invalido.", true);
        return;
    }

    try {
        const data = await fetchJson(`${API_BASE_URL}/auth/public/${profileId}`, {
            headers: { Authorization: `Bearer ${getAuthToken()}` }
        });
        const profile = data.perfil;
        const badges = getProfileBadges(profile);
          const turmaMedals = (profile.rankingTurmas || [])
              .filter((item) => Number(item.posicao) <= 3)
              .map((item) => ({
                  label: item.posicao === 1
                    ? `\u{1F947} Ouro em ${item.nomeTurma}`
                    : item.posicao === 2
                        ? `\u{1F948} Prata em ${item.nomeTurma}`
                        : `\u{1F949} Bronze em ${item.nomeTurma}`,
                className: item.posicao === 1 ? "is-gold" : item.posicao === 2 ? "is-silver" : "is-bronze"
            }));
        const bestCommunityRank = (profile.rankingTurmas || [])
            .slice()
            .sort((a, b) => Number(a.posicao) - Number(b.posicao))[0] || null;

        const valueMap = {
            publicProfileName: profile.nome,
            publicProfileRole: profile.perfil.charAt(0).toUpperCase() + profile.perfil.slice(1),
            publicProfileEmail: profile.email,
            publicProfileCreatedAt: formatDateLabel(profile.dataCriacao),
            publicProfileBio: profile.bio || "Este usuário ainda não cadastrou uma bio.",
            publicProfilePoints: profile.pontos,
            publicProfileLevel: `Nivel ${profile.nivel}`,
            publicProfileSequence: `${profile.sequência} dias`,
            publicProfileAccuracy: `${profile.mediaAcertos}%`,
            publicProfileAttempts: profile.totalTentativas,
            publicProfileHits: profile.totalAcertos,
            publicProfileClassesCount: profile.turmas.length
        };

        Object.entries(valueMap).forEach(([id, value]) => {
            const element = document.getElementById(id);
            if (element) {
                element.textContent = value;
            }
        });

        setAvatarElement(document.getElementById("publicProfileAvatar"), profile);

        const badgesContainer = document.getElementById("publicProfileBadges");
        if (badgesContainer) {
            const allBadges = [
                ...turmaMedals.map((item) => `<span class="badge-chip ${item.className}">${item.label}</span>`),
                ...badges.map((badge) => `<span class="badge-chip">${badge}</span>`)
            ];

            badgesContainer.innerHTML = allBadges.length > 0
                ? allBadges.join("")
                : '<span class="badge-chip">Em desenvolvimento</span>';
        }

        const highlightCard = document.getElementById("publicProfileCommunityHighlight");
        if (highlightCard) {
            if (bestCommunityRank && Number(bestCommunityRank.posicao) <= 3) {
                const medalLabel = Number(bestCommunityRank.posicao) === 1
                    ? "\u{1F947} Ouro"
                    : Number(bestCommunityRank.posicao) === 2
                        ? "\u{1F948} Prata"
                        : "\u{1F949} Bronze";
                const medalClass = Number(bestCommunityRank.posicao) === 1
                    ? "is-gold"
                    : Number(bestCommunityRank.posicao) === 2
                        ? "is-silver"
                        : "is-bronze";

                highlightCard.className = `public-highlight-card ${medalClass}`;
                highlightCard.innerHTML = `
                    <strong>${medalLabel} em ${bestCommunityRank.nomeTurma}</strong>
                    <p>Este perfil aparece no top 3 da comunidade dessa turma no momento.</p>
                `;
            } else {
                highlightCard.className = "public-highlight-card";
                highlightCard.innerHTML = `
                    <strong>Sem destaque por enquanto</strong>
                    <p>Quando este perfil entrar no top 3 de alguma turma, o destaque aparece aqui.</p>
                `;
            }
        }

        const disciplineList = document.getElementById("publicProfileDisciplineList");
        if (disciplineList) {
            disciplineList.innerHTML = profile.disciplinas.length > 0
                ? profile.disciplinas.map((item) => `
                    <div class="course-item">
                        <div>
                            <h3>${item.disciplina}</h3>
                            <p>${item.tentativas} tentativas registradas</p>
                        </div>
                        <span class="progress-pill">${item.mediaAcertos}%</span>
                    </div>
                `).join("")
                : '<p class="empty-state">Ainda não há atividade suficiente por disciplina.</p>';
        }

        const classesList = document.getElementById("publicProfileClassesList");
        if (classesList) {
            classesList.innerHTML = profile.turmas.length > 0
                ? profile.turmas.map((turma) => `
                    <div class="attempt-item">
                        <div class="attempt-topline">
                            <strong>${turma.nome_turma}</strong>
                            <span>${turma.ano_letivo}</span>
                        </div>
                        <p>${turma.professor_nome ? `Professor: ${turma.professor_nome}` : "Turma criada por este professor."}</p>
                    </div>
                `).join("")
                : '<p class="empty-state">Nenhuma turma vinculada no momento.</p>';
        }

        const activityList = document.getElementById("publicProfileActivityList");
        if (activityList) {
            activityList.innerHTML = profile.atividadesRecentes.length > 0
                ? profile.atividadesRecentes.map((item) => `
                    <div class="attempt-item">
                        <div class="attempt-topline">
                            <strong>${item.disciplina}</strong>
                            <span>${item.acertou ? "Acertou" : "Revisar"}</span>
                        </div>
                        <p>Nota ${item.nota} em ${formatDateLabel(item.data_tentativa)}</p>
                    </div>
                `).join("")
                : '<p class="empty-state">Sem atividades recentes registradas.</p>';
        }
    } catch (error) {
        setMessage("publicProfileMessage", error.message, true);
    }
}

function previewProfilePhoto(dataUrl) {
    setAvatarElement(document.getElementById("profileAvatarPreview"), {
        nome: document.getElementById("profileName")?.value || getLoggedUser()?.nome || "D",
        fotoPerfil: dataUrl
    });
}

async function loadDisciplines() {
    const token = getAuthToken();
    const disciplinesGrid = document.getElementById("disciplinasGrid");
    const studentCourseList = document.getElementById("studentCourseList");
    const homeDisciplinesTitle = document.getElementById("homeDisciplinesTitle");
    const homeDisciplinesLink = document.getElementById("homeDisciplinesLink");
    const user = getLoggedUser();
    const isAluno = user?.perfil === "aluno";
    const isProfessor = user?.perfil === "professor";
    const isAdmin = user?.perfil === "administrador";

    if (!token || (!disciplinesGrid && !studentCourseList)) {
        return;
    }

    try {
        const data = await fetchJson(`${API_BASE_URL}/disciplinas`, {
            headers: { Authorization: `Bearer ${token}` }
        });

        const disciplinas = data.disciplinas || [];

        let exerciciosParaHome = cachedExercises;
        if (cachedExercises.length === 0 && isAluno) {
            try {
                const exerciseData = await fetchJson(`${API_BASE_URL}/exercicios`, {
                    headers: { Authorization: `Bearer ${token}` }
                });
                cachedExercises = exerciseData.exercicios || [];
                exerciciosParaHome = cachedExercises;
            } catch (_error) {
                exerciciosParaHome = [];
            }
        }

        updateHomeDynamicContent(user, exerciciosParaHome, disciplinas);

        if (homeDisciplinesTitle) {
            homeDisciplinesTitle.textContent = isProfessor
                ? "Progresso das disciplinas"
                : isAdmin
                    ? "Panorama das disciplinas"
                    : "Minhas Disciplinas";
        }
        if (homeDisciplinesLink) {
            homeDisciplinesLink.classList.toggle("is-hidden", isAdmin);
            homeDisciplinesLink.textContent = isProfessor
                ? "Abrir painel docente \u2192"
                : "Explorar trilhas \u2192";
        }

        if (disciplinesGrid && disciplinas.length > 0) {
            disciplinesGrid.innerHTML = disciplinas.map((disciplina) => `
                <a class="disciplina-link" href="${isAluno ? buildDisciplinePath(disciplina.id_disciplina, disciplina.nome) : getDashboardPathByRole(user?.perfil)}">
                <div class="disciplina-card">
                    <div class="disciplina-icon">${getDisciplineVisual(disciplina.nome)}</div>
                    <h3>${disciplina.nome}</h3>
                    <div class="progress-bar"><div class="progress-fill" style="width: ${disciplina.progresso_percentual || 0}%"></div></div>
                    <div class="progress-text">${
                        isProfessor
                            ? `${disciplina.alunos_concluiram || 0}/${disciplina.total_alunos || 0} alunos concluiram`
                            : isAdmin
                                ? `${disciplina.total_exercicios || 0} exercicios publicados`
                                : `${disciplina.exercicios_concluidos}/${disciplina.total_exercicios} exercicios concluidos`
                    }</div>
                    ${isProfessor ? `<div class="progress-text">${disciplina.alunos_ativos || 0} alunos com atividade</div>` : ""}
                    ${isAdmin ? `<div class="progress-text">${disciplina.usuarios_engajados || 0} usuarios engajados</div>` : ""}
                </div>
                </a>
            `).join("");
        }

        if (isAluno) {
            const resumeStatus = document.getElementById("studentResumeStatus");
            const resumeText = document.getElementById("studentResumeText");
            const resumeProgress = document.getElementById("studentResumeProgress");
            const resumeNext = document.getElementById("studentResumeNext");
            const resumeAction = document.getElementById("studentResumeAction");
            const resumeDisciplineAction = document.getElementById("studentResumeDisciplineAction");
            const focusDisciplineName = user?.onboarding?.disciplinaFoco || "";
            const highlightedDiscipline = disciplinas.find((item) => item.nome === focusDisciplineName)
                || [...disciplinas].sort((a, b) => Number(b.progresso_percentual || 0) - Number(a.progresso_percentual || 0))[0];

            if (highlightedDiscipline) {
                const highlightedProgress = Number(highlightedDiscipline.progresso_percentual || 0);
                const highlightedDone = Number(highlightedDiscipline.exercicios_concluidos || 0);
                const highlightedTotal = Number(highlightedDiscipline.total_exercicios || 0);
                const highlightedExercises = cachedExercises.filter((item) => item.disciplina === highlightedDiscipline.nome);
                const highlightedNextExercise = highlightedExercises[0] || null;
                const highlightedExerciseHref = highlightedNextExercise
                    ? buildExercisePath(highlightedDiscipline.nome, "", highlightedNextExercise.id_exercicio)
                    : buildStudentExercisesPath(highlightedDiscipline.nome);

                if (resumeStatus) {
                    resumeStatus.textContent = highlightedProgress >= 100
                        ? "Trilha concluida"
                        : highlightedProgress > 0
                            ? "Em andamento"
                            : "Primeiro passo";
                }
                if (resumeText) {
                    resumeText.textContent = `${highlightedDiscipline.nome}: ${highlightedDiscipline.descricao || "conteudos organizados para voce avancar com clareza."}`;
                }
                if (resumeProgress) {
                    resumeProgress.textContent = highlightedTotal > 0
                        ? `${highlightedDone} de ${highlightedTotal} exercicios concluidos`
                        : `${highlightedProgress}% da trilha concluida`;
                }
                if (resumeNext) {
                    resumeNext.textContent = highlightedNextExercise
                        ? `Proxima parada: ${highlightedNextExercise.aula || "pratica guiada"}`
                        : "Proxima parada: abrir pratica guiada";
                }
                if (resumeAction) {
                    resumeAction.href = highlightedExerciseHref;
                    resumeAction.textContent = highlightedProgress >= 100
                        ? "Reforcar com novos exercicios"
                        : "Continuar trilha";
                }
                if (resumeDisciplineAction) {
                    resumeDisciplineAction.href = buildDisciplinePath(highlightedDiscipline.id_disciplina, highlightedDiscipline.nome);
                    resumeDisciplineAction.textContent = `Ver trilha de ${highlightedDiscipline.nome}`;
                }
            }
        }

        if (studentCourseList) {
            if (disciplinas.length === 0) {
                studentCourseList.innerHTML = '<p class="empty-state">Nenhuma trilha cadastrada no momento.</p>';
            } else {
                studentCourseList.innerHTML = disciplinas.map((disciplina) => {
                    const progressPercent = Number(disciplina.progresso_percentual || 0);
                    const completedExercises = Number(disciplina.exercicios_concluidos || 0);
                    const totalExercises = Number(disciplina.total_exercicios || 0);
                    const disciplineExercises = cachedExercises.filter((item) => item.disciplina === disciplina.nome);
                    const nextExercise = disciplineExercises[0] || null;
                    const continueHref = nextExercise
                        ? buildExercisePath(disciplina.nome, "", nextExercise.id_exercicio)
                        : buildStudentExercisesPath(disciplina.nome);
                    const progressMeta = totalExercises > 0
                        ? `${completedExercises} de ${totalExercises} exercicios concluidos`
                        : "Trilha em preparacao";

                    return `
                        <article class="student-track-item course-item">
                            <div class="student-track-copy">
                                <div class="student-track-topline">
                                    <h3>${disciplina.nome}</h3>
                                    <span class="student-track-percent">${progressPercent}%</span>
                                </div>
                                <p>${disciplina.descricao || "Conteudo disponivel na plataforma"}</p>
                                <div class="progress-bar student-track-progress">
                                    <div class="progress-fill" style="width: ${progressPercent}%"></div>
                                </div>
                                <p class="student-track-meta">${progressMeta}</p>
                            </div>
                            <div class="student-track-actions">
                                <a class="progress-pill" href="${continueHref}">Continuar</a>
                                <a class="secondary-inline-action" href="${buildDisciplinePath(disciplina.id_disciplina, disciplina.nome)}">Ver trilha</a>
                            </div>
                        </article>
                    `;
                }).join("");
            }
        }
    } catch (error) {
        console.error("Erro ao carregar disciplinas:", error.message);
    }
}

function getLessonTypeLabel(type = "") {
    const labels = {
        video: "Video",
        texto: "Texto",
        quiz: "Quiz",
        pdf: "PDF"
    };

    return labels[type] || "Conteúdo";
}

async function loadOnboardingPage() {
    const form = document.getElementById("onboardingForm");
    const subtitle = document.getElementById("onboardingSubtitle");
    const user = getLoggedUser();

    if (!form || !user) {
        return;
    }

    if (user.perfil !== "aluno") {
        window.location.href = getDashboardPathByRole(user.perfil);
        return;
    }

    if (user.onboardingConcluido) {
        window.location.href = getDashboardPathByRole(user.perfil);
        return;
    }

    if (subtitle) {
        const firstName = (user.nome || "estudante").split(" ")[0];
        subtitle.textContent = `${firstName}, responda rapidinho como você quer estudar e já entramos na sua melhor trilha.`;
    }

    try {
        const data = await fetchJson(`${API_BASE_URL}/auth/onboarding`, {
            headers: { Authorization: `Bearer ${getAuthToken()}` }
        });
        const onboarding = data.onboarding || {};

        const fieldMap = {
            onboardingGoal: onboarding.objetivoEstudo || "",
            onboardingDiscipline: onboarding.disciplinaFoco || "",
            onboardingRhythm: onboarding.ritmoEstudo || "",
            onboardingClassCode: onboarding.codigoTurma || ""
        };

        Object.entries(fieldMap).forEach(([id, value]) => {
            const element = document.getElementById(id);
            if (element) {
                element.value = value;
            }
        });
    } catch (error) {
        setMessage("onboardingMessage", error.message, true);
    }
}

function enforceOnboardingFlow() {
    const user = getLoggedUser();
    const currentPage = getCurrentPageName();
    const ignoredPages = new Set(["login.html", "cadastro.html", "recuperar-senha.html", "redefinir-senha.html"]);

    if (!user || user.perfil !== "aluno") {
        return false;
    }

    if (requiresOnboarding(user) && currentPage !== "onboarding.html" && !ignoredPages.has(currentPage)) {
        window.location.href = getOnboardingPath();
        return true;
    }

    return false;
}

async function loadDisciplinePage() {
    const token = getAuthToken();
    const disciplineName = document.getElementById("disciplinePageName");
    const stepsContainer = document.getElementById("disciplinePageSteps");

    if (!token || !disciplineName || !stepsContainer) {
        return;
    }

    try {
        const params = new URLSearchParams(window.location.search);
        const disciplineId = Number(params.get("id"));

        if (!disciplineId) {
            setMessage("disciplinePageMessage", "Escolha uma disciplina para ver a trilha completa.", true);
            stepsContainer.innerHTML = '<p class="empty-state">Escolha uma disciplina no painel para abrir os passos da trilha.</p>';
            return;
        }

        const data = await fetchJson(`${API_BASE_URL}/disciplinas/${disciplineId}`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        const disciplina = data.disciplina;
        const modulos = disciplina.modulos || [];
        const allLessons = modulos.flatMap((modulo) => modulo.aulas || []);
        const completedLessons = allLessons.filter((aula) => aula.concluida).length;
        const nextLesson = modulos
            .flatMap((modulo) => modulo.aulas || [])
            .find((aula) => aula.total_exercicios > 0 && !aula.concluida)
            || modulos.flatMap((modulo) => modulo.aulas || []).find((aula) => aula.total_exercicios > 0)
            || null;

        const valueMap = {
            disciplinePageIcon: getDisciplineVisual(disciplina.nome),
            disciplinePageName: disciplina.nome,
            disciplinePageDescription: disciplina.descricao || "Conteudo organizado por modulos, aulas e pratica.",
            disciplinePageProgress: `${disciplina.progresso_percentual || 0}%`,
            disciplinePageCompletedCount: `${disciplina.exercicios_concluidos || 0}/${disciplina.total_exercicios || 0}`,
            disciplinePageLessonsCompleted: String(completedLessons)
        };

        Object.entries(valueMap).forEach(([id, value]) => {
            const element = document.getElementById(id);
            if (element) {
                element.textContent = value;
            }
        });

        const progressFill = document.getElementById("disciplinePageProgressFill");
        if (progressFill) {
            progressFill.style.width = `${disciplina.progresso_percentual || 0}%`;
        }

        const ctaLink = document.getElementById("disciplinePagePrimaryAction");
        if (ctaLink) {
            if (nextLesson?.primeiro_exercicio) {
                ctaLink.href = buildExercisePath(disciplina.nome, "", nextLesson.primeiro_exercicio);
                ctaLink.textContent = `Continuar em ${nextLesson.titulo}`;
            } else {
                ctaLink.href = buildExercisePath(disciplina.nome);
                ctaLink.textContent = "Abrir pratica da disciplina";
            }
        }

        stepsContainer.innerHTML = modulos.length > 0
            ? modulos.map((modulo, moduloIndex) => {
                const moduleProgress = Number(modulo.progresso_percentual || 0);
                const moduleStatusClass = moduleProgress >= 100
                    ? "is-complete"
                    : moduleProgress > 0
                        ? "is-active"
                        : "is-pending";
                const lessons = modulo.aulas || [];

                return `
                    <article class="discipline-step ${moduleStatusClass}">
                        <div class="discipline-step-number">${moduloIndex + 1}</div>
                        <div class="discipline-step-content">
                            <div class="discipline-step-head">
                                <div>
                                    <p class="discipline-step-eyebrow">Passo ${moduloIndex + 1}</p>
                                    <h3>${escapeHtml(modulo.titulo || `Modulo ${moduloIndex + 1}`)}</h3>
                                </div>
                                <div class="discipline-step-progress">
                                    <strong>${moduleProgress}%</strong>
                                    <span>${Number(modulo.exercicios_concluidos || 0)}/${Number(modulo.total_exercicios || 0)} exercicios</span>
                                </div>
                            </div>
                            <p class="discipline-step-description">${escapeHtml(modulo.descricao || "Siga as aulas em sequencia para evoluir na disciplina.")}</p>
                            <div class="progress-bar is-discipline-detail">
                                <div class="progress-fill" style="width: ${moduleProgress}%"></div>
                            </div>
                            <div class="discipline-step-course-list">
                                ${lessons.length > 0
                                    ? lessons.map((aula, lessonIndex) => {
                                        const lessonStatus = aula.concluida
                                            ? "Concluida"
                                            : aula.status_aula === "em_andamento"
                                                ? "Em andamento"
                                                : "A iniciar";
                                        const lessonStatusClass = aula.concluida
                                            ? "is-complete"
                                            : aula.status_aula === "em_andamento"
                                                ? "is-active"
                                                : "is-pending";
                                        const lessonMeta = Number(aula.total_exercicios || 0) > 0
                                            ? `${Number(aula.exercicios_concluidos || 0)}/${Number(aula.total_exercicios || 0)} exercicios`
                                            : getLessonTypeLabel(aula.tipo_conteudo);
                                        const lessonHref = aula.primeiro_exercicio
                                            ? buildExercisePath(disciplina.nome, "", aula.primeiro_exercicio)
                                            : buildExercisePath(disciplina.nome);

                                        return `
                                            <a class="discipline-step-course ${lessonStatusClass}" href="${lessonHref}">
                                                <span class="discipline-step-course-order">${String(lessonIndex + 1).padStart(2, "0")}</span>
                                                <div class="discipline-step-course-copy">
                                                    <strong>${escapeHtml(aula.titulo || `Aula ${lessonIndex + 1}`)}</strong>
                                                    <span>${escapeHtml(lessonMeta)}</span>
                                                </div>
                                                <span class="discipline-step-course-status">${lessonStatus}</span>
                                            </a>
                                        `;
                                    }).join("")
                                    : '<p class="empty-state">Este modulo ainda nao possui aulas cadastradas.</p>'}
                            </div>
                        </div>
                    </article>
                `;
            }).join("")
            : '<p class="empty-state">Nenhum modulo cadastrado para esta disciplina ainda.</p>';

        setMessage(
            "disciplinePageMessage",
            nextLesson
                ? `Proximo passo: ${nextLesson.titulo}. Clique em "Continuar trilha" para abrir a pratica.`
                : "Nenhuma atividade com exercicio foi encontrada nesta disciplina."
        );
    } catch (error) {
        setMessage("disciplinePageMessage", error.message, true);
        stepsContainer.innerHTML = `<p class="empty-state">${escapeHtml(error.message)}</p>`;
    }
}

function getTeacherStudentStatusMeta(status = "") {
    const map = {
        destaque: {
            label: "Em destaque",
            className: "is-highlight",
            description: "Ritmo forte e boa consistencia"
        },
        reforco: {
            label: "Pede reforco",
            className: "is-support",
            description: "Vale revisar base e pontos de erro"
        },
        parado: {
            label: "Parado",
            className: "is-paused",
            description: "Sem atividade recente na plataforma"
        },
        sem_atividade: {
            label: "Sem atividade",
            className: "is-paused",
            description: "Ainda não iniciou a trilha"
        },
        em_ritmo: {
            label: "Em ritmo",
            className: "is-steady",
            description: "Avanco continuo nas atividades"
        }
    };

    return map[status] || map.em_ritmo;
}

function renderTeacherStudentItem(student) {
    const statusMeta = getTeacherStudentStatusMeta(student.status);
    const avatarStyle = student.fotoPerfil ? `style="background-image:url('${student.fotoPerfil}');"` : "";
    const avatarClass = student.fotoPerfil ? "member-avatar has-photo compact" : "member-avatar compact";
    const avatarLabel = student.fotoPerfil ? "" : getUserInitial(student.nome);
    const activityLabel = student.ultimaAtividade
        ? `Ultima atividade em ${formatDateLabel(student.ultimaAtividade)}`
        : "Sem atividade registrada ainda";

      return `
          <article class="teacher-student-item">
              <div class="teacher-student-topline">
                  <div class="teacher-student-identity">
                      <div class="${avatarClass}" ${avatarStyle}>${avatarLabel}</div>
                      <div>
                          <strong>${student.nome}</strong>
                          <p>${activityLabel}</p>
                      </div>
                  </div>
                  <span class="teacher-student-status ${statusMeta.className}">${statusMeta.label}</span>
              </div>
              <div class="teacher-student-metrics">
                  <span>${student.progressoPercentual}% da trilha</span>
                  <span>${student.mediaAcertos}% acertos</span>
                  <span>${student.totalTentativas} tentativas</span>
                  <span>${student.tempoEstudado}</span>
              </div>
              <p class="teacher-student-note">${statusMeta.description}</p>
              <div class="teacher-student-actions">
                  <a class="secondary-inline-action" href="${buildPagePath("perfil-p?blico.html")}?id=${student.id}">Abrir perfil</a>
                  <a class="inline-action" href="${buildPagePath("turmas-professor.html")}">Ver turmas</a>
              </div>
          </article>
      `;
}

function renderTeacherRadarPanel() {
    const teacherStudentRadar = document.getElementById("teacherStudentRadar");

    if (!teacherStudentRadar || !teacherSummaryCache) {
        return;
    }

    const searchTerm = (document.getElementById("teacherRadarSearch")?.value || "").trim().toLowerCase();
    const statusFilter = document.getElementById("teacherRadarStatusFilter")?.value || "";
    const students = (teacherSummaryCache.alunosResumo || []).filter((student) => {
        const matchesSearch = !searchTerm || student.nome.toLowerCase().includes(searchTerm);
        const matchesStatus = !statusFilter || student.status === statusFilter;
        return matchesSearch && matchesStatus;
    });

    teacherStudentRadar.innerHTML = students.length > 0
        ? students.map((student) => renderTeacherStudentItem(student)).join("")
        : '<p class="empty-state">Nenhum aluno encontrado com esse filtro. Tente outro nome ou status.</p>';
}

function bindTeacherRadarFilters() {
    const search = document.getElementById("teacherRadarSearch");
    const status = document.getElementById("teacherRadarStatusFilter");

    [search, status].forEach((element) => {
        if (!element || element.dataset.bound === "true") {
            return;
        }

        element.dataset.bound = "true";
        element.addEventListener("input", renderTeacherRadarPanel);
        element.addEventListener("change", renderTeacherRadarPanel);
    });
}

function applyAdminCatalogSearch() {
    const searchTerm = (document.getElementById("adminCatalogSearch")?.value || "").trim().toLowerCase();
    const lists = [
        document.getElementById("adminDisciplineList"),
        document.getElementById("adminModuleList"),
        document.getElementById("adminLessonList"),
        document.getElementById("adminExerciseList")
    ].filter(Boolean);

    lists.forEach((list) => {
        const items = list.querySelectorAll(".attempt-item");
        let visibleCount = 0;

        items.forEach((item) => {
            const text = item.textContent.toLowerCase();
            const isVisible = !searchTerm || text.includes(searchTerm);
            item.hidden = !isVisible;
            if (isVisible) {
                visibleCount += 1;
            }
        });

        let emptyState = list.querySelector(".inline-empty-state");

        if (!emptyState) {
            emptyState = document.createElement("p");
            emptyState.className = "empty-state inline-empty-state";
            list.appendChild(emptyState);
        }

        emptyState.textContent = "Nenhum item do catálogo corresponde a essa busca.";
        emptyState.hidden = !(searchTerm && items.length > 0 && visibleCount === 0);
    });
}

function applyAdminUserFilters() {
    const searchTerm = (document.getElementById("adminUserSearch")?.value || "").trim().toLowerCase();
    const role = document.getElementById("adminUserRoleFilter")?.value || "";
    const usersList = document.getElementById("adminUsersList");

    if (!usersList) {
        return;
    }

    usersList.querySelectorAll(".admin-user-item").forEach((item) => {
        const text = item.textContent.toLowerCase();
        const itemRole = item.dataset.userRole || "";
        const matchesSearch = !searchTerm || text.includes(searchTerm);
        const matchesRole = !role || itemRole === role;
        item.hidden = !(matchesSearch && matchesRole);
    });

    const visibleUsers = Array.from(usersList.querySelectorAll(".admin-user-item")).filter((item) => !item.hidden);
    let emptyState = usersList.querySelector(".inline-empty-state");

    if (!emptyState) {
        emptyState = document.createElement("p");
        emptyState.className = "empty-state inline-empty-state";
        usersList.appendChild(emptyState);
    }

    emptyState.textContent = "Nenhum usuario encontrado com esse filtro.";
    emptyState.hidden = !((searchTerm || role) && visibleUsers.length === 0 && usersList.querySelectorAll(".admin-user-item").length > 0);
}

function bindAdminSearchControls() {
    const catalogSearch = document.getElementById("adminCatalogSearch");
    const userSearch = document.getElementById("adminUserSearch");
    const userRole = document.getElementById("adminUserRoleFilter");

    if (catalogSearch && catalogSearch.dataset.bound !== "true") {
        catalogSearch.dataset.bound = "true";
        catalogSearch.addEventListener("input", applyAdminCatalogSearch);
    }

    [userSearch, userRole].forEach((element) => {
        if (!element || element.dataset.bound === "true") {
            return;
        }

        element.dataset.bound = "true";
        element.addEventListener("input", applyAdminUserFilters);
        element.addEventListener("change", applyAdminUserFilters);
    });
}

async function loadStudentSummary() {
    const token = getAuthToken();
    const user = getLoggedUser();

    if (!token || !user) {
        return;
    }

    try {
        const data = await fetchJson(`${API_BASE_URL}/dashboard/resumo`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        const resumo = data.resumo;
        const firstName = (user.nome || "estudante").split(" ")[0];
        let map = {};

        if (user.perfil === "aluno") {
            studyTrackerState.liveSeconds = Number(resumo.segundosEstudados || 0);
            const sequenceLabel = `\u{1F525} ${resumo.sequência} dias seguidos`;
            const levelLabel = `\u{2B50} Nivel ${Math.max(1, Math.ceil(resumo.pontos / 300))}`;
            const onboarding = user.onboarding || {};
            const resumeStatus = document.getElementById("studentResumeStatus");
            const resumeText = document.getElementById("studentResumeText");
            const resumeProgress = document.getElementById("studentResumeProgress");
            const resumeNext = document.getElementById("studentResumeNext");
            const practiceSummary = document.getElementById("studentPracticeSummary");
            map = {
                homePoints: resumo.pontos.toLocaleString("pt-BR"),
                homeStudyTime: formatStudyTime(studyTrackerState.liveSeconds),
                homeExercisesDone: resumo.exerciciosFeitos,
                homeSequence: sequenceLabel,
                homeLevel: levelLabel,
                homeWelcomeTitle: `Olá, ${firstName}!`,
                homeWelcomeDescription: resumo.exerciciosFeitos > 0
                    ? `Você já concluiu ${resumo.exerciciosFeitos} exercicios e está com ${resumo.mediaAcertos}% de acertos.`
                    : "Pronto para aprender algo novo hoje com o apoio da inteligência artificial?",
                studentStudyTime: formatStudyTime(studyTrackerState.liveSeconds),
                studentExercisesDone: resumo.exerciciosFeitos,
                studentQuestionsCount: resumo.duvidasRespondidas
            };

            if (resumeStatus) {
                resumeStatus.textContent = resumo.exerciciosFeitos > 0 ? "Ritmo em andamento" : "Primeiro passo";
            }
            if (resumeText) {
                resumeText.textContent = onboarding.disciplinaFoco
                    ? `Sua disciplina foco atual e ${onboarding.disciplinaFoco}. Continue a trilha para manter consistencia.`
                    : "Defina uma disciplina foco no onboarding para receber recomendacoes personalizadas de continuidade.";
            }
            if (resumeProgress) {
                resumeProgress.textContent = `${resumo.exerciciosFeitos} exercicios concluidos no total`;
            }
            if (resumeNext) {
                resumeNext.textContent = resumo.mediaAcertos >= 70
                    ? "Proxima parada: avancar para uma questão de nivel maior"
                    : "Proxima parada: revisar os erros mais recentes";
            }
            if (practiceSummary) {
                practiceSummary.textContent = "Carregando exercicios com filtros de disciplina e dificuldade";
            }

            const focusMap = {
                studentFocusGoal: onboarding.objetivoEstudo || "Defina seu objetivo",
                studentFocusDiscipline: onboarding.disciplinaFoco || "Escolha uma disciplina",
                studentFocusRhythm: onboarding.ritmoEstudo || "Monte seu ritmo",
                studentFocusStatus: onboarding.objetivoEstudo ? "Base inicial pronta" : "Ajuste inicial"
            };

            Object.entries(focusMap).forEach(([id, value]) => {
                const element = document.getElementById(id);
                if (element) {
                    element.textContent = value;
                }
            });

            const recommendationList = document.getElementById("studentRecommendationList");
            if (recommendationList) {
                const recommendations = [];

                if (onboarding.disciplinaFoco) {
                    recommendations.push(`Comece por ${onboarding.disciplinaFoco} para manter o foco que você definiu.`);
                }

                if (resumo.mediaAcertos < 70) {
                    recommendations.push("Retome as questões com menor taxa de acerto antes de avançar para novos temas.");
                } else {
                    recommendations.push("Seu ritmo está consistente. Vale experimentar uma trilha em dificuldade mais alta.");
                }

                if (resumo.exerciciosFeitos < 3) {
                    recommendations.push("Ganhe ritmo com mais algumas atividades na prática guiada nesta semana.");
                } else {
                    recommendations.push(`Você já concluiu ${resumo.exerciciosFeitos} atividades. Agora vale revisar os pontos em que ainda erra mais.`);
                }

                recommendations.push("Use o assistente DuoPratic durante a resolução para receber dica, estratégia e explicação guiada.");
                recommendationList.innerHTML = recommendations.map((item) => `<li>${item}</li>`).join("");
            }

            const pendingActivitiesList = document.getElementById("studentPendingActivitiesList");
            const pendingActivitiesCount = document.getElementById("studentPendingActivitiesCount");
            if (pendingActivitiesList) {
                const atividades = resumo.atividadesPendentes || [];
                pendingActivitiesList.innerHTML = atividades.length > 0
                    ? atividades.map((atividade) => `
                        <div class="course-item">
                            <div>
                                <h3>${atividade.titulo}</h3>
                                <p>${atividade.nome_turma} - ${formatDateTimeLabel(atividade.data_entrega)}</p>
                            </div>
                            <span class="progress-pill">${atividade.tipo_atividade}</span>
                        </div>
                    `).join("")
                    : '<p class="empty-state">Sem atividades com prazo no momento. Vale seguir na prática guiada para manter o ritmo.</p>';
                if (pendingActivitiesCount) {
                    pendingActivitiesCount.textContent = atividades.length > 0
                        ? `${atividades.length} pendência${atividades.length > 1 ? "s" : ""} em aberto`
                        : "Sem pendências no momento";
                }
            }

            const notificationsList = document.getElementById("studentNotificationsList");
            const notificationsCount = document.getElementById("studentNotificationsCount");
            if (notificationsList) {
                const notificacoes = resumo.notificacoesRecentes || [];
                notificationsList.innerHTML = notificacoes.length > 0
                    ? notificacoes.map((notificacao) => `
                        <div class="attempt-item notification-item ${notificacao.lida ? "" : "is-unread"}">
                            <div class="attempt-topline">
                                <strong>${notificacao.titulo}</strong>
                                <span>${notificacao.lida ? "Lida" : "Nova"}</span>
                            </div>
                            <p>${notificacao.mensagem}</p>
                            <p>${formatDateTimeLabel(notificacao.data_criacao)}</p>
                            <div class="notification-actions">
                                ${notificacao.link_url ? `<a class="comment-action-button is-secondary" href="${normalizeAppLink(notificacao.link_url)}">Abrir</a>` : ""}
                                ${notificacao.lida ? "" : `<button class="comment-action-button notification-mark-read" type="button" data-notification-id="${notificacao.id_notificacao}">Marcar como lida</button>`}
                            </div>
                        </div>
                    `).join("")
                    : '<p class="empty-state">Nenhuma novidade por aqui. Quando houver canal de mensagens, desafio ou atividade, avisamos você.</p>';
                if (notificationsCount) {
                    notificationsCount.textContent = notificacoes.length > 0
                        ? `${notificacoes.filter((item) => !item.lida).length} novas`
                        : "Sem novidades";
                }

                notificationsList.querySelectorAll(".notification-mark-read").forEach((button) => {
                    button.addEventListener("click", async () => {
                        try {
                            await fetchJson(`${API_BASE_URL}/notificacoes/${button.dataset.notificationId}/lida`, {
                                method: "PUT",
                                headers: { Authorization: `Bearer ${token}` }
                            });
                            loadStudentSummary();
                        } catch (markError) {
                            window.alert(markError.message);
                        }
                    });
                });
            }

            syncHomeProgressBadge(sequenceLabel, levelLabel, { animate: true });
        } else if (user.perfil === "professor") {
            map = {
                homeWelcomeTitle: `Olá, professor ${firstName}!`,
                homeWelcomeDescription: resumo.totalAlunos > 0
                    ? `Você acompanha ${resumo.totalAlunos} alunos e ${resumo.totalTentativas} tentativas registradas nas suas turmas.`
                    : "Suas turmas ainda não têm alunos ativos suficientes para gerar indicadores.",
                homeSequence: `\u{1F465} ${resumo.totalAlunos} alunos`,
                homeLevel: `\u{1F4DA} ${resumo.totalDisciplinas} disciplinas`
            };
        } else if (user.perfil === "administrador") {
            map = {
                homeWelcomeTitle: `Olá, ${firstName}!`,
                homeWelcomeDescription: `A plataforma tem ${resumo.totalUsuarios} usuários, ${resumo.totalDisciplinas} disciplinas e ${resumo.totalTentativas} tentativas registradas.`,
                homeSequence: `\u{1F4C8} ${resumo.usuariosAtivos} ativos`,
                homeLevel: `\u{1F5C2}\u{FE0F} ${resumo.totalDisciplinas} disciplinas`,
                homeAdminUsers: resumo.totalUsuarios,
                homeAdminDisciplines: resumo.totalDisciplinas,
                homeAdminAttempts: resumo.totalTentativas,
                homeAdminStatus: `${resumo.usuariosAtivos} usuários ativos agora.`
            };
        }

        Object.entries(map).forEach(([id, value]) => {
            const element = document.getElementById(id);
            if (element) {
                element.textContent = value;
            }
        });

        if (user.perfil === "aluno") {
            renderLiveStudyTime();
            if (shouldTrackStudyTime() && studyTrackerState.sessionId && document.visibilityState === "visible") {
                startLiveStudyClock();
            }
        }

        if (document.body.dataset.pageRole === "aluno") {
            const heroValue = document.getElementById("dashboardHeroMetricValue");
            const heroLabel = document.getElementById("dashboardHeroMetricLabel");
            if (heroValue) {
                heroValue.textContent = `${resumo.mediaAcertos}%`;
            }
            if (heroLabel) {
                heroLabel.textContent = "média de acertos";
            }
        }
    } catch (error) {
        console.error("Erro ao carregar resumo do aluno:", error.message);
    }
}

async function loadTeacherSummary() {
    const token = getAuthToken();

    if (!token || document.body.dataset.pageRole !== "professor") {
        return;
    }

    try {
        const data = await fetchJson(`${API_BASE_URL}/dashboard/resumo`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        const resumo = data.resumo;
        teacherSummaryCache = resumo;
        const pontosAtencao = resumo.pontosAtencao || [];
        const alunosResumo = resumo.alunosResumo || [];
        const alunosReforco = resumo.alunosReforco || [];
        const statusTurma = resumo.statusTurma || {};
        const activitiesCount = Number(resumo.totalAtividadesAbertas || 0);
        const pendingSubmissions = Number(resumo.enviosPendentes || 0);
        const aiUsage = Number(resumo.totalInteracoesIA || 0);

        const simpleMap = {
            teacherStudentsCount: resumo.totalAlunos,
            teacherAttemptsCount: resumo.totalTentativas,
            teacherAverageGrade: `${Math.round(resumo.mediaAcertos)}%`,
            teacherGridStudents: resumo.totalAlunos,
            teacherGridAverage: `${Math.round(resumo.mediaAcertos)}%`,
            teacherActivitiesCount: activitiesCount,
            teacherPendingSubmissionsCount: pendingSubmissions,
            teacherAiUsageCount: aiUsage
        };

        Object.entries(simpleMap).forEach(([id, value]) => {
            const element = document.getElementById(id);
            if (element) {
                element.textContent = value;
            }
        });

        if (document.getElementById("teacherGridDiscipline") && pontosAtencao[0]) {
            document.getElementById("teacherGridDiscipline").textContent = pontosAtencao[0].nome;
            document.getElementById("teacherGridDisciplineLabel").textContent = `média ${pontosAtencao[0].mediaNotas.toFixed(1)} nas atividades`;
        }

        setMessage("teacherAlertOne", pontosAtencao[0]
            ? `${pontosAtencao[0].nome} apresenta a menor média atual (${pontosAtencao[0].mediaNotas.toFixed(1)}).`
            : "Ainda não há tentativas suficientes para gerar alertas.");
        setMessage("teacherAlertTwo", `A plataforma registra ${resumo.totalTentativas} tentativas e ${aiUsage} usos da IA pelos alunos.`);
        setMessage("teacherAlertThree", `Existem ${activitiesCount} atividades abertas e ${pendingSubmissions} envios aguardando leitura.`);

        const teacherActivitiesSummary = document.getElementById("teacherActivitiesSummary");
        if (teacherActivitiesSummary) {
            teacherActivitiesSummary.textContent = activitiesCount > 0
                ? `${activitiesCount} abertas - ${pendingSubmissions} aguardando correcao`
                : "Sem atividades abertas";
        }

        const highlights = document.getElementById("teacherHighlightsList");
        if (highlights && pontosAtencao.length > 0) {
            highlights.innerHTML = pontosAtencao.map((item) => `
                <div class="course-item">
                    <div>
                        <h3>${item.nome}</h3>
                        <p>${item.totalTentativas} tentativas registradas com média ${item.mediaNotas.toFixed(1)}.</p>
                    </div>
                    <span class="progress-pill">${item.mediaNotas.toFixed(1)}</span>
                </div>
            `).join("");
        }

        const statusSummary = document.getElementById("teacherStatusSummary");
        if (statusSummary) {
            statusSummary.innerHTML = `
                <div class="teacher-status-chip is-highlight">
                    <strong>${statusTurma.destaque || 0}</strong>
                    <span>em destaque</span>
                </div>
                <div class="teacher-status-chip is-support">
                    <strong>${statusTurma.reforco || 0}</strong>
                    <span>em reforco</span>
                </div>
                <div class="teacher-status-chip is-paused">
                    <strong>${statusTurma.parados || 0}</strong>
                    <span>parados</span>
                </div>
            `;
        }

        bindTeacherRadarFilters();
        renderTeacherRadarPanel();

        const teacherSupportList = document.getElementById("teacherSupportList");
        if (teacherSupportList) {
            teacherSupportList.innerHTML = alunosReforco.length > 0
                ? alunosReforco.map((student) => `
                    <li>
                        <strong>${student.nome}</strong>:
                        ${student.status === "sem_atividade"
                            ? "ainda não iniciou a trilha."
                            : student.status === "parado"
                                ? `esta ha ${student.diasSemAtividade || 0} dias sem atividade.`
                                : `esta com ${student.mediaAcertos}% de acertos e pede reforco.`
                        }
                    </li>
                `).join("")
                : "<li>Sem alunos em alerta no momento. A turma esta com acompanhamento estavel.</li>";
        }

        const teacherQuickActions = document.getElementById("teacherQuickActions");
        if (teacherQuickActions) {
            teacherQuickActions.dataset.state = alunosResumo.length > 0 ? "active" : "empty";
        }
    } catch (error) {
        console.error("Erro ao carregar resumo do professor:", error.message);
    }
}

async function loadAdminSummary() {
    const token = getAuthToken();
    const hasAdminSummaryTargets = Boolean(
        document.getElementById("adminUsersCount") ||
        document.getElementById("adminActiveUsersCount") ||
        document.getElementById("adminAttemptsCount") ||
        document.getElementById("adminProfileDistribution")
    );

    if (!token || document.body.dataset.pageRole !== "administrador" || !hasAdminSummaryTargets) {
        return;
    }

    try {
        const data = await fetchJson(`${API_BASE_URL}/dashboard/resumo`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        const resumo = data.resumo;
        const distribuicao = resumo.distribuicaoPerfis || [];

        const simpleMap = {
            adminUsersCount: resumo.totalUsuarios,
            adminActiveUsersCount: resumo.usuariosAtivos,
            adminAttemptsCount: resumo.totalTentativas,
            adminGridUsers: resumo.usuariosAtivos,
            adminGridDisciplines: resumo.totalDisciplinas,
            adminGridAverage: resumo.mediaNotas.toFixed(1),
            adminGridAiUsage: resumo.totalInteracoesIA || 0,
            adminStatusOne: `Existem ${resumo.totalUsuarios} usuarios cadastrados na plataforma.`,
            adminStatusTwo: `${resumo.totalDisciplinas} disciplinas estao sincronizadas com o banco.`,
            adminStatusThree: `${resumo.totalTentativas} tentativas já foram registradas no sistema.`,
            adminStatusFour: `${resumo.totalNotificacoes || 0} notificacoes já circularam pela plataforma.`
        };

        Object.entries(simpleMap).forEach(([id, value]) => {
            const element = document.getElementById(id);
            if (element) {
                element.textContent = value;
            }
        });

        const distribution = document.getElementById("adminProfileDistribution");
        if (distribution && distribuicao.length > 0) {
            distribution.innerHTML = distribuicao.map((item) => `
                <div class="course-item">
                    <div>
                        <h3>${item.perfil}</h3>
                        <p>${item.total} usuarios vinculados a este perfil.</p>
                    </div>
                    <span class="progress-pill">${item.total}</span>
                </div>
            `).join("");
        }
    } catch (error) {
        console.error("Erro ao carregar resumo do administrador:", error.message);
    }
}

function fillSelectOptions(selectElement, items, valueKey, labelBuilder, placeholder) {
    if (!selectElement) {
        return;
    }

    selectElement.innerHTML = [`<option value="">${placeholder}</option>`]
        .concat(items.map((item) => `<option value="${item[valueKey]}">${labelBuilder(item)}</option>`))
        .join("");
}

async function loadTeacherContentStudio() {
    const token = getAuthToken();
    const user = getLoggedUser();
    const lessonList = document.getElementById("teacherLessonList");
    const lessonModuleSelect = document.getElementById("teacherLessonModule");
    const moduleDisciplineSelect = document.getElementById("teacherModuleDiscipline");
    const exerciseLessonSelect = document.getElementById("teacherExerciseLesson");

    if (!token || !lessonList || !lessonModuleSelect) {
        return;
    }

    if (!user || (user.perfil !== "professor" && user.perfil !== "administrador")) {
        return;
    }

    try {
        const data = await fetchJson(`${API_BASE_URL}/editor/catalogo`, {
            headers: { Authorization: `Bearer ${token}` }
        });

        const disciplinas = data.disciplinas || [];
        const modulos = data.modulos || [];
        const aulas = data.aulas || [];
        const typeLabelMap = {
            video: "Video",
            texto: "Texto",
            pdf: "PDF",
            quiz: "Quiz"
        };

        fillSelectOptions(
            lessonModuleSelect,
            modulos,
            "id_modulo",
            (item) => `${item.disciplina} - ${item.titulo}`,
            "Selecione um modulo"
        );
        fillSelectOptions(
            moduleDisciplineSelect,
            disciplinas,
            "id_disciplina",
            (item) => item.nome,
            "Selecione uma disciplina"
        );
        fillSelectOptions(
            exerciseLessonSelect,
            aulas,
            "id_aula",
            (item) => `${item.disciplina} - ${item.titulo}`,
            "Selecione uma aula"
        );

        lessonList.innerHTML = aulas.length > 0
            ? aulas.map((aula) => {
                const videoHref = aula.conteudo_url ? resolveLessonUrl(aula.conteudo_url) : "";
                const typeLabel = typeLabelMap[String(aula.tipo_conteudo || "").toLowerCase()] || (aula.tipo_conteudo || "Conteudo");
                const textPreview = String(aula.conteudo_texto || "").trim();
                return `
                    <div class="attempt-item teacher-lesson-item">
                        <div class="attempt-topline">
                            <strong>${aula.titulo}</strong>
                            <span>${typeLabel} - ordem ${aula.ordem_aula}</span>
                        </div>
                        <p>${aula.disciplina} - ${aula.modulo}</p>
                        ${videoHref
                            ? `<p><a class="inline-link" href="${videoHref}" target="_blank" rel="noopener noreferrer">Abrir conteudo</a></p>`
                            : textPreview
                                ? '<p class="discipline-focus-note">Aula em texto cadastrada.</p>'
                                : '<p class="empty-state">Sem URL vinculada.</p>'}
                        ${textPreview ? `<p>${truncateSummaryText(textPreview, 180)}</p>` : ""}
                        <div class="announcement-actions">
                            <button
                                class="comment-action-button teacher-lesson-edit"
                                data-lesson-id="${aula.id_aula}"
                                data-lesson-title="${aula.titulo || ""}"
                                data-lesson-type="${aula.tipo_conteudo || "video"}"
                                data-lesson-url="${aula.conteudo_url || ""}"
                                data-lesson-text="${escapeHtml(aula.conteudo_texto || "").replace(/\n/g, "&#10;")}"
                                data-lesson-order="${aula.ordem_aula || "1"}"
                                type="button"
                            >Editar</button>
                            <button class="comment-action-button is-danger teacher-lesson-delete" data-lesson-id="${aula.id_aula}" type="button">Apagar</button>
                        </div>
                    </div>
                `;
            }).join("")
            : '<p class="empty-state">Nenhuma aula publicada ainda.</p>';

        const lessonTypeOptions = (selectedType = "video") => `
            <option value="video"${selectedType === "video" ? " selected" : ""}>Video</option>
            <option value="texto"${selectedType === "texto" ? " selected" : ""}>Texto</option>
            <option value="pdf"${selectedType === "pdf" ? " selected" : ""}>PDF</option>
            <option value="quiz"${selectedType === "quiz" ? " selected" : ""}>Quiz</option>
        `;

        lessonList.querySelectorAll(".teacher-lesson-edit").forEach((button) => {
            button.addEventListener("click", async () => {
                const id = Number(button.dataset.lessonId);
                const selectedType = String(button.dataset.lessonType || "video").toLowerCase();
                const formValues = await showFormModal({
                    title: "Editar aula",
                    description: "Atualize titulo, tipo, URL, texto e ordem da aula.",
                    submitLabel: "Salvar aula",
                    icon: "\u{1F4FD}\u{FE0F}",
                    tone: "edit",
                    fields: [
                        { name: "titulo", label: "Titulo", value: button.dataset.lessonTitle || "", required: true },
                        { name: "tipo_conteudo", label: "Tipo", type: "custom-select", value: selectedType, optionsMarkup: lessonTypeOptions(selectedType), required: true },
                        { name: "conteudo_url", label: "URL do conteudo", value: button.dataset.lessonUrl || "" },
                        { name: "conteudo_texto", label: "Texto da aula", type: "textarea", value: button.dataset.lessonText || "" },
                        { name: "ordem_aula", label: "Ordem", type: "number", value: button.dataset.lessonOrder || "1", required: true }
                    ]
                });

                if (!formValues) {
                    return;
                }

                try {
                    await fetchJson(`${API_BASE_URL}/editor/aulas/${id}`, {
                        method: "PUT",
                        headers: {
                            "Content-Type": "application/json",
                            Authorization: `Bearer ${token}`
                        },
                        body: JSON.stringify({
                            titulo: formValues.titulo,
                            tipo_conteudo: formValues.tipo_conteudo,
                            conteudo_url: formValues.conteudo_url,
                            conteudo_texto: formValues.conteudo_texto,
                            ordem_aula: Number(formValues.ordem_aula)
                        })
                    });

                    setMessage("teacherLessonMessage", "Aula atualizada com sucesso.");
                    loadTeacherContentStudio();
                    loadDisciplines();
                } catch (error) {
                    setMessage("teacherLessonMessage", error.message, true);
                }
            });
        });

        lessonList.querySelectorAll(".teacher-lesson-delete").forEach((button) => {
            button.addEventListener("click", async () => {
                const id = Number(button.dataset.lessonId);

                const confirmed = await showConfirmModal({
                    title: "Apagar aula",
                    message: "Isso remove a aula e os exercicios ligados a ela.",
                    confirmLabel: "Apagar aula",
                    icon: "\u{1F5D1}\u{FE0F}",
                    tone: "danger"
                });

                if (!confirmed) {
                    return;
                }

                try {
                    await fetchJson(`${API_BASE_URL}/editor/aulas/${id}`, {
                        method: "DELETE",
                        headers: { Authorization: `Bearer ${token}` }
                    });

                    setMessage("teacherLessonMessage", "Aula removida com sucesso.");
                    loadTeacherContentStudio();
                    loadDisciplines();
                } catch (error) {
                    setMessage("teacherLessonMessage", error.message, true);
                }
            });
        });
    } catch (error) {
        lessonList.innerHTML = `<p class="empty-state">${error.message}</p>`;
    }
}

async function loadAdminCatalog() {
    const token = getAuthToken();

    if (!token || document.body.dataset.pageRole !== "administrador") {
        return;
    }

    try {
        const data = await fetchJson(`${API_BASE_URL}/admin/catalogo`, {
            headers: { Authorization: `Bearer ${token}` }
        });

        const disciplinas = data.disciplinas || [];
        const modulos = data.modulos || [];
        const aulas = data.aulas || [];
        const exercicios = data.exercicios || [];
        adminCatalogCache = { disciplinas, modulos, aulas, exercicios };

        const disciplineList = document.getElementById("adminDisciplineList");
        const moduleList = document.getElementById("adminModuleList");
        const lessonList = document.getElementById("adminLessonList");
        const exerciseList = document.getElementById("adminExerciseList");

        if (disciplineList) {
            disciplineList.innerHTML = disciplinas.length > 0
                ? disciplinas.map((disciplina) => `
                    <div class="attempt-item" data-catalog-item="disciplina">
                        <div class="attempt-topline">
                            <strong>${disciplina.nome}</strong>
                            <span>${disciplina.total_exercicios} exercicios</span>
                        </div>
                        <p>${disciplina.descricao || "Sem descricao cadastrada."}</p>
                        <div class="announcement-actions">
                            <button class="comment-action-button admin-discipline-edit" data-discipline-id="${disciplina.id_disciplina}" data-discipline-name="${disciplina.nome}" data-discipline-description="${disciplina.descricao || ""}" type="button">Editar</button>
                            <button class="comment-action-button is-danger admin-discipline-delete" data-discipline-id="${disciplina.id_disciplina}" type="button">Apagar</button>
                        </div>
                    </div>
                `).join("")
                : '<p class="empty-state">Nenhuma disciplina cadastrada.</p>';
        }

        if (moduleList) {
            moduleList.innerHTML = modulos.length > 0
                ? modulos.map((modulo) => `
                    <div class="attempt-item" data-catalog-item="modulo">
                        <div class="attempt-topline">
                            <strong>${modulo.titulo}</strong>
                            <span>${modulo.disciplina}</span>
                        </div>
                        <div class="announcement-actions">
                            <button class="comment-action-button admin-module-edit" data-module-id="${modulo.id_modulo}" data-module-title="${modulo.titulo}" data-module-order="${modulo.ordem_modulo || ""}" data-module-description="${modulo.descricao || ""}" type="button">Editar</button>
                            <button class="comment-action-button is-danger admin-module-delete" data-module-id="${modulo.id_modulo}" type="button">Apagar</button>
                        </div>
                    </div>
                `).join("")
                : '<p class="empty-state">Nenhum modulo cadastrado.</p>';
        }

        if (lessonList) {
            lessonList.innerHTML = aulas.length > 0
                ? aulas.map((aula) => {
                    const textPreview = String(aula.conteudo_texto || "").trim();
                    return `
                        <div class="attempt-item" data-catalog-item="aula">
                            <div class="attempt-topline">
                                <strong>${aula.titulo}</strong>
                                <span>${aula.disciplina}</span>
                            </div>
                            <p>${aula.modulo}</p>
                            ${textPreview ? `<p>${truncateSummaryText(textPreview, 180)}</p>` : ""}
                            <div class="announcement-actions">
                                <button class="comment-action-button admin-lesson-edit" data-lesson-id="${aula.id_aula}" data-lesson-title="${aula.titulo}" data-lesson-type="${aula.tipo_conteudo || ""}" data-lesson-url="${aula.conteudo_url || ""}" data-lesson-text="${escapeHtml(aula.conteudo_texto || "").replace(/\n/g, "&#10;")}" data-lesson-order="${aula.ordem_aula || ""}" type="button">Editar</button>
                                <button class="comment-action-button is-danger admin-lesson-delete" data-lesson-id="${aula.id_aula}" type="button">Apagar</button>
                            </div>
                        </div>
                    `;
                }).join("")
                : '<p class="empty-state">Nenhuma aula cadastrada.</p>';
        }

        if (exerciseList) {
            exerciseList.innerHTML = exercicios.length > 0
                ? exercicios.map((exercicio) => `
                    <div class="attempt-item" data-catalog-item="exercicio">
                        <div class="attempt-topline">
                            <strong>${exercicio.disciplina}</strong>
                            <span>${exercicio.nivel_dificuldade}</span>
                        </div>
                        <p>${exercicio.modulo} - ${exercicio.aula}</p>
                        <p>${exercicio.enunciado}</p>
                        <div class="announcement-actions">
                            <button class="comment-action-button admin-exercise-edit"
                                data-exercise-id="${exercicio.id_exercicio}"
                                data-exercise-statement="${exercicio.enunciado}"
                                data-exercise-difficulty="${exercicio.nivel_dificuldade || ""}"
                                data-exercise-answer="${exercicio.resposta_correta || ""}"
                                type="button">Editar</button>
                            <button class="comment-action-button is-danger admin-exercise-delete" data-exercise-id="${exercicio.id_exercicio}" type="button">Apagar</button>
                        </div>
                    </div>
                `).join("")
                : '<p class="empty-state">Nenhum exercicio cadastrado.</p>';
        }

        fillSelectOptions(document.getElementById("moduleDiscipline"), disciplinas, "id_disciplina", (item) => item.nome, "Selecione uma disciplina");
        fillSelectOptions(document.getElementById("lessonModule"), modulos, "id_modulo", (item) => `${item.disciplina} - ${item.titulo}`, "Selecione um modulo");
        fillSelectOptions(document.getElementById("exerciseLessonSelect"), aulas, "id_aula", (item) => `${item.disciplina} - ${item.titulo}`, "Selecione uma aula");
        bindAdminSearchControls();
        applyAdminCatalogSearch();

        document.querySelectorAll(".admin-discipline-edit").forEach((button) => {
            button.addEventListener("click", async () => {
                const id = Number(button.dataset.disciplineId);
                const formValues = await showFormModal({
                    title: "Editar disciplina",
                    description: "Atualize as informacoes principais da disciplina.",
                    submitLabel: "Salvar disciplina",
                    icon: getDisciplineVisual(button.dataset.disciplineName || "Disciplina"),
                    tone: "reward",
                    fields: [
                        { name: "nome", label: "Nome", value: button.dataset.disciplineName || "", required: true },
                        { name: "descricao", label: "Descricao", type: "textarea", value: button.dataset.disciplineDescription || "" }
                    ]
                });

                if (!formValues) {
                    return;
                }

                try {
                    await fetchJson(`${API_BASE_URL}/admin/disciplinas/${id}`, {
                        method: "PUT",
                        headers: {
                            "Content-Type": "application/json",
                            Authorization: `Bearer ${token}`
                        },
                        body: JSON.stringify(formValues)
                    });
                    loadAdminCatalog();
                    loadDisciplines();
                    loadAdminSummary();
                } catch (error) {
                    window.alert(error.message);
                }
            });
        });

        document.querySelectorAll(".admin-discipline-delete").forEach((button) => {
            button.addEventListener("click", async () => {
                const id = Number(button.dataset.disciplineId);

                const confirmed = await showConfirmModal({
                    title: "Apagar disciplina",
                    message: "Isso remove a disciplina e todo o conteúdo ligado a ela.",
                    confirmLabel: "Apagar disciplina",
                    icon: "\u{1F4DA}",
                    tone: "danger"
                });

                if (!confirmed) {
                    return;
                }

                try {
                    await fetchJson(`${API_BASE_URL}/admin/disciplinas/${id}`, {
                        method: "DELETE",
                        headers: { Authorization: `Bearer ${token}` }
                    });
                    loadAdminCatalog();
                    loadDisciplines();
                    loadAdminSummary();
                } catch (error) {
                    window.alert(error.message);
                }
            });
        });

        document.querySelectorAll(".admin-module-edit").forEach((button) => {
            button.addEventListener("click", async () => {
                const id = Number(button.dataset.moduleId);
                const formValues = await showFormModal({
                    title: "Editar modulo",
                    description: "Atualize o titulo, a ordem e a descricao do modulo.",
                    submitLabel: "Salvar modulo",
                    icon: "\u{1F9E9}",
                    tone: "edit",
                    fields: [
                        { name: "titulo", label: "Titulo", value: button.dataset.moduleTitle || "", required: true },
                        { name: "ordem_modulo", label: "Ordem", type: "number", value: button.dataset.moduleOrder || "1", required: true },
                        { name: "descricao", label: "Descricao", type: "textarea", value: button.dataset.moduleDescription || "" }
                    ]
                });

                if (!formValues) {
                    return;
                }

                try {
                    await fetchJson(`${API_BASE_URL}/admin/modulos/${id}`, {
                        method: "PUT",
                        headers: {
                            "Content-Type": "application/json",
                            Authorization: `Bearer ${token}`
                        },
                        body: JSON.stringify({
                            titulo: formValues.titulo,
                            ordem_modulo: Number(formValues.ordem_modulo),
                            descricao: formValues.descricao
                        })
                    });
                    loadAdminCatalog();
                    loadDisciplines();
                    loadAdminSummary();
                } catch (error) {
                    window.alert(error.message);
                }
            });
        });

        document.querySelectorAll(".admin-module-delete").forEach((button) => {
            button.addEventListener("click", async () => {
                const id = Number(button.dataset.moduleId);

                const confirmed = await showConfirmModal({
                    title: "Apagar modulo",
                    message: "Isso remove o modulo e as aulas ligadas a ele.",
                    confirmLabel: "Apagar modulo",
                    icon: "\u{1F9E9}",
                    tone: "danger"
                });

                if (!confirmed) {
                    return;
                }

                try {
                    await fetchJson(`${API_BASE_URL}/admin/modulos/${id}`, {
                        method: "DELETE",
                        headers: { Authorization: `Bearer ${token}` }
                    });
                    loadAdminCatalog();
                    loadDisciplines();
                    loadAdminSummary();
                } catch (error) {
                    window.alert(error.message);
                }
            });
        });

        document.querySelectorAll(".admin-lesson-edit").forEach((button) => {
            button.addEventListener("click", async () => {
                const id = Number(button.dataset.lessonId);
                const selectedType = String(button.dataset.lessonType || "video").toLowerCase();
                const formValues = await showFormModal({
                    title: "Editar aula",
                    description: "Atualize tipo, URL, texto e ordem dessa aula.",
                    submitLabel: "Salvar aula",
                    icon: "\u{1F4DD}",
                    tone: "edit",
                    fields: [
                        { name: "titulo", label: "Titulo", value: button.dataset.lessonTitle || "", required: true },
                        {
                            name: "tipo_conteudo",
                            label: "Tipo de conteúdo",
                            type: "custom-select",
                            value: selectedType,
                            optionsMarkup: `
                                <option value="video"${selectedType === "video" ? " selected" : ""}>Video</option>
                                <option value="texto"${selectedType === "texto" ? " selected" : ""}>Texto</option>
                                <option value="pdf"${selectedType === "pdf" ? " selected" : ""}>PDF</option>
                                <option value="quiz"${selectedType === "quiz" ? " selected" : ""}>Quiz</option>
                            `,
                            required: true
                        },
                        { name: "conteudo_url", label: "URL do conteúdo", value: button.dataset.lessonUrl || "" },
                        { name: "conteudo_texto", label: "Texto da aula", type: "textarea", value: button.dataset.lessonText || "" },
                        { name: "ordem_aula", label: "Ordem", type: "number", value: button.dataset.lessonOrder || "1", required: true }
                    ]
                });

                if (!formValues) {
                    return;
                }

                try {
                    await fetchJson(`${API_BASE_URL}/admin/aulas/${id}`, {
                        method: "PUT",
                        headers: {
                            "Content-Type": "application/json",
                            Authorization: `Bearer ${token}`
                        },
                        body: JSON.stringify({
                            titulo: formValues.titulo,
                            tipo_conteudo: formValues.tipo_conteudo,
                            conteudo_url: formValues.conteudo_url,
                            conteudo_texto: formValues.conteudo_texto,
                            ordem_aula: Number(formValues.ordem_aula)
                        })
                    });
                    loadAdminCatalog();
                    loadDisciplines();
                    loadAdminSummary();
                } catch (error) {
                    window.alert(error.message);
                }
            });
        });

        document.querySelectorAll(".admin-lesson-delete").forEach((button) => {
            button.addEventListener("click", async () => {
                const id = Number(button.dataset.lessonId);

                const confirmed = await showConfirmModal({
                    title: "Apagar aula",
                    message: "Isso remove a aula e os exercicios ligados a ela.",
                    confirmLabel: "Apagar aula",
                    icon: "\u{1F4DD}",
                    tone: "danger"
                });

                if (!confirmed) {
                    return;
                }

                try {
                    await fetchJson(`${API_BASE_URL}/admin/aulas/${id}`, {
                        method: "DELETE",
                        headers: { Authorization: `Bearer ${token}` }
                    });
                    loadAdminCatalog();
                    cachedExercises = [];
                    loadDisciplines();
                    loadAdminSummary();
                } catch (error) {
                    window.alert(error.message);
                }
            });
        });

        document.querySelectorAll(".admin-exercise-edit").forEach((button) => {
            button.addEventListener("click", async () => {
                const id = Number(button.dataset.exerciseId);
                const formValues = await showFormModal({
                    title: "Editar exercicio",
                    description: "Atualize o enunciado, a dificuldade e a resposta correta.",
                    submitLabel: "Salvar exercicio",
                    icon: "\u270F\uFE0F",
                    tone: "edit",
                    fields: [
                        { name: "enunciado", label: "Enunciado", type: "textarea", value: button.dataset.exerciseStatement || "", required: true },
                        { name: "nivel_dificuldade", label: "Dificuldade", value: button.dataset.exerciseDifficulty || "medio", required: true },
                        { name: "resposta_correta", label: "Resposta correta", value: button.dataset.exerciseAnswer || "" }
                    ]
                });

                if (!formValues) {
                    return;
                }

                try {
                    await fetchJson(`${API_BASE_URL}/admin/exercicios/${id}`, {
                        method: "PUT",
                        headers: {
                            "Content-Type": "application/json",
                            Authorization: `Bearer ${token}`
                        },
                        body: JSON.stringify(formValues)
                    });
                    cachedExercises = [];
                    loadAdminCatalog();
                    loadDisciplines();
                } catch (error) {
                    window.alert(error.message);
                }
            });
        });

        document.querySelectorAll(".admin-exercise-delete").forEach((button) => {
            button.addEventListener("click", async () => {
                const id = Number(button.dataset.exerciseId);

                const confirmed = await showConfirmModal({
                    title: "Apagar exercicio",
                    message: "Isso remove o exercicio e o historico de tentativas ligado a ele.",
                    confirmLabel: "Apagar exercicio",
                    icon: "\u{1F4DD}",
                    tone: "danger"
                });

                if (!confirmed) {
                    return;
                }

                try {
                    await fetchJson(`${API_BASE_URL}/admin/exercicios/${id}`, {
                        method: "DELETE",
                        headers: { Authorization: `Bearer ${token}` }
                    });
                    cachedExercises = [];
                    loadAdminCatalog();
                    loadDisciplines();
                    loadAdminSummary();
                } catch (error) {
                    window.alert(error.message);
                }
            });
        });
    } catch (error) {
        console.error("Erro ao carregar catálogo administrativo:", error.message);
    }
}

async function loadAdminUsers() {
    const token = getAuthToken();
    const usersList = document.getElementById("adminUsersList");

    if (!token || document.body.dataset.pageRole !== "administrador" || !usersList) {
        return;
    }

    try {
        const data = await fetchJson(`${API_BASE_URL}/admin/usuarios`, {
            headers: { Authorization: `Bearer ${token}` }
        });

        const usuarios = data.usuarios || [];
        const perfis = data.perfis || [];
        adminUsersCache = usuarios;

        usersList.innerHTML = usuarios.length > 0
            ? usuarios.map((usuario) => `
                <div class="attempt-item admin-user-item" data-user-role="${String(usuario.nome_perfil || "").toLowerCase()}">
                    <div class="attempt-topline">
                        <strong>${usuario.nome}</strong>
                        <span>${usuario.nome_perfil} - ${usuario.status_usuario}</span>
                    </div>
                    <p>${usuario.email}</p>
                    <p>${usuario.total_tentativas || 0} tentativas - ${usuario.total_interacoes_ia || 0} interações com IA</p>
                    <div class="announcement-actions">
                        <button class="comment-action-button admin-user-edit"
                            data-user-id="${usuario.id_usuario}"
                            data-user-name="${usuario.nome}"
                            data-user-email="${usuario.email}"
                            data-user-profile="${usuario.id_perfil}"
                            data-user-status="${usuario.status_usuario}"
                            type="button">Editar</button>
                        <button class="comment-action-button is-danger admin-user-delete" data-user-id="${usuario.id_usuario}" type="button">Desativar</button>
                    </div>
                </div>
            `).join("")
            : '<p class="empty-state">Nenhum usuario cadastrado.</p>';

        bindAdminSearchControls();
        applyAdminUserFilters();

        document.querySelectorAll(".admin-user-edit").forEach((button) => {
            button.addEventListener("click", async () => {
                const profileOptions = perfis.map((perfil) => {
                    const selected = String(perfil.id_perfil) === String(button.dataset.userProfile) ? " selected" : "";
                    return `<option value="${perfil.id_perfil}"${selected}>${perfil.nome_perfil}</option>`;
                }).join("");

                const formValues = await showFormModal({
                    title: "Editar usuario",
                    description: "Atualize nome, email, perfil e status do usuario.",
                    submitLabel: "Salvar usuario",
                    icon: "\u{1F464}",
                    tone: "edit",
                    fields: [
                        { name: "nome", label: "Nome", value: button.dataset.userName || "", required: true },
                        { name: "email", label: "Email", type: "email", value: button.dataset.userEmail || "", required: true },
                        { name: "id_perfil", label: "Perfil", type: "custom-select", value: button.dataset.userProfile || "", optionsMarkup: profileOptions, required: true },
                        { name: "status_usuario", label: "Status", type: "custom-select", value: button.dataset.userStatus || "ativo", optionsMarkup: `
                            <option value="ativo"${button.dataset.userStatus === "ativo" ? " selected" : ""}>ativo</option>
                            <option value="inativo"${button.dataset.userStatus === "inativo" ? " selected" : ""}>inativo</option>
                        `, required: true }
                    ]
                });

                if (!formValues) {
                    return;
                }

                try {
                    await fetchJson(`${API_BASE_URL}/admin/usuarios/${button.dataset.userId}`, {
                        method: "PUT",
                        headers: {
                            "Content-Type": "application/json",
                            Authorization: `Bearer ${token}`
                        },
                        body: JSON.stringify(formValues)
                    });
                    loadAdminUsers();
                    loadAdminSummary();
                } catch (error) {
                    window.alert(error.message);
                }
            });
        });

        document.querySelectorAll(".admin-user-delete").forEach((button) => {
            button.addEventListener("click", async () => {
                const confirmed = await showConfirmModal({
                    title: "Desativar usuario",
                    message: "A conta sera marcada como inativa, sem apagar o historico.",
                    confirmLabel: "Desativar",
                    icon: "\u{1F464}",
                    tone: "danger"
                });

                if (!confirmed) {
                    return;
                }

                try {
                    await fetchJson(`${API_BASE_URL}/admin/usuarios/${button.dataset.userId}`, {
                        method: "DELETE",
                        headers: { Authorization: `Bearer ${token}` }
                    });
                    loadAdminUsers();
                    loadAdminSummary();
                } catch (error) {
                    window.alert(error.message);
                }
            });
        });
    } catch (error) {
        usersList.innerHTML = `<p class="empty-state">${error.message}</p>`;
    }
}



/* =========================
   BLOCO 3: Turmas e comunidade
   ========================= */
function getActivityTypeLabel(type = "") {
    const labels = {
        atividade: "Atividade",
        prova: "Prova",
        trabalho: "Trabalho"
    };

    return labels[type] || "Atividade";
}

function getStudentActivityStatus(activity = {}) {
    const rawStatus = activity.status_envio || "";
    const deadline = activity.data_entrega ? new Date(activity.data_entrega) : null;
    const isDeadlinePast = deadline && !Number.isNaN(deadline.getTime()) && deadline.getTime() < Date.now();

    if (rawStatus === "avaliado") {
        return { label: "Avaliada", className: "is-complete" };
    }

    if (rawStatus === "atrasado" || (!rawStatus && isDeadlinePast)) {
        return { label: "Em atraso", className: "is-danger" };
    }

    if (rawStatus === "enviado") {
        return { label: "Enviada", className: "is-info" };
    }

    return { label: "Pendente", className: "is-pending" };
}

function renderTeacherActivityCard(activity) {
    const deliveryLabel = activity.data_entrega
        ? `Entrega em ${formatDateTimeLabel(activity.data_entrega)}`
        : "Sem prazo informado";

    return `
        <article class="attempt-item activity-item" data-activity-card="${activity.id_atividade}">
            <div class="attempt-topline">
                <div>
                    <strong>${activity.titulo}</strong>
                    <p>${activity.nome_turma} - ${getActivityTypeLabel(activity.tipo_atividade)} - ${deliveryLabel}</p>
                </div>
                <span class="activity-chip ${Number(activity.ativo) === 1 ? "is-info" : "is-muted"}">${Number(activity.ativo) === 1 ? "Ativa" : "Inativa"}</span>
            </div>
            <p>${activity.descricao}</p>
            <div class="activity-metrics">
                <span>${activity.pontos || 0} pts</span>
                <span>${activity.total_alunos || 0} alunos</span>
                <span>${activity.total_envios || 0} envios</span>
                <span>${activity.total_pendentes || 0} aguardando correcao</span>
                <span>${activity.total_avaliados || 0} avaliadas</span>
            </div>
            <div class="announcement-actions">
                <button class="comment-action-button is-secondary teacher-activity-submissions" type="button">Ver envios</button>
                <button class="comment-action-button teacher-activity-edit" type="button">Editar</button>
                <button class="comment-action-button is-danger teacher-activity-delete" type="button">Apagar</button>
            </div>
            <div class="activity-submissions" data-submissions-container hidden></div>
        </article>
    `;
}

function renderSubmissionCard(envio) {
    const status = envio.status_envio || "enviado";
    const statusLabel = status === "avaliado"
        ? "Avaliado"
        : status === "atrasado"
            ? "Atrasado"
            : "Enviado";
    const feedback = envio.feedback_professor
        ? `<div class="activity-feedback"><strong>Feedback</strong><p>${envio.feedback_professor}</p></div>`
        : "";
    const attachment = envio.arquivo_url
        ? `<p><a class="secondary-inline-action" href="${envio.arquivo_url}" target="_blank" rel="noopener noreferrer">Abrir arquivo enviado</a></p>`
        : "";

    return `
        <div class="attempt-item activity-submission-item">
            <div class="attempt-topline">
                <div>
                    <strong>${envio.aluno_nome}</strong>
                    <p>${formatDateTimeLabel(envio.data_envio)}</p>
                </div>
                <span class="activity-chip ${status === "avaliado" ? "is-complete" : status === "atrasado" ? "is-danger" : "is-info"}">${statusLabel}</span>
            </div>
            <p>${envio.resposta_texto || "O aluno enviou apenas um arquivo ou ainda não escreveu resposta."}</p>
            ${attachment}
            <div class="activity-metrics">
                <span>Nota ${envio.nota != null ? envio.nota : "--"}</span>
                <span>${envio.data_avaliacao ? `Avaliado em ${formatDateLabel(envio.data_avaliacao)}` : "Sem avaliacao ainda"}</span>
            </div>
            ${feedback}
            <div class="announcement-actions">
                <button class="comment-action-button is-secondary teacher-submission-grade" type="button" data-submission-id="${envio.id_envio}">${envio.nota != null ? "Reavaliar" : "Avaliar envio"}</button>
            </div>
        </div>
    `;
}

function renderStudentActivityCard(activity) {
    const status = getStudentActivityStatus(activity);
    const deliveryLabel = activity.data_entrega
        ? `Entrega em ${formatDateTimeLabel(activity.data_entrega)}`
        : "Sem prazo informado";
    const noteLabel = activity.nota != null ? `Nota ${activity.nota}` : "Sem nota ainda";
    const feedback = activity.feedback_professor
        ? `<div class="activity-feedback"><strong>Feedback do professor</strong><p>${activity.feedback_professor}</p></div>`
        : "";

    return `
        <article class="attempt-item activity-item" data-activity-card="${activity.id_atividade}">
            <div class="attempt-topline">
                <div>
                    <strong>${activity.titulo}</strong>
                    <p>${activity.nome_turma} - ${getActivityTypeLabel(activity.tipo_atividade)} - ${deliveryLabel}</p>
                </div>
                <span class="activity-chip ${status.className}">${status.label}</span>
            </div>
            <p>${activity.descricao}</p>
            <div class="activity-metrics">
                <span>${activity.pontos || 0} pts</span>
                <span>${noteLabel}</span>
                <span>${activity.id_envio ? "Entrega registrada" : "Aguardando envio"}</span>
            </div>
            ${feedback}
            <div class="announcement-actions">
                <button class="comment-action-button student-activity-submit" type="button">${activity.id_envio ? "Atualizar entrega" : "Enviar atividade"}</button>
            </div>
        </article>
    `;
}

async function loadClassActivities(classId, audience) {
    const token = getAuthToken();
    const listElement = audience === "teacher"
        ? document.getElementById("teacherActivitiesList")
        : document.getElementById("studentActivitiesList");
    const summaryElement = audience === "teacher"
        ? document.getElementById("teacherActivitiesTabSummary")
        : document.getElementById("studentActivitiesTabSummary");

    if (!token || !classId || !listElement) {
        return;
    }

    try {
        const data = await fetchJson(`${API_BASE_URL}/atividades/minhas`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        const activities = (data.atividades || []).filter((atividade) => Number(atividade.id_turma) === Number(classId));

        if (audience === "teacher") {
            const totalPending = activities.reduce((sum, activity) => sum + Number(activity.total_pendentes || 0), 0);

            if (summaryElement) {
                summaryElement.textContent = activities.length > 0
                    ? `${activities.length} atividade${activities.length > 1 ? "s" : ""} publicadas e ${totalPending} envio${totalPending !== 1 ? "s" : ""} aguardando correcao`
                    : "Nenhuma atividade publicada para esta turma.";
            }

            listElement.innerHTML = activities.length > 0
                ? activities.map((activity) => renderTeacherActivityCard(activity)).join("")
                : '<p class="empty-state">Nenhuma atividade publicada para esta turma.</p>';

            activities.forEach((activity) => {
                const card = listElement.querySelector(`[data-activity-card="${activity.id_atividade}"]`);

                if (!card) {
                    return;
                }

                card.querySelector(".teacher-activity-edit")?.addEventListener("click", async () => {
                    const formValues = await showFormModal({
                        title: "Editar atividade",
                        description: "Atualize os dados, o prazo e a pontuacao desta entrega.",
                        submitLabel: "Salvar atividade",
                        icon: "\u{1F4DA}",
                        tone: "edit",
                        fields: [
                            { name: "titulo", label: "Titulo", value: activity.titulo || "", required: true },
                            {
                                name: "tipo_atividade",
                                label: "Tipo",
                                type: "custom-select",
                                optionsMarkup: `
                                    <option value="atividade"${activity.tipo_atividade === "atividade" ? " selected" : ""}>Atividade</option>
                                    <option value="prova"${activity.tipo_atividade === "prova" ? " selected" : ""}>Prova</option>
                                    <option value="trabalho"${activity.tipo_atividade === "trabalho" ? " selected" : ""}>Trabalho</option>
                                `,
                                required: true
                            },
                            { name: "descricao", label: "Descricao", type: "textarea", value: activity.descricao || "", required: true },
                            { name: "data_entrega", label: "Data de entrega", type: "datetime-local", value: formatDateTimeInputValue(activity.data_entrega), required: true },
                            { name: "pontos", label: "Pontos", type: "number", value: String(activity.pontos || 100), required: true },
                            {
                                name: "ativo",
                                label: "Status",
                                type: "custom-select",
                                optionsMarkup: `
                                    <option value="1"${Number(activity.ativo) === 1 ? " selected" : ""}>ativa</option>
                                    <option value="0"${Number(activity.ativo) === 0 ? " selected" : ""}>inativa</option>
                                `,
                                required: true
                            }
                        ]
                    });

                    if (!formValues) {
                        return;
                    }

                    try {
                        await fetchJson(`${API_BASE_URL}/atividades/${activity.id_atividade}`, {
                            method: "PUT",
                            headers: {
                                "Content-Type": "application/json",
                                Authorization: `Bearer ${token}`
                            },
                            body: JSON.stringify({
                                ...formValues,
                                pontos: Number(formValues.pontos),
                                ativo: Number(formValues.ativo) === 1
                            })
                        });
                        loadTeacherSummary();
                        loadClassActivities(classId, "teacher");
                    } catch (error) {
                        window.alert(error.message);
                    }
                });

                card.querySelector(".teacher-activity-delete")?.addEventListener("click", async () => {
                    const confirmed = await showConfirmModal({
                        title: "Apagar atividade",
                        message: "Isso remove a atividade e todos os envios vinculados a ela.",
                        confirmLabel: "Apagar atividade",
                        icon: "\u{1F4DA}",
                        tone: "danger"
                    });

                    if (!confirmed) {
                        return;
                    }

                    try {
                        await fetchJson(`${API_BASE_URL}/atividades/${activity.id_atividade}`, {
                            method: "DELETE",
                            headers: { Authorization: `Bearer ${token}` }
                        });
                        loadTeacherSummary();
                        loadClassActivities(classId, "teacher");
                    } catch (error) {
                        window.alert(error.message);
                    }
                });

                card.querySelector(".teacher-activity-submissions")?.addEventListener("click", async (event) => {
                    const container = card.querySelector("[data-submissions-container]");
                    const button = event.currentTarget;

                    if (!container) {
                        return;
                    }

                    if (container.dataset.loaded === "true") {
                        const shouldHide = !container.hidden;
                        container.hidden = shouldHide;
                        button.textContent = shouldHide ? "Ver envios" : "Ocultar envios";
                        return;
                    }

                    container.hidden = false;
                    container.innerHTML = '<p class="empty-state">Carregando envios...</p>';
                    button.textContent = "Ocultar envios";

                    try {
                        const submissionsData = await fetchJson(`${API_BASE_URL}/atividades/${activity.id_atividade}/envios`, {
                            headers: { Authorization: `Bearer ${token}` }
                        });
                        const submissions = submissionsData.envios || [];

                        container.dataset.loaded = "true";
                        container.innerHTML = submissions.length > 0
                            ? submissions.map((submission) => renderSubmissionCard(submission)).join("")
                            : '<p class="empty-state">Nenhum aluno enviou esta atividade ainda.</p>';

                        submissions.forEach((submission) => {
                            container.querySelector(`[data-submission-id="${submission.id_envio}"]`)?.addEventListener("click", async () => {
                                const formValues = await showFormModal({
                                    title: "Avaliar envio",
                                    description: `Registre nota e feedback para ${submission.aluno_nome}.`,
                                    submitLabel: "Salvar avaliacao",
                                    icon: "\u{1F3AF}",
                                    tone: "reward",
                                    fields: [
                                        { name: "nota", label: "Nota", type: "number", value: submission.nota != null ? String(submission.nota) : "", required: true },
                                        { name: "feedback_professor", label: "Feedback", type: "textarea", value: submission.feedback_professor || "", required: true }
                                    ]
                                });

                                if (!formValues) {
                                    return;
                                }

                                try {
                                    await fetchJson(`${API_BASE_URL}/atividades/${activity.id_atividade}/envios/${submission.id_envio}/avaliar`, {
                                        method: "PUT",
                                        headers: {
                                            "Content-Type": "application/json",
                                            Authorization: `Bearer ${token}`
                                        },
                                        body: JSON.stringify({
                                            nota: Number(formValues.nota),
                                            feedback_professor: formValues.feedback_professor
                                        })
                                    });
                                    loadTeacherSummary();
                                    loadClassActivities(classId, "teacher");
                                } catch (error) {
                                    window.alert(error.message);
                                }
                            });
                        });
                    } catch (error) {
                        container.innerHTML = `<p class="empty-state">${error.message}</p>`;
                    }
                });
            });

            return;
        }

        const pendingCount = activities.filter((activity) => {
            const status = getStudentActivityStatus(activity);
            return status.label === "Pendente" || status.label === "Em atraso";
        }).length;

        if (summaryElement) {
            summaryElement.textContent = activities.length > 0
                ? `${pendingCount} entrega${pendingCount !== 1 ? "s" : ""} em aberto em ${activities.length} atividade${activities.length > 1 ? "s" : ""}`
                : "Nenhuma atividade publicada para esta turma.";
        }

        listElement.innerHTML = activities.length > 0
            ? activities.map((activity) => renderStudentActivityCard(activity)).join("")
            : '<p class="empty-state">Nenhuma atividade, prova ou trabalho nesta turma ainda.</p>';

        activities.forEach((activity) => {
            listElement.querySelector(`[data-activity-card="${activity.id_atividade}"] .student-activity-submit`)?.addEventListener("click", async () => {
                const formValues = await showFormModal({
                    title: activity.id_envio ? "Atualizar entrega" : "Enviar atividade",
                    description: "Envie sua resposta em texto e, se precisar, adicione um link complementar.",
                    submitLabel: activity.id_envio ? "Atualizar entrega" : "Enviar atividade",
                    icon: "\u{1F4DD}",
                    tone: "edit",
                    fields: [
                        { name: "resposta_texto", label: "Resposta", type: "textarea", value: activity.resposta_texto || "", required: false },
                        { name: "arquivo_url", label: "Link de arquivo", value: activity.arquivo_url || "", required: false }
                    ]
                });

                if (!formValues || (!formValues.resposta_texto && !formValues.arquivo_url)) {
                    return;
                }

                try {
                    await fetchJson(`${API_BASE_URL}/atividades/${activity.id_atividade}/enviar`, {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json",
                            Authorization: `Bearer ${token}`
                        },
                        body: JSON.stringify(formValues)
                    });
                    loadStudentSummary();
                    loadClassActivities(classId, "student");
                } catch (error) {
                    window.alert(error.message);
                }
            });
        });
    } catch (error) {
        listElement.innerHTML = `<p class="empty-state">${error.message}</p>`;
        if (summaryElement) {
            summaryElement.textContent = "Não foi possível carregar as atividades desta turma.";
        }
    }
}

async function loadStudentExercisesList() {
    const token = getAuthToken();
    const list = document.getElementById("studentExerciseList");
    const disciplineFilter = document.getElementById("studentExerciseDisciplineFilter");
    const difficultyFilter = document.getElementById("studentExerciseDifficultyFilter");
    const practiceSummary = document.getElementById("studentPracticeSummary");

    if (!token || !list) {
        return;
    }

    try {
        const exercicios = cachedExercises.length > 0
            ? cachedExercises
            : (await fetchJson(`${API_BASE_URL}/exercicios`, { headers: { Authorization: `Bearer ${token}` } })).exercicios || [];

        cachedExercises = exercicios;

        if (exercicios.length === 0) {
            list.innerHTML = '<p class="empty-state">Nenhum exercicio disponivel.</p>';
            if (practiceSummary) {
                practiceSummary.textContent = "Nenhum exercicio disponivel no momento";
            }
            return;
        }

        const params = new URLSearchParams(window.location.search);
        const selectedDiscipline = params.get("disciplina") || "";
        const selectedDifficulty = params.get("dificuldade") || "";

        populateExerciseFilters(disciplineFilter, difficultyFilter, exercicios, selectedDiscipline, selectedDifficulty);

        const renderExercises = () => {
            const currentDiscipline = disciplineFilter?.value || "";
            const currentDifficulty = difficultyFilter?.value || "";
            const filtered = filterExercises(exercicios, currentDiscipline, currentDifficulty);
            const currentDisciplineLabel = currentDiscipline || "todas as disciplinas";

            if (practiceSummary) {
                practiceSummary.textContent = filtered.length > 0
                    ? `${filtered.length} exercicio${filtered.length > 1 ? "s" : ""} disponivel${filtered.length > 1 ? "is" : ""} em ${currentDisciplineLabel}`
                    : "Nenhum exercicio encontrado com o filtro selecionado";
            }

            list.innerHTML = filtered.length === 0
                ? '<p class="empty-state">Nenhum exercicio encontrado com esse filtro.</p>'
                : filtered.map((item) => `
                    <article class="student-practice-item course-item">
                        <div class="student-practice-copy">
                            <div class="student-practice-topline">
                                <h3>${item.disciplina}</h3>
                                <span class="student-practice-difficulty">${formatExerciseDifficultyLabel(item.nivel_dificuldade)}</span>
                            </div>
                            <p class="student-practice-lesson">${item.aula || "Aula sem titulo"}</p>
                            <p class="student-practice-statement">${truncateSummaryText(item.enunciado, 170)}</p>
                        </div>
                        <a class="progress-pill" href="${buildExercisePath(currentDiscipline || item.disciplina, currentDifficulty, item.id_exercicio)}">Resolver</a>
                    </article>
                `).join("");
        };

        renderExercises();
        if (disciplineFilter) {
            disciplineFilter.onchange = renderExercises;
        }
        if (difficultyFilter) {
            difficultyFilter.onchange = renderExercises;
        }
    } catch (error) {
        list.innerHTML = `<p class="empty-state">${error.message}</p>`;
        if (practiceSummary) {
            practiceSummary.textContent = "Nao foi possivel carregar os exercicios";
        }
    }
}

async function loadExercise() {
    const token = getAuthToken();
    const statementElement = document.getElementById("exerciseStatement");
    const exerciseForm = document.getElementById("exerciseForm");
    const exerciseBackLink = document.getElementById("exerciseBackLink");
    const exerciseContentBackLink = document.getElementById("exerciseContentBackLink");
    const nextExerciseButton = document.getElementById("nextExerciseButton");
    const exerciseTopNextButton = document.getElementById("exerciseTopNextButton");
    const previousExerciseButton = document.getElementById("previousExerciseButton");
    const exerciseProgressIndicator = document.getElementById("exerciseProgressIndicator");
    const exerciseTrackSummary = document.getElementById("exerciseTrackSummary");
    const exerciseTrackFill = document.getElementById("exerciseTrackFill");
    const exerciseTrackSteps = document.getElementById("exerciseTrackSteps");
    const exerciseSessionCurrent = document.getElementById("exerciseSessionCurrent");
    const exerciseSessionCompleted = document.getElementById("exerciseSessionCompleted");
    const exerciseSessionDiscipline = document.getElementById("exerciseSessionDiscipline");
    const exerciseSessionStatus = document.getElementById("exerciseSessionStatus");
    const exerciseSessionBackLink = document.getElementById("exerciseSessionBackLink");
    const exerciseSupportPanel = document.getElementById("exerciseSupportPanel");
    const exerciseBreadcrumb = document.getElementById("exerciseBreadcrumb");
    const exerciseCurrentLessonTitle = document.getElementById("exerciseCurrentLessonTitle");

    if (!token || !statementElement || !exerciseForm) {
        return;
    }

    try {
        const exercicios = cachedExercises.length > 0
            ? cachedExercises
            : (await fetchJson(`${API_BASE_URL}/exercicios`, { headers: { Authorization: `Bearer ${token}` } })).exercicios || [];

        cachedExercises = exercicios;

        if (exercicios.length === 0) {
            setMessage("exerciseMessage", "Nenhum exercicio cadastrado no momento.", true);
            return;
        }

        const params = new URLSearchParams(window.location.search);
        const requestedId = Number(params.get("id"));
        const selectedDisciplineParam = params.get("disciplina") || "";
        const selectedDifficulty = params.get("dificuldade") || "";

        const filteredByQuery = filterExercises(exercicios, selectedDisciplineParam, selectedDifficulty);
        let selected = filteredByQuery.find((item) => Number(item.id_exercicio) === requestedId)
            || filteredByQuery[0]
            || exercicios.find((item) => Number(item.id_exercicio) === requestedId)
            || exercicios[0];

        const disciplineContext = selectedDisciplineParam || selected?.disciplina || "";
        let selectedPool = filterExercises(exercicios, disciplineContext, selectedDifficulty);

        if (selectedPool.length === 0 && disciplineContext) {
            selectedPool = filterExercises(exercicios, disciplineContext, "");
        }

        if (selectedPool.length === 0 && selected?.disciplina) {
            selectedPool = exercicios.filter((item) => item.disciplina === selected.disciplina);
        }

        if (selectedPool.length === 0) {
            selectedPool = exercicios.slice();
        }

        selectedPool = selectedPool
            .slice()
            .sort((left, right) => {
                const moduleDiff = Number(left.id_modulo || 0) - Number(right.id_modulo || 0);
                if (moduleDiff !== 0) {
                    return moduleDiff;
                }

                const lessonDiff = Number(left.ordem_aula || 0) - Number(right.ordem_aula || 0);
                if (lessonDiff !== 0) {
                    return lessonDiff;
                }

                return Number(left.id_exercicio || 0) - Number(right.id_exercicio || 0);
            });

        selected = selectedPool.find((item) => Number(item.id_exercicio) === Number(selected.id_exercicio))
            || selectedPool.find((item) => Number(item.id_exercicio) === requestedId)
            || selectedPool[0];

        const selectedBackHref = selected?.id_disciplina
            ? buildDisciplinePath(selected.id_disciplina, selected.disciplina)
            : buildStudentExercisesPath(disciplineContext, selectedDifficulty);

        if (exerciseBackLink) {
            exerciseBackLink.href = selectedBackHref;
            exerciseBackLink.textContent = selected?.disciplina ? `Minha disciplina: ${selected.disciplina}` : "Exercicios";
        }

        if (exerciseContentBackLink) {
            exerciseContentBackLink.href = selectedBackHref;
        }

        const attemptsData = await fetchJson(`${API_BASE_URL}/exercicios/tentativas/minhas`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        const completedIds = new Set((attemptsData.tentativas || []).map((item) => Number(item.id_exercicio)));

        const data = await fetchJson(`${API_BASE_URL}/exercicios/${selected.id_exercicio}`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        const exercicio = data.exercicio;
        const currentIndex = selectedPool.findIndex((item) => Number(item.id_exercicio) === Number(exercicio.id_exercicio));
        const previousExercise = currentIndex > 0 ? selectedPool[currentIndex - 1] : null;
        const nextExercise = currentIndex >= 0 ? selectedPool[currentIndex + 1] : null;
        const completedCount = selectedPool.filter((item) => completedIds.has(Number(item.id_exercicio))).length;
        const trackPercent = selectedPool.length > 0 ? Math.round((completedCount / selectedPool.length) * 100) : 0;
        const exerciseProgressContext = {
            current: Math.max(currentIndex + 1, 1),
            total: selectedPool.length,
            completed: completedCount
        };
        const hasVideoLesson = String(exercicio.tipo_conteudo || "").toLowerCase() === "video" && String(exercicio.conteudo_url || "").trim().length > 0;

        exerciseForm.dataset.exerciseId = exercicio.id_exercicio;
        document.getElementById("exerciseStatement").textContent = exercicio.enunciado;
        document.getElementById("exerciseDiscipline").textContent = exercicio.disciplina;
        document.getElementById("exerciseLesson").textContent = exercicio.aula;
        document.getElementById("exerciseDifficulty").textContent = formatExerciseDifficultyLabel(exercicio.nivel_dificuldade);
        renderExerciseMedia(exercicio);

        if (exerciseCurrentLessonTitle) {
            const lessonLabel = exercicio.modulo
                ? `${exercicio.modulo} - ${exercicio.aula}`
                : exercicio.aula;
            exerciseCurrentLessonTitle.textContent = lessonLabel || "Aula sem titulo";
        }

        if (exerciseBreadcrumb) {
            const breadcrumbParts = [exercicio.disciplina, exercicio.modulo, exercicio.aula].filter(Boolean);
            exerciseBreadcrumb.textContent = breadcrumbParts.join(" > ") || "Disciplina > Modulo > Aula";
        }

        if (exerciseSessionCurrent) {
            exerciseSessionCurrent.textContent = `${Math.max(currentIndex + 1, 1)} de ${selectedPool.length}`;
        }
        if (exerciseSessionCompleted) {
            exerciseSessionCompleted.textContent = `${completedCount} de ${selectedPool.length}`;
        }
        if (exerciseSessionDiscipline) {
            exerciseSessionDiscipline.textContent = exercicio.disciplina || "-";
        }
        if (exerciseSessionStatus) {
            exerciseSessionStatus.textContent = hasVideoLesson ? "Aula com video" : "Pratica ativa";
        }
        if (exerciseSessionBackLink) {
            exerciseSessionBackLink.href = selectedBackHref;
        }

        const supportMeta = document.getElementById("exerciseSupportMeta");
        if (supportMeta) {
            supportMeta.textContent = `Voce esta em ${completedCount} de ${selectedPool.length} questoes concluidas nesta trilha.`;
        }
        if (exerciseSupportPanel) {
            exerciseSupportPanel.open = false;
        }

        const feedbackCard = document.getElementById("exerciseFeedback");
        const feedbackStatus = document.getElementById("exerciseFeedbackStatus");
        if (feedbackCard) {
            feedbackCard.classList.remove("is-correct", "is-incorrect");
        }
        if (feedbackStatus) {
            feedbackStatus.textContent = "Pronto para corrigir";
        }

        renderExerciseAssistant(exercicio);
        renderExerciseGuidance(exercicio, exerciseProgressContext);
        renderExerciseResolution(exercicio, null, exerciseProgressContext);

        if (exerciseTrackSummary) {
            exerciseTrackSummary.textContent = `${completedCount} de ${selectedPool.length} concluidas`;
        }

        if (exerciseTrackFill) {
            exerciseTrackFill.style.width = `${trackPercent}%`;
        }

        if (exerciseTrackSteps) {
            const disciplineForLinks = disciplineContext || exercicio.disciplina || "";
            exerciseTrackSteps.innerHTML = selectedPool.map((item, index) => {
                const statusClass = Number(item.id_exercicio) === Number(exercicio.id_exercicio)
                    ? "current"
                    : completedIds.has(Number(item.id_exercicio))
                        ? "done"
                        : "pending";
                const statusLabel = statusClass === "current"
                    ? "Atual"
                    : statusClass === "done"
                        ? "Concluida"
                        : "Pendente";
                const stepParams = new URLSearchParams({ id: String(item.id_exercicio) });

                if (disciplineForLinks) {
                    stepParams.set("disciplina", disciplineForLinks);
                }

                if (selectedDifficulty) {
                    stepParams.set("dificuldade", selectedDifficulty);
                }

                const stepTitle = truncateSummaryText(item.aula || `Atividade ${index + 1}`, 56);
                const stepMeta = item.modulo || item.disciplina || "Disciplina";

                return `
                    <a class="exercise-track-step ${statusClass}" href="${buildPagePath("exercicio.html")}?${stepParams.toString()}">
                        <span class="exercise-track-step-index">${String(index + 1).padStart(2, "0")}</span>
                        <span class="exercise-track-step-copy">
                            <strong>${escapeHtml(stepTitle)}</strong>
                            <small>${escapeHtml(stepMeta)}</small>
                        </span>
                        <span class="exercise-track-step-badge">${statusLabel}</span>
                    </a>
                `;
            }).join("");
        }

        if (exerciseProgressIndicator) {
            exerciseProgressIndicator.textContent = `Questao ${Math.max(currentIndex + 1, 1)} de ${selectedPool.length}`;
        }

        if (previousExerciseButton) {
            if (previousExercise) {
                const previousParams = new URLSearchParams({ id: String(previousExercise.id_exercicio) });
                if (disciplineContext || exercicio.disciplina) {
                    previousParams.set("disciplina", disciplineContext || exercicio.disciplina);
                }
                if (selectedDifficulty) {
                    previousParams.set("dificuldade", selectedDifficulty);
                }
                previousExerciseButton.href = `${buildPagePath("exercicio.html")}?${previousParams.toString()}`;
                previousExerciseButton.classList.remove("is-hidden");
            } else {
                previousExerciseButton.classList.add("is-hidden");
            }
        }

        if (nextExerciseButton) {
            if (nextExercise) {
                const nextParams = new URLSearchParams({ id: String(nextExercise.id_exercicio) });
                if (disciplineContext || exercicio.disciplina) {
                    nextParams.set("disciplina", disciplineContext || exercicio.disciplina);
                }
                if (selectedDifficulty) {
                    nextParams.set("dificuldade", selectedDifficulty);
                }
                nextExerciseButton.href = `${buildPagePath("exercicio.html")}?${nextParams.toString()}`;
                nextExerciseButton.textContent = "Proxima atividade";
                nextExerciseButton.classList.remove("is-hidden");
                if (exerciseTopNextButton) {
                    exerciseTopNextButton.href = nextExerciseButton.href;
                    exerciseTopNextButton.classList.remove("is-hidden");
                }
            } else {
                nextExerciseButton.classList.add("is-hidden");
                if (exerciseTopNextButton) {
                    exerciseTopNextButton.classList.add("is-hidden");
                }
            }
        }
    } catch (error) {
        setMessage("exerciseMessage", error.message, true);
    }
}

async function loadAttempts() {
    const token = getAuthToken();
    const attemptList = document.getElementById("attemptList");

    if (!token || !attemptList) {
        return;
    }

    try {
        const data = await fetchJson(`${API_BASE_URL}/exercicios/tentativas/minhas`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        const tentativas = data.tentativas || [];

        attemptList.innerHTML = tentativas.length === 0
            ? '<p class="empty-state">Nenhuma tentativa registrada ainda.</p>'
            : tentativas.map((tentativa) => `
                <div class="attempt-item">
                    <div class="attempt-topline">
                        <strong>${tentativa.disciplina}</strong>
                        <span>${tentativa.acertou ? "Acertou" : "Revisar"}</span>
                    </div>
                    <p>${tentativa.enunciado}</p>
                    <p><strong>Resposta:</strong> ${tentativa.resposta_enviada}</p>
                    <p><strong>Nota:</strong> ${tentativa.nota}</p>
                    <p>${tentativa.feedback_ia}</p>
                </div>
            `).join("");
    } catch (error) {
        attemptList.innerHTML = `<p class="empty-state">${error.message}</p>`;
    }
}

function renderCommunityMemberCard(member) {
    const badges = getProfileBadges(member);
    const isLeader = Number(member.posicao) === 1;
    const loggedUser = getLoggedUser();
    const isCurrentUser = loggedUser && Number(member.id) === Number(loggedUser.id);

    const avatarStyle = member.fotoPerfil ? `style="background-image:url('${member.fotoPerfil}');"` : "";
    const avatarClass = member.fotoPerfil ? "member-avatar has-photo" : "member-avatar";
    const avatarLabel = member.fotoPerfil ? "" : getUserInitial(member.nome);

    return `
        <a class="member-card-link" href="${buildPagePath("perfil-p?blico.html")}?id=${member.id}">
        <article class="member-card ${isLeader ? "is-leader" : ""} ${isCurrentUser ? "is-current-user" : ""}">
            <div class="member-card-header">
                <div class="${avatarClass}" ${avatarStyle}>${avatarLabel}</div>
                    <div>
                        <h3>${member.posicao ? `#${member.posicao} ${member.nome}` : member.nome}</h3>
                    ${isLeader ? '<span class="leader-badge">\u{1F3C6} Lider da turma</span>' : ""}
                    ${isCurrentUser ? '<span class="leader-badge current-user-badge">\u{1F4CD} Você</span>' : ""}
                        <p>${member.bio || "Perfil sem bio cadastrada."}</p>
                    </div>
                </div>
            <div class="badge-row">
                ${badges.map((badge) => `<span class="badge-chip">${badge}</span>`).join("")}
            </div>
            <div class="member-stats">
                <span>${member.pontos} pts</span>
                <span>Nivel ${member.nivel}</span>
                <span>${member.sequência} dias</span>
                <span>${member.mediaAcertos}% acertos</span>
            </div>
        </article>
        </a>
    `;
}

function renderCompactRankingItem(member) {
    const isLeader = Number(member.posicao) === 1;
    const isSecond = Number(member.posicao) === 2;
    const isThird = Number(member.posicao) === 3;
    const loggedUser = getLoggedUser();
    const isCurrentUser = loggedUser && Number(member.id) === Number(loggedUser.id);
    const avatarStyle = member.fotoPerfil ? `style="background-image:url('${member.fotoPerfil}');"` : "";
    const avatarClass = member.fotoPerfil ? "member-avatar has-photo compact" : "member-avatar compact";
    const avatarLabel = member.fotoPerfil ? "" : getUserInitial(member.nome);
    const podiumClass = isLeader ? "is-top-1" : isSecond ? "is-top-2" : isThird ? "is-top-3" : "";
    const podiumLabel = isLeader ? "\u{1F947} Ouro" : isSecond ? "\u{1F948} Prata" : isThird ? "\u{1F949} Bronze" : "";
    const podiumBadgeClass = isLeader ? "is-gold" : isSecond ? "is-silver" : isThird ? "is-bronze" : "";

    return `
        <a class="ranking-row ${isLeader ? "is-leader" : ""} ${isCurrentUser ? "is-current-user" : ""} ${podiumClass}" href="${buildPagePath("perfil-p?blico.html")}?id=${member.id}">
            <div class="ranking-row-main">
                <span class="ranking-row-position">#${member.posicao}</span>
                <div class="${avatarClass}" ${avatarStyle}>${avatarLabel}</div>
                <div class="ranking-row-copy">
                    <strong>${member.nome}</strong>
                    ${podiumLabel ? `<small class="ranking-podium-badge ${podiumBadgeClass}">${podiumLabel}</small>` : ""}
                    <span>${isLeader ? "\u{1F3C6} Lider da turma" : isCurrentUser ? "\u{1F4CD} Você" : `${member.mediaAcertos}% de acertos`}</span>
                </div>
            </div>
            <div class="ranking-row-metrics">
                <span>${member.pontos} pts</span>
                <span>Nivel ${member.nivel}</span>
                <span>${member.sequência} dias</span>
            </div>
        </a>
    `;
}

function renderCompactRankingList(members, containerId, emptyMessage, countTargetId = "") {
    if (!members.length) {
        return `<p class="empty-state">${emptyMessage}</p>`;
    }

    const limit = 5;
    const hiddenCount = Math.max(0, members.length - limit);
    const visibleMembers = members.slice(0, limit);
    const hiddenMembers = members.slice(limit);

    return `
        <div class="ranking-list" data-ranking-container="${containerId}">
            ${visibleMembers.map((member) => renderCompactRankingItem(member)).join("")}
            ${hiddenMembers.length > 0 ? `
                <div class="ranking-list-extra is-hidden" data-ranking-extra="${containerId}">
                    ${hiddenMembers.map((member) => renderCompactRankingItem(member)).join("")}
                </div>
                <button class="class-code-button ranking-toggle-button" type="button" data-ranking-toggle="${containerId}" data-count-target="${countTargetId}" data-total-items="${members.length}" data-expanded="false">
                    Ver mais ${hiddenCount}
                </button>
            ` : ""}
        </div>
    `;
}

function bindRankingToggles(scope = document) {
    scope.querySelectorAll(".ranking-toggle-button").forEach((button) => {
        button.addEventListener("click", () => {
            const targetId = button.dataset.rankingToggle;
            const extra = scope.querySelector(`[data-ranking-extra="${targetId}"]`);

            if (!extra) {
                return;
            }

            const expanded = button.dataset.expanded === "true";
            extra.classList.toggle("is-hidden", expanded);
            button.dataset.expanded = expanded ? "false" : "true";
            button.textContent = expanded
                ? `Ver mais ${extra.children.length}`
                : "Mostrar menos";

            const countTargetId = button.dataset.countTarget;
            const totalItems = Number(button.dataset.totalItems || 0);
            if (countTargetId && totalItems) {
                updateRankingCountLabel(countTargetId, Array.from({ length: totalItems }), !expanded);
            }
        });
    });
}

function updateRankingCountLabel(elementId, members, expanded = false) {
    const label = document.getElementById(elementId);

    if (!label) {
        return;
    }

    if (!members.length) {
        label.textContent = "Ainda sem alunos no ranking";
        return;
    }

    const visibleCount = expanded ? members.length : Math.min(members.length, 5);
    label.textContent = `Mostrando top ${visibleCount} de ${members.length} alunos`;
}

function renderClassmatesList(members, searchTerm = "") {
    const normalized = searchTerm.trim().toLowerCase();
    const filteredMembers = members.filter((member) => member.nome.toLowerCase().includes(normalized));

    if (!filteredMembers.length) {
        return '<p class="empty-state">Nenhum colega encontrado com esse nome.</p>';
    }

    const limit = 8;
    const visibleMembers = filteredMembers.slice(0, limit);
    const hiddenMembers = filteredMembers.slice(limit);

    return `
        <div class="classmates-list">
            ${visibleMembers.map((member) => renderCommunityMemberCard(member)).join("")}
            ${hiddenMembers.length > 0 ? `
                <div class="classmates-list-extra is-hidden" data-classmates-extra="student">
                    ${hiddenMembers.map((member) => renderCommunityMemberCard(member)).join("")}
                </div>
                <button class="class-code-button classmates-toggle-button" type="button" data-classmates-toggle="student" data-expanded="false">
                    Ver mais ${hiddenMembers.length}
                </button>
            ` : ""}
        </div>
    `;
}

function bindClassmatesControls(container, members) {
    const searchInput = document.getElementById("studentClassmatesSearch");
    const countLabel = document.getElementById("studentClassmatesCount");

    if (!container) {
        return;
    }

    const render = () => {
        const searchTerm = searchInput?.value || "";
        const normalized = searchTerm.trim().toLowerCase();
        const filteredMembers = members.filter((member) => member.nome.toLowerCase().includes(normalized));
        const visibleCount = Math.min(filteredMembers.length, 8);

        if (countLabel) {
            if (!filteredMembers.length) {
                countLabel.textContent = "Nenhum colega encontrado";
            } else if (searchTerm.trim()) {
                countLabel.textContent = `Mostrando ${visibleCount} de ${filteredMembers.length} colegas encontrados`;
            } else {
                countLabel.textContent = `Mostrando ${visibleCount} de ${members.length} colegas`;
            }
        }

        container.innerHTML = renderClassmatesList(members, searchTerm);

        const toggleButton = container.querySelector(".classmates-toggle-button");
        if (toggleButton) {
            toggleButton.addEventListener("click", () => {
                const extra = container.querySelector('[data-classmates-extra="student"]');
                if (!extra) {
                    return;
                }

                const expanded = toggleButton.dataset.expanded === "true";
                extra.classList.toggle("is-hidden", expanded);
                toggleButton.dataset.expanded = expanded ? "false" : "true";
                toggleButton.textContent = expanded ? `Ver mais ${extra.children.length}` : "Mostrar menos";
                if (countLabel) {
                    const totalVisible = expanded ? visibleCount : filteredMembers.length;
                    countLabel.textContent = searchTerm.trim()
                        ? `Mostrando ${totalVisible} de ${filteredMembers.length} colegas encontrados`
                        : `Mostrando ${totalVisible} de ${members.length} colegas`;
                }
            });
        }
    };

    if (searchInput) {
        searchInput.oninput = render;
    }

    render();
}

function renderAnnouncementCard(aviso, canComment = true) {
    return `
        <div class="attempt-item">
            <div class="attempt-topline">
                <strong>${aviso.titulo}</strong>
                <span>${aviso.autor_nome}</span>
            </div>
            <p>${aviso.mensagem}</p>
            <p>${new Date(aviso.data_criacao).toLocaleDateString("pt-BR")}</p>
            ${aviso.pode_editar ? `
                <div class="announcement-actions">
                    <button class="comment-action-button announcement-edit-button" data-aviso-id="${aviso.id_aviso}" data-aviso-title="${aviso.titulo}" data-aviso-message="${aviso.mensagem}" type="button">Editar aviso</button>
                    <button class="comment-action-button is-danger announcement-delete-button" data-aviso-id="${aviso.id_aviso}" type="button">Apagar aviso</button>
                </div>
            ` : ""}
            <div class="comment-list">
                ${(aviso.comentarios || []).map((comentario) => `
                    <div class="comment-item">
                        <div class="comment-item-topline">
                            <strong>${comentario.autor_nome}</strong>
                            ${(comentario.pode_editar || comentario.pode_apagar) ? `
                                <div class="comment-actions">
                                    ${comentario.pode_editar ? `<button class="comment-action-button comment-edit-button" data-aviso-id="${aviso.id_aviso}" data-comentario-id="${comentario.id_comentario}" data-comentario-texto="${comentario.comentario}" type="button">Editar</button>` : ""}
                                    ${comentario.pode_apagar ? `<button class="comment-action-button is-danger comment-delete-button" data-aviso-id="${aviso.id_aviso}" data-comentario-id="${comentario.id_comentario}" type="button">Apagar</button>` : ""}
                                </div>
                            ` : ""}
                        </div>
                        <p>${comentario.comentario}</p>
                    </div>
                `).join("")}
            </div>
            ${canComment ? `
                <form class="comment-form" data-aviso-id="${aviso.id_aviso}">
                    <input name="comentario" type="text" placeholder="Escreva um comentario para a turma" required>
                    <button type="submit" class="auth-submit">Comentar</button>
                </form>
            ` : ""}
        </div>
    `;
}

function bindHomeFeatureLinks() {
    const user = getLoggedUser();
    const featureCards = document.querySelectorAll("#homeFeaturesGrid .feature-card");

    if (!user || featureCards.length === 0) {
        return;
    }

    const targetLinks = user.perfil === "aluno"
        ? [buildPagePath("exercicio.html"), `${buildPagePath("aluno.html")}#exercicios`, buildPagePath("turmas-aluno.html")]
        : user.perfil === "professor"
            ? [buildPagePath("professor.html"), buildPagePath("turmas-professor.html"), buildPagePath("professor.html")]
            : [buildPagePath("administrador.html"), buildPagePath("administrador.html"), buildPagePath("administrador.html")];

    featureCards.forEach((card, index) => {
        card.classList.add("feature-card-action");
        card.tabIndex = 0;
        const target = targetLinks[index] || getDashboardPathByRole(user.perfil);
        card.onclick = () => {
            window.location.href = target;
        };
        card.onkeydown = (event) => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                window.location.href = target;
            }
        };
    });
}

function renderChallengeCard(desafio, canComplete = false) {
    if (!desafio) {
        return '<p class="empty-state">Nenhum desafio ativo nesta turma.</p>';
    }

    return `
        <div class="attempt-item">
            <div class="attempt-topline">
                <strong>${desafio.titulo}</strong>
                <span>${desafio.pontos_bonus} pts bônus</span>
            </div>
            <p>${desafio.descricao}</p>
            ${canComplete
                ? `<button class="auth-submit" id="completeChallengeButton" type="button" ${Number(desafio.concluido) === 1 ? "disabled" : ""}>${Number(desafio.concluido) === 1 ? "Desafio concluido" : "Marcar como concluido"}</button>`
                : `<div class="announcement-actions">
                    <button class="comment-action-button challenge-edit-button" data-challenge-id="${desafio.id_desafio}" type="button">Editar desafio</button>
                    <button class="comment-action-button is-danger challenge-delete-button" data-challenge-id="${desafio.id_desafio}" type="button">Apagar desafio</button>
                </div>`}
        </div>
    `;
}

async function loadTeacherClasses() {
    const token = getAuthToken();
    const classList = document.getElementById("teacherClassList");
    const classSelect = document.getElementById("teacherClassSelect");
    const classSearch = document.getElementById("teacherClassSearch");
    const announcementClassSelect = document.getElementById("teacherAnnouncementClass");
    const challengeClassSelect = document.getElementById("teacherChallengeClass");
    const activityClassSelect = document.getElementById("teacherActivityClass");

    if (!token || document.body.dataset.pageRole !== "professor" || (!classList && !classSelect)) {
        return;
    }

    try {
        const data = await fetchJson(`${API_BASE_URL}/turmas/minhas`, {
            headers: { Authorization: `Bearer ${token}` }
        });

        const turmas = data.turmas || [];

        if (classSelect) {
            classSelect.innerHTML = '<option value="">Selecione uma turma</option>' +
                turmas.map((turma) => `<option value="${turma.id_turma}">${turma.nome_turma} - ${turma.codigo_entrada}</option>`).join("");

            if (announcementClassSelect) {
                announcementClassSelect.innerHTML = classSelect.innerHTML;
            }
            if (challengeClassSelect) {
                challengeClassSelect.innerHTML = classSelect.innerHTML;
            }
            if (activityClassSelect) {
                activityClassSelect.innerHTML = classSelect.innerHTML;
            }

            if (turmas[0]) {
                classSelect.value = String(turmas[0].id_turma);
                if (announcementClassSelect) {
                    announcementClassSelect.value = String(turmas[0].id_turma);
                }
                if (challengeClassSelect) {
                    challengeClassSelect.value = String(turmas[0].id_turma);
                }
                if (activityClassSelect) {
                    activityClassSelect.value = String(turmas[0].id_turma);
                }
                await loadClassCommunity(turmas[0].id_turma, "teacher");
                await loadClassAnnouncements(turmas[0].id_turma, "teacher");
                await loadClassChallenge(turmas[0].id_turma, "teacher");
                await loadClassActivities(turmas[0].id_turma, "teacher");
            }
        }

        bindClassPicker({
            audience: "teacher",
            items: turmas,
            listElement: classList,
            selectElement: classSelect,
            searchElement: classSearch,
            announcementSelect: announcementClassSelect,
            challengeSelect: challengeClassSelect,
            activitySelect: activityClassSelect
        });
    } catch (error) {
        if (classList) {
            classList.innerHTML = `<p class="empty-state">${error.message}</p>`;
        }
    }
}

async function loadStudentClasses() {
    const token = getAuthToken();
    const classList = document.getElementById("studentClassList");
    const classSelect = document.getElementById("studentClassSelect");
    const classSearch = document.getElementById("studentClassSearch");

    if (!token || document.body.dataset.pageRole !== "aluno" || (!classList && !classSelect)) {
        return;
    }

    try {
        const data = await fetchJson(`${API_BASE_URL}/turmas/minhas`, {
            headers: { Authorization: `Bearer ${token}` }
        });

        const turmas = data.turmas || [];

        if (classSelect) {
            classSelect.innerHTML = '<option value="">Selecione uma turma</option>' +
                turmas.map((turma) => `<option value="${turma.id_turma}">${turma.nome_turma} - ${turma.professor_nome}</option>`).join("");

            if (turmas[0]) {
                classSelect.value = String(turmas[0].id_turma);
                await loadClassCommunity(turmas[0].id_turma, "student");
                await loadClassAnnouncements(turmas[0].id_turma, "student");
                await loadClassChallenge(turmas[0].id_turma, "student");
                await loadClassActivities(turmas[0].id_turma, "student");
            }
        }

        bindClassPicker({
            audience: "student",
            items: turmas,
            listElement: classList,
            selectElement: classSelect,
            searchElement: classSearch
        });
    } catch (error) {
        if (classList) {
            classList.innerHTML = `<p class="empty-state">${error.message}</p>`;
        }
    }
}

async function loadClassCommunity(classId, audience) {
    const token = getAuthToken();

    if (!token || !classId) {
        return;
    }

    try {
        const data = await fetchJson(`${API_BASE_URL}/turmas/${classId}/comunidade`, {
            headers: { Authorization: `Bearer ${token}` }
        });

        const rankingSemanal = data.rankingSemanal || [];
        const rankingGeral = data.rankingGeral || [];
        const colleagues = data.colegas || [];
        const turma = data.turma || null;
        const desafioAtivo = data.desafioAtivo || null;
        const weeklyTarget = audience === "teacher"
            ? document.getElementById("teacherWeeklyRankingList")
            : document.getElementById("studentWeeklyRankingList");
        const overallTarget = audience === "teacher"
            ? document.getElementById("teacherOverallRankingList")
            : document.getElementById("studentOverallRankingList");
        const classmatesTarget = document.getElementById("studentClassmatesList");
        const inviteTarget = document.getElementById("teacherInviteLinkText");

        if (weeklyTarget) {
            weeklyTarget.innerHTML = rankingSemanal.length > 0
                ? renderCompactRankingList(
                    rankingSemanal,
                    `${audience}-weekly`,
                    "Ainda não há alunos nessa turma.",
                    audience === "teacher" ? "teacherWeeklyRankingCount" : "studentWeeklyRankingCount"
                )
                : '<p class="empty-state">Ainda não há alunos nessa turma.</p>';
            updateRankingCountLabel(
                audience === "teacher" ? "teacherWeeklyRankingCount" : "studentWeeklyRankingCount",
                rankingSemanal
            );
        }

        if (overallTarget) {
            overallTarget.innerHTML = rankingGeral.length > 0
                ? renderCompactRankingList(
                    rankingGeral,
                    `${audience}-overall`,
                    "Ainda não há alunos nessa turma.",
                    audience === "teacher" ? "teacherOverallRankingCount" : "studentOverallRankingCount"
                )
                : '<p class="empty-state">Ainda não há alunos nessa turma.</p>';
            updateRankingCountLabel(
                audience === "teacher" ? "teacherOverallRankingCount" : "studentOverallRankingCount",
                rankingGeral
            );
        }

        if (classmatesTarget && audience === "student") {
            if (colleagues.length > 0) {
                bindClassmatesControls(classmatesTarget, colleagues);
            } else {
                classmatesTarget.innerHTML = '<p class="empty-state">Ainda não há colegas cadastrados.</p>';
            }
        }

        if (weeklyTarget) {
            bindRankingToggles(weeklyTarget);
        }
        if (overallTarget) {
            bindRankingToggles(overallTarget);
        }

        if (inviteTarget && audience === "teacher" && turma) {
            const inviteLinkUrl = new URL(normalizeAppLink("turmas-aluno.html"), window.location.href);
            inviteLinkUrl.searchParams.set("codigo", turma.codigo_entrada || "");
            const inviteLink = inviteLinkUrl.toString();
            inviteTarget.textContent = `Convite pronto para ${turma.nome_turma}. Clique no botao acima para ver o codigo e o link.`;
        }

        updateClassOverview(audience, turma, rankingGeral, desafioAtivo);
    } catch (error) {
        const weeklyTarget = audience === "teacher" ? document.getElementById("teacherWeeklyRankingList") : document.getElementById("studentWeeklyRankingList");
        const overallTarget = audience === "teacher" ? document.getElementById("teacherOverallRankingList") : document.getElementById("studentOverallRankingList");
        if (weeklyTarget) {
            weeklyTarget.innerHTML = `<p class="empty-state">${error.message}</p>`;
        }
        if (overallTarget) {
            overallTarget.innerHTML = `<p class="empty-state">${error.message}</p>`;
        }
        updateClassOverview(audience, null, [], null);
    }
}

async function loadClassAnnouncements(classId, audience) {
    const token = getAuthToken();

    if (!token || !classId) {
        return;
    }

    const target = audience === "teacher"
        ? document.getElementById("teacherAnnouncementList")
        : document.getElementById("studentAnnouncementList");

    if (!target) {
        return;
    }

    try {
        const data = await fetchJson(`${API_BASE_URL}/turmas/${classId}/avisos`, {
            headers: { Authorization: `Bearer ${token}` }
        });

        const avisos = data.avisos || [];
        const currentOverview = audience === "teacher"
            ? document.getElementById("teacherClassOverview")
            : document.getElementById("studentClassOverview");

        if (currentOverview) {
            const muralCard = currentOverview.lastElementChild;
            if (muralCard) {
                muralCard.innerHTML = `
                    <span>Mensagens</span>
                    <strong>${avisos.length} ${avisos.length === 1 ? "mensagem" : "mensagens"}</strong>
                    <small>${avisos.length > 0 ? "Avisos publicados para a turma" : "Nenhum aviso publicado"}</small>
                `;
            }
        }

        target.innerHTML = avisos.length > 0
            ? avisos.map((aviso) => renderAnnouncementCard(aviso, true)).join("")
            : '<p class="empty-state">Nenhum aviso publicado ainda.</p>';

        target.querySelectorAll(".comment-form").forEach((form) => {
            form.addEventListener("submit", async (event) => {
                event.preventDefault();
                const avisoId = form.dataset.avisoId;
                const input = form.querySelector("input[name='comentario']");
                try {
                    await fetchJson(`${API_BASE_URL}/turmas/${classId}/avisos/${avisoId}/comentarios`, {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json",
                            Authorization: `Bearer ${token}`
                        },
                        body: JSON.stringify({ comentario: input.value })
                    });
                    loadClassAnnouncements(classId, audience);
                } catch (error) {
                    input.value = error.message;
                }
            });
        });

        target.querySelectorAll(".announcement-edit-button").forEach((button) => {
            button.addEventListener("click", async () => {
                const avisoId = Number(button.dataset.avisoId);
                const currentTitle = button.dataset.avisoTitle || "";
                const currentMessage = button.dataset.avisoMessage || "";
                const formValues = await showFormModal({
                    title: "Editar aviso",
                    description: "Ajuste o titulo e a mensagem do aviso para a turma.",
                    submitLabel: "Salvar aviso",
                    icon: "\u{1F4E3}",
                    tone: "edit",
                    fields: [
                        { name: "titulo", label: "Titulo", value: currentTitle, required: true },
                        { name: "mensagem", label: "Mensagem", type: "textarea", value: currentMessage, required: true }
                    ]
                });

                if (!formValues) {
                    return;
                }

                try {
                    await fetchJson(`${API_BASE_URL}/turmas/${classId}/avisos/${avisoId}`, {
                        method: "PUT",
                        headers: {
                            "Content-Type": "application/json",
                            Authorization: `Bearer ${token}`
                        },
                        body: JSON.stringify(formValues)
                    });
                    loadClassAnnouncements(classId, audience);
                } catch (error) {
                    window.alert(error.message);
                }
            });
        });

        target.querySelectorAll(".announcement-delete-button").forEach((button) => {
            button.addEventListener("click", async () => {
                const avisoId = Number(button.dataset.avisoId);
                const confirmed = await showConfirmModal({
                    title: "Apagar aviso",
                    message: "Isso remove o aviso e todos os comentarios ligados a ele.",
                    confirmLabel: "Apagar aviso",
                    icon: "\u{1F4E3}",
                    tone: "danger"
                });

                if (!confirmed) {
                    return;
                }

                try {
                    await fetchJson(`${API_BASE_URL}/turmas/${classId}/avisos/${avisoId}`, {
                        method: "DELETE",
                        headers: { Authorization: `Bearer ${token}` }
                    });
                    loadClassAnnouncements(classId, audience);
                } catch (error) {
                    window.alert(error.message);
                }
            });
        });

        target.querySelectorAll(".comment-edit-button").forEach((button) => {
            button.addEventListener("click", async () => {
                const avisoId = Number(button.dataset.avisoId);
                const comentarioId = Number(button.dataset.comentarioId);
                const textoAtual = button.dataset.comentarioTexto || "";
                const formValues = await showFormModal({
                    title: "Editar comentario",
                    description: "Atualize seu comentario para a turma.",
                    submitLabel: "Salvar comentario",
                    icon: "\u{1F4AC}",
                    tone: "edit",
                    fields: [
                        { name: "comentario", label: "Comentario", type: "textarea", value: textoAtual, required: true }
                    ]
                });

                if (!formValues) {
                    return;
                }

                try {
                    await fetchJson(`${API_BASE_URL}/turmas/${classId}/avisos/${avisoId}/comentarios/${comentarioId}`, {
                        method: "PUT",
                        headers: {
                            "Content-Type": "application/json",
                            Authorization: `Bearer ${token}`
                        },
                        body: JSON.stringify(formValues)
                    });
                    loadClassAnnouncements(classId, audience);
                } catch (error) {
                    window.alert(error.message);
                }
            });
        });

        target.querySelectorAll(".comment-delete-button").forEach((button) => {
            button.addEventListener("click", async () => {
                const avisoId = Number(button.dataset.avisoId);
                const comentarioId = Number(button.dataset.comentarioId);
                const confirmed = await showConfirmModal({
                    title: "Apagar comentario",
                    message: "Esse comentario sera removido da conversa da turma.",
                    confirmLabel: "Apagar comentario",
                    icon: "\u{1F4AC}",
                    tone: "danger"
                });

                if (!confirmed) {
                    return;
                }

                try {
                    await fetchJson(`${API_BASE_URL}/turmas/${classId}/avisos/${avisoId}/comentarios/${comentarioId}`, {
                        method: "DELETE",
                        headers: { Authorization: `Bearer ${token}` }
                    });
                    loadClassAnnouncements(classId, audience);
                } catch (error) {
                    window.alert(error.message);
                }
            });
        });
    } catch (error) {
        target.innerHTML = `<p class="empty-state">${error.message}</p>`;
        const currentOverview = audience === "teacher"
            ? document.getElementById("teacherClassOverview")
            : document.getElementById("studentClassOverview");
        if (currentOverview?.lastElementChild) {
            currentOverview.lastElementChild.innerHTML = `
                <span>Mensagens</span>
                <strong>--</strong>
                <small>Erro ao carregar avisos</small>
            `;
        }
    }
}

async function loadClassChallenge(classId, audience) {
    const token = getAuthToken();
    const target = audience === "teacher"
        ? document.getElementById("teacherChallengeCard")
        : document.getElementById("studentChallengeCard");

    if (!token || !target) {
        return;
    }

    try {
        const data = await fetchJson(`${API_BASE_URL}/turmas/${classId}/comunidade`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        const desafio = data.desafioAtivo || null;
        target.innerHTML = renderChallengeCard(desafio, audience === "student");

        if (audience === "student" && desafio && Number(desafio.concluido) !== 1) {
            const completeButton = document.getElementById("completeChallengeButton");
            if (completeButton) {
                completeButton.onclick = async () => {
                    try {
                        const result = await fetchJson(`${API_BASE_URL}/turmas/${classId}/desafio/concluir`, {
                            method: "POST",
                            headers: { Authorization: `Bearer ${token}` }
                        });
                        target.innerHTML = `<p class="form-message">${result.message}</p>`;
                        loadStudentClasses();
                    } catch (error) {
                        target.innerHTML = `<p class="empty-state">${error.message}</p>`;
                    }
                };
            }
        }

        if (audience === "teacher" && desafio) {
            const editButton = target.querySelector(".challenge-edit-button");
            const deleteButton = target.querySelector(".challenge-delete-button");

            if (editButton) {
                editButton.addEventListener("click", async () => {
                    const formValues = await showFormModal({
                        title: "Editar desafio",
                        description: "Atualize o desafio ativo da turma.",
                        submitLabel: "Salvar desafio",
                        icon: "\u{1F3C6}",
                        tone: "reward",
                        fields: [
                            { name: "titulo", label: "Titulo", value: desafio.titulo || "", required: true },
                            { name: "descricao", label: "Descricao", type: "textarea", value: desafio.descricao || "", required: true },
                            { name: "pontos_bonus", label: "Pontos bônus", type: "number", value: String(desafio.pontos_bonus || 50), required: true }
                        ]
                    });

                    if (!formValues) {
                        return;
                    }

                    try {
                        await fetchJson(`${API_BASE_URL}/turmas/${classId}/desafio/${desafio.id_desafio}`, {
                            method: "PUT",
                            headers: {
                                "Content-Type": "application/json",
                                Authorization: `Bearer ${token}`
                            },
                            body: JSON.stringify({
                                titulo: formValues.titulo,
                                descricao: formValues.descricao,
                                pontos_bonus: Number(formValues.pontos_bonus)
                            })
                        });
                        loadClassChallenge(classId, audience);
                    } catch (error) {
                        window.alert(error.message);
                    }
                });
            }

            if (deleteButton) {
                deleteButton.addEventListener("click", async () => {
                    const confirmed = await showConfirmModal({
                        title: "Apagar desafio",
                        message: "Isso remove o desafio atual da turma e suas conclusoes.",
                        confirmLabel: "Apagar desafio",
                        icon: "\u{1F3C6}",
                        tone: "danger"
                    });

                    if (!confirmed) {
                        return;
                    }

                    try {
                        await fetchJson(`${API_BASE_URL}/turmas/${classId}/desafio/${desafio.id_desafio}`, {
                            method: "DELETE",
                            headers: { Authorization: `Bearer ${token}` }
                        });
                        loadClassChallenge(classId, audience);
                    } catch (error) {
                        window.alert(error.message);
                    }
                });
            }
        }
    } catch (error) {
        target.innerHTML = `<p class="empty-state">${error.message}</p>`;
    }
}



/* =========================
   BLOCO 4: Inicialização e formulários
   ========================= */
function bindAuthForms() {
    const registerForm = document.getElementById("registerForm");
    const loginForm = document.getElementById("loginForm");
    const onboardingForm = document.getElementById("onboardingForm");
    const profileForm = document.getElementById("profileForm");
    const passwordForm = document.getElementById("passwordForm");
    const forgotPasswordForm = document.getElementById("forgotPasswordForm");
    const resetPasswordForm = document.getElementById("resetPasswordForm");
    const photoInput = document.getElementById("profilePhotoInput");
    const removePhotoButton = document.getElementById("removeProfilePhoto");
    const logoutButton = document.getElementById("logoutButton");

    if (logoutButton) {
        logoutButton.addEventListener("click", () => {
            clearAuthData();
            window.location.href = buildPagePath("login.html");
        });
    }

    if (registerForm) {
        registerForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            try {
                const data = await submitJson(`${API_BASE_URL}/auth/register`, Object.fromEntries(new FormData(registerForm).entries()));
                setMessage("registerMessage", data.message || "Cadastro realizado com sucesso.");
                registerForm.reset();
                setTimeout(() => { window.location.href = buildPagePath("login.html"); }, 1200);
            } catch (error) {
                setMessage("registerMessage", error.message, true);
            }
        });
    }

    if (loginForm) {
        loginForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            try {
                const data = await submitJson(`${API_BASE_URL}/auth/login`, Object.fromEntries(new FormData(loginForm).entries()));
                setMessage("loginMessage", data.message || "Login realizado com sucesso.");
                if (data.usuario && data.token) {
                    saveLoggedUser(data.usuario);
                    saveAuthToken(data.token);
                    setTimeout(() => redirectToUserDashboard(data.usuario), 700);
                }
            } catch (error) {
                setMessage("loginMessage", error.message, true);
            }
        });
    }

    if (onboardingForm) {
        onboardingForm.addEventListener("submit", async (event) => {
            event.preventDefault();

            try {
                const payload = Object.fromEntries(new FormData(onboardingForm).entries());
                const data = await fetchJson(`${API_BASE_URL}/auth/onboarding`, {
                    method: "PUT",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${getAuthToken()}`
                    },
                    body: JSON.stringify(payload)
                });

                if (data.usuario) {
                    saveLoggedUser(data.usuario);
                }

                setMessage("onboardingMessage", data.message || "Configuração concluída com sucesso.");
                window.setTimeout(() => {
                    window.location.href = getDashboardPathByRole("aluno");
                }, 700);
            } catch (error) {
                setMessage("onboardingMessage", error.message, true);
            }
        });
    }

    if (photoInput) {
        photoInput.addEventListener("change", (event) => {
            const [file] = event.target.files || [];
            if (!file) {
                return;
            }
            const reader = new FileReader();
            reader.onload = () => {
                pendingProfilePhoto = typeof reader.result === "string" ? reader.result : "";
                previewProfilePhoto(pendingProfilePhoto);
            };
            reader.readAsDataURL(file);
        });
    }

    if (removePhotoButton) {
        removePhotoButton.addEventListener("click", () => {
            pendingProfilePhoto = "";
            previewProfilePhoto("");
            if (photoInput) {
                photoInput.value = "";
            }
        });
    }

    if (profileForm) {
        profileForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            const user = getLoggedUser();
            const formData = new FormData(profileForm);
            const payload = {
                nome: formData.get("nome"),
                email: formData.get("email"),
                bio: formData.get("bio"),
                fotoPerfil: pendingProfilePhoto !== null ? pendingProfilePhoto : (user?.fotoPerfil || "")
            };

            try {
                const data = await fetchJson(`${API_BASE_URL}/auth/profile`, {
                    method: "PUT",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${getAuthToken()}`
                    },
                    body: JSON.stringify(payload)
                });

                if (data.usuario) {
                    saveLoggedUser(data.usuario);
                    pendingProfilePhoto = null;
                    updateHomeLinksForLoggedUser();
                    updateDashboardUser();
                    updateProfilePage();
                }

                setMessage("profileMessage", data.message || "Perfil atualizado com sucesso.");
                setProfileSettingsPanelOpen(false);
            } catch (error) {
                setMessage("profileMessage", error.message, true);
            }
        });
    }

    if (passwordForm) {
        passwordForm.addEventListener("submit", async (event) => {
            event.preventDefault();

            try {
                const payload = Object.fromEntries(new FormData(passwordForm).entries());
                if (String(payload.novaSenha || "") !== String(payload.confirmarNovaSenha || "")) {
                    setMessage("passwordMessage", "A confirmação da nova senha não confere.", true);
                    return;
                }
                delete payload.confirmarNovaSenha;
                const data = await fetchJson(`${API_BASE_URL}/auth/password`, {
                    method: "PUT",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${getAuthToken()}`
                    },
                    body: JSON.stringify(payload)
                });
                passwordForm.reset();
                setProfileSettingsPanelOpen(false);
                setMessage("passwordMessage", data.message || "Senha atualizada com sucesso.");
            } catch (error) {
                setMessage("passwordMessage", error.message, true);
            }
        });
    }

    if (forgotPasswordForm) {
        forgotPasswordForm.addEventListener("submit", async (event) => {
            event.preventDefault();

            try {
                const data = await submitJson(`${API_BASE_URL}/auth/password/forgot`, Object.fromEntries(new FormData(forgotPasswordForm).entries()));
                const message = data.tokenRecuperacao
                    ? `${data.message} Token: ${data.tokenRecuperacao}`
                    : data.message;
                setMessage("forgotPasswordMessage", message || "Recuperação criada com sucesso.");
                const resetLink = document.getElementById("forgotPasswordResetLink");
                if (resetLink) {
                    resetLink.classList.remove("is-hidden");
                }
            } catch (error) {
                setMessage("forgotPasswordMessage", error.message, true);
            }
        });
    }

    if (resetPasswordForm) {
        resetPasswordForm.addEventListener("submit", async (event) => {
            event.preventDefault();

            try {
                const data = await submitJson(`${API_BASE_URL}/auth/password/reset`, Object.fromEntries(new FormData(resetPasswordForm).entries()));
                setMessage("resetPasswordMessage", data.message || "Senha redefinida com sucesso.");
                resetPasswordForm.reset();
                window.setTimeout(() => {
                    window.location.href = buildPagePath("login.html");
                }, 1200);
            } catch (error) {
                setMessage("resetPasswordMessage", error.message, true);
            }
        });
    }

    if (loginForm || registerForm) {
        renderAuthApiStatus();
    }
}

function bindExerciseAndAdminForms() {
    const exerciseForm = document.getElementById("exerciseForm");
    const disciplineForm = document.getElementById("disciplineForm");
    const moduleForm = document.getElementById("moduleForm");
    const lessonForm = document.getElementById("lessonForm");
    const exerciseAdminForm = document.getElementById("exerciseAdminForm");
    const teacherLessonForm = document.getElementById("teacherLessonForm");
    const teacherDisciplineForm = document.getElementById("teacherDisciplineForm");
    const teacherModuleForm = document.getElementById("teacherModuleForm");
    const teacherExerciseForm = document.getElementById("teacherExerciseForm");
    const teacherClassForm = document.getElementById("teacherClassForm");
    const teacherActivityForm = document.getElementById("teacherActivityForm");
    const studentJoinClassForm = document.getElementById("studentJoinClassForm");
    const teacherAnnouncementForm = document.getElementById("teacherAnnouncementForm");
    const teacherChallengeForm = document.getElementById("teacherChallengeForm");

    if (exerciseForm) {
        const clearAnswerButton = document.getElementById("exerciseClearAnswer");
        if (clearAnswerButton) {
            clearAnswerButton.addEventListener("click", () => {
                const answerInput = document.getElementById("exerciseAnswer");
                if (!answerInput) {
                    return;
                }
                answerInput.value = "";
                answerInput.focus();
            });
        }

        exerciseForm.addEventListener("submit", async (event) => {
            event.preventDefault();

            const exerciseId = exerciseForm.dataset.exerciseId;
            const answerInput = document.getElementById("exerciseAnswer");
            const feedbackCard = document.getElementById("exerciseFeedback");
            const feedbackText = document.getElementById("exerciseFeedbackText");
            const feedbackStatus = document.getElementById("exerciseFeedbackStatus");
            const exerciseQuickStatus = document.getElementById("exerciseQuickStatus");
            const exerciseSessionStatus = document.getElementById("exerciseSessionStatus");
            const supportPanel = document.getElementById("exerciseSupportPanel");

            if (!getAuthToken() || !exerciseId || !answerInput) {
                setMessage("exerciseMessage", "Não foi possível identificar o exercício.", true);
                return;
            }

            try {
                const data = await fetchJson(`${API_BASE_URL}/exercicios/${exerciseId}/tentativa`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${getAuthToken()}`
                    },
                    body: JSON.stringify({ resposta: answerInput.value })
                });

                setMessage("exerciseMessage", data.message || "Tentativa enviada com sucesso.");

                if (feedbackCard && feedbackText) {
                    feedbackCard.classList.remove("is-hidden");
                    feedbackCard.classList.toggle("is-correct", Boolean(data.tentativa.acertou));
                    feedbackCard.classList.toggle("is-incorrect", !data.tentativa.acertou);
                    feedbackText.textContent = `${data.tentativa.feedback} Nota: ${data.tentativa.nota}.`;
                }

                if (feedbackStatus) {
                    feedbackStatus.textContent = data.tentativa.acertou
                        ? "Resposta correta"
                        : "Hora de revisar";
                }
                if (exerciseQuickStatus) {
                    exerciseQuickStatus.textContent = data.tentativa.acertou ? "Resposta correta" : "Revisar ponto chave";
                }
                if (exerciseSessionStatus) {
                    exerciseSessionStatus.textContent = data.tentativa.acertou ? "Avanço confirmado" : "Revisão necessária";
                }
                if (supportPanel) {
                    supportPanel.open = !data.tentativa.acertou;
                }

                const currentExercise = {
                    disciplina: document.getElementById("exerciseDiscipline")?.textContent || "",
                    aula: document.getElementById("exerciseLesson")?.textContent || "",
                    nivel_dificuldade: document.getElementById("exerciseDifficulty")?.textContent || "",
                    enunciado: document.getElementById("exerciseStatement")?.textContent || ""
                };
                renderExerciseAssistant(currentExercise, data.tentativa);
                renderExerciseResolution(currentExercise, data.tentativa);

                answerInput.value = "";
                loadAttempts();
                loadStudentSummary();
                loadDisciplines();
                loadDisciplinePage();
            } catch (error) {
                setMessage("exerciseMessage", error.message, true);
            }
        });
    }

    if (disciplineForm) {
        disciplineForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            try {
                const data = await fetchJson(`${API_BASE_URL}/admin/disciplinas`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getAuthToken()}` },
                    body: JSON.stringify(Object.fromEntries(new FormData(disciplineForm).entries()))
                });
                setMessage("disciplineMessage", data.message);
                disciplineForm.reset();
                loadAdminCatalog();
                loadDisciplines();
                loadAdminSummary();
            } catch (error) {
                setMessage("disciplineMessage", error.message, true);
            }
        });
    }

    if (moduleForm) {
        moduleForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            try {
                const payload = Object.fromEntries(new FormData(moduleForm).entries());
                payload.id_disciplina = Number(payload.id_disciplina);
                payload.ordem_modulo = Number(payload.ordem_modulo);
                const data = await fetchJson(`${API_BASE_URL}/admin/modulos`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getAuthToken()}` },
                    body: JSON.stringify(payload)
                });
                setMessage("moduleMessage", data.message);
                moduleForm.reset();
                loadAdminCatalog();
                loadDisciplines();
                loadAdminSummary();
            } catch (error) {
                setMessage("moduleMessage", error.message, true);
            }
        });
    }

    if (lessonForm) {
        lessonForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            try {
                const payload = Object.fromEntries(new FormData(lessonForm).entries());
                payload.id_modulo = Number(payload.id_modulo);
                payload.ordem_aula = Number(payload.ordem_aula);
                payload.tipo_conteudo = String(payload.tipo_conteudo || "").toLowerCase();
                payload.conteudo_url = String(payload.conteudo_url || "").trim();
                payload.conteudo_texto = String(payload.conteudo_texto || "").trim();

                if (payload.tipo_conteudo === "video" && !payload.conteudo_url) {
                    throw new Error("Aulas de video precisam de URL.");
                }

                if (payload.tipo_conteudo === "texto" && !payload.conteudo_texto && !payload.conteudo_url) {
                    throw new Error("Aulas de texto precisam de texto da aula ou URL.");
                }

                const data = await fetchJson(`${API_BASE_URL}/admin/aulas`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getAuthToken()}` },
                    body: JSON.stringify(payload)
                });
                setMessage("lessonMessage", data.message);
                lessonForm.reset();
                loadAdminCatalog();
                loadDisciplines();
                loadAdminSummary();
            } catch (error) {
                setMessage("lessonMessage", error.message, true);
            }
        });
    }

    if (exerciseAdminForm) {
        exerciseAdminForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            try {
                const payload = Object.fromEntries(new FormData(exerciseAdminForm).entries());
                payload.id_aula = Number(payload.id_aula);
                const data = await fetchJson(`${API_BASE_URL}/admin/exercicios`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getAuthToken()}` },
                    body: JSON.stringify(payload)
                });
                setMessage("exerciseAdminMessage", data.message);
                exerciseAdminForm.reset();
                cachedExercises = [];
                loadAdminCatalog();
                loadAdminSummary();
                loadDisciplines();
            } catch (error) {
                setMessage("exerciseAdminMessage", error.message, true);
            }
        });
    }

    if (teacherLessonForm) {
        teacherLessonForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            try {
                const token = getAuthToken();
                const formData = new FormData(teacherLessonForm);
                const lessonType = String(formData.get("tipo_conteudo") || "").toLowerCase();
                const selectedVideoFile = formData.get("video_file");
                const hasVideoFile = Boolean(selectedVideoFile && typeof selectedVideoFile === "object" && Number(selectedVideoFile.size) > 0);

                const payload = {
                    id_modulo: Number(formData.get("id_modulo")),
                    titulo: String(formData.get("titulo") || "").trim(),
                    tipo_conteudo: lessonType,
                    conteudo_url: String(formData.get("conteudo_url") || "").trim(),
                    conteudo_texto: String(formData.get("conteudo_texto") || "").trim(),
                    ordem_aula: Number(formData.get("ordem_aula"))
                };

                if (!token) {
                    throw new Error("Sessao expirada. Entre novamente para publicar aulas.");
                }

                if (hasVideoFile && lessonType !== "video") {
                    throw new Error("O upload de arquivo so pode ser usado quando o tipo for video.");
                }

                if (hasVideoFile) {
                    setMessage("teacherLessonMessage", "Enviando video...");
                    payload.conteudo_url = await uploadLessonVideoFile(selectedVideoFile, token);
                }

                if (lessonType === "video" && !payload.conteudo_url) {
                    throw new Error("Informe uma URL de video ou envie um arquivo para aula em video.");
                }

                if (lessonType === "texto" && !payload.conteudo_texto && !payload.conteudo_url) {
                    throw new Error("Para aula em texto, preencha o texto da aula ou uma URL.");
                }

                const data = await fetchJson(`${API_BASE_URL}/editor/aulas`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                    body: JSON.stringify(payload)
                });

                setMessage("teacherLessonMessage", data.message || "Aula publicada com sucesso.");
                teacherLessonForm.reset();
                const lessonTypeSelect = document.getElementById("teacherLessonType");
                const lessonOrder = document.getElementById("teacherLessonOrder");
                if (lessonTypeSelect) {
                    lessonTypeSelect.value = "video";
                }
                if (lessonOrder) {
                    lessonOrder.value = "1";
                }
                cachedExercises = [];
                loadTeacherContentStudio();
                loadDisciplines();
            } catch (error) {
                setMessage("teacherLessonMessage", error.message, true);
            }
        });
    }

    if (teacherDisciplineForm) {
        teacherDisciplineForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            try {
                const payload = Object.fromEntries(new FormData(teacherDisciplineForm).entries());
                payload.nome = String(payload.nome || "").trim();
                payload.descricao = String(payload.descricao || "").trim();

                const data = await fetchJson(`${API_BASE_URL}/editor/disciplinas`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getAuthToken()}` },
                    body: JSON.stringify(payload)
                });

                setMessage("teacherDisciplineMessage", data.message || "Disciplina criada com sucesso.");
                teacherDisciplineForm.reset();
                loadTeacherContentStudio();
                loadDisciplines();
            } catch (error) {
                setMessage("teacherDisciplineMessage", error.message, true);
            }
        });
    }

    if (teacherModuleForm) {
        teacherModuleForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            try {
                const payload = Object.fromEntries(new FormData(teacherModuleForm).entries());
                payload.id_disciplina = Number(payload.id_disciplina);
                payload.ordem_modulo = Number(payload.ordem_modulo);
                payload.titulo = String(payload.titulo || "").trim();
                payload.descricao = String(payload.descricao || "").trim();

                const data = await fetchJson(`${API_BASE_URL}/editor/modulos`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getAuthToken()}` },
                    body: JSON.stringify(payload)
                });

                setMessage("teacherModuleMessage", data.message || "Módulo criado com sucesso.");
                teacherModuleForm.reset();
                const moduleOrderInput = document.getElementById("teacherModuleOrder");
                if (moduleOrderInput) {
                    moduleOrderInput.value = "1";
                }
                loadTeacherContentStudio();
                loadDisciplines();
            } catch (error) {
                setMessage("teacherModuleMessage", error.message, true);
            }
        });
    }

    if (teacherExerciseForm) {
        teacherExerciseForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            try {
                const payload = Object.fromEntries(new FormData(teacherExerciseForm).entries());
                payload.id_aula = Number(payload.id_aula);
                payload.enunciado = String(payload.enunciado || "").trim();
                payload.nivel_dificuldade = String(payload.nivel_dificuldade || "").toLowerCase();
                payload.resposta_correta = String(payload.resposta_correta || "").trim();

                const data = await fetchJson(`${API_BASE_URL}/editor/exercicios`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getAuthToken()}` },
                    body: JSON.stringify(payload)
                });

                setMessage("teacherExerciseMessage", data.message || "Exercício criado com sucesso.");
                teacherExerciseForm.reset();
                const difficultyInput = document.getElementById("teacherExerciseDifficulty");
                if (difficultyInput) {
                    difficultyInput.value = "facil";
                }
                cachedExercises = [];
                loadTeacherContentStudio();
                loadDisciplines();
            } catch (error) {
                setMessage("teacherExerciseMessage", error.message, true);
            }
        });
    }

    if (teacherClassForm) {
        teacherClassForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            try {
                const payload = Object.fromEntries(new FormData(teacherClassForm).entries());
                payload.ano_letivo = Number(payload.ano_letivo);
                const data = await fetchJson(`${API_BASE_URL}/turmas`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getAuthToken()}` },
                    body: JSON.stringify(payload)
                });
                setMessage("teacherClassMessage", `${data.message} Código: ${data.turma.codigo_entrada}`);
                teacherClassForm.reset();
                loadTeacherClasses();
                loadTeacherSummary();
            } catch (error) {
                setMessage("teacherClassMessage", error.message, true);
            }
        });
    }

    if (teacherActivityForm) {
        teacherActivityForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            try {
                const payload = Object.fromEntries(new FormData(teacherActivityForm).entries());
                const data = await fetchJson(`${API_BASE_URL}/atividades`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${getAuthToken()}`
                    },
                    body: JSON.stringify(payload)
                });
                setMessage("teacherActivityMessage", data.message || "Atividade publicada com sucesso.");
                teacherActivityForm.reset();
                loadTeacherSummary();
                loadTeacherClasses();
            } catch (error) {
                setMessage("teacherActivityMessage", error.message, true);
            }
        });
    }

    if (studentJoinClassForm) {
        studentJoinClassForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            try {
                const payload = Object.fromEntries(new FormData(studentJoinClassForm).entries());
                const data = await fetchJson(`${API_BASE_URL}/turmas/entrar`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getAuthToken()}` },
                    body: JSON.stringify(payload)
                });
                setMessage("studentJoinClassMessage", data.message);
                studentJoinClassForm.reset();
                loadStudentClasses();
                const classCodeInput = document.getElementById("studentClassCode");
                if (classCodeInput) {
                    classCodeInput.value = "";
                }
            } catch (error) {
                setMessage("studentJoinClassMessage", error.message, true);
            }
        });
    }

    if (teacherAnnouncementForm) {
        teacherAnnouncementForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            try {
                const payload = Object.fromEntries(new FormData(teacherAnnouncementForm).entries());
                const classId = Number(payload.id_turma);
                const data = await fetchJson(`${API_BASE_URL}/turmas/${classId}/avisos`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getAuthToken()}` },
                    body: JSON.stringify({
                        titulo: payload.titulo,
                        mensagem: payload.mensagem
                    })
                });
                setMessage("teacherAnnouncementMessageStatus", data.message);
                teacherAnnouncementForm.reset();
                const announcementSelect = document.getElementById("teacherAnnouncementClass");
                if (announcementSelect) {
                    announcementSelect.value = String(classId);
                }
                loadClassAnnouncements(classId, "teacher");
            } catch (error) {
                setMessage("teacherAnnouncementMessageStatus", error.message, true);
            }
        });
    }

    if (teacherChallengeForm) {
        teacherChallengeForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            try {
                const payload = Object.fromEntries(new FormData(teacherChallengeForm).entries());
                const classId = Number(payload.id_turma);
                const data = await fetchJson(`${API_BASE_URL}/turmas/${classId}/desafio`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getAuthToken()}` },
                    body: JSON.stringify({
                        titulo: payload.titulo,
                        descricao: payload.descricao,
                        pontos_bonus: Number(payload.pontos_bonus)
                    })
                });
                setMessage("teacherChallengeMessage", data.message);
                teacherChallengeForm.reset();
                const challengeSelect = document.getElementById("teacherChallengeClass");
                if (challengeSelect) {
                    challengeSelect.value = String(classId);
                }
                loadClassChallenge(classId, "teacher");
            } catch (error) {
                setMessage("teacherChallengeMessage", error.message, true);
            }
        });
    }
}

function initializePageState() {
    const params = new URLSearchParams(window.location.search);
    const inviteCode = params.get("codigo");
    const classCodeInput = document.getElementById("studentClassCode");
    const pageName = getCurrentPageName();

    if (enforceOnboardingFlow()) {
        return;
    }

    if (inviteCode && classCodeInput) {
        classCodeInput.value = inviteCode.toUpperCase();
    }

    const run = (fn) => {
        if (typeof fn === "function") {
            fn();
        }
    };

    const pageActions = {
        "index.html": [updateHomeLinksForLoggedUser, bindHomeFeatureLinks, bindHomeAssistant],
        "onboarding.html": [updateHomeLinksForLoggedUser, loadOnboardingPage],
        "aluno.html": [
            updateHomeLinksForLoggedUser,
            updateDashboardUser,
            loadStudentSummary,
            loadDisciplines,
            bindClassTabs,
            syncStudentDashboardTabsWithHash,
            initializeStudyTracking
        ],
        "professor.html": [
            updateHomeLinksForLoggedUser,
            updateDashboardUser,
            loadTeacherSummary,
            loadTeacherContentStudio,
            loadDisciplines,
            bindClassTabs,
            bindTeacherInviteButton
        ],
        "administrador.html": [
            updateHomeLinksForLoggedUser,
            updateDashboardUser,
            loadAdminSummary,
            loadAdminCatalog,
            loadAdminUsers,
            loadDisciplines,
            bindClassTabs,
            bindAdminSearchControls
        ],
        "perfil.html": [updateHomeLinksForLoggedUser, updateDashboardUser, updateProfilePage, bindProfileSettingsPanel],
        "perfil-publico.html": [updateHomeLinksForLoggedUser, loadPublicProfile],
        "disciplina.html": [updateHomeLinksForLoggedUser, updateDashboardUser, loadDisciplinePage, initializeStudyTracking],
        "exercicio.html": [
            updateHomeLinksForLoggedUser,
            updateDashboardUser,
            loadExercise,
            loadAttempts,
            bindExerciseAssistantToggle,
            bindExerciseFocusMode,
            initializeStudyTracking
        ],
        "turmas-aluno.html": [updateHomeLinksForLoggedUser, updateDashboardUser, loadStudentClasses, bindClassCodeButtons],
        "turmas-professor.html": [
            updateHomeLinksForLoggedUser,
            updateDashboardUser,
            loadTeacherClasses,
            bindClassCodeButtons,
            bindTeacherInviteButton
        ]
    };

    (pageActions[pageName] || [updateHomeLinksForLoggedUser]).forEach(run);
}

window.addEventListener("error", (event) => {
    const message = event?.message || "Erro desconhecido no JavaScript.";
    const location = event?.filename ? ` (${event.filename}:${event.lineno || 0}:${event.colno || 0})` : "";
    reportAuthStatus(`Erro JS: ${message}${location}`, true);
});

window.addEventListener("unhandledrejection", (event) => {
    const reason = event?.reason?.message || String(event?.reason || "Erro desconhecido.");
    const stack = event?.reason?.stack ? ` (${event.reason.stack.split("\n")[0]})` : "";
    reportAuthStatus(`Erro JS: ${reason}${stack}`, true);
});

try {
    startTextNormalization();
    bindAuthForms();
    bindExerciseAndAdminForms();
    window.addEventListener("hashchange", syncStudentDashboardTabsWithHash);

    fetchAuthenticatedUser().then(() => {
        initializePageState();
    });

    updateHomeLinksForLoggedUser();
} catch (error) {
    reportAuthStatus(`Erro JS: ${error.message || "Falha ao iniciar o script."}`, true);
}













