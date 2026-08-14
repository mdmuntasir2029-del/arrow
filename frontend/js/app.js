/* ============================================================
   Cambridge O Level Advisor — Frontend Application Logic
   ============================================================ */

const API_BASE = window.location.origin;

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
            <div class="shared-stat-box"><div class="stat-value">${Math.round(p.compatibility_score)}%</div><div class="stat-label">Compatibility Score</div></div>
            <div class="shared-stat-box"><div class="stat-value">${_esc(p.stress_level)}</div><div class="stat-label">Stress Level</div></div>
        </div>
        <div class="shared-chart-wrap"><canvas id="shared-stress-chart"></canvas></div>
        <p style="color:var(--text-secondary);line-height:1.7;white-space:pre-line">${_esc(p.ai_explanation || '')}</p>
    `;
    new Chart(document.getElementById('shared-stress-chart'), {
        type: 'pie',
        data: {
            labels: ['Practical Workload', 'Reading/Writing Load', 'Content Density'],
            datasets: [{
                data: [p.stress_breakdown.practical_workload, p.stress_breakdown.reading_writing_load, p.stress_breakdown.content_density],
                backgroundColor: ['#6366f1', '#f59e0b', '#ec4899'],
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
function switchTab(tabName) {
    // Update nav buttons
    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tab === tabName);
    });

    // Update tab sections
    document.querySelectorAll('.tab-section').forEach(sec => {
        sec.classList.toggle('active', sec.id === `tab-${tabName}`);
    });

    appState.currentTab = tabName;
    activityLog('tab_visit', tabName);

    // Update browser tab title
    const tabTitleMap = {
        home: 'Arrow',
        dashboard: 'Subject Analytics — Arrow',
        advisor: 'O Level Advisor — Arrow',
        'al-advisor': 'A Level Advisor — Arrow',
        'uni-checker': 'Check University Eligibility — Arrow',
        diagnostics: 'Scripted — Arrow',
        'notes-quiz': 'Notes → Questions — Arrow',
        'ssc-advisor': 'HSC Advisor — Arrow',
        'new-ssc-advisor': 'SSC Advisor — Arrow',
        scholarships: 'Scholarship Finder — Arrow',
        mocktests: 'Mock Tests — Arrow',
        admin: 'Admin Panel — Arrow',
        profile: 'My Profile — Arrow',
    };
    document.title = tabTitleMap[tabName] || 'Arrow';

    // Update header text — home tab has no header to keep the hero clean
    const titles = {
        home: ['', ''],
        dashboard: ['Subject Analytics', 'Year-on-year entry trends and grade distributions'],
        advisor: ['O Level Advisor', 'Build, audit, and optimize your O Level subject profile'],
        'al-advisor': ['A Level Advisor', 'Check A Level equivalence and match universities'],
        'uni-checker': ['Check University Eligibility', 'Enter your grades and match universities worldwide'],
        diagnostics: ['Scripted', 'Upload handwritten exam scripts for keyword gap analysis'],
        'notes-quiz': ['Notes → Questions', 'Turn your handwritten notes into an AI-generated practice quiz'],
        'ssc-advisor': ['HSC Advisor', 'Analyse your SSC results and check HSC college eligibility'],
        'new-ssc-advisor': ['SSC Advisor', 'Analyse your 8th grade results and find your best SSC stream'],
        scholarships: ['Scholarship Finder', 'Personalized matches from a directory of real international undergraduate scholarships'],
        mocktests: ['Mock Tests', 'Timed practice papers built from real Cambridge O Level past-paper questions'],
        admin: ['Admin Panel', 'View registered users and system information'],
        profile: ['My Profile', 'Activity log, uploaded files and personal details'],
    };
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
    }

    // Populate profile page when entering it
    if (tabName === 'profile') {
        const auth = authLoad();
        if (auth) {
            document.getElementById('profile-avatar-big').textContent = auth.name.charAt(0).toUpperCase();
            document.getElementById('profile-name-big').textContent   = auth.name;
            document.getElementById('profile-email-big').textContent  = auth.email;
        }
        switchProfileTab('profile-panel-activity');
        renderProfileActivity();
    }

    // Auth gate — uni-checker, diagnostics, notes-quiz, scholarships and mocktests require sign-in
    const PROTECTED_TABS = ['uni-checker', 'diagnostics', 'notes-quiz', 'scholarships', 'mocktests'];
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
    }

    // Mock Tests: reset to the setup panel and (re)load available subjects on tab entry
    if (tabName === 'mocktests' && authLoad()) {
        _resetMockTestPanels();
        loadMockSubjects();
    }

    // University Checker: always reset to curriculum chooser on tab entry
    if (tabName === 'uni-checker') {
        document.getElementById('uc-curriculum-chooser').style.display = '';
        document.getElementById('uc-cambridge-mode').style.display = 'none';
        document.getElementById('uc-national-mode').style.display = 'none';
        document.getElementById('qs-directory-card').style.display = '';
        if (!qsDirState.loaded) loadQsCountries();
        hydrateHistoryTable('uc-grades-body', 'A');
    }

    // Advisor tabs: hydrate grade tables from the persistent academic profile.
    // "M" = pre-O-Level/middle-school history (O Level Advisor's own bucket),
    // "O" = completed O-Level results (A Level Advisor's own bucket) — these
    // used to share one "O" bucket, which meant editing one silently changed
    // the other; now genuinely separate.
    if (tabName === 'advisor') hydrateHistoryTable('history-grades-body', 'M');
    if (tabName === 'al-advisor') hydrateHistoryTable('al-history-grades-body', 'O');

    // Home: show a compact Overview of the user's latest results, if any
    if (tabName === 'home') loadHomeOverview();

    // Reinitialize icons for new tab content
    lucide.createIcons();
}

async function loadHomeOverview() {
    const section = document.getElementById('home-overview-section');
    const auth = authLoad();
    if (!auth?.token) { section.style.display = 'none'; return; }
    try {
        const res = await fetch(`${API_BASE}/api/overview`, { headers: { Authorization: `Bearer ${auth.token}` } });
        if (!res.ok) { section.style.display = 'none'; return; }
        const data = await res.json();
        const hasAny = data.recommendation || data.mock_result || data.scholarship_match;
        if (!hasAny) { section.style.display = 'none'; return; }
        section.style.display = '';

        if (data.recommendation) {
            const p = data.recommendation.payload;
            document.getElementById('overview-recommendation-body').innerHTML = `
                <div style="font-size:1.6rem;font-weight:700;color:var(--accent)">${Math.round(p.compatibility_score)}%</div>
                <div>Stress level: ${_esc(p.stress_level)}</div>`;
        }
        if (data.mock_result) {
            const p = data.mock_result.payload;
            document.getElementById('overview-mock-body').innerHTML = `
                <div style="font-size:1.6rem;font-weight:700;color:var(--accent)">${Math.round(p.percentage)}%</div>
                <div>${p.score}/${p.max_score} marks</div>`;
        }
        if (data.scholarship_match) {
            const matches = data.scholarship_match.payload.matches || [];
            if (matches.length) {
                const top = matches[0];
                document.getElementById('overview-scholarship-body').innerHTML = `
                    <div style="font-weight:600;color:var(--text-primary)">${_esc(top.name)}</div>
                    <div>${_esc(top.country)} · Fit score ${top.fit_score}</div>`;
            }
        }
    } catch { section.style.display = 'none'; }
}

function _setAuthWall(tabName, show) {
    const wall = document.getElementById(`${tabName}-auth-wall`);
    if (!wall) return;
    wall.classList.toggle('visible', show);
}

// Bind sidebar buttons
document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

// ============================================================
// API Helpers
// ============================================================
function showNoticeModal(message, title = 'Notice') {
    const modal = document.getElementById('notice-modal');
    if (!modal) { alert(message); return; }
    document.getElementById('notice-modal-title').textContent = title;
    document.getElementById('notice-modal-message').textContent = message;
    modal.style.display = 'flex';
    lucide.createIcons();
}
document.getElementById('notice-modal-close')?.addEventListener('click', () => {
    document.getElementById('notice-modal').style.display = 'none';
});
document.getElementById('notice-modal-ok-btn')?.addEventListener('click', () => {
    document.getElementById('notice-modal').style.display = 'none';
});

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
function _rejectIfTooLarge(file) {
    if (file && file.size > MAX_UPLOAD_BYTES) {
        showNoticeModal('File must be no higher than 10 MB.', 'File Too Large');
        return true;
    }
    return false;
}

function _showAccountStatusModal(message) {
    const modal = document.getElementById('account-status-modal');
    const msg   = document.getElementById('account-status-message');
    if (!modal || !msg) { alert(message); return; }
    msg.textContent = message;
    modal.style.display = 'flex';
}

async function apiFetch(endpoint, options = {}) {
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
            return null;
        }
        if (!res.ok) throw new Error(`API error: ${res.status}`);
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
            return null;
        }
        if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            _lastUploadErrorDetail = data.detail || '';
            throw new Error(`Upload error: ${res.status}`);
        }
        return await res.json();
    } catch (err) {
        if (err.name !== 'AbortError') console.error(`Upload failed: ${endpoint}`, err);
        return null;
    }
}

// ============================================================
// Load Subjects
// ============================================================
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
    populateAdvisorSubjects();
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
        renderDashboardFallback(subjectCode || '4024');
    }
}

function renderDashboardFromAPI(stats) {
    // Summary cards
    const latestYear = stats.filter(s => s.year === Math.max(...stats.map(x => x.year)));
    const avgHighGrades = latestYear.reduce((sum, s) => sum + s.grade_a_star_pct + s.grade_a_pct, 0) / (latestYear.length || 1);
    const avgPassRate = latestYear.reduce((sum, s) => sum + s.pass_rate_pct, 0) / (latestYear.length || 1);

    document.getElementById('stat-entries').textContent = avgPassRate.toFixed(1) + '%';
    document.getElementById('stat-high-grades').textContent = avgHighGrades.toFixed(1) + '%';
    document.getElementById('stat-pass-rate').textContent = avgPassRate.toFixed(1) + '%';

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

function renderDashboardFallback(_subjectCode) {
    document.getElementById('stat-entries').textContent = '88.5%';
    document.getElementById('stat-high-grades').textContent = '28.5%';
    document.getElementById('stat-pass-rate').textContent = '88.5%';

    renderGradeDistChart([12.5, 18.0, 20.0, 25.0, 15.0, 7.0]);
}

function renderGradeDistChart(data) {
    const ctx = document.getElementById('grade-dist-chart').getContext('2d');
    if (appState.gradeDistChart) appState.gradeDistChart.destroy();

    appState.gradeDistChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: ['A*', 'A', 'B', 'C', 'D', 'E'],
            datasets: [{
                label: 'Percentage (%)',
                data: data,
                backgroundColor: [
                    'rgba(26, 107, 92, 0.88)',
                    'rgba(34, 137, 122, 0.78)',
                    'rgba(30, 77, 140, 0.78)',
                    'rgba(59, 130, 246, 0.68)',
                    'rgba(217, 119, 6, 0.68)',
                    'rgba(220, 38, 38, 0.58)',
                ],
                borderRadius: 6,
                borderSkipped: false,
                barThickness: 36,
            }],
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: '#ffffff',
                    titleColor: '#1e2028',
                    bodyColor: '#5a6477',
                    borderColor: 'rgba(26,107,92,0.2)',
                    borderWidth: 1,
                    cornerRadius: 8,
                    padding: 12,
                    callbacks: { label: ctx => ctx.parsed.y.toFixed(1) + '%' },
                },
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: '#5a6477', font: { size: 13, weight: 600 } },
                },
                y: {
                    grid: { color: 'rgba(26,31,46,0.06)' },
                    ticks: { color: '#94a3b8', font: { size: 12 }, callback: v => v + '%' },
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

function _showStepError(msg) {
    let el = document.getElementById('wizard-step-error');
    if (!el) {
        el = document.createElement('div');
        el.id = 'wizard-step-error';
        el.className = 'step-error-msg';
    }
    el.textContent = msg;
    const activeStep = document.querySelector('#tab-advisor .wizard-step.active');
    if (activeStep) activeStep.prepend(el);
    setTimeout(() => el.remove(), 3500);
}

function nextWizardStep(step) {
    // Gate step 1→2: at least one subject+grade must be entered
    if (step === 2 && appState.wizardStep === 1) {
        if (!_hasValidGradeRow('history-grades-body')) {
            _showStepError('Please add at least one subject and grade before continuing.');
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
    lucide.createIcons();
}

function prevWizardStep(step) {
    nextWizardStep(step);
}

// ============================================================
// Advisor: History Grade Table
// ============================================================
const _gradeNorm = {'a+':'A*','a*':'A*','a':'A','b':'B','c':'C','d':'D','e':'E','f':'E','u':'E'};
function normaliseGrade(g) { return _gradeNorm[(g||'').trim().toLowerCase()] || g; }

function addHistoryRow(subjectName = '', grade = '') {
    const g = normaliseGrade(grade);
    const tbody = document.getElementById('history-grades-body');
    const tr = document.createElement('tr');
    tr.innerHTML = `
        <td><input type="text" placeholder="e.g. Mathematics" value="${subjectName}"></td>
        <td>
            <select>
                <option value="" ${!g ? 'selected' : ''}>Select Grade</option>
                <option value="A*" ${g === 'A*' ? 'selected' : ''}>A*</option>
                <option value="A" ${g === 'A' ? 'selected' : ''}>A</option>
                <option value="B" ${g === 'B' ? 'selected' : ''}>B</option>
                <option value="C" ${g === 'C' ? 'selected' : ''}>C</option>
                <option value="D" ${g === 'D' ? 'selected' : ''}>D</option>
                <option value="E" ${g === 'E' ? 'selected' : ''}>E</option>
            </select>
        </td>
        <td>
            <button class="remove-row-btn" onclick="this.closest('tr').remove()">
                <i data-lucide="trash-2"></i>
            </button>
        </td>
    `;
    tbody.appendChild(tr);
    lucide.createIcons();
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
}

function hydrateHistoryTable(tbodyId, level) {
    const tbody = document.getElementById(tbodyId);
    if (!tbody || tbody.children.length > 0) return;   // don't clobber in-progress edits
    if (!appState.academicProfile || !appState.academicProfile.length) return;
    const rows = appState.academicProfile.filter(r => r.level === level);
    if (!rows.length) return;
    if (tbodyId === 'uc-grades-body') {
        rows.forEach(r => { if (r.subject_code) addUcRow(r.subject_code, r.grade); });
    } else if (tbodyId === 'history-grades-body') {
        rows.forEach(r => addHistoryRow(r.subject_name, r.grade));
    } else if (tbodyId === 'al-history-grades-body') {
        rows.forEach(r => addAlHistoryRow(r.subject_name, r.grade));
    }
}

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
        { label: 'Practical Workload', value: subj.practical_workload },
        { label: 'Reading / Writing Load', value: subj.reading_writing_load },
        { label: 'Content Density', value: subj.content_density },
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
    return `<a href="${url}" target="_blank" rel="noopener noreferrer" class="cambridge-syllabus-link" title="View official Cambridge syllabus page"><i data-lucide="external-link"></i></a>`;
}

function populateAdvisorSubjects() {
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
            <span><a href="#" class="subject-name-link" data-code="${s.code}">${s.name}</a> (${s.code}) ${_cambridgeLinkHtml(s.code)}</span>
        `;
        container.appendChild(label);
    });
    lucide.createIcons();
}

