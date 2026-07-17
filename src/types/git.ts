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
  target_commit_hash: string;
}
