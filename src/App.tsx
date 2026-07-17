import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Button } from '@/components/ui/button';
import { FolderOpen, GitBranch, Loader2 } from 'lucide-react';
import type { Commit } from '@/types/git';
import GitGraph from '@/components/GitGraph';
import BranchSidebar from '@/components/BranchSidebar';
import CommitDetails from '@/components/CommitDetails';

function App() {
  const [repoPath, setRepoPath] = useState('/Users/leilei/www/leilei');
  const [commits, setCommits] = useState<Commit[]>([]);
  const [selectedCommit, setSelectedCommit] = useState<Commit | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedBranch, setSelectedBranch] = useState<string | null>(null);

  async function loadCommits() {
    setLoading(true);
    setError(null);
    try {
      const result = await invoke<Commit[]>('get_commits', {
        repoPath,
        limit: 50,
      });
      setCommits(result);
      if (result.length > 0) {
        setSelectedCommit(result[0]);
      }
    } catch (err) {
      setError(err as string);
      console.error('Failed to load commits:', err);
    } finally {
      setLoading(false);
    }
  }

  function handleBranchSelect(branchName: string) {
    setSelectedBranch(branchName);
    // 可以在后续实现分支切换时的过滤逻辑
    console.log('Selected branch:', branchName);
  }

  function handleCommitClick(commit: Commit) {
    setSelectedCommit(commit);
  }

  return (
    <div className="flex flex-col h-screen bg-white dark:bg-gray-950">
      {/* 顶部工具栏 */}
      <div className="flex items-center gap-4 px-6 py-3 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900">
        <h1 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
          <GitBranch className="h-6 w-6" />
          GitNexus
        </h1>

        <div className="flex-1 flex items-center gap-2">
          <input
            type="text"
            value={repoPath}
            onChange={(e) => setRepoPath(e.currentTarget.value)}
            className="flex-1 px-4 py-2 text-sm rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="/path/to/repository"
          />
          <Button onClick={loadCommits} disabled={loading} size="sm">
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Loading...
              </>
            ) : (
              <>
                <FolderOpen className="h-4 w-4 mr-2" />
                Open
              </>
            )}
          </Button>
        </div>

        {error && (
          <div className="px-4 py-2 text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 rounded-md border border-red-200 dark:border-red-800">
            {error}
          </div>
        )}
      </div>

      {/* 主内容区域 - 三栏布局 */}
      <div className="flex flex-1 overflow-hidden">
        {/* 左侧分支栏 */}
        {repoPath && (
          <BranchSidebar
            repoPath={repoPath}
            onBranchSelect={handleBranchSelect}
          />
        )}

        {/* 中部主区 - 提交图 */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {commits.length > 0 ? (
            <>
              <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900">
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
                  Commit Graph
                  {selectedBranch && (
                    <span className="ml-2 text-sm font-normal text-gray-600 dark:text-gray-400">
                      ({selectedBranch})
                    </span>
                  )}
                </h2>
                <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                  Showing {commits.length} commits
                </p>
              </div>

              <div className="flex-1 overflow-auto bg-white dark:bg-gray-950">
                <GitGraph commits={commits} onCommitClick={handleCommitClick} />
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center bg-gray-50 dark:bg-gray-900">
              <div className="text-center">
                <GitBranch className="h-16 w-16 mx-auto text-gray-400 dark:text-gray-600 mb-4" />
                <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-2">
                  No Repository Loaded
                </h3>
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                  Enter a repository path and click "Open" to view the commit graph
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-500">
                  Try: /Users/leilei/www/leilei/GitNexus
                </p>
              </div>
            </div>
          )}
        </div>

        {/* 右侧详情栏 */}
        <CommitDetails commit={selectedCommit} />
      </div>
    </div>
  );
}

export default App;
