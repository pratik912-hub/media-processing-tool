'use client';

import { useState } from 'react';

interface SendResult {
  success: boolean;
  message?: string;
  messageId?: string;
  recipient?: string;
  error?: string;
  details?: string;
}

interface LogEntry {
  timestamp: string;
  recipient: string;
  subject: string;
  status: 'success' | 'failed';
  messageId?: string;
  error?: string;
}

export default function EmailTool() {
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [html, setHtml] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [result, setResult] = useState<SendResult | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [activeTab, setActiveTab] = useState<'compose' | 'logs'>('compose');

  const canSend = to.trim() && subject.trim() && html.trim() && !isSending;

  const handleSend = async () => {
    if (!canSend) return;
    setIsSending(true);
    setResult(null);

    try {
      const response = await fetch('/api/send-template-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: to.trim(), subject: subject.trim(), html }),
      });

      const data: SendResult = await response.json();
      setResult(data);

      setLogs((prev) => [
        {
          timestamp: new Date().toISOString(),
          recipient: to.trim(),
          subject: subject.trim(),
          status: data.success ? 'success' : 'failed',
          messageId: data.messageId,
          error: data.details,
        },
        ...prev,
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error';
      setResult({ success: false, error: 'Request failed', details: msg });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="bg-white dark:bg-zinc-900 rounded-xl p-6 shadow-sm border border-zinc-100 dark:border-zinc-800">
        <div className="flex items-center gap-3 mb-1">
          <span className="text-2xl">✉️</span>
          <h2 className="text-xl font-bold text-black dark:text-zinc-50">Send Email</h2>
        </div>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 ml-10">
          Paste your HTML, enter recipient and subject — we send it as-is.
        </p>
      </div>

      {/* Tab switcher */}
      <div className="flex gap-2">
        <button
          onClick={() => setActiveTab('compose')}
          className={`px-5 py-2 rounded-lg text-sm font-semibold transition-colors ${
            activeTab === 'compose'
              ? 'bg-indigo-600 text-white'
              : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-300 dark:hover:bg-zinc-700'
          }`}
        >
          Compose
        </button>
        <button
          onClick={() => setActiveTab('logs')}
          className={`px-5 py-2 rounded-lg text-sm font-semibold transition-colors ${
            activeTab === 'logs'
              ? 'bg-indigo-600 text-white'
              : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-300 dark:hover:bg-zinc-700'
          }`}
        >
          Send Log{logs.length > 0 && <span className="ml-1 text-xs">({logs.length})</span>}
        </button>
      </div>

      {/* ── Compose tab ── */}
      {activeTab === 'compose' && (
        <div className="space-y-5">

          {/* To */}
          <div className="bg-white dark:bg-zinc-900 rounded-xl p-6 shadow-sm border border-zinc-100 dark:border-zinc-800">
            <label className="block text-sm font-semibold text-black dark:text-zinc-100 mb-2">
              To (Recipient Email)
            </label>
            <input
              type="email"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="recipient@example.com"
              className="w-full px-4 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-black dark:text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* Subject */}
          <div className="bg-white dark:bg-zinc-900 rounded-xl p-6 shadow-sm border border-zinc-100 dark:border-zinc-800">
            <label className="block text-sm font-semibold text-black dark:text-zinc-100 mb-2">
              Subject
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Email subject line"
              className="w-full px-4 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-black dark:text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* HTML body */}
          <div className="bg-white dark:bg-zinc-900 rounded-xl p-6 shadow-sm border border-zinc-100 dark:border-zinc-800">
            <div className="flex items-center justify-between mb-2">
              <label className="block text-sm font-semibold text-black dark:text-zinc-100">
                HTML Body
              </label>
              {html && (
                <button
                  onClick={() => setHtml('')}
                  className="text-xs text-zinc-400 hover:text-red-500 transition-colors"
                >
                  Clear
                </button>
              )}
            </div>
            <textarea
              value={html}
              onChange={(e) => setHtml(e.target.value)}
              placeholder="Paste your full HTML email here…"
              rows={18}
              spellCheck={false}
              className="w-full px-4 py-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-black dark:text-zinc-100 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
            />
            {html && (
              <p className="mt-1.5 text-xs text-zinc-400">
                {html.length.toLocaleString()} characters
              </p>
            )}
          </div>

          {/* Send button */}
          <button
            onClick={handleSend}
            disabled={!canSend}
            className="w-full py-3 rounded-xl font-bold text-white text-sm transition-all bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSending ? (
              <span className="flex items-center justify-center gap-2">
                <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                </svg>
                Sending…
              </span>
            ) : (
              'Send Email'
            )}
          </button>

          {/* Result banner */}
          {result && (
            <div
              className={`rounded-xl p-4 border ${
                result.success
                  ? 'bg-green-50 dark:bg-green-950 border-green-200 dark:border-green-800'
                  : 'bg-red-50 dark:bg-red-950 border-red-200 dark:border-red-800'
              }`}
            >
              <p className={`font-semibold text-sm ${result.success ? 'text-green-700 dark:text-green-300' : 'text-red-700 dark:text-red-300'}`}>
                {result.success ? '✅ Email sent successfully!' : '❌ Failed to send email'}
              </p>
              {result.success && (
                <div className="mt-2 space-y-0.5 text-xs text-green-600 dark:text-green-400">
                  <p>To: <strong>{result.recipient}</strong></p>
                  <p>Message ID: <code className="bg-green-100 dark:bg-green-900 px-1 rounded">{result.messageId}</code></p>
                </div>
              )}
              {!result.success && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">{result.details || result.error}</p>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── Logs tab ── */}
      {activeTab === 'logs' && (
        <div className="bg-white dark:bg-zinc-900 rounded-xl p-6 shadow-sm border border-zinc-100 dark:border-zinc-800">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-black dark:text-zinc-50">Send History (this session)</h3>
            {logs.length > 0 && (
              <button
                onClick={() => setLogs([])}
                className="text-xs text-zinc-400 hover:text-red-500 transition-colors"
              >
                Clear
              </button>
            )}
          </div>

          {logs.length === 0 ? (
            <div className="text-center py-12 text-zinc-400 dark:text-zinc-600">
              <p className="text-4xl mb-3">📭</p>
              <p className="text-sm">No emails sent yet in this session.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {logs.map((log, i) => (
                <div
                  key={i}
                  className={`p-4 rounded-lg border ${
                    log.status === 'success'
                      ? 'border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-950'
                      : 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950'
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-0.5">
                      <p className="text-sm font-semibold text-black dark:text-zinc-100">
                        {log.status === 'success' ? '✅' : '❌'} {log.recipient}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Subject: <strong>{log.subject}</strong>
                      </p>
                      {log.messageId && (
                        <p className="text-xs text-zinc-400 font-mono">{log.messageId}</p>
                      )}
                      {log.error && (
                        <p className="text-xs text-red-600 dark:text-red-400">{log.error}</p>
                      )}
                    </div>
                    <p className="text-xs text-zinc-400 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
