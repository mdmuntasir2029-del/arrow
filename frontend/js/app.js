/* ============================================================
   Cambridge O Level Advisor — Frontend Application Logic
   ============================================================ */

const API_BASE = window.location.origin;

// ============================================================
// State Management
// ============================================================
const appState = {
    subjects: [],
    currentTab: 'home',
    wizardStep: 1,
    selectedHistoryFile: null,
    selectedDiagnosticFile: null,
    entryTrendChart: null,
    gradeDistChart: null,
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

    // Update header text — home tab has no header to keep the hero clean
    const titles = {
        home: ['', ''],
        dashboard: ['Subject Analytics', 'Year-on-year entry trends and grade distributions'],
        advisor: ['O Level Advisor', 'Build, audit, and optimize your O Level subject profile'],
        'al-advisor': ['A Level Advisor', 'Check HSC equivalence and match universities'],
        'uni-checker': ['University Checker', 'Enter your A Level grades and match universities worldwide'],
        diagnostics: ['Script Diagnostics', 'Upload handwritten exam scripts for keyword gap analysis'],
    };
    const [title, subtitle] = titles[tabName] || ['', ''];
    document.getElementById('page-title').textContent = title;
    document.getElementById('page-subtitle').textContent = subtitle;
    document.getElementById('page-header').style.display = (title === '') ? 'none' : '';

    // Load data when entering dashboard
    if (tabName === 'dashboard' && appState.subjects.length > 0) {
        loadDashboardStats();
    }

    // Pre-populate university checker rows; rebuild if subjects loaded after initial visit
    if (tabName === 'uni-checker') {
        const tbody  = document.getElementById('uc-grades-body');
        const alSubs = appState.subjects.filter(s => s.level === 'A');
        const firstSel = tbody.querySelector('.uc-code-sel');
        const rowsEmpty   = !tbody.children.length;
        const optsEmpty   = firstSel && firstSel.options.length <= 1 && alSubs.length > 0;
        if (rowsEmpty || optsEmpty) {
            tbody.innerHTML = '';
            addUcRow(); addUcRow(); addUcRow();
        }
    }

    // Reinitialize icons for new tab content
    lucide.createIcons();
}

// Bind sidebar buttons
document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

// ============================================================
// API Helpers
// ============================================================
async function apiFetch(endpoint, options = {}) {
    try {
        const res = await fetch(`${API_BASE}${endpoint}`, {
            headers: { 'Content-Type': 'application/json', ...options.headers },
            ...options,
        });
        if (!res.ok) throw new Error(`API error: ${res.status}`);
        return await res.json();
    } catch (err) {
        console.error(`API call failed: ${endpoint}`, err);
        return null;
    }
}

