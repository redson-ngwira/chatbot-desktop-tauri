use serde::Deserialize;
use tauri::{State, ipc::Channel};

use super::files;
use super::state::{CodeEvent, CodeStore};
use super::{changes, checks};

fn parse<T: serde::de::DeserializeOwned>(arguments: &str) -> Result<T, String> {
    let value: serde_json::Value = serde_json::from_str(arguments)
        .map_err(|_| "The tool arguments are not valid JSON.".to_string())?;
    serde_json::from_value(value)
        .map_err(|_| "The tool arguments do not match its definition.".to_string())
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct PathInput {
    path: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct ReadInput {
    path: String,
    start_line: Option<usize>,
    line_count: Option<usize>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SearchInput {
    path: String,
    query: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct WriteInput {
    path: String,
    content: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct EditInput {
    path: String,
    old_text: String,
    new_text: String,
}

/// Execute one model tool call. The result is returned over a channel so the
/// host can place it in the next `agent/turn` transcript as a tool message.
#[tauri::command]
pub async fn code_tool(
    state: State<'_, CodeStore>,
    name: String,
    arguments: String,
    channel: Channel<CodeEvent>,
) -> Result<(), String> {
    let outcome = match name.as_str() {
        "list_files" => {
            let input: PathInput = parse(&arguments)?;
            files::code_list_files(state, input.path)
                .await
                .map(|entries| {
                    let mut lines = entries
                        .into_iter()
                        .map(|entry| {
                            if entry.directory {
                                format!("{}/", entry.path)
                            } else {
                                entry.path
                            }
                        })
                        .collect::<Vec<_>>();
                    if lines.is_empty() {
                        lines.push("No available source entries.".into());
                    }
                    lines.join("\n")
                })
        }
        "read_file" => {
            let input: ReadInput = parse(&arguments)?;
            files::code_read_file(state, input.path, input.start_line, input.line_count).await
        }
        "search_files" => {
            let input: SearchInput = parse(&arguments)?;
            files::code_search_files(state, input.path, input.query).await
        }
        "write_file" => {
            let input: WriteInput = parse(&arguments)?;
            changes::code_stage_write(state, input.path, input.content)
                .await
                .map(|change| {
                    format!(
                        "Staged a reviewable write to {} (id {}).",
                        change.path, change.id
                    )
                })
        }
        "edit_file" => {
            let input: EditInput = parse(&arguments)?;
            changes::code_stage_edit(state, input.path, input.old_text, input.new_text)
                .await
                .map(|change| {
                    format!(
                        "Staged a reviewable edit to {} (id {}).",
                        change.path, change.id
                    )
                })
        }
        "run_project_check" => checks::run(state, parse(&arguments)?).await,
        "run_command" => Err("Only syntax checks advertised by this host are available.".into()),
        _ => Err("Unsupported local tool.".into()),
    };
    match outcome {
        Ok(text) => {
            let _ = channel.send(CodeEvent::Text { text });
            let _ = channel.send(CodeEvent::Done);
        }
        Err(message) => {
            let _ = channel.send(CodeEvent::Error { message });
        }
    }
    Ok(())
}
