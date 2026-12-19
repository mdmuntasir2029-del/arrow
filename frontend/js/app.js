/* ============================================================
   Cambridge O Level Advisor — Frontend Application Logic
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
// "Download as image" — advisor & mock-test results. Renders a clean,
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

async function _downloadAdvisorImage(result) {
    const level = result.university_guide ? 'A Level' : 'O Level';
    const body = _dlCardShell('Subject check', `${level} Advisor`);

    const alerts = (result.prerequisite_alerts || []).filter(a => a.rule_type !== 'success');
    const equiv = result.equivalence_results;

    body.innerHTML = `
        <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:20px">
            ${_dlStatBox(_fitWordFor(result), 'Fit')}
            ${_dlStatBox(_workloadLabel(result.stress_level), 'Workload', '#3c5f7d')}
            ${_dlStatBox(result.stress_index + '/10', 'Workload score', '#3c5f7d')}
        </div>
        <div style="display:flex;gap:24px;flex-wrap:wrap;margin-bottom:20px">
            <div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:16px;max-width:280px">
                <canvas id="dl-stress-chart" width="240" height="200"></canvas>
            </div>
            <div style="flex:1;min-width:220px">
                <h3 style="font-size:.8rem;color:#64748b;margin:0 0 8px">Workload breakdown</h3>
                <p style="font-size:.85rem;line-height:1.6;margin:0">
                    Practical: <b>${result.stress_breakdown.practical_workload}/10</b><br>
                    Reading/Writing: <b>${result.stress_breakdown.reading_writing_load}/10</b><br>
                    Content Density: <b>${result.stress_breakdown.content_density}/10</b>
                </p>
            </div>
        </div>
        ${equiv ? `
        <div style="background:${equiv.is_eligible ? '#e6f3ec' : '#fbeee0'};border:1px solid ${equiv.is_eligible ? '#bfe0cd' : '#eecfa8'};border-radius:10px;padding:12px 16px;margin-bottom:16px">
            <b style="font-size:.85rem">${_esc(equiv.country)} equivalence: ${equiv.is_eligible ? 'met' : 'not met yet'}</b>
            <p style="font-size:.82rem;margin:4px 0 0;color:#475569">${_esc(equiv.message)}</p>
        </div>` : ''}
        ${alerts.length ? `
        <div style="margin-bottom:16px">
            <h3 style="font-size:.8rem;color:#64748b;margin:0 0 8px">Subjects you may also need</h3>
            ${alerts.map(a => `<p style="font-size:.82rem;margin:4px 0;color:#475569">• ${_esc(a.message)}</p>`).join('')}
        </div>` : ''}
        ${result.university_guide && result.university_guide.recommendations.length ? `
        <div style="margin-bottom:16px">
            <h3 style="font-size:.8rem;color:#64748b;margin:0 0 8px">Top university matches</h3>
            ${result.university_guide.recommendations.slice(0, 3).map(u => `
                <p style="font-size:.82rem;margin:4px 0;color:#475569"><b style="color:#1e293b">${_esc(u.name)}</b> — ${_esc(u.program)} <span style="color:#3f8f90">(${_esc(u.likelihood)})</span></p>
            `).join('')}
        </div>` : ''}
        <div>
            <h3 style="font-size:.8rem;color:#64748b;margin:0 0 8px">Summary</h3>
            <p style="font-size:.85rem;line-height:1.7;color:#334155;margin:0">${_esc(result.ai_explanation)}</p>
        </div>`;

    new Chart(document.getElementById('dl-stress-chart'), {
        type: 'pie',
        data: {
            labels: ['Practical', 'Reading and writing', 'Amount of content'],
            datasets: [{
                data: [result.stress_breakdown.practical_workload, result.stress_breakdown.reading_writing_load, result.stress_breakdown.content_density],
                backgroundColor: ARROW_CHART_COLORS,
            }],
        },
        options: { responsive: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10 } } } } },
    });

    await new Promise(r => setTimeout(r, 250)); // let Chart.js finish painting before the screenshot
    await _downloadElementAsImage(document.getElementById('download-card-root'), 'arrow-subject-report.png');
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
            if (kind === 'recommendation') await _downloadAdvisorImage(result);
            else if (kind === 'mock_result') await _downloadMockImage(result);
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
    if (data.kind === 'recommendation') _renderSharedRecommendation(el, data.payload);
    else if (data.kind === 'mock_result') _renderSharedMockResult(el, data.payload);
    else el.innerHTML = '<p style="color:var(--text-secondary)">This result type can\'t be displayed yet.</p>';
}

function _renderSharedRecommendation(el, p) {
    const career = p.university_guide ? p.university_guide.career_track : '';
    el.innerHTML = `
        <h2 style="margin:0 0 4px">Subject Compatibility Report</h2>
        <p style="color:var(--text-secondary);margin:0 0 20px">${_esc(career)}</p>
        <div class="shared-stat-grid">
            <div class="shared-stat-box"><div class="stat-value">${_fitWordFor(p)}</div><div class="stat-label">How well they fit</div></div>
            <div class="shared-stat-box"><div class="stat-value">${_esc(_workloadLabel(p.stress_level))}</div><div class="stat-label">Workload</div></div>
        </div>
        <div class="shared-chart-wrap"><canvas id="shared-stress-chart"></canvas></div>
        <p style="color:var(--text-secondary);line-height:1.7;white-space:pre-line">${_esc(p.ai_explanation || '')}</p>
    `;
    new Chart(document.getElementById('shared-stress-chart'), {
        type: 'pie',
        data: {
            labels: ['Practical work', 'Reading and writing', 'Amount of content'],
            datasets: [{
                data: [p.stress_breakdown.practical_workload, p.stress_breakdown.reading_writing_load, p.stress_breakdown.content_density],
                backgroundColor: ['#3f8f90', '#f59e0b', '#ec4899'],
            }],
        },
        options: { plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } } },
    });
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
// The advice tools are being redesigned: on the live site (html[data-verdict="off"], set by the server) they're
// hidden, and their addresses lead to Overview with a note.
const _VERDICT_TABS = new Set(['advisor', 'al-advisor', 'uni-checker', 'scholarships', 'dashboard', 'subject-detail']);
const _verdictOff = () => document.documentElement.dataset.verdict === 'off';
function switchTab(tabName) {
    if (_verdictOff() && _VERDICT_TABS.has(tabName)) {
        // On the live site these tools don't exist (the server answers their addresses with the 404 page).
        tabName = 'home';
        try { history.replaceState(null, '', TAB_PATHS.home); } catch (e) {}
    }
    if (tabName === 'profile' && !authLoad()) { openModal('login'); return; }
    if (_isGuardian() && !_GUARDIAN_TABS.has(tabName)) tabName = 'students';
    else if (tabName === 'students' && authLoad() && !_isGuardian()) tabName = 'home';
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
// URL routing — every page has its own path (/past-papers, /o-level-advisor, …)
// so it can be bookmarked, shared, refreshed, and reached with the browser's
// Back/Forward buttons. The landing page is "/". Internal tab ids stay as they
// are; this only maps them to readable paths. Keep in sync with APP_PAGE_PATHS
// in main.py, which serves the app shell for each of these paths.
// ============================================================
const TAB_PATHS = {
    home: '/today',
    subjects: '/subjects',
    work: '/work',
    progress: '/progress',
    students: '/students',
    focus: '/focus',
    learning: '/learning',
    dashboard: '/subject-analytics',
    advisor: '/o-level-advisor',
    'al-advisor': '/a-level-advisor',
    diagnostics: '/scripted',
    'notes-quiz': '/notes-to-questions',
    'past-papers': '/past-papers',
    'uni-checker': '/university-checker',
    scholarships: '/scholarship-finder',
    mocktests: '/test-yourself',
    admin: '/admin-panel',
    profile: '/profile',
    help: '/help',
};
// The visible name of each tool: the sidebar, page header, browser tab and profile log all use these.
const TAB_NAMES = {
    home: 'Today',
    subjects: 'My Subjects',
    work: 'My Work',
    progress: 'Progress',
    students: 'My students',
    focus: 'Focus Mode',
    learning: 'My Learning',
    dashboard: 'Subject Analytics',
    advisor: 'O Level Advisor',
    'al-advisor': 'A Level Advisor',
    'uni-checker': 'University Checker',
    diagnostics: 'Scripted',
    'notes-quiz': 'Notes → Questions',
    'past-papers': 'Past Papers',
    scholarships: 'Scholarship Finder',
    mocktests: 'Test Yourself',
    admin: 'Admin Panel',
    profile: 'My profile',
    help: 'Help and shortcuts',
};
const TAB_SUBTITLES = {
    home: 'What Arrow does, and where to start',
    subjects: 'Your subjects, exam dates and grades',
    work: 'Homework, tests, exams and revision, by when they are due',
    progress: 'Scores, topics, study time and a grade tracker',
    students: 'Your students\' progress, read-only',
    focus: 'A timer for one thing at a time',
    learning: 'Every study tool for each of your subjects',
    dashboard: 'Grade distributions and pass rates for Cambridge O Level and A Level subjects',
    advisor: 'Check your O Level subject choice against the degree you want',
    'al-advisor': 'From your O Level results to the A Levels that suit you',
    'uni-checker': 'Your grades against real university entry requirements',
    diagnostics: 'Photograph your answer and see which marking points it earned and missed',
    'notes-quiz': 'Turn photos of your notes into a quiz with marked short answers',
    'past-papers': 'Any Cambridge O Level or A Level paper, with its mark scheme',
    scholarships: 'Real international undergraduate scholarships, ranked by how well you fit',
    mocktests: 'Topical questions and weak-topic practice',
    admin: 'Users, activity, question banks and system information',
    profile: 'Your activity, files and details',
    help: 'What each tool does, what it needs, and the keyboard shortcuts',
};
// Pages that need an account: signed out they show a lock screen and skip their own setup.
const PROTECTED_TABS = ['uni-checker', 'diagnostics', 'notes-quiz', 'scholarships', 'mocktests', 'subjects', 'work', 'focus', 'progress', 'learning', 'students'];
const PATH_TABS = Object.fromEntries(Object.entries(TAB_PATHS).map(([tab, path]) => [path, tab]));
PATH_TABS['/overview'] = 'home';   // Today's old address, kept so bookmarks still work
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

    // Scholarship Finder: auto-fill from the student's most recent real grades, if any
    if (tabName === 'scholarships' && authLoad()) {
        _prefillScholarshipsFromProfile();
        if (document.getElementById('scholarships-content').classList.contains('hidden')) {
            _latestResults().then(d => { if (d?.scholarship_match && document.getElementById('scholarships-content').classList.contains('hidden')) renderScholarshipMatches(d.scholarship_match.payload, d.scholarship_match.created_at); });
        }
    }
    if ((tabName === 'advisor' || tabName === 'al-advisor') && authLoad()) {
        const panel = document.getElementById(tabName === 'advisor' ? 'advisor-results-panel' : 'al-advisor-results-panel');
        if (!panel.classList.contains('visible')) _advisorSavedBar(tabName);
    }

    // Test Yourself: always land back on the hub on tab entry
    if (tabName === 'mocktests' && authLoad()) {
        const mode = _routingFromHistory ? _tyModeFromPath() : null;
        _showTyourselfHub();
        if (mode) _showTyourselfMode(mode);
    }

    // University Checker: always reset to curriculum chooser on tab entry
    if (tabName === 'uni-checker') _ucShowChooser();

    // Advisor tabs: hydrate grade tables from the persistent academic profile.
    // "M" = pre-O Level/middle-school history (O Level Advisor's own bucket),
    // "O" = completed O Level results (A Level Advisor's own bucket) — these
    // used to share one "O" bucket, which meant editing one silently changed
    // the other; now genuinely separate.
    if (tabName === 'past-papers') _initPastPapers();
    if (tabName === 'subjects') loadMySubjects();
    if (tabName === 'work') loadMyWork();
    if (tabName === 'progress') loadProgress();
    if (tabName === 'students') loadStudents();
    if (tabName === 'focus') loadFocus();
    if (tabName === 'learning') loadMyLearning();

    if (tabName === 'advisor') hydrateHistoryTable('history-grades-body', 'M');
    if (tabName === 'al-advisor') hydrateHistoryTable('al-history-grades-body', 'O');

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
document.querySelectorAll('[data-reopen]').forEach(btn => btn.addEventListener('click', () => {
    btn.dataset.reopen === 'scholarships' ? reopenScholarships() : reopenRecommendation();
}));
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
// A saved subject check is the A Level Advisor's when its level is A (older ones also carried a university guide).
function _recIsAl(rec) { return rec?.payload?.level === 'A' || !!rec?.payload?.university_guide; }

async function reopenRecommendation() {
    const rec = (await _latestResults())?.recommendation;
    if (!rec) { switchTab('advisor'); return; }
    const isAl = _recIsAl(rec);
    switchTab(isAl ? 'al-advisor' : 'advisor');
    isAl ? renderAlResults(rec.payload) : renderRecommendationResults(rec.payload);
    _advisorSavedBar(isAl ? 'al-advisor' : 'advisor', rec, true);
    document.getElementById(isAl ? 'al-advisor-results-panel' : 'advisor-results-panel')?.scrollIntoView({ behavior: _smooth(), block: 'start' });
}
async function reopenScholarships() {
    switchTab('scholarships');
    const saved = (await _latestResults())?.scholarship_match;
    if (saved) renderScholarshipMatches(saved.payload, saved.created_at);
}
// The advisors start on step 1; when a check is saved, a bar above offers to show it.
async function _advisorSavedBar(tab, rec, shown) {
    const section = document.getElementById(`tab-${tab}`);
    let bar = section.querySelector('.saved-bar');
    if (!rec) {
        rec = (await _latestResults())?.recommendation;
        if (!rec || _recIsAl(rec) !== (tab === 'al-advisor')) { if (bar) bar.hidden = true; return; }
    }
    if (!bar) {
        bar = document.createElement('div');
        bar.className = 'saved-bar';
        bar.innerHTML = '<span class="saved-bar__text"></span><button type="button" class="btn btn-small">Show it</button>';
        bar.querySelector('button').addEventListener('click', () => reopenRecommendation());
        section.prepend(bar);
    }
    bar.querySelector('.saved-bar__text').textContent = shown
        ? `Showing your last subject check, from ${_shortDate(rec.created_at)}. Go through the steps again to make a new one.`
        : `Your last subject check, from ${_shortDate(rec.created_at)}: ${_fitWordFor(rec.payload).toLowerCase()}.`;
    bar.querySelector('button').hidden = !!shown;
    bar.hidden = false;
}

function _shortDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

async function loadHomeOverview() {
    loadToday();
    const section = document.getElementById('home-overview-section');
    const auth = authLoad();
    if (!auth?.token) { section.style.display = 'none'; return; }
    try {
        const res = await fetch(`${API_BASE}/api/overview`, { headers: { Authorization: `Bearer ${auth.token}` } });
        if (!res.ok) { section.style.display = 'none'; return; }
        const data = await res.json();
        _overviewCache = data;
        const hasAny = data.recommendation || data.mock_result || data.scholarship_match;
        // Signed in, the results row is always there: a card with no result yet says so and offers the first step,
        // so a new account's Overview is already about them, not the same page a stranger sees.
        section.style.display = '';
        document.getElementById('home-start-title').textContent = hasAny ? 'What to do next' : 'Where to start';
        const empty = {
            recommendation: ['overview-card-recommendation', 'overview-recommendation-body', 'No subject check yet. The O Level Advisor checks your subjects against the degree you want.'],
            mock_result: ['overview-card-mock', 'overview-mock-body', 'No tests yet. A topic test shows where your marks go.'],
            scholarship_match: ['overview-card-scholarship', 'overview-scholarship-body', 'No matches yet. Arrow ranks real scholarships by how well you fit.'],
        };
        for (const [key, [cardId, bodyId, text]] of Object.entries(empty)) {
            const card = document.getElementById(cardId), has = !!data[key];
            card.hidden = false;
            card.classList.toggle('home-result--empty', !has);
            card.querySelectorAll('.btn-small').forEach(b => { b.hidden = b.hasAttribute('data-empty-action') ? has : !has; });
            if (!has) document.getElementById(bodyId).innerHTML = `<p>${text}</p>`;
        }

        if (data.recommendation) {
            const p = data.recommendation.payload;
            document.getElementById('overview-card-recommendation').querySelector('.home-result__label').textContent =
                (p.level === 'A' || p.university_guide) ? 'A Level subject check' : 'O Level subject check';
            document.getElementById('overview-recommendation-body').innerHTML = `
                <p class="home-result__value">${_fitWordFor(p)}</p>
                <p>${p.career_track ? `For ${_esc(p.career_track)} · ` : ''}Workload: ${_esc(_workloadLabel(p.stress_level))}</p>
                <p class="home-result__date">${_shortDate(data.recommendation.created_at)}</p>`;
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
        if (data.scholarship_match) {
            const matches = data.scholarship_match.payload.matches || [];
            if (matches.length) {
                const top = matches[0];
                const ranked = matches.some(m => m.fit_score);
                const label = document.getElementById('overview-scholarship-body').closest('.home-result')?.querySelector('.home-result__label');
                if (label) label.textContent = ranked ? 'Top scholarship match' : 'Your scholarship list';
                document.getElementById('overview-scholarship-body').innerHTML = ranked ? `
                    <p class="home-result__value home-result__value--name">${_esc(top.name)}</p>
                    <p>${_esc(top.country)} · ${top.fit_score}% fit</p>` : `
                    <p class="home-result__value home-result__value--name">${matches.length} to look at</p>
                    <p>Not ranked: automatic matching was unavailable.</p>`;
                document.getElementById('overview-scholarship-body').insertAdjacentHTML('beforeend', `<p class="home-result__date">${_shortDate(data.scholarship_match.created_at)}</p>`);
            }
        }
    } catch { section.style.display = 'none'; }
}
// The Overview's subtitle only promises results to someone who can have them.
function _homeSubtitle() {
    TAB_SUBTITLES.home = authLoad()?.token ? 'What\'s due, your exam countdowns and a plan for today' : 'What Arrow does, and where to start';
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

// Advisor results: "Why Arrow says this" sits under Workload, filling the left column instead of trailing the page.
['advisor-results-panel', 'al-advisor-results-panel'].forEach(id => {
    const panel = document.getElementById(id);
    const banner = panel?.querySelector(':scope > .explanation-banner');
    const left = panel?.querySelector('.results-left-pane');
    if (banner && left) left.appendChild(banner);
});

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
    { label: 'Is there a limit on the AI tools?', hint: 'Help · no daily limit', keys: 'limit quota allowance', run: () => _openHelpAt('help-notes') },
    { label: 'Which tools need an account?', hint: 'Help', keys: 'account sign in lock', run: () => _openHelpAt('help-notes') },
    { label: 'Bigger text or high contrast', hint: 'Display', keys: 'text size font zoom contrast accessibility display', run: () => { if (!document.getElementById('display-menu-panel').hidden) return; document.getElementById('display-menu-btn').click(); } },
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
        if (!_verdictOff() && appState.subjects.some(s => s.code === c)) out.push({ label: `${n} results statistics`, hint: `Subject Analytics · ${lvName}`, run: () => _openSubjectStats(c) });
    });
    return out;
}
function _searchItems() {
    const signedIn = !!authLoad(), admin = !!authLoad()?.is_admin;
    const guardian = _isGuardian();
    if (guardian) return Object.keys(TAB_NAMES).filter(t => _GUARDIAN_TABS.has(t))
        .map(t => ({ label: TAB_NAMES[t], hint: TAB_SUBTITLES[t] || '', keys: t, run: () => switchTab(t) }));
    const tools = Object.keys(TAB_NAMES).filter(t => (t !== 'admin' || admin) && (t !== 'profile' || signedIn) && t !== 'students' && !(_verdictOff() && _VERDICT_TABS.has(t)))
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
    'uni-checker': '<p><strong>UCAS points</strong> turn A Level grades into one number UK universities use: A* is 56, A 48, B 40, C 32, D 24, E 16. Arrow adds up yours and compares them with the grades a course asks for.</p>'
        + '<p><strong>Above their typical offer</strong>: your grades are comfortably above what the course asks for (never a guarantee). <strong>Match</strong>: you meet them. <strong>A little below</strong> or <strong>Well below their grades</strong> (more than two grades short in all): you take every subject they ask for, but a grade is under their minimum. <strong>Missing a subject</strong>: they ask for a subject you don\'t take.</p>',
};

// ── Keyboard shortcuts (listed on the help page). Ignored while typing, with a modifier held, or while a
// dialog, the sign-in page or the tour is open, so they never steal a key from something else. ──
const _SHORTCUT_TABS = { o: 'home', h: 'home', b: 'subjects', w: 'work', r: 'progress', c: 'focus', e: 'learning', d: 'dashboard', l: 'advisor', a: 'al-advisor', s: 'diagnostics', n: 'notes-quiz', p: 'past-papers', t: 'mocktests', u: 'uni-checker', f: 'scholarships', m: 'profile' };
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
    _refreshUcSubjectOptions();
    populateSubjectDropdown();
    populateAdvisorSubjects();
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
        // A Level subjects (for university checker fallback)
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
    populateAdvisorSubjects();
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

// ============================================================
// Advisor: Wizard Navigation
// ============================================================
function _hasValidGradeRow(tbodyId) {
    return Array.from(document.querySelectorAll(`#${tbodyId} tr`)).some(tr => {
        const name  = tr.querySelector('input')?.value?.trim();
        const grade = tr.querySelector('select')?.value;
        return name && grade;
    });
}

// The advisors' "add a subject first" message: the standard inline one, under the grades table, announced to
// screen readers and kept until the student changes something (it used to vanish after 3.5 seconds).
function _showStepError(msg) {
    const table = document.getElementById('history-grades-table');
    showFieldError(table?.parentElement || table, msg);
}

function nextWizardStep(step) {
    // Gate step 1→2: at least one subject+grade must be entered
    if (step === 2 && appState.wizardStep === 1) {
        if (!_hasValidGradeRow('history-grades-body')) {
            _showStepError('Add at least one subject with its grade first.');
            return;
        }
    }
    document.querySelectorAll('#tab-advisor .wizard-step').forEach(ws => ws.classList.remove('active'));
    document.getElementById(`wizard-step-${step}`).classList.add('active');

    document.querySelectorAll('#tab-advisor .step-indicator').forEach(si => {
        const s = parseInt(si.dataset.step);
        si.classList.remove('active', 'done');
        if (s === step) si.classList.add('active');
        else if (s < step) si.classList.add('done');
    });

    appState.wizardStep = step;
    if (step === 4) { _tickSubjectsFromGrades(); _bengaliForCountry(); _compactElectives(); }
    _syncStepButtons('#tab-advisor');
    _focusStep(document.getElementById(`wizard-step-${step}`), '#tab-advisor');
    lucide.createIcons();
}
// Moving to a step puts focus on its heading and says where you are, as the shared wizards do.
function _focusStep(panel, scope) {
    if (!panel || !panel.closest('.tab-content.active, section.active') && panel.offsetParent === null) return;
    const h = panel.querySelector('h2, h3, h4');
    const total = document.querySelectorAll(`${scope} .step-indicator`).length;
    const n = document.querySelector(`${scope} .step-indicator.active`)?.dataset.step;
    if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
    if (h && n) _announce(`Step ${n} of ${total}: ${h.textContent.trim()}`);
}
// Bengali is a core O Level only for students heading for Bangladesh; a student's own tick or untick stands.
function _bengaliForCountry() {
    const bn = document.querySelector('#core-subjects-list input[value="3204"]');
    if (bn && !bn.dataset.touched) bn.checked = document.getElementById('adv-country')?.value === 'Bangladesh';
    const desc = document.getElementById('adv-step4-desc');
    if (desc) desc.textContent = 'Tick at least 3. ' + (_hasValidGradeRow('history-grades-body')
        ? 'Subjects from your school grades are ticked, with English and Mathematics, which most students take; change any you like.'
        : `English${bn?.checked ? ', Mathematics and Bengali are' : ' and Mathematics are'} ticked because most students take them; change any you like.`) + ' Arrow checks them against your grades, interests and goal.';
}
document.addEventListener('change', e => { if (e.target.matches?.('#core-subjects-list input[value="3204"]')) e.target.dataset.touched = '1'; });

// The step bar says where you are (aria-current), ticks the steps you've done and lets you click back to them.
function _syncStepButtons(scope) {
    document.querySelectorAll(`${scope} .step-indicator`).forEach(si => {
        const active = si.classList.contains('active'), done = si.classList.contains('done');
        if (active) si.setAttribute('aria-current', 'step'); else si.removeAttribute('aria-current');
        si.disabled = !done && !active;
        si.title = done ? 'Go back to this step' : '';
    });
}
document.addEventListener('click', e => {
    const si = e.target.closest('.step-indicator.done');
    if (!si) return;
    const step = Number(si.dataset.step);
    if (si.closest('[data-wizard]')) _wizGo(si.closest('[data-wizard]'), step);
    else if (si.closest('#tab-al-advisor')) nextAlStep(step); else if (si.closest('#tab-advisor')) nextWizardStep(step);
});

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

// ── Each tool's result leads to the next one in a student's path ──
document.addEventListener('click', e => {
    const b = e.target.closest('[data-next-tool]');
    if (!b) return;
    if (_verdictOff()) { switchTab('uni-checker'); return; }   // shows the "coming back soon" note
    const next = b.dataset.nextTool;
    if (next === 'scholarships') switchTab('scholarships');
    else if (next === 'uc') switchTab('uni-checker');
    else if (next === 'al') switchTab('al-advisor');
});

// ── Step-by-step tools (O Level Advisor, University Checker) ──
// A [data-wizard] holds a step bar and .wizard-step[data-wstep] panels. University Checker has two sets of steps 2–4,
// one per exam (inside [data-wmode]); the wizard's data-mode says which set is live. data-wiz-go="n" moves to step
// n, after the data-wiz-check test (if any) passes.
// "3. Where you're heading" becomes a number and a name; on a phone only the current step shows its name,
// so a five-step bar stays on one line. The full label stays the button's accessible name.
function _stepLabel(si, text) {
    const t = String(text || si.textContent).trim();
    const m = t.match(/^(\d+)\.\s*(.*)$/);
    si.setAttribute('aria-label', t);
    const total = si.parentElement?.querySelectorAll('.step-indicator').length || 0;
    si.innerHTML = m ? `<span class="step-of">Step ${m[1]} of ${total}: </span><span class="step-num">${m[1]}.</span> <span class="step-name">${_esc(m[2])}</span>` : _esc(t);
}
document.querySelectorAll('.step-indicator').forEach(si => _stepLabel(si));

function _wizPanels(wiz) {
    return [...wiz.querySelectorAll('.wizard-step[data-wstep]')].filter(p => {
        const m = p.closest('[data-wmode]');
        return !m || m.dataset.wmode === wiz.dataset.mode;
    });
}
function _wizGo(wiz, step, { focus = true } = {}) {
    if (typeof wiz === 'string') wiz = document.querySelector(`${wiz} [data-wizard]`);
    if (!wiz) return;
    _wizPanels(wiz).forEach(p => p.classList.toggle('active', Number(p.dataset.wstep) === step));
    wiz.querySelectorAll('.wizard-step[data-wstep]').forEach(p => { if (!_wizPanels(wiz).includes(p)) p.classList.remove('active'); });
    wiz.querySelectorAll('.step-indicator').forEach(si => {
        const n = Number(si.dataset.step);
        const label = wiz.dataset.mode && si.dataset[`label${wiz.dataset.mode[0].toUpperCase()}${wiz.dataset.mode.slice(1)}`];
        if (label) _stepLabel(si, label);
        si.classList.toggle('active', n === step);
        si.classList.toggle('done', n < step);
    });
    wiz.dataset.step = String(step);
    const tab = wiz.closest('.tab-section');
    const heading = _wizPanels(wiz).find(p => p.classList.contains('active'))?.querySelector('h3')?.textContent;
    if (heading && focus) _announce(`Step ${step} of ${wiz.querySelectorAll('.step-indicator').length}: ${heading}`);
    _syncStepButtons(`#${tab.id}`);
    _fixHeadingLevels();
    lucide.createIcons();
    if (focus) {
        const h = _wizPanels(wiz).find(p => p.classList.contains('active'))?.querySelector('h3');
        if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
        const top = wiz.getBoundingClientRect().top;
        if (top < 0 || top > window.innerHeight * 0.5) wiz.scrollIntoView({ behavior: _smooth(), block: 'start' });
    }
}
// One polite live region for things that change without a page load (wizard steps, results, undo).
function _announce(text) {
    const el = document.getElementById('sr-status');
    if (!el) return;
    el.textContent = '';
    setTimeout(() => { el.textContent = text; }, 30);
}
// "Start over" clears the tool's form (not your saved grades) and goes back to step 1.
// It keeps what it cleared, and an Undo at the top of step 1 puts it all back; the
// Undo stays until the student changes something in the form.
function _wizSnapshot(wiz) {
    return {
        step: parseInt(wiz.dataset.step, 10) || 1,
        fields: [...wiz.querySelectorAll('select, input[type="checkbox"], input[type="number"], input[type="text"], textarea')]
            .map(el => [el, el.type === 'checkbox' ? el.checked : el.value]),
        files: [...wiz.querySelectorAll('.file-info')].map(el => [el, el.textContent]),
    };
}
function _wizHideUndo(wiz) {
    const u = wiz.querySelector('.wiz-undo');
    if (u) u.remove();
    wiz._undo = null;
}
document.addEventListener('click', e => {
    const b = e.target.closest('[data-wiz-reset]');
    if (!b) return;
    const wiz = b.closest('[data-wizard]');
    const snap = _wizSnapshot(wiz);
    wiz.querySelectorAll('select').forEach(s => { s.selectedIndex = 0; s.removeAttribute('aria-invalid'); });
    wiz.querySelectorAll('input[type="checkbox"]').forEach(c => { c.checked = false; });
    wiz.querySelectorAll('input[type="number"], input[type="text"], textarea').forEach(i => { i.value = ''; });
    wiz.querySelectorAll('.file-info').forEach(i => { i.textContent = ''; });
    _wizGo(wiz, 1);
    _wizHideUndo(wiz);
    wiz._undo = snap;
    const note = document.createElement('p');
    note.className = 'wiz-undo';
    note.innerHTML = 'Cleared. <button type="button" class="btn-text-sm">Undo</button>';
    const first = _wizPanels(wiz).find(p => p.dataset.wstep === '1');
    first.insertBefore(note, first.firstChild);
    note.querySelector('button').addEventListener('click', () => {
        const s = wiz._undo;
        if (!s) return;
        s.fields.forEach(([el, v]) => { if (el.type === 'checkbox') el.checked = v; else el.value = v; });
        s.files.forEach(([el, t]) => { el.textContent = t; });
        _wizHideUndo(wiz);
        _wizGo(wiz, s.step);
        _announce('Put back what you had.');
    });
    _announce('Cleared. Back at step 1. Undo is at the top of the step.');
});
// Editing the form after Start over makes the old answers stale, so the Undo goes.
['input', 'change'].forEach(type => document.addEventListener(type, e => {
    const wiz = e.target.closest?.('[data-wizard]');
    if (wiz && wiz._undo) _wizHideUndo(wiz);
}));
const _WIZ_CHECKS = {
    'uc-al-grades': () => {
        const ok = [...document.querySelectorAll('#uc-grades-body tr')].some(r => r.querySelector('.uc-code-sel')?.value && r.querySelector('.uc-grade-sel')?.value);
        if (!ok) showFieldError(document.querySelector('#uc-grades-body')?.closest('table')?.parentElement || 'uc-grades-body', 'Add at least one subject with its grade first.');
        return ok;
    },
};
document.addEventListener('click', e => {
    const b = e.target.closest('[data-wiz-go]');
    if (!b) return;
    const check = b.dataset.wizCheck;
    if (check && _WIZ_CHECKS[check] && !_WIZ_CHECKS[check]()) return;
    _wizGo(b.closest('[data-wizard]'), Number(b.dataset.wizGo));
});
document.addEventListener('DOMContentLoaded', () => document.querySelectorAll('[data-wizard]').forEach(w => _syncStepButtons(`#${w.closest('.tab-section').id}`)));
document.addEventListener('DOMContentLoaded', () => { _syncStepButtons('#tab-advisor'); _syncStepButtons('#tab-al-advisor'); });

// A student without a class 7 or 8 report can still check their O Level choice: skip straight to step 2.
function _olSkipGrades() {
    appState.wizardStep = 0;   // the step 1 → 2 check only runs when leaving step 1
    nextWizardStep(2);
}

function prevWizardStep(step) {
    nextWizardStep(step);
}

// ============================================================
// Advisor: History Grade Table
// ============================================================
const _gradeNorm = {'a+':'A*','a*':'A*','a':'A','b':'B','c':'C','d':'D','e':'E','f':'E','u':'E'};
function normaliseGrade(g) { return _gradeNorm[(g||'').trim().toLowerCase()] || g; }

// Every Cambridge grade table (O Level Advisor, A Level Advisor, University Checker) uses this one
// row: a subject, a grade from the same list, and a remove button. subjectCell is the subject control.
function _gradeOptionsHtml(grade) {
    return '<option value="">Choose</option>' + ['A*', 'A', 'B', 'C', 'D', 'E']
        .map(x => `<option value="${x}" ${x === grade ? 'selected' : ''}>${x}</option>`).join('');
}
function _appendGradeRow(tbodyId, subjectCell, grade, gradeClass = '') {
    const tr = document.createElement('tr');
    tr.innerHTML = `
        <td>${subjectCell}</td>
        <td><select class="${gradeClass}" aria-label="Grade">${_gradeOptionsHtml(grade)}</select></td>
        <td><button type="button" class="remove-row-btn" aria-label="Remove this subject" title="Remove this subject" onclick="this.closest('tr').remove()"><i data-lucide="trash-2"></i></button></td>`;
    document.getElementById(tbodyId).appendChild(tr);
    _nameGradeSelect(tr);
    lucide.createIcons();
    return tr;
}
// Each row's grade is named for its subject ("Grade for Physics"), so screen readers can tell the rows apart.
function _nameGradeSelect(tr) {
    const sel = tr.querySelector('td:nth-child(2) select');
    const subj = tr.querySelector('td:first-child input, td:first-child select');
    if (!sel || !subj) return;
    const name = subj.tagName === 'SELECT' ? subj.selectedOptions[0]?.textContent.trim() : subj.value.trim();
    sel.setAttribute('aria-label', name && !/^choose/i.test(name) ? `Grade for ${name}` : 'Grade');
}
document.addEventListener('change', e => { const tr = e.target.closest?.('.grade-table tr'); if (tr && e.target.closest('td:first-child')) _nameGradeSelect(tr); });
document.addEventListener('input', e => { const tr = e.target.closest?.('.grade-table tr'); if (tr && e.target.closest('td:first-child')) _nameGradeSelect(tr); });
function _subjectInputHtml(name, listId) {
    return `<input type="text" list="${listId}" placeholder="Type or choose a subject" aria-label="Subject" value="${_esc(name)}">`;
}

function addHistoryRow(subjectName = '', grade = '') {
    _appendGradeRow('history-grades-body', _subjectInputHtml(subjectName, 'dl-school-subjects'), normaliseGrade(grade));
}

document.getElementById('add-history-row-btn').addEventListener('click', () => addHistoryRow());

// Table starts empty — populated by transcript upload or manual Add Subject

// ============================================================
// Persistent Academic Profile — grades entered once, synced with the
// server, and reused across the O/A Level Advisors and University Checker
// instead of being retyped in every tab. Signed-out users get no profile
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
    hydrateHistoryTable('uc-grades-body', 'A');
    hydrateHistoryTable('history-grades-body', 'M');
    hydrateHistoryTable('al-history-grades-body', 'O');
    _prefillScholarshipsFromProfile();
    _scholarshipCountries();
    _loadQuestionAvailability();
}

function hydrateHistoryTable(tbodyId, level) {
    const tbody = document.getElementById(tbodyId);
    if (!tbody) return;
    // Don't clobber in-progress edits; rows nobody has filled in yet (the starting empty rows) can go.
    const untouched = [...tbody.querySelectorAll('tr')].every(tr => [...tr.querySelectorAll('input, select')].every(x => !x.value));
    if (tbody.children.length > 0 && !untouched) return;
    if (!appState.academicProfile || !appState.academicProfile.length) return;
    const rows = appState.academicProfile.filter(r => r.level === level);
    if (!rows.length) return;
    tbody.innerHTML = '';
    if (tbodyId === 'uc-grades-body') {
        rows.forEach(r => { if (r.subject_code) addUcRow(r.subject_code, r.grade); });
    } else if (tbodyId === 'history-grades-body') {
        rows.forEach(r => addHistoryRow(r.subject_name, r.grade));
    } else if (tbodyId === 'al-history-grades-body') {
        rows.forEach(r => addAlHistoryRow(r.subject_name, r.grade));
    }
}


// ── Paste a list of grades: every grade table takes a typed or copied list ──
// "Mathematics A", "Physics: B", "9709 A*", "Bangla A+" … one per line, or separated by commas
// or semicolons (a spreadsheet column pair pastes as "Subject<TAB>Grade" lines, which works too).
function _parseGradeList(text) {
    return String(text || '').split(/[\n;,]+/).map(line => {
        const t = line.replace(/\t+/g, ' ').replace(/^\s*[-•*\d]+[.)]\s+/, '').trim();
        const m = t.match(/^(.*?)[\s:=\-–]*\b(A\*|A\+|A-|[A-GU])\s*$/i);
        if (!m || !m[1].trim()) return null;
        const g = m[2].toUpperCase();
        return { subject: m[1].replace(/[\s:=\-–(]+$/, '').trim(), grade: g };
    }).filter(Boolean);
}
const _normSubject = t => String(t || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/\bmaths?\b/g, 'mathematics').replace(/[^a-z]/g, '');
function _fillGradeTable(table, entries) {
    const tbody = table.tBodies[0];
    const unplaced = [];
    let filled = 0;
    if (tbody.id === 'uc-grades-body') {
        const subs = appState.subjects.filter(s => s.level === 'A');
        entries.forEach(e => {
            const code = (e.subject.match(/\b\d{4}\b/) || [])[0];
            const key = _normSubject(e.subject.replace(/\b\d{4}\b/, ''));
            const s = subs.find(x => x.code === code) || subs.find(x => _normSubject(x.name) === key)
                || (key.length > 3 && subs.find(x => _normSubject(x.name).startsWith(key)));
            if (!s || !['A*', 'A', 'B', 'C', 'D', 'E'].includes(e.grade)) { unplaced.push(e.subject); return; }
            const row = [...tbody.rows].find(r => r.querySelector('.uc-code-sel')?.value === s.code)
                || [...tbody.rows].find(r => !r.querySelector('.uc-code-sel')?.value);
            if (row) { row.querySelector('.uc-code-sel').value = s.code; row.querySelector('.uc-grade-sel').value = e.grade; }
            else addUcRow(s.code, e.grade);
            filled++;
        });
    } else {
        const add = tbody.id === 'al-history-grades-body' ? addAlHistoryRow : addHistoryRow;
        entries.forEach(e => {
            const g = normaliseGrade(e.grade);
            if (!['A*', 'A', 'B', 'C', 'D', 'E'].includes(g)) { unplaced.push(e.subject); return; }
            const key = _normSubject(e.subject);
            const row = [...tbody.rows].find(r => _normSubject(r.querySelector('input')?.value) === key)
                || [...tbody.rows].find(r => !r.querySelector('input')?.value.trim());
            if (row) { row.querySelector('input').value = e.subject; row.querySelector('select').value = g; }
            else add(e.subject, g);
            filled++;
        });
    }
    return { filled, unplaced };
}
function _wirePasteGrades(table) {
    const host = table.closest('.history-table-container, .history-table-wrap, .bd-grade-table-wrap') || table;
    if (host.previousElementSibling?.classList.contains('paste-grades')) return;
    const id = `paste-${table.tBodies[0]?.id || Math.random().toString(36).slice(2)}`;
    const box = document.createElement('div');
    box.className = 'paste-grades';
    box.innerHTML = `
        <button type="button" class="btn-text-sm paste-grades__open" aria-expanded="false" aria-controls="${id}"><i data-lucide="clipboard-paste"></i> Paste a list of grades</button>
        <div class="paste-grades__panel" id="${id}" hidden>
            <label class="form-label" for="${id}-text">Your grades, one subject per line</label>
            <textarea id="${id}-text" rows="5" spellcheck="false" placeholder="Mathematics A&#10;Physics B&#10;Chemistry A*"></textarea>
            <p class="paste-grades__note" role="status"></p>
            <div class="paste-grades__actions">
                <button type="button" class="btn btn-primary btn-small" data-paste="fill">Fill the table</button>
                <button type="button" class="btn btn-small" data-paste="cancel">Close</button>
            </div>
        </div>`;
    host.parentNode.insertBefore(box, host);
    // An empty table says what to do instead of showing a bare header.
    if (!table.classList.contains('bd-grade-table')) {
        const empty = document.createElement('p');
        empty.className = 'grade-empty';
        empty.textContent = 'No subjects yet. Add one, upload your result sheet, or paste a list.';
        table.insertAdjacentElement('afterend', empty);
        const sync = () => { empty.hidden = table.tBodies[0].rows.length > 0; table.tHead.hidden = !empty.hidden; };
        new MutationObserver(sync).observe(table.tBodies[0], { childList: true });
        sync();
    }
    const open = box.querySelector('.paste-grades__open'), panel = box.querySelector('.paste-grades__panel');
    const area = box.querySelector('textarea'), note = box.querySelector('.paste-grades__note');
    const show = on => { panel.hidden = !on; open.setAttribute('aria-expanded', String(on)); if (on) area.focus(); else open.focus(); };
    open.addEventListener('click', () => show(panel.hidden));
    box.querySelector('[data-paste="cancel"]').addEventListener('click', () => show(false));
    box.querySelector('[data-paste="fill"]').addEventListener('click', () => {
        const entries = _parseGradeList(area.value);
        if (!entries.length) { note.textContent = 'Write a subject and its grade on each line, like "Mathematics A".'; return; }
        const { filled, unplaced } = _fillGradeTable(table, entries);
        note.textContent = unplaced.length
            ? `Filled ${filled} of ${entries.length}. Couldn't place: ${unplaced.join(', ')}. Add ${unplaced.length === 1 ? 'it' : 'them'} in the table.`
            : `Filled ${filled} subject${filled === 1 ? '' : 's'}. Check them in the table.`;
        _announce(note.textContent);
        if (!unplaced.length) { area.value = ''; }
    });
    lucide.createIcons();
}
document.querySelectorAll('table.grade-table').forEach(_wirePasteGrades);

async function persistAcademicProfile(level, records) {
    const auth = authLoad();
    if (!auth?.token) return;
    try {
        const res = await fetch(`${API_BASE}/api/profile/academic`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` },
            body: JSON.stringify({ level, records }),
        });
        if (res.ok) appState.academicProfile = (await res.json()).records;
    } catch { /* offline — grades still work locally this session, just not synced */ }
}

