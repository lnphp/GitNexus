import { create } from 'zustand';

export type AiProvider = 'openai' | 'claude' | 'custom';
export type CommitLanguage = 'zh' | 'en';
export type CommitStyle = 'concise' | 'detailed' | 'conventional' | 'custom';

export interface AiCommitSettings {
  provider: AiProvider;
  apiKey: string;
  model: string;
  baseUrl: string;
  language: CommitLanguage;
  style: CommitStyle;
  styleTemplate: string; // 自定义模板，仅 style === 'custom' 生效
  autoGenerate: boolean;
  useEmoji: boolean;
}

const DEFAULT_SETTINGS: AiCommitSettings = {
  provider: 'openai',
  apiKey: '',
  model: 'gpt-4o-mini',
  baseUrl: 'https://api.openai.com/v1',
  language: 'zh',
  style: 'conventional',
  styleTemplate: '{{type}}: {{summary}}\n\n{{body}}',
  autoGenerate: false,
  useEmoji: false,
};

interface SettingsState {
  aiCommit: AiCommitSettings;
  loadSettings: () => void;
  updateAiCommit: (partial: Partial<AiCommitSettings>) => void;
  resetAiCommit: () => void;
}

const STORAGE_KEY = 'gitnexus-settings';

export const useSettingsStore = create<SettingsState>((set) => ({
  aiCommit: DEFAULT_SETTINGS,

  loadSettings: () => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        set({ aiCommit: { ...DEFAULT_SETTINGS, ...parsed.aiCommit } });
      }
    } catch (err) {
      console.error('Failed to load settings:', err);
    }
  },

  updateAiCommit: (partial) => {
    set((state) => {
      const updated = { ...state.aiCommit, ...partial };
      const all = { aiCommit: updated };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
      } catch (err) {
        console.error('Failed to save settings:', err);
      }
      return { aiCommit: updated };
    });
  },

  resetAiCommit: () => {
    set({ aiCommit: DEFAULT_SETTINGS });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ aiCommit: DEFAULT_SETTINGS }));
    } catch (err) {
      console.error('Failed to save settings:', err);
    }
  },
}));
