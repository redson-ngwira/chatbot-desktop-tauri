export default function UserBubble({ text }: { text: string }) {
  return (
    <div className="cm-user-row">
      <div className="cm-user-bubble">{text}</div>
    </div>
  );
}
