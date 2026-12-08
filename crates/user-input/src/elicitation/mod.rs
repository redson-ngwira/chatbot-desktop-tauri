//! Elicitation queue: questions asked of the user and their answers.
//!
//! [`QuestionQueue`] is a small in-memory store. Questions are
//! enqueued with [`QuestionQueue::ask`], listed while unanswered
//! with [`QuestionQueue::pending`], and resolved exactly once via
//! [`QuestionQueue::answer`] or [`QuestionQueue::skip`]; resolving
//! an unknown or already-resolved id is an error.

use serde::{Deserialize, Serialize};

/// A single question put to the user.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct UserQuestion {
    /// Stable id chosen by the asker; unique within a queue.
    pub id: String,
    /// The prompt shown to the user.
    pub prompt: String,
    /// Suggested answers. May be empty for a purely open question.
    pub options: Vec<String>,
    /// Whether free-text answers are accepted in addition to
    /// `options`. When `false` and `options` is non-empty, answers
    /// must be one of the options.
    pub allow_free_text: bool,
}

impl UserQuestion {
    /// A choice question: `options` are the only valid answers.
    pub fn new(id: impl Into<String>, prompt: impl Into<String>, options: Vec<String>) -> Self {
        Self {
            id: id.into(),
            prompt: prompt.into(),
            options,
            allow_free_text: false,
        }
    }

    /// Builder-style: also accept free-text answers.
    #[must_use]
    pub fn with_free_text(mut self) -> Self {
        self.allow_free_text = true;
        self
    }
}

/// The user's resolution of one question: either a chosen `value`
/// or an explicit skip (`skipped == true`, `value == None`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct UserAnswer {
    /// Id of the answered question.
    pub question_id: String,
    /// The chosen/free-text value, or `None` when skipped.
    pub value: Option<String>,
    /// `true` when the user declined to answer.
    pub skipped: bool,
}

/// Failures from [`QuestionQueue`] operations.
#[derive(Debug, thiserror::Error)]
pub enum QuestionError {
    /// No question with this id was ever asked.
    #[error("unknown question `{id}`")]
    UnknownQuestion {
        /// The id that was not found.
        id: String,
    },
    /// The question already has an answer (or a skip).
    #[error("question `{question_id}` already answered")]
    AlreadyAnswered {
        /// The id that was resolved twice.
        question_id: String,
    },
    /// A question with this id is already in the queue.
    #[error("duplicate question id `{id}`")]
    DuplicateQuestion {
        /// The duplicated id.
        id: String,
    },
    /// The question itself is malformed (e.g. empty id).
    #[error("invalid question `{id}`: {reason}")]
    InvalidQuestion {
        /// The offending question id (may itself be empty).
        id: String,
        /// Why it is invalid.
        reason: &'static str,
    },
    /// Free text was supplied for a choice-only question, and the
    /// value is not among its options.
    #[error("answer `{value}` is not one of the options for question `{question_id}`")]
    InvalidOption {
        /// The question the answer was given to.
        question_id: String,
        /// The rejected value.
        value: String,
    },
}

pub type Result<T> = std::result::Result<T, QuestionError>;

/// In-memory queue of asked questions and their answers, in ask
/// order. Resolutions are append-only: once answered/skipped, a
/// question stays answered.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct QuestionQueue {
    questions: Vec<UserQuestion>,
    answers: Vec<UserAnswer>,
}

impl QuestionQueue {
    /// An empty queue.
    pub fn new() -> Self {
        Self::default()
    }

    /// Enqueue `question`. Fails on an empty id or a duplicate id.
    pub fn ask(&mut self, question: UserQuestion) -> Result<()> {
        if question.id.is_empty() {
            return Err(QuestionError::InvalidQuestion {
                id: question.id.clone(),
                reason: "question id must be non-empty",
            });
        }
        if self.questions.iter().any(|q| q.id == question.id) {
            return Err(QuestionError::DuplicateQuestion { id: question.id });
        }
        self.questions.push(question);
        Ok(())
    }

    /// Questions still awaiting an answer, in ask order.
    pub fn pending(&self) -> Vec<&UserQuestion> {
        self.questions
            .iter()
            .filter(|q| !self.is_resolved(&q.id))
            .collect()
    }

    /// All questions ever asked, in ask order.
    pub fn questions(&self) -> &[UserQuestion] {
        &self.questions
    }

    /// All answers/skips recorded, in resolution order.
    pub fn answers(&self) -> &[UserAnswer] {
        &self.answers
    }

    /// Look up a question by id.
    pub fn get(&self, question_id: &str) -> Option<&UserQuestion> {
        self.questions.iter().find(|q| q.id == question_id)
    }

    /// Look up the recorded answer for a question, if resolved.
    pub fn get_answer(&self, question_id: &str) -> Option<&UserAnswer> {
        self.answers.iter().find(|a| a.question_id == question_id)
    }

    /// Whether `question_id` has been answered or skipped.
    pub fn is_resolved(&self, question_id: &str) -> bool {
        self.answers.iter().any(|a| a.question_id == question_id)
    }

