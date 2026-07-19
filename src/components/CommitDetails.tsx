import type { Commit } from '@/types/git';

interface CommitDetailsProps {
  commit: Commit | null;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2 text-xs py-0.5">
      <span className="text-gray-500 dark:text-gray-400 w-9 flex-shrink-0">{label}</span>
      <span className="text-gray-900 dark:text-gray-100 min-w-0 truncate">{children}</span>
    </div>
  );
}

export default function CommitDetails({ commit }: CommitDetailsProps) {
  if (!commit) {
    return (
      <div className="border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 px-3 py-2 text-center text-xs text-gray-400">
        选择一个提交
      </div>
    );
  }

  return (
    <div className="border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 px-3 py-2 max-h-44 overflow-y-auto">
      <Row label="提交">
        <span className="font-mono">{commit.hash.substring(0, 7)}</span>
      </Row>
      <Row label="父域">
        <span className="font-mono">
          {commit.parents.length > 0
            ? commit.parents.map((p) => p.substring(0, 7)).join(', ')
            : '无'}
        </span>
      </Row>
      <Row label="作者">
        <span title={commit.email}>{commit.author}</span>
      </Row>
      <Row label="日期">
        {new Date(commit.timestamp * 1000).toLocaleString('zh-CN', {
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })}
      </Row>
      <div className="mt-1 pt-1 border-t border-gray-200 dark:border-gray-700 text-xs text-gray-800 dark:text-gray-200 whitespace-pre-wrap line-clamp-3">
        {commit.message}
      </div>
    </div>
  );
}
