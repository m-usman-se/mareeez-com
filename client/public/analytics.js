(() => {
  const path = location.pathname;
  if (location.origin !== 'https://mareeez-com.vercel.app' || !['/', '/index.html', '/survey', '/survey.html'].includes(path)) return;
  const key = 'mareeez-analytics-v1';
  const read = () => { try { return localStorage.getItem(key); } catch { return null; } };
  const settings = document.createElement('button');
  settings.type = 'button';
  settings.style.cssText = 'display:block;width:auto;margin:12px auto;padding:10px;background:white;color:#075e57;font:14px Arial;text-decoration:underline;cursor:pointer;border:0;border-radius:8px';
  settings.textContent = 'Analytics settings';
  const box = document.createElement('aside');
  box.setAttribute('aria-label', 'Optional analytics');
  box.style.cssText = 'position:fixed;bottom:12px;left:12px;width:min(390px,calc(100% - 24px));max-height:80vh;overflow:auto;z-index:120;background:white;color:#173347;border:1px solid #bad9d5;border-radius:14px;box-shadow:0 6px 32px #17334728;padding:16px;font:15px/1.5 Arial;box-sizing:border-box';
  box.innerHTML = '<strong>Allow Google Analytics?</strong><p style="margin:6px 0 12px">Optional cookies help us measure visits and campaign results. Forms work either way. <a style="color:#065f55;text-decoration:underline" href="/privacy">Privacy details</a></p>';
  let frame;
  function start() {
    if (frame) return;
    frame = document.createElement('iframe');
    frame.hidden = true;
    frame.title = 'Website measurement';
    frame.referrerPolicy = 'no-referrer';
    frame.src = '/metrics.html';
    frame.onload = () => {
      const campaign = {};
      const params = new URLSearchParams(location.search);
      const allowed = {
        utm_source: ['facebook','instagram','whatsapp','email'],
        utm_medium: ['organic_social','paid_social','referral','email'],
        utm_campaign: ['clinic_dec'],
        utm_content: ['queue','records','registers','invite']
      };
      for (const [field, values] of Object.entries(allowed)) {
        if (values.includes(params.get(field))) campaign[field] = params.get(field);
      }
      frame.contentWindow.postMessage({ page: path.startsWith('/survey') ? '/survey' : '/', campaign }, location.origin);
    };
    document.body.append(frame);
  }
  function stop() {
    frame?.remove();
    frame = null;
    for (const part of document.cookie.split(';')) {
      const name = part.split('=')[0].trim();
      if (['_ga','_ga_V98F6SC7P4'].includes(name)) {
        for (const domain of ['', '; Domain=' + location.hostname]) document.cookie = name + '=; Max-Age=0; Path=/' + domain;
      }
    }
  }
  for (const [choice, label] of [['yes','Allow analytics'],['no','Decline']]) {
    const button = settings.cloneNode();
    button.textContent = label;
    button.style.cssText = 'display:inline-block;margin:2px 6px 2px 0;width:auto;background:#075e57;color:white;border:0;border-radius:8px;padding:11px 14px;cursor:pointer;font:bold 14px Arial';
    button.onclick = () => {
      try { localStorage.setItem(key, choice); } catch {}
      box.hidden = true;
      if (choice === 'yes') start(); else stop();
    };
    box.append(button);
  }
  settings.onclick = () => { box.hidden = false; box.querySelector('button').focus(); };
  box.hidden = ['yes','no'].includes(read());
  document.body.append(settings, box);
  if (read() === 'yes') start();
  window.addEventListener('storage', e => { if (!e.key || e.key === key) {
    if (read() !== 'yes') stop();
    box.hidden = !!read();
  }});
  window.addEventListener('pageshow', e => { if (e.persisted && read() !== 'yes') stop(); });
  for (const event of ['survey_complete','updates_requested']) {
    window.addEventListener(event, () => frame?.contentWindow?.postMessage({ event }, location.origin));
  }
})();
