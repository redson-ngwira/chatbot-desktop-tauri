import { isNativeClient } from '../../shared/lib/client';

export default function KeyboardShortcuts({ sendWithEnter }: { sendWithEnter: boolean }) {
  const modifier = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '') ? '⌘' : 'Ctrl';
  const groups = [
    ...(isNativeClient() ? [{
      label: 'Desktop menus',
      rows: [
        ['New chat', `${modifier} + N`],
        ['New temporary chat', `${modifier} + Shift + N`],
        ['Find', `${modifier} + F`],
        ['Settings', `${modifier} + ,`],
        ['Keyboard shortcuts', `${modifier} + /`],
        ['Toggle full screen', 'F11'],
      ],
    }] : []),
    {
      label: 'Anywhere in chat',
      rows: [
        ['Search conversations', `${modifier} + K`],
        ['New conversation', `${modifier} + Shift + O`],
        ['Close a dialog or popup', 'Esc'],
      ],
    },
    {
      label: 'Writing a message',
      rows: [
        ['Send message', sendWithEnter ? 'Enter' : `${modifier} + Enter`],
        ['Insert a new line', sendWithEnter ? 'Shift + Enter' : 'Enter'],
      ],
    },
    {
      label: 'Search results',
      rows: [
        ['Move through results', '↑ / ↓'],
        ['Open selected result', 'Enter'],
        ['All chats / Pinned chats', 'Alt + ← / →'],
      ],
    },
    {
      label: 'Account menu',
      rows: [
        ['Move between items', '↑ / ↓'],
        ['First / last item', 'Home / End'],
        ['Open / return from submenu', '→ / ←'],
        ['Find an item by its name', 'Type its first letters'],
      ],
    },
  ];
  return (
    <div className="help-shortcuts">
      {groups.map((group) => (
        <section key={group.label}>
          <h3>{group.label}</h3>
          <dl>
            {group.rows.map(([label, keys]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  <kbd>{keys}</kbd>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <p>
        Shortcuts apply while their corresponding interface is open. Text composition keeps its
        normal keyboard behavior.
      </p>
    </div>
  );
}
