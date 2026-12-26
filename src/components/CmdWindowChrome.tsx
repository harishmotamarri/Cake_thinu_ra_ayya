import { Minus, Square, X } from 'lucide-react';

interface CmdWindowChromeProps {
  onMinimize?: () => void;
  onReset?: () => void;
  compact?: boolean;
}

export function CmdWindowChrome({ onMinimize, onReset, compact }: CmdWindowChromeProps) {
  return (
    <header className="relative z-30 flex h-9 w-full shrink-0 items-center justify-between border-b border-purple-900/45 bg-[#0c0c10] px-3 select-none">
      <div className="flex min-w-0 items-center gap-2.5">
        {/* Authentic miniature CMD window icon */}
        <span
          aria-hidden="true"
          className="inline-flex h-4 w-5 shrink-0 items-center justify-start border border-zinc-400/70 bg-black pl-0.5 text-[7px] font-bold leading-none text-green-400"
        >
          C:\
        </span>
        <span className="truncate whitespace-nowrap text-xs font-medium tracking-wide text-zinc-200 sm:text-[13px]">
          C:\Windows\System32\cmd.exe
        </span>
      </div>

      <div className="flex shrink-0 items-center">
        <button
          type="button"
          onClick={onMinimize}
          title={compact ? 'Restore HUD' : 'Minimal HUD'}
          aria-label={compact ? 'Restore terminal overlay' : 'Toggle minimal terminal overlay'}
          className="flex h-9 w-11 items-center justify-center text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-purple-400"
        >
          <Minus className="h-3.5 w-3.5" strokeWidth={1.6} />
        </button>
        <button
          type="button"
          onClick={onReset}
          title="Reset to start"
          aria-label="Reset cake to uncut state"
          className="flex h-9 w-11 items-center justify-center text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-purple-400"
        >
          <Square className="h-3 w-3" strokeWidth={1.6} />
        </button>
        <button
          type="button"
          onClick={onReset}
          title="Reload cake"
          aria-label="Reload experience to start"
          className="flex h-9 w-11 items-center justify-center text-zinc-400 transition-colors hover:bg-red-600/85 hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-purple-400"
        >
          <X className="h-3.5 w-3.5" strokeWidth={1.6} />
        </button>
      </div>
    </header>
  );
}
