use serde::Deserialize;
use std::sync::{Arc, atomic::AtomicBool};
use tauri::State;

use super::execution::ToolKind;
use super::files;
use super::state::CodeStore;
use super::{changes, checks};

fn parse<T: serde::de::DeserializeOwned>(arguments: &str) -> Result<T, String> {
    let value: serde_json::Value = serde_json::from_str(arguments)
        .map_err(|_| "The tool arguments are not valid JSON.".to_string())?;
    serde_json::from_value(value)
        .map_err(|_| "The tool arguments do not match its definition.".to_string())
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct PathInput {
    path: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub(super) struct ReadInput {
    path: String,
    start_line: Option<usize>,
    line_count: Option<usize>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct SearchInput {
    path: String,
    query: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct WriteInput {
    path: String,
    content: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub(super) struct EditInput {
    path: String,
    old_text: String,
    new_text: String,
}

pub(super) enum Tool {
    List(PathInput),
    Read(ReadInput),
    Search(SearchInput),
    Write(WriteInput),
    Edit(EditInput),
    Check(checks::ProjectCheck),
    Command(checks::ProjectCommand),
}

impl Tool {
    pub(super) fn parse(name: &str, arguments: &str) -> Result<Self, String> {
        match name {
            "list_files" => parse(arguments).map(Self::List),
            "read_file" => parse(arguments).map(Self::Read),
            "search_files" => parse(arguments).map(Self::Search),
            "write_file" => parse(arguments).map(Self::Write),
            "edit_file" => parse(arguments).map(Self::Edit),
            "run_project_check" => parse(arguments).map(Self::Check),
            "run_project_command" => {
                let command: checks::ProjectCommand = parse(arguments)?;
                command.validate()?;
                Ok(Self::Command(command))
            }
            _ => Err("This tool is unavailable in the desktop coding runtime.".into()),
        }
    }

    pub(super) fn kind(&self) -> ToolKind {
        match self {
            Self::List(_) | Self::Read(_) | Self::Search(_) => ToolKind::Read,
            Self::Write(_) | Self::Edit(_) => ToolKind::Edit,
            Self::Check(_) | Self::Command(_) => ToolKind::Check,
        }
    }

    pub(super) async fn execute(
        self,
        state: &State<'_, CodeStore>,
        task_id: &str,
        stopped: Arc<AtomicBool>,
        output: Option<tauri::ipc::Channel<checks::CommandOutput>>,
    ) -> Result<String, String> {
        match self {
            Self::List(input) => {
                files::list_for_task(state, task_id, &input.path)
                    .await
                    .map(|entries| {
                        if entries.is_empty() {
                            return "No available source entries.".into();
                        }
                        entries
                            .into_iter()
                            .map(|entry| {
                                if entry.directory {
                                    format!("{}/", entry.path)
                                } else {
                                    entry.path
                                }
                            })
                            .collect::<Vec<_>>()
                            .join("\n")
                    })
            }
            Self::Read(input) => {
                let (source, is_proposed) =
                    changes::read_for_task(state, task_id, &input.path).await?;
                let lines = files::read_lines(&source, input.start_line, input.line_count)?;
                if is_proposed {
                    Ok(format!(
                        "Proposed version for this task. Working file is unchanged.\n{lines}"
                    ))
                } else {
                    Ok(lines)
                }
            }
            Self::Search(input) => {
                files::search_for_task(state, task_id, &input.path, input.query).await
            }
            Self::Write(input) => changes::stage_write(state, task_id, input.path, input.content)
                .await
                .map(|change| {
                    format!(
                        "Staged a reviewable write to {} (id {}).",
                        change.path, change.id
                    )
                }),
            Self::Edit(input) => {
                changes::stage_edit(state, task_id, input.path, input.old_text, input.new_text)
                    .await
                    .map(|change| {
                        format!(
                            "Staged a reviewable edit to {} (id {}).",
                            change.path, change.id
                        )
                    })
            }
            Self::Check(input) => checks::run(state, task_id, input, stopped, output).await,
            Self::Command(input) => {
                checks::run_command(state, task_id, input, stopped, output).await
            }
        }
    }
}
