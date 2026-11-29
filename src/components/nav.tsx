"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const LINKS = [
  { href: "/dashboard", label: "Dashboard", icon: "▦" },
  { href: "/sales", label: "Sales", icon: "↗" },
  { href: "/returns", label: "Returns", icon: "↺" },
  { href: "/purchases", label: "Purchases", icon: "↙" },
  { href: "/payments", label: "Payments", icon: "₹" },
  { href: "/parties", label: "Parties & dues", icon: "☺" },
  { href: "/products", label: "Products", icon: "▤" },
  { href: "/reports/stock", label: "Stock & expiry", icon: "⌛" },
];

export function Nav({ business, user, logout, isManager }: { business: string; user: string; logout: () => void; isManager: boolean }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const links = (
    <nav className="space-y-1">
      {[
        ...LINKS,
        ...(isManager
          ? [
              { href: "/reports/gst", label: "GST reports", icon: "%" },
              { href: "/settings", label: "Settings", icon: "⚙" },
            ]
          : []),
      ].map((l) => {
        const active = path === l.href || path.startsWith(l.href + "/");
        return (
          <Link
            key={l.href}
            href={l.href}
            onClick={() => setOpen(false)}
            className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${
              active ? "bg-emerald-600 text-white" : "text-slate-300 hover:bg-slate-800 hover:text-white"
            }`}
          >
            <span className="w-4 text-center">{l.icon}</span>
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
  const footer = (
    <div className="border-t border-slate-800 pt-4 text-sm">
      <div className="truncate font-medium text-white">{business}</div>
      <Link href="/account" onClick={() => setOpen(false)} className="block truncate text-slate-400 hover:text-white">
        {user} · Account
      </Link>
      <form action={logout}>
        <button className="mt-2 text-xs text-slate-400 hover:text-white">Log out</button>
      </form>
    </div>
  );

  return (
    <>
      {/* Mobile top bar */}
      <div className="no-print sticky top-0 z-20 flex items-center justify-between bg-slate-900 px-4 py-3 lg:hidden">
        <span className="font-bold text-emerald-400">Lekka</span>
        <button onClick={() => setOpen(!open)} className="text-white" aria-label="Menu">
          ☰
        </button>
      </div>
      {open && (
        <div className="no-print fixed inset-0 z-30 bg-slate-900 p-4 lg:hidden">
          <div className="mb-6 flex justify-between">
            <span className="font-bold text-emerald-400">Lekka</span>
            <button onClick={() => setOpen(false)} className="text-white">✕</button>
          </div>
          {links}
          <div className="mt-6">{footer}</div>
        </div>
      )}
      {/* Desktop sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 hidden w-60 flex-col justify-between bg-slate-900 p-4 lg:flex">
        <div>
          <div className="mb-8 px-3 text-xl font-bold text-emerald-400">Lekka</div>
          {links}
        </div>
        {footer}
      </aside>
    </>
  );
}
