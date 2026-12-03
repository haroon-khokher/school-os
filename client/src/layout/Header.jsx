import { useState } from "react";
import { useAuth } from "../auth/useAuth";
import { Button } from "../ui";

export default function Header({ onMenu, live }) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200/70 bg-white/85 px-4 py-3 backdrop-blur sm:px-8">
      <button type="button" onClick={onMenu} className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 lg:hidden" aria-label="Open menu">
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M3 12h18M3 18h18" /></svg>
      </button>
      <div className="hidden items-center gap-2 text-xs font-medium text-slate-500 lg:flex">
        <span className={`h-2 w-2 rounded-full ${live ? "bg-emerald-500" : "bg-slate-300"}`} />
        {live ? "Live: screens update automatically" : "Connecting to live updates..."}
      </div>
      <div className="relative">
        <button type="button" onClick={() => setOpen((v) => !v)} className="flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-slate-50">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#53389E] text-sm font-bold text-white">{user.name?.[0]?.toUpperCase()}</span>
          <span className="hidden text-left sm:block">
            <span className="block text-sm font-semibold leading-tight text-slate-800">{user.name}</span>
            <span className="block text-xs capitalize text-slate-500">{user.role}</span>
          </span>
        </button>
        {open && (
          <div className="absolute right-0 mt-2 w-48 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
            <Button tone="ghost" className="w-full justify-start" onClick={logout}>Sign out</Button>
          </div>
        )}
      </div>
    </header>
  );
}
