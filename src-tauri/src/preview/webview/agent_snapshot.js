(expectedUrl, request) => {
  if (location.href !== expectedUrl) return null;
  const label = (text) => (text || '').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ').trim().slice(0, 90);
  const transientKey = '__redchatsPreviewTargets';
  const visible = (node) => {
    const rect = node.getBoundingClientRect();
    return node.isConnected && rect.width > 0 && rect.height > 0 &&
      getComputedStyle(node).visibility === 'visible' &&
      !node.closest('[hidden],[inert],[aria-hidden="true"],[contenteditable]');
  };
  const nodeLabel = (node) => label(node.getAttribute('aria-label') ||
    (node.matches('input,select,textarea') ? node.labels?.[0]?.innerText : node.innerText));
  const supportedAction = (node, name) => {
    if (!name || !visible(node) || node.matches(':disabled,[aria-disabled="true"]')) return '';
    if (node.matches('button[type="button"],input[type="checkbox"],input[type="radio"]') ||
        (node.matches('button:not([type])') && !node.form)) return 'click';
    if (!node.matches('input[type="search"],input[type="text"],input:not([type]),textarea') ||
        node.readOnly || node.closest('form')?.querySelector('input[type="password"]')) return '';
    const identifiers = [name, node.name, node.id, node.autocomplete, node.placeholder].join(' ');
    if (/password|passcode|passphrase|token|secret|otp|one.?time|credit|card|cc-|cvc|cvv|pin(?:\b|_)/i.test(identifiers)) return '';
    return 'type';
  };
  if (request.operation !== 'inspect') {
    const snapshot = window[transientKey];
    const entry = snapshot?.id === request.snapshot && snapshot.targets[request.element - 1];
    if (!entry) return null;
    const { node, name } = entry;
    if (name !== nodeLabel(node) || supportedAction(node, name) !== request.action) return null;
    if (request.operation === 'describe') return { name };
    if (request.operation !== 'apply' || name !== request.label || Date.now() > request.deadline) return null;
    delete window[transientKey];
    if (request.action === 'click') {
      HTMLElement.prototype.click.call(node);
    } else {
      const prototype = node instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, 'value').set.call(node, request.text);
      node.dispatchEvent(new Event('input', { bubbles: true }));
      node.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return { applied: true };
  }
  const elements = [];
  const targets = [];
  const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_ELEMENT);
  const selector = 'h1,h2,h3,h4,h5,h6,button,a[href],label,select,textarea,input,[role="button"],[role="link"]';
  let inspected = 0;
  while (inspected++ < 4500 && elements.length < 24) {
    const element = walker.nextNode();
    if (!element) break;
    if (!element.matches(selector) ||
        element.matches('input[type="password"],input[type="hidden"]') || !visible(element)) continue;
    const name = element.tagName.toLowerCase();
    const text = nodeLabel(element);
    const role = label(element.getAttribute('role'));
    const disabled = element.matches(':disabled,[aria-disabled="true"]') ? ' (disabled)' : '';
    const action = supportedAction(element, text);
    elements.push(action
      ? [role.slice(0, 24) || name, text.slice(0, 48), action, elements.length + 1]
      : [role.slice(0, 24) || name, text.slice(0, 48) + disabled]);
    targets.push(action ? { node: element, name: text } : null);
  }
  const report = {
    snapshot: request.snapshot,
    title: label(document.title),
    viewport: { width: innerWidth, height: innerHeight },
    document: {
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
    },
    elements,
    consoleErrorCount: Number(window.__redchatsConsoleCapture?.total) || 0,
    failedResources: performance.getEntriesByType('resource').slice(-120).flatMap((entry) => {
      if (!(entry.responseStatus >= 400)) return [];
      try {
        const url = new URL(entry.name);
        if (url.origin !== location.origin) return [];
        const file = url.pathname.split('/').at(-1) || '/';
        return [[entry.responseStatus, file.replace(/[^a-z0-9_.-]/gi, '').slice(0, 48)]];
      } catch {
        return [];
      }
    }).slice(-5),
    truncated: inspected > 4500 || elements.length === 24,
  };
  while (elements.length && JSON.stringify(report).length > 1580) {
    elements.pop();
    targets.pop();
    report.truncated = true;
  }
  window[transientKey] = { id: request.snapshot, targets };
  return report;
}
