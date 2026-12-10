# Generate and preview Agent canvases

New Canvas and `/canvas <request>` use the normal Agent turn. The desktop adds the canvas document format to the inference request and records a transcript card after a successful write of a recognized `.canvas.json` file. The card opens that file from the conversation workspace. The Canvas list discovers it again after restart.

A canvas document carries plain data for text, stats, tables, and bar and line charts. The desktop validates the data and renders it with the existing first-party components, including table filtering and sorting. Workspace JavaScript is no longer evaluated in the application webview. Existing `.canvas.tsx` files remain visible as source, and the application no longer allows unsafe eval in its script policy.

This decision replaces the earlier execution of local TypeScript components in the main webview. Arbitrary executable React canvases and broader design controls are separate work. Builds and verification inside the installed app remain pending.
