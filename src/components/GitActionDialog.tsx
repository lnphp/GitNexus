import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Loader2 } from 'lucide-react';

export type GitActionType = 'commit' | 'branch' | 'tag' | 'stash';

interface GitActionDialogProps {
  type: GitActionType;
  repoPath: string;
  onClose: () => void;
  onDone: (result: { ok: boolean; message: string }) => void;
}

const TITLES: Record<GitActionType, string> = {
  commit: '提交',
  branch: '新建分支',
  tag: '新建标签',
  stash: '贮藏改动',
};

export default function GitActionDialog({ type, repoPath, onClose, onDone }: GitActionDialogProps) {
  const [message, setMessage] = useState('');
  const [name, setName] = useState('');
  const [stageAll, setStageAll] = useState(true);
  const [checkout, setCheckout] = useState(true);
  const [running, setRunning] = useState(false);

  async function handleSubmit() {
    setRunning(true);
    try {
      let out = '';
      if (type === 'commit') {
        out = await invoke<string>('git_commit', { repoPath, message, stageAll });
      } else if (type === 'branch') {
        out = await invoke<string>('git_create_branch', { repoPath, name, checkout });
      } else if (type === 'tag') {
        out = await invoke<string>('git_create_tag', { repoPath, name });
      } else {
        out = await invoke<string>('git_stash', { repoPath, message: message || null });
      }
      onDone({ ok: true, message: out.trim() || `${TITLES[type]}成功` });
    } catch (err) {
      onDone({ ok: false, message: `${TITLES[type]}失败: ${err}` });
    } finally {
      setRunning(false);
    }
  }

  const needsMessage = type === 'commit' || type === 'stash';
  const needsName = type === 'branch' || type === 'tag';
  const canSubmit =
    !running &&
    (needsMessage ? true : name.trim().length > 0) &&
    (type !== 'commit' || message.trim().length > 0);

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 max-w-md w-full mx-4">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
          {TITLES[type]}
        </h3>

        <div className="space-y-4">
          {needsName && (
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                {type === 'branch' ? '分支名称' : '标签名称'}
              </label>
              <input
                type="text"
                value={name}
                autoFocus
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && canSubmit && handleSubmit()}
                placeholder={type === 'branch' ? 'feature/new-feature' : 'v1.0.0'}
                className="w-full px-3 py-2 text-sm font-mono border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          )}

          {type === 'branch' && (
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={checkout}
                onChange={(e) => setCheckout(e.target.checked)}
                className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
              />
              <span className="text-sm text-gray-700 dark:text-gray-300">创建后切换到此分支</span>
            </label>
          )}

          {needsMessage && (
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                {type === 'commit' ? '提交信息' : '贮藏说明（可选）'}
              </label>
              {type === 'commit' ? (
                <textarea
                  value={message}
                  autoFocus
                  onChange={(e) => setMessage(e.target.value)}
                  rows={4}
                  placeholder="输入提交信息..."
                  className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                />
              ) : (
                <input
                  type="text"
                  value={message}
                  autoFocus
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="可选的贮藏说明..."
                  className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              )}
            </div>
          )}

          {type === 'commit' && (
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={stageAll}
                onChange={(e) => setStageAll(e.target.checked)}
                className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
              />
              <span className="text-sm text-gray-700 dark:text-gray-300">暂存全部改动（git add -A）</span>
            </label>
          )}
        </div>

        <div className="flex justify-end gap-3 mt-6">
          <button
            onClick={onClose}
            disabled={running}
            className="px-4 py-2 text-sm text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 rounded-md hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors disabled:opacity-50"
          >
            取消
          </button>
          <button
            onClick={handleSubmit}
            disabled={!canSubmit}
            className="px-4 py-2 text-sm text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          >
            {running && <Loader2 className="h-4 w-4 animate-spin" />}
            {TITLES[type]}
          </button>
        </div>
      </div>
    </div>
  );
}
