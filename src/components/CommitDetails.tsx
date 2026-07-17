import type { Commit } from '@/types/git';
import { GitCommit, User, Mail, Clock, GitBranch } from 'lucide-react';

interface CommitDetailsProps {
  commit: Commit | null;
}

export default function CommitDetails({ commit }: CommitDetailsProps) {
  if (!commit) {
    return (
      <div className="w-80 bg-gray-50 dark:bg-gray-900 border-l border-gray-200 dark:border-gray-700 p-4">
        <h2 className="font-semibold text-gray-900 dark:text-white mb-4">Commit Details</h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 text-center py-8">
          Select a commit to view details
        </p>
      </div>
    );
  }

  return (
    <div className="w-80 bg-gray-50 dark:bg-gray-900 border-l border-gray-200 dark:border-gray-700 p-4 overflow-y-auto">
      <h2 className="font-semibold text-gray-900 dark:text-white mb-4">Commit Details</h2>

      <div className="space-y-4">
        {/* Hash */}
        <div>
          <label className="flex items-center gap-2 text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
            <GitCommit className="h-4 w-4" />
            Hash
          </label>
          <div className="space-y-1">
            <div className="text-sm font-mono text-gray-900 dark:text-white bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded">
              {commit.hash}
            </div>
            <div className="text-xs font-mono text-gray-600 dark:text-gray-400">
              Short: {commit.short_hash}
            </div>
          </div>
        </div>

        {/* Author */}
        <div>
          <label className="flex items-center gap-2 text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
            <User className="h-4 w-4" />
            Author
          </label>
          <div className="text-sm text-gray-900 dark:text-white">
            {commit.author}
          </div>
          <div className="flex items-center gap-1 text-xs text-gray-600 dark:text-gray-400 mt-1">
            <Mail className="h-3 w-3" />
            {commit.email}
          </div>
        </div>

        {/* Timestamp */}
        <div>
          <label className="flex items-center gap-2 text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
            <Clock className="h-4 w-4" />
            Date
          </label>
          <div className="text-sm text-gray-900 dark:text-white">
            {new Date(commit.timestamp * 1000).toLocaleString()}
          </div>
          <div className="text-xs text-gray-600 dark:text-gray-400 mt-1">
            {new Date(commit.timestamp * 1000).toLocaleString(undefined, {
              weekday: 'long',
              year: 'numeric',
              month: 'long',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })}
          </div>
        </div>

        {/* Message */}
        <div>
          <label className="text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 block">
            Message
          </label>
          <div className="text-sm text-gray-900 dark:text-white bg-gray-100 dark:bg-gray-800 px-3 py-2 rounded whitespace-pre-wrap">
            {commit.message}
          </div>
        </div>

        {/* Parents */}
        {commit.parents.length > 0 && (
          <div>
            <label className="flex items-center gap-2 text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
              <GitBranch className="h-4 w-4" />
              Parents ({commit.parents.length})
            </label>
            <div className="space-y-1">
              {commit.parents.map((parent) => (
                <div
                  key={parent}
                  className="text-xs font-mono text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded"
                >
                  {parent.substring(0, 7)}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
