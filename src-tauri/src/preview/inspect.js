(() => {
  // Fixed host probe (RP-F8 / eng-12a): no inputs, no interpolation.
  // Pull-only: reads the bounded console ring installed by the
  // initialization script and measures layout. The page can forge
  // this report; Rust re-validates every field (origin/path pinned
  // across the call, counts cross-checked, sizes capped pre-parse).
  const MAX_SCAN = 750;
  const MAX_SHOWN = 12;
  const finite = (value, fallback) => {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  };
  const root = document.documentElement;
  const clientWidth = Math.max(0, finite(root.clientWidth, 0));
  const elements = document.getElementsByTagName("*");
  const scanned = Math.min(elements.length, MAX_SCAN);
  const overflow = [];
  let overflowTotal = 0;
  for (let i = 0; i < scanned; i += 1) {
    const element = elements[i];
    const rect = element.getBoundingClientRect();
    if (rect.right > clientWidth + 1) {
      overflowTotal += 1;
      if (overflow.length < MAX_SHOWN) {
        overflow.push({
          tag: String(element.tagName || "?").slice(0, 64),
          left: finite(rect.left, 0),
          right: finite(rect.right, 0),
          width: finite(rect.width, 0),
        });
      }
    }
  }
  const capture = window.__redchatsConsoleCapture;
  const consoleEntries = capture
    ? capture.entries.slice(-50).map((entry) => ({
        level: String(entry.level),
        message: String(entry.message).slice(0, 256),
      }))
    : [];
  const navEntries = performance.getEntriesByType("navigation");
  const nav = navEntries && navEntries[0] ? navEntries[0] : null;
  return {
    origin: window.location.origin,
    path: window.location.pathname + window.location.search,
    width: clientWidth,
    height: Math.max(0, finite(root.clientHeight, 0)),
    documentWidth: Math.max(0, finite(root.scrollWidth, 0)),
    documentHeight: Math.max(0, finite(root.scrollHeight, 0)),
    dpr: finite(window.devicePixelRatio, 1),
    domReadyMs: nav ? finite(nav.domContentLoadedEventEnd, 0) : 0,
    loadMs: nav ? finite(nav.loadEventEnd, 0) : 0,
    scanCount: scanned,
    overflowTotal,
    overflow,
    consoleEntries,
    consoleTotal: capture ? finite(capture.total, consoleEntries.length) : 0,
    consoleDropped: capture ? finite(capture.dropped, 0) : 0,
  };
})()
