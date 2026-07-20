import { useState, useEffect } from 'react';
import { useSettingsStore, type AiProvider, type CommitLanguage, type CommitStyle } from '@/store/useSettingsStore';
import { useLogStore } from '@/store/useLogStore';
import { testAiConnection } from '@/lib/ai';
import { X, Settings, Sparkles, Info, Eye, EyeOff, Loader2, ScrollText, Trash2 } from 'lucide-react';

interface SettingsViewProps {
  onClose: () => void;
}

type Section = 'general' | 'ai-commit' | 'logs' | 'about';

const PROVIDERS: { value: AiProvider; label: string }[] = [
  { value: 'openai', label: 'OpenAI' },
  { value: 'claude', label: 'Anthropic Claude' },
  { value: 'custom', label: '自定义 (Custom)' },
];

const PROVIDER_DEFAULTS: Record<AiProvider, { model: string; baseUrl: string }> = {
  openai: { model: 'gpt-4o-mini', baseUrl: 'https://api.openai.com/v1' },
  claude: { model: 'claude-haiku-4-5-20251001', baseUrl: 'https://api.anthropic.com/v1' },
  custom: { model: '', baseUrl: '' },
};

const LANGUAGES: { value: CommitLanguage; label: string }[] = [
  { value: 'zh', label: '中文' },
  { value: 'en', label: 'English' },
];

const STYLES: { value: CommitStyle; label: string }[] = [
  { value: 'conventional', label: 'Conventional Commits (feat: / fix: ...)' },
  { value: 'concise', label: '简洁 (一行摘要)' },
  { value: 'detailed', label: '详细 (摘要 + 正文)' },
  { value: 'custom', label: '自定义模板' },
];

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="mb-5">
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">{hint}</p>}
    </div>
  );
}

const inputCls =
  'w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500';