function _historyRowsToRecords(tbodyId, level) {
    const records = [];
    document.querySelectorAll(`#${tbodyId} tr`).forEach(row => {
        const input = row.querySelector('input[type="text"]');
        const select = row.querySelector('select');
        if (input && select && input.value.trim() && select.value) {
            records.push({ level, subject_name: input.value.trim(), grade: select.value });
        }
    });
    return records;
}

function _ucRowsToRecords() {
    const records = [];
    document.querySelectorAll('#uc-grades-body tr').forEach(row => {
        const codeSel = row.querySelector('.uc-code-sel');
        const gradeSel = row.querySelector('.uc-grade-sel');
        if (codeSel && gradeSel && codeSel.value && gradeSel.value) {
            const subj = appState.subjects.find(s => s.code === codeSel.value);
            records.push({ level: 'A', subject_name: subj ? subj.name : codeSel.value, subject_code: codeSel.value, grade: gradeSel.value });
        }
    });
    return records;
}

// ============================================================
// Subject Detail (overview sub-page, linked from subject names
// in the O Level and A Level Advisors)
// ============================================================
function showSubjectDetail(code) {
    const subj = appState.subjects.find(s => s.code === code);
    if (!subj) return;
    appState.subjectDetailReturnTab = appState.currentTab === 'subject-detail'
        ? (appState.subjectDetailReturnTab || 'home')
        : appState.currentTab;

    document.getElementById('subj-detail-name').textContent = subj.name;
    document.getElementById('subj-detail-code').textContent = `Code: ${subj.code}`;
    document.getElementById('subj-detail-level').textContent = subj.level === 'A' ? 'A Level' : 'O Level';
    document.getElementById('subj-detail-category').textContent = subj.category || '';
    document.getElementById('subj-detail-description').textContent =
        subj.description || 'No overview is available for this subject yet.';

    const metrics = [
        { label: 'Practical work', value: subj.practical_workload },
        { label: 'Reading and writing', value: subj.reading_writing_load },
        { label: 'Amount of content', value: subj.content_density },
    ];
    document.getElementById('subj-detail-metrics').innerHTML = metrics.map(m => `
        <div class="nat-row">
            <span class="nat-label">${m.label}</span>
            <div class="nat-bar-track"><div class="nat-bar-fill" style="width:${(m.value || 0) * 10}%"></div></div>
            <span class="nat-pct">${m.value ?? '—'}/10</span>
        </div>`).join('');

    const statsSection = document.getElementById('subj-detail-stats-section');
    const latest = (subj.stats || []).slice().sort((a, b) => b.year - a.year)[0];
    if (latest) {
        document.getElementById('subj-detail-stats').innerHTML = `
            <p style="font-size:.85rem;color:var(--text-secondary);line-height:1.7">
                ${latest.year} · ${_esc(latest.region)} —
                A*: <strong>${latest.grade_a_star_pct}%</strong> ·
                A: <strong>${latest.grade_a_pct}%</strong> ·
                B: <strong>${latest.grade_b_pct}%</strong> ·
                C: <strong>${latest.grade_c_pct}%</strong> ·
                D: <strong>${latest.grade_d_pct}%</strong> ·
                E: <strong>${latest.grade_e_pct}%</strong> ·
                Pass rate: <strong>${latest.pass_rate_pct}%</strong>
            </p>`;
        statsSection.style.display = '';
    } else {
        statsSection.style.display = 'none';
    }

    switchTab('subject-detail');
}

// Delegated click handler — subject-name links are injected dynamically in
// multiple places (O Level / A Level Advisor subject pickers), so a single
// document-level listener is simpler and more robust than per-render binding.
document.addEventListener('click', e => {
    const link = e.target.closest('.subject-name-link');
    if (link) {
        e.preventDefault();
        e.stopPropagation(); // don't let the click bubble to the wrapping <label> and toggle its checkbox
        showSubjectDetail(link.dataset.code);
        return;
    }
    // Official Cambridge syllabus link: let the browser open it (target="_blank"), just
    // don't let the click bubble to the wrapping <label> and toggle its checkbox.
    const cambridgeLink = e.target.closest('.cambridge-syllabus-link');
    if (cambridgeLink) {
        e.stopPropagation();
    }
});

document.getElementById('subject-detail-back-btn').addEventListener('click', () => {
    switchTab(appState.subjectDetailReturnTab || 'home');
});

// ============================================================
// Advisor: Populate Subject Checkboxes
// ============================================================
// Official Cambridge International syllabus page for every subject in the catalog —
// verified directly against cambridgeinternational.org's O Level and A Level subject
// listings (not guessed), keyed by our internal subject code.
const CAMBRIDGE_SYLLABUS_URLS = {
    // Cambridge O Level
    '7707': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-accounting-7707/',
    '3180': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-arabic-3180/',
    '6090': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-art-and-design-6090/',
    '7094': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-bangladesh-studies-7094/',
    '3204': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-bengali-3204/',
    '2035': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-biblical-studies-2035/',
    '5090': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-biology-5090/',
    '7115': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-business-studies-7115/',
    '5070': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-chemistry-5070/',
    '7100': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-commerce-7100/',
    '2210': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-computer-science-2210/',
    '2281': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-economics-2281/',
    '1123': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-english-language-1123/',
    '5014': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-environmental-management-5014/',
    '6130': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-fashion-and-textiles-6130/',
    '2069': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-global-perspectives-2069/',
    '2147': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-history-2147/',
    '2058': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-islamiyat-2058/',
    '2010': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-literature-in-english-2010/',
    '4037': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-mathematics-additional-4037/',
    '4024': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-mathematics-d-4024/',
    '2059': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-pakistan-studies-2059/',
    '5054': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-physics-5054/',
    '5129': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-science-combined-5129/',
    '3205': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-sinhala-3205/',
    '2251': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-sociology-2251/',
    '3226': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-tamil-3226/',
    '3247': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-urdu-first-language-3247/',
    '3248': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-urdu-second-language-3248/',
    '3015': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-o-level-french-3015/',
    // Cambridge International AS & A Level
    '9706': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-international-as-and-a-level-accounting-9706/',
    '9479': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-international-as-and-a-level-art-and-design-9479/',
    '9700': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-international-as-and-a-level-biology-9700/',
    '9609': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-international-as-and-a-level-business-9609/',
    '9701': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-international-as-and-a-level-chemistry-9701/',
    '9618': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-international-as-and-a-level-computer-science-9618/',
    '9708': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-international-as-and-a-level-economics-9708/',
    '9093': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-international-as-and-a-level-english-language-9093/',
    '9695': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-international-as-and-a-level-english-literature-9695/',
    '8028': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-international-as-level-french-language-8028/',
    '9231': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-international-as-and-a-level-mathematics-further-9231/',
    '9239': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-international-as-and-a-level-global-perspectives-and-research-9239/',
    '9489': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-international-as-and-a-level-history-9489/',
    '9084': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-international-as-and-a-level-law-9084/',
    '9709': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-international-as-and-a-level-mathematics-9709/',
    '9990': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-international-as-and-a-level-psychology-9990/',
    '9694': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-international-as-and-a-level-thinking-skills-9694/',
    '9702': 'https://www.cambridgeinternational.org/programmes-and-qualifications/cambridge-international-as-and-a-level-physics-9702/',
};

function _cambridgeLinkHtml(code) {
    const url = CAMBRIDGE_SYLLABUS_URLS[code];
    if (!url) return '';
    return `<a href="${url}" target="_blank" rel="noopener noreferrer" class="cambridge-syllabus-link" title="Cambridge syllabus page (opens in a new tab)" aria-label="Cambridge syllabus page for ${code} (opens in a new tab)"><i data-lucide="external-link"></i></a>`;
}

function _fillSubjectLists() {
    const make = (id, names) => {
        let dl = document.getElementById(id);
        if (!dl) { dl = document.createElement('datalist'); dl.id = id; document.body.appendChild(dl); }
        dl.innerHTML = [...new Set(names)].map(n => `<option value="${_esc(n)}"></option>`).join('');
    };
    const oNames = appState.subjects.filter(s => s.level === 'O').map(s => s.name);
    make('dl-olevel-subjects', oNames);
    make('dl-school-subjects', ['Bangla', 'English', 'Mathematics', 'Science', 'Physics', 'Chemistry', 'Biology',
        'History', 'Geography', 'Religious Studies', 'ICT', 'Computer Science', 'Art', ...oNames]);
}

// Step 4 starts with the subjects from step 1 ticked, so a student doesn't pick the same subjects twice.
let _advisorPicksTouched = false;
function _tickSubjectsFromGrades() {
    if (_advisorPicksTouched) return;
    const norm = t => (t || '').toLowerCase().replace(/[^a-z]/g, '');
    const had = new Set([...document.querySelectorAll('#history-grades-body tr input')].map(i => norm(i.value)).filter(Boolean));
    if (!had.size) return;
    document.querySelectorAll('#elective-subjects-list label').forEach(l => {
        const cb = l.querySelector('input');
        const name = norm(l.querySelector('span')?.firstChild?.textContent);
        if (name && had.has(name)) cb.checked = true;
    });
}
document.addEventListener('change', e => {
    if (e.target.closest?.('#core-subjects-list, #elective-subjects-list')) _advisorPicksTouched = true;
});

// The phone icon strip shows a short name under each icon, so no name is cut off.
const _NAV_SHORT = { home: 'Today', subjects: 'Subjects', work: 'Work', progress: 'Progress', students: 'Students', focus: 'Focus', learning: 'Learn', dashboard: 'Analytics', advisor: 'O Level', 'al-advisor': 'A Level', diagnostics: 'Scripted',
    'notes-quiz': 'Notes', 'past-papers': 'Papers', mocktests: 'Tests',
    'uni-checker': 'Universities', scholarships: 'Scholarships', admin: 'Admin' };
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

// Step 4 shows the subjects already ticked plus a few more; the rest wait behind "Show all", and the
// find box searches every one of them.
const _ELECTIVES_SHOWN = 8;
function _compactElectives() {
    const list = document.getElementById('elective-subjects-list');
    if (!list) return;
    const labels = [...list.querySelectorAll(':scope > label')];
    labels.sort((a, b) => Number(b.querySelector('input').checked) - Number(a.querySelector('input').checked));
    labels.forEach(l => list.appendChild(l));
    let tools = document.getElementById('elective-tools');
    if (!tools) {
        tools = document.createElement('div');
        tools.id = 'elective-tools';
        tools.className = 'elective-tools';
        tools.innerHTML = `<label class="sr-only" for="elective-find">Find a subject</label>
            <input type="search" id="elective-find" class="elective-find" placeholder="Find a subject" autocomplete="off">
            <button type="button" class="btn-text-sm" id="elective-all-btn" aria-expanded="false" aria-controls="elective-subjects-list"></button>`;
        list.parentNode.insertBefore(tools, list);
        tools.querySelector('#elective-find').addEventListener('input', _filterElectives);
        tools.querySelector('#elective-all-btn').addEventListener('click', e => {
            const open = e.currentTarget.getAttribute('aria-expanded') !== 'true';
            e.currentTarget.setAttribute('aria-expanded', String(open));
            _filterElectives();
        });
    }
    _filterElectives();
}
function _filterElectives() {
    const list = document.getElementById('elective-subjects-list');
    const q = (document.getElementById('elective-find')?.value || '').trim().toLowerCase();
    const allBtn = document.getElementById('elective-all-btn');
    const all = allBtn?.getAttribute('aria-expanded') === 'true';
    const labels = [...list.querySelectorAll(':scope > label')];
    const ticked = labels.filter(l => l.querySelector('input').checked).length;
    const limit = Math.max(_ELECTIVES_SHOWN, ticked);
    labels.forEach((l, i) => {
        const text = l.textContent.toLowerCase();
        l.hidden = q ? !text.includes(q) : (!all && i >= limit && !l.querySelector('input').checked);
    });
    if (allBtn) {
        allBtn.hidden = !!q || labels.length <= limit;
        allBtn.textContent = all ? 'Show fewer' : `Show all ${labels.length} subjects`;
    }
}

function populateAdvisorSubjects() {
    _fillSubjectLists();
    const coreContainer = document.getElementById('core-subjects-list');
    const electiveContainer = document.getElementById('elective-subjects-list');
    coreContainer.innerHTML = '';
    electiveContainer.innerHTML = '';

    const coreCodes = ['1123', '4024', '3204'];

    appState.subjects.filter(s => s.level === 'O').forEach(s => {
        const isCore = coreCodes.includes(s.code);
        const container = isCore ? coreContainer : electiveContainer;
        const label = document.createElement('label');
        label.innerHTML = `
            <input type="checkbox" value="${s.code}" ${isCore ? 'checked' : ''}>
            <span>${_esc(s.name)} <span class="subject-code">${s.code}</span></span><span class="subject-actions"><button type="button" class="subject-name-link subject-info-btn" data-code="${s.code}" aria-label="About ${_esc(s.name)}" title="About this subject"><i data-lucide="info"></i></button>${_cambridgeLinkHtml(s.code)}</span>
        `;
        container.appendChild(label);
    });
    lucide.createIcons();
}

// ============================================================
// Advisor: Interest Slider Binding
// ============================================================
// Each interest slider is named by its card title and says its value in words ("Leaning to essays and debate"),
// on screen and to screen readers, instead of a bare 1 to 5.
function _sliderWords(el) {
    const card = el.closest('.slider-card');
    if (!card) return;
    const title = card.querySelector('.slider-info span');
    const [lo, hi] = [...card.querySelectorAll('.slider-labels span')].map(x => x.textContent.trim());
    const v = Number(el.value);
    const word = v <= 1 ? lo : v >= 5 ? hi : v === 3 ? 'In between' : `Leaning to ${(v < 3 ? lo : hi).charAt(0).toLowerCase()}${(v < 3 ? lo : hi).slice(1)}`;
    if (title) { if (!title.id) title.id = el.id + '-name'; el.setAttribute('aria-labelledby', title.id); }
    el.setAttribute('aria-valuetext', `${v} of 5: ${word}`);
    const out = card.querySelector('.slider-value');
    if (out) { out.textContent = word; out.setAttribute('aria-hidden', 'true'); }
}
document.querySelectorAll('.slider-card .styled-range').forEach(_sliderWords);

const sliderMap = [
    { slider: 'interest-theo-prac', display: 'val-theo-prac' },
    { slider: 'interest-math', display: 'val-math' },
    { slider: 'interest-humanities', display: 'val-humanities' },
    { slider: 'interest-languages', display: 'val-languages' },
    { slider: 'interest-business', display: 'val-business' },
];

sliderMap.forEach(({ slider, display }) => {
    const el = document.getElementById(slider);
    const valEl = document.getElementById(display);
    if (el && valEl) {
        el.addEventListener('input', () => _sliderWords(el));
    }
});

// ============================================================
// Advisor: Generate Recommendation
// ============================================================
document.getElementById('generate-recommendation-btn').addEventListener('click', async () => {
    const btn = document.getElementById('generate-recommendation-btn');
    btn.innerHTML = '<span class="loader"></span> Checking…';
    btn.disabled = true;

    // Collect history
    const historyRows = document.querySelectorAll('#history-grades-body tr');
    const middleSchoolHistory = {};
    historyRows.forEach(row => {
        const subject = row.querySelector('input').value.trim();
        const grade = row.querySelector('select').value;
        if (subject && grade) middleSchoolHistory[subject] = grade;
    });

    // Collect interests
    const interests = {
        theoretical_vs_practical: parseFloat(document.getElementById('interest-theo-prac').value),
        computation_focus: parseFloat(document.getElementById('interest-math').value),
        humanities_focus: parseFloat(document.getElementById('interest-humanities').value),
        languages_focus: parseFloat(document.getElementById('interest-languages').value),
        business_focus: parseFloat(document.getElementById('interest-business').value),
    };

    // Collect career and country
    const careerTrack = document.getElementById('adv-career').value;
    const destinationCountry = document.getElementById('adv-country').value;

    // Collect selected subjects
    const selectedSubjects = [];
    document.querySelectorAll('#core-subjects-list input:checked, #elective-subjects-list input:checked').forEach(cb => {
        selectedSubjects.push(cb.value);
    });

    if (selectedSubjects.length < 3) {
        showFieldError(btn, 'Pick at least 3 subjects for the report.');
        btn.innerHTML = '<span>Check my subjects</span>';
        btn.disabled = false;
        lucide.createIcons();
        return;
    }

    const payload = {
        middle_school_history: middleSchoolHistory,
        interests: interests,
        career_track: careerTrack,
        destination_country: destinationCountry,
        selected_subjects: selectedSubjects,
    };

    let result = await apiFetch('/api/recommend', {
        method: 'POST',
        body: JSON.stringify(payload),
    });

    // Fallback calculation if API fails (not after the daily limit: that message stands on its own)
    if (!result && _apiFailureShown) {
        btn.innerHTML = '<span>Check my subjects</span>';
        btn.disabled = false;
        lucide.createIcons();
        return;
    }
    if (!result) {
        result = calculateRecommendationLocally(payload);
    }

    _overviewCache = null;
    renderRecommendationResults(result);
    saveAcademicProfile(middleSchoolHistory, careerTrack, destinationCountry, 'O Level Advisor');
    persistAcademicProfile('M', _historyRowsToRecords('history-grades-body', 'M'));

    btn.innerHTML = '<span>Check my subjects</span>';
    btn.disabled = false;
    lucide.createIcons();
});

// ============================================================
// Fallback Local Recommendation Calculator
// ============================================================
function calculateRecommendationLocally(payload) {
    const selectedSubs = appState.subjects.filter(s => payload.selected_subjects.includes(s.code));
    const n = selectedSubs.length || 1;

    const pLoad = selectedSubs.reduce((s, x) => s + x.practical_workload, 0) / n;
    const rwLoad = selectedSubs.reduce((s, x) => s + x.reading_writing_load, 0) / n;
    const cDensity = selectedSubs.reduce((s, x) => s + x.content_density, 0) / n;
    const stressVal = (pLoad + rwLoad + cDensity) / 3.0;

    let stressLevel = 'Low';
    if (stressVal > 8.5) stressLevel = 'Critical';
    else if (stressVal > 6.5) stressLevel = 'High';
    else if (stressVal > 4.0) stressLevel = 'Medium';

    // Basic compatibility
    let compat = 70;
    const career = payload.career_track.toLowerCase();
    const codes = new Set(payload.selected_subjects);

    if (career === 'engineering') {
        if (!codes.has('4024')) compat -= 15;
        if (!codes.has('5054')) compat -= 15;
        if (codes.has('4037')) compat += 10;
    } else if (career === 'medicine') {
        if (!codes.has('5090')) compat -= 15;
        if (!codes.has('5070')) compat -= 15;
    } else if (career === 'computer science') {
        if (codes.has('2210')) compat += 10;
        if (codes.has('4037')) compat += 10;
    }
    compat = Math.max(0, Math.min(100, compat));

    // Prerequisite alerts
    const alerts = [];
    if (codes.has('4037') && career === 'engineering') {
        // Accept any history entry that mentions "math" in some form (e.g. a transcript entry
        // simply named "Mathematics"), not just the exact syllabus name "Mathematics D".
        const mathKey = Object.keys(payload.middle_school_history || {}).find(k => k.toLowerCase().includes('math'));
        const mathGrade = mathKey ? payload.middle_school_history[mathKey] : '';
        const gradeVal = { 'A*': 6, 'A': 5, 'B': 4, 'C': 3, 'D': 2, 'E': 1 }[mathGrade] || 0;
        if (gradeVal < 4) {
            alerts.push({
                subject_code: '4037', subject_name: 'Additional Mathematics',
                rule_type: 'warning',
                message: mathGrade ? `Your Mathematics grade (${mathGrade}) is below the B most schools ask for before Additional Mathematics.` : 'Most schools ask for a B or better in Mathematics before Additional Mathematics.'
            });
        }
    }
    if (career === 'engineering' && !codes.has('4037')) {
        alerts.push({
            subject_code: '4037', subject_name: 'Additional Mathematics',
            rule_type: 'warning',
            message: 'Additional Mathematics (4037) is strongly recommended for Engineering university tracks.'
        });
    }
    if (career === 'medicine' && !codes.has('5090')) {
        alerts.push({
            subject_code: '5090', subject_name: 'Biology',
            rule_type: 'warning',
            message: 'Biology (5090) is required for most pre-medical university admissions.'
        });
    }

    if (alerts.length === 0) {
        alerts.push({
            subject_code: '-', subject_name: '-',
            rule_type: 'success',
            message: 'Your subjects include everything these courses usually ask for.'
        });
    }

    // Equivalence (Bangladesh / Global)
    const country = payload.destination_country;
    let equiv;
    if (country === 'Bangladesh') {
        const missing = [];
        if (!codes.has('1123')) missing.push('English Language (1123)');
        if (!codes.has('4024')) missing.push('Mathematics D (4024)');

        const more = 5 - selectedSubs.length - missing.length;
        if (more > 0) missing.push(`${more} more subject${more > 1 ? 's' : ''}`);
        equiv = {
            country: 'Bangladesh',
            is_eligible: missing.length === 0,
            missing_mandatory: missing,
            mandatory_count_satisfied: selectedSubs.length,
            mandatory_count_required: 5,
            message: 'Five O Level passes including English and Mathematics count as SSC-equivalent in Bangladesh.'
                + (missing.length ? ` You have chosen ${selectedSubs.length}.` : ''),
        };
    } else {
        const missing = [];
        if (!codes.has('1123')) missing.push('English Language');
        if (!codes.has('4024')) missing.push('Mathematics D');
        equiv = {
            country: 'Global Standard',
            is_eligible: missing.length === 0 && selectedSubs.length >= 5,
            missing_mandatory: missing,
            mandatory_count_satisfied: selectedSubs.length,
            mandatory_count_required: 5,
            message: missing.length === 0 ? 'Eligible for standard international equivalence.' : `Still needed: ${missing.join(', ')}.`,
        };
    }

    // Pathways
    // Cambridge sets no O Level prerequisite for an A Level; these are what most schools ask for first.
    const unlocked = [], locked = [];
    [['4024', 'Mathematics', 'Mathematics'], ['4037', 'Further Mathematics', 'Additional Mathematics'], ['5054', 'Physics', 'Physics'],
     ['5070', 'Chemistry', 'Chemistry'], ['5090', 'Biology', 'Biology']].forEach(([code, al, ol]) => {
        if (codes.has(code)) unlocked.push(`A Level ${al}`);
        else locked.push({ a_level: `A Level ${al}`, reason: `Most schools ask for O Level ${ol} first.` });
    });
    unlocked.push('A Level English Language', 'A Level Computer Science', 'A Level Economics', 'A Level Accounting');   // open to anyone

    let careerStatus = 'Eligible';
    if (career === 'medicine' && (!codes.has('5070') || !codes.has('5090'))) careerStatus = 'Blocked';
    if (career === 'engineering' && (!codes.has('4024') || !codes.has('5054'))) careerStatus = 'Blocked';

    const subNames = selectedSubs.map(s => s.name).join(', ');
    const plan = /^general/i.test(payload.career_track || '') ? 'a general plan, with no particular degree chosen' : `your ${payload.career_track} plan`;
    let explanation = `From your grades and interests, ${subNames} fit${selectedSubs.length === 1 ? 's' : ''} ${plan} ${compat >= 75 ? 'strongly' : compat >= 50 ? 'reasonably well' : 'less well'}. `;
    if (stressLevel === 'High' || stressLevel === 'Critical') {
        explanation += 'The workload is on the heavy side, so a steady revision plan will help.';
    } else {
        explanation += 'The workload is balanced, with a healthy mix of practical and written subjects.';
    }

    return {
        compatibility_score: compat,
        stress_index: parseFloat(stressVal.toFixed(1)),
        stress_level: stressLevel,
        stress_breakdown: { practical_workload: parseFloat(pLoad.toFixed(1)), reading_writing_load: parseFloat(rwLoad.toFixed(1)), content_density: parseFloat(cDensity.toFixed(1)) },
        prerequisite_alerts: alerts,
        equivalence_results: equiv,
        pathways_map: { unlocked_a_levels: unlocked, locked_a_levels: locked, career_status: careerStatus },
        ai_explanation: explanation,
    };
}

// Shared by the O Level and A Level compatibility gauges — green/amber/red,
// matching the same 75 / 50 tier boundaries already used for the score badge.
// Fit and workload are advice, not grades: no red, and words a 15-year-old can read calmly.
function _compatibilityColor(score) {
    if (score >= 75) return 'var(--accent-primary)';
    if (score >= 50) return 'var(--text-secondary)';
    return 'var(--text-muted)';
}
// Subject codes in brackets ("Requires O Level Physics (5054).") read as plain words.
function _plainCodes(t) { return _levelWords(t).replace(/\s*\((?:\d{4})\)/g, '').replace(/\s+([.,;])/g, '$1'); }
// Equivalence, calmly: where the student stands and what to add, without red or a verdict.
function _equivHtml(eq) {
    const where = String(eq.country || '').replace(/\s*\(.*?\)\s*/g, ' ').trim();
    const missing = (eq.missing_mandatory || []).map(_plainCodes);
    // The list below names what's missing, so the message doesn't repeat it.
    const msg = _plainCodes(eq.message || '').replace(/^Equivalence warning:\s*/i, '')
        .replace(/\s*Also missing:.*$/i, '')
        .replace(/missing subject\(s\) required for an? (.+?) track\s*—.*$/i, 'a $1 track needs a few more subjects.');
    return `<div class="equiv-status ${eq.is_eligible ? 'eligible' : 'not-yet'}">
            <i data-lucide="${eq.is_eligible ? 'check-circle' : 'list-plus'}"></i>
            <div class="equiv-details">
                <strong>${_esc(/^(Global Standard|International)/.test(where) ? 'International' : where)}: ${eq.is_eligible ? 'your subjects qualify' : 'not yet'}</strong>
                <p>${_esc(msg.charAt(0).toUpperCase() + msg.slice(1))}</p>
            </div>
        </div>
        ${missing.length ? `<p class="equiv-add">To qualify, add:</p><ul class="missing-list">${missing.map(m => `<li>${_esc(m)}</li>`).join('')}</ul>` : ''}`;
}
// "A-Level Physics (9702)" from older saved results reads "A Level Physics".
function _levelWords(t) { return String(t || '').replace(/\b([AO])-Level\b/g, '$1 Level').replace(/^(A Level [A-Za-z ]+?) \(\d{4}\)$/, '$1'); }

function _alertsHeading(container, alerts) {
    const h = container?.closest('.glass-card')?.querySelector('h3');
    if (!h) return;
    const needs = (alerts || []).some(a => a.rule_type !== 'success');
    h.innerHTML = `<i data-lucide="${needs ? 'list-plus' : 'check-circle'}"></i> ${needs ? 'Subjects you may also need' : 'Nothing else you need'}`;
}

