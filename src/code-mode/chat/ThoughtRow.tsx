import { Lightbulb } from 'lucide-react';

export default function ThoughtRow({ label }: { label: string }) {
  return (
    <div className="cm-thought">
      <Lightbulb size={13} strokeWidth={1.8} aria-hidden />
      <span>{label}</span>
    </div>
  );
}
