"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

/** Sellers (and admin) work across many pages; the other roles each have one dashboard with tabs. */
const NAV: Record<string, { href: string; label: string }[]> = {
  seller: [
    { href: "/", label: "Shipments" },
    { href: "/new", label: "New booking" },
    { href: "/alerts", label: "Alerts" },
  ],
  admin: [
    { href: "/", label: "Overview" },
    { href: "/?view=all", label: "Shipments" },
    { href: "/new", label: "New booking" },
    { href: "/alerts", label: "Alerts" },
    { href: "/outbox", label: "Email log" },
  ],
  warehouse: [{ href: "/", label: "Warehouse dashboard" }],
  forwarder: [{ href: "/", label: "Customs dashboard" }],
  carrier: [{ href: "/", label: "Collections dashboard" }],
};

export const SELLER_ONLY_PATHS = ["/new", "/outbox", "/alerts"];
export const isSellerRole = (role: string) => role === "seller" || role === "admin";

export function NavLinks({ role, unread = 0 }: { role: string; unread?: number }) {
  const path = usePathname();
  const params = useSearchParams();
  const links = NAV[role] ?? NAV.seller;
  return (
    <nav className="flex flex-wrap gap-0.5 text-sm">
      {links.map((n) => {
        // Admin's "/" is the overview; any list view of "/" (?view=…, ?status=…) belongs to "Shipments".
        const listView = path === "/" && (params.has("view") || params.has("status"));
        const active = n.href === "/?view=all" ? listView
          : n.href === "/" ? path === "/" && !(role === "admin" && listView)
          : path.startsWith(n.href);
        return (
          <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined}
            className={`inline-flex items-center rounded-full px-3.5 py-1.5 font-medium transition ${active ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`}>
            {n.label}
            {n.href === "/alerts" && unread > 0 && (
              <span className="ml-1.5 rounded-full bg-sky-500 px-1.5 py-0.5 text-[11px] font-bold text-slate-900" aria-label={`${unread} unread`}>{unread}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