const _WORKLOAD_WORDS = { Low: 'Light', Medium: 'Moderate', High: 'Demanding', Critical: 'Heavy' };
function _workloadLabel(level) { return _WORKLOAD_WORDS[level] || level || ''; }
// The fit line says what the result actually contains: it only points at "Subjects you may also need" when that
// card lists something.
function _fitWords(score, hasNotes) {
    if (score >= 75) return ['badge badge-success', 'A strong fit for the path you chose.'];
    if (score >= 50) return ['badge badge-info', hasNotes
        ? 'A reasonable fit. "Subjects you may also need" lists what would make it stronger.'
        : 'A reasonable fit for the path you chose.'];
    return ['badge badge-warning', hasNotes
        ? 'A weaker fit for this path. "Subjects you may also need" lists what would help.'
        : 'A weaker fit for this path. A different mix of subjects may suit it better.'];
}
// Fit is a word, not a dial: the score is Arrow's estimate, so its number sits behind "Why".
const _fitWord = score => score >= 75 ? 'Strong fit' : score >= 50 ? 'Reasonable fit' : 'Weaker fit';
// The career comes first: subjects that close the chosen career are never called a fit for it.
const _blocksCareer = r => r?.pathways_map?.career_status === 'Blocked';
const _fitWordFor = r => _blocksCareer(r) ? 'Misses what your path needs' : _fitWord(r?.compatibility_score ?? 0);
function _showFitWord(valueId, score, result) {
    const el = document.getElementById(valueId);
    if (!el) return;
    el.textContent = _fitWordFor(result || { compatibility_score: score });
    el.style.color = '';
    const card = el.closest('.glass-card');
    let why = card.querySelector('.fit-why');
    if (!why) { why = document.createElement('details'); why.className = 'fit-why'; card.appendChild(why); }
    why.innerHTML = `<summary>Why</summary><p>Arrow scores the fit ${Math.round(score)} out of 100 from how well your subjects and grades match what this path usually asks for. It's an estimate to guide you, not a measurement.</p>`;
}
// Workload: the word is the answer; the estimate out of 10 sits behind "Why", like the fit's score.
function _showWorkloadWhy(valueId, stress) {
    const card = document.getElementById(valueId)?.closest('.glass-card');
    if (!card) return;
    let why = card.querySelector('.fit-why');
    if (!why) { why = document.createElement('details'); why.className = 'fit-why'; card.appendChild(why); }
    why.innerHTML = `<summary>Why</summary><p>Arrow estimates the workload at ${Number(stress).toFixed(1)} out of 10 from how much practical work, reading and content these subjects carry. The bars show each part.</p>`;
}
const _hasAlertNotes = alerts => (alerts || []).some(a => a.rule_type !== 'success');

// The answer first: which doors these subjects keep open, and the nearest closed one with what it needs.
function _advisorVerdict(result, career) {
    const open = _sortForCareer((result.pathways_map?.unlocked_a_levels || []).map(_levelWords), career)
        .filter(x => !/General Studies/.test(x));
    const closed = _sortForCareer(result.pathways_map?.locked_a_levels || [], career, x => _levelWords(x.a_level));
    const list = a => a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;
    const missing = result.pathways_map?.career_missing || [];
    const named = career && !/^general/i.test(career);
    let s = _blocksCareer(result)
        ? `These subjects leave out what ${named ? career : 'the path you chose'} asks for: ${missing.length ? list(missing) : 'subjects you haven\'t picked'}. Adding ${missing.length > 1 ? 'them' : 'it'} keeps it open. `
        : named ? `These subjects keep ${career} open. ` : '';
    s += open.length ? `They keep ${list(open.slice(0, 3))} open.` : 'They open few of the usual routes.';
    if (closed.length) {
        const why = _plainCodes(closed[0].reason).replace(/\.$/, '');
        s += /^Most schools/.test(why)
            ? ` For ${_levelWords(closed[0].a_level)}, ${why.charAt(0).toLowerCase() + why.slice(1)}.`
            : ` ${_levelWords(closed[0].a_level)} would need ${why.replace(/^(Requires|Needs)\s+/i, '')}.`;
    }
    return s;
}
function _showVerdict(panelId, text) {
    const panel = document.getElementById(panelId);
    let v = panel.querySelector('.adv-verdict');
    if (!v) {
        v = document.createElement('div');
        v.className = 'adv-verdict';
        panel.querySelector('.section-title').insertAdjacentElement('afterend', v);
    }
    v.innerHTML = `<p class="adv-verdict__answer">${_esc(text)}</p><p class="adv-verdict__note">Advice from published requirements, not a guarantee. Check with your school and the universities you're aiming for.</p>`;
}

// "Open to you" starts with what the chosen career needs, so the first item is the useful one.
const _CAREER_FIRST = {
    Engineering: ['Mathematics', 'Further Mathematics', 'Physics', 'Chemistry', 'Engineering'],
    Medicine: ['Biology', 'Chemistry', 'Medicine', 'Physics', 'Mathematics'],
    'Computer Science': ['Computer Science', 'Mathematics', 'Further Mathematics', 'Physics'],
    Business: ['Economics', 'Accounting', 'Business', 'Mathematics'],
    Law: ['English', 'Law', 'History', 'Economics'],
};
function _sortForCareer(items, career, nameOf = x => x) {
    const keys = _CAREER_FIRST[career] || [];
    const rank = x => { const i = keys.findIndex(k => nameOf(x).includes(k)); return i === -1 ? keys.length + (/General Studies/.test(nameOf(x)) ? 1 : 0) : i; };
    return [...items].sort((a, b) => rank(a) - rank(b));
}

// ============================================================
// Render Recommendation Results
function renderRecommendationResults(result) {
    const panel = document.getElementById('advisor-results-panel');
    panel.classList.add('visible');
    nextWizardStep(5);
    _showDownloadButton('advisor-share-container', 'recommendation', result);

    // Compatibility gauge
    const score = result.compatibility_score;
    const gaugeColor = _compatibilityColor(score);
    _showFitWord('gauge-score-value', score, result);
    document.getElementById('circle-progress').setAttribute('stroke-dasharray', `${score}, 100`);
    document.getElementById('circle-progress').style.stroke = gaugeColor;
    const [fitClass, fitText] = _blocksCareer(result) ? ['badge', 'These subjects leave out what the path you chose needs: see the first line above.'] : _fitWords(score, _hasAlertNotes(result.prerequisite_alerts));
    _showVerdict('advisor-results-panel', _advisorVerdict(result, document.getElementById('adv-career')?.value));
    document.getElementById('compatibility-description').textContent = fitText;

    // Stress index
    const stress = result.stress_index;
    const stressLevel = result.stress_level.toLowerCase();
    document.getElementById('stress-index-value').textContent = _workloadLabel(result.stress_level);
    document.getElementById('stress-bar-fill').style.width = `${(stress / 10) * 100}%`;
    
    const stressBadge = document.getElementById('stress-level-label');
    stressBadge.style.display = 'none';   // the word is now the card's value
    _showWorkloadWhy('stress-index-value', stress);

    // Breakdown bars
    const bd = result.stress_breakdown;
    document.getElementById('breakdown-practical').style.width = `${(bd.practical_workload / 10) * 100}%`;
    document.getElementById('breakdown-reading').style.width = `${(bd.reading_writing_load / 10) * 100}%`;
    document.getElementById('breakdown-density').style.width = `${(bd.content_density / 10) * 100}%`;

    // Prerequisite alerts
    const alertsContainer = document.getElementById('prereq-alerts-container');
    alertsContainer.innerHTML = '';
    _alertsHeading(alertsContainer, result.prerequisite_alerts);
    result.prerequisite_alerts.forEach(alert => {
        const iconName = alert.rule_type === 'success' ? 'check-circle' : 'plus-circle';
        const div = document.createElement('div');
        div.className = `alert-item ${alert.rule_type}`;
        div.innerHTML = `<i data-lucide="${iconName}"></i><span>${alert.message}</span>`;
        alertsContainer.appendChild(div);
    });

    // Equivalence
    const equivBlock = document.getElementById('equivalence-status-block');
    const eq = result.equivalence_results;
    equivBlock.innerHTML = _equivHtml(eq);

    // Pathways
    const unlockedList = document.getElementById('unlocked-pathways-list');
    const lockedList = document.getElementById('locked-pathways-list');
    unlockedList.innerHTML = '';
    lockedList.innerHTML = '';

    _sortForCareer(result.pathways_map.unlocked_a_levels, document.getElementById('adv-career')?.value).forEach(al => {
        const li = document.createElement('li');
        li.textContent = _levelWords(al);
        unlockedList.appendChild(li);
    });

    result.pathways_map.locked_a_levels.forEach(al => {
        const li = document.createElement('li');
        li.innerHTML = `${_esc(_levelWords(al.a_level))}<span class="reason">${_esc(_plainCodes(al.reason))}</span>`;
        lockedList.appendChild(li);
    });

    // AI Explanation
    document.getElementById('ai-explanation-text').textContent = result.ai_explanation;

    // Scroll to results
    panel.scrollIntoView({ behavior: _smooth(), block: 'start' });
    lucide.createIcons();
}

// ============================================================
// File Upload: Transcript
// ============================================================
const transcriptDropzone = document.getElementById('transcript-dropzone');
const transcriptFileInput = document.getElementById('transcript-file-input');

transcriptDropzone.addEventListener('click', () => transcriptFileInput.click());
transcriptDropzone.addEventListener('dragover', e => { e.preventDefault(); transcriptDropzone.classList.add('drag-over'); });
transcriptDropzone.addEventListener('dragleave', () => transcriptDropzone.classList.remove('drag-over'));
transcriptDropzone.addEventListener('drop', e => {
    e.preventDefault();
    transcriptDropzone.classList.remove('drag-over');
    if (e.dataTransfer.files.length) handleTranscriptFile(e.dataTransfer.files[0]);
});
transcriptFileInput.addEventListener('change', () => {
    if (transcriptFileInput.files.length) handleTranscriptFile(transcriptFileInput.files[0]);
});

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

