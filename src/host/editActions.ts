export type EditAction = 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'delete' | 'select-all';

type Field = HTMLInputElement | HTMLTextAreaElement;
type Target = { field: Field; start: number; end: number; value: string } | { editor?: HTMLElement; range?: Range };

export const selectModifier = /mac|iphone|ipad/i.test(globalThis.navigator?.platform ?? '') ? '⌘' : 'Ctrl+';

function fieldOf(element: Element | null): Field | undefined {
  if (element instanceof HTMLTextAreaElement ||
      (element instanceof HTMLInputElement && /^(text|search|tel|url|password)$/.test(element.type))) {
    return element.disabled ? undefined : element;
  }
}

export function captureEditTarget(element: Element | null = document.activeElement): Target {
  const field = fieldOf(element);
  if (field) return { field, start: field.selectionStart ?? 0, end: field.selectionEnd ?? 0, value: field.value };
  const selection = window.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : undefined;
  const editable = element?.closest<HTMLElement>('[contenteditable]:not([contenteditable="false"])');
  const editor = editable?.isContentEditable ? editable : undefined;
  return { editor, range: editor && range && !editor.contains(range.commonAncestorContainer) ? undefined : range };
}

export function canEdit(action: EditAction, target: Target) {
  const field = 'field' in target ? target.field : undefined;
  const selection = field && 'field' in target ? target.start < target.end : 'range' in target && !!target.range && !target.range.collapsed;
  const writable = field ? !field.readOnly && !field.disabled : 'editor' in target && !!target.editor;
  if (action === 'copy') return !!selection && !(field instanceof HTMLInputElement && field.type === 'password');
  if (action === 'cut') return !!selection && writable && !(field instanceof HTMLInputElement && field.type === 'password');
  if (action === 'select-all') return true;
  return writable;
}

function restore(target: Target) {
  if ('field' in target) {
    if (!target.field.isConnected || target.field.disabled || target.field.value !== target.value) return false;
    target.field.focus({ preventScroll: true });
    target.field.setSelectionRange(target.start, target.end);
    return true;
  }
  if (target.editor && !target.editor.isConnected) return false;
  target.editor?.focus({ preventScroll: true });
  if (target.range) {
    const anchor = target.range.commonAncestorContainer;
    if (!anchor.isConnected || (target.editor && !target.editor.contains(anchor))) return false;
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(target.range);
  }
  return true;
}

function selectedText(target: Target) {
  return 'field' in target ? target.value.slice(target.start, target.end) : target.range?.toString() ?? '';
}

export async function runEdit(action: EditAction, target: Target): Promise<string> {
  if (!canEdit(action, target) || !restore(target)) return 'Focus a text field or select text first.';
  if (action === 'select-all' && 'field' in target) {
    target.field.select();
    return '';
  }
  if (action === 'paste') {
    if (document.execCommand('paste')) return '';
    try {
      const text = await navigator.clipboard.readText();
      const element = 'field' in target ? target.field : target.editor;
      if (!text || document.activeElement !== element || !restore(target)) return '';
      if (document.execCommand('insertText', false, text)) return '';
    } catch {
      // Some embedded webviews allow the platform Paste shortcut only.
    }
    return `Paste from your keyboard with ${selectModifier}V.`;
  }
  const command = action === 'select-all' ? 'selectAll' : action === 'delete' ? 'forwardDelete' : action;
  if (document.execCommand(command)) return '';
  if ((action === 'copy' || action === 'cut') && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(selectedText(target));
      if (action === 'copy') return '';
      const element = 'field' in target ? target.field : target.editor;
      if (document.activeElement === element && restore(target) && document.execCommand('delete')) return '';
      return 'Copied the selection. Use Delete to remove it.';
    } catch {
      return 'Clipboard access is unavailable. Use the keyboard shortcut.';
    }
  }
  return action === 'undo' || action === 'redo' ? 'No edit history is available here.' : '';
}
