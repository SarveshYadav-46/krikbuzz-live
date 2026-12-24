export default function DashboardLayout({
  navbar,
  scoreboard,
  sidebar,
  chatSidebar,
  mobileNav,
  children,
}) {
  return (
    <div className="kb-theme-surface flex h-[100dvh] w-full flex-col overflow-hidden bg-kb-bg text-kb-text">
      {navbar}
      {scoreboard}
      <div className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
        {sidebar}
        <main
          id="main-content"
          className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
        >
          {children}
        </main>
        {chatSidebar}
      </div>
      {mobileNav}
    </div>
  );
}
