(expectedUrl, enabled, token) => {
  const key = '__redchatsManualAnnotation';
  const current = window[key];
  if (!enabled || location.href !== expectedUrl) {
    if (current?.token === token) {
      current.stop();
      delete window[key];
    }
    return null;
  }
  if (!current || current.token !== token) {
    current?.stop();
    const state = { pick: null, token };
    const style = document.createElement('style');
    style.textContent = '* { cursor: crosshair !important; }';
    document.documentElement.append(style);
    const click = (event) => {
      const element = event.target;
      if (!event.isTrusted || !(element instanceof Element) || location.href !== expectedUrl) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const { left, top, width, height } = element.getBoundingClientRect();
      const tag = element.localName;
      const path = [];
      for (let target = element; target && path.length < 6; target = target.parentElement) {
        if (target.id) {
          path.unshift('#' + CSS.escape(target.id));
          break;
        }
        let index = 1;
        for (let node = target.previousElementSibling; node; node = node.previousElementSibling) index++;
        path.unshift(CSS.escape(target.localName) + ':nth-child(' + index + ')');
      }
      const selector = path.join(' > ');
      state.pick = {
        origin: location.origin, tag, selector: selector.length <= 400 ? selector : null, role: (element.getAttribute('role') || '').slice(0, 32),
        text: (element.getAttribute('aria-label') || element.innerText || element.textContent || '')
          .replace(/\s+/g, ' ').trim().slice(0, 200),
        rect: { left, top, width, height },
      };
    };
    window.addEventListener('click', click, true);
    state.stop = () => {
      style.remove();
      window.removeEventListener('click', click, true);
    };
    window[key] = state;
    return null;
  }
  const pick = current.pick;
  current.pick = null;
  return pick;
}
