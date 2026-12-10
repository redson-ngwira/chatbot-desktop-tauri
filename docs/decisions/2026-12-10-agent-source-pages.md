# Agent source reads

The desktop turn loop uses bounded line pages for `read_file` and `read_document`. A request without a range begins at line one. A request with `startLine` and `lineCount` uses that range, and `lineCount` alone starts at line one. Each reply shows its line numbers and supplies a continuation line when the requested range has more text.

The reader can reach a short excerpt in a file larger than the old 256 KiB whole-file cap. It checks the workspace fence, scans up to 32 MiB per request, and checks turn cancellation between buffer reads. An unusually long line is labeled as clipped. The existing whole-file handler and edit checkpoint limits are separate from this read path.

The dispatch regression fixture now covers a source file over the old cap, a requested range, and the continuation after a clipped line. Build and runtime checks remain pending.