async function handleTranscriptFile(file) {
    if (_rejectIfTooLarge(file)) return;
    appState.selectedHistoryFile = file;
    const infoEl = document.getElementById('transcript-file-info');
    const fallbackEl = document.getElementById('transcript-ocr-fallback');
    fallbackEl.style.display = 'none';
    infoEl.textContent = `Uploading: ${file.name} — extracting grades...`;

    const result = await apiUpload('/api/parser/transcript', file, {}, true);
    resourceStore('transcript', file.name);
    activityLog('transcript_upload', file.name);

    if (result && result.ocr_fallback) {
        infoEl.innerHTML = `<span style="color:var(--warn-ink);">&#9888; AI analysis unavailable — showing extracted text below.</span>`;
        _renderOcrFallback('transcript-ocr-fallback', result.raw_text);
        return;
    }

    if (result && result.parsed_subjects) {
        const subjects = result.parsed_subjects;
        const count = Object.keys(subjects).length;
        const isSimulated = result.confidence === 0;

        // Auto-fill history table
        const tbody = document.getElementById('history-grades-body');
        tbody.innerHTML = '';
        for (const [subject, grade] of Object.entries(subjects)) {
            addHistoryRow(subject, grade);
        }

        if (isSimulated) {
            infoEl.innerHTML = `<span style="color:var(--warn-ink);">&#9888; Arrow couldn't read the sheet just now, so these ${count} grades are examples, not yours. Change them to your own grades.</span>`;
        } else {
            infoEl.innerHTML = `<span style="color:var(--ok-ink);">&#10003; Extracted ${count} subjects from ${file.name} (confidence: ${(result.confidence * 100).toFixed(0)}%)</span>`;
        }
    } else {
        infoEl.innerHTML = `<span style="color:var(--danger-ink);">&#10007; Could not extract grades. Please fill in manually.</span>`;
    }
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
      student_answer: 'Weight and air resistance are balanced so it falls at a steady speed.',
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
// The AI notice: one line under every AI output, with "How this works" for that feature's rule.
const _AI_RULES = {
    chat: ['The chat assistant', 'Arrow AI answers from what it learned in training and from the picture or paper you share. It doesn\'t look anything up, and it can sound sure when it is wrong. For marks, use the mark scheme; for anything about your exams or school, ask your teacher.'],
    scripted: ['How Scripted marks', 'Scripted reads your photo, then compares each answer with the mark scheme (the paper\'s own when you came from Past Papers). It gives a mark only when the paper or mark scheme shows the total; otherwise it lists the points you made and missed. Handwriting it misreads leads to wrong feedback, so check each point against the mark scheme.'],
    notes: ['How Notes → Questions works', 'The questions are written from the text Arrow reads in your photos, so they are only as good as that reading. Short answers are marked by comparing yours with the model answer, which can miss a correct answer worded differently.'],
    marking: ['How written answers are marked', 'Multiple-choice answers are marked exactly against the key. Written answers are marked by AI against the model answer and the marks for the question, and it can be too strict or too generous. Compare yours with the model answer shown under each question.'],
    weakness: ['How the weak-topic test is made', 'Arrow picks the topics where you scored under 70% across at least 5 answers, then AI writes new questions on them. The topics come from your results; the questions and their answers are written by AI, so check any answer that looks wrong.'],
    plan: ['How today\'s plan is made', 'Arrow ranks what to study in code: overdue and due-soon work, near exams, your weak topics and the subjects you have spent least time on. AI then arranges the top items into blocks for the time you have. Arrow checks the plan only uses items from your list; if the AI fails, Arrow builds the plan itself.'],
    commentary: ['How the commentary is written', 'AI reads the grades saved to your profile and writes a short comment on them. It sees only those grades, not your school, your effort or how the exams went.'],
};
function _aiNotice(feature) {
    return `<p class="ai-notice"><i data-lucide="info" aria-hidden="true"></i><span>Arrow's AI can make mistakes. Check anything important against the mark scheme or with your teacher. <button type="button" class="btn-text-sm" data-ai-how="${feature}">How this works</button></span></p>`;
}
document.addEventListener('click', e => {
    const b = e.target.closest('[data-ai-how]');
    if (!b) return;
    const [title, text] = _AI_RULES[b.dataset.aiHow] || _AI_RULES.chat;
    showNoticeModal(text, title);
});
const _SCRIPTED_CAUTION = _aiNotice('scripted');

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
    block.innerHTML = _aiNotice('notes') + questions.map((q, i) => {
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

// ============================================================
// A Level Advisor
// ============================================================

// ── Subject lists ──
function populateAlAdvisorSubjects() {
    const career = document.getElementById('al-adv-career').value.toLowerCase();
    const coreContainer = document.getElementById('al-core-subjects-list');
    const electiveContainer = document.getElementById('al-elective-subjects-list');
    coreContainer.innerHTML = '';
    electiveContainer.innerHTML = '';

    const careerCoreMap = {
        'engineering':      ['9709','9702','9701','9231'],
        'medicine':         ['9700','9701','9702','9990'],
        'computer science': ['9709','9618','9231','9708'],
        'business':         ['9708','9609','9706','9709'],
        'law':              ['9084','9093','9695','9489'],
        'general':          ['9709','9093','9708','9700'],
    };
    // With no career chosen, suggest the A Levels that follow the student's A* and A O Levels, nothing else.
    // With a career, suggest what that career asks for. Either way the heading says where the ticks came from.
    const O_TO_A = { mathematics: '9709', 'additional mathematics': '9231', physics: '9702', chemistry: '9701', biology: '9700',
        'computer science': '9618', economics: '9708', accounting: '9706', 'business studies': '9609', business: '9609',
        'english language': '9093', english: '9093', 'literature in english': '9695', history: '9489', sociology: '9699' };
    let coreCodes, why;
    if (career === 'general' || !careerCoreMap[career]) {
        const strong = [...document.querySelectorAll('#al-history-grades-body tr')]
            .map(r => [String(r.querySelector('input')?.value || '').trim().toLowerCase().replace(/\s+d$/, ''), r.querySelector('select')?.value])
            .filter(([n, g]) => n && (g === 'A*' || g === 'A'))
            .map(([n]) => O_TO_A[n]).filter(Boolean);
        coreCodes = new Set(strong.slice(0, 4));
        why = coreCodes.size ? 'Suggested from your O Levels (your A* and A subjects)' : 'Pick the A Levels you plan to take';
    } else {
        coreCodes = new Set(careerCoreMap[career]);
        const careerName = document.getElementById('al-adv-career').selectedOptions[0]?.textContent.trim() || 'your career';
        why = `Suggested for ${careerName}`;
    }
    document.getElementById('al-core-heading').textContent = why;

    const alSubjects = appState.subjects.filter(s => s.level === 'A');
    alSubjects.forEach(s => {
        const isCore = coreCodes.has(s.code);
        const label = document.createElement('label');
        label.innerHTML = `<input type="checkbox" value="${s.code}" ${isCore ? 'checked' : ''}><span>${_esc(s.name)} <span class="subject-code">${s.code}</span></span><span class="subject-actions"><button type="button" class="subject-name-link subject-info-btn" data-code="${s.code}" aria-label="About ${_esc(s.name)}" title="About this subject"><i data-lucide="info"></i></button>${_cambridgeLinkHtml(s.code)}</span>`;
        (isCore ? coreContainer : electiveContainer).appendChild(label);
    });
    coreContainer.closest('.category-block').hidden = !coreCodes.size;
    lucide.createIcons();
}
document.getElementById('al-clear-picks')?.addEventListener('click', () => {
    document.querySelectorAll('#al-core-subjects-list input, #al-elective-subjects-list input').forEach(cb => { cb.checked = false; });
    _announce('All A Level picks cleared.');
});

// Update core suggestions when career changes
document.getElementById('al-adv-career').addEventListener('change', () => {
    if (appState.subjects.some(s => s.level === 'A')) populateAlAdvisorSubjects();
});

// ── Wizard nav ──
function _showAlStepError(msg) {
    const table = document.getElementById('al-history-grades-table');
    showFieldError(table?.parentElement || table, msg);
}

function nextAlStep(step) {
    // Gate step 1→2: at least one O Level grade must be entered
    if (step === 2 && document.querySelector('#al-wizard-step-1')?.classList.contains('active')) {
        if (!_hasValidGradeRow('al-history-grades-body')) {
            _showAlStepError('Add at least one O Level subject with its grade first.');
            return;
        }
    }
    document.querySelectorAll('#tab-al-advisor .wizard-step').forEach(ws => ws.classList.remove('active'));
    document.getElementById(`al-wizard-step-${step}`).classList.add('active');
    document.querySelectorAll('#tab-al-advisor .step-indicator').forEach(si => {
        const s = parseInt(si.dataset.step);
        si.classList.remove('active','done');
        if (s === step) si.classList.add('active');
        else if (s < step) si.classList.add('done');
    });
    if (step === 4) populateAlAdvisorSubjects();
    _syncStepButtons('#tab-al-advisor');
    _focusStep(document.getElementById(`al-wizard-step-${step}`), '#tab-al-advisor');
    lucide.createIcons();
}
function prevAlStep(step) { nextAlStep(step); }
// A student without O Level results yet can still check an A Level choice.
function _alSkipGrades() {
    document.getElementById('al-wizard-step-1')?.classList.remove('active');   // the 1 → 2 check only runs from step 1
    nextAlStep(2);
}

// ── History rows (AL) ──
function addAlHistoryRow(subjectName = '', grade = '') {
    _appendGradeRow('al-history-grades-body', _subjectInputHtml(subjectName, 'dl-olevel-subjects'), normaliseGrade(grade));
}
document.getElementById('al-add-history-row-btn').addEventListener('click', () => addAlHistoryRow());

// ── AL transcript upload ──
const alTranscriptDropzone  = document.getElementById('al-transcript-dropzone');
const alTranscriptFileInput = document.getElementById('al-transcript-file-input');
alTranscriptDropzone.addEventListener('click', () => alTranscriptFileInput.click());
alTranscriptDropzone.addEventListener('dragover', e => { e.preventDefault(); alTranscriptDropzone.classList.add('drag-over'); });
alTranscriptDropzone.addEventListener('dragleave', () => alTranscriptDropzone.classList.remove('drag-over'));
alTranscriptDropzone.addEventListener('drop', e => { e.preventDefault(); alTranscriptDropzone.classList.remove('drag-over'); if (e.dataTransfer.files.length) handleAlTranscriptFile(e.dataTransfer.files[0]); });
alTranscriptFileInput.addEventListener('change', () => { if (alTranscriptFileInput.files.length) handleAlTranscriptFile(alTranscriptFileInput.files[0]); });

async function handleAlTranscriptFile(file) {
    if (_rejectIfTooLarge(file)) return;
    const infoEl = document.getElementById('al-transcript-file-info');
    document.getElementById('al-transcript-ocr-fallback').style.display = 'none';
    infoEl.textContent = `Uploading: ${file.name} — extracting grades...`;
    const result = await apiUpload('/api/parser/transcript', file, {}, true);
    if (result && result.ocr_fallback) {
        infoEl.innerHTML = `<span style="color:var(--warn-ink);">&#9888; AI analysis unavailable — showing extracted text below.</span>`;
        _renderOcrFallback('al-transcript-ocr-fallback', result.raw_text);
        return;
    }
    if (result && result.parsed_subjects) {
        const subjects = result.parsed_subjects;
        const count = Object.keys(subjects).length;
        const isSimulated = result.confidence === 0;
        document.getElementById('al-history-grades-body').innerHTML = '';
        for (const [subject, grade] of Object.entries(subjects)) addAlHistoryRow(subject, grade);
        infoEl.innerHTML = isSimulated
            ? `<span style="color:var(--warn-ink);">&#9888; Arrow couldn't read the sheet just now, so these ${count} grades are examples, not yours. Change them to your own grades.</span>`
            : `<span style="color:var(--ok-ink);">&#10003; Extracted ${count} subjects (confidence: ${(result.confidence*100).toFixed(0)}%)</span>`;
    } else {
        infoEl.innerHTML = `<span style="color:var(--danger-ink);">&#10007; Could not extract. Fill in manually.</span>`;
    }
}

// ── Sliders ──
[['al-interest-theo-prac','al-val-theo-prac'],['al-interest-math','al-val-math'],
 ['al-interest-humanities','al-val-humanities'],['al-interest-languages','al-val-languages'],
 ['al-interest-business','al-val-business']].forEach(([sid, vid]) => {
    const el = document.getElementById(sid);
    const ve = document.getElementById(vid);
    if (el && ve) el.addEventListener('input', () => _sliderWords(el));
});

// ── Generate AL recommendation ──
document.getElementById('al-generate-btn').addEventListener('click', async () => {
    const btn = document.getElementById('al-generate-btn');
    btn.innerHTML = '<span class="loader"></span> Checking…';
    btn.disabled = true;

    // Collect O Level history
    const history = {};
    document.querySelectorAll('#al-history-grades-body tr').forEach(row => {
        const subj  = row.querySelector('input').value.trim();
        const grade = row.querySelector('select').value;
        if (subj && grade) history[subj] = grade;
    });

    const selectedSubjects = [];
    document.querySelectorAll('#al-core-subjects-list input:checked, #al-elective-subjects-list input:checked').forEach(cb => {
        selectedSubjects.push(cb.value);
    });

    if (selectedSubjects.length < 2) {
        showFieldError(btn, 'Pick at least 2 A Level subjects.');
        btn.innerHTML = '<span>Check my A Levels</span>';
        btn.disabled = false;
        lucide.createIcons();
        return;
    }

    const payload = {
        level: 'A',
        middle_school_history: history,
        interests: {
            theoretical_vs_practical: parseFloat(document.getElementById('al-interest-theo-prac').value),
            computation_focus:        parseFloat(document.getElementById('al-interest-math').value),
            humanities_focus:         parseFloat(document.getElementById('al-interest-humanities').value),
            languages_focus:          parseFloat(document.getElementById('al-interest-languages').value),
            business_focus:           parseFloat(document.getElementById('al-interest-business').value),
        },
        career_track: document.getElementById('al-adv-career').value,
        destination_country: document.getElementById('al-adv-country').value,
        selected_subjects: selectedSubjects,
    };

    let result = await apiFetch('/api/recommend', { method: 'POST', body: JSON.stringify(payload) });
    if (!result && _apiFailureShown) { btn.innerHTML = '<span>Check my A Levels</span>'; btn.disabled = false; return; }
    if (!result) result = calculateAlRecommendationLocally(payload);

    _overviewCache = null;
    renderAlResults(result);
    saveAcademicProfile(history, payload.career_track, payload.destination_country, 'A Level Advisor');
    persistAcademicProfile('O', _historyRowsToRecords('al-history-grades-body', 'O'));

    btn.innerHTML = '<span>Check my A Levels</span>';
    btn.disabled = false;
    lucide.createIcons();
});

// ── Local fallback for A Level ──
function calculateAlRecommendationLocally(payload) {
    const alSubs = appState.subjects.filter(s => payload.selected_subjects.includes(s.code) && s.level === 'A');
    const n = alSubs.length || 1;
    const p  = alSubs.reduce((s,x) => s + x.practical_workload, 0) / n;
    const rw = alSubs.reduce((s,x) => s + x.reading_writing_load, 0) / n;
    const cd = alSubs.reduce((s,x) => s + x.content_density, 0) / n;
    const stress = (p + rw + cd) / 3;
    const stressLevel = stress > 8.5 ? 'Critical' : stress > 6.5 ? 'High' : stress > 4 ? 'Medium' : 'Low';

    const codes = new Set(payload.selected_subjects);
    const career = payload.career_track.toLowerCase();
    let compat = 70;
    if (career === 'engineering')      { if (!codes.has('9709')) compat -= 20; if (!codes.has('9702')) compat -= 15; if (codes.has('9231')) compat += 10; }
    else if (career === 'medicine')    { if (!codes.has('9700')) compat -= 20; if (!codes.has('9701')) compat -= 15; }
    else if (career === 'computer science') { if (codes.has('9618')) compat += 10; if (codes.has('9709')) compat += 10; }
    else if (career === 'business')    { if (codes.has('9708')) compat += 10; }
    else if (career === 'law')         { if (codes.has('9084')) compat += 10; if (codes.has('9093')) compat += 5; }
    compat = Math.max(0, Math.min(100, compat));

    // Equivalence
    const country = payload.destination_country;
    const missing = [];
    if (career === 'engineering' || career === 'computer science') { if (!codes.has('9709')) missing.push('Mathematics (9709)'); }
    if (career === 'engineering') { if (!codes.has('9702')) missing.push('Physics (9702)'); }
    if (career === 'medicine')    { if (!codes.has('9700')) missing.push('Biology (9700)'); if (!codes.has('9701')) missing.push('Chemistry (9701)'); }
    const isEl = alSubs.length >= 2 && missing.length === 0;

    // University guide (local)
    const gradeRank = {'A*':6,'A':5,'B':4,'C':3,'D':2,'E':1};
    const strong = [], weak = [];
    for (const [subj, grade] of Object.entries(payload.middle_school_history)) {
        const r = gradeRank[grade] || 0;
        if (r >= 5) strong.push(`${subj} (${grade})`);
        else if (r <= 2) weak.push(`${subj} (${grade})`);
    }

    const uniRecs = buildLocalUniRecommendations(career, codes);

    // Pathways
    // Same table as the backend's _AL_DEGREES: a degree is open only when every A Level it needs is chosen.
    const unlocked = [], locked = [];
    const AL_NAME = { '9709': 'Mathematics', '9702': 'Physics', '9701': 'Chemistry', '9700': 'Biology' };
    [['Engineering', ['9709', '9702']], ['Mathematics', ['9709']], ['Physics', ['9702', '9709']], ['Chemistry', ['9701']],
     ['Chemical Engineering', ['9701', '9709']], ['Medicine and Dentistry', ['9700', '9701']],
     ['Biology and Biomedical Sciences', ['9700']], ['Computer Science', ['9709']], ['Economics', ['9709']],
     ['Accounting and Finance', ['9709']], ['Business and Management', []], ['Law', []]].forEach(([name, need]) => {
        const lacking = need.filter(c => !codes.has(c));
        if (!lacking.length) unlocked.push(name);
        else locked.push({ a_level: name, reason: `Needs A Level ${lacking.map(c => AL_NAME[c]).join(' and ')}` });
    });

    return {
        compatibility_score: compat,
        stress_index: parseFloat(stress.toFixed(1)),
        stress_level: stressLevel,
        stress_breakdown: {practical_workload: parseFloat(p.toFixed(1)), reading_writing_load: parseFloat(rw.toFixed(1)), content_density: parseFloat(cd.toFixed(1))},
        prerequisite_alerts: [{subject_code:'-', subject_name:'-', rule_type: missing.length ? 'warning' : 'success', message: missing.length ? `Missing key subjects: ${missing.join(', ')}` : 'No prerequisite conflicts detected.'}],
        equivalence_results: {country: country === 'Bangladesh' ? 'Bangladesh' : 'International', is_eligible: alSubs.length >= 2, missing_mandatory: [], mandatory_count_satisfied: alSubs.length, mandatory_count_required: 2,
            message: (alSubs.length >= 2 ? 'Two or more A Level passes meet the usual minimum.' : 'Most universities ask for at least two A Levels.') + (missing.length ? ` Universities will also ask for: ${missing.join(', ')}.` : '')},
        pathways_map: {unlocked_a_levels: unlocked, locked_a_levels: locked, career_status: missing.length ? 'Blocked' : 'Eligible'},
        university_guide: {career_track: payload.career_track, strong_subjects: strong, weak_subjects: weak, recommendations: uniRecs, gap_analysis: strong.length ? `Strongest areas: ${strong.slice(0,3).join(', ')}.` : 'No A* or A grades detected yet — upload your O Level transcript to get personalised likelihood scores.'},
        ai_explanation: `Your A Level combination (${alSubs.map(s=>s.name).join(', ')}) scores ${compat}% compatibility for ${payload.career_track}. Workload: ${stress.toFixed(1)} out of 10 (${_workloadLabel(stressLevel).toLowerCase()}).`,
    };
}

function buildLocalUniRecommendations(career, codes) {
    const templates = {
        'engineering': [
            {name:'BUET', country:'Bangladesh', program:'B.Sc. Engineering', al_req:[['9709','A'],['9702','B']], notes:'Most competitive engineering institution in Bangladesh. Entrance test required.'},
            {name:'KUET / RUET / CUET', country:'Bangladesh', program:'B.Sc. Engineering', al_req:[['9709','B']], notes:'Public engineering universities. Admission test based.'},
            {name:'Russell Group UK (UCL / Manchester)', country:'UK', program:'BEng / MEng', al_req:[['9709','A'],['9702','A']], notes:'AAA typically required. Strong graduate outcomes.'},
        ],
        'medicine': [
            {name:'Dhaka Medical College', country:'Bangladesh', program:'MBBS', al_req:[['9700','A'],['9701','A']], notes:'Admission via national MBBS test (BMDC).'},
            {name:'Russell Group Medical Schools', country:'UK', program:'MBBS / MBChB', al_req:[['9701','A'],['9700','A']], notes:'AAA minimum. UCAT required.'},
        ],
        'computer science': [
            {name:'BUET CSE', country:'Bangladesh', program:'B.Sc. CSE', al_req:[['9709','A']], notes:'Top CS in Bangladesh. Entrance test required.'},
            {name:'Imperial / UCL CS', country:'UK', program:'B.Sc. Computer Science', al_req:[['9709','A'],['9618','B']], notes:'AAA–A*AA. Mathematics compulsory.'},
        ],
        'business': [
            {name:'IBA, University of Dhaka', country:'Bangladesh', program:'BBA', al_req:[['9708','B']], notes:'Highly competitive IBA admission test. English critical.'},
            {name:'LSE / Warwick', country:'UK', program:'B.Sc. Economics', al_req:[['9708','A'],['9709','B']], notes:'AAA. Mathematics preferred.'},
        ],
        'law': [
            {name:'University of Dhaka — Law', country:'Bangladesh', program:'LL.B.', al_req:[['9093','B']], notes:'Top law school in Bangladesh.'},
            {name:'Oxford / Cambridge Law', country:'UK', program:'BA / LLB Law', al_req:[['9093','A']], notes:'A*AA. LNAT required.'},
        ],
        'general': [
            {name:'University of Dhaka', country:'Bangladesh', program:'BA / B.Sc.', al_req:[], notes:'Wide range of faculty options.'},
            {name:'UK Mid-Tier Universities', country:'UK', program:'Various', al_req:[], notes:'ABB–BBB entry. Good options across disciplines.'},
        ],
    };

    const list = templates[career.toLowerCase()] || templates['general'];
    return list.map(uni => {
        const met = [], missing = [];
        uni.al_req.forEach(([code, minG]) => {
            if (codes.has(code)) met.push(`A Level ${code} selected`);
            else missing.push(`A Level ${code} required (min ${minG})`);
        });
        const ratio = uni.al_req.length > 0 ? met.length / uni.al_req.length : 1;
        const [likelihood, lvl] = ratio >= 1 ? ['Strong Candidate',4] : ratio >= 0.5 ? ['Competitive',3] : ratio > 0 ? ['Stretch',2] : ['Unlikely',1];
        return {name:uni.name, country:uni.country, program:uni.program, likelihood, likelihood_level:lvl, requirements_met:met, requirements_missing:missing, notes:uni.notes};
    });
}

// ── Render AL results ──
function renderAlResults(result) {
    const panel = document.getElementById('al-advisor-results-panel');
    panel.classList.add('visible');
    nextAlStep(5);
    _showDownloadButton('al-advisor-share-container', 'recommendation', result);

    const score = result.compatibility_score;
    const alGaugeColor = _compatibilityColor(score);
    _showFitWord('al-gauge-score-value', score, result);
    document.getElementById('al-circle-progress').setAttribute('stroke-dasharray', `${score}, 100`);
    document.getElementById('al-circle-progress').style.stroke = alGaugeColor;
    const [alFitClass, alFitText] = _blocksCareer(result) ? ['badge', 'These A Levels leave out what the path you chose needs: see the first line above.'] : _fitWords(score, _hasAlertNotes(result.prerequisite_alerts));
    _showVerdict('al-advisor-results-panel', _advisorVerdict(result, document.getElementById('al-adv-career')?.value));
    document.getElementById('al-compatibility-description').textContent = alFitText;

    const stress = result.stress_index;
    document.getElementById('al-stress-index-value').textContent = _workloadLabel(result.stress_level);
    document.getElementById('al-stress-bar-fill').style.width = `${(stress/10)*100}%`;
    const sb = document.getElementById('al-stress-level-label');
    sb.style.display = 'none';
    _showWorkloadWhy('al-stress-index-value', stress);
    const bd = result.stress_breakdown;
    document.getElementById('al-breakdown-practical').style.width = `${(bd.practical_workload/10)*100}%`;
    document.getElementById('al-breakdown-reading').style.width   = `${(bd.reading_writing_load/10)*100}%`;
    document.getElementById('al-breakdown-density').style.width   = `${(bd.content_density/10)*100}%`;

    // Prereqs
    const ac = document.getElementById('al-prereq-alerts-container');
    ac.innerHTML = '';
    _alertsHeading(ac, result.prerequisite_alerts);
    result.prerequisite_alerts.forEach(a => {
        const icon = a.rule_type === 'success' ? 'check-circle' : 'plus-circle';
        const div = document.createElement('div');
        div.className = `alert-item ${a.rule_type}`;
        div.innerHTML = `<i data-lucide="${icon}"></i><span>${a.message}</span>`;
        ac.appendChild(div);
    });

    // Equivalence
    const eq = result.equivalence_results;
    document.getElementById('al-equivalence-status-block').innerHTML = _equivHtml(eq);

    // Pathways (degree routes)
    const ul = document.getElementById('al-unlocked-pathways-list');
    const ll = document.getElementById('al-locked-pathways-list');
    ul.innerHTML = ''; ll.innerHTML = '';
    _sortForCareer(result.pathways_map.unlocked_a_levels, document.getElementById('al-adv-career')?.value).forEach(r => { const li = document.createElement('li'); li.textContent = _levelWords(r); ul.appendChild(li); });
    result.pathways_map.locked_a_levels.forEach(r  => { const li = document.createElement('li'); li.innerHTML = `${_esc(_levelWords(r.a_level))}<span class="reason">${_esc(_plainCodes(r.reason))}</span>`; ll.appendChild(li); });


    document.getElementById('al-ai-explanation-text').textContent = result.ai_explanation;
    panel.scrollIntoView({ behavior: _smooth(), block: 'start' });
    lucide.createIcons();
}

// ── University match cards: QS rank badge + country flag background ─────────
const _UNI_CARD_COUNTRY_ISO = {
    'Bangladesh': 'BD', 'UK': 'GB', 'US': 'US', 'Canada': 'CA', 'Australia': 'AU',
    'Singapore': 'SG', 'Germany': 'DE', 'Japan': 'JP', 'South Korea': 'KR',
    'New Zealand': 'NZ', 'Malaysia': 'MY', 'UAE': 'AE', 'Netherlands': 'NL',
    'Ireland': 'IE', 'Hong Kong': 'HK', 'Sweden': 'SE', 'China': 'CN',
    'Turkey': 'TR', 'United Kingdom': 'GB', 'United States': 'US',
};

function _uniCardFlagBg(country) {
    const iso = _UNI_CARD_COUNTRY_ISO[country];
    if (!iso) return '';
    // Real SVG flag (flag-icons library) — unlike emoji flags, renders identically on every
    // browser/OS (e.g. Firefox on Windows shows raw "US"/"BD" letters for emoji flags).
    return `<span class="uni-card-flag-bg fi fi-${iso.toLowerCase()}" aria-hidden="true"></span>`;
}

function _qsRankBadgeHtml(qsRank) {
    return qsRank
        ? `<span class="qs-rank-mini">QS #${_esc(qsRank)}</span>`
        : '';
}

// Shared by the A Level Advisor's University Guide and the University Checker —
// shows scholarships offered by the destination country, cross-linked from the
// Scholarship Finder directory (previously these were entirely disconnected).
function _renderRelatedScholarships(containerId, scholarships) {
    const el = document.getElementById(containerId);
    if (!el) return;
    if (!scholarships || !scholarships.length) { el.innerHTML = ''; return; }
    el.innerHTML = `
        <h4 style="font-size:.85rem;font-weight:600;color:var(--text-secondary);margin:16px 0 10px">
            <i data-lucide="graduation-cap" style="width:14px;height:14px;vertical-align:middle"></i>
            Scholarships in this country
        </h4>
        <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:16px">
            ${scholarships.map(s => {
                const dateLabel = s.deadline_date
                    ? new Date(s.deadline_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
                    : null;
                return `
                    <div class="uni-card" style="padding:12px 14px">
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
                            <a href="${_esc(s.official_url)}" target="_blank" rel="noopener noreferrer" style="font-weight:600;color:inherit;text-decoration:none">${_esc(s.name)}</a>
                            ${dateLabel ? `<span class="badge badge-info">Deadline: ${dateLabel}</span>` : ''}
                        </div>
                        <p class="uni-notes" style="margin:4px 0 0">${_esc(s.deadline_note)}</p>
                        ${s.deadline_date ? `
                            <button type="button" class="btn btn-ghost scholarship-remind-btn" data-scholarship-id="${s.id}" style="margin-top:6px">
                                <i data-lucide="bell" style="width:14px;height:14px"></i><span>Remind me before the deadline</span>
                            </button>` : ''}
                    </div>`;
            }).join('')}
        </div>`;
    lucide.createIcons();
}

// ============================================================
// Global QS-ranked University Directory
// ============================================================

const QS_ALL_COUNTRIES = '__ALL__';
const qsDirState = { countries: [], universities: [], total: 0, selectedCountry: null, showCountryColumn: false, loaded: false };

async function loadQsCountries() {
    const data = await apiFetch('/api/universities/qs?limit=1');
    if (!data) return;
    qsDirState.countries = data.countries; // [{country, count}]
    qsDirState.total = data.total;
    qsDirState.loaded = true;
    document.getElementById('qs-total-badge').textContent =
        `${data.total.toLocaleString()} universities · ${data.countries.length} countries`;
    renderQsCountryGrid(qsDirState.countries);
}

// The directory opens on the 12 countries with the most ranked universities; the rest are one click (or a
// filter) away, so the card isn't a wall of 100-odd tiles.
const QS_TOP_COUNTRIES = 12;
let _qsCountriesExpanded = false;
function renderQsCountryGrid(countries, filtered = false) {
    const grid = document.getElementById('qs-country-grid');
    const more = document.getElementById('qs-country-more');
    const collapse = !filtered && !_qsCountriesExpanded && countries.length > QS_TOP_COUNTRIES;
    const shown = collapse ? [...countries].sort((a, b) => b.count - a.count).slice(0, QS_TOP_COUNTRIES) : countries;
    if (more) {
        more.hidden = filtered || countries.length <= QS_TOP_COUNTRIES;
        more.textContent = _qsCountriesExpanded ? 'Show the top 12 only' : `Show all ${countries.length} countries`;
        more.setAttribute('aria-expanded', String(_qsCountriesExpanded));
    }
    grid.innerHTML = shown.map(c => `
        <button class="qs-country-chip" data-country="${_esc(c.country)}">
            <span class="qs-country-chip-name">${_esc(c.country)}</span>
            <span class="qs-country-chip-count">${c.count}</span>
        </button>`).join('') || '<p class="qs-directory-empty">No countries match your filter.</p>';
}

document.getElementById('qs-country-filter-input').addEventListener('input', e => {
    const term = e.target.value.trim().toLowerCase();
    renderQsCountryGrid(qsDirState.countries.filter(c => c.country.toLowerCase().includes(term)), !!term);
});
document.getElementById('qs-country-more').addEventListener('click', () => {
    _qsCountriesExpanded = !_qsCountriesExpanded;
    renderQsCountryGrid(qsDirState.countries);
});

document.getElementById('qs-country-grid').addEventListener('click', e => {
    const chip = e.target.closest('.qs-country-chip');
    if (chip) selectQsCountry(chip.dataset.country);
});

document.getElementById('qs-all-countries-btn').addEventListener('click', () => selectQsCountry(QS_ALL_COUNTRIES));
// The directory is a side path on University Checker's first step: it opens on request, so the exam choice leads.
document.getElementById('uc-dir-toggle')?.addEventListener('click', e => {
    const card = document.getElementById('qs-directory-card');
    const open = card.hidden;
    card.hidden = !open;
    e.currentTarget.setAttribute('aria-expanded', String(open));
    e.currentTarget.lastChild.textContent = open ? ' Hide the university directory' : ' Or browse every ranked university';
    if (open) { if (!qsDirState.loaded) loadQsCountries(); card.scrollIntoView({ behavior: _smooth(), block: 'start' }); }
});

async function selectQsCountry(country) {
    const isAll = country === QS_ALL_COUNTRIES;
    const params = new URLSearchParams({ limit: isAll ? 1600 : 250 });
    if (!isAll) params.set('country', country);
    const data = await apiFetch(`/api/universities/qs?${params.toString()}`);
    if (!data) return;

    qsDirState.selectedCountry = country;
    qsDirState.universities = data.results;
    qsDirState.showCountryColumn = isAll;

    document.getElementById('qs-results-country-title').textContent =
        isAll ? `All Countries (${data.total.toLocaleString()})` : `${country} (${data.total})`;
    document.getElementById('qs-country-col-header').style.display = isAll ? '' : 'none';
    document.getElementById('qs-results-search-input').value = '';
    renderQsResultsTable(data.results);

    if (isAll) {
        document.getElementById('qs-nationality-card').style.display = 'none';
    } else {
        renderQsNationalityCard(country);
    }

    document.getElementById('qs-country-view').style.display = 'none';
    document.getElementById('qs-results-view').style.display = '';
}

// QsUniversity rows have no stored URL (unlike UniversityEntry's website_url) —
// link to an admissions-specific search instead of leaving the name as plain text.
function _qsAdmissionLink(name) {
    return `https://www.google.com/search?q=${encodeURIComponent(name + ' university admissions')}`;
}

function renderQsResultsTable(unis) {
    const showCountry = qsDirState.showCountryColumn;
    document.getElementById('qs-directory-body').innerHTML = unis.map(u => `
        <tr>
            <td><span class="qs-rank-pill">#${_esc(u.rank)}</span></td>
            <td><a href="${_qsAdmissionLink(u.name)}" target="_blank" rel="noopener noreferrer" class="uni-card-name-link">${_esc(u.name)}</a></td>
            ${showCountry ? `<td>${_esc(u.country)}</td>` : ''}
        </tr>`).join('') || `<tr><td colspan="${showCountry ? 3 : 2}" class="qs-directory-empty">No matches.</td></tr>`;
}

document.getElementById('qs-results-search-input').addEventListener('input', e => {
    const term = e.target.value.trim().toLowerCase();
    renderQsResultsTable(qsDirState.universities.filter(u => u.name.toLowerCase().includes(term)));
});

document.getElementById('qs-back-btn').addEventListener('click', () => {
    qsDirState.selectedCountry = null;
    document.getElementById('qs-results-view').style.display = 'none';
    document.getElementById('qs-country-view').style.display = '';
    document.getElementById('qs-global-search-input').value = '';
    document.getElementById('qs-global-search-results').style.display = 'none';
    document.getElementById('qs-country-browse').style.display = '';
});

// ── Global name search (independent of country browsing) ─────────────────────
let _qsGlobalSearchTimer = null;

document.getElementById('qs-global-search-input').addEventListener('input', e => {
    clearTimeout(_qsGlobalSearchTimer);
    const term = e.target.value.trim();
    _qsGlobalSearchTimer = setTimeout(() => runQsGlobalSearch(term), 300);
});

async function runQsGlobalSearch(term) {
    const browse = document.getElementById('qs-country-browse');
    const results = document.getElementById('qs-global-search-results');
    if (!term) {
        results.style.display = 'none';
        browse.style.display = '';
        return;
    }
    const data = await apiFetch(`/api/universities/qs?search=${encodeURIComponent(term)}&limit=100`);
    if (!data) return;
    browse.style.display = 'none';
    results.style.display = '';
    document.getElementById('qs-global-search-body').innerHTML = data.results.map(u => `
        <tr>
            <td><span class="qs-rank-pill">#${_esc(u.rank)}</span></td>
            <td><a href="${_qsAdmissionLink(u.name)}" target="_blank" rel="noopener noreferrer" class="uni-card-name-link">${_esc(u.name)}</a></td>
            <td>${_esc(u.country)}</td>
        </tr>`).join('') || '<tr><td colspan="3" class="qs-directory-empty">No matches found.</td></tr>';
}

// ============================================================
// University Checker
// ============================================================

// Rows start empty: a grade that defaulted to "A" quietly shaped the results for anyone who didn't change it.
function _refreshUcSubjectOptions() {
    const alSubs = appState.subjects.filter(s => s.level === 'A');
    if (!alSubs.length) return;
    document.querySelectorAll('#uc-grades-body .uc-code-sel').forEach(sel => {
        const v = sel.value;
        sel.innerHTML = '<option value="">Choose a subject</option>' + alSubs.map(s => `<option value="${s.code}">${_esc(s.name)}</option>`).join('')
            + (v && !alSubs.some(s => s.code === v) ? `<option value="${_esc(v)}">${_esc(_ppSubject(v)?.name || v)}</option>` : '');
        sel.value = v;
    });
}

function addUcRow(code = '', grade = '') {
    const alSubs = appState.subjects.filter(s => s.level === 'A');
    let subOpts = alSubs.map(s =>
        `<option value="${s.code}" ${s.code === code ? 'selected' : ''}>${_esc(s.name)}</option>`).join('');
    if (code && !alSubs.some(s => s.code === code)) subOpts += `<option value="${_esc(code)}" selected>${_esc(_ppSubject(code)?.name || code)}</option>`;
    _appendGradeRow('uc-grades-body',
        `<select class="uc-code-sel" aria-label="Subject"><option value="">Choose a subject</option>${subOpts}</select>`,
        grade, 'uc-grade-sel');
}

document.getElementById('uc-add-row-btn').addEventListener('click', () => addUcRow());

document.getElementById('uc-check-btn').addEventListener('click', async () => {
    const history          = {};  // {code: grade} — used by build_university_guide for UCAS matching
    const selectedSubjects = [];

    const half = [...document.querySelectorAll('#uc-grades-body tr')].find(row => !row.querySelector('.uc-code-sel').value !== !row.querySelector('.uc-grade-sel').value);
    if (half) {
        showFieldError('uc-check-btn', 'A row has a subject without a grade, or a grade without a subject. Finish it or remove it first, so no saved grade is lost.');
        half.querySelector(half.querySelector('.uc-code-sel').value ? '.uc-grade-sel' : '.uc-code-sel').focus();
        return;
    }
    document.querySelectorAll('#uc-grades-body tr').forEach(row => {
        const code  = row.querySelector('.uc-code-sel').value;
        const grade = row.querySelector('.uc-grade-sel').value;
        if (code && grade) {
            selectedSubjects.push(code);
            history[code] = grade;  // code→grade so backend can do UCAS + prerequisite checking
        }
    });

    if (selectedSubjects.length === 0) {
        showFieldError('uc-check-btn', 'Add at least one subject with a grade.');
        return;
    }

    const btn = document.getElementById('uc-check-btn');
    btn.innerHTML = '<span class="loader"></span> Checking…';
    btn.disabled  = true;

    const payload = {
        level: 'A',
        middle_school_history: history,
        interests: { theoretical_vs_practical: 3, computation_focus: 3, humanities_focus: 3, languages_focus: 3, business_focus: 3 },
        career_track:       document.getElementById('uc-career').value,
        destination_country: document.getElementById('uc-country').value,
        selected_subjects:  selectedSubjects,
    };

    const result = await apiFetch('/api/recommend', { method: 'POST', body: JSON.stringify(payload) });

    if (result && result.university_guide) {
        _ucLastGrades = history;
        renderUcResults(result.university_guide);
        _wizGo('#tab-uni-checker', 4);
        saveAcademicProfile(history, payload.career_track, payload.destination_country, 'University Checker');
        persistAcademicProfile('A', _ucRowsToRecords());
        // Track the search event and each matched university
        const country = payload.destination_country;
        activityLog('uni_checker_search', country, { country, career: payload.career_track });
        (result.university_guide.recommendations || []).forEach(uni => {
            activityLog('uni_search', uni.name, { name: uni.name, country, career: payload.career_track });
        });
    } else {
        document.getElementById('uc-results-panel').style.display = 'none';
        if (!_apiFailureShown) showNoticeModal("Arrow couldn't load the results. Check your connection and try again.", "Couldn't load results");
    }

    btn.innerHTML = 'Check universities <i data-lucide="chevron-right"></i>';
    btn.disabled  = false;
    lucide.createIcons();
});

// The grades the student just checked (code -> grade), so the results can list every one of them.
let _ucLastGrades = {};
// Where the requirements come from, said on every result.
const _UC_SOURCE_LINE = "Requirements were checked against each university's own admissions pages in November 2026; they change, so check the university's page before you apply.";
const _UC_GRADE_ORDER = ['A*', 'A', 'B', 'C', 'D', 'E', 'U'];

// What the universities ask for, gathered from every result so the two columns can't disagree with the list:
// subjects the student doesn't take (with how many ask for each) and grades under the minimum.
function _ucWhatOpensMore(recs) {
    const subjects = {}, grades = {};
    recs.forEach(u => (u.requirements_missing || []).forEach(r => {
        const txt = String(r);
        let m = txt.match(/^(.+?) at ([A-Z]\*?) \(you don't take it\)/i);
        if (m) { (subjects[m[1]] = subjects[m[1]] || new Set()).add(u.name); return; }
        m = txt.match(/^(.+?) at ([A-Z]\*?); you have ([A-Z]\*?)/i);
        if (m) {
            const g = (grades[m[1]] = grades[m[1]] || { have: m[3], asks: {} });
            (g.asks[m[2]] = g.asks[m[2]] || new Set()).add(u.name);
        }
    }));
    return { subjects, grades };
}

// Only countries with checked entries for the chosen subject area are offered (from /api/universities/pairs).
let _ucPairs = null;
async function _ucLoadPairs() {
    if (_verdictOff()) return;   // University Checker is hidden on the live site: don't ask for its lists
    try { _ucPairs = await (await fetch(`${API_BASE}/api/universities/pairs`)).json(); } catch { _ucPairs = null; }
    _ucFilterCountries();
}
function _ucFilterCountries() {
    const career = document.getElementById('uc-career'), country = document.getElementById('uc-country');
    if (!_ucPairs || !career || !country) return;
    const have = new Set(_ucPairs[career.value] || []);
    if (!have.size) return;   // unknown subject area: leave the list alone
    [...country.options].forEach(o => { o.hidden = o.disabled = !have.has(o.value); });
    if (!have.has(country.value)) {
        const prev = country.selectedOptions[0]?.textContent;
        country.value = have.has('UK') ? 'UK' : [...country.options].find(o => !o.disabled)?.value;
        if (prev) _announce(`Arrow has no ${career.selectedOptions[0]?.textContent} universities for ${prev} yet, so the country is now ${country.selectedOptions[0]?.textContent}.`);
    }
}
document.getElementById('uc-career')?.addEventListener('change', () => { _ucFilterCountries(); updateUcCountryExtras(document.getElementById('uc-country').value); });
_ucLoadPairs();

// No checked entries for this subject area in this country: say so plainly, and offer the nearest pairs Arrow
// does have as one-click checks with the same grades.
function _ucNoData(guide) {
    const optText = (id, v) => [...document.getElementById(id).options].find(o => o.value === v)?.textContent || v;
    const place = v => { const t = optText('uc-country', v); return /^(United|Netherlands)/.test(t) ? `the ${t}` : t; };
    const career = document.getElementById('uc-career').value, country = document.getElementById('uc-country').value;
    const area = career === 'General' ? 'general (undecided)' : optText('uc-career', career);
    document.getElementById('uc-results-title').textContent = 'No checked requirements here yet';
    document.getElementById('uc-results-intro').textContent = _UC_SOURCE_LINE;
    document.getElementById('uc-weak-list').innerHTML = '<li style="color:var(--text-muted)">Nothing to compare with yet.</li>';
    const btns = (guide.nearby || []).map(p => `<button type="button" class="btn btn-secondary btn-small" data-uc-pair="${_esc(p.career_track)}|${_esc(p.destination)}">${_esc(optText('uc-career', p.career_track))} in ${_esc(place(p.destination))} (${p.count})</button>`).join('');
    document.getElementById('uc-gap-analysis').innerHTML = `
        <span class="uc-summary__line">Arrow doesn't have checked ${_esc(area)} requirements for ${_esc(place(country))} yet, so there's nothing to compare your grades with.</span>
        <span class="uc-summary__next">${btns ? 'Check the same grades against one of these instead:' : 'Try another country or subject area.'}</span>
        ${btns ? `<span class="uc-pairs">${btns}</span>` : ''}
        <button type="button" class="btn btn-secondary btn-small" data-wiz-go="3">Change country or subject area</button>`;
    document.getElementById('uc-uni-recommendations').innerHTML = '';
    document.getElementById('uc-nationality-card').style.display = 'none';
    document.getElementById('uc-scholarship-card').style.display = 'none';
    lucide.createIcons();
}
document.addEventListener('click', e => {
    const b = e.target.closest('[data-uc-pair]');
    if (!b) return;
    const [career, country] = b.dataset.ucPair.split('|');
    document.getElementById('uc-career').value = career;
    document.getElementById('uc-country').value = country;
    document.getElementById('uc-check-btn').click();
});

function renderUcResults(guide) {
    const panel = document.getElementById('uc-results-panel');
    panel.style.display = '';
    // Scholarships are Scholarship Finder's job (the next step's button): the guide's list mixed in postgraduate ones.
    document.getElementById('uc-related-scholarships').innerHTML = '';

    // UCAS score badge
    const ucCountry = document.getElementById('uc-country')?.value;
    document.getElementById('uc-ucas-badge').style.display = guide.total_ucas != null && ucCountry === 'UK' ? '' : 'none';
    if (guide.total_ucas != null) document.getElementById('uc-ucas-total').textContent = guide.total_ucas;

    // Left: every grade the student entered, best first, so none can go missing. Right: what these universities
    // ask for that the student doesn't have yet, built from the results themselves.
    const recsAll = guide.recommendations || [];
    const nameOf = code => appState.subjects.find(s => s.code === code)?.name || code;
    const entered = Object.entries(_ucLastGrades || {}).sort((a, b) => _UC_GRADE_ORDER.indexOf(a[1]) - _UC_GRADE_ORDER.indexOf(b[1]));
    document.getElementById('uc-strong-list').innerHTML = entered.length
        ? entered.map(([code, g]) => `<li>${_esc(nameOf(code))} <span class="uc-grade">${_esc(g)}</span></li>`).join('')
        : (guide.strong_subjects || []).map(s => `<li>${_esc(s)}</li>`).join('');
    if (!recsAll.length) { _ucNoData(guide); return; }
    // The target university the student named: marked on its card and said in the summary.
    const target = document.getElementById('uc-university')?.value || '';
    const isTarget = u => target && u.name === target;
    const targetUni = recsAll.find(isTarget);
    const more = _ucWhatOpensMore(recsAll);
    const ofN = set => `${set.size} of ${recsAll.length}`;
    const subjItems = Object.entries(more.subjects).sort((a, b) => b[1].size - a[1].size)
        .map(([s, set]) => `<li><strong>${_esc(s)}</strong>, which you don't take: asked for by ${ofN(set).replace(/ /g, '\u00a0')}</li>`);
    const gradeItems = Object.entries(more.grades).map(([s, g]) => {
        const asks = Object.entries(g.asks).sort((a, b) => _UC_GRADE_ORDER.indexOf(a[0]) - _UC_GRADE_ORDER.indexOf(b[0]))
            .map(([grade, set]) => `${grade} by ${set.size}`).join(', ');
        return `<li><strong>${_esc(s)}</strong> (you have ${_esc(g.have)}): asked at ${asks}</li>`;
    });
    const comparedCount = recsAll.filter(u => !u.admission || u.admission === 'subjects').length;
    const gradOnly = recsAll.length && recsAll.every(u => u.admission === 'graduate_entry');
    // Overall offers above the student's best grades count too, so "Nothing" is never said beside them.
    const offerGaps = recsAll.filter(u => u.offer_met === false);
    if (offerGaps.length) {
        const offers = [...new Set(offerGaps.map(u => u.typical_offer))].slice(0, 3).join(', ');
        gradeItems.push(`<li><strong>Higher overall grades</strong>: ${offerGaps.length} of ${recsAll.length} make a typical offer (${_esc(offers)}) above your best grades</li>`);
    }
    document.getElementById('uc-weak-list').innerHTML = (subjItems.length + gradeItems.length)
        ? subjItems.concat(gradeItems).join('')
        : gradOnly
            ? '<li style="color:var(--text-muted)">These courses take students only after a first degree, so A Levels alone don\'t open them.</li>'
            : comparedCount === recsAll.length
                ? '<li style="color:var(--text-muted)">Nothing: you have the subjects and grades these universities name.</li>'
                : `<li style="color:var(--text-muted)">Nothing among the ${comparedCount} ${comparedCount === 1 ? 'university' : 'universities'} that name subjects. The others decide differently; their cards say how.</li>`;

    // Groups, calmly: a plain heading and count each, no coloured banners. Each card says the one thing that
    // matters (does it fit, and what's missing) and keeps the detail behind "Why".
    const TIERS = {
        3: { label: 'Above their typical offer', sub: 'Comfortably above the subject grades and the typical offer they publish, and no extra test or selection.', fit: 'Comfortably above the requirements' },
        2: { label: 'Match', sub: 'You meet the subject grades they name, and their typical offer where Arrow has one (cards without one say so).', fit: 'Meets the requirements' },
        far: { label: 'Well below their grades', sub: 'More than two grades short in all across what they ask for. A foundation year, or another university, is the likelier way in.', fit: 'Well below their grades' },
        1: { label: 'A little below their grades', sub: 'You take every subject they ask for, but a subject grade or their typical offer is above your grades.', fit: 'Under their minimum grade' },
        0: { label: 'Missing a subject', sub: "They ask for a subject you aren't taking. A foundation year or one more A Level can open these.", fit: "Asks for a subject you aren't taking" },
        '-1': { label: 'No set subjects', sub: "These don't name A Level subjects to compare your grades with. Each one says how it decides.", fit: '' },
    };

    // How far below: grade steps short across the subjects named and the typical offer (A* to A is one step).
    const STEP = { 'A*': 6, A: 5, B: 4, C: 3, D: 2, E: 1 };
    const gradeGap = u => {
        let gap = (u.asks || []).reduce((t, a) => t + (a.have ? Math.max(0, (STEP[a.min] || 0) - (STEP[a.have] || 0)) : 0), 0);
        if (u.offer_met === false && u.typical_offer && u.best_grades) {
            const need = u.typical_offer.match(/A\*|[A-E]/g) || [], have = u.best_grades.match(/A\*|[A-E]/g) || [];
            gap = Math.max(gap, need.reduce((t, g, i) => t + Math.max(0, (STEP[g] || 0) - (STEP[have[i]] || 0)), 0));
        }
        return gap;
    };
    const groups = { 3: [], 2: [], 1: [], far: [], 0: [], '-1': [] };
    (guide.recommendations || []).forEach(uni => {
        const tl = uni.tier_level ?? uni.likelihood_level ?? 2;
        const key = tl === 1 && gradeGap(uni) > 2 ? 'far' : tl;
        if (groups[key]) groups[key].push(uni);
    });

    const recsEl = document.getElementById('uc-uni-recommendations');
    recsEl.innerHTML = '';

    const total = guide.recommendations?.length ?? 0;
    if (!total) {
        recsEl.innerHTML = '<p class="uc-empty">Arrow has no universities for this subject area in this country yet. Go back a step and try another country or subject area.</p>';
        return;
    }

    // The summary says what the list shows, in short sentences, and when nothing fits, what to try next.
    const n = k => groups[k].length;
    const parts = [[3, 'comfortably above'], [2, 'a match'], [1, 'a little below their grades'], ['far', 'well below their grades'], [0, 'missing a subject'], ['-1', 'with no set subjects']]
        .filter(([k]) => n(k)).map(([k, w]) => `${n(k)} ${w}`);
    const fits = n(3) + n(2);
    // The nearest way in: a subject every one of them asks for, or the one requirement that alone stands between
    // the student and the most universities.
    let nearest = '';
    const topSubject = Object.entries(more.subjects).sort((a, b) => b[1].size - a[1].size)[0];
    if (topSubject && topSubject[1].size === total) {
        nearest = `All ${total} ask for A Level ${topSubject[0]}, which you don't take. Taking it, or a foundation year, would open them.`;
    } else {
        const single = {};
        recsAll.forEach(u => { const m = u.requirements_missing || []; if (m.length === 1) single[m[0]] = (single[m[0]] || 0) + 1; });
        const best = Object.entries(single).sort((a, b) => b[1] - a[1])[0];
        if (best) nearest = /^(Overall|Typical) offer/.test(best[0])
            ? `Nearest: ${best[1]} ${best[1] === 1 ? 'university needs' : 'universities need'} only higher overall grades (${best[0].replace(/^(Overall|Typical) offer\s*/, '').replace(/;.*$/, '')}).`
            : `Nearest: ${best[1]} ${best[1] === 1 ? 'university asks' : 'universities ask'} only for ${best[0].replace(/;.*$/, '')}${/you have/.test(best[0]) ? ` (you have ${best[0].match(/you have ([A-Z]\*?)/i)?.[1] || ''})` : ''}.`;
        else if (topSubject) nearest = `${ofN(topSubject[1])} ask for A Level ${topSubject[0]}, which you don't take.`;
    }
    document.getElementById('uc-gap-analysis').innerHTML = `
        <span class="uc-summary__line">Arrow checked ${total} ${total === 1 ? 'university' : 'universities'}: ${parts.join(', ')}.</span>
        ${fits ? '' : gradOnly ? `<span class="uc-summary__next">These courses are graduate entry: you'd apply after a first degree. ${document.getElementById('uc-career')?.value === 'Medicine' ? 'To start straight from A Levels, look at related first degrees such as Life Sciences or Health Sciences, or Medicine in another country.' : 'To start straight from A Levels, try this subject area in another country, where it is taught as a first degree.'}` : n('-1') === total ? `<span class="uc-summary__next">None of these set A Level subjects to compare your grades with: each card says how it decides. Or try another country or subject area.` : `<span class="uc-summary__next">None of these take your grades as they stand.${nearest ? ` ${_esc(nearest)}` : ''} Or try another country or subject area.
            <button type="button" class="btn btn-secondary btn-small" data-wiz-go="3">Change country or subject area</button></span>`}`;
    if (target) document.getElementById('uc-gap-analysis').insertAdjacentHTML('beforeend', targetUni
        ? `<span class="uc-summary__line">Your target, ${_esc(targetUni.name)}, is under "${_esc(TIERS[targetUni.tier_level ?? 2]?.label || '')}" below.</span>`
        : `<span class="uc-summary__line">Arrow has no checked ${_esc(document.getElementById('uc-career').selectedOptions[0]?.textContent || '')} entry for ${_esc(target)} yet, so it isn't in these results.</span>`);
    document.getElementById('uc-results-intro').textContent = fits
        ? `${fits} of these ${total === 1 ? 'takes' : 'take'} your grades as they stand. ${_UC_SOURCE_LINE}`
        : `How your grades compare with each university's published entry requirements. ${_UC_SOURCE_LINE}`;

    document.getElementById('uc-results-title').textContent = fits && fits === total ? 'Universities that take your grades' : 'How your grades compare';

    const html = [`<details class="uc-explain"><summary>What these groups and UCAS points mean</summary>
        <p><strong>UCAS points</strong> turn A Level grades into one number UK universities use: A* is 56, A 48, B 40, C 32, D 24, E 16.</p>
        <p><strong>Above their typical offer</strong>: comfortably above what they ask for, with no test or selection of their own. It's never a guarantee. <strong>Match</strong>: you meet it. <strong>A little below</strong> or <strong>Well below their grades</strong> (more than two grades short in all): you take every subject they ask for, but a grade is under their minimum. <strong>Missing a subject</strong>: they ask for one you don't take.</p>
    </details>`];
    [3, 2, 1, 'far', 0, '-1'].forEach(level => {
        const unis = groups[level];
        if (!unis.length) return;
        const t = TIERS[level];
        // Universities that ask for the same thing sit together under one line saying it, so it isn't repeated on
        // every card; a university with its own requirement says it on its card.
        const missKey = u => (u.requirements_missing || []).join('; ');
        const bunches = [];
        unis.forEach(u => {
            const k = missKey(u);
            const b = bunches.find(x => x.key === k);
            b ? b.unis.push(u) : bunches.push({ key: k, unis: [u] });
        });
        html.push(`<section class="uc-tier">
            <h5 class="uc-tier__head">${t.label} <span class="uc-tier__count">${unis.length}</span></h5>
            <p class="uc-tier__sub">${t.sub}</p>`);
        bunches.forEach(({ key, unis: bunch }) => {
        const shared = bunch.length > 1 && key ? key : '';
        html.push(`${shared ? `<div class="uc-bunch-group"><div class="uc-bunch"><p>${bunch.length === unis.length ? 'All of them' : `These ${bunch.length}`} ask for:</p><ul>${bunch[0].requirements_missing.map(r => `<li>${_esc(r)}</li>`).join('')}</ul></div>` : ''}
            <ul class="uc-unis">`);
        bunch.forEach(uni => {
            const missing = shared ? [] : (uni.requirements_missing || []);
            // "Asks for Mathematics C (you have A*) · Computer Science A (you don't take it)": the course's minimum
            // from the data, beside the student's grade. Results saved before asks existed read the missing lines
            // (their met lines carry the student's grade, so those just say the grade).
            const asks = Array.isArray(uni.asks) && uni.asks.length
                ? uni.asks.map(a => `${a.subject} ${a.min} (${a.have ? `you have ${a.have}` : "you don't take it"})`)
                : [...(uni.requirements_met || []), ...(uni.requirements_missing || [])].map(r => {
                    const t = String(r);
                    let m = t.match(/^(.+?) at ([A-Z]\*?) \(you don't take it\)/i);
                    if (m) return `${m[1]} ${m[2]} (you don't take it)`;
                    m = t.match(/^(.+?) at ([A-Z]\*?); you have ([A-Z]\*?)/i);
                    if (m) return `${m[1]} ${m[2]} (you have ${m[3]})`;
                    m = t.match(/^(.+?) at ([A-Z]\*?)(?:,|$)/i);
                    if (m) return `${m[1]} (you have ${m[2]})`;
                    return '';
                }).filter(Boolean);
            const met = uni.requirements_met || [];
            const ucasStudent = uni.ucas_student ?? 0, ucasRequired = uni.ucas_required ?? 0;
            const diff = ucasStudent - ucasRequired;
            const ucasLine = ucasRequired > 0
                ? `<p>UCAS points (A* 56, A 48, B 40, C 32): yours ${ucasStudent}; the subject grades they name add up to ${ucasRequired} (${diff >= 0 ? `${diff} above` : `${-diff} below`}).</p>` : '';
            const url = uni.website_url || 'https://www.google.com/search?q=' + encodeURIComponent(uni.name + ' university official website');
            html.push(`<li class="uc-uni">
                <div class="uc-uni__top">
                    ${isTarget(uni) ? '<span class="uc-uni__target">Your target</span>' : ''}<a class="uc-uni__name" href="${_esc(url)}" target="_blank" rel="noopener noreferrer">${_esc(uni.name)}<span class="sr-only"> (opens in a new tab)</span></a>
                    ${_qsRankBadgeHtml(uni.qs_rank)}
                </div>
                <p class="uc-uni__meta">${_esc(uni.program)} · ${_esc(uni.country)}</p>
                ${asks.length ? `<p class="uc-uni__asks">Asks for ${asks.map(_esc).join(' · ')}</p>` : ''}
                ${uni.admission && uni.admission !== 'subjects' && uni.notes ? `<p class="uc-uni__asks">${_esc(uni.notes)}</p>` : ''}
                ${uni.typical_offer ? `<p class="uc-uni__asks">Typical offer ${_esc(uni.typical_offer)}${uni.best_grades ? ` · your best grades ${_esc(uni.best_grades)}` : ''}${uni.offer_met === false ? ' (below it)' : uni.offer_met ? ' (you meet it)' : ''}</p>` : ''}
                ${!uni.typical_offer && (!uni.admission || uni.admission === 'subjects') && (uni.tier_level ?? 0) >= 2 ? `<p class="uc-uni__note">Arrow has no typical overall offer on file for this course: check their page for the grades they usually ask for.</p>` : ''}
                ${(uni.tests || []).length ? `<p class="uc-uni__asks">Also needs the ${uni.tests.map(t => _esc(String(t).replace(/\s*admissions? test$/i, ''))).join(' or ')} admissions test</p>` : ''}
                ${uni.offer_note ? `<p class="uc-uni__note">${_esc(uni.offer_note)}</p>` : ''}

                <details class="uc-uni__why"><summary>Why</summary>
                    ${ucasLine}
                    ${met.length ? `<p>You meet: ${met.map(_esc).join('; ')}</p>` : ''}
                    ${uni.notes && (!uni.admission || uni.admission === 'subjects') ? `<p>${_esc(uni.notes)}</p>` : ''}

                    ${uni.source_url ? `<p><a href="${_esc(uni.source_url)}" target="_blank" rel="noopener noreferrer">The university's admissions page<span class="sr-only"> (opens in a new tab)</span></a>, checked November 2026.</p>` : ''}
                </details>
            </li>`);
        });
        html.push(shared ? '</ul></div>' : '</ul>');
        });
        html.push('</section>');
    });
    recsEl.innerHTML = html.join('');

    // The student-origins chart and the country's scholarship list are off the results: they answered other questions.
    document.getElementById('uc-nationality-card').style.display = 'none';
    document.getElementById('uc-scholarship-card').style.display = 'none';
    lucide.createIcons();
}

// ============================================================
// Academic Profile — captured from O Level Advisor, A Level Advisor
// and University Checker submissions so the Scholarship Finder can
// auto-fill academic strength/career/destination from real grades
// instead of asking the student to self-report a vague tier.
// ============================================================
const ACADEMIC_PROFILE_KEY = 'arrow_academic_profile';
const _GRADE_RANK = { 'A*': 6, 'A': 5, 'B': 4, 'C': 3, 'D': 2, 'E': 1, 'U': 0 };

function _tierFromGrades(gradesMap) {
    const ranks = Object.values(gradesMap || {})
        .map(g => _GRADE_RANK[(g || '').toUpperCase().trim()])
        .filter(r => r !== undefined);
    if (!ranks.length) return null;
    const avg = ranks.reduce((a, b) => a + b, 0) / ranks.length;
    if (avg >= 5.5) return 'Exceptional (A*/A across the board)';
    if (avg >= 4.0) return 'Strong (mostly A/B)';
    if (avg >= 3.0) return 'Solid (mostly B/C)';
    return 'Developing (C and below)';
}

function saveAcademicProfile(gradesMap, careerTrack, destinationCountry, sourceLabel) {
    const tier = _tierFromGrades(gradesMap);
    if (!tier) return;
    const destination = (destinationCountry === 'Global') ? 'Any' : destinationCountry;
    localStorage.setItem(ACADEMIC_PROFILE_KEY, JSON.stringify({
        tier, careerTrack, destination, sourceLabel, savedAt: Date.now(),
    }));
}

function loadAcademicProfile() {
    try { return JSON.parse(localStorage.getItem(ACADEMIC_PROFILE_KEY)); } catch { return null; }
}

// Academic strength from the saved grades, best evidence first: A Level, then O Level.
function _tierFromSavedGrades() {
    const recs = appState.academicProfile || [];
    const of = lv => recs.filter(r => r.level === lv);
    for (const [lv, label] of [['A', 'A Level'], ['O', 'O Level']]) {
        const rows = of(lv);
        const tier = rows.length && _tierFromGrades(Object.fromEntries(rows.map(r => [r.subject_name, r.grade])));
        if (tier) return { tier, phrase: `saved ${label} grades` };
    }
    return null;
}

// Scholarship Finder's country list: "Any" and the countries Arrow has scholarships for (from /api/scholarships).
async function _scholarshipCountries() {
    const sel = document.getElementById('schol-destination');
    const auth = authLoad();
    if (!sel || !auth?.token || _verdictOff()) return;
    try {
        const res = await fetch(`${API_BASE}/api/scholarships`, { headers: { Authorization: `Bearer ${auth.token}` } });
        if (!res.ok) return;
        const names = new Set((await res.json()).map(s => s.country));
        const NAME = { UK: 'United Kingdom', US: 'United States', UAE: 'United Arab Emirates' };
        [...sel.options].forEach(o => { if (o.value !== 'Any') o.hidden = o.disabled = !names.has(NAME[o.value] || o.value); });
        if (sel.selectedOptions[0]?.disabled) sel.value = 'Any';
    } catch (e) {}
}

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

function _prefillScholarshipsFromProfile() {
    const profile = loadAcademicProfile() || _tierFromSavedGrades();
    const note = document.getElementById('schol-autofill-note');
    if (!profile) { if (note) note.style.display = 'none'; return; }

    const academicSel = document.getElementById('schol-academic');
    const careerSel = document.getElementById('schol-career');
    const destSel = document.getElementById('schol-destination');

    if ([...academicSel.options].some(o => o.value === profile.tier)) academicSel.value = profile.tier;
    if (profile.careerTrack && [...careerSel.options].some(o => o.value === profile.careerTrack)) careerSel.value = profile.careerTrack;
    if (profile.destination && [...destSel.options].some(o => o.value === profile.destination)) destSel.value = profile.destination;

    if (note) {
        note.style.display = '';
        note.textContent = `Filled in from your ${profile.phrase || `recent ${profile.sourceLabel} results`}. Change anything that's out of date.`;
    }
}

// ============================================================
// Scholarship Finder — Llama-driven matching against a curated
// directory of real, named undergraduate scholarships
// ============================================================

// Scholarship matches: drawn after a search, and again from the last saved search (savedAt: when it was made).
function renderScholarshipMatches(result, savedAt) {
    const placeholder = document.getElementById('scholarships-placeholder');
    const content = document.getElementById('scholarships-content');
    placeholder.classList.add('hidden');
    content.classList.remove('hidden');

    // Without AI matching the server lists the whole directory unranked: say so once, and claim no fit.
    const unranked = result.matches.length > 0 && result.matches.every(m => !m.fit_score);
    document.getElementById('scholarships-count-badge').textContent = unranked ? `${result.matches.length} ${result.matches.length === 1 ? 'scholarship' : 'scholarships'}, unranked` : `${result.matches.length} ${result.matches.length === 1 ? 'match' : 'matches'}`;
    const schIntro = document.querySelector('#tab-scholarships .step-description');
    if (schIntro) schIntro.textContent = unranked
        ? "Real undergraduate scholarships. Automatic matching is unavailable just now, so they aren't ranked. Check each one's official page for the exact rules and deadline."
        : "Real undergraduate scholarships, ranked by how well you fit. Check each one's official page for the exact rules and deadline.";
    document.getElementById('scholarships-summary').textContent = result.summary || '—';

    // Each card says the three things that decide whether to open it (who, what it pays, when); the reason and
    // the reminder sit behind "Why it fits". The best five show first, the rest behind one button.
    const SHOW_FIRST = 5;
    const today = new Date().toISOString().slice(0, 10);
    const isOpen = m => m.deadline_date && m.deadline_date.slice(0, 10) >= today;
    const ordered = [...result.matches].sort((a, b) => (isOpen(b) - isOpen(a))
        || (unranked && isOpen(a) && isOpen(b) ? a.deadline_date.localeCompare(b.deadline_date) : 0));
    const listEl = document.getElementById('scholarships-list');
    listEl.innerHTML = ordered.map((m, i) => `
            <div class="uni-card schol-card"${i >= SHOW_FIRST ? ' hidden data-schol-more' : ''}>
                <div class="uni-card-header">
                    <a class="uni-card-name uni-card-name-link" href="${_esc(m.official_url)}" target="_blank" rel="noopener noreferrer">${_esc(m.name)}<span class="sr-only"> (opens in a new tab)</span></a>
                    ${m.fit_score ? `<span class="fit-badge${m.fit_score >= 70 ? ' fit-badge--strong' : ''}">${m.fit_score}% fit</span>` : ''}
                </div>
                <p class="schol-card__meta">${_esc(m.provider)} · ${_esc(m.country)}</p>
                <dl class="schol-card__facts">
                    <div><dt>Covers</dt><dd>${_esc(m.coverage)}</dd></div>
                    <div><dt>Deadline</dt><dd>${isOpen(m) ? '' : '<strong>Next round not announced yet.</strong> '}${_esc(m.deadline_note)}</dd></div>
                </dl>
                ${(!unranked && m.match_reason) || (m.id && m.deadline_date) ? `<details class="schol-card__why"><summary>${unranked ? 'Reminder' : 'Why it fits'}</summary>
                    ${unranked ? '' : `<p>${_esc(m.match_reason)}</p>`}
                    ${m.id && m.deadline_date ? `
                        <button type="button" class="btn btn-ghost scholarship-remind-btn" data-scholarship-id="${m.id}">
                            <i data-lucide="bell" style="width:14px;height:14px"></i><span>Remind me before the deadline</span>
                        </button>` : ''}
                </details>` : ''}
            </div>`).join('')
        + (result.matches.length > SHOW_FIRST
            ? `<button type="button" class="btn btn-secondary schol-more-btn" id="schol-more-btn">Show ${result.matches.length - SHOW_FIRST} more</button>` : '');
    document.getElementById('schol-more-btn')?.addEventListener('click', e => {
        const more = [...listEl.querySelectorAll('[data-schol-more]')];
        more.forEach(c => { c.hidden = false; });
        e.currentTarget.remove();
        more[0]?.querySelector('a')?.focus();
    });

    let note = document.getElementById('scholarships-saved-note');
    if (savedAt) {
        if (!note) {
            note = document.createElement('p');
            note.id = 'scholarships-saved-note';
            note.className = 'saved-note';
            document.getElementById('scholarships-summary').insertAdjacentElement('beforebegin', note);
        }
        note.textContent = `Your last matches, from ${_shortDate(savedAt)}. Change your details and search again to refresh them.`;
        note.hidden = false;
    } else if (note) note.hidden = true;
    _wizGo('#tab-scholarships', 3, { focus: !savedAt });
}

function _scholFitColor(score) {
    return _compatibilityColor(score);
}

document.getElementById('find-scholarships-btn').addEventListener('click', async () => {
    const btn = document.getElementById('find-scholarships-btn');
    const placeholder = document.getElementById('scholarships-placeholder');
    const content = document.getElementById('scholarships-content');

    const ecas = Array.from(document.querySelectorAll('#schol-eca-grid input[type="checkbox"]:checked'))
        .map(cb => cb.value);

    const payload = {
        nationality: document.getElementById('schol-nationality').value,
        career_track: document.getElementById('schol-career').value,
        destination_country: document.getElementById('schol-destination').value,
        academic_strength: document.getElementById('schol-academic').value,
        ecas,
        eca_detail: document.getElementById('schol-eca-detail').value.trim() || null,
        financial_need: document.getElementById('schol-need').value,
    };

    btn.disabled = true;
    const originalHtml = btn.innerHTML;
    btn.innerHTML = '<span class="loader"></span><span>Finding scholarships…</span>';
    lucide.createIcons();

    const result = await apiFetch('/api/scholarships/match', { method: 'POST', body: JSON.stringify(payload) });

    btn.disabled = false;
    btn.innerHTML = originalHtml;
    lucide.createIcons();

    if (!result) { if (!_apiFailureShown) showNoticeModal("Arrow couldn't match scholarships this time. Try again in a minute.", "Couldn't find matches"); return; }

    _overviewCache = null;
    renderScholarshipMatches(result);
});

async function _handleScholarshipRemindClick(btn) {
    const auth = authLoad();
    if (!auth?.token) return;
    btn.disabled = true;
    try {
        const res = await fetch(`${API_BASE}/api/scholarships/${btn.dataset.scholarshipId}/remind`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${auth.token}` },
        });
        if (res.ok) {
            btn.innerHTML = '<i data-lucide="bell-ring" style="width:14px;height:14px"></i><span>We\'ll email you before the deadline</span>';
            lucide.createIcons();
        } else {
            btn.disabled = false;
            const data = await res.json().catch(() => ({}));
            showNoticeModal(data.detail || 'Could not set a reminder.', 'Reminder failed');
        }
    } catch {
        btn.disabled = false;
        showNoticeModal('Network error — please try again.', 'Reminder failed');
    }
}

['scholarships-list', 'al-related-scholarships', 'uc-related-scholarships'].forEach(id => {
    document.getElementById(id)?.addEventListener('click', e => {
        const btn = e.target.closest('.scholarship-remind-btn');
        if (btn) _handleScholarshipRemindClick(btn);
    });
});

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
    hard: false,
};

// Hard Mode (hackathon-works, Dec 2026): one setting, shown as a switch on the hub, the topic list and the weak-topic
// view, and remembered. Topics then start a timed test of their harder questions (difficulty 2-3) in place of the
// flashcards, so there's no View answer; the weak-topic test asks for harder questions. Both get 60 s a mark.
function _hardOn() { return localStorage.getItem('arrow_hard_mode') === 'on'; }
function _syncHardSwitches() {
    const on = _hardOn();
    document.querySelectorAll('[data-hard-switch]').forEach(s => { s.checked = on; });
    document.querySelectorAll('[data-hard-only]').forEach(el => { el.hidden = !on; });
}
document.addEventListener('change', e => {
    if (!e.target.matches('[data-hard-switch]')) return;
    if (e.target.checked) localStorage.setItem('arrow_hard_mode', 'on'); else localStorage.removeItem('arrow_hard_mode');
    _syncHardSwitches();
    _announce(e.target.checked ? 'Hard Mode on.' : 'Hard Mode off.');
});
_syncHardSwitches();

function _resetMockTestPanels() {
    document.getElementById('mocktests-setup-panel').classList.remove('hidden');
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
    _TYOURSELF_MODES.forEach(m => document.getElementById(`tyourself-${m}-view`).classList.add('hidden'));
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
    _TYOURSELF_MODES.forEach(m => document.getElementById(`tyourself-${m}-view`).classList.toggle('hidden', m !== mode));
    _syncTyBack();
    if (mode === 'mock') {
        _resetMockTestPanels();
        loadMockBankSubjects();
    } else if (mode === 'topical') {
        return loadTopicalSubjects();
    } else if (mode === 'weakness') {
        return loadWeaknessView();
    }
}

// Called once a mock or weakness test actually starts — swaps from that
// mode's setup view to the shared in-progress/results panels.
function _showTyourselfTestActive() {
    document.getElementById('tyourself-hub').style.display = 'none';
    _TYOURSELF_MODES.forEach(m => document.getElementById(`tyourself-${m}-view`).classList.add('hidden'));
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
    _mockTestState.hard = !!result.hard;

    _renderMockQuestions();
    if (origin === 'weakness') document.getElementById('mock-questions-list').insertAdjacentHTML('afterbegin', _aiNotice('weakness'));
    if (result.hard) document.getElementById('mock-questions-list').insertAdjacentHTML('afterbegin',
        `<p class="hard-banner"><strong>Hard Mode</strong> · ${Math.round(result.duration_seconds / 60)} minutes for ${result.max_score} mark${result.max_score === 1 ? '' : 's'}.${result.note ? ` ${_esc(result.note)}` : ''}</p>`);
    document.getElementById('mock-inprogress-title').textContent = `${result.subject_name} — ${titleSuffix}`;

    document.getElementById('mocktests-inprogress-panel').classList.remove('hidden');
    document.getElementById('mocktests-results-panel').classList.add('hidden');
    _showTyourselfTestActive();

    _startMockTimer();
    document.getElementById('mocktests-inprogress-panel').scrollIntoView({ behavior: _smooth(), block: 'start' });
    lucide.createIcons();
}

document.getElementById('mock-start-btn').addEventListener('click', async () => {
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
        if (_hardOn()) { _startHardTopicTest(document.getElementById('topical-subject-select').value, leaf.dataset.topic); return; }
        _loadTopicalFlashcards(document.getElementById('topical-subject-select').value, leaf.dataset.topic, leaf.dataset.type);
    }
});

async function _startHardTopicTest(subjectCode, topic) {
    const result = await apiFetch('/api/mocktests/start', {
        method: 'POST',
        body: JSON.stringify({ subject_code: subjectCode, mode: 'topical', topic, kind: 'topical', hard: true }),
    });
    if (!result) { if (!_apiFailureShown) showNoticeModal("Arrow couldn't start the Hard Mode test. Try again in a minute.", "Couldn't start the test"); return; }
    _beginTestSession(result, 'topical', `${topic}, Hard Mode`);
}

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
        body: JSON.stringify({ subject_code: subjectCode, hard: _hardOn() }),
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
        body: JSON.stringify({ subject_code: _mockTestState.subjectCode, answers, hard: _mockTestState.hard }),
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
    listEl.innerHTML = (result.results.some(r => r.marked_by_ai) ? _aiNotice('marking') : '') + result.results.map((r, i) => {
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

// ── UC Curriculum chooser ──────────────────────────────────────
function _ucShowChooser() {
    const wiz = document.querySelector('#tab-uni-checker [data-wizard]');
    wiz.dataset.mode = '';
    wiz.querySelectorAll('.step-indicator').forEach(si => { if (si.dataset.labelCambridge) _stepLabel(si, si.dataset.step === '2' ? '2. Your grades' : '3. Your plans'); });
    _wizGo(wiz, 1, { focus: false });
    document.getElementById('uc-curriculum-chooser').style.display = '';
    document.getElementById('uc-cambridge-mode').style.display = 'none';
    document.getElementById('qs-directory-card').style.display = '';
    if (!qsDirState.loaded) loadQsCountries();
    hydrateHistoryTable('uc-grades-body', 'A');
    _fixHeadingLevels();
}
document.querySelectorAll('[data-uc-switch]').forEach(b => b.addEventListener('click', () => {
    _ucShowChooser();
    document.getElementById('btn-curric-cambridge').focus();
}));
document.getElementById('btn-curric-cambridge').addEventListener('click', () => {
    document.getElementById('uc-curriculum-chooser').style.display = 'none';
    document.getElementById('uc-cambridge-mode').style.display = '';
    document.getElementById('qs-directory-card').style.display = 'none';
    const tbody  = document.getElementById('uc-grades-body');
    const alSubs = appState.subjects.filter(s => s.level === 'A');
    if (!tbody.children.length || (!tbody.querySelector('.uc-code-sel') && alSubs.length > 0)) {
        tbody.innerHTML = '';
        addUcRow(); addUcRow(); addUcRow();
    }
    const wiz = document.querySelector('#tab-uni-checker [data-wizard]');
    wiz.dataset.mode = 'cambridge';
    _wizGo(wiz, 2);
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
        const { is_admin: isAdmin, role = 'student' } = await res.json();
        if (!!auth.is_admin !== isAdmin || (auth.role || 'student') !== role) {
            authSave({ ...auth, is_admin: isAdmin, role });
            authUpdateUI();
        }
        // Signed in before this flag existed: routing couldn't know yet, so it went to Overview.
        if (isAdmin && openedAdminPage && appState.currentTab !== 'admin') enterApp('admin');
        if (!isAdmin && appState.currentTab === 'admin') enterApp('home');
        if (!isAdmin && openedAdminPage) showNoticeModal("The admin panel is only for Arrow's team, so you're on the Overview.", 'Not available');
    } catch { /* network offline — leave auth as-is */ }
}

// ============================================================
// University Checker — supplementary data & handlers
// ============================================================

const UC_UNIVERSITIES = {
    'Bangladesh':   ['BUET (Bangladesh University of Engineering & Technology)', 'University of Dhaka', 'BRAC University', 'North South University', 'Independent University Bangladesh (IUB)', 'AIUB', 'East West University', 'Shahjalal University of Science & Technology (SUST)', 'Khulna University of Engineering & Technology (KUET)', 'Rajshahi University of Engineering & Technology (RUET)', 'Dhaka University of Engineering & Technology (DUET)', 'University of Rajshahi', 'AUST (Ahsanullah University)', 'United International University (UIU)'],
    'UK':           ['University of Oxford', 'University of Cambridge', 'Imperial College London', 'University College London (UCL)', "King's College London", 'University of Edinburgh', 'University of Manchester', 'University of Warwick', 'University of Bristol', 'University of Bath', 'University of Glasgow', 'University of Birmingham', 'University of Southampton', 'University of Leeds', 'University of Nottingham', 'Durham University', 'Queen Mary University of London', 'London School of Economics (LSE)', 'University of Liverpool', 'Sheffield Hallam University'],
    'US':           ['MIT', 'Stanford University', 'Harvard University', 'Caltech', 'Georgia Institute of Technology', 'Carnegie Mellon University', 'UC Berkeley', 'University of Michigan', 'Cornell University', 'UCLA', 'Columbia University', 'Johns Hopkins University', 'Duke University', 'Northwestern University', 'University of Chicago', 'Yale University', 'Princeton University', 'Rice University', 'Purdue University', 'University of Illinois Urbana-Champaign (UIUC)'],
    'Canada':       ['University of Toronto', 'University of British Columbia (UBC)', 'McGill University', 'University of Waterloo', 'McMaster University', "Queen's University", 'University of Alberta', 'Western University', 'Simon Fraser University (SFU)', 'University of Ottawa', 'Dalhousie University', 'University of Calgary', 'York University', 'Concordia University'],
    'Australia':    ['University of Melbourne', 'Australian National University (ANU)', 'University of Sydney', 'UNSW Sydney', 'University of Queensland', 'Monash University', 'University of Adelaide', 'University of Western Australia', 'Macquarie University', 'University of Technology Sydney (UTS)', 'Deakin University', 'RMIT University', 'Curtin University', 'La Trobe University'],
    'Singapore':    ['National University of Singapore (NUS)', 'Nanyang Technological University (NTU)', 'Singapore Management University (SMU)', 'Singapore University of Technology & Design (SUTD)', 'SIM Global Education', 'James Cook University Singapore', 'INSEAD Asia Campus', 'Singapore Institute of Technology (SIT)'],
    'Germany':      ['TU Munich (Technische Universität München)', 'RWTH Aachen University', 'Karlsruhe Institute of Technology (KIT)', 'Heidelberg University', 'TU Berlin', 'LMU Munich', 'University of Freiburg', 'University of Stuttgart', 'University of Hamburg', 'Humboldt University of Berlin', 'University of Göttingen', 'TU Dresden', 'Mannheim University', 'University of Tübingen'],
    'Japan':        ['University of Tokyo (UTokyo)', 'Kyoto University', 'Tokyo Institute of Technology', 'Osaka University', 'Tohoku University', 'Waseda University', 'Keio University', 'Nagoya University', 'Hokkaido University', 'Kyushu University', 'Tsukuba University', 'Hiroshima University', 'Ritsumeikan University', 'Sophia University'],
    'South Korea':  ['KAIST', 'Seoul National University (SNU)', 'POSTECH', 'Yonsei University', 'Korea University', 'UNIST', 'Sungkyunkwan University', 'Hanyang University', 'GIST (Gwangju Institute of Science & Technology)', 'Sogang University', 'Chung-Ang University', 'EWHA Womans University', 'Sejong University'],
    'New Zealand':  ['University of Auckland', 'Victoria University of Wellington', 'University of Otago', 'Massey University', 'University of Canterbury', 'Lincoln University', 'Auckland University of Technology (AUT)', 'Waikato University', 'University of Waikato'],
    'Malaysia':     ['Universiti Malaya (UM)', 'Universiti Putra Malaysia (UPM)', 'Universiti Teknologi Malaysia (UTM)', 'Universiti Kebangsaan Malaysia (UKM)', 'Universiti Sains Malaysia (USM)', 'Monash University Malaysia', 'Heriot-Watt University Malaysia', "Taylor's University", 'Sunway University', 'Asia Pacific University (APU)', 'INTI International University', 'Multimedia University (MMU)', 'UCSI University'],
    'UAE':          ['Khalifa University', 'UAE University (UAEU)', 'New York University Abu Dhabi (NYUAD)', 'American University of Sharjah (AUS)', 'American University in Dubai (AUD)', 'University of Sharjah', 'Heriot-Watt University Dubai', 'University of Wollongong Dubai', 'Abu Dhabi University', 'SP Jain School of Global Management'],
    'Netherlands':  ['Delft University of Technology (TU Delft)', 'University of Amsterdam (UvA)', 'Eindhoven University of Technology (TU/e)', 'Utrecht University', 'Leiden University', 'Erasmus University Rotterdam', 'University of Groningen', 'Radboud University', 'Tilburg University', 'Wageningen University & Research', 'Maastricht University', 'University of Twente', 'Vrije Universiteit Amsterdam'],
    'Ireland':      ['Trinity College Dublin (TCD)', 'University College Dublin (UCD)', 'University of Galway', 'University College Cork (UCC)', 'Dublin City University (DCU)', 'University of Limerick (UL)', 'Maynooth University', 'RCSI University of Medicine & Health Sciences', 'Technological University Dublin', 'Dublin Business School'],
    'Hong Kong':    ['University of Hong Kong (HKU)', 'Hong Kong University of Science & Technology (HKUST)', 'Chinese University of Hong Kong (CUHK)', 'City University of Hong Kong (CityU)', 'Hong Kong Polytechnic University (PolyU)', 'Hong Kong Baptist University (HKBU)', 'Lingnan University', 'Education University of Hong Kong (EdUHK)'],
    'Sweden':       ['Karolinska Institute (KI)', 'KTH Royal Institute of Technology', 'Uppsala University', 'Lund University', 'Stockholm School of Economics (SSE)', 'Chalmers University of Technology', 'Stockholm University', 'Linköping University (LiU)', 'University of Gothenburg', 'Umeå University', 'Örebro University'],
    'China':        ['Tsinghua University', 'Peking University (PKU)', 'Shanghai Jiao Tong University (SJTU)', 'Fudan University', 'Zhejiang University', 'University of Science & Technology of China (USTC)', 'Nanjing University', 'Sun Yat-sen University', 'Tongji University', 'Renmin University of China', 'Wuhan University', "Xi'an Jiaotong University", 'Harbin Institute of Technology (HIT)', 'Peking Union Medical College (PUMC)'],
    'Global':       [],
};

// Post-study work, for a bachelor's graduate: each checked on the government's own page in November 2026
// (source_url); unverified ones say so on the card.
const UC_VISA_DATA = {
    'Bangladesh':  null,
    "UK": {"name": "Graduate visa", "duration": "2 years if you apply by 31 Dec 2026; 18 months from 1 Jan 2027 (PhD: 3 years)", "note": "Lets you work in most jobs, look for work or be self-employed in the UK; it cannot be extended, but you may be able to switch to another visa such as Skilled Worker.", "source_url": "https://www.gov.uk/graduate-visa", "verified": true},
    "US": {"name": "Optional Practical Training (OPT)", "duration": "12 months; STEM degrees can add 24 months", "note": "F-1 students may work in a job related to their field after completing studies, and STEM graduates may apply for a 24-month extension if the employer is enrolled in E-Verify.", "source_url": "https://www.uscis.gov/working-in-the-united-states/students-and-exchange-visitors/optional-practical-training-extension-for-stem-students-stem-opt", "verified": true},
    "Canada": {"name": "Post-Graduation Work Permit (PGWP)", "duration": "Up to 3 years for a programme of 2 years or more; shorter programmes get up to their length", "note": "It is an open work permit: any occupation anywhere in Canada and employers can be changed, except employers on IRCC's ineligible list.", "source_url": "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/work/after-graduation/about.html", "verified": true},
    "Australia": {"name": "Temporary Graduate visa (subclass 485)", "duration": "2 years after a bachelor's (research master's and doctorate: 3 years)", "note": "Lets you live, study and work in Australia temporarily after finishing studies; you must find your own employment.", "source_url": "https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/temporary-graduate-485/post-higher-education-work", "verified": true},
    "Singapore": {"name": "Job-seeking Long-Term Visit Pass (no post-study visa)", "duration": "No post-study work visa; a 1-year job-seeking pass for graduates of Singapore institutions", "note": "There is no dedicated post-study work scheme; a graduate seeking work can apply for a Long-Term Visit Pass to stay, and needs a work pass to work.", "source_url": "https://www.ica.gov.sg/reside/LTVP/apply/graduate-from-an-institute-of-higher-learning-seeking-employment-in-singapore", "verified": true},
    "Germany": {"name": "Residence permit to look for work after study (Section 20)", "duration": "Up to 18 months, after study in Germany", "note": "Lets you stay in Germany to look for a job after finishing a course of study in Germany, provided your subsistence is secured.", "source_url": "https://www.gesetze-im-internet.de/englisch_aufenthg/englisch_aufenthg.html", "verified": true},
    "Japan": {"name": "Designated Activities (to continue job hunting after graduation)", "duration": "6 months, renewable once (1 year in all)", "note": "A graduate who has not found a job can change from College Student to Designated Activities to continue job hunting for up to a year after graduating.", "source_url": "https://www.jasso.go.jp/en/ryugaku/after_study_j/job/__icsFiles/afieldfile/2026/01/27/guide_2027_39-77_e.pdf", "verified": true},
    "South Korea": {"name": "D-10 Job Seeker visa", "duration": "6 months, extendable", "note": "A foreigner with at least a bachelor's degree who meets score requirements can stay in Korea to look for a job or prepare a tech start-up.", "source_url": "https://www.immigration.go.kr/bbs/immigration_eng/230/454085/download.do", "verified": false},
    "New Zealand": {"name": "Post Study Work Visa", "duration": "As long as your New Zealand study for a bachelor's; up to 3 years after a master's or doctorate", "note": "Gives work rights for any job to graduates of qualifying New Zealand study at degree level; it can only be held once.", "source_url": "https://www.immigration.govt.nz/visas/post-study-work-visa", "verified": true},
    "Malaysia": {"name": "Graduate Pass", "duration": "12 months", "note": "A 12-month social visit pass that lets graduates of the listed nationalities stay and work in permitted job sectors without employer sponsorship. Bangladesh isn't on its list of eligible nationalities.", "source_url": "https://visa.educationmalaysia.gov.my/graduate-pass", "verified": true},
    "UAE": {"name": "Green Residence (no post-study visa)", "duration": "No post-study work visa; Green Residence (5 years) needs a UAE job contract", "note": "Green Residence lets a skilled worker with a UAE job contract, a bachelor's degree, occupation level 1-3 and AED 15,000/month minimum salary live and work in the UAE without a sponsor.", "source_url": "https://icp.gov.ae/en/services/uae-green-residency/", "verified": true},
    "Netherlands": {"name": "Orientation year (zoekjaar)", "duration": "1 year, once, after a master's or doctorate (a bachelor's alone doesn't qualify)", "note": "Graduates can stay up to a year to look for work (any job, no separate work permit) and then switch to a highly skilled migrant permit.", "source_url": "https://ind.nl/en/forms/3086.pdf", "verified": true},
    "Ireland": {"name": "Third Level Graduate Programme (Stamp 1G)", "duration": "12 months after a bachelor's; up to 24 months after a master's or PhD", "note": "Non-EEA graduates of an Irish Level 8 or 9 award may stay to seek graduate-level employment and apply for an employment permit.", "source_url": "https://www.irishimmigration.ie/my-situation-has-changed-since-i-arrived-in-ireland/third-level-graduate-programme/", "verified": true},
    "Hong Kong": {"name": "Immigration Arrangements for Non-local Graduates", "duration": "24 months; recent graduates need no job offer", "note": "Non-local graduates of a full-time locally accredited bachelor's, master's or doctoral programme may stay and work; recent graduates need no job offer when applying.", "source_url": "https://www.immd.gov.hk/eng/services/visas/IANG.html", "verified": true},
    "Sweden": {"name": "Permit to look for work after studies", "duration": "Up to 1 year after a bachelor's or master's in Sweden", "note": "Graduates with a Swedish higher-education permit can get a permit to look for work or explore a business after completing their programme; taking a job needs a separate work permit.", "source_url": "https://www.migrationsverket.se/en/you-want-to-extend/study/look-for-work-after-completing-your-studies-in-sweden.html", "verified": true},
    "China": {"name": "Work permit (no post-study visa)", "duration": "No post-study visa; an employer-sponsored work permit (1 year at first)", "note": "There is no post-study job-search visa; a graduate needs an employer and a work permit, and the national notice allows some graduates to be employed subject to conditions and quotas.", "source_url": "https://english.beijing.gov.cn/latest/lawsandpolicies/202005/t20200514_1897759.html", "verified": false},
    'Global':      null,
};

const UC_SCHOLARSHIPS = {
    'Bangladesh': [
        { icon: '🎓', name: 'University Merit Scholarships', desc: 'BUET, DU, NSU and BRAC offer merit-based waivers (25–100%) for high O/A Level scores. Apply directly to the institution.', value: 'Up to 100% tuition waiver' },
        { icon: '🌐', name: 'Government/Private Scholarships', desc: 'Bangladesh Government Technical Assistance Scholarship; Prime Minister\'s Education Assistance Trust Fund for meritorious students.', value: 'Varies' },
    ],
    'UK': [
        { icon: '🏛️', name: 'Chevening Scholarship', desc: 'UK Government flagship scholarship for outstanding students. Covers tuition, living expenses and flights. Extremely competitive.', value: 'Full funding (Masters)' },
        { icon: '🎓', name: 'Commonwealth Scholarship', desc: 'For Commonwealth nationals. Covers fees, living costs, return travel. Applied through your national agency.', value: 'Full funding' },
        { icon: '⚡', name: 'GREAT Scholarship', desc: 'British Council and UK university partnership. One-year taught Masters scholarships. Over 300 awards available.', value: '£10,000+ tuition contribution' },
        { icon: '📚', name: 'Rhodes Scholarship (Oxford)', desc: 'World\'s oldest international scholarship. Covers all fees and living costs at Oxford. Highly competitive.', value: 'Full funding (2 yrs)' },
    ],
    'US': [
        { icon: '🌍', name: 'Fulbright Foreign Student Program', desc: 'US State Department scholarship for graduate study. Apply through local Fulbright commission. Very prestigious.', value: 'Full funding (Masters/PhD)' },
        { icon: '🏫', name: 'University Merit Aid', desc: 'Many US universities offer merit scholarships for exceptional international undergraduates (e.g. MIT, NYU, Rochester, Case Western).', value: '$10,000–$60,000/year' },
        { icon: '🔬', name: 'NSF & Research Fellowships', desc: 'For PhD-track students in STEM fields. Graduate Research Fellowship Program (GRFP) provides stipend + tuition.', value: '$37,000 stipend/year' },
    ],
    'Canada': [
        { icon: '🍁', name: 'Vanier Canada Graduate Scholarship', desc: 'For doctoral students demonstrating academic excellence and leadership. $50,000/year for 3 years.', value: '$50,000/year (PhD)' },
        { icon: '🌏', name: 'Canada-ASEAN Scholarships & Educational Exchanges', desc: 'Short-term exchange/study awards for students from ASEAN countries including Bangladesh. Applied through Canadian embassies.', value: 'Full funding (exchange)' },
        { icon: '🏛️', name: 'University of Toronto / UBC Scholarships', desc: 'International Student Awards at UofT (up to $15,000) and International Major Entrance Scholarship at UBC (up to CAD $40,000 over 4 years).', value: 'Up to CAD $40,000' },
    ],
    'Australia': [
        { icon: '🦘', name: 'Australia Awards Scholarship', desc: 'Fully funded scholarships for students from developing countries including Bangladesh. Covers tuition, living, travel and health insurance.', value: 'Full funding' },
        { icon: '🏫', name: 'University International Scholarships', desc: 'All Group of Eight (Go8) universities offer merit scholarships for high-achieving internationals. Melbourne, ANU, UNSW, UQ all have dedicated international awards.', value: 'AUD 5,000–30,000/year' },
        { icon: '🌏', name: 'Destination Australia', desc: 'For students willing to study in regional Australia. Up to AUD $15,000/year for living costs.', value: 'AUD 15,000/year' },
    ],
    'Singapore': [
        { icon: '🇸🇬', name: 'ASEAN Undergraduate Scholarship', desc: 'For citizens of ASEAN countries (including Bangladesh). Full tuition + living allowance at NUS/NTU/SMU. Bond-free for outstanding students.', value: 'Full tuition + SGD 5,800/year stipend' },
        { icon: '🎓', name: 'NUS/NTU Merit Scholarships', desc: 'Individual institutions offer merit-based awards for top A Level performers. Highly competitive. Bond to work in Singapore for 3–6 years post-graduation.', value: 'Full tuition + allowance' },
        { icon: '🏢', name: 'DSTA / A*STAR Scholarships', desc: 'Government-linked scholarships for engineering, CS and science students. Bond-based. Includes internship placements.', value: 'Full funding + stipend' },
    ],
    'Germany': [
        { icon: '🇩🇪', name: 'DAAD Scholarship', desc: 'German Academic Exchange Service — the world\'s largest international scholarship programme. Masters, PhD and postdoc awards available.', value: '€934/month + tuition' },
        { icon: '🔬', name: 'Humboldt Research Fellowship', desc: 'For postdoctoral and experienced researchers. Highly prestigious. Covers living costs in Germany.', value: '€2,670/month' },
        { icon: '🏛️', name: 'Heinrich Böll / Konrad Adenauer Foundations', desc: 'Political foundations offering scholarships for outstanding Master\'s and PhD students with civic engagement.', value: '€934/month + benefits' },
    ],
    'Japan': [
        { icon: '🇯🇵', name: 'MEXT (Monbukagakusho) Scholarship', desc: 'Japanese Government scholarship. Covers full tuition, accommodation allowance (¥117,000/month) and return flights. Applied through Japanese embassy.', value: 'Full funding + ¥117,000/month' },
        { icon: '📘', name: 'JASSO Scholarship', desc: 'Japan Student Services Organization provides monthly scholarships (¥48,000–¥53,000) for enrolled international students. Applied after arrival.', value: '¥48,000–53,000/month' },
        { icon: '🏫', name: 'University Scholarships (Waseda, Keio, etc.)', desc: 'Major private universities offer their own scholarships covering 50–100% of tuition for academically exceptional international students.', value: '50–100% tuition waiver' },
    ],
    'South Korea': [
        { icon: '🇰🇷', name: 'Korean Government Scholarship Program (KGSP/GKS)', desc: 'Fully funded scholarship for undergraduate and graduate study in South Korea. Covers tuition, living expenses (KRW 900,000/month), Korean language training and flights.', value: 'Full funding + KRW 900,000/month' },
        { icon: '🏛️', name: 'KAIST / POSTECH Scholarships', desc: 'Both universities offer full-tuition waivers + monthly stipend (KRW 300,000–500,000) to all accepted international undergraduate students.', value: 'Full tuition + monthly stipend' },
        { icon: '📚', name: 'Global Korea Scholarship (GKS)', desc: 'Separate from KGSP — targets partner institutions. Includes Korean language course before academic start.', value: 'Full funding' },
    ],
    'New Zealand': [
        { icon: '🥝', name: 'NZ ASEAN Scholarships', desc: 'New Zealand Government scholarships for students from ASEAN countries. Covers tuition and living costs for postgraduate study.', value: 'Full funding (postgrad)' },
        { icon: '🌱', name: 'NZ Development Scholarships', desc: 'For students from developing countries. Covers tuition, living allowance and return travel.', value: 'Full funding' },
        { icon: '🏫', name: 'University of Auckland International Scholarship', desc: 'Merit-based awards from NZD 5,000 to full tuition for high-achieving international undergraduate applicants.', value: 'NZD 5,000 – full tuition' },
    ],
    'Malaysia': [
        { icon: '🇲🇾', name: 'Malaysia International Scholarship (MIS)', desc: 'Malaysian Government scholarship for outstanding international students at Malaysian public universities. Covers tuition, living allowance and return flights.', value: 'Full funding' },
        { icon: '🎓', name: 'PETRONAS Education Scholarship (PES)', desc: 'For Engineering and Technology students at Petronas University (UTP). Full sponsorship with guaranteed employment at PETRONAS upon graduation.', value: 'Full funding + employment' },
        { icon: '🏫', name: 'University Merit Scholarships', desc: 'Monash Malaysia, Taylor\'s, Sunway and APU offer merit scholarships (up to 50%) for A Level high achievers. Apply through individual universities.', value: 'Up to 50% tuition waiver' },
    ],
    'UAE': [
        { icon: '🏛️', name: 'Khalifa University Scholarship', desc: 'Full tuition waiver + AED 3,000/month stipend for outstanding international students at Khalifa University. One of the UAE\'s most generous awards.', value: 'Full tuition + AED 3,000/month' },
        { icon: '🌍', name: 'NYUAD Financial Aid', desc: 'NYU Abu Dhabi meets 100% of demonstrated financial need for all admitted students. One of the world\'s most generous need-based aid programmes.', value: 'Up to full need coverage' },
        { icon: '🎓', name: 'AUS/AUD Merit Scholarships', desc: 'American University of Sharjah and American University in Dubai offer merit scholarships (10–50% tuition reduction) for strong A Level performers.', value: '10–50% tuition waiver' },
    ],
    'Netherlands': [
        { icon: '🌷', name: 'Holland Scholarship', desc: 'Dutch Ministry of Education scholarship for non-EU students. One-time award of €5,000. Available at most Dutch universities for Bachelor\'s and Master\'s programmes.', value: '€5,000 one-time' },
        { icon: '🏛️', name: 'Erasmus Mundus Joint Masters', desc: 'EU-funded scholarship for exceptional students from any country. Covers full tuition + €1,400/month living costs. Highly competitive and prestigious.', value: 'Full funding + €1,400/month' },
        { icon: '🎓', name: 'TU Delft Excellence Scholarship', desc: 'For top international MSc applicants at TU Delft. Full tuition + €15,000 living allowance per year. Highly selective.', value: 'Full tuition + €15,000/year' },
    ],
    'Ireland': [
        { icon: '🍀', name: 'Government of Ireland International Education Scholarship', desc: 'Prestigious scholarship for non-EU students to study at Irish HEIs. Covers €10,000 fee contribution + €3,000 stipend per year. Open to all undergraduate and postgraduate programmes.', value: '€10,000 + €3,000/year' },
        { icon: '🏛️', name: 'TCD Global Excellence Scholarship', desc: 'Trinity College Dublin merit awards for exceptional international undergraduate students. €5,000–€10,000 per year.', value: '€5,000–€10,000/year' },
        { icon: '🌍', name: 'UCD Global Graduate Awards', desc: 'University College Dublin scholarships for high-achieving international students (Masters and PhD). Covers full or partial tuition.', value: 'Up to full tuition' },
    ],
    'Hong Kong': [
        { icon: '🏆', name: 'Hong Kong PhD Fellowship Scheme (HKPFS)', desc: 'Hong Kong Research Grants Council flagship scheme — one of Asia\'s most prestigious PhD scholarships. HKD 27,600/month + HKD 13,800 travel allowance. All HK universities participate.', value: 'HKD 27,600/month' },
        { icon: '🎓', name: 'HKU / HKUST / CUHK Entrance Scholarships', desc: 'All three universities offer merit entrance awards for outstanding international applicants. Awards range from HKD 40,000 to full tuition. Apply at time of admission.', value: 'HKD 40,000 – full tuition' },
        { icon: '🌏', name: 'Reaching Out Award', desc: 'HKSAR Government award for non-local students to attend international conferences or development programmes. Adds to funding portfolio.', value: 'Up to HKD 10,000' },
    ],
    'Sweden': [
        { icon: '🌹', name: 'Swedish Institute Scholarship for Global Professionals (SISGP)', desc: 'Covers full tuition fees + SEK 13,000/month living allowance for Master\'s study in Sweden. Extremely competitive (2% acceptance rate). Leadership potential is key criterion.', value: 'Full tuition + SEK 13,000/month' },
        { icon: '🏛️', name: 'Linneaus-Palme Exchange Programme', desc: 'Swedish university-to-university exchange scholarship funded by SIDA. For students from developing countries including Bangladesh.', value: 'Living costs covered' },
        { icon: '🎓', name: 'KTH / Chalmers / SSE Scholarships', desc: 'University-specific merit scholarships (partial to full tuition waivers) for outstanding international Master\'s applicants. Apply at time of admission.', value: 'Partial to full tuition waiver' },
    ],
    'China': [
        { icon: '🐉', name: 'Chinese Government Scholarship (CSC Scholarship)', desc: 'Ministry of Education China\'s flagship scholarship. Covers full tuition + accommodation + monthly stipend (CNY 2,500–3,500/month) + return flights. Available for undergraduate, Masters and PhD.', value: 'Full funding + CNY 2,500–3,500/month' },
        { icon: '🏛️', name: 'Provincial / University Scholarships', desc: 'Many Chinese provinces and universities (Tsinghua, PKU, SJTU, Fudan etc.) offer their own additional scholarships on top of CSC. Can be combined for maximum support.', value: 'CNY 15,000–30,000/year additional' },
        { icon: '🌏', name: 'Confucius Institute Scholarship', desc: 'Hanban (Chinese International Chinese Education Foundation) scholarships for Chinese language and culture study. Covers tuition and board. Good entry pathway before degree programmes.', value: 'Full funding (language year)' },
    ],
    'Global': [
        { icon: '🌍', name: 'Aga Khan Foundation Scholarship', desc: 'For outstanding students from developing countries pursuing postgraduate study. Need-based; priority to candidates with limited funding options.', value: '50% grant + 50% loan' },
        { icon: '🔬', name: 'Gates Cambridge Scholarship', desc: 'For postgraduate study at Cambridge University. Full funding. One of the most prestigious awards globally.', value: 'Full funding (Cambridge)' },
    ],
};

const UC_NATIONALITY = {
    'UK': {
        title: 'Approx. international student origins — top UK universities',
        rows: [
            { label: 'China', pct: 34 }, { label: 'India', pct: 15 }, { label: 'USA', pct: 8 },
            { label: 'Nigeria', pct: 5 }, { label: 'Pakistan', pct: 4 }, { label: 'Bangladesh', pct: 3 },
            { label: 'Other', pct: 31 },
        ],
    },
    'US': {
        title: 'Approx. international student origins — top US universities',
        rows: [
            { label: 'China', pct: 35 }, { label: 'India', pct: 21 }, { label: 'South Korea', pct: 5 },
            { label: 'Canada', pct: 3 }, { label: 'Saudi Arabia', pct: 3 }, { label: 'Brazil', pct: 2 },
            { label: 'Other', pct: 31 },
        ],
    },
    'Canada': {
        title: 'Approx. international student origins — top Canadian universities',
        rows: [
            { label: 'India', pct: 41 }, { label: 'China', pct: 12 }, { label: 'Nigeria', pct: 6 },
            { label: 'France', pct: 4 }, { label: 'USA', pct: 3 }, { label: 'Bangladesh', pct: 3 },
            { label: 'Other', pct: 31 },
        ],
    },
    'Australia': {
        title: 'Approx. international student origins — top Australian universities',
        rows: [
            { label: 'China', pct: 38 }, { label: 'India', pct: 18 }, { label: 'Nepal', pct: 6 },
            { label: 'Vietnam', pct: 5 }, { label: 'South Korea', pct: 3 }, { label: 'Bangladesh', pct: 3 },
            { label: 'Other', pct: 27 },
        ],
    },
    'Singapore': {
        title: 'Approx. international student origins — NUS / NTU',
        rows: [
            { label: 'China', pct: 28 }, { label: 'India', pct: 18 }, { label: 'Malaysia', pct: 12 },
            { label: 'Indonesia', pct: 8 }, { label: 'South Korea', pct: 5 }, { label: 'Vietnam', pct: 4 },
            { label: 'Other', pct: 25 },
        ],
    },
    'Germany': {
        title: 'Approx. international student origins — top German universities',
        rows: [
            { label: 'India', pct: 16 }, { label: 'China', pct: 14 }, { label: 'Syria', pct: 6 },
            { label: 'Turkey', pct: 5 }, { label: 'Iran', pct: 4 }, { label: 'Cameroon', pct: 3 },
            { label: 'Other', pct: 52 },
        ],
    },
    'Japan': {
        title: 'Approx. international student origins — top Japanese universities',
        rows: [
            { label: 'China', pct: 47 }, { label: 'Vietnam', pct: 14 }, { label: 'Nepal', pct: 6 },
            { label: 'South Korea', pct: 5 }, { label: 'Indonesia', pct: 4 }, { label: 'Bangladesh', pct: 3 },
            { label: 'Other', pct: 21 },
        ],
    },
    'South Korea': {
        title: 'Approx. international student origins — KAIST / SNU',
        rows: [
            { label: 'China', pct: 37 }, { label: 'Vietnam', pct: 11 }, { label: 'USA', pct: 8 },
            { label: 'Japan', pct: 5 }, { label: 'Mongolia', pct: 4 }, { label: 'Bangladesh', pct: 3 },
            { label: 'Other', pct: 32 },
        ],
    },
    'New Zealand': {
        title: 'Approx. international student origins — University of Auckland',
        rows: [
            { label: 'China', pct: 36 }, { label: 'India', pct: 16 }, { label: 'South Korea', pct: 7 },
            { label: 'Japan', pct: 5 }, { label: 'USA', pct: 4 }, { label: 'Bangladesh', pct: 3 },
            { label: 'Other', pct: 29 },
        ],
    },
    'Malaysia': {
        title: 'Approx. international student origins — Malaysian universities',
        rows: [
            { label: 'China', pct: 22 }, { label: 'Bangladesh', pct: 14 }, { label: 'Indonesia', pct: 12 },
            { label: 'Pakistan', pct: 7 }, { label: 'India', pct: 6 }, { label: 'Nigeria', pct: 5 },
            { label: 'Other', pct: 34 },
        ],
    },
    'UAE': {
        title: 'Approx. international student origins — UAE universities',
        rows: [
            { label: 'India', pct: 28 }, { label: 'Pakistan', pct: 14 }, { label: 'Egypt', pct: 8 },
            { label: 'Jordan', pct: 6 }, { label: 'Bangladesh', pct: 5 }, { label: 'Philippines', pct: 4 },
            { label: 'Other', pct: 35 },
        ],
    },
    'Netherlands': {
        title: 'Approx. international student origins — Dutch universities',
        rows: [
            { label: 'Germany', pct: 22 }, { label: 'China', pct: 12 }, { label: 'Belgium', pct: 7 },
            { label: 'India', pct: 6 }, { label: 'UK', pct: 5 }, { label: 'Bangladesh', pct: 2 },
            { label: 'Other', pct: 46 },
        ],
    },
    'Ireland': {
        title: 'Approx. international student origins — Irish universities',
        rows: [
            { label: 'India', pct: 24 }, { label: 'China', pct: 15 }, { label: 'USA', pct: 9 },
            { label: 'Nigeria', pct: 6 }, { label: 'Pakistan', pct: 4 }, { label: 'Bangladesh', pct: 3 },
            { label: 'Other', pct: 39 },
        ],
    },
    'Hong Kong': {
        title: 'Approx. international student origins — HKU / HKUST / CUHK',
        rows: [
            { label: 'Mainland China', pct: 38 }, { label: 'India', pct: 9 }, { label: 'South Korea', pct: 6 },
            { label: 'USA', pct: 5 }, { label: 'Malaysia', pct: 4 }, { label: 'Bangladesh', pct: 2 },
            { label: 'Other', pct: 36 },
        ],
    },
    'Sweden': {
        title: 'Approx. international student origins — Swedish universities',
        rows: [
            { label: 'India', pct: 18 }, { label: 'China', pct: 12 }, { label: 'Pakistan', pct: 7 },
            { label: 'Iran', pct: 6 }, { label: 'Bangladesh', pct: 4 }, { label: 'Nigeria', pct: 3 },
            { label: 'Other', pct: 50 },
        ],
    },
    'China': {
        title: 'Approx. international student origins — Chinese universities',
        rows: [
            { label: 'South Korea', pct: 16 }, { label: 'Thailand', pct: 10 }, { label: 'Pakistan', pct: 9 },
            { label: 'India', pct: 6 }, { label: 'Russia', pct: 5 }, { label: 'Bangladesh', pct: 4 },
            { label: 'Other', pct: 50 },
        ],
    },
};

// Maps a QS directory country name (full name, e.g. "United States") to the
// short key UC_NATIONALITY is indexed by (e.g. "US") — only countries with
// real published international-student-origin data are covered.
const QS_TO_NATIONALITY_KEY = {
    'United Kingdom': 'UK', 'United States': 'US', 'Canada': 'Canada', 'Australia': 'Australia',
    'Singapore': 'Singapore', 'Germany': 'Germany', 'Japan': 'Japan', 'South Korea': 'South Korea',
    'New Zealand': 'New Zealand', 'Malaysia': 'Malaysia', 'United Arab Emirates': 'UAE',
    'Netherlands': 'Netherlands', 'Ireland': 'Ireland', 'Hong Kong': 'Hong Kong',
    'Sweden': 'Sweden', 'China': 'China',
};

function renderQsNationalityCard(qsCountryName) {
    const card = document.getElementById('qs-nationality-card');
    const data = UC_NATIONALITY[QS_TO_NATIONALITY_KEY[qsCountryName]];
    if (!data) { card.style.display = 'none'; return; }

    document.getElementById('qs-nationality-title').textContent = data.title;
    document.getElementById('qs-nationality-body').innerHTML = data.rows.map(r => `
        <div class="nat-row">
            <span class="nat-label">${r.label}</span>
            <div class="nat-bar-track"><div class="nat-bar-fill" style="width:${r.pct}%"></div></div>
            <span class="nat-pct">${r.pct}%</span>
        </div>`).join('');
    card.style.display = '';
}

function updateUcCountryExtras(country) {
    // ── University dropdown ───────────────────────────────────────────────
    // Only universities Arrow has checked entries for in this subject area and country, so a target is never
    // matched to the wrong one.
    const uniSel = document.getElementById('uc-university');
    uniSel.innerHTML = '<option value="">Any university in this country</option>';
    const career = document.getElementById('uc-career')?.value;
    if (!_verdictOff()) fetch(`${API_BASE}/api/universities/names?career=${encodeURIComponent(career || '')}&country=${encodeURIComponent(country)}`)
        .then(r => r.ok ? r.json() : []).catch(() => [])
        .then(names => names.forEach(u => {
            const opt = document.createElement('option');
            opt.value = u; opt.textContent = u;
            uniSel.appendChild(opt);
        }));

    // ── Post-grad visa card ───────────────────────────────────────────────
    const visaCard = document.getElementById('uc-visa-card');
    const visa = UC_VISA_DATA[country];
    if (visa) {
        document.getElementById('uc-visa-title').textContent = `Work after you graduate in ${['UK', 'US', 'UAE', 'Netherlands'].includes(country) ? 'the ' : ''}${country}`;
        document.getElementById('uc-visa-body').innerHTML = `
            <div class="visa-item">
                <div class="visa-item-name">Visa or permit</div>
                <div class="visa-item-val">${_esc(visa.name)}</div>
            </div>
            <div class="visa-item">
                <div class="visa-item-name">Duration</div>
                <div class="visa-item-val">${_esc(visa.duration)}</div>
            </div>
            <div class="visa-item" style="grid-column:1/-1">
                <div class="visa-item-name">What it allows</div>
                <div class="visa-item-note">${_esc(visa.note)}</div>
            </div>
            <p class="visa-source"><a href="${_esc(visa.source_url)}" target="_blank" rel="noopener noreferrer">The government's page<span class="sr-only"> (opens in a new tab)</span></a>, ${visa.verified ? 'checked November 2026' : 'not fully confirmed: check it before you rely on this'}. Rules change; this is a summary for bachelor's graduates.</p>`;
        visaCard.style.display = '';
    } else {
        visaCard.style.display = 'none';
    }
}

function renderNationalityCard(country) {
    const card = document.getElementById('uc-nationality-card');
    const data = UC_NATIONALITY[country];
    if (!data) { card.style.display = 'none'; return; }

    document.getElementById('uc-nationality-title').textContent = data.title;
    document.getElementById('uc-nationality-body').innerHTML = data.rows.map(r => `
        <div class="nat-row">
            <span class="nat-label">${r.label}</span>
            <div class="nat-bar-track"><div class="nat-bar-fill" style="width:${r.pct}%"></div></div>
            <span class="nat-pct">${r.pct}%</span>
        </div>`).join('') +
        `<p style="font-size:.7rem;color:var(--text-muted);margin-top:.75rem">Approximate figures based on UKCISA, IIE Open Doors, IRCC, IEAA, DAAD, and JASSO annual reports. Percentages are rounded and vary by institution.</p>`;
    card.style.display = '';
}

function renderScholarshipCard(country) {
    const card = document.getElementById('uc-scholarship-card');
    const list = UC_SCHOLARSHIPS[country] || UC_SCHOLARSHIPS['Global'];
    if (!list || !list.length) { card.style.display = 'none'; return; }

    document.getElementById('uc-scholarship-body').innerHTML = list.map(s => `
        <div class="scholarship-item">
            <div>
                <div class="scholarship-name">${s.name}</div>
                <div class="scholarship-desc">${s.desc}</div>
                <span class="scholarship-value">${s.value}</span>
            </div>
        </div>`).join('');
    card.style.display = '';
}

// Wire up country change handler
document.getElementById('uc-country').addEventListener('change', function () {
    updateUcCountryExtras(this.value);
});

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
            body: JSON.stringify({ event_type: action, event_data: { detail, ...extraData }, visitor_id: _visitorId() }),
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
    ['home', 'Today', 'Your day in one place: what is due this week, a countdown to each exam, and a plan for the time you have.'],
    ['subjects', 'My Subjects', 'A card for each subject you take, with its exam date, your grade now and your latest past-paper score.'],
    ['work', 'My Work', 'Homework, tests, exams and revision, sorted by when they are due. Tick work off as you finish it.'],
    ['focus', 'Focus Mode', 'Pick a subject, and a task or a block from today\'s plan, then a length. The menu hides while the timer runs, and the minutes go into Progress and your plan.'],
    ['progress', 'Progress', 'Your scores, weakest topics, study time and work done over the weeks, and a Grade Tracker. Log a full past paper\'s mark in Past Papers and, for Physics 5054, it shows the grade.'],
    ['learning', 'My Learning', 'Each of your subjects with its past papers, practice questions, notes quiz and answer checker, one click away.'],
    ['diagnostics', 'Scripted', 'Photograph a handwritten answer. Scripted marks it against the mark scheme and lists the marking points you earned and missed.'],
    ['past-papers', 'Past Papers', 'Type the code printed on a Cambridge paper to get its question paper, mark scheme, examiner report and grade thresholds. Open a paper to solve it on the answer pad beside it, then check an answer or ask Arrow AI.'],
    ['notes-quiz', 'Notes → Questions', 'Photograph your notes and get a quiz on exactly what is in them, with your short answers marked.'],
    ['mocktests', 'Test Yourself', 'Practice questions by topic, and a weak-topic test on what you keep getting wrong.'],
    ['dashboard', 'Subject Analytics', 'Pass rates and the grade spread for Cambridge O Level and A Level subjects, from Cambridge\'s own results.'],
    ['advisor', 'O Level Advisor', 'Checks your O Level subjects against the degree you want and warns you when one is missing.'],
    ['al-advisor', 'A Level Advisor', 'From your O Level results to an A Level choice and the degrees it leads to.'],
    ['uni-checker', 'University Checker', 'Your A Level grades against real university entry requirements and QS ranks.'],
    ['scholarships', 'Scholarship Finder', 'Real scholarships ranked by how well you fit, with an email 14 days before each deadline.'],
    ['profile', 'Your profile', 'Your files, notes quizzes and activity. That is the whole tour: pick any tool in the sidebar to start.'],
];
// On the live site the tour skips the advice tools while they're being redesigned.
if (document.documentElement.dataset.verdict === 'off') {
    for (let k = TOUR_STEPS.length - 1; k >= 0; k--) if (_VERDICT_TABS.has(TOUR_STEPS[k][0])) TOUR_STEPS.splice(k, 1);
}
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
    if (data?.role === 'guardian') document.documentElement.dataset.role = 'guardian';
    else delete document.documentElement.dataset.role;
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
    const tabNow = appState.currentTab;
    if (tabNow && ((_isGuardian() && !_GUARDIAN_TABS.has(tabNow)) || (signedIn && !_isGuardian() && tabNow === 'students'))) switchTab(tabNow);
    if (signedIn && _tourPending() && !_isGuardian()) setTimeout(startTour, 60);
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

// Hackathon demo: one click signs in to a sample account (the server allows it only on the demo environment).
document.querySelectorAll('[data-demo-sign-in]').forEach(btn => btn.addEventListener('click', async () => {
    const errEl = document.getElementById('demo-signin-error');
    const label = btn.textContent;
    errEl.hidden = true;
    btn.disabled = true; btn.textContent = 'Signing in…';
    try {
        const data = await authFetch('/api/auth/demo', { who: btn.dataset.demoSignIn });
        authSave(data);
        authUpdateUI();
        closeModal();
        if (data.role === 'guardian') switchTab('students');
    } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
    } finally {
        btn.disabled = false; btn.textContent = label;
    }
}));
document.getElementById('demo-team-signin')?.addEventListener('click', () => {
    document.documentElement.classList.add('demo-team');
    document.getElementById('login-email')?.focus();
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
            role: document.querySelector('input[name="reg-role"]:checked')?.value || 'student',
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
    return _verdictOff() && (_HIDDEN_TOOL_ACTIONS.has(e.action) || (e.action === 'tab_visit' && _VERDICT_TABS.has(e.detail)));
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
    _loadSharing();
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

// ============================================================
// Grades Overview — read-only summary of all saved grades (all three
// buckets) plus an AI commentary that's only regenerated when the grades
// actually change (see backend grades_overview_service.py), downloadable
// as an image.
// ============================================================
const _GRADE_BUCKET_LABELS = { M: 'Middle school', O: 'O Level results', A: 'A Level results' };
// Top grades in teal, every other grade in plain ink: a grade is information, not a warning, so no amber or red.
const _GRADE_COLORS = { 'A*': '#2a6f70', 'A+': '#2a6f70', 'A': '#2a6f70' };
let _gradesOverviewData = null;

function _groupGradesByBucket(records) {
    const byBucket = {};
    records.forEach(r => { (byBucket[r.level] = byBucket[r.level] || []).push(r); });
    return { byBucket, buckets: ['M', 'O', 'A', 'J', 'S', 'H'].filter(b => byBucket[b] && byBucket[b].length) };
}

// The download button is off until there are grades to draw, so it never has to say "wait".
function _gradesDownloadReady(ready, why) {
    const btn = document.getElementById('profile-grades-download-btn');
    if (!btn) return;
    btn.disabled = !ready;
    btn.title = ready ? '' : why;
}

async function renderProfileGradesOverview() {
    const contentEl = document.getElementById('profile-grades-content');
    _gradesOverviewData = null;
    _gradesDownloadReady(false, 'Your grades are loading.');
    contentEl.innerHTML = '<p style="color:var(--text-secondary);font-size:.85rem">Loading your grades…</p>';
    const data = await apiFetch('/api/profile/grades-overview');
    if (!data) {
        contentEl.innerHTML = '<p style="color:var(--text-secondary);font-size:.85rem">Arrow couldn\'t load your grades just now. Open this tab again in a minute.</p>';
        _gradesDownloadReady(false, 'Your grades didn\'t load.');
        return;
    }
    _gradesOverviewData = data;
    const { byBucket, buckets } = _groupGradesByBucket(data.records);
    _gradesDownloadReady(buckets.length > 0, 'No grades to download yet.');

    if (!buckets.length) {
        contentEl.innerHTML = _verdictOff()
            ? '<p style="color:var(--text-secondary);font-size:.85rem">No grades saved yet. Arrow\'s grade tools are being redesigned; grades you save with them will show here.</p>'
            : '<p style="color:var(--text-secondary);font-size:.85rem">No grades saved yet. Enter them in the O Level Advisor, A Level Advisor or University Checker and they\'ll show up here.</p>';
        return;
    }

    contentEl.innerHTML = buckets.map(b => `
        <div style="margin-bottom:18px">
            <h5 style="font-size:.78rem;color:var(--text-secondary);margin:0 0 8px">${_esc(_GRADE_BUCKET_LABELS[b])}</h5>
            <div style="display:flex;flex-wrap:wrap;gap:8px">
                ${byBucket[b].map(r => `
                    <div style="display:flex;align-items:center;gap:8px;background:var(--bg-secondary);border:1px solid var(--border-color);border-radius:8px;padding:6px 12px">
                        <span style="font-size:.85rem">${_esc(r.subject_name)}</span>
                        <span style="font-weight:700;font-size:.85rem;color:${_GRADE_COLORS[r.grade.toUpperCase()] ? 'var(--accent-strong)' : 'var(--text-primary)'}">${_esc(r.grade)}</span>
                    </div>`).join('')}
            </div>
        </div>`).join('') + `
        <div style="margin-top:20px;padding:16px;background:var(--bg-secondary);border-radius:10px;border:1px solid var(--border-color)">
            <h5 style="font-size:.78rem;color:var(--text-accent);margin:0 0 8px">Arrow's take</h5>
            <p style="font-size:.88rem;line-height:1.6;margin:0;color:var(--text-primary)">${_esc(data.commentary)}</p>
        </div>${_aiNotice('commentary')}`;
}

async function _downloadGradesOverviewImage(data) {
    const body = _dlCardShell('Grades overview', 'Every grade saved to your Arrow profile');
    const { byBucket, buckets } = _groupGradesByBucket(data.records);

    body.innerHTML = (buckets.length ? buckets.map(b => `
        <div style="margin-bottom:18px">
            <h3 style="font-size:.8rem;color:#64748b;margin:0 0 8px">${_esc(_GRADE_BUCKET_LABELS[b])}</h3>
            <div style="display:flex;flex-wrap:wrap;gap:8px">
                ${byBucket[b].map(r => `
                    <div style="display:flex;align-items:center;gap:8px;background:#f1f5f9;border-radius:8px;padding:6px 12px">
                        <span style="font-size:.85rem;color:#1e293b">${_esc(r.subject_name)}</span>
                        <span style="font-weight:700;font-size:.85rem;color:${_GRADE_COLORS[r.grade.toUpperCase()] || '#1e293b'}">${_esc(r.grade)}</span>
                    </div>`).join('')}
            </div>
        </div>`).join('') : '<p style="font-size:.85rem;color:#64748b">No grades recorded yet.</p>') + `
        <div style="margin-top:20px;padding:16px;background:#fff;border:1px solid #e2e8f0;border-radius:10px">
            <h3 style="font-size:.8rem;color:#2a6f70;margin:0 0 8px">Arrow's take</h3>
            <p style="font-size:.85rem;line-height:1.6;margin:0;color:#334155">${_esc(data.commentary)}</p>
        </div>`;

    await _downloadElementAsImage(document.getElementById('download-card-root'), 'arrow-grades-overview.png');
}

document.getElementById('profile-grades-download-btn').addEventListener('click', async () => {
    if (!_gradesOverviewData) return;   // the button is disabled until the grades load
    const btn = document.getElementById('profile-grades-download-btn');
    btn.disabled = true;
    const original = btn.innerHTML;
    btn.innerHTML = '<span class="loader"></span><span>Preparing…</span>';
    try {
        await _downloadGradesOverviewImage(_gradesOverviewData);
    } catch (err) {
        console.error('Grades overview download failed', err);
        showNoticeModal('Could not generate the image. Please try again.', 'Download failed');
    } finally {
        btn.disabled = false;
        btn.innerHTML = original;
        lucide.createIcons();
    }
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
        else if (btn.dataset.panel === 'profile-panel-grades') renderProfileGradesOverview();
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
    const [ar, vr] = await Promise.all([
        fetch('/admin/analytics', authHeader).catch(() => null),
        fetch('/admin/analytics/visits', authHeader).catch(() => null),
    ]);
    _adminAnalyticsData = ar && ar.ok ? await ar.json().catch(() => null) : null;
    _adminVisitsData = vr && vr.ok ? await vr.json().catch(() => null) : null;
    if (_adminAnalyticsData || _adminVisitsData) {
        document.getElementById('admin-audience').style.display = '';
        for (const aud of ['external', 'admin']) {
            const v = _adminVisitsData?.[aud];
            document.getElementById(`aud-count-${aud}`).textContent = v ? `(${v.unique_visitors_all_time} unique, ${v.visits_all_time} visits, all time)` : '';
        }
        _renderAdminAnalytics(_adminAudience);
    }
}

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
            tile('Unique visitors, all time', vd.unique_visitors_all_time) +
            tile('Visits, all time', vd.visits_all_time) +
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
            ${found.qp.available ? `<button type="button" class="btn btn-small" data-pp-log="${_esc(found.qp.file)}" data-pp-title="${_esc(title)}"><i data-lucide="clipboard-pen"></i>Log my score</button>` : ''}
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
// Old links to /overview#sign-in and /overview#create-account (now redirected to /today, hash kept); open the matching panel of the auth modal, then drop the hash.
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

    // Initialise UC supplementary data for default country
    const defaultCountry = document.getElementById('uc-country').value;
    updateUcCountryExtras(defaultCountry);

    // Auto-load dashboard data on first visit (Subject Analytics is hidden, and its API closed, while verdict is off)
    if (!_verdictOff()) setTimeout(loadDashboardStats, 500);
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
            _appendMsg('assistant', _verdictOff()
                ? 'Hello! Sign in to ask Arrow AI about past papers, topics and revision.'
                : 'Hello! Sign in to start chatting with Arrow AI about universities, subjects, and study abroad.');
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
            const replyEl = _appendMsg('assistant', reply);
            if (res.ok && !messages.querySelector('.ai-notice')) {
                replyEl.insertAdjacentHTML('afterend', _aiNotice('chat'));
                lucide.createIcons();
            }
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
                _appendMsg('assistant', _verdictOff()
                ? 'Ask me about a paper or a topic, why an answer lost marks, or how to revise for a subject.'
                : 'Ask me about a paper or a topic, why an answer lost marks, which subjects to take, or universities and scholarships.');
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

// ============================================================
// Study space (hackathon-works): Today, My Subjects, My Work, My Learning.
// The data is the student's own (/api/subjects/mine, /api/tasks, /api/paper-scores); see study_service.py.
// ============================================================
async function _studyApi(method, path, body) {
    const auth = authLoad();
    if (!auth?.token) return { ok: false, status: 401, data: null };
    try {
        const res = await fetch(`${API_BASE}${path}`, {
            method,
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        const data = await res.json().catch(() => null);
        if (res.status === 403) _showAccountStatusModal(data?.detail || 'Access denied. Please contact the admin.');
        return { ok: res.ok, status: res.status, data };
    } catch (e) {
        return { ok: false, status: 0, data: null };
    }
}
function _studyError(r, fallback) {
    const d = r?.data?.detail;
    if (typeof d === 'string') return d;
    return r?.status === 0 ? 'Arrow couldn\'t be reached. Check your connection and try again.' : fallback;
}

const _study = { subjects: null, setupOpen: false };
async function _studySubjects(force) {
    if (!_study.subjects || force) {
        const r = await _studyApi('GET', '/api/subjects/mine');
        _study.subjects = r.ok ? r.data : (_study.subjects || []);
    }
    return _study.subjects;
}
async function _studyTasks(includeDone = false) {
    const r = await _studyApi('GET', `/api/tasks${includeDone ? '?include_done=true' : ''}`);
    return r.ok ? r.data : [];
}

// ── Dates: due dates and exam dates are calendar days, read in the student's own time zone ──
function _ymd(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function _isoToLocal(iso) { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); }
function _daysUntil(iso) {
    const t = new Date();
    return Math.round((_isoToLocal(iso) - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / 86400000);
}
function _dayLabel(iso) {
    const d = _isoToLocal(iso);
    const opts = { day: 'numeric', month: 'short' };
    if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
    return d.toLocaleDateString('en-GB', opts);
}
function _dueWords(iso) {
    if (!iso) return 'No due date';
    const n = _daysUntil(iso);
    if (n < -1) return `${-n} days overdue`;
    if (n === -1) return 'Due yesterday';
    if (n === 0) return 'Due today';
    if (n === 1) return 'Due tomorrow';
    if (n < 7) return `Due ${_isoToLocal(iso).toLocaleDateString('en-GB', { weekday: 'long' })}`;
    return `Due ${_dayLabel(iso)}`;
}
function _examWords(iso) {
    if (!iso) return 'No exam date yet';
    const n = _daysUntil(iso);
    if (n < 0) return `Sat on ${_dayLabel(iso)}`;
    if (n === 0) return 'Today';
    return `${n} day${n === 1 ? '' : 's'} · ${_dayLabel(iso)}`;
}

const _GRADES = ['A*', 'A', 'B', 'C', 'D', 'E', 'U'];
function _gradeOptions(blank, value) {
    return `<option value="">${_esc(blank)}</option>` + _GRADES.map(g => `<option value="${g}"${g === value ? ' selected' : ''}>${g}</option>`).join('');
}
const _TASK_KINDS = { homework: 'Homework', test: 'Test', exam: 'Exam', revision: 'Revision' };
function _subjectName(code) { return _ppSubject(code)?.name || code; }

// ── Subject picker (Start here and My Subjects) ──
function _mountSubjectPicker(el, onAdded) {
    const id = el.id;
    el.innerHTML = `
        <div class="subject-picker__row">
            <div class="form-group"><label class="form-label" for="${id}-level">Level</label>
                <select id="${id}-level" class="styled-select"><option value="O">O Level</option><option value="A">A Level</option></select></div>
            <div class="form-group subject-picker__subject"><label class="form-label" for="${id}-code">Subject</label>
                <select id="${id}-code" class="styled-select"></select></div>
            <div class="form-group"><label class="form-label" for="${id}-date">Exam date <span class="form-label__note">optional</span></label>
                <input type="date" id="${id}-date" class="form-input"></div>
            <div class="form-group"><label class="form-label" for="${id}-grade">Grade now <span class="form-label__note">optional</span></label>
                <select id="${id}-grade" class="styled-select">${_gradeOptions('Not sure')}</select></div>
            <button type="button" class="btn btn-primary subject-picker__add" id="${id}-add"><i data-lucide="plus"></i> Add subject</button>
        </div>`;
    const level = el.querySelector(`#${id}-level`), code = el.querySelector(`#${id}-code`);
    el._fill = () => {
        const have = new Set((_study.subjects || []).map(s => s.code));
        code.innerHTML = '<option value="">Choose a subject</option>' + PP_SUBJECTS[level.value]
            .map(([c, n]) => `<option value="${c}"${have.has(c) ? ' disabled' : ''}>${_esc(n)} (${c})${have.has(c) ? ', added' : ''}</option>`).join('');
    };
    level.addEventListener('change', el._fill);
    el._fill();
    el.querySelector(`#${id}-add`).addEventListener('click', async () => {
        if (!code.value) { showFieldError(code, 'Choose a subject first.'); return; }
        const body = { code: code.value };
        const date = el.querySelector(`#${id}-date`).value, grade = el.querySelector(`#${id}-grade`).value;
        if (date) body.exam_date = date;
        if (grade) body.current_grade = grade;
        const r = await _studyApi('POST', '/api/subjects/mine', body);
        if (!r.ok) { showFieldError(code, _studyError(r, 'That subject couldn\'t be added. Try again.')); return; }
        _study.subjects = [...(_study.subjects || []), r.data];
        code.value = ''; el.querySelector(`#${id}-date`).value = ''; el.querySelector(`#${id}-grade`).value = '';
        el._fill();
        _announce(`${r.data.name} added.`);
        onAdded?.(r.data);
    });
    lucide.createIcons();
}

// ── Task form (Start here and My Work) ──
function _mountTaskForm(form, { onSaved, submitLabel = 'Add task' } = {}) {
    const id = form.id;
    form.innerHTML = `
        <div class="form-group"><label class="form-label" for="${id}-title">What is it?</label>
            <input type="text" id="${id}-title" class="form-input" maxlength="200" placeholder="e.g. Physics worksheet on forces" autocomplete="off"></div>
        <div class="task-form__row">
            <div class="form-group"><label class="form-label" for="${id}-kind">Kind</label>
                <select id="${id}-kind" class="styled-select">${Object.entries(_TASK_KINDS).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></div>
            <div class="form-group"><label class="form-label" for="${id}-subject">Subject</label>
                <select id="${id}-subject" class="styled-select"></select></div>
            <div class="form-group"><label class="form-label" for="${id}-due">Due <span class="form-label__note">optional</span></label>
                <input type="date" id="${id}-due" class="form-input"></div>
        </div>
        <div class="form-group"><label class="form-label" for="${id}-notes">Note <span class="form-label__note">optional</span></label>
            <textarea id="${id}-notes" class="form-input" rows="2" maxlength="2000"></textarea></div>
        <div class="task-form__btns">
            <button type="submit" class="btn btn-primary" id="${id}-submit">${submitLabel}</button>
            <button type="button" class="btn btn-secondary" id="${id}-cancel" hidden>Cancel</button>
        </div>`;
    const $ = s => form.querySelector(`#${id}-${s}`);
    form._fillSubjects = () => {
        const keep = $('subject').value;
        $('subject').innerHTML = '<option value="">No subject</option>' + (_study.subjects || [])
            .map(s => `<option value="${s.code}">${_esc(s.name)} (${s.code})</option>`).join('');
        $('subject').value = [...$('subject').options].some(o => o.value === keep) ? keep : '';
    };
    form._reset = () => {
        form._editing = null;
        $('title').value = ''; $('kind').value = 'homework'; $('subject').value = ''; $('due').value = ''; $('notes').value = '';
        $('submit').textContent = submitLabel;
        $('cancel').hidden = true;
        form.dispatchEvent(new CustomEvent('taskform:mode', { detail: { editing: false } }));
    };
    form._edit = t => {
        form._fillSubjects();
        form._editing = t.id;
        $('title').value = t.title; $('kind').value = t.kind; $('subject').value = t.subject_code || '';
        $('due').value = t.due_date || ''; $('notes').value = t.notes || '';
        $('submit').textContent = 'Save changes';
        $('cancel').hidden = false;
        form.dispatchEvent(new CustomEvent('taskform:mode', { detail: { editing: true } }));
        $('title').focus();
    };
    $('cancel').addEventListener('click', () => form._reset());
    form.addEventListener('submit', async e => {
        e.preventDefault();
        const title = $('title').value.trim();
        if (!title) { showFieldError($('title'), 'Give the task a name.'); return; }
        const body = { title, kind: $('kind').value, subject_code: $('subject').value || null,
                       due_date: $('due').value || null, notes: $('notes').value.trim() };
        const editing = form._editing;
        const r = editing ? await _studyApi('PATCH', `/api/tasks/${editing}`, body) : await _studyApi('POST', '/api/tasks', body);
        if (!r.ok) { showFieldError($('title'), _studyError(r, 'That task couldn\'t be saved. Try again.')); return; }
        form._reset();
        _announce(editing ? 'Task saved.' : `${title} added.`);
        onSaved?.(r.data);
    });
    form._fillSubjects();
}

function _taskRow(t, prefix, { editable = false } = {}) {
    const overdue = !t.done && t.due_date && _daysUntil(t.due_date) < 0;
    const cid = `${prefix}-task-${t.id}`;
    const when = t.done ? `Done${t.done_at ? ` ${_dayLabel(t.done_at.slice(0, 10))}` : ''}` : _dueWords(t.due_date);
    return `<li class="task-row${t.done ? ' task-row--done' : ''}${overdue ? ' task-row--overdue' : ''}" data-task-id="${t.id}">
        <input type="checkbox" class="task-row__check" id="${cid}"${t.done ? ' checked' : ''}>
        <div class="task-row__text">
            <label for="${cid}" class="task-row__title">${_esc(t.title)}</label>
            <span class="task-row__meta"><span class="task-chip">${_TASK_KINDS[t.kind] || 'Task'}</span>${t.subject_code ? `<span>${_esc(_subjectName(t.subject_code))}</span>` : ''}<span class="task-row__due">${when}</span></span>
            ${t.notes ? `<span class="task-row__note">${_esc(t.notes)}</span>` : ''}
        </div>
        ${editable ? `<span class="task-row__actions">
            ${t.done ? '' : `<button type="button" class="btn-text-sm" data-task-edit aria-label="Edit ${_esc(t.title)}">Edit</button>`}
            <button type="button" class="btn-text-sm" data-task-delete aria-label="Delete ${_esc(t.title)}">Delete</button></span>` : ''}
    </li>`;
}

// Ticking a task off (anywhere) saves it, then redraws the page it's on.
document.addEventListener('change', async e => {
    const box = e.target.closest?.('.task-row__check');
    if (!box) return;
    const id = box.closest('[data-task-id]').dataset.taskId;
    box.disabled = true;
    const r = await _studyApi('PATCH', `/api/tasks/${id}`, { done: box.checked });
    box.disabled = false;
    if (!r.ok) { box.checked = !box.checked; showNoticeModal(_studyError(r, 'That task couldn\'t be updated. Try again.'), 'Not saved'); return; }
    _announce(r.data.done ? `${r.data.title} done.` : `${r.data.title} moved back to your list.`);
    _refreshStudyPage();
});
function _refreshStudyPage() {
    const tab = appState.currentTab;
    if (tab === 'home') loadToday();
    else if (tab === 'work') loadMyWork();
    else if (tab === 'progress') loadProgress();
    else if (tab === 'focus') loadFocus();
    else if (tab === 'subjects') loadMySubjects();
}

// ── Today ──
async function loadToday() {
    const signedIn = !!authLoad()?.token;
    const home = document.getElementById('tab-home');
    document.getElementById('today-signed-out').hidden = signedIn;
    if (!signedIn) {
        _study.subjects = null; _study.setupOpen = false;
        document.getElementById('today-setup').hidden = true;
        document.getElementById('today-board').hidden = true;
        home.classList.remove('is-setup');
        return;
    }
    const subjects = await _studySubjects(true);
    if (!subjects.length) _study.setupOpen = true;
    document.getElementById('today-setup').hidden = !_study.setupOpen;
    home.classList.toggle('is-setup', _study.setupOpen);
    document.getElementById('today-board').hidden = _study.setupOpen;
    if (_study.setupOpen) { _renderSetup(); return; }

    _loadPlan(document.getElementById('today-plan-card'));
    const tasks = await _studyTasks();
    const due = tasks.filter(t => t.due_date && _daysUntil(t.due_date) <= 6);
    document.getElementById('today-due-list').innerHTML = due.length
        ? due.map(t => _taskRow(t, 'today')).join('')
        : `<li class="today-empty">Nothing due in the next seven days.${tasks.length ? '' : ' Add homework, tests and revision in My Work.'}</li>`;
    const exams = subjects.filter(s => s.exam_date && _daysUntil(s.exam_date) >= 0);
    document.getElementById('today-exam-list').innerHTML = exams.length
        ? exams.map(s => {
            const n = _daysUntil(s.exam_date);
            return `<li class="exam-row"><span class="exam-row__name">${_esc(s.name)} <span class="mono">${s.code}</span></span>
                <span class="exam-row__count"><strong class="mono">${n}</strong> ${n === 1 ? 'day' : 'days'}</span>
                <span class="exam-row__date">${_dayLabel(s.exam_date)}</span></li>`;
        }).join('')
        : '<li class="today-empty">Add exam dates in My Subjects to count down to them.</li>';
}

function _renderSetup() {
    const picker = document.getElementById('setup-subject-picker');
    if (!picker._fill) _mountSubjectPicker(picker, () => _renderSetupChips());
    else picker._fill();
    const form = document.getElementById('setup-task-form');
    if (!form._reset) _mountTaskForm(form, { onSaved: () => _wizGo('#tab-home', 3) });
    _renderSetupChips();
    _loadPlan(document.getElementById('setup-plan'));
}
function _renderSetupChips() {
    const list = document.getElementById('setup-subject-list');
    list.innerHTML = (_study.subjects || []).map(s => `<li class="subject-chip">${_esc(s.name)} <span class="mono">${s.code}</span>${s.exam_date ? ` · ${_dayLabel(s.exam_date)}` : ''}
        <button type="button" class="subject-chip__remove" data-remove-subject="${s.code}" aria-label="Remove ${_esc(s.name)}"><i data-lucide="x"></i></button></li>`).join('');
    document.getElementById('setup-task-form')._fillSubjects?.();
    lucide.createIcons();
}
document.getElementById('setup-subject-list').addEventListener('click', async e => {
    const b = e.target.closest('[data-remove-subject]');
    if (!b) return;
    const r = await _studyApi('DELETE', `/api/subjects/mine/${b.dataset.removeSubject}`);
    if (!r.ok) { showNoticeModal(_studyError(r, 'That subject couldn\'t be removed.'), 'Not removed'); return; }
    _study.subjects = (_study.subjects || []).filter(s => s.code !== b.dataset.removeSubject);
    document.getElementById('setup-subject-picker')._fill?.();
    _renderSetupChips();
});
_WIZ_CHECKS['setup-subjects'] = () => {
    const ok = !!(_study.subjects || []).length;
    if (!ok) showFieldError(document.getElementById('setup-subject-picker-code'), 'Add at least one subject first.');
    return ok;
};
document.getElementById('setup-finish-btn').addEventListener('click', () => {
    _study.setupOpen = false;
    loadToday();
    _announce('Set up. Here is your day.');
});

// ── Today's plan: ranked in code, arranged by AI, checked in code (planner_service.py) ──
const _PLAN_GO = {
    task: ['Open My Work', 'list-checks'],
    weak: ['Weak-topic test', 'target'],
    paper: ['Past papers', 'library'],
};
function _planWhat(b) {
    const bits = [b.detail];
    if (b.subject_name && b.kind !== 'paper' && b.kind !== 'revise') bits.push(b.subject_name);
    return bits.filter(Boolean).join(' · ');
}
function _renderPlan(root, plan) {
    const body = root.querySelector('[data-plan-body]');
    root._plan = plan;
    root.querySelector('[data-plan-make]').textContent = plan?.blocks?.length
        ? 'Remake my plan'
        : (root.id === 'setup-plan' ? 'Make my first plan' : 'Make my plan');
    if (!plan) {
        body.innerHTML = '<p class="today-empty">Choose the time you have, and Arrow lays out what to work on first.</p>';
        return;
    }
    if (!plan.blocks.length) {
        body.innerHTML = `<p class="today-empty">${_esc(plan.note)}</p>`;
        return;
    }
    const made = plan.made_at ? new Date(plan.made_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
    body.innerHTML = `<ol class="plan-list">${plan.blocks.map((b, i) => {
        const [label, icon] = _PLAN_GO[b.action?.type] || _PLAN_GO.paper;
        return `<li class="plan-block">
            <span class="plan-block__mins"><strong class="mono">${b.minutes}</strong> min</span>
            <div class="plan-block__main">
                <p class="plan-block__title">${_esc(b.title)}</p>
                <p class="plan-block__what">${_esc(_planWhat(b))}</p>
                <p class="plan-block__why"><span class="plan-block__why-label">Why</span> ${_esc(b.reason)}</p>
                ${b.advice ? `<p class="plan-block__advice">${_esc(b.advice)}</p>` : ''}
            </div>
            <div class="plan-block__btns">
                <button type="button" class="btn btn-secondary btn-small plan-block__go" data-plan-go="${i}"><i data-lucide="${icon}"></i>${label}</button>
                <button type="button" class="btn btn-secondary btn-small plan-block__go" data-plan-focus="${i}"><i data-lucide="timer"></i>Focus</button>
            </div>
        </li>`;
    }).join('')}</ol>
    <p class="plan-foot"><span class="mono">${plan.total_minutes}</span> of <span class="mono">${plan.minutes}</span> minutes planned${made ? ` · made at ${made}` : ''}</p>
    ${plan.source === 'ai' ? _aiNotice('plan') : `<p class="plan-note">${_esc(plan.note)}</p>`}`;
    lucide.createIcons();
}
async function _loadPlan(root) {
    const r = await _studyApi('GET', `/api/planner/today?day=${_ymd()}`);
    _renderPlan(root, r.ok ? r.data?.plan : null);
}
async function _makePlan(root) {
    const btn = root.querySelector('[data-plan-make]');
    const minutes = Number(root.querySelector('.plan-controls__minutes').value);
    const auth = authLoad();
    if (!auth?.token) return;
    btn.disabled = true;
    btn.textContent = 'Making your plan…';
    root.querySelector('[data-plan-body]').setAttribute('aria-busy', 'true');
    let res = null, data = null;
    try {
        res = await fetch(`${API_BASE}/api/planner/today`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` },
            body: JSON.stringify({ minutes, day: _ymd() }),
        });
        data = await res.json().catch(() => null);
    } catch (e) { res = null; }
    btn.disabled = false;
    root.querySelector('[data-plan-body]').removeAttribute('aria-busy');
    if (res?.status === 429) { _renderPlan(root, root._plan || null); await _showAiLimitReached(res); return; }
    if (!res?.ok || !data?.plan) {
        _renderPlan(root, root._plan || null);
        _aiFailNotice('Plan not made', _studyError({ status: res ? res.status : 0, data },
            'Arrow couldn\'t make your plan just now. This one didn\'t use up any of today\'s plans.'),
            { retry: () => _makePlan(root) });
        return;
    }
    _aiQuotaWarn(res);
    _renderPlan(root, data.plan);
    _announce(data.plan.blocks.length ? `Plan made: ${data.plan.blocks.length} blocks, ${data.plan.total_minutes} minutes.` : 'Nothing to plan yet.');
}
document.addEventListener('click', async e => {
    const root = e.target.closest('[data-planner]');
    if (!root) return;
    if (e.target.closest('[data-plan-make]')) { _makePlan(root); return; }
    const go = e.target.closest('[data-plan-go]');
    if (!go) return;
    const b = root._plan?.blocks?.[Number(go.dataset.planGo)];
    if (!b) return;
    const code = b.action?.subject_code;
    if (b.action?.type === 'task') {
        if (root.id === 'setup-plan') { _study.setupOpen = false; }
        switchTab('work');
    } else if (b.action?.type === 'weak') {
        switchTab('mocktests');
        await _showTyourselfMode('weakness');
        const sel = document.getElementById('weakness-subject-select');
        if (code && sel && [...sel.options].some(o => o.value === code)) { sel.value = code; sel.dispatchEvent(new Event('change')); }
    } else if (code) {
        const s = (_study.subjects || []).find(x => x.code === code);
        _ppOpenSubject(b.action.level || s?.level || 'O', code);
    }
});

// ── My Subjects ──
async function loadMySubjects() {
    const picker = document.getElementById('subjects-picker');
    const [subjects, tasks, progress] = await Promise.all([
        _studySubjects(true), _studyTasks(), _studyApi('GET', `/api/progress?day=${_ymd()}`).then(r => r.ok ? r.data : null),
    ]);
    const scores = progress?.papers || [];
    if (!picker._fill) _mountSubjectPicker(picker, () => loadMySubjects());
    else picker._fill();
    if (_topicalCodes === null) await _loadQuestionAvailability();
    const grid = document.getElementById('subject-grid');
    if (!subjects.length) {
        grid.innerHTML = '<p class="today-empty">No subjects yet. Add the ones you\'re taking above.</p>';
        return;
    }
    grid.innerHTML = subjects.map(s => {
        const open = tasks.filter(t => t.subject_code === s.code).length;
        const mine = scores.filter(p => p.subject_code === s.code);
        const last = mine[mine.length - 1];
        const est = progress?.tracker.find(t => t.code === s.code)?.predicted;
        return `<article class="glass-card subject-card" data-subject="${s.code}">
            <header class="subject-card__head"><h3>${_esc(s.name)}</h3><span class="subject-card__code mono">${s.code} · ${s.level === 'A' ? 'A Level' : 'O Level'}</span></header>
            <dl class="subject-card__facts">
                <div><dt>Exam</dt><dd>${_examWords(s.exam_date)}</dd></div>
                <div><dt>Grade now</dt><dd>${s.current_grade ? `<span class="mono">${s.current_grade}</span>` : 'Not set'}${s.target_grade ? ` <span class="subject-card__target">aiming for <span class="mono">${s.target_grade}</span></span>` : ''}</dd></div>
                <div><dt>Latest full paper</dt><dd>${last ? `<span class="mono">${last.marks}/${last.total}</span> (${Math.round(last.percent)}%)${last.grade ? `, grade <span class="mono">${last.grade}</span>` : ''} · ${_dayLabel(last.sat_on)}` : 'None logged yet'}</dd></div>
                ${est ? `<div><dt>Estimated range</dt><dd>${est.ready ? `<span class="mono">${_esc(est.text)}</span> <span class="subject-card__target">${_esc(est.label)}</span>` : _esc(est.message)}</dd></div>` : ''}
                <div><dt>Open tasks</dt><dd>${open ? `<button type="button" class="btn-text-sm" data-subject-tasks>${open} open</button>` : 'None'}</dd></div>
            </dl>
            <div class="subject-card__links">
                <button type="button" class="btn btn-small" data-subject-papers>Past papers</button>
                ${_topicalCodes?.has(s.code) ? '<button type="button" class="btn btn-small" data-subject-practise>Practise</button>' : ''}
                <button type="button" class="btn btn-small" data-subject-addtask>Add a task</button>
                <button type="button" class="btn btn-small" data-subject-focus>Focus</button>
            </div>
            <form class="subject-card__form" hidden>
                <div class="form-group"><label class="form-label" for="sc-${s.code}-date">Exam date</label><input type="date" class="form-input" id="sc-${s.code}-date" value="${s.exam_date || ''}"></div>
                <div class="form-group"><label class="form-label" for="sc-${s.code}-grade">Grade now</label><select class="styled-select" id="sc-${s.code}-grade">${_gradeOptions('Not set', s.current_grade)}</select></div>
                <div class="form-group"><label class="form-label" for="sc-${s.code}-target">Aiming for</label><select class="styled-select" id="sc-${s.code}-target">${_gradeOptions('Not set', s.target_grade)}</select></div>
                <div class="subject-card__btns"><button type="submit" class="btn btn-primary btn-small">Save</button><button type="button" class="btn btn-secondary btn-small" data-subject-cancel>Cancel</button></div>
            </form>
            <div class="subject-card__manage">
                <button type="button" class="btn-text-sm" data-subject-edit>Edit</button>
                <button type="button" class="btn-text-sm" data-subject-remove>Remove</button>
            </div>
        </article>`;
    }).join('');
    lucide.createIcons();
}
document.getElementById('subject-grid').addEventListener('click', async e => {
    const card = e.target.closest('[data-subject]');
    if (!card) return;
    const code = card.dataset.subject, s = (_study.subjects || []).find(x => x.code === code);
    if (!s) return;
    if (e.target.closest('[data-subject-papers]')) _ppOpenSubject(s.level, code);
    else if (e.target.closest('[data-subject-practise]')) _ppPractise(code);
    else if (e.target.closest('[data-subject-tasks]')) _openWorkFor(code);
    else if (e.target.closest('[data-subject-addtask]')) _openWorkFor(code, true);
    else if (e.target.closest('[data-subject-edit]')) {
        card.querySelector('.subject-card__form').hidden = false;
        card.querySelector('.subject-card__manage').hidden = true;
        card.querySelector('input[type="date"]').focus();
    } else if (e.target.closest('[data-subject-cancel]')) {
        card.querySelector('.subject-card__form').hidden = true;
        card.querySelector('.subject-card__manage').hidden = false;
    } else if (e.target.closest('[data-subject-remove]')) {
        const yes = await _askConfirm(`Remove ${s.name}?`, 'It leaves your subject list. Tasks and scores you logged for it are kept.', 'Remove', { danger: true });
        if (!yes) return;
        const r = await _studyApi('DELETE', `/api/subjects/mine/${code}`);
        if (!r.ok) { showNoticeModal(_studyError(r, 'That subject couldn\'t be removed.'), 'Not removed'); return; }
        _announce(`${s.name} removed.`);
        loadMySubjects();
    }
});
document.getElementById('subject-grid').addEventListener('submit', async e => {
    e.preventDefault();
    const card = e.target.closest('[data-subject]'), code = card.dataset.subject;
    const r = await _studyApi('PATCH', `/api/subjects/mine/${code}`, {
        exam_date: card.querySelector(`#sc-${code}-date`).value || null,
        current_grade: card.querySelector(`#sc-${code}-grade`).value || null,
        target_grade: card.querySelector(`#sc-${code}-target`).value || null,
    });
    if (!r.ok) { showFieldError(card.querySelector(`#sc-${code}-date`), _studyError(r, 'That couldn\'t be saved. Try again.')); return; }
    _announce(`${r.data.name} saved.`);
    loadMySubjects();
});

// ── My Work ──
function _openWorkFor(code, adding = false) {
    document.getElementById('work-subject-filter').dataset.want = adding ? '' : code;
    if (adding) document.getElementById('work-task-form').dataset.wantSubject = code;
    switchTab('work');
}
async function loadMyWork() {
    const form = document.getElementById('work-task-form');
    await _studySubjects(true);
    if (!form._reset) {
        _mountTaskForm(form, { onSaved: () => loadMyWork() });
        form.addEventListener('taskform:mode', e => {
            document.getElementById('work-form-title').textContent = e.detail.editing ? 'Edit the task' : 'Add a task';
        });
    } else form._fillSubjects();
    if (form.dataset.wantSubject) {
        document.getElementById('work-task-form-subject').value = form.dataset.wantSubject;
        delete form.dataset.wantSubject;
        document.getElementById('work-task-form-title').focus();
    }
    const filter = document.getElementById('work-subject-filter');
    const want = filter.dataset.want ?? filter.value;
    delete filter.dataset.want;
    filter.innerHTML = '<option value="">All subjects</option>' + (_study.subjects || [])
        .map(s => `<option value="${s.code}">${_esc(s.name)}</option>`).join('');
    filter.value = [...filter.options].some(o => o.value === want) ? want : '';

    const open = (await _studyTasks()).filter(t => !filter.value || t.subject_code === filter.value);
    const groups = [
        ['Overdue', open.filter(t => t.due_date && _daysUntil(t.due_date) < 0)],
        ['This week', open.filter(t => t.due_date && _daysUntil(t.due_date) >= 0 && _daysUntil(t.due_date) <= 6)],
        ['Later', open.filter(t => !t.due_date || _daysUntil(t.due_date) > 6)],
    ];
    document.getElementById('work-groups').innerHTML = open.length
        ? groups.filter(([, list]) => list.length).map(([name, list]) => `<div class="work-group">
            <h2 class="work-group__title">${name} <span class="mono">${list.length}</span></h2>
            <ul class="task-list">${list.map(t => _taskRow(t, 'work', { editable: true })).join('')}</ul></div>`).join('')
        : `<p class="today-empty">${filter.value ? 'No open work for this subject.' : 'No open work. Add homework, a test or a revision goal.'}</p>`;
    if (document.getElementById('work-done').open) _loadDoneWork();
}
async function _loadDoneWork() {
    const filter = document.getElementById('work-subject-filter').value;
    const done = (await _studyTasks(true)).filter(t => t.done && (!filter || t.subject_code === filter))
        .sort((a, b) => (b.done_at || '').localeCompare(a.done_at || ''));
    document.getElementById('work-done-list').innerHTML = done.length
        ? done.map(t => _taskRow(t, 'done', { editable: true })).join('')
        : '<li class="today-empty">Nothing ticked off yet.</li>';
}
document.getElementById('work-done').addEventListener('toggle', e => { if (e.target.open) _loadDoneWork(); });
document.getElementById('work-subject-filter').addEventListener('change', () => loadMyWork());
document.getElementById('tab-work').addEventListener('click', async e => {
    const row = e.target.closest('[data-task-id]');
    if (!row) return;
    const id = Number(row.dataset.taskId);
    if (e.target.closest('[data-task-edit]')) {
        const t = (await _studyTasks()).find(x => x.id === id);
        if (t) {
            const form = document.getElementById('work-task-form');
            form._edit(t);
            form.scrollIntoView({ behavior: _smooth(), block: 'nearest' });
        }
    } else if (e.target.closest('[data-task-delete]')) {
        const title = row.querySelector('.task-row__title').textContent;
        const yes = await _askConfirm('Delete this task?', `"${title}" will be deleted. This can't be undone.`, 'Delete', { danger: true });
        if (!yes) return;
        const r = await _studyApi('DELETE', `/api/tasks/${id}`);
        if (!r.ok) { showNoticeModal(_studyError(r, 'That task couldn\'t be deleted.'), 'Not deleted'); return; }
        _announce('Task deleted.');
        loadMyWork();
    }
});

// ── My Learning: every study tool for each subject, opened on it ──
async function loadMyLearning() {
    const [subjects] = await Promise.all([_studySubjects(true), _topicalCodes === null ? _loadQuestionAvailability() : null]);
    const list = document.getElementById('learning-list');
    if (!subjects.length) {
        list.innerHTML = `<div class="glass-card learning-empty"><p>Add your subjects first, and each gets a row of tools here.</p>
            <button type="button" class="btn btn-primary" data-learn-add>Add my subjects</button></div>`;
        return;
    }
    list.innerHTML = subjects.map(s => {
        const practice = _topicalCodes?.has(s.code);
        return `<div class="glass-card learning-row" data-subject="${s.code}">
            <div class="learning-row__name"><h2>${_esc(s.name)}</h2><span class="mono">${s.code} · ${s.level === 'A' ? 'A Level' : 'O Level'}</span></div>
            <div class="learning-row__links">
                <button type="button" class="learning-link" data-learn="papers"><i data-lucide="library"></i>Past papers</button>
                ${practice ? `<button type="button" class="learning-link" data-learn="topical"><i data-lucide="layers"></i>Practice questions</button>
                <button type="button" class="learning-link" data-learn="weak"><i data-lucide="target"></i>Weak-topic test</button>` : ''}
                <button type="button" class="learning-link" data-learn="notes"><i data-lucide="notebook-pen"></i>Notes → Questions</button>
                <button type="button" class="learning-link" data-learn="scripted"><i data-lucide="file-check-2"></i>Check an answer</button>
            </div>
            ${practice ? '' : '<p class="learning-row__note">Practice questions aren\'t ready for this subject yet. Past papers and your own notes work for every subject.</p>'}
        </div>`;
    }).join('');
    lucide.createIcons();
}
document.getElementById('learning-list').addEventListener('click', async e => {
    if (e.target.closest('[data-learn-add]')) { switchTab('subjects'); return; }
    const b = e.target.closest('[data-learn]');
    if (!b) return;
    const code = b.closest('[data-subject]').dataset.subject;
    const s = (_study.subjects || []).find(x => x.code === code);
    const what = b.dataset.learn;
    if (what === 'papers') _ppOpenSubject(s?.level || 'O', code);
    else if (what === 'topical') _ppPractise(code);
    else if (what === 'scripted') _ppMarkAnswer(code);
    else if (what === 'weak') {
        switchTab('mocktests');
        await _showTyourselfMode('weakness');
        const sel = document.getElementById('weakness-subject-select');
        if (sel && [...sel.options].some(o => o.value === code)) { sel.value = code; sel.dispatchEvent(new Event('change')); }
    } else if (what === 'notes') {
        switchTab('notes-quiz');
        const sel = document.getElementById('notes-subject-input');
        const opt = [...sel.options].find(o => o.value.includes(code));
        if (opt) sel.value = opt.value;
    }
});

// ── Progress (hackathon-works, Dec 2026): four charts and the Grade Tracker, from GET /api/progress ──
// Grades come from code only: Cambridge's published thresholds for complete papers (Physics 5054), and a range
// fitted to the latest papers. Practice tests show a percentage and topic strength, never a grade.
const _progress = { data: null, charts: {} };
const _PROGRESS_COLOURS = ['--accent-primary', '--accent-info', '--accent-secondary', '--text-secondary'];
function _progressColour(i) { return _cssVar(_PROGRESS_COLOURS[i % _PROGRESS_COLOURS.length]) || '#3f8f90'; }
function _subjectShort(code) {
    const s = (_study.subjects || []).find(x => x.code === code);
    if (s) return s.name;
    const p = Object.values(PP_SUBJECTS).flat().find(x => x[0] === code);
    return p ? p[1] : (code || 'No subject');
}
function _weekLabel(iso) {
    const d = new Date(`${iso}T00:00:00`);
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
function _progressChart(key, config) {
    _progress.charts[key]?.destroy();
    const canvas = document.getElementById(`progress-${key}-chart`);
    if (!canvas || !window.Chart) return;
    _applyChartTheme();
    _progress.charts[key] = new Chart(canvas, config);
}
function _setSummary(key, text) {
    const el = document.getElementById(`progress-${key}-summary`);
    if (el) el.textContent = text;
    document.getElementById(`progress-${key}-chart`)?.setAttribute('aria-label', text);
}

function _drawScores(d, key = 'scores') {
    const days = [...new Set([...d.papers.map(p => p.sat_on), ...d.practice.map(p => p.on)].filter(Boolean))].sort();
    const codes = [...new Set([...d.papers.map(p => p.subject_code), ...d.practice.map(p => p.subject_code)])];
    const datasets = [];
    codes.forEach((code, i) => {
        const colour = _progressColour(i);
        const series = (rows, dayKey) => days.map(day => {
            const hit = rows.filter(r => r.subject_code === code && r[dayKey] === day);
            return hit.length ? Math.round(hit.reduce((a, r) => a + r.percent, 0) / hit.length) : null;
        });
        const full = d.papers.filter(p => p.subject_code === code);
        const prac = d.practice.filter(p => p.subject_code === code);
        if (full.length) datasets.push({ label: `${_subjectShort(code)}: full papers`, data: series(full, 'sat_on'), borderColor: colour, backgroundColor: colour, spanGaps: true, tension: 0.2, pointRadius: 4 });
        if (prac.length) {
            const hardDays = new Set(prac.filter(p => p.hard).map(p => p.on));
            datasets.push({ label: `${_subjectShort(code)}: practice`, data: series(prac, 'on'), borderColor: colour, backgroundColor: colour, borderDash: [5, 4], spanGaps: true, tension: 0.2,
                pointStyle: days.map(day => hardDays.has(day) ? 'triangle' : 'circle'), pointRadius: days.map(day => hardDays.has(day) ? 6 : 3) });
        }
    });
    _progressChart(key, {
        type: 'line',
        data: { labels: days.map(_dayLabel), datasets },
        options: { responsive: true, maintainAspectRatio: false, scales: { y: { min: 0, max: 100, ticks: { callback: v => `${v}%` } } },
            plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${c.parsed.y}%` } } } },
    });
    const parts = codes.map(code => {
        const full = d.papers.filter(p => p.subject_code === code);
        const prac = d.practice.filter(p => p.subject_code === code);
        const bits = [];
        if (full.length) bits.push(`${full.length} full paper${full.length === 1 ? '' : 's'}, latest ${Math.round(full[full.length - 1].percent)}%`);
        if (prac.length) bits.push(`${prac.length} practice test${prac.length === 1 ? '' : 's'}, latest ${Math.round(prac[prac.length - 1].percent)}%`);
        return `${_subjectShort(code)}: ${bits.join('; ')}`;
    });
    const legend = (d.practice.length ? ' Dashed lines are practice tests.' : '') + (d.practice.some(p => p.hard) ? ' Triangles are Hard Mode.' : '');
    _setSummary(key, parts.length ? `${parts.join('. ')}.${legend}` : 'No scores yet. Log a full past paper in Past Papers, or take a practice test in Test Yourself.');
}

function _wrapLabel(text, width) {
    const lines = [];
    (text || '').split(' ').forEach(word => {
        const last = lines[lines.length - 1];
        if (last && (last + ' ' + word).length <= width) lines[lines.length - 1] = last + ' ' + word;
        else lines.push(word);
    });
    return lines.length > 1 ? lines : text;
}
function _drawTopics(d, key = 'topics') {
    const topics = d.topics;
    _progressChart(key, {
        type: 'bar',
        // Long names go on two lines: Chart.js gives a side axis at most a third of the chart and cuts the rest.
        data: { labels: topics.map(t => _wrapLabel(t.topic, 14)), datasets: [{ label: 'Correct', data: topics.map(t => Math.round(t.accuracy_pct)), backgroundColor: _progressColour(0), borderRadius: 4 }] },
        options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, scales: { x: { min: 0, max: 100, ticks: { callback: v => `${v}%` } } },
            plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `${c.parsed.x}% correct over ${topics[c.dataIndex].attempts} answers` } } } },
    });
    if (!topics.length) { _setSummary(key, 'No practice answers yet. Topics show here once you answer questions in Test Yourself.'); return; }
    const weak = topics[0], strong = topics[topics.length - 1];
    _setSummary(key, topics.length === 1 ? `${weak.topic}: ${Math.round(weak.accuracy_pct)}% correct over ${weak.attempts} answers.`
        : `Weakest: ${weak.topic}, ${Math.round(weak.accuracy_pct)}% correct. Strongest shown: ${strong.topic}, ${Math.round(strong.accuracy_pct)}%. Weakest first.`);
}

function _drawFocus(d) {
    const labels = d.weeks.map(_weekLabel);
    _progressChart('focus', {
        type: 'bar',
        data: { labels, datasets: d.focus.map((f, i) => ({ label: f.subject_code ? f.name : 'No subject', data: f.minutes, backgroundColor: _progressColour(i), borderRadius: 3 })) },
        options: { responsive: true, maintainAspectRatio: false, scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } } },
            plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${c.parsed.y} min` } } } },
    });
    const total = d.focus.reduce((a, f) => a + f.minutes.reduce((x, y) => x + y, 0), 0);
    const thisWeek = d.focus.reduce((a, f) => a + f.minutes[f.minutes.length - 1], 0);
    _setSummary('focus', total ? `${total} minutes of focused study over 8 weeks, ${thisWeek} this week. Each bar starts on a Monday.` : 'No focus sessions in the last 8 weeks.');
}

function _drawTasks(d) {
    _progressChart('tasks', {
        type: 'bar',
        data: { labels: d.weeks.map(_weekLabel), datasets: [{ label: 'Done', data: d.tasks_done, backgroundColor: _progressColour(1), borderRadius: 3 }] },
        options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }, plugins: { legend: { display: false } } },
    });
    const total = d.tasks_done.reduce((a, b) => a + b, 0);
    _setSummary('tasks', total ? `${total} task${total === 1 ? '' : 's'} done over 8 weeks, ${d.tasks_done[d.tasks_done.length - 1]} this week.` : 'No tasks ticked off in the last 8 weeks.');
}

function _predictedWords(t) {
    const p = t.predicted;
    if (!p) return '<span class="progress-muted">Grades only for Physics 5054 so far</span>';
    if (!p.ready) return `<span class="progress-muted">${_esc(p.message)}</span>`;
    return `<span class="mono">${_esc(p.text)}</span><span class="progress-note">${_esc(p.label)}</span>`;
}
function _renderTracker(d, boxId = 'progress-tracker') {
    const box = document.getElementById(boxId);
    if (!d.tracker.length) {
        box.innerHTML = '<p class="today-empty">Add your subjects in My Subjects to track a grade for each.</p>';
        return;
    }
    box.innerHTML = `<div class="table-scroll"><table class="grade-table progress-tracker">
        <thead><tr><th scope="col">Subject</th><th scope="col">Grade now</th><th scope="col">Full papers</th><th scope="col">Latest full paper</th><th scope="col">Estimated range</th></tr></thead>
        <tbody>${d.tracker.map(t => {
            const l = t.latest;
            return `<tr><th scope="row">${_esc(t.name)} <span class="mono progress-muted">${t.code}</span></th>
                <td data-label="Grade now">${t.current_grade ? `<span class="mono">${t.current_grade}</span>` : 'Not set'}${t.target_grade ? ` <span class="progress-muted">aiming for <span class="mono">${t.target_grade}</span></span>` : ''}</td>
                <td class="mono" data-label="Full papers">${t.papers}</td>
                <td data-label="Latest full paper">${l ? `<span class="mono">${l.marks}/${l.total}</span> (${Math.round(l.percent)}%)${l.grade ? ` · grade <span class="mono">${l.grade}</span>` : ''}` : 'None yet'}</td>
                <td data-label="Estimated range">${_predictedWords(t)}</td></tr>`;
        }).join('')}</tbody></table></div>
        <p class="progress-note">A paper's grade uses Cambridge's published grade thresholds for that exact paper, so it needs the full paper's mark out of its full total. Practice tests show a percentage, not a grade.</p>`;
}

function _drawProgress() {
    const d = _progress.data;
    if (!d) return;
    document.getElementById('progress-empty').hidden = d.has_data;
    document.getElementById('progress-grid').hidden = !d.has_data;
    _renderTracker(d);
    if (!d.has_data) return;
    _drawScores(d); _drawTopics(d); _drawFocus(d); _drawTasks(d);
}
async function loadProgress() {
    if (!authLoad()?.token) return;
    await _studySubjects();
    const r = await _studyApi('GET', `/api/progress?day=${_ymd()}`);
    if (!r.ok) {
        document.getElementById('progress-tracker').innerHTML = `<p class="today-empty">${_esc(_studyError(r, 'Your progress couldn\'t be loaded. Try again.'))}</p>`;
        return;
    }
    _progress.data = r.data;
    _drawProgress();
}
// Dataset colours are set when a chart is made, so a theme switch redraws Progress.
window.addEventListener('arrow:themechange', () => { if (appState.currentTab === 'progress') _drawProgress(); if (appState.currentTab === 'students') _drawStudentView(); });

// ── Log my score: a complete past paper's mark, from its result card in Past Papers ──
async function _logPaperScore(file, title) {
    if (!authLoad()?.token) { openModal('login'); return; }
    const facts = await _studyApi('GET', `/api/paper-scores/paper?file=${encodeURIComponent(file)}`);
    const total = facts.ok ? facts.data.total : null;
    const html = `<p>Log the mark you got on <strong>${_esc(title)}</strong> when you sat it as a full paper. It goes into Progress and the Grade Tracker.</p>
        <div class="notice-row"><label class="notice-field"><span>Your mark</span><input id="log-marks" type="number" min="0" max="500" inputmode="numeric"></label>
        <label class="notice-field"><span>Out of</span><input id="log-total" type="number" min="1" max="500" inputmode="numeric" value="${total ?? ''}"></label></div>
        <label class="notice-field"><span>Date you sat it</span><input id="log-date" type="date" value="${_ymd()}" max="${_ymd()}"></label>
        <p class="progress-note">${total ? `Arrow holds Cambridge's grade thresholds for this paper, so it will show your grade. Keep the total at ${total}.` : 'Arrow shows a grade only for Physics 5054 papers so far; this one is kept as a percentage.'}</p>`;
    const val = id => document.getElementById(id);
    const submit = async () => {
        const marks = parseInt(val('log-marks').value, 10), outOf = parseInt(val('log-total').value, 10);
        if (Number.isNaN(marks)) { showFieldError(val('log-marks'), 'Enter your mark.'); return 'x'; }
        if (Number.isNaN(outOf) || outOf < 1) { showFieldError(val('log-total'), 'Enter the paper\'s total.'); return 'x'; }
        if (marks > outOf) { showFieldError(val('log-marks'), 'Your mark can\'t be more than the total.'); return 'x'; }
        const r = await _studyApi('POST', '/api/paper-scores', { paper_file: file, marks, total: outOf, sat_on: val('log-date').value || null });
        if (!r.ok) { showFieldError(val('log-marks'), _studyError(r, 'That score couldn\'t be saved. Try again.')); return 'x'; }
        const g = r.data.grade;
        _announce(`Score logged: ${marks} out of ${outOf}${g ? `, grade ${g}` : ''}.`);
        setTimeout(() => showNoticeModal('', 'Score logged', { html: `<p><span class="mono">${marks}/${outOf}</span> (${Math.round(r.data.percent)}%)${g ? `, grade <span class="mono">${g}</span> on Cambridge's thresholds for this paper` : ''}.</p>`,
            actions: [{ label: 'See my progress', run: () => switchTab('progress') }] }), 0);
        return '';
    };
    showNoticeModal('', 'Log my score', { html, cancel: true, actions: [{ label: 'Log score', submit }] });
    ['log-marks', 'log-total'].forEach(id => val(id).addEventListener('input', () => clearFieldError(val(id))));
    val('log-marks').focus();
}
document.getElementById('pp-results')?.addEventListener('click', e => {
    const log = e.target.closest('[data-pp-log]');
    if (log) _logPaperScore(log.dataset.ppLog, log.dataset.ppTitle);
});

// ── Focus Mode (hackathon-works, Dec 2026): one thing, one timer. The server starts the sitting and keeps the smaller
// of the minutes claimed and the time that really passed; under a minute isn't logged. A run is kept in localStorage,
// so a reload carries on where it was. The minutes feed Progress and the planner's "no study time this week".
const _focus = { run: null, tick: null, prefill: null, plan: [] };
const _FOCUS_KEY = 'arrow_focus_run';
const _FOCUS_LENGTHS = [25, 45, 60];
function _focusSave() { if (_focus.run) localStorage.setItem(_FOCUS_KEY, JSON.stringify(_focus.run)); else localStorage.removeItem(_FOCUS_KEY); }
function _focusActiveMs() { const r = _focus.run; return r.activeMs + (r.resumedAt ? Date.now() - r.resumedAt : 0); }
function _focusLeftMs() { return Math.max(0, _focus.run.planned * 60000 - _focusActiveMs()); }
function _focusClock(ms) { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
// The menu hides only while a sitting runs and Focus Mode is the page on screen.
function _focusChrome() { document.documentElement.classList.toggle('focus-running', !!_focus.run && appState.currentTab === 'focus'); }
function _focusView(which) { ['setup', 'run', 'done'].forEach(v => { document.getElementById(`focus-${v}`).hidden = v !== which; }); }

function _focusOpen(prefill) {
    _focus.prefill = prefill || null;
    switchTab('focus');
}
function _focusOption(value, label, selected) { return `<option value="${_esc(String(value))}"${selected ? ' selected' : ''}>${_esc(label)}</option>`; }
function _focusSetLength(minutes) {
    const m = Number(minutes) || 25;
    const preset = _FOCUS_LENGTHS.includes(m);
    document.querySelectorAll('input[name="focus-length"]').forEach(r => { r.checked = preset ? Number(r.value) === m : r.value === 'custom'; });
    const custom = document.getElementById('focus-custom');
    custom.disabled = preset;
    if (!preset) custom.value = Math.min(120, Math.max(5, m));
}

async function loadFocus() {
    if (!authLoad()?.token) return;
    if (!_focus.run) {
        try { _focus.run = JSON.parse(localStorage.getItem(_FOCUS_KEY) || 'null'); } catch { _focus.run = null; }
    }
    if (_focus.run) { _focusShowRun(); _focusLoadWeek(); return; }
    if (!document.getElementById('focus-done').hidden && !_focus.prefill) { _focusLoadWeek(); return; }
    _focusView('setup');
    const [subjects, tasks, plan] = await Promise.all([
        _studySubjects(), _studyTasks(),
        _studyApi('GET', `/api/planner/today?day=${_ymd()}`).then(r => (r.ok ? r.data?.plan?.blocks : null) || []),
    ]);
    _focus.plan = plan;
    _focus.tasks = tasks;
    const pre = _focus.prefill || {};
    document.getElementById('focus-subject').innerHTML = _focusOption('', 'No particular subject')
        + subjects.map(s => _focusOption(s.code, `${s.name} (${s.code})`, s.code === pre.subject_code)).join('');
    _focusFillTasks(pre.task_id);
    const blockSel = document.getElementById('focus-block');
    blockSel.innerHTML = _focusOption('', 'None') + plan.map((b, i) => _focusOption(i, `${b.minutes} min · ${b.title}`, i === pre.block)).join('');
    document.getElementById('focus-block-row').hidden = !plan.length;
    _focusSetLength(pre.minutes || Number(localStorage.getItem('arrow_focus_minutes')) || 25);
    _focus.prefill = null;
    _focusLoadWeek();
}
function _focusFillTasks(selected) {
    const code = document.getElementById('focus-subject').value;
    const open = (_focus.tasks || []).filter(t => !t.done && (!code || !t.subject_code || t.subject_code === code));
    document.getElementById('focus-task').innerHTML = _focusOption('', 'No particular task')
        + open.map(t => _focusOption(t.id, t.title, t.id === selected)).join('');
}
document.getElementById('focus-subject')?.addEventListener('change', () => _focusFillTasks(Number(document.getElementById('focus-task').value) || null));
document.getElementById('focus-block')?.addEventListener('change', e => {
    const b = _focus.plan[Number(e.target.value)];
    if (!b || e.target.value === '') return;
    const sel = document.getElementById('focus-subject');
    if (b.subject_code && [...sel.options].some(o => o.value === b.subject_code)) sel.value = b.subject_code;
    _focusFillTasks(b.action?.task_id || null);
    _focusSetLength(b.minutes);
});
document.addEventListener('change', e => {
    if (e.target.name !== 'focus-length') return;
    const custom = document.getElementById('focus-custom');
    custom.disabled = e.target.value !== 'custom';
    if (!custom.disabled) { custom.focus(); custom.select(); }
});

document.getElementById('focus-start-btn')?.addEventListener('click', async () => {
    const choice = document.querySelector('input[name="focus-length"]:checked')?.value || '25';
    const custom = document.getElementById('focus-custom');
    const minutes = choice === 'custom' ? parseInt(custom.value, 10) : Number(choice);
    if (!(minutes >= 5 && minutes <= 120)) { showFieldError(custom, 'Choose between 5 and 120 minutes.'); return; }
    const subjectSel = document.getElementById('focus-subject'), taskSel = document.getElementById('focus-task');
    const body = { subject_code: subjectSel.value || null, task_id: Number(taskSel.value) || null, planned_minutes: minutes };
    const btn = document.getElementById('focus-start-btn');
    btn.disabled = true;
    const r = await _studyApi('POST', '/api/focus', body);
    btn.disabled = false;
    if (!r.ok) { showNoticeModal(_studyError(r, 'Focus Mode couldn\'t start. Try again.'), 'Not started'); return; }
    localStorage.setItem('arrow_focus_minutes', String(minutes));
    const label = [taskSel.value ? taskSel.selectedOptions[0].textContent : '', subjectSel.value ? subjectSel.selectedOptions[0].textContent : '']
        .filter(Boolean).join(' · ') || 'Focus';
    _focus.run = { id: r.data.id, subject_code: body.subject_code, task_id: body.task_id, label, planned: minutes, activeMs: 0, resumedAt: Date.now() };
    _focusSave();
    _focusShowRun();
    _announce(`Focus started: ${minutes} minutes.`);
});

function _focusShowRun() {
    _focusView('run');
    document.getElementById('focus-run-label').textContent = _focus.run.label;
    document.getElementById('focus-run-planned').textContent = `${_focus.run.planned} minutes`;
    clearInterval(_focus.tick);
    _focus.tick = setInterval(_focusTick, 500);
    _focusTick();
    document.getElementById('focus-pause-btn').focus();
}
function _focusTick() {
    if (!_focus.run) return;
    const left = _focusLeftMs();
    const paused = !_focus.run.resumedAt;
    document.getElementById('focus-clock').textContent = _focusClock(left);
    document.getElementById('focus-bar-fill').style.width = `${100 - (left / (_focus.run.planned * 60000)) * 100}%`;
    document.getElementById('focus-pause-btn').textContent = paused ? 'Resume' : 'Pause';
    document.getElementById('focus-run-state').textContent = paused ? 'Paused' : 'Focusing';
    document.title = `${paused ? 'Paused' : _focusClock(left)} · Focus Mode`;
    _focusChrome();
    if (left <= 0) _focusFinish(true);
}
document.getElementById('focus-pause-btn')?.addEventListener('click', () => {
    const r = _focus.run;
    if (!r) return;
    if (r.resumedAt) { r.activeMs += Date.now() - r.resumedAt; r.resumedAt = null; _announce('Paused.'); }
    else { r.resumedAt = Date.now(); _announce('Resumed.'); }
    _focusSave();
    _focusTick();
});
document.getElementById('focus-stop-btn')?.addEventListener('click', () => _focusFinish(false));

async function _focusFinish(complete) {
    const run = _focus.run;
    if (!run) return;
    const minutes = complete ? run.planned : Math.floor(_focusActiveMs() / 60000);
    _focus.run = null;
    _focusSave();
    clearInterval(_focus.tick);
    document.title = TAB_NAMES[appState.currentTab] ? `${TAB_NAMES[appState.currentTab]} — Arrow` : 'Arrow';
    _focusChrome();
    const r = await _studyApi('POST', `/api/focus/${run.id}/finish`, { minutes });
    const logged = r.ok && r.data?.logged;
    const what = run.label === 'Focus' ? '' : ` on ${run.label}`;
    const text = logged ? `${r.data.minutes} minute${r.data.minutes === 1 ? '' : 's'} logged${what}.`
        : r.ok ? 'That was under a minute, so it wasn\'t logged.'
        : 'This sitting couldn\'t be logged (it may have been ended already in another tab).';
    document.getElementById('focus-done-title').textContent = complete ? 'Time\'s up' : 'Focus ended';
    document.getElementById('focus-done-text').textContent = text;
    const tick = document.getElementById('focus-done-task');
    tick.hidden = !(logged && run.task_id);
    tick.dataset.taskId = run.task_id || '';
    _focusView('done');
    _announce(`${complete ? 'Time\'s up.' : 'Focus ended.'} ${text}`);
    if (appState.currentTab !== 'focus') showNoticeModal(text, complete ? 'Focus: time\'s up' : 'Focus ended', { actions: [{ label: 'Open Focus Mode', run: () => switchTab('focus') }] });
    else document.getElementById('focus-again-btn').focus();
    _focusLoadWeek();
}
document.getElementById('focus-again-btn')?.addEventListener('click', () => { _focusView('setup'); _focus.prefill = {}; loadFocus(); });
document.getElementById('focus-done-task')?.addEventListener('click', async e => {
    const btn = e.currentTarget;
    btn.disabled = true;
    const r = await _studyApi('PATCH', `/api/tasks/${btn.dataset.taskId}`, { done: true });
    btn.disabled = false;
    if (!r.ok) { showNoticeModal(_studyError(r, 'That task couldn\'t be ticked off. Try again.'), 'Not saved'); return; }
    btn.hidden = true;
    _announce(`${r.data.title} done.`);
});

async function _focusLoadWeek() {
    const box = document.getElementById('focus-week');
    const r = await _studyApi('GET', '/api/focus?days=7');
    if (!r.ok) { box.innerHTML = ''; return; }
    const done = r.data.sessions.filter(s => s.finished_at);
    if (!done.length) { box.innerHTML = '<p class="today-empty">No focus sessions in the last 7 days.</p>'; return; }
    box.innerHTML = `<p class="focus-week__total"><strong class="mono">${r.data.total_minutes}</strong> minutes over ${done.length} session${done.length === 1 ? '' : 's'} in the last 7 days.</p>
        <ul class="focus-week__list">${done.slice(0, 6).map(s => `<li><span>${_esc(s.subject_code ? _subjectShort(s.subject_code) : 'No subject')}</span><span class="mono">${s.minutes} min</span><span class="progress-muted">${_dayLabel((s.started_at || '').slice(0, 10))}</span></li>`).join('')}</ul>`;
}
// Leaving the page while a sitting runs, then coming back: the menu shows elsewhere and hides again here.
window.addEventListener('beforeunload', () => _focusSave());

// From a plan block or a subject card, straight into Focus Mode with it filled in.
document.addEventListener('click', e => {
    const fromPlan = e.target.closest('[data-plan-focus]');
    if (fromPlan) {
        const root = fromPlan.closest('[data-planner]');
        const i = Number(fromPlan.dataset.planFocus);
        const b = root?._plan?.blocks?.[i];
        if (!b) return;
        if (root.id === 'setup-plan') _study.setupOpen = false;
        _focusOpen({ subject_code: b.subject_code, task_id: b.action?.task_id || null, minutes: b.minutes, block: i });
        return;
    }
    const fromSubject = e.target.closest('[data-subject-focus]');
    if (fromSubject) _focusOpen({ subject_code: fromSubject.closest('[data-subject]').dataset.subject });
});

// ── Display menu (text size and high contrast; theme.js applies them) ──
(function () {
    const btn = document.getElementById('display-menu-btn'), panel = document.getElementById('display-menu-panel');
    if (!btn || !panel) return;
    const open = show => { panel.hidden = !show; btn.setAttribute('aria-expanded', String(show)); };
    btn.addEventListener('click', () => {
        open(panel.hidden);
        if (!panel.hidden) panel.querySelector('input:checked, input')?.focus();
    });
    document.addEventListener('click', e => { if (!panel.hidden && !e.target.closest('.display-menu')) open(false); });
    panel.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); open(false); btn.focus(); } });
})();

// ── My students (hackathon-works, Dec 2026): the read-only parent or teacher view (guardian_service.py) ──
// A student shares a code from Profile → Account; a parent or teacher account enters it here. The server answers
// 404 for any student without a link, so this page only ever shows students who shared a code.
const _GUARDIAN_TABS = new Set(['students', 'profile', 'help']);
function _isGuardian() { return authLoad()?.role === 'guardian'; }
const _students = { list: [], current: null, data: null };

async function loadStudents() {
    if (!authLoad()?.token || !_isGuardian()) return;
    const picker = document.getElementById('students-picker'), view = document.getElementById('student-view');
    const r = await _studyApi('GET', '/api/guardian/students');
    if (!r.ok) { view.innerHTML = `<p class="today-empty">${_esc(_studyError(r, 'Your students couldn\'t be loaded. Try again.'))}</p>`; return; }
    _students.list = r.data;
    if (!r.data.length) {
        picker.innerHTML = '';
        _students.data = null;
        view.innerHTML = '<p class="today-empty">No students yet. When a student gives you a code, enter it above.</p>';
        return;
    }
    if (!r.data.some(s => s.student_id === _students.current)) _students.current = r.data[0].student_id;
    picker.innerHTML = r.data.length < 2 ? '' : r.data.map(s =>
        `<button type="button" role="tab" aria-selected="${s.student_id === _students.current}" data-student="${s.student_id}">${_esc(s.name)}</button>`).join('');
    _loadStudentView(_students.current);
}

async function _loadStudentView(id) {
    const view = document.getElementById('student-view');
    const r = await _studyApi('GET', `/api/guardian/students/${id}/progress?day=${_ymd()}`);
    if (!r.ok) { view.innerHTML = `<p class="today-empty">${_esc(_studyError(r, 'This student\'s progress couldn\'t be loaded. Try again.'))}</p>`; return; }
    _students.data = r.data;
    _drawStudentView();
}

function _paperLabel(row) {
    const m = /^(\d{4})_([msw])(\d{2})_qp_(\d+)/.exec(row.label || '');
    const season = { m: 'March', s: 'June', w: 'November' };
    return m ? `${_subjectShort(m[1])}, paper ${m[4]} (${season[m[2]]} 20${m[3]})` : `${_subjectShort(row.subject_code)}, ${row.label}`;
}

function _drawStudentView() {
    const d = _students.data, view = document.getElementById('student-view');
    if (!d || !view) return;
    const link = _students.list.find(s => s.student_id === d.student.id);
    const tasks = rows => rows.length
        ? `<ul class="student-list">${rows.map(t => `<li><span>${_esc(t.title)}${t.subject_code ? ` <span class="progress-muted">${_esc(_subjectShort(t.subject_code))}</span>` : ''}</span><span class="mono">${_dayLabel(t.due_date)}</span></li>`).join('')}</ul>`
        : '<p class="progress-muted">None.</p>';
    const recent = d.recent.length
        ? `<ul class="student-list">${d.recent.map(s => `<li><span>${s.kind === 'paper' ? _esc(_paperLabel(s)) : `${_esc(_subjectShort(s.subject_code))}, ${_esc(s.label.replace('Practice test', 'practice test'))}`}</span>
            <span class="mono">${s.percent == null ? '' : `${Math.round(s.percent)}%`}${s.grade ? ` · ${s.grade}` : ''}</span></li>`).join('')}</ul>`
        : '<p class="progress-muted">No scores yet.</p>';
    const scored = d.papers.length || d.practice.length;
    view.innerHTML = `<div class="student-view">
        <div class="student-view__head">
            <h2 class="tool-group__title">${_esc(d.student.name)}</h2>
            ${link ? `<button type="button" class="btn btn-small btn-secondary" data-unlink="${link.link_id}" data-name="${_esc(d.student.name)}">Stop following</button>` : ''}
        </div>
        <dl class="student-facts">
            <div><dt>Overdue</dt><dd>${d.overdue.length}</dd></div>
            <div><dt>Due in the next 7 days</dt><dd>${d.upcoming.length}</dd></div>
            <div><dt>Work done this week</dt><dd>${d.tasks_done_this_week}</dd></div>
            <div><dt>Focus minutes this week</dt><dd>${d.focus_minutes_this_week}</dd></div>
        </dl>
        <div class="glass-card progress-card"><h3 class="tool-group__title">Grades</h3><div id="student-tracker"></div></div>
        <div class="student-two">
            <div class="glass-card"><h3 class="tool-group__title">Overdue</h3>${tasks(d.overdue)}</div>
            <div class="glass-card"><h3 class="tool-group__title">Due in the next 7 days</h3>${tasks(d.upcoming)}</div>
        </div>
        <div class="student-two">
            <div class="glass-card"><h3 class="tool-group__title">Recent scores</h3>${recent}</div>
            <figure class="glass-card progress-chart"${d.topics.length ? '' : ' hidden'}>
                <figcaption class="tool-group__title">Topic strength</figcaption>
                <div class="progress-chart__box"><canvas id="progress-g-topics-chart"></canvas></div>
                <p class="progress-chart__summary" id="progress-g-topics-summary"></p>
            </figure>
        </div>
        <figure class="glass-card progress-chart progress-chart--wide"${scored ? '' : ' hidden'}>
            <figcaption class="tool-group__title">Scores over time</figcaption>
            <div class="progress-chart__box"><canvas id="progress-g-scores-chart"></canvas></div>
            <p class="progress-chart__summary" id="progress-g-scores-summary"></p>
        </figure>
        <p class="progress-note">Read-only. ${_esc(d.student.name.split(' ')[0])} decides what goes in, and can stop sharing at any time. Grades come from Cambridge's published thresholds for complete papers; the range is an estimate, not a Cambridge prediction.</p>
    </div>`;
    if (d.subjects.length) _renderTracker({ tracker: d.subjects }, 'student-tracker');
    else document.getElementById('student-tracker').innerHTML = '<p class="progress-muted">No subjects added yet.</p>';
    if (d.topics.length) _drawTopics(d, 'g-topics');
    if (scored) _drawScores(d, 'g-scores');
}

document.getElementById('students-picker')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-student]');
    if (!btn) return;
    _students.current = Number(btn.dataset.student);
    btn.parentElement.querySelectorAll('[data-student]').forEach(b => b.setAttribute('aria-selected', String(b === btn)));
    _loadStudentView(_students.current);
});

document.getElementById('student-view')?.addEventListener('click', async e => {
    const btn = e.target.closest('[data-unlink]');
    if (!btn) return;
    const ok = await _askConfirm('Stop following?', `You'll no longer see ${btn.dataset.name}'s progress. To follow again, you'll need a new code from them.`, 'Stop following', { danger: true });
    if (!ok) return;
    const r = await _studyApi('DELETE', `/api/guardian/links/${btn.dataset.unlink}`);
    if (!r.ok) { showNoticeModal(_studyError(r, 'That didn\'t work. Try again.'), 'Not changed'); return; }
    _students.current = null;
    _announce(`Stopped following ${btn.dataset.name}.`);
    loadStudents();
});

document.getElementById('students-add-form')?.addEventListener('submit', async e => {
    e.preventDefault();
    const input = document.getElementById('students-code');
    const code = input.value.replace(/[^a-z0-9]/gi, '');
    if (code.length !== 8) { showFieldError(input, 'A code has 8 letters and numbers.'); return; }
    const btn = e.submitter || e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    const r = await _studyApi('POST', '/api/guardian/link', { code });
    btn.disabled = false;
    if (!r.ok) { showFieldError(input, _studyError(r, 'That code didn\'t work. Try again.')); return; }
    input.value = '';
    _students.current = r.data.student_id;
    _announce(`Added ${r.data.name}.`);
    loadStudents();
});

// ── Share my progress (Profile → Account, students only) ──
async function _loadSharing() {
    if (!authLoad()?.token || _isGuardian()) return;
    const r = await _studyApi('GET', '/api/guardian/sharing');
    if (r.ok) _renderSharing(r.data);
}
function _renderSharing(d) {
    const inv = document.getElementById('share-invite'), list = document.getElementById('share-guardians');
    if (!inv || !list) return;
    const until = d.invite ? new Date(d.invite.expires_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }) : '';
    inv.innerHTML = d.invite ? `<p class="share-code">Your code: <strong>${_esc(d.invite.code)}</strong><br>
        <span class="progress-muted">Give it to your parent or teacher. It works once, until ${until}. Getting a new code stops this one working.</span></p>` : '';
    document.getElementById('share-make-code').textContent = d.invite ? 'Get a new code' : 'Get a code';
    list.innerHTML = d.guardians.length
        ? d.guardians.map(g => `<li><span>${_esc(g.name)} <span class="progress-muted">${_esc(g.email)}</span></span>
            <button type="button" class="btn btn-small btn-secondary" data-share-remove="${g.link_id}" data-name="${_esc(g.name)}">Remove</button></li>`).join('')
        : '<li class="progress-muted">Nobody yet.</li>';
}
document.getElementById('share-make-code')?.addEventListener('click', async e => {
    const btn = e.currentTarget;   // cleared once the handler awaits
    btn.disabled = true;
    const r = await _studyApi('POST', '/api/guardian/invite');
    btn.disabled = false;
    if (!r.ok) { showNoticeModal(_studyError(r, 'A code couldn\'t be made. Try again.'), 'No code'); return; }
    await _loadSharing();
    _announce(`Your code is ${r.data.code.split('').join(' ')}.`);
});
document.getElementById('share-guardians')?.addEventListener('click', async e => {
    const btn = e.target.closest('[data-share-remove]');
    if (!btn) return;
    const ok = await _askConfirm('Stop sharing?', `${btn.dataset.name} will no longer see your progress.`, 'Stop sharing', { danger: true });
    if (!ok) return;
    const r = await _studyApi('DELETE', `/api/guardian/links/${btn.dataset.shareRemove}`);
    if (!r.ok) { showNoticeModal(_studyError(r, 'That didn\'t work. Try again.'), 'Not changed'); return; }
    _announce(`${btn.dataset.name} can no longer see your progress.`);
    _loadSharing();
});