async function apiUpload(endpoint, file) {
    const formData = new FormData();
    formData.append('file', file);
    try {
        const res = await fetch(`${API_BASE}${endpoint}`, {
            method: 'POST',
            body: formData,
        });
        if (!res.ok) throw new Error(`Upload error: ${res.status}`);
        return await res.json();
    } catch (err) {
        console.error(`Upload failed: ${endpoint}`, err);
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
    select.innerHTML = '<option value="">All Subjects</option>';
    appState.subjects.forEach(s => {
        const opt = document.createElement('option');
        opt.value = s.code;
        opt.textContent = `${s.name} (${s.code})`;
        select.appendChild(opt);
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
    const totalEntries = latestYear.reduce((sum, s) => sum + s.entry_count, 0);
    const avgHighGrades = latestYear.reduce((sum, s) => sum + s.grade_a_star_pct + s.grade_a_pct, 0) / (latestYear.length || 1);
    const avgPassRate = latestYear.reduce((sum, s) => sum + s.pass_rate_pct, 0) / (latestYear.length || 1);

    document.getElementById('stat-entries').textContent = totalEntries.toLocaleString();
    document.getElementById('stat-high-grades').textContent = avgHighGrades.toFixed(1) + '%';
    document.getElementById('stat-pass-rate').textContent = avgPassRate.toFixed(1) + '%';

    // Compute year-on-year % change from entry counts
    const years = [...new Set(stats.map(s => s.year))].sort();
    const entryByYear = years.map(yr => stats.filter(s => s.year === yr).reduce((sum, s) => sum + s.entry_count, 0));
    const yoyLabels = years.slice(1);
    const yoyData   = yoyLabels.map((_, i) => {
        const prev = entryByYear[i], curr = entryByYear[i + 1];
        return prev === 0 ? 0 : +((curr - prev) / prev * 100).toFixed(1);
    });

    renderEntryTrendChart(yoyLabels, yoyData);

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

function renderDashboardFallback(subjectCode) {
    const allYears = [2020, 2021, 2022, 2023, 2024, 2025];
    const baseEntries = { '4024': 80000, '4037': 15000, '5054': 45000, '2210': 12000, '1123': 92000, '5070': 42000 };
    const base   = baseEntries[subjectCode] || 30000;
    const growth = subjectCode === '2210' ? 2200 : 800;
    const counts = allYears.map((_yr, i) => base + i * growth);

    document.getElementById('stat-entries').textContent = counts[counts.length - 1].toLocaleString();
    document.getElementById('stat-high-grades').textContent = '28.5%';
    document.getElementById('stat-pass-rate').textContent = '76.2%';

    const yoyLabels = allYears.slice(1);
    const yoyData   = yoyLabels.map((_, i) => {
        const prev = counts[i], curr = counts[i + 1];
        return prev === 0 ? 0 : +((curr - prev) / prev * 100).toFixed(1);
    });
    renderEntryTrendChart(yoyLabels, yoyData);
    renderGradeDistChart([12.5, 18.0, 20.0, 25.0, 15.0, 7.0]);
}

function renderEntryTrendChart(labels, yoyData) {
    const ctx = document.getElementById('entry-trend-chart').getContext('2d');
    if (appState.entryTrendChart) appState.entryTrendChart.destroy();

    const barColors  = yoyData.map(v => v >= 0 ? 'rgba(16,185,129,0.75)' : 'rgba(239,68,68,0.70)');
    const borderCols = yoyData.map(v => v >= 0 ? '#10b981' : '#ef4444');

    appState.entryTrendChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels,
            datasets: [{
                label: 'YoY Entry Change (%)',
                data: yoyData,
                backgroundColor: barColors,
                borderColor: borderCols,
                borderWidth: 1.5,
                borderRadius: 5,
                borderSkipped: false,
            }],
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: '#1e293b',
                    titleColor: '#f0f4ff',
                    bodyColor: '#94a3c0',
                    borderColor: 'rgba(99,102,241,0.3)',
                    borderWidth: 1,
                    cornerRadius: 8,
                    padding: 12,
                    callbacks: {
                        label: c => {
                            const v = c.parsed.y;
                            return (v >= 0 ? '+' : '') + v.toFixed(1) + '% vs prior year';
                        },
                    },
                },
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: '#64748b', font: { size: 12 } },
                },
                y: {
                    grid: { color: 'rgba(148,163,192,0.06)' },
                    ticks: {
                        color: '#64748b',
                        font: { size: 12 },
                        callback: v => (v >= 0 ? '+' : '') + v + '%',
                    },
                },
            },
        },
    });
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
                    'rgba(99, 102, 241, 0.85)',
                    'rgba(129, 140, 248, 0.75)',
                    'rgba(139, 92, 246, 0.7)',
                    'rgba(167, 139, 250, 0.65)',
                    'rgba(251, 191, 36, 0.6)',
                    'rgba(248, 113, 113, 0.55)',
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
                    backgroundColor: '#1e293b',
                    titleColor: '#f0f4ff',
                    bodyColor: '#94a3c0',
                    borderColor: 'rgba(99,102,241,0.3)',
                    borderWidth: 1,
                    cornerRadius: 8,
                    padding: 12,
                    callbacks: { label: ctx => ctx.parsed.y.toFixed(1) + '%' },
                },
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: '#94a3c0', font: { size: 13, weight: 600 } },
                },
                y: {
                    grid: { color: 'rgba(148,163,192,0.06)' },
                    ticks: { color: '#64748b', font: { size: 12 }, callback: v => v + '%' },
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
// Advisor: Populate Subject Checkboxes
// ============================================================
function populateAdvisorSubjects() {
    const coreContainer = document.getElementById('core-subjects-list');
    const electiveContainer = document.getElementById('elective-subjects-list');
    coreContainer.innerHTML = '';
    electiveContainer.innerHTML = '';

    const coreCodes = ['1123', '4024', '7094', '3204'];

    appState.subjects.forEach(s => {
        const isCore = coreCodes.includes(s.code);
        const container = isCore ? coreContainer : electiveContainer;
        const label = document.createElement('label');
        label.innerHTML = `
            <input type="checkbox" value="${s.code}" ${isCore ? 'checked' : ''}>
            <span>${s.name} (${s.code})</span>
        `;
        container.appendChild(label);
    });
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
        const mathGrade = payload.middle_school_history['Mathematics'] || payload.middle_school_history['Math D'] || '';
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

    // Equivalence (Bangladesh / Pakistan / Global)
    const country = payload.destination_country;
    let equiv;
    if (country === 'Bangladesh') {
        const missing = [];
        if (!codes.has('1123')) missing.push('English Language (1123)');
        if (!codes.has('4024')) missing.push('Mathematics D (4024)');
        if (!codes.has('7094') && !codes.has('3204')) missing.push('Bangladesh Studies (7094) or Bengali (3204)');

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
    } else if (country === 'Pakistan') {
        const missing = [];
        if (!codes.has('1123')) missing.push('English Language (1123)');
        if (!codes.has('4024')) missing.push('Mathematics D (4024)');
        if (!codes.has('2058')) missing.push('Islamiyat (2058)');
        if (!codes.has('2059')) missing.push('Pakistan Studies (2059)');
        if (!codes.has('3248')) missing.push('Urdu (3248)');
        
        equiv = {
            country: 'Pakistan (IBCC)',
            is_eligible: missing.length === 0 && selectedSubs.length >= 8,
            missing_mandatory: missing,
            mandatory_count_satisfied: selectedSubs.length,
            mandatory_count_required: 8,
            message: missing.length === 0 && selectedSubs.length >= 8
                ? 'Your subjects comply with Pakistan IBCC equivalence requirements.'
                : `Warning: Missing ${missing.join(', ')}. Requires ${8} subjects (you have ${selectedSubs.length}).`,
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

// ============================================================
// Render Recommendation Results
// ============================================================
function renderRecommendationResults(result) {
    const panel = document.getElementById('advisor-results-panel');
    panel.classList.add('visible');

    // Compatibility gauge
    const score = result.compatibility_score;
    document.getElementById('gauge-score-value').textContent = score.toFixed(0) + '%';
    document.getElementById('circle-progress').setAttribute('stroke-dasharray', `${score}, 100`);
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

async function handleTranscriptFile(file) {
    appState.selectedHistoryFile = file;
    const infoEl = document.getElementById('transcript-file-info');
    infoEl.textContent = `Uploading: ${file.name} — extracting grades...`;

    const result = await apiUpload('/api/parser/transcript', file);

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
// File Upload: Diagnostics
// ============================================================
const diagnosticDropzone = document.getElementById('diagnostic-dropzone');
const diagnosticFileInput = document.getElementById('diagnostic-file-input');

diagnosticDropzone.addEventListener('click', () => diagnosticFileInput.click());
diagnosticDropzone.addEventListener('dragover', e => { e.preventDefault(); diagnosticDropzone.classList.add('drag-over'); });
diagnosticDropzone.addEventListener('dragleave', () => diagnosticDropzone.classList.remove('drag-over'));
diagnosticDropzone.addEventListener('drop', e => {
    e.preventDefault();
    diagnosticDropzone.classList.remove('drag-over');
    if (e.dataTransfer.files.length) handleDiagnosticFile(e.dataTransfer.files[0]);
});
diagnosticFileInput.addEventListener('change', () => {
    if (diagnosticFileInput.files.length) handleDiagnosticFile(diagnosticFileInput.files[0]);
});

function handleDiagnosticFile(file) {
    appState.selectedDiagnosticFile = file;
    document.getElementById('diagnostic-file-info').textContent = `Selected: ${file.name}`;
}

document.getElementById('run-diagnostic-btn').addEventListener('click', async () => {
    const btn = document.getElementById('run-diagnostic-btn');

    if (!appState.selectedDiagnosticFile) {
        alert('Please upload a handwritten script image first.');
        return;
    }

    btn.innerHTML = '<span class="loader"></span> Analyzing Script...';
    btn.disabled = true;

    let result = await apiUpload('/api/parser/diagnostics', appState.selectedDiagnosticFile);

    // Fallback mock data
    if (!result) {
        result = {
            question_context: 'Physics 5054 (Light & Optics) — Explain why a swimming pool appears shallower than it actually is.',
            student_answer: 'Because the light bends when it goes out of the pool and into the air.',
            command_word: 'Explain',
            gap_type: 'Structural Keyword',
            explanation: 'The student demonstrates correct conceptual awareness (light refracts), but fails to meet Cambridge keyword requirements for an "Explain" response. A full-mark answer must reference: change in medium density, light speed variation, bending away from the normal, and formation of a virtual image.',
            remediation_tips: 'Practice structuring "Explain" answers by always stating the cause → mechanism → observable effect chain. For refraction, always reference refractive index change and normal line.',
        };
    }

    renderDiagnosticResults(result);

    btn.innerHTML = '<i data-lucide="sparkles"></i><span>Evaluate Exam Technique</span>';
    btn.disabled = false;
    lucide.createIcons();
});

function renderDiagnosticResults(result) {
    document.getElementById('diagnostic-placeholder').classList.add('hidden');
    document.getElementById('diagnostic-content').classList.remove('hidden');

    document.getElementById('diag-question').textContent = result.question_context;
    document.getElementById('diag-answer').textContent = `"${result.student_answer}"`;
    document.getElementById('diag-command').textContent = result.command_word;
    document.getElementById('diag-explanation').textContent = result.explanation;
    document.getElementById('diag-remediation').textContent = result.remediation_tips;

    const badge = document.getElementById('diag-gap-badge');
    badge.textContent = result.gap_type;
    if (result.gap_type === 'Conceptual') {
        badge.className = 'badge badge-danger';
    } else {
        badge.className = 'badge badge-warning';
    }
}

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
        label.innerHTML = `<input type="checkbox" value="${s.code}" ${isCore ? 'checked' : ''}><span>${s.name} (${s.code})</span>`;
        (isCore ? coreContainer : electiveContainer).appendChild(label);
    });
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
    const infoEl = document.getElementById('al-transcript-file-info');
    infoEl.textContent = `Uploading: ${file.name} — extracting grades...`;
    const result = await apiUpload('/api/parser/transcript', file);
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

    const score = result.compatibility_score;
    document.getElementById('al-gauge-score-value').textContent = score.toFixed(0) + '%';
    document.getElementById('al-circle-progress').setAttribute('stroke-dasharray', `${score}, 100`);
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

function renderUniversityGuide(guide) {
    const panel = document.getElementById('al-university-guide-panel');
    panel.style.display = '';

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
                <div class="uni-card-header">
                    <span class="uni-card-name">${uni.name}</span>
                    <span class="uni-card-program">${uni.program} &bull; ${uni.country}</span>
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
    diagnostics: ['Script Diagnostics', 'Upload handwritten exam scripts for Cambridge keyword gap analysis'],
};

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

    // UCAS score badge
    if (guide.total_ucas != null) {
        document.getElementById('uc-ucas-badge').style.display = '';
        document.getElementById('uc-ucas-total').textContent = guide.total_ucas;
    }

    document.getElementById('uc-strong-list').innerHTML = guide.strong_subjects.length
        ? guide.strong_subjects.map(s => `<li>&#10003; ${s}</li>`).join('')
        : '<li style="color:#64748b">No A*/A grades recorded</li>';
    document.getElementById('uc-weak-list').innerHTML = guide.weak_subjects.length
        ? guide.weak_subjects.map(s => `<li>&#9888; ${s}</li>`).join('')
        : '<li style="color:#64748b">No areas of concern</li>';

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
                    <div class="uni-card-header">
                        <span class="uni-card-name">${uni.name}</span>
                        <span class="uni-card-program">${uni.program} &bull; ${uni.country}</span>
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

    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    lucide.createIcons();
}

// ============================================================
// Initialize
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
    lucide.createIcons();
    loadSubjects();

    // Auto-load dashboard data on first visit
    setTimeout(() => {
        renderDashboardFallback('4024');
    }, 500);
});
