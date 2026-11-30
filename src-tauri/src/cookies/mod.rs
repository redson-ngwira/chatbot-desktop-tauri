mod model;
mod store;
#[cfg(test)]
mod tests;

use std::{collections::HashMap, sync::Arc};

use tokio::sync::Mutex;

pub use store::{apply, header, load, save};

pub type CookieJar = Arc<Mutex<HashMap<String, model::StoredCookie>>>;
