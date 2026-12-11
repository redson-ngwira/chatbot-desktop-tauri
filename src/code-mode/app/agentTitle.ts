export async function requestAgentTitle(model: string, prompt: string, reply: string): Promise<string | null> {
  const { request } = await import('../../runtime/request.ts');
  const response = await request('/api/agent/title', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      prompt: [...prompt].slice(0, 1800).join(''),
      reply: [...reply].slice(0, 2500).join(''),
    }),
  });
  if (!response.ok) return null;
  const result = await response.json() as { title?: unknown };
  return typeof result.title === 'string' && result.title.trim() !== '' ? result.title : null;
}
