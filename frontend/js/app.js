/* ============================================================
   Arrow — frontend application logic
   ============================================================ */

const API_BASE = window.location.origin;

// ============================================================
// Theme (light / dark) — js/theme.js sets <html data-theme> before paint and owns the switch.
// Charts read their colours from the CSS tokens through these helpers, and redraw on a switch.
// ============================================================
function _cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}
// Screen readers can't see a canvas: describe each chart's numbers, unless the chart set its own label.
function _registerChartA11y() {
    if (!window.Chart || window._chartA11yRegistered) return;
    window._chartA11yRegistered = true;
    Chart.register({
        id: 'arrowA11yLabel',
        afterUpdate(chart) {
            const c = chart.canvas;
            if (c.hasAttribute('aria-label') && !c.dataset.autoLabel) return;
            const ds = chart.data.datasets[0];
            if (!ds) return;
            c.setAttribute('role', 'img');
            c.dataset.autoLabel = '1';
            c.setAttribute('aria-label', (chart.data.labels || []).map((l, i) => `${l}: ${ds.data[i]}`).join(', '));
        },
    });
}

function _applyChartTheme() {
    _registerChartA11y();
    if (!window.Chart) return;
    Chart.defaults.color = _cssVar('--text-secondary');
    Chart.defaults.borderColor = _cssVar('--border-subtle');
    Object.values(Chart.instances || {}).forEach(c => c.update('none'));
}
window.addEventListener('arrow:themechange', _applyChartTheme);
document.addEventListener('DOMContentLoaded', _applyChartTheme);

// ============================================================
// Loading screen — stays up until the page (fonts, images, scripts) has
// loaded and for at least LOADER_MIN_MS, so it reads as an intro rather than
// a flicker on fast connections. Hard cap so a stuck asset never traps the user.
// ============================================================
// Long enough to read the headline, and different on every visit (3–4.4s)
const LOADER_MIN_MS = 3000 + Math.random() * 1400;
const LOADER_MAX_MS = 8000;

function _hideAppLoader() {
    const loader = document.getElementById('app-loader');
    if (!loader || loader.classList.contains('is-done')) return;
    loader.__done = true;  // stops the inline progress ticker in index.html
    loader.classList.add('is-done');
    // No outro: the bar completes, then the loader is simply gone (no slide-out, no fade)
    document.getElementById('app-loader-fill').style.width = '100%';
    setTimeout(() => loader.remove(), 280);
}

(function _introOncePerVisit() {
    // The intro plays on the first load of a visit; refreshes and bookmarks in the same visit open straight away.
    let seen = false;
    try { seen = !!sessionStorage.getItem('arrow_intro_seen'); sessionStorage.setItem('arrow_intro_seen', '1'); } catch (e) {}
    if (seen) { const l = document.getElementById('app-loader'); if (l) { l.__done = true; l.remove(); } }
})();
(function _scheduleAppLoaderHide() {
    const afterMin = () => setTimeout(_hideAppLoader, Math.max(0, LOADER_MIN_MS - performance.now()));
    if (document.readyState === 'complete') afterMin();
    else window.addEventListener('load', afterMin, { once: true });
    setTimeout(_hideAppLoader, LOADER_MAX_MS);
})();

// ============================================================
// "Download as image" — test results. Renders a clean,
// data-rich report card off-screen (#download-card-root) and exports it as a
// PNG via html2canvas, so a student can keep/share the actual file directly
// instead of a public link.
// ============================================================
const ARROW_CHART_COLORS = ['#3f8f90', '#b45309', '#9d174d', '#3c5f7d', '#6b21a8'];

async function _downloadElementAsImage(element, filename) {
    if (typeof html2canvas === 'undefined') {
        showNoticeModal('Image export is temporarily unavailable — please try again in a moment.', 'Download failed');
        return;
    }
    const canvas = await html2canvas(element, {
        backgroundColor: '#f7f9f9',
        scale: 2,
        useCORS: true,
    });
    const link = document.createElement('a');
    link.download = filename;
    link.href = canvas.toDataURL('image/png');
    link.click();
}

function _dlCardShell(title, subtitle) {
    const root = document.getElementById('download-card-root');
    root.innerHTML = `
        <div style="padding:32px;font-family:'Geist',system-ui,sans-serif;color:#14201f;background:#f7f9f9">
            <div style="margin-bottom:24px"><img src="/img/arrow-logo-180.png" alt="Arrow" style="height:26px;width:auto;display:block"></div>
            <h1 style="font-size:1.5rem;font-weight:500;letter-spacing:-0.02em;margin:0 0 4px">${_esc(title)}</h1>
            <p style="color:#4b5352;font-size:.875rem;margin:0 0 24px">${_esc(subtitle)}</p>
            <div id="dl-card-body"></div>
            <p style="margin-top:28px;padding-top:16px;border-top:1px solid rgba(20,32,31,.12);font-size:.75rem;color:#626a69">
                Generated by Arrow on ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
            </p>
        </div>`;
    return document.getElementById('dl-card-body');
}

function _dlStatBox(value, label, color) {
    return `<div style="background:#fff;border:1px solid rgba(20,32,31,.12);border-radius:12px;padding:16px;text-align:center;flex:1;min-width:110px">
        <div style="font-size:1.6rem;font-weight:500;letter-spacing:-0.02em;color:${color || '#1d4f50'}">${_esc(String(value))}</div>
        <div style="font-size:.72rem;color:#626a69;margin-top:2px">${_esc(label)}</div>
    </div>`;
}

async function _downloadMockImage(result) {
    const body = _dlCardShell('Mock paper result', 'Timed practice paper');

    const byTopic = {};
    (result.results || []).forEach(r => {
        const t = r.topic || 'General';
        byTopic[t] = byTopic[t] || { earned: 0, total: 0 };
        byTopic[t].earned += r.marks_awarded;
        byTopic[t].total += r.marks;
    });
    const topics = Object.keys(byTopic);
    const pcts = topics.map(t => byTopic[t].total ? Math.round(100 * byTopic[t].earned / byTopic[t].total) : 0);
    const correctCount = (result.results || []).filter(r => r.verdict === 'Correct').length;
    const incorrectCount = (result.results || []).filter(r => r.verdict === 'Incorrect' || r.verdict === 'Not Answered').length;

    body.innerHTML = `
        <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:20px">
            ${_dlStatBox(Math.round(result.percentage) + '%', 'Score')}
            ${_dlStatBox(result.score + '/' + result.max_score, 'Marks')}
            ${_dlStatBox(correctCount + '/' + (result.results || []).length, 'Correct')}
        </div>
        ${topics.length >= 2 ? `
        <div style="display:flex;gap:24px;flex-wrap:wrap;margin-bottom:20px">
            <div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:16px;max-width:280px">
                <canvas id="dl-topic-chart" width="240" height="200"></canvas>
            </div>
            <div style="flex:1;min-width:220px">
                <h3 style="font-size:.8rem;color:#64748b;margin:0 0 8px">By topic</h3>
                ${topics.map((t, i) => `<p style="font-size:.85rem;margin:4px 0"><b>${_esc(t)}</b>: ${pcts[i]}%</p>`).join('')}
            </div>
        </div>` : ''}
        <div>
            <h3 style="font-size:.8rem;color:#64748b;margin:0 0 8px">Summary</h3>
            <p style="font-size:.85rem;line-height:1.7;color:#334155;margin:0">
                ${correctCount} correct, ${incorrectCount} incorrect or unanswered out of ${(result.results || []).length} questions.
                ${incorrectCount > correctCount ? 'Focus revision on the lowest-scoring topics above before the next attempt.' : 'Solid result — revisit any topic below 70% to lock it in.'}
            </p>
        </div>`;

    if (topics.length >= 2) {
        const colorFor = pct => pct >= 70 ? '#3f8f90' : pct >= 40 ? '#b45309' : '#9d174d';
        new Chart(document.getElementById('dl-topic-chart'), {
            type: 'pie',
            data: { labels: topics, datasets: [{ data: pcts.map(p => Math.max(p, 1)), backgroundColor: pcts.map(colorFor) }] },
            options: { responsive: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10 } } } } },
        });
        await new Promise(r => setTimeout(r, 250));
    }
    await _downloadElementAsImage(document.getElementById('download-card-root'), 'arrow-mock-test-result.png');
}

function _showDownloadButton(containerId, kind, result) {
    const container = document.getElementById(containerId);
    if (!container) return;
    const btnId = `_dl-btn-${containerId}`;
    container.innerHTML = `
        <button class="btn btn-secondary btn-small" id="${btnId}"><i data-lucide="image-down" style="width:14px;height:14px"></i><span>Download as image</span></button>`;
    lucide.createIcons();
    document.getElementById(btnId).addEventListener('click', async () => {
        const btn = document.getElementById(btnId);
        btn.disabled = true;
        const original = btn.innerHTML;
        btn.innerHTML = '<span class="loader"></span><span>Preparing…</span>';
        try {
            if (kind === 'mock_result') await _downloadMockImage(result);
            else await _advice('downloadImage', kind, result);
        } catch (err) {
            console.error('Image download failed', err);
            showNoticeModal('Could not generate the image. Please try again.', 'Download failed');
        } finally {
            btn.disabled = false;
            btn.innerHTML = original;
            lucide.createIcons();
        }
    });
}

// ============================================================
// Public Share View — /share/{slug}
// Runs before normal app init; if the URL matches, the whole app shell is
// hidden and this renders a compact, read-only, unauthenticated view instead.
// ============================================================
async function _initSharedResultViewIfNeeded() {
    const match = window.location.pathname.match(/^\/share\/([^/]+)/);
    if (!match) return false;
    const slug = match[1];

    document.querySelector('.app-container').style.display = 'none';
    document.getElementById('shared-result-view').style.display = 'flex';
    // The global fixed-position footer sits outside .app-container, so hiding
    // that alone doesn't hide it — it would otherwise overlap this page's own
    // footer text, and never gets the dynamic-year fix below since this path
    // returns before that code runs.
    const globalFooter = document.querySelector('.app-copyright');
    if (globalFooter) globalFooter.style.display = 'none';

    try {
        const res = await fetch(`${API_BASE}/api/share/${encodeURIComponent(slug)}`);
        if (!res.ok) throw new Error('not found');
        const data = await res.json();
        document.getElementById('shared-view-loading').style.display = 'none';
        _renderSharedResult(data);
    } catch {
        document.getElementById('shared-view-loading').style.display = 'none';
        document.getElementById('shared-view-error').style.display = '';
    }
    lucide.createIcons();
    return true;
}

function _renderSharedResult(data) {
    const el = document.getElementById('shared-view-content');
    el.style.display = '';
    if (data.kind === 'mock_result') _renderSharedMockResult(el, data.payload);
    else if (!_advice('renderShared', el, data.kind, data.payload)) el.innerHTML = '<p style="color:var(--text-secondary)">This result type can\'t be displayed yet.</p>';
}

function _renderSharedMockResult(el, p) {
    const byTopic = {};
    (p.results || []).forEach(r => {
        const t = r.topic || 'General';
        byTopic[t] = byTopic[t] || { earned: 0, total: 0 };
        byTopic[t].earned += r.marks_awarded;
        byTopic[t].total += r.marks;
    });
    const topics = Object.keys(byTopic);
    const pcts = topics.map(t => byTopic[t].total ? Math.round(100 * byTopic[t].earned / byTopic[t].total) : 0);
    const colorFor = pct => pct >= 70 ? '#34d399' : pct >= 40 ? '#f59e0b' : '#f87171';

    el.innerHTML = `
        <h2 style="margin:0 0 20px">Mock Test Result</h2>
        <div class="shared-stat-grid">
            <div class="shared-stat-box"><div class="stat-value">${Math.round(p.percentage)}%</div><div class="stat-label">Score</div></div>
            <div class="shared-stat-box"><div class="stat-value">${p.score}/${p.max_score}</div><div class="stat-label">Marks</div></div>
        </div>
        ${topics.length >= 2 ? '<div class="shared-chart-wrap"><canvas id="shared-topic-chart"></canvas></div>' : ''}
    `;
    if (topics.length >= 2) {
        new Chart(document.getElementById('shared-topic-chart'), {
            type: 'pie',
            data: { labels: topics, datasets: [{ data: pcts.map(p2 => Math.max(p2, 1)), backgroundColor: pcts.map(colorFor) }] },
            options: { plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } },
                tooltip: { callbacks: { label: ctx => `${ctx.label}: ${pcts[ctx.dataIndex]}% correct` } } } },
        });
    }
}

// ============================================================
// State Management
// ============================================================
const appState = {
    subjects: [],
    currentTab: 'home',
    wizardStep: 1,
    selectedHistoryFile: null,
    selectedDiagnosticFiles: [],
    gradeDistChart: null,
    academicProfile: null,   // server-side persistent grade records, loaded lazily — see loadAcademicProfileFromServer()
};

// ============================================================
// Tab Navigation
// ============================================================
// The six advice tools (being redesigned) live in js/advice-tools.js, which only pages where they're on load
// (never the live site, html[data-verdict="off"]). It adds them to the lists below (tab names, paths, the tour,
// search, shortcuts, and _VERDICT_TABS) and fills in arrowAdviceTools; app.js reaches them only through
// _advice(), so it runs the same without the file.
const _VERDICT_TABS = new Set();
const arrowAdviceTools = window.arrowAdviceTools = {};
function _advice(hook, ...args) { const f = arrowAdviceTools[hook]; return typeof f === 'function' ? f(...args) : undefined; }
const _verdictOff = () => document.documentElement.dataset.verdict === 'off';
function switchTab(tabName) {
    if (_verdictOff() && _VERDICT_TABS.has(tabName)) {
        // On the live site these tools don't exist (the server answers their addresses with the 404 page).
        tabName = 'home';
        try { history.replaceState(null, '', TAB_PATHS.home); } catch (e) {}
    }
    if (tabName === 'profile' && !authLoad()) { openModal('login'); return; }
    // A mock test is actively running — don't silently abandon it (this also
    // covers _resetMockTestPanels() wiping mid-test state on tab re-entry).
    if (_mockTestState.timerHandle && tabName !== 'mocktests') {
        _confirmLeaveMockTest(() => _switchTabImmediate(tabName));
        return;
    }
    _switchTabImmediate(tabName);
}

// Real back-navigation history (not just "return to home") — every actual
// tab change pushes here, so the header's Back button can retrace the
// user's own path through the site instead of always jumping to Overview.
let _tabHistoryStack = [];

// Test Yourself's three modes have their own paths, so Back/Forward and bookmarks reach them.
const TY_MODE_PATHS = { topical: '/test-yourself/topical', weakness: '/test-yourself/weak-topics', mock: '/test-yourself/mock-papers' };
const PATH_TY_MODES = Object.fromEntries(Object.entries(TY_MODE_PATHS).map(([m, p]) => [p, m]));
const TY_MODE_NAMES = { topical: 'Topical questions', weakness: 'Weak-topic test', mock: 'Mock papers' };
function _tyModeFromPath() { return PATH_TY_MODES[window.location.pathname.replace(/\/+$/, '')] || null; }
function _tyInMode() {
    return appState.currentTab === 'mocktests' && document.getElementById('tyourself-hub')?.style.display === 'none';
}

// The one Back button: inside a Test Yourself mode it returns to the three choices (asking first if a
// timed paper is running); otherwise it retraces the pages visited.
function goBack() {
    if (_tyInMode()) {
        if (_mockTestState.timerHandle) { _confirmLeaveMockTest(() => _showTyourselfHub()); return; }
        _showTyourselfHub();
        return;
    }
    if (_tabHistoryStack.length < 2) return;
    _tabHistoryStack.pop();                 // drop the current tab
    const target = _tabHistoryStack.pop();  // drop (and remember) the one before it — switchTab() re-pushes it
    switchTab(target);
}

document.getElementById('page-back-btn').addEventListener('click', goBack);

// ============================================================
// URL routing — every page has its own path (/past-papers, /scripted, …)
// so it can be bookmarked, shared, refreshed, and reached with the browser's
// Back/Forward buttons. The landing page is "/". Internal tab ids stay as they
// are; this only maps them to readable paths. Keep in sync with APP_PAGE_PATHS
// in main.py, which serves the app shell for each of these paths.
// ============================================================
const TAB_PATHS = {
    home: '/overview',
    dashboard: '/subject-analytics',
    diagnostics: '/scripted',
    'notes-quiz': '/notes-to-questions',
    'past-papers': '/past-papers',
    mocktests: '/test-yourself',
    admin: '/admin-panel',
    profile: '/profile',
    help: '/help',
};
// The visible name of each tool: the sidebar, page header, browser tab and profile log all use these.
const TAB_NAMES = {
    home: 'Overview',
    dashboard: 'Subject Analytics',
    diagnostics: 'Scripted',
    'notes-quiz': 'Notes → Questions',
    'past-papers': 'Past Papers',
    mocktests: 'Test Yourself',
    admin: 'Admin Panel',
    profile: 'My profile',
    help: 'Help and shortcuts',
};
const TAB_SUBTITLES = {
    home: 'Your latest results, and every tool in one place',
    dashboard: 'Grade distributions and pass rates for Cambridge O Level and A Level subjects',
    diagnostics: 'Photograph your answer and see which marking points it earned and missed',
    'notes-quiz': 'Turn photos of your notes into a quiz with marked short answers',
    'past-papers': 'Any Cambridge O Level or A Level paper, with its mark scheme',
    mocktests: 'Topical questions and weak-topic practice',
    admin: 'Users, activity, question banks and system information',
    profile: 'Your activity, files and details',
    help: 'What each tool does, what it needs, and the keyboard shortcuts',
};
// Pages that need an account: signed out they show a lock screen and skip their own setup.
const PROTECTED_TABS = ['diagnostics', 'notes-quiz', 'mocktests'];
const PATH_TABS = Object.fromEntries(Object.entries(TAB_PATHS).map(([tab, path]) => [path, tab]));
let _routingFromHistory = false;  // true while applying a Back/Forward step — don't push it again

const PROFILE_ACCOUNT_PATH = '/profile/account';   // Profile's Account tab has an address of its own
let _profileStartPanel = null;
function _tabFromPath(pathname) {
    if (PATH_TY_MODES[pathname.replace(/\/+$/, '')]) return 'mocktests';
    _profileStartPanel = pathname.replace(/\/+$/, '') === PROFILE_ACCOUNT_PATH ? 'profile-panel-address' : null;
    if (_profileStartPanel) return authLoad() ? 'profile' : 'home';
    const tab = PATH_TABS[pathname.replace(/\/+$/, '')];
    if (tab === 'admin' && !authLoad()?.is_admin) return 'home';
    if (tab === 'profile' && !authLoad()) return 'home';
    return tab || null;
}

function _syncUrl(path) {
    if (_routingFromHistory || window.location.pathname === path) return;
    history.pushState(null, '', path);
}

window.addEventListener('popstate', () => {
    _routingFromHistory = true;
    try {
        const authPanel = _authPanelFromPath(window.location.pathname);
        if (authPanel) { if (!authLoad()) openModal(authPanel); return; }
        if (_authPageOpen()) document.getElementById('auth-modal').style.display = 'none';
        const tab = _tabFromPath(window.location.pathname);
        if (tab) { enterApp(tab); _announce(`${TAB_NAMES[tab] || 'Arrow'} page`); }
        else _exitToLandingImmediate();
    } finally {
        _routingFromHistory = false;
    }
});

function _switchTabImmediate(tabName) {
    // Update nav buttons
    document.querySelectorAll('.nav-btn').forEach(btn => {
        const current = btn.dataset.tab === tabName;
        btn.classList.toggle('active', current);
        if (current) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
    });

    const pageHelp = document.getElementById('page-help-btn');
    if (pageHelp) pageHelp.hidden = tabName === 'help' || !document.getElementById(`help-${tabName}`);
    const helpBtn = document.getElementById('nav-help-btn');
    if (helpBtn) { helpBtn.classList.toggle('active', tabName === 'help'); helpBtn.toggleAttribute('aria-current', tabName === 'help'); }

    // Update tab sections
    document.querySelectorAll('.tab-section').forEach(sec => {
        sec.classList.toggle('active', sec.id === `tab-${tabName}`);
    });
    _fixHeadingLevels();

    if (_tabHistoryStack[_tabHistoryStack.length - 1] !== tabName) {
        _tabHistoryStack.push(tabName);
    }
    document.getElementById('page-back-btn').classList.toggle('hidden', _tabHistoryStack.length < 2);

    appState.currentTab = tabName;
    activityLog('tab_visit', tabName);
    // Phones: the menu is a strip that scrolls sideways; keep the current page's icon in view.
    if (window.matchMedia('(max-width: 768px)').matches) {
        document.querySelector(`.nav-menu .nav-btn[data-tab="${tabName}"]`)?.scrollIntoView({ inline: 'center', block: 'nearest' });
    }

    // One name per tool, used for the page header, the browser tab and the profile log.
    document.title = TAB_NAMES[tabName] ? `${TAB_NAMES[tabName]} — Arrow` : 'Arrow';
    if (TAB_PATHS[tabName]) _syncUrl(TAB_PATHS[tabName]);

    const titles = Object.fromEntries(Object.keys(TAB_NAMES).map(k => [k, [TAB_NAMES[k], TAB_SUBTITLES[k] || '']]));
    const [title, subtitle] = titles[tabName] || ['', ''];
    document.getElementById('page-title').textContent = title;
    document.getElementById('page-subtitle').textContent = subtitle;
    document.getElementById('page-header').style.display = (title === '') ? 'none' : '';

    // Load data when entering dashboard
    if (tabName === 'dashboard' && appState.subjects.length > 0) {
        loadDashboardStats();
    }

    // Auto-load admin users when entering admin tab
    if (tabName === 'admin') {
        loadAdminUsers();
        _populateAdminSubjectSelects();
        loadAdminTopicalManager();
    }

    // Populate profile page when entering it
    if (tabName === 'profile') {
        const auth = authLoad();
        if (auth) {
            document.getElementById('profile-avatar-big').textContent = auth.name.charAt(0).toUpperCase();
            document.getElementById('profile-name-big').textContent   = auth.name;
            document.getElementById('profile-email-big').textContent  = auth.email;
        }
        const start = _profileStartPanel || 'profile-panel-files';
        _profileStartPanel = null;
        switchProfileTab(start);
        renderProfileFiles();
        renderProfileActivity();
        if (start === 'profile-panel-address') { renderProfileAddress(); renderProfileAccount(); }
    }

    // Auth gate — the pages in PROTECTED_TABS need an account
    if (PROTECTED_TABS.includes(tabName)) {
        const loggedIn = !!authLoad();
        _setAuthWall(tabName, !loggedIn);
        if (!loggedIn) {
            lucide.createIcons();
            return; // skip feature-specific init
        }
    }

    _advice('onTab', tabName);   // the hidden advice tools' own setup


    // Test Yourself: always land back on the hub on tab entry
    if (tabName === 'mocktests' && authLoad()) {
        const mode = _routingFromHistory ? _tyModeFromPath() : null;
        _showTyourselfHub();
        if (mode) _showTyourselfMode(mode);
    }

    if (tabName === 'past-papers') _initPastPapers();


    // Home: show a compact Overview of the user's latest results, if any
    if (tabName === 'home') loadHomeOverview();

    // Reinitialize icons for new tab content
    lucide.createIcons();
}

// The landing page is its own file (landing.html at "/"); index.html is only the app.
function enterApp(tabName = 'home') {
    // The Overview tab starts statically marked "active" in the HTML, so
    // switchTab() never actually runs on page load — call it here so the
    // page title/header populate instead of staying blank. Callers that want
    // a different starting tab (e.g. a feature-card preview) pass it in.
    switchTab(tabName);
}

// Reverse of enterApp() — clicking the sidebar logo takes the user back to
// the landing page (reset to the top of the hero, not wherever they'd
// previously scrolled to on it).
function exitToLanding() {
    if (_mockTestState.timerHandle) {
        _confirmLeaveMockTest(() => _exitToLandingImmediate());
        return;
    }
    _exitToLandingImmediate();
}

function _exitToLandingImmediate() {
    // The landing page is its own file (frontend/landing.html, served at "/"), so leaving the app
    // is a real page load.
    window.location.href = '/';
}

// ============================================================
// Mock Test "are you leaving?" guard — a running test's timer/answers would
// otherwise be silently discarded by any in-app navigation away from it.
// ============================================================
let _pendingLeaveAction = null;

function _confirmLeaveMockTest(onConfirmLeave) {
    _pendingLeaveAction = onConfirmLeave;
    document.getElementById('mock-leave-modal').style.display = 'flex';
}

document.getElementById('mock-leave-yes-btn').addEventListener('click', () => {
    document.getElementById('mock-leave-modal').style.display = 'none';
    const action = _pendingLeaveAction;
    _pendingLeaveAction = null;
    if (_mockTestState.timerHandle) { clearInterval(_mockTestState.timerHandle); _mockTestState.timerHandle = null; }
    if (action) action();
});

document.getElementById('mock-leave-keepgoing-btn').addEventListener('click', () => {
    document.getElementById('mock-leave-modal').style.display = 'none';
    _pendingLeaveAction = null;
});

// Real browser-level navigation (refresh, close tab, typed URL) can't be
// intercepted with a custom modal — browsers only allow the native prompt,
// and only if beforeunload is cancelled.
window.addEventListener('beforeunload', e => {
    if (_mockTestState.timerHandle) {
        e.preventDefault();
        e.returnValue = '';
    }
});

document.getElementById('sidebar-logo-btn').addEventListener('click', () => exitToLanding());
// [data-goto-tab] opens a page; on Test Yourself, [data-goto-mode] also opens one of its three modes.
document.querySelectorAll('[data-goto-tab]').forEach(btn => btn.addEventListener('click', () => {
    switchTab(btn.dataset.gotoTab);
    if (btn.dataset.gotoMode && btn.dataset.gotoTab === 'mocktests' && authLoad()) _showTyourselfMode(btn.dataset.gotoMode);
}));

// ── Saved results: the Overview and each tool reopen the last one instead of a blank form ──
let _overviewCache = null;
async function _latestResults(force) {
    if (_overviewCache && !force) return _overviewCache;
    const auth = authLoad();
    if (!auth?.token) return null;
    try {
        const res = await fetch(`${API_BASE}/api/overview`, { headers: { Authorization: `Bearer ${auth.token}` } });
        _overviewCache = res.ok ? await res.json() : null;
    } catch { _overviewCache = null; }
    return _overviewCache;
}

function _shortDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

async function loadHomeOverview() {
    const section = document.getElementById('home-overview-section');
    const auth = authLoad();
    if (!auth?.token) { section.style.display = 'none'; return; }
    try {
        const res = await fetch(`${API_BASE}/api/overview`, { headers: { Authorization: `Bearer ${auth.token}` } });
        if (!res.ok) { section.style.display = 'none'; return; }
        const data = await res.json();
        _overviewCache = data;
        // Signed in, the results row is always there: a card with no result yet says so and offers the first step,
        // so a new account's Overview is already about them, not the same page a stranger sees.
        section.style.display = '';
        const hasAny = !!data.mock_result || !!_advice('overviewHasAny', data);
        document.getElementById('home-start-title').textContent = hasAny ? 'What to do next' : 'Where to start';
        const empty = {
            ...arrowAdviceTools.overviewEmpty,
            mock_result: ['overview-card-mock', 'overview-mock-body', 'No tests yet. A topic test shows where your marks go.'],
        };
        _advice('renderOverviewGpa');
        for (const [key, [cardId, bodyId, text]] of Object.entries(empty)) {
            const card = document.getElementById(cardId), has = !!data[key];
            if (!card) continue;   // the live site is sent without the hidden tools' cards
            card.hidden = false;
            card.classList.toggle('home-result--empty', !has);
            card.querySelectorAll('.btn-small').forEach(b => { b.hidden = b.hasAttribute('data-empty-action') ? has : !has; });
            if (!has) document.getElementById(bodyId).innerHTML = `<p>${text}</p>`;
        }

        if (data.mock_result) {
            const p = data.mock_result.payload;
            const subjectName = p.subject_code ? `${_ppSubject(p.subject_code)?.name || 'subject'} (${p.subject_code})` : '';
            document.getElementById('overview-mock-body').innerHTML = `
                <p class="home-result__value">${p.score} of ${p.max_score} marks</p>
                <p>${(p.results || []).filter(r => r.verdict === 'Correct').length} of ${(p.results || []).filter(r => r.verdict !== 'Not marked').length} questions right${subjectName ? ` in ${_esc(subjectName)}` : ''}</p>
                <p class="home-result__date">${_shortDate(data.mock_result.created_at)}</p>`;
            // The next step follows the test: practise that subject's weak topics (only once there are topics).
            const topics = new Set((p.results || []).map(r => r.topic).filter(Boolean));
            document.querySelector('#overview-card-mock .btn-small').hidden = topics.size < 2;
            if (subjectName) {
                const card = document.getElementById('home-start-practise');
                card.dataset.gotoMode = topics.size >= 2 ? 'weakness' : 'topical';
                card.querySelector('.home-start__name').textContent = `Practise ${_ppSubject(p.subject_code)?.name || subjectName}`;
                card.querySelector('.home-start__line').textContent = topics.size >= 2
                    ? 'New questions on the topics your last test lost marks on.'
                    : 'Practice questions from that subject, one at a time.';
            }
        }
        _advice('overviewCards', data);   // the hidden advice tools' results
    } catch { section.style.display = 'none'; }
}
// The Overview's subtitle only promises results to someone who can have them.
function _homeSubtitle() {
    TAB_SUBTITLES.home = authLoad()?.token ? 'Your latest results, and every tool in one place' : 'Where to start, and every tool in one place';
    if (appState.currentTab === 'home') document.getElementById('page-subtitle').textContent = TAB_SUBTITLES.home;
}

function _setAuthWall(tabName, show) {
    const wall = document.getElementById(`${tabName}-auth-wall`);
    if (!wall) return;
    wall.classList.toggle('visible', show);
    [...wall.parentElement.children].forEach(el => { if (el !== wall) el.toggleAttribute('inert', show); });
}

// Bind sidebar buttons. Each is named by its tool (the label is hidden on phones, where the menu is icons only).
document.querySelectorAll('.nav-btn, #nav-help-btn').forEach(btn => {
    btn.addEventListener('click', () => { switchTab(btn.dataset.tab); _sidebarSheet(false); _announce(`${TAB_NAMES[btn.dataset.tab] || btn.textContent.trim()} page`); });
    const name = btn.querySelector('span:not(.nav-letter)')?.textContent.trim();
    if (name) btn.setAttribute('aria-label', name);
});

// ── Sidebar tooltips: one line on what each tool does, shown on hover and on keyboard focus (laptop layout only) ──
const _navTip = Object.assign(document.createElement('div'), { id: 'nav-tip', className: 'nav-tip', role: 'tooltip', hidden: true });
document.body.appendChild(_navTip);
let _navTipTimer = 0;
function _showNavTip(btn, delay) {
    clearTimeout(_navTipTimer);
    const text = TAB_SUBTITLES[btn.dataset.tab];
    if (!text || window.matchMedia('(max-width: 768px)').matches) return;
    _navTipTimer = setTimeout(() => {
        const key = _TAB_SHORTCUT[btn.dataset.tab];
        _navTip.innerHTML = `${_esc(text)}${key ? `<span class="nav-tip__key">g then ${key}</span>` : btn.dataset.tab === 'help' ? '<span class="nav-tip__key">?</span>' : ''}`;
        _navTip.hidden = false;
        const r = btn.getBoundingClientRect();
        _navTip.style.left = `${r.right + 10}px`;
        _navTip.style.top = `${Math.max(8, Math.min(window.innerHeight - _navTip.offsetHeight - 8, r.top + r.height / 2 - _navTip.offsetHeight / 2))}px`;
        btn.setAttribute('aria-describedby', 'nav-tip');
    }, delay);
}
function _hideNavTip() {
    clearTimeout(_navTipTimer);
    _navTip.hidden = true;
    document.querySelectorAll('[aria-describedby="nav-tip"]').forEach(b => b.removeAttribute('aria-describedby'));
}
document.querySelectorAll('.sidebar .nav-btn, #nav-help-btn').forEach(btn => {
    btn.addEventListener('mouseenter', () => _showNavTip(btn, 450));
    btn.addEventListener('mouseleave', _hideNavTip);
    btn.addEventListener('focus', () => { if (btn.matches(':focus-visible')) _showNavTip(btn, 0); });
    btn.addEventListener('blur', _hideNavTip);
    btn.addEventListener('click', _hideNavTip);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') _hideNavTip(); });
document.querySelector('.sidebar .nav-menu')?.addEventListener('scroll', _hideNavTip, { passive: true });

// ── Phones: the sidebar footer (account, Help, dark mode) opens from the menu button as a sheet ──
const _sidebarScrim = Object.assign(document.createElement('div'), { className: 'sidebar-scrim', hidden: true });
document.body.appendChild(_sidebarScrim);
// ── Heading outline: every tool page's title is the h1, and its cards and steps are written as h3 (h4, h5 below
// them) for their look. Screen readers navigate by level, so each heading is given the level it really has in the
// page: never more than one below the heading before it. Tags (and so the look) stay as they are.
function _fixHeadingOutline() {
    const main = document.querySelector('.main-content');
    if (!main) return;
    let prev = 1;   // the page title
    main.querySelectorAll('.tab-section.active h1, .tab-section.active h2, .tab-section.active h3, .tab-section.active h4, .tab-section.active h5, .tab-section.active h6').forEach(h => {
        if (!h.getClientRects().length) return;   // hidden steps and panels don't count
        const tag = Number(h.tagName[1]);
        const level = Math.min(tag, prev + 1);
        if (level !== tag) h.setAttribute('aria-level', String(level)); else h.removeAttribute('aria-level');
        prev = level;
    });
}
let _outlineQueued = false;
new MutationObserver(() => {
    if (_outlineQueued) return;
    _outlineQueued = true;
    requestAnimationFrame(() => { _outlineQueued = false; _fixHeadingOutline(); });
}).observe(document.querySelector('.main-content') || document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });

// ── Phones: the chat button steps aside while a step's buttons (Next, Back, Check…) are on screen, so it never
// covers them; it comes back as soon as they scroll away. ──
(function () {
    const fab = document.getElementById('chat-fab');
    if (!fab || !('IntersectionObserver' in window)) return;
    const showing = new Set();
    let typing = false;   // a text field has focus: the keyboard is up and the button would sit on the form
    const update = () => document.body.classList.toggle('fab-yield', typing || [...showing].some(el => el.offsetParent));
    const io2 = new IntersectionObserver(entries => {
        entries.forEach(en => en.isIntersecting ? showing.add(en.target) : showing.delete(en.target));
        update();
    }, { rootMargin: '0px 0px 0px 0px', threshold: 0 });
    // Step buttons anywhere on screen (as before); buttons, answer options and the footer link when they reach the
    // strip of screen the chat button covers.
    const STEP = '.wizard-actions, .diagnostic-actions, .paste-grades__actions';
    const LOW = '.main-content button[type="submit"], .main-content .form-actions, #topical-mcq-options label, .topical-deck-next, .acct-section .btn, .app-copyright, .pp-source--below';
    let bottomIO = null;   // watches only the bottom 15% of the screen, where the button sits
    const makeBottom = () => {
        bottomIO?.disconnect();
        bottomIO = new IntersectionObserver(entries => {
            entries.forEach(en => en.isIntersecting ? showing.add(en.target) : showing.delete(en.target));
            update();
        }, { rootMargin: '-85% 0px 0px 0px', threshold: 0 });   // a share, not pixels: innerHeight isn't settled at load on phones
        document.querySelectorAll(LOW).forEach(el => bottomIO.observe(el));
    };
    const watch = () => {
        document.querySelectorAll(STEP).forEach(el => io2.observe(el));
        document.querySelectorAll(LOW).forEach(el => bottomIO?.observe(el));
    };
    makeBottom(); watch();
    new MutationObserver(watch).observe(document.querySelector('.main-content') || document.body, { childList: true, subtree: true });
    document.addEventListener('focusin', e => { typing = !!e.target.closest?.('.main-content input:not([type=checkbox]):not([type=radio]), .main-content textarea, .main-content select'); update(); });
    document.addEventListener('focusout', () => { typing = false; setTimeout(update, 0); });
})();

// On a touch screen there's nothing to drop: upload boxes offer the camera instead.
if (window.matchMedia('(pointer: coarse)').matches) {
    document.querySelectorAll('#tab-diagnostics .drop-pane > .section-description, #tab-diagnostics .drop-pane > p').forEach(p => {
        p.innerHTML = p.innerHTML.replace(/,? or paste one \(Ctrl\+V\)/, '');
    });
    document.querySelectorAll('.upload-dropzone p, .diag-ms-drop p').forEach(p => {
        p.innerHTML = p.innerHTML.replace(/^Drop a photo or PDF here, or/, 'Take a photo or').replace(/^Drop the mark scheme here, or/, 'Add the mark scheme: take a photo or');
    });
}

// Scripted: until there's a result, the results panel shows a short example of a report instead of an empty box.
document.addEventListener('DOMContentLoaded', () => {
    const ph = document.getElementById('diagnostic-placeholder');
    if (!ph || typeof renderStructuredQuiz !== 'function') return;
    const ex = document.createElement('div');
    ex.className = 'diag-example';
    ex.innerHTML = '<p class="diag-example__label">Example of a marked answer</p><div id="diag-example-report"></div>';
    ph.appendChild(ex);
    const rep = document.getElementById('diag-example-report');
    renderStructuredQuiz(_SCRIPTED_SAMPLE.slice(0, 1), rep, 'example');
    // Only the marked question: no score block, no working buttons, no "ask" link. It's a picture, so it's inert.
    rep.querySelectorAll(':scope > :not(.structured-card), .mcq-ask-row, .remediation-box').forEach(el => (el.closest('.eval-section') || el).remove());
    ex.inert = true;
    ex.setAttribute('aria-label', 'Example of a marked answer');
});

function _sidebarSheet(open) {
    const footer = document.getElementById('sidebar-footer'), btn = document.getElementById('sidebar-more-btn');
    if (!footer || !btn) return;
    if (open === footer.classList.contains('is-open')) return;
    if (open && !footer.querySelector('.sheet-tools')) {
        const list = document.createElement('nav');
        list.className = 'sheet-tools';
        list.setAttribute('aria-label', 'All tools');
        list.innerHTML = '<p class="sheet-tools__head">All tools</p>' + [...document.querySelectorAll('.sidebar .nav-menu .nav-btn[data-tab]')]
            .filter(b => (!b.hidden && b.offsetParent !== null || b.dataset.tab !== 'admin') && !(_verdictOff() && _VERDICT_TABS.has(b.dataset.tab)))
            .map(b => `<button type="button" class="sheet-tools__item" data-tab="${b.dataset.tab}">${_esc(TAB_NAMES[b.dataset.tab] || b.getAttribute('aria-label') || '')}</button>`).join('');
        list.addEventListener('click', e => { const t = e.target.closest('[data-tab]'); if (t) { switchTab(t.dataset.tab); _sidebarSheet(false); } });
        footer.prepend(list);
    }
    footer.classList.toggle('is-open', open);
    _sidebarScrim.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (open) footer.querySelector('button:not([style*="none"]), a')?.focus();
}
document.getElementById('sidebar-more-btn')?.addEventListener('click', () => _sidebarSheet(!document.getElementById('sidebar-footer').classList.contains('is-open')));
_sidebarScrim.addEventListener('click', () => _sidebarSheet(false));
document.getElementById('sidebar-footer')?.addEventListener('click', e => { if (e.target.closest('button:not([data-theme-toggle])')) setTimeout(() => _sidebarSheet(false), 0); });
document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && document.getElementById('sidebar-footer')?.classList.contains('is-open')) { _sidebarSheet(false); document.getElementById('sidebar-more-btn').focus(); }
});
window.matchMedia('(max-width: 768px)').addEventListener?.('change', e => { if (!e.matches) _sidebarSheet(false); });

// ── Help page: each tool name opens the tool; the tour button runs the quick tour (signing in first) ──
document.getElementById('tab-help')?.addEventListener('click', e => {
    const open = e.target.closest('[data-help-open]');
    if (open) switchTab(open.dataset.helpOpen);
});
document.getElementById('help-tour-btn')?.addEventListener('click', () => {
    if (authLoad()?.token) { startTour(); return; }
    try { sessionStorage.setItem('arrow_tour', 'pending'); } catch (e) {}
    openModal('login');
});

// ── Search (Ctrl K, or the button in every page header): every tool and help topic, typed or arrowed to ──
const _SEARCH_EXTRA = [
    { label: 'Find a past paper by its code', hint: 'Past Papers · press /', keys: 'paper code mark scheme', run: () => { switchTab('past-papers'); setTimeout(() => document.getElementById('pp-code')?.focus(), 80); } },
    { label: 'Sign in', hint: 'Your account', keys: 'sign in log in login account', signedOut: true, run: () => openModal('login') },
    { label: 'Create a free account', hint: 'Your account', keys: 'sign up register create account', signedOut: true, run: () => openModal('register') },
    { label: 'Keyboard shortcuts', hint: 'Help', keys: 'keys shortcut', run: () => _openHelpAt('help-keys') },
    { label: 'Take the quick tour', hint: 'Help', keys: 'tour walkthrough guide', run: () => document.getElementById('help-tour-btn')?.click() },
    { label: 'How many AI uses do I get?', hint: 'Help · 10 per tool a day', keys: 'limit quota allowance', run: () => _openHelpAt('help-notes') },
    { label: 'Which tools need an account?', hint: 'Help', keys: 'account sign in lock', run: () => _openHelpAt('help-notes') },
    { label: 'Switch between light and dark mode', hint: 'Appearance', keys: 'theme dark light', run: () => document.querySelector('.sidebar [data-theme-toggle]')?.click() },
];
// Search also takes a paper code ("9702/22/M/J/23", "9702_s23_qp_22") or a subject ("physics", "9709"):
// these results come first and open the paper, or the subject's past papers and statistics.
function _ppOpenCode(raw) {
    switchTab('past-papers');
    setTimeout(() => {
        document.querySelector('.pp-mode[data-pp-mode="code"]')?.click();
        const box = document.getElementById('pp-code');
        box.value = raw;
        findPastPaperByCode();
    }, 80);
}
function _ppOpenSubject(level, code) {
    switchTab('past-papers');
    setTimeout(() => {
        document.querySelector('.pp-mode[data-pp-mode="browse"]')?.click();
        const lv = document.getElementById('pp-b-level');
        if (lv.value !== level) { lv.value = level; lv.dispatchEvent(new Event('change', { bubbles: true })); }
        document.getElementById('pp-b-subject').value = code;
        browsePastPapers();
    }, 80);
}
function _openSubjectStats(code) {
    switchTab('dashboard');
    setTimeout(() => {
        const sel = document.getElementById('db-subject');
        if ([...sel.options].some(o => o.value === code)) { sel.value = code; sel.dispatchEvent(new Event('change')); }
    }, 80);
}
function _searchQueryItems(q) {
    q = q.trim();
    if (q.length < 2) return [];
    const out = [];
    const looksLikePaper = /^\d{4}\s*[\/_ ]/.test(q) || /^\d{4}_[smw]\d{2}/i.test(q);
    if (looksLikePaper) {
        const parsed = _ppParseCode(q);
        const better = typeof parsed === 'string' || !_ppKnownCode(parsed.code) ? _ppQuickTip(q)?.codes[0] || null : null;
        const subj = [...PP_SUBJECTS.O, ...PP_SUBJECTS.A].find(([c]) => c === (better || q).slice(0, 4));
        out.push(better
            ? { label: `Open paper ${better}`, hint: `Past Papers · ${q} written the Cambridge way${subj ? ` · ${subj[1]}` : ''}`, run: () => _ppOpenCode(better) }
            : typeof parsed === 'string'
            ? { label: `Find paper ${q}`, hint: `Past Papers · ${parsed}`, run: () => _ppOpenCode(q) }
            : { label: `Open paper ${q.toUpperCase()}`, hint: `Past Papers${subj ? ` · ${subj[1]}` : ''}`, run: () => _ppOpenCode(q) });
    }
    const key = _normSubject(q);
    const subjects = [...PP_SUBJECTS.O.map(s => ['O', ...s]), ...PP_SUBJECTS.A.map(s => ['A', ...s])]
        .filter(([, c, n]) => c === q.slice(0, 4) || (key.length >= 3 && _normSubject(n).includes(key)))
        .slice(0, 4);
    subjects.forEach(([lv, c, n]) => {
        const lvName = lv === 'A' ? 'A Level' : 'O Level';
        out.push({ label: `${n} past papers`, hint: `${lvName} · ${c}`, run: () => _ppOpenSubject(lv, c) });
        if (appState.subjects.some(s => s.code === c)) out.push({ label: `${n} results statistics`, hint: `Subject Analytics · ${lvName}`, run: () => _openSubjectStats(c) });
    });
    return out;
}
function _searchItems() {
    const signedIn = !!authLoad(), admin = !!authLoad()?.is_admin;
    const tools = Object.keys(TAB_NAMES).filter(t => (t !== 'admin' || admin) && (t !== 'profile' || signedIn) && !(_verdictOff() && _VERDICT_TABS.has(t)))
        .map(t => ({ label: TAB_NAMES[t], hint: `${TAB_SUBTITLES[t] || ''}${_TAB_SHORTCUT[t] ? ` · g then ${_TAB_SHORTCUT[t]}` : ''}`, keys: t, run: () => switchTab(t) }));
    // Extras that open a hidden tool stay out of the results on the live site.
    return [...tools, ..._SEARCH_EXTRA.filter(x => !(x.tab && _verdictOff() && _VERDICT_TABS.has(x.tab)) && !(x.signedOut && signedIn))];
}
let _searchEl = null, _searchReturn = null;
function openSearch() {
    if (_searchEl) return;
    _searchReturn = document.activeElement;
    _searchEl = document.createElement('div');
    _searchEl.className = 'search-backdrop';
    _searchEl.innerHTML = `<div class="search-dialog" role="dialog" aria-modal="true" aria-label="Search tools and help">
        <div class="search-dialog__field"><i data-lucide="search"></i>
            <input type="text" id="search-input" role="combobox" aria-expanded="true" aria-controls="search-list" aria-autocomplete="list" placeholder="Search tools, subjects or a paper code" autocomplete="off" spellcheck="false">
            <kbd>Esc</kbd></div>
        <ul class="search-dialog__list" id="search-list" role="listbox" aria-label="Results"></ul>
        <p class="search-dialog__foot">Arrows to move, Enter to open</p>
    </div>`;
    document.body.appendChild(_searchEl);
    lucide.createIcons();
    const input = _searchEl.querySelector('#search-input'), list = _searchEl.querySelector('#search-list');
    let items = [], cur = 0;
    const draw = () => {
        const q = input.value.trim().toLowerCase();
        items = [..._searchQueryItems(input.value), ..._searchItems().filter(i => !q || `${i.label} ${i.hint} ${i.keys}`.toLowerCase().includes(q))].slice(0, 9);
        cur = Math.min(cur, Math.max(0, items.length - 1));
        list.innerHTML = items.length ? items.map((i, n) => `<li role="option" id="search-opt-${n}" class="search-opt${n === cur ? ' is-current' : ''}" aria-selected="${n === cur}" data-n="${n}"><span class="search-opt__label">${_esc(i.label)}</span><span class="search-opt__hint">${_esc(i.hint)}</span></li>`).join('')
            : '<li class="search-empty">Nothing matches. Try a tool, a subject like "Physics", or a paper code like 9702/22/M/J/23.</li>';
        input.setAttribute('aria-activedescendant', items.length ? `search-opt-${cur}` : '');
    };
    const pick = n => { const i = items[n]; if (!i) return; closeSearch(false); i.run(); };
    input.addEventListener('input', () => { cur = 0; draw(); });
    input.addEventListener('keydown', e => {
        if (e.key === 'ArrowDown') { e.preventDefault(); cur = (cur + 1) % Math.max(1, items.length); draw(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); cur = (cur - 1 + items.length) % Math.max(1, items.length); draw(); }
        else if (e.key === 'Enter') { e.preventDefault(); pick(cur); }
        else if (e.key === 'Escape') { e.preventDefault(); closeSearch(true); }
        else if (e.key === 'Tab') e.preventDefault();
    });
    list.addEventListener('click', e => { const o = e.target.closest('[data-n]'); if (o) pick(Number(o.dataset.n)); });
    _searchEl.addEventListener('mousedown', e => { if (e.target === _searchEl) closeSearch(true); });
    draw();
    input.focus();
}
function closeSearch(restore) {
    if (!_searchEl) return;
    _searchEl.remove(); _searchEl = null;
    if (restore) _searchReturn?.focus?.();
}
document.getElementById('open-search-btn')?.addEventListener('click', openSearch);
document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); _searchEl ? closeSearch(true) : openSearch(); }
});

// ── "How this page works": the Help page, at this tool's own entry ──
function _openHelpAt(id) {
    switchTab('help');
    setTimeout(() => {
        const el = document.getElementById(id);
        if (!el) return;
        el.scrollIntoView({ behavior: _smooth(), block: 'center' });
        el.classList.remove('is-pointed'); void el.offsetWidth; el.classList.add('is-pointed');
        const target = el.querySelector('button, h3') || el;
        target.focus?.({ preventScroll: true });
    }, 80);
}
document.getElementById('page-help-btn')?.addEventListener('click', () => {
    const tab = appState.currentTab, entry = document.getElementById(`help-${tab}`);
    if (!entry) { _openHelpAt(`help-${tab}`); return; }
    const parts = [...entry.querySelectorAll(':scope > p')].map(p => p.classList.contains('help-tool__need')
        ? `<p class="help-tool__need"><strong>What you need:</strong> ${p.innerHTML.replace(/<span>[^<]*<\/span>\s*/, '')}</p>`
        : `<p>${p.innerHTML}</p>`).join('');
    const extra = _PAGE_HELP_EXTRA[tab] ? `<div class="page-help-extra">${_PAGE_HELP_EXTRA[tab]}</div>` : '';
    showNoticeModal('', `How ${TAB_NAMES[tab] || 'this page'} works`, {
        html: `<span class="page-help">${parts}${extra}</span>`,
        actions: [{ label: 'All of Help', run: () => _openHelpAt(`help-${tab}`) }],
    });
});
// More to say on some pages than the Help list carries: the words a student meets in the results.
const _PAGE_HELP_EXTRA = {
    'past-papers': '<p><strong>Answer pad</strong>: open a paper (View) and the pad sits beside it on a laptop or desktop. Write with a stylus, your finger or the mouse. Choose <strong>Select</strong> (or hold Shift) and drag a box around one answer, add the question number, then pick <strong>Check my answer</strong> to mark it in Scripted against the paper\'s mark scheme, or <strong>Ask Arrow AI</strong> for help with it. The pad keeps your writing in this browser, one pad for each paper, and sends only the part you select. Ctrl Z undoes.</p>',
};

// ── Keyboard shortcuts (listed on the help page). Ignored while typing, with a modifier held, or while a
// dialog, the sign-in page or the tour is open, so they never steal a key from something else. ──
const _SHORTCUT_TABS = { o: 'home', d: 'dashboard', s: 'diagnostics', n: 'notes-quiz', p: 'past-papers', t: 'mocktests', m: 'profile' };
const _TAB_SHORTCUT = Object.fromEntries(Object.entries(_SHORTCUT_TABS).map(([k, t]) => [t, k]));
let _shortcutG = 0;
document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (_authPageOpen() || _searchEl || document.querySelector('.tour-card, .modal-backdrop[style*="flex"], .modal-backdrop.open')) return;
    if (_shortcutG && Date.now() - _shortcutG < 1200 && _SHORTCUT_TABS[e.key.toLowerCase()]) {
        _shortcutG = 0;
        e.preventDefault();
        if (_SHORTCUT_TABS[e.key.toLowerCase()] === 'profile' && !authLoad()) return;
        if (_verdictOff() && _VERDICT_TABS.has(_SHORTCUT_TABS[e.key.toLowerCase()])) return;
        switchTab(_SHORTCUT_TABS[e.key.toLowerCase()]);
        _focusPageTitle();
        return;
    }
    _shortcutG = 0;
    if (e.key === 'g') { _shortcutG = Date.now(); return; }
    if (e.key === '?') { e.preventDefault(); switchTab('help'); _focusPageTitle(); return; }
    if (e.key === '/') {
        e.preventDefault();
        if (appState.currentTab !== 'past-papers') switchTab('past-papers');
        setTimeout(() => {
            document.querySelector('#tab-past-papers [data-pp-mode="code"]:not(.active)')?.click();
            document.getElementById('pp-code')?.focus();
        }, 60);
    }
});

// ============================================================
// API Helpers
// ============================================================
let _noticeReturnFocus = null;
let _noticeOnDismiss = null;   // set by _askConfirm/_askText: runs when the dialog closes without its action
// opts.steps: things the student can try, shown as a short list. opts.actions: [{ label, run }] buttons that
// do the next step (the first is the main one); the plain button then says "Close". opts.html: trusted markup
// in place of the message text (the in-page help).
function showNoticeModal(message, title = 'Notice', opts = {}) {
    const pending = _noticeOnDismiss; _noticeOnDismiss = null; pending?.();   // a question replaced by a new dialog counts as declined
    const modal = document.getElementById('notice-modal');
    if (!modal) { alert(message); return; }
    document.getElementById('notice-modal-title').textContent = title;
    const msg = document.getElementById('notice-modal-message');
    if (opts.html) msg.innerHTML = opts.html; else msg.textContent = message;
    const steps = document.getElementById('notice-modal-steps');
    steps.innerHTML = (opts.steps || []).map(s => `<li>${_esc(s)}</li>`).join('');
    steps.hidden = !(opts.steps || []).length;
    const acts = document.getElementById('notice-modal-actions');
    acts.querySelectorAll('[data-notice-action]').forEach(b => b.remove());
    const ok = document.getElementById('notice-modal-ok-btn');
    const actions = opts.actions || [];
    actions.forEach((a, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        // a.danger: something that can't be undone. Calm ink outline, never the teal every positive action wears.
        b.className = `btn ${a.danger ? 'btn-danger-quiet' : i === 0 ? 'btn-primary' : 'btn-secondary'}`;
        b.dataset.noticeAction = '';
        b.textContent = a.label;
        b.addEventListener('click', async () => {
            if (a.submit) {   // a.submit() → an error message keeps the dialog open; nothing closes it
                b.disabled = true;
                let err;
                try { err = await a.submit(); } finally { b.disabled = false; }
                if (err) return;
            }
            _noticeOnDismiss = null; _closeNoticeModal(false); a.run?.();
        });
        acts.appendChild(b);
    });
    // A question (opts.cancel) reads Cancel, then the action, like every other form in Arrow; a notice with next
    // steps puts them first and ends with Close.
    ok.textContent = opts.cancel ? 'Cancel' : actions.length ? 'Close' : 'OK';
    ok.className = actions.length ? 'btn btn-secondary' : 'btn btn-primary';
    if (opts.cancel) acts.prepend(ok); else acts.appendChild(ok);
    _noticeReturnFocus = document.activeElement;
    modal.style.display = 'flex';
    lucide.createIcons();
    // focus the safe choice when the action can't be undone
    (actions.some(a => a.danger) ? ok : acts.querySelector('[data-notice-action]') || ok).focus();
}
// After an AI tool fails: what to try, and buttons that do it.
function _aiFailNotice(title, message, { retry, change, changeLabel, steps }) {
    showNoticeModal(message, title, {
        steps: steps || [],
        actions: [
            ...(retry ? [{ label: 'Try again', run: retry }] : []),
            ...(change ? [{ label: changeLabel || 'Change the photos', run: change }] : []),
        ],
    });
}
function _closeNoticeModal(restore = true) {
    const modal = document.getElementById('notice-modal');
    if (!modal || modal.style.display === 'none') return;
    modal.style.display = 'none';
    if (restore !== false && _noticeReturnFocus && document.contains(_noticeReturnFocus)) _noticeReturnFocus.focus();
    _noticeReturnFocus = null;
    const dismissed = _noticeOnDismiss; _noticeOnDismiss = null; dismissed?.();
}
// Arrow's own dialog in place of the browser's confirm() and prompt(). Both resolve false/null when dismissed.
// danger: the action can't be undone (calm outline, focus starts on Cancel).
function _askConfirm(title, message, confirmLabel, { danger = false } = {}) {
    return new Promise(resolve => {
        showNoticeModal(message, title, { cancel: true, actions: [{ label: confirmLabel, danger, run: () => resolve(true) }] });
        _noticeOnDismiss = () => resolve(false);
    });
}
// required: the message shown under the field when it's left empty. submit(value): runs with the dialog still open;
// returning a message shows it under the field and keeps the dialog open, so a wrong password can be typed again.
function _askText(title, message, { label, type = 'text', value = '', confirmLabel = 'Save', autocomplete = 'off', danger = false, required = '', submit = null } = {}) {
    return new Promise(resolve => {
        const html = `<p>${_esc(message)}</p><label class="notice-field"><span>${_esc(label)}</span>
            <input id="notice-input" type="${type}" value="${_esc(value)}" autocomplete="${autocomplete}" spellcheck="false"></label>`;
        const field = () => document.getElementById('notice-input');
        const check = async () => {
            const v = field().value;
            const err = (required && !v.trim()) ? required : submit ? await submit(v) : '';
            if (err) showFieldError(field(), err);
            return err;
        };
        showNoticeModal('', title, { html, cancel: true, actions: [{ label: confirmLabel, danger, submit: check, run: () => resolve(field().value) }] });
        _noticeOnDismiss = () => resolve(null);
        const input = document.getElementById('notice-input');
        input.addEventListener('keydown', e => {   // Enter does what the primary button does
            if (e.key === 'Enter') { e.preventDefault(); document.querySelector('#notice-modal-actions [data-notice-action]')?.click(); }
        });
        input.addEventListener('input', () => clearFieldError(input));
        input.focus(); input.select();
    });
}
document.getElementById('notice-modal-close')?.addEventListener('click', () => _closeNoticeModal());
document.getElementById('notice-modal-ok-btn')?.addEventListener('click', () => _closeNoticeModal());
document.addEventListener('keydown', e => { if (e.key === 'Escape') _closeNoticeModal(); });
document.addEventListener('keydown', e => {
    const modal = document.getElementById('notice-modal');
    if (e.key !== 'Tab' || !modal || modal.style.display === 'none') return;
    const f = [...modal.querySelectorAll('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(x => !x.disabled && x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (!modal.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && _authPageOpen() && !document.querySelector('.modal-backdrop.open:not(#auth-modal)')) closeModal();
});

// ── Tab lists (Past Papers modes, admin audience): Left/Right/Home/End move between tabs, as screen
// reader users expect; only the selected tab is in the Tab order. ──
document.addEventListener('keydown', e => {
    const tab = e.target.closest?.('[role="tab"]');
    if (!tab || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const tabs = [...tab.closest('[role="tablist"]').querySelectorAll('[role="tab"]')];
    let i = tabs.indexOf(tab);
    i = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    e.preventDefault();
    tabs[i].focus();
    tabs[i].click();
});
function _syncTabStops() {
    document.querySelectorAll('[role="tab"]').forEach(t => { t.tabIndex = t.getAttribute('aria-selected') === 'true' ? 0 : -1; });
}
document.addEventListener('click', e => { if (e.target.closest?.('[role="tab"]')) setTimeout(_syncTabStops, 0); });
document.addEventListener('DOMContentLoaded', _syncTabStops);

// ── Forms check themselves (novalidate) so every message looks the same: the browser's own bubbles are
// replaced by showFieldError next to the first field that needs fixing. Runs before each form's own handler.
function _fieldName(el) {
    const label = el.id && document.querySelector(`label[for="${el.id}"]`);
    const text = (label?.firstChild?.textContent || label?.textContent || el.getAttribute('aria-label') || el.placeholder || 'this').trim();
    return text.replace(/[:*]$/, '').toLowerCase();
}
function _fieldMessage(el) {
    const v = el.validity;
    if (v.valueMissing) {   // a label that already says "your" ("Your message") isn't given a second one
        const name = _fieldName(el).replace(/^your\s+/, '');
        return el.tagName === 'SELECT' ? `Choose your ${name}.` : `Enter your ${name}.`;
    }
    if (v.typeMismatch && el.type === 'email') return 'Enter an email address like name@example.com.';
    if (v.tooShort) return `Use at least ${el.minLength} characters.`;
    if (v.patternMismatch) return el.title || `Check your ${_fieldName(el)}.`;
    if (v.rangeUnderflow || v.rangeOverflow) return `Enter a number from ${el.min} to ${el.max}.`;
    return el.validationMessage;
}
document.addEventListener('submit', e => {
    const form = e.target;
    if (!form.matches?.('form[novalidate]')) return;
    form.querySelectorAll('.field-error').forEach(p => { if (p.previousElementSibling) clearFieldError(p.previousElementSibling); else p.remove(); });
    const bad = [...form.elements].filter(el => el.willValidate && !el.checkValidity() && el.offsetParent !== null);
    if (!bad.length) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    bad.forEach(el => {
        // a password box sits in a wrapper with its show/hide button: put the message under the wrapper
        const anchor = el.closest('.input-pw-wrap') || el;
        showFieldError(anchor, _fieldMessage(el));
        if (anchor !== el) { el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', anchor._fieldError.id); }
    });
    bad[0].focus();
}, true);

// ── Upload areas and page slots are <div>s with click handlers: make them reachable and usable by keyboard ──
function _makeKeyboardButtons(root = document) {
    root.querySelectorAll('.upload-dropzone, .diag-slot').forEach(el => {
        if (el.dataset.kbd) return;
        el.dataset.kbd = '1';
        el.tabIndex = 0;
        el.setAttribute('role', 'button');
        if (el.classList.contains('diag-slot')) el.setAttribute('aria-label', `Add page ${Number(el.dataset.slot ?? el.dataset.notesSlot) + 1}: a photo or PDF`);
        el.addEventListener('keydown', e => {
            if (e.target !== el || (e.key !== 'Enter' && e.key !== ' ')) return;
            e.preventDefault();
            el.click();
        });
    });
}
document.addEventListener('DOMContentLoaded', () => _makeKeyboardButtons());

// ── Inline messages for things the student can fix (a missing subject, no file) ──
// Shown right after the control they're about, announced by screen readers, and cleared as soon as the
// student changes anything in that card. Server failures use showNoticeModal instead.
function showFieldError(anchor, message) {
    if (typeof anchor === 'string') anchor = document.getElementById(anchor);
    if (!anchor) { showNoticeModal(message, 'Check this'); return; }
    clearFieldError(anchor);
    const p = document.createElement('p');
    p.className = 'field-error';
    p.setAttribute('role', 'alert');
    p.id = `field-error-${Math.random().toString(36).slice(2, 9)}`;
    p.innerHTML = `<i data-lucide="alert-circle" aria-hidden="true"></i><span>${_esc(message)}</span>`;
    anchor.insertAdjacentElement('afterend', p);
    anchor._fieldError = p;
    if (anchor.matches('input, select, textarea')) {
        anchor.setAttribute('aria-invalid', 'true');
        anchor.setAttribute('aria-describedby', p.id);
        anchor.focus();
    }
    lucide.createIcons();
}
function clearFieldError(anchor) {
    if (!anchor) return;
    anchor._fieldError?.remove();
    anchor._fieldError = null;
    if (anchor.getAttribute?.('aria-invalid') === 'true') {
        anchor.removeAttribute('aria-invalid');
        anchor.removeAttribute('aria-describedby');
    }
}
['input', 'change'].forEach(type => document.addEventListener(type, e => {
    const scope = e.target.closest?.('.glass-card, .wizard-step, .tab-section');
    scope?.querySelectorAll('.field-error').forEach(p => {
        const anchor = p.previousElementSibling;
        if (anchor) clearFieldError(anchor); else p.remove();
    });
}, true));

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
function _rejectIfTooLarge(file) {
    if (file && file.size > MAX_UPLOAD_BYTES) {
        showNoticeModal('File must be no higher than 10 MB.', 'File too large');
        return true;
    }
    return false;
}

// ── AI daily allowance ──────────────────────────────────────────────────────
// Each AI feature allows a set number of uses a day per account (ai_quota_service.py).
// Every AI response carries X-AI-Remaining / X-AI-Reset: warn once few uses are left,
// and when they're used up, say when the allowance comes back (in the user's own time).
const AI_QUOTA_WARN_AT = 3;

function _aiResetText(res) {
    const reset = Number(res.headers.get('X-AI-Reset'));
    if (!reset) return '';
    const at = new Date(reset * 1000);
    const now = new Date();
    const tomorrow = new Date(now);
    tomorrow.setDate(now.getDate() + 1);
    const time = at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (at.toDateString() === now.toDateString()) return `${time} today`;
    if (at.toDateString() === tomorrow.toDateString()) return `${time} tomorrow`;
    return `${time} on ${at.toLocaleDateString([], { weekday: 'long' })}`;
}

function _aiQuotaWarn(res) {
    const left = res.headers.get('X-AI-Remaining');
    if (left === null || Number(left) > AI_QUOTA_WARN_AT) return;
    const n = Number(left);
    const when = _aiResetText(res);
    const msg = n === 0
        ? `That was your last use of this feature for now. It resets at ${when}.`
        : `Heads up: ${n} use${n === 1 ? '' : 's'} of this feature left today. It resets at ${when}.`;
    let toast = document.getElementById('ai-quota-toast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'ai-quota-toast';
        toast.className = 'ai-quota-toast';
        toast.setAttribute('role', 'status');
        document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.classList.add('is-visible');
    clearTimeout(toast._hideTimer);
    toast._hideTimer = setTimeout(() => toast.classList.remove('is-visible'), 7000);
}

// The message for a 429: built from the headers so the reset time is in local time.
async function _aiLimitMessage(res) {
    const data = await res.json().catch(() => ({}));
    const when = _aiResetText(res);
    if (!when) return data.detail || 'Please try again later.';
    const limit = res.headers.get('X-AI-Limit');
    return `You've used all ${limit ? limit + ' ' : ''}of today's uses of this feature. It resets at ${when}.`;
}

async function _showAiLimitReached(res) {
    showNoticeModal(await _aiLimitMessage(res), 'Daily limit reached');
}

function _showAccountStatusModal(message) {
    showNoticeModal(message, 'Account restricted');
}

// True when the last apiFetch already told the student why it failed (account restricted, daily limit).
let _apiFailureShown = false;
async function apiFetch(endpoint, options = {}) {
    _apiFailureShown = false;
    try {
        const auth = authLoad();
        const authHeader = auth?.token ? { 'Authorization': `Bearer ${auth.token}` } : {};
        const res = await fetch(`${API_BASE}${endpoint}`, {
            headers: { 'Content-Type': 'application/json', ...authHeader, ...options.headers },
            ...options,
        });
        if (res.status === 403) {
            const data = await res.json().catch(() => ({}));
            _showAccountStatusModal(data.detail || 'Access denied. Please contact the admin.');
            _apiFailureShown = true;
            return null;
        }
        if (res.status === 429) { await _showAiLimitReached(res); _apiFailureShown = true; return null; }
        if (!res.ok) throw new Error(`API error: ${res.status}`);
        _aiQuotaWarn(res);
        return await res.json();
    } catch (err) {
        console.error(`API call failed: ${endpoint}`, err);
        return null;
    }
}

// Set by apiUpload right before it returns null on a non-403 failure, so a caller that
// wants the server's specific reason (e.g. "This page is blank") can read it immediately
// after a failed call without changing apiUpload's existing null-on-failure contract.
let _lastUploadErrorDetail = '';

async function apiUpload(endpoint, file, extraFields = {}, withAuth = false, signal = null) {
    const formData = new FormData();
    formData.append('file', file);
    Object.entries(extraFields).forEach(([k, v]) => formData.append(k, v));
    const headers = {};
    if (withAuth) {
        const auth = authLoad();
        if (auth?.token) headers['Authorization'] = `Bearer ${auth.token}`;
    }
    _lastUploadErrorDetail = '';
    try {
        const res = await fetch(`${API_BASE}${endpoint}`, {
            method: 'POST',
            body: formData,
            headers,
            ...(signal ? { signal } : {}),
        });
        if (res.status === 403) {
            const data = await res.json().catch(() => ({}));
            _showAccountStatusModal(data.detail || 'Access denied. Please contact the admin.');
            _apiFailureShown = true;
            return null;
        }
        if (res.status === 429) { await _showAiLimitReached(res); _apiFailureShown = true; return null; }
        if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            _lastUploadErrorDetail = data.detail || '';
            throw new Error(`Upload error: ${res.status}`);
        }
        _aiQuotaWarn(res);
        return await res.json();
    } catch (err) {
        if (err.name !== 'AbortError') console.error(`Upload failed: ${endpoint}`, err);
        return null;
    }
}

// ============================================================
// Load Subjects
// ============================================================
// Runs on entering the admin tab and again once subjects load: opening /admin-panel
// directly enters the tab before they've arrived.
function _populateAdminSubjectSelects() {
    ['admin-mock-parse-subject', 'admin-mockbank-parse-subject'].forEach(id => {
        const sel = document.getElementById(id);
        if (sel && sel.options.length <= 1 && appState.subjects.length) {
            sel.innerHTML = '<option value="">Choose a subject</option>' +
                appState.subjects.map(s => `<option value="${s.code}">${_esc(s.name)} (${s.code})</option>`).join('');
        }
    });
}

async function loadSubjects() {
    const subjects = await apiFetch('/api/subjects');
    if (!subjects) {
        updateApiStatus(false);
        loadFallbackSubjects();
        return;
    }
    updateApiStatus(true);
    appState.subjects = subjects;
    populateSubjectDropdown();
    _advice('onSubjects');
    _populateAdminSubjectSelects();
    // A Level subjects loaded from the same list (filtered by level === 'A' when needed)
}

function loadFallbackSubjects() {
    // Hardcoded fallback for when API is unavailable
    appState.subjects = [
        { code: '4024', name: 'Mathematics D', category: 'Mathematics', practical_workload: 1, reading_writing_load: 3, content_density: 8 },
        { code: '4037', name: 'Additional Mathematics', category: 'Mathematics', practical_workload: 1, reading_writing_load: 3, content_density: 10 },
        { code: '5054', name: 'Physics', category: 'Sciences', practical_workload: 8, reading_writing_load: 4, content_density: 8 },
        { code: '5070', name: 'Chemistry', category: 'Sciences', practical_workload: 9, reading_writing_load: 4, content_density: 9 },
        { code: '5090', name: 'Biology', category: 'Sciences', practical_workload: 8, reading_writing_load: 6, content_density: 9 },
        { code: '5129', name: 'Combined Science', category: 'Sciences', practical_workload: 7, reading_writing_load: 4, content_density: 7 },
        { code: '2210', name: 'Computer Science', category: 'Computer Science', practical_workload: 7, reading_writing_load: 4, content_density: 8 },
        { code: '1123', name: 'English Language', category: 'Languages', practical_workload: 1, reading_writing_load: 10, content_density: 4 },
        { code: '2010', name: 'Literature in English', category: 'Humanities', practical_workload: 1, reading_writing_load: 10, content_density: 6 },
        { code: '2281', name: 'Economics', category: 'Business', practical_workload: 1, reading_writing_load: 7, content_density: 8 },
        { code: '7115', name: 'Business Studies', category: 'Business', practical_workload: 1, reading_writing_load: 8, content_density: 7 },
        { code: '7707', name: 'Accounting', category: 'Business', practical_workload: 1, reading_writing_load: 4, content_density: 9 },
        { code: '7100', name: 'Commerce', category: 'Business', practical_workload: 1, reading_writing_load: 6, content_density: 7 },
        { code: '5014', name: 'Environmental Management', category: 'Sciences', practical_workload: 6, reading_writing_load: 6, content_density: 8 },
        { code: '2069', name: 'Global Perspectives', category: 'Humanities', practical_workload: 6, reading_writing_load: 10, content_density: 5 },
        { code: '2147', name: 'History', category: 'Humanities', practical_workload: 1, reading_writing_load: 9, content_density: 7 },
        { code: '2035', name: 'Biblical Studies', category: 'Humanities', practical_workload: 1, reading_writing_load: 8, content_density: 6 },
        { code: '2251', name: 'Sociology', category: 'Humanities', practical_workload: 1, reading_writing_load: 9, content_density: 8 },
        { code: '6090', name: 'Art and Design', category: 'Creative', practical_workload: 9, reading_writing_load: 3, content_density: 5 },
        { code: '6130', name: 'Fashion and Textiles', category: 'Creative', practical_workload: 8, reading_writing_load: 3, content_density: 5 },
        { code: '7094', name: 'Bangladesh Studies', category: 'Humanities', practical_workload: 1, reading_writing_load: 9, content_density: 8 },
        { code: '3204', name: 'Bengali', category: 'Languages', practical_workload: 1, reading_writing_load: 9, content_density: 6 },
        { code: '2059', name: 'Pakistan Studies', category: 'Humanities', practical_workload: 1, reading_writing_load: 10, content_density: 9 },
        { code: '2058', name: 'Islamiyat', category: 'Humanities', practical_workload: 1, reading_writing_load: 9, content_density: 8 },
        { code: '3247', name: 'Urdu - First Language', category: 'Languages', practical_workload: 1, reading_writing_load: 9, content_density: 7 },
        { code: '3248', name: 'Urdu - Second Language', category: 'Languages', practical_workload: 1, reading_writing_load: 8, content_density: 6 },
        { code: '3015', name: 'French', category: 'Languages', practical_workload: 1, reading_writing_load: 8, content_density: 6 },
        { code: '3180', name: 'Arabic', category: 'Languages', practical_workload: 1, reading_writing_load: 8, content_density: 6 },
        { code: '9709', level: 'A', name: 'Mathematics', category: 'Mathematics', practical_workload: 1, reading_writing_load: 3, content_density: 9 },
        { code: '9702', level: 'A', name: 'Physics', category: 'Sciences', practical_workload: 9, reading_writing_load: 5, content_density: 9 },
        { code: '9701', level: 'A', name: 'Chemistry', category: 'Sciences', practical_workload: 9, reading_writing_load: 5, content_density: 9 },
        { code: '9700', level: 'A', name: 'Biology', category: 'Sciences', practical_workload: 8, reading_writing_load: 6, content_density: 9 },
        { code: '9618', level: 'A', name: 'Computer Science', category: 'Computer Science', practical_workload: 7, reading_writing_load: 4, content_density: 9 },
        { code: '9708', level: 'A', name: 'Economics', category: 'Business', practical_workload: 1, reading_writing_load: 7, content_density: 9 },
        { code: '9609', level: 'A', name: 'Business', category: 'Business', practical_workload: 2, reading_writing_load: 8, content_density: 8 },
        { code: '9093', level: 'A', name: 'English Language', category: 'Languages', practical_workload: 1, reading_writing_load: 10, content_density: 5 },
        { code: '9695', level: 'A', name: 'Literature in English', category: 'Humanities', practical_workload: 1, reading_writing_load: 10, content_density: 7 },
        { code: '9706', level: 'A', name: 'Accounting', category: 'Business', practical_workload: 1, reading_writing_load: 4, content_density: 9 },
        { code: '9231', level: 'A', name: 'Further Mathematics', category: 'Mathematics', practical_workload: 1, reading_writing_load: 3, content_density: 10 },
        { code: '9489', level: 'A', name: 'History', category: 'Humanities', practical_workload: 1, reading_writing_load: 10, content_density: 8 },
        { code: '9990', level: 'A', name: 'Psychology', category: 'Humanities', practical_workload: 3, reading_writing_load: 8, content_density: 8 },
    ];
    // Stamp remaining subjects (O Level entries above) as O Level
    appState.subjects = appState.subjects.map(s => ({...s, level: s.level || 'O'}));
    populateSubjectDropdown();
    _advice('onSubjects');
}

function updateApiStatus(online) {
    const badge = document.getElementById('api-status-badge');
    if (!badge) return;  // badge was removed from UI
    const indicator = badge.querySelector('.status-indicator');
    const text = badge.querySelector('.status-text');
    if (online) {
        indicator.classList.add('online');
        text.textContent = 'API Connected';
    } else {
        indicator.classList.remove('online');
        text.textContent = 'Offline Demo';
    }
}

// ============================================================
// Dashboard: Populate & Render
// ============================================================
function populateSubjectDropdown() {
    const select = document.getElementById('db-subject');
    select.innerHTML = '';

    const levels = [
        { key: 'O', label: 'O Level' },
        { key: 'A', label: 'A Level' },
    ];
    levels.forEach(({ key, label }) => {
        const subs = appState.subjects.filter(s => s.level === key);
        if (!subs.length) return;
        const group = document.createElement('optgroup');
        group.label = label;
        subs.forEach(s => {
            const opt = document.createElement('option');
            opt.value = s.code;
            opt.textContent = `${s.name} (${s.code})`;
            group.appendChild(opt);
        });
        select.appendChild(group);
    });
}

async function loadDashboardStats() {
    const subjectCode = document.getElementById('db-subject').value;
    const region = document.getElementById('db-region').value;

    const stats = await apiFetch(`/api/stats?region=${region}${subjectCode ? `&subject_code=${subjectCode}` : ''}`);

    if (stats && stats.length > 0) {
        renderDashboardFromAPI(stats);
    } else {
        renderDashboardEmpty();
    }
}

// Each stat is the average over the subjects in that year: one subject when a subject is chosen.
function _statsYearSummary(rows) {
    const n = rows.length || 1;
    const avg = fn => rows.reduce((sum, s) => sum + fn(s), 0) / n;
    return {
        pass: avg(s => s.pass_rate_pct),
        high: avg(s => s.grade_a_star_pct + s.grade_a_pct),
        aToC: avg(s => s.grade_a_star_pct + s.grade_a_pct + s.grade_b_pct + s.grade_c_pct),
    };
}

function _setDashboardEmpty(empty) {
    document.getElementById('db-empty').hidden = !empty;
    document.getElementById('grade-dist-chart').hidden = empty;
    document.getElementById('grade-dist-source').hidden = empty;
}

function renderDashboardFromAPI(stats) {
    const years = [...new Set(stats.map(s => s.year))].sort((a, b) => b - a);
    const latest = years[0];
    const latestYear = stats.filter(s => s.year === latest);
    const now = _statsYearSummary(latestYear);

    document.getElementById('stat-entries').textContent = now.pass.toFixed(1) + '%';
    document.getElementById('stat-high-grades').textContent = now.high.toFixed(1) + '%';
    document.getElementById('stat-pass-rate').textContent = now.aToC.toFixed(1) + '%';
    document.getElementById('stat-series').textContent = `June ${latest} series`;

    // The trend line compares A* to C with the year before, when that year is on record.
    const trend = document.getElementById('stat-trend');
    const prevRows = years[1] ? stats.filter(s => s.year === years[1]) : [];
    if (prevRows.length) {
        const diff = now.aToC - _statsYearSummary(prevRows).aToC;
        trend.textContent = Math.abs(diff) < 0.05
            ? `Same as June ${years[1]}`
            : `${diff > 0 ? 'Up' : 'Down'} ${Math.abs(diff).toFixed(1)} points on June ${years[1]}`;
    } else {
        trend.textContent = 'Share of candidates with A* to C';
    }

    document.getElementById('grade-dist-title').textContent = `Grade distribution, June ${latest}`;
    // Name the qualification of the chosen subject: A Level subjects come from the A Level statistics.
    const code = document.getElementById('db-subject').value;
    const level = appState.subjects.find(s => s.code === code)?.level === 'A' ? 'International AS & A Level' : 'O Level';
    document.getElementById('grade-dist-source').innerHTML =
        `Source: Cambridge International Education, <em>Cambridge ${level} Results Statistics, June ${latest}</em>. www.cambridgeinternational.org`;
    _setDashboardEmpty(false);

    // Grade dist for latest year (single subject or averaged)
    if (latestYear.length > 0) {
        const avg = (key) => latestYear.reduce((s, x) => s + x[key], 0) / latestYear.length;
        renderGradeDistChart([
            avg('grade_a_star_pct'),
            avg('grade_a_pct'),
            avg('grade_b_pct'),
            avg('grade_c_pct'),
            avg('grade_d_pct'),
            avg('grade_e_pct'),
        ]);
    }
}

// No statistics on record (or the request failed): say so rather than show figures that aren't real.
function renderDashboardEmpty() {
    ['stat-entries', 'stat-high-grades', 'stat-pass-rate'].forEach(id => { document.getElementById(id).textContent = '–'; });
    document.getElementById('stat-series').textContent = 'No data for this subject';
    document.getElementById('stat-trend').textContent = 'Share of candidates with A* to C';
    document.getElementById('grade-dist-title').textContent = 'Grade distribution';
    if (appState.gradeDistChart) { appState.gradeDistChart.destroy(); appState.gradeDistChart = null; }
    _setDashboardEmpty(true);
}

function renderGradeDistChart(data) {
    const ctx = document.getElementById('grade-dist-chart').getContext('2d');
    // The chart's figures as a sentence, for screen readers (the canvas itself is only a picture).
    const text = document.getElementById('grade-dist-text');
    if (text) text.textContent = 'Share of candidates by grade: ' + ['A*', 'A', 'B', 'C', 'D', 'E']
        .map((g, i) => `${g} ${Number(data[i] || 0).toFixed(1)}%`).join(', ') + '.';
    if (appState.gradeDistChart) appState.gradeDistChart.destroy();

    appState.gradeDistChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: ['A*', 'A', 'B', 'C', 'D', 'E'],
            datasets: [{
                label: 'Percentage (%)',
                data: data,
                // One series, so one colour: the grade is on the axis, the bar only shows the share.
                backgroundColor: () => _cssVar('--accent-primary'),
                borderRadius: 6,
                borderSkipped: false,
                barThickness: 36,
            }],
        },
        options: {
            // Bars rise from the baseline in place (no sideways sweep that briefly bunches them at A*)
            animations: { x: { duration: 0 }, y: { from: (c) => c.chart.scales?.y?.getPixelForValue(0) } },
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: () => _cssVar('--bg-card'),
                    titleColor: () => _cssVar('--text-primary'),
                    bodyColor: () => _cssVar('--text-secondary'),
                    borderColor: () => _cssVar('--border-color'),
                    borderWidth: 1,
                    cornerRadius: 8,
                    padding: 12,
                    callbacks: { label: ctx => ctx.parsed.y.toFixed(1) + '%' },
                },
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: () => _cssVar('--text-secondary'), font: { size: 13, weight: 600 } },
                },
                y: {
                    grid: { color: () => _cssVar('--border-subtle') },
                    ticks: { color: () => _cssVar('--text-muted'), font: { size: 12 }, callback: v => v + '%' },
                    max: 40,
                },
            },
        },
    });
}

// Dashboard filter listeners
document.getElementById('db-subject').addEventListener('change', loadDashboardStats);
document.getElementById('db-region').addEventListener('change', loadDashboardStats);

// ── Choices worth keeping between visits (the level you study, the country you're aiming for) ──
document.querySelectorAll('select[data-remember]').forEach(sel => {
    const key = `arrow_pick_${sel.id}`;
    const apply = () => { try { const v = localStorage.getItem(key); if (v && [...sel.options].some(o => o.value === v) && sel.value !== v) { sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true })); } } catch (e) {} };
    apply();
    sel.addEventListener('change', () => { try { localStorage.setItem(key, sel.value); } catch (e) {} });
});
(function _rememberBoard() {
    const key = 'arrow_pick_board_system';
    try {
        const v = localStorage.getItem(key);
        const r = v && document.querySelector(`input[name="board_system"][value="${v}"]`);
        if (r && !r.checked) r.click();
    } catch (e) {}
    document.querySelectorAll('input[name="board_system"]').forEach(r => r.addEventListener('change', () => { try { localStorage.setItem(key, r.value); } catch (e) {} }));
})();

// After a jump (a shortcut, a hand-off), focus goes to the new page's title so screen readers say where they are.
// Smooth scrolling only when the student hasn't asked for reduced motion.
function _smooth() { return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'; }

function _focusPageTitle() {
    const h = document.getElementById('page-title');
    if (!h) return;
    h.tabIndex = -1;
    setTimeout(() => { h.focus({ preventScroll: true }); _announce(`${h.textContent.trim()} page`); }, 0);
}

// One polite live region for things that change without a page load (wizard steps, results, undo).
function _announce(text) {
    const el = document.getElementById('sr-status');
    if (!el) return;
    el.textContent = '';
    setTimeout(() => { el.textContent = text; }, 30);
}

// Table starts empty — populated by transcript upload or manual Add Subject

// ============================================================
// Persistent Academic Profile — grades entered once, synced with the
// server, and reused by every grade table instead of being retyped in
// every tab. Signed-out users get no profile
// (tables just start empty, same as before this existed).
// ============================================================
async function loadAcademicProfileFromServer() {
    const auth = authLoad();
    if (!auth?.token) { appState.academicProfile = []; return; }
    try {
        const res = await fetch(`${API_BASE}/api/profile/academic`, {
            headers: { Authorization: `Bearer ${auth.token}` },
        });
        appState.academicProfile = res.ok ? (await res.json()).records : [];
    } catch {
        appState.academicProfile = [];
    }
    _advice('onAcademicProfile');   // fills the hidden advice tools' grade tables
    _loadQuestionAvailability();
}

const _normSubject = t => String(t || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/\bmaths?\b/g, 'mathematics').replace(/[^a-z]/g, '');

// The phone icon strip shows a short name under each icon, so no name is cut off.
const _NAV_SHORT = { home: 'Overview', dashboard: 'Analytics', diagnostics: 'Scripted', 'notes-quiz': 'Notes', 'past-papers': 'Papers', mocktests: 'Tests', admin: 'Admin' };
document.querySelectorAll('.sidebar .nav-btn[data-tab]').forEach(b => { if (_NAV_SHORT[b.dataset.tab]) b.dataset.short = _NAV_SHORT[b.dataset.tab]; });
// The fade at the strip's right edge goes once the last item is in view.
(function () {
    const strip = document.querySelector('.sidebar .nav-menu');
    if (!strip) return;
    const sync = () => strip.classList.toggle('is-scrolled-end', strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 4);
    strip.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    sync();
})();

const _WORKLOAD_WORDS = { Low: 'Light', Medium: 'Moderate', High: 'Demanding', Critical: 'Heavy' };
function _workloadLabel(level) { return _WORKLOAD_WORDS[level] || level || ''; }
// Fit is a word, not a dial: the score is Arrow's estimate, so its number sits behind "Why".
const _fitWord = score => score >= 75 ? 'Strong fit' : score >= 50 ? 'Reasonable fit' : 'Weaker fit';
// The career comes first: subjects that close the chosen career are never called a fit for it.
const _blocksCareer = r => r?.pathways_map?.career_status === 'Blocked';
const _fitWordFor = r => _blocksCareer(r) ? 'Misses what your path needs' : _fitWord(r?.compatibility_score ?? 0);

// Shared by all three AI-upload flows: when the AI analysis API is down but a
// local OCR fallback extracted raw text, show it plainly instead of the
// normal structured result — so the student isn't just stuck with an error.
function _renderOcrFallback(containerId, rawText) {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.style.display = '';
    el.innerHTML = `
        <div class="ocr-fallback-title"><i data-lucide="alert-triangle" style="width:15px;height:15px"></i>AI analysis is temporarily unavailable</div>
        <p class="ocr-fallback-note">We extracted the raw text from your file with OCR so you're not stuck — please review it and fill in/copy details manually.</p>
        <textarea readonly>${_esc(rawText || '')}</textarea>`;
    lucide.createIcons();
}

// ============================================================
// File Upload: Diagnostics — 4 individual page slots
// ============================================================
const _diagSlotFiles = [null, null, null, null];

function _diagSyncState() {
    appState.selectedDiagnosticFiles = _diagSlotFiles.filter(Boolean);
    _diagSyncPadNote();
}

function _diagSetSlot(idx, file) {
    const isPdf = !!file && (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'));
    if (!file || !(file.type.startsWith('image/') || isPdf)) { showNoticeModal('Use a photo (JPG or PNG) or a PDF of the page.', "That file can't be used"); return; }
    if (_rejectIfTooLarge(file)) return;
    _diagSlotFiles[idx] = file;

    const slot  = document.getElementById(`diag-slot-${idx}`);
    const thumb = document.getElementById(`diag-slot-thumb-${idx}`);
    const clear = document.getElementById(`diag-slot-clear-${idx}`);
    const body  = slot.querySelector('.diag-slot-body');
    const pdfEl = document.getElementById(`diag-slot-pdf-${idx}`);

    if (isPdf) {
        thumb.style.display = 'none';
        body.style.display  = 'none';
        pdfEl.querySelector('.diag-slot-pdf-name').textContent = file.name;
        pdfEl.style.display = 'flex';
        clear.style.display = 'flex';
        slot.classList.add('diag-slot-filled');
        lucide.createIcons();
        _diagSyncState();
    } else {
        pdfEl.style.display = 'none';
        const reader = new FileReader();
        reader.onload = e => {
            thumb.src = e.target.result;
            thumb.style.display = 'block';
            body.style.display  = 'none';
            clear.style.display = 'flex';
            slot.classList.add('diag-slot-filled');
        };
        reader.readAsDataURL(file);
        _diagSyncState();
    }
}

function _diagClearSlot(idx) {
    _diagSlotFiles[idx] = null;

    const slot  = document.getElementById(`diag-slot-${idx}`);
    const thumb = document.getElementById(`diag-slot-thumb-${idx}`);
    const clear = document.getElementById(`diag-slot-clear-${idx}`);
    const body  = slot.querySelector('.diag-slot-body');
    const pdfEl = document.getElementById(`diag-slot-pdf-${idx}`);
    const input = document.getElementById(`diag-slot-input-${idx}`);

    thumb.src = '';
    thumb.style.display = 'none';
    pdfEl.style.display = 'none';
    body.style.display  = '';
    clear.style.display = 'none';
    slot.classList.remove('diag-slot-filled', 'drag-over');
    input.value = '';
    _diagSyncState();
}

for (let i = 0; i < 4; i++) {
    const slot  = document.getElementById(`diag-slot-${i}`);
    const input = document.getElementById(`diag-slot-input-${i}`);
    const clear = document.getElementById(`diag-slot-clear-${i}`);

    slot.addEventListener('click', e => {
        if (e.target.closest('.diag-slot-clear')) return;
        _diagLastPasteTarget = 'slot';
        input.click();
    });
    input.addEventListener('change', () => {
        if (input.files[0]) _diagSetSlot(i, input.files[0]);
    });
    clear.addEventListener('click', e => {
        e.stopPropagation();
        _diagClearSlot(i);
    });
    slot.addEventListener('dragover',  e => { e.preventDefault(); slot.classList.add('drag-over'); });
    slot.addEventListener('dragleave', ()  => slot.classList.remove('drag-over'));
    slot.addEventListener('drop', e => {
        e.preventDefault();
        slot.classList.remove('drag-over');
        const f = e.dataTransfer.files[0];
        if (f) _diagSetSlot(i, f);
    });
}

// ── Mark Scheme upload (optional) — attached to every page evaluated in this
// submission, so the AI grades against the actual mark scheme instead of only
// its own general subject knowledge ──────────────────────────────────────────
let _diagMarkSchemeFile = null;
// A mark scheme brought over from Past Papers ("Mark my answer to this paper"): its PapaCambridge file name only.
// The server hands the address to the AI service, which fetches it; Arrow never downloads the PDF.
let _diagMarkSchemeRef = null;  // { file, title }

function _diagSetMarkScheme(file) {
    const isPdf = !!file && (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'));
    if (!file || !(file.type.startsWith('image/') || isPdf)) { showNoticeModal('Use a photo (JPG or PNG) or a PDF of the mark scheme.', "That file can't be used"); return; }
    if (_rejectIfTooLarge(file)) return;
    _diagMarkSchemeFile = file;
    _diagMarkSchemeRef = null;  // a file the student adds replaces one brought from Past Papers
    document.getElementById('diag-mark-scheme-info').innerHTML =
        `<span style="color:var(--ok-ink);">&#10003; ${_esc(file.name)}</span> — <a href="#" id="diag-mark-scheme-remove">Remove</a>`;
}

function _diagSetMarkSchemeRef(file, title) {
    _diagMarkSchemeFile = null;
    _diagMarkSchemeRef = { file, title };
    document.getElementById('diag-mark-scheme-input').value = '';
    document.getElementById('diag-mark-scheme-info').innerHTML =
        `<span style="color:var(--ok-ink);">&#10003; Mark scheme for <span class="mono">${_esc(title)}</span></span> · `
        + `<a href="${PP_BASE_URL}/${_esc(file)}" target="_blank" rel="noopener noreferrer">View</a> · <a href="#" id="diag-mark-scheme-remove">Remove</a>`;
}

function _diagClearMarkScheme() {
    _diagMarkSchemeFile = null;
    _diagMarkSchemeRef = null;
    document.getElementById('diag-mark-scheme-info').innerHTML = '';
    document.getElementById('diag-mark-scheme-input').value = '';
}

const diagMarkSchemeDropzone = document.getElementById('diag-mark-scheme-dropzone');
const diagMarkSchemeInput = document.getElementById('diag-mark-scheme-input');

diagMarkSchemeDropzone.addEventListener('click', e => {
    if (e.target.id === 'diag-mark-scheme-remove' || e.target.closest('#diag-mark-scheme-info a')) return;
    _diagLastPasteTarget = 'markScheme';
    diagMarkSchemeInput.click();
});
diagMarkSchemeDropzone.addEventListener('dragover', e => { e.preventDefault(); diagMarkSchemeDropzone.classList.add('drag-over'); });
diagMarkSchemeDropzone.addEventListener('dragleave', () => diagMarkSchemeDropzone.classList.remove('drag-over'));
diagMarkSchemeDropzone.addEventListener('drop', e => {
    e.preventDefault();
    diagMarkSchemeDropzone.classList.remove('drag-over');
    if (e.dataTransfer.files.length) _diagSetMarkScheme(e.dataTransfer.files[0]);
});
diagMarkSchemeInput.addEventListener('change', () => {
    if (diagMarkSchemeInput.files.length) _diagSetMarkScheme(diagMarkSchemeInput.files[0]);
});
document.getElementById('diag-mark-scheme-info').addEventListener('click', e => {
    if (e.target.id !== 'diag-mark-scheme-remove') return;
    e.preventDefault();
    e.stopPropagation();
    _diagClearMarkScheme();
});

// ── Paste-to-upload — lets a student paste a copied/screenshotted image
// straight into Scripted (Ctrl+V) instead of only drag-drop/browse/camera.
// Defaults to filling the next empty script page slot (the primary use case);
// routes to the mark scheme box instead if that's the zone last clicked.
let _diagLastPasteTarget = 'slot';

document.addEventListener('paste', e => {
    if (appState.currentTab !== 'diagnostics') return;
    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return; // don't hijack real text paste

    const cd = e.clipboardData;
    if (!cd) { console.warn('[Scripted paste] no clipboardData on paste event'); return; }

    // Two different ways browsers expose a pasted image — .items (standard
    // DataTransferItemList) is the primary path, but some copy sources
    // (e.g. copying an image file from Windows Explorer) only populate the
    // plain .files list, so that's checked too before giving up.
    let file = null;
    if (cd.items && cd.items.length) {
        const imageItem = [...cd.items].find(it => it.kind === 'file' && it.type.startsWith('image/'));
        if (imageItem) file = imageItem.getAsFile();
    }
    if (!file && cd.files && cd.files.length) {
        file = [...cd.files].find(f => f.type.startsWith('image/')) || null;
    }
    if (!file) {
        console.warn('[Scripted paste] clipboard had no image — item types:',
            cd.items ? [...cd.items].map(it => `${it.kind}:${it.type}`) : '(no items)');
        return;
    }
    e.preventDefault();

    if (_diagLastPasteTarget === 'markScheme') {
        _diagSetMarkScheme(file);
        return;
    }
    const emptyIdx = _diagSlotFiles.findIndex(f => !f);
    if (emptyIdx === -1) { showFieldError(document.querySelector('#tab-diagnostics .diag-slots'), 'All 4 page slots are full. Remove a page first.'); return; }
    _diagSetSlot(emptyIdx, file);
});

// ============================================================
// Camera Capture — live in-page snap-a-photo, reusable across upload flows.
// Currently wired to Scripted's page slots.
// ============================================================
let _cameraStream = null;

async function openCameraCapture(onCapture) {
    const modal = document.getElementById('camera-modal');
    const video = document.getElementById('camera-video');
    const errorEl = document.getElementById('camera-error');
    const captureBtn = document.getElementById('camera-capture-btn');
    const cancelBtn = document.getElementById('camera-cancel-btn');
    const closeBtn = document.getElementById('camera-modal-close');

    const cleanup = () => {
        if (_cameraStream) { _cameraStream.getTracks().forEach(t => t.stop()); _cameraStream = null; }
        video.srcObject = null;
        modal.style.display = 'none';
        captureBtn.onclick = null;
        cancelBtn.onclick = null;
        closeBtn.onclick = null;
    };

    // Wire Cancel/Close first so the modal is always dismissible, even if
    // camera access below fails or is denied.
    cancelBtn.onclick = cleanup;
    closeBtn.onclick = cleanup;

    errorEl.style.display = 'none';
    modal.style.display = 'flex';

    try {
        _cameraStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'environment' },
            audio: false,
        });
        video.srcObject = _cameraStream;
    } catch (err) {
        console.error('Camera access failed', err);
        errorEl.textContent = err.name === 'NotAllowedError'
            ? 'Camera permission was denied. Please allow camera access and try again.'
            : 'Could not access a camera on this device.';
        errorEl.style.display = 'flex';
        return;
    }

    captureBtn.onclick = () => {
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext('2d').drawImage(video, 0, 0);
        canvas.toBlob(blob => {
            if (blob) {
                const file = new File([blob], `capture-${Date.now()}.jpg`, { type: 'image/jpeg' });
                onCapture(file);
            }
            cleanup();
        }, 'image/jpeg', 0.92);
    };
}

document.getElementById('diag-camera-btn').addEventListener('click', () => {
    openCameraCapture(file => {
        const emptyIdx = _diagSlotFiles.findIndex(f => !f);
        if (emptyIdx === -1) { showFieldError(document.querySelector('#tab-diagnostics .diag-slots'), 'All 4 page slots are full. Remove a page first.'); return; }
        _diagSetSlot(emptyIdx, file);
    });
});

// ── Subject lists ──────────────────────────────────────────────────────────────
const CAMBRIDGE_SUBJECTS = {
    cambridge_ol: [
        'Physics 5054', 'Chemistry 5070', 'Biology 5090',
        'Mathematics 4024', 'Additional Mathematics 4037',
        'English Language 1123', 'Computer Science 2210',
        'Economics 2281', 'Business Studies 7115', 'Accounting 7707',
        'History 2147', 'Geography 2217', 'Combined Science 5129',
        'Islamiyat 2058',
    ],
    cambridge_al: [
        'Physics 9702', 'Chemistry 9701', 'Biology 9700',
        'Mathematics 9709', 'Further Mathematics 9231',
        'English Language 9093', 'Computer Science 9618',
        'Economics 9708', 'Business 9609', 'History 9489',
        'Psychology 9990', 'Sociology 9699', 'Law 9084',
    ],
};

// Notes → Questions offers the same subjects as Scripted, both levels, so the two pickers match.
(function _fillNotesSubjects() {
    const sel = document.getElementById('notes-subject-input');
    if (!sel) return;
    sel.innerHTML = '<option value="">Not sure, or another subject</option>'
        + [['cambridge_ol', 'O Level'], ['cambridge_al', 'A Level']].map(([k, label]) =>
            `<optgroup label="${label}">${(CAMBRIDGE_SUBJECTS[k] || []).map(s => `<option value="${label} ${s}">${s}</option>`).join('')}</optgroup>`).join('');
})();

function updateBoardUI(board) {
    const sel = document.getElementById('cambridge-subject-select');
    sel.innerHTML = '<option value="">Choose a subject</option>' +
        (CAMBRIDGE_SUBJECTS[board] || CAMBRIDGE_SUBJECTS.cambridge_ol)
            .map(s => `<option value="${s}">${s}</option>`).join('');
}

// Board pill active state + board-specific UI toggle
document.querySelectorAll('.board-pill').forEach(pill => {
    pill.addEventListener('change', () => {
        document.querySelectorAll('.board-pill').forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        const board = pill.querySelector('input[name="board_system"]').value;
        updateBoardUI(board);
    });
    pill.addEventListener('click', () => {
        const board = pill.querySelector('input[name="board_system"]')?.value;
        if (board) updateBoardUI(board);
    });
});

// Show subject dropdown for the default board on page load
updateBoardUI('cambridge_ol');

// Tracks the in-flight evaluation so the Stop button can abort it between pages
let _diagAbortController = null;

const _DIAG_IDLE_TEXT = 'Arrow\'s marking appears here: each question, the marks it lost and how to get them back.';
// While marking runs, the results pane says what's happening (and screen readers hear it: role=status).
function _diagShowProgress(text) {
    document.getElementById('diag-multi-results').style.display = 'none';
    document.getElementById('diagnostic-content').classList.add('hidden');
    document.getElementById('diagnostic-placeholder').classList.remove('hidden');
    document.getElementById('diag-placeholder-text').textContent = text;
}

function _resetDiagnosticButtons() {
    const btn = document.getElementById('run-diagnostic-btn');
    const stopBtn = document.getElementById('stop-diagnostic-btn');
    btn.innerHTML = '<span>Mark my answer</span>';
    btn.disabled = false;
    stopBtn.classList.add('hidden');
    _diagAbortController = null;
    lucide.createIcons();
}

document.getElementById('stop-diagnostic-btn').addEventListener('click', () => {
    if (_diagAbortController) _diagAbortController.abort();
});

document.getElementById('run-diagnostic-btn').addEventListener('click', async () => {
    const btn = document.getElementById('run-diagnostic-btn');
    const stopBtn = document.getElementById('stop-diagnostic-btn');
    const files = appState.selectedDiagnosticFiles;

    const boardInput  = document.querySelector('input[name="board_system"]:checked');
    const boardSystem = boardInput ? boardInput.value : 'cambridge_ol';
    const subjectHint = document.getElementById('cambridge-subject-select').value || '';

    // Check the form top to bottom, and say everything that's missing at once.
    let missing = false;
    if (!subjectHint) { showFieldError('cambridge-subject-select', 'Choose the subject.'); missing = true; }
    if (!files.length) { showFieldError(document.querySelector('#tab-diagnostics .diag-slots'), 'Add at least one page of your answer.'); missing = true; }
    if (missing) {
        (subjectHint ? document.querySelector('#tab-diagnostics .diag-slot') : document.getElementById('cambridge-subject-select'))?.focus();
        return;
    }

    btn.innerHTML = '<span class="loader"></span> Marking…';
    btn.disabled = true;
    const against = _diagMarkSchemeFile ? 'against your mark scheme'
        : _diagMarkSchemeRef ? 'against the mark scheme' : 'from what Arrow knows of the syllabus (no mark scheme added)';
    _diagShowProgress(`Reading and marking your answer ${against}. This usually takes 20 to 60 seconds a page.`);
    stopBtn.classList.remove('hidden');
    lucide.createIcons();
    _diagAbortController = new AbortController();
    const signal = _diagAbortController.signal;
    const params = { board_system: boardSystem, subject_hint: subjectHint };
    if (_diagMarkSchemeFile) params.mark_scheme = _diagMarkSchemeFile;
    else if (_diagMarkSchemeRef) params.mark_scheme_file = _diagMarkSchemeRef.file;
    let markSchemeNote = '';

    // Process pages sequentially — avoids duplicate responses from concurrent API calls,
    // and lets Stop take effect between pages.
    const results = [];
    let partialNote = '';
    for (let i = 0; i < files.length; i++) {
        if (signal.aborted) break;
        const f = files[i];
        if (files.length > 1) {
            btn.innerHTML = `<span class="loader"></span> Marking page ${i + 1} of ${files.length}…`;
            _diagShowProgress(`Marking page ${i + 1} of ${files.length} ${against}. This usually takes 20 to 60 seconds a page.`);
        }
        // A page from the answer pad also names its question paper and question, and says it was written on screen.
        const pad = f._arrowPad;
        const pageParams = pad ? { ...params, from_answer_pad: 'true',
            ...(pad.qp ? { question_paper_file: pad.qp } : {}), ...(pad.question ? { question_ref: pad.question } : {}) } : params;
        const r = await apiUpload('/api/parser/diagnostics', f, pageParams, true, signal);
        if (signal.aborted) break;
        if (!r) {
            // Pages already marked are kept and shown; only this page and the ones after it are missing.
            if (results.length) {
                partialNote = `Page ${i + 1} (${f.name}) couldn't be marked, so the report below covers the first `
                    + `${results.length} page${results.length === 1 ? '' : 's'}. ${_lastUploadErrorDetail || 'Try a sharper, well-lit photo of that page.'}`
                    + ' Add the missing page again to mark it.';
                break;
            }
            _resetDiagnosticButtons();
            document.getElementById('diag-placeholder-text').textContent = _DIAG_IDLE_TEXT;
            if (_apiFailureShown) return;   // the daily-limit (or account) notice already says why
            _aiFailNotice("Couldn't mark this page",
                _lastUploadErrorDetail || `Arrow couldn't read ${f.name}.`, {
                    steps: [
                        'Photograph the page flat, in good light, with the whole answer in the frame.',
                        'Use one photo per page, and a PDF if you scanned it.',
                        'Still failing? Wait a minute and try again: the marking service may be busy.',
                    ],
                    retry: () => document.getElementById('run-diagnostic-btn').click(),
                    change: () => { const s = document.querySelector('#tab-diagnostics .diag-slot'); s?.scrollIntoView({ block: 'center' }); s?.focus(); },
                    changeLabel: 'Change the photo',
                });
            return;
        }
        results.push(r);
        if (r.mark_scheme_note) {  // the mark scheme couldn't be opened: don't ask again for the remaining pages
            markSchemeNote = r.mark_scheme_note;
            delete params.mark_scheme_file;
        }
    }

    _resetDiagnosticButtons();

    if (!results.length) { // stopped before any page finished — nothing to show
        document.getElementById('diag-placeholder-text').textContent = _DIAG_IDLE_TEXT;
        return;
    }

    const finishedFiles = files.slice(0, results.length);
    finishedFiles.forEach(f => { resourceStore('script', f.name); activityLog('script_upload', f.name); });

    if (results.length === 1) {
        renderDiagnosticResults(results[0]);
    } else {
        renderMultiDiagnosticResults(results, finishedFiles.map(f => f.name));
    }
    const card = document.getElementById('diagnostic-results-card');
    if (card.getBoundingClientRect().top > window.innerHeight * 0.6) card.scrollIntoView({ behavior: _smooth(), block: 'start' });
    if (markSchemeNote) showNoticeModal(markSchemeNote, 'Marked without the mark scheme');
    if (partialNote) _aiFailNotice("Some pages weren't marked", partialNote, {
        change: () => { const s = document.querySelector('#tab-diagnostics .diag-slot'); s?.scrollIntoView({ block: 'center' }); s?.focus(); },
        changeLabel: 'Add the missing page',
    });
});

// ── Lightweight formatting for LLM-generated feedback text ───────────────────

function _esc(s) {
    return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// Converts a verbatim transcription into HTML, preserving the student's original line breaks.
function _formatAnswer(s) {
    return _esc(s).replace(/\n/g, '<br>');
}

// Converts markdown-ish LLM output (**bold**, blank-line paragraphs, "- " bullet lists,
// preserved line breaks) into safe HTML for explanation / remediation text.
function _formatText(s) {
    if (!s) return '';
    let escaped = _esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    const blocks = escaped.split(/\n\s*\n/);
    return blocks.map(block => {
        const lines = block.split('\n').filter(l => l.trim() !== '');
        if (!lines.length) return '';
        const isList = lines.every(l => /^\s*[-•]\s+/.test(l));
        if (isList) {
            return '<ul>' + lines.map(l => `<li>${l.replace(/^\s*[-•]\s+/, '')}</li>`).join('') + '</ul>';
        }
        return `<p>${lines.join('<br>')}</p>`;
    }).join('');
}

// ── MCQ Interactive Quiz ──────────────────────────────────────────────────────

// Per-prefix question store so multi-page works independently
const _mcqStore = {};
const _structStore = {};

function renderMCQQuiz(questions, containerEl, pfx) {
    _mcqStore[pfx] = questions;
    containerEl.innerHTML = `
        <div class="mcq-quiz-header">
            <span class="section-label" style="margin:0">Multiple choice: try each question</span>
            <span class="mcq-score-badge" id="${pfx}-score">0 / ${questions.length}</span>
        </div>
        ${_SCRIPTED_CAUTION}
        ${questions.map((q, i) => `
            <div class="mcq-quiz-card" data-pfx="${pfx}" data-qi="${i}">
                <div class="mcq-quiz-qno">Q${q.question_no}</div>
                <p class="mcq-quiz-text">${_esc(q.question_text)}</p>
                <div class="mcq-quiz-options">
                    ${['A','B','C','D'].map(letter => `
                        <button class="mcq-opt-btn" data-pfx="${pfx}" data-qi="${i}" data-letter="${letter}">
                            <span class="mcq-opt-letter">${letter}</span>
                            <span class="mcq-opt-text">${_esc((q.options || {})[letter] || '')}</span>
                        </button>`).join('')}
                </div>
                <div class="mcq-quiz-explanation" id="${pfx}-exp-${i}" style="display:none">${_formatText(q.explanation)}</div>
                <div class="mcq-ask-row">
                    <button class="mcq-ask-btn" data-pfx="${pfx}" data-qi="${i}">Ask Arrow about this question</button>
                </div>
            </div>`).join('')}`;
}

// ── Structured Q&A per-question cards ─────────────────────────────────────────

// The gap label the AI gives, in the student's words. Unknown types get no label rather than a wrong one.
const _GAP_LABELS = { 'Conceptual': ['Concept gap', 'badge-danger'], 'Structural Keyword': ['Missing keywords', 'badge-warning'] };

function _questionMarks(q) {
    if (!(Number.isFinite(q.marks_available) && q.marks_available > 0 && Number.isFinite(q.marks_awarded))) return null;
    const got = Math.max(0, Math.min(q.marks_awarded, q.marks_available));
    return { got, of: q.marks_available, full: got === q.marks_available };
}

function renderStructuredQuiz(questions, containerEl, pfx) {
    _structStore[pfx] = questions;
    if (!questions.length) {
        containerEl.innerHTML = '<div class="eval-box">No answered questions were detected on this page.</div>';
        return;
    }
    // Marks only count where the paper or mark scheme gave the total (the AI leaves them null otherwise).
    const scored = questions.map(q => ({ q, m: _questionMarks(q) })).filter(x => x.m);
    const got = scored.reduce((s, x) => s + x.m.got, 0);
    const outOf = scored.reduce((s, x) => s + x.m.of, 0);
    const lost = scored.filter(x => !x.m.full).map(x => `Q${_esc(x.q.question_no)} (${x.m.of - x.m.got})`);
    const scoreBlock = scored.length ? `
        <div class="scripted-score" role="status">
            <p class="scripted-score__value">${got} <span>/ ${outOf} marks</span></p>
            <p class="scripted-score__line">${lost.length
                ? `Marks lost on ${lost.length === 1 ? lost[0] : lost.slice(0, -1).join(', ') + ' and ' + lost[lost.length - 1]}.`
                : 'Full marks on every question that shows its marks.'}${scored.length < questions.length
                ? ` ${questions.length - scored.length} more question${questions.length - scored.length === 1 ? " doesn't" : "s don't"} show how many marks ${questions.length - scored.length === 1 ? 'it is' : 'they are'} worth.` : ''}</p>
        </div>` : '';
    const points = (list, kind) => (Array.isArray(list) && list.length) ? `
        <ul class="mark-points mark-points--${kind}">
            ${list.map(p => `<li><i data-lucide="${kind === 'hit' ? 'check' : 'x'}" aria-hidden="true"></i><span><span class="sr-only">${kind === 'hit' ? 'Earned: ' : 'Missed: '}</span>${_esc(p)}</span></li>`).join('')}
        </ul>` : '';
    const section = (label, html, cls) => html && html.replace(/<[^>]+>/g, '').trim()
        ? `<div class="eval-section"><span class="section-label">${label}</span><div class="eval-box ${cls}">${html}</div></div>` : '';
    containerEl.innerHTML = `
        ${scoreBlock}
        <div class="scripted-next scripted-next--page">
            <button type="button" class="btn btn-small scripted-practise-btn"><i data-lucide="list-checks"></i>Practise topical questions</button>
            <button type="button" class="btn btn-small scripted-ms-btn"><i data-lucide="file-search"></i>Find the mark scheme</button>
        </div>
        ${_SCRIPTED_CAUTION}
        <div class="mcq-quiz-header">
            <span class="section-label" style="margin:0">Question by question</span>
        </div>
        ${questions.map((q, i) => {
            const m = _questionMarks(q);
            const gap = _GAP_LABELS[q.gap_type];
            const missed = (q.points_missed || []).length;
            // A full-marks answer has no gap to label, and nothing to fix.
            const tag = m && m.full
                ? '<span class="badge badge-success">Full marks</span>'
                : (gap ? `<span class="badge ${gap[1]}">${gap[0]}</span>` : '');
            const hasPoints = (q.points_hit || []).length || missed;
            return `
            <div class="mcq-quiz-card structured-card" data-pfx="${pfx}" data-qi="${i}">
                <div class="structured-card-header">
                    <span class="mcq-quiz-qno">Q${_esc(q.question_no)}${q.question_topic ? ' · ' + _esc(q.question_topic) : ''}</span>
                    <div class="structured-card-tags">
                        ${m ? `<span class="marks-pill">${m.got} / ${m.of} marks</span>` : ''}
                        ${q.command_word ? `<span class="command-pill">${_esc(q.command_word)}</span>` : ''}
                        ${tag}
                    </div>
                </div>
                ${hasPoints ? `
                <div class="eval-section">
                    <span class="section-label">Marking points</span>
                    ${points(q.points_hit, 'hit')}${points(q.points_missed, 'missed')}
                </div>` : ''}
                ${q.student_answer && String(q.student_answer).trim() ? `
                <div class="eval-section">
                    <span class="section-label">Your answer, as Arrow read it</span>
                    <div class="eval-box italics">"${_formatAnswer(q.student_answer)}"</div>
                </div>` : ''}
                ${section(m && m.full ? 'Why it earned the marks' : 'Where the marks went', _formatText(q.explanation), 'explanation-box')}
                ${m && m.full ? '' : section('How to get them next time', _formatText(q.remediation_tips), 'remediation-box')}
                <div class="mcq-ask-row">
                    <button type="button" class="structured-ask-btn" data-pfx="${pfx}" data-qi="${i}">Ask Arrow about this question</button>
                </div>
            </div>`; }).join('')}`;
    lucide.createIcons();
}

// Signed-out visitors see what a Scripted report looks like, drawn with the real renderer from a
// made-up answer (labelled "Example report"), instead of a bare lock screen.
const _SCRIPTED_SAMPLE = [
    { question_no: '4(b)', question_topic: 'Forces and motion', command_word: 'Explain', gap_type: 'Structural Keyword',
      marks_available: 3, marks_awarded: 1,
      points_hit: ['Names both forces: weight and air resistance'],
      points_missed: ['States the resultant force is zero', 'Links it to constant (terminal) velocity'],
      student_answer: 'The forces are balanced so it falls at a steady speed.',
      explanation: 'Naming both forces earns the first mark. The mark scheme needs the words **resultant force is zero**, and to link that to **constant velocity**. "Balanced" and "steady speed" don\'t earn those two marks.',
      remediation_tips: '- Learn the chain: forces equal, so resultant force is zero, so velocity is constant.\n- Say "velocity", not "speed", when the direction matters.' },
    { question_no: '2', question_topic: 'Density', command_word: 'Calculate', gap_type: '',
      marks_available: 2, marks_awarded: 2,
      points_hit: ['Uses density = mass ÷ volume', 'Correct answer with its unit: 2.7 g/cm³'], points_missed: [],
      student_answer: 'd = m / v = 54 / 20 = 2.7 g/cm³',
      explanation: 'The right formula, the working shown and the unit given.', remediation_tips: '' },
];
document.addEventListener('DOMContentLoaded', () => {
    const el = document.getElementById('diag-sample-report');
    if (el) renderStructuredQuiz(_SCRIPTED_SAMPLE, el, 'sample');
});

// Shown on every Scripted result: the marking is the AI's reading, not an examiner's.
const _SCRIPTED_CAUTION = '<p class="scripted-note scripted-note--caution"><i data-lucide="info" aria-hidden="true"></i><span>AI marking can be wrong. Check it against the mark scheme before you rely on it.</span></p>';

// The Scripted subject is written like "Physics 5054": the four digits are the Cambridge syllabus code.
function _scriptedSubjectCode() {
    const m = (document.getElementById('cambridge-subject-select').value || '').match(/\b(\d{4})\b/);
    return m ? m[1] : '';
}

// Next steps from a Scripted result: topical practice for the subject, or Past Papers to find the mark scheme.
async function _scriptedPractise() {
    const code = _scriptedSubjectCode();
    switchTab('mocktests');
    await _showTyourselfMode('topical');
    const sel = document.getElementById('topical-subject-select');
    if (code && [...sel.options].some(o => o.value === code)) {
        sel.value = code;
        sel.dispatchEvent(new Event('change'));
    }
}
function _scriptedFindMarkScheme() {
    const code = _scriptedSubjectCode();
    switchTab('past-papers');
    const input = document.getElementById('pp-code');
    if (input) {
        if (code) input.value = `${code}/`;
        input.focus();
    }
}

// Single delegated listener on the results card handles all MCQ + structured buttons
document.getElementById('diagnostic-results-card').addEventListener('click', e => {
    if (e.target.closest('.scripted-practise-btn')) { _scriptedPractise(); return; }
    if (e.target.closest('.scripted-ms-btn')) { _scriptedFindMarkScheme(); return; }
    // MCQ "Ask Arrow" button
    const askBtn = e.target.closest('.mcq-ask-btn');
    if (askBtn) {
        const card = askBtn.closest('.mcq-quiz-card');
        const pfx = card.dataset.pfx;
        const qi  = parseInt(card.dataset.qi);
        const q   = (_mcqStore[pfx] || [])[qi];
        if (!q) return;
        const opts = ['A','B','C','D']
            .map(l => `${l}: ${(q.options||{})[l]||''}`)
            .join(' | ');
        const msg = `MCQ Q${q.question_no}: "${q.question_text}" — Options: ${opts}. Can you explain why ${q.correct_answer} is the correct answer and clarify the concept?`;
        if (typeof window._chatAskQuestion === 'function') window._chatAskQuestion(msg);
        return;
    }

    // Structured "Ask Arrow" button
    const structAskBtn = e.target.closest('.structured-ask-btn');
    if (structAskBtn) {
        const card = structAskBtn.closest('.structured-card');
        const pfx = card.dataset.pfx;
        const qi  = parseInt(card.dataset.qi);
        const q   = (_structStore[pfx] || [])[qi];
        if (!q) return;
        const msg = `Structured question${q.question_topic ? ` on "${q.question_topic}"` : ''}`
            + `${q.command_word ? ` (command word: ${q.command_word})` : ''}: my answer was "${q.student_answer}". `
            + `The examiner flagged this as a ${q.gap_type} gap: ${q.explanation} `
            + `Can you help me understand this and how to answer it fully next time?`;
        if (typeof window._chatAskQuestion === 'function') window._chatAskQuestion(msg);
        return;
    }

    const btn = e.target.closest('.mcq-opt-btn');
    if (!btn) return;
    const card = btn.closest('.mcq-quiz-card');
    if (card.classList.contains('answered')) return;

    const pfx = btn.dataset.pfx;
    const qi  = parseInt(btn.dataset.qi);
    const q   = (_mcqStore[pfx] || [])[qi];
    if (!q) return;

    const selected  = btn.dataset.letter;
    const isCorrect = selected === q.correct_answer;

    card.classList.add('answered', isCorrect ? 'answered-correct' : 'answered-wrong');
    card.querySelectorAll('.mcq-opt-btn').forEach(b => {
        b.disabled = true;
        if (b.dataset.letter === q.correct_answer) b.classList.add('mcq-opt-correct');
        if (b.dataset.letter === selected && !isCorrect) b.classList.add('mcq-opt-wrong');
    });

    const expEl = document.getElementById(`${pfx}-exp-${qi}`);
    if (expEl) expEl.style.display = '';

    // Update score badge
    const scoreEl = document.getElementById(`${pfx}-score`);
    if (scoreEl) {
        const cards = document.querySelectorAll(`.mcq-quiz-card[data-pfx="${pfx}"]`);
        const correct = Array.from(cards).filter(c => c.classList.contains('answered-correct')).length;
        const total   = (_mcqStore[pfx] || []).length;
        scoreEl.textContent = `${correct} / ${total}`;
        if (correct === total) scoreEl.classList.add('perfect');
    }
});

function renderDiagnosticResults(result) {
    document.getElementById('diagnostic-placeholder').classList.add('hidden');
    document.getElementById('diagnostic-content').classList.remove('hidden');

    const fallbackEl = document.getElementById('diag-ocr-fallback');
    if (result.ocr_fallback) {
        document.getElementById('diag-context-section').style.display = 'none';
        document.getElementById('diag-mcq-block').style.display = 'none';
        document.getElementById('diag-structured-block').style.display = 'none';
        document.getElementById('diag-type-badge').textContent = 'Text only';
        _renderOcrFallback('diag-ocr-fallback', result.raw_text);
        return;
    }
    fallbackEl.style.display = 'none';
    document.getElementById('diag-context-section').style.display = '';

    document.getElementById('diag-question').textContent = result.question_context || '';

    const isMCQ = result.question_type === 'MCQ';
    const count = isMCQ ? (result.mcq_analysis || []).length : (result.structured_analysis || []).length;
    document.getElementById('diag-type-badge').textContent = `${count} ${isMCQ ? 'multiple-choice' : 'written'} question${count === 1 ? '' : 's'}`;
    document.getElementById('diag-markscheme-badge').style.display = result.mark_scheme_used ? '' : 'none';

    document.getElementById('diag-mcq-block').style.display        = isMCQ ? '' : 'none';
    document.getElementById('diag-structured-block').style.display = isMCQ ? 'none' : '';

    if (isMCQ) {
        renderMCQQuiz(result.mcq_analysis || [], document.getElementById('diag-mcq-block'), 'single');
    } else {
        renderStructuredQuiz(result.structured_analysis || [], document.getElementById('diag-structured-block'), 'single');
    }
}

// Build a self-contained HTML string for one diagnostic result (used in multi-page view).
// Returns a header + context box + a placeholder the caller fills via renderMCQQuiz/renderStructuredQuiz.
function buildDiagnosticHTML(result) {
    const esc = s => String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

    if (result.ocr_fallback) {
        return `
            <div class="eval-header">
                <h3 style="font-size:.95rem">Scripted Report</h3>
                <span class="badge badge-info">Text only</span>
            </div>
            <div class="ocr-fallback-box">
                <div class="ocr-fallback-title"><i data-lucide="alert-triangle" style="width:15px;height:15px"></i>AI analysis is temporarily unavailable</div>
                <p class="ocr-fallback-note">We extracted the raw text from this page with OCR so you're not stuck — please review it manually.</p>
                <textarea readonly>${esc(result.raw_text)}</textarea>
            </div>`;
    }

    const isMCQ = result.question_type === 'MCQ';
    const count = isMCQ ? (result.mcq_analysis || []).length : (result.structured_analysis || []).length;

    return `
        <div class="eval-header">
            <h3 style="font-size:.95rem">Scripted Report</h3>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                <span class="badge badge-info">${isMCQ ? 'MCQ' : 'Structured'} · ${count} Q</span>
                ${result.mark_scheme_used ? '<span class="badge badge-success">Checked vs. mark scheme</span>' : ''}
            </div>
        </div>
        <div class="eval-section">
            <span class="section-label">Context / Question Topic</span>
            <div class="eval-box">${esc(result.question_context)}</div>
        </div>
        <div class="diag-page-quiz-placeholder" data-page-quiz="1"></div>`;
}

// Render 2-4 page results into the multi-results container
function renderMultiDiagnosticResults(results, filenames) {
    document.getElementById('diagnostic-placeholder').classList.add('hidden');
    document.getElementById('diagnostic-content').classList.add('hidden');
    const multi = document.getElementById('diag-multi-results');
    multi.style.display = '';

    multi.innerHTML = results.map((result, i) => `
        <div class="${i > 0 ? 'diag-page-separator' : ''}">
            <div class="diag-page-label">
                <span class="diag-page-badge">Page ${i + 1}</span>
                <span class="diag-page-filename">${filenames[i] || ''}</span>
            </div>
            <div id="multi-page-${i}">${buildDiagnosticHTML(result)}</div>
        </div>`
    ).join('');

    // Render the interactive MCQ quiz or structured breakdown into each page placeholder
    results.forEach((result, i) => {
        const pageEl = document.getElementById(`multi-page-${i}`);
        const placeholder = pageEl && pageEl.querySelector('[data-page-quiz]');
        if (!placeholder) return;
        if (result.question_type === 'MCQ') {
            renderMCQQuiz(result.mcq_analysis || [], placeholder, `p${i}`);
        } else {
            renderStructuredQuiz(result.structured_analysis || [], placeholder, `p${i}`);
        }
    });
    lucide.createIcons();
}

// ============================================================
// Notes → Questions (AI-generated practice quiz from handwritten notes)
// ============================================================

let _notesFiles = [];

// Notes pages use the same four slots as Scripted: an empty slot opens the file picker (Enter or Space too),
// a filled one shows the page and can be removed, and the whole row takes dropped files.
const _notesThumbs = new Map();
function _renderNotesFileList() {
    const box = document.getElementById('notes-slots');
    box.innerHTML = [0, 1, 2, 3].map(i => {
        const f = _notesFiles[i];
        if (!f) return `<div class="diag-slot" data-notes-slot="${i}"><span class="diag-slot-num">${i + 1}</span><div class="diag-slot-body"><i data-lucide="image-plus" class="diag-slot-icon"></i><span class="diag-slot-hint">Add page</span></div></div>`;
        const isImg = f.type.startsWith('image/');
        if (isImg && !_notesThumbs.has(f)) _notesThumbs.set(f, URL.createObjectURL(f));
        return `<div class="diag-slot is-filled" data-notes-filled="${i}"><span class="diag-slot-num">${i + 1}</span>
            ${isImg ? `<img class="diag-slot-thumb" style="display:block" src="${_notesThumbs.get(f)}" alt="Page ${i + 1}: ${_esc(f.name)}">`
                    : `<div class="diag-slot-pdf" style="display:flex"><i data-lucide="file-text" class="diag-slot-icon"></i><span class="diag-slot-hint diag-slot-pdf-name">${_esc(f.name)}</span></div>`}
            <button type="button" class="diag-slot-clear" style="display:flex" data-notes-remove="${i}" aria-label="Remove page ${i + 1}">×</button></div>`;
    }).join('');
    box.querySelectorAll('.diag-slot').forEach(el => { delete el.dataset.kbd; });
    _makeKeyboardButtons(box);
    box.querySelectorAll('[data-notes-filled]').forEach(el => { el.removeAttribute('role'); el.removeAttribute('tabindex'); });
    lucide.createIcons();
}
function _addNotesFiles(fileList) {
    const oversized = fileList.some(f => f.size > MAX_UPLOAD_BYTES);
    const accepted = fileList.filter(f => f.size <= MAX_UPLOAD_BYTES);
    if (_notesFiles.length + accepted.length > 4) showFieldError('notes-slots', 'You can add up to 4 pages. Remove one first.');
    _notesFiles = [..._notesFiles, ...accepted].slice(0, 4);
    _renderNotesFileList();
    if (oversized) showNoticeModal('Each page must be 10 MB or less.', 'File too large');
}
const _notesSlots = document.getElementById('notes-slots');
_notesSlots.addEventListener('click', e => {
    const rm = e.target.closest('[data-notes-remove]');
    if (rm) {
        e.stopPropagation();
        const f = _notesFiles[Number(rm.dataset.notesRemove)];
        if (_notesThumbs.has(f)) { URL.revokeObjectURL(_notesThumbs.get(f)); _notesThumbs.delete(f); }
        _notesFiles.splice(Number(rm.dataset.notesRemove), 1);
        _renderNotesFileList();
        return;
    }
    if (e.target.closest('[data-notes-slot]')) document.getElementById('notes-file-input').click();
});
document.getElementById('notes-file-input').addEventListener('change', e => {
    _addNotesFiles(Array.from(e.target.files || []));
    e.target.value = '';
});
_notesSlots.addEventListener('dragover', e => { e.preventDefault(); _notesSlots.classList.add('drag-over'); });
_notesSlots.addEventListener('dragleave', () => _notesSlots.classList.remove('drag-over'));
_notesSlots.addEventListener('drop', e => {
    e.preventDefault();
    _notesSlots.classList.remove('drag-over');
    _addNotesFiles(Array.from(e.dataTransfer.files || []).filter(f => f.type.startsWith('image/') || f.type === 'application/pdf'));
});
document.getElementById('notes-camera-btn').addEventListener('click', () => {
    openCameraCapture(file => {
        if (_notesFiles.length >= 4) { showFieldError('notes-slots', 'You can add up to 4 pages. Remove one first.'); return; }
        if (_rejectIfTooLarge(file)) return;
        _notesFiles = [..._notesFiles, file];
        _renderNotesFileList();
    });
});
_renderNotesFileList();

const _notesQuizStore = { questions: [] };

document.getElementById('generate-notes-quiz-btn').addEventListener('click', async () => {
    const btn = document.getElementById('generate-notes-quiz-btn');
    if (!_notesFiles.length) {
        showFieldError('notes-slots', 'Add at least one photo of your notes first.');
        return;
    }

    const subjectHint = document.getElementById('notes-subject-input').value;
    const count = document.getElementById('notes-count-select').value;

    btn.innerHTML = '<span class="loader"></span> Writing your questions…';
    btn.disabled = true;
    lucide.createIcons();

    const formData = new FormData();
    _notesFiles.forEach(f => formData.append('files', f));
    formData.append('subject_hint', subjectHint);
    formData.append('count', count);

    const auth = authLoad();
    const headers = auth?.token ? { 'Authorization': `Bearer ${auth.token}` } : {};

    try {
        const res = await fetch(`${API_BASE}/api/notes/generate-questions`, { method: 'POST', body: formData, headers });
        if (res.status === 403) {
            const data = await res.json().catch(() => ({}));
            _showAccountStatusModal(data.detail || 'Access denied. Please contact the admin.');
            return;
        }
        if (res.status === 429) { await _showAiLimitReached(res); return; }
        if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            throw new Error(data.detail || `API error: ${res.status}`);
        }
        _aiQuotaWarn(res);
        const result = await res.json();
        renderNotesQuiz(result);
        activityLog('notes_quiz_generated', `${_notesFiles.length} page(s)`);
    } catch (err) {
        console.error('Notes question generation failed', err);
        const fromServer = err.message && !err.message.startsWith('API error') && !/fetch/i.test(err.message);
        _aiFailNotice("Couldn't make questions",
            fromServer ? err.message : "Arrow couldn't read your notes this time.", {
                steps: [
                    'Use photos where the writing is sharp and fills most of the frame.',
                    'Typed or printed notes read best; very faint pencil may not read at all.',
                    'Adding the subject helps Arrow ask the right kind of question.',
                    'Still failing? Wait a minute and try again.',
                ],
                retry: () => document.getElementById('generate-notes-quiz-btn').click(),
                change: () => { const s = document.getElementById('notes-slots'); s?.scrollIntoView({ block: 'center' }); s?.querySelector('button, input, [tabindex]')?.focus(); },
            });
    } finally {
        btn.innerHTML = '<span>Make my quiz</span>';
        btn.disabled = false;
        lucide.createIcons();
    }
});

function renderNotesQuiz(result) {
    document.getElementById('notes-quiz-placeholder').classList.add('hidden');
    document.getElementById('notes-quiz-content').classList.remove('hidden');

    const fallbackEl = document.getElementById('notes-quiz-ocr-fallback');
    if (result.ocr_fallback) {
        document.getElementById('notes-quiz-summary-section').style.display = 'none';
        document.getElementById('notes-quiz-block').innerHTML = '';
        document.getElementById('notes-quiz-count-badge').textContent = 'Text only';
        _renderOcrFallback('notes-quiz-ocr-fallback', result.raw_text);
        return;
    }
    fallbackEl.style.display = 'none';
    document.getElementById('notes-quiz-summary-section').style.display = '';
    document.getElementById('notes-quiz-summary').textContent = result.topic_summary || '';

    const questions = result.questions || [];
    _notesQuizStore.questions = questions;
    _notesQuizStore.savedResultId = null;
    _notesQuizStore.topicSummary = result.topic_summary || '';
    document.getElementById('notes-quiz-count-badge').textContent = `${questions.length} Q`;

    const block = document.getElementById('notes-quiz-block');
    block.innerHTML = questions.map((q, i) => {
        const isMCQ = (q.question_type || '').toLowerCase().includes('mcq') && q.options;
        if (isMCQ) {
            return `
                <div class="mcq-quiz-card" data-qi="${i}">
                    <div class="mcq-quiz-qno">Q${q.question_no || i + 1} · MCQ</div>
                    <p class="mcq-quiz-text">${_esc(q.question_text)}</p>
                    <div class="mcq-quiz-options">
                        ${['A','B','C','D'].map(letter => `
                            <button class="mcq-opt-btn notes-opt-btn" data-qi="${i}" data-letter="${letter}">
                                <span class="mcq-opt-letter">${letter}</span>
                                <span class="mcq-opt-text">${_esc((q.options || {})[letter] || '')}</span>
                            </button>`).join('')}
                    </div>
                    <div class="mcq-quiz-explanation" id="notes-exp-${i}" style="display:none">${_formatText(q.explanation)}</div>
                </div>`;
        }
        return `
            <div class="mcq-quiz-card notes-short-card" data-qi="${i}">
                <div class="mcq-quiz-qno">Q${q.question_no || i + 1} · Short Answer</div>
                <p class="mcq-quiz-text">${_esc(q.question_text)}</p>
                <textarea class="form-input notes-answer-input" data-qi="${i}" rows="3" placeholder="Type your answer here…"></textarea>
                <div class="mcq-ask-row" style="justify-content:flex-start">
                    <button class="structured-ask-btn notes-check-btn" data-qi="${i}">Check Answer</button>
                </div>
                <div class="notes-answer-feedback" id="notes-feedback-${i}" style="display:none"></div>
                <div class="mcq-quiz-explanation" id="notes-exp-${i}" style="display:none">
                    <p><strong>Model Answer:</strong> ${_esc(q.correct_answer)}</p>
                    ${_formatText(q.explanation)}
                </div>
            </div>`;
    }).join('');
}

// Persists the current notes-quiz session (all questions answered so far) so
// it can be reviewed later from Profile → Notes Quizzes. Upserts via
// _notesQuizStore.savedResultId so repeated calls update one row, not many.
async function _persistNotesQuiz() {
    const auth = authLoad();
    if (!auth?.token) return;
    const answered = _notesQuizStore.questions.filter(q => q.studentAnswer !== undefined);
    if (!answered.length) return;
    try {
        const res = await fetch(`${API_BASE}/api/notes/save-quiz`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` },
            body: JSON.stringify({
                saved_result_id: _notesQuizStore.savedResultId,
                topic_summary: _notesQuizStore.topicSummary,
                questions: answered,
            }),
        });
        if (res.ok) _notesQuizStore.savedResultId = (await res.json()).saved_result_id;
    } catch { /* offline — quiz still works this session, just won't appear in review history */ }
}

document.getElementById('notes-quiz-block').addEventListener('click', async e => {
    const checkBtn = e.target.closest('.notes-check-btn');
    if (checkBtn) {
        const qi = checkBtn.dataset.qi;
        const q  = _notesQuizStore.questions[qi];
        const textarea = document.querySelector(`.notes-answer-input[data-qi="${qi}"]`);
        const studentAnswer = (textarea?.value || '').trim();
        if (!studentAnswer) { showFieldError(textarea, 'Type an answer first.'); return; }

        checkBtn.disabled = true;
        const originalHtml = checkBtn.innerHTML;
        checkBtn.innerHTML = '<span class="loader"></span><span>Checking…</span>';

        const result = await apiFetch('/api/notes/check-answer', {
            method: 'POST',
            body: JSON.stringify({
                question_text: q.question_text,
                correct_answer: q.correct_answer,
                explanation: q.explanation || '',
                student_answer: studentAnswer,
            }),
        });

        const feedbackEl = document.getElementById(`notes-feedback-${qi}`);
        const expEl = document.getElementById(`notes-exp-${qi}`);

        if (result) {
            const verdictClass = result.verdict === 'Correct' ? 'notes-verdict-correct'
                : result.verdict === 'Incorrect' ? 'notes-verdict-incorrect' : 'notes-verdict-partial';
            feedbackEl.innerHTML = `
                <span class="notes-verdict-badge ${verdictClass}">${_esc(result.verdict)}</span>
                <p class="notes-verdict-text">${_esc(result.feedback)}</p>`;
            feedbackEl.style.display = '';
            if (expEl) expEl.style.display = '';
            checkBtn.textContent = 'Answer checked';
            q.studentAnswer = studentAnswer;
            q.verdict = result.verdict;
            q.feedback = result.feedback;
            _persistNotesQuiz();
        } else {
            checkBtn.disabled = false;
            checkBtn.innerHTML = originalHtml;
            if (!_apiFailureShown) showNoticeModal("Arrow couldn't check your answer. Try again in a minute.", "Couldn't check that");
        }
        lucide.createIcons();
        return;
    }

    const optBtn = e.target.closest('.notes-opt-btn');
    if (!optBtn) return;
    const card = optBtn.closest('.mcq-quiz-card');
    if (card.classList.contains('answered')) return;

    const qi = parseInt(optBtn.dataset.qi);
    const q  = _notesQuizStore.questions[qi];
    if (!q) return;

    const selected  = optBtn.dataset.letter;
    const isCorrect = selected === q.correct_answer;

    card.classList.add('answered', isCorrect ? 'answered-correct' : 'answered-wrong');
    card.querySelectorAll('.notes-opt-btn').forEach(b => {
        b.disabled = true;
        if (b.dataset.letter === q.correct_answer) b.classList.add('mcq-opt-correct');
        if (b.dataset.letter === selected && !isCorrect) b.classList.add('mcq-opt-wrong');
    });

    const expEl = document.getElementById(`notes-exp-${qi}`);
    if (expEl) expEl.style.display = '';

    q.studentAnswer = selected;
    q.verdict = isCorrect ? 'Correct' : 'Incorrect';
    q.feedback = isCorrect ? 'Correct.' : `The correct answer is ${q.correct_answer}.`;
    _persistNotesQuiz();
});

// Which subjects have practice questions, and whether any mock paper exists: links and modes appear only then.
let _topicalCodes = null;
async function _loadQuestionAvailability() {
    // Public: what the question bank holds, so signed out and signed in see the same promises.
    const avail = await fetch(`${API_BASE}/api/mocktests/availability`).then(r => r.ok ? r.json() : null).catch(() => null);
    if (avail) {
        const hasMock = !!(avail.mock_subjects || []).length;
        document.documentElement.classList.toggle('has-mock', hasMock);
        TAB_SUBTITLES.mocktests = hasMock ? 'Topical questions, weak-topic practice and timed mock papers' : 'Topical questions and weak-topic practice';
        if (appState.currentTab === 'mocktests' && !_tyModeFromPath()) document.getElementById('page-subtitle').textContent = TAB_SUBTITLES.mocktests;
        const note = document.getElementById('ty-available');
        const names = (avail.topical_subjects || []).map(_tySubjectName);
        if (note) { note.hidden = !names.length; note.textContent = names.length ? `Questions ready now: ${names.join(', ')}. More subjects are being added.` : ''; }
        _topicalCodes = new Set((avail.topical_subjects || []).map(s => s.subject_code));
        document.querySelectorAll('.scripted-practise-btn').forEach(b => { b.hidden = !_topicalCodes.size || !authLoad()?.token; });
    }
}

// ============================================================
// Test Yourself — hub (performance summary + 3 mode cards) plus its three
// modes: Topical Training (flashcards), Weakness Targeted Test (AI-generated
// on the spot), and Mock Tests (randomized-only practice papers). The
// in-progress/results panels are shared by Mock Tests and Weakness Targeted
// Test — see #tyourself-test-active — since both are graded, timed test
// sessions that just draw their questions from a different source.
// ============================================================
const _mockTestState = {
    subjects: [],
    questions: [],
    subjectCode: '',
    subjectName: '',
    mode: 'full',
    kind: 'mock',
    origin: 'mock',   // which Test Yourself mode started the active session — 'mock' | 'weakness' — so "Take Another Test" returns to the right place
    topic: null,
    remainingSeconds: 0,
    timerHandle: null,
};

function _resetMockTestPanels() {
    document.getElementById('mocktests-setup-panel')?.classList.remove('hidden');   // absent while the bank has no mock paper
    document.getElementById('mocktests-inprogress-panel').classList.add('hidden');
    document.getElementById('mocktests-results-panel').classList.add('hidden');
    if (_mockTestState.timerHandle) { clearInterval(_mockTestState.timerHandle); _mockTestState.timerHandle = null; }
}

// ---- Hub: mode navigation ----
const _TYOURSELF_MODES = ['topical', 'weakness', 'mock'];

function _syncTyBack() {
    document.getElementById('page-back-btn').classList.toggle('hidden', !_tyInMode() && _tabHistoryStack.length < 2);
}

function _showTyourselfHub() {
    if (!_routingFromHistory && _tyModeFromPath()) _syncUrl(TAB_PATHS.mocktests);
    if (appState.currentTab === 'mocktests') {
        document.title = `${TAB_NAMES.mocktests} — Arrow`;
        document.getElementById('page-title').textContent = TAB_NAMES.mocktests;
        document.getElementById('page-subtitle').textContent = TAB_SUBTITLES.mocktests;
    }
    document.getElementById('tyourself-hub').style.display = '';
    _TYOURSELF_MODES.forEach(m => document.getElementById(`tyourself-${m}-view`)?.classList.add('hidden'));
    document.getElementById('tyourself-test-active').classList.add('hidden');
    _syncTyBack();
    _loadPerformanceSummary();
}

const TY_MODE_LINES = {
    topical: 'Practice questions one at a time, with the answer after each',
    weakness: 'New questions on the topics you keep losing marks on',
    mock: 'A full paper, timed like the real exam',
};
function _showTyourselfMode(mode) {
    _syncUrl(TY_MODE_PATHS[mode]);
    document.title = `${TY_MODE_NAMES[mode]} — Arrow`;
    document.getElementById('page-title').textContent = TY_MODE_NAMES[mode];
    document.getElementById('page-subtitle').textContent = TY_MODE_LINES[mode];
    document.getElementById('tyourself-hub').style.display = 'none';
    document.getElementById('tyourself-test-active').classList.add('hidden');
    _TYOURSELF_MODES.forEach(m => document.getElementById(`tyourself-${m}-view`)?.classList.toggle('hidden', m !== mode));
    _syncTyBack();
    if (mode === 'mock') {
        _resetMockTestPanels();
        loadMockBankSubjects();
    } else if (mode === 'topical') {
        return loadTopicalSubjects();
    } else if (mode === 'weakness') {
        loadWeaknessView();
    }
}

// Called once a mock or weakness test actually starts — swaps from that
// mode's setup view to the shared in-progress/results panels.
function _showTyourselfTestActive() {
    document.getElementById('tyourself-hub').style.display = 'none';
    _TYOURSELF_MODES.forEach(m => document.getElementById(`tyourself-${m}-view`)?.classList.add('hidden'));
    document.getElementById('tyourself-test-active').classList.remove('hidden');
    _syncTyBack();
}

document.querySelectorAll('.tyourself-mode-card').forEach(card => {
    card.addEventListener('click', () => _showTyourselfMode(card.dataset.mode));
});

let _tyourselfPerformanceChart = null;

async function _loadPerformanceSummary() {
    const result = await apiFetch('/api/mocktests/performance');
    const card = document.getElementById('tyourself-performance-card');
    if (!result || !result.has_history) {
        card.style.display = result ? '' : 'none';
        document.getElementById('tyourself-performance-empty').style.display = result ? '' : 'none';
        document.getElementById('tyourself-performance-content').style.display = 'none';
        return;
    }
    card.style.display = '';
    const topics = result.topics || [];
    // a test with no topic tags has nothing to chart: say so instead of drawing empty axes
    document.getElementById('tyourself-performance-empty').style.display = topics.length ? 'none' : '';
    document.getElementById('tyourself-performance-content').style.display = topics.length ? 'flex' : 'none';
    if (!topics.length) return;

    const colorFor = pct => pct >= 70 ? '#34d399' : pct >= 40 ? '#f59e0b' : '#f87171';
    const labels = topics.map(t => t.topic);
    const pcts = topics.map(t => t.accuracy_pct);

    if (_tyourselfPerformanceChart) _tyourselfPerformanceChart.destroy();
    _tyourselfPerformanceChart = new Chart(document.getElementById('tyourself-performance-chart'), {
        type: 'bar',
        data: { labels, datasets: [{ data: pcts, backgroundColor: pcts.map(colorFor) }] },
        options: {
            indexAxis: 'y',
            plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => `${ctx.raw}% correct` } } },
            scales: { x: { min: 0, max: 100 } },
        },
    });

    document.getElementById('tyourself-performance-list').innerHTML = topics.map(t => `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid var(--border-color)">
            <span>${_esc(t.topic)}</span>
            <span style="font-weight:500;color:var(--text-primary);font-variant-numeric:tabular-nums">${t.attempts - t.wrong_count} of ${t.attempts} right</span>
        </div>`).join('');
}

// ---- "Mock Tests" mode: randomized-only practice papers ----
async function loadMockBankSubjects() {
    const subjects = await apiFetch('/api/mocktests/bank-subjects');
    _mockTestState.subjects = subjects || [];

    const emptyState = document.getElementById('mocktests-empty-state');
    const picker = document.getElementById('mocktests-picker');
    if (!emptyState || !picker) return;   // the page was sent without the mock view (no mock paper yet)

    if (!subjects || subjects.length === 0) {
        emptyState.style.display = '';
        picker.style.display = 'none';
        return;
    }
    emptyState.style.display = 'none';
    picker.style.display = '';

    const subjectSel = document.getElementById('mock-subject-select');
    subjectSel.innerHTML = subjects.map(s =>
        `<option value="${s.subject_code}">${_esc(_tySubjectName(s))} · ${s.total_questions} question${s.total_questions === 1 ? '' : 's'}</option>`
    ).join('');
}

// Shared by both "Mock Tests" and "Weakness Targeted Test" — both hand off
// a MockStartResponse into the same timer/question-list/submit machinery,
// just via different origins (so "Take Another Test" knows where to return).
function _beginTestSession(result, origin, titleSuffix) {
    _mockTestState.questions = result.questions;
    _mockTestState.subjectCode = result.subject_code;
    _mockTestState.subjectName = result.subject_name;
    _mockTestState.mode = result.mode;
    _mockTestState.topic = result.topic;
    _mockTestState.remainingSeconds = result.duration_seconds;
    _mockTestState.origin = origin;

    _renderMockQuestions();
    document.getElementById('mock-inprogress-title').textContent = `${result.subject_name} — ${titleSuffix}`;

    document.getElementById('mocktests-inprogress-panel').classList.remove('hidden');
    document.getElementById('mocktests-results-panel').classList.add('hidden');
    _showTyourselfTestActive();

    _startMockTimer();
    document.getElementById('mocktests-inprogress-panel').scrollIntoView({ behavior: _smooth(), block: 'start' });
    lucide.createIcons();
}

document.getElementById('mock-start-btn')?.addEventListener('click', async () => {
    const btn = document.getElementById('mock-start-btn');
    const subjectCode = document.getElementById('mock-subject-select').value;
    if (!subjectCode) { showFieldError('mock-subject-select', 'Choose a subject first.'); return; }

    btn.disabled = true;
    const originalHtml = btn.innerHTML;
    btn.innerHTML = '<span class="loader"></span><span>Starting…</span>';

    const result = await apiFetch('/api/mocktests/start', {
        method: 'POST',
        body: JSON.stringify({ subject_code: subjectCode, mode: 'full', kind: 'mock' }),
    });

    btn.disabled = false;
    btn.innerHTML = originalHtml;
    lucide.createIcons();

    if (!result) { if (!_apiFailureShown) showNoticeModal("Arrow couldn't start the mock test. Try again in a minute.", "Couldn't start the test"); return; }
    _beginTestSession(result, 'mock', 'Mock paper');
});

// ---- "Topical Training" mode: left chapter/topic tree + one-question-at-a-time flashcards ----
const _topicalState = {
    subjects: [],
    subjectCode: '',
    deck: [],
    index: 0,
    correctCount: 0,
    answeredCount: 0,
    submittedAnswers: {},   // {questionId: answerString} — only for questions actually Submitted (not peeked via View Answer); posted to /api/mocktests/submit on deck completion so topical practice feeds the strengths/weaknesses dashboard and weakness-test detection too, not just Mock Tests
};

// Practice subjects by their real name: "O Level Physics (5054)". Cambridge's AS & A Level codes start with 9 (8 for
// AS only); the rest are O Level. So an A Level 9702 student can tell the 5054 questions aren't theirs.
function _tySubjectName(s) {
    const code = String(s.subject_code || '');
    const level = code.startsWith('9') ? 'A Level' : code.startsWith('8') ? 'AS Level' : 'O Level';
    return `${level} ${s.subject_name} (${code})`;
}

async function loadTopicalSubjects() {
    const subjects = await apiFetch('/api/mocktests/subjects');
    _topicalState.subjects = subjects || [];

    const sel = document.getElementById('topical-subject-select');
    const emptyState = document.getElementById('topical-tree-empty');

    if (!subjects || subjects.length === 0) {
        sel.innerHTML = '';
        emptyState.style.display = '';
        document.getElementById('topical-tree').innerHTML = '';
        return;
    }
    emptyState.style.display = 'none';
    sel.innerHTML = subjects.map(s =>
        `<option value="${s.subject_code}">${_esc(_tySubjectName(s))}</option>`
    ).join('');

    _renderTopicalTree(subjects[0]);
    _resetTopicalFlashcardPanel();
}

document.getElementById('topical-subject-select').addEventListener('change', () => {
    const subject = _topicalState.subjects.find(s => s.subject_code === document.getElementById('topical-subject-select').value);
    if (subject) _renderTopicalTree(subject);
    _resetTopicalFlashcardPanel();
});

function _renderTopicalTree(subject) {
    const byChapter = {};
    (subject.topics || []).forEach(t => {
        const chapter = t.chapter || 'General';
        (byChapter[chapter] = byChapter[chapter] || []).push(t);
    });

    const container = document.getElementById('topical-tree');
    container.innerHTML = Object.keys(byChapter).sort().map(chapter => {
        const topics = byChapter[chapter];
        const chapterCount = topics.reduce((n, t) => n + t.count, 0);
        return `
        <div class="topical-tree-chapter">
            <button class="topical-tree-chapter-header" type="button" aria-expanded="false">
                <span><strong>${_esc(chapter)}</strong><span class="topical-tree-meta">${topics.length > 1 ? `${topics.length} topics · ` : ''}${chapterCount} question${chapterCount === 1 ? '' : 's'}</span></span>
                <i data-lucide="chevron-down"></i>
            </button>
            <div class="topical-tree-topics hidden">
                ${topics.map(t => `
                    <div class="topical-tree-topic">
                        <button class="topical-tree-topic-header" type="button" aria-expanded="false">
                            <span>${_esc(t.topic)}</span>
                            <i data-lucide="chevron-down"></i>
                        </button>
                        <div class="topical-tree-leaves hidden">
                            ${t.mcq_count ? `<button class="topical-tree-leaf" type="button" data-topic="${_esc(t.topic)}" data-type="MCQ">Multiple choice <span>(${t.mcq_count})</span></button>` : ''}
                            ${t.structured_count ? `<button class="topical-tree-leaf" type="button" data-topic="${_esc(t.topic)}" data-type="Structured">Written answers <span>(${t.structured_count})</span></button>` : ''}
                        </div>
                    </div>
                `).join('')}
            </div>
        </div>`;
    }).join('');
    // A level with a single item opens by itself, so one topic is one click from its questions, not three
    const chapters = [...container.querySelectorAll('.topical-tree-chapter')];
    chapters.forEach(ch => {
        const topics = ch.querySelectorAll('.topical-tree-topic');
        if (chapters.length === 1) _topicalExpand(ch.querySelector('.topical-tree-chapter-header'), true);
        if (topics.length === 1) _topicalExpand(topics[0].querySelector('.topical-tree-topic-header'), true);
    });
    lucide.createIcons();
}
function _topicalExpand(header, open) {
    header.classList.toggle('expanded', open);
    header.setAttribute('aria-expanded', String(open));
    header.nextElementSibling.classList.toggle('hidden', !open);
}

// Event delegation — the tree is rebuilt wholesale on every subject change,
// so listeners are bound once on the stable container rather than per-node.
document.getElementById('topical-tree').addEventListener('click', e => {
    const chapterHeader = e.target.closest('.topical-tree-chapter-header');
    if (chapterHeader) { _topicalExpand(chapterHeader, !chapterHeader.classList.contains('expanded')); return; }
    const topicHeader = e.target.closest('.topical-tree-topic-header');
    if (topicHeader) { _topicalExpand(topicHeader, !topicHeader.classList.contains('expanded')); return; }
    const leaf = e.target.closest('.topical-tree-leaf');
    if (leaf) {
        document.querySelectorAll('.topical-tree-leaf.active').forEach(el => el.classList.remove('active'));
        leaf.classList.add('active');
        _loadTopicalFlashcards(document.getElementById('topical-subject-select').value, leaf.dataset.topic, leaf.dataset.type);
    }
});

function _resetTopicalFlashcardPanel() {
    document.getElementById('topical-flashcard-empty').classList.remove('hidden');
    document.getElementById('topical-flashcard-content').classList.add('hidden');
    document.getElementById('topical-deck-complete').classList.add('hidden');
}

async function _loadTopicalFlashcards(subjectCode, topic, questionType) {
    const deck = await apiFetch(`/api/mocktests/topical/flashcards?subject_code=${encodeURIComponent(subjectCode)}&topic=${encodeURIComponent(topic)}&question_type=${encodeURIComponent(questionType)}`);
    if (!deck || deck.length === 0) {
        if (!_apiFailureShown) showNoticeModal("Arrow couldn't load questions for this topic. Try again in a minute.", "Couldn't load questions");
        return;
    }
    _topicalState.subjectCode = subjectCode;
    _topicalState.topic = topic;
    _topicalState.deck = deck;
    _topicalState.index = 0;
    _topicalState.correctCount = 0;
    _topicalState.answeredCount = 0;
    _topicalState.submittedAnswers = {};
    _topicalState.savedResultId = null;
    _topicalState.saving = null;
    _topicalSaveStatus('');

    document.getElementById('topical-flashcard-empty').classList.add('hidden');
    document.getElementById('topical-deck-complete').classList.add('hidden');
    document.getElementById('topical-flashcard-content').classList.remove('hidden');
    _renderTopicalFlashcard();
}

function _renderTopicalFlashcard() {
    const q = _topicalState.deck[_topicalState.index];
    document.getElementById('topical-progress-text').textContent = `Q${_topicalState.index + 1} of ${_topicalState.deck.length}`;
    document.getElementById('topical-score-text').textContent =
        _topicalState.answeredCount ? `${_topicalState.correctCount}/${_topicalState.answeredCount} correct so far` : '';
    document.getElementById('topical-question-text').textContent = q.question_text;

    const mcqWrap = document.getElementById('topical-mcq-options');
    const structuredWrap = document.getElementById('topical-structured-wrap');
    const isMcq = q.question_type === 'MCQ' && q.options;
    mcqWrap.classList.toggle('hidden', !isMcq);
    structuredWrap.classList.toggle('hidden', isMcq);

    if (isMcq) {
        mcqWrap.innerHTML = ['A', 'B', 'C', 'D'].filter(l => q.options[l]).map(letter => `
            <label class="mock-mcq-option" data-letter="${letter}">
                <input type="radio" name="topical-q-${q.id}" value="${letter}">
                <span class="mcq-opt-letter">${letter}</span>
                <span class="mcq-opt-text">${_esc(q.options[letter])}</span>
            </label>`).join('');
    } else {
        document.getElementById('topical-structured-input').value = '';
    }

    const feedback = document.getElementById('topical-feedback');
    feedback.classList.add('hidden');
    feedback.innerHTML = '';

    document.getElementById('topical-submit-btn').classList.remove('hidden');
    document.getElementById('topical-view-answer-btn').classList.remove('hidden');
    document.getElementById('topical-next-btn').classList.add('hidden');
    lucide.createIcons();
}

function _revealTopicalAnswer(fromSubmit) {
    const q = _topicalState.deck[_topicalState.index];
    const feedback = document.getElementById('topical-feedback');
    const isMcq = q.question_type === 'MCQ' && q.options;

    if (isMcq && fromSubmit) {
        const checked = document.querySelector(`input[name="topical-q-${q.id}"]:checked`);
        if (!checked) { showFieldError(feedback, 'Choose an answer, or use "View answer" to skip it.'); return false; }
        const correct = checked.value === (q.correct_answer || '').toUpperCase();
        document.querySelectorAll('#topical-mcq-options .mock-mcq-option').forEach(opt => {
            if (opt.dataset.letter === q.correct_answer) opt.classList.add('mcq-opt-correct');
            else if (opt === checked.closest('.mock-mcq-option')) opt.classList.add('mcq-opt-incorrect');
        });
        _topicalState.answeredCount++;
        if (correct) _topicalState.correctCount++;
        _topicalState.submittedAnswers[q.id] = checked.value;
        _saveTopicalProgress();
        feedback.innerHTML = correct
            ? '<div class="notes-verdict-badge notes-verdict-correct">Correct!</div>'
            : `<div class="notes-verdict-badge notes-verdict-incorrect">Incorrect — correct answer is ${_esc(q.correct_answer)}</div>`;
        document.getElementById('topical-score-text').textContent = `${_topicalState.correctCount}/${_topicalState.answeredCount} correct so far`;
    } else if (isMcq) {
        // "View answer" — peek without grading
        document.querySelectorAll('#topical-mcq-options .mock-mcq-option').forEach(opt => {
            if (opt.dataset.letter === q.correct_answer) opt.classList.add('mcq-opt-correct');
        });
        feedback.innerHTML = `<div class="notes-verdict-badge notes-verdict-partial">Correct answer: ${_esc(q.correct_answer)}</div>`;
    } else {
        feedback.innerHTML = `<p><strong>Model Answer:</strong> ${_esc(q.correct_answer)}</p>`;
    }

    if (q.explanation) feedback.innerHTML += _formatText(q.explanation);
    feedback.classList.remove('hidden');

    document.getElementById('topical-submit-btn').classList.add('hidden');
    document.getElementById('topical-view-answer-btn').classList.add('hidden');
    const nextBtn = document.getElementById('topical-next-btn');
    nextBtn.classList.remove('hidden');
    // The button that had focus is gone: focus moves to Next, and the result is read out.
    nextBtn.focus();
    _announce(feedback.innerText.replace(/\s+/g, ' ').trim().slice(0, 300));
    return true;
}

document.getElementById('topical-submit-btn').addEventListener('click', () => _revealTopicalAnswer(true));
document.getElementById('topical-view-answer-btn').addEventListener('click', () => _revealTopicalAnswer(false));

// Practice is saved as it goes: after each marked answer, the session's answers so far replace its one saved
// result, so stopping at any question keeps everything answered (the weak-topic test and Overview read it).
// Saves run one after another, so the first one's id is known before the next.
function _topicalSaveStatus(text) {
    const el = document.getElementById('topical-save-status');
    if (el) el.textContent = text;
}
function _saveTopicalProgress() {
    const run = async () => {
        const answers = { ..._topicalState.submittedAnswers };
        const n = Object.keys(answers).length;
        if (!n) return;
        const res = await apiFetch('/api/mocktests/submit', {
            method: 'POST',
            body: JSON.stringify({ subject_code: _topicalState.subjectCode, answers, replaces_result_id: _topicalState.savedResultId }),
        });
        if (res?.saved_result_id) {
            _topicalState.savedResultId = res.saved_result_id;
            _topicalSaveStatus(`${n} answer${n === 1 ? '' : 's'} saved`);
        } else {
            _topicalSaveStatus("Not saved yet. Arrow tries again with your next answer.");
        }
    };
    _topicalState.saving = (_topicalState.saving || Promise.resolve()).then(run, run);
    return _topicalState.saving;
}
function _finishTopicalDeck() {
    const total = _topicalState.deck.length, answered = _topicalState.answeredCount, right = _topicalState.correctCount;
    const atEnd = _topicalState.index >= total - 1;
    document.getElementById('topical-flashcard-content').classList.add('hidden');
    document.getElementById('topical-deck-complete').classList.remove('hidden');
    document.getElementById('topical-deck-complete-title').textContent = atEnd ? 'Set complete' : `You answered ${answered} of ${total}`;
    document.getElementById('topical-deck-complete-score').textContent = answered
        ? `${right} right out of ${answered}. ${answered === 1 ? 'Your answer is' : 'Your answers are'} saved to your results.`
        : "You looked through these questions without answering any, so nothing was saved.";
    // stopping early: carry on from the next question; finished: start the set again
    document.getElementById('topical-continue-btn').hidden = atEnd;
    document.getElementById('topical-restart-set-btn').hidden = !atEnd;
    _renderTopicalReview();
    _topicalWeakNext();
    lucide.createIcons();
    document.getElementById(atEnd ? 'topical-restart-set-btn' : 'topical-continue-btn').focus();
}
// The ones missed this session, each with the right answer and the first line of its explanation, so the end of a
// session teaches something instead of only counting.
function _renderTopicalReview() {
    const wrap = document.getElementById('topical-review');
    const missed = _topicalState.deck.filter(q => {
        const given = _topicalState.submittedAnswers[q.id];
        return given !== undefined && String(given).toUpperCase() !== String(q.correct_answer || '').toUpperCase();
    });
    if (!missed.length) { wrap.hidden = true; wrap.innerHTML = ''; return; }
    const firstLine = s => {
        const plain = String(s || '').replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim();
        const m = plain.match(/^.{20,220}?[.!?](\s|$)/);
        return m ? m[0].trim() : plain.slice(0, 220);
    };
    const clip = s => { const x = String(s || '').replace(/\s+/g, ' ').trim(); return x.length > 160 ? x.slice(0, 157) + '…' : x; };
    wrap.innerHTML = `<h5 class="topical-review__title">${missed.length === 1 ? 'The one you missed' : `The ${missed.length} you missed`}</h5>
        <ol class="topical-review__list">${missed.map(q => `
            <li><p class="topical-review__q">${_esc(clip(q.question_text))}</p>
                <p class="topical-review__a">You chose <span class="mono">${_esc(_topicalState.submittedAnswers[q.id])}</span> · the answer is <span class="mono">${_esc(q.correct_answer)}</span>${q.explanation ? `. ${_esc(firstLine(q.explanation))}` : ''}</p></li>`).join('')}
        </ol>`;
    wrap.hidden = false;
}
// The weak-topic test needs evidence (at least _WEAK_MIN_ANSWERS answers on a topic, under _WEAK_BELOW_PCT%), so it's
// offered only once it can run; until then the card says how far there is to go.
async function _topicalWeakNext() {
    const btn = document.getElementById('topical-to-weak-btn'), note = document.getElementById('topical-weak-note');
    btn.hidden = true; note.hidden = true;
    if (!_topicalState.answeredCount) return;
    try { await _topicalState.saving; } catch { /* saving reports its own failure */ }
    const res = await apiFetch(`/api/mocktests/performance?subject_code=${encodeURIComponent(_topicalState.subjectCode)}`);
    const topics = res?.topics || [];
    if (topics.some(t => t.attempts >= _WEAK_MIN_ANSWERS && t.accuracy_pct < _WEAK_BELOW_PCT)) { btn.hidden = false; return; }
    const here = topics.find(t => t.topic === _topicalState.topic) || topics[0];
    const name = here?.topic || _topicalState.topic || 'this topic';
    const left = Math.max(0, _WEAK_MIN_ANSWERS - (here?.attempts || 0));
    note.textContent = left
        ? `Answer ${left} more on ${name}, and Arrow can tell whether it's a weak topic to test you on.`
        : `No weak topic yet: you're above ${_WEAK_BELOW_PCT}% on ${name}.`;
    note.hidden = false;
}
document.getElementById('topical-continue-btn').addEventListener('click', () => {
    document.getElementById('topical-deck-complete').classList.add('hidden');
    document.getElementById('topical-flashcard-content').classList.remove('hidden');
    // the question on screen when they stopped comes back if it wasn't answered; otherwise the next one
    const current = _topicalState.deck[_topicalState.index];
    const answeredCurrent = current && Object.prototype.hasOwnProperty.call(_topicalState.submittedAnswers, current.id);
    if (answeredCurrent && _topicalState.index < _topicalState.deck.length - 1) _topicalState.index++;
    _renderTopicalFlashcard();
    const q = document.getElementById('topical-question-text');   // the button that had focus is gone: go to the question
    q.setAttribute('tabindex', '-1'); q.focus();
});
document.getElementById('topical-to-weak-btn').addEventListener('click', () => _showTyourselfMode('weakness'));
document.getElementById('topical-to-overview-btn').addEventListener('click', () => switchTab('home'));
document.getElementById('topical-next-btn').addEventListener('click', () => {
    if (_topicalState.index < _topicalState.deck.length - 1) {
        _topicalState.index++;
        _renderTopicalFlashcard();
        return;
    }
    _finishTopicalDeck();
});
document.getElementById('topical-finish-btn').addEventListener('click', _finishTopicalDeck);

document.getElementById('topical-restart-set-btn').addEventListener('click', () => {
    _topicalState.index = 0;
    _topicalState.correctCount = 0;
    _topicalState.answeredCount = 0;
    _topicalState.submittedAnswers = {};
    _topicalState.savedResultId = null;   // a new run is saved as a result of its own
    _topicalState.saving = null;
    _topicalSaveStatus('');
    document.getElementById('topical-deck-complete').classList.add('hidden');
    document.getElementById('topical-flashcard-content').classList.remove('hidden');
    _renderTopicalFlashcard();
});

// ---- "Weakness Targeted Test" mode: AI-generated questions on repeated mistakes ----
async function loadWeaknessView() {
    // Reuses the Topical Training subject list — same bank, same subjects.
    const subjects = await apiFetch('/api/mocktests/subjects');
    const sel = document.getElementById('weakness-subject-select');
    document.getElementById('weakness-empty-state').hidden = true;
    if (!subjects || subjects.length === 0) {
        sel.innerHTML = '';
        _weaknessHasData = false;
        _weaknessButtonFor(false);
        document.getElementById('weakness-topics-wrap').style.display = 'none';
        return;
    }
    sel.innerHTML = subjects.map(s => `<option value="${s.subject_code}">${_esc(_tySubjectName(s))}</option>`).join('');
    _loadWeaknessTopics();
}

document.getElementById('weakness-subject-select').addEventListener('change', _loadWeaknessTopics);

// Whether the chosen subject has any marked answers to find weak topics in. The
// button stays clickable either way; with no data it explains why instead of
// spending an AI allowance on a request the server would refuse.
let _weaknessHasData = false;
const _WEAK_MIN_ANSWERS = 5, _WEAK_BELOW_PCT = 70;
function _weaknessButtonFor(hasData) {
    const span = document.querySelector('#weakness-generate-btn span');
    if (span) span.textContent = hasData ? 'Make my weak-topic test' : 'Practise a topic first';
}

async function _loadWeaknessTopics() {
    const subjectCode = document.getElementById('weakness-subject-select').value;
    const emptyState = document.getElementById('weakness-empty-state');
    const topicsWrap = document.getElementById('weakness-topics-wrap');

    emptyState.hidden = true;
    const result = await apiFetch(`/api/mocktests/performance?subject_code=${encodeURIComponent(subjectCode)}`);
    // Weak means enough answers and under the bar (the server uses the same rule, WEAK_MIN_ANSWERS / WEAK_BELOW_PCT).
    const weak = (result?.topics || []).filter(t => t.attempts >= _WEAK_MIN_ANSWERS && t.accuracy_pct < _WEAK_BELOW_PCT);
    if (!weak.length) {
        _weaknessHasData = false;
        _weaknessButtonFor(false);
        document.getElementById('weakness-empty-text').textContent = (result?.topics || []).length
            ? `No weak topics yet. Arrow needs at least ${_WEAK_MIN_ANSWERS} answers on a topic, and picks the ones where you're under ${_WEAK_BELOW_PCT}% of the marks.`
            : 'No answers yet in this subject. Practise a topic, and Arrow finds where you lose marks.';
        emptyState.hidden = false;
        topicsWrap.style.display = 'none';
        return;
    }
    result.topics = weak;
    _weaknessHasData = true;
    _weaknessButtonFor(true);
    topicsWrap.style.display = '';

    const colorFor = pct => pct >= 70 ? '#34d399' : pct >= 40 ? '#f59e0b' : '#f87171';
    document.getElementById('weakness-topics-list').innerHTML = result.topics.slice(0, 5).map(t => `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid var(--border-color)">
            <span>${_esc(t.topic)}</span>
            <span style="font-weight:500;color:var(--text-primary);font-variant-numeric:tabular-nums">${t.attempts - t.wrong_count} of ${t.attempts} right</span>
        </div>`).join('');
}

document.getElementById('weakness-generate-btn').addEventListener('click', async () => {
    const btn = document.getElementById('weakness-generate-btn');
    const subjectCode = document.getElementById('weakness-subject-select').value;
    const emptyState = document.getElementById('weakness-empty-state');
    if (!subjectCode || !_weaknessHasData) {   // nothing answered yet: the button says "Practise a topic first"
        _showTyourselfMode('topical');
        return;
    }
    emptyState.hidden = true;

    btn.disabled = true;
    const originalHtml = btn.innerHTML;
    btn.innerHTML = '<span class="loader"></span><span>Writing your questions…</span>';

    const result = await apiFetch('/api/mocktests/weakness-test', {
        method: 'POST',
        body: JSON.stringify({ subject_code: subjectCode }),
    });

    btn.disabled = false;
    btn.innerHTML = originalHtml;
    lucide.createIcons();

    if (!result) {
        if (!_apiFailureShown) _aiFailNotice("Couldn't build the test", "Arrow couldn't write your weak-topic test just now.", {
            steps: ['Try again in a minute. If it fails again, tell us with Send us a message so we can look into it.', 'Meanwhile, practise these topics yourself in Topical questions.'],
            retry: () => document.getElementById('weakness-generate-btn').click(),
        });
        return;
    }
    _beginTestSession(result, 'weakness', 'Weak-topic test');
});

document.getElementById('weakness-take-test-link').addEventListener('click', e => {
    e.preventDefault();
    _showTyourselfMode('topical');
});

function _renderMockQuestions() {
    const listEl = document.getElementById('mock-questions-list');
    listEl.innerHTML = _mockTestState.questions.map((q, i) => {
        if (q.question_type === 'MCQ' && q.options) {
            return `
                <div class="mcq-quiz-card">
                    <div class="mcq-quiz-qno">Q${i + 1} · MCQ · ${q.marks} mark${q.marks === 1 ? '' : 's'}</div>
                    <p class="mcq-quiz-text">${_esc(q.question_text)}</p>
                    <div class="mock-mcq-options">
                        ${['A', 'B', 'C', 'D'].filter(l => q.options[l]).map(letter => `
                            <label class="mock-mcq-option">
                                <input type="radio" name="mock-q-${q.id}" value="${letter}">
                                <span class="mcq-opt-letter">${letter}</span>
                                <span class="mcq-opt-text">${_esc(q.options[letter])}</span>
                            </label>`).join('')}
                    </div>
                </div>`;
        }
        return `
            <div class="mcq-quiz-card">
                <div class="mcq-quiz-qno">Q${i + 1} · Structured · ${q.marks} mark${q.marks === 1 ? '' : 's'}</div>
                <p class="mcq-quiz-text">${_esc(q.question_text)}</p>
                <textarea class="form-input mock-answer-input" data-qid="${q.id}" rows="4" placeholder="Type your answer here…"></textarea>
            </div>`;
    }).join('');
    lucide.createIcons();
}

function _startMockTimer() {
    const timerEl = document.getElementById('mock-timer');
    const tick = () => {
        const mins = Math.floor(_mockTestState.remainingSeconds / 60);
        const secs = _mockTestState.remainingSeconds % 60;
        timerEl.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
        timerEl.classList.toggle('mock-timer-low', _mockTestState.remainingSeconds <= 60);

        if (_mockTestState.remainingSeconds <= 0) {
            clearInterval(_mockTestState.timerHandle);
            _mockTestState.timerHandle = null;
            showNoticeModal('Your answers have been submitted for marking.', "Time's up");
            _submitMockTest();
            return;
        }
        _mockTestState.remainingSeconds--;
    };
    tick();
    _mockTestState.timerHandle = setInterval(tick, 1000);
}

document.getElementById('mock-submit-btn').addEventListener('click', () => _submitMockTest());

async function _submitMockTest() {
    if (_mockTestState.timerHandle) { clearInterval(_mockTestState.timerHandle); _mockTestState.timerHandle = null; }

    const btn = document.getElementById('mock-submit-btn');
    btn.disabled = true;
    btn.innerHTML = '<span class="loader"></span><span>Marking…</span>';

    const answers = {};
    _mockTestState.questions.forEach(q => {
        if (q.question_type === 'MCQ') {
            const checked = document.querySelector(`input[name="mock-q-${q.id}"]:checked`);
            answers[q.id] = checked ? checked.value : '';
        } else {
            const ta = document.querySelector(`.mock-answer-input[data-qid="${q.id}"]`);
            answers[q.id] = ta ? ta.value.trim() : '';
        }
    });

    const result = await apiFetch('/api/mocktests/submit', {
        method: 'POST',
        body: JSON.stringify({ subject_code: _mockTestState.subjectCode, answers }),
    });

    btn.disabled = false;
    btn.innerHTML = '<i data-lucide="send"></i><span>Submit Test</span>';

    if (!result) { if (!_apiFailureShown) showNoticeModal("Arrow couldn't mark the test. Your answers are still here; try submitting again.", "Couldn't mark the test"); lucide.createIcons(); return; }

    _renderMockResults(result);
    document.getElementById('mocktests-inprogress-panel').classList.add('hidden');
    document.getElementById('mocktests-results-panel').classList.remove('hidden');
    document.getElementById('mocktests-results-panel').scrollIntoView({ behavior: _smooth(), block: 'start' });
    activityLog('mock_test_submitted', _mockTestState.subjectName, {
        subject: _mockTestState.subjectName, mode: _mockTestState.mode, score: result.score, max_score: result.max_score,
    });
    lucide.createIcons();
}

let _mockTopicChart = null;

function _renderMockResultsDashboard(results) {
    const byTopic = {};
    results.forEach(r => {
        const t = r.topic || 'General';
        byTopic[t] = byTopic[t] || { earned: 0, total: 0 };
        byTopic[t].earned += r.marks_awarded;
        byTopic[t].total += r.marks;
    });
    const topics = Object.keys(byTopic);
    const dash = document.getElementById('mock-results-dashboard');
    if (topics.length < 2) { dash.style.display = 'none'; return; }   // only one topic — a pie chart adds nothing
    dash.style.display = '';

    const pcts = topics.map(t => byTopic[t].total ? Math.round(100 * byTopic[t].earned / byTopic[t].total) : 0);
    const colorFor = pct => pct >= 70 ? '#34d399' : pct >= 40 ? '#f59e0b' : '#f87171';

    if (_mockTopicChart) _mockTopicChart.destroy();
    _mockTopicChart = new Chart(document.getElementById('mock-topic-chart'), {
        type: 'pie',
        data: { labels: topics, datasets: [{ data: pcts.map(p => Math.max(p, 1)), backgroundColor: pcts.map(colorFor) }] },
        options: { plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } },
            tooltip: { callbacks: { label: ctx => `${ctx.label}: ${pcts[ctx.dataIndex]}% correct` } } } },
    });

    document.getElementById('mock-topic-breakdown-list').innerHTML = topics.map((t, i) => `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid var(--border-color)">
            <span>${_esc(t)}</span>
            <span style="font-weight:600;color:${colorFor(pcts[i])}">${pcts[i]}%</span>
        </div>`).join('');
}

function _renderMockResults(result) {
    document.getElementById('mock-results-score-badge').textContent = `${result.score}/${result.max_score} (${result.percentage}%)`;
    _showDownloadButton('mock-results-share-container', 'mock_result', result);
    _renderMockResultsDashboard(result.results);

    const listEl = document.getElementById('mock-results-list');
    listEl.innerHTML = result.results.map((r, i) => {
        const verdictClass = r.verdict === 'Correct' ? 'notes-verdict-correct'
            : (r.verdict === 'Incorrect' || r.verdict === 'Not Answered') ? 'notes-verdict-incorrect' : 'notes-verdict-partial';
        return `
            <div class="mcq-quiz-card">
                <div class="mcq-quiz-qno">Q${i + 1} · ${r.marks_awarded}/${r.marks} marks</div>
                <p class="mcq-quiz-text">${_esc(r.question_text)}</p>
                <p class="uni-notes"><strong>Your answer:</strong> ${_esc(r.student_answer) || '<em>Not answered</em>'}</p>
                <div class="notes-answer-feedback">
                    <span class="notes-verdict-badge ${verdictClass}">${_esc(r.verdict)}</span>
                    <p class="notes-verdict-text">${_esc(r.feedback)}</p>
                </div>
                <div class="mcq-quiz-explanation">
                    <p><strong>Model Answer:</strong> ${_esc(r.correct_answer)}</p>
                    ${_formatText(r.explanation)}
                </div>
            </div>`;
    }).join('');
}

document.getElementById('mock-retry-btn').addEventListener('click', () => {
    _resetMockTestPanels();
    _showTyourselfMode(_mockTestState.origin || 'mock');
});

// Checks the stored sign-in against the server on every page load: it may have ended (a
// password reset, or the database was reset), and this is also where the admin flag comes
// from. Called from DOMContentLoaded, not at the top level, because AUTH_KEY isn't declared
// until further down this file and authLoad would quietly return null.
async function _syncSessionOnLoad(openedAdminPage) {
    const auth = authLoad();
    if (!auth || !auth.token) return;
    try {
        const res = await fetch('/api/auth/me', {
            headers: { 'Authorization': `Bearer ${auth.token}` },
        });
        if (res.status === 401) {
            authClear();
            authUpdateUI();
            openModal('login');
            const note = document.getElementById('login-error');
            note.textContent = 'You have been signed out. Please sign in again.';
            note.style.display = '';
            return;
        }
        if (!res.ok) return;
        const { is_admin: isAdmin } = await res.json();
        if (!!auth.is_admin !== isAdmin) {
            authSave({ ...auth, is_admin: isAdmin });
            authUpdateUI();
        }
        // Signed in before this flag existed: routing couldn't know yet, so it went to Overview.
        if (isAdmin && openedAdminPage && appState.currentTab !== 'admin') enterApp('admin');
        if (!isAdmin && appState.currentTab === 'admin') enterApp('home');
        if (!isAdmin && openedAdminPage) showNoticeModal("The admin panel is only for Arrow's team, so you're on the Overview.", 'Not available');
    } catch { /* network offline — leave auth as-is */ }
}

// ============================================================
// Activity Log (user profiling — localStorage)
// ============================================================
const ACTIVITY_KEY = 'arrow_activity';

// Anonymous, random per-browser id sent with analytics events, so the admin panel can
// tell the admin's own browsing (even when signed out) apart from real visitors.
const VISITOR_ID_KEY = 'arrow_visitor_id';
function _visitorId() {
    try {
        let id = localStorage.getItem(VISITOR_ID_KEY);
        if (!id) {
            id = (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2));
            localStorage.setItem(VISITOR_ID_KEY, id);
        }
        return id;
    } catch {
        return null;  // storage blocked (private mode etc.) — the event is still logged, just without an id
    }
}

// Events whose detail is what the student typed or a file's name: it stays in their own browser (Profile's
// activity list) and isn't sent. The server drops it too (_DETAIL_NOT_KEPT in main.py).
const _LOCAL_ONLY_DETAIL = new Set(['chat_message', 'script_upload', 'transcript_upload']);

function activityLog(action, detail = '', extraData = {}) {
    const auth = authLoad();
    // Write to localStorage (profile activity view)
    if (auth) {
        try {
            const log = JSON.parse(localStorage.getItem(ACTIVITY_KEY) || '[]');
            log.unshift({ ts: new Date().toISOString(), user: auth.email, action, detail });
            if (log.length > 200) log.length = 200;
            localStorage.setItem(ACTIVITY_KEY, JSON.stringify(log));
        } catch {}
    }
    // Post to backend analytics (fire-and-forget)
    try {
        const headers = { 'Content-Type': 'application/json' };
        if (auth?.token) headers['Authorization'] = `Bearer ${auth.token}`;
        fetch(`${API_BASE}/api/analytics/event`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
                event_type: action,
                event_data: { ...(_LOCAL_ONLY_DETAIL.has(action) ? {} : { detail }), ...extraData },
                visitor_id: _visitorId(),
            }),
        }).catch(() => {});
    } catch {}
}

function activityGetAll() {
    try { return JSON.parse(localStorage.getItem(ACTIVITY_KEY) || '[]'); }
    catch { return []; }
}

// Resource store (transcripts, scripts — stored as metadata references)
const RESOURCES_KEY = 'arrow_resources';

function resourceStore(type, name) {
    const auth = authLoad();
    if (!auth) return;
    try {
        const store = JSON.parse(localStorage.getItem(RESOURCES_KEY) || '[]');
        store.unshift({ ts: new Date().toISOString(), user: auth.email, type, name });
        if (store.length > 100) store.length = 100;
        localStorage.setItem(RESOURCES_KEY, JSON.stringify(store));
    } catch {}
}

// ============================================================
// Auth
// ============================================================
const AUTH_KEY = 'arrow_auth';

function authSave(data) { localStorage.setItem(AUTH_KEY, JSON.stringify(data)); }
function authLoad()     { try { return JSON.parse(localStorage.getItem(AUTH_KEY)); } catch { return null; } }
function authClear()    { localStorage.removeItem(AUTH_KEY); }

// ============================================================
// Quick tour — "Sign in to go on a quick tour" on /features opens /sign-in?tour=1. Once the student signs in
// (or creates an account) the app opens Overview and walks through every tool: each step opens the page,
// marks it in the sidebar and explains it in a small card. It moves on by itself (Pause stops that), and
// Back/Next, the arrow keys and Escape work. Steps change the page in place, without filling the history.
// ============================================================
const TOUR_STEPS = [
    ['home', 'Overview', 'Your latest results and three places to start. Every tool is also listed under All tools.'],
    ['diagnostics', 'Scripted', 'Photograph a handwritten answer. Scripted marks it against the mark scheme and lists the marking points you earned and missed.'],
    ['past-papers', 'Past Papers', 'Type the code printed on a Cambridge paper to get its question paper, mark scheme, examiner report and grade thresholds. Open a paper to solve it on the answer pad beside it, then check an answer or ask Arrow AI.'],
    ['notes-quiz', 'Notes → Questions', 'Photograph your notes and get a quiz on exactly what is in them, with your short answers marked.'],
    ['mocktests', 'Test Yourself', 'Practice questions by topic, and a weak-topic test on what you keep getting wrong.'],
    ['dashboard', 'Subject Analytics', 'Pass rates and the grade spread for Cambridge O Level and A Level subjects, from Cambridge\'s own results.'],
    ['profile', 'Your profile', 'Your files, notes quizzes and activity. That is the whole tour: pick any tool in the sidebar to start.'],
];
const _tour = { i: 0, el: null };

function _tourGo(tab) {
    const was = _routingFromHistory;
    _routingFromHistory = true;
    try { _switchTabImmediate(tab); } finally { _routingFromHistory = was; }
    history.replaceState(null, '', TAB_PATHS[tab]);
}

function _tourBuild() {
    const el = document.createElement('div');
    el.className = 'tour-card';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'false');
    el.setAttribute('aria-labelledby', 'tour-title');
    el.innerHTML = `
        <div class="tour-card__top"><span class="tour-card__step" id="tour-step"></span><button type="button" class="tour-card__end" data-tour="end">End tour</button></div>
        <h2 class="tour-card__title" id="tour-title" tabindex="-1"></h2>
        <p class="tour-card__text" id="tour-text" aria-live="polite"></p>
        <div class="tour-card__bar" aria-hidden="true"><i></i></div>
        <div class="tour-card__actions">
            <button type="button" class="btn btn-small" data-tour="back">Back</button>
            <button type="button" class="btn btn-primary btn-small tour-card__next" data-tour="next">Next</button>
        </div>`;
    el.addEventListener('click', e => {
        const b = e.target.closest('[data-tour]');
        if (!b) return;
        ({ end: _tourEnd, back: () => _tourShow(_tour.i - 1), next: _tourNext })[b.dataset.tour]();
    });
    document.body.appendChild(el);
    return el;
}

function _tourShow(i) {
    if (i < 0) i = 0;
    if (i >= TOUR_STEPS.length) { _tourEnd(); return; }
    _tour.i = i;
    const [tab, title, text] = TOUR_STEPS[i];
    _tourGo(tab);
    document.querySelectorAll('.nav-btn.tour-spot').forEach(b => b.classList.remove('tour-spot'));
    const nav = tab === 'profile' ? document.getElementById('profile-open-btn') : document.querySelector(`.nav-btn[data-tab="${tab}"]`);
    nav?.classList.add('tour-spot');
    nav?.scrollIntoView({ block: 'nearest' });
    const el = _tour.el;
    el.querySelector('#tour-step').textContent = `Step ${i + 1} of ${TOUR_STEPS.length}`;
    el.querySelector('#tour-title').textContent = title;
    el.querySelector('#tour-text').textContent = text;
    el.querySelector('[data-tour="back"]').disabled = i === 0;
    el.querySelector('.tour-card__next').textContent = i === TOUR_STEPS.length - 1 ? 'Finish' : 'Next';
    // The bar shows how far through the tour you are; the tour only moves when you press Next.
    el.querySelector('.tour-card__bar i').style.transform = `scaleX(${(i + 1) / TOUR_STEPS.length})`;
}

function _tourNext() { _tourShow(_tour.i + 1); }

function _tourKeys(e) {
    if (!_tour.el) return;
    if (e.key === 'Escape') { _tourEnd(); return; }
    if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); _tourNext(); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); _tourShow(_tour.i - 1); }
}

function startTour() {
    try { sessionStorage.removeItem('arrow_tour'); } catch (e) {}
    if (_tour.el) _tourEnd(true);
    _tour.el = _tourBuild();
    document.addEventListener('keydown', _tourKeys);
    _tourShow(0);
    _tour.el.querySelector('#tour-title').focus({ preventScroll: true });
}

function _tourEnd(silent) {
    document.removeEventListener('keydown', _tourKeys);
    document.querySelectorAll('.tour-spot').forEach(b => b.classList.remove('tour-spot'));
    _tour.el?.remove();
    _tour.el = null;
    if (!silent) _tourGo('home');
}

// /sign-in?tour=1 (from the tools page): remember the tour until the student is signed in
(function () {
    const q = new URLSearchParams(window.location.search);
    if (q.get('tour') === '1') {
        try { sessionStorage.setItem('arrow_tour', 'pending'); } catch (e) {}
        history.replaceState(null, '', window.location.pathname);
    }
})();
function _tourPending() { try { return sessionStorage.getItem('arrow_tour') === 'pending'; } catch (e) { return false; } }

function authUpdateUI() {
    const data = authLoad();
    const guestEl = document.getElementById('auth-widget-guest');
    const userEl  = document.getElementById('auth-widget-user');
    const adminBtn = document.getElementById('nav-admin-btn');
    if (data && data.name) {
        guestEl.style.display = 'none';
        userEl.style.display  = '';
        document.getElementById('auth-user-name').textContent  = data.name;
        document.getElementById('auth-user-email').textContent = data.email;
        document.getElementById('auth-avatar').textContent     = data.name.charAt(0).toUpperCase();
        adminBtn.style.display = data.is_admin ? '' : 'none';
    } else {
        guestEl.style.display = '';
        userEl.style.display  = 'none';
        adminBtn.style.display = 'none';
    }
    // Refresh every lock screen so they hide on sign-in and show on sign-out
    const signedIn = !!data;
    document.documentElement.dataset.auth = signedIn ? 'in' : 'out';
    _homeSubtitle();   // the sidebar marks account-only tools
    PROTECTED_TABS.forEach(t => _setAuthWall(t, !signedIn));

    // Signing in or out without a reload: the page you're on skipped (or ran) its account-only setup when you
    // opened it, so run it again now, and reload what depends on the account (Overview results, saved grades).
    if (_authWasSignedIn !== null && _authWasSignedIn !== signedIn) {
        if (signedIn) loadAcademicProfileFromServer(); else appState.academicProfile = [];
        loadHomeOverview();
        const tab = appState.currentTab;
        if (tab && PROTECTED_TABS.includes(tab)) {
            const wasRouting = _routingFromHistory;
            _routingFromHistory = true;   // same page and path: don't add a history entry
            try { _switchTabImmediate(tab); } finally { _routingFromHistory = wasRouting; }
        }
    }
    _authWasSignedIn = signedIn;
    _fixHeadingLevels();
    if (signedIn && _tourPending()) setTimeout(startTour, 60);
}
let _authWasSignedIn = null;

// Sign in and Create account are full pages with their own addresses. They are drawn over the app
// (the #auth-modal element), so the app keeps its state underneath and closing returns to it.
const AUTH_PATHS = { login: '/sign-in', register: '/create-account', forgot: '/sign-in' };
let _authReturnPath = null;
let _authReturnTitle = null;

function _authPanelFromPath(pathname) {
    const p = pathname.replace(/\/+$/, '');
    return p === '/sign-in' ? 'login' : p === '/create-account' ? 'register' : null;
}

function _authPageOpen() {
    return document.getElementById('auth-modal').style.display === 'flex';
}

function openModal(panel) {
    const path = AUTH_PATHS[panel] || '/sign-in';
    if (!_authPageOpen()) {
        _authReturnPath = _authPanelFromPath(window.location.pathname) ? TAB_PATHS.home : window.location.pathname;
        _authReturnTitle = document.title;
        if (window.location.pathname !== path && !_routingFromHistory) history.pushState({ auth: true }, '', path);
    } else if (window.location.pathname !== path && !_routingFromHistory) {
        history.replaceState({ auth: true }, '', path);
    }
    document.title = panel === 'register' ? 'Create an account — Arrow' : panel === 'forgot' ? 'Reset your password — Arrow' : 'Sign in — Arrow';
    document.getElementById('auth-panel-login').style.display    = panel === 'login'    ? '' : 'none';
    document.getElementById('auth-panel-register').style.display = panel === 'register' ? '' : 'none';
    document.getElementById('auth-panel-forgot').style.display   = panel === 'forgot'   ? '' : 'none';
    // The 2FA code panel is only ever entered mid-login, never a direct openModal() target.
    document.getElementById('auth-panel-login-otp').style.display = 'none';
    const loginErrEl = document.getElementById('login-error');
    loginErrEl.style.display = 'none';
    loginErrEl.classList.remove('auth-success');
    document.getElementById('register-error').style.display = 'none';
    if (panel === 'forgot') {
        document.getElementById('forgot-request-form').style.display = '';
        document.getElementById('forgot-verify-form').style.display  = 'none';
        document.getElementById('forgot-request-error').style.display = 'none';
        document.getElementById('forgot-verify-error').style.display  = 'none';
        document.getElementById('forgot-step-1-sub').textContent = "Enter your account email and we'll send you a reset code.";
        const loginEmail = document.getElementById('login-email').value.trim();
        if (loginEmail) document.getElementById('forgot-email').value = loginEmail;
    }
    document.getElementById('auth-modal').style.display = 'flex';
    document.getElementById('app-container')?.setAttribute('inert', '');
    document.getElementById('chat-fab')?.setAttribute('inert', '');
    document.querySelector('.app-copyright')?.setAttribute('inert', '');   // its link sits outside the app container
    lucide.createIcons();
    // keyboard and screen reader users start in the form, not on <body> behind it
    const firstField = document.querySelector(`#auth-panel-${panel} input:not([type="hidden"])`);
    setTimeout(() => firstField?.focus({ preventScroll: true }), 0);
}

function closeModal() {
    document.getElementById('auth-modal').style.display = 'none';
    document.getElementById('app-container')?.removeAttribute('inert');
    document.getElementById('chat-fab')?.removeAttribute('inert');
    document.querySelector('.app-copyright')?.removeAttribute('inert');
    if (_authPanelFromPath(window.location.pathname) && !_routingFromHistory) {
        history.replaceState(null, '', _authReturnPath || TAB_PATHS.home);
    }
    if (_authReturnTitle) document.title = _authReturnTitle;
}

async function authFetch(url, body) {
    const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
        const err = new Error(res.status === 429
            ? 'Too many tries in a short time. Wait a minute, then try again.'
            : (typeof json.detail === 'string' && json.detail) || 'Something went wrong. Try again in a moment.');
        err.status = res.status;
        throw err;
    }
    return json;
}

// Open/close handlers
document.getElementById('open-login-btn').addEventListener('click',    () => openModal('login'));
document.getElementById('open-register-btn').addEventListener('click', () => openModal('register'));
document.getElementById('auth-modal-close').addEventListener('click',  closeModal);
// No close on a click outside the form: it's a full page with its own Back, and a press in a field released past
// its edge (selecting text) counts as a click on the page behind, which closed it mid sign-up.
document.getElementById('switch-to-register').addEventListener('click', () => openModal('register'));
document.getElementById('switch-to-login').addEventListener('click',    () => openModal('login'));
document.getElementById('open-forgot-btn').addEventListener('click',        () => openModal('forgot'));
document.getElementById('switch-forgot-to-login').addEventListener('click', () => openModal('login'));

// ── Forgot password: step 1, request a code ──
document.getElementById('forgot-request-form').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = document.getElementById('forgot-request-btn');
    const errEl = document.getElementById('forgot-request-error');
    const email = document.getElementById('forgot-email').value.trim();
    btn.textContent = 'Sending…'; btn.disabled = true;
    errEl.style.display = 'none';
    try {
        await authFetch('/api/auth/forgot-password', { email });
        document.getElementById('forgot-verify-email').textContent = email;
        document.getElementById('forgot-request-form').style.display = 'none';
        document.getElementById('forgot-verify-form').style.display  = '';
        document.getElementById('forgot-code').focus();
    } catch (err) {
        errEl.textContent = err.message;
        errEl.style.display = '';
    } finally {
        btn.textContent = 'Send reset code'; btn.disabled = false;
    }
});

// ── Forgot password: step 2, verify code + set new password ──
document.getElementById('forgot-verify-form').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = document.getElementById('forgot-verify-btn');
    const errEl = document.getElementById('forgot-verify-error');
    errEl.style.display = 'none';
    const newPassword = document.getElementById('forgot-new-password').value;
    const pwIssue = _passwordPolicyIssue(newPassword);
    if (pwIssue) {
        errEl.textContent = pwIssue;
        errEl.style.display = '';
        return;
    }
    btn.textContent = 'Resetting…'; btn.disabled = true;
    try {
        await authFetch('/api/auth/reset-password', {
            email: document.getElementById('forgot-email').value.trim(),
            code: document.getElementById('forgot-code').value.trim(),
            new_password: newPassword,
        });
        openModal('login');
        document.getElementById('login-email').value = document.getElementById('forgot-email').value.trim();
        const loginErr = document.getElementById('login-error');
        loginErr.textContent = 'Password updated — sign in with your new password.';
        loginErr.classList.add('auth-success');
        loginErr.style.display = '';
    } catch (err) {
        errEl.textContent = err.message;
        errEl.style.display = '';
    } finally {
        btn.textContent = 'Reset password'; btn.disabled = false;
    }
});

// ── Forgot password: resend code ──
document.getElementById('forgot-resend-btn').addEventListener('click', async () => {
    const btn = document.getElementById('forgot-resend-btn');
    const email = document.getElementById('forgot-email').value.trim();
    const originalText = btn.textContent;
    btn.disabled = true; btn.textContent = 'Sending…';
    try {
        await authFetch('/api/auth/forgot-password', { email });
        btn.textContent = 'Code sent!';
        setTimeout(() => { btn.textContent = originalText; btn.disabled = false; }, 3000);
    } catch {
        btn.textContent = originalText; btn.disabled = false;
    }
});

// Password policy: 8+ characters, at least 5 distinct characters — checked live
// as the user types, and re-checked on submit before hitting the API.
// The same rules as the server (_validate_password_strength in schemas.py).
const _COMMON_PASSWORDS = new Set(['password', 'password1', 'password123', 'passw0rd', '12345678', '123456789', '1234567890',
    'qwerty123', 'qwertyuiop', 'iloveyou', '11111111', 'abc12345', 'abcd1234', 'letmein1', 'welcome1', 'admin123', 'football',
    'baseball', 'sunshine', 'princess', 'dragon123', 'monkey123', 'bangladesh', 'cambridge']);
function _passwordPolicyIssue(pw) {
    if (pw.length < 8) return `Use at least 8 characters (${pw.length} so far).`;
    if (new Set(pw).size < 5) return 'Use at least 5 different characters.';
    if (_COMMON_PASSWORDS.has(pw.toLowerCase())) return "That's one of the most common passwords. Choose something less guessable.";
    if (!/[a-z]/i.test(pw) || !/[^a-z]/i.test(pw)) return 'Use letters and at least one number or symbol.';
    return null;
}
function _wirePasswordHint(inputId, hintId) {
    const input = document.getElementById(inputId);
    const hint = document.getElementById(hintId);
    if (!input || !hint) return;
    const update = () => {
        if (!input.value) {
            hint.textContent = 'At least 8 characters, with at least 5 different ones (so not 11111111).';
            hint.className = 'pw-strength-hint';
            return;
        }
        const issue = _passwordPolicyIssue(input.value);
        hint.textContent = issue || 'Looks good.';
        hint.className = issue ? 'pw-strength-hint pw-hint-bad' : 'pw-strength-hint pw-hint-ok';
    };
    input.addEventListener('input', update);
    update();
}
_wirePasswordHint('reg-password', 'reg-password-hint');
_wirePasswordHint('forgot-new-password', 'forgot-new-password-hint');

// Password visibility toggles
document.querySelectorAll('.pw-toggle').forEach(btn => {
    btn.setAttribute('aria-label', 'Show password');
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => {
        const inp = document.getElementById(btn.dataset.target);
        const showing = inp.type === 'password';
        inp.type = showing ? 'text' : 'password';
        btn.setAttribute('aria-label', showing ? 'Hide password' : 'Show password');
        btn.setAttribute('aria-pressed', String(showing));
        // lucide swaps the <i> for an <svg>, so redraw the icon from scratch
        btn.innerHTML = `<i data-lucide="${showing ? 'eye-off' : 'eye'}" style="width:15px;height:15px"></i>`;
        lucide.createIcons();
    });
});

// Heading outline: each page's title is the <h1> in the top bar, but most pages start their cards at <h3>.
// Where a page has no <h2>, tell assistive tech its headings sit one and two levels below the title,
// so the outline has no gaps; the look (styled as h3/h4) doesn't change.
function _fixHeadingLevels() {
    // Walk each page's headings in order: a heading may go at most one level deeper than the one before it
    // (the page title is level 1). Deeper tags are announced at the right level; the look doesn't change.
    document.querySelectorAll('.tab-section, .modal-card').forEach(sec => {
        let last = 1;
        // A heading inside something hidden (a lock screen when signed in, a results panel not shown yet) is
        // given a level, but doesn't move the outline for the visible headings after it.
        const hiddenIn = h => { for (let el = h; el && el !== sec; el = el.parentElement) { if (el.hidden || getComputedStyle(el).display === 'none') return true; } return false; };
        const sectionShown = getComputedStyle(sec).display !== 'none';
        sec.querySelectorAll('h2, h3, h4, h5, h6').forEach(h => {
            const tagLevel = Number(h.tagName[1]);
            if (h.dataset.autoLevel) { h.removeAttribute('aria-level'); delete h.dataset.autoLevel; }
            const counts = !sectionShown || !hiddenIn(h);
            let level = h.hasAttribute('aria-level') ? Number(h.getAttribute('aria-level')) : tagLevel;
            if (!h.hasAttribute('aria-level') && tagLevel > last + 1) {
                level = last + 1;
                h.setAttribute('aria-level', String(level));
                h.dataset.autoLevel = '1';
            }
            if (counts) last = level;
        });
    });
}
document.addEventListener('DOMContentLoaded', _fixHeadingLevels);

// "Skip to content": the sidebar has 16 stops before the page itself.
document.getElementById('skip-to-content')?.addEventListener('click', e => {
    e.preventDefault();
    const main = document.getElementById('main-content');
    main.focus();
    main.scrollIntoView({ block: 'start' });
});

// Login form — step 1: email + password. Every account now requires a
// second step (an emailed 6-digit code) before a token is actually issued.
async function _submitLoginCredentials(email, password) {
    return await authFetch('/api/auth/login', { email, password });
}

// The code panel serves both sign-in and sign-up: _otpMode says which, and _pendingRegister keeps the sign-up
// details so "Send again" can ask for a fresh code.
let _otpMode = 'login', _pendingRegister = null;
function _showLoginOtpPanel(email, mode = 'login') {
    _otpMode = mode;
    document.getElementById('auth-panel-login').style.display = 'none';
    document.getElementById('auth-panel-register').style.display = 'none';
    document.getElementById('auth-panel-login-otp').style.display = '';
    document.getElementById('login-otp-email-display').textContent = email;
    document.getElementById('login-otp-verify-btn').textContent = mode === 'register' ? 'Verify and create account' : 'Verify and sign in';
    document.getElementById('login-otp-back-btn').textContent = mode === 'register' ? 'Back to create account' : 'Back to sign in';
    setTimeout(() => document.getElementById('login-otp-code').focus(), 0);
    document.getElementById('login-otp-code').value = '';
    const errEl = document.getElementById('login-otp-error');
    errEl.style.display = 'none';
    errEl.classList.remove('auth-success');
    lucide.createIcons();
}

document.getElementById('login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = document.getElementById('login-submit-btn');
    const errEl = document.getElementById('login-error');
    btn.textContent = 'Signing in…'; btn.disabled = true;
    errEl.style.display = 'none';
    errEl.classList.remove('auth-success');
    try {
        const email = document.getElementById('login-email').value.trim();
        const password = document.getElementById('login-password').value;
        const data = await _submitLoginCredentials(email, password);
        if (data && data.otp_required) {
            _showLoginOtpPanel(email);
        } else {
            authSave(data);
            authUpdateUI();
            closeModal();
        }
    } catch (err) {
        errEl.textContent = err.message + ' ';
        // Only a wrong email or password suggests making an account; a busy server or the rate limit doesn't.
        if (err.status === 401 || err.status === 404) {
            const regLink = document.createElement('button');
            regLink.type = 'button';
            regLink.className = 'auth-link auth-link--on-error';
            regLink.textContent = 'Create a new account →';
            regLink.addEventListener('click', () => openModal('register'));
            errEl.appendChild(regLink);
        }
        errEl.style.display = '';
    } finally {
        btn.textContent = 'Sign in'; btn.disabled = false;
    }
});

// Login step 2: verify the emailed 2FA code
document.getElementById('login-otp-form').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = document.getElementById('login-otp-verify-btn');
    const errEl = document.getElementById('login-otp-error');
    btn.textContent = 'Verifying…'; btn.disabled = true;
    errEl.style.display = 'none';
    errEl.classList.remove('auth-success');
    try {
        const data = await authFetch(_otpMode === 'register' ? '/api/auth/register/verify' : '/api/auth/login/verify', {
            email: document.getElementById('login-otp-email-display').textContent,
            code: document.getElementById('login-otp-code').value.trim(),
        });
        _pendingRegister = null;
        authSave(data);
        authUpdateUI();
        closeModal();
    } catch (err) {
        errEl.textContent = err.message;
        errEl.style.display = '';
    } finally {
        btn.textContent = _otpMode === 'register' ? 'Verify and create account' : 'Verify and sign in'; btn.disabled = false;
    }
});

document.getElementById('login-otp-resend-btn').addEventListener('click', async () => {
    const btn = document.getElementById('login-otp-resend-btn');
    const errEl = document.getElementById('login-otp-error');
    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    btn.disabled = true;
    const original = btn.textContent;
    btn.textContent = 'Sending…';
    try {
        if (_otpMode === 'register' && _pendingRegister) await authFetch('/api/auth/register', _pendingRegister);
        else await _submitLoginCredentials(email, password);
        errEl.textContent = 'A new code has been sent.';
        errEl.classList.add('auth-success');
        errEl.style.display = '';
    } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('auth-success');
        errEl.style.display = '';
    } finally {
        btn.disabled = false;
        btn.textContent = original;
    }
});

document.getElementById('login-otp-back-btn').addEventListener('click', () => openModal(_otpMode === 'register' ? 'register' : 'login'));

// Register form — toggle city/district based on country
document.getElementById('reg-country').addEventListener('change', function () {
    const isBD = this.value === 'Bangladesh';
    document.getElementById('reg-city').style.display = isBD ? 'none' : '';
    document.getElementById('reg-district').style.display = isBD ? '' : 'none';
    document.getElementById('reg-city-label').textContent = isBD ? 'District' : 'City';
    if (!isBD) document.getElementById('reg-district').value = '';
});

document.getElementById('register-form').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = document.getElementById('register-submit-btn');
    const errEl = document.getElementById('register-error');
    errEl.style.display = 'none';
    const password = document.getElementById('reg-password').value;
    const pwIssue = _passwordPolicyIssue(password);
    if (pwIssue) {
        errEl.textContent = pwIssue;
        errEl.style.display = '';
        return;
    }
    btn.textContent = 'Creating account…'; btn.disabled = true;
    try {
        const country = document.getElementById('reg-country').value;
        const isBD = country === 'Bangladesh';
        const city = isBD
            ? document.getElementById('reg-district').value
            : document.getElementById('reg-city').value.trim();
        _pendingRegister = {
            name:     document.getElementById('reg-name').value.trim(),
            email:    document.getElementById('reg-email').value.trim().toLowerCase(),
            password,
            country,
            city,
        };
        // Step 1 emails a code; the account is created when it's entered (step 2, in the code panel).
        const data = await authFetch('/api/auth/register', _pendingRegister);
        _showLoginOtpPanel(data.email || _pendingRegister.email, 'register');
    } catch (err) {
        errEl.textContent = err.message;
        errEl.style.display = '';
    } finally {
        btn.textContent = 'Create account'; btn.disabled = false;
    }
});

// ============================================================
// Profile Page
// ============================================================
const PROFILE_TAB_NAMES = TAB_NAMES;

const PROFILE_ACTION_ICONS = {
    tab_visit:          'arrow-up-right',
    script_upload:      'file-check-2',
    transcript_upload:  'file-text',
    transcript_file:    'file-text',
};
// Logged for the admin's visit counts, not something a student needs to see in their own history
const PROFILE_HIDDEN_ACTIONS = new Set(['site_visit']);

function fmtTs(isoStr) {
    const d   = new Date(isoStr);
    const now = new Date();
    const diffMs  = now - d;
    const diffMin = Math.floor(diffMs / 60000);
    const diffH   = Math.floor(diffMin / 60);
    const diffD   = Math.floor(diffH / 24);
    if (diffMin < 1)  return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    if (diffH   < 24) return `${diffH}h ago`;
    if (diffD   < 7)  return `${diffD}d ago`;
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

// On the live site, activity and files from the hidden tools stay out of the profile (they're kept, and show again
// when the tools return).
const _HIDDEN_TOOL_ACTIONS = new Set(['transcript_upload', 'transcript_file', 'uni_checker_search', 'uni_search']);
function _hiddenToolActivity(e) {
    return _verdictOff() && (_HIDDEN_TOOL_ACTIONS.has(e.action) || (e.action === 'tab_visit' && !(e.detail in TAB_NAMES)));
}

function renderProfileActivity() {
    const auth = authLoad();
    const list = document.getElementById('profile-activity-list');
    const raw  = JSON.parse(localStorage.getItem(ACTIVITY_KEY) || '[]')
                     .filter(e => e.user === auth?.email && !PROFILE_HIDDEN_ACTIONS.has(e.action) && !_hiddenToolActivity(e));
    if (!raw.length) {
        list.innerHTML = '<div class="profile-empty">No activity recorded yet.</div>';
        return;
    }
    list.innerHTML = raw.map(e => {
        const icon   = `<i data-lucide="${PROFILE_ACTION_ICONS[e.action] || 'dot'}"></i>`;
        let   label  = e.action;
        if (e.action === 'tab_visit')         label = `Visited ${PROFILE_TAB_NAMES[e.detail] || e.detail}`;
        else if (e.action === 'script_upload')     label = `Uploaded script: ${e.detail}`;
        else if (e.action === 'transcript_upload' || e.action === 'transcript_file') label = `Uploaded transcript: ${e.detail}`;
        return `<div class="profile-log-item">
            <span class="profile-log-icon">${icon}</span>
            <span class="profile-log-label">${label}</span>
            <span class="profile-log-ts">${fmtTs(e.ts)}</span>
        </div>`;
    }).join('');
    lucide.createIcons();
}

function renderProfileFiles() {
    const auth = authLoad();
    const list = document.getElementById('profile-files-list');
    const raw  = JSON.parse(localStorage.getItem(RESOURCES_KEY) || '[]')
                     .filter(e => e.user === auth?.email && !(_verdictOff() && e.type === 'transcript'));
    document.getElementById('profile-files-footer').hidden = !raw.length;
    if (!raw.length) {
        list.innerHTML = `<div class="profile-empty profile-empty--rich">
            <p><strong>Nothing uploaded yet.</strong> The result sheets, answer photos and notes you upload are listed here.</p>
            <p><button type="button" class="btn btn-small" data-goto-tab="diagnostics">Mark an answer in Scripted</button> <button type="button" class="btn btn-small" data-goto-tab="notes-quiz">Turn notes into questions</button></p>
        </div>`;
        list.querySelectorAll('[data-goto-tab]').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.gotoTab)));
        return;
    }
    list.innerHTML = raw.map(e => {
        const icon = `<i data-lucide="${e.type === 'script' ? 'file-check-2' : 'file-text'}"></i>`;
        const typeLabel = e.type === 'script' ? 'Script' : 'Transcript';
        return `<div class="profile-log-item">
            <span class="profile-log-icon">${icon}</span>
            <div class="profile-log-label">
                <span class="profile-file-name">${_esc(e.name)}</span>
                <span class="profile-file-type">${typeLabel}</span>
            </div>
            <span class="profile-log-ts">${fmtTs(e.ts)}</span>
        </div>`;
    }).join('');
    lucide.createIcons();
}

const PROFILE_PANELS = ['profile-panel-activity', 'profile-panel-files', 'profile-panel-address', 'profile-panel-quizzes', 'profile-panel-grades'];

function switchProfileTab(panelId) {
    PROFILE_PANELS.forEach(id => {
        document.getElementById(id).style.display = id === panelId ? '' : 'none';
    });
    document.querySelectorAll('.profile-tab').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.panel === panelId);
        btn.setAttribute('aria-selected', String(btn.dataset.panel === panelId));
    });
}

// Address persistence (per-user, stored in localStorage)
const ADDR_KEY_PREFIX = 'arrow_addr_';
function addrKey() { const a = authLoad(); return a ? ADDR_KEY_PREFIX + a.email : null; }
function loadAddress() { try { return JSON.parse(localStorage.getItem(addrKey()) || '{}'); } catch { return {}; } }

function renderProfileAddress() {
    const a = loadAddress();
    document.getElementById('addr-street').value  = a.street  || '';
    document.getElementById('addr-city').value    = a.city    || '';
    document.getElementById('addr-state').value   = a.state   || '';
    document.getElementById('addr-zip').value     = a.zip     || '';
    document.getElementById('addr-country').value = a.country || '';
    document.getElementById('addr-saved-msg').style.display = 'none';
}

document.getElementById('profile-address-form').addEventListener('submit', async e => {
    e.preventDefault();
    const key = addrKey();
    if (!key) return;
    const city    = document.getElementById('addr-city').value.trim();
    const country = document.getElementById('addr-country').value.trim();
    localStorage.setItem(key, JSON.stringify({
        street:  document.getElementById('addr-street').value.trim(),
        city,
        state:   document.getElementById('addr-state').value.trim(),
        zip:     document.getElementById('addr-zip').value.trim(),
        country,
    }));
    // Street/state/zip have no home on the account record, so they stay local-only above.
    // Country/city are real account fields (visible in the Admin Panel), so sync those too.
    await apiFetch('/api/auth/profile', { method: 'PUT', body: JSON.stringify({ country, city }) });
    const msg = document.getElementById('addr-saved-msg');
    msg.style.display = '';
    setTimeout(() => { msg.style.display = 'none'; }, 3000);
});

// ---- Account: name, password and deleting the account (the Account tab of My Profile) ----
function renderProfileAccount() {
    const auth = authLoad();
    document.getElementById('acct-name').value = auth?.name || '';
    document.getElementById('acct-email').textContent = auth?.email || 'your email';
    document.getElementById('acct-name-msg').hidden = true;
}
document.getElementById('acct-name-form').addEventListener('submit', async e => {
    e.preventDefault();
    const input = document.getElementById('acct-name'), name = input.value.replace(/\s+/g, ' ').trim();
    if (name.length < 2) { showFieldError(input, 'Enter your name, at least 2 characters.'); return; }
    const res = await apiFetch('/api/auth/profile', { method: 'PUT', body: JSON.stringify({ name }) });
    if (!res) return;
    const auth = authLoad();
    if (auth) authSave({ ...auth, name: res.name });
    authUpdateUI();
    renderProfileAccount();
    document.getElementById('profile-name-big').textContent = res.name;   // the header card shows the new name too
    document.getElementById('profile-avatar-big').textContent = res.name.charAt(0).toUpperCase();
    const msg = document.getElementById('acct-name-msg');
    msg.hidden = false;
    clearTimeout(msg._t); msg._t = setTimeout(() => { msg.hidden = true; }, 3000);
});
document.getElementById('acct-pw-send').addEventListener('click', async e => {
    const auth = authLoad(); if (!auth?.email) return;
    const btn = e.currentTarget; btn.disabled = true;
    const res = await apiFetch('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email: auth.email }) });
    btn.disabled = false;
    if (!res) return;
    btn.textContent = 'Send another code';
    document.getElementById('acct-pw-form').hidden = false;
    const sent = document.getElementById('acct-pw-sent');   // said on screen, not only to screen readers
    sent.textContent = `Code sent to ${auth.email}. It's valid for 15 minutes.`;
    sent.hidden = false;
    document.getElementById('acct-pw-code').focus();
    _announce(`Code sent to ${auth.email}.`);
});
document.getElementById('acct-pw-form').addEventListener('submit', async e => {
    e.preventDefault();
    const auth = authLoad(); if (!auth?.email) return;
    const codeEl = document.getElementById('acct-pw-code'), pwEl = document.getElementById('acct-pw-new');
    const code = codeEl.value.trim(), pw = pwEl.value;
    if (!/^\d{6}$/.test(code)) { showFieldError(codeEl, 'Enter the 6-digit code from the email.'); return; }
    const issue = _passwordPolicyIssue(pw);
    if (issue) { showFieldError(pwEl, issue); return; }
    const res = await apiFetch('/api/auth/reset-password', { method: 'POST', body: JSON.stringify({ email: auth.email, code, new_password: pw }) });
    if (!res) return;
    // the server has signed this account out everywhere, this browser included
    authClear();
    authUpdateUI();
    switchTab('home');
    showNoticeModal('Your password is changed, and you are signed out on every device. Sign in with your new password.', 'Password changed',
        { actions: [{ label: 'Sign in', run: () => openModal('login') }] });
});
document.getElementById('acct-delete').addEventListener('click', async () => {
    // The server call runs inside the dialog, so a wrong password is said under the field and can be typed again.
    const deleted = await _askText('Delete your account?',
        'Everything goes now: your results, quizzes, uploads, activity and messages. It cannot be undone. Enter your password to confirm.',
        { label: 'Password', type: 'password', autocomplete: 'current-password', confirmLabel: 'Delete my account', danger: true,
          required: 'Enter your password to delete the account.',
          submit: async pw => {
              const auth = authLoad(); if (!auth?.token) return 'You are signed out already.';
              try {
                  const res = await fetch(`${API_BASE}/api/auth/account`, {
                      method: 'DELETE', headers: { Authorization: `Bearer ${auth.token}`, 'Content-Type': 'application/json' },
                      body: JSON.stringify({ password: pw }),
                  });
                  if (res.ok) return '';
                  const j = await res.json().catch(() => ({}));
                  return j.detail || "Your account wasn't deleted. Try again in a minute.";
              } catch {
                  return "Arrow couldn't be reached, so your account wasn't deleted. Check your connection.";
              }
          } });
    if (deleted === null) return;
    authClear();
    authUpdateUI();
    switchTab('home');
    showNoticeModal('Your account and everything in it are deleted. You can make a new account at any time.', 'Account deleted');
});

async function renderProfileQuizzes() {
    const listEl = document.getElementById('profile-quizzes-list');
    const auth = authLoad();
    if (!auth?.token) { listEl.innerHTML = '<p style="color:var(--text-secondary);font-size:.85rem">Sign in to see your quiz history.</p>'; return; }
    listEl.innerHTML = '<p style="color:var(--text-secondary);font-size:.85rem">Loading…</p>';
    try {
        const res = await fetch(`${API_BASE}/api/notes/quiz-history`, { headers: { Authorization: `Bearer ${auth.token}` } });
        if (!res.ok) throw new Error('failed');
        const attempts = await res.json();
        if (!attempts.length) {
            listEl.innerHTML = '<p style="color:var(--text-secondary);font-size:.85rem">No notes quizzes yet — try the Notes → Questions tool, then come back here to review your answers.</p>';
            return;
        }
        listEl.innerHTML = attempts.map((a, ai) => {
            const qs = a.payload.questions || [];
            const correct = qs.filter(q => q.verdict === 'Correct').length;
            const date = a.created_at ? new Date(a.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
            return `
                <div class="mcq-quiz-card">
                    <button type="button" class="profile-quiz-toggle" data-ai="${ai}" style="width:100%;text-align:left;background:none;border:none;cursor:pointer;padding:0;color:inherit">
                        <div class="mcq-quiz-qno">${_esc(a.payload.topic_summary || 'Notes Quiz')} · ${date}</div>
                        <p class="mcq-quiz-text" style="margin:4px 0 0">${correct}/${qs.length} correct <i data-lucide="chevron-down" style="width:14px;height:14px;vertical-align:middle"></i></p>
                    </button>
                    <div id="profile-quiz-detail-${ai}" style="display:none;margin-top:12px">
                        ${qs.map((q, qi) => {
                            const verdictClass = q.verdict === 'Correct' ? 'notes-verdict-correct'
                                : q.verdict === 'Incorrect' ? 'notes-verdict-incorrect' : 'notes-verdict-partial';
                            return `
                                <div class="notes-short-card" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border-color)">
                                    <p class="mcq-quiz-text">Q${q.question_no || qi + 1}. ${_esc(q.question_text)}</p>
                                    <p class="uni-notes"><strong>Your answer:</strong> ${_esc(q.studentAnswer || '')}</p>
                                    <div class="notes-answer-feedback">
                                        <span class="notes-verdict-badge ${verdictClass}">${_esc(q.verdict || '')}</span>
                                        ${q.feedback ? `<p class="notes-verdict-text">${_esc(q.feedback)}</p>` : ''}
                                    </div>
                                    <p class="uni-notes" style="margin-top:6px"><strong>Model Answer:</strong> ${_esc(q.correct_answer || '')}</p>
                                </div>`;
                        }).join('')}
                    </div>
                </div>`;
        }).join('');
        lucide.createIcons();
    } catch {
        listEl.innerHTML = '<p style="color:var(--text-secondary);font-size:.85rem">Could not load quiz history. Please try again.</p>';
    }
}

document.getElementById('profile-quizzes-list').addEventListener('click', e => {
    const btn = e.target.closest('.profile-quiz-toggle');
    if (!btn) return;
    const detail = document.getElementById(`profile-quiz-detail-${btn.dataset.ai}`);
    if (detail) detail.style.display = detail.style.display === 'none' ? '' : 'none';
});

document.getElementById('profile-open-btn').addEventListener('click', () => switchTab('profile'));

document.querySelectorAll('.profile-tab').forEach(btn => {
    btn.addEventListener('click', () => {
        switchProfileTab(btn.dataset.panel);
        _syncUrl(btn.dataset.panel === 'profile-panel-address' ? PROFILE_ACCOUNT_PATH : TAB_PATHS.profile);
        if (btn.dataset.panel === 'profile-panel-activity')   renderProfileActivity();
        else if (btn.dataset.panel === 'profile-panel-files') renderProfileFiles();
        else if (btn.dataset.panel === 'profile-panel-address') { renderProfileAddress(); renderProfileAccount(); }
        else if (btn.dataset.panel === 'profile-panel-quizzes') renderProfileQuizzes();
        else _advice('profilePanel', btn.dataset.panel);
    });
});

document.getElementById('profile-clear-activity').addEventListener('click', () => {
    const auth = authLoad();
    if (!auth) return;
    const remaining = JSON.parse(localStorage.getItem(ACTIVITY_KEY) || '[]')
                          .filter(e => e.user !== auth.email);
    localStorage.setItem(ACTIVITY_KEY, JSON.stringify(remaining));
    renderProfileActivity();
});

document.getElementById('profile-clear-files').addEventListener('click', () => {
    const auth = authLoad();
    if (!auth) return;
    const remaining = JSON.parse(localStorage.getItem(RESOURCES_KEY) || '[]')
                          .filter(e => e.user !== auth.email);
    localStorage.setItem(RESOURCES_KEY, JSON.stringify(remaining));
    renderProfileFiles();
});

// Logout — revoke the token server-side, then clear auth and do a full page reload
document.getElementById('logout-btn').addEventListener('click', async () => {
    const auth = authLoad();
    if (auth?.token) {
        try {
            await fetch(`${API_BASE}/api/auth/logout`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${auth.token}` },
            });
        } catch { /* offline — token still expires naturally, just not revoked immediately */ }
    }
    authClear();
    window.location.reload();
});

// ============================================================
// Admin Panel
// ============================================================
async function loadAdminUsers() {
    const auth = authLoad();
    const errEl = document.getElementById('admin-error');
    errEl.style.display = 'none';
    if (!auth || !auth.token) {
        errEl.textContent = 'You must be signed in to access the admin panel.';
        errEl.style.display = '';
        return;
    }
    try {
        const res = await fetch('/admin/users', {
            headers: { 'Authorization': `Bearer ${auth.token}` },
        });
        if (!res.ok) {
            const j = await res.json().catch(() => ({}));
            throw new Error(j.detail || `Server error (HTTP ${res.status})`);
        }
        const users = await res.json();

        let dbInfo = '';
        try {
            const dbRes = await fetch('/admin/debug', {
                headers: { 'Authorization': `Bearer ${auth.token}` },
            });
            if (dbRes.ok) { const d = await dbRes.json(); dbInfo = ` · DB: ${d.db_url}`; }
        } catch {}

        document.getElementById('admin-user-count').textContent =
            `${users.length} registered user${users.length !== 1 ? 's' : ''}${dbInfo}`;

        if (users.length === 0) {
            document.getElementById('admin-users-tbody').innerHTML =
                `<tr><td colspan="8" style="padding:0">
                  <div style="padding:16px 12px;font-size:.82rem;line-height:1.6;color:var(--text-secondary)">
                    <strong style="color:#fcd34d">Database is empty.</strong>
                    Every Railway redeploy wipes the SQLite file unless you attach a persistent volume or PostgreSQL.<br>
                    <strong style="color:#f0f4ff">To fix:</strong> Railway dashboard → your service → Volumes → Add Volume → mount path <code>/data</code>.
                    Until then, register a new account on this deployment and it will appear here.
                  </div>
                </td></tr>`;
        } else {
            document.getElementById('admin-users-tbody').innerHTML = users.map((u, i) => {
                const joined = u.created_at
                    ? new Date(u.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: '2-digit' })
                    : '—';
                const place = [u.city, u.country].filter(Boolean).map(_esc).join(', ') || '—';
                const statusBadge = u.is_banned
                    ? '<span class="user-status-badge banned">Banned</span>'
                    : u.is_suspended
                        ? '<span class="user-status-badge suspended">Suspended</span>'
                        : '<span class="user-status-badge active">Active</span>';
                const banLabel = u.is_banned ? 'Unban' : 'Ban';
                const suspLabel = u.is_suspended ? 'Unsuspend' : 'Suspend';
                const locked = u.is_admin ? 'disabled title="Admin accounts can\'t be changed from the panel"' : '';
                return `<tr data-uid="${u.id}">
                    <td title="Account ID ${u.id}">${i + 1}<span class="sr-only">, account ID ${u.id}</span></td>
                    <td class="admin-user-name">${_esc(u.name)}</td>
                    <td class="admin-user-email">${_esc(u.email).replace('@', '<wbr>@')}</td>
                    <td>${place}</td>
                    <td>${statusBadge}</td>
                    <td class="admin-user-joined">${joined}</td>
                    <td class="admin-actions-cell">${u.is_admin && !u.is_banned && !u.is_suspended
                        ? '<span class="admin-locked-note">Admin account: change it outside the panel</span>' : `
                        <button class="admin-act-btn ${u.is_banned ? 'act-unban' : 'act-ban'}" onclick="adminToggleBan(${u.id}, ${_esc(JSON.stringify(u.email))}, ${u.is_banned})" ${u.is_banned ? '' : locked}>${banLabel}</button>
                        <button class="admin-act-btn ${u.is_suspended ? 'act-unsuspend' : 'act-suspend'}" onclick="adminToggleSuspend(${u.id}, ${_esc(JSON.stringify(u.email))}, ${u.is_suspended})" ${u.is_banned ? 'disabled' : u.is_suspended ? '' : locked}>${suspLabel}</button>
                        <button class="admin-act-btn act-pw" onclick="adminSetPassword(${u.id}, ${_esc(JSON.stringify(u.name))})" ${locked}>Set PW</button>
                        <button class="admin-act-btn act-delete" onclick="adminDeleteUser(${u.id}, ${_esc(JSON.stringify(u.email))})" ${locked}>Delete</button>`}
                    </td>
                </tr>`;
            }).join('');
        }
        document.getElementById('admin-users-wrap').style.display = '';
        _renderDeletedAccounts(users, auth.token);
        loadAdminFeedback();
    } catch (err) {
        errEl.textContent = err.message;
        errEl.style.display = '';
    }

    // Analytics + visits, split into external visitors and the admin's own activity
    // (see VISIT_ADMIN_EMAILS in main.py). Both are fetched once; the switch re-renders.
    const authHeader = { headers: { 'Authorization': `Bearer ${auth.token}` } };
    const [ar, vr, ur] = await Promise.all([
        fetch('/admin/analytics', authHeader).catch(() => null),
        fetch('/admin/analytics/visits', authHeader).catch(() => null),
        fetch('/admin/usage', authHeader).catch(() => null),
    ]);
    _adminUsageData = ur && ur.ok ? await ur.json().catch(() => null) : null;
    _renderAdminUsage();
    _adminAnalyticsData = ar && ar.ok ? await ar.json().catch(() => null) : null;
    _adminVisitsData = vr && vr.ok ? await vr.json().catch(() => null) : null;
    if (_adminAnalyticsData || _adminVisitsData) {
        document.getElementById('admin-audience').style.display = '';
        for (const aud of ['external', 'admin']) {
            const v = _adminVisitsData?.[aud];
            document.getElementById(`aud-count-${aud}`).textContent = v ? `(${v.unique_visitors_all_time} unique, ${v.visits_all_time} visits, last 12 months)` : '';
        }
        _renderAdminAnalytics(_adminAudience);
    }
}

// ── Usage card: students only (owner, staff and test accounts left out by the server), totals only ──
let _adminUsageData = null;
let _adminUsageDays = '7';

const _usageInt = n => (n ?? 0).toLocaleString('en-GB');
const _usageMoney = n => n == null ? 'not known' : `$${n < 1 && n > 0 ? n.toFixed(4) : n.toFixed(2)}`;
const _usageOf = (part, whole) => `${_usageInt(part)} of ${_usageInt(whole)}`;
const _usageDate = iso => iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';

function _renderAdminUsage() {
    const u = _adminUsageData;
    if (!u) return;
    document.getElementById('admin-usage-card').style.display = '';
    const h = u.headline;
    const since = u.recording_since ? `Arrow's server has recorded this since ${_usageDate(u.recording_since)}.` : 'Nothing has been recorded yet.';
    const left = u.excluded_accounts === 1 ? '1 owner, staff or test account is' : `${u.excluded_accounts} owner, staff and test accounts are`;
    document.getElementById('admin-usage-note').textContent =
        `Students only: ${left} left out. ${since} Days are UTC.`;

    const tile = (value, label, detail) =>
        `<div class="admin-visit-stat"><strong>${value}</strong><span>${label}</span>${detail ? `<small>${detail}</small>` : ''}</div>`;
    const am = h.answers_marked;
    const cpu = h.ai_cost_per_active_user;
    const uncosted = cpu.uncosted_calls ? `, not counting ${_usageInt(cpu.uncosted_calls)} call${cpu.uncosted_calls === 1 ? '' : 's'} of unknown cost` : '';
    document.getElementById('admin-usage-stats').innerHTML =
        tile(_usageInt(h.weekly_active_users), 'Weekly active users', 'Used any tool in the last 7 days, Past Papers included') +
        tile(_usageOf(h.activated.count, h.activated.of), 'Activated', 'Joined 8 to 37 days ago and had an answer marked in their first week') +
        tile(_usageOf(h.week1_return.count, h.week1_return.of), 'Week 1 return', 'Of the same accounts: came back within 7 days of joining') +
        tile(_usageInt(am.total), 'Answers marked, last 7 days', `Scripted ${_usageInt(am.scripted)}, Test Yourself ${_usageInt(am.test_yourself)}, Notes ${_usageInt(am.notes)}`) +
        tile(cpu.cost == null ? 'None yet' : _usageMoney(cpu.cost), 'AI cost per active user', `${_usageMoney(cpu.total_cost)} across ${_usageInt(cpu.active_users)} active user${cpu.active_users === 1 ? '' : 's'}, last 7 days${uncosted}`);

    document.querySelectorAll('#admin-usage-card [data-usage-days]').forEach(b => {
        const on = b.dataset.usageDays === _adminUsageDays;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', String(on));
    });
    const p = u.periods[_adminUsageDays];
    const tokens = g => g.calls === g.unknown_tokens && g.calls ? 'not known' : _usageInt(g.input_tokens + g.cached_tokens);
    const row = (name, g) => `<tr><th scope="row">${_esc(name)}</th><td>${_usageInt(g.calls)}</td>` +
        `<td>${_usageOf(g.failed, g.calls)}</td><td>${tokens(g)}</td>` +
        `<td>${g.calls === g.unknown_tokens && g.calls ? 'not known' : _usageInt(g.output_tokens)}</td>` +
        `<td>${g.calls && g.unknown_tokens + g.unpriced === g.calls ? 'not known' : _usageMoney(g.cost)}</td></tr>`;
    const table = (caption, groups, label) => `<div class="admin-usage-table-wrap"><table class="history-table admin-usage-table">` +
        `<caption>${caption}</caption><thead><tr><th scope="col">${label}</th><th scope="col">Calls</th><th scope="col">Failed</th>` +
        `<th scope="col">Tokens in</th><th scope="col">Tokens out</th><th scope="col">Cost</th></tr></thead><tbody>` +
        (groups.length ? groups.map(g => row(g.label || g.name, g)).join('') : '<tr><td colspan="6">No AI calls in this period.</td></tr>') +
        `</tbody>${groups.length > 1 ? `<tfoot>${row('All', p)}</tfoot>` : ''}</table></div>`;
    const unknown = p.unknown_tokens
        ? `<p class="admin-usage-unknown">${_usageOf(p.unknown_tokens, p.calls)} calls reported no token counts (they failed or timed out), so their cost isn't known and isn't in the totals.</p>`
        : '';
    const unpriced = p.unpriced ? `<p class="admin-usage-unknown">${_usageInt(p.unpriced)} calls used a model with no price for that date in ai_prices.py, so they aren't in the totals.</p>` : '';
    document.getElementById('admin-usage-tables').innerHTML =
        table('By tool', p.by_feature, 'Tool') + table('By model', p.by_model, 'Model') + unknown + unpriced;

    const all30 = u.all_accounts.last_30_days, month = u.all_accounts.this_month;
    const unk = n => n ? `, ${_usageInt(n)} of unknown cost` : '';
    document.getElementById('admin-usage-all').textContent =
        `All accounts, owner, staff and test included (to check against the Anthropic and Groq bills): ` +
        `${_usageMoney(all30.cost)} over the last 30 days (${_usageInt(all30.calls)} calls${unk(all30.unknown_tokens)}); ` +
        `${_usageMoney(month.cost)} in ${month.month} so far (${_usageInt(month.calls)} calls${unk(month.unknown_tokens)}). ` +
        `Costs use the prices in ai_prices.py in force on each call's date.`;
}

document.querySelectorAll('#admin-usage-card [data-usage-days]').forEach(b =>
    b.addEventListener('click', () => { _adminUsageDays = b.dataset.usageDays; _renderAdminUsage(); }));

let _adminAudience = 'external';
let _adminAnalyticsData = null;
let _adminVisitsData = null;

function _renderAdminAnalytics(audience) {
    _adminAudience = audience;
    document.querySelectorAll('#admin-audience .pp-mode').forEach(b => {
        b.classList.toggle('active', b.dataset.audience === audience);
        b.setAttribute('aria-selected', String(b.dataset.audience === audience));
    });
    document.querySelectorAll('[data-audience-tag]').forEach(el => {
        el.textContent = audience === 'admin' ? '— Admin' : '— External visitors';
    });

    if (_adminAnalyticsData?.admin_accounts) {
        const names = _adminAnalyticsData.admin_accounts;
        const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names.join('');
        document.getElementById('admin-audience-note').textContent =
            `Admin = ${list}, including visits made signed out from any browser that has signed in to one of those accounts. Everyone else counts as an external visitor.`;
    }

    const ad = _adminAnalyticsData?.[audience];
    if (ad) {
        document.getElementById('admin-analytics-card').style.display = '';
        const fmt = (label, count) =>
            `<div style="display:flex;justify-content:space-between;gap:8px"><span>${_esc(label)}</span><strong>${count}</strong></div>`;
        const none = '<span style="color:var(--text-muted)">No data yet</span>';
        _renderFeatureUsage(ad.feature_usage || []);
        document.getElementById('analytics-geo-list').innerHTML =
            (ad.geo_distribution || []).slice(0, 12).map(x => fmt(x.country, x.count)).join('') || none;
        document.getElementById('analytics-uni-list').innerHTML =
            (ad.top_universities || []).slice(0, 12).map(x => fmt(x.name, x.count)).join('') || none;
        const featureUses = (ad.feature_usage || []).reduce((sum, f) => sum + f.count, 0);
        document.getElementById('analytics-total').textContent =
            `Total tracked events: ${ad.total_events ?? 0}, of which ${featureUses} are feature use. The rest are site visits, opening Overview, Profile or the Admin Panel, and university result lookups.`;
    }

    const vd = _adminVisitsData?.[audience];
    if (vd) {
        document.getElementById('admin-visits-card').style.display = '';
        const tile = (label, value) => `<div class="admin-visit-stat"><strong>${value}</strong><span>${label}</span></div>`;
        document.getElementById('admin-visits-stats').innerHTML =
            tile('Unique visitors, last 12 months', vd.unique_visitors_all_time) +
            tile('Visits, last 12 months', vd.visits_all_time) +
            tile('Unique visitors, last 8 weeks', vd.unique_visitors) +
            tile('Visits, last 8 weeks', vd.total_visits) +
            tile('Unique visitors, last 7 days', vd.unique_visitors_7d) +
            tile('Visits, last 7 days', vd.visits_7d);
        const noId = vd.visits_unattributed;
        document.getElementById('admin-visits-total').textContent = noId
            ? `${noId} visit${noId === 1 ? '' : 's'} can't be tied to a browser or account (signed out, and either before visitor IDs were added on 26 Oct 2026 or with browser storage blocked), so ${noId === 1 ? "it isn't" : "they aren't"} in the unique counts.`
            : '';
        _adminVisitsDailyChart = _renderVisitsPieChart('admin-visits-daily-chart', vd.daily, _adminVisitsDailyChart);
        _adminVisitsWeeklyChart = _renderVisitsPieChart('admin-visits-weekly-chart', vd.weekly, _adminVisitsWeeklyChart);
    }
}

document.querySelectorAll('#admin-audience .pp-mode').forEach(b =>
    b.addEventListener('click', () => _renderAdminAnalytics(b.dataset.audience)));

let _adminFeatureChart = null;

// Validated for colour-blind separation on the white card (dataviz validate_palette.js).
// Two slices fall below 3:1 on white, so the list beside the pie always carries names and numbers.
// The chart shows the top five features and folds the rest into "Other" (the list shows them all).
const _FEATURE_PIE_COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#6250d6'];  // only its length is used now
const _FEATURE_PIE_OTHER = '#cbd5e1';

// The list doubles as the pie's legend and shows every feature; the pie shows the top five
// and folds the rest into one neutral slice so it stays readable.
function _renderFeatureUsage(features) {
    const list = document.getElementById('analytics-feature-list');
    const wrap = document.getElementById('analytics-feature-pie-wrap');
    const canvas = document.getElementById('analytics-feature-pie');
    if (_adminFeatureChart) { _adminFeatureChart.destroy(); _adminFeatureChart = null; }

    if (!features.length) {
        wrap.style.display = 'none';
        list.innerHTML = '<span style="color:var(--text-muted)">No data yet</span>';
        return;
    }

    const total = features.reduce((sum, f) => sum + f.count, 0);
    const pct = n => {
        const p = n / total * 100;
        return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`;
    };
    const top = features.slice(0, _FEATURE_PIE_COLORS.length);
    const rest = features.slice(_FEATURE_PIE_COLORS.length);
    const slices = top.map((f, i) => ({ label: f.feature, count: f.count, color: _FEATURE_PIE_COLORS[i] }));
    if (rest.length) {
        slices.push({
            label: rest.length === 1 ? rest[0].feature : `Other (${rest.length} features)`,
            count: rest.reduce((sum, f) => sum + f.count, 0),
            color: _FEATURE_PIE_OTHER,
        });
    }

    list.innerHTML = features.map((f, i) => `
        <div class="admin-feature-row">
            <span class="admin-feature-swatch" style="background:${_FEATURE_PIE_COLORS[i] || _FEATURE_PIE_OTHER}"></span>
            <span class="admin-feature-name">${_esc(f.feature)}
                <small>${f.breakdown.map(b => `${b.count} ${_esc(b.action)}`).join(' · ')}</small>
            </span>
            <strong>${f.count}</strong>
            <span class="admin-feature-pct">${pct(f.count)}</span>
        </div>`).join('');

    wrap.style.display = '';
    canvas.setAttribute('aria-label', `Most used features: ${slices.map(s => `${s.label} ${pct(s.count)}`).join(', ')}`);
    // Ranked bars in one colour (the list beside it carries the names and numbers); "Other" is quieter.
    _adminFeatureChart = new Chart(canvas, {
        type: 'bar',
        data: {
            labels: slices.map(s => s.label),
            datasets: [{
                data: slices.map(s => s.count),
                backgroundColor: ctx => _cssVar(ctx.dataIndex < top.length ? '--accent-primary' : '--faint'),
                borderRadius: 4, maxBarThickness: 22,
            }],
        },
        options: {
            indexAxis: 'y',
            plugins: {
                legend: { display: false },
                tooltip: { callbacks: { label: ctx => `${slices[ctx.dataIndex].count} use${slices[ctx.dataIndex].count === 1 ? '' : 's'} (${pct(slices[ctx.dataIndex].count)})` } },
            },
            scales: {
                x: { beginAtZero: true, grid: { color: () => _cssVar('--border-subtle') }, ticks: { precision: 0, color: () => _cssVar('--text-muted') } },
                y: { grid: { display: false }, ticks: { color: () => _cssVar('--text-secondary'), font: { size: 11 } } },
            },
        },
    });
}

let _adminVisitsDailyChart = null;
let _adminVisitsWeeklyChart = null;

// A fixed, distinct palette (not accuracy-coded like other charts in this
// app) — these slices are just "which day/week", not good/bad.
// Visits by day or week: a time series, so bars in one colour, and a plain message when there's nothing to draw
// (an all-zero chart drawn as equal slices used to look like real traffic).
function _renderVisitsPieChart(canvasId, buckets, existingChart) {
    if (existingChart) existingChart.destroy();
    const canvas = document.getElementById(canvasId);
    const hasData = buckets.some(b => b.count > 0);
    let empty = canvas.parentElement.querySelector('.chart-empty');
    if (!hasData) {
        canvas.hidden = true;
        if (!empty) {
            empty = document.createElement('p');
            empty.className = 'chart-empty';
            empty.textContent = 'No visits in this period yet.';
            canvas.insertAdjacentElement('afterend', empty);
        }
        empty.hidden = false;
        return null;
    }
    canvas.hidden = false;
    if (empty) empty.hidden = true;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', buckets.map(b => `${b.label}: ${b.count} visit${b.count === 1 ? '' : 's'}`).join(', '));
    return new Chart(canvas, {
        type: 'bar',
        data: {
            labels: buckets.map(b => b.label),
            datasets: [{ data: buckets.map(b => b.count), backgroundColor: () => _cssVar('--accent-primary'), borderRadius: 4, maxBarThickness: 28 }],
        },
        options: {
            plugins: {
                legend: { display: false },
                tooltip: { callbacks: { label: ctx => `${buckets[ctx.dataIndex].count} visit${buckets[ctx.dataIndex].count === 1 ? '' : 's'}, ${buckets[ctx.dataIndex].unique} unique` } },
            },
            scales: {
                x: { grid: { display: false }, ticks: { color: () => _cssVar('--text-muted'), font: { size: 11 } } },
                y: { beginAtZero: true, grid: { color: () => _cssVar('--border-subtle') }, ticks: { precision: 0, color: () => _cssVar('--text-muted') } },
            },
        },
    });
}

document.getElementById('admin-refresh-btn').addEventListener('click', loadAdminUsers);

// Extraction saves nothing: the admin checks the questions here first, can correct an
// answer or untick a row, and only then do they go into the bank. Duplicates can't be
// ticked, because the import would skip them anyway.
function _renderImportPreview(resultEl, data, fileInput) {
    const questions = data.questions || [];
    const errorsHtml = data.errors?.length
        ? `<br><span style="color:var(--danger-ink)">${data.errors.length} couldn't be read:</span>` +
          `<ul style="margin:6px 0 0 18px">${data.errors.map(e => `<li>${_esc(e)}</li>`).join('')}</ul>`
        : '';
    if (!questions.length) {
        resultEl.innerHTML = `<span style="color:var(--danger-ink)">No questions were found in this file.</span>${errorsHtml}`;
        return;
    }

    const fromAi = questions.filter(q => q.answer_from_ai && !q.duplicate).length;
    const dupes = questions.filter(q => q.duplicate).length;
    const notes = [
        fromAi ? `<strong>${fromAi}</strong> answer${fromAi === 1 ? '' : 's'} worked out by AI, with no mark scheme to back ${fromAi === 1 ? 'it' : 'them'}: please check these.` : '',
        dupes ? `<strong>${dupes}</strong> already in this bank, so left out.` : '',
    ].filter(Boolean).join(' ');

    const optionsHtml = q => {
        let options = {};
        try { options = JSON.parse(q.options_json || '{}') || {}; } catch {}
        return Object.entries(options).map(([k, v]) => `<div>${_esc(k)}. ${_esc(v)}</div>`).join('');
    };
    const rowsHtml = questions.map((q, i) => `
        <div class="admin-import-row${q.duplicate ? ' is-duplicate' : ''}">
            <input type="checkbox" data-import-tick="${i}" aria-label="Import question ${i + 1}" ${q.duplicate ? 'disabled' : 'checked'}>
            <div class="admin-import-body">
                <div class="admin-import-meta">
                    <span>${i + 1}. ${_esc(q.chapter)}${q.topic ? ` › ${_esc(q.topic)}` : ''} · ${q.marks} mark${q.marks === 1 ? '' : 's'}</span>
                    ${q.duplicate ? '<span class="admin-import-flag">Already in bank</span>' : q.answer_from_ai ? '<span class="admin-import-flag">AI answer: check this</span>' : ''}
                </div>
                <div class="admin-import-text">${_esc(q.question_text)}</div>
                <div class="admin-import-options">${optionsHtml(q)}</div>
                <label class="admin-import-answer">Answer
                    <input type="text" class="styled-select" data-import-answer="${i}" value="${_esc(q.correct_answer)}" ${q.duplicate ? 'disabled' : ''}>
                </label>
                ${q.explanation ? `<div class="admin-import-explanation">${_esc(q.explanation)}</div>` : ''}
            </div>
        </div>`).join('');

    resultEl.innerHTML = `
        <div class="admin-import-summary"><strong>${questions.length}</strong> question${questions.length === 1 ? '' : 's'} extracted. Nothing has been saved yet. ${notes}${errorsHtml}</div>
        <div class="admin-import-list">${rowsHtml}</div>
        <div class="admin-import-actions">
            <button type="button" class="btn btn-primary" data-import-confirm></button>
            <button type="button" class="btn btn-secondary" data-import-discard>Discard</button>
        </div>
        <div class="admin-import-outcome"></div>`;

    const confirmBtn = resultEl.querySelector('[data-import-confirm]');
    const outcomeEl = resultEl.querySelector('.admin-import-outcome');
    const ticked = () => [...resultEl.querySelectorAll('[data-import-tick]:checked')].map(el => Number(el.dataset.importTick));
    const updateCount = () => {
        const n = ticked().length;
        confirmBtn.textContent = `Import ${n} question${n === 1 ? '' : 's'}`;
        confirmBtn.disabled = n === 0;
    };
    updateCount();
    resultEl.querySelector('.admin-import-list').addEventListener('change', e => {
        if (e.target.matches('[data-import-tick]')) updateCount();
    });
    resultEl.querySelector('[data-import-discard]').addEventListener('click', () => { resultEl.innerHTML = ''; });

    confirmBtn.addEventListener('click', async () => {
        const answerOf = i => resultEl.querySelector(`[data-import-answer="${i}"]`).value.trim();
        const indexes = ticked();
        if (indexes.some(i => !answerOf(i))) {
            outcomeEl.innerHTML = '<span style="color:var(--danger-ink)">Every ticked question needs an answer.</span>';
            return;
        }
        const auth = authLoad();
        if (!auth?.token) return;
        confirmBtn.disabled = true;
        try {
            const res = await fetch('/admin/mock-questions/bulk', {
                method: 'POST',
                headers: { Authorization: `Bearer ${auth.token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ questions: indexes.map(i => {
                    const { answer_from_ai, duplicate, ...question } = questions[i];
                    return { ...question, correct_answer: answerOf(i) };
                }) }),
            });
            const out = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(typeof out.detail === 'string' ? out.detail : 'Import failed.');
            resultEl.innerHTML =
                `<strong style="color:var(--ok-ink)">${out.added} question${out.added === 1 ? '' : 's'} added.</strong>` +
                (out.duplicates ? ` ${out.duplicates} skipped as already in the bank.` : '') +
                (out.errors.length
                    ? `<br><span style="color:var(--danger-ink)">${out.errors.length} error${out.errors.length === 1 ? '' : 's'}:</span>` +
                      `<ul style="margin:6px 0 0 18px">${out.errors.map(e => `<li>${_esc(e)}</li>`).join('')}</ul>`
                    : '');
            fileInput.value = '';
        } catch (err) {
            outcomeEl.innerHTML = `<span style="color:var(--danger-ink)">${_esc(err.message)}</span>`;
            confirmBtn.disabled = false;
        }
    });
}

// Shared by both admin question-import cards (Topical and Mock Test banks) —
// same upload/extract flow, differing only in which bank the imported rows
// land in (idPrefix selects the DOM elements, kind is sent to the backend).
function _wireMockImportCard(idPrefix, kind) {
    document.getElementById(`${idPrefix}-btn`).addEventListener('click', async () => {
        const btn = document.getElementById(`${idPrefix}-btn`);
        const resultEl = document.getElementById(`${idPrefix}-result`);
        resultEl.innerHTML = '';

        const subjectCode = document.getElementById(`${idPrefix}-subject`).value;
        const paper = document.getElementById(`${idPrefix}-paper`).value.trim();
        const source = document.getElementById(`${idPrefix}-source`).value.trim();
        const fileInput = document.getElementById(`${idPrefix}-file-input`);
        const file = fileInput.files[0];

        if (!subjectCode) {
            resultEl.innerHTML = '<span style="color:var(--danger-ink)">Choose a subject first.</span>';
            return;
        }
        if (!file) {
            resultEl.innerHTML = '<span style="color:var(--danger-ink)">Please choose a PDF, Markdown, or text file.</span>';
            return;
        }

        const auth = authLoad();
        if (!auth?.token) {
            resultEl.innerHTML = '<span style="color:var(--danger-ink)">You must be signed in as an admin.</span>';
            return;
        }

        btn.disabled = true;
        btn.innerHTML = '<span class="loader"></span><span>Extracting…</span>';
        try {
            const formData = new FormData();
            formData.append('file', file);
            formData.append('subject_code', subjectCode);
            formData.append('kind', kind);
            formData.append('paper', paper);
            formData.append('source', source);

            const res = await fetch('/admin/mock-questions/parse-file', {
                method: 'POST',
                headers: { Authorization: `Bearer ${auth.token}` },
                body: formData,
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                resultEl.innerHTML = `<span style="color:var(--danger-ink)">${_esc(data.detail || 'Extraction failed.')}</span>`;
                return;
            }
            _renderImportPreview(resultEl, data, fileInput);
        } catch (err) {
            console.error('Mock question file parse failed', err);
            resultEl.innerHTML = '<span style="color:var(--danger-ink)">Extraction failed — please try again.</span>';
        } finally {
            btn.disabled = false;
            btn.innerHTML = '<span>Extract questions</span>';
            lucide.createIcons();
        }
    });
}
_wireMockImportCard('admin-mock-parse', 'topical');
_wireMockImportCard('admin-mockbank-parse', 'mock');

// "Clear All" — wipes a whole bank (Topical Training or Mock Tests) in one
// call, for re-uploading a fresh batch without deleting rows one at a time.
function _wireMockClearButton(btnId, kind, bankLabel) {
    document.getElementById(btnId).addEventListener('click', async () => {
        const confirmed = await _askConfirm(`Delete every ${bankLabel} question?`,
            `Every question in the ${bankLabel} bank will be deleted. This can't be undone, so do it only before re-uploading a fresh batch.`, 'Delete them all', { danger: true });
        if (!confirmed) return;
        const auth = authLoad();
        if (!auth?.token) return;
        const btn = document.getElementById(btnId);
        btn.disabled = true;
        try {
            const res = await fetch(`/admin/mock-questions/bulk?kind=${kind}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${auth.token}` },
            });
            if (!res.ok) throw new Error((await res.json()).detail || 'Request failed');
            const data = await res.json();
            showNoticeModal(`Deleted ${data.deleted} question${data.deleted === 1 ? '' : 's'} from the ${bankLabel} bank.`, 'Done');
        } catch (err) {
            showNoticeModal(err.message, "That didn't work");
        } finally {
            btn.disabled = false;
        }
    });
}
_wireMockClearButton('admin-mock-clear-btn', 'topical', 'topical questions');
_wireMockClearButton('admin-mockbank-clear-btn', 'mock', 'mock papers');

// ---- Manage Topical Bank: remove one subject/chapter/topic without wiping the whole bank ----
async function loadAdminTopicalManager() {
    const subjects = await apiFetch('/api/mocktests/subjects');
    const sel = document.getElementById('admin-manage-topical-subject');
    sel.innerHTML = '<option value="">Choose a subject</option>' +
        (subjects || []).map(s => `<option value="${s.subject_code}">${_esc(s.subject_name)} (${s.total_questions})</option>`).join('');
    document.getElementById('admin-manage-topical-tree').innerHTML = '';
    document.getElementById('admin-manage-topical-empty').style.display = 'none';
    sel._subjects = subjects || [];
}

document.getElementById('admin-manage-topical-subject').addEventListener('change', function () {
    const subject = (this._subjects || []).find(s => s.subject_code === this.value);
    _renderAdminTopicalManagerTree(subject);
});

function _renderAdminTopicalManagerTree(subject) {
    const treeEl = document.getElementById('admin-manage-topical-tree');
    const emptyEl = document.getElementById('admin-manage-topical-empty');
    if (!subject || !subject.topics || subject.topics.length === 0) {
        treeEl.innerHTML = '';
        emptyEl.style.display = subject ? '' : 'none';
        return;
    }
    emptyEl.style.display = 'none';

    const byChapter = {};
    subject.topics.forEach(t => {
        const chapter = t.chapter || 'General';
        (byChapter[chapter] = byChapter[chapter] || []).push(t);
    });

    treeEl.innerHTML = Object.keys(byChapter).sort().map(chapter => {
        const topics = byChapter[chapter];
        const chapterCount = topics.reduce((n, t) => n + t.count, 0);
        return `
        <div class="admin-content-row admin-content-chapter">
            <span>${_esc(chapter)}<span class="admin-content-meta">${chapterCount} question${chapterCount === 1 ? '' : 's'}</span></span>
            <div style="display:flex;gap:6px">
                <button class="admin-content-rename-btn" data-scope="chapter" data-chapter="${_esc(chapter)}" data-subject="${subject.subject_code}">
                    <i data-lucide="pencil"></i><span>Rename</span>
                </button>
                <button class="admin-content-delete-btn" data-scope="chapter" data-chapter="${_esc(chapter)}" data-subject="${subject.subject_code}">
                    <i data-lucide="trash-2"></i><span>Delete Chapter</span>
                </button>
            </div>
        </div>
        ${topics.map(t => `
            <div class="admin-content-row admin-content-topic">
                <span>${_esc(t.topic)}<span class="admin-content-meta">${t.count} question${t.count === 1 ? '' : 's'}</span></span>
                <div style="display:flex;gap:6px">
                    <button class="admin-content-rename-btn" data-scope="topic" data-chapter="${_esc(chapter)}" data-topic="${_esc(t.topic)}" data-subject="${subject.subject_code}">
                        <i data-lucide="pencil"></i><span>Rename</span>
                    </button>
                    <button class="admin-content-delete-btn" data-scope="topic" data-topic="${_esc(t.topic)}" data-subject="${subject.subject_code}">
                        <i data-lucide="trash-2"></i><span>Delete Topic</span>
                    </button>
                </div>
            </div>
        `).join('')}`;
    }).join('');
    lucide.createIcons();
}

// Re-fetches the subjects list and re-renders both the subject dropdown (keeping
// the current selection) and the tree — shared by the delete and rename handlers
// below, since either can change a subject's counts or remove it entirely.
async function _refreshAdminTopicalManager(subjectCode) {
    const subjects = await apiFetch('/api/mocktests/subjects');
    const sel = document.getElementById('admin-manage-topical-subject');
    sel._subjects = subjects || [];
    sel.innerHTML = '<option value="">Choose a subject</option>' +
        (subjects || []).map(s => `<option value="${s.subject_code}" ${s.subject_code === subjectCode ? 'selected' : ''}>${_esc(s.subject_name)} (${s.total_questions})</option>`).join('');
    _renderAdminTopicalManagerTree((subjects || []).find(s => s.subject_code === subjectCode));
}

document.getElementById('admin-manage-topical-tree').addEventListener('click', async e => {
    const renameBtn = e.target.closest('.admin-content-rename-btn');
    if (renameBtn) {
        const scope = renameBtn.dataset.scope;   // "chapter" | "topic"
        const oldName = scope === 'chapter' ? renameBtn.dataset.chapter : renameBtn.dataset.topic;
        const newName = await _askText(`Rename this ${scope}`, `Every question filed under "${oldName}" moves to the new name.`, { label: 'New name', value: oldName, confirmLabel: 'Rename' });
        if (!newName || !newName.trim() || newName.trim() === oldName) return;

        const auth = authLoad();
        if (!auth?.token) return;
        renameBtn.disabled = true;
        try {
            const res = await fetch('/admin/mock-questions/rename', {
                method: 'PUT',
                headers: { Authorization: `Bearer ${auth.token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    kind: 'topical', subject_code: renameBtn.dataset.subject, scope,
                    chapter: renameBtn.dataset.chapter, old_name: oldName, new_name: newName.trim(),
                }),
            });
            if (!res.ok) throw new Error((await res.json()).detail || 'Request failed');
            const data = await res.json();
            showNoticeModal(`Renamed ${data.updated} question${data.updated === 1 ? '' : 's'}.`, 'Done');
            await _refreshAdminTopicalManager(renameBtn.dataset.subject);
        } catch (err) {
            showNoticeModal(err.message, "That didn't work");
        } finally {
            renameBtn.disabled = false;
        }
        return;
    }

    const btn = e.target.closest('.admin-content-delete-btn');
    if (!btn) return;

    const scope = btn.dataset.scope;   // "chapter" | "topic"
    const label = scope === 'chapter' ? btn.dataset.chapter : btn.dataset.topic;
    const confirmed = await _askConfirm(`Delete "${label}"?`, `Every topical question in "${label}" will be deleted. This can't be undone.`, 'Delete questions', { danger: true });
    if (!confirmed) return;

    const auth = authLoad();
    if (!auth?.token) return;
    btn.disabled = true;
    try {
        const params = new URLSearchParams({ kind: 'topical', subject_code: btn.dataset.subject });
        if (scope === 'chapter') params.set('chapter', btn.dataset.chapter);
        else params.set('topic', btn.dataset.topic);

        const res = await fetch(`/admin/mock-questions/bulk?${params}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${auth.token}` },
        });
        if (!res.ok) throw new Error((await res.json()).detail || 'Request failed');
        const data = await res.json();
        showNoticeModal(`Deleted ${data.deleted} question${data.deleted === 1 ? '' : 's'}.`, 'Done');
        await _refreshAdminTopicalManager(btn.dataset.subject);
    } catch (err) {
        showNoticeModal(err.message, "That didn't work");
    } finally {
        btn.disabled = false;
    }
});

// Ban and Suspend take effect on the student's next request, so each asks first (lifting one doesn't). The row is
// redrawn afterwards; focus goes back to the same row's button so the next click lands where the eye is.
async function _adminToggle(userId, kind, ask) {
    if (ask && !await _askConfirm(ask.title, ask.message, ask.label)) return;
    const auth = authLoad();
    if (!auth) return;
    try {
        const res = await fetch(`/admin/users/${userId}/${kind}`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${auth.token}` },
        });
        if (!res.ok) throw new Error((await res.json()).detail || 'Request failed');
        await loadAdminUsers();
        const row = document.querySelector(`#admin-users-table tr[data-uid="${userId}"]`);
        row?.querySelector(kind === 'ban' ? '.act-ban, .act-unban' : '.act-suspend, .act-unsuspend')?.focus();
        _announce(row ? `${row.querySelector('.admin-user-email')?.textContent || 'Account'}: ${row.querySelector('.user-status-badge')?.textContent?.trim() || 'updated'}.` : 'Account updated.');
    } catch (err) { showNoticeModal(err.message, "That didn't work"); }
}
function adminToggleBan(userId, email, isBanned) {
    return _adminToggle(userId, 'ban', isBanned ? null : {
        title: `Ban ${email}?`,
        message: "They're signed out at once and can't sign in again, or make a new account with this address, until you unban them.",
        label: 'Ban' });
}
function adminToggleSuspend(userId, email, isSuspended) {
    return _adminToggle(userId, 'suspend', isSuspended ? null : {
        title: `Suspend ${email}?`,
        message: "They can't use their account until you lift the suspension. Nothing in it is deleted.",
        label: 'Suspend' });
}

async function adminSetPassword(userId, userName) {
    const newPw = await _askText(`Set a new password for ${userName}`,
        "They'll be signed out on every device. Arrow doesn't email them, so tell them yourself.",
        { label: 'New password', type: 'password', autocomplete: 'new-password', confirmLabel: 'Set password' });
    if (!newPw) return;
    const pwIssue = _passwordPolicyIssue(newPw);
    if (pwIssue) { showNoticeModal(pwIssue, 'Password not accepted'); return; }
    const auth = authLoad();
    if (!auth) return;
    try {
        const res = await fetch(`/admin/users/${userId}/set-password`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${auth.token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ new_password: newPw }),
        });
        if (!res.ok) throw new Error((await res.json()).detail || 'Request failed');
        showNoticeModal('Password updated. They have been signed out on every device and need the new password to sign in.', 'Done');
    } catch (err) { showNoticeModal(err.message, "That didn't work"); }
}

// Messages from "Send us a message" (js/feedback.js), newest first; unread ones are marked.
async function loadAdminFeedback() {
    const auth = authLoad(), list = document.getElementById('admin-feedback-list');
    if (!auth || !list) return;
    let items;
    try {
        const res = await fetch('/admin/feedback', { headers: { Authorization: `Bearer ${auth.token}` } });
        if (!res.ok) throw new Error();
        items = await res.json();
    } catch {
        list.innerHTML = '<p class="admin-fb-empty">Messages couldn\'t be loaded. Press refresh to try again.</p>';
        return;
    }
    const unread = items.filter(m => !m.is_read).length;
    document.getElementById('admin-feedback-count').textContent =
        items.length ? `${items.length} message${items.length !== 1 ? 's' : ''}${unread ? `, ${unread} unread` : ''}` : '';
    if (!items.length) { list.innerHTML = '<p class="admin-fb-empty">No messages yet.</p>'; return; }
    const when = iso => iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    list.innerHTML = items.map(m => {
        const from = m.signed_in ? `${_esc(m.name)} &lt;${_esc(m.email)}&gt;`
            : m.email ? `Signed out · ${_esc(m.email)}` : 'Signed out · no reply address';
        const reply = m.email ? `<a class="admin-act-btn act-pw" href="mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent('Your message to Arrow')}">Reply</a>` : '';
        return `<article class="admin-fb-item${m.is_read ? '' : ' is-unread'}" data-fb-id="${m.id}">
            <div class="admin-fb-meta"><span class="admin-fb-from">${from}</span><span>${when(m.created_at)}</span>${m.page ? `<span>from ${_esc(m.page)}</span>` : ''}${m.is_read ? '' : '<span class="admin-fb-new">Unread</span>'}</div>
            <p class="admin-fb-text">${_esc(m.message)}</p>
            <div class="admin-fb-actions">
                <button class="admin-act-btn fb-read-btn" onclick="adminFeedbackRead(${m.id})">${m.is_read ? 'Mark unread' : 'Mark read'}</button>
                ${reply}
                <button class="admin-act-btn act-delete" onclick="adminFeedbackDelete(${m.id})">Delete</button>
            </div>
        </article>`;
    }).join('');
}
async function adminFeedbackRead(id) {
    const auth = authLoad(); if (!auth) return;
    try {
        const res = await fetch(`/admin/feedback/${id}`, { method: 'PATCH', headers: { Authorization: `Bearer ${auth.token}` } });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || 'Request failed');
        await loadAdminFeedback();
        document.querySelector(`[data-fb-id="${id}"] .fb-read-btn`)?.focus();   // stay on the same message
    } catch (err) { showNoticeModal(err.message, "That didn't work"); }
}
async function adminFeedbackDelete(id) {
    const items = [...document.querySelectorAll('[data-fb-id]')], at = items.findIndex(el => el.dataset.fbId === String(id));
    const nextId = (items[at + 1] || items[at - 1])?.dataset.fbId;
    if (!await _askConfirm('Delete this message?', "It's removed for good.", 'Delete message', { danger: true })) return;
    const auth = authLoad(); if (!auth) return;
    try {
        const res = await fetch(`/admin/feedback/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${auth.token}` } });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || 'Request failed');
        await loadAdminFeedback();
        // the neighbouring message takes focus, or the card's heading when the list is empty
        (document.querySelector(`[data-fb-id="${nextId}"] .fb-read-btn`) || document.querySelector('#admin-feedback-card h3'))?.focus();
    } catch (err) { showNoticeModal(err.message, "That didn't work"); }
}

// Explains every gap in the account numbers: deletions logged since the log began (number, dates, the
// admin who did it; never the person's details), and older gaps with no record.
async function _renderDeletedAccounts(users, token) {
    const box = document.getElementById('admin-deleted');
    let logged = [];
    try {
        const res = await fetch('/admin/deleted-accounts', { headers: { Authorization: `Bearer ${token}` } });
        if (res.ok) logged = await res.json();
    } catch {}
    const day = iso => iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
    const present = new Set(users.map(u => u.id));
    const loggedIds = new Set(logged.map(d => d.former_user_id));
    const maxId = Math.max(0, ...users.map(u => u.id), ...logged.map(d => d.former_user_id));
    const unrecorded = [];
    for (let id = 1; id <= maxId; id++) if (!present.has(id) && !loggedIds.has(id)) unrecorded.push(id);
    if (!logged.length && !unrecorded.length) { box.hidden = true; return; }
    const items = logged.map(d =>
        `<li><span class="admin-deleted-id">ID ${d.former_user_id}</span> deleted ${day(d.deleted_at)} by ${_esc(d.deleted_by)}` +
        ` <span class="admin-deleted-meta">(joined ${day(d.joined_at)})</span></li>`);
    if (unrecorded.length) items.push(
        `<li><span class="admin-deleted-id">ID ${unrecorded.join(', ')}</span> no record: deleted before this log began,` +
        ` or a sign-up that failed at its last step</li>`);
    box.innerHTML = `<h4>Missing account IDs</h4><p>Account IDs are never reused, so each gap is an account that no longer exists.</p><ul>${items.join('')}</ul>`;
    box.hidden = false;
}

async function adminDeleteUser(userId, userEmail) {
    const confirmed = await _askConfirm(`Delete ${userEmail}?`,
        "Their account, activity and messages are erased now and can't be brought back. The admin log keeps only the account's number and dates.", 'Delete account', { danger: true });
    if (!confirmed) return;
    const auth = authLoad();
    if (!auth) return;
    try {
        const res = await fetch(`/admin/users/${userId}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${auth.token}` },
        });
        if (!res.ok) throw new Error((await res.json()).detail || 'Request failed');
        loadAdminUsers();
    } catch (err) { showNoticeModal(err.message, "That didn't work"); }
}

// ============================================================
// Past Papers — link-out finder (papers live on PapaCambridge, not Arrow)
// Three ways in: the code printed on a paper, tick-box browsing across many
// sessions, or one paper via dropdowns. PDFs open in an in-site viewer
// (an iframe of PapaCambridge's file) where the browser can show PDFs inline.
// ============================================================
// Every code below was verified to have papers on PapaCambridge (Oct 2026),
// including older syllabuses students still practise from.
const PP_SUBJECTS = {
    O: [
        ['7707', 'Accounting'], ['4037', 'Additional Mathematics'], ['5038', 'Agriculture'], ['3180', 'Arabic'],
        ['6090', 'Art and Design'], ['7094', 'Bangladesh Studies'], ['3204', 'Bengali'],
        ['2035', 'Biblical Studies'], ['5090', 'Biology'], ['7115', 'Business Studies'], ['5070', 'Chemistry'],
        ['5129', 'Combined Science'], ['7100', 'Commerce'], ['2210', 'Computer Science'],
        ['7010', 'Computer Studies (older syllabus)'], ['6043', 'Design and Technology (older syllabus)'],
        ['7048', 'Design and Technology (older syllabus)'], ['2281', 'Economics'], ['1123', 'English Language'],
        ['5014', 'Environmental Management'], ['6130', 'Fashion and Textiles'], ['6065', 'Food and Nutrition'],
        ['3015', 'French'], ['2217', 'Geography'], ['3025', 'German (older syllabus)'],
        ['2069', 'Global Perspectives'], ['2055', 'Hinduism'], ['2147', 'History'],
        ['2134', 'History (Modern World Affairs) (older syllabus)'],
        ['2158', 'History (World Affairs) (older syllabus)'], ['2068', 'Islamic Religion and Culture'],
        ['2058', 'Islamiyat'], ['2010', 'Literature in English'], ['3202', 'Malay (older syllabus)'],
        ['5180', 'Marine Science'], ['4024', 'Mathematics D'], ['2059', 'Pakistan Studies'], ['5054', 'Physics'],
        ['7110', 'Principles of Accounts (older syllabus)'], ['2048', 'Religious Studies'], ['3158', 'Setswana'],
        ['3205', 'Sinhala'], ['2251', 'Sociology'], ['4040', 'Statistics'], ['3162', 'Swahili (older syllabus)'],
        ['3226', 'Tamil'], ['3247', 'Urdu - First Language'], ['3248', 'Urdu - Second Language'],
    ],
    A: [
        ['9706', 'Accounting'], ['8679', 'Afrikaans Language'], ['9713', 'Applied ICT (older syllabus)'],
        ['9680', 'Arabic'], ['8680', 'Arabic Language'], ['9479', 'Art and Design'],
        ['9704', 'Art and Design (older syllabus)'], ['9700', 'Biology'], ['9609', 'Business'],
        ['9707', 'Business Studies (older syllabus)'], ['9701', 'Chemistry'], ['9715', 'Chinese'],
        ['8681', 'Chinese Language'], ['9274', 'Classical Studies'], ['9618', 'Computer Science'],
        ['9608', 'Computer Science (older syllabus)'], ['9705', 'Design and Technology'],
        ['9631', 'Design and Textiles'], ['9708', 'Economics'], ['8021', 'English General Paper'],
        ['9093', 'English Language'], ['8693', 'English Language (older syllabus)'],
        ['8291', 'Environmental Management'], ['9716', 'French'], ['8682', 'French Language'],
        ['9231', 'Further Mathematics'], ['9696', 'Geography'], ['9717', 'German'], ['8683', 'German Language'],
        ['9239', 'Global Perspectives & Research'], ['9687', 'Hindi'], ['8687', 'Hindi Language'],
        ['9487', 'Hinduism'], ['9489', 'History'], ['9389', 'History (older syllabus)'],
        ['9626', 'Information Technology'], ['9488', 'Islamic Studies'],
        ['8695', 'Language and Literature in English'], ['9084', 'Law'], ['9695', 'Literature in English'],
        ['9693', 'Marine Science'], ['9709', 'Mathematics'], ['9607', 'Media Studies'], ['9483', 'Music'],
        ['9396', 'Physical Education'], ['9702', 'Physics'], ['8684', 'Portuguese Language'], ['9990', 'Psychology'],
        ['9698', 'Psychology (older syllabus)'], ['9699', 'Sociology'], ['9719', 'Spanish'],
        ['8685', 'Spanish Language'], ['9689', 'Tamil'], ['8689', 'Tamil Language'], ['9694', 'Thinking Skills'],
        ['9395', 'Travel and Tourism'], ['9686', 'Urdu'], ['8686', 'Urdu Language'],
    ],
};
const PP_FIRST_YEAR = 2002;  // earliest papers PapaCambridge carries
const PP_BASE_URL = 'https://pastpapers.papacambridge.com/directories/CAIE/CAIE-pastpapers/upload';
// perPaper docs exist once per paper/variant; the rest once per session.
// optional docs only appear when that paper actually has one (inserts, practical instructions).
const PP_DOC_TYPES = [
    { key: 'qp', label: 'Question paper', short: 'QP', icon: 'file-text', perPaper: true },
    { key: 'ms', label: 'Mark scheme', short: 'MS', icon: 'file-check-2', perPaper: true },
    { key: 'er', label: 'Examiner report', short: 'ER', icon: 'message-square-text' },
    { key: 'gt', label: 'Grade thresholds', short: 'GT', icon: 'bar-chart-3' },
    { key: 'in', label: 'Insert', short: 'Insert', icon: 'files', perPaper: true, optional: true },
    { key: 'ci', label: 'Confidential Instructions', short: 'CI', icon: 'flask-conical', perPaper: true, optional: true },
];
const PP_DOC = Object.fromEntries(PP_DOC_TYPES.map(d => [d.key, d]));
const PP_SESSION_LABELS = { s: 'May/June', w: 'Oct/Nov', m: 'Feb/March' };
const PP_SESSION_CODES = { s: 'M/J', w: 'O/N', m: 'F/M' };
const PP_SESSION_RANK = { w: 0, s: 1, m: 2 };  // newest first within a year
// Phone browsers (Android Chrome, iOS Safari) can't show a multi-page PDF inside an iframe
// PapaCambridge's Cloudflare refuses to be framed (a 403 with X-Frame-Options), so the in-app viewer shows the PDF
// through Google's document viewer, which fetches it from PapaCambridge itself (Arrow never hosts or relays it).
// Phones open the PDF directly, where the screen is too small for the viewer.
const _ppCanEmbed = !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const _ppViewerUrl = url => `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(url)}`;
let _ppInitialised = false;

function _ppSubject(code) {
    for (const level of ['O', 'A']) {
        const hit = PP_SUBJECTS[level].find(([c]) => c === code);
        if (hit) return { level, name: hit[1] };
    }
    return null;
}

function _ppSubjectOptions(level) {
    return PP_SUBJECTS[level].map(([code, name]) => `<option value="${code}">${_esc(name)} (${code})</option>`).join('');
}

// "22" → paper 2 variant 2; "2" or "02" → paper 2 with no variants
function _ppComponent(c) {
    return (c.length === 2 && c[0] !== '0') ? { paper: c[0], variant: c[1] } : { paper: c.slice(-1), variant: '' };
}

function _ppChip(group, value, label, checked) {
    return `<label class="pp-chip"><input type="checkbox" name="${group}" value="${value}"${checked ? ' checked' : ''}><span>${label}</span></label>`;
}

function _ppTicked(id) {
    return [...document.querySelectorAll(`#${id} input:checked`)].map(i => i.value);
}

function _ppSetYearTicks(n) {
    const thisYear = new Date().getFullYear();
    document.querySelectorAll('#pp-b-years input').forEach(i => { i.checked = n > 0 && Number(i.value) > thisYear - n; });
    _ppYearsPressed(n);
    _ppYearsSummary();
}
// The Last 3 / 5 / 10 button in use looks chosen; picking years one by one, or Clear, unsets them all.
function _ppYearsPressed(n) {
    document.querySelectorAll('[data-pp-years]').forEach(b => {
        const on = n > 0 && Number(b.dataset.ppYears) === n;
        b.setAttribute('aria-pressed', String(on));
        b.classList.toggle('is-on', on);
    });
}

// The chosen years in one line ("2024 to 2026"), so the 25 year chips can stay folded away.
function _ppYearsSummary() {
    const ys = _ppTicked('pp-b-years').map(Number).sort((a, b) => a - b);
    const el = document.getElementById('pp-years-summary');
    if (!el) return;
    const contiguous = ys.length > 1 && ys[ys.length - 1] - ys[0] === ys.length - 1;
    el.textContent = !ys.length ? 'No years chosen.'
        : ys.length === 1 ? `Showing ${ys[0]}.`
        : contiguous ? `Showing ${ys[0]} to ${ys[ys.length - 1]}.`
        : `Showing ${ys.length} years: ${ys.join(', ')}.`;
}

function _initPastPapers() {
    if (_ppInitialised) return;
    _ppInitialised = true;

    const thisYear = new Date().getFullYear();
    const years = [];
    for (let y = thisYear; y >= PP_FIRST_YEAR; y--) years.push(y);

    // Mode switcher
    document.querySelectorAll('.pp-mode').forEach(btn => btn.addEventListener('click', () => {
        document.querySelectorAll('.pp-mode').forEach(b => {
            b.classList.toggle('active', b === btn);
            b.setAttribute('aria-selected', String(b === btn));
        });
        document.querySelectorAll('.pp-panel').forEach(p => { p.hidden = p.dataset.ppPanel !== btn.dataset.ppMode; });
        // a result from the other mode would read as this mode's answer: clear it
        const results = document.getElementById('pp-results');
        if (results) { results.innerHTML = ''; results.style.display = 'none'; }
        document.querySelectorAll('#tab-past-papers .pp-error').forEach(el => { el.textContent = ''; });
    }));

    // Paper code
    const codeInput = document.getElementById('pp-code');
    document.getElementById('pp-code-btn').addEventListener('click', findPastPaperByCode);
    codeInput.addEventListener('keydown', e => { if (e.key === 'Enter') findPastPaperByCode(); });

    // Browse with filters
    document.getElementById('pp-b-subject').innerHTML = _ppSubjectOptions('O');
    document.getElementById('pp-b-level').addEventListener('change', e => {
        document.getElementById('pp-b-subject').innerHTML = _ppSubjectOptions(e.target.value);
        _ppRestoreBrowseSubject();
    });
    // Browse opens on the subject last browsed, not the first in the alphabet.
    const bSubj = document.getElementById('pp-b-subject');
    bSubj.addEventListener('change', () => { try { localStorage.setItem('arrow_pick_pp-b-subject', bSubj.value); } catch (e) {} });
    function _ppRestoreBrowseSubject() {
        try { const v = localStorage.getItem('arrow_pick_pp-b-subject'); if (v && [...bSubj.options].some(o => o.value === v)) bSubj.value = v; } catch (e) {}
    }
    const lvl = document.getElementById('pp-b-level');
    if (lvl.value !== 'O') bSubj.innerHTML = _ppSubjectOptions(lvl.value);
    _ppRestoreBrowseSubject();
    document.getElementById('pp-b-years').innerHTML = years.map(y => _ppChip('pp-year', y, y, false)).join('');
    _ppSetYearTicks(3);
    document.querySelectorAll('[data-pp-years]').forEach(b => b.addEventListener('click', () => _ppSetYearTicks(Number(b.dataset.ppYears))));
    document.getElementById('pp-b-years').addEventListener('change', () => { _ppYearsPressed(0); _ppYearsSummary(); });
    // Unticked means "all": a ticked chip narrows the list, so the highlight always means something.
    document.getElementById('pp-b-sessions').innerHTML = Object.entries(PP_SESSION_LABELS).map(([k, l]) => _ppChip('pp-session', k, l, false)).join('');
    document.getElementById('pp-b-papers').innerHTML = [1, 2, 3, 4, 5, 6].map(p => _ppChip('pp-paper', p, `Paper ${p}`, false)).join('');
    document.getElementById('pp-b-variants').innerHTML = [1, 2, 3, 4, 5].map(v => _ppChip('pp-variant', v, `Variant ${v}`, false)).join('')
        + _ppChip('pp-variant', 'none', 'No variant', false);
    document.getElementById('pp-browse-btn').addEventListener('click', browsePastPapers);

    // Single paper
    const yearSel = document.getElementById('pp-year');
    yearSel.innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join('');
    yearSel.value = String(thisYear - 1);  // most recent full year of papers
    document.getElementById('pp-subject').innerHTML = _ppSubjectOptions('O');
    document.getElementById('pp-level').addEventListener('change', e => {
        document.getElementById('pp-subject').innerHTML = _ppSubjectOptions(e.target.value);
    });
    document.getElementById('pp-find-btn').addEventListener('click', findPastPaper);

    // Results: any doc link opens the in-site viewer when the browser can show PDFs inline
    document.getElementById('pp-results').addEventListener('click', e => {
        const link = e.target.closest('a[data-pp-docs]');
        if (!link || !_ppCanEmbed || e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        _ppOpenViewer(link.dataset.ppTitle, JSON.parse(link.dataset.ppDocs), link.dataset.ppKey);
    });

    // Viewer
    document.getElementById('pp-viewer-close').addEventListener('click', _ppCloseViewer);
    document.getElementById('pp-viewer').addEventListener('click', e => { if (e.target.id === 'pp-viewer') _ppCloseViewer(); });
    document.addEventListener('keydown', e => {
        if (document.getElementById('pp-viewer').style.display === 'none') return;
        if (document.getElementById('notice-modal')?.style.display === 'flex') return;   // a dialog over the viewer closes first
        const pop = document.getElementById('pp-pad-pop');
        if (e.key === 'Escape') {
            if (!pop.hidden) { _padHidePop(); return; }
            if (document.getElementById('chat-widget').classList.contains('is-open')) return;   // the chat closes first
            _ppCloseViewer();
        } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !document.getElementById('pp-pad').hidden
                   && !e.target.closest('input, textarea')) {
            e.preventDefault();
            _padUndo();
        }
    });
}

// ── Paper code ──────────────────────────────────────────────
// Accepts the cover code (9702/22/M/J/23, 9702/22/MJ/23, 9702 22 m j 2023)
// or a file name (9702_s23_qp_22). Returns { code, session, yy, component } or an error string.
const PP_SESSION_WORDS = {
    mj: 's', s: 's', may: 's', june: 's', jun: 's', mayjune: 's', mayjun: 's', summer: 's',
    on: 'w', w: 'w', oct: 'w', nov: 'w', octnov: 'w', november: 'w', winter: 'w',
    fm: 'm', m: 'm', feb: 'm', mar: 'm', march: 'm', febmar: 'm', febmarch: 'm',
};
function _ppParseCode(raw) {
    const s = raw.trim().toLowerCase().replace(/\.pdf$/, '');
    if (!s) return 'Type a paper code first.';
    let m = s.match(/^(\d{4})_([smw])(\d{2})_(?:qp|ms|in|ci)_(\d{1,2})$/);
    if (m) return { code: m[1], session: m[2], yy: m[3], component: m[4] };

    const t = s.split(/[\s/_.,\-]+/).filter(Boolean)
        .flatMap(tok => tok.match(/^([a-z]+)(\d{2,4})$/)?.slice(1) || [tok]);  // "mj23" → "mj", "23"
    if (!/^\d{4}$/.test(t[0] || '')) return 'Start with the 4-digit subject code, e.g. 9702/22/M/J/23.';
    if (!/^\d{1,2}$/.test(t[1] || '')) return 'Add the paper number after the subject code, e.g. 9702/22/M/J/23.';
    if (!/^(?:[1-9]|[1-9][1-5]|0[1-9])$/.test(t[1])) return `"${t[1]}" isn't a paper number. It's the paper, then its variant (1 to 5), like 22 for Paper 2, variant 2, or just 2.`;
    const yearTok = t[t.length - 1];
    if (t.length === 3 && /^(\d{2}|\d{4})$/.test(yearTok)) return 'Add the session before the year: M/J (May/June), O/N (Oct/Nov) or F/M (Feb/March).';
    if (t.length < 4 || !/^(\d{2}|\d{4})$/.test(yearTok)) return 'End with the year, e.g. 9702/22/M/J/23.';
    const session = PP_SESSION_WORDS[t.slice(2, -1).join('')];
    if (!session) return 'Use M/J (May/June), O/N (Oct/Nov) or F/M (Feb/March) for the session.';
    const year = Number(yearTok.length === 2 ? `20${yearTok}` : yearTok);
    if (year < PP_FIRST_YEAR || year > new Date().getFullYear()) return `Papers are available from ${PP_FIRST_YEAR} to ${new Date().getFullYear()}.`;
    return { code: t[0], session, yy: String(year).slice(-2), component: t[1] };
}

// ── Tips for a paper code that doesn't find a paper ──────────
// Each tip names what's off and offers whole codes as buttons that open them. Some come from the code alone
// (its parts in another order, a session written another way, a subject code one digit off); the rest read the
// archive's own list of files for the subject (/api/past-papers/browse, cached), so they only offer papers that exist.

// Other ways students write a session, beyond what _ppParseCode reads (PP_SESSION_WORDS).
const PP_SESSION_GUESSES = {
    j: 's', jm: 's', my: 's', junemay: 's', junmay: 's',
    n: 'w', o: 'w', no: 'w', oc: 'w', october: 'w', novoct: 'w', octobernovember: 'w', novemberoctober: 'w',
    f: 'm', mf: 'm', february: 'm', marfeb: 'm', marchfeb: 'm', februarymarch: 'm', marchfebruary: 'm',
};
const _ppKnownCode = c => !!_ppSubject(c) || /^0\d{3}$/.test(c);
const _ppCodeText = p => `${p.code}/${p.component}/${PP_SESSION_CODES[p.session]}/${p.yy}`;
function _ppListText(items, joiner = 'and') {
    return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${joiner} ${items[items.length - 1]}`;
}

// The parts of a code in any order: the subject, the other numbers (in the student's order) and the session.
function _ppLoose(raw) {
    const s = raw.trim().toLowerCase().replace(/\.pdf$/, '');
    if (!s || /^\d{4}_[smw]\d{2}_/.test(s)) return null;
    const tokens = s.split(/[\s/_.,\-]+/).filter(Boolean)
        .flatMap(tok => tok.match(/^([a-z]+)(\d{2,4})$/)?.slice(1) || tok.match(/^(\d{1,4})([a-z]+)$/)?.slice(1) || [tok]);
    const words = tokens.filter(x => /^[a-z]+$/.test(x)), nums = tokens.filter(x => /^\d+$/.test(x));
    if (words.length + nums.length !== tokens.length) return null;
    const word = words.join('');
    const session = word ? (PP_SESSION_WORDS[word] || PP_SESSION_GUESSES[word] || null) : null;
    if (word && !session) return null;
    const known = nums.find(_ppKnownCode);
    const typedCode = known || nums.find(n => /^\d{4}$/.test(n)) || null;
    const rest = [...nums]; if (typedCode) rest.splice(rest.indexOf(typedCode), 1);
    return { tokens, code: known || null, typedCode, rest, session, guessed: !!word && !PP_SESSION_WORDS[word] };
}

// The two remaining numbers as paper then year, in the student's order first: a code in the cover order, or null.
function _ppTryOrders(code, rest, session) {
    for (const [paper, year] of [[rest[0], rest[1]], [rest[1], rest[0]]]) {
        const p = _ppParseCode(`${code}/${paper}/${PP_SESSION_CODES[session]}/${year}`);
        if (typeof p === 'object') return _ppCodeText(p);
    }
    return null;
}

// Tips that need only the code: { text, codes } or null.
function _ppQuickTip(raw) {
    const L = _ppLoose(raw);
    if (!L || !L.session || L.rest.length !== 2) return null;
    if (L.code) {
        const better = _ppTryOrders(L.code, L.rest, L.session);
        const t = L.tokens;
        const inOrder = t[0] === L.code && /^\d+$/.test(t[1]) && /^\d+$/.test(t[t.length - 1]) && t.slice(2, -1).every(x => /^[a-z]+$/.test(x));
        if (better && L.guessed) return { text: '', codes: [better] };
        if (better && !inOrder) return { text: 'Cambridge codes go subject, paper, session, year.', codes: [better] };
        return null;
    }
    // A subject code Arrow doesn't list: the listed ones a digit away, or with two neighbouring digits swapped.
    const typed = L.typedCode;
    if (!typed) return null;
    const near = [...PP_SUBJECTS.O, ...PP_SUBJECTS.A].filter(([c]) => {
        const diff = [...c].map((d, i) => d !== typed[i] ? i : -1).filter(i => i >= 0);
        return diff.length === 1 || (diff.length === 2 && diff[1] === diff[0] + 1 && c[diff[0]] === typed[diff[1]] && c[diff[1]] === typed[diff[0]]);
    });
    const picks = near.map(([c, name]) => ({ name, code: _ppTryOrders(c, L.rest, L.session) })).filter(p => p.code).slice(0, 3);
    if (!picks.length) return null;
    return { text: `Did you mean ${_ppListText(picks.map(p => `${p.name} (${p.code.slice(0, 4)})`), 'or')}?`, codes: picks.map(p => p.code) };
}

// What to ask the archive about a code that can't be read as it is, or null.
function _ppArchiveTarget(raw) {
    const L = _ppLoose(raw);
    if (!L || !L.code || !_ppSubject(L.code)) return null;
    const now = new Date().getFullYear();
    const yearOf = n => (n.length === 2 || n.length === 4) && Number(n.length === 2 ? `20${n}` : n) >= PP_FIRST_YEAR ? Number(n.length === 2 ? `20${n}` : n) : null;
    const comp = n => /^(?:[1-9]|[1-9][1-5]|0[1-9])$/.test(n) ? n.replace(/^0/, '') : null;
    const base = { code: L.code, session: L.session };
    if (!L.session && L.rest.length === 2) {
        const [a, b] = L.rest;
        return comp(a) && yearOf(b) && yearOf(b) <= now ? { ...base, reason: 'nosession', comp: comp(a), year: yearOf(b) } : null;
    }
    if (L.session && L.rest.length === 1) {
        const n = L.rest[0];
        const beforeSession = L.tokens.indexOf(n) < L.tokens.findIndex(x => /^[a-z]+$/.test(x));
        if (beforeSession && comp(n)) return { ...base, reason: 'noyear', comp: comp(n) };
        if (!beforeSession && yearOf(n) && yearOf(n) <= now) return { ...base, reason: 'nopaper', year: yearOf(n) };
        return null;
    }
    if (L.session && L.rest.length === 2) {
        const [a, b] = L.rest, y = yearOf(b);
        if (/^[1-9]\d$/.test(a) && !comp(a) && y && y <= now) return { ...base, reason: 'badvariant', comp: a, paper: a[0], year: y };
        if (comp(a) && y && y > now) return { ...base, reason: 'future', comp: comp(a), year: y };
    }
    return null;
}

// Tips from the archive's list of files: { text, codes, instead } or null. Never shows an error of its own.
async function _ppArchiveTip(t) {
    const subj = _ppSubject(t.code);
    if (!subj) return null;
    const now = new Date().getFullYear();
    const top = Math.min(t.year || now, now);
    const years = [top, top - 1].filter(y => y >= PP_FIRST_YEAR);
    let data;
    try {
        // A plain fetch, not apiFetch: a busy rate limit here should just mean no tip, not a dialog.
        const res = await fetch(`${API_BASE}/api/past-papers/browse?level=${subj.level}&code=${t.code}&years=${years.join(',')}&sessions=s,w,m`);
        if (!res.ok) return null;
        data = await res.json();
    } catch (e) { return null; }
    const papers = [];
    for (const s of data.sessions || []) for (const f of s.files || []) {
        const m = f.match(/_([smw])(\d{2})_qp_(\d{1,2})\.pdf$/);
        if (m) papers.push({ code: t.code, session: m[1], yy: m[2], year: 2000 + Number(m[2]), component: m[3].replace(/^0/, '') });
    }
    if (!papers.length) return null;

    const name = `${subj.name} (${t.code})`;
    const paperOf = c => _ppComponent(c).paper;
    const typedVariant = t.comp?.length === 2 ? t.comp[1] : '';
    const P = t.paper || (t.comp ? paperOf(t.comp) : null);
    const when = (s, y) => `${PP_SESSION_LABELS[s]} ${y}`;
    const newestFirst = (a, b) => b.year - a.year || PP_SESSION_RANK[a.session] - PP_SESSION_RANK[b.session];
    // One paper from a group: the student's own component, else their variant, else the first.
    const pick = list => list.find(p => p.component === t.comp)
        || list.find(p => typedVariant && p.component.length === 2 && p.component[1] === typedVariant)
        || [...list].sort((a, b) => a.component.localeCompare(b.component))[0];
    const groups = (list, key) => {
        const m = new Map();
        for (const p of list) m.set(key(p), [...(m.get(key(p)) || []), p]);
        return [...m.values()].map(pick);
    };
    const bySitting = list => groups(list, p => `${p.year}${p.session}`).sort(newestFirst);
    const CAL = { m: 0, s: 1, w: 2 };  // a year's sessions in calendar order
    const inCalendar = list => [...list].sort((a, b) => CAL[a.session] - CAL[b.session]);
    const samePaper = P ? papers.filter(p => paperOf(p.component) === P) : papers;
    const tip = (text, list, instead = true) => list.length ? { text, codes: list.slice(0, 6).map(_ppCodeText), instead } : null;

    if (t.reason === 'nosession') {
        const sat = inCalendar(bySitting(samePaper.filter(p => p.year === t.year)));
        return tip(`${name} Paper ${P} was sat in ${_ppListText(sat.map(p => PP_SESSION_LABELS[p.session]))} ${t.year}.`, sat, false);
    }
    if (t.reason === 'noyear') {
        const sat = bySitting(samePaper.filter(p => p.session === t.session));
        return sat.length ? tip(`The newest ${name} Paper ${P} for ${PP_SESSION_LABELS[t.session]} is ${sat[0].year}.`, sat.slice(0, 2), false) : null;
    }
    if (t.reason === 'nopaper') {
        const inSitting = papers.filter(p => p.session === t.session && p.year === t.year);
        const per = groups(inSitting, p => paperOf(p.component)).sort((a, b) => a.component.localeCompare(b.component));
        const nums = per.map(p => paperOf(p.component));
        return tip(`${name} had ${nums.length > 1 ? 'Papers' : 'Paper'} ${_ppListText(nums)} in ${when(t.session, t.year)}.`, per, false);
    }
    if (t.reason === 'future') {
        const sat = bySitting(samePaper.filter(p => p.session === t.session));
        return tip(`There are no ${t.year} papers yet.`, (sat.length ? sat : bySitting(samePaper)).slice(0, 2));
    }

    // notfound (a code that read fine but found no paper) and badvariant.
    const inSitting = papers.filter(p => p.session === t.session && p.year === t.year);
    if (inSitting.length) {
        const variants = inSitting.filter(p => paperOf(p.component) === P).sort((a, b) => a.component.localeCompare(b.component));
        if (variants.length) {
            const came = `${name} Paper ${P} came as ${variants.length > 1 ? 'variants ' : ''}${_ppListText(variants.map(p => p.component))} in ${when(t.session, t.year)}.`;
            if (t.comp.length === 1) return tip(`Add the variant. ${came}`, variants, false);
            return tip(t.reason === 'badvariant' ? came : `There was no ${t.comp}. ${came}`, variants);
        }
        const per = groups(inSitting, p => paperOf(p.component)).sort((a, b) => a.component.localeCompare(b.component));
        return tip(`${name} had no Paper ${P} in ${when(t.session, t.year)}. Its papers that session were ${_ppListText(per.map(p => paperOf(p.component)))}.`, per);
    }
    const sameYear = inCalendar(bySitting(samePaper.filter(p => p.year === t.year)));
    if (sameYear.length) {
        // This year's later session, before its papers are out (Oct/Nov in December), isn't "not sat".
        const notOutYet = t.year === now && !papers.some(p => p.year === now && CAL[p.session] >= CAL[t.session]);
        const lead = notOutYet ? `${when(t.session, t.year)} papers for ${name} aren't in the archive yet.` : `${name} Paper ${P} isn't in the archive for ${when(t.session, t.year)}.`;
        return tip(`${lead} Paper ${P} was sat in ${_ppListText(sameYear.map(p => PP_SESSION_LABELS[p.session]))} ${t.year}.`, sameYear);
    }
    const earlier = bySitting(samePaper);
    const sameSession = earlier.filter(p => p.session === t.session);
    const offer = [...new Set([sameSession[0], earlier[0]].filter(Boolean))];
    const lead = t.year >= now ? `${when(t.session, t.year)} papers for ${name} aren't in the archive yet.` : `There's nothing for ${name} in ${when(t.session, t.year)} in the archive.`;
    return tip(lead, offer);
}

function _ppRenderTip(el, tip) {
    const buttons = tip.codes.map(c => `<button type="button" class="pp-tip__code" data-pp-try="${_esc(c)}">${_esc(c)}</button>`);
    el.innerHTML = `<i data-lucide="lightbulb" aria-hidden="true"></i><span>${tip.text ? `${_esc(tip.text)} ` : ''}Try ${_ppListText(buttons, 'or')}${tip.instead === false ? '' : ' instead'}.</span>`;
    el.hidden = false;
    lucide.createIcons();
}
let _ppTipSeq = 0;

// ── Recent papers: the last five codes that found something, as chips under the code box ──
function _ppRecent() { try { return JSON.parse(localStorage.getItem('arrow_pp_recent') || '[]'); } catch (e) { return []; } }
function _ppRemember(code, name) {
    const list = [{ code, name }, ..._ppRecent().filter(r => r.code !== code)].slice(0, 5);
    try { localStorage.setItem('arrow_pp_recent', JSON.stringify(list)); } catch (e) {}
    _ppRenderRecent();
}
function _ppRenderRecent() {
    const box = document.getElementById('pp-recent'), chips = document.getElementById('pp-recent-chips');
    if (!box || !chips) return;
    const list = _ppRecent();
    box.hidden = !list.length;
    chips.innerHTML = list.map(r => `<li class="pp-recent__item"><button type="button" class="pp-recent__chip" data-pp-recent="${_esc(r.code)}">${r.name ? `<span class="pp-recent__name">${_esc(r.name)}</span>` : ''}<span class="pp-recent__code">${_esc(r.code)}</span></button><button type="button" class="pp-recent__forget" data-pp-forget="${_esc(r.code)}" aria-label="Remove ${_esc(r.code)} from recent papers"><i data-lucide="x"></i></button></li>`).join('');
    lucide.createIcons();
}
document.getElementById('pp-recent-chips')?.addEventListener('click', e => {
    const forget = e.target.closest('[data-pp-forget]');
    if (forget) {
        const before = _ppRecent();
        const list = before.filter(r => r.code !== forget.dataset.ppForget);
        try { localStorage.setItem('arrow_pp_recent', JSON.stringify(list)); } catch (err) {}
        _ppRenderRecent();
        const undo = document.getElementById('pp-undo');
        undo.innerHTML = `Removed ${_esc(forget.dataset.ppForget)}. <button type="button" class="btn-text-sm" id="pp-undo-btn">Undo</button>`;
        undo.hidden = false;
        _announce(`Removed ${forget.dataset.ppForget} from recent papers. Undo is next to the paper code box.`);
        document.getElementById('pp-undo-btn').addEventListener('click', () => {
            try { localStorage.setItem('arrow_pp_recent', JSON.stringify(before)); } catch (err) {}
            _ppRenderRecent();
            undo.hidden = true;
            document.querySelector('.pp-recent__chip')?.focus();
        }, { once: true });
        (document.querySelector('.pp-recent__chip') || document.getElementById('pp-code')).focus();
        return;
    }
    const b = e.target.closest('[data-pp-recent]');
    if (!b) return;
    document.getElementById('pp-undo').hidden = true;
    document.getElementById('pp-code').value = b.dataset.ppRecent;
    findPastPaperByCode();
});
_ppRenderRecent();
// The Undo for a removed recent paper stays until the student types a new code.
document.getElementById('pp-code')?.addEventListener('input', () => {
    const undo = document.getElementById('pp-undo');
    if (undo) undo.hidden = true;
});

function findPastPaperByCode() {
    const errEl = document.getElementById('pp-code-error');
    const tipEl = document.getElementById('pp-code-tip');
    const codeBox = document.getElementById('pp-code');
    const raw = codeBox.value;
    const parsed = _ppParseCode(raw);
    const seq = ++_ppTipSeq;
    tipEl.hidden = true;
    const clearResults = () => { const res = document.getElementById('pp-results'); res.innerHTML = ''; res.style.display = 'none'; };
    const showError = text => {
        errEl.textContent = text;
        codeBox.setAttribute('aria-invalid', 'true');
        codeBox.setAttribute('aria-errormessage', 'pp-code-error');
    };
    // The tip goes under the error, which stays (owner, Dec 2026): what's wrong, then the code to try.
    const showTip = tip => _ppRenderTip(tipEl, tip);
    codeBox.addEventListener('input', () => { codeBox.removeAttribute('aria-invalid'); errEl.textContent = ''; tipEl.hidden = true; }, { once: true });

    const unknownSubject = typeof parsed === 'object' && !_ppKnownCode(parsed.code);
    if (typeof parsed === 'string' || unknownSubject) {
        clearResults();
        showError(unknownSubject ? `Arrow doesn't list a subject with code ${parsed.code}. Check the four-digit code at the top of the paper.` : parsed);
        const quick = _ppQuickTip(raw);
        if (quick) { showTip(quick); return; }
        // The archive may know what was meant (a missing session, year or paper; a variant or year that wasn't sat).
        const target = !unknownSubject && _ppArchiveTarget(raw);
        if (target) _ppArchiveTip(target).then(tip => { if (tip && seq === _ppTipSeq && codeBox.value === raw) showTip(tip); });
        return;
    }
    errEl.textContent = '';
    codeBox.removeAttribute('aria-invalid');
    _ppShowPaper(parsed);
}

// A tip's code, under the box or with a result: open it in the code box.
document.getElementById('tab-past-papers')?.addEventListener('click', e => {
    const b = e.target.closest('[data-pp-try]');
    if (!b) return;
    document.querySelector('.pp-mode[data-pp-mode="code"]:not(.active)')?.click();
    const box = document.getElementById('pp-code');
    box.value = b.dataset.ppTry;
    box.removeAttribute('aria-invalid');
    findPastPaperByCode();
    box.focus();
});

function findPastPaper() {
    const paper = document.getElementById('pp-paper').value;
    _ppShowPaper({
        code: document.getElementById('pp-subject').value,
        yy: document.getElementById('pp-year').value.slice(-2),
        session: document.getElementById('pp-session').value,
        component: paper + document.getElementById('pp-variant').value,
    });
}

// ── One paper: check every filename it could have ───────────
async function _ppShowPaper({ code, yy, session, component }) {
    if (!code) return;
    const { paper, variant } = _ppComponent(component);
    const name = _ppSubject(code)?.name || (/^0\d{3}$/.test(code) ? `Cambridge IGCSE ${code}` : `Subject ${code}`);
    const prefix = `${code}_${session}${yy}`;
    // Per-paper docs: "_22", then "_2", then "_02" — older papers and many language/humanities
    // subjects never had variants, and some are zero-padded.
    const suffixes = [...new Set([variant ? `${paper}${variant}` : null, paper, `0${paper}`].filter(Boolean))];
    const candidates = {};
    for (const { key, perPaper } of PP_DOC_TYPES) {
        candidates[key] = perPaper ? suffixes.map(sfx => `${prefix}_${key}_${sfx}.pdf`) : [`${prefix}_${key}.pdf`];
    }

    const resultsEl = document.getElementById('pp-results');
    resultsEl.style.display = '';
    resultsEl.innerHTML = '<div class="glass-card pp-status">Checking which documents are available…</div>';

    const allFiles = Object.values(candidates).flat();
    const data = await apiFetch(`/api/past-papers/check?files=${encodeURIComponent(allFiles.join(','))}`);
    activityLog('past_paper_search', candidates.qp[0]);
    if (!data) {
        resultsEl.innerHTML = '<div class="glass-card pp-status">Couldn\'t check the archive right now. Please try again in a moment.</div>';
        return;
    }
    const byFile = Object.fromEntries(data.results.map(r => [r.file, r]));
    const found = {};
    for (const [key, files] of Object.entries(candidates)) {
        const hit = files.map(f => byFile[f]).find(r => r && r.available);
        found[key] = hit || { file: files[0], available: files.some(f => byFile[f]?.available === null) ? null : false };
    }

    // A variant-less match means this paper only ever had one version — label it "Paper 2", not "Paper 22"
    const matchedSuffix = found.qp.available ? found.qp.file.match(/_(\d{1,2})\.pdf$/)[1] : `${paper}${variant}`;
    const shownComponent = _ppComponent(matchedSuffix).variant ? matchedSuffix : paper;
    const title = `${name} (${code}) — ${PP_SESSION_LABELS[session]} 20${yy}, Paper ${shownComponent}`;
    if (found.qp.available || found.ms.available) _ppRemember(`${code}/${shownComponent}/${PP_SESSION_CODES[session]}/${yy}`, name);
    const shown = PP_DOC_TYPES.filter(d => !d.optional || found[d.key].available);
    const viewerDocs = JSON.stringify(shown.filter(d => found[d.key].available).map(d => ({ key: d.key, file: found[d.key].file })));
    const sessionExists = found.gt.available || found.er.available;

    const seq = ++_ppTipSeq;
    let hint = '';
    if (!found.qp.available && found.ms.available) {
        hint = 'The question paper isn\'t in the archive for this one, but the mark scheme and examiner report are still worth working through.';
    } else if (!found.qp.available && sessionExists) {
        hint = 'This session exists, but not this paper/variant — try another paper or variant, or use Browse with filters to see everything that was sat.';
    } else if (!found.qp.available) {
        hint = 'Nothing found for this session — the subject may not have been sat then. Try another session or year.';
    }

    resultsEl.innerHTML = `
        <h3 class="pp-results-heading">${_esc(title)}</h3>
        <div class="pp-cards">
            ${shown.map(({ key, label, icon }) => {
                const r = found[key];
                const file = `<span class="pp-file">${r.file}</span>`;
                if (r.available) {
                    return `<a class="glass-card pp-card" href="${PP_BASE_URL}/${r.file}" target="_blank" rel="noopener noreferrer"
                        data-pp-docs='${viewerDocs}' data-pp-key="${key}" data-pp-title="${_esc(title)}">
                        <i data-lucide="${icon}"></i><strong>${label}</strong>${file}
                        <span class="badge badge-success">${_ppCanEmbed ? 'View' : 'Open'} <i data-lucide="${_ppCanEmbed ? 'eye' : 'external-link'}" style="width:12px;height:12px"></i></span></a>`;
                }
                const why = r.available === null ? 'Couldn\'t check' : 'Not available';
                return `<div class="glass-card pp-card pp-card--missing">
                    <i data-lucide="${icon}"></i><strong>${label}</strong>${file}
                    <span class="badge badge-warning">${why}</span></div>`;
            }).join('')}
        </div>
        ${hint ? `<p class="section-description pp-hint" id="pp-result-hint">${hint}</p>` : ''}
        <div class="pp-next">
            <button type="button" class="btn btn-small" data-pp-mark="${code}" data-pp-ms="${found.ms.available ? _esc(found.ms.file) : ''}" data-pp-title="${_esc(`${code}/${shownComponent}/${PP_SESSION_CODES[session]}/${yy}`)}"><i data-lucide="file-check-2"></i>Mark my answer to this paper</button>
            ${_topicalCodes?.has(code) ? `<button type="button" class="btn btn-small" data-pp-practise="${code}"><i data-lucide="list-checks"></i>Practise topical questions</button>` : ''}
        </div>
    `;
    lucide.createIcons();
    // No paper and no mark scheme: the archive's list for the subject says which variant, paper or session to try.
    if (!found.qp.available && !found.ms.available && found.qp.available !== null) {
        _ppArchiveTip({ reason: 'notfound', code, comp: component.replace(/^0/, ''), session, year: 2000 + Number(yy) }).then(tip => {
            const hintEl = document.getElementById('pp-result-hint');
            if (!tip || seq !== _ppTipSeq || !hintEl) return;
            const box = document.createElement('p');
            box.className = 'pp-tip'; box.setAttribute('role', 'status');
            // Under the title, above the "Not available" cards, where it's seen first.
            hintEl.remove();
            document.querySelector('#pp-results .pp-results-heading')?.after(box);
            _ppRenderTip(box, tip);
        });
    }
}

// From a paper to the next step: Scripted with the exam, the subject and the paper's mark scheme chosen,
// or topical practice for it.
function _ppMarkAnswer(code, markScheme = '', title = '') {
    const level = _ppSubject(code)?.level || 'O';
    switchTab('diagnostics');
    const radio = document.querySelector(`input[name="board_system"][value="${level === 'A' ? 'cambridge_al' : 'cambridge_ol'}"]`);
    if (radio && !radio.checked) { radio.checked = true; radio.closest('.board-pill')?.dispatchEvent(new Event('change')); }
    const sel = document.getElementById('cambridge-subject-select');
    const opt = [...sel.options].find(o => o.value.includes(code));
    if (opt) sel.value = opt.value;
    if (markScheme) _diagSetMarkSchemeRef(markScheme, title || markScheme);
    document.querySelector('#tab-diagnostics .diag-slot')?.focus();
}
async function _ppPractise(code) {
    switchTab('mocktests');
    if (!authLoad()) return;
    await _showTyourselfMode('topical');
    const sel = document.getElementById('topical-subject-select');
    if ([...sel.options].some(o => o.value === code)) { sel.value = code; sel.dispatchEvent(new Event('change')); }
}
document.getElementById('pp-results')?.addEventListener('click', e => {
    const mark = e.target.closest('[data-pp-mark]');
    if (mark) { _ppMarkAnswer(mark.dataset.ppMark, mark.dataset.ppMs, mark.dataset.ppTitle); return; }
    const practise = e.target.closest('[data-pp-practise]');
    if (practise) _ppPractise(practise.dataset.ppPractise);
});

// ── Browse with filters: every listed file across the ticked sessions ──
async function browsePastPapers() {
    const errEl = document.getElementById('pp-browse-error');
    const level = document.getElementById('pp-b-level').value;
    const code = document.getElementById('pp-b-subject').value;
    const years = _ppTicked('pp-b-years');
    const all = id => [...document.querySelectorAll(`#${id} input`)].map(i => i.value);
    const pick = id => (_ppTicked(id).length ? _ppTicked(id) : all(id));   // nothing ticked = all of them
    const sessions = pick('pp-b-sessions');
    const papers = new Set(pick('pp-b-papers'));
    const variants = new Set(pick('pp-b-variants'));
    if (!years.length) {
        errEl.textContent = 'Choose some years first: Last 3, Last 5 or Last 10, or pick them one by one.';
        return;
    }
    if (years.length * sessions.length > 36) {
        errEl.textContent = 'That\'s a lot of sessions at once — tick 12 years or fewer.';
        return;
    }
    errEl.textContent = '';

    const btn = document.getElementById('pp-browse-btn');
    const resultsEl = document.getElementById('pp-results');
    resultsEl.style.display = '';
    resultsEl.innerHTML = '<div class="glass-card pp-status">Fetching every paper for those sessions…</div>';
    btn.disabled = true;
    const data = await apiFetch(`/api/past-papers/browse?level=${level}&code=${code}&years=${years.join(',')}&sessions=${sessions.join(',')}`);
    btn.disabled = false;
    activityLog('past_paper_browse', `${code} ${years.length}y`);

    if (!data) {
        resultsEl.innerHTML = '<div class="glass-card pp-status">Couldn\'t reach the past paper archive right now. Please try again in a moment.</div>';
        return;
    }
    const name = _ppSubject(code)?.name || code;
    if (!data.indexed) {
        resultsEl.innerHTML = `<div class="glass-card pp-status">The archive doesn't have a browsable index for ${_esc(name)} (${code}). Try finding it by code, or choose one paper, instead.</div>`;
        return;
    }

    const sessionsOut = data.sessions
        .sort((a, b) => b.year - a.year || PP_SESSION_RANK[a.session] - PP_SESSION_RANK[b.session])
        .map(sess => _ppRenderSession(code, name, sess, papers, variants))
        .filter(Boolean);
    const paperCount = sessionsOut.reduce((n, s) => n + s.count, 0);
    resultsEl.innerHTML = `
        <h3 class="pp-results-heading">${_esc(name)} (${code})</h3>
        <p class="pp-summary">${paperCount
            ? `${paperCount} paper${paperCount === 1 ? '' : 's'} across ${sessionsOut.length} session${sessionsOut.length === 1 ? '' : 's'}`
            : 'No papers match those filters — try ticking more papers, variants or years.'}</p>
        ${paperCount ? '<p class="pp-key"><b>QP</b> question paper · <b>MS</b> mark scheme · <b>ER</b> examiner report · <b>GT</b> grade thresholds · <b>CI</b> confidential instructions</p>' : ''}
        ${sessionsOut.map(s => s.html).join('')}
    `;
    lucide.createIcons();
}

function _ppDocLink(key, file, title, docs, extraClass = '') {
    const d = PP_DOC[key];
    return `<a class="pp-doc ${extraClass}" href="${PP_BASE_URL}/${file}" target="_blank" rel="noopener noreferrer"
        data-pp-docs='${docs}' data-pp-key="${key}" data-pp-title="${_esc(title)}" title="${d.label}" aria-label="${d.label}, ${_esc(title)}">${d.short}</a>`;
}

function _ppRenderSession(code, name, sess, papers, variants) {
    const yy = String(sess.year).slice(-2);
    const sessLabel = `${PP_SESSION_LABELS[sess.session]} ${sess.year}`;
    if (sess.error) {
        return { count: 0, html: `<div class="glass-card pp-session"><div class="pp-session-head"><h4>${sessLabel}</h4></div><p class="pp-help">Couldn't load this session — try again in a moment.</p></div>` };
    }
    const sessionDocs = {};
    const byComponent = {};
    for (const file of sess.files) {
        const m = file.match(/^\d{4}_[smw]\d{2}_(qp|ms|in|ci|er|gt)(?:_(\d{1,2}))?\.pdf$/);
        if (!m) continue;
        if (!m[2]) { sessionDocs[m[1]] = file; continue; }
        // "1" and "01" are the same variant-less paper (e.g. ms_1 + qp_01) — group them together
        const { paper, variant } = _ppComponent(m[2]);
        (byComponent[variant ? m[2] : paper] ||= {})[m[1]] = file;
    }
    const order = c => { const { paper, variant } = _ppComponent(c); return Number(paper) * 10 + Number(variant || 0); };
    const rows = Object.keys(byComponent)
        .filter(c => {
            const { paper, variant } = _ppComponent(c);
            return papers.has(paper) && variants.has(variant || 'none') && (byComponent[c].qp || byComponent[c].ms);
        })
        .sort((a, b) => order(a) - order(b));
    if (!rows.length) return null;

    const sessionLinks = ['er', 'gt'].filter(k => sessionDocs[k]).map(k => {
        const title = `${name} (${code}) — ${sessLabel}`;
        const docs = JSON.stringify([{ key: k, file: sessionDocs[k] }]);
        return _ppDocLink(k, sessionDocs[k], title, docs, 'pp-doc--session');
    }).join('');

    const rowHtml = rows.map(c => {
        const { paper, variant } = _ppComponent(c);
        const shown = variant ? c : paper;
        const title = `${name} (${code}) — ${sessLabel}, Paper ${shown}`;
        const docsList = ['qp', 'ms', 'in', 'ci'].filter(k => byComponent[c][k]).map(k => ({ key: k, file: byComponent[c][k] }))
            .concat(['er', 'gt'].filter(k => sessionDocs[k]).map(k => ({ key: k, file: sessionDocs[k] })));
        const docs = JSON.stringify(docsList);
        const coverCode = `${code}/${shown.padStart(2, '0')}/${PP_SESSION_CODES[sess.session]}/${yy}`;
        return `<div class="pp-row">
            <div class="pp-row-name"><strong>Paper ${shown}</strong><span class="pp-file">${coverCode}</span></div>
            <div class="pp-row-docs">${['qp', 'ms', 'in', 'ci'].filter(k => byComponent[c][k]).map(k => _ppDocLink(k, byComponent[c][k], title, docs)).join('')}</div>
        </div>`;
    }).join('');

    return {
        count: rows.length,
        html: `<div class="glass-card pp-session">
            <div class="pp-session-head"><h4>${sessLabel}</h4><div class="pp-row-docs">${sessionLinks}</div></div>
            ${rowHtml}
        </div>`,
    };
}

// ── In-site viewer ──────────────────────────────────────────
function _ppOpenViewer(title, docs, activeKey) {
    const modal = document.getElementById('pp-viewer');
    document.getElementById('pp-viewer-title').textContent = title;
    document.getElementById('pp-viewer-docs').innerHTML = docs.map(d =>
        `<button type="button" class="pp-viewer-doc" data-key="${d.key}" data-file="${d.file}">${PP_DOC[d.key].label}</button>`).join('');
    document.querySelectorAll('.pp-viewer-doc').forEach(b => b.addEventListener('click', () => _ppShowInViewer(b.dataset.key, b.dataset.file)));
    const active = docs.find(d => d.key === activeKey) || docs[0];
    _ppShowInViewer(active.key, active.file);
    _ppViewerReturn = document.activeElement;
    _ppViewerLast = { title, docs };
    modal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
    document.body.classList.add('pp-viewer-open');
    _padForViewer(docs);
    lucide.createIcons();
    document.getElementById('pp-viewer-close').focus();
    activityLog('past_paper_view', active.file);
}
// The viewer is a dialog: focus starts on Close, Tab stays inside it, and closing returns focus to the paper's link.
let _ppViewerReturn = null;
document.getElementById('pp-viewer')?.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const items = [...e.currentTarget.querySelectorAll('button, a[href], input, iframe')].filter(el => el.getClientRects().length);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});

function _ppShowInViewer(key, file) {
    const url = `${PP_BASE_URL}/${file}`;
    document.getElementById('pp-viewer-frame').src = _ppViewerUrl(url);
    document.getElementById('pp-viewer-newtab').href = url;
    document.getElementById('pp-viewer-fallback').href = url;
    document.querySelectorAll('.pp-viewer-doc').forEach(b => b.classList.toggle('active', b.dataset.key === key));
}

function _ppCloseViewer() {
    document.getElementById('pp-viewer').style.display = 'none';
    document.getElementById('pp-viewer-frame').src = 'about:blank';
    document.body.style.overflow = '';
    document.body.classList.remove('pp-viewer-open');
    _padHidePop();
    window.closeChatPanel?.();
    if (_ppViewerReturn?.isConnected) _ppViewerReturn.focus();
    _ppViewerReturn = null;
}

// ── Answer pad ──────────────────────────────────────────────
// Beside the paper in the viewer. The student writes an answer (stylus, finger or mouse), drags a box around
// part of it, and sends that part as a PNG: to Scripted ("Check my answer", with the paper's question paper
// and mark scheme by file name) or to Arrow AI. PapaCambridge's PDF can't be read from the page (it's in a
// cross-origin frame and Arrow mustn't proxy it), so the question travels as its paper's file name instead.
// Strokes are kept per question paper in localStorage (arrow_pad_<qp file>), in units of a 1000-wide sheet,
// so they redraw at any width. Nothing is sent until the student picks an action.
const PAD_W = 1000, PAD_PAGE_H = 1400, PAD_MORE_H = 700, PAD_PEN_W = 3.6, PAD_ERASE_R = 14, PAD_RULE = 56, PAD_KEEP = 30;
const _pad = { paper: null, strokes: [], height: PAD_PAGE_H, undo: [], tool: 'pen', penSeen: false,
    drawing: null, selRect: null, scale: 1, dpr: 1, ink: '#14201f', lastWidth: 0 };
var _ppViewerLast = null;   // the viewer's last paper, for Scripted's "Back to the paper"
const _padEl = id => document.getElementById(id);

function _ppFileTitle(file) {
    const m = /^(\d{4})_([smw])(\d{2})_qp_(\d{1,2})\.pdf$/.exec(file || '');
    return m ? `${m[1]}/${m[4]}/${PP_SESSION_CODES[m[2]]}/${m[3]}` : file;
}

// Called by _ppOpenViewer: the pad belongs to the paper's question paper, so it shows only when there is one.
function _padForViewer(docs) {
    const qp = docs.find(d => d.key === 'qp');
    const toggle = _padEl('pp-pad-toggle'), pad = _padEl('pp-pad');
    toggle.hidden = !qp;
    if (!qp) { pad.hidden = true; _pad.paper = null; return; }
    const ms = docs.find(d => d.key === 'ms');
    _pad.paper = { qp: qp.file, ms: ms ? ms.file : '', code: qp.file.slice(0, 4), title: _ppFileTitle(qp.file) };
    _padLoad(qp.file);
    let want = true;
    try { want = localStorage.getItem('arrow_pad_open') !== '0'; } catch (_) {}
    _padShow(want && window.innerWidth >= 900);
}

function _padShow(on) {
    const pad = _padEl('pp-pad');
    pad.hidden = !on;
    _padEl('pp-pad-toggle').setAttribute('aria-pressed', String(on));
    if (!on) { _padHidePop(); return; }
    _pad.ink = getComputedStyle(_padEl('pp-pad-sheet')).getPropertyValue('--text-primary').trim() || '#14201f';
    let seen = false;
    try { seen = localStorage.getItem('arrow_pad_guide_seen') === '1'; } catch (_) {}
    _padGuide(!seen);
    requestAnimationFrame(_padResize);
}

function _padGuide(open) {
    _padEl('pp-pad-guide').hidden = !open;
    _padEl('pp-pad-guide-btn').setAttribute('aria-expanded', String(open));
}

function _padLoad(file) {
    _pad.strokes = []; _pad.height = PAD_PAGE_H; _pad.undo = []; _pad.lastWidth = 0;
    try {
        const saved = JSON.parse(localStorage.getItem(`arrow_pad_${file}`) || 'null');
        if (saved && Array.isArray(saved.s)) {
            _pad.strokes = saved.s.filter(s => Array.isArray(s.p) && s.p.length >= 2);
            _pad.height = Math.max(PAD_PAGE_H, Number(saved.h) || PAD_PAGE_H);
        }
    } catch (_) {}
    _padHidePop();
    _padSetTool('pen');
    _padSyncButtons();
}

function _padSave() {
    const file = _pad.paper?.qp;
    if (!file) return;
    const key = `arrow_pad_${file}`;
    try {
        let index = JSON.parse(localStorage.getItem('arrow_pad_index') || '[]').filter(f => f !== file);
        if (!_pad.strokes.length) { localStorage.removeItem(key); }
        else {
            index.unshift(file);
            index.splice(PAD_KEEP).forEach(f => localStorage.removeItem(`arrow_pad_${f}`));   // keep the latest pads only
            const data = JSON.stringify({ h: _pad.height, s: _pad.strokes });
            try { localStorage.setItem(key, data); }
            catch (_) {   // storage full: drop the oldest pads and try once more
                index.splice(5).forEach(f => localStorage.removeItem(`arrow_pad_${f}`));
                localStorage.setItem(key, data);
            }
        }
        localStorage.setItem('arrow_pad_index', JSON.stringify(index));
    } catch (_) {}
}

function _padResize() {
    const sheet = _padEl('pp-pad-sheet'), canvas = _padEl('pp-pad-canvas');
    const cssW = sheet.clientWidth;
    if (!cssW) return;
    _pad.lastWidth = cssW;
    _pad.scale = cssW / PAD_W;
    _pad.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssH = Math.round(_pad.height * _pad.scale);
    canvas.style.height = `${cssH}px`;
    canvas.width = Math.round(cssW * _pad.dpr);
    canvas.height = Math.round(cssH * _pad.dpr);
    sheet.style.setProperty('--pad-rule', `${(PAD_RULE * _pad.scale).toFixed(2)}px`);
    _padRedraw();
    if (_pad.selRect && !_padEl('pp-pad-pop').hidden) _padPlaceSelection();
}

function _padStrokePath(g, s) {
    const p = s.p, n = p.length;
    g.lineWidth = s.w;
    if (n <= 2) { g.beginPath(); g.arc(p[0], p[1], s.w / 2, 0, Math.PI * 2); g.fill(); return; }
    g.beginPath();
    g.moveTo(p[0], p[1]);
    for (let i = 2; i < n - 2; i += 2) g.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
    g.lineTo(p[n - 2], p[n - 1]);
    g.stroke();
}
function _padPaint(g, k, dx = 0, dy = 0) {
    g.setTransform(k, 0, 0, k, dx, dy);
    g.strokeStyle = g.fillStyle = _pad.ink;
    g.lineCap = 'round'; g.lineJoin = 'round';
    _pad.strokes.forEach(s => _padStrokePath(g, s));
}
function _padRedraw() {
    const c = _padEl('pp-pad-canvas'), g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    _padPaint(g, _pad.scale * _pad.dpr);
}

function _padPoint(e) {
    const r = _padEl('pp-pad-canvas').getBoundingClientRect();
    const x = (e.clientX - r.left) / _pad.scale, y = (e.clientY - r.top) / _pad.scale;
    return { x: Math.round(Math.max(0, Math.min(PAD_W, x)) * 10) / 10, y: Math.round(Math.max(0, Math.min(_pad.height, y)) * 10) / 10 };
}

function _padPushUndo() {
    _pad.undo.push({ strokes: _pad.strokes.slice(), height: _pad.height });
    if (_pad.undo.length > 60) _pad.undo.shift();
}
function _padUndo() {
    const prev = _pad.undo.pop();
    if (!prev) return;
    _pad.strokes = prev.strokes; _pad.height = prev.height;
    _padHidePop(); _padResize(); _padSave(); _padSyncButtons();
}
function _padSyncButtons() {
    _padEl('pp-pad-undo').disabled = !_pad.undo.length;
    _padEl('pp-pad-clear').disabled = !_pad.strokes.length;
}
function _padSetTool(tool) {
    _pad.tool = tool;
    _padEl('pp-pad').dataset.tool = tool;
    document.querySelectorAll('[data-pad-tool]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.padTool === tool)));
    _padHidePop();
}

function _padEraseAt(pt) {
    const r2 = PAD_ERASE_R * PAD_ERASE_R;
    const keep = _pad.strokes.filter(s => {
        for (let i = 0; i < s.p.length; i += 2) { const dx = s.p[i] - pt.x, dy = s.p[i + 1] - pt.y; if (dx * dx + dy * dy <= r2) return false; }
        return true;
    });
    if (keep.length === _pad.strokes.length) return false;
    _pad.strokes = keep;
    _padRedraw();
    return true;
}

function _padInRect(s, r) {
    for (let i = 0; i < s.p.length; i += 2) {
        if (s.p[i] >= r.x && s.p[i] <= r.x + r.w && s.p[i + 1] >= r.y && s.p[i + 1] <= r.y + r.h) return true;
    }
    return false;
}

function _padPlaceSelection() {
    const r = _pad.selRect, k = _pad.scale, box = _padEl('pp-pad-marquee');
    Object.assign(box.style, { left: `${r.x * k}px`, top: `${r.y * k}px`, width: `${r.w * k}px`, height: `${r.h * k}px` });
    box.hidden = false;
    const pop = _padEl('pp-pad-pop');
    if (pop.hidden) return;
    const sheetW = _padEl('pp-pad-sheet').clientWidth;
    const pw = pop.offsetWidth, ph = pop.offsetHeight;
    let top = r.y * k - ph - 8;
    if (top < 4) top = (r.y + r.h) * k + 8;   // no room above the box: show it below
    const left = Math.max(8, Math.min(r.x * k, sheetW - pw - 8));
    Object.assign(pop.style, { left: `${left}px`, top: `${top}px` });
}

function _padShowPop(hit, pointerType) {
    const pop = _padEl('pp-pad-pop');
    pop.classList.toggle('is-empty', !hit);
    _padEl('pp-pad-pop-msg').textContent = hit ? '' : 'There\'s no writing in that box. Drag it over your answer.';
    pop.hidden = false;
    _padPlaceSelection();
    // Focus moves into the popup for mouse and keyboard users; a stylus or finger would pop up the on-screen keyboard.
    if (hit && pointerType === 'mouse') _padEl('pp-pad-q').value ? _padEl('pp-pad-check').focus() : _padEl('pp-pad-q').focus();
    if (hit) _announce('Selected. Check my answer, or Ask Arrow AI.');
}
function _padHidePop() {
    const pop = _padEl('pp-pad-pop');
    if (!pop) return;
    pop.hidden = true;
    _padEl('pp-pad-marquee').hidden = true;
    _pad.selRect = null;
}

function _padCropBlob() {
    const r = _pad.selRect, m = 12;
    const x0 = Math.max(0, r.x - m), y0 = Math.max(0, r.y - m);
    const w = Math.min(PAD_W, r.x + r.w + m) - x0, h = Math.min(_pad.height, r.y + r.h + m) - y0;
    const k = Math.min(1.6, 1600 / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d');
    g.fillStyle = 'white';
    g.fillRect(0, 0, c.width, c.height);   // a plain white page, without the sheet's rules
    _padPaint(g, k, -x0 * k, -y0 * k);
    return new Promise(res => c.toBlob(res, 'image/png'));
}

function _padQuestion() {
    const box = _padEl('pp-pad-q');
    const q = box.value.trim();
    if (q && !/^[0-9A-Za-z()., -]{1,20}$/.test(q)) { showFieldError(box, 'Write the question number as it\'s printed, such as 3(b).'); return null; }
    return q;
}

function _padNeedSignIn() {
    showNoticeModal('Checking an answer and asking Arrow AI use your account. Your writing stays on the pad while you sign in.',
        'Sign in first', { cancel: true, actions: [{ label: 'Sign in', run: () => { _ppCloseViewer(); openModal('login'); } }] });
}

async function _padCheck() {
    if (!authLoad()) return _padNeedSignIn();
    const q = _padQuestion();
    if (q === null) return;
    const blob = await _padCropBlob();
    if (!blob) return;
    const { qp, ms, code, title } = _pad.paper;
    const name = `answer-pad-${title.replace(/\//g, '-')}${q ? `-q${q.replace(/[^0-9A-Za-z]/g, '')}` : ''}.png`;
    const file = new File([blob], name, { type: 'image/png' });
    file._arrowPad = { qp, question: q, title };
    activityLog('answer_pad_check', `${qp}${q ? ` q${q}` : ''}`);
    _ppCloseViewer();
    _ppMarkAnswer(code, ms, title);
    for (let i = 0; i < _diagSlotFiles.length; i++) if (_diagSlotFiles[i]) _diagClearSlot(i);   // this answer replaces pages left from before
    _diagSetSlot(0, file);
    if (document.getElementById('cambridge-subject-select').value) document.getElementById('run-diagnostic-btn').click();
}

async function _padAsk() {
    if (!authLoad()) return _padNeedSignIn();
    const q = _padQuestion();
    if (q === null) return;
    const blob = await _padCropBlob();
    if (!blob) return;
    const dataUrl = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
    const { qp, title } = _pad.paper;
    _padHidePop();
    activityLog('answer_pad_ask', `${qp}${q ? ` q${q}` : ''}`);
    window.arrowChatAttach?.({ dataUrl, paperFile: qp, question: q, title,
        label: q ? `Question ${q} of ${title}` : `Your working on ${title}` });
}

// Scripted shows where an answer-pad page came from, with the way back to the paper.
function _diagSyncPadNote() {
    const note = document.getElementById('diag-pad-note');
    if (!note) return;
    const pad = _diagSlotFiles.find(f => f?._arrowPad)?._arrowPad;
    note.hidden = !pad;
    if (!pad) { note.innerHTML = ''; return; }
    note.innerHTML = `From the answer pad: ${pad.question ? `question <span class="mono">${_esc(pad.question)}</span> of ` : ''}`
        + `<span class="mono">${_esc(pad.title)}</span>, marked with that paper in front of Arrow. `
        + (_ppViewerLast ? '<button type="button" id="diag-pad-back">Back to the paper</button>' : '');
    document.getElementById('diag-pad-back')?.addEventListener('click', () => {
        const v = _ppViewerLast;
        if (v) _ppOpenViewer(v.title, v.docs, 'qp');
    });
}

(function _wireAnswerPad() {
    const canvas = _padEl('pp-pad-canvas');
    if (!canvas) return;
    _padEl('pp-pad-toggle').addEventListener('click', () => {
        const on = _padEl('pp-pad').hidden;
        try { localStorage.setItem('arrow_pad_open', on ? '1' : '0'); } catch (_) {}
        _padShow(on);
    });
    _padEl('pp-pad-guide-btn').addEventListener('click', () => _padGuide(_padEl('pp-pad-guide').hidden));
    _padEl('pp-pad-guide-close').addEventListener('click', () => {
        try { localStorage.setItem('arrow_pad_guide_seen', '1'); } catch (_) {}
        _padGuide(false);
        _padEl('pp-pad-guide-btn').focus();
    });
    document.querySelectorAll('[data-pad-tool]').forEach(b => b.addEventListener('click', () => _padSetTool(b.dataset.padTool)));
    _padEl('pp-pad-undo').addEventListener('click', _padUndo);
    _padEl('pp-pad-clear').addEventListener('click', () => {
        if (!_pad.strokes.length) return;
        _padPushUndo();
        _pad.strokes = [];
        _padHidePop(); _padRedraw(); _padSave(); _padSyncButtons();
        _announce('Pad cleared. Undo brings it back.');
    });
    _padEl('pp-pad-more').addEventListener('click', () => {
        _padPushUndo();
        _pad.height += PAD_MORE_H;
        _padResize(); _padSave(); _padSyncButtons();
        const sc = _padEl('pp-pad-scroll');
        sc.scrollTo({ top: sc.scrollTop + PAD_MORE_H * _pad.scale * 0.6, behavior: _smooth() });
    });
    _padEl('pp-pad-check').addEventListener('click', _padCheck);
    _padEl('pp-pad-ask').addEventListener('click', _padAsk);
    _padEl('pp-pad-q').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); _padCheck(); } });
    new ResizeObserver(() => {
        const w = _padEl('pp-pad-sheet').clientWidth;
        if (w && w !== _pad.lastWidth) _padResize();
    }).observe(_padEl('pp-pad-sheet'));

    canvas.addEventListener('pointerdown', e => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (e.pointerType === 'pen') _pad.penSeen = true;
        if (e.pointerType === 'touch' && _pad.penSeen) return;   // a palm resting on the screen while writing with a stylus
        e.preventDefault();
        _padHidePop();
        const pt = _padPoint(e);
        let mode = (e.shiftKey || _pad.tool === 'select') ? 'select' : _pad.tool;
        if (e.pointerType === 'pen' && (e.buttons & 32)) mode = 'eraser';   // the stylus's eraser end
        canvas.setPointerCapture(e.pointerId);
        _pad.drawing = { id: e.pointerId, type: e.pointerType, mode, start: pt, stroke: null, erased: false };
        if (mode === 'pen') {
            _padPushUndo();
            _pad.drawing.stroke = { w: PAD_PEN_W, p: [pt.x, pt.y] };
            _pad.strokes.push(_pad.drawing.stroke);
            _padRedraw();
        } else if (mode === 'eraser') {
            _padPushUndo();
            _pad.drawing.erased = _padEraseAt(pt);
        } else {
            _pad.selRect = { x: pt.x, y: pt.y, w: 0, h: 0 };
            _padPlaceSelection();
        }
    });
    canvas.addEventListener('pointermove', e => {
        const d = _pad.drawing;
        if (!d || d.id !== e.pointerId) return;
        const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
        if (d.mode === 'pen') {
            const p = d.stroke.p, g = canvas.getContext('2d');
            for (const ev of (events.length ? events : [e])) {
                const pt = _padPoint(ev);
                const lx = p[p.length - 2], ly = p[p.length - 1];
                if (Math.abs(pt.x - lx) + Math.abs(pt.y - ly) < 0.8) continue;
                p.push(pt.x, pt.y);
                const k = _pad.scale * _pad.dpr;   // draw just the new piece; the stroke is smoothed on release
                g.setTransform(k, 0, 0, k, 0, 0);
                g.strokeStyle = _pad.ink; g.lineWidth = d.stroke.w; g.lineCap = 'round';
                g.beginPath(); g.moveTo(lx, ly); g.lineTo(pt.x, pt.y); g.stroke();
            }
        } else if (d.mode === 'eraser') {
            for (const ev of (events.length ? events : [e])) d.erased = _padEraseAt(_padPoint(ev)) || d.erased;
        } else {
            const pt = _padPoint(e);
            _pad.selRect = { x: Math.min(d.start.x, pt.x), y: Math.min(d.start.y, pt.y), w: Math.abs(pt.x - d.start.x), h: Math.abs(pt.y - d.start.y) };
            _padPlaceSelection();
        }
    });
    const end = e => {
        const d = _pad.drawing;
        if (!d || d.id !== e.pointerId) return;
        _pad.drawing = null;
        if (d.mode === 'pen') {
            const bottom = Math.max(...d.stroke.p.filter((_, i) => i % 2));
            if (bottom > _pad.height - 160) { _pad.height += PAD_MORE_H; _padResize(); }   // writing near the end: more paper
            else _padRedraw();
            _padSave();
        } else if (d.mode === 'eraser') {
            if (d.erased) _padSave(); else _pad.undo.pop();
        } else {
            const r = _pad.selRect;
            if (!r || r.w < 8 || r.h < 8) { _padHidePop(); return; }
            _padShowPop(_pad.strokes.some(s => _padInRect(s, r)), d.type);
        }
        _padSyncButtons();
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
})();

// ============================================================
// Initialize
// ============================================================
// The landing page's "Sign in" and "Create a free account" link to /overview#sign-in and
// /overview#create-account; open the matching panel of the auth modal, then drop the hash.
// Read before the router's replaceState, which drops the hash.
function _openAuthFromHash(hash) {
    const panel = { '#sign-in': 'login', '#create-account': 'register' }[hash];
    if (panel && !authLoad()) openModal(panel);
}

document.addEventListener('DOMContentLoaded', async () => {
    if (await _initSharedResultViewIfNeeded()) return;
    const authHash = window.location.hash;

    // One pageview per page load — distinct from 'tab_visit' (fires on every
    // in-app tab switch), so admin's Website Visits dashboard reflects actual
    // visits, not in-session navigation. Fires for signed-out visitors too.
    activityLog('site_visit');

    lucide.createIcons();
    loadSubjects();
    authUpdateUI();

    // Opened (or refreshed) on a page's own URL, e.g. /past-papers — go straight to it.
    // Unknown, admin-only or sign-in-only paths fall back to the canonical URL of where we land.
    const openedAdminPage = window.location.pathname.replace(/\/+$/, '') === TAB_PATHS.admin;
    const authPanelOnLoad = _authPanelFromPath(window.location.pathname);
    const initialTab = _tabFromPath(window.location.pathname) || 'home';
    const landedTab = _verdictOff() && _VERDICT_TABS.has(initialTab) ? 'home' : initialTab;   // hidden tools land on Overview
    _routingFromHistory = true;
    enterApp(initialTab);
    _routingFromHistory = false;
    const keepPath = (initialTab === 'mocktests' && _tyModeFromPath())
        || (initialTab === 'profile' && window.location.pathname.replace(/\/+$/, '') === PROFILE_ACCOUNT_PATH);
    history.replaceState(null, '', keepPath ? window.location.pathname.replace(/\/+$/, '') : TAB_PATHS[landedTab]);
    // /sign-in and /create-account are pages of their own, drawn over Overview
    if (authPanelOnLoad) {
        if (authLoad()) history.replaceState(null, '', TAB_PATHS.home);
        else openModal(authPanelOnLoad);
    }
    _syncSessionOnLoad(openedAdminPage);
    if (openedAdminPage && !authLoad()) showNoticeModal("The admin panel is only for Arrow's team, so you're on the Overview.", 'Not available');
    _openAuthFromHash(authHash);
    loadAcademicProfileFromServer();
    loadHomeOverview();
    if (!authLoad()?.token) _loadQuestionAvailability();   // signed in, the profile load runs it
    const copyrightYearEl = document.getElementById('app-copyright-year');
    if (copyrightYearEl) copyrightYearEl.textContent = new Date().getFullYear();


    // Auto-load dashboard data on first visit
    setTimeout(loadDashboardStats, 500);
});

// ============================================================
// Arrow AI Chat Widget
// ============================================================
(function () {
    let chatHistory = [];  // [{role, content}]
    let chatOpen = false;

    const fab       = document.getElementById('chat-fab');
    const panel     = document.getElementById('chat-panel');
    const iconOpen  = document.getElementById('chat-fab-icon-open');
    const iconClose = document.getElementById('chat-fab-icon-close');
    const messages  = document.getElementById('chat-messages');
    const input     = document.getElementById('chat-input');
    const sendBtn   = document.getElementById('chat-send-btn');
    const authNote  = document.getElementById('chat-auth-notice');
    const inputRow  = document.getElementById('chat-input-row');
    const clearBtn  = document.getElementById('chat-clear-btn');
    const attachEl  = document.getElementById('chat-attach');

    // A picture of the student's working from Past Papers' answer pad, sent with the next message only.
    let _attach = null;   // { dataUrl, paperFile, question, title, label }
    function _setAttach(a) {
        _attach = a || null;
        attachEl.hidden = !_attach;
        document.getElementById('chat-attach-img').src = _attach ? _attach.dataUrl : '';
        document.getElementById('chat-attach-img').alt = _attach ? 'Your selected working' : '';
        document.getElementById('chat-attach-text').textContent = _attach ? _attach.label : '';
    }
    document.getElementById('chat-attach-remove').addEventListener('click', () => { _setAttach(null); input.focus(); });
    window.arrowChatAttach = function (a) {
        _setAttach(a);
        if (!chatOpen) openChatPanel();
        if (!input.value.trim()) {
            input.value = a.question ? `I'm stuck on question ${a.question}. Can you help me with the next step?`
                : "I'm stuck on this. Can you help me with the next step?";
            input.dispatchEvent(new Event('input'));
        }
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
    };

    function openChatPanel() {
        chatOpen = true;
        fab.setAttribute('aria-expanded', 'true');
        fab.setAttribute('aria-label', 'Close chat');
        panel.style.display = 'flex';
        panel.style.flexDirection = 'column';
        document.getElementById('chat-widget').classList.add('is-open');   // the panel has its own close button
        iconOpen.style.display  = 'none';
        iconClose.style.display = '';
        _refreshChatAuth();
        lucide.createIcons();
        if (authLoad()) input.focus();
    }

    window.closeChatPanel = function () {
        const hadFocus = panel.contains(document.activeElement);
        chatOpen = false;
        fab.setAttribute('aria-expanded', 'false');
        fab.setAttribute('aria-label', 'Open chat');
        panel.style.display = 'none';
        document.getElementById('chat-widget').classList.remove('is-open');
        iconOpen.style.display  = '';
        iconClose.style.display = 'none';
        if (hadFocus) fab.focus();
    };
    document.getElementById('chat-close-btn').addEventListener('click', () => closeChatPanel());
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && chatOpen && !document.querySelector('.tour-card')) closeChatPanel(); });

    fab.addEventListener('click', () => chatOpen ? closeChatPanel() : openChatPanel());
    // The message box grows with what's typed, up to five lines.
    const _fitChatInput = () => { input.style.height = 'auto'; input.style.height = `${Math.min(input.scrollHeight + 2, 120)}px`; };
    input.addEventListener('input', _fitChatInput);

    function _refreshChatAuth() {
        const loggedIn = !!authLoad();
        authNote.style.display  = loggedIn ? 'none' : '';
        inputRow.style.display  = loggedIn ? '' : 'none';
        if (!loggedIn && messages.children.length === 0) {
            _appendMsg('assistant', arrowAdviceTools.chatHello || 'Hello! Sign in to ask Arrow AI about past papers, topics and revision.');
        }
    }

    // Re-check auth state when user signs in/out
    const _origAuthUpdateUI = authUpdateUI;
    authUpdateUI = function () {
        _origAuthUpdateUI.apply(this, arguments);
        if (chatOpen) _refreshChatAuth();
    };

    // Clearing asks first: the first click turns the bin into "Clear chat?", a second within 4 seconds clears.
    let _clearArmed = 0;
    clearBtn.addEventListener('click', () => {
        if (!messages.children.length) return;
        if (!clearBtn.classList.contains('is-armed')) {
            clearBtn.classList.add('is-armed');
            clearBtn.setAttribute('aria-label', 'Press again to clear this conversation');
            clearTimeout(_clearArmed);
            _clearArmed = setTimeout(() => { clearBtn.classList.remove('is-armed'); clearBtn.setAttribute('aria-label', 'Clear this conversation'); }, 4000);
            return;
        }
        clearTimeout(_clearArmed);
        clearBtn.classList.remove('is-armed');
        clearBtn.setAttribute('aria-label', 'Clear this conversation');
        chatHistory = [];
        messages.innerHTML = '';
        input.focus();
    });

    function _mdToHtml(md) {
        // Escape HTML entities first (XSS safe)
        let s = md
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
        // Fenced code blocks
        s = s.replace(/```(?:\w+)?\n?([\s\S]*?)```/g,
            (_, c) => `<pre><code>${c.trim()}</code></pre>`);
        // Inline code
        s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
        // Headers (any level → bold heading)
        s = s.replace(/^#{1,6} (.+)$/gm, '<strong class="chat-h">$1</strong>');
        // Bold + italic, bold, italic (no cross-line matching)
        s = s.replace(/\*\*\*([^*\n]+)\*\*\*/g, '<strong><em>$1</em></strong>');
        s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
        s = s.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
        // Horizontal rules
        s = s.replace(/^---+$/gm, '<hr class="chat-hr">');
        // Unordered lists
        s = s.replace(/((?:^[-*] .+(?:\n|$))+)/gm, m => {
            const items = m.trim().split('\n')
                .map(l => `<li>${l.replace(/^[-*] /, '')}</li>`).join('');
            return `<ul class="chat-ul">${items}</ul>`;
        });
        // Ordered lists
        s = s.replace(/((?:^\d+\. .+(?:\n|$))+)/gm, m => {
            const items = m.trim().split('\n')
                .map(l => `<li>${l.replace(/^\d+\. /, '')}</li>`).join('');
            return `<ol class="chat-ul">${items}</ol>`;
        });
        // Wrap non-block-level content in <p>, double-newlines = new paragraph
        s = s.split(/\n{2,}/).map(block => {
            block = block.trim();
            if (!block) return '';
            if (/^<(?:ul|ol|pre|hr)/.test(block) || /^<strong class="chat-h"/.test(block)) return block;
            return `<p>${block.replace(/\n/g, '<br>')}</p>`;
        }).join('');
        return s;
    }

    function _appendMsg(role, text, picUrl) {
        const div = document.createElement('div');
        div.className = `chat-msg ${role}`;
        if (role === 'assistant') {
            div.innerHTML = _mdToHtml(text);
        } else {
            div.textContent = text;
        }
        if (picUrl) {
            const img = document.createElement('img');
            img.className = 'chat-msg-pic';
            img.src = picUrl;
            img.alt = 'Your working, sent with this message';
            div.prepend(img);
        }
        messages.appendChild(div);
        messages.scrollTop = messages.scrollHeight;
        return div;
    }

    async function sendMessage() {
        const auth = authLoad();
        if (!auth) return;
        const text = input.value.trim();
        if (!text) return;

        input.value = '';
        input.style.height = 'auto';
        sendBtn.disabled = true;

        const att = _attach;
        _setAttach(null);
        _appendMsg('user', text, att?.dataUrl);
        const thinkingEl = _appendMsg('thinking', 'Thinking…');
        const payload = { message: text, history: chatHistory };
        if (att) {
            payload.image = att.dataUrl.split(',')[1];
            if (att.paperFile) payload.paper_file = att.paperFile;
            if (att.question) payload.question = att.question;
        }

        try {
            const res = await fetch(`${API_BASE}/api/chat`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${auth.token}`,
                },
                body: JSON.stringify(payload),
            });
            if (!res.ok && att) _setAttach(att);   // not answered: keep the picture for the next try
            if (res.status === 429) {
                thinkingEl.textContent = await _aiLimitMessage(res);
                thinkingEl.style.fontStyle = 'normal';
                sendBtn.disabled = false;
                return;
            }
            if (res.ok) _aiQuotaWarn(res);
            const data = await res.json().catch(() => ({}));
            const reply = data.reply || (data.detail ? `Error: ${data.detail}` : 'Sorry, something went wrong.');
            thinkingEl.remove();
            _appendMsg('assistant', reply);
            // The picture goes once; the history remembers that it was shared.
            chatHistory.push({ role: 'user', content: att
                ? `[Shared a picture of their working${att.question ? ` for question ${att.question}` : ''} of ${att.title}] ${text}` : text });
            chatHistory.push({ role: 'assistant', content: reply });
            if (chatHistory.length > 20) chatHistory = chatHistory.slice(-20);
            activityLog('chat_message', text.slice(0, 80));
        } catch (err) {
            if (att) _setAttach(att);
            thinkingEl.textContent = 'Network error — please try again.';
            thinkingEl.style.fontStyle = 'normal';
        }

        sendBtn.disabled = false;
        input.focus();
    }

    sendBtn.addEventListener('click', sendMessage);
    input.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
    });

    // Auto-resize textarea
    input.addEventListener('input', () => {
        input.style.height = 'auto';
        input.style.height = Math.min(input.scrollHeight, 100) + 'px';
    });

    // Show welcome message on first open if logged in
    if (!messages.children.length) {
        setTimeout(() => {
            if (authLoad() && !messages.children.length) {
                _appendMsg('assistant', arrowAdviceTools.chatAsk || 'Ask me about a paper or a topic, why an answer lost marks, or how to revise for a subject.');
            }
        }, 100);
    }

    // Exposed so MCQ "Ask Arrow" buttons can trigger a pre-formed question
    window._chatAskQuestion = function(text) {
        openChatPanel();
        setTimeout(() => {
            input.value = text;
            sendMessage();
        }, 150);
    };
})();
