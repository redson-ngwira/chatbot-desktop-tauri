(() => {
  const documentRoot = document.documentElement;
  if (!documentRoot || !document.body || document.readyState === 'loading') return null;

  const width = documentRoot.clientWidth;
  const height = documentRoot.clientHeight;
  const overflow = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
  let scanned = 0;
  let element;
  while (scanned < 750 && (element = walker.nextNode())) {
    scanned += 1;
    if (overflow.length >= 12) continue;
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    const left = rect.left + window.scrollX;
    const right = rect.right + window.scrollX;
    if (left >= -1 && right <= width + 1) continue;
    overflow.push({
      tag: element.localName.slice(0, 64),
      left: Math.round(left),
      right: Math.round(right),
    });
  }

  const navigation = performance.getEntriesByType('navigation')[0];
  const duration = (value) => Number.isFinite(value) && value > 0 ? Math.round(value) : null;
  return {
    origin: location.origin,
    path: location.pathname,
    width,
    height,
    documentWidth: Math.max(documentRoot.scrollWidth, document.body.scrollWidth),
    documentHeight: Math.max(documentRoot.scrollHeight, document.body.scrollHeight),
    pixelRatio: window.devicePixelRatio,
    scanned,
    truncated: scanned === 750 && Boolean(walker.nextNode()),
    overflow,
    domReadyMs: duration(navigation?.domContentLoadedEventEnd),
    loadMs: duration(navigation?.loadEventEnd),
  };
})()
