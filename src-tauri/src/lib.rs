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
        let (branch, _branch_type) = branch_result
            .map_err(|e| format!("Failed to process branch: {}", e))?;

        // 获取分支名称
        let branch_name_result = branch.name();
        let branch_name = match branch_name_result {
            Ok(Some(name)) => name.to_string(),
            Ok(None) => String::from("<unknown>"),
            Err(_) => String::from("<error>"),
        };

        let is_head = branch_name == head_name;

        // 获取分支指向的提交
        let reference = branch.into_reference();
        let commit = reference.peel_to_commit()
            .map_err(|e| format!("Failed to peel to commit: {}", e))?;

        let target_hash = commit.id().to_string();

        branches.push(Branch {
            name: branch_name,
            is_head,
            target_commit_hash: target_hash,
        });
    }

    // 按名称排序
    branches.sort_by(|a, b| a.name.cmp(&b.name));

    Ok(branches)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![greet, get_commits, get_branches])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
