export default function UserBubble({ text }: { text: string }) {
  // Screenshot 01_15_55: a sent `/canvas …` message keeps an orange
  // `/canvas` prefix span; every other user text renders plain.
  const isCanvas = text.startsWith('/canvas ');
  return (
    <div className="cm-user-row">
      <div className="cm-user-bubble">
        {isCanvas ? (
          <>
            <span className="cm-user-slash">/canvas</span>
            {text.slice('/canvas'.length)}
          </>
        ) : (
          text
        )}
      </div>
    </div>
  );
}