export default function SettingsView({ onClose }: SettingsViewProps) {
  const { aiCommit, loadSettings, updateAiCommit, resetAiCommit } = useSettingsStore();
  const { logs, clearLogs } = useLogStore();
  const [section, setSection] = useState<Section>('ai-commit');
  const [showKey, setShowKey] = useState(false);
  const [saved, setSaved] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  async function handleTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const reply = await testAiConnection(aiCommit);
      setTestResult({ ok: true, message: `连接成功${reply ? `：${reply.slice(0, 60)}` : ''}` });
    } catch (err) {
      setTestResult({ ok: false, message: `${err}` });
    } finally {
      setTesting(false);
    }
  }

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  function handleProviderChange(p: AiProvider) {
    const defaults = PROVIDER_DEFAULTS[p];
    updateAiCommit({
      provider: p,
      model: defaults.model,
      baseUrl: defaults.baseUrl,
    });
  }

  function handleSave() {
    updateAiCommit({}); // 触发持久化
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div className="flex h-full bg-white dark:bg-gray-950">
      {/* 左侧导航 */}
      <div className="w-56 flex-shrink-0 flex flex-col border-r border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900">
        <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-800 flex items-center gap-2">
          <Settings className="h-4 w-4 text-gray-600 dark:text-gray-400" />
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white">设置</h2>
          <button onClick={onClose} className="ml-auto p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-700" title="关闭">
            <X className="h-4 w-4 text-gray-600 dark:text-gray-400" />
          </button>
        </div>
        <nav className="flex-1 py-2">
          {[
            { key: 'general' as Section, label: '通用', icon: <Settings className="h-4 w-4" /> },
            { key: 'ai-commit' as Section, label: 'AI Commit', icon: <Sparkles className="h-4 w-4" /> },
            { key: 'logs' as Section, label: '操作日志', icon: <ScrollText className="h-4 w-4" /> },
            { key: 'about' as Section, label: '关于', icon: <Info className="h-4 w-4" /> },
          ].map((item) => (
            <button
              key={item.key}
              onClick={() => setSection(item.key)}
              className={`w-full flex items-center gap-2 px-4 py-2 text-sm text-left transition-colors ${
                section === item.key
                  ? 'bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 font-medium border-l-2 border-blue-500'
                  : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 border-l-2 border-transparent'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </nav>
      </div>

      {/* 右侧内容 */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {section === 'ai-commit' && (
          <>
            <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-800 flex items-center gap-2 flex-shrink-0">
              <Sparkles className="h-5 w-5 text-blue-500" />
              <h3 className="text-base font-semibold text-gray-900 dark:text-white">AI Commit 设置</h3>
              <span className="text-xs text-gray-400">配置 AI 自动生成提交信息</span>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5">
              <Field label="AI 服务商" hint="选择服务商后将自动填入默认模型和接口地址">
                <select
                  value={aiCommit.provider}
                  onChange={(e) => handleProviderChange(e.target.value as AiProvider)}
                  className={inputCls}
                >
                  {PROVIDERS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="API Key" hint="仅保存在本地 localStorage，不会上传">
                <div className="relative">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={aiCommit.apiKey}
                    onChange={(e) => updateAiCommit({ apiKey: e.target.value })}
                    placeholder="sk-..."
                    className={`${inputCls} pr-10 font-mono`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey(!showKey)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                  >
                    {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </Field>

              <div className="grid grid-cols-2 gap-4">
                <Field label="模型 (Model)">
                  <input
                    type="text"
                    value={aiCommit.model}
                    onChange={(e) => updateAiCommit({ model: e.target.value })}
                    placeholder="gpt-4o-mini"
                    className={`${inputCls} font-mono`}
                  />
                </Field>
                <Field label="API Base URL">
                  <input
                    type="text"
                    value={aiCommit.baseUrl}
                    onChange={(e) => updateAiCommit({ baseUrl: e.target.value })}
                    placeholder="https://api.openai.com/v1"
                    className={`${inputCls} font-mono`}
                  />
                </Field>
              </div>

              {/* API 测试 */}
              <div className="mb-5">
                <button
                  onClick={handleTest}
                  disabled={testing || !aiCommit.apiKey || !aiCommit.model}
                  className="px-3 py-1.5 text-sm text-blue-600 dark:text-blue-400 border border-blue-300 dark:border-blue-700 rounded-md hover:bg-blue-50 dark:hover:bg-blue-900/20 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                >
                  {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  {testing ? '测试中...' : '测试连接'}
                </button>
                {testResult && (
                  <p className={`mt-2 text-xs ${testResult.ok ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                    {testResult.ok ? '✓ ' : '✗ '}{testResult.message}
                  </p>
                )}
              </div>

              <Field label="提交信息语言">
                <div className="flex gap-4">
                  {LANGUAGES.map((l) => (
                    <label key={l.value} className="flex items-center gap-2 cursor-pointer text-sm text-gray-700 dark:text-gray-300">
                      <input
                        type="radio"
                        name="language"
                        checked={aiCommit.language === l.value}
                        onChange={() => updateAiCommit({ language: l.value })}
                        className="w-4 h-4 text-blue-600"
                      />
                      {l.label}
                    </label>
                  ))}
                </div>
              </Field>

              <Field label="提交信息风格">
                <select
                  value={aiCommit.style}
                  onChange={(e) => updateAiCommit({ style: e.target.value as CommitStyle })}
                  className={inputCls}
                >
                  {STYLES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </Field>

              {aiCommit.style === 'custom' && (
                <Field
                  label="提交信息模板"
                  hint="可用占位符：{{type}} 类型、{{summary}} 摘要、{{body}} 正文、{{scope}} 作用域。AI 会按此格式填充。"
                >
                  <textarea
                    value={aiCommit.styleTemplate}
                    onChange={(e) => updateAiCommit({ styleTemplate: e.target.value })}
                    rows={4}
                    placeholder="{{type}}({{scope}}): {{summary}}&#10;&#10;{{body}}"
                    className={`${inputCls} font-mono resize-none`}
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {['{{type}}', '{{scope}}', '{{summary}}', '{{body}}'].map((ph) => (
                      <button
                        key={ph}
                        onClick={() => updateAiCommit({ styleTemplate: aiCommit.styleTemplate + ph })}
                        className="px-2 py-0.5 text-[11px] font-mono text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/20 rounded hover:bg-blue-100 dark:hover:bg-blue-900/40"
                      >
                        {ph}
                      </button>
                    ))}
                  </div>
                </Field>
              )}

              <div className="space-y-3 mt-2">
                <label className="flex items-center justify-between p-3 rounded-md border border-gray-200 dark:border-gray-700 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800">
                  <div>
                    <div className="text-sm font-medium text-gray-700 dark:text-gray-300">自动生成提交信息</div>
                    <div className="text-xs text-gray-400">进入提交页面时自动调用 AI 生成</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={aiCommit.autoGenerate}
                    onChange={(e) => updateAiCommit({ autoGenerate: e.target.checked })}
                    className="w-4 h-4"
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-md border border-gray-200 dark:border-gray-700 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800">
                  <div>
                    <div className="text-sm font-medium text-gray-700 dark:text-gray-300">使用 Emoji</div>
                    <div className="text-xs text-gray-400">提交信息前缀添加 emoji（如 ✨ feat）</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={aiCommit.useEmoji}
                    onChange={(e) => updateAiCommit({ useEmoji: e.target.checked })}
                    className="w-4 h-4"
                  />
                </label>
              </div>
            </div>

            <div className="flex items-center gap-3 px-6 py-3 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 flex-shrink-0">
              {saved && <span className="text-xs text-green-600 dark:text-green-400">✓ 已保存</span>}
              <div className="ml-auto flex gap-2">
                <button
                  onClick={() => {
                    if (window.confirm('确定要恢复默认设置吗？')) resetAiCommit();
                  }}
                  className="px-4 py-1.5 text-sm text-gray-600 dark:text-gray-400 hover:text-red-600 dark:hover:text-red-400"
                >
                  恢复默认
                </button>
                <button
                  onClick={onClose}
                  className="px-4 py-1.5 text-sm text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 rounded-md hover:bg-gray-200 dark:hover:bg-gray-600"
                >
                  取消
                </button>
                <button
                  onClick={handleSave}
                  className="px-4 py-1.5 text-sm text-white bg-blue-600 rounded-md hover:bg-blue-700"
                >
                  保存
                </button>
              </div>
            </div>
          </>
        )}

        {section === 'general' && (
          <div className="flex-1 flex items-center justify-center text-sm text-gray-400">
            <div className="text-center">
              <Settings className="h-12 w-12 mx-auto mb-3 text-gray-300" />
              通用设置（开发中）
            </div>
          </div>
        )}

        {section === 'logs' && (
          <>
            <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-800 flex items-center gap-2 flex-shrink-0">
              <ScrollText className="h-5 w-5 text-blue-500" />
              <h3 className="text-base font-semibold text-gray-900 dark:text-white">操作日志</h3>
              <span className="text-xs text-gray-400">({logs.length})</span>
              {logs.length > 0 && (
                <button
                  onClick={clearLogs}
                  className="ml-auto px-2.5 py-1 text-xs text-red-600 dark:text-red-400 border border-red-300 dark:border-red-700 rounded-md hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center gap-1"
                >
                  <Trash2 className="h-3 w-3" />
                  清空
                </button>
              )}
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-4">
              {logs.length === 0 ? (
                <div className="text-center py-10 text-sm text-gray-400">
                  <ScrollText className="h-10 w-10 mx-auto mb-2 text-gray-300" />
                  暂无操作记录
                </div>
              ) : (
                <div className="space-y-1.5">
                  {logs.map((log) => {
                    const color =
                      log.type === 'success'
                        ? 'text-green-600 dark:text-green-400'
                        : log.type === 'error'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-gray-600 dark:text-gray-400';
                    const dot =
                      log.type === 'success' ? 'bg-green-500' : log.type === 'error' ? 'bg-red-500' : 'bg-gray-400';
                    return (
                      <div
                        key={log.id}
                        className={`flex items-start gap-2 py-2 px-3 rounded-md bg-gray-50 dark:bg-gray-800/60 text-xs ${color}`}
                      >
                        <span className={`mt-1 w-2 h-2 rounded-full flex-shrink-0 ${dot}`} />
                        <span className="font-mono text-gray-400 dark:text-gray-500 flex-shrink-0">{log.time}</span>
                        <span className="font-medium flex-shrink-0">[{log.action}]</span>
                        <span className="break-all min-w-0">{log.message}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {section === 'about' && (
          <div className="flex-1 overflow-y-auto px-6 py-6">
            <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-4">关于 GitNexus</h3>
            <div className="space-y-2 text-sm text-gray-600 dark:text-gray-400">
              <p><span className="font-medium text-gray-700 dark:text-gray-300">版本：</span>0.1.0</p>
              <p><span className="font-medium text-gray-700 dark:text-gray-300">技术栈：</span>Tauri 2 + React 19 + TypeScript + Rust</p>
              <p><span className="font-medium text-gray-700 dark:text-gray-300">描述：</span>本地 Git 可视化桌面客户端，参考 SourceTree 设计</p>
              <p className="pt-4 text-xs text-gray-400">一款轻量级的 Git 图形化客户端，支持提交图谱、分支管理、文件 diff、AI Commit。</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
