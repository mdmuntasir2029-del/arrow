/* ============================================================
   Arrow — the six advice tools: O Level and A Level Advisors, SSC and HSC Advisors, University Checker and
   Scholarship Finder, with Subject Detail and Profile's Grades overview. They're being redesigned, so the server
   loads this file only where they're on (<script data-verdict-tool> in index.html; never the live site, which
   answers 404 for it). It runs after app.js: everything it uses from there is already defined, and app.js reaches
   it only through the hooks in arrowAdviceTools at the end of this file.
   ============================================================ */

// ── The tools join app.js's lists, in the places they had there ──
(function () {
    const tabs = ['advisor', 'al-advisor', 'new-ssc-advisor', 'ssc-advisor', 'uni-checker', 'scholarships'];
    tabs.forEach(t => _VERDICT_TABS.add(t));
    // Adds entries to one of app.js's lists of pages and keeps that list in its original order.
    const inOrder = (obj, add, keys) => {
        const all = { ...obj, ...add };
        Object.keys(obj).forEach(k => delete obj[k]);
        [...keys, ...Object.keys(all)].forEach(k => { if (k in all && !(k in obj)) obj[k] = all[k]; });
    };
    inOrder(TAB_PATHS, {
        advisor: '/o-level-advisor',
        'al-advisor': '/a-level-advisor',
        'ssc-advisor': '/hsc-advisor',        // the tab ids predate the HSC/SSC renaming — paths follow the visible names
        'new-ssc-advisor': '/ssc-advisor',
        'uni-checker': '/university-checker',
        scholarships: '/scholarship-finder',
    }, ['home', 'dashboard', 'advisor', 'al-advisor', 'diagnostics', 'notes-quiz', 'past-papers', 'ssc-advisor', 'new-ssc-advisor', 'uni-checker', 'scholarships', 'mocktests', 'admin', 'profile', 'help']);
    tabs.forEach(t => { PATH_TABS[TAB_PATHS[t]] = t; });
    inOrder(TAB_NAMES, {
        advisor: 'O Level Advisor',
        'al-advisor': 'A Level Advisor',
        'uni-checker': 'University Checker',
        'ssc-advisor': 'HSC Advisor',
        'new-ssc-advisor': 'SSC Advisor',
        scholarships: 'Scholarship Finder',
    }, ['home', 'dashboard', 'advisor', 'al-advisor', 'uni-checker', 'diagnostics', 'notes-quiz', 'past-papers', 'ssc-advisor', 'new-ssc-advisor', 'scholarships', 'mocktests', 'admin', 'profile', 'help']);
    inOrder(TAB_SUBTITLES, {
        advisor: 'Check your O Level subject choice against the degree you want',
        'al-advisor': 'From your O Level results to the A Levels that suit you',
        'uni-checker': 'Your grades against real university entry requirements',
        'ssc-advisor': 'Your SSC GPA and the HSC streams and colleges it opens',
        'new-ssc-advisor': 'Your 8th grade results and the SSC stream that fits them',
        scholarships: 'Real international undergraduate scholarships, ranked by how well you fit',
    }, ['home', 'dashboard', 'advisor', 'al-advisor', 'uni-checker', 'diagnostics', 'notes-quiz', 'past-papers', 'ssc-advisor', 'new-ssc-advisor', 'scholarships', 'mocktests', 'admin', 'profile', 'help']);
    PROTECTED_TABS.push('uni-checker', 'scholarships');
    Object.assign(_PAGE_HELP_EXTRA, {
    'uni-checker': '<p><strong>UCAS points</strong> turn A Level grades into one number UK universities use: A* is 56, A 48, B 40, C 32, D 24, E 16. Arrow adds up yours and compares them with the grades a course asks for.</p>'
        + '<p><strong>Above their typical offer</strong>: your grades are comfortably above what the course asks for (never a guarantee). <strong>Match</strong>: you meet them. <strong>A little below</strong> or <strong>Well below their grades</strong> (more than two grades short in all): you take every subject they ask for, but a grade is under their minimum. <strong>Missing a subject</strong>: they ask for a subject you don\'t take.</p>',
    });
    _SEARCH_EXTRA.splice(1, 0,
    { label: 'Work out my SSC GPA', hint: 'HSC Advisor', tab: 'ssc-advisor', keys: 'gpa ssc result grade point', run: () => switchTab('ssc-advisor') },
    { label: 'Work out my Class 8 GPA', hint: 'SSC Advisor', tab: 'new-ssc-advisor', keys: 'gpa class 8 junior result grade point', run: () => switchTab('new-ssc-advisor') },
    { label: 'Check universities with my HSC GPA', hint: 'University Checker', tab: 'uni-checker', keys: 'gpa hsc combined university', run: () => { switchTab('uni-checker'); setTimeout(() => document.getElementById('btn-curric-national')?.click(), 0); } },
    );
    const shortcuts = { l: 'advisor', a: 'al-advisor', j: 'new-ssc-advisor', h: 'ssc-advisor', u: 'uni-checker', f: 'scholarships' };
    Object.assign(_SHORTCUT_TABS, shortcuts);
    Object.entries(shortcuts).forEach(([k, t]) => { _TAB_SHORTCUT[t] = k; });
    Object.assign(_NAV_SHORT, { advisor: 'O Level', 'al-advisor': 'A Level', 'new-ssc-advisor': 'SSC', 'ssc-advisor': 'HSC', 'uni-checker': 'Universities', scholarships: 'Scholarships' });
    document.querySelectorAll('.sidebar .nav-btn[data-tab]').forEach(b => { if (tabs.includes(b.dataset.tab)) b.dataset.short = _NAV_SHORT[b.dataset.tab]; });
    TOUR_STEPS.splice(TOUR_STEPS.findIndex(s => s[0] === 'dashboard') + 1, 0,
    ['advisor', 'O Level Advisor', 'Checks your O Level subjects against the degree you want and warns you when one is missing.'],
    ['al-advisor', 'A Level Advisor', 'From your O Level results to an A Level choice and the degrees it leads to.'],
    ['new-ssc-advisor', 'SSC Advisor', 'Your 8th grade results, your GPA and the SSC stream that suits them.'],
    ['ssc-advisor', 'HSC Advisor', 'Your SSC GPA and the HSC streams and colleges it opens.'],
    ['uni-checker', 'University Checker', 'Your A Level or HSC grades against real university entry requirements and QS ranks.'],
    ['scholarships', 'Scholarship Finder', 'Real scholarships ranked by how well you fit, with an email 14 days before each deadline.'],
    );
})();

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

document.querySelectorAll('[data-reopen]').forEach(btn => btn.addEventListener('click', () => {
    btn.dataset.reopen === 'scholarships' ? reopenScholarships() : reopenRecommendation();
}));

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

// Bangladesh students' results are GPAs: show the ones saved (8th grade, SSC, HSC) beside the other results.
function _renderOverviewGpa() {
    const card = document.getElementById('overview-card-gpa');
    if (!card) return;
    const rec = appState.academicProfile || [];
    const gpa = lv => { const r = _bdSavedResult(lv); return r === undefined ? null : r.gpa != null ? r.gpa.toFixed(2) : 'Fail'; };
    const rows = [['J', '8th grade'], ['S', 'SSC'], ['H', 'HSC']].map(([lv, name]) => [name, gpa(lv)]).filter(([, v]) => v);
    card.hidden = !rows.length;
    if (!rows.length) return;
    document.getElementById('overview-gpa-body').innerHTML =
        `<dl class="gpa-pairs">${rows.map(([n, v]) => `<div><dt>${n}</dt><dd>${v}</dd></div>`).join('')}</dl><p>Out of 5.00, from the grades you saved.</p>`;
    const btn = document.getElementById('overview-gpa-btn');
    const hasH = rows.some(([n]) => n === 'HSC'), hasS = rows.some(([n]) => n === 'SSC');
    btn.dataset.gotoTab = hasH || hasS ? 'uni-checker' : 'ssc-advisor';
    btn.textContent = hasH || hasS ? 'Check universities' : 'Open the HSC Advisor';
}

