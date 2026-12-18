/* Light / dark theme, shared by the landing page and the app.
   Loaded in <head> without defer so the saved theme is on <html> before the first paint (no white flash).
   The choice is kept per browser in localStorage.arrow_theme ('light' | 'dark'); with no choice saved the
   site opens in dark mode (owner, Nov 2026). Any button with [data-theme-toggle] flips it; any <img> with
   data-dark-src swaps to that file in dark mode (the logo's light-on-dark version). */
(function () {
    var KEY = 'arrow_theme';
    var root = document.documentElement;

    function saved() {
        try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'; } catch (e) { return 'dark'; }
    }

    function swapImages(theme) {
        var imgs = document.querySelectorAll('img[data-dark-src]');
        for (var i = 0; i < imgs.length; i++) {
            var img = imgs[i];
            if (!img.dataset.lightSrc) img.dataset.lightSrc = img.getAttribute('src');
            var want = theme === 'dark' ? img.dataset.darkSrc : img.dataset.lightSrc;
            if (img.getAttribute('src') !== want) img.setAttribute('src', want);
        }
    }

    function syncButtons(theme) {
        var dark = theme === 'dark';
        var btns = document.querySelectorAll('[data-theme-toggle]');
        for (var i = 0; i < btns.length; i++) {
            var b = btns[i];
            // Named by what it does next, the same as its visible words ("Light mode" while dark is on), so a
            // screen reader and a voice command use the words on the button.
            b.removeAttribute('aria-pressed');
            b.removeAttribute('aria-label');
            b.setAttribute('title', dark ? 'Switch to light mode' : 'Switch to dark mode');
            var label = b.querySelector('[data-theme-label]');
            if (label) label.textContent = dark ? 'Light mode' : 'Dark mode';
        }
    }

    function apply(theme) {
        root.dataset.theme = theme;
        root.style.colorScheme = theme;
        swapImages(theme);
        syncButtons(theme);
        try { window.dispatchEvent(new CustomEvent('arrow:themechange', { detail: { theme: theme } })); } catch (e) { /* old browsers */ }
    }

    function set(theme) {
        try { localStorage.setItem(KEY, theme); } catch (e) { /* private mode: still switch for this page */ }
        apply(theme);
    }

    root.dataset.theme = saved();
    root.style.colorScheme = root.dataset.theme;

    // Display (hackathon-works, Dec 2026): text size 100, 115 or 130% (arrow_text_size; style.css zooms the app
    // column, since most sizes are px) and high contrast (arrow_contrast = 'high'), both on <html> before paint like
    // the theme. Any input with [data-text-size-pick] or [data-contrast-toggle] changes them; all stay in step.
    var SIZE_KEY = 'arrow_text_size', CONTRAST_KEY = 'arrow_contrast';
    function savedSize() {
        try { var v = localStorage.getItem(SIZE_KEY); return v === '115' || v === '130' ? v : '100'; } catch (e) { return '100'; }
    }
    function savedContrast() {
        try { return localStorage.getItem(CONTRAST_KEY) === 'high' ? 'high' : 'normal'; } catch (e) { return 'normal'; }
    }
    function syncDisplay() {
        var size = root.dataset.textSize, high = root.dataset.contrast === 'high';
        var picks = document.querySelectorAll('[data-text-size-pick]');
        for (var i = 0; i < picks.length; i++) picks[i].checked = picks[i].value === size;
        var toggles = document.querySelectorAll('[data-contrast-toggle]');
        for (var j = 0; j < toggles.length; j++) toggles[j].checked = high;
    }
    function applyDisplay(size, contrast, announce) {
        root.dataset.textSize = size;
        root.dataset.contrast = contrast;
        syncDisplay();
        // Charts and anything else drawn from the tokens redraw, as they do for a theme switch.
        if (announce) { try { window.dispatchEvent(new CustomEvent('arrow:themechange', { detail: { theme: root.dataset.theme } })); } catch (e) { /* old browsers */ } }
    }
    // A parent or teacher account sees only My students, Profile and Help: mark it before paint so the student
    // tools never flash in the sidebar (app.js keeps it in step on sign-in and out).
    try { var who = JSON.parse(localStorage.getItem('arrow_auth') || 'null'); if (who && who.role === 'guardian') root.dataset.role = 'guardian'; } catch (e) { /* no account */ }
    root.dataset.textSize = savedSize();
    root.dataset.contrast = savedContrast();
    document.addEventListener('change', function (e) {
        var t = e.target;
        if (t.matches && t.matches('[data-text-size-pick]')) {
            try { localStorage.setItem(SIZE_KEY, t.value); } catch (err) { /* private mode */ }
            applyDisplay(t.value, root.dataset.contrast, true);
        } else if (t.matches && t.matches('[data-contrast-toggle]')) {
            var c = t.checked ? 'high' : 'normal';
            try { if (c === 'high') localStorage.setItem(CONTRAST_KEY, 'high'); else localStorage.removeItem(CONTRAST_KEY); } catch (err) { /* private mode */ }
            applyDisplay(root.dataset.textSize, c, true);
        }
    });

    document.addEventListener('click', function (e) {
        var btn = e.target.closest && e.target.closest('[data-theme-toggle]');
        if (!btn) return;
        set(root.dataset.theme === 'dark' ? 'light' : 'dark');
    });

    // Another tab changed it: follow along.
    window.addEventListener('storage', function (e) {
        if (e.key === KEY) apply(saved());
        if (e.key === SIZE_KEY || e.key === CONTRAST_KEY) applyDisplay(savedSize(), savedContrast(), true);
    });

    document.addEventListener('DOMContentLoaded', function () { apply(root.dataset.theme); syncDisplay(); });

    window.ArrowTheme = { get: function () { return root.dataset.theme; }, set: set };
})();
