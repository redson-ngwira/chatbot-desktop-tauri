import type { AccountDestination } from '../account/types';
export const helpArticles: {
  id: string;
  title: string;
  summary: string;
  paragraphs: string[];
  action?: { label: string; destination: AccountDestination };
}[] = [
  {
    id: 'modes',
    title: 'Chat, Work and Code',
    summary: 'Choose how Redchats should help.',
    paragraphs: [
      'Use Chat for questions, writing, brainstorming, file analysis, and short tasks you want to guide turn by turn. Attach source material and tell Redchats what you want back.',
      'Use Work for a task with several steps or a finished deliverable. Describe the outcome and constraints, attach the source files, and review the result in the conversation. Work may wait for a decision or approval before continuing.',
      'Open Code in the desktop app for changes to a local project. Open its folder, then choose Ask to explore, Plan to propose an approach, or Build to use editing and verification tools. Apply staged changes from Review. Available project checks depend on your platform and installed tools.',
    ],
  },
  {
    id: 'temporary-chat',
    title: 'Use Temporary Chat',
    summary: 'Have a conversation outside your saved history.',
    paragraphs: [
      'On the web, open a new chat and select Temporary chat in the toolbar. On desktop, choose New Temporary Chat from the File menu. Leave the temporary chat to clear the conversation from the interface.',
      'Temporary chats stay out of conversation history and do not use saved memory. Messages are sent to the selected model provider for the reply. This mode supports text conversations.',
    ],
  },
  {
    id: 'pdfs-and-documents',
    title: 'Create and open PDFs and documents',
    summary: 'Generate a file, preview it, and download the original.',
    paragraphs: [
      'Ask for a PDF, Word document, spreadsheet, or slide deck. Describe who will use it, what it needs to contain, and any formatting, data, or sources to incorporate.',
      'After generation, open the attached file card to preview it or use its download button. The card shows the stored file size. PDFs can be paged and zoomed in the preview. Download the original for printing or editing in a compatible application.',
      'Available generation tools and supported inputs depend on your server and selected model. If you attach an existing document, say what to preserve and what to change.',
    ],
  },
  {
    id: 'image-search',
    title: 'Find public images',
    summary: 'Search for existing photos and open their sources.',
    paragraphs: [
      'In Chat or Work, ask for photos or images of a subject. A specific subject, place, or time makes the results more relevant. Example: Show me photos of Lake Malawi.',
      'Image results link to the source when available. Open the source for attribution and license details before using an image elsewhere. You can separately ask Redchats to generate an original image when image generation is available.',
    ],
  },
  {
    id: 'connect-apps',
    title: 'Connect and use apps',
    summary: 'Link an account, choose tools, and use the app in Chat or Work.',
    paragraphs: [
      'Open Apps, choose a service, then select Connect account. For sign-in connections, complete authorization in your browser while signed in to the same Redchats account. Desktop opens your default browser and updates when it sees the saved connection.',
      'After connecting, select the app in the composer or enable it for automatic use in the app settings. Describe what you want to do. Redchats discovers matching granted tools and asks you to approve Composio actions before running them.',
      'If the account is connected but no tools are available, open its settings and choose Refresh tools. To switch accounts, disconnect the old account first.',
    ],
  },
  {
    id: 'google-sign-in',
    title: 'Sign in with Google',
    summary: 'Use Google on the web or from the desktop app.',
    paragraphs: [
      'Choose Continue with Google. On desktop, Redchats opens your default browser. Sign in to Google, then enter the one-time code shown in the browser back in Redchats Desktop.',
      'On your first Google sign-in, review your display name and choose whether to share your age. Google sign-in does not require a Redchats password.',
      'If the email is already registered with Redchats, sign in using your existing method and link Google in account settings.',
    ],
  },
  {
    id: 'getting-started',
    title: 'Start a conversation',
    summary: 'Choose a model, write a message and keep your conversations organized.',
    paragraphs: [
      'Choose an available model at the top of the chat, write your message and send it. If provider access has not been configured, the app asks you to finish setup.',
      'Conversations are saved to your account. Use the sidebar menu beside a conversation to rename, pin or delete it. A model can generate its title after the first exchange.',
    ],
  },
  {
    id: 'find-chats',
    title: 'Find an earlier chat',
    summary: 'Search conversation titles and messages.',
    paragraphs: [
      'Open Search conversations in the sidebar or use Ctrl/Cmd+K. An empty search shows recently opened chats. Type words from a title or message, then use the arrow keys and Enter to open a result.',
      'All chats and Pinned chats filter your search. The final word can be a partial word. Selecting a message match opens that message. File contents are not searched by this dialog.',
    ],
  },
  {
    id: 'skills',
    title: 'Reuse instructions with Skills',
    summary: 'Create a routine once and select it when you need it.',
    paragraphs: [
      'Open Skills in the sidebar or Add files and tools in the composer. Create your own instructions, customize a template, import a Markdown or skill package, or choose Create with chat to draft a reusable workflow. Review the draft and save it before selecting the skill.',
      'Select up to three skills for a response. They remain selected in the current conversation until you remove them. New chat clears the selection; Start chat with this skill opens a new conversation with that skill selected.',
      'Skills supply instructions to the connected model. They do not grant extra tools or run bundled scripts. Research still needs Search enabled for live sources. Document skills use the existing Word and Excel generation capabilities.',
      'Each response records the skill names and revisions supplied. Reopening a chat restores the latest response selection, while future responses use current saved instructions. A deleted or disabled skill must be removed or enabled before reuse.',
      'Imports are reviewed before saving. ZIP packages need one SKILL.md; extra assets and scripts are not installed. Export Markdown to keep a portable copy of your instructions.',
    ],
  },
  {
    id: 'projects',
    title: 'Keep work together in projects',
    summary: 'Organize chats with shared instructions and reference files.',
    paragraphs: [
      'Open Projects in the sidebar, create a named project and start a chat from its Chats section. Use a conversation menu to move an existing chat into or out of a project.',
      'Project instructions apply to future responses alongside account instructions. Account memory is neither retrieved nor learned from project chats. Project chats do not automatically read other chats in the folder.',
      'Link text, code, Word or Excel files from your library, or upload a reference file. The assistant receives bounded excerpts, up to 12 KB per file and 48 KB total within the conversation context limit. PDFs, images and audio belong on individual messages.',
      'Deleting a project requires typing DELETE PROJECT and keeps its conversations and uploaded files. Unlink reference files before deleting those uploads from the file library.',
    ],
  },
  {
    id: 'memory',
    title: 'Manage personalization and memory',
    summary: 'Control custom instructions and what is remembered.',
    paragraphs: [
      'Custom instructions tell the connected model how you prefer it to respond. Saved memory can supply relevant details across conversations.',
      'You can inspect, correct or remove saved memories and control automatic memory learning from Personalization. Memory is not a guarantee that every detail from every conversation will be recalled.',
      'The memory control in the composer lets you skip memory for a message. Only include details you want the connected provider to receive.',
    ],
    action: { label: 'Open Personalization', destination: 'personalization' },
  },
  {
    id: 'library',
    title: 'Find files and generated outputs',
    summary: 'Browse images, documents and uploads in your private library.',
    paragraphs: [
      'Open Library or Images in the sidebar. Search filenames, choose a file category, filter generated/uploaded sources, or view Favorites. Switch between grid and list layouts and load additional pages as needed.',
      'Open a file for its preview, download, filename and source conversations/projects. Use in chat attaches the existing file to your current composer. Create actions start a new Word, Excel or image request in chat.',
      'Conversation references can point to a saved response version; these open response history. Linked project files and saved message/version attachments are retained. An unused upload can be permanently deleted after confirmation.',
      'Thumbnails load smaller image previews. Choose Load original image for the full file. Text, Word and Excel previews are limited views; spreadsheet formulas and scripts are not evaluated. PDFs can also be opened in the preview.',
    ],
  },
  {
    id: 'files',
    title: 'Use files, images and voice',
    summary: 'Find attachments and understand model-dependent capabilities.',
    paragraphs: [
      'Use Add files and tools in the composer to attach supported files. The available formats and generation tools depend on the server and the chosen model.',
      'Recording a voice message produces a transcript you can review. Voice conversation uses turn-based recording and spoken replies when transcription and speech are configured.',
      'Generated file cards provide downloads. Choosing a spreadsheet or document generation tool does not provide every feature of a full office editor.',
    ],
  },
  {
    id: 'archives',
    title: 'Archive, restore or clear your chat history',
    summary: 'Hide a conversation without deleting it, or manage chats in bulk.',
    paragraphs: [
      'Use Archive in a conversation’s sidebar menu to hide it from the active list. Archived conversations remain readable. Open Archived chats from your account menu or Data controls to restore them.',
      'Search has an Archived filter. When an archived chat is open, restore it to send another message. You can select up to 100 archived conversations for bulk restoration or deletion.',
      'Archive-all, restore-all and delete-all controls are in Data controls. Permanent deletion requires a typed confirmation and cannot be undone. Deleting conversations does not clear your separate saved memories or account file library.',
    ],
    action: { label: 'Open Archived chats', destination: 'archived' },
  },
  {
    id: 'privacy',
    title: 'Your account and private data',
    summary: 'Review sessions, export your data or delete your account.',
    paragraphs: [
      'The profile overview is visible only to your signed-in account. It does not publish a profile, your email, your activity or your conversations.',
      'Data controls provides an account export. Account deletion requires your password and email confirmation and removes account-owned data. Deleted records no longer contribute to your activity overview.',
      'Messages and selected context are sent to the configured model provider when you request a response. Provider policies can differ; the app does not claim a universal provider retention policy.',
    ],
    action: { label: 'Open Data controls', destination: 'data' },
  },
  {
    id: 'security',
    title: 'Passwords and signed-in devices',
    summary: 'Change your password and revoke other sessions.',
    paragraphs: [
      'Security lists your signed-in devices and identifies the current session. You can revoke another session or all other sessions.',
      'Changing your password requires your current password and revokes other sessions. Account details shows your email. This app currently does not offer passkeys, multi-factor authentication or email changes.',
    ],
    action: { label: 'Open Security', destination: 'security' },
  },
  {
    id: 'troubleshooting',
    title: 'Recover from a failed response',
    summary: 'Handle connection failures and configuration problems.',
    paragraphs: [
      'If the connection ends during a response, the partial answer may remain available. Reopen the chat or use the retry control. Confirm the selected model has provider access if the app asks for setup.',
      'Use Report a problem for reproducible issues. Include what you expected and what happened. A report is saved to this workspace; no automatic email or guaranteed support response is configured. Never include passwords or API keys.',
    ],
  },
];