// Advisor results: "Why Arrow says this" sits under Workload, filling the left column instead of trailing the page.
['advisor-results-panel', 'al-advisor-results-panel'].forEach(id => {
    const panel = document.getElementById(id);
    const banner = panel?.querySelector(':scope > .explanation-banner');
    const left = panel?.querySelector('.results-left-pane');
    if (banner && left) left.appendChild(banner);
});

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

// ── Each tool's result leads to the next one in a student's path ──
document.addEventListener('click', e => {
    const b = e.target.closest('[data-next-tool]');
    if (!b) return;
    if (_verdictOff()) { switchTab('uni-checker'); return; }   // shows the "coming back soon" note
    const next = b.dataset.nextTool;
    if (next === 'uc-national') { switchTab('uni-checker'); setTimeout(() => document.getElementById('btn-curric-national').click(), 0); }
    else if (next === 'hsc') {
        switchTab('ssc-advisor');
        _focusPageTitle();
        // The HSC Advisor starts from the SSC stream the SSC Advisor recommended.
        const stream = document.querySelector('#jsc-stream-rec .bd-rec__name')?.textContent.trim();
        const pill = stream && document.querySelector(`#ssc-stream-pills .bd-stream-pill[data-stream="${stream}"]`);
        if (pill && !pill.classList.contains('active')) setTimeout(() => { pill.click(); _announce(`SSC stream set to ${stream}, as recommended.`); }, 0);
    }
    else if (next === 'scholarships') switchTab('scholarships');
    else if (next === 'uc') switchTab('uni-checker');
    else if (next === 'al') switchTab('al-advisor');
});

