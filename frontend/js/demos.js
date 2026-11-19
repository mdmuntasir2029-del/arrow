/* Live demos for the marketing pages (landing.html, features.html): each .dm is a small HTML copy of an Arrow
   tool that plays a scripted run on a loop, so the page shows the tool being used rather than a picture of it.

   Markup, inside a .dm root:
     data-loop="10"          the run's length in seconds; it fades, resets and plays again
     [data-at="1.2"]         gets .is-in at 1.2 s (fades and rises in; bars and gauges grow)
     [data-out="3"]          loses .is-in at 3 s (a spinner that gives way to the result)
     [data-on="2"]           gets .is-on at 2 s but is shown from the start (an answer chosen, a box ticked)
     [data-type]             with data-at: its text is typed out over data-dur seconds (default 0.9)
     [data-count="82"]       with data-at: counts from data-from (default 0) to the value over data-dur
                             (default 1.1); data-dec decimals, data-suffix / data-prefix around it
     [data-press="2.4"]      gets .is-press for 0.28 s at 2.4 s (a button being clicked)
     [data-down="45:00"]     a mm:ss clock that counts down from data-at for as long as the run lasts
     .dm-pause               toggles the run (house rule: anything moving past 5 s can be paused)

   One requestAnimationFrame clock per demo, transforms and opacity only. A demo plays while at least a third
   of it is on screen. Under reduced motion every demo shows its finished state and nothing loops. */
(function () {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

    function fmtClock(s) {
        s = Math.max(0, Math.round(s));
        return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    }
    function parseClock(v) { const [m, s] = String(v).split(':').map(Number); return (m || 0) * 60 + (s || 0); }

    function setup(root) {
        const loop = Number(root.dataset.loop) || 10;
        const items = [...root.querySelectorAll('[data-at], [data-press], [data-on]')];
        items.forEach(el => {
            if (el.hasAttribute('data-type')) el.dataset.full = el.textContent;
            if (el.hasAttribute('data-count')) el.dataset.final = el.textContent;
        });
        const clocks = [...root.querySelectorAll('[data-down]')];
        let t = 0, last = 0, playing = false, visible = false, paused = false, raf = 0, resetting = false;

        function render(time) {
            items.forEach(el => {
                const at = el.hasAttribute('data-at') ? Number(el.dataset.at) : Infinity;
                const out = el.hasAttribute('data-out') ? Number(el.dataset.out) : Infinity;
                if (el.hasAttribute('data-at')) el.classList.toggle('is-in', time >= at && time < out);
                if (el.hasAttribute('data-on')) el.classList.toggle('is-on', time >= Number(el.dataset.on));
                if (el.hasAttribute('data-type')) {
                    const dur = Number(el.dataset.dur) || 0.9, full = el.dataset.full;
                    const k = Math.min(1, Math.max(0, (time - at) / dur));
                    el.textContent = full.slice(0, Math.round(full.length * k));
                    el.classList.toggle('is-typing', k > 0 && k < 1);
                }
                if (el.hasAttribute('data-count')) {
                    const dur = Number(el.dataset.dur) || 1.1, to = Number(el.dataset.count), from = Number(el.dataset.from || 0);
                    const k = Math.min(1, Math.max(0, (time - at) / dur)), e = 1 - Math.pow(1 - k, 3);
                    const v = from + (to - from) * e, dec = Number(el.dataset.dec || 0);
                    el.textContent = `${el.dataset.prefix || ''}${v.toFixed(dec)}${el.dataset.suffix || ''}`;
                }
                if (el.hasAttribute('data-press')) {
                    const p = Number(el.dataset.press);
                    el.classList.toggle('is-press', time >= p && time < p + 0.28);
                }
            });
            clocks.forEach(el => {
                const at = Number(el.dataset.at || 0);
                el.textContent = fmtClock(parseClock(el.dataset.down) - Math.max(0, time - at));
            });
        }

        function frame(now) {
            if (!playing) return;
            const dt = Math.min(0.1, (now - last) / 1000);
            last = now;
            t += dt;
            if (t >= loop && !resetting) {
                resetting = true;
                root.classList.add('is-resetting');
                setTimeout(() => { t = 0; render(0); root.classList.remove('is-resetting'); resetting = false; }, 420);
            }
            if (!resetting) render(t);
            raf = requestAnimationFrame(frame);
        }

        function sync() {
            const should = visible && !paused && !reduce.matches;
            if (should === playing) return;
            playing = should;
            if (playing) { last = performance.now(); raf = requestAnimationFrame(frame); }
            else cancelAnimationFrame(raf);
            root.classList.toggle('is-paused', paused);
        }

        function rest() {   // reduced motion: the finished run, still
            render(loop - 0.01);
            items.forEach(el => { if (el.hasAttribute('data-out')) el.classList.remove('is-in'); });
        }

        const btn = root.querySelector('.dm-pause');
        if (btn) {
            btn.addEventListener('click', () => {
                paused = !paused;
                btn.setAttribute('aria-pressed', String(paused));
                btn.setAttribute('aria-label', paused ? 'Play the demo' : 'Pause the demo');
                btn.querySelector('.dm-pause__label') && (btn.querySelector('.dm-pause__label').textContent = paused ? 'Play' : 'Pause');
                sync();
            });
        }
        new IntersectionObserver(entries => {
            visible = entries[0].isIntersecting;
            sync();
        }, { threshold: 0.33 }).observe(root);

        if (reduce.matches) rest(); else render(0);
        reduce.addEventListener?.('change', () => { if (reduce.matches) { playing = false; cancelAnimationFrame(raf); rest(); } else { render(t); sync(); } });
    }

    function init() { document.querySelectorAll('.dm').forEach(setup); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
