export default function FileTextPreview({ name, content }: { name: string; content: string }) {
  const limit = 24000;
  return (
    <details className="file-text-preview">
      <summary aria-label={`Preview text from ${name}`}>Preview extracted text</summary>
      <pre tabIndex={0} aria-label={`Text from ${name}`}>
        {content.slice(0, limit)}
      </pre>
      {content.length > limit && (
        <small>Showing the first 24,000 characters. Download the file for the full content.</small>
      )}
    </details>
  );
}
