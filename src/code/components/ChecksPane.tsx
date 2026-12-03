import ToolActivity from './ToolActivity';
import type { TaskAction } from '../taskActivity';

export default function ChecksPane({ actions }: { actions: TaskAction[] }) {
  const commands = actions.filter((action) => action.kind === 'command').reverse();
  return (
    <section className="code-checks-pane" aria-label="Task command history">
      <h2>Checks and commands</h2>
      {commands.length ? commands.map((command) => (
        <ToolActivity key={command.call.id} actions={[command]} />
      )) : <p>Command results for this task will appear here.</p>}
    </section>
  );
}
