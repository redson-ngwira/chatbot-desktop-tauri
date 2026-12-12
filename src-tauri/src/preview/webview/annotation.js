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
    const state = { pick: null, token, hover: null, selected: null, pass: false, drag: null, outline: null, tagEl: null };
    const style = document.createElement('style');
    style.textContent = '* { cursor: crosshair !important; }';
    document.documentElement.append(style);
    const outline = document.createElement('div');
    outline.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;border:2px solid #2f6fed;background:rgba(47,111,237,0.08);display:none;box-sizing:border-box;';
    const tagEl = document.createElement('div');
    tagEl.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;background:#2f6fed;color:#fff;font:11px/1.4 system-ui,sans-serif;padding:1px 6px;border-radius:4px;display:none;white-space:nowrap;';
    document.documentElement.append(outline, tagEl);
    state.outline = outline;
    state.tagEl = tagEl;
    const urlOk = () => location.href === expectedUrl;
    const meaningful = (el) => {
      let node = el;
      while (node && node.parentElement) {
        const tag = node.localName;
        if (tag === 'img' || tag === 'svg' || tag === 'video' || tag === 'br') { node = node.parentElement; continue; }
        if (node.clientWidth < 8 || node.clientHeight < 8) { node = node.parentElement; continue; }
        return node;
      }
      return el;
    };
    const selectorOf = (element) => {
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
      return path.join(' > ');
    };
    const shortTag = (element) => {
      const selector = selectorOf(element);
      const idMatch = /#([A-Za-z0-9_-]+)/.exec(selector);
      return idMatch ? `${element.localName} #${idMatch[1]}` : element.localName;
    };
    const draw = (element) => {
      if (!element) { outline.style.display = 'none'; tagEl.style.display = 'none'; return; }
      const r = element.getBoundingClientRect();
      outline.style.display = 'block';
      outline.style.left = `${r.left - 2}px`;
      outline.style.top = `${r.top - 2}px`;
      outline.style.width = `${r.width + 4}px`;
      outline.style.height = `${r.height + 4}px`;
      tagEl.textContent = shortTag(element);
      tagEl.style.display = 'block';
      tagEl.style.left = `${Math.max(0, r.left - 2)}px`;
      tagEl.style.top = `${Math.max(0, r.top - 22)}px`;
    };
    const makePick = (element, rect, via) => {
      const { left, top, width, height } = rect;
      const selector = selectorOf(element);
      return {
        origin: location.origin, tag: element.localName, selector: selector.length <= 400 ? selector : null,
        role: (element.getAttribute('role') || '').slice(0, 32),
        text: (element.getAttribute('aria-label') || element.innerText || element.textContent || '')
          .replace(/\s+/g, ' ').trim().slice(0, 200),
        rect: { left, top, width, height },
        via,
      };
    };
    const move = (event) => {
      if (state.pass || !urlOk() || !event.isTrusted) return;
      if (state.drag) {
        const x = Math.min(state.drag.x, event.clientX), y = Math.min(state.drag.y, event.clientY);
        const w = Math.abs(event.clientX - state.drag.x), h = Math.abs(event.clientY - state.drag.y);
        outline.style.display = 'block';
        outline.style.left = `${x}px`;
        outline.style.top = `${y}px`;
        outline.style.width = `${w}px`;
        outline.style.height = `${h}px`;
        tagEl.style.display = 'block';
        tagEl.style.left = `${x}px`;
        tagEl.style.top = `${Math.max(0, y - 22)}px`;
        tagEl.textContent = `${Math.round(w)} × ${Math.round(h)}`;
        return;
      }
      const el = document.elementFromPoint(event.clientX, event.clientY);
      if (el instanceof Element && el !== outline && el !== tagEl) {
        state.hover = meaningful(el);
        draw(state.hover);
      }
    };
    const down = (event) => {
      if (state.pass || !urlOk() || !event.isTrusted) return;
      state.drag = { x: event.clientX, y: event.clientY };
    };
    const up = (event) => {
      if (state.pass || !urlOk() || !event.isTrusted || !state.drag) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const w = Math.abs(event.clientX - state.drag.x), h = Math.abs(event.clientY - state.drag.y);
      if (w < 4 && h < 4) {
        const el = state.hover || meaningful(document.elementFromPoint(event.clientX, event.clientY));
        if (el instanceof Element) {
          state.selected = el;
          draw(el);
          state.pick = makePick(el, el.getBoundingClientRect(), 'click');
        }
      } else {
        const cx = (state.drag.x + event.clientX) / 2, cy = (state.drag.y + event.clientY) / 2;
        const el = meaningful(document.elementFromPoint(cx, cy));
        if (el instanceof Element) {
          state.selected = el;
          draw(el);
          state.pick = makePick(el, {
            left: Math.min(state.drag.x, event.clientX), top: Math.min(state.drag.y, event.clientY),
            width: w, height: h,
          }, 'drag');
        }
      }
      state.drag = null;
    };
    const keys = (event) => {
      if (!urlOk()) return;
      if (event.key === ' ') {
        state.pass = event.type === 'keydown';
        style.textContent = state.pass ? '' : '* { cursor: crosshair !important; }';
        if (state.pass) { outline.style.display = 'none'; tagEl.style.display = 'none'; }
        event.preventDefault();
        return;
      }
      if (state.pass || event.type !== 'keydown') return;
      if (event.key === 'Escape') {
        state.selected = null;
        state.hover = null;
        state.pick = null;
        outline.style.display = 'none';
        tagEl.style.display = 'none';
        event.preventDefault();
      } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        const from = state.selected || state.hover;
        if (!from) return;
        const next = event.key === 'ArrowUp' ? from.parentElement : from.firstElementChild;
        if (next instanceof Element) {
          state.selected = meaningful(next);
          state.hover = state.selected;
          draw(state.selected);
          state.pick = makePick(state.selected, state.selected.getBoundingClientRect(), 'adjust');
        }
        event.preventDefault();
      }
    };
    window.addEventListener('mousemove', move, true);
    window.addEventListener('mousedown', down, true);
    window.addEventListener('mouseup', up, true);
    window.addEventListener('keydown', keys, true);
    window.addEventListener('keyup', keys, true);
    const onScroll = () => draw(state.selected || state.hover);
    window.addEventListener('scroll', onScroll, true);
    state.stop = () => {
      style.remove();
      outline.remove();
      tagEl.remove();
      window.removeEventListener('mousemove', move, true);
      window.removeEventListener('mousedown', down, true);
      window.removeEventListener('mouseup', up, true);
      window.removeEventListener('keydown', keys, true);
      window.removeEventListener('keyup', keys, true);
      window.removeEventListener('scroll', onScroll, true);
    };
    window[key] = state;
    return null;
  }
  const pick = current.pick;
  current.pick = null;
  return pick;
}
