# Library viewer status

Status of the shared UI copied from `../website/packages/chat-ui`.

## Implemented in the frontend

- File actions wired to existing backend endpoints: Rename, Favorites, Move to folder, Delete, New folder.
- Share dialog backed by `/api/uploads/{file}/share`.
- Version history with upload and restore backed by `/api/uploads/{file}/versions`.
- Presentation viewer with filmstrip, collapse, arrow-key navigation, Present and Present with notes. Speaker notes come from the PPTX preview's `notes` field.
- PDF pages rendered client-side by pdf.js using `/api/uploads/{file}/inline`.
- Image tools: markup, comment, remove background, erase, resize, backed by `/api/uploads/{file}/edit` and `/api/uploads/{file}/comments`.
- Ask about this file attaches the file and returns to chat; the composer accepts typed or dictated text.

## Verified

- Website `typecheck`, `check:architecture`, `build`: pass.
- Desktop `npm run build` and `npx tauri build --debug --no-bundle`: pass.
- pdf.js worker asset is emitted in `dist/assets/` for both web and Tauri builds.

## Dependencies still open

- Google Drive / connector folders need OAuth credentials, consent configuration, token storage and a sync policy. No credentials were added.
- Background removal handles solid, border-connected backgrounds only; general subject segmentation needs a model or external service.
- A dedicated file-scoped question endpoint with citations is not implemented; the existing attach-to-chat flow is used.
- The backend `/preview` route still returns 415 for PDFs. PDFs render client-side only.
- These frontend changes have not been verified against a live deployed backend or a running desktop session; the build is not proof of live behavior.
EOF