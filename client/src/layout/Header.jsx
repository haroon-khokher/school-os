import { useState } from "react";
import { useAuth } from "../auth/useAuth";
import { Button } from "../ui";

export default function Header({ onMenu }) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const today = new Intl.DateTimeFormat("en", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date());

  return (
    <header className="sticky top-0 z-30 flex h-[68px] items-center justify-between border-b border-slate-200/70 bg-white/95 px-4 backdrop-blur sm:px-8">
      <button type="button" onClick={onMenu} className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 lg:hidden" aria-label="Open menu">
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M3 12h18M3 18h18" /></svg>
      </button>
      <div className="hidden lg:block">
        <p className="text-sm font-bold text-slate-800">Administration</p>
        <p className="mt-0.5 text-xs font-medium text-slate-400">{today}</p>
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
