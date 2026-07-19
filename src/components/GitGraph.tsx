import { useMemo } from 'react';
import type { Commit } from '@/types/git';

interface GitGraphProps {
  commits: Commit[];
  onCommitClick?: (commit: Commit) => void;
  selectedCommit?: Commit | null;
}

const ROW_HEIGHT = 34;
const LANE_SPACING = 22;
const LANE_OFFSET = 16;
const LANE_COLORS = [
  '#3b82f6', '#10b981', '#f59e0b', '#ef4444',
  '#8b5cf6', '#ec4899', '#14b8a6', '#6366f1',
];

interface RowInfo {
  commit: Commit;
  lane: number;
  incoming: (string | null)[];
  outgoing: (string | null)[];
  mergeConnectors: number[];
}

function laneX(lane: number) {
  return LANE_OFFSET + lane * LANE_SPACING;
}

function laneColor(lane: number) {
  return LANE_COLORS[lane % LANE_COLORS.length];
}

// 计算 lane 布局（类似 git 的轨道算法）
function computeLanes(commits: Commit[]): { rows: RowInfo[]; maxLanes: number } {
  const activeLanes: (string | null)[] = [];
  const rows: RowInfo[] = [];
  let maxLanes = 1;

  function findFreeLane(): number {
    for (let i = 0; i < activeLanes.length; i++) {
      if (activeLanes[i] === null) return i;
    }
    activeLanes.push(null);
    return activeLanes.length - 1;
  }

  for (const c of commits) {
    const incoming = [...activeLanes];

    // 查找当前 commit 的 lane
    let lane = -1;
    for (let i = 0; i < activeLanes.length; i++) {
      if (activeLanes[i] === c.hash) {
        lane = i;
        break;
      }
    }
    if (lane === -1) lane = findFreeLane();
    maxLanes = Math.max(maxLanes, lane + 1);

    // 清空当前 lane
    activeLanes[lane] = null;

    const mergeConnectors: number[] = [];
    if (c.parents.length > 0) {
      // 第一个父节点沿用当前 lane
      activeLanes[lane] = c.parents[0];
      // 其他父节点（merge）分配新 lane
      for (let p = 1; p < c.parents.length; p++) {
        const newLane = findFreeLane();
        activeLanes[newLane] = c.parents[p];
        mergeConnectors.push(newLane);
        maxLanes = Math.max(maxLanes, newLane + 1);
      }
    }

    rows.push({
      commit: c,
      lane,
      incoming,
      outgoing: [...activeLanes],
      mergeConnectors,
    });
  }

  return { rows, maxLanes };
}

