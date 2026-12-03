use reqwest::Url;

#[derive(Clone, Debug, PartialEq, Eq)]
pub(super) struct Repository {
    owner: String,
    name: String,
}

impl Repository {
    pub(super) fn parse(remote: &str) -> Option<Self> {
        if let Some(path) = remote.strip_prefix("git@github.com:") {
            return Self::path(path);
        }
        let url = Url::parse(remote).ok()?;
        let user_ok = match url.scheme() {
            "https" => url.username().is_empty(),
            "ssh" => url.username() == "git",
            _ => false,
        };
        if !user_ok
            || url.host_str() != Some("github.com")
            || url.port().is_some()
            || url.password().is_some()
            || url.query().is_some()
            || url.fragment().is_some()
        {
            return None;
        }
        Self::path(url.path().strip_prefix('/')?)
    }

    fn path(value: &str) -> Option<Self> {
        let (owner, name) = value.split_once('/')?;
        let name = name.strip_suffix(".git").unwrap_or(name);
        let valid = |part: &str| {
            !part.is_empty()
                && part != "."
                && part != ".."
                && part.len() <= 100
                && part
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || b"-_.".contains(&byte))
        };
        (valid(owner) && valid(name)).then(|| Self {
            owner: owner.into(),
            name: name.into(),
        })
    }

    pub(super) fn label(&self) -> String {
        format!("{}/{}", self.owner, self.name)
    }

    pub(super) fn same_repository(&self, other: &Self) -> bool {
        self.owner.eq_ignore_ascii_case(&other.owner) && self.name.eq_ignore_ascii_case(&other.name)
    }

    pub(super) fn compare(&self, head_repo: &Self, base: &str, head: &str) -> Url {
        let head = if self.same_repository(head_repo) {
            head.to_owned()
        } else {
            format!("{}:{head}", head_repo.owner)
        };
        let mut url = Url::parse("https://github.com").expect("valid GitHub URL");
        url.path_segments_mut()
            .expect("GitHub URL has path segments")
            .extend([
                &self.owner,
                &self.name,
                "compare",
                &format!("{base}...{head}"),
            ]);
        url.query_pairs_mut().append_pair("quick_pull", "1");
        url
    }
}
