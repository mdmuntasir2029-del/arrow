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

    document.addEventListener('click', function (e) {
        var btn = e.target.closest && e.target.closest('[data-theme-toggle]');
        if (!btn) return;
        set(root.dataset.theme === 'dark' ? 'light' : 'dark');
    });

    // Another tab changed it: follow along.
    window.addEventListener('storage', function (e) { if (e.key === KEY) apply(saved()); });

    document.addEventListener('DOMContentLoaded', function () { apply(root.dataset.theme); });

    window.ArrowTheme = { get: function () { return root.dataset.theme; }, set: set };
})();
