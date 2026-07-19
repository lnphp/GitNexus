import { useState, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { StashEntry } from '@/types/git';
import { X, Archive, CheckCircle, Trash2, Loader2, Plus } from 'lucide-react';

interface StashManagerDialogProps {
  repoPath: string;
  onClose: () => void;
  onChanged: () => void;
}

export default function StashManagerDialog({ repoPath, onClose, onChanged }: StashManagerDialogProps) {
  const [stashes, setStashes] = useState<StashEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [creating, setCreating] = useState(false);

  async function createStash() {
    setCreating(true);
    setMsg(null);
    try {
      await invoke('git_stash', { repoPath, message: null });
      setMsg({ ok: true, text: '已创建新贮藏' });
      await load();
      onChanged();
    } catch (err) {
      setMsg({ ok: false, text: `创建失败: ${err}` });
    } finally {
      setCreating(false);
    }
  }

  async function load() {
    setLoading(true);
    try {
      const result = await invoke<StashEntry[]>('git_stash_list', { repoPath });
      setStashes(result);
    } catch (err) {
      setMsg({ ok: false, text: `加载失败: ${err}` });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [repoPath]);

  async function apply(index: number) {
    setBusy(index);
    setMsg(null);
    try {
      await invoke('git_stash_apply', { repoPath, index });
      setMsg({ ok: true, text: `已应用 stash@{${index}}` });
      onChanged();
    } catch (err) {
      setMsg({ ok: false, text: `应用失败: ${err}` });
    } finally {
      setBusy(null);
    }
  }

  async function drop(index: number) {
    if (!window.confirm(`确定删除 stash@{${index}} 吗？此操作不可恢复。`)) return;
    setBusy(index);
    setMsg(null);
    try {
      await invoke('git_stash_drop', { repoPath, index });
      setMsg({ ok: true, text: `已删除 stash@{${index}}` });
      await load();
      onChanged();
    } catch (err) {
      setMsg({ ok: false, text: `删除失败: ${err}` });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl w-[560px] max-w-[90vw] max-h-[80vh] flex flex-col">
        {/* 标题 */}
        <div className="flex items-center gap-2 px-5 py-3 border-b border-gray-200 dark:border-gray-700">
          <Archive className="h-5 w-5 text-blue-500" />
          <h3 className="text-base font-semibold text-gray-900 dark:text-white">贮藏管理</h3>
          <span className="text-xs text-gray-400">({stashes.length})</span>
          <button
            onClick={createStash}
            disabled={creating}
            className="ml-auto px-2.5 py-1 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1"
            title="创建新贮藏（贮藏当前工作区改动）"
          >
            {creating ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}
            新建贮藏
          </button>
          <button onClick={onClose} className="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-700">
            <X className="h-4 w-4 text-gray-600 dark:text-gray-400" />
          </button>
        </div>

        {/* 列表 */}
        <div className="flex-1 overflow-y-auto p-3 min-h-[120px]">
          {loading ? (
            <div className="flex items-center justify-center py-8 text-sm text-gray-400">
              <Loader2 className="h-5 w-5 animate-spin mr-2" /> 加载中...
            </div>
          ) : stashes.length === 0 ? (
            <div className="text-center py-10 text-sm text-gray-400">
              <Archive className="h-10 w-10 mx-auto mb-2 text-gray-300" />
              暂无贮藏记录
            </div>
          ) : (
            <div className="space-y-2">
              {stashes.map((s) => {
                const label = `stash@{${s.index}}`;
                return (
                <div
                  key={s.index}
                  className="flex items-center gap-3 p-3 rounded-md border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-blue-600 dark:text-blue-400">{label}</span>
                      <span className="text-xs text-gray-400">{s.date}</span>
                    </div>
                    <p className="text-sm text-gray-700 dark:text-gray-300 truncate mt-0.5" title={s.message}>
                      {s.message}
                    </p>
                  </div>
                  <button
                    onClick={() => apply(s.index)}
                    disabled={busy !== null}
                    className="px-2.5 py-1 text-xs font-medium text-green-700 dark:text-green-400 border border-green-300 dark:border-green-700 rounded hover:bg-green-50 dark:hover:bg-green-900/20 disabled:opacity-50 flex items-center gap-1"
                    title="应用（保留贮藏记录）"
                  >
                    {busy === s.index ? <Loader2 className="h-3 w-3 animate-spin" /> : <CheckCircle className="h-3 w-3" />}
                    应用
                  </button>
                  <button
                    onClick={() => drop(s.index)}
                    disabled={busy !== null}
                    className="p-1.5 text-red-500 rounded hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
                    title="删除"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 状态 + 关闭 */}
        <div className="flex items-center gap-3 px-5 py-3 border-t border-gray-200 dark:border-gray-700">
          {msg && (
            <span className={`text-xs ${msg.ok ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
              {msg.ok ? '✓ ' : '✗ '}{msg.text}
            </span>
          )}
          <button
            onClick={onClose}
            className="ml-auto px-4 py-1.5 text-sm text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 rounded-md hover:bg-gray-200 dark:hover:bg-gray-600"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}