// ── Step-by-step tools (HSC Advisor, SSC Advisor, University Checker) ──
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
    _updateGradeCounts();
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
    'uc-ssc-gpa': () => {
        const v = parseFloat(document.getElementById('uc-hsc-ssc-gpa').value);
        const ok = !isNaN(v) && v >= 0 && v <= 5;
        if (!ok) { showFieldError('uc-hsc-ssc-gpa', 'Enter your SSC GPA, from 0.00 to 5.00.'); document.getElementById('uc-hsc-ssc-gpa').focus(); }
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

document.getElementById('add-history-row-btn')?.addEventListener('click', () => addHistoryRow());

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

// Bangladesh grade tables (8th grade, SSC, HSC) list fixed subject names: fill each row's grade from the
// saved profile, and save the table back when the student calculates. Empty selects only, so a table the
// student is part-way through is never overwritten.
const _BD_TABLES = { J: 'jsc-grade-body', S: 'ssc-grade-body', H: 'uc-hsc-grade-body' };

function _hydrateBdTable(level) {
    const tbody = document.getElementById(_BD_TABLES[level]);
    const saved = (appState.academicProfile || []).filter(r => r.level === level);
    if (!tbody || !saved.length) return;
    const byName = Object.fromEntries(saved.map(r => [_bdName(r.subject_name), r.grade]));
    tbody.querySelectorAll('tr').forEach(row => {
        const sel = row.querySelector('select');
        const grade = byName[_bdName(row.cells[0]?.textContent || '')];
        if (sel && (!sel.value || sel.value === '-') && grade && [...sel.options].some(o => o.value === grade)) sel.value = grade;
    });
    if (level === 'S') {   // the HSC tool also asks for the SSC GPA: work it out from the saved SSC grades
        const gpaInput = document.getElementById('uc-hsc-ssc-gpa');
        const r = _bdSavedResult('S');
        if (gpaInput && !gpaInput.value && r?.gpa) gpaInput.value = r.gpa.toFixed(2);
    }
}

function _hydrateAllBdTables() { ['J', 'S', 'H'].forEach(_hydrateBdTable); }

function _saveBdTable(level) {
    const records = [];
    document.querySelectorAll(`#${_BD_TABLES[level]} tr`).forEach(row => {
        const sel = row.querySelector('select');
        const name = (row.cells[0]?.textContent || '').trim();
        if (sel && sel.value && sel.value !== '-' && name) records.push({ level, subject_name: name, grade: sel.value });
    });
    const fourth = document.querySelector(`#${_BD_TABLES[level]} .bd-fourth input:checked`);
    try { if (fourth) localStorage.setItem(_BD_FOURTH_KEY(level), fourth.value); } catch (e) {}
    if (records.length) persistAcademicProfile(level, records);
}

// ── Result-sheet upload for the Bangladesh tables (SSC Advisor: 8th grade sheet; HSC Advisor: SSC sheet) ──
// The parser runs in its Bangladesh mode (scale=bd) so A+ and A- come back as printed, then each table row takes
// the grade of the subject that matches its name. A row names alternatives ("History / Geography"), and a few
// subjects go by more than one name on a sheet, so names are compared loosely.
const _BD_SUBJECT_ALIASES = {
    'additional mathematics': 'higher mathematics', 'math': 'mathematics', 'maths': 'mathematics',
    'general mathematics': 'mathematics', 'religion and moral education': 'religious studies',
    'religion': 'religious studies', 'islam and moral education': 'religious studies',
    'bgs': 'bangladesh and global studies', 'english language': 'english', 'bangla language': 'bangla',
    'information and communication technology': 'ict', 'physical education and health': 'physical education',
    'civics': 'political science', 'fine arts': 'arts and crafts', 'civics and citizenship': 'political science',
    'civics and good governance': 'political science', 'religious studies': 'religious studies',
    'islamic studies': 'religious studies', 'hindu religion studies': 'religious studies',
    'finance banking and insurance': 'finance and banking', 'business organisation and management': 'business organisation and management',
    'commerce': 'business studies',
};

function _bdName(n) {
    const k = String(n).toLowerCase().replace(/&/g, ' and ').replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    return _BD_SUBJECT_ALIASES[k] || k;
}

function _fillBdTableFromSheet(tbodyId, parsed) {
    const sheet = Object.entries(parsed || {}).map(([name, grade]) => ({ key: _bdName(name), grade, used: false }));
    const rows = [...document.querySelectorAll(`#${tbodyId} tr`)];
    let filled = 0;
    const pass = (test) => rows.forEach(row => {
        const sel = row.querySelector('select');
        if (!sel || row.dataset.sheetFilled) return;
        const alts = (row.cells[0]?.textContent || '').split(/\/|\(|\)/).map(_bdName).filter(Boolean);
        const hit = sheet.find(e => !e.used && alts.some(a => test(a, e.key)) && [...sel.options].some(o => o.value === e.grade));
        if (!hit) return;
        hit.used = true;
        sel.value = hit.grade;
        row.dataset.sheetFilled = '1';
        filled++;
    });
    rows.forEach(r => delete r.dataset.sheetFilled);
    pass((a, k) => a === k);
    pass((a, k) => a.length > 3 && k.length > 3 && (a.includes(k) || k.includes(a)));
    rows.forEach(r => delete r.dataset.sheetFilled);
    return { filled, total: rows.length };
}

function _wireBdSheetUpload(prefix, tbodyId) {
    const zone = document.getElementById(`${prefix}-dropzone`);
    const input = document.getElementById(`${prefix}-file-input`);
    const info = document.getElementById(`${prefix}-file-info`);
    if (!zone || !input) return;
    async function handle(file) {
        if (!file || _rejectIfTooLarge(file)) return;
        if (!authLoad()?.token) { showFieldError(zone, 'Sign in to read a result sheet. You can still choose the grades yourself.'); return; }
        info.textContent = `Reading ${file.name}…`;
        zone.classList.add('is-busy');
        const result = await apiUpload('/api/parser/transcript', file, { scale: 'bd' }, true);
        zone.classList.remove('is-busy');
        input.value = '';
        if (!result) { info.textContent = ''; return; }   // apiUpload has already said what went wrong
        if (result.ocr_fallback || !result.parsed_subjects || !Object.keys(result.parsed_subjects).length) {
            info.textContent = `Arrow couldn't read grades from ${file.name}. Choose them below instead.`;
            return;
        }
        activityLog('transcript_upload', file.name);
        const { filled, total } = _fillBdTableFromSheet(tbodyId, result.parsed_subjects);
        _updateGradeCounts();
        info.textContent = filled === total
            ? `Filled all ${total} subjects from ${file.name}. Check them before you calculate.`
            : `Filled ${filled} of ${total} subjects from ${file.name}. Choose the rest below.`;
        const firstEmpty = [...document.querySelectorAll(`#${tbodyId} select`)].find(s => !s.value);
        firstEmpty?.focus();
    }
    zone.addEventListener('click', e => { if (e.target !== input) input.click(); });
    zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('drag-over'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
    zone.addEventListener('drop', e => { e.preventDefault(); zone.classList.remove('drag-over'); handle(e.dataTransfer.files[0]); });
    input.addEventListener('change', () => handle(input.files[0]));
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

function _fillGradeTable(table, entries) {
    const tbody = table.tBodies[0];
    const unplaced = [];
    let filled = 0;
    if (table.classList.contains('bd-grade-table')) {
        const map = {};
        entries.forEach(e => { map[e.subject] = e.grade; });
        filled = _fillBdTableFromSheet(tbody.id, map).filled;
        if (filled < entries.length) unplaced.push(`${entries.length - filled} line${entries.length - filled === 1 ? '' : 's'}`);
    } else if (tbody.id === 'uc-grades-body') {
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
    _updateGradeCounts();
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
    if (!coreContainer || !electiveContainer) return;   // the O Level Advisor isn't in the live site's page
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
document.getElementById('generate-recommendation-btn')?.addEventListener('click', async () => {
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

transcriptDropzone?.addEventListener('click', () => transcriptFileInput.click());

transcriptDropzone?.addEventListener('dragover', e => { e.preventDefault(); transcriptDropzone.classList.add('drag-over'); });

transcriptDropzone?.addEventListener('dragleave', () => transcriptDropzone.classList.remove('drag-over'));

transcriptDropzone?.addEventListener('drop', e => {
    e.preventDefault();
    transcriptDropzone.classList.remove('drag-over');
    if (e.dataTransfer.files.length) handleTranscriptFile(e.dataTransfer.files[0]);
});

transcriptFileInput?.addEventListener('change', () => {
    if (transcriptFileInput.files.length) handleTranscriptFile(transcriptFileInput.files[0]);
});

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
document.getElementById('al-adv-career')?.addEventListener('change', () => {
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

document.getElementById('al-add-history-row-btn')?.addEventListener('click', () => addAlHistoryRow());

// ── AL transcript upload ──
const alTranscriptDropzone  = document.getElementById('al-transcript-dropzone');

const alTranscriptFileInput = document.getElementById('al-transcript-file-input');

alTranscriptDropzone?.addEventListener('click', () => alTranscriptFileInput.click());

alTranscriptDropzone?.addEventListener('dragover', e => { e.preventDefault(); alTranscriptDropzone.classList.add('drag-over'); });

alTranscriptDropzone?.addEventListener('dragleave', () => alTranscriptDropzone.classList.remove('drag-over'));

alTranscriptDropzone?.addEventListener('drop', e => { e.preventDefault(); alTranscriptDropzone.classList.remove('drag-over'); if (e.dataTransfer.files.length) handleAlTranscriptFile(e.dataTransfer.files[0]); });

alTranscriptFileInput?.addEventListener('change', () => { if (alTranscriptFileInput.files.length) handleAlTranscriptFile(alTranscriptFileInput.files[0]); });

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
document.getElementById('al-generate-btn')?.addEventListener('click', async () => {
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

document.getElementById('qs-country-filter-input')?.addEventListener('input', e => {
    const term = e.target.value.trim().toLowerCase();
    renderQsCountryGrid(qsDirState.countries.filter(c => c.country.toLowerCase().includes(term)), !!term);
});

document.getElementById('qs-country-more')?.addEventListener('click', () => {
    _qsCountriesExpanded = !_qsCountriesExpanded;
    renderQsCountryGrid(qsDirState.countries);
});

document.getElementById('qs-country-grid')?.addEventListener('click', e => {
    const chip = e.target.closest('.qs-country-chip');
    if (chip) selectQsCountry(chip.dataset.country);
});

document.getElementById('qs-all-countries-btn')?.addEventListener('click', () => selectQsCountry(QS_ALL_COUNTRIES));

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

document.getElementById('qs-results-search-input')?.addEventListener('input', e => {
    const term = e.target.value.trim().toLowerCase();
    renderQsResultsTable(qsDirState.universities.filter(u => u.name.toLowerCase().includes(term)));
});

document.getElementById('qs-back-btn')?.addEventListener('click', () => {
    qsDirState.selectedCountry = null;
    document.getElementById('qs-results-view').style.display = 'none';
    document.getElementById('qs-country-view').style.display = '';
    document.getElementById('qs-global-search-input').value = '';
    document.getElementById('qs-global-search-results').style.display = 'none';
    document.getElementById('qs-country-browse').style.display = '';
});

// ── Global name search (independent of country browsing) ─────────────────────
let _qsGlobalSearchTimer = null;

document.getElementById('qs-global-search-input')?.addEventListener('input', e => {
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

document.getElementById('uc-add-row-btn')?.addEventListener('click', () => addUcRow());

document.getElementById('uc-check-btn')?.addEventListener('click', async () => {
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

// Academic strength from the saved grades, best evidence first: A Level, O Level, then HSC, SSC, 8th grade GPA.
function _tierFromSavedGrades() {
    const recs = appState.academicProfile || [];
    const of = lv => recs.filter(r => r.level === lv);
    for (const [lv, label] of [['A', 'A Level'], ['O', 'O Level']]) {
        const rows = of(lv);
        const tier = rows.length && _tierFromGrades(Object.fromEntries(rows.map(r => [r.subject_name, r.grade])));
        if (tier) return { tier, phrase: `saved ${label} grades` };
    }
    for (const [lv, label] of [['H', 'HSC'], ['S', 'SSC'], ['J', '8th grade']]) {
        const rows = of(lv);
        if (!rows.length) continue;
        const gpa = _bdSavedResult(lv)?.gpa;
        if (gpa == null) continue;
        const tier = gpa >= 5 ? 'Exceptional (A*/A across the board)' : gpa >= 4.5 ? 'Strong (mostly A/B)'
            : gpa >= 3.5 ? 'Solid (mostly B/C)' : 'Developing (C and below)';
        return { tier, phrase: `saved ${label} grades (GPA ${gpa.toFixed(2)})` };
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

document.getElementById('find-scholarships-btn')?.addEventListener('click', async () => {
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

const SSC_GRADE_POINTS = { 'A+': 5.0, 'A': 4.0, 'A-': 3.5, 'B': 3.0, 'C': 2.0, 'D': 1.0, 'F': 0.0 };

// Subject names as NCTB lists them (2026). Each group: subjects most of that group take (a grade needed) and
// others a student may have taken (start as "Didn't take"). Physical Education and Career Education are
// school-assessed and not part of the board GPA, so they aren't listed.
const SSC_SUBJECTS = {
    compulsory: ['Bangla', 'English', 'Mathematics', 'Information and Communication Technology', 'Religion and Moral Education'],
    Science:            { core: ['Bangladesh and Global Studies'], main: ['Physics', 'Chemistry', 'Biology', 'Higher Mathematics'], extra: ['Agriculture Studies', 'Home Science'] },
    'Business Studies': { core: ['Science'], main: ['Accounting', 'Finance and Banking', 'Business Entrepreneurship'], extra: ['Agriculture Studies', 'Home Science', 'Higher Mathematics'] },
    Humanities:         { core: ['Science'], main: ['Geography and Environment', 'Economics', 'Civics and Citizenship', 'History of Bangladesh and World Civilization'], extra: ['Agriculture Studies', 'Home Science'] },
};

const HSC_SUBJECTS = {
    compulsory: ['Bangla', 'English', 'Information and Communication Technology'],
    Science:            { main: ['Physics', 'Chemistry', 'Higher Mathematics', 'Biology'], extra: ['Statistics', 'Psychology', 'Geography'] },
    'Business Studies': { main: ['Accounting', 'Business Organisation and Management', 'Finance, Banking and Insurance', 'Production Management and Marketing'], extra: ['Economics', 'Statistics', 'Geography'] },
    Humanities:         { main: [], extra: ['Economics', 'Civics and Good Governance', 'History', 'Islamic History and Culture', 'Geography', 'Logic', 'Sociology', 'Social Work', 'Psychology'] },
};

// ── Bangladesh results, by the education boards' rules ──
// Grade points A+ 5, A 4, A- 3.5, B 3, C 2, D 1, F 0. An F in any subject that counts is a fail, with no GPA.
// The 4th (optional) subject adds only its points above 2; the GPA is the total over the other subjects, at most 5.00.
const _BD_FOURTH_KEY = level => `arrow_bd_fourth_${level}`;

function _bdResult(rows, fourth) {
    const counted = rows.filter(r => r.grade && r.grade !== '-');
    const main = counted.filter(r => r.subj !== fourth);
    const opt = fourth ? counted.find(r => r.subj === fourth) : null;
    const failed = main.filter(r => r.grade === 'F').map(r => r.subj);
    if (!main.length || failed.length) return { failed, gpa: null };
    const total = main.reduce((s, r) => s + (SSC_GRADE_POINTS[r.grade] || 0), 0) + Math.max(0, (opt ? SSC_GRADE_POINTS[opt.grade] || 0 : 0) - 2);
    return { failed, gpa: Math.min(5, Math.floor(Math.round(total / main.length * 1e6) / 1e4) / 100) };
}

// A saved level's result (8th grade J, SSC S, HSC H), with the 4th subject the student marked; undefined if none saved.
function _bdSavedResult(level) {
    const rec = (appState.academicProfile || []).filter(r => r.level === level && r.grade && r.grade !== '-');
    if (!rec.length) return undefined;
    let fourth = null;
    try { fourth = localStorage.getItem(_BD_FOURTH_KEY(level)); } catch (e) {}
    return _bdResult(rec.map(r => ({ subj: r.subject_name, grade: r.grade })), fourth);
}

// The rows of a Bangladesh grade table and the 4th subject ticked in it.
function _bdTableRows(tbodyId) {
    const rows = [...document.querySelectorAll(`#${tbodyId} tr`)].filter(tr => tr.querySelector('select'))
        .map(tr => ({ subj: tr.cells[0].textContent.trim(), grade: tr.querySelector('select').value }));
    const fourth = document.querySelector(`#${tbodyId} input[type="radio"]:checked`)?.value || null;
    return { rows, fourth };
}

// Table rows: compulsory subjects, the group's main subjects, then others (starting as "Didn't take"); for SSC and
// HSC a last column marks the 4th subject.
function _bdTableHtml(level, compulsory, group, withFourth = true) {
    let saved = null;
    try { saved = localStorage.getItem(_BD_FOURTH_KEY(level)); } catch (e) {}
    const name = `bd-fourth-${level}`;
    const radio = s => withFourth ? `<td class="bd-fourth"><input type="radio" name="${name}" value="${_esc(s)}" aria-label="${_esc(s)} is my 4th subject"${saved === s ? ' checked' : ''}></td>` : '';
    const row = (s, opt) => `<tr><td>${_esc(s)}</td><td>${buildGradeSelect(s, opt)}</td>${withFourth ? (opt === null ? '<td></td>' : radio(s)) : ''}</tr>`;
    return [...compulsory, ...(group?.core || [])].map(s => row(s, null)).join('')
        + (group?.main || []).map(s => row(s, false)).join('')
        + (group?.extra || []).map(s => row(s, true)).join('')
        + (withFourth ? `<tr class="bd-fourth-none"><td colspan="2">No 4th subject</td><td class="bd-fourth"><input type="radio" name="${name}" value="" aria-label="I have no 4th subject"${saved === '' ? ' checked' : ''}></td></tr>` : '');
}

// Before working out a result: every grade chosen, three or more group subjects, and the 4th subject marked.
function _bdTableProblem(tbodyId, btnId, { groupMin = 3, needFourth = true } = {}) {
    if (_gradesMissing(tbodyId, btnId)) return true;
    const groupRows = [...document.querySelectorAll(`#${tbodyId} tr`)].filter(tr => tr.querySelector('.bd-fourth input'));
    const taken = groupRows.filter(tr => { const v = tr.querySelector('select')?.value; return v && v !== '-'; });
    if (groupRows.length && taken.length < groupMin) {
        showFieldError(btnId, `Choose grades for your group subjects: Arrow needs at least ${groupMin}. Mark the others "Didn't take".`);
        return true;
    }
    if (needFourth && groupRows.length && !document.querySelector(`#${tbodyId} .bd-fourth input:checked`)) {
        showFieldError(btnId, 'Mark your 4th (optional) subject in the last column, or "No 4th subject".');
        document.querySelector(`#${tbodyId} .bd-fourth input`)?.focus();
        return true;
    }
    const fourth = document.querySelector(`#${tbodyId} .bd-fourth input:checked`)?.value;
    if (fourth && [...document.querySelectorAll(`#${tbodyId} tr`)].some(tr => tr.cells[0]?.textContent.trim() === fourth && tr.querySelector('select')?.value === '-')) {
        showFieldError(btnId, `You marked ${fourth} as your 4th subject but chose "Didn't take" for it.`);
        return true;
    }
    return false;
}

// What a fail means, and what to do next.
function _bdFailHtml(failed, exam) {
    return `<p class="bd-fail__head">An F in ${_esc(failed.join(' and '))} means the board gives no ${exam} GPA: the result is a fail.</p>
        <p class="bd-fail__next">You can apply for your script to be re-checked when results come out, or sit ${exam} again the next year. A pass is needed for ${exam === 'SSC' ? 'Class XI admission' : 'university admission'}.</p>`;
}

function gradeClass(g) {
    return { 'A+':'aplus','A':'a','A-':'aminus','B':'b','C':'c','D':'d','F':'f' }[g] || 'f';
}

// Grades start empty: a table that defaulted to A+ gave a perfect GPA to anyone who pressed Calculate.
// optional: null for a compulsory subject, false for a group subject (may be "Didn't take"), true for one that
// starts as "Didn't take".
function buildGradeSelect(name, optional = null) {
    const opts = ['A+','A','A-','B','C','D','F'].map(g => `<option value="${g}">${g}</option>`).join('');
    const skip = optional === null ? '' : `<option value="-"${optional ? ' selected' : ''}>Didn't take</option>`;
    return `<select name="${_esc(name)}" aria-label="Grade for ${_esc(name)}"><option value="">Choose</option>${opts}${skip}</select>`;
}

// A running count under each Bangladesh grade table ("8 of 11 chosen"), so a gap shows before the button is pressed.
const _BD_COUNT_TABLES = ['ssc-grade-body', 'jsc-grade-body', 'uc-hsc-grade-body'];

function _updateGradeCounts() {
    _BD_COUNT_TABLES.forEach(id => {
        const tbody = document.getElementById(id);
        if (!tbody) return;
        const wrap = tbody.closest('.bd-grade-table-wrap');
        let out = wrap.nextElementSibling?.classList.contains('bd-grade-count') ? wrap.nextElementSibling : null;
        if (!out) {
            out = Object.assign(document.createElement('p'), { className: 'bd-grade-count' });
            out.setAttribute('aria-live', 'polite');
            wrap.after(out);
        }
        const sels = [...tbody.querySelectorAll('select')], done = sels.filter(s => s.value).length;
        out.textContent = sels.length ? (done === sels.length ? `All ${sels.length} grades chosen.` : `${done} of ${sels.length} grades chosen.`) : '';
        out.classList.toggle('is-complete', sels.length > 0 && done === sels.length);
    });
}

document.addEventListener('change', e => { if (e.target.closest?.('.bd-grade-table')) _updateGradeCounts(); });

// True (and says so next to the button) when some subject in the table has no grade yet.
function _gradesMissing(tbodyId, btnId) {
    const empty = [...document.querySelectorAll(`#${tbodyId} select`)].filter(s => !s.value);
    if (!empty.length) return false;
    // Mark each empty row (border and aria-invalid) so the message points somewhere; a choice clears its mark.
    empty.forEach(sel => {
        sel.setAttribute('aria-invalid', 'true');
        sel.addEventListener('change', () => sel.removeAttribute('aria-invalid'), { once: true });
    });
    showFieldError(btnId, `Choose a grade for every subject. ${empty.length === 1 ? '1 is' : `${empty.length} are`} still empty, marked in the table.`);
    empty[0].focus();
    empty[0].scrollIntoView({ block: 'center', behavior: _smooth() });
    return true;
}

// Both Bangladesh advisors end the same way: the recommended stream with its reason, then every stream ranked by
// the same scores, worded calmly (fit is advice, not a grade). streams: [{ name, score, desc }], best first.
function _renderStreamResult(recId, listId, streams, reasons, note) {
    const top = streams[0].name;
    document.getElementById(recId).innerHTML = `<p class="bd-rec__name">${top}</p><p class="bd-rec__why">${reasons[top]}</p>${note ? `<p class="bd-rec__note">${note}</p>` : ''}`;
    document.getElementById(listId).innerHTML = streams.map((s, i) =>
        `<div class="bd-uni-item">
            <div class="bd-uni-header">
                <span class="bd-uni-name">${s.name}</span>
                <span class="bd-uni-badge ${i === 0 || s.score === streams[0].score ? 'bd-uni-eligible' : 'bd-uni-maybe'}">${i === 0 ? 'Best fit' : s.score === streams[0].score ? 'Equally good fit' : s.score >= streams[0].score - 0.5 ? 'Also a good fit' : 'Possible'}</span>
            </div>
            <div class="bd-uni-note">${s.desc} · your related grades average ${s.score.toFixed(1)} out of 5</div>
         </div>`).join('');
}

const _STREAM_ORDER = { Science: 0, 'Business Studies': 1, Humanities: 2 };

// Best score first; on a tie, the group the student already takes, then the one that keeps more doors open.
const _rankStreams = (list, own) => list.sort((a, b) => ((b.rank ?? b.score) - (a.rank ?? a.score)) || ((b.name === own) - (a.name === own)) || (_STREAM_ORDER[a.name] - _STREAM_ORDER[b.name]));

// The Bangladesh admission data (colleges, universities), checked against official notices; loaded once.
let _bdAdmissionsP = null;

function _bdAdmissions() {
    return (_bdAdmissionsP ||= fetch(`${API_BASE}/api/bd/admissions`).then(r => r.ok ? r.json() : null).catch(() => { _bdAdmissionsP = null; return null; }));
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
    if (!tbody) return;
    tbody.innerHTML = _bdTableHtml('S', SSC_SUBJECTS.compulsory, SSC_SUBJECTS[sscStream]);
    _hydrateBdTable('S');
}

document.getElementById('ssc-calculate-btn')?.addEventListener('click', () => {
    if (_bdTableProblem('ssc-grade-body', 'ssc-calculate-btn')) return;
    const { rows, fourth } = _bdTableRows('ssc-grade-body');
    const result = _bdResult(rows, fourth);
    _saveBdTable('S');
    renderSSCResults(result, rows.filter(r => r.grade !== '-'));
});

function renderSSCResults(result, subjectGrades) {
    const gpa = result.gpa;
    document.getElementById('ssc-results-panel').style.display = '';
    document.getElementById('ssc-gpa-value').textContent = gpa == null ? 'Fail' : gpa.toFixed(2);
    document.getElementById('ssc-gpa-bar').style.width = gpa == null ? '0%' : ((gpa / 5) * 100) + '%';
    document.getElementById('ssc-gpa-verdict').innerHTML = gpa == null ? _bdFailHtml(result.failed, 'SSC')
        : `${gpa >= 5 ? 'The highest GPA possible. ' : ''}Class XI places are given by SSC GPA through the national online admission, with no test. Each college publishes its own minimum: see below.`;

    // Your grades, best first (folded away: the student just typed them)
    const breakdown = document.getElementById('ssc-subject-breakdown');
    breakdown.innerHTML = [...subjectGrades].sort((a, b) => (SSC_GRADE_POINTS[b.grade] || 0) - (SSC_GRADE_POINTS[a.grade] || 0)).map(({ subj, grade }) =>
        `<div class="bd-subject-row">
            <span class="bd-subject-name">${subj}</span>
            <span class="bd-subject-grade grade-badge-${gradeClass(grade)}">${grade}</span>
         </div>`
    ).join('');

    // HSC group: each scored on three SSC subjects it builds on (two set ones and the best related one), so no group
    // is judged on fewer subjects than another. Under the Class XI policy, only SSC Science students may take HSC
    // Science; Humanities and Business Studies students choose between those two.
    const pts = {};
    subjectGrades.forEach(({ subj, grade }) => { pts[subj] = SSC_GRADE_POINTS[grade] ?? null; });
    const three = (fixed, related) => {
        const best = related.map(n => pts[n]).filter(x => x != null).sort((a, b) => b - a)[0];
        const v = [...fixed.map(n => pts[n]).filter(x => x != null), ...(best != null ? [best] : [])];
        return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
    };
    // Only subjects each group really builds on count (Higher Mathematics is Science's, not Business Studies').
    // The student's own group comes first while its subjects average B (3.0) or better: other groups are scored
    // partly on general subjects (Mathematics, English), so they can't fairly outrank a sound record in the
    // student's own group. Below that, the strongest group leads.
    const streams = _rankStreams([
        ...(sscStream === 'Science' ? [{ name: 'Science', score: three(['Physics', 'Chemistry'], ['Higher Mathematics', 'Biology', 'Mathematics']), desc: 'Engineering, Medicine, Computer Science' }] : []),
        { name: 'Business Studies', score: three(['Mathematics', 'English'], ['Accounting', 'Finance and Banking', 'Business Entrepreneurship']), desc: 'Business, Accounting, Finance, Economics' },
        { name: 'Humanities', score: three(['Bangla', 'English'], ['Civics and Citizenship', 'History of Bangladesh and World Civilization', 'Geography and Environment', 'Economics', 'Bangladesh and Global Studies']), desc: 'Law, social sciences, History, Political Science' },
    ].filter(x => x.score > 0).map(x => ({ ...x, rank: x.score + (x.name !== sscStream ? 0 : x.score >= 3 ? 10 : 0.5) })), sscStream);
    const HSC_REASONS = {
        Science: 'HSC Science builds on your Physics, Chemistry and Mathematics grades. It leads to BUET, the medical colleges, Computer Science and research, and keeps most other degrees open.',
        'Business Studies': 'Your Mathematics, English and business-subject grades suit HSC Business Studies: Accounting, Finance and Business, and the IBA and other business programmes after HSC.',
        Humanities: 'HSC Humanities builds on your Bangla, English and social-studies grades. It leads to Law, the social sciences, History and teaching.',
    };
    const top = streams[0]?.name;
    const note = sscStream !== 'Science'
        ? `You took ${sscStream} for SSC, so you can choose Humanities or Business Studies for HSC; the Class XI admission policy keeps HSC Science for SSC Science students.`
        : top && top !== sscStream ? 'You took Science for SSC, so you can choose any HSC group.' : top ? `It's the group you took for SSC, so the subjects carry straight on.` : '';
    if (streams.length) _renderStreamResult('ssc-stream-recommendation', 'ssc-stream-comparison', streams, HSC_REASONS, note);

    // Colleges: each one's own published minimum for this SSC group (2026-27 notices), from /api/bd/admissions.
    _wizGo('#tab-ssc-advisor', 3);
    _renderCollegeList(result, sscStream);
}

async function _renderCollegeList(result, group) {
    const elig = document.getElementById('ssc-eligibility-list');
    const gpa = result.gpa;
    if (gpa == null) { elig.innerHTML = '<p class="bd-elig-note">Class XI admission needs an SSC pass, so no college minimum applies yet.</p>'; return; }
    const data = await _bdAdmissions();
    if (!data) { elig.innerHTML = '<p class="bd-elig-note">The college list couldn\'t load. Check your connection and try again.</p>'; return; }
    const minFor = c => { const k = Object.keys(c.groups || {}).find(k => k.startsWith(group)); return k ? c.groups[k] : undefined; };
    const items = data.colleges.map(c => {
        const min = minFor(c);
        const status = min == null ? 'elig-maybe' : gpa >= min ? 'elig-yes' : 'elig-no';
        const others = group === 'Science' && min != null && gpa < min
            ? Object.entries(c.groups || {}).filter(([k, v]) => !k.startsWith('Science') && v != null && gpa >= v).map(([k, v]) => `${k} (${v.toFixed(2)})`) : [];
        const label = c.verdict !== 'verified' ? 'Not confirmed for this year'
            : min === undefined ? `No ${group} places` : min == null ? 'Sets its own minimum' : gpa >= min ? `You meet its ${min.toFixed(2)} minimum`
            : `Its ${group} minimum is ${min.toFixed(2)}${others.length ? `; you meet its ${others.join(' and ')} minimum` : ''}`;
        return { name: c.name, note: `${c.note} <a href="${_esc(c.source_url)}" target="_blank" rel="noopener noreferrer">${c.verdict === 'verified' ? `Its ${_esc(c.session || '')} notice` : 'Its page'}<span class="sr-only"> (opens in a new tab)</span></a>`, status, label };
    });
    elig.innerHTML = `<p class="bd-elig-note">${_esc(data.policy.how_selected_short)} <a href="${_esc(data.policy.source_url)}" target="_blank" rel="noopener noreferrer">The Class XI admission policy<span class="sr-only"> (opens in a new tab)</span></a></p>` + items.map(item =>
        `<div class="bd-eligibility-item">
            <div class="bd-elig-info">
                <div class="bd-elig-name">${item.name}</div>
                <div class="bd-elig-note">${item.note}</div>
            </div>
            <span class="bd-elig-status ${item.status}">${item.label}</span>
         </div>`
    ).join('');
    lucide.createIcons();
}

// ── UC Curriculum chooser ──────────────────────────────────────
function _ucShowChooser() {
    const wiz = document.querySelector('#tab-uni-checker [data-wizard]');
    wiz.dataset.mode = '';
    wiz.querySelectorAll('.step-indicator').forEach(si => { if (si.dataset.labelCambridge) _stepLabel(si, si.dataset.step === '2' ? '2. Your grades' : '3. Your plans'); });
    _wizGo(wiz, 1, { focus: false });
    document.getElementById('uc-curriculum-chooser').style.display = '';
    document.getElementById('uc-cambridge-mode').style.display = 'none';
    document.getElementById('uc-national-mode').style.display = 'none';
    document.getElementById('qs-directory-card').style.display = '';
    if (!qsDirState.loaded) loadQsCountries();
    hydrateHistoryTable('uc-grades-body', 'A');
    _fixHeadingLevels();
}

document.querySelectorAll('[data-uc-switch]').forEach(b => b.addEventListener('click', () => {
    _ucShowChooser();
    document.getElementById('btn-curric-cambridge').focus();
}));

document.getElementById('btn-curric-cambridge')?.addEventListener('click', () => {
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
    const wiz = document.querySelector('#tab-uni-checker [data-wizard]');
    wiz.dataset.mode = 'cambridge';
    _wizGo(wiz, 2);
});

document.getElementById('btn-curric-national')?.addEventListener('click', () => {
    document.getElementById('uc-curriculum-chooser').style.display = 'none';
    document.getElementById('uc-cambridge-mode').style.display = 'none';
    document.getElementById('uc-national-mode').style.display = '';
    document.getElementById('qs-directory-card').style.display = 'none';
    buildUcHSCTable();
    const wiz = document.querySelector('#tab-uni-checker [data-wizard]');
    wiz.dataset.mode = 'national';
    _wizGo(wiz, 2);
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
    tbody.innerHTML = _bdTableHtml('H', HSC_SUBJECTS.compulsory, HSC_SUBJECTS[hscStream]);
    _hydrateBdTable('H');
    // The SSC GPA: from saved SSC grades, or the HSC Advisor's result this visit, so it isn't typed twice.
    _hydrateBdTable('S');
    const gpaInput = document.getElementById('uc-hsc-ssc-gpa');
    const fromAdvisor = parseFloat(document.getElementById('ssc-gpa-value')?.textContent);
    if (gpaInput && !gpaInput.value && fromAdvisor > 0) gpaInput.value = fromAdvisor.toFixed(2);
}

document.getElementById('uc-hsc-calculate-btn')?.addEventListener('click', () => {
    const sscGpa = parseFloat(document.getElementById('uc-hsc-ssc-gpa').value);
    if (isNaN(sscGpa) || sscGpa < 0 || sscGpa > 5) {
        showFieldError('uc-hsc-ssc-gpa', 'Enter your SSC GPA, from 0.00 to 5.00.');
        return;
    }

    if (_bdTableProblem('uc-hsc-grade-body', 'uc-hsc-calculate-btn')) return;
    const { rows, fourth } = _bdTableRows('uc-hsc-grade-body');
    const result = _bdResult(rows, fourth);
    _saveBdTable('H');
    renderHSCResults(sscGpa, result, rows.filter(r => r.grade !== '-'));
});

async function renderHSCResults(sscGpa, result, subjectGrades) {
    document.getElementById('uc-hsc-results-panel').style.display = '';
    const hscGpa = result.gpa;
    const failed = hscGpa == null;
    const combined = failed ? null : Math.min(10, +(sscGpa + hscGpa).toFixed(2));
    document.getElementById('uc-hsc-gpa-value').textContent = failed ? 'Fail' : hscGpa.toFixed(2);
    document.getElementById('uc-hsc-ssc-display').textContent = sscGpa.toFixed(2);
    document.getElementById('uc-hsc-combined-value').textContent = failed ? '—' : combined.toFixed(2);
    document.getElementById('uc-hsc-combined-bar').style.width = failed ? '0%' : ((combined / 10) * 100) + '%';
    document.getElementById('uc-hsc-gpa-verdict').innerHTML = failed ? _bdFailHtml(result.failed, 'HSC')
        : 'Universities set a minimum SSC and HSC GPA (with the 4th subject), often a combined one, and some set grade points in particular subjects. Each card below says what it asks for and where Arrow checked it.';
    const out = document.getElementById('uc-hsc-uni-eligibility');
    const noteEl = document.getElementById('uc-hsc-advisor-note');
    _wizGo('#tab-uni-checker', 4);
    if (failed) { out.innerHTML = ''; noteEl.textContent = 'University admission needs an HSC pass. Once you have one, come back and check again.'; return; }

    const data = await _bdAdmissions();
    if (!data) { out.innerHTML = '<p class="uc-empty">The university list couldn\'t load. Check your connection and try again.</p>'; return; }
    const pt = {};
    subjectGrades.forEach(({ subj, grade }) => { pt[subj] = SSC_GRADE_POINTS[grade]; });
    const f2 = x => Number(x).toFixed(2);
    // What stands between the student and each university, in its own words; [] when nothing does.
    const shortfalls = u => {
        const why = [];
        if (u.ssc_min != null && sscGpa < u.ssc_min) why.push(`SSC GPA ${f2(u.ssc_min)} (yours ${f2(sscGpa)})`);
        if (u.hsc_min != null && hscGpa < u.hsc_min) why.push(`HSC GPA ${f2(u.hsc_min)} (yours ${f2(hscGpa)})`);
        if (u.combined_min != null && combined < u.combined_min) why.push(`${f2(u.combined_min)} combined (yours ${f2(combined)})`);
        (u.checks || []).forEach(c => {
            if (c.each) c.each.forEach(n => {
                if (pt[n] == null) why.push(`${n} at HSC (you don't take it)`);
                else if (pt[n] < c.min) why.push(`${n} at grade point ${f2(c.min)} (yours ${f2(pt[n])})`);
            });
            if (c.total) {
                const missing = c.total.filter(n => pt[n] == null);
                const sum = c.total.reduce((a, n) => a + (pt[n] || 0), 0);
                if (missing.length) why.push(`${missing.join(' and ')} at HSC (you don't take ${missing.length === 1 ? 'it' : 'them'})`);
                else if (sum < c.min) why.push(`${f2(c.min)} grade points across ${c.total.join(', ')} (yours ${f2(sum)})`);
            }
        });
        return why;
    };
    const groups = { meet: [], close: [], more: [], unconfirmed: [] };
    data.universities.forEach(u => {
        if (u.groups && !u.groups.includes(hscStream)) return;   // another group's entry for the same university
        if (u.verdict !== 'verified') { groups.unconfirmed.push({ u, line: 'Not confirmed for this year' }); return; }
        const why = shortfalls(u);
        const gpaOnly = why.length && why.every(w => /GPA|combined/.test(w));
        const gap = Math.max(0, (u.combined_min ?? 0) - combined, (u.hsc_min ?? 0) - hscGpa, (u.ssc_min ?? 0) - sscGpa);
        if (!why.length) groups.meet.push({ u, line: 'You meet its minimum' });
        else if (gpaOnly && gap <= 0.5) groups.close.push({ u, line: `Asks for ${why.join(' and ')}` });
        else groups.more.push({ u, line: `Asks for ${why.join(' and ')}` });
    });
    const GROUPS = [
        ['meet', 'You meet the minimum', 'You can apply. At public universities the admission test then decides the place.'],
        ['close', 'Just under their minimum', 'These minimums are firm: a GPA under one means you can\'t apply this year. A stronger HSC result would open them.'],
        ['more', 'Ask for more', 'A higher GPA, or grade points in subjects they name.'],
        ['unconfirmed', 'Not confirmed', "Arrow couldn't confirm these from an official page this year. Check their own admission notice."],
    ];
    out.innerHTML = GROUPS.filter(([k]) => groups[k].length).map(([k, title, sub]) => `
        <section class="uc-tier">
            <h5 class="uc-tier__head">${title} <span class="uc-tier__count">${groups[k].length}</span></h5>
            <p class="uc-tier__sub">${sub}</p>
            <ul class="uc-unis">${groups[k].map(({ u, line }) => `
                <li class="uc-uni">
                    <div class="uc-uni__top"><span class="uc-uni__name uc-uni__name--plain">${_esc(u.name)}</span><span class="qs-rank-mini">${_esc(u.badge)}</span></div>
                    ${u.unit ? `<p class="uc-uni__meta">${_esc(u.unit)}</p>` : ''}
                    <p class="uc-uni__fit">${_esc(line)}</p>
                    ${u.note ? `<p class="uc-uni__note">${_esc(u.note)}</p>` : ''}
                    ${u.verdict === 'verified' && u.session ? `<p class="uc-uni__note">From its ${_esc(u.session)} admission notice${u.session.startsWith('2025') ? ': the 2026-27 one isn\'t out yet, so check the years and figures again when it is' : ''}.</p>` : ''}
                    <details class="uc-uni__why"><summary>Why</summary>${u.test ? `<p>${_esc(u.test)}</p>` : ''}
                        ${u.source_url ? `<p><a href="${_esc(u.source_url)}" target="_blank" rel="noopener noreferrer">${u.verdict === 'verified' ? `Its ${_esc(u.session || '')} admission notice` : 'Its admission page'}<span class="sr-only"> (opens in a new tab)</span></a></p>` : ''}</details>
                </li>`).join('')}
            </ul>
        </section>`).join('');
    const publicMeet = groups.meet.filter(({ u }) => u.badge !== 'Private University').length;
    noteEl.textContent = publicMeet
        ? `You meet the minimum of ${publicMeet} public ${publicMeet === 1 ? 'university or unit' : 'universities or units'} above; their admission tests decide the places, so prepare for the written exam. Universities abroad accept HSC, and most also ask for IELTS or TOEFL.`
        : groups.meet.length ? 'The private universities above are open to you, and many give merit scholarships.' : 'None of these minimums is met yet. A stronger HSC result, or a private university with a lower minimum, would open more.';
    lucide.createIcons();
}

// ── New SSC Advisor (JSC / 8th grade → SSC stream) ───────────
// Class 8 subjects as NCTB lists them (2026); JSC/JDC exams no longer run.
const JSC_SUBJECTS = [
    'Bangla', 'English', 'Mathematics', 'Science', 'Bangladesh and Global Studies',
    'Information and Communication Technology', 'Religion', 'Work and Life Oriented Education',
    'Agriculture Studies or Home Science', 'Arts and Crafts', 'Physical Education and Health',
];

// Stream pills pick one of several: say which one is on to screen readers as well as by colour.
function _syncPressed(root = document) {
    root.querySelectorAll('.bd-stream-pill').forEach(b => {
        b.type = 'button';
        b.setAttribute('aria-pressed', String(b.classList.contains('active')));
    });
}

document.addEventListener('click', e => { if (e.target.closest('.bd-stream-pill')) setTimeout(_syncPressed, 0); });

_syncPressed();

_wireBdSheetUpload('jsc', 'jsc-grade-body');

_wireBdSheetUpload('hsc', 'ssc-grade-body');

function buildJSCTable() {
    const tbody = document.getElementById('jsc-grade-body');
    if (!tbody) return;
    tbody.innerHTML = _bdTableHtml('J', JSC_SUBJECTS, null, false);
    _hydrateBdTable('J');
}

document.getElementById('jsc-calculate-btn')?.addEventListener('click', () => {
    const rows = document.querySelectorAll('#jsc-grade-body tr');
    if (!rows.length) { showFieldError('jsc-calculate-btn', 'Load the grade table first.'); return; }
    if (_gradesMissing('jsc-grade-body', 'jsc-calculate-btn')) return;
    const { rows: subjectGrades } = _bdTableRows('jsc-grade-body');
    const result = _bdResult(subjectGrades, null);
    _saveBdTable('J');
    renderJSCResults(result, subjectGrades);
});

function renderJSCResults(result, subjectGrades) {
    const gpa = result.gpa;
    document.getElementById('jsc-results-panel').style.display = '';
    document.getElementById('jsc-gpa-value').textContent = gpa == null ? 'No GPA' : gpa.toFixed(2);
    document.getElementById('jsc-gpa-bar').style.width = gpa == null ? '0%' : ((gpa / 5) * 100) + '%';
    document.getElementById('jsc-gpa-verdict').textContent = gpa == null
        ? `An F in ${result.failed.join(' and ')}: Arrow doesn't work out a GPA with a failed subject. The group suggestion below still uses your other grades.`
        : 'Worked out the way the boards do it (A+ 5, A 4, A- 3.5, B 3, C 2, D 1). The group suggestion below looks at the subjects each SSC group builds on.';

    const gmap = {};
    subjectGrades.forEach(({ subj, grade }) => { gmap[subj] = SSC_GRADE_POINTS[grade] || 0; });
    const mathPt  = gmap['Mathematics'] || 0;
    const sciPt   = gmap['Science'] || 0;
    const engPt   = gmap['English'] || 0;
    const banglaPt = gmap['Bangla'] || 0;
    const studiesPt = gmap['Bangladesh and Global Studies'] || 0;
    const relPt   = gmap['Religion'] || 0;

    const sciTotal = (mathPt + sciPt + engPt) / 3;
    const comTotal = (mathPt + engPt + studiesPt) / 3;
    const humTotal = (banglaPt + studiesPt + relPt) / 3;

    // One ranking decides both the recommendation and the comparison below it, so they can't disagree. Each stream
    // is scored on the subjects it leans on most; a tie goes to the stream that keeps more doors open.
    const STREAM_TEXT = {
        Science: 'SSC Science builds on your Mathematics and Science grades. It leads to Engineering, Medicine, Computer Science and research, and is the only SSC group that can go on to HSC Science.',
        'Business Studies': 'Your Mathematics, English and Global Studies grades suit Business Studies: Accounting, Finance, Business and Economics, and the IBA and other business programmes after HSC.',
        Humanities: 'Humanities builds on your Bangla, Global Studies and Religion grades. It leads to Law, Political Science, History, the social sciences and teaching.',
    };
    const streams = [
        { name: 'Science',     score: sciTotal, desc: 'Engineering, Medicine, Computer Science, research' },
        { name: 'Business Studies', score: comTotal, desc: 'Business, Accounting, Finance, Economics' },
        { name: 'Humanities',  score: humTotal, desc: 'Law, social sciences, History, Political Science' },
    ];
    _rankStreams(streams);
    _renderStreamResult('jsc-stream-rec', 'jsc-stream-comparison', streams, STREAM_TEXT);

    // Your grades, best first (folded away: the student just typed them)
    const sorted = [...subjectGrades].sort((a,b) => (SSC_GRADE_POINTS[b.grade] || 0) - (SSC_GRADE_POINTS[a.grade] || 0));
    document.getElementById('jsc-strength-breakdown').innerHTML = sorted.map(({ subj, grade }) =>
        `<div class="bd-subject-row">
            <span class="bd-subject-name">${subj}</span>
            <span class="bd-subject-grade grade-badge-${gradeClass(grade)}">${grade}</span>
         </div>`
    ).join('');

    _wizGo('#tab-new-ssc-advisor', 2);
    lucide.createIcons();
}

// Initialise tables on first load
buildSSCTable();

buildJSCTable();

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
document.getElementById('uc-country')?.addEventListener('change', function () {
    updateUcCountryExtras(this.value);
});

// Choice pills (SSC / HSC stream) say which one is chosen, for screen readers.
function _syncPressedPills() {
    document.querySelectorAll('.bd-stream-pill').forEach(b => b.setAttribute('aria-pressed', String(b.classList.contains('active'))));
}

document.addEventListener('click', e => { if (e.target.closest('.bd-stream-pill')) setTimeout(_syncPressedPills, 0); });

_syncPressedPills();

// ============================================================
// Grades Overview — read-only summary of all saved grades (all three
// buckets) plus an AI commentary that's only regenerated when the grades
// actually change (see backend grades_overview_service.py), downloadable
// as an image.
// ============================================================
const _GRADE_BUCKET_LABELS = { M: 'Middle school', O: 'O Level results', A: 'A Level results', J: 'Class 8', S: 'SSC results', H: 'HSC results' };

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
        </div>`;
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

// ============================================================
// Hooks: app.js calls these through _advice() at the points where the tools used to sit in its own code
// ============================================================
// University Checker's lists for the country it opens on (was in app.js's start-up).
document.addEventListener('DOMContentLoaded', () => {
    const ucCountrySel = document.getElementById('uc-country');
    if (ucCountrySel) updateUcCountryExtras(ucCountrySel.value);
});

Object.assign(arrowAdviceTools, {
    // Each tool's own setup when its page opens (from _switchTabImmediate).
    onTab(tabName) {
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
    // University Checker: always reset to curriculum chooser on tab entry
    if (tabName === 'uni-checker') _ucShowChooser();
    // Advisor tabs: hydrate grade tables from the persistent academic profile.
    // "M" = pre-O Level/middle-school history (O Level Advisor's own bucket),
    // "O" = completed O Level results (A Level Advisor's own bucket) — these
    // used to share one "O" bucket, which meant editing one silently changed
    // the other; now genuinely separate.
    if (tabName === 'advisor') hydrateHistoryTable('history-grades-body', 'M');
    if (tabName === 'al-advisor') hydrateHistoryTable('al-history-grades-body', 'O');
    },
    // Subjects loaded (from loadSubjects and its offline fallback).
    onSubjects() {
        _refreshUcSubjectOptions();
        populateAdvisorSubjects();
    },
    // The student's saved grades loaded (from loadAcademicProfileFromServer).
    onAcademicProfile() {
        _hydrateAllBdTables();
        hydrateHistoryTable('uc-grades-body', 'A');
        hydrateHistoryTable('history-grades-body', 'M');
        hydrateHistoryTable('al-history-grades-body', 'O');
        _prefillScholarshipsFromProfile();
        _scholarshipCountries();
        _renderOverviewGpa();
    },
    renderOverviewGpa: _renderOverviewGpa,
    // Today's cards for the tools' saved results (from loadHomeOverview).
    overviewEmpty: {
            recommendation: ['overview-card-recommendation', 'overview-recommendation-body', 'No subject check yet. The O Level Advisor checks your subjects against the degree you want.'],
            scholarship_match: ['overview-card-scholarship', 'overview-scholarship-body', 'No matches yet. Arrow ranks real scholarships by how well you fit.'],
    },
    overviewHasAny: data => !!(data.recommendation || data.scholarship_match),
    overviewCards(data) {
        if (data.recommendation && document.getElementById('overview-card-recommendation')) {
            const p = data.recommendation.payload;
            document.getElementById('overview-card-recommendation').querySelector('.home-result__label').textContent =
                (p.level === 'A' || p.university_guide) ? 'A Level subject check' : 'O Level subject check';
            document.getElementById('overview-recommendation-body').innerHTML = `
                <p class="home-result__value">${_fitWordFor(p)}</p>
                <p>${p.career_track ? `For ${_esc(p.career_track)} · ` : ''}Workload: ${_esc(_workloadLabel(p.stress_level))}</p>
                <p class="home-result__date">${_shortDate(data.recommendation.created_at)}</p>`;
        }
        if (data.scholarship_match && document.getElementById('overview-scholarship-body')) {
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
    },
    // "Download as image" and the public share page for a saved subject check.
    downloadImage: (kind, result) => kind === 'recommendation' ? _downloadAdvisorImage(result) : undefined,
    renderShared(el, kind, payload) {
        if (kind !== 'recommendation') return false;
        _renderSharedRecommendation(el, payload);
        return true;
    },
    profilePanel: panel => { if (panel === 'profile-panel-grades') renderProfileGradesOverview(); },
    chatHello: 'Hello! Sign in to start chatting with Arrow AI about universities, subjects, and study abroad.',
    chatAsk: 'Ask me about a paper or a topic, why an answer lost marks, which subjects to take, or universities and scholarships.',
});