// ============================================================
// Advisor: Interest Slider Binding
// ============================================================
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
        el.addEventListener('input', () => { valEl.textContent = el.value; });
    }
});

// ============================================================
// Advisor: Generate Recommendation
// ============================================================
document.getElementById('generate-recommendation-btn').addEventListener('click', async () => {
    const btn = document.getElementById('generate-recommendation-btn');
    btn.innerHTML = '<span class="loader"></span> Computing...';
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
        alert('Please select at least 3 subjects to generate a recommendation report.');
        btn.innerHTML = '<span>Compile Selection Report</span><i data-lucide="sparkles"></i>';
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

    // Fallback calculation if API fails
    if (!result) {
        result = calculateRecommendationLocally(payload);
    }

    renderRecommendationResults(result);
    saveAcademicProfile(middleSchoolHistory, careerTrack, destinationCountry, 'O Level Advisor');
    persistAcademicProfile('M', _historyRowsToRecords('history-grades-body', 'M'));

    btn.innerHTML = '<span>Compile Selection Report</span><i data-lucide="sparkles"></i>';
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
                message: `Your Math grade (${mathGrade || 'unspecified'}) is below the recommended B for Additional Mathematics.`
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
            message: 'All prerequisite checks passed. No mandatory conflicts detected.'
        });
    }

    // Equivalence (Bangladesh / Global)
    const country = payload.destination_country;
    let equiv;
    if (country === 'Bangladesh') {
        const missing = [];
        if (!codes.has('1123')) missing.push('English Language (1123)');
        if (!codes.has('4024')) missing.push('Mathematics D (4024)');

        equiv = {
            country: 'Bangladesh (Equivalence Committee)',
            is_eligible: missing.length === 0 && selectedSubs.length >= 5,
            missing_mandatory: missing,
            mandatory_count_satisfied: selectedSubs.length,
            mandatory_count_required: 5,
            message: missing.length === 0 && selectedSubs.length >= 5
                ? "Your subjects comply with the Bangladesh Equivalence Committee's SSC-equivalence requirements."
                : `Warning: Missing ${missing.join(', ')}. Requires ${5} subjects (you have ${selectedSubs.length}).`,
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
            message: missing.length === 0 ? 'Eligible for standard international equivalence.' : `Missing: ${missing.join(', ')}`,
        };
    }

    // Pathways
    const unlocked = ['A-Level General Studies', 'A-Level English Language'];
    const locked = [];
    if (codes.has('4024')) { unlocked.push('A-Level Mathematics'); } else { locked.push({ a_level: 'A-Level Mathematics', reason: 'Requires O-Level Mathematics D (4024).' }); }
    if (codes.has('4037')) { unlocked.push('A-Level Further Mathematics'); } else { locked.push({ a_level: 'A-Level Further Mathematics', reason: 'Requires O-Level Additional Mathematics (4037).' }); }
    if (codes.has('5054')) { unlocked.push('A-Level Physics'); } else { locked.push({ a_level: 'A-Level Physics', reason: 'Requires O-Level Physics (5054).' }); }
    if (codes.has('5070')) { unlocked.push('A-Level Chemistry'); } else { locked.push({ a_level: 'A-Level Chemistry', reason: 'Requires O-Level Chemistry (5070).' }); }
    if (codes.has('5090')) { unlocked.push('A-Level Biology'); } else { locked.push({ a_level: 'A-Level Biology', reason: 'Requires O-Level Biology (5090).' }); }
    if (codes.has('2210')) { unlocked.push('A-Level Computer Science'); } else { unlocked.push('A-Level Computer Science (Conditional)'); }

    let careerStatus = 'Eligible';
    if (career === 'medicine' && (!codes.has('5070') || !codes.has('5090'))) careerStatus = 'Blocked';
    if (career === 'engineering' && (!codes.has('4024') || !codes.has('5054'))) careerStatus = 'Blocked';

    const subNames = selectedSubs.map(s => s.name).join(', ');
    let explanation = `Based on your profile, your subject configuration (${subNames}) has an overall compatibility of ${compat}% with a target path in ${payload.career_track}. `;
    if (stressLevel === 'High' || stressLevel === 'Critical') {
        explanation += `Your Stress Index is ${stressVal.toFixed(1)} (${stressLevel}). This combination is highly intensive.`;
    } else {
        explanation += 'Your stress index is balanced with a healthy mix of practical and written subjects.';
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
function _compatibilityColor(score) {
    if (score >= 75) return 'var(--accent-success)';
    if (score >= 50) return 'var(--accent-warning)';
    return 'var(--accent-danger)';
}

// ============================================================
// Render Recommendation Results
// ============================================================
// Reusable "Share" button — used by advisor results (O/A Level) and, later,
// the mock-test results dashboard. Injects a button that mints a public
// read-only link via POST /api/results/{id}/share on click.
async function _showShareButton(containerId, savedResultId) {
    const container = document.getElementById(containerId);
    if (!container) return;
    if (!savedResultId) { container.innerHTML = ''; return; }
    const btnId = `_share-btn-${containerId}`;
    const linkId = `_share-link-${containerId}`;
    container.innerHTML = `
        <button class="btn btn-ghost" id="${btnId}"><i data-lucide="share-2" style="width:14px;height:14px"></i><span>Share this result</span></button>
        <span id="${linkId}" style="margin-left:10px;font-size:.82rem;vertical-align:middle"></span>`;
    lucide.createIcons();
    document.getElementById(btnId).addEventListener('click', async () => {
        const auth = authLoad();
        if (!auth?.token) return;
        try {
            const res = await fetch(`${API_BASE}/api/results/${savedResultId}/share`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${auth.token}` },
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) { showNoticeModal(data.detail || 'Could not create a share link.', 'Share Failed'); return; }
            const linkEl = document.getElementById(linkId);
            linkEl.innerHTML = `<a href="${_esc(data.share_url)}" target="_blank" rel="noopener noreferrer">${_esc(data.share_url)}</a> <button type="button" class="auth-link" id="_copy-${containerId}">Copy</button>`;
            document.getElementById(`_copy-${containerId}`).addEventListener('click', () => {
                navigator.clipboard.writeText(data.share_url);
                document.getElementById(`_copy-${containerId}`).textContent = 'Copied!';
            });
        } catch {
            showNoticeModal('Network error — please try again.', 'Share Failed');
        }
    });
}

function renderRecommendationResults(result) {
    const panel = document.getElementById('advisor-results-panel');
    panel.classList.add('visible');
    _showShareButton('advisor-share-container', result.saved_result_id);

    // Compatibility gauge
    const score = result.compatibility_score;
    const gaugeColor = _compatibilityColor(score);
    document.getElementById('gauge-score-value').textContent = score.toFixed(0) + '%';
    document.getElementById('gauge-score-value').style.color = gaugeColor;
    document.getElementById('circle-progress').setAttribute('stroke-dasharray', `${score}, 100`);
    document.getElementById('circle-progress').style.stroke = gaugeColor;
    document.getElementById('score-badge').textContent = `Compatibility: ${score.toFixed(0)}%`;

    if (score >= 75) {
        document.getElementById('score-badge').className = 'badge badge-success';
        document.getElementById('compatibility-description').textContent = 'Excellent alignment with your target path!';
    } else if (score >= 50) {
        document.getElementById('score-badge').className = 'badge badge-warning';
        document.getElementById('compatibility-description').textContent = 'Moderate alignment. Consider reviewing elective choices.';
    } else {
        document.getElementById('score-badge').className = 'badge badge-danger';
        document.getElementById('compatibility-description').textContent = 'Low alignment. Significant adjustments recommended.';
    }

    // Stress index
    const stress = result.stress_index;
    const stressLevel = result.stress_level.toLowerCase();
    document.getElementById('stress-index-value').innerHTML = `${stress}<span>/10</span>`;
    document.getElementById('stress-bar-fill').style.width = `${(stress / 10) * 100}%`;
    
    const stressBadge = document.getElementById('stress-level-label');
    stressBadge.textContent = result.stress_level;
    stressBadge.className = `stress-badge ${stressLevel}`;

    // Breakdown bars
    const bd = result.stress_breakdown;
    document.getElementById('breakdown-practical').style.width = `${(bd.practical_workload / 10) * 100}%`;
    document.getElementById('breakdown-reading').style.width = `${(bd.reading_writing_load / 10) * 100}%`;
    document.getElementById('breakdown-density').style.width = `${(bd.content_density / 10) * 100}%`;

    // Prerequisite alerts
    const alertsContainer = document.getElementById('prereq-alerts-container');
    alertsContainer.innerHTML = '';
    result.prerequisite_alerts.forEach(alert => {
        const iconName = alert.rule_type === 'warning' ? 'alert-triangle' : (alert.rule_type === 'compulsory' ? 'x-circle' : 'check-circle');
        const div = document.createElement('div');
        div.className = `alert-item ${alert.rule_type}`;
        div.innerHTML = `<i data-lucide="${iconName}"></i><span>${alert.message}</span>`;
        alertsContainer.appendChild(div);
    });

    // Equivalence
    const equivBlock = document.getElementById('equivalence-status-block');
    const eq = result.equivalence_results;
    let equivHTML = `
        <div class="equiv-status ${eq.is_eligible ? 'eligible' : 'not-eligible'}">
            <i data-lucide="${eq.is_eligible ? 'shield-check' : 'shield-x'}"></i>
            <div class="equiv-details">
                <strong>${eq.country} — ${eq.is_eligible ? 'Eligible' : 'Not Eligible'}</strong>
                <p>${eq.message}</p>
            </div>
        </div>
    `;
    if (eq.missing_mandatory && eq.missing_mandatory.length > 0) {
        equivHTML += `<ul class="missing-list">`;
        eq.missing_mandatory.forEach(m => { equivHTML += `<li>${m}</li>`; });
        equivHTML += `</ul>`;
    }
    equivBlock.innerHTML = equivHTML;

    // Pathways
    const unlockedList = document.getElementById('unlocked-pathways-list');
    const lockedList = document.getElementById('locked-pathways-list');
    unlockedList.innerHTML = '';
    lockedList.innerHTML = '';

    result.pathways_map.unlocked_a_levels.forEach(al => {
        const li = document.createElement('li');
        li.textContent = al;
        unlockedList.appendChild(li);
    });

    result.pathways_map.locked_a_levels.forEach(al => {
        const li = document.createElement('li');
        li.innerHTML = `${al.a_level}<span class="reason">${al.reason}</span>`;
        lockedList.appendChild(li);
    });

    // AI Explanation
    document.getElementById('ai-explanation-text').textContent = result.ai_explanation;

    // Scroll to results
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
        infoEl.innerHTML = `<span style="color:#f59e0b;">&#9888; AI analysis unavailable — showing extracted text below.</span>`;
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
            infoEl.innerHTML = `<span style="color:#f59e0b;">&#9888; Demo mode — set ANTHROPIC_API_KEY for real extraction. Showing ${count} sample grades.</span>`;
        } else {
            infoEl.innerHTML = `<span style="color:#34d399;">&#10003; Extracted ${count} subjects from ${file.name} (confidence: ${(result.confidence * 100).toFixed(0)}%)</span>`;
        }
    } else {
        infoEl.innerHTML = `<span style="color:#f87171;">&#10007; Could not extract grades. Please fill in manually.</span>`;
    }
}

// ============================================================
// File Upload: Diagnostics — 4 individual page slots
// ============================================================
const _diagSlotFiles = [null, null, null, null];

function _diagSyncState() {
    appState.selectedDiagnosticFiles = _diagSlotFiles.filter(Boolean);
}

function _diagSetSlot(idx, file) {
    const isPdf = !!file && (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'));
    if (!file || !(file.type.startsWith('image/') || isPdf)) { alert('Please select an image or PDF file.'); return; }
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
        if (emptyIdx === -1) { alert('All 4 page slots are full — remove one first.'); return; }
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

function updateBoardUI(board) {
    const sel = document.getElementById('cambridge-subject-select');
    sel.innerHTML = '<option value="">— select a subject —</option>' +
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

function _resetDiagnosticButtons() {
    const btn = document.getElementById('run-diagnostic-btn');
    const stopBtn = document.getElementById('stop-diagnostic-btn');
    btn.innerHTML = '<i data-lucide="sparkles"></i><span>Evaluate</span>';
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

    if (!files.length) {
        alert('Please upload at least one script image first.');
        return;
    }

    const boardInput  = document.querySelector('input[name="board_system"]:checked');
    const boardSystem = boardInput ? boardInput.value : 'cambridge_ol';
    const subjectHint = document.getElementById('cambridge-subject-select').value || '';

    if (!subjectHint) {
        alert('Please select a subject before evaluating.');
        return;
    }

    btn.innerHTML = '<span class="loader"></span> Analyzing Script…';
    btn.disabled = true;
    stopBtn.classList.remove('hidden');
    lucide.createIcons();
    _diagAbortController = new AbortController();
    const signal = _diagAbortController.signal;
    const params = { board_system: boardSystem, subject_hint: subjectHint };

    // Process pages sequentially — avoids duplicate responses from concurrent API calls,
    // and lets Stop take effect between pages.
    const results = [];
    for (let i = 0; i < files.length; i++) {
        if (signal.aborted) break;
        const f = files[i];
        if (files.length > 1) btn.innerHTML = `<span class="loader"></span> Analyzing page ${i + 1} of ${files.length}…`;
        const r = await apiUpload('/api/parser/diagnostics', f, params, true, signal);
        if (signal.aborted) break;
        if (!r) {
            _resetDiagnosticButtons();
            if (_lastUploadErrorDetail) {
                showNoticeModal(_lastUploadErrorDetail, 'Could Not Analyze This Page');
            } else {
                alert(`Analysis failed for ${f.name} — the server could not process the image. Please try again.`);
            }
            return;
        }
        results.push(r);
    }

    _resetDiagnosticButtons();

    if (!results.length) return; // stopped before any page finished — nothing to show

    const finishedFiles = files.slice(0, results.length);
    finishedFiles.forEach(f => { resourceStore('script', f.name); activityLog('script_upload', f.name); });

    if (results.length === 1) {
        renderDiagnosticResults(results[0]);
    } else {
        renderMultiDiagnosticResults(results, finishedFiles.map(f => f.name));
    }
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
            <span class="section-label" style="margin:0">MCQ Quiz</span>
            <span class="mcq-score-badge" id="${pfx}-score">0 / ${questions.length}</span>
        </div>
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

function renderStructuredQuiz(questions, containerEl, pfx) {
    _structStore[pfx] = questions;
    if (!questions.length) {
        containerEl.innerHTML = '<div class="eval-box">No answered questions were detected on this page.</div>';
        return;
    }
    containerEl.innerHTML = `
        <div class="mcq-quiz-header">
            <span class="section-label" style="margin:0">Question-by-Question Breakdown</span>
            <span class="mcq-score-badge">${questions.length} Q</span>
        </div>
        ${questions.map((q, i) => `
            <div class="mcq-quiz-card structured-card" data-pfx="${pfx}" data-qi="${i}">
                <div class="structured-card-header">
                    <span class="mcq-quiz-qno">Q${q.question_no}${q.question_topic ? ' · ' + _esc(q.question_topic) : ''}</span>
                    <div class="structured-card-tags">
                        ${q.command_word ? `<span class="command-pill">${_esc(q.command_word)}</span>` : ''}
                        <span class="badge ${q.gap_type === 'Conceptual' ? 'badge-danger' : 'badge-warning'}">${_esc(q.gap_type || '')}</span>
                    </div>
                </div>
                <div class="eval-section">
                    <span class="section-label">Transcribed Answer</span>
                    <div class="eval-box italics">"${_formatAnswer(q.student_answer)}"</div>
                </div>
                <div class="eval-section">
                    <span class="section-label">Examiner Gap Explanation</span>
                    <div class="eval-box explanation-box">${_formatText(q.explanation)}</div>
                </div>
                <div class="eval-section">
                    <span class="section-label">Remediation &amp; Study Tips</span>
                    <div class="eval-box remediation-box">${_formatText(q.remediation_tips)}</div>
                </div>
                <div class="mcq-ask-row">
                    <button class="structured-ask-btn" data-pfx="${pfx}" data-qi="${i}">Ask Arrow about this question</button>
                </div>
            </div>`).join('')}`;
}

// Single delegated listener on the results card handles all MCQ + structured buttons
document.getElementById('diagnostic-results-card').addEventListener('click', e => {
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
    document.getElementById('diag-type-badge').textContent = `${isMCQ ? 'MCQ' : 'Structured'} · ${count} Q`;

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
            <span class="badge badge-info">${isMCQ ? 'MCQ' : 'Structured'} · ${count} Q</span>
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

function _renderNotesFileList() {
    const list = document.getElementById('notes-file-list');
    list.innerHTML = _notesFiles.map((f, i) => `
        <div class="notes-file-chip">
            <span>${_esc(f.name)}</span>
            <button type="button" data-idx="${i}" class="notes-file-remove" aria-label="Remove file">×</button>
        </div>`).join('');
}

document.getElementById('notes-dropzone').addEventListener('click', () => {
    document.getElementById('notes-file-input').click();
});
function _addNotesFiles(fileList) {
    const oversized = fileList.some(f => f.size > MAX_UPLOAD_BYTES);
    const accepted = fileList.filter(f => f.size <= MAX_UPLOAD_BYTES);
    _notesFiles = [..._notesFiles, ...accepted].slice(0, 4);
    _renderNotesFileList();
    if (oversized) showNoticeModal('File must be no higher than 10 MB.', 'File Too Large');
}
document.getElementById('notes-file-input').addEventListener('change', e => {
    _addNotesFiles(Array.from(e.target.files || []));
    e.target.value = '';
});
document.getElementById('notes-dropzone').addEventListener('dragover', e => {
    e.preventDefault();
    document.getElementById('notes-dropzone').classList.add('drag-over');
});
document.getElementById('notes-dropzone').addEventListener('dragleave', () => {
    document.getElementById('notes-dropzone').classList.remove('drag-over');
});
document.getElementById('notes-dropzone').addEventListener('drop', e => {
    e.preventDefault();
    document.getElementById('notes-dropzone').classList.remove('drag-over');
    const dropped = Array.from(e.dataTransfer.files || []).filter(f => f.type.startsWith('image/') || f.type === 'application/pdf');
    _addNotesFiles(dropped);
});
document.getElementById('notes-camera-btn').addEventListener('click', () => {
    openCameraCapture(file => {
        if (_notesFiles.length >= 4) { alert('You can attach at most 4 pages — remove one first.'); return; }
        if (_rejectIfTooLarge(file)) return;
        _notesFiles = [..._notesFiles, file];
        _renderNotesFileList();
    });
});
document.getElementById('notes-file-list').addEventListener('click', e => {
    const btn = e.target.closest('.notes-file-remove');
    if (!btn) return;
    _notesFiles.splice(parseInt(btn.dataset.idx), 1);
    _renderNotesFileList();
});

const _notesQuizStore = { questions: [] };

document.getElementById('generate-notes-quiz-btn').addEventListener('click', async () => {
    const btn = document.getElementById('generate-notes-quiz-btn');
    if (!_notesFiles.length) {
        alert('Please upload at least one photo of your notes first.');
        return;
    }

    const subjectHint = document.getElementById('notes-subject-input').value.trim();
    const count = document.getElementById('notes-count-select').value;

    btn.innerHTML = '<span class="loader"></span> Generating Questions…';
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
        if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            throw new Error(data.detail || `API error: ${res.status}`);
        }
        const result = await res.json();
        renderNotesQuiz(result);
        activityLog('notes_quiz_generated', `${_notesFiles.length} page(s)`);
    } catch (err) {
        console.error('Notes question generation failed', err);
        if (err.message && !err.message.startsWith('API error')) {
            showNoticeModal(err.message, 'Could Not Generate Questions');
        } else {
            alert('Question generation failed — the server could not process your notes. Please try again.');
        }
    } finally {
        btn.innerHTML = '<i data-lucide="sparkles"></i><span>Generate Questions</span>';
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
        if (!studentAnswer) { alert('Please type an answer before checking.'); return; }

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
            checkBtn.textContent = 'Answer Checked';
            q.studentAnswer = studentAnswer;
            q.verdict = result.verdict;
            q.feedback = result.feedback;
            _persistNotesQuiz();
        } else {
            checkBtn.disabled = false;
            checkBtn.innerHTML = originalHtml;
            alert('Could not check your answer. Please try again.');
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
    const coreCodes = new Set(careerCoreMap[career] || careerCoreMap['general']);

    const alSubjects = appState.subjects.filter(s => s.level === 'A');
    alSubjects.forEach(s => {
        const isCore = coreCodes.has(s.code);
        const label = document.createElement('label');
        label.innerHTML = `<input type="checkbox" value="${s.code}" ${isCore ? 'checked' : ''}><span><a href="#" class="subject-name-link" data-code="${s.code}">${s.name}</a> (${s.code}) ${_cambridgeLinkHtml(s.code)}</span>`;
        (isCore ? coreContainer : electiveContainer).appendChild(label);
    });
    lucide.createIcons();
}

// Update core suggestions when career changes
document.getElementById('al-adv-career').addEventListener('change', () => {
    if (appState.subjects.some(s => s.level === 'A')) populateAlAdvisorSubjects();
});

// ── Wizard nav ──
function _showAlStepError(msg) {
    let el = document.getElementById('al-wizard-step-error');
    if (!el) {
        el = document.createElement('div');
        el.id = 'al-wizard-step-error';
        el.className = 'step-error-msg';
    }
    el.textContent = msg;
    const activeStep = document.querySelector('#tab-al-advisor .wizard-step.active');
    if (activeStep) activeStep.prepend(el);
    setTimeout(() => el.remove(), 3500);
}

function nextAlStep(step) {
    // Gate step 1→2: at least one O Level grade must be entered
    if (step === 2 && document.querySelector('#al-wizard-step-1')?.classList.contains('active')) {
        if (!_hasValidGradeRow('al-history-grades-body')) {
            _showAlStepError('Please add at least one O Level result before continuing.');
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
    lucide.createIcons();
}
function prevAlStep(step) { nextAlStep(step); }

// ── History rows (AL) ──
function addAlHistoryRow(subjectName = '', grade = '') {
    const g = normaliseGrade(grade);
    const tbody = document.getElementById('al-history-grades-body');
    const tr = document.createElement('tr');
    tr.innerHTML = `
        <td><input type="text" placeholder="e.g. Mathematics" value="${subjectName}"></td>
        <td><select>
            <option value="" ${!g?'selected':''}>Select Grade</option>
            <option value="A*" ${g==='A*'?'selected':''}>A*</option>
            <option value="A"  ${g==='A' ?'selected':''}>A</option>
            <option value="B"  ${g==='B' ?'selected':''}>B</option>
            <option value="C"  ${g==='C' ?'selected':''}>C</option>
            <option value="D"  ${g==='D' ?'selected':''}>D</option>
            <option value="E"  ${g==='E' ?'selected':''}>E</option>
        </select></td>
        <td><button class="remove-row-btn" onclick="this.closest('tr').remove()"><i data-lucide="trash-2"></i></button></td>`;
    tbody.appendChild(tr);
    lucide.createIcons();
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
        infoEl.innerHTML = `<span style="color:#f59e0b;">&#9888; AI analysis unavailable — showing extracted text below.</span>`;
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
            ? `<span style="color:#f59e0b;">&#9888; Demo mode — set ANTHROPIC_API_KEY for real extraction. ${count} sample grades.</span>`
            : `<span style="color:#34d399;">&#10003; Extracted ${count} subjects (confidence: ${(result.confidence*100).toFixed(0)}%)</span>`;
    } else {
        infoEl.innerHTML = `<span style="color:#f87171;">&#10007; Could not extract. Fill in manually.</span>`;
    }
}

// ── Sliders ──
[['al-interest-theo-prac','al-val-theo-prac'],['al-interest-math','al-val-math'],
 ['al-interest-humanities','al-val-humanities'],['al-interest-languages','al-val-languages'],
 ['al-interest-business','al-val-business']].forEach(([sid, vid]) => {
    const el = document.getElementById(sid);
    const ve = document.getElementById(vid);
    if (el && ve) el.addEventListener('input', () => { ve.textContent = el.value; });
});

// ── Generate AL recommendation ──
document.getElementById('al-generate-btn').addEventListener('click', async () => {
    const btn = document.getElementById('al-generate-btn');
    btn.innerHTML = '<span class="loader"></span> Computing...';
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
        alert('Please select at least 2 A Level subjects.');
        btn.innerHTML = '<span>Generate A Level Report</span><i data-lucide="sparkles"></i>';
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
    if (!result) result = calculateAlRecommendationLocally(payload);

    renderAlResults(result);
    saveAcademicProfile(history, payload.career_track, payload.destination_country, 'A Level Advisor');
    persistAcademicProfile('O', _historyRowsToRecords('al-history-grades-body', 'O'));

    btn.innerHTML = '<span>Generate A Level Report</span><i data-lucide="sparkles"></i>';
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
    const unlocked = ['Foundation Year (any discipline)'];
    const locked = [];
    const pathMap = [
        ['9709','University Mathematics / Engineering'],['9702','A-Level Physics → Engineering degrees'],
        ['9701','Chemistry / Medicine / Chemical Engineering'],['9700','Medicine / Biomedical Sciences'],
        ['9618','Computer Science / Software Engineering'],['9708','Economics / Finance degrees'],
    ];
    pathMap.forEach(([code, name]) => { if (codes.has(code)) unlocked.push(name); else locked.push({a_level: name, reason: `Requires ${name.split(' ')[0]} A Level`}); });

    return {
        compatibility_score: compat,
        stress_index: parseFloat(stress.toFixed(1)),
        stress_level: stressLevel,
        stress_breakdown: {practical_workload: parseFloat(p.toFixed(1)), reading_writing_load: parseFloat(rw.toFixed(1)), content_density: parseFloat(cd.toFixed(1))},
        prerequisite_alerts: [{subject_code:'-', subject_name:'-', rule_type: missing.length ? 'warning' : 'success', message: missing.length ? `Missing key subjects: ${missing.join(', ')}` : 'No prerequisite conflicts detected.'}],
        equivalence_results: {country: `${country} (HSC / University Entry)`, is_eligible: isEl, missing_mandatory: missing, mandatory_count_satisfied: alSubs.length, mandatory_count_required: 2, message: isEl ? `Your A Level combination satisfies ${country} university entry requirements.` : `Gaps: ${missing.join(', ')}`},
        pathways_map: {unlocked_a_levels: unlocked, locked_a_levels: locked, career_status: missing.length ? 'Blocked' : 'Eligible'},
        university_guide: {career_track: payload.career_track, strong_subjects: strong, weak_subjects: weak, recommendations: uniRecs, gap_analysis: strong.length ? `Strongest areas: ${strong.slice(0,3).join(', ')}.` : 'No A* or A grades detected yet — upload your O Level transcript to get personalised likelihood scores.'},
        ai_explanation: `Your A Level combination (${alSubs.map(s=>s.name).join(', ')}) scores ${compat}% compatibility for ${payload.career_track}. Stress index: ${stress.toFixed(1)} (${stressLevel}).`,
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
    _showShareButton('al-advisor-share-container', result.saved_result_id);

    const score = result.compatibility_score;
    const alGaugeColor = _compatibilityColor(score);
    document.getElementById('al-gauge-score-value').textContent = score.toFixed(0) + '%';
    document.getElementById('al-gauge-score-value').style.color = alGaugeColor;
    document.getElementById('al-circle-progress').setAttribute('stroke-dasharray', `${score}, 100`);
    document.getElementById('al-circle-progress').style.stroke = alGaugeColor;
    document.getElementById('al-score-badge').textContent = `Compatibility: ${score.toFixed(0)}%`;
    document.getElementById('al-score-badge').className = score >= 75 ? 'badge badge-success' : score >= 50 ? 'badge badge-warning' : 'badge badge-danger';
    document.getElementById('al-compatibility-description').textContent = score >= 75 ? 'Excellent alignment with your target path!' : score >= 50 ? 'Moderate alignment. Review elective choices.' : 'Low alignment. Significant adjustments recommended.';

    const stress = result.stress_index;
    document.getElementById('al-stress-index-value').innerHTML = `${stress}<span>/10</span>`;
    document.getElementById('al-stress-bar-fill').style.width = `${(stress/10)*100}%`;
    const sb = document.getElementById('al-stress-level-label');
    sb.textContent = result.stress_level;
    sb.className = `stress-badge ${result.stress_level.toLowerCase()}`;
    const bd = result.stress_breakdown;
    document.getElementById('al-breakdown-practical').style.width = `${(bd.practical_workload/10)*100}%`;
    document.getElementById('al-breakdown-reading').style.width   = `${(bd.reading_writing_load/10)*100}%`;
    document.getElementById('al-breakdown-density').style.width   = `${(bd.content_density/10)*100}%`;

    // Prereqs
    const ac = document.getElementById('al-prereq-alerts-container');
    ac.innerHTML = '';
    result.prerequisite_alerts.forEach(a => {
        const icon = a.rule_type === 'warning' ? 'alert-triangle' : a.rule_type === 'compulsory' ? 'x-circle' : 'check-circle';
        const div = document.createElement('div');
        div.className = `alert-item ${a.rule_type}`;
        div.innerHTML = `<i data-lucide="${icon}"></i><span>${a.message}</span>`;
        ac.appendChild(div);
    });

    // Equivalence
    const eq = result.equivalence_results;
    document.getElementById('al-equivalence-status-block').innerHTML = `
        <div class="equiv-status ${eq.is_eligible ? 'eligible' : 'not-eligible'}">
            <i data-lucide="${eq.is_eligible ? 'shield-check' : 'shield-x'}"></i>
            <div class="equiv-details"><strong>${eq.country} — ${eq.is_eligible ? 'Eligible' : 'Not Eligible'}</strong><p>${eq.message}</p></div>
        </div>
        ${eq.missing_mandatory.length ? '<ul class="missing-list">' + eq.missing_mandatory.map(m=>`<li>${m}</li>`).join('') + '</ul>' : ''}`;

    // Pathways (degree routes)
    const ul = document.getElementById('al-unlocked-pathways-list');
    const ll = document.getElementById('al-locked-pathways-list');
    ul.innerHTML = ''; ll.innerHTML = '';
    result.pathways_map.unlocked_a_levels.forEach(r => { const li = document.createElement('li'); li.textContent = r; ul.appendChild(li); });
    result.pathways_map.locked_a_levels.forEach(r  => { const li = document.createElement('li'); li.innerHTML = `${r.a_level}<span class="reason">${r.reason}</span>`; ll.appendChild(li); });

    // University Guide
    if (result.university_guide) {
        renderUniversityGuide(result.university_guide);
    }

    document.getElementById('al-ai-explanation-text').textContent = result.ai_explanation;
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
        : `<span class="qs-rank-mini qs-rank-mini-unranked">Unranked</span>`;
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

function renderUniversityGuide(guide) {
    const panel = document.getElementById('al-university-guide-panel');
    panel.style.display = '';
    _renderRelatedScholarships('al-related-scholarships', guide.related_scholarships);

    const strongList = document.getElementById('al-strong-subjects-list');
    const weakList   = document.getElementById('al-weak-subjects-list');
    strongList.innerHTML = guide.strong_subjects.length
        ? guide.strong_subjects.map(s => `<li>&#10003; ${s}</li>`).join('')
        : '<li style="color:#64748b">No A*/A grades recorded yet</li>';
    weakList.innerHTML = guide.weak_subjects.length
        ? guide.weak_subjects.map(s => `<li>&#9888; ${s}</li>`).join('')
        : '<li style="color:#64748b">No weak grades identified</li>';

    document.getElementById('al-gap-analysis').textContent = guide.gap_analysis;

    const recsEl = document.getElementById('al-uni-recommendations');
    recsEl.innerHTML = '';
    guide.recommendations.forEach(uni => {
        const metPills    = uni.requirements_met.map(r     => `<span class="req-pill met">&#10003; ${r}</span>`).join('');
        const missingPills= uni.requirements_missing.map(r => `<span class="req-pill missing">&#10007; ${r}</span>`).join('');
        recsEl.innerHTML += `
            <div class="uni-card">
                ${_uniCardFlagBg(uni.country)}
                <div class="uni-card-header">
                    <span class="uni-card-name">${uni.name}</span>
                    <span class="uni-card-program">${uni.program} &bull; ${uni.country} ${_qsRankBadgeHtml(uni.qs_rank)}</span>
                </div>
                <span class="likelihood-badge likelihood-${uni.likelihood_level}">${uni.likelihood}</span>
                <div class="uni-card-details">
                    <div class="uni-req-row">${metPills}${missingPills}</div>
                    <p class="uni-notes">${uni.notes}</p>
                </div>
            </div>`;
    });
}

// Update tab nav titles
const _origTitles = {
    home: ['Welcome Back', 'Track trends, predict outcomes, optimize workload'],
    dashboard: ['Subject Analytics Dashboard', 'Global Cambridge O & A Level grade distribution tracking'],
    advisor: ['O Level Selection Advisor', 'Build and audit your O Level subject profile'],
    'al-advisor': ['A Level Advisor & University Guide', 'Select A Levels, check HSC equivalence, and get matched university recommendations'],
    diagnostics: ['Scripted', 'Upload handwritten exam scripts for Cambridge keyword gap analysis'],
};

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
    document.getElementById('qs-all-countries-count').textContent = data.total.toLocaleString();
    renderQsCountryGrid(qsDirState.countries);
}

function renderQsCountryGrid(countries) {
    const grid = document.getElementById('qs-country-grid');
    grid.innerHTML = countries.map(c => `
        <button class="qs-country-chip" data-country="${_esc(c.country)}">
            <span class="qs-country-chip-name">${_esc(c.country)}</span>
            <span class="qs-country-chip-count">${c.count}</span>
        </button>`).join('') || '<p class="qs-directory-empty">No countries match your filter.</p>';
}

document.getElementById('qs-country-filter-input').addEventListener('input', e => {
    const term = e.target.value.trim().toLowerCase();
    renderQsCountryGrid(qsDirState.countries.filter(c => c.country.toLowerCase().includes(term)));
});

document.getElementById('qs-country-grid').addEventListener('click', e => {
    const chip = e.target.closest('.qs-country-chip');
    if (chip) selectQsCountry(chip.dataset.country);
});

document.getElementById('qs-all-countries-btn').addEventListener('click', () => selectQsCountry(QS_ALL_COUNTRIES));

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

function addUcRow(code = '', grade = 'A') {
    const tbody    = document.getElementById('uc-grades-body');
    const alSubs   = appState.subjects.filter(s => s.level === 'A');
    const subOpts  = alSubs.map(s =>
        `<option value="${s.code}" ${s.code === code ? 'selected' : ''}>${s.name} (${s.code})</option>`
    ).join('');
    const gradeOpts = ['A*','A','B','C','D','E']
        .map(g => `<option value="${g}" ${g === grade ? 'selected' : ''}>${g}</option>`).join('');

    const tr = document.createElement('tr');
    tr.innerHTML = `
        <td><select class="uc-code-sel">
            <option value="">— select subject —</option>
            ${subOpts}
        </select></td>
        <td><select class="uc-grade-sel">
            <option value="">Select Grade</option>
            ${gradeOpts}
        </select></td>
        <td><button class="remove-row-btn" onclick="this.closest('tr').remove()">
            <i data-lucide="trash-2"></i>
        </button></td>`;
    tbody.appendChild(tr);
    lucide.createIcons();
}

document.getElementById('uc-add-row-btn').addEventListener('click', () => addUcRow());

document.getElementById('uc-check-btn').addEventListener('click', async () => {
    const history          = {};  // {code: grade} — used by build_university_guide for UCAS matching
    const selectedSubjects = [];

    document.querySelectorAll('#uc-grades-body tr').forEach(row => {
        const code  = row.querySelector('.uc-code-sel').value;
        const grade = row.querySelector('.uc-grade-sel').value;
        if (code && grade) {
            selectedSubjects.push(code);
            history[code] = grade;  // code→grade so backend can do UCAS + prerequisite checking
        }
    });

    if (selectedSubjects.length === 0) {
        alert('Please select at least one A Level subject and grade.');
        return;
    }

    const btn = document.getElementById('uc-check-btn');
    btn.innerHTML = '<span class="loader"></span><span>Checking…</span>';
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
        renderUcResults(result.university_guide);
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
        alert('Could not fetch results. Please check your connection.');
    }

    btn.innerHTML = '<i data-lucide="building-2"></i><span>Check Universities</span><i data-lucide="arrow-right"></i>';
    btn.disabled  = false;
    lucide.createIcons();
});

function renderUcResults(guide) {
    const panel = document.getElementById('uc-results-panel');
    panel.style.display = '';
    _renderRelatedScholarships('uc-related-scholarships', guide.related_scholarships);

    // UCAS score badge
    if (guide.total_ucas != null) {
        document.getElementById('uc-ucas-badge').style.display = '';
        document.getElementById('uc-ucas-total').textContent = guide.total_ucas;
    }

    document.getElementById('uc-strong-list').innerHTML = guide.strong_subjects.length
        ? guide.strong_subjects.map(s => `<li>&#10003; ${s}</li>`).join('')
        : '<li style="color:#64748b">No A*/A grades recorded</li>';

    if (guide.weak_subjects.length) {
        document.getElementById('uc-weak-list').innerHTML = guide.weak_subjects.map(s => {
            const isReqGap = s.includes('— need');
            const icon = isReqGap ? '&#9651;' : '&#9888;';
            const cls  = isReqGap ? 'weak-req-gap' : '';
            return `<li class="${cls}">${icon} ${s}</li>`;
        }).join('');
    } else {
        document.getElementById('uc-weak-list').innerHTML =
            '<li style="color:#64748b">All grades meet typical entry requirements</li>';
    }

    document.getElementById('uc-gap-analysis').textContent = guide.gap_analysis;

    // Tier configuration
    const TIERS = {
        3: { label: 'Safety',      sub: 'Your grades comfortably exceed requirements',       cls: 'safety',     icon: '✓' },
        2: { label: 'Match',       sub: 'You meet the published entry requirements',          cls: 'match',      icon: '◆' },
        1: { label: 'Reach',       sub: 'Your grades are slightly below the threshold',       cls: 'reach',      icon: '▲' },
        0: { label: 'Ineligible',  sub: 'Missing a required subject — see bridging options',  cls: 'ineligible', icon: '✗' },
    };

    const groups = { 3: [], 2: [], 1: [], 0: [] };
    (guide.recommendations || []).forEach(uni => {
        const tl = uni.tier_level ?? uni.likelihood_level ?? 2;
        if (groups[tl]) groups[tl].push(uni);
    });

    const recsEl = document.getElementById('uc-uni-recommendations');
    recsEl.innerHTML = '';

    const total = guide.recommendations?.length ?? 0;
    if (!total) {
        recsEl.innerHTML = '<p style="color:#64748b;text-align:center;padding:20px">No university data for this combination. Try a different career or country filter, or add entries via the Admin panel.</p>';
        panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
    }

    function scholarshipBadge(tierLevel, ucasStudent, ucasRequired) {
        const surplus = ucasStudent - ucasRequired;
        let label, cls;
        if (tierLevel === 3)      { label = surplus >= 24 ? 'Scholarship: High (>70%)' : 'Scholarship: Moderate (30–70%)'; cls = surplus >= 24 ? 'schol-high' : 'schol-moderate'; }
        else if (tierLevel === 2) { label = surplus >= 8  ? 'Scholarship: Moderate (30–70%)' : 'Scholarship: Low (10–30%)';  cls = surplus >= 8  ? 'schol-moderate' : 'schol-low'; }
        else if (tierLevel === 1) { label = 'Scholarship: Very Low (<10%)'; cls = 'schol-very-low'; }
        else                      { label = 'Scholarship: N/A'; cls = 'schol-na'; }
        return `<span class="schol-badge ${cls}">${label}</span>`;
    }

    [3, 2, 1, 0].forEach(level => {
        const unis = groups[level];
        if (!unis.length) return;
        const t = TIERS[level];

        recsEl.innerHTML += `
            <div class="tier-section-hdr tier-hdr-${t.cls}">
                <div>
                    <span class="tier-hdr-label">${t.icon} ${t.label}</span>
                    <span class="tier-hdr-sub">${t.sub}</span>
                </div>
                <span class="tier-count-pill">${unis.length}</span>
            </div>`;

        unis.forEach(uni => {
            const metPills  = (uni.requirements_met     || []).map(r => `<span class="req-pill met">&#10003; ${r}</span>`).join('');
            const gapPills  = (uni.requirements_missing || []).map(r => `<span class="req-pill missing">&#10007; ${r}</span>`).join('');

            const ucasStudent  = uni.ucas_student  ?? 0;
            const ucasRequired = uni.ucas_required ?? 0;
            const ucasLine = ucasRequired > 0 ? (() => {
                const diff = ucasStudent - ucasRequired;
                const cls  = diff >= 0 ? 'ucas-ok' : 'ucas-gap';
                const txt  = diff >= 0 ? `+${diff} pts surplus` : `${diff} pts short`;
                return `<div class="ucas-compare-row">
                    <span>Your UCAS: <strong>${ucasStudent}</strong></span>
                    <span class="ucas-dot">·</span>
                    <span>Min. required: <strong>${ucasRequired}</strong></span>
                    <span class="ucas-dot">·</span>
                    <span class="${cls}">${txt}</span>
                </div>`;
            })() : '';

            const bridgeBox = level === 0
                ? `<div class="bridge-box">
                    <i data-lucide="lightbulb" style="width:14px;height:14px;flex-shrink:0;color:#f59e0b"></i>
                    <span>A <strong>Foundation Year</strong> in a related discipline or resitting the missing A Level(s) in the next Cambridge session can unlock this pathway.</span>
                   </div>`
                : '';

            recsEl.innerHTML += `
                <div class="uni-card uni-card-${t.cls}">
                    ${_uniCardFlagBg(uni.country)}
                    <div class="uni-card-header">
                        <a class="uni-card-name uni-card-name-link"
                           href="${uni.website_url || 'https://www.google.com/search?q=' + encodeURIComponent(uni.name + ' university official website')}"
                           target="_blank" rel="noopener noreferrer">${uni.name} <svg style="display:inline;width:11px;height:11px;vertical-align:middle;opacity:.55" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg></a>
                        <span class="uni-card-program">${uni.program} &bull; ${uni.country} ${_qsRankBadgeHtml(uni.qs_rank)}</span>
                    </div>
                    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:4px 0">
                        <span class="tier-badge tier-${t.cls}">${t.icon} ${t.label}</span>
                        ${level < 2 ? '' : scholarshipBadge(level, ucasStudent, ucasRequired)}
                    </div>
                    <div class="uni-card-details">
                        ${ucasLine}
                        <div class="uni-req-row">${metPills}${gapPills}</div>
                        <p class="uni-notes">${uni.notes}</p>
                        ${bridgeBox}
                    </div>
                </div>`;
        });
    });

    const country = document.getElementById('uc-country').value;
    renderNationalityCard(country);
    renderScholarshipCard(country);

    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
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

function _prefillScholarshipsFromProfile() {
    const profile = loadAcademicProfile();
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
        note.textContent = `Auto-filled from your recent ${profile.sourceLabel} results — feel free to adjust anything below.`;
    }
}

// ============================================================
// Scholarship Finder — Llama-driven matching against a curated
// directory of real, named undergraduate scholarships
// ============================================================
function _scholFitColor(score) {
    if (score >= 75) return '#22c55e';
    if (score >= 50) return '#f59e0b';
    return '#ef4444';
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

    if (!result) { alert('Failed to find scholarship matches. Please try again.'); return; }

    placeholder.classList.add('hidden');
    content.classList.remove('hidden');

    document.getElementById('scholarships-count-badge').textContent = `${result.matches.length} matches`;
    document.getElementById('scholarships-summary').textContent = result.summary || '—';

    const listEl = document.getElementById('scholarships-list');
    listEl.innerHTML = result.matches.map(m => {
        const color = _scholFitColor(m.fit_score);
        return `
            <div class="uni-card">
                ${_uniCardFlagBg(m.country)}
                <div class="uni-card-header">
                    <a class="uni-card-name uni-card-name-link" href="${m.official_url}" target="_blank" rel="noopener noreferrer">
                        ${_esc(m.name)}
                        <svg style="display:inline;width:11px;height:11px;vertical-align:middle;opacity:.55" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                    </a>
                    <span class="uni-card-program">${_esc(m.provider)} &bull; ${_esc(m.country)}</span>
                </div>
                <div style="display:flex;align-items:center;gap:8px;margin:6px 0">
                    <span class="tier-badge" style="background:${color}22;color:${color};border:1px solid ${color}55">Fit: ${m.fit_score}/100</span>
                </div>
                <div class="uni-card-details">
                    <p class="uni-notes"><strong>Coverage:</strong> ${_esc(m.coverage)}</p>
                    <p class="uni-notes"><strong>Deadline:</strong> ${_esc(m.deadline_note)}</p>
                    <p class="uni-notes">${_esc(m.match_reason)}</p>
                    ${m.id && m.deadline_date ? `
                        <button type="button" class="btn btn-ghost scholarship-remind-btn" data-scholarship-id="${m.id}" style="margin-top:8px">
                            <i data-lucide="bell" style="width:14px;height:14px"></i><span>Remind me before the deadline</span>
                        </button>` : ''}
                </div>
            </div>`;
    }).join('');

    document.getElementById('scholarships-results-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
    lucide.createIcons();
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
            showNoticeModal(data.detail || 'Could not set a reminder.', 'Reminder Failed');
        }
    } catch {
        btn.disabled = false;
        showNoticeModal('Network error — please try again.', 'Reminder Failed');
    }
}

['scholarships-list', 'al-related-scholarships', 'uc-related-scholarships'].forEach(id => {
    document.getElementById(id)?.addEventListener('click', e => {
        const btn = e.target.closest('.scholarship-remind-btn');
        if (btn) _handleScholarshipRemindClick(btn);
    });
});

// ============================================================
// Mock Tests — timed practice papers built from a real Cambridge O Level
// past-paper question bank (topical or full-paper mode)
// ============================================================
const _mockTestState = {
    subjects: [],
    questions: [],
    subjectCode: '',
    subjectName: '',
    mode: 'full',
    topic: null,
    remainingSeconds: 0,
    timerHandle: null,
};

function _resetMockTestPanels() {
    document.getElementById('mocktests-setup-panel').classList.remove('hidden');
    document.getElementById('mocktests-inprogress-panel').classList.add('hidden');
    document.getElementById('mocktests-results-panel').classList.add('hidden');
    if (_mockTestState.timerHandle) { clearInterval(_mockTestState.timerHandle); _mockTestState.timerHandle = null; }
}

async function loadMockSubjects() {
    const subjects = await apiFetch('/api/mocktests/subjects');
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
        `<option value="${s.subject_code}">${_esc(s.subject_name)} (${s.total_questions} question${s.total_questions === 1 ? '' : 's'})</option>`
    ).join('');

    _populateMockTopics();
}

function _populateMockTopics() {
    const code = document.getElementById('mock-subject-select').value;
    const subject = _mockTestState.subjects.find(s => s.subject_code === code);
    const topicSel = document.getElementById('mock-topic-select');
    topicSel.innerHTML = (subject?.topics || []).map(t =>
        `<option value="${_esc(t.topic)}">${_esc(t.topic)} (${t.count})</option>`
    ).join('');
}

document.getElementById('mock-subject-select').addEventListener('change', _populateMockTopics);

document.getElementById('mock-mode-select').addEventListener('change', () => {
    const isTopical = document.getElementById('mock-mode-select').value === 'topical';
    document.getElementById('mock-topic-group').style.display = isTopical ? '' : 'none';
});

document.getElementById('mock-start-btn').addEventListener('click', async () => {
    const btn = document.getElementById('mock-start-btn');
    const subjectCode = document.getElementById('mock-subject-select').value;
    const mode = document.getElementById('mock-mode-select').value;
    const topic = mode === 'topical' ? document.getElementById('mock-topic-select').value : null;

    if (!subjectCode) { alert('Please select a subject.'); return; }
    if (mode === 'topical' && !topic) { alert('Please select a topic.'); return; }

    btn.disabled = true;
    const originalHtml = btn.innerHTML;
    btn.innerHTML = '<span class="loader"></span><span>Starting…</span>';

    const result = await apiFetch('/api/mocktests/start', {
        method: 'POST',
        body: JSON.stringify({ subject_code: subjectCode, mode, topic }),
    });

    btn.disabled = false;
    btn.innerHTML = originalHtml;
    lucide.createIcons();

    if (!result) { alert('Could not start the mock test. Please try again.'); return; }

    _mockTestState.questions = result.questions;
    _mockTestState.subjectCode = result.subject_code;
    _mockTestState.subjectName = result.subject_name;
    _mockTestState.mode = result.mode;
    _mockTestState.topic = result.topic;
    _mockTestState.remainingSeconds = result.duration_seconds;

    _renderMockQuestions();
    document.getElementById('mock-inprogress-title').textContent =
        `${result.subject_name} — ${result.mode === 'topical' ? result.topic : 'Full Paper'}`;

    document.getElementById('mocktests-setup-panel').classList.add('hidden');
    document.getElementById('mocktests-inprogress-panel').classList.remove('hidden');

    _startMockTimer();
    document.getElementById('mocktests-inprogress-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    lucide.createIcons();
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
            alert("Time's up! Submitting your answers now.");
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
    btn.innerHTML = '<span class="loader"></span><span>Grading…</span>';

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

    if (!result) { alert('Could not grade the mock test. Please try again.'); lucide.createIcons(); return; }

    _renderMockResults(result);
    document.getElementById('mocktests-inprogress-panel').classList.add('hidden');
    document.getElementById('mocktests-results-panel').classList.remove('hidden');
    document.getElementById('mocktests-results-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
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
    _showShareButton('mock-results-share-container', result.saved_result_id);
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
});

// ============================================================
// SSC / HSC Advisor — Bangladesh National Curriculum
// ============================================================

const SSC_GRADE_POINTS = { 'A+': 5.0, 'A': 4.0, 'A-': 3.5, 'B': 3.0, 'C': 2.0, 'D': 1.0, 'F': 0.0 };

const SSC_SUBJECTS = {
    compulsory: ['Bangla', 'English', 'General Mathematics', 'Religion & Moral Education', 'Bangladesh & Global Studies (BGS)', 'ICT', 'Physical Education & Health'],
    Science:    ['Physics', 'Chemistry', 'Higher Mathematics', 'Biology'],
    Commerce:   ['Accounting', 'Business Organisation & Management', 'Finance & Banking'],
    Humanities: ['Economics', 'Political Science / Civics', 'History / Geography'],
    General:    ['Home Economics / Agriculture'],
};

const HSC_SUBJECTS = {
    compulsory: ['Bangla', 'English', 'ICT'],
    Science:    ['Physics', 'Chemistry', 'Mathematics', 'Biology'],
    Commerce:   ['Accounting', 'Business Organisation & Management', 'Finance & Banking', 'Economics'],
    Humanities: ['Economics', 'Political Science / Civics', 'History / Sociology', 'Geography'],
};

const HSC_BD_UNIVERSITIES = [
    { name: 'BUET', tier: 'elite',   combined_min: 9.0, stream: 'Science',    subjects: ['Physics','Chemistry','Mathematics'], badge: 'Engineering', note: 'SSC+HSC combined ≥ 9.0 (no optional). Physics, Chemistry, Mathematics required. Highly competitive admission test (~1,100 seats).', eligible_label: 'Eligible for Admission Test' },
    { name: 'Dhaka Medical (MBBS)', tier: 'elite',   combined_min: 9.0, stream: 'Science',    subjects: ['Biology','Chemistry'],             badge: 'Medicine',    note: 'Biology + Chemistry required. Combined GPA ≥ 9.0. Medical admission test. ~5,600 public MBBS seats nationally. Very competitive.', eligible_label: 'Eligible for Medical Test' },
    { name: 'CUET / RUET / KUET',  tier: 'strong',  combined_min: 8.0, stream: 'Science',    subjects: ['Physics','Chemistry','Mathematics'], badge: 'Engineering', note: 'Public engineering universities in Chittagong, Rajshahi, Khulna. Combined ≥ 8.0 typical. Less competitive than BUET.', eligible_label: 'Eligible for Admission Test' },
    { name: 'University of Dhaka (Science)', tier: 'strong', combined_min: 8.5, stream: 'Science', subjects: ['Physics','Chemistry'], badge: 'Science / CS', note: 'Faculty of Science and engineering departments. Individual dept cutoffs vary. Combined ≥ 8.5 typical.', eligible_label: 'Likely Eligible' },
    { name: 'University of Dhaka (Commerce)', tier: 'strong', combined_min: 8.0, stream: null, subjects: [], badge: 'Business / IBA', note: 'IBA entrance test — all streams eligible. Very competitive. Faculty of Business Studies generally needs combined ≥ 8.0.', eligible_label: 'Likely Eligible' },
    { name: 'University of Dhaka (Arts)', tier: 'strong', combined_min: 7.5, stream: 'Humanities', subjects: [], badge: 'Arts / Law', note: 'Faculty of Arts, Social Sciences, Law. Humanities stream preferred. Combined ≥ 7.5 typical.', eligible_label: 'Likely Eligible' },
    { name: 'Chittagong / Rajshahi / Jahangirnagar University', tier: 'good', combined_min: 7.0, stream: null, subjects: [], badge: 'Public University', note: 'Reputed public universities with competitive admission tests. Combined ≥ 7.0 typically required.', eligible_label: 'Likely Eligible' },
    { name: 'Private Medical Colleges (MBBS)', tier: 'good', combined_min: 8.0, stream: 'Science', subjects: ['Biology','Chemistry'], badge: 'Medicine', note: 'Biology + Chemistry required. Private MBBS colleges (e.g. Enam, Popular, Delta). Combined ≥ 8.0 typical. Higher tuition (~BDT 22–35 lakh total).', eligible_label: 'Eligible' },
    { name: 'North South / BRAC / IUB', tier: 'private', combined_min: 6.0, stream: null, subjects: [], badge: 'Private University', note: 'Top private universities accept all streams. Own admission tests. NSU/BRAC/IUB are most selective (~combined ≥ 6.0). Merit scholarships available.', eligible_label: 'Eligible' },
    { name: 'AIUB / UIU / EWU / DIU', tier: 'private', combined_min: 5.0, stream: null, subjects: [], badge: 'Private University', note: 'Strong private universities with technology and business focus. Open to all streams. Scholarship opportunities for GPA 5.0 holders.', eligible_label: 'Eligible' },
    { name: 'MIST (Military Institute)', tier: 'strong', combined_min: 9.0, stream: 'Science', subjects: ['Physics','Chemistry','Mathematics'], badge: 'Engineering', note: 'Highly competitive engineering institution affiliated with Bangladesh Army. Science stream only. Combined ≥ 9.0 strongly preferred.', eligible_label: 'Check Eligibility' },
];

const HSC_INTL_EQUIVALENCE = [
    { system: 'Cambridge A Level (UK)', mapFn: g => g >= 4.5 ? 'Approx. A–A*' : g >= 4.0 ? 'Approx. A–B' : g >= 3.5 ? 'Approx. B–C' : g >= 3.0 ? 'Approx. C–D' : 'Below C' },
    { system: 'GPA 4.0 Scale (US)',     mapFn: g => g >= 4.5 ? '3.8–4.0 (A)' : g >= 4.0 ? '3.5–3.8 (A-)' : g >= 3.5 ? '3.0–3.5 (B)' : g >= 3.0 ? '2.5–3.0 (B-)' : '< 2.5' },
    { system: 'ATAR / WACE (Australia)', mapFn: g => g >= 4.5 ? 'ATAR ~90–99' : g >= 4.0 ? 'ATAR ~75–89' : g >= 3.5 ? 'ATAR ~60–74' : g >= 3.0 ? 'ATAR ~50–59' : 'Below 50' },
    { system: 'Indian Class 12 %',       mapFn: g => g >= 4.5 ? '~90–95%' : g >= 4.0 ? '~80–89%' : g >= 3.5 ? '~70–79%' : g >= 3.0 ? '~60–69%' : 'Below 60%' },
];

function calculateGPA(grades) {
    if (!grades.length) return 0;
    const total = grades.reduce((s, g) => s + (SSC_GRADE_POINTS[g] || 0), 0);
    return +(total / grades.length).toFixed(2);
}

function gradeClass(g) {
    return { 'A+':'aplus','A':'a','A-':'aminus','B':'b','C':'c','D':'d','F':'f' }[g] || 'f';
}

function buildGradeSelect(name) {
    const opts = ['A+','A','A-','B','C','D','F'].map(g => `<option value="${g}">${g}</option>`).join('');
    return `<select name="${_esc(name)}" aria-label="Grade for ${_esc(name)}">${opts}</select>`;
}

// ── SSC Stream pills ──────────────────────────────────────────
let sscStream = 'Science';
document.querySelectorAll('#ssc-stream-pills .bd-stream-pill').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('#ssc-stream-pills .bd-stream-pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        sscStream = btn.dataset.stream;
        buildSSCTable();
    });
});

function buildSSCTable() {
    const tbody = document.getElementById('ssc-grade-body');
    const subjects = [...SSC_SUBJECTS.compulsory, ...(SSC_SUBJECTS[sscStream] || [])];
    tbody.innerHTML = subjects.map(s => `
        <tr>
            <td>${s}</td>
            <td>${buildGradeSelect(s)}</td>
        </tr>`).join('');
}

document.getElementById('ssc-calculate-btn').addEventListener('click', () => {
    const rows = document.querySelectorAll('#ssc-grade-body tr');
    const grades = [];
    const subjectGrades = [];
    rows.forEach(row => {
        const subj = row.cells[0].textContent.trim();
        const grade = row.querySelector('select').value;
        grades.push(grade);
        subjectGrades.push({ subj, grade });
    });

    const gpa = calculateGPA(grades);
    renderSSCResults(gpa, subjectGrades);
});

function renderSSCResults(gpa, subjectGrades) {
    document.getElementById('ssc-results-panel').style.display = '';
    document.getElementById('ssc-gpa-value').textContent = gpa.toFixed(2);
    document.getElementById('ssc-gpa-bar').style.width = ((gpa / 5) * 100) + '%';

    const verdict = gpa >= 5.0 ? 'Golden GPA — outstanding result. Top college admission secured.' :
                    gpa >= 4.5 ? 'Excellent result. Eligible for the best government colleges.' :
                    gpa >= 4.0 ? 'Very good result. Good college options available.' :
                    gpa >= 3.5 ? 'Good result. Standard government college admission likely.' :
                    gpa >= 3.0 ? 'Average result. Consider reviewing weaker subjects for HSC.' :
                                 'Below average. Focus on improvement before HSC.';
    document.getElementById('ssc-gpa-verdict').textContent = verdict;

    // Subject breakdown
    const breakdown = document.getElementById('ssc-subject-breakdown');
    breakdown.innerHTML = subjectGrades.map(({ subj, grade }) =>
        `<div class="bd-subject-row">
            <span class="bd-subject-name">${subj}</span>
            <span class="bd-subject-grade grade-badge-${gradeClass(grade)}">${grade}</span>
         </div>`
    ).join('');

    // Stream recommendation
    const gradeMap = {};
    subjectGrades.forEach(({ subj, grade }) => { gradeMap[subj] = SSC_GRADE_POINTS[grade] || 0; });
    const sciScore = ['Physics','Chemistry','Higher Mathematics','Biology'].reduce((s, sub) => s + (gradeMap[sub] || gradeMap['General Mathematics'] || 3), 0) / 4;

    let rec;
    if (sscStream === 'Science' && sciScore >= 4.0 && gpa >= 4.0) {
        rec = '<strong>Continue Science</strong> for HSC. Your science subject performance supports Engineering, Medicine or Computer Science pathways. Aim to maintain or improve Physics and Mathematics grades.';
    } else if (sscStream === 'Science' && gpa >= 3.0) {
        rec = '<strong>Science or Commerce</strong> for HSC. If targeting engineering or medicine, continue Science and focus on improving your weaker science subjects. Commerce is also a viable option with strong career prospects.';
    } else if (sscStream === 'Commerce') {
        rec = `<strong>Continue Commerce</strong> for HSC. Your commerce background suits Accounting, Finance, Business Administration and Economics programmes. ${gpa >= 4.0 ? 'Strong grades — IBA and top business programmes are within reach.' : 'Focus on strengthening Accounting and Finance for better university options.'}`;
    } else if (sscStream === 'Humanities') {
        rec = `<strong>Continue Humanities</strong> for HSC. Suits Law, Political Science, Economics, Social Sciences and teaching careers. ${gpa >= 4.0 ? 'Strong GPA — Dhaka University and public university programmes are accessible.' : 'Target improvement in your core Humanities subjects.'}`;
    } else {
        rec = '<strong>Evaluate your interests</strong> — your GPA gives you options. Science suits those interested in technical fields; Commerce for business; Humanities for law and social sciences.';
    }
    document.getElementById('ssc-stream-recommendation').innerHTML = rec;

    // College eligibility
    const elig = document.getElementById('ssc-eligibility-list');
    const items = [
        { icon: '', name: 'Dhaka College / Rajshahi College (Top Govt.)', note: 'Requires GPA 5.0 in SSC. Highly competitive — limited seats.', status: gpa >= 5.0 ? 'elig-yes' : 'elig-no', label: gpa >= 5.0 ? 'Eligible' : 'GPA 5.0 required' },
        { icon: '', name: 'Notre Dame / Viqarunnisa / Govt. City College', note: 'Requires GPA 4.5–5.0. Apply early — very competitive intake.', status: gpa >= 4.5 ? 'elig-yes' : gpa >= 4.0 ? 'elig-maybe' : 'elig-no', label: gpa >= 4.5 ? 'Eligible' : gpa >= 4.0 ? 'Borderline' : 'GPA 4.5+ recommended' },
        { icon: '', name: 'Government Colleges (District Level)', note: 'Generally requires GPA 3.5–4.5 depending on college and district.', status: gpa >= 3.5 ? 'elig-yes' : 'elig-maybe', label: gpa >= 3.5 ? 'Eligible' : 'Check local requirements' },
        { icon: '📚', name: 'Private Colleges (HSC)', note: 'Most private colleges accept GPA 2.0 and above. Various scholarship options available.', status: gpa >= 2.0 ? 'elig-yes' : 'elig-maybe', label: 'Generally Open' },
    ];
    elig.innerHTML = items.map(item =>
        `<div class="bd-eligibility-item">
            ${item.icon ? `<div class="bd-elig-icon">${item.icon}</div>` : '<div class="bd-elig-icon-placeholder"></div>'}
            <div class="bd-elig-info">
                <div class="bd-elig-name">${item.name}</div>
                <div class="bd-elig-note">${item.note}</div>
            </div>
            <span class="bd-elig-status ${item.status}">${item.label}</span>
         </div>`
    ).join('');

    document.getElementById('ssc-results-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    lucide.createIcons();
}

// ── UC Curriculum chooser ──────────────────────────────────────
document.getElementById('btn-curric-cambridge').addEventListener('click', () => {
    document.getElementById('uc-curriculum-chooser').style.display = 'none';
    document.getElementById('uc-cambridge-mode').style.display = '';
    document.getElementById('uc-national-mode').style.display = 'none';
    document.getElementById('qs-directory-card').style.display = 'none';
    const tbody  = document.getElementById('uc-grades-body');
    const alSubs = appState.subjects.filter(s => s.level === 'A');
    if (!tbody.children.length || (!tbody.querySelector('.uc-code-sel') && alSubs.length > 0)) {
        tbody.innerHTML = '';
        addUcRow(); addUcRow(); addUcRow();
    }
});

document.getElementById('btn-curric-national').addEventListener('click', () => {
    document.getElementById('uc-curriculum-chooser').style.display = 'none';
    document.getElementById('uc-cambridge-mode').style.display = 'none';
    document.getElementById('uc-national-mode').style.display = '';
    document.getElementById('qs-directory-card').style.display = 'none';
    buildUcHSCTable();
});

// ── HSC (inside UC) ──────────────────────────────────────────
let hscStream = 'Science';
document.querySelectorAll('#uc-hsc-stream-pills .bd-stream-pill').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('#uc-hsc-stream-pills .bd-stream-pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        hscStream = btn.dataset.stream;
        buildUcHSCTable();
    });
});

function buildUcHSCTable() {
    const tbody = document.getElementById('uc-hsc-grade-body');
    const subjects = [...HSC_SUBJECTS.compulsory, ...(HSC_SUBJECTS[hscStream] || [])];
    tbody.innerHTML = subjects.map(s => `
        <tr>
            <td>${s}</td>
            <td>${buildGradeSelect(s)}</td>
        </tr>`).join('');
}

document.getElementById('uc-hsc-calculate-btn').addEventListener('click', () => {
    const sscGpa = parseFloat(document.getElementById('uc-hsc-ssc-gpa').value);
    if (isNaN(sscGpa) || sscGpa < 0 || sscGpa > 5) {
        alert('Please enter a valid SSC GPA between 0.00 and 5.00.');
        return;
    }

    const rows = document.querySelectorAll('#uc-hsc-grade-body tr');
    const grades = [];
    const subjectGrades = [];
    rows.forEach(row => {
        const subj = row.cells[0].textContent.trim();
        const grade = row.querySelector('select').value;
        grades.push(grade);
        subjectGrades.push({ subj, grade });
    });

    const hscGpa = calculateGPA(grades);
    renderHSCResults(sscGpa, hscGpa, subjectGrades);
});

function renderHSCResults(sscGpa, hscGpa, subjectGrades) {
    document.getElementById('uc-hsc-results-panel').style.display = '';
    const combined = +(sscGpa + hscGpa).toFixed(2);

    document.getElementById('uc-hsc-gpa-value').textContent = hscGpa.toFixed(2);
    document.getElementById('uc-hsc-ssc-display').textContent = sscGpa.toFixed(2);
    document.getElementById('uc-hsc-combined-value').textContent = combined.toFixed(2);
    document.getElementById('uc-hsc-combined-bar').style.width = ((combined / 10) * 100) + '%';

    const verdict = combined >= 10.0 ? 'Perfect combined GPA — eligible for every institution in Bangladesh and internationally competitive.' :
                    combined >= 9.5  ? 'Exceptional result. BUET, medical colleges and top public universities well within reach.' :
                    combined >= 9.0  ? 'Excellent combined GPA. Eligible for most public university admission tests.' :
                    combined >= 8.0  ? 'Good combined GPA. Public universities and strong private options available.' :
                    combined >= 7.0  ? 'Average combined GPA. Private universities and some public options accessible.' :
                                       'Below average combined GPA. Scholarship opportunities at private universities; consider additional study.';
    document.getElementById('uc-hsc-gpa-verdict').textContent = verdict;

    // University eligibility
    const gradeMap = {};
    subjectGrades.forEach(({ subj, grade }) => { gradeMap[subj] = grade; });
    const hasSubject = (req) => req.every(sub => Object.keys(gradeMap).some(k => k.toLowerCase().includes(sub.toLowerCase())));

    const eligContainer = document.getElementById('uc-hsc-uni-eligibility');
    eligContainer.innerHTML = HSC_BD_UNIVERSITIES.map(uni => {
        const streamOk = !uni.stream || hscStream === uni.stream;
        const subjOk   = !uni.subjects.length || hasSubject(uni.subjects);
        const gpaOk    = combined >= uni.combined_min;
        const eligible = streamOk && subjOk && gpaOk;
        const maybe    = !eligible && gpaOk && !streamOk;
        const statusClass = eligible ? 'bd-uni-eligible' : maybe ? 'bd-uni-maybe' : 'bd-uni-ineligible';
        const statusLabel = eligible ? uni.eligible_label : maybe ? 'Wrong stream' : combined < uni.combined_min ? `Need ${uni.combined_min} combined` : 'Not Eligible';
        return `<div class="bd-uni-item tier-${uni.tier}">
            <div class="bd-uni-header">
                <span class="bd-uni-name">${uni.name}</span>
                <span class="bd-uni-badge ${statusClass}">${statusLabel}</span>
            </div>
            <div class="bd-uni-note">${uni.note}</div>
        </div>`;
    }).join('');

    // International equivalence
    const intlContainer = document.getElementById('uc-hsc-intl-equivalence');
    intlContainer.innerHTML = HSC_INTL_EQUIVALENCE.map(({ system, mapFn }) =>
        `<div class="bd-intl-row">
            <span class="bd-intl-system">${system}</span>
            <span class="bd-intl-equiv-val">${mapFn(hscGpa)}</span>
         </div>`
    ).join('');

    // Advisor note
    const noteEl = document.getElementById('uc-hsc-advisor-note');
    const publicUnis = HSC_BD_UNIVERSITIES.filter(u => {
        const streamOk = !u.stream || hscStream === u.stream;
        const subjOk   = !u.subjects.length || hasSubject(u.subjects);
        return streamOk && subjOk && combined >= u.combined_min && u.tier !== 'private';
    });
    if (publicUnis.length > 0) {
        noteEl.textContent = `Based on your combined GPA of ${combined.toFixed(2)}, you appear eligible for ${publicUnis.length} public university admission test(s). Admission tests are separate from GPA eligibility — prepare thoroughly for written exams. For international universities, HSC is recognised but many require additional English proficiency (IELTS/TOEFL) and may request SAT/other tests.`;
    } else {
        noteEl.textContent = `Your combined GPA of ${combined.toFixed(2)} qualifies you for private university programmes. Consider targeting institutions with merit scholarships. For improvement, focused preparation on your weaker HSC subjects before the next series can significantly improve your options.`;
    }

    document.getElementById('uc-hsc-results-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    lucide.createIcons();
}

// ── New SSC Advisor (JSC / 8th grade → SSC stream) ───────────
const JSC_SUBJECTS = [
    'Bangla', 'English', 'Mathematics', 'Science',
    'Bangladesh & World Digital Technology', 'Bangladesh & Global Studies',
    'Religious Studies', 'Arts & Crafts / Physical Education',
];

function buildJSCTable() {
    const tbody = document.getElementById('jsc-grade-body');
    if (!tbody) return;
    tbody.innerHTML = JSC_SUBJECTS.map(s => `
        <tr>
            <td>${s}</td>
            <td>${buildGradeSelect(s)}</td>
        </tr>`).join('');
}

document.getElementById('jsc-calculate-btn').addEventListener('click', () => {
    const rows = document.querySelectorAll('#jsc-grade-body tr');
    if (!rows.length) { alert('Please load the grade table first.'); return; }
    const grades = [];
    const subjectGrades = [];
    rows.forEach(row => {
        const subj = row.cells[0].textContent.trim();
        const grade = row.querySelector('select').value;
        grades.push(grade);
        subjectGrades.push({ subj, grade });
    });
    const gpa = calculateGPA(grades);
    renderJSCResults(gpa, subjectGrades);
});

function renderJSCResults(gpa, subjectGrades) {
    document.getElementById('jsc-results-panel').style.display = '';
    document.getElementById('jsc-gpa-value').textContent = gpa.toFixed(2);
    document.getElementById('jsc-gpa-bar').style.width = ((gpa / 5) * 100) + '%';

    const verdict = gpa >= 5.0 ? 'Golden GPA — all SSC streams are well within reach.' :
                    gpa >= 4.5 ? 'Excellent result. Science stream is a strong option.' :
                    gpa >= 4.0 ? 'Very good result. Good options across all streams.' :
                    gpa >= 3.5 ? 'Good result. Commerce or Humanities will suit you well.' :
                    gpa >= 3.0 ? 'Average result. Consider your interests carefully.' :
                                 'Below average. Humanities is the most accessible path.';
    document.getElementById('jsc-gpa-verdict').textContent = verdict;

    const gmap = {};
    subjectGrades.forEach(({ subj, grade }) => { gmap[subj] = SSC_GRADE_POINTS[grade] || 0; });
    const mathPt  = gmap['Mathematics'] || 0;
    const sciPt   = gmap['Science'] || 0;
    const engPt   = gmap['English'] || 0;
    const banglaPt = gmap['Bangla'] || 0;
    const studiesPt = gmap['Bangladesh & Global Studies'] || 0;
    const relPt   = gmap['Religious Studies'] || 0;

    const sciTotal = (mathPt + sciPt + engPt) / 3;
    const comTotal = (mathPt + engPt + studiesPt) / 3;
    const humTotal = (banglaPt + studiesPt + relPt) / 3;

    let recStream, recText;
    if (sciTotal >= 4.0 && gpa >= 4.0) {
        recStream = 'Science';
        recText = 'Your Mathematics and Science grades show strong analytical aptitude — the Science stream unlocks Engineering, Medicine, Computer Science and research pathways. Keep building on these strengths in SSC.';
    } else if (comTotal >= 3.5 || (gpa >= 3.5 && sciTotal < 4.0)) {
        recStream = 'Commerce';
        recText = 'Commerce is an excellent fit. Careers in Accounting, Finance, Business Administration and Economics await. Strong HSC Commerce results give access to IBA and top business programmes.';
    } else {
        recStream = 'Humanities';
        recText = 'Humanities suits your current academic profile well. Pathways include Law, Political Science, History, Social Sciences and education. Strong communication skills are your key advantage.';
    }
    document.getElementById('jsc-stream-rec').innerHTML = `<strong>Recommended: ${recStream}</strong><br><span style="font-size:.88rem;opacity:.8">${recText}</span>`;

    // Strength breakdown
    const sorted = [...subjectGrades].sort((a,b) => (SSC_GRADE_POINTS[b.grade] || 0) - (SSC_GRADE_POINTS[a.grade] || 0));
    document.getElementById('jsc-strength-breakdown').innerHTML = sorted.map(({ subj, grade }) =>
        `<div class="bd-subject-row">
            <span class="bd-subject-name">${subj}</span>
            <span class="bd-subject-grade grade-badge-${gradeClass(grade)}">${grade}</span>
         </div>`
    ).join('');

    // Stream comparison
    const streams = [
        { name: 'Science',     score: sciTotal, desc: 'Engineering, Medicine, Computer Science, Research' },
        { name: 'Commerce',    score: comTotal, desc: 'Business, Accounting, Finance, Economics' },
        { name: 'Humanities',  score: humTotal, desc: 'Law, Social Science, History, Political Science' },
    ].sort((a,b) => b.score - a.score);

    document.getElementById('jsc-stream-comparison').innerHTML = streams.map((s, i) =>
        `<div class="bd-uni-item ${i === 0 ? 'tier-elite' : i === 1 ? 'tier-strong' : 'tier-accessible'}">
            <div class="bd-uni-header">
                <span class="bd-uni-name">${s.name}</span>
                <span class="bd-uni-badge ${i === 0 ? 'bd-uni-eligible' : i === 1 ? 'bd-uni-maybe' : 'bd-uni-ineligible'}">${i === 0 ? 'Best Fit' : i === 1 ? 'Good Option' : 'Possible'}</span>
            </div>
            <div class="bd-uni-note">${s.desc}</div>
         </div>`
    ).join('');

    document.getElementById('jsc-results-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    lucide.createIcons();
}

// Initialise tables on first load
buildSSCTable();
buildJSCTable();

// Verify stored JWT against the live DB on every page load.
// If the DB was wiped (Railway redeploy without a volume) the token
// is still cryptographically valid but the user row is gone — the
// /api/auth/me endpoint returns 401 in that case.  Clear and re-show
// the login prompt so the user knows to register again.
(async function verifyAuthOnLoad() {
    const auth = authLoad();
    if (!auth || !auth.token) return;
    try {
        const res = await fetch('/api/auth/me', {
            headers: { 'Authorization': `Bearer ${auth.token}` },
        });
        if (res.status === 401) {
            authClear();
            authUpdateUI();
            // Open register panel so user can create a fresh account immediately
            openModal('register');
            const note = document.getElementById('register-error');
            note.textContent = 'Your previous session expired (the server database was reset). Please create a new account to continue.';
            note.style.display = '';
        }
    } catch { /* network offline — leave auth as-is */ }
})();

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

const UC_VISA_DATA = {
    'Bangladesh':  null,
    'UK':          { name: 'Graduate Route Visa', duration: '2 years (3 for PhD)', note: 'Work for any employer. No sponsor needed. Pathway to Skilled Worker Visa.', colour: '#4f46e5' },
    'US':          { name: 'Optional Practical Training (OPT)', duration: '1 yr (STEM: up to 3 yrs)', note: 'Must be arranged before graduation. STEM OPT extension requires E-Verify employer.', colour: '#0ea5e9' },
    'Canada':      { name: 'Post-Graduation Work Permit (PGWP)', duration: 'Up to 3 years', note: 'Length tied to programme duration. Open work permit — any employer, any location. Pathway to PR.', colour: '#dc2626' },
    'Australia':   { name: 'Temporary Graduate Visa (subclass 485)', duration: '2–4 years', note: 'Regional study may extend duration. Leads to PR pathways via Skilled Migration.', colour: '#059669' },
    'Singapore':   { name: 'Employment Pass / S-Pass', duration: 'Employer-sponsored (2 yrs, renewable)', note: 'No dedicated post-study visa — graduates apply directly for EP. High graduate employment rate (>90% NUS/NTU).', colour: '#d97706' },
    'Germany':     { name: '18-Month Job Seeker Visa', duration: '18 months', note: 'For EU-degree holders. Converts to Work Visa once employed. No tuition debt for most graduates.', colour: '#7c3aed' },
    'Japan':       { name: 'Designated Activities Visa (Job Hunting)', duration: '1 year (extendable once)', note: 'Allows full-time job hunting after graduation. Converts to Work Visa on employment. N3+ Japanese recommended.', colour: '#db2777' },
    'South Korea': { name: 'D-10 Job Seeker Visa', duration: '6 months (extendable)', note: 'Available to graduates of Korean universities. Can convert to E-7 work visa upon employment.', colour: '#0891b2' },
    'New Zealand': { name: 'Post Study Work Visa', duration: 'Up to 3 years', note: 'Open work rights — any employer. Length depends on study level and location. Pathway to Skilled Migrant Category PR.', colour: '#16a34a' },
    'Malaysia':    { name: 'Graduate Temporary Resident (GTR) Visa / ESD', duration: '1–2 years', note: 'Malaysia introduced targeted post-study work permits. Graduates can apply for Employment Pass (EP) with a minimum salary of RM5,000/month. Strong demand in tech, engineering and healthcare.', colour: '#16a34a' },
    'UAE':         { name: 'Green Visa / Employment Visa', duration: '5 years (Green Visa)', note: 'UAE Green Visa allows self-sponsorship for skilled graduates. No employer needed. Also obtainable via Employment Visa once hired. UAE has no income tax — high net take-home salary.', colour: '#d97706' },
    'Netherlands': { name: 'Orientation Year (Zoekjaar) Permit', duration: '1 year', note: 'Graduates of Dutch or non-Dutch universities (top 200 world ranking) can work freely or job-hunt. Converts to Highly Skilled Migrant (HSM) permit once employed. No minimum salary requirement during search year.', colour: '#7c3aed' },
    'Ireland':     { name: 'Third Level Graduate Programme (TLGP)', duration: '12–24 months', note: 'For degree and masters graduates. Open work permit — any employer. 24 months for masters/PhD holders. Ireland is EU Big Tech hub (Google, Meta, Apple HQs), making graduate employment exceptionally strong.', colour: '#16a34a' },
    'Hong Kong':   { name: 'Immigration Arrangements for Non-local Graduates (IANG)', duration: '2 years (extendable)', note: 'Non-local graduates can stay and work in HK without a job offer. Renewable and convertible to dependent/permanent residency after 7 years. Strong finance and tech job market.', colour: '#dc2626' },
    'Sweden':      { name: 'Post-Study Job Seeker Permit', duration: '6 months', note: 'Graduates can apply for a 6-month job search permit. Once employed, converts to Work Permit. Sweden offers strong employment in tech (Spotify, Ericsson, IKEA) and very high quality of life.', colour: '#0ea5e9' },
    'China':       { name: 'Work Permit for Foreigners', duration: 'Employer-sponsored (1–5 yrs)', note: 'No dedicated post-study visa — graduates apply for China Work Permit once employed. Scholarship holders may have service bond commitments. Strong opportunities in tech, finance and education sectors.', colour: '#dc2626' },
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
        { icon: '🎓', name: 'NUS/NTU Merit Scholarships', desc: 'Individual institutions offer merit-based awards for top A-Level performers. Highly competitive. Bond to work in Singapore for 3–6 years post-graduation.', value: 'Full tuition + allowance' },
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
    const uniSel = document.getElementById('uc-university');
    uniSel.innerHTML = '<option value="">Any university in selected country</option>';
    (UC_UNIVERSITIES[country] || []).forEach(u => {
        const opt = document.createElement('option');
        opt.value = u; opt.textContent = u;
        uniSel.appendChild(opt);
    });

    // ── Post-grad visa card ───────────────────────────────────────────────
    const visaCard = document.getElementById('uc-visa-card');
    const visa = UC_VISA_DATA[country];
    if (visa) {
        document.getElementById('uc-visa-title').textContent = `Post-Study Work Visa — ${country}`;
        document.getElementById('uc-visa-body').innerHTML = `
            <div class="visa-item">
                <div class="visa-item-name">Visa / Permit</div>
                <div class="visa-item-val">${visa.name}</div>
            </div>
            <div class="visa-item">
                <div class="visa-item-name">Duration</div>
                <div class="visa-item-val">${visa.duration}</div>
            </div>
            <div class="visa-item" style="grid-column:1/-1">
                <div class="visa-item-name">Key details</div>
                <div class="visa-item-note">${visa.note}</div>
            </div>`;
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
        `<p style="font-size:.7rem;color:#64748b;margin-top:.75rem">Approximate figures based on UKCISA, IIE Open Doors, IRCC, IEAA, DAAD, and JASSO annual reports. Percentages are rounded and vary by institution.</p>`;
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
            body: JSON.stringify({ event_type: action, event_data: { detail, ...extraData } }),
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
const ADMIN_EMAILS = new Set(['auraboy161@gmail.com', 'mdmuntasir.2029@gmail.com']);

function authSave(data) { localStorage.setItem(AUTH_KEY, JSON.stringify(data)); }
function authLoad()     { try { return JSON.parse(localStorage.getItem(AUTH_KEY)); } catch { return null; } }
function authClear()    { localStorage.removeItem(AUTH_KEY); }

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
        adminBtn.style.display = ADMIN_EMAILS.has(data.email) ? '' : 'none';
    } else {
        guestEl.style.display = '';
        userEl.style.display  = 'none';
        adminBtn.style.display = 'none';
    }
    // Refresh auth walls for protected tabs so they hide on sign-in and show on sign-out
    ['uni-checker', 'diagnostics'].forEach(t => _setAuthWall(t, !data));
}

function openModal(panel) {
    document.getElementById('auth-panel-login').style.display    = panel === 'login'    ? '' : 'none';
    document.getElementById('auth-panel-register').style.display = panel === 'register' ? '' : 'none';
    document.getElementById('auth-panel-forgot').style.display   = panel === 'forgot'   ? '' : 'none';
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
    lucide.createIcons();
}

function closeModal() {
    document.getElementById('auth-modal').style.display = 'none';
}

async function authFetch(url, body) {
    const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.detail || 'Something went wrong.');
    return json;
}

// Open/close handlers
document.getElementById('open-login-btn').addEventListener('click',    () => openModal('login'));
document.getElementById('open-register-btn').addEventListener('click', () => openModal('register'));
document.getElementById('auth-modal-close').addEventListener('click',  closeModal);
document.getElementById('auth-modal').addEventListener('click', e => { if (e.target === e.currentTarget) closeModal(); });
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
        btn.textContent = 'Send Reset Code'; btn.disabled = false;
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
        btn.textContent = 'Reset Password'; btn.disabled = false;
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
function _passwordPolicyIssue(pw) {
    if (pw.length < 8) return 'At least 8 characters required.';
    if (new Set(pw).size < 5) return 'Must include at least 5 different characters.';
    return null;
}
function _wirePasswordHint(inputId, hintId) {
    const input = document.getElementById(inputId);
    const hint = document.getElementById(hintId);
    if (!input || !hint) return;
    const update = () => {
        if (!input.value) {
            hint.textContent = 'Min 8 characters, at least 5 different.';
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
    btn.addEventListener('click', () => {
        const inp = document.getElementById(btn.dataset.target);
        inp.type = inp.type === 'password' ? 'text' : 'password';
        btn.querySelector('i').setAttribute('data-lucide', inp.type === 'password' ? 'eye' : 'eye-off');
        lucide.createIcons();
    });
});

// Login form
document.getElementById('login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = document.getElementById('login-submit-btn');
    const errEl = document.getElementById('login-error');
    btn.textContent = 'Signing in…'; btn.disabled = true;
    errEl.style.display = 'none';
    errEl.classList.remove('auth-success');
    try {
        const data = await authFetch('/api/auth/login', {
            email: document.getElementById('login-email').value.trim(),
            password: document.getElementById('login-password').value,
        });
        authSave(data);
        authUpdateUI();
        closeModal();
    } catch (err) {
        errEl.textContent = err.message + ' ';
        const regLink = document.createElement('button');
        regLink.type = 'button';
        regLink.className = 'auth-link auth-link--on-error';
        regLink.textContent = 'Create a new account →';
        regLink.addEventListener('click', () => openModal('register'));
        errEl.appendChild(regLink);
        errEl.style.display = '';
    } finally {
        btn.textContent = 'Sign In'; btn.disabled = false;
    }
});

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
        const data = await authFetch('/api/auth/register', {
            name:     document.getElementById('reg-name').value.trim(),
            email:    document.getElementById('reg-email').value.trim(),
            password,
            country,
            city,
        });
        authSave(data);
        authUpdateUI();
        closeModal();
    } catch (err) {
        errEl.textContent = err.message;
        errEl.style.display = '';
    } finally {
        btn.textContent = 'Create Account'; btn.disabled = false;
    }
});

// ============================================================
// Profile Page
// ============================================================
const PROFILE_TAB_NAMES = {
    home: 'Home',
    dashboard: 'Subject Analytics',
    advisor: 'O Level Advisor',
    'al-advisor': 'A Level Advisor',
    'uni-checker': 'University Eligibility Check',
    diagnostics: 'Scripted',
    'notes-quiz': 'Notes → Questions',
    'ssc-advisor': 'HSC Advisor',
    'new-ssc-advisor': 'SSC Advisor',
    admin: 'Admin Panel',
    profile: 'My Profile',
};

const PROFILE_ACTION_ICONS = {
    tab_visit:          '🔍',
    script_upload:      '📄',
    transcript_upload:  '📋',
    transcript_file:    '📋',
};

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

function renderProfileActivity() {
    const auth = authLoad();
    const list = document.getElementById('profile-activity-list');
    const raw  = JSON.parse(localStorage.getItem(ACTIVITY_KEY) || '[]')
                     .filter(e => e.user === auth?.email);
    if (!raw.length) {
        list.innerHTML = '<div class="profile-empty">No activity recorded yet.</div>';
        return;
    }
    list.innerHTML = raw.map(e => {
        const icon   = PROFILE_ACTION_ICONS[e.action] || '•';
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
}

function renderProfileFiles() {
    const auth = authLoad();
    const list = document.getElementById('profile-files-list');
    const raw  = JSON.parse(localStorage.getItem(RESOURCES_KEY) || '[]')
                     .filter(e => e.user === auth?.email);
    if (!raw.length) {
        list.innerHTML = '<div class="profile-empty">No files uploaded yet.</div>';
        return;
    }
    list.innerHTML = raw.map(e => {
        const icon = e.type === 'script' ? '📄' : '📋';
        const typeLabel = e.type === 'script' ? 'Script' : 'Transcript';
        return `<div class="profile-log-item">
            <span class="profile-log-icon">${icon}</span>
            <div class="profile-log-label">
                <span class="profile-file-name">${e.name}</span>
                <span class="profile-file-type">${typeLabel}</span>
            </div>
            <span class="profile-log-ts">${fmtTs(e.ts)}</span>
        </div>`;
    }).join('');
}

const PROFILE_PANELS = ['profile-panel-activity', 'profile-panel-files', 'profile-panel-address', 'profile-panel-quizzes'];

function switchProfileTab(panelId) {
    PROFILE_PANELS.forEach(id => {
        document.getElementById(id).style.display = id === panelId ? '' : 'none';
    });
    document.querySelectorAll('.profile-tab').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.panel === panelId);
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
        if (btn.dataset.panel === 'profile-panel-activity')   renderProfileActivity();
        else if (btn.dataset.panel === 'profile-panel-files') renderProfileFiles();
        else if (btn.dataset.panel === 'profile-panel-address') renderProfileAddress();
        else if (btn.dataset.panel === 'profile-panel-quizzes') renderProfileQuizzes();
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
            document.getElementById('admin-users-tbody').innerHTML = users.map(u => {
                const joined = u.created_at
                    ? new Date(u.created_at).toLocaleDateString('en-GB', { day:'numeric', month:'short', year:'numeric' })
                    : '—';
                const statusBadge = u.is_banned
                    ? '<span class="user-status-badge banned">Banned</span>'
                    : u.is_suspended
                        ? '<span class="user-status-badge suspended">Suspended</span>'
                        : '<span class="user-status-badge active">Active</span>';
                const banLabel = u.is_banned ? 'Unban' : 'Ban';
                const suspLabel = u.is_suspended ? 'Unsuspend' : 'Suspend';
                return `<tr>
                    <td>${u.id}</td>
                    <td>${u.name}</td>
                    <td>${u.email}</td>
                    <td>${u.country || '—'}</td>
                    <td>${u.city || '—'}</td>
                    <td>${statusBadge}</td>
                    <td>${joined}</td>
                    <td class="admin-actions-cell">
                        <button class="admin-act-btn ${u.is_banned ? 'act-unban' : 'act-ban'}" onclick="adminToggleBan(${u.id})">${banLabel}</button>
                        <button class="admin-act-btn ${u.is_suspended ? 'act-unsuspend' : 'act-suspend'}" onclick="adminToggleSuspend(${u.id})" ${u.is_banned ? 'disabled' : ''}>${suspLabel}</button>
                        <button class="admin-act-btn act-pw" onclick="adminSetPassword(${u.id}, '${u.name.replace(/'/g, "\\'").replace(/"/g, '\\"')}')">Set PW</button>
                        <button class="admin-act-btn act-delete" onclick="adminDeleteUser(${u.id}, '${u.email.replace(/'/g, "\\'").replace(/"/g, '\\"')}')">Delete</button>
                    </td>
                </tr>`;
            }).join('');
        }
        document.getElementById('admin-users-wrap').style.display = '';
    } catch (err) {
        errEl.textContent = err.message;
        errEl.style.display = '';
    }

    // Load analytics summary
    try {
        const ar = await fetch('/admin/analytics', {
            headers: { 'Authorization': `Bearer ${auth.token}` },
        });
        if (ar.ok) {
            const ad = await ar.json();
            const card = document.getElementById('admin-analytics-card');
            card.style.display = '';

            const fmt = (label, count) =>
                `<div style="display:flex;justify-content:space-between;gap:8px"><span>${label}</span><strong>${count}</strong></div>`;

            document.getElementById('analytics-feature-list').innerHTML =
                (ad.feature_usage || []).slice(0, 12).map(x => fmt(x.event, x.count)).join('') || '<span style="color:var(--text-muted)">No data yet</span>';

            document.getElementById('analytics-geo-list').innerHTML =
                (ad.geo_distribution || []).slice(0, 12).map(x => fmt(x.country, x.count)).join('') || '<span style="color:var(--text-muted)">No data yet</span>';

            document.getElementById('analytics-uni-list').innerHTML =
                (ad.top_universities || []).slice(0, 12).map(x => fmt(x.name, x.count)).join('') || '<span style="color:var(--text-muted)">No data yet</span>';

            document.getElementById('analytics-total').textContent = `Total tracked events: ${ad.total_events ?? 0}`;
        }
    } catch {}
}

document.getElementById('admin-refresh-btn').addEventListener('click', loadAdminUsers);

document.getElementById('admin-mock-import-btn').addEventListener('click', async () => {
    const btn = document.getElementById('admin-mock-import-btn');
    const resultEl = document.getElementById('admin-mock-import-result');
    resultEl.innerHTML = '';

    let questions;
    try {
        questions = JSON.parse(document.getElementById('admin-mock-import-textarea').value);
        if (!Array.isArray(questions)) throw new Error('not an array');
    } catch {
        resultEl.innerHTML = '<span style="color:#f87171">Invalid JSON — paste an array of question objects.</span>';
        return;
    }

    const auth = authLoad();
    if (!auth?.token) {
        resultEl.innerHTML = '<span style="color:#f87171">You must be signed in as an admin.</span>';
        return;
    }

    btn.disabled = true;
    btn.innerHTML = '<span class="loader"></span><span>Importing…</span>';
    try {
        const res = await fetch('/admin/mock-questions/bulk', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.token}` },
            body: JSON.stringify({ questions }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            resultEl.innerHTML = `<span style="color:#f87171">${_esc(data.detail || 'Import failed.')}</span>`;
            return;
        }
        resultEl.innerHTML =
            `<strong style="color:#34d399">${data.added} question${data.added !== 1 ? 's' : ''} added.</strong>` +
            (data.errors.length
                ? `<br><span style="color:#f87171">${data.errors.length} error${data.errors.length !== 1 ? 's' : ''}:</span>` +
                  `<ul style="margin:6px 0 0 18px">${data.errors.map(e => `<li>${_esc(e)}</li>`).join('')}</ul>`
                : '');
    } catch {
        resultEl.innerHTML = '<span style="color:#f87171">Network error — please try again.</span>';
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i data-lucide="upload"></i><span>Import Questions</span>';
        lucide.createIcons();
    }
});

async function adminToggleBan(userId) {
    const auth = authLoad();
    if (!auth) return;
    try {
        const res = await fetch(`/admin/users/${userId}/ban`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${auth.token}` },
        });
        if (!res.ok) throw new Error((await res.json()).detail || 'Request failed');
        loadAdminUsers();
    } catch (err) { alert('Error: ' + err.message); }
}

async function adminToggleSuspend(userId) {
    const auth = authLoad();
    if (!auth) return;
    try {
        const res = await fetch(`/admin/users/${userId}/suspend`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${auth.token}` },
        });
        if (!res.ok) throw new Error((await res.json()).detail || 'Request failed');
        loadAdminUsers();
    } catch (err) { alert('Error: ' + err.message); }
}

async function adminSetPassword(userId, userName) {
    const newPw = prompt(`Set new password for ${userName}:`);
    if (!newPw) return;
    const pwIssue = _passwordPolicyIssue(newPw);
    if (pwIssue) { alert(pwIssue); return; }
    const auth = authLoad();
    if (!auth) return;
    try {
        const res = await fetch(`/admin/users/${userId}/set-password`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${auth.token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ new_password: newPw }),
        });
        if (!res.ok) throw new Error((await res.json()).detail || 'Request failed');
        alert('Password updated successfully.');
    } catch (err) { alert('Error: ' + err.message); }
}

async function adminDeleteUser(userId, userEmail) {
    const confirmed = confirm(
        `Permanently delete ${userEmail}?\n\nThis cannot be undone — their account and activity history will be erased immediately.`
    );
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
    } catch (err) { alert('Error: ' + err.message); }
}

// ============================================================
// Initialize
// ============================================================
document.addEventListener('DOMContentLoaded', async () => {
    if (await _initSharedResultViewIfNeeded()) return;

    lucide.createIcons();
    loadSubjects();
    authUpdateUI();
    loadAcademicProfileFromServer();
    loadHomeOverview();
    const copyrightYearEl = document.getElementById('app-copyright-year');
    if (copyrightYearEl) copyrightYearEl.textContent = new Date().getFullYear();

    // Initialise UC supplementary data for default country
    const defaultCountry = document.getElementById('uc-country').value;
    updateUcCountryExtras(defaultCountry);

    // Auto-load dashboard data on first visit
    setTimeout(() => {
        renderDashboardFallback('4024');
    }, 500);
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

    function openChatPanel() {
        chatOpen = true;
        panel.style.display = 'flex';
        panel.style.flexDirection = 'column';
        iconOpen.style.display  = 'none';
        iconClose.style.display = '';
        _refreshChatAuth();
        lucide.createIcons();
        if (authLoad()) input.focus();
    }

    window.closeChatPanel = function () {
        chatOpen = false;
        panel.style.display = 'none';
        iconOpen.style.display  = '';
        iconClose.style.display = 'none';
    };

    fab.addEventListener('click', () => chatOpen ? closeChatPanel() : openChatPanel());

    function _refreshChatAuth() {
        const loggedIn = !!authLoad();
        authNote.style.display  = loggedIn ? 'none' : '';
        inputRow.style.display  = loggedIn ? '' : 'none';
        if (!loggedIn && messages.children.length === 0) {
            _appendMsg('assistant', 'Hello! Sign in to start chatting with Arrow AI about universities, subjects, and study abroad.');
        }
    }

    // Re-check auth state when user signs in/out
    const _origAuthUpdateUI = authUpdateUI;
    authUpdateUI = function () {
        _origAuthUpdateUI.apply(this, arguments);
        if (chatOpen) _refreshChatAuth();
    };

    clearBtn.addEventListener('click', () => {
        chatHistory = [];
        messages.innerHTML = '';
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

    function _appendMsg(role, text) {
        const div = document.createElement('div');
        div.className = `chat-msg ${role}`;
        if (role === 'assistant') {
            div.innerHTML = _mdToHtml(text);
        } else {
            div.textContent = text;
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

        _appendMsg('user', text);
        const thinkingEl = _appendMsg('thinking', 'Thinking…');

        try {
            const res = await fetch(`${API_BASE}/api/chat`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${auth.token}`,
                },
                body: JSON.stringify({ message: text, history: chatHistory }),
            });
            const data = await res.json().catch(() => ({}));
            const reply = data.reply || (data.detail ? `Error: ${data.detail}` : 'Sorry, something went wrong.');
            thinkingEl.remove();
            _appendMsg('assistant', reply);
            chatHistory.push({ role: 'user', content: text });
            chatHistory.push({ role: 'assistant', content: reply });
            if (chatHistory.length > 20) chatHistory = chatHistory.slice(-20);
            activityLog('chat_message', text.slice(0, 80));
        } catch (err) {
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
                _appendMsg('assistant', 'Hi! I\'m Arrow AI. Ask me about universities, subject choices, studying abroad, or anything academic.');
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
