/** Empty app frame shown while a route loads. */
export function FrameFallback() {
  return (
    <div className="df-frame h-dvh min-h-[640px] min-w-[1024px]" aria-busy="true">
      <div className="df-app">
        <div className="h-[68px] shrink-0 border-b border-border bg-white" />
        <div className="df-dots flex-1" />
      </div>
    </div>
  );
}
