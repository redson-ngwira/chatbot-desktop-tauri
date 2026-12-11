// Prompt-mode resolution/suggestion (split from composerLogic).

import type { ComposerMode } from './composerLogic.ts';

export function resolvePromptMode(text: string, selected: ComposerMode): { text: string; mode: ComposerMode } {
  const command = /^\/(agent|ask|plan|debug|multitask)\s+([\s\S]+)$/i.exec(text.trim());
  const mode = command?.[1].toLowerCase();
  if (command && mode) {
    return { text: command[2].trim(), mode: mode === 'agent' ? 'code' : mode as ComposerMode };
  }
  return { text: text.trim(), mode: selected };
}

export function suggestComposerMode(text: string, selected: ComposerMode): 'ask' | 'plan' | 'debug' | null {
  if (selected !== 'code' || text.trim().startsWith('/')) return null;
  const prompt = text.trim();
  if (/^(?:please\s+)?(?:make|write|draft|create|outline) (?:me )?(?:an? )?(?:implementation )?plan\b/i.test(prompt)) return 'plan';
  if (/^(?:please\s+)?(?:diagnose|investigate)\b/i.test(prompt) && !/\b(?:fix|repair|change)\b/i.test(prompt)) return 'debug';
  if (/^(?:please\s+)?(?:explain|tell me|what does|how does)\b/i.test(prompt) && !/\b(?:fix|implement|edit|build)\b/i.test(prompt)) return 'ask';
  return null;
}