    /// Record an answer to a pending question.
    ///
    /// For a choice question (`allow_free_text == false` with
    /// non-empty `options`) the value must be one of the options,
    /// otherwise [`QuestionError::InvalidOption`]. Open questions
    /// (no options) and free-text questions accept any value.
    pub fn answer(&mut self, question_id: &str, value: impl Into<String>) -> Result<UserAnswer> {
        let question = self.lookup_pending(question_id)?;
        let value = value.into();
        if !question.allow_free_text
            && !question.options.is_empty()
            && !question.options.iter().any(|option| option == &value)
        {
            return Err(QuestionError::InvalidOption {
                question_id: question_id.to_owned(),
                value,
            });
        }
        let answer = UserAnswer {
            question_id: question_id.to_owned(),
            value: Some(value),
            skipped: false,
        };
        self.answers.push(answer.clone());
        Ok(answer)
    }

    /// Record a skip for a pending question.
    pub fn skip(&mut self, question_id: &str) -> Result<UserAnswer> {
        self.lookup_pending(question_id)?;
        let answer = UserAnswer {
            question_id: question_id.to_owned(),
            value: None,
            skipped: true,
        };
        self.answers.push(answer.clone());
        Ok(answer)
    }

    /// Shared guard for `answer`/`skip`: the question must exist
    /// and not yet be resolved.
    fn lookup_pending(&self, question_id: &str) -> Result<&UserQuestion> {
        let question = self
            .questions
            .iter()
            .find(|q| q.id == question_id)
            .ok_or_else(|| QuestionError::UnknownQuestion {
                id: question_id.to_owned(),
            })?;
        if self.is_resolved(question_id) {
            return Err(QuestionError::AlreadyAnswered {
                question_id: question_id.to_owned(),
            });
        }
        Ok(question)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn choice(id: &str) -> UserQuestion {
        UserQuestion::new(
            id,
            "Pick a colour",
            vec!["red".to_owned(), "blue".to_owned()],
        )
    }

    #[test]
    fn ask_then_pending_until_answered() {
        let mut queue = QuestionQueue::new();
        queue.ask(choice("q1")).expect("ask q1");
        queue.ask(choice("q2")).expect("ask q2");
        assert_eq!(queue.pending().len(), 2);

        let answer = queue.answer("q1", "red").expect("answer q1");
        assert_eq!(
            answer,
            UserAnswer {
                question_id: "q1".to_owned(),
                value: Some("red".to_owned()),
                skipped: false,
            }
        );
        let pending: Vec<&str> = queue.pending().iter().map(|q| q.id.as_str()).collect();
        assert_eq!(pending, ["q2"]);
        assert!(queue.is_resolved("q1"));
        assert!(!queue.is_resolved("q2"));
    }

    #[test]
    fn skip_records_no_value() {
        let mut queue = QuestionQueue::new();
        queue.ask(choice("q1")).unwrap();
        let answer = queue.skip("q1").unwrap();
        assert_eq!(answer.value, None);
        assert!(answer.skipped);
        assert!(queue.pending().is_empty());
        assert_eq!(queue.get_answer("q1"), Some(&answer));
    }

    #[test]
    fn unknown_and_already_answered_are_errors() {
        let mut queue = QuestionQueue::new();
        queue.ask(choice("q1")).unwrap();
        assert!(matches!(
            queue.answer("nope", "red"),
            Err(QuestionError::UnknownQuestion { .. })
        ));
        assert!(matches!(
            queue.skip("nope"),
            Err(QuestionError::UnknownQuestion { .. })
        ));
        queue.answer("q1", "blue").unwrap();
        assert!(matches!(
            queue.answer("q1", "red"),
            Err(QuestionError::AlreadyAnswered { .. })
        ));
        assert!(matches!(
            queue.skip("q1"),
            Err(QuestionError::AlreadyAnswered { .. })
        ));
    }

    #[test]
    fn duplicate_and_empty_ids_are_rejected() {
        let mut queue = QuestionQueue::new();
        queue.ask(choice("q1")).unwrap();
        assert!(matches!(
            queue.ask(choice("q1")),
            Err(QuestionError::DuplicateQuestion { .. })
        ));
        assert!(matches!(
            queue.ask(choice("")),
            Err(QuestionError::InvalidQuestion { .. })
        ));
    }

    #[test]
    fn choice_question_rejects_non_option_unless_free_text() {
        let mut queue = QuestionQueue::new();
        queue.ask(choice("q1")).unwrap();
        assert!(matches!(
            queue.answer("q1", "green"),
            Err(QuestionError::InvalidOption { .. })
        ));
        // A rejected answer does not resolve the question.
        assert_eq!(queue.pending().len(), 1);

        let mut open = QuestionQueue::new();
        open.ask(choice("q2").with_free_text()).unwrap();
        assert_eq!(
            open.answer("q2", "green").unwrap().value,
            Some("green".to_owned())
        );

        let mut no_options = QuestionQueue::new();
        no_options
            .ask(UserQuestion::new("q3", "Say anything", vec![]))
            .unwrap();
        assert!(no_options.answer("q3", "anything at all").is_ok());
    }

    #[test]
    fn serde_roundtrip() {
        let mut queue = QuestionQueue::new();
        queue.ask(choice("q1").with_free_text()).unwrap();
        queue.answer("q1", "red").unwrap();
        let json = serde_json::to_string(&queue).expect("serialize");
        let back: QuestionQueue = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(back, queue);
        assert_eq!(back.answers().len(), 1);
    }
}
