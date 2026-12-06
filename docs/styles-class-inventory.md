# Style class inventory (moved from src/code-next/styles/features.css barrel, 2026-12-06)

 * Class inventory (emitted -> styled here)
 *   Composer:  .cn-composer-wrap(-is-busy/-is-disabled) .cn-composer-header
 *              .cn-composer .cn-composer-context .cn-composer-queued
 *              .cn-composer-queued-label/-text/-edit/-remove
 *              .cn-composer-input .cn-composer-reason .cn-composer-hint
 *              .cn-composer-actions(-is-busy) .cn-composer-add-context
 *              .cn-composer-select .cn-composer-mode-select
 *              .cn-composer-execution-select .cn-composer-submit
 *              .cn-composer-send .cn-composer-queue .cn-composer-stop
 *   Approval:  .cn-approval-card(-is-disabled/-is-rejecting) .cn-approval-title
 *              .cn-approval-detail .cn-approval-command(-args)
 *              .cn-approval-options .cn-approval-option(-yes/-always/-no/-skip)
 *              .cn-approval-option-is-selected .cn-approval-option-key
 *              .cn-approval-option-label .cn-approval-hint .cn-approval-reason
 *              .cn-approval-reason-label/-input/-hint/-actions
 *              .cn-approval-confirm-rejection .cn-approval-cancel-rejection
 *              .cn-approval-disabled-reason
 *   Timeline:  .code-next-timeline-wrap/-timeline/-timeline-step
 *              .code-next-timeline-empty .code-next-timeline-latest
 *   Steps:     .code-next-step(-user/-assistant/-tool-group) .is-failed
 *              .is-interrupted .code-next-step-head/-status/-duration/-text
 *              .code-next-tool-list .code-next-tool .code-next-tool-label
 *              .code-next-tool-status/-detail/-meta/-arguments (+ .is-<status>)
 *   Files:     .cn-files-pane/-main/-tabs/-toolbar .cn-files-tabs__find
 *              .cn-file-tab(--active)/__select/__label/__close/__unsaved
 *              .cn-files-breadcrumbs .cn-files-breadcrumb(__segment)
 *              .cn-files-pane__open-folder/__error/__message(--empty/--error/
 *              --loading) .cn-file-tree/__filter/__filter-input/__parent
 *              .cn-file-tree__list/__item/__row(--active)/__badge/__name
 *              .cn-file-tree__message(--empty/--loading)
 *   Viewer:    .cn-code-viewer-shell/-controls .cn-code-viewer__goto
 *              .cn-code-viewer__goto-input .cn-code-viewer__copy-status
 *              .cn-code-viewer .cn-code-line-numbers .cn-code-line-number
 *              .cn-code-line-number--current .cn-code-source
 *   Review:    .cn-review/__head/__heading/__subheading/__changes/__git
 *              .cn-review__git-head/__branch/__totals/__filter/__change
 *              .cn-review__change-head/__change-path/__badge(--conflict)
 *              .cn-review__icon-button/__change-diff/__conflict/__confirm
 *              .cn-review__actions/__git-list/__git-file/__git-file-head
 *              .cn-review__git-path/__git-dot/__git-status/__git-stats
 *              .cn-review__git-error/__empty/__group/__commit/__commit-button
 *   Diff:      .cn-diff(--patch)/__body/__meta/__empty/__line(--add/--remove/
 *              --context/--meta/--ellipsis)/__sign/__no/__text/__show-all
 *   Terminal:  .cn-terminal/__head/__actions/__tabs/__tab/__session
 *              .cn-terminal__session-head/__error/__intro/__screen
 *   Browser:   .cn-browser/__head/__address/__address-row/__viewport
 *              .cn-browser__actions/__error/__details/__inspection
 *              .cn-browser__overflow/__report/__report-row
 *   Trace:     .cn-trace/__filters/__filter/__list/__row/__kind/__label
 *              .cn-trace__status/__detail/__meta/__arguments/__empty (+.is-*)
 *   Tasks:     .cn-activity-rail/__actions/__action(--primary)/__message
 *              (--loading/--error/--empty)/__error/__retry/__section/__heading
 *              .cn-projects__list/__item .cn-project-row(--active)/__icon
 *              .cn-project-row__name/__path .cn-tasks__list
 *              .cn-task-row-item .cn-task-row(--active)/__title/__badge
 *              .cn-task-row__badge--running/--awaiting-approval/--paused
 *              /--failed/--completed .cn-approval-inbox__heading/__count
 *              .cn-approval-inbox__list/__item/__row/__title/__meta
 *   Mentions:  .cn-composer-input-wrap .cn-composer-mention
 *              .cn-composer-mention-list .cn-composer-mention-option
 *              .cn-composer-mention-option-is-active
 *              .cn-composer-mention-status .cn-composer-mention-limited
 *   Editor:    .cn-code-document-editor(--dirty)/__input/__dirty/__dirty-dot
 *              /__error .cn-code-document-actions/__stage/__discard
 *              .cn-files-toolbar__actions .cn-files-pane__edit
 *   PR panel:  .cn-pr-panel/__toggle/__body/__message(--loading/--error/
 *              --notice/--empty)/__refresh/__form/__head/__field/__select
 *              .cn-pr-panel__input/__confirm/__confirm-actions/__publish
 *              .cn-pr-panel__cancel/__actions/__compare/__publish-entry
 *   Worktrees: .cn-worktrees/__head/__title/__icon-button/__message
 *              (--loading/--error/--empty)/__list/__item(--current)
 *              .cn-worktrees__item-main/__branch/__kind/__path/__current
 *              .cn-worktrees__open/__create/__create-row/__create-input
 *              .cn-worktrees__create-submit/__create-cancel/__create-hint
 *              .cn-worktrees__new
