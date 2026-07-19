import { useState, useEffect, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { useProjectStore, type Project } from '@/store/useProjectStore';
import type { Branch, Tag } from '@/types/git';
import { FolderOpen, Plus, Trash2, GitBranch, GitFork, TagIcon, Check, ArrowUp, ArrowDown, GitMerge, Copy, Pencil, CornerDownRight } from 'lucide-react';
import ContextMenu, { type MenuItem } from '@/components/ContextMenu';

interface ProjectSidebarProps {
  onProjectSelect: (project: Project) => void;
  onBranchSwitch?: () => void;
  refreshSignal?: number;
}

export default function ProjectSidebar({ onProjectSelect, onBranchSwitch, refreshSignal }: ProjectSidebarProps) {
  const {
    projects,
    selectedProjectId,
    addProject,
    removeProject,
    selectProject,
    loadProjects,
  } = useProjectStore();

  const [branches, setBranches] = useState<Branch[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [showFallbackInput, setShowFallbackInput] = useState(false);
  const [fallbackPath, setFallbackPath] = useState('');
  const [confirmBranch, setConfirmBranch] = useState<string | null>(null);
  const [checkoutDialog, setCheckoutDialog] = useState<{
    remoteName: string;
    localName: string;
    trackRemote: boolean;
  } | null>(null);
  const [localCollapsed, setLocalCollapsed] = useState(false);
  const [remoteCollapsed, setRemoteCollapsed] = useState(true);
  const [tagsCollapsed, setTagsCollapsed] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [branchMenu, setBranchMenu] = useState<{ x: number; y: number; name: string; isHead: boolean } | null>(null);
  const [renameTarget, setRenameTarget] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [projectWidth, setProjectWidth] = useState(224);
  const [branchWidth, setBranchWidth] = useState(224);
  const resizingRef = useRef<{ startX: number; startWidth: number; setter: (w: number) => void; min: number; max: number } | null>(null);

  function startResize(
    e: React.MouseEvent,
    setter: (w: number) => void,
    startWidth: number,
    min = 160,
    max = 500,
  ) {
    e.preventDefault();
    e.stopPropagation();
    resizingRef.current = { startX: e.clientX, startWidth, setter, min, max };

    function onMouseMove(ev: MouseEvent) {
      if (!resizingRef.current) return;
      const delta = ev.clientX - resizingRef.current.startX;
      const newWidth = Math.max(resizingRef.current.min, Math.min(resizingRef.current.max, resizingRef.current.startWidth + delta));
      resizingRef.current.setter(newWidth);
    }

    function onMouseUp() {
      resizingRef.current = null;
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    }

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  }

  // 加载保存的项目
  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  // 当选中项目改变时，加载分支列表
  useEffect(() => {
    async function loadBranches() {
      const selectedProject = projects.find((p) => p.id === selectedProjectId);
      if (!selectedProject) {
        setBranches([]);
        return;
      }

      setLoadingBranches(true);
      try {
        const [branchesResult, tagsResult] = await Promise.all([
          invoke<Branch[]>('get_branches', { repoPath: selectedProject.path }),
          invoke<Tag[]>('get_tags', { repoPath: selectedProject.path }),
        ]);
        setBranches(branchesResult);
        setTags(tagsResult);
      } catch (err) {
        console.error('Failed to load branches/tags:', err);
        setBranches([]);
        setTags([]);
      } finally {
        setLoadingBranches(false);
      }
    }

    loadBranches();
  }, [selectedProjectId, projects, refreshSignal]);

  function handleProjectClick(project: Project) {
    selectProject(project.id);
    onProjectSelect(project);
  }

  async function handleFolderSelect() {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: '选择 Git 仓库文件夹',
      });

      if (selected) {
        addProject(selected as string);
      }
    } catch (err) {
      console.error('Failed to open folder selector:', err);
      setShowFallbackInput(true);
    }
  }

  function handleFallbackAdd() {
    if (fallbackPath.trim()) {
      addProject(fallbackPath.trim());
      setFallbackPath('');
      setShowFallbackInput(false);
    }
  }

  function handleDeleteProject(e: React.MouseEvent, id: string) {
    e.stopPropagation();
    removeProject(id);
  }

  const selectedProject = projects.find((p) => p.id === selectedProjectId);
  const localBranches = branches.filter((b) => !b.is_remote);
  const remoteBranches = branches.filter((b) => b.is_remote);

  // 搜索过滤
  const q = searchQuery.toLowerCase().trim();
  const filteredLocal = q ? localBranches.filter((b) => b.name.toLowerCase().includes(q)) : localBranches;
  const filteredRemote = q ? remoteBranches.filter((b) => b.name.toLowerCase().includes(q)) : remoteBranches;
  const filteredTags = q ? tags.filter((t) => t.name.toLowerCase().includes(q)) : tags;

  function handleLocalBranchClick(branchName: string) {
    if (!selectedProject) return;
    setConfirmBranch(branchName);
  }

  function handleRemoteBranchClick(branchName: string) {
    if (!selectedProject) return;
    // 默认本地名: origin/main -> main
    const defaultLocal = branchName.includes('/')
      ? branchName.split('/').slice(1).join('/')
      : branchName;

    // 检查本地是否已有同名分支
    const localExists = localBranches.some((b) => b.name === defaultLocal);
    if (localExists) {
      // 本地分支已存在,走切换流程
      setConfirmBranch(defaultLocal);
    } else {
      // 本地分支不存在,弹检出对话框
      setCheckoutDialog({
        remoteName: branchName,
        localName: defaultLocal,
        trackRemote: true,
      });
    }
  }

  async function confirmCheckout() {
    if (!selectedProject || !confirmBranch) return;
    const branchName = confirmBranch;
    setConfirmBranch(null);

    try {
      await invoke('checkout_branch', {
        repoPath: selectedProject.path,
        branchName,
      });
      const result = await invoke<Branch[]>('get_branches', {
        repoPath: selectedProject.path,
      });
      setBranches(result);
      onBranchSwitch?.();
    } catch (err) {
      console.error('Failed to checkout branch:', err);
    }
  }

  async function confirmRemoteCheckout() {
    if (!selectedProject || !checkoutDialog) return;
    const { remoteName, localName, trackRemote } = checkoutDialog;
    setCheckoutDialog(null);

    try {
      await invoke('checkout_remote_branch', {
        repoPath: selectedProject.path,
        remoteBranchName: remoteName,
        localBranchName: localName,
        trackRemote,
      });
      const result = await invoke<Branch[]>('get_branches', {
        repoPath: selectedProject.path,
      });
      setBranches(result);
      onBranchSwitch?.();
    } catch (err) {
      console.error('Failed to checkout remote branch:', err);
    }
  }

  async function reloadBranchList() {
    if (!selectedProject) return;
    try {
      const result = await invoke<Branch[]>('get_branches', { repoPath: selectedProject.path });
      setBranches(result);
      onBranchSwitch?.();
    } catch (err) {
      console.error('Failed to reload branches:', err);
    }
  }

  async function confirmRename() {
    if (!selectedProject || !renameTarget) return;
    const newName = renameValue.trim();
    if (!newName || newName === renameTarget) {
      setRenameTarget(null);
      return;
    }
    try {
      await invoke('git_rename_branch', { repoPath: selectedProject.path, oldName: renameTarget, newName });
      setRenameTarget(null);
      await reloadBranchList();
    } catch (err) {
      console.error('Failed to rename branch:', err);
      window.alert(`重命名失败: ${err}`);
    }
  }

  function buildBranchMenuItems(): MenuItem[] {
    if (!branchMenu) return [];
    const { name, isHead } = branchMenu;
    const items: MenuItem[] = [];

    if (!isHead) {
      items.push({
        label: '检出（切换到此分支）',
        icon: <CornerDownRight className="h-3.5 w-3.5" />,
        onClick: () => handleLocalBranchClick(name),
      });
      items.push({
        label: '合并到当前分支',
        icon: <GitMerge className="h-3.5 w-3.5" />,
        onClick: async () => {
          if (!selectedProject) return;
          if (!window.confirm(`确定将 ${name} 合并到当前分支吗？`)) return;
          try {
            await invoke('git_merge_branch', { repoPath: selectedProject.path, branch: name });
            await reloadBranchList();
          } catch (err) {
            window.alert(`合并失败: ${err}`);
          }
        },
      });
      items.push({ separator: true });
      items.push({
        label: '重命名',
        icon: <Pencil className="h-3.5 w-3.5" />,
        onClick: () => {
          setRenameValue(name);
          setRenameTarget(name);
        },
      });
      items.push({
        label: '删除',
        icon: <Trash2 className="h-3.5 w-3.5" />,
        danger: true,
        onClick: async () => {
          if (!selectedProject) return;
          const force = window.confirm(`删除分支 ${name}？\n点击“确定”强制删除（-D），“取消”则不操作。`);
          if (!force) return;
          try {
            await invoke('git_delete_branch', { repoPath: selectedProject.path, name, force: true });
            await reloadBranchList();
          } catch (err) {
            window.alert(`删除失败: ${err}`);
          }
        },
      });
    } else {
      items.push({
        label: '当前分支（已检出）',
        icon: <Check className="h-3.5 w-3.5" />,
        disabled: true,
      });
      items.push({ separator: true });
      items.push({
        label: '重命名',
        icon: <Pencil className="h-3.5 w-3.5" />,
        onClick: () => {
          setRenameValue(name);
          setRenameTarget(name);
        },
      });
    }

    items.push({ separator: true });
    items.push({
      label: '复制分支名',
      icon: <Copy className="h-3.5 w-3.5" />,
      onClick: () => navigator.clipboard.writeText(name).catch(() => {}),
    });

    return items;
  }

  return (
    <div className="flex h-full bg-gray-50 dark:bg-gray-900 border-r border-gray-200 dark:border-gray-700 flex-shrink-0">
      {/* 左列：项目管理 */}
      <div
        className="relative flex flex-col border-r border-gray-200 dark:border-gray-700 flex-shrink-0 min-w-0"
        style={{ width: projectWidth }}
      >
        {/* 拖动分隔条（项目管理右侧） */}
        <div
          onMouseDown={(e) => startResize(e, setProjectWidth, projectWidth)}
          className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-blue-500/60 active:bg-blue-500 z-20"
          title="拖动调整项目管理宽度"
        />
        {/* 项目管理标题 */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800">
          <div className="flex items-center gap-2">
            <FolderOpen className="h-5 w-5 text-gray-600 dark:text-gray-400" />
            <h2 className="font-semibold text-gray-900 dark:text-white text-sm">
              项目管理
            </h2>
          </div>
          <button
            onClick={handleFolderSelect}
            className="p-1.5 rounded-md hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
            title="添加项目"
          >
            <Plus className="h-4 w-4 text-gray-600 dark:text-gray-400" />
          </button>
        </div>

        {/* 备用输入框 */}
        {showFallbackInput && (
          <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
            <div className="flex gap-2">
              <input
                type="text"
                value={fallbackPath}
                onChange={(e) => setFallbackPath(e.target.value)}
                placeholder="/path/to/repo"
                className="flex-1 px-3 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                onKeyDown={(e) => e.key === 'Enter' && handleFallbackAdd()}
              />
              <button
                onClick={handleFallbackAdd}
                className="px-2 py-1.5 text-xs bg-blue-500 text-white rounded hover:bg-blue-600 transition-colors"
              >
                添加
              </button>
            </div>
          </div>
        )}

        {/* 项目列表 */}
        <div className="flex-1 overflow-y-auto">
          {projects.length === 0 ? (
            <div className="px-4 py-6 text-center">
              <FolderOpen className="h-10 w-10 mx-auto text-gray-400 dark:text-gray-600 mb-2" />
              <p className="text-xs text-gray-500 dark:text-gray-400">
                暂无项目
              </p>
              <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                点击 + 添加
              </p>
            </div>
          ) : (
            <div className="py-1">
              {projects.map((project) => (
                <div
                  key={project.id}
                  onClick={() => handleProjectClick(project)}
                  className={`group flex items-center gap-3 px-4 py-2.5 cursor-pointer transition-colors ${
                    project.id === selectedProjectId
                      ? 'bg-blue-50 dark:bg-blue-900/30 border-l-2 border-blue-500'
                      : 'hover:bg-gray-100 dark:hover:bg-gray-800 border-l-2 border-transparent'
                  }`}
                >
                  <FolderOpen
                    className={`h-4 w-4 flex-shrink-0 ${
                      project.id === selectedProjectId
                        ? 'text-blue-500'
                        : 'text-gray-400 dark:text-gray-500'
                    }`}
                  />
                  <div className="flex-1 min-w-0">
                    <div
                      className={`text-sm font-medium truncate ${
                        project.id === selectedProjectId
                          ? 'text-blue-700 dark:text-blue-300'
                          : 'text-gray-900 dark:text-white'
                      }`}
                    >
                      {project.name}
                    </div>
                    <div className="text-xs text-gray-500 dark:text-gray-400 truncate">
                      {project.path}
                    </div>
                  </div>
                  {project.id === selectedProjectId && (
                    <Check className="h-4 w-4 text-blue-500 flex-shrink-0" />
                  )}
                  <button
                    onClick={(e) => handleDeleteProject(e, project.id)}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-red-100 dark:hover:bg-red-900/30 transition-opacity"
                    title="删除项目"
                  >
                    <Trash2 className="h-3 w-3 text-red-500" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 右列：分支管理 */}
      <div
        className="relative flex flex-col flex-shrink-0 min-w-0"
        style={{ width: branchWidth }}
      >
        {/* 拖动分隔条（分支管理右侧） */}
        <div
          onMouseDown={(e) => startResize(e, setBranchWidth, branchWidth)}
          className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-blue-500/60 active:bg-blue-500 z-20"
          title="拖动调整分支管理宽度"
        />

        {/* 分支管理标题 */}
        <div className="border-b border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800">
          <div className="flex items-center gap-2 px-4 py-3">
            <GitBranch className="h-5 w-5 text-gray-600 dark:text-gray-400" />
            <h2 className="font-semibold text-gray-900 dark:text-white text-sm">
              分支管理
            </h2>
            {loadingBranches && (
              <span className="text-xs text-gray-500 dark:text-gray-400 ml-auto">
                加载中...
              </span>
            )}
          </div>
          {/* 搜索框 */}
          <div className="px-3 pb-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索分支/标签..."
              className="w-full px-3 py-1.5 text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {!selectedProject ? (
            <div className="px-4 py-6 text-center">
              <GitBranch className="h-10 w-10 mx-auto text-gray-400 dark:text-gray-600 mb-2" />
              <p className="text-xs text-gray-500 dark:text-gray-400">
                请先选择项目
              </p>
            </div>
          ) : (
            <>
              {/* 本地分支 */}
              <div className="border-b border-gray-200 dark:border-gray-700">
                <div
                  className="px-4 py-2 bg-gray-100 dark:bg-gray-800 cursor-pointer select-none"
                  onClick={() => setLocalCollapsed(!localCollapsed)}
                >
                  <div className="flex items-center gap-2">
                    <span className={`text-xs transition-transform ${localCollapsed ? '-rotate-90' : ''}`}>▼</span>
                    <GitBranch className="h-4 w-4 text-gray-600 dark:text-gray-400" />
                    <h3 className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                      本地分支
                    </h3>
                    <span className="text-xs text-gray-500 dark:text-gray-400">
                      {filteredLocal.length}
                    </span>
                  </div>
                </div>
                {!localCollapsed && (
                <div className="py-1">
                  {localBranches.length > 0 ? (
                    filteredLocal.map((branch) => (
                      <div
                        key={branch.name}
                        onClick={() => !branch.is_head && handleLocalBranchClick(branch.name)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setBranchMenu({ x: e.clientX, y: e.clientY, name: branch.name, isHead: branch.is_head });
                        }}
                        className={`flex items-center gap-2 px-4 py-1.5 text-sm cursor-pointer select-none ${
                          branch.is_head
                            ? 'text-blue-600 dark:text-blue-400 font-medium bg-blue-50 dark:bg-blue-900/20'
                            : 'text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
                        }`}
                        title={branch.is_head ? '当前分支（右键更多操作）' : '点击切换；右键更多操作'}
                      >
                        <GitBranch className="h-3 w-3 flex-shrink-0" />
                        <span className="truncate" title={branch.name}>{branch.name}</span>
                        <div className="ml-auto flex items-center gap-1.5 flex-shrink-0">
                          {branch.ahead > 0 && (
                            <span className="text-xs text-green-600 dark:text-green-400 flex items-center" title={`领先 upstream ${branch.ahead} 个提交`}>
                              <ArrowUp className="h-3 w-3" />{branch.ahead}
                            </span>
                          )}
                          {branch.behind > 0 && (
                            <span className="text-xs text-red-500 dark:text-red-400 flex items-center" title={`落后 upstream ${branch.behind} 个提交`}>
                              <ArrowDown className="h-3 w-3" />{branch.behind}
                            </span>
                          )}
                          {branch.is_head && (
                            <span className="text-xs text-blue-500 dark:text-blue-400">
                              HEAD
                            </span>
                          )}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="px-4 py-3 text-center">
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        无本地分支
                      </p>
                    </div>
                  )}
                </div>
                )}
              </div>

              {/* 远程分支 */}
              <div>
                <div
                  className="px-4 py-2 bg-gray-100 dark:bg-gray-800 cursor-pointer select-none"
                  onClick={() => setRemoteCollapsed(!remoteCollapsed)}
                >
                  <div className="flex items-center gap-2">
                    <span className={`text-xs transition-transform ${remoteCollapsed ? '-rotate-90' : ''}`}>▼</span>
                    <GitFork className="h-4 w-4 text-gray-600 dark:text-gray-400" />
                    <h3 className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                      远程分支
                    </h3>
                    <span className="text-xs text-gray-500 dark:text-gray-400">
                      {filteredRemote.length}
                    </span>
                  </div>
                </div>
                {!remoteCollapsed && (
                  <div className="py-1">
                    {remoteBranches.length > 0 ? (
                      filteredRemote.map((branch) => (
                        <div
                          key={branch.name}
                          onClick={() => handleRemoteBranchClick(branch.name)}
                          className="flex items-center gap-2 px-4 py-1.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer select-none"
                          title="点击检出到本地"
                        >
                          <GitFork className="h-3 w-3 flex-shrink-0" />
                          <span className="truncate" title={branch.name}>{branch.name}</span>
                        </div>
                      ))
                    ) : (
                      <div className="px-4 py-3 text-center">
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                          无远程分支
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 标签 */}
              <div>
                <div
                  className="px-4 py-2 bg-gray-100 dark:bg-gray-800 cursor-pointer select-none"
                  onClick={() => setTagsCollapsed(!tagsCollapsed)}
                >
                  <div className="flex items-center gap-2">
                    <span className={`text-xs transition-transform ${tagsCollapsed ? '-rotate-90' : ''}`}>▼</span>
                    <TagIcon className="h-4 w-4 text-gray-600 dark:text-gray-400" />
                    <h3 className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                      标签
                    </h3>
                    <span className="text-xs text-gray-500 dark:text-gray-400">
                      {filteredTags.length}
                    </span>
                  </div>
                </div>
                {!tagsCollapsed && (
                  <div className="py-1">
                    {tags.length > 0 ? (
                      filteredTags.map((tag) => (
                        <div
                          key={tag.name}
                          className="flex items-center gap-2 px-4 py-1.5 text-sm text-gray-700 dark:text-gray-300"
                        >
                          <TagIcon className="h-3 w-3 flex-shrink-0 text-green-500" />
                          <span className="truncate" title={tag.name}>{tag.name}</span>
                        </div>
                      ))
                    ) : (
                      <div className="px-4 py-3 text-center">
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                          无标签
                        </p>
                      </div>
                  )}
                </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* 确认切换分支弹框 */}
      {confirmBranch && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 max-w-sm w-full mx-4">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
              切换分支
            </h3>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-6">
              确定要切换到分支 <span className="font-mono font-medium text-gray-900 dark:text-white">"{confirmBranch}"</span> 吗？
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setConfirmBranch(null)}
                className="px-4 py-2 text-sm text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 rounded-md hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
              >
                取消
              </button>
              <button
                onClick={confirmCheckout}
                className="px-4 py-2 text-sm text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors"
              >
                确认切换
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 远程分支检出对话框 */}
      {checkoutDialog && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 max-w-md w-full mx-4">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
              检出远程分支
            </h3>

            <div className="space-y-4">
              {/* 远程分支名 */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  远程分支
                </label>
                <div className="px-3 py-2 text-sm font-mono bg-gray-100 dark:bg-gray-700 rounded-md text-gray-900 dark:text-white">
                  {checkoutDialog.remoteName}
                </div>
              </div>

              {/* 本地分支名 */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  本地分支名称
                </label>
                <input
                  type="text"
                  value={checkoutDialog.localName}
                  onChange={(e) =>
                    setCheckoutDialog({
                      ...checkoutDialog,
                      localName: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* 追踪远程分支 */}
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={checkoutDialog.trackRemote}
                  onChange={(e) =>
                    setCheckoutDialog({
                      ...checkoutDialog,
                      trackRemote: e.target.checked,
                    })
                  }
                  className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
                />
                <span className="text-sm text-gray-700 dark:text-gray-300">
                  追踪远程分支
                </span>
              </label>
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => setCheckoutDialog(null)}
                className="px-4 py-2 text-sm text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 rounded-md hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
              >
                取消
              </button>
              <button
                onClick={confirmRemoteCheckout}
                className="px-4 py-2 text-sm text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors"
              >
                检出
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 本地分支右键菜单 */}
      {branchMenu && (
        <ContextMenu
          x={branchMenu.x}
          y={branchMenu.y}
          items={buildBranchMenuItems()}
          onClose={() => setBranchMenu(null)}
        />
      )}

      {/* 重命名分支弹框 */}
      {renameTarget && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 max-w-sm w-full mx-4">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">重命名分支</h3>
            <input
              type="text"
              value={renameValue}
              autoFocus
              onChange={(e) => setRenameValue(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && confirmRename()}
              className="w-full px-3 py-2 text-sm font-mono border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <div className="flex justify-end gap-3 mt-6">
              <button onClick={() => setRenameTarget(null)} className="px-4 py-2 text-sm text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 rounded-md hover:bg-gray-200 dark:hover:bg-gray-600">
                取消
              </button>
              <button onClick={confirmRename} className="px-4 py-2 text-sm text-white bg-blue-600 rounded-md hover:bg-blue-700">
                重命名
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
