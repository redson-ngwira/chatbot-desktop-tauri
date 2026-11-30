import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CornerDownLeft,
  Archive,
  MessageCircle,
  PenLine,
  Pin,
  Search,
} from 'lucide-react';
import Modal from '../../shared/ui/Modal';
import { useConversationSearch, type SearchHit } from './useConversationSearch';
import SearchHighlight from './SearchHighlight';
import './search.css';

interface Props {
  onClose: () => void;
  onOpen: (hit: SearchHit) => void;
  onNew: () => void;
  busy: boolean;
}
export default function SearchDialog({ onClose, onOpen, onNew, busy }: Props) {
  const [text, setText] = useState('');
  const [archived, setArchived] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const { results, hasMore, loading, loadingMore, error, loadMore, retry } = useConversationSearch(
    text,
    pinned,
    archived ? 'archived' : 'all',
  );
  const searching = !!text.trim();
  useEffect(() => {
    setActive(0);
  }, [text, pinned, archived]);
  useEffect(() => {
    document.getElementById(`search-hit-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  function choose(hit: SearchHit) {
    if (!busy && !loading) onOpen(hit);
  }
  function chooseFilter(value: boolean) {
    setArchived(false);
    setPinned(value);
    input.current?.focus();
  }
  const opened = results.filter((hit) => hit.openedAt > 0);
  // Server orders visits first on the empty query. Keep every returned item visible.
  const lastOpened = new Set(opened.slice(0, 5).map((hit) => hit.conversation.id));
  let previousGroup = '';
  return (
    <Modal title="Search conversations" onClose={onClose} wide>
      <div className="conversation-search">
        <div className="conversation-search-input">
          <Search size={20} aria-hidden="true" />
          <input
            ref={input}
            data-autofocus
            type="text"
            role="combobox"
            aria-label="Search your chats"
            placeholder="Search your chats…"
            autoComplete="off"
            spellCheck={false}
            aria-controls="conversation-search-results"
            aria-expanded="true"
            aria-autocomplete="list"
            aria-activedescendant={!loading && results[active] ? `search-hit-${active}` : undefined}
            value={text}
            maxLength={200}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
                event.preventDefault();
                chooseFilter(event.key === 'ArrowRight');
                return;
              }
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                if (results.length)
                  setActive(
                    (value) =>
                      (value + (event.key === 'ArrowDown' ? 1 : -1) + results.length) %
                      results.length,
                  );
              }
              if (event.key === 'Enter' && results[active] && !loading) {
                event.preventDefault();
                choose(results[active]);
              }
            }}
          />
          {text && (
            <button
              className="conversation-search-clear"
              aria-label="Clear search"
              onClick={() => {
                setText('');
                input.current?.focus();
              }}
            >
              Clear
            </button>
          )}
        </div>
        <div className="conversation-search-filters" aria-label="Search filters">
          <button aria-pressed={!pinned && !archived} onClick={() => chooseFilter(false)}>
            All chats
          </button>
          <button aria-pressed={pinned && !archived} onClick={() => chooseFilter(true)}>
            <Pin size={13} />
            Pinned chats
          </button>
          <button
            aria-pressed={archived}
            onClick={() => {
              setArchived(true);
              setPinned(false);
              input.current?.focus();
            }}
          >
            Archived
          </button>
        </div>
        <div className="conversation-search-scroll" aria-busy={loading}>
          <div role="status" className="sr-only">
            {loading
              ? 'Searching your chats'
              : `${results.length}${hasMore ? ' or more' : ''} conversations found`}
          </div>
          {loading && (
            <div className="conversation-search-loading" aria-hidden="true">
              {Array.from({ length: 5 }, (_, index) => (
                <span key={index} />
              ))}
            </div>
          )}
          {error && (
            <div className="conversation-search-error" role="alert">
              <span>{error}</span>
              <button
                className="secondary-button"
                onClick={() => (results.length ? void loadMore() : retry())}
              >
                Try again
              </button>
            </div>
          )}
          {!loading && !error && !results.length && (
            <div className="conversation-search-state">
              <Search size={26} />
              <p>
                {searching
                  ? 'No conversations found'
                  : archived
                    ? 'No archived chats yet'
                    : pinned
                      ? 'No pinned chats yet'
                      : 'No conversations yet'}
              </p>
              <span>
                {searching
                  ? 'Try another word from a title or message.'
                  : archived
                    ? 'Archive a conversation from its sidebar menu.'
                    : pinned
                      ? 'Pin a conversation from its sidebar menu.'
                      : 'Start a conversation and find it here later.'}
              </span>
            </div>
          )}
          <div
            id="conversation-search-results"
            role="listbox"
            aria-label="Conversation results"
            hidden={loading}
          >
            {!loading &&
              results.map((hit, index) => {
                const group = searching
                  ? 'Search results'
                  : archived
                    ? 'Archived chats'
                    : lastOpened.has(hit.conversation.id)
                      ? 'Last opened'
                      : 'Recent chats';
                const heading = group !== previousGroup;
                previousGroup = group;
                return (
                  <div key={hit.conversation.id}>
                    {heading && <div className="conversation-search-group">{group}</div>}
                    <div
                      id={`search-hit-${index}`}
                      role="option"
                      aria-selected={active === index}
                      aria-disabled={busy}
                      className="conversation-search-hit"
                      onMouseEnter={() => setActive(index)}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => choose(hit)}
                    >
                      <MessageCircle size={18} aria-hidden="true" />
                      <div>
                        <div className="conversation-search-title">
                          <span>
                            <SearchHighlight text={hit.conversation.title} query={text} />
                          </span>
                          {hit.conversation.pinned && <Pin size={12} aria-label="Pinned" />}
                          {hit.conversation.archived && !archived && (
                            <Archive size={13} aria-label="Archived" />
                          )}
                        </div>
                        {searching && hit.excerpt && (
                          <p>
                            <SearchHighlight text={hit.excerpt} query={text} />
                          </p>
                        )}
                      </div>
                      <CornerDownLeft
                        size={15}
                        className="conversation-search-enter"
                        aria-hidden="true"
                      />
                    </div>
                  </div>
                );
              })}
          </div>
          {!loading && hasMore && (
            <button
              className="conversation-search-more"
              onClick={() => void loadMore()}
              disabled={loadingMore}
            >
              {loadingMore ? 'Loading…' : 'Load more results'}
            </button>
          )}
        </div>
        <div className="conversation-search-actions">
          <button disabled={busy} onClick={onNew}>
            <PenLine size={17} />
            New conversation
          </button>
          {busy && <span>Stop the response to switch chats.</span>}
        </div>
        <footer className="conversation-search-footer">
          <span>
            <kbd>
              <ArrowUp size={11} />
            </kbd>
            <kbd>
              <ArrowDown size={11} />
            </kbd>
            Navigate
          </span>
          <span>
            <kbd>
              <CornerDownLeft size={11} />
            </kbd>
            Open
          </span>
          <span>
            <kbd>Esc</kbd>Close
          </span>
        </footer>
      </div>
    </Modal>
  );
}
