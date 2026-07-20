import { useState, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useProjectStore, type Project } from '@/store/useProjectStore';
import type { Commit, Branch, StatusFile } from '@/types/git';
import {
  Loader2, GitBranch, GitFork, GitPullRequest, GitMerge, Upload,
  Tag as TagIcon, Archive, RefreshCw, FolderOpen, Settings,
} from 'lucide-react';
import GitGraph from '@/components/GitGraph';
import CommitChanges from '@/components/CommitChanges';
import ProjectSidebar from '@/components/ProjectSidebar';
import CommitDetails from '@/components/CommitDetails';
import GitActionDialog, { type GitActionType } from '@/components/GitActionDialog';
import CommitView from '@/components/CommitView';
import SettingsView from '@/components/SettingsView';
import StashManagerDialog from '@/components/StashManagerDialog';
import { useLogStore } from '@/store/useLogStore';

function App() {
  const { selectedProjectId, projects, loadProjects } = useProjectStore();
  const { addLog } = useLogStore();

  const [commits, setCommits] = useState<Commit[]>([]);
  const [selectedCommit, setSelectedCommit] = useState<Commit | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorExpanded, setErrorExpanded] = useState(false);
  const [aheadBehind, setAheadBehind] = useState<{ ahead: number; behind: number }>({ ahead: 0, behind: 0 });
  const [dirtyCount, setDirtyCount] = useState(0);
  const [actionRunning, setActionRunning] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [dialog, setDialog] = useState<GitActionType | null>(null);
  const [commitMode, setCommitMode] = useState(false);
  const [settingsMode, setSettingsMode] = useState(false);
  const [stashOpen, setStashOpen] = useState(false);

  // 加载保存的项目
  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  // 当选中项目改变时，自动加载提交
  useEffect(() => {
    async function loadCommits() {
      const selectedProject = projects.find((p) => p.id === selectedProjectId);
      if (!selectedProject) {
        setCommits([]);
        setSelectedCommit(null);
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const result = await invoke<Commit[]>('get_commits', {
          repoPath: selectedProject.path,
          limit: 50,
        });
        setCommits(result);
        // 自动选中第一个提交
        setSelectedCommit(result.length > 0 ? result[0] : null);
      } catch (err) {
        setError(err as string);
        console.error('Failed to load commits:', err);
        setCommits([]);
        setSelectedCommit(null);
      } finally {
        setLoading(false);
      }
    }

    loadCommits();
    loadRepoStatus();
  }, [selectedProjectId, projects]);

  // 加载 ahead/behind 和工作区改动文件数
  async function loadRepoStatus() {
    const selectedProject = projects.find((p) => p.id === selectedProjectId);
    if (!selectedProject) {
      setAheadBehind({ ahead: 0, behind: 0 });
      setDirtyCount(0);
      return;
    }
    try {
      const branches = await invoke<Branch[]>('get_branches', { repoPath: selectedProject.path });
      const head = branches.find((b) => b.is_head && !b.is_remote);
      setAheadBehind(head ? { ahead: head.ahead, behind: head.behind } : { ahead: 0, behind: 0 });
    } catch {
      setAheadBehind({ ahead: 0, behind: 0 });
    }
    try {
      const files = await invoke<StatusFile[]>('git_status', { repoPath: selectedProject.path });
      setDirtyCount(files.length);
    } catch {
      setDirtyCount(0);
    }
  }

  function handleProjectSelect(_project: Project) {
    // 项目切换时清空当前状态
    setCommits([]);
    setSelectedCommit(null);
    setError(null);
  }

  async function reloadCommits() {
    const selectedProject = projects.find((p) => p.id === selectedProjectId);
    if (!selectedProject) return;

    setLoading(true);
    setError(null);
    try {
      const result = await invoke<Commit[]>('get_commits', {
        repoPath: selectedProject.path,
        limit: 50,
      });
      setCommits(result);
      setSelectedCommit(result.length > 0 ? result[0] : null);
    } catch (err) {
      setError(err as string);
    } finally {
      setLoading(false);
    }
  }

  async function handleBranchSwitch() {
    await reloadCommits();
  }

  // 静默刷新提交（不触发全屏 loading，避免操作后界面闪烁）
  async function silentReloadCommits() {
    const selectedProject = projects.find((p) => p.id === selectedProjectId);
    if (!selectedProject) return;
    try {
      const result = await invoke<Commit[]>('get_commits', { repoPath: selectedProject.path, limit: 50 });
      setCommits(result);
      setSelectedCommit(result.length > 0 ? result[0] : null);
    } catch (err) {
      console.error('Silent reload failed:', err);
    }
  }

  async function handleGitAction(command: 'git_pull' | 'git_fetch' | 'git_push', label: string) {
    const selectedProject = projects.find((p) => p.id === selectedProjectId);
    if (!selectedProject) return;

    setActionRunning(label);
    setStatus(null);
    setError(null);
    setErrorExpanded(false);
    addLog('info', label, `开始执行 ${label}…`);
    console.log(`[GitNexus] ${label} 开始`, { command, repoPath: selectedProject.path });
    try {
      const out = await invoke<string>(command, { repoPath: selectedProject.path });
      console.log(`[GitNexus] ${label} 成功:`, out);
      const msg = out.trim() || `${label}完成`;
      setStatus(msg);
      addLog('success', label, msg);
      // 并行静默刷新，避免界面闪烁
      await Promise.all([silentReloadCommits(), loadRepoStatus()]);
      setRefreshSignal((n) => n + 1);
    } catch (err) {
      console.error(`[GitNexus] ${label} 失败:`, err);
      const msg = `${label}失败: ${err}`;
      setError(msg);
      addLog('error', label, msg);
    } finally {
      setActionRunning(null);
    }
  }

  function handleCommitClick(commit: Commit) {
    setSelectedCommit(commit);
  }

  const selectedProject = projects.find((p) => p.id === selectedProjectId);

  return (
    <div className="flex flex-col h-screen bg-white dark:bg-gray-950">
      {/* 顶部工具栏 */}
      <div className="flex items-center gap-2 px-4 py-2 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 flex-shrink-0 overflow-x-auto">
        <h1 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2 mr-3 pr-3 border-r border-gray-200 dark:border-gray-700">
          <GitFork className="h-5 w-5 text-blue-500" />
          GitNexus
        </h1>

        {/* 操作按钮 */}
        <ToolbarButton icon={<RefreshCw className="h-4 w-4" />} label="获取" onClick={() => handleGitAction('git_fetch', '获取')} disabled={!selectedProject || !!actionRunning} loading={actionRunning === '获取'} />
        <ToolbarButton icon={<GitPullRequest className="h-4 w-4" />} label="拉取" onClick={() => handleGitAction('git_pull', '拉取')} disabled={!selectedProject || !!actionRunning} loading={actionRunning === '拉取'} badge={aheadBehind.behind} badgeColor="red" />
        <ToolbarButton icon={<Upload className="h-4 w-4" />} label="推送" onClick={() => handleGitAction('git_push', '推送')} disabled={!selectedProject || !!actionRunning} loading={actionRunning === '推送'} badge={aheadBehind.ahead} badgeColor="green" />
        <div className="w-px h-6 bg-gray-200 dark:bg-gray-700 mx-1" />
        <ToolbarButton icon={<GitMerge className="h-4 w-4" />} label="提交" onClick={() => setCommitMode(true)} disabled={!selectedProject} badge={dirtyCount} badgeColor="blue" />
        <ToolbarButton icon={<GitBranch className="h-4 w-4" />} label="分支" onClick={() => setDialog('branch')} disabled={!selectedProject} />
        <ToolbarButton icon={<TagIcon className="h-4 w-4" />} label="标签" onClick={() => setDialog('tag')} disabled={!selectedProject} />
        <ToolbarButton icon={<Archive className="h-4 w-4" />} label="贮藏" onClick={() => setStashOpen(true)} disabled={!selectedProject} />

        {/* 设置 */}
        <ToolbarButton icon={<Settings className="h-4 w-4" />} label="设置" onClick={() => setSettingsMode(true)} />

        {/* 当前项目信息 */}
        <div className="ml-auto flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400 min-w-0">
          {selectedProject ? (
            <>
              <FolderOpen className="h-4 w-4 text-blue-500 flex-shrink-0" />
              <span className="font-medium text-gray-900 dark:text-white truncate">
                {selectedProject.name}
              </span>
              <span className="text-gray-400 dark:text-gray-500 truncate hidden md:inline">
                {selectedProject.path}
              </span>
            </>
          ) : (
            <span className="text-gray-400">未选择项目</span>
          )}
        </div>

        {status && !error && (
          <div className="flex-shrink-0 ml-2 px-2 py-1 text-xs text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-900/20 rounded-md border border-green-200 dark:border-green-800 truncate max-w-[240px]" title={status}>
            {status}
          </div>
        )}

        {error && (
          <div
            onClick={() => setErrorExpanded((v) => !v)}
            className="flex-shrink-0 ml-2 px-2 py-1 text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 rounded-md border border-red-200 dark:border-red-800 cursor-pointer max-w-[420px]"
            title="点击展开/收起完整信息"
          >
            {errorExpanded ? (
              <pre className="whitespace-pre-wrap break-all max-h-40 overflow-y-auto font-sans">{error}</pre>
            ) : (
              <span className="truncate inline-block max-w-[400px] align-middle">{error}</span>
            )}
          </div>
        )}
      </div>

      {/* 主内容区域 - 三栏布局 */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {settingsMode ? (
          <div className="flex-1 min-w-0">
            <SettingsView onClose={() => setSettingsMode(false)} />
          </div>
        ) : (
        <>
        {/* 左侧：项目管理侧边栏 */}
        <ProjectSidebar onProjectSelect={handleProjectSelect} onBranchSwitch={handleBranchSwitch} refreshSignal={refreshSignal} />

        {/* 中部主区 - 提交图 */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          {commitMode && selectedProject ? (
            <CommitView
              repoPath={selectedProject.path}
              onClose={() => setCommitMode(false)}
              onCommitted={async (result) => {
                setCommitMode(false);
                if (result.ok) {
                  setStatus(result.message);
                  addLog('success', '提交', result.message);
                  await reloadCommits();
                  await loadRepoStatus();
                  setRefreshSignal((n) => n + 1);
                } else {
                  setError(result.message);
                  addLog('error', '提交', result.message);
                }
              }}
            />
          ) : loading ? (
            <div className="flex-1 flex items-center justify-center bg-gray-50 dark:bg-gray-900">
              <div className="text-center">
                <Loader2 className="h-12 w-12 mx-auto text-gray-400 dark:text-gray-600 mb-4 animate-spin" />
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  正在加载提交...
                </p>
              </div>
            </div>
          ) : selectedProject ? (
            commits.length > 0 ? (
              <>
                {/* 上部：提交记录列表 */}
                <div className="h-[40%] min-h-0 min-w-0 flex flex-col border-b border-gray-200 dark:border-gray-800">
                  <div className="px-4 py-2 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 flex-shrink-0">
                    <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
                      提交记录 ({commits.length})
                    </h2>
                  </div>
                  <div className="flex-1 overflow-hidden bg-white dark:bg-gray-950 min-h-0 min-w-0">
                    <GitGraph commits={commits} onCommitClick={handleCommitClick} selectedCommit={selectedCommit} />
                  </div>
                </div>

                {/* 中部：文件变更 + diff（提交详情在文件列表下方） */}
                <div className="flex-1 min-h-0 min-w-0">
                  <CommitChanges
                    commit={selectedCommit}
                    repoPath={selectedProject?.path}
                    footer={<CommitDetails commit={selectedCommit} />}
                  />
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center bg-gray-50 dark:bg-gray-900">
                <div className="text-center">
                  <GitBranch className="h-16 w-16 mx-auto text-gray-400 dark:text-gray-600 mb-4" />
                  <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-2">
                    无提交记录
                  </h3>
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    该项目可能不是有效的 Git 仓库
                  </p>
                </div>
              </div>
            )
          ) : (
            <div className="flex-1 flex items-center justify-center bg-gray-50 dark:bg-gray-900">
              <div className="text-center">
                <GitFork className="h-16 w-16 mx-auto text-gray-400 dark:text-gray-600 mb-4" />
                <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-2">
                  欢迎使用 GitNexus
                </h3>
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                  从左侧添加 Git 项目开始
                </p>
                <div className="text-xs text-gray-500 dark:text-gray-500 bg-gray-100 dark:bg-gray-800 rounded-lg px-4 py-3 inline-block">
                  <p>提示：点击左侧栏顶部的 + 按钮</p>
                  <p className="mt-1">输入 Git 仓库路径，如：</p>
                  <code className="text-blue-600 dark:text-blue-400">
                    /Users/leilei/www/leilei/GitNexus
                  </code>
                </div>
              </div>
            </div>
          )}
        </div>
        </>
        )}
      </div>

      {/* Git 操作弹窗 */}
      {dialog && selectedProject && (
        <GitActionDialog
          type={dialog}
          repoPath={selectedProject.path}
          onClose={() => setDialog(null)}
          onDone={async (result) => {
            setDialog(null);
            if (result.ok) {
              setStatus(result.message);
              addLog('success', dialog, result.message);
              await reloadCommits();
              setRefreshSignal((n) => n + 1);
            } else {
              setError(result.message);
              addLog('error', dialog, result.message);
            }
          }}
        />
      )}

      {/* 贮藏管理 */}
      {stashOpen && selectedProject && (
        <StashManagerDialog
          repoPath={selectedProject.path}
          onClose={() => setStashOpen(false)}
          onChanged={async () => {
            await reloadCommits();
            await loadRepoStatus();
            setRefreshSignal((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}

function ToolbarButton({
  icon,
  label,
  onClick,
  disabled,
  loading,
  badge,
  badgeColor = 'blue',
}: {
  icon: React.ReactNode;
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  loading?: boolean;
  badge?: number;
  badgeColor?: 'blue' | 'red' | 'green';
}) {
  const badgeCls =
    badgeColor === 'red'
      ? 'bg-red-500 text-white'
      : badgeColor === 'green'
        ? 'bg-green-500 text-white'
        : 'bg-blue-500 text-white';
  return (
    <button
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-gray-700 dark:text-gray-300 rounded-md hover:bg-gray-200 dark:hover:bg-gray-700 active:bg-gray-300 dark:active:bg-gray-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      <span className="hidden sm:inline">{label}</span>
      {badge !== undefined && badge > 0 && (
        <span className={`ml-0.5 px-1.5 py-0.5 text-[10px] font-bold rounded-full ${badgeCls}`}>{badge}</span>
      )}
    </button>
  );
}

export default App;
