/** Wordmark: "tldr" followed by the oversized semicolon that is the logo. */
export function TldrLogo() {
  return (
    <span role="img" aria-label="tldr;" className="inline-flex items-center gap-1.5">
      <span
        aria-hidden="true"
        className="font-display text-4xl font-extrabold leading-none tracking-[-0.04em] text-ink"
      >
        tldr
      </span>
      <svg aria-hidden="true" viewBox="0 0 16 36" className="h-10 w-[18px] fill-pink">
        <circle cx="8" cy="7" r="6" />
        <path d="M8 17a6 6 0 0 1 6 6c0 5.5-3.5 10-9 12.5l-1.2-2C6.6 32 8.3 30.5 8.7 29A6 6 0 1 1 8 17Z" />
      </svg>
    </span>
  );
}
