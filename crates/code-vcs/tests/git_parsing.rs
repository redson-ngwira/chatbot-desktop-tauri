//! Hand-authored fixture tests (RP-D3/RP-M6): no repo, no network.
use redchats_code_vcs::VcsError;
use redchats_code_vcs::git::*;
use redchats_code_vcs::pull_request::*;
use redchats_code_vcs::worktrees::*;
use std::cell::RefCell;
use std::path::Path;
const SHA: &str = concat!("0123456789abcdef", "0123456789abcdef", "01234567");
struct FakeRunner(RefCell<Vec<GitOutput>>, RefCell<Vec<Vec<String>>>);
impl GitRunner for FakeRunner {
    fn run(&self, spec: &CommandSpec) -> Result<GitOutput, VcsError> {
        self.1.borrow_mut().push(spec.args.clone());
        self.0
            .borrow_mut()
            .pop()
            .ok_or_else(|| VcsError::Runner("no scripted output".into()))
    }
}
fn ok_out(s: &str) -> GitOutput {
    GitOutput {
        success: true,
        stdout: s.into(),
        stderr: String::new(),
    }
}
fn mkctx(out: &str, remotes: &str) -> PullRequestContext {
    context_from_outputs(out, &format!("{SHA}\n"), Some("origin/main\n"), remotes).unwrap()
}
#[test]
fn git_fixtures() {
    let input =
        "M  mod.rs\0 M work.rs\0?? new.txt\0UU conf.rs\0R  new name.rs\0old \"q\".rs\0 M café.rs\0";
    let got = parse_porcelain_z(input.as_bytes()).unwrap();
    assert_eq!(got.len(), 6);
    assert_eq!(
        (got[0].kind.as_str(), got[1].worktree, got[2].kind.as_str()),
        ("modified", 'M', "untracked")
    );
    assert_eq!(
        (
            got[3].kind.as_str(),
            got[4].kind.as_str(),
            got[4].path.as_str()
        ),
        ("conflicted", "renamed", "new name.rs")
    );
    assert_eq!(got[4].orig_path.as_deref(), Some("old \"q\".rs"));
    assert_eq!(got[5].path, "café.rs");
    assert!(
        serde_json::to_string(&got[0])
            .unwrap()
            .contains("\"origPath\":null")
    );
    let joined = "M  /abs.rs\0\u{1}M  ../x.rs\0\u{1}M  a\nb.rs\0\u{1}Z  x.rs\0\u{1}R  new.rs\0\u{1}M  a//b.rs\0";
    for case in joined.split('\u{1}') {
        assert!(parse_porcelain_z(case.as_bytes()).is_err(), "{case:?}");
    }
    assert!(parse_porcelain_z(&[b'M', b' ', 0xff, 0]).is_err());
    assert!(parse_porcelain_z(b"").unwrap().is_empty());
    let n = parse_numstat_z(b"3\t1\tsrc.rs\0-\t-\timg.png\0").unwrap();
    assert_eq!(
        n[0],
        NumstatEntry {
            path: "src.rs".into(),
            added: Some(3),
            deleted: Some(1)
        }
    );
    assert_eq!((n[1].added, n[1].deleted), (None, None));
    assert_eq!(
        parse_numstat_z(b"2\t0\t\0old.rs\0new.rs\0").unwrap()[0].path,
        "new.rs"
    );
    assert!(parse_numstat_z(b"x\t1\ta.rs\0").is_err() && parse_numstat_z(b"-\t1\ta.rs\0").is_err());
    let h = parse_branch_header("## main...origin/main [ahead 1, behind 2]\n").unwrap();
    assert_eq!(
        (
            h.branch.as_deref(),
            h.upstream.as_deref(),
            h.ahead,
            h.behind
        ),
        (Some("main"), Some("origin/main"), Some(1), Some(2))
    );
    assert!(
        parse_branch_header("## HEAD (no branch)\n")
            .unwrap()
            .detached
    );
    assert_eq!(
        parse_branch_header("## No commits yet on main\n")
            .unwrap()
            .branch
            .as_deref(),
        Some("main")
    );
    assert!(parse_branch_header("no header\n").is_err());
    assert_eq!(parse_head_sha(&format!("{SHA}\n")).unwrap(), SHA);
    assert!(parse_head_sha("abc123\n").is_err());
    assert_eq!(parse_upstream("origin/main\n").unwrap(), "origin/main");
    assert!(parse_upstream("main\n").is_err() && parse_upstream("HEAD\n").is_err());
    assert!(validate_branch_name("feat/x").is_ok() && validate_branch_name("a..b").is_err());
}
#[test]
fn argv_and_runner() {
    let root = Path::new("/repo");
    let s = status_argv(root);
    assert_eq!(s.program, "git");
    assert_eq!(
        s.args.join(" "),
        "-C /repo status --porcelain=v1 -z --untracked-files=all"
    );
    assert!(
        numstat_argv(root, true)
            .args
            .iter()
            .any(|a| a == "--cached")
    );
    assert!(
        !numstat_argv(root, false)
            .args
            .iter()
            .any(|a| a == "--cached")
    );
    let st = |a: GitAction| action_argv(root, &a).unwrap().args.join(" ");
    assert_eq!(
        st(GitAction::Stage(vec!["a.rs".into()])),
        "-C /repo add -- a.rs"
    );
    assert_eq!(
        st(GitAction::Unstage(vec!["a.rs".into()])),
        "-C /repo restore --staged -- a.rs"
    );
    assert_eq!(
        st(GitAction::Commit("fix: a b".into())),
        "-C /repo commit -m fix: a b"
    );
    assert_eq!(
        st(GitAction::Diff {
            path: "a.rs".into(),
            staged: true
        }),
        "-C /repo diff --no-color --cached -- a.rs"
    );
    let bad = |a: GitAction| action_argv(root, &a).is_err();
    assert!(bad(GitAction::Stage(vec![":(magic)a.rs".into()])));
    assert!(bad(GitAction::Stage(vec!["-f".into()])));
    assert!(bad(GitAction::Stage(vec![])));
    assert!(bad(GitAction::Commit("  ".into())));
    assert!(bad(GitAction::Commit("bad\u{1}msg".into())));
    let runner = FakeRunner(
        RefCell::new(vec![GitOutput {
            success: false,
            stdout: String::new(),
            stderr: "fatal: nope\n".into(),
        }]),
        RefCell::new(Vec::new()),
    );
    let err = run_checked(&runner, &s).unwrap_err();
    assert!(matches!(err, VcsError::CommandFailed { .. }), "{err:?}");
    assert!(err.to_string().contains("nope"), "{err}");
    assert_eq!(runner.1.borrow()[0][2], "status");
}
#[test]
fn pr_context() {
    let good = "origin\thttps://github.com/o/r.git (fetch)\n";
    let ctx = mkctx("## feat...origin/main [ahead 1]\n", good);
    assert_eq!(
        (
            ctx.branch.as_deref(),
            ctx.base_branch.as_deref(),
            ctx.can_open
        ),
        (Some("feat"), Some("main"), true)
    );
    assert_eq!(ctx.remote_name.as_deref(), Some("origin"));
    assert_eq!(ctx.head_sha.as_deref(), Some(SHA));
    assert_eq!(
        build_open_url(&ctx, Some(3)).unwrap(),
        "https://github.com/o/r/pull/3"
    );
    assert_eq!(
        build_open_url(&ctx, None).unwrap(),
        "https://github.com/o/r/compare/main...feat"
    );
    // origin preference: upstream fetch row listed first, origin second.
    let pref = context_from_outputs(
        "## feat...upstream/main\n",
        &format!("{SHA}\n"),
        Some("upstream/main\n"),
        "upstream\thttps://github.com/up/stream.git (fetch)\norigin\tgit@github.com:octo/repo.git (fetch)\n",
    )
    .unwrap();
    assert_eq!(pref.remote_name.as_deref(), Some("origin"));
    assert_eq!(pref.remote.as_ref().unwrap().owner, "octo");
    let detached = mkctx("## HEAD (no branch)\n", good);
    assert_eq!(
        detached.disabled_reason,
        Some(PrDisabledReason::DetachedHead)
    );
    assert_eq!(detached.head_sha.as_deref(), Some(SHA));
    assert!(!detached.can_open);
    assert!(matches!(
        build_open_url(&detached, None),
        Err(VcsError::MissingField("branch"))
    ));
    assert_eq!(
        mkctx("## feat\n", "").disabled_reason,
        Some(PrDisabledReason::NoRemote)
    );
    let gl = mkctx("## feat\n", "origin\thttps://gitlab.com/o/r.git (fetch)\n");
    assert_eq!(
        (gl.disabled_reason, gl.is_github),
        (Some(PrDisabledReason::RemoteNotGitHub), false)
    );
}
fn wt_fixture() -> String {
    format!(
        "worktree /repo/main\nHEAD {SHA}\nbranch refs/heads/main\n\nworktree /repo/feat\nHEAD {SHA}\nbranch refs/heads/feat/x\nlocked reason text\n\nworktree /repo/gone\nHEAD {SHA}\nbranch refs/heads/gone\nprunable gitdir missing\n"
    )
}
#[test]
fn worktrees_parse_and_guard() {
    let got = parse_worktree_list(&wt_fixture()).unwrap();
    assert_eq!(got.len(), 3);
    assert_eq!(got[1].branch.as_deref(), Some("feat/x"));
    assert_eq!(got[1].locked.as_deref(), Some("reason text"));
    assert!(got[2].prunable.is_some() && got[0].branch.as_deref() == Some("main"));
    let quoted =
        format!("worktree \"/tmp/caf\\303\\251\\ttab\"\nHEAD {SHA}\nbranch refs/heads/caf\n");
    assert_eq!(
        parse_worktree_list(&quoted).unwrap()[0].path,
        "/tmp/caf\u{e9}\ttab"
    );
    let two = format!("worktree \"/tmp/a\\45b\"\nHEAD {SHA}\nbranch refs/heads/ab\n");
    assert_eq!(parse_worktree_list(&two).unwrap()[0].path, "/tmp/a%b");
    let det = format!("worktree /repo/det\nHEAD {SHA}\ndetached\n");
    let d = parse_worktree_list(&det).unwrap();
    assert!(d[0].detached && d[0].branch.is_none());
    assert!(parse_worktree_list("HEAD abc\n").is_err());
    assert!(parse_worktree_list(&format!("worktree /x\nHEAD {SHA}\nmystery field\n")).is_err());
    let cur = Path::new("/repo/main");
    let sw = |t: &str, b: bool, d: bool, td: bool| guard_switch(&got, t, cur, b, d, td);
    assert_eq!(sw("/repo/feat", false, false, false).unwrap(), "/repo/feat");
    assert!(matches!(
        sw("/repo/feat", true, false, false),
        Err(VcsError::RunBusy(_))
    ));
    assert!(matches!(
        sw("/repo/feat", false, true, false),
        Err(VcsError::EditorDirty(_))
    ));
    assert!(matches!(
        sw("/repo/feat", false, false, true),
        Err(VcsError::WorktreeDirty(_))
    ));
    assert!(matches!(
        sw("/nowhere", false, false, false),
        Err(VcsError::UnknownWorktree(_))
    ));
    assert!(matches!(
        sw("/repo/main", false, false, false),
        Err(VcsError::AlreadyCurrent(_))
    ));
    assert!(matches!(
        sw("/repo/gone", false, false, false),
        Err(VcsError::PrunableWorktree(_))
    ));
    let runner = FakeRunner(
        RefCell::new(vec![ok_out(&wt_fixture())]),
        RefCell::new(Vec::new()),
    );
    let out = run_checked(&runner, &worktree_list_argv(Path::new("/repo/main"))).unwrap();
    assert_eq!(parse_worktree_list(&out.stdout).unwrap().len(), 3);
    assert_eq!(
        runner.1.borrow()[0].join(" "),
        "-C /repo/main worktree list --porcelain"
    );
}
fn create_req() -> WorktreeCreateRequest {
    serde_json::from_str(
        r#"{"root":"/repo","name":"feat-x","branch":"feat/x","baseRef":"origin/main"}"#,
    )
    .unwrap()
}
#[test]
fn create_fences_and_serde() {
    assert!(
        "feat-x a.b_c x"
            .split(' ')
            .all(|n| validate_worktree_name(n).is_ok())
    );
    assert!(
        "../x -x .hidden target a/b"
            .split(' ')
            .all(|n| validate_worktree_name(n).is_err())
    );
    assert!(validate_worktree_name("a b").is_err() && validate_worktree_name("").is_err());
    assert!(
        "HEAD origin/main abc1234"
            .split(' ')
            .all(|r| validate_base_ref(r).is_ok())
    );
    assert!(
        "-x a:b .."
            .split(' ')
            .all(|r| validate_base_ref(r).is_err())
    );
    assert!(validate_base_ref("a b").is_err() && validate_base_ref("").is_err());
    assert_eq!(WORKTREE_CREATE_COMMAND, "code_worktree_create");
    assert_eq!(create_req().base_ref, "origin/main");
    assert!(
        serde_json::from_str::<WorktreeCreateRequest>(
            r#"{"root":"/r","name":"n","branch":"b","baseRef":"m","x":1}"#
        )
        .is_err()
    );
    let res = WorktreeCreateResult {
        path: "/p".into(),
        branch: "b".into(),
    };
    assert_eq!(
        serde_json::to_string(&res).unwrap(),
        r#"{"path":"/p","branch":"b"}"#
    );
}
#[test]
fn worktree_create_plan_and_refusals() {
    let existing = parse_worktree_list(&wt_fixture()).unwrap();
    let cand = Path::new("/worktrees/feat-x");
    let plan = plan_create(&create_req(), cand, &existing[..1], false, 25).unwrap();
    assert_eq!(
        (plan.result.path.as_str(), plan.result.branch.as_str()),
        ("/worktrees/feat-x", "feat/x")
    );
    assert_eq!(plan.argv.program, "git");
    assert_eq!(
        plan.argv.args.join(" "),
        "-C /repo worktree add -b feat/x /worktrees/feat-x origin/main"
    );
    let pc =
        |req: &WorktreeCreateRequest, c: &Path, ex: &[WorktreeInfo], dirty: bool, cap: usize| {
            plan_create(req, c, ex, dirty, cap)
        };
    assert!(
        pc(&create_req(), cand, &existing, true, 25)
            .unwrap_err()
            .to_string()
            .contains("DirtyWorkspace")
    );
    assert!(
        pc(&create_req(), cand, &existing, false, 3)
            .unwrap_err()
            .to_string()
            .contains("CapExceeded(3, 3)")
    );
    assert!(
        pc(&create_req(), cand, &existing, false, 25)
            .unwrap_err()
            .to_string()
            .contains("ExistingBranch")
    );
    assert!(
        pc(
            &create_req(),
            Path::new("/repo/feat-x"),
            &existing,
            false,
            25
        )
        .unwrap_err()
        .to_string()
        .contains("InvalidPath")
    );
    assert!(
        pc(
            &create_req(),
            Path::new("/worktrees/other"),
            &existing,
            false,
            25
        )
        .unwrap_err()
        .to_string()
        .contains("InvalidPath")
    );
    let taken = parse_worktree_list(&format!("worktree /worktrees/feat-x\nHEAD {SHA}\n")).unwrap();
    let mut fresh = create_req();
    fresh.branch = "fresh".into();
    assert!(
        pc(&fresh, cand, &taken, false, 25)
            .unwrap_err()
            .to_string()
            .contains("ExistingWorktree")
    );
}
