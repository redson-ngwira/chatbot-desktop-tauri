// Redchats navigation uses open corners and a forward-returning line, echoing
// the reply ribbon in the brand mark. Utility controls keep familiar symbols.
export default function NavigationGlyph({
  name,
  size = 20,
}: {
  name: 'chat' | 'library' | 'plugins' | 'models' | 'voice';
  size?: number;
}) {
  const paths = {
    voice: 'M3 13h2.5l2-4 3.5 8 3-11 3 7h4M17 17h3l-3 3',
    chat: 'M5 17V8a3 3 0 0 1 3-3h9M10 19h7a3 3 0 0 0 3-3v-5M9 12h7m-3-3 3 3-3 3M5 17v3l4-3',
    library: 'M5 5v14h5M9 5h10v14h-5V9H9M9 5v4H5m9 5h5',
    plugins: 'M4 8h6V4h4v4h6v6h-6v6h-4v-6H4V8Zm6 2v4m4-4h-4',
    models: 'M4 7h10l3 3-3 3H4V7Zm3 10h10l3-3M7 13v4',
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
