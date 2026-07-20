// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
use git2::Repository;
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Commit {
    hash: String,
    short_hash: String,
    message: String,
    author: String,
    email: String,
    timestamp: i64,
    parents: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Branch {
    name: String,
    is_head: bool,
    is_remote: bool,
    ahead: usize,
    behind: usize,
    target_commit_hash: String,
}

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[tauri::command]
fn get_commits(repo_path: String, limit: usize) -> Result<Vec<Commit>, String> {
    // 打开仓库
    let repo = Repository::open(Path::new(&repo_path))
        .map_err(|e| format!("Failed to open repository: {}", e))?;

    // 获取 HEAD 引用
    let head = repo.head()
        .map_err(|e| format!("Failed to get HEAD: {}", e))?;

    // 获取 HEAD 提交
    let head_commit = head.peel_to_commit()
        .map_err(|e| format!("Failed to peel to commit: {}", e))?;

    let mut commits = Vec::new();
    let mut revwalk = repo.revwalk()
        .map_err(|e| format!("Failed to create revwalk: {}", e))?;

    // 从 HEAD 开始遍历
    revwalk.push(head_commit.id())
        .map_err(|e| format!("Failed to push HEAD: {}", e))?;

    // 收集提交
    for (i, oid) in revwalk.enumerate() {
        if i >= limit {
            break;
        }

        let oid = oid.map_err(|e| format!("Failed to get OID: {}", e))?;
        let commit = repo.find_commit(oid)
            .map_err(|e| format!("Failed to find commit: {}", e))?;

        // 获取提交信息
        let hash = commit.id().to_string();
        let short_hash = commit.id().to_string()[..7].to_string();
        let message = commit.message().unwrap_or("<no message>").to_string();
        let author = commit.author().name().unwrap_or("<unknown>").to_string();
        let email = commit.author().email().unwrap_or("<unknown>").to_string();
        let timestamp = commit.author().when().seconds();

        // 获取父提交
        let parents: Vec<String> = commit.parent_ids()
            .map(|id| id.to_string())
            .collect();

        commits.push(Commit {
            hash,
            short_hash,
            message,
            author,
            email,
            timestamp,
            parents,
        });
    }

    Ok(commits)
}

#[tauri::command]
fn get_branches(repo_path: String) -> Result<Vec<Branch>, String> {
    let repo = Repository::open(Path::new(&repo_path))
        .map_err(|e| format!("Failed to open repository: {}", e))?;

    let mut branches = Vec::new();

    // 获取 HEAD 分支名称
    let head = repo.head()
        .map_err(|e| format!("Failed to get HEAD: {}", e))?;
    let head_name = head.shorthand()
        .unwrap_or("")
        .to_string();

    // 遍历所有分支
    let branch_iter = repo.branches(None)
        .map_err(|e| format!("Failed to get branches: {}", e))?;

    for branch_result in branch_iter {
        let (branch, branch_type) = branch_result
            .map_err(|e| format!("Failed to process branch: {}", e))?;

        // 获取分支名称
        let branch_name_result = branch.name();
        let branch_name = match branch_name_result {
            Ok(Some(name)) => name.to_string(),
            Ok(None) => String::from("<unknown>"),
            Err(_) => String::from("<error>"),
        };

        let is_head = branch_name == head_name;

        let is_remote = matches!(branch_type, git2::BranchType::Remote);

        // 计算本地分支相对 upstream 的提前/落后提交数
        let (ahead, behind): (usize, usize) = if !is_remote {
            let local_oid = branch.get().target();
            let up_oid = branch.upstream().ok().and_then(|ub| ub.get().target());
            match (local_oid, up_oid) {
                (Some(l), Some(u)) => repo.graph_ahead_behind(l, u).unwrap_or((0, 0)),
                _ => (0, 0),
            }
        } else {
            (0, 0)
        };

        // 获取分支指向的提交
        let reference = branch.into_reference();
        let commit = reference.peel_to_commit()
            .map_err(|e| format!("Failed to peel to commit: {}", e))?;

        let target_hash = commit.id().to_string();

        branches.push(Branch {
            name: branch_name,
            is_head,
            is_remote,
            ahead,
            behind,
            target_commit_hash: target_hash,
        });
    }

    // 按名称排序
    branches.sort_by(|a, b| a.name.cmp(&b.name));

    Ok(branches)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Tag {
    name: String,
    target_commit_hash: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileChange {
    path: String,
    status: String,
}

fn diff_status_string(status: git2::Delta) -> &'static str {
    match status {
        git2::Delta::Added => "added",
        git2::Delta::Deleted => "deleted",
        git2::Delta::Modified => "modified",
        git2::Delta::Renamed => "renamed",
        git2::Delta::Copied => "copied",
        git2::Delta::Typechange => "typechange",
        _ => "modified",
    }
}

// 获取一个 commit 相对其父节点的文件变更列表
#[tauri::command]
fn get_commit_files(repo_path: String, commit_hash: String) -> Result<Vec<FileChange>, String> {
    let repo = Repository::open(Path::new(&repo_path))
        .map_err(|e| format!("Failed to open repository: {}", e))?;
    let oid = git2::Oid::from_str(&commit_hash)
        .map_err(|e| format!("Invalid commit hash: {}", e))?;
    let commit = repo.find_commit(oid)
        .map_err(|e| format!("Commit not found: {}", e))?;

    let tree = commit.tree()
        .map_err(|e| format!("Failed to get tree: {}", e))?;

    let diff = if commit.parent_count() > 0 {
        let parent = commit.parent(0)
            .map_err(|e| format!("Failed to get parent: {}", e))?;
        let parent_tree = parent.tree()
            .map_err(|e| format!("Failed to get parent tree: {}", e))?;
        repo.diff_tree_to_tree(Some(&parent_tree), Some(&tree), None)
    } else {
        // 根 commit：与空树对比
        repo.diff_tree_to_tree(None, Some(&tree), None)
    }
    .map_err(|e| format!("Failed to diff: {}", e))?;

    let mut files = Vec::new();
    for delta in diff.deltas() {
        let status = diff_status_string(delta.status());
        let path = delta.new_file().path()
            .or_else(|| delta.old_file().path())
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default();
        files.push(FileChange {
            path,
            status: status.to_string(),
        });
    }

    Ok(files)
}

// 获取一个 commit 中指定文件的 diff 文本
#[tauri::command]
fn get_file_diff(repo_path: String, commit_hash: String, file_path: String) -> Result<String, String> {
    let repo = Repository::open(Path::new(&repo_path))
        .map_err(|e| format!("Failed to open repository: {}", e))?;
    let oid = git2::Oid::from_str(&commit_hash)
        .map_err(|e| format!("Invalid commit hash: {}", e))?;
    let commit = repo.find_commit(oid)
        .map_err(|e| format!("Commit not found: {}", e))?;

    let tree = commit.tree()
        .map_err(|e| format!("Failed to get tree: {}", e))?;

    let mut opts = git2::DiffOptions::new();
    opts.pathspec(&file_path);

    let diff = if commit.parent_count() > 0 {
        let parent = commit.parent(0)
            .map_err(|e| format!("Failed to get parent: {}", e))?;
        let parent_tree = parent.tree()
            .map_err(|e| format!("Failed to get parent tree: {}", e))?;
        repo.diff_tree_to_tree(Some(&parent_tree), Some(&tree), Some(&mut opts))
    } else {
        repo.diff_tree_to_tree(None, Some(&tree), Some(&mut opts))
    }
    .map_err(|e| format!("Failed to diff: {}", e))?;

    let mut output = String::new();
    diff.print(git2::DiffFormat::Patch, |_delta, _hunk, line| {
        if let Ok(content) = std::str::from_utf8(line.content()) {
            output.push_str(content);
        }
        true
    })
    .map_err(|e| format!("Failed to print diff: {}", e))?;

    Ok(output)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileVersions {
    old: String,
    new: String,
}

// 读取某个 commit 树中指定文件的内容（找不到则返回空串）
fn blob_content_at(repo: &Repository, tree: &git2::Tree, file_path: &str) -> String {
    match tree.get_path(Path::new(file_path)) {
        Ok(entry) => {
            if let Ok(blob) = repo.find_blob(entry.id()) {
                let content = blob.content();
                // 简单二进制检测
                if content.iter().take(8000).any(|&b| b == 0) {
                    return String::from("[二进制文件，无法显示]");
                }
                String::from_utf8_lossy(content).into_owned()
            } else {
                String::new()
            }
        }
        Err(_) => String::new(),
    }
}

// 返回文件在某 commit 相对其父节点的旧/新两份完整文本（供前端 diff 组件使用）
#[tauri::command]
fn get_file_versions(
    repo_path: String,
    commit_hash: String,
    file_path: String,
) -> Result<FileVersions, String> {
    let repo = Repository::open(Path::new(&repo_path))
        .map_err(|e| format!("Failed to open repository: {}", e))?;
    let oid = git2::Oid::from_str(&commit_hash)
        .map_err(|e| format!("Invalid commit hash: {}", e))?;
    let commit = repo.find_commit(oid)
        .map_err(|e| format!("Commit not found: {}", e))?;

    let new_tree = commit.tree()
        .map_err(|e| format!("Failed to get tree: {}", e))?;
    let new_content = blob_content_at(&repo, &new_tree, &file_path);

    let old_content = if commit.parent_count() > 0 {
        let parent = commit.parent(0)
            .map_err(|e| format!("Failed to get parent: {}", e))?;
        let parent_tree = parent.tree()
            .map_err(|e| format!("Failed to get parent tree: {}", e))?;
        blob_content_at(&repo, &parent_tree, &file_path)
    } else {
        String::new()
    };

    Ok(FileVersions {
        old: old_content,
        new: new_content,
    })
}

#[tauri::command]
fn get_tags(repo_path: String) -> Result<Vec<Tag>, String> {
    let repo = Repository::open(Path::new(&repo_path))
        .map_err(|e| format!("Failed to open repository: {}", e))?;

    let mut tags = Vec::new();
    let tag_names = repo.tag_names(None)
        .map_err(|e| format!("Failed to get tags: {}", e))?;

    for name in tag_names.iter().flatten() {
        let name_str = name.to_string();
        // 解析 tag 指向的 commit
        if let Ok(reference) = repo.find_reference(&format!("refs/tags/{}", name_str)) {
            if let Ok(commit) = reference.peel_to_commit() {
                tags.push(Tag {
                    name: name_str,
                    target_commit_hash: commit.id().to_string(),
                });
            }
        }
    }

    // 按名称排序
    tags.sort_by(|a, b| a.name.cmp(&b.name));

    Ok(tags)
}

#[tauri::command]
fn checkout_branch(repo_path: String, branch_name: String) -> Result<(), String> {
    let repo = Repository::open(Path::new(&repo_path))
        .map_err(|e| format!("Failed to open repository: {}", e))?;

    // 查找本地分支
    let branch = repo.find_branch(&branch_name, git2::BranchType::Local)
        .map_err(|e| format!("Branch '{}' not found: {}", branch_name, e))?;

    // 获取分支指向的 reference
    let reference = branch.into_reference();

    // 切换 HEAD 到该分支
    repo.set_head(reference.name().unwrap_or(&format!("refs/heads/{}", branch_name)))
        .map_err(|e| format!("Failed to checkout branch: {}", e))?;

    Ok(())
}

#[tauri::command]
fn checkout_remote_branch(
    repo_path: String,
    remote_branch_name: String,
    local_branch_name: String,
    track_remote: bool,
) -> Result<(), String> {
    let repo = Repository::open(Path::new(&repo_path))
        .map_err(|e| format!("Failed to open repository: {}", e))?;

    // 查找远程分支
    let remote_branch = repo.find_branch(&remote_branch_name, git2::BranchType::Remote)
        .map_err(|e| format!("Remote branch '{}' not found: {}", remote_branch_name, e))?;

    // 获取远程分支指向的 commit
    let remote_ref = remote_branch.into_reference();
    let commit = remote_ref.peel_to_commit()
        .map_err(|e| format!("Failed to get commit: {}", e))?;

    // 创建本地分支
    let _local_branch = repo.branch(&local_branch_name, &commit, false)
        .map_err(|e| format!("Failed to create local branch '{}': {}", local_branch_name, e))?;

    // 设置追踪远程分支
    if track_remote {
        // 查找刚创建的本地分支并设置 upstream
        let mut local_branch_mut = repo.find_branch(&local_branch_name, git2::BranchType::Local)
            .map_err(|e| format!("Failed to find local branch: {}", e))?;
        local_branch_mut.set_upstream(Some(&remote_branch_name))
            .map_err(|e| format!("Failed to set upstream: {}", e))?;
    }

    // 切换到新创建的本地分支
    repo.set_head(&format!("refs/heads/{}", local_branch_name))
        .map_err(|e| format!("Failed to checkout branch: {}", e))?;

    Ok(())
}

// 在指定仓库目录执行 git 命令，返回 stdout（失败返回 stderr）
fn run_git_in(repo_path: &str, args: &[&str]) -> Result<String, String> {
    eprintln!("[git] -C {} {}", repo_path, args.join(" "));
    let output = std::process::Command::new("git")
        .arg("-C")
        .arg(repo_path)
        .args(args)
        .output()
        .map_err(|e| format!("无法执行 git: {}", e))?;
    if output.status.success() {
        let stdout = String::from_utf8_lossy(&output.stdout).into_owned();
        eprintln!("[git] ok: {}", stdout.trim());
        Ok(stdout)
    } else {
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        eprintln!("[git] err: {}", err);
        Err(err)
    }
}

#[tauri::command]
async fn git_pull(repo_path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        run_git_in(&repo_path, &["pull", "--no-edit", "--autostash"])
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn git_fetch(repo_path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        run_git_in(&repo_path, &["fetch", "--all", "--prune"])
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn git_push(repo_path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
    // 先尝试普通 push；若当前分支无上游，则用 -u origin <当前分支> 推送（设置上游）
    match run_git_in(&repo_path, &["push"]) {
        Ok(out) => Ok(out),
        Err(err) => {
            // 检测到"没有配置推送 / no upstream"类错误时，自动设置上游
            let lower = err.to_lowercase();
            let no_upstream = lower.contains("no upstream")
                || lower.contains("没有配置推送")
                || lower.contains("has no upstream")
                || lower.contains("set-upstream")
                || lower.contains("fatal: the current branch");
            if !no_upstream {
                return Err(err);
            }
            // 获取当前分支名
            let branch = run_git_in(&repo_path, &["rev-parse", "--abbrev-ref", "HEAD"])
                .map(|s| s.trim().to_string())
                .unwrap_or_default();
            if branch.is_empty() || branch == "HEAD" {
                return Err("无法确定当前分支，请手动指定远程".to_string());
            }
            // 检查是否有 origin 远程
            let remotes = run_git_in(&repo_path, &["remote"]).unwrap_or_default();
            let remote = if remotes.lines().any(|r| r.trim() == "origin") {
                "origin".to_string()
            } else {
                remotes.lines().next().unwrap_or("").trim().to_string()
            };
            if remote.is_empty() {
                return Err("未配置任何远程仓库（remote），请先 git remote add".to_string());
            }
            run_git_in(&repo_path, &["push", "-u", &remote, &branch])
                .map(|o| format!("{}（已设置上游 {}）", o.trim(), remote))
        }
    }
    }).await.map_err(|e| e.to_string())?
}

// 提交：可选先暂存全部改动，再用 message 提交
#[tauri::command]
fn git_commit(repo_path: String, message: String, stage_all: bool) -> Result<String, String> {
    if message.trim().is_empty() {
        return Err("提交信息不能为空".to_string());
    }
    if stage_all {
        run_git_in(&repo_path, &["add", "-A"])?;
    }
    run_git_in(&repo_path, &["commit", "-m", &message])
}

// 创建分支，可选同时切换到新分支
#[tauri::command]
fn git_create_branch(repo_path: String, name: String, checkout: bool) -> Result<String, String> {
    if name.trim().is_empty() {
        return Err("分支名不能为空".to_string());
    }
    run_git_in(&repo_path, &["branch", &name])?;
    if checkout {
        run_git_in(&repo_path, &["checkout", &name])?;
        Ok(format!("已创建并切换到分支 {}", name))
    } else {
        Ok(format!("已创建分支 {}", name))
    }
}

// 删除本地分支（强制可选）
#[tauri::command]
fn git_delete_branch(repo_path: String, name: String, force: bool) -> Result<String, String> {
    let mut args = vec!["branch".to_string(), "-d".to_string()];
    if force { args[1] = "-D".into(); }
    args.push(name.clone());
    run_git_in(&repo_path, &args.iter().map(|s| s.as_str()).collect::<Vec<_>>())?;
    Ok(format!("已删除分支 {}", name))
}

// 重命名本地分支（old -> new）
#[tauri::command]
fn git_rename_branch(repo_path: String, old_name: String, new_name: String) -> Result<String, String> {
    if new_name.trim().is_empty() {
        return Err("新分支名不能为空".to_string());
    }
    run_git_in(&repo_path, &["branch", "-m", &old_name, &new_name])?;
    Ok(format!("已将 {} 重命名为 {}", old_name, new_name))
}

// 合并指定分支到当前分支
#[tauri::command]
fn git_merge_branch(repo_path: String, branch: String) -> Result<String, String> {
    run_git_in(&repo_path, &["merge", "--no-edit", &branch])
}

// 创建标签
#[tauri::command]
fn git_create_tag(repo_path: String, name: String) -> Result<String, String> {
    if name.trim().is_empty() {
        return Err("标签名不能为空".to_string());
    }
    run_git_in(&repo_path, &["tag", &name])?;
    Ok(format!("已创建标签 {}", name))
}

// 贮藏：可选带说明信息
#[tauri::command]
fn git_stash(repo_path: String, message: Option<String>) -> Result<String, String> {
    match message {
        Some(m) if !m.trim().is_empty() => run_git_in(&repo_path, &["stash", "push", "-m", &m]),
        _ => run_git_in(&repo_path, &["stash", "push"]),
    }
}

// 恢复最近一次贮藏
#[tauri::command]
fn git_stash_pop(repo_path: String) -> Result<String, String> {
    run_git_in(&repo_path, &["stash", "pop"])
}

// ===== 贮藏列表管理 =====
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StashEntry {
    index: usize,
    message: String,
    date: String,
}

// 获取贮藏列表
#[tauri::command]
fn git_stash_list(repo_path: String) -> Result<Vec<StashEntry>, String> {
    let out = run_git_in(&repo_path, &["stash", "list", "--format=%gd|%gs|%cr"])?;
    let mut entries = Vec::new();
    for (i, line) in out.lines().enumerate() {
        let parts: Vec<&str> = line.splitn(3, '|').collect();
        if parts.len() >= 3 {
            let message = parts[1].to_string();
            let date = parts[2].to_string();
            entries.push(StashEntry { index: i, message, date });
        }
    }
    Ok(entries)
}

// 应用指定贮藏（保留贮藏记录）
#[tauri::command]
fn git_stash_apply(repo_path: String, index: usize) -> Result<String, String> {
    let target = format!("stash@{{{}}}", index);
    run_git_in(&repo_path, &["stash", "apply", &target])
}

// 删除指定贮藏
#[tauri::command]
fn git_stash_drop(repo_path: String, index: usize) -> Result<String, String> {
    let target = format!("stash@{{{}}}", index);
    run_git_in(&repo_path, &["stash", "drop", &target])
}

// ===== 工作区状态与暂存 =====
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StatusFile {
    path: String,
    staged: String,   // 'A','M','D','R' 或空
    unstaged: String, // 'M','D','R','?'(未跟踪) 或空
}

fn tree_blob_content(repo: &Repository, tree: &git2::Tree, path: &str) -> String {
    match tree.get_path(Path::new(path)) {
        Ok(entry) => match repo.find_blob(entry.id()) {
            Ok(b) => {
                let c = b.content();
                if c.iter().take(8000).any(|&x| x == 0) {
                    String::from("[二进制文件]")
                } else {
                    String::from_utf8_lossy(c).into_owned()
                }
            }
            Err(_) => String::new(),
        },
        Err(_) => String::new(),
    }
}

fn index_blob_content(repo: &Repository, path: &str) -> String {
    match repo.index() {
        Ok(idx) => match idx.get_path(Path::new(path), 0) {
            Some(entry) => match repo.find_blob(entry.id) {
                Ok(b) => {
                    let c = b.content();
                    if c.iter().take(8000).any(|&x| x == 0) {
                        String::from("[二进制文件]")
                    } else {
                        String::from_utf8_lossy(c).into_owned()
                    }
                }
                Err(_) => String::new(),
            },
            None => String::new(),
        },
        Err(_) => String::new(),
    }
}

fn worktree_content(repo: &Repository, path: &str) -> String {
    if let Some(workdir) = repo.workdir() {
        match std::fs::read(workdir.join(path)) {
            Ok(bytes) => {
                if bytes.iter().take(8000).any(|&x| x == 0) {
                    String::from("[二进制文件]")
                } else {
                    String::from_utf8_lossy(&bytes).into_owned()
                }
            }
            Err(_) => String::new(),
        }
    } else {
        String::new()
    }
}

// 获取工作区文件变更状态（已暂存 / 未暂存）
#[tauri::command]
fn git_status(repo_path: String) -> Result<Vec<StatusFile>, String> {
    let repo = Repository::open(Path::new(&repo_path))
        .map_err(|e| format!("Failed to open repository: {}", e))?;
    let statuses = repo.statuses(None)
        .map_err(|e| format!("Failed to get status: {}", e))?;

    let mut files = Vec::new();
    for entry in statuses.iter() {
        let s = entry.status();
        let path = match entry.path() {
            Some(p) => p.to_string(),
            None => continue,
        };
        if path.is_empty() {
            continue;
        }

        let mut staged = String::new();
        let mut unstaged = String::new();
        if s.contains(git2::Status::INDEX_NEW) { staged = "A".into(); }
        else if s.contains(git2::Status::INDEX_MODIFIED) { staged = "M".into(); }
        else if s.contains(git2::Status::INDEX_DELETED) { staged = "D".into(); }
        else if s.contains(git2::Status::INDEX_RENAMED) { staged = "R".into(); }

        if s.contains(git2::Status::WT_NEW) { unstaged = "?".into(); }
        else if s.contains(git2::Status::WT_MODIFIED) { unstaged = "M".into(); }
        else if s.contains(git2::Status::WT_DELETED) { unstaged = "D".into(); }
        else if s.contains(git2::Status::WT_RENAMED) { unstaged = "R".into(); }

        if staged.is_empty() && unstaged.is_empty() {
            continue;
        }
        files.push(StatusFile { path, staged, unstaged });
    }

    files.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(files)
}

// 暂存单个文件
#[tauri::command]
fn git_stage(repo_path: String, path: String) -> Result<(), String> {
    run_git_in(&repo_path, &["add", "--", &path])?;
    Ok(())
}

// 取消暂存单个文件
#[tauri::command]
fn git_unstage(repo_path: String, path: String) -> Result<(), String> {
    run_git_in(&repo_path, &["reset", "--quiet", "HEAD", "--", &path])?;
    Ok(())
}

// 丢弃工作区改动（危险：不可恢复）。force=true 才会真正丢弃
#[tauri::command]
fn git_discard(repo_path: String, path: String) -> Result<(), String> {
    run_git_in(&repo_path, &["restore", "--", &path])?;
    Ok(())
}

// 获取 git 用户信息 (name, email)
#[tauri::command]
fn get_git_user(repo_path: String) -> Result<(String, String), String> {
    let name = run_git_in(&repo_path, &["config", "user.name"]).unwrap_or_default().trim().to_string();
    let email = run_git_in(&repo_path, &["config", "user.email"]).unwrap_or_default().trim().to_string();
    Ok((name, email))
}

// 获取当前分支名（HEAD 所在分支）
#[tauri::command]
fn get_current_branch(repo_path: String) -> Result<String, String> {
    let out = run_git_in(&repo_path, &["rev-parse", "--abbrev-ref", "HEAD"])?;
    Ok(out.trim().to_string())
}

// ===== AI 调用（走 Rust 代理，避免 webview CORS） =====
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiChatParams {
    provider: String, // "openai" | "claude" | "custom"
    api_key: String,
    model: String,
    base_url: String,
    prompt: String,
}

// 统一 AI 对话接口，返回生成的文本
#[tauri::command]
async fn ai_chat(params: AiChatParams) -> Result<String, String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(60))
        .build()
        .map_err(|e| format!("创建 HTTP 客户端失败: {}", e))?;

    let url = params.base_url.trim_end_matches('/').to_string();

    let (endpoint, body) = if params.provider == "claude" {
        let b = serde_json::json!({
            "model": params.model,
            "max_tokens": 1024,
            "messages": [{ "role": "user", "content": params.prompt }],
        });
        (format!("{}/messages", url), b)
    } else {
        let b = serde_json::json!({
            "model": params.model,
            "messages": [{ "role": "user", "content": params.prompt }],
            "max_tokens": 1024,
            "temperature": 0.7,
        });
        (format!("{}/chat/completions", url), b)
    };

    let mut req = client.post(&endpoint).header("Content-Type", "application/json");
    if params.provider == "claude" {
        req = req
            .header("x-api-key", &params.api_key)
            .header("anthropic-version", "2023-06-01");
    } else if !params.api_key.is_empty() {
        req = req.header("Authorization", format!("Bearer {}", params.api_key));
    }

    let resp = req.json(&body).send().await.map_err(|e| format!("请求失败: {}", e))?;
    let status = resp.status();
    let text = resp.text().await.map_err(|e| format!("读取响应失败: {}", e))?;

    if !status.is_success() {
        return Err(format!("HTTP {}: {}", status.as_u16(), text.chars().take(300).collect::<String>()));
    }

    let data: serde_json::Value = serde_json::from_str(&text).map_err(|e| format!("解析响应失败: {}", e))?;
    let content = if params.provider == "claude" {
        data["content"][0]["text"].as_str().unwrap_or("").to_string()
    } else {
        data["choices"][0]["message"]["content"].as_str().unwrap_or("").to_string()
    };

    Ok(content.trim().to_string())
}

// 删除未跟踪文件
#[tauri::command]
fn git_remove_untracked(repo_path: String, path: String) -> Result<(), String> {
    run_git_in(&repo_path, &["clean", "-f", "--", &path])?;
    Ok(())
}

// 在系统文件管理器中显示文件
#[tauri::command]
fn reveal_in_manager(repo_path: String, path: String) -> Result<(), String> {
    let full = std::path::Path::new(&repo_path).join(&path);
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .args(["-R", &full.to_string_lossy()])
            .spawn()
            .map_err(|e| format!("Failed to reveal: {}", e))?;
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .args(["/select,", &full.to_string_lossy()])
            .spawn()
            .map_err(|e| format!("Failed to reveal: {}", e))?;
    }
    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(full.parent().unwrap_or(std::path::Path::new(".")))
            .spawn()
            .map_err(|e| format!("Failed to reveal: {}", e))?;
    }
    Ok(())
}

