import { useState, useEffect, useMemo } from 'react';
import { invoke } from '@tauri-apps/api/core';
import ReactDiffViewer, { DiffMethod } from 'react-diff-viewer-continued';
import type { Commit, FileChange, FileVersions } from '@/types/git';
import { ChevronRight, Folder, FileText } from 'lucide-react';

interface CommitChangesProps {
  commit: Commit | null;
  repoPath?: string;
  footer?: React.ReactNode;
}

const STATUS_COLORS: Record<string, string> = {
  added: 'text-green-600 dark:text-green-400',
  modified: 'text-yellow-600 dark:text-yellow-400',
  deleted: 'text-red-600 dark:text-red-400',
  renamed: 'text-blue-600 dark:text-blue-400',
  copied: 'text-blue-600 dark:text-blue-400',
};

const STATUS_BADGE: Record<string, string> = {
  added: 'A',
  modified: 'M',
  deleted: 'D',
  renamed: 'R',
  copied: 'C',
};

// ===== 目录树 =====
interface TreeNode {
  name: string;
  path: string;
  isDir: boolean;
  status?: string;
  children: TreeNode[];
}

function buildTree(files: FileChange[]): TreeNode {
  const root: TreeNode = { name: '', path: '', isDir: true, children: [] };
  for (const f of files) {
    const parts = f.path.split('/');
    let current = root;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isLast = i === parts.length - 1;
      const fullPath = parts.slice(0, i + 1).join('/');
      let child = current.children.find((c) => c.name === part);
      if (!child) {
        child = {
          name: part,
          path: fullPath,
          isDir: !isLast,
          status: isLast ? f.status : undefined,
          children: [],
        };
        current.children.push(child);
      }
      current = child;
    }
  }
  sortTree(root);
  return root;
}

function sortTree(node: TreeNode) {
  node.children.sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  node.children.forEach(sortTree);
}

function countFiles(node: TreeNode): number {
  if (!node.isDir) return 1;
  return node.children.reduce((sum, c) => sum + countFiles(c), 0);
}

export default function CommitChanges({ commit, repoPath, footer }: CommitChangesProps) {
  const [files, setFiles] = useState<FileChange[]>([]);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [versions, setVersions] = useState<FileVersions | null>(null);
  const [loading, setLoading] = useState(false);
  const [expandedDirs, setExpandedDirs] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!commit || !repoPath) {
      setFiles([]);
      setSelectedFile(null);
      setVersions(null);
      return;
    }
    setSelectedFile(null);
    setVersions(null);
    invoke<FileChange[]>('get_commit_files', { repoPath, commitHash: commit.hash })
      .then((result) => {
        setFiles(result);
        if (result.length > 0) setSelectedFile(result[0].path);
      })
      .catch((err) => {
        console.error('Failed to load files:', err);
        setFiles([]);
      });
  }, [commit, repoPath]);

  useEffect(() => {
    if (!commit || !repoPath || !selectedFile) {
      setVersions(null);
      return;
    }
    setLoading(true);
    invoke<FileVersions>('get_file_versions', {
      repoPath,
      commitHash: commit.hash,
      filePath: selectedFile,
    })
      .then((result) => setVersions(result))
      .catch((err) => {
        console.error('Failed to load diff:', err);
        setVersions(null);
      })
      .finally(() => setLoading(false));
  }, [commit, repoPath, selectedFile]);

  const tree = useMemo(() => buildTree(files), [files]);

  // 默认展开所有目录
  useEffect(() => {
    const dirs = new Set<string>();
    function collect(node: TreeNode) {
      if (node.isDir) {
        dirs.add(node.path);
        node.children.forEach(collect);
      }
    }
    tree.children.forEach(collect);
    setExpandedDirs(dirs);
  }, [tree]);

  function toggleDir(path: string) {
    setExpandedDirs((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  function renderNode(node: TreeNode, depth: number): React.ReactNode {
    const padLeft = depth * 12 + 8;
    if (node.isDir) {
      const isExpanded = expandedDirs.has(node.path);
      const fileCount = countFiles(node);
      return (
        <div key={node.path}>
          <div
            style={{ paddingLeft: padLeft }}
            onClick={() => toggleDir(node.path)}
            className="flex items-center gap-1 py-1 pr-2 cursor-pointer text-xs text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 select-none"
          >
            <ChevronRight className={`h-3 w-3 flex-shrink-0 transition-transform ${isExpanded ? 'rotate-90' : ''}`} />
            <Folder className={`h-3.5 w-3.5 flex-shrink-0 ${isExpanded ? 'text-blue-500' : 'text-blue-400'}`} />
            <span className="truncate flex-1 font-medium">{node.name}</span>
            <span className="text-[10px] text-gray-400 dark:text-gray-500">{fileCount}</span>
          </div>
          {isExpanded && node.children.map((c) => renderNode(c, depth + 1))}
        </div>
      );
    }
    // 文件
    return (
      <div
        key={node.path}
        style={{ paddingLeft: padLeft }}
        onClick={() => setSelectedFile(node.path)}
        className={`flex items-center gap-1 py-1 pr-2 cursor-pointer text-xs ${
          selectedFile === node.path
            ? 'bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300'
            : 'hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300'
        }`}
      >
        <span className="w-3 flex-shrink-0" />
        <FileText className="h-3.5 w-3.5 flex-shrink-0 text-gray-400" />
        <span className={`font-mono font-bold w-3 flex-shrink-0 ${STATUS_COLORS[node.status || ''] || 'text-gray-500'}`}>
          {STATUS_BADGE[node.status || ''] || '?'}
        </span>
        <span className="truncate flex-1" title={node.path}>{node.name}</span>
      </div>
    );
  }

  if (!commit) {
    return (
      <div className="flex-1 flex items-center justify-center bg-gray-50 dark:bg-gray-900 text-sm text-gray-400">
        选择一个提交查看文件变更
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 min-w-0">
      {/* 左列：文件树 + 底部提交详情 */}
      <div className="w-64 flex-shrink-0 flex flex-col border-r border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 min-h-0">
        <div className="px-3 py-1.5 text-xs font-semibold text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 flex-shrink-0">
          文件变更 ({files.length})
        </div>
        <div className="flex-1 overflow-y-auto min-h-0 py-1">
          {files.length === 0 ? (
            <div className="px-3 py-3 text-xs text-gray-400 text-center">无文件变更</div>
          ) : (
            tree.children.map((c) => renderNode(c, 0))
          )}
        </div>
        {footer && <div className="flex-shrink-0">{footer}</div>}
      </div>

      {/* 右侧：diff 视图（带行号槽） */}
      <div className="flex-1 min-w-0 flex flex-col min-h-0 bg-white dark:bg-gray-900 border-l border-gray-200 dark:border-gray-700">
        <div className="px-3 py-1.5 text-xs font-semibold text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 flex-shrink-0 truncate">
          {selectedFile || '修改信息'}
        </div>

        <div className="flex-1 overflow-auto min-h-0">
          {loading ? (
            <div className="px-3 py-4 text-xs text-gray-400">加载中...</div>
          ) : versions ? (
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
  );
}
