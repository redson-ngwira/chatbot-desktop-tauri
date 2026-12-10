(expectedUrl) => {
  if (location.href !== expectedUrl) return null;
  const label = (text) => (text || '').replace(/\s+/g, ' ').trim().slice(0, 90);
  const elements = [];
  const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_ELEMENT);
  const selector = 'h1,h2,h3,h4,h5,h6,button,a[href],label,select,textarea,input,[role="button"],[role="link"]';
  let inspected = 0;
  while (inspected++ < 4500 && elements.length < 24) {
    const element = walker.nextNode();
    if (!element) break;
    if (!element.matches(selector) ||
        element.matches('input[type="password"],input[type="hidden"]') ||
        element.closest('[hidden],[inert],[aria-hidden="true"],[contenteditable]')) continue;
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height || getComputedStyle(element).visibility !== 'visible') continue;
    const name = element.tagName.toLowerCase();
    const control = name === 'input' || name === 'select' || name === 'textarea';
    const text = label(element.getAttribute('aria-label') ||
      (control ? element.labels?.[0]?.innerText : (element.firstElementChild ? '' : element.textContent)));
    const role = label(element.getAttribute('role'));
    const disabled = element.matches(':disabled,[aria-disabled="true"]') ? ' (disabled)' : '';
    elements.push([role.slice(0, 24) || name, text.slice(0, 48) + disabled]);
  }
  return {
    title: label(document.title),
    viewport: { width: innerWidth, height: innerHeight },
    document: {
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
    },
    elements,
    truncated: inspected > 4500 || elements.length === 24,
  };
}