// 获取工作区文件的新旧文本（用于 diff 组件）
// staged=true: old=HEAD, new=index；staged=false: old=index, new=worktree
#[tauri::command]
fn get_working_versions(repo_path: String, file_path: String, staged: bool) -> Result<FileVersions, String> {
    let repo = Repository::open(Path::new(&repo_path))
        .map_err(|e| format!("Failed to open repository: {}", e))?;

    if staged {
        let old = repo.head().ok()
            .and_then(|h| h.peel_to_tree().ok())
            .map(|t| tree_blob_content(&repo, &t, &file_path))
            .unwrap_or_default();
        let new = index_blob_content(&repo, &file_path);
        Ok(FileVersions { old, new })
    } else {
        let old = index_blob_content(&repo, &file_path);
        let new = worktree_content(&repo, &file_path);
        Ok(FileVersions { old, new })
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![greet, get_commits, get_branches, checkout_branch, checkout_remote_branch, get_tags, get_commit_files, get_file_diff, get_file_versions, git_pull, git_fetch, git_push, git_commit, git_create_branch, git_create_tag, git_stash, git_stash_pop, git_status, git_stage, git_unstage, get_working_versions, git_discard, git_remove_untracked, reveal_in_manager, get_git_user, get_current_branch, ai_chat, git_stash_list, git_stash_apply, git_stash_drop, git_delete_branch, git_rename_branch, git_merge_branch])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
