'use client';

import { useEffect, useState } from 'react';
import type { DemoMedia, ToolDemoContent } from '@/lib/tool-demos';

interface ToolDemoProps {
  /** Stable key used to remember whether this demo was collapsed */
  id: string;
  content: ToolDemoContent;
}

const storageKey = (id: string) => `mps_demo_hidden_${id}`;

function Media({ media, tall }: { media: DemoMedia; tall: boolean }) {
  // A tool with a single example gets the full width, so give its screenshots more height
  const height = tall ? 'h-56 sm:h-80' : 'h-40 sm:h-48';
  const box = `w-full ${height} object-contain rounded bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700`;
  return (
    <figure className="flex-1 min-w-0">
      {media.kind === 'video' ? (
        <video src={media.src} className={box} autoPlay loop muted playsInline aria-label={media.alt} />
      ) : (
        <a href={media.src} target="_blank" rel="noopener noreferrer" title="Click to open full size" className="block cursor-zoom-in">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={media.src} alt={media.alt} loading="lazy" className={box} />
        </a>
      )}
      <figcaption className="mt-1 text-[11px] leading-tight text-zinc-500 dark:text-zinc-400 text-center">
        {media.caption}
      </figcaption>
    </figure>
  );
}

export default function ToolDemo({ id, content }: ToolDemoProps) {
  const [hidden, setHidden] = useState(false);

  // Read the remembered state after mount so server and client render the same markup
  useEffect(() => {
    try {
      setHidden(localStorage.getItem(storageKey(id)) === '1');
    } catch {
      /* storage unavailable — keep the demo open */
    }
  }, [id]);

  const toggle = () => {
    const next = !hidden;
    setHidden(next);
    try {
      localStorage.setItem(storageKey(id), next ? '1' : '0');
    } catch {
      /* ignore */
    }
  };

  if (hidden) {
    return (
      <button
        onClick={toggle}
        className="w-full mb-6 flex items-center justify-between px-4 py-2.5 rounded-lg border border-dashed border-indigo-300 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/30 text-sm text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-950/50 transition-colors"
      >
        <span>💡 See a demo of what <strong>{content.title}</strong> does</span>
        <span aria-hidden>▾</span>
      </button>
    );
  }

  return (
    <section className="mb-6 rounded-lg border border-indigo-200 dark:border-indigo-900 bg-white dark:bg-zinc-900 shadow-sm overflow-hidden">
      <div className="flex items-start justify-between gap-4 px-4 sm:px-5 py-4 bg-indigo-50/70 dark:bg-indigo-950/30 border-b border-indigo-100 dark:border-indigo-900">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-black dark:text-zinc-50">
            💡 Demo: {content.title}
          </h2>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{content.summary}</p>
        </div>
        <button
          onClick={toggle}
          className="shrink-0 px-3 py-1 rounded text-sm font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-colors"
          title="Hide this demo (you can open it again any time)"
        >
          Hide ▴
        </button>
      </div>

      <div className="p-4 sm:p-5 space-y-6">
        {/* Examples — real input/output produced by this tool */}
        <div className={`grid gap-4 ${content.examples.length > 1 ? 'md:grid-cols-2' : ''} ${content.examples.length > 2 ? 'xl:grid-cols-3' : ''}`}>
          {content.examples.map((ex) => (
            <div key={ex.title} className="rounded-lg border border-zinc-200 dark:border-zinc-700 p-3 bg-zinc-50/60 dark:bg-zinc-800/40">
              <h3 className="text-sm font-semibold text-black dark:text-zinc-50">{ex.title}</h3>
              {ex.settings && (
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">{ex.settings}</p>
              )}
              <div className="mt-3 flex items-center gap-2">
                {ex.before && (
                  <>
                    <Media media={ex.before} tall={content.examples.length === 1} />
                    <span className="text-zinc-400 text-lg shrink-0" aria-hidden>→</span>
                  </>
                )}
                <Media media={ex.after} tall={content.examples.length === 1} />
              </div>
              {ex.result && (
                <p className="mt-2 text-xs font-medium text-green-700 dark:text-green-400">{ex.result}</p>
              )}
            </div>
          ))}
        </div>

        <div className={`grid gap-6 ${content.steps ? 'lg:grid-cols-[1fr_2fr]' : ''}`}>
          {content.steps && (
            <div>
              <h3 className="text-sm font-semibold mb-2 text-black dark:text-zinc-50">How to use</h3>
              <ol className="space-y-1.5 text-sm text-zinc-700 dark:text-zinc-300 list-decimal list-inside">
                {content.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>
          )}
          <div>
            <h3 className="text-sm font-semibold mb-2 text-black dark:text-zinc-50">
              All features ({content.features.length})
            </h3>
            <ul className="grid sm:grid-cols-2 gap-x-6 gap-y-2">
              {content.features.map((f) => (
                <li key={f.name} className="flex gap-2 text-sm">
                  <span className="text-green-600 dark:text-green-400 shrink-0" aria-hidden>✓</span>
                  <span className="text-zinc-700 dark:text-zinc-300">
                    <strong className="font-medium text-black dark:text-zinc-100">{f.name}</strong>
                    {' — '}
                    {f.detail}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
