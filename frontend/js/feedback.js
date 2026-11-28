/* "Send us a message": the button in every page's footer ([data-feedback-open]) opens this dialog, which posts to
   /api/feedback. Messages are read in the admin panel's Messages card; nothing is emailed. Shared by the app
   (index.html), the homepage and the features page, so it carries its own markup and styles (css/feedback.css). */
(function () {
  'use strict';
  const MAX = 2000;
  let dlg = null, opener = null;

  function token() {
    try { return JSON.parse(localStorage.getItem('arrow_auth') || 'null')?.token || null; } catch (e) { return null; }
  }

  function build() {
    dlg = document.createElement('dialog');
    dlg.className = 'fb';
    dlg.setAttribute('aria-labelledby', 'fb-title');
    dlg.innerHTML = `
      <form class="fb__form" method="dialog" novalidate>
        <h2 class="fb__title" id="fb-title">Send us a message</h2>
        <p class="fb__lede">Ideas, problems, something you wish Arrow did. We read every message.</p>
        <label class="fb__label" for="fb-message">Your message</label>
        <textarea class="fb__input fb__text" id="fb-message" name="message" rows="6" maxlength="${MAX}" required
                  aria-describedby="fb-count fb-error"></textarea>
        <div class="fb__meta"><span class="fb__error" id="fb-error" role="alert"></span><span class="fb__count" id="fb-count"></span></div>
        <div class="fb__email">
          <label class="fb__label" for="fb-email">Your email <span class="fb__optional">optional, if you'd like a reply</span></label>
          <input class="fb__input" id="fb-email" name="email" type="email" autocomplete="email" maxlength="254">
        </div>
        <p class="fb__signed-in">You're signed in, so we'll know who it's from.</p>
        <div class="fb__trap" aria-hidden="true"><label>Leave this empty <input name="website" tabindex="-1" autocomplete="off"></label></div>
        <div class="fb__actions">
          <button type="button" class="fb__btn fb__btn--ghost" data-fb-close>Cancel</button>
          <button type="submit" class="fb__btn fb__btn--primary">Send message</button>
        </div>
      </form>
      <div class="fb__done" hidden>
        <h2 class="fb__title" tabindex="-1">Thanks, your message has been sent.</h2>
        <p class="fb__lede">We read every message. If you left an email, we may write back.</p>
        <div class="fb__actions"><button type="button" class="fb__btn fb__btn--primary" data-fb-close>Close</button></div>
      </div>`;
    document.body.appendChild(dlg);
    // back to the button that opened it (a click doesn't focus a button in every browser, so don't rely on that)
    dlg.addEventListener('close', () => { if (opener && opener.isConnected) opener.focus(); });

    const form = dlg.querySelector('form'), text = dlg.querySelector('#fb-message');
    const count = dlg.querySelector('#fb-count'), err = dlg.querySelector('#fb-error');
    const send = dlg.querySelector('.fb__btn--primary');
    const showError = msg => { err.textContent = msg; text.setAttribute('aria-invalid', msg ? 'true' : 'false'); };
    const updateCount = () => { const n = text.value.length; count.textContent = n > MAX - 200 ? `${MAX - n} characters left` : ''; };

    text.addEventListener('input', () => { updateCount(); if (err.textContent) showError(''); });
    dlg.addEventListener('click', e => {
      if (e.target.closest('[data-fb-close]')) dlg.close();
      else if (e.target === dlg) dlg.close();          // a click on the backdrop
    });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const message = text.value.trim();
      if (message.length < 3) { showError('Write a few words first.'); text.focus(); return; }
      const email = dlg.querySelector('#fb-email').value.trim();
      send.disabled = true; send.textContent = 'Sending…';
      try {
        const headers = { 'Content-Type': 'application/json' }, t = token();
        if (t) headers.Authorization = `Bearer ${t}`;
        const res = await fetch('/api/feedback', {
          method: 'POST', headers,
          body: JSON.stringify({ message, email: t ? null : (email || null), page: location.pathname.slice(0, 120),
                                 website: form.elements.website.value }),
        });
        if (res.status === 429) throw new Error("You've sent a few messages already. Try again in an hour.");
        if (res.status === 422) {
          const j = await res.json().catch(() => ({}));
          const bad = (j.detail || []).find?.(d => (d.loc || []).includes('email'));
          throw new Error(bad ? "That email doesn't look right. Check it, or leave it empty." : 'Write a few words first.');
        }
        if (!res.ok) throw new Error("That didn't send. Try again in a moment.");
        form.hidden = true;
        const done = dlg.querySelector('.fb__done'); done.hidden = false; done.querySelector('.fb__title').focus();
      } catch (ex) {
        showError(ex instanceof TypeError ? "That didn't send. Check your connection and try again." : ex.message);
      } finally {
        send.disabled = false; send.textContent = 'Send message';
      }
    });
  }

  function open(from) {
    opener = from || document.activeElement;
    if (!dlg) build();
    const signedIn = !!token();
    const form = dlg.querySelector('form');
    if (form.hidden) { form.reset(); form.hidden = false; dlg.querySelector('.fb__done').hidden = true; }
    dlg.querySelector('#fb-error').textContent = '';
    dlg.querySelector('#fb-count').textContent = '';
    dlg.querySelector('.fb__email').hidden = signedIn;
    dlg.querySelector('.fb__signed-in').hidden = !signedIn;
    dlg.showModal();
    dlg.querySelector('#fb-message').focus();
  }

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-feedback-open]');
    if (b) { e.preventDefault(); open(b); }
  });
  window.openFeedback = () => open();
})();
