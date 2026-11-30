import * as Menu from '@radix-ui/react-dropdown-menu';
import { useEffect, useState } from 'react';
import { Copy, Download, Link, Share2, Upload, Unlink } from 'lucide-react';
import { clientFetch } from '../../shared/lib/client';
import type { Conversation, Message } from '../../shared/types';
import { conversationText } from '../chat/exportConversation';

export default function ShareConversation({
  conversation,
  messages,
  disabled,
  onExport,
}: {
  conversation: Conversation;
  messages: Message[];
  disabled: boolean;
  onExport: () => void;
}) {
  const [notice, setNotice] = useState('');
  const [publicPath, setPublicPath] = useState('');
  const [updating, setUpdating] = useState(false);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 4000);
    return () => clearTimeout(timer);
  }, [notice]);
  const endpoint = `/api/conversations/${encodeURIComponent(conversation.id)}/share`;
  async function readPublicLink() {
    try {
      const response = await clientFetch(endpoint);
      if (response.ok)
        setPublicPath(((await response.json()) as { path?: string } | null)?.path || '');
    } catch {
      setPublicPath('');
    }
  }
  async function updatePublicLink(revoke: boolean) {
    if (
      !revoke &&
      !window.confirm(
        'Create a public link to the current conversation text? Anyone with the link can read it. File attachments and app metadata are excluded. Updates require a new link.',
      )
    )
      return;
    setUpdating(true);
    try {
      const response = await clientFetch(endpoint, { method: revoke ? 'DELETE' : 'POST' });
      const result = (await response.json()) as { path?: string; error?: string };
      if (!response.ok) throw new Error(result.error || 'The public link could not be updated.');
      setPublicPath(result.path || '');
      setNotice(revoke ? 'Public link revoked.' : 'Public link created.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The public link could not be updated.');
    } finally {
      setUpdating(false);
    }
  }
  async function copyPublicLink() {
    try {
      await navigator.clipboard.writeText(new URL(publicPath, window.location.origin).href);
      setNotice('Public link copied.');
    } catch {
      setNotice('Open the public link and copy it from the address bar.');
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(conversationText(conversation, messages, false));
      setNotice('Conversation copied.');
    } catch {
      setNotice('Copy is unavailable. Download the conversation instead.');
    }
  }
  async function share() {
    try {
      await navigator.share({
        title: conversation.title,
        text: conversationText(conversation, messages, false),
      });
    } catch (error) {
      if ((error as Error).name !== 'AbortError')
        setNotice('Sharing is unavailable. Copy or download the conversation instead.');
    }
  }
  return (
    <div className="share-conversation">
      <Menu.Root
        onOpenChange={(open) => {
          if (open) void readPublicLink();
        }}
      >
        <Menu.Trigger className="share-trigger" disabled={disabled} aria-label="Share conversation">
          <Upload size={17} strokeWidth={1.7} />
          <span>Share</span>
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content className="workspace-menu" align="end" sideOffset={8} collisionPadding={12}>
            <Menu.Label className="workspace-menu-label">
              Share a copy of this conversation
            </Menu.Label>
            <Menu.Item className="workspace-menu-item" onSelect={() => void copy()}>
              <Copy size={16} />
              Copy conversation
            </Menu.Item>
            {typeof navigator.share === 'function' && (
              <Menu.Item className="workspace-menu-item" onSelect={() => void share()}>
                <Share2 size={16} />
                Share using…
              </Menu.Item>
            )}
            <Menu.Item
              className="workspace-menu-item"
              disabled={updating}
              onSelect={() => void (publicPath ? copyPublicLink() : updatePublicLink(false))}
            >
              <Link size={16} />
              {publicPath ? 'Copy public link' : 'Create public link'}
            </Menu.Item>
            {publicPath && (
              <>
                <Menu.Item asChild>
                  <a
                    className="workspace-menu-item"
                    href={publicPath}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open public link
                  </a>
                </Menu.Item>
                <Menu.Item
                  className="workspace-menu-item"
                  disabled={updating}
                  onSelect={() => void updatePublicLink(true)}
                >
                  <Unlink size={16} /> Revoke public link
                </Menu.Item>
              </>
            )}
            <Menu.Item className="workspace-menu-item" onSelect={onExport}>
              <Download size={16} />
              Download Markdown
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      {notice && (
        <div className="share-notice" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}
