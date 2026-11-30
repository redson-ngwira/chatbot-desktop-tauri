// Render plain text through React. Stored chat content is never treated as HTML.
export default function SearchHighlight({ text, query }: { text: string; query: string }) {
  const words =
    query
      .toLocaleLowerCase()
      .match(/[\p{L}\p{N}\p{M}]+/gu)
      ?.slice(0, 12) ?? [];
  if (!words.length) return <>{text}</>;
  const pattern = new RegExp(`(${words.sort((a, b) => b.length - a.length).join('|')})`, 'giu');
  return (
    <>
      {text
        .split(pattern)
        .map((part, index) => (index % 2 ? <mark key={index}>{part}</mark> : part))}
    </>
  );
}
