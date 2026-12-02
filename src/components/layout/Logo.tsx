export function Logo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const sizes = {
    sm: { mark: 'h-3 w-3', text: 'text-base' },
    md: { mark: 'h-3.5 w-3.5', text: 'text-xl' },
    lg: { mark: 'h-5 w-5', text: 'text-3xl' },
  };

  return (
    <div className="flex items-center gap-2.5" aria-label="RepTrack">
      <span
        aria-hidden
        className={`${sizes[size].mark} shrink-0 border border-foreground/40`}
        style={{ backgroundImage: 'var(--edge)', backgroundSize: '8px 8px' }}
      />
      <span className={`serif leading-none text-foreground ${sizes[size].text}`}>RepTrack</span>
    </div>
  );
}
