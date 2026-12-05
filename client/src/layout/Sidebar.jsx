import { NavLink } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import { IconClose } from "../components/Icons";
import { navFor, SETTINGS_ITEM } from "./navigation";

function Item({ item, onNavigate }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.path}
      onClick={onNavigate}
      className={({ isActive }) =>
        `flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium transition ${isActive ? "bg-[#F1EDFA] text-[#53389E] shadow-sm" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"}`}
    >
      <Icon className="h-[18px] w-[18px] shrink-0" />
      <span>{item.label}</span>
    </NavLink>
  );
}

export default function Sidebar({ open, onClose }) {
  const { user } = useAuth();
  return (
    <>
      {open && <div className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-sm lg:hidden" onClick={onClose} />}
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col justify-between border-r border-slate-200/70 bg-white p-5 transition-transform duration-300 lg:static lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="min-h-0 overflow-y-auto">
          <div className="mb-8 flex items-center justify-between px-2 pt-1">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#53389E] text-sm font-extrabold text-white">S</div>
              <div>
                <p className="text-sm font-bold leading-none text-slate-800">SchoolOS</p>
                <p className="mt-1 text-[11px] font-medium text-slate-400">+ FeeCollect</p>
              </div>
            </div>
            <button type="button" onClick={onClose} className="text-slate-400 lg:hidden" aria-label="Close menu"><IconClose className="h-5 w-5" /></button>
          </div>
          <nav className="space-y-1">{navFor(user.role).map((item) => <Item key={item.path} item={item} onNavigate={onClose} />)}</nav>
        </div>
        <div className="mt-3 border-t border-slate-100 pt-3"><Item item={SETTINGS_ITEM} onNavigate={onClose} /></div>
      </aside>
    </>
  );
}
