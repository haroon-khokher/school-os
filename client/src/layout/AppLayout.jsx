import { useState } from "react";
import { Outlet } from "react-router-dom";
import { useRealtime } from "../realtime/useRealtime";
import Header from "./Header";
import Sidebar from "./Sidebar";

export default function AppLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const live = useRealtime(true);

  return (
    <div className="flex min-h-screen bg-[#F4F6FA] text-slate-800">
      <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header onMenu={() => setMenuOpen(true)} live={live} />
        <main className="flex-1 p-4 sm:p-8"><Outlet /></main>
      </div>
    </div>
  );
}
