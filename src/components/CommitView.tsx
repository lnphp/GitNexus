import { useState, useEffect, useMemo, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import ReactDiffViewer, { DiffMethod } from 'react-diff-viewer-continued';
import type { StatusFile, FileVersions } from '@/types/git';
import { X, Plus, Minus, FileText, ChevronRight, Folder, Copy, Trash2, FolderSearch, Check, User, GitBranch, Sparkles, Loader2 } from 'lucide-react';
import ContextMenu, { type MenuItem } from '@/components/ContextMenu';
import { useSettingsStore } from '@/store/useSettingsStore';
import { generateCommitMessage } from '@/lib/ai';

interface CommitViewProps {
  repoPath: string;
  onClose: () => void;
  onCommitted: (result: { ok: boolean; message: string }) => void;
}

const STATUS_BADGE: Record<string, string> = {
  A: 'A', M: 'M', D: 'D', R: 'R', '?': '?',
};
const STATUS_COLOR: Record<string, string> = {
  A: 'text-green-600 dark:text-green-400',
  M: 'text-yellow-600 dark:text-yellow-400',
  D: 'text-red-600 dark:text-red-400',
  R: 'text-blue-600 dark:text-blue-400',
  '?': 'text-gray-500',
};

// ===== 目录树 =====
interface TreeNode {
  name: string;
  path: string;
  isDir: boolean;
  code?: string;
  children: TreeNode[];
}

function buildTree(files: { path: string; code: string }[]): TreeNode {
  const root: TreeNode = { name: '', path: '', isDir: true, children: [] };
  for (const f of files) {
    const parts = f.path.split('/');
    let cur = root;
    for (let i = 0; i < parts.length; i++) {
      const isLast = i === parts.length - 1;
      const fullPath = parts.slice(0, i + 1).join('/');
      let child = cur.children.find((c) => c.name === parts[i]);
      if (!child) {
        child = {
          name: parts[i],
          path: fullPath,
          isDir: !isLast,
          code: isLast ? f.code : undefined,
          children: [],
        };
        cur.children.push(child);
      }
      cur = child;
    }
  }
  const sort = (n: TreeNode) => {
    n.children.sort((a, b) => (a.isDir !== b.isDir ? (a.isDir ? -1 : 1) : a.name.localeCompare(b.name)));
    n.children.forEach(sort);
  };
  sort(root);
  return root;
}

function countFiles(n: TreeNode): number {
  if (!n.isDir) return 1;
  return n.children.reduce((s, c) => s + countFiles(c), 0);
}

// 把新旧文本转成简易 diff 文本（按行对比）供 AI 生成
function diffFromVersions(v: FileVersions): string {
  const oldLines = v.old.split('\n');
  const newLines = v.new.split('\n');
  const out: string[] = [];
  const max = Math.max(oldLines.length, newLines.length);
  for (let i = 0; i < max; i++) {
    const o = oldLines[i];
    const n = newLines[i];
    if (o === n) {
      out.push(` ${o ?? ''}`);
    } else {
      if (o !== undefined) out.push(`-${o}`);
      if (n !== undefined) out.push(`+${n}`);
    }
  }
  return out.join('\n');
}

export default function CommitView({ repoPath, onClose, onCommitted }: CommitViewProps) {
  const { aiCommit } = useSettingsStore();
  const [statusFiles, setStatusFiles] = useState<StatusFile[]>([]);
  const [selected, setSelected] = useState<{ path: string; staged: boolean } | null>(null);
  const [versions, setVersions] = useState<FileVersions | null>(null);
  const [message, setMessage] = useState('');
  const [pushAfter, setPushAfter] = useState(false);
  const [running, setRunning] = useState(false);
  const [expandedDirs, setExpandedDirs] = useState<Set<string>>(new Set());
  const [selectedStaged, setSelectedStaged] = useState<Set<string>>(new Set());
  const [selectedUnstaged, setSelectedUnstaged] = useState<Set<string>>(new Set());
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; path: string; staged: boolean; code: string } | null>(null);
  const [gitUser, setGitUser] = useState<{ name: string; email: string } | null>(null);
  const [currentBranch, setCurrentBranch] = useState('');
  const [commitAreaRatio, setCommitAreaRatio] = useState(0.7); // 中部区域占比
  const resizeRef = useRef<{ startY: number; startRatio: number; containerHeight: number } | null>(null);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  async function loadStatus() {
    try {
      const result = await invoke<StatusFile[]>('git_status', { repoPath });
      setStatusFiles(result);
      // 默认全选已暂存的文件
      const stagedPaths = result.filter((f) => f.staged !== '').map((f) => f.path);
      setSelectedStaged(new Set(stagedPaths));
      // 默认不选未暂存的文件
      setSelectedUnstaged(new Set());
    } catch (err) {
      console.error('Failed to load status:', err);
      setStatusFiles([]);
    }
  }

  useEffect(() => {
    loadStatus();
    // 加载 git 用户和当前分支
    invoke<[string, string]>('get_git_user', { repoPath })
      .then(([name, email]) => setGitUser({ name, email }))
      .catch(() => setGitUser(null));
    invoke<string>('get_current_branch', { repoPath })
      .then(setCurrentBranch)
      .catch(() => setCurrentBranch(''));
  }, [repoPath]);

  // 中部区域上下拖动调整高度
  function startResize(e: React.MouseEvent) {
    e.preventDefault();
    const container = e.currentTarget.parentElement as HTMLElement | null;
    const containerHeight = container?.clientHeight || 1;
    resizeRef.current = { startY: e.clientY, startRatio: commitAreaRatio, containerHeight };
    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';

    function onMove(ev: MouseEvent) {
      if (!resizeRef.current) return;
      const delta = ev.clientY - resizeRef.current.startY;
      const ratioDelta = delta / resizeRef.current.containerHeight;
      const newRatio = Math.max(0.3, Math.min(0.9, resizeRef.current.startRatio + ratioDelta));
      setCommitAreaRatio(newRatio);
    }
    function onUp() {
      resizeRef.current = null;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    }
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }

  // 加载选中文件的 diff
  useEffect(() => {
    if (!selected) {
      setVersions(null);
      return;
    }
    invoke<FileVersions>('get_working_versions', {
      repoPath,
      filePath: selected.path,
      staged: selected.staged,
    })
      .then(setVersions)
      .catch((err) => {
        console.error('Failed to load diff:', err);
        setVersions(null);
      });
  }, [selected, repoPath, statusFiles]);

  const stagedFiles = statusFiles.filter((f) => f.staged !== '');
  const unstagedFiles = statusFiles.filter((f) => f.unstaged !== '');

  const stagedTree = useMemo(
    () => buildTree(stagedFiles.map((f) => ({ path: f.path, code: f.staged }))),
    [stagedFiles],
  );
  const unstagedTree = useMemo(
    () => buildTree(unstagedFiles.map((f) => ({ path: f.path, code: f.unstaged }))),
    [unstagedFiles],
  );

  // 默认展开所有目录
  useEffect(() => {
    const collect = (list: TreeNode[], set: Set<string>) => {
      list.forEach((n) => {
        if (n.isDir) {
          set.add(n.path);
          collect(n.children, set);
        }
      });
    };
    const dirs = new Set<string>();
    collect(stagedTree.children, dirs);
    collect(unstagedTree.children, dirs);
    setExpandedDirs(dirs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFiles]);

  function toggleDir(path: string) {
    setExpandedDirs((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  async function stage(path: string) {
    await invoke('git_stage', { repoPath, path });
    await loadStatus();
    setSelectedStaged((prev) => new Set(prev).add(path));
    setSelectedUnstaged((prev) => {
      const next = new Set(prev);
      next.delete(path);
      return next;
    });
  }
  async function unstage(path: string) {
    await invoke('git_unstage', { repoPath, path });
    await loadStatus();
    setSelectedStaged((prev) => {
      const next = new Set(prev);
      next.delete(path);
      return next;
    });
  }

  function toggleFileSelection(path: string, staged: boolean) {
    if (staged) {
      setSelectedStaged((prev) => {
        const next = new Set(prev);
        if (next.has(path)) next.delete(path);
        else next.add(path);
        return next;
      });
    } else {
      setSelectedUnstaged((prev) => {
        const next = new Set(prev);
        if (next.has(path)) next.delete(path);
        else next.add(path);
        return next;
      });
    }
  }

  function toggleAllStaged(checked: boolean) {
    if (checked) {
      setSelectedStaged(new Set(stagedFiles.map((f) => f.path)));
    } else {
      setSelectedStaged(new Set());
    }
  }

  function toggleAllUnstaged(checked: boolean) {
    if (checked) {
      setSelectedUnstaged(new Set(unstagedFiles.map((f) => f.path)));
    } else {
      setSelectedUnstaged(new Set());
    }
  }

  // 收集目录下所有文件路径
  function collectFilePaths(node: TreeNode): string[] {
    if (!node.isDir) return [node.path];
    return node.children.flatMap((c) => collectFilePaths(c));
  }

  // 选中/取消整个目录下的文件
  function toggleDirSelection(node: TreeNode, staged: boolean) {
    const paths = collectFilePaths(node);
    const setter = staged ? setSelectedStaged : setSelectedUnstaged;
    setter((prev) => {
      const next = new Set(prev);
      const allSelected = paths.every((p) => next.has(p));
      if (allSelected) {
        paths.forEach((p) => next.delete(p));
      } else {
        paths.forEach((p) => next.add(p));
      }
      return next;
    });
  }

  async function stageSelected() {
    for (const path of selectedUnstaged) {
      await invoke('git_stage', { repoPath, path });
    }
    await loadStatus();
  }

  async function handleAiGenerate() {
    setAiError(null);
    if (selectedStaged.size === 0) {
      setAiError('请先暂存文件再生成提交信息');
      return;
    }
    if (!aiCommit.apiKey) {
      setAiError('请先在「设置 → AI Commit」中配置 API Key');
      return;
    }

    setAiGenerating(true);
    try {
      // 收集已暂存文件的 diff 文本
      const diffs: string[] = [];
      for (const path of selectedStaged) {
        try {
          const v = await invoke<FileVersions>('get_working_versions', {
            repoPath,
            filePath: path,
            staged: true,
          });
          diffs.push(`--- a/${path}\n+++ b/${path}\n${diffFromVersions(v)}`);
        } catch {
          // 跳过读不到的文件
        }
      }
      const diffText = diffs.join('\n\n');
      if (!diffText.trim()) {
        setAiError('无法读取暂存文件的变更');
        return;
      }
      const msg = await generateCommitMessage(aiCommit, diffText);
      if (msg) {
        setMessage(msg);
      } else {
        setAiError('AI 返回了空内容');
      }
    } catch (err) {
      setAiError(`AI 生成失败: ${err}`);
    } finally {
      setAiGenerating(false);
    }
  }

  async function handleCommit() {
    if (message.trim().length === 0) return;
    if (selectedStaged.size === 0) {
      onCommitted({ ok: false, message: '请至少选择一个文件提交' });
      return;
    }
    setRunning(true);
    try {
      // 先取消暂存所有未选中的文件
      const toUnstage = stagedFiles.filter((f) => !selectedStaged.has(f.path));
      for (const f of toUnstage) {
        await invoke('git_unstage', { repoPath, path: f.path });
      }

      const out = await invoke<string>('git_commit', { repoPath, message, stageAll: false });

      // 恢复取消暂存的文件
      for (const f of toUnstage) {
        await invoke('git_stage', { repoPath, path: f.path });
      }

      if (pushAfter) {
        try {
          await invoke<string>('git_push', { repoPath });
        } catch (e) {
          onCommitted({ ok: false, message: `已提交，但推送失败: ${e}` });
          return;
        }
      }
      onCommitted({ ok: true, message: out.trim() || '提交成功' });
    } catch (err) {
      onCommitted({ ok: false, message: `提交失败: ${err}` });
    } finally {
      setRunning(false);
    }
  }

  function renderTreeNode(node: TreeNode, depth: number, staged: boolean): React.ReactNode {
    if (!node.isDir) {
      // 文件节点
      const isSelected = selected?.path === node.path && selected?.staged === staged;
      const isChecked = staged ? selectedStaged.has(node.path) : selectedUnstaged.has(node.path);
      return (
        <div
          key={`${staged}-${node.path}`}
          onContextMenu={(e) => {
            e.preventDefault();
            setContextMenu({ x: e.clientX, y: e.clientY, path: node.path, staged, code: node.code || '' });
          }}
          className={`group flex items-center gap-1.5 py-1 cursor-pointer text-xs ${
            isSelected
              ? 'bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300'
              : 'hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300'
          }`}
          style={{ paddingLeft: `${depth * 12 + 12}px` }}
        >
          <input
            type="checkbox"
            checked={isChecked}
            onChange={(e) => {
              e.stopPropagation();
              toggleFileSelection(node.path, staged);
            }}
            className="w-3.5 h-3.5 rounded text-blue-600 flex-shrink-0"
            title={isChecked ? '取消选择此文件' : '选择此文件'}
          />
          <div
            onClick={() => setSelected({ path: node.path, staged })}
            className="flex items-center gap-1.5 flex-1 min-w-0"
          >
            <span className={`font-mono font-bold w-3 flex-shrink-0 ${STATUS_COLOR[node.code || ''] || 'text-gray-500'}`}>
              {STATUS_BADGE[node.code || ''] || ''}
            </span>
            <FileText className="h-3.5 w-3.5 flex-shrink-0 text-gray-400" />
            <span className="truncate flex-1" title={node.path}>{node.name}</span>
          </div>
          {staged ? (
            <button
              onClick={(e) => { e.stopPropagation(); unstage(node.path); }}
              className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-gray-200 dark:hover:bg-gray-700"
              title="取消暂存"
            >
              <Minus className="h-3 w-3" />
            </button>
          ) : (
            <button
              onClick={(e) => { e.stopPropagation(); stage(node.path); }}
              className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-gray-200 dark:hover:bg-gray-700"
              title="暂存"
            >
              <Plus className="h-3 w-3" />
            </button>
          )}
        </div>
      );
    }

    // 目录节点
    const isExpanded = expandedDirs.has(node.path);
    const fileCount = countFiles(node);
    const dirPaths = collectFilePaths(node);
    const selectedSet = staged ? selectedStaged : selectedUnstaged;
    const selectedCount = dirPaths.filter((p) => selectedSet.has(p)).length;
    const allChecked = selectedCount === dirPaths.length;
    const someChecked = selectedCount > 0 && !allChecked;
    return (
      <div key={`${staged}-${node.path}`}>
        <div
          className="group flex items-center gap-1.5 py-1 cursor-pointer text-xs hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300"
          style={{ paddingLeft: `${depth * 12 + 12}px` }}
        >
          <input
            type="checkbox"
            checked={allChecked}
            ref={(el) => { if (el) el.indeterminate = someChecked; }}
            onChange={() => toggleDirSelection(node, staged)}
            onClick={(e) => e.stopPropagation()}
            className="w-3.5 h-3.5 rounded text-blue-600 flex-shrink-0"
            title={allChecked ? '取消选中此目录所有文件' : '选中此目录所有文件'}
          />
          <div onClick={() => toggleDir(node.path)} className="flex items-center gap-1.5 flex-1 min-w-0">
            <ChevronRight
              className={`h-3 w-3 flex-shrink-0 text-gray-400 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
            />
            <Folder className="h-3.5 w-3.5 flex-shrink-0 text-gray-400" />
            <span className="truncate flex-1">{node.name}</span>
            <span className="text-[10px] text-gray-400">({fileCount})</span>
          </div>
        </div>
        {isExpanded && node.children.map((child) => renderTreeNode(child, depth + 1, staged))}
      </div>
    );
  }

  const canCommit = !running && message.trim().length > 0;

  async function copyToClipboard(text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  }

  function buildMenuItems(): MenuItem[] {
    if (!contextMenu) return [];
    const { path, staged, code } = contextMenu;
    const items: MenuItem[] = [];

    if (staged) {
      items.push({
        label: '取消暂存',
        icon: <Minus className="h-3.5 w-3.5" />,
        onClick: () => unstage(path),
      });
    } else {
      items.push({
        label: '暂存',
        icon: <Plus className="h-3.5 w-3.5" />,
        onClick: () => stage(path),
      });
    }

    items.push({ separator: true });

    if (!staged) {
      // 丢弃更改（仅对未暂存的工作区改动）
      if (code === '?') {
        items.push({
          label: '删除未跟踪文件',
          icon: <Trash2 className="h-3.5 w-3.5" />,
          danger: true,
          onClick: async () => {
            if (window.confirm(`确定要删除未跟踪文件 "${path}" 吗？此操作不可恢复。`)) {
              await invoke('git_remove_untracked', { repoPath, path });
              await loadStatus();
            }
          },
        });
      } else {
        items.push({
          label: '放弃更改',
          icon: <Trash2 className="h-3.5 w-3.5" />,
          danger: true,
          onClick: async () => {
            if (window.confirm(`确定要放弃 "${path}" 的工作区改动吗？此操作不可恢复。`)) {
              await invoke('git_discard', { repoPath, path });
              await loadStatus();
            }
          },
        });
      }
      items.push({ separator: true });
    }

    items.push({
      label: '在文件管理器中显示',
      icon: <FolderSearch className="h-3.5 w-3.5" />,
      onClick: () => invoke('reveal_in_manager', { repoPath, path }),
    });
    items.push({
      label: '复制路径',
      icon: <Copy className="h-3.5 w-3.5" />,
      onClick: () => copyToClipboard(path),
    });
    items.push({
      label: '复制完整路径',
      icon: <Check className="h-3.5 w-3.5 opacity-0" />,
      onClick: () => copyToClipboard(`${repoPath}/${path}`),
    });

    return items;
  }

  return (
    <div className="flex flex-col h-full bg-white dark:bg-gray-950 min-w-0">
      {/* 顶部 */}
      <div className="flex items-center gap-2 px-4 py-2 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 flex-shrink-0">
        <h2 className="text-sm font-semibold text-gray-900 dark:text-white">提交</h2>
        <button
          onClick={onClose}
          className="ml-auto p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-700"
          title="关闭"
        >
          <X className="h-4 w-4 text-gray-600 dark:text-gray-400" />
        </button>
      </div>

      {/* 中部 + 底部：可上下拖动分配高度 */}
      <div className="flex flex-col flex-1 min-h-0 min-w-0">
      {/* 中部：文件列表 + diff */}
      <div className="flex min-h-0 min-w-0" style={{ flexGrow: commitAreaRatio, flexBasis: 0 }}>
        {/* 文件列表 */}
        <div className="w-72 flex-shrink-0 flex flex-col border-r border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 min-h-0">
          <div className="flex-1 overflow-y-auto min-h-0">
            {/* 已暂存 */}
            <div className="px-3 py-1.5 text-xs font-semibold text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 sticky top-0 flex items-center gap-2">
              <input
                type="checkbox"
                checked={stagedFiles.length > 0 && stagedFiles.every((f) => selectedStaged.has(f.path))}
                onChange={(e) => toggleAllStaged(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-blue-600"
                title={stagedFiles.every((f) => selectedStaged.has(f.path)) ? '取消全选' : '全选'}
              />
              <span>已暂存的更改 ({stagedFiles.length})</span>
              {selectedStaged.size > 0 && selectedStaged.size < stagedFiles.length && (
                <span className="text-blue-600 dark:text-blue-400">已选 {selectedStaged.size}</span>
              )}
            </div>
            {stagedFiles.length === 0 ? (
              <div className="px-3 py-2 text-xs text-gray-400">无</div>
            ) : (
              stagedTree.children.map((node) => renderTreeNode(node, 0, true))
            )}

            {/* 未暂存 */}
            <div className="px-3 py-1.5 text-xs font-semibold text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 sticky top-0 border-t border-gray-200 dark:border-gray-700 flex items-center gap-2">
              <input
                type="checkbox"
                checked={unstagedFiles.length > 0 && unstagedFiles.every((f) => selectedUnstaged.has(f.path))}
                onChange={(e) => toggleAllUnstaged(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-blue-600"
                title={unstagedFiles.every((f) => selectedUnstaged.has(f.path)) ? '取消全选' : '全选'}
              />
              <span>未暂存的更改 ({unstagedFiles.length})</span>
              {selectedUnstaged.size > 0 && (
                <>
                  <span className="text-blue-600 dark:text-blue-400">已选 {selectedUnstaged.size}</span>
                  <button
                    onClick={stageSelected}
                    className="ml-auto px-2 py-0.5 text-[11px] font-medium text-white bg-blue-600 rounded hover:bg-blue-700 flex items-center gap-1"
                    title="暂存选中的文件"
                  >
                    <Plus className="h-3 w-3" />暂存选中
                  </button>
                </>
              )}
            </div>
            {unstagedFiles.length === 0 ? (
              <div className="px-3 py-2 text-xs text-gray-400">无</div>
            ) : (
              unstagedTree.children.map((node) => renderTreeNode(node, 0, false))
            )}
          </div>
        </div>

        {/* diff 预览 */}
        <div className="flex-1 min-w-0 flex flex-col min-h-0 bg-white dark:bg-gray-900 border-l border-gray-200 dark:border-gray-700">
          <div className="px-3 py-1.5 text-xs font-semibold text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 flex-shrink-0 truncate">
            {selected ? `${selected.staged ? '已暂存' : '未暂存'} · ${selected.path}` : '修改信息'}
          </div>
          <div className="flex-1 overflow-auto min-h-0">
            {versions ? (
              <ReactDiffViewer
                oldValue={versions.old}
                newValue={versions.new}
                splitView={false}
                hideLineNumbers={false}
                compareMethod={DiffMethod.WORDS}
                useDarkTheme={false}
                styles={{
                  variables: {
                    light: {
                      diffViewerBackground: '#ffffff',
                    },
                  },
                  contentText: { fontSize: '12px', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' },
                }}
              />
            ) : (
              <div className="px-3 py-4 text-xs text-gray-400">选择文件查看 diff</div>
            )}
          </div>
        </div>
      </div>

      {/* 拖动分隔条 */}
      <div
        onMouseDown={startResize}
        className="h-1.5 cursor-row-resize bg-transparent hover:bg-blue-500/60 active:bg-blue-500 flex-shrink-0"
        title="拖动调整高度"
      />

      {/* 底部：提交信息 + 按钮 */}
      <div className="flex flex-col gap-2 p-3 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 overflow-auto" style={{ flexGrow: 1 - commitAreaRatio, flexBasis: 0 }}>
        {/* 提交人 + 分支信息 */}
        <div className="flex items-center gap-4 text-xs text-gray-500 dark:text-gray-400 flex-shrink-0">
          {gitUser && (
            <span className="flex items-center gap-1" title={gitUser.email}>
              <User className="h-3.5 w-3.5" />
              <span className="text-gray-700 dark:text-gray-300 font-medium">{gitUser.name}</span>
              <span className="text-gray-400 dark:text-gray-500">&lt;{gitUser.email}&gt;</span>
            </span>
          )}
          {currentBranch && (
            <span className="flex items-center gap-1">
              <GitBranch className="h-3.5 w-3.5 text-blue-500" />
              <span className="text-blue-600 dark:text-blue-400 font-medium">{currentBranch}</span>
            </span>
          )}
        </div>

        <div className="flex gap-3 flex-1 min-h-0">
          <div className="flex-1 flex flex-col min-w-0 gap-1.5">
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={3}
              placeholder="输入提交信息..."
              className="flex-1 px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none min-w-0"
            />
            <button
              onClick={handleAiGenerate}
              disabled={aiGenerating || selectedStaged.size === 0}
              className="self-start px-2.5 py-1 text-xs font-medium text-white bg-gradient-to-r from-purple-500 to-blue-500 rounded-md hover:from-purple-600 hover:to-blue-600 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
              title="用 AI 根据暂存的改动生成提交信息"
            >
              {aiGenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              {aiGenerating ? '生成中...' : 'AI 生成'}
            </button>
            {aiError && (
              <p className="text-xs text-red-600 dark:text-red-400">{aiError}</p>
            )}
          </div>
          <div className="flex flex-col justify-between flex-shrink-0">
            <label className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-400 cursor-pointer">
              <input
                type="checkbox"
                checked={pushAfter}
                onChange={(e) => setPushAfter(e.target.checked)}
                className="w-3.5 h-3.5 text-blue-600 rounded"
              />
              提交后推送
            </label>
            <div className="flex gap-2 justify-end">
              <button
                onClick={onClose}
                disabled={running}
                className="px-4 py-1.5 text-sm text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 rounded-md hover:bg-gray-200 dark:hover:bg-gray-600 disabled:opacity-50"
              >
                取消
              </button>
              <button
                onClick={handleCommit}
                disabled={!canCommit}
                className="px-4 py-1.5 text-sm text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                提交
              </button>
            </div>
          </div>
        </div>
      </div>
      </div>


      {/* 右键菜单 */}
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={buildMenuItems()}
          onClose={() => setContextMenu(null)}
        />
      )}
    </div>
  );
}
