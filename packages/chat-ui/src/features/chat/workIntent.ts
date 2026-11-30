const standingRule =
  /^(?:please\s+)?(?:remember this rule|save this as a project rule|for future work in this project)\s*:\s*([\s\S]+)$/i;

export function projectRuleFromPrompt(draft: string) {
  return standingRule.exec(draft.trim())?.[1]?.trim();
}
