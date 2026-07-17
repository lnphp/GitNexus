import { useState, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { Branch } from '@/types/git';
import { GitBranch } from 'lucide-react';

interface BranchSidebarProps {
  repoPath: string;
  onBranchSelect?: (branchName: string) => void;
}

export default function BranchSidebar({ repoPath, onBranchSelect }: BranchSidebarProps) {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadBranches() {
      if (!repoPath) return;

      setLoading(true);
      setError(null);
      try {
        const result = await invoke<Branch[]>('get_branches', { repoPath });
        setBranches(result);
      } catch (err) {
        setError(err as string);
        console.error('Failed to load branches:', err);
      } finally {
        setLoading(false);
      }
    }

    loadBranches();
  }, [repoPath]);

  if (loading) {
    return (
      <div className="w-64 bg-gray-50 dark:bg-gray-900 border-r border-gray-200 dark:border-gray-700 p-4">
        <div className="flex items-center gap-2 mb-4">
          <GitBranch className="h-5 w-5 text-gray-600 dark:text-gray-400" />
          <h2 className="font-semibold text-gray-900 dark:text-white">Branches</h2>
        </div>
        <p className="text-sm text-gray-500 dark:text-gray-400">Loading...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="w-64 bg-gray-50 dark:bg-gray-900 border-r border-gray-200 dark:border-gray-700 p-4">
        <div className="flex items-center gap-2 mb-4">
          <GitBranch className="h-5 w-5 text-gray-600 dark:text-gray-400" />
          <h2 className="font-semibold text-gray-900 dark:text-white">Branches</h2>
        </div>
        <p className="text-sm text-red-600 dark:text-red-400">Error: {error}</p>
      </div>
    );
  }

  return (
    <div className="w-64 bg-gray-50 dark:bg-gray-900 border-r border-gray-200 dark:border-gray-700 p-4">
      <div className="flex items-center gap-2 mb-4">
        <GitBranch className="h-5 w-5 text-gray-600 dark:text-gray-400" />
        <h2 className="font-semibold text-gray-900 dark:text-white">Branches</h2>
        <span className="ml-auto text-xs text-gray-500 dark:text-gray-400">
          {branches.length}
        </span>
      </div>

      <div className="space-y-1">
        {branches.map((branch) => (
          <button
            key={branch.name}
            onClick={() => onBranchSelect?.(branch.name)}
            className={`w-full text-left px-3 py-2 rounded-md text-sm transition-colors ${
              branch.is_head
                ? 'bg-blue-100 dark:bg-blue-900/30 text-blue-900 dark:text-blue-100 font-medium'
                : 'hover:bg-gray-200 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300'
            }`}
          >
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 flex-shrink-0" />
              <span className="truncate">{branch.name}</span>
              {branch.is_head && (
                <span className="ml-auto text-xs text-blue-600 dark:text-blue-400 font-medium">
                  HEAD
                </span>
              )}
            </div>
          </button>
        ))}
      </div>

      {branches.length === 0 && (
        <p className="text-sm text-gray-500 dark:text-gray-400 text-center py-4">
          No branches found
        </p>
      )}
    </div>
  );
}
