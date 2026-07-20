import { create } from 'zustand';

export interface LogEntry {
  id: number;
  time: string;
  type: 'info' | 'success' | 'error';
  action: string;
  message: string;
}

interface LogState {
  logs: LogEntry[];
  addLog: (type: LogEntry['type'], action: string, message: string) => void;
  clearLogs: () => void;
}

let counter = 0;

function now(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

const MAX_LOGS = 200;

export const useLogStore = create<LogState>((set) => ({
  logs: [],

  addLog: (type, action, message) => {
    counter += 1;
    const entry: LogEntry = { id: counter, time: now(), type, action, message };
    set((state) => {
      const logs = [entry, ...state.logs];
      return { logs: logs.slice(0, MAX_LOGS) };
    });
  },

  clearLogs: () => set({ logs: [] }),
}));
