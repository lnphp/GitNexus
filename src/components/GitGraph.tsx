import { useMemo } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  type Node,
  type Edge,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { Commit } from '@/types/git';

interface GitGraphProps {
  commits: Commit[];
  onCommitClick?: (commit: Commit) => void;
}

// 自定义节点组件
function CommitNode({
  data,
}: {
  data: { label: string; commit: Commit; onClick?: (commit: Commit) => void };
}) {
  return (
    <div
      className="px-4 py-2 bg-white dark:bg-gray-800 border-2 border-blue-500 rounded-lg shadow-md min-w-[200px] cursor-pointer hover:border-blue-600 transition-colors"
      onClick={() => data.onClick?.(data.commit)}
    >
      <div className="font-mono text-sm text-blue-600 dark:text-blue-400 font-bold">
        {data.commit.short_hash}
      </div>
      <div className="text-xs text-gray-600 dark:text-gray-400 mt-1">
        {data.commit.author}
      </div>
      <div className="text-xs text-gray-800 dark:text-gray-300 mt-1 line-clamp-2">
        {data.commit.message.split('\n')[0]}
      </div>
    </div>
  );
}

const nodeTypes = {
  commit: CommitNode,
};

export default function GitGraph({ commits, onCommitClick }: GitGraphProps) {
  // 转换 commits 为 nodes 和 edges
  const { initialNodes, initialEdges } = useMemo(() => {
    const nodes: Node[] = [];
    const edges: Edge[] = [];

    // 简单的布局算法：按时间顺序从上到下排列
    // 为每个 commit 分配一个 lane，避免重叠
    const laneAssignments = new Map<string, number>();
    let maxLane = 0;

    const getLane = (commitHash: string, commit: Commit): number => {
      if (laneAssignments.has(commitHash)) {
        return laneAssignments.get(commitHash)!;
      }

      // 简单的 lane 分配策略
      // 如果有父节点，尝试使用相邻的 lane
      if (commit.parents.length > 0) {
        const parentLane = laneAssignments.get(commit.parents[0]);
        if (parentLane !== undefined) {
          laneAssignments.set(commitHash, parentLane);
          return parentLane;
        }
      }

      // 否则分配新的 lane
      const lane = maxLane;
      laneAssignments.set(commitHash, lane);
      maxLane++;
      return lane;
    };

    commits.forEach((commit, index) => {
      const lane = getLane(commit.hash, commit);

      // 创建节点
      nodes.push({
        id: commit.hash,
        type: 'commit',
        position: { x: lane * 250, y: index * 150 },
        data: { label: commit.short_hash, commit, onClick: onCommitClick },
      });

      // 创建边（从父节点指向当前节点）
      commit.parents.forEach((parentHash) => {
        edges.push({
          id: `${parentHash}-${commit.hash}`,
          source: parentHash,
          target: commit.hash,
          type: 'smoothstep',
          animated: true,
          style: { stroke: '#3b82f6', strokeWidth: 2 },
        });
      });
    });

    return { initialNodes: nodes, initialEdges: edges };
  }, [commits, onCommitClick]);

  const [nodes, , onNodesChange] = useNodesState(initialNodes);
  const [edges, , onEdgesChange] = useEdgesState(initialEdges);

  return (
    <div className="w-full h-full">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes}
        fitView
        attributionPosition="bottom-left"
      >
        <Background />
        <Controls />
        <MiniMap />
      </ReactFlow>
    </div>
  );
}
