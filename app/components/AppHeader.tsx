'use client';

import ThemeToggle from './ThemeToggle';

export type ToolId = 'process' | 'video' | 'door' | 'email' | 'htmlExtractor' | 'pdfText';

// `hash` is the shareable URL fragment for each tool, e.g. /#video-to-gif
export const TOOLS: { id: ToolId; label: string; short: string; icon: string; hash: string }[] = [
  { id: 'process', label: 'Image Processing', short: 'Images', icon: '🖼️', hash: 'image-processing' },
  { id: 'video', label: 'Video to GIF', short: 'GIF', icon: '🎞️', hash: 'video-to-gif' },
  { id: 'door', label: 'Door Configurator', short: 'Doors', icon: '🚪', hash: 'door-configurator' },
  { id: 'email', label: 'Email Tool', short: 'Email', icon: '✉️', hash: 'email-tool' },
  { id: 'htmlExtractor', label: 'HTML Image Extractor', short: 'Extractor', icon: '🔗', hash: 'html-image-extractor' },
  { id: 'pdfText', label: 'PDF Text Extractor', short: 'PDF Text', icon: '📄', hash: 'pdf-text-extractor' },
];

interface AppHeaderProps {
  active: string;
  onSelect: (id: ToolId) => void;
}

export default function AppHeader({ active, onSelect }: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200 dark:border-zinc-800 bg-white/90 dark:bg-zinc-950/90 backdrop-blur">
      <div className="max-w-6xl mx-auto px-4">
        <div className="flex items-center gap-3 pt-3 pb-2">
          <div
            aria-hidden
            className="h-9 w-9 shrink-0 rounded-lg bg-linear-to-br from-indigo-500 to-blue-600 text-white grid place-items-center font-bold shadow-sm"
          >
            M
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-semibold leading-tight text-black dark:text-zinc-50">
              Media Processing Studio
            </h1>
            <p className="hidden sm:block text-xs text-zinc-500 dark:text-zinc-400">
              Optimise images, make GIFs, design doors, test emails and grab images from HTML
            </p>
          </div>
          <div className="ml-auto shrink-0">
            <ThemeToggle />
          </div>
        </div>

        {/* Scrolls sideways on small screens instead of wrapping onto several rows */}
        <nav role="tablist" aria-label="Tools" className="flex gap-1 overflow-x-auto no-scrollbar -mb-px">
          {TOOLS.map(tool => {
            const selected = active === tool.id;
            return (
              <button
                key={tool.id}
                role="tab"
                aria-selected={selected}
                onClick={() => onSelect(tool.id)}
                className={`flex items-center gap-1.5 whitespace-nowrap px-3 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                  selected
                    ? 'border-indigo-600 text-indigo-700 dark:border-indigo-400 dark:text-indigo-300'
                    : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:border-zinc-300 dark:hover:border-zinc-700'
                }`}
              >
                <span aria-hidden>{tool.icon}</span>
                <span className="sm:hidden">{tool.short}</span>
                <span className="hidden sm:inline">{tool.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
