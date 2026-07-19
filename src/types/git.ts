export interface Commit {
  hash: string;
  short_hash: string;
  message: string;
  author: string;
  email: string;
  timestamp: number;
  parents: string[];
}

export interface Branch {
  name: string;
  is_head: boolean;
  is_remote: boolean;
  ahead: number;
  behind: number;
  target_commit_hash: string;
}

export interface Tag {
  name: string;
  target_commit_hash: string;
}

export interface FileChange {
  path: string;
  status: string;
}

export interface FileVersions {
  old: string;
  new: string;
}

export interface StatusFile {
  path: string;
  staged: string; // 'A','M','D','R' or ''
  unstaged: string; // 'M','D','R','?' or ''
}

export interface StashEntry {
  index: number;
  message: string;
  date: string;
}