function formatDate(ts: number): string {
  const d = new Date(ts * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(-2);
  return `${yy}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function GitGraph({ commits, onCommitClick, selectedCommit }: GitGraphProps) {
  const { rows, maxLanes } = useMemo(() => computeLanes(commits), [commits]);
  const graphWidth = Math.max(48, LANE_OFFSET + maxLanes * LANE_SPACING + 8);
  const H = ROW_HEIGHT;

  return (
    <div className="w-full h-full overflow-auto text-sm">
      <div className="min-w-[640px]">
      {/* 表头 */}
      <div className="sticky top-0 z-10 flex bg-gray-100 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-600 dark:text-gray-400">
        <div style={{ width: graphWidth }} className="flex-shrink-0 px-2 py-1.5 border-r border-gray-200 dark:border-gray-700">
          图
        </div>
        <div className="flex-1 min-w-[160px] px-3 py-1.5">提交信息</div>
        <div className="w-20 flex-shrink-0 px-3 py-1.5 border-l border-gray-200 dark:border-gray-700">Hash</div>
        <div className="w-28 flex-shrink-0 px-3 py-1.5 border-l border-gray-200 dark:border-gray-700">作者</div>
        <div className="w-28 flex-shrink-0 px-3 py-1.5 border-l border-gray-200 dark:border-gray-700">日期</div>
      </div>

      {rows.length === 0 && (
        <div className="px-4 py-8 text-center text-sm text-gray-500 dark:text-gray-400">
          无提交记录
        </div>
      )}

      {rows.map((row) => {
        const c = row.commit;
        const isSelected = selectedCommit?.hash === c.hash;
        const color = laneColor(row.lane);

        return (
          <div
            key={c.hash}
            onClick={() => onCommitClick?.(c)}
            className={`flex items-stretch cursor-pointer border-b border-gray-100 dark:border-gray-800/70 transition-colors ${
              isSelected
                ? 'bg-blue-50 dark:bg-blue-900/20'
                : 'hover:bg-gray-50 dark:hover:bg-gray-800/40'
            }`}
            style={{ height: ROW_HEIGHT }}
          >
            {/* 图轨道 */}
            <div
              style={{ width: graphWidth }}
              className="flex-shrink-0 border-r border-gray-200 dark:border-gray-700 relative"
            >
              <svg width={graphWidth} height={H} className="block">
                {/* 上半段：进入此行的其他 lane */}
                {row.incoming.map((h, l) =>
                  h !== null && h !== undefined && l !== row.lane ? (
                    <line
                      key={`in-${l}`}
                      x1={laneX(l)}
                      y1={0}
                      x2={laneX(l)}
                      y2={H / 2}
                      stroke={laneColor(l)}
                      strokeWidth={2}
                    />
                  ) : null
                )}
                {/* 当前 commit lane 的上半段 */}
                {row.incoming[row.lane] !== null && row.incoming[row.lane] !== undefined ? (
                  <line
                    x1={laneX(row.lane)}
                    y1={0}
                    x2={laneX(row.lane)}
                    y2={H / 2}
                    stroke={color}
                    strokeWidth={2}
                  />
                ) : null}

                {/* 下半段：第一个父节点（直线） */}
                {c.parents.length > 0 && (
                  <line
                    x1={laneX(row.lane)}
                    y1={H / 2}
                    x2={laneX(row.lane)}
                    y2={H}
                    stroke={color}
                    strokeWidth={2}
                  />
                )}

                {/* 下半段：其他 lane（直通或 merge 连接） */}
                {row.outgoing.map((h, l) => {
                  if (h === null || h === undefined || l === row.lane) return null;
                  const isNew = row.mergeConnectors.includes(l);
                  if (isNew) {
                    // merge 连接曲线
                    return (
                      <path
                        key={`mc-${l}`}
                        d={`M ${laneX(row.lane)} ${H / 2} C ${laneX(row.lane)} ${H}, ${laneX(l)} ${H / 2}, ${laneX(l)} ${H}`}
                        fill="none"
                        stroke={laneColor(l)}
                        strokeWidth={2}
                      />
                    );
                  }
                  // 直通 lane
                  const inH = row.incoming[l];
                  if (inH === null || inH === undefined) return null;
                  return (
                    <line
                      key={`pt-${l}`}
                      x1={laneX(l)}
                      y1={H / 2}
                      x2={laneX(l)}
                      y2={H}
                      stroke={laneColor(l)}
                      strokeWidth={2}
                    />
                  );
                })}

                {/* commit 圆点 */}
                <circle
                  cx={laneX(row.lane)}
                  cy={H / 2}
                  r={c.parents.length > 1 ? 6 : 5}
                  fill={color}
                  stroke="#fff"
                  strokeWidth={1.5}
                />
              </svg>
            </div>

            {/* 提交信息 */}
            <div className="flex-1 min-w-[160px] px-3 flex items-center">
              <span className="truncate text-gray-900 dark:text-gray-100">
                {c.message.split('\n')[0]}
              </span>
            </div>

            {/* Hash */}
            <div className="w-20 flex-shrink-0 px-3 flex items-center border-l border-gray-200 dark:border-gray-700">
              <span className="truncate font-mono text-xs text-gray-500 dark:text-gray-400">
                {c.short_hash}
              </span>
            </div>

            {/* 作者 */}
            <div className="w-28 flex-shrink-0 px-3 flex items-center border-l border-gray-200 dark:border-gray-700">
              <span className="truncate text-gray-600 dark:text-gray-400 text-xs" title={`${c.author} <${c.email}>`}>
                {c.author}
              </span>
            </div>

            {/* 日期 */}
            <div className="w-28 flex-shrink-0 px-3 flex items-center border-l border-gray-200 dark:border-gray-700">
              <span className="truncate text-gray-500 dark:text-gray-500 text-xs">
                {formatDate(c.timestamp)}
              </span>
            </div>
          </div>
        );
      })}
      </div>
    </div>
  );
}
