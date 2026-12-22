"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const tabs = [
    { href: "/dashboard", label: "Games" },
    { href: "/stats", label: "Stats" },
    { href: "/bad-beats", label: "Bad Beats", signedInOnly: true },
    { href: "/app-requests", label: "App Requests", signedInOnly: true }
];

export default function DashboardTabs({ isGuest = false }: { isGuest?: boolean }) {
    const pathname = usePathname();

    return (
        <nav aria-label="Primary navigation" className="flex flex-wrap items-center gap-1">
            {isGuest && <span className="px-2 text-xs font-semibold text-slate-400">Guest</span>}
            {tabs.filter(tab => !isGuest || !tab.signedInOnly).map((tab) => {
                const isActive = pathname === tab.href;

                return (
                    <Link
                        key={tab.href}
                        href={tab.href}
                        aria-current={isActive ? "page" : undefined}
                        className={`rounded-md px-3 py-2 text-sm font-semibold transition ${
                            isActive
                                ? "bg-blue-600 text-white"
                                : "text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                        }`}
                    >
                        {tab.label}
                    </Link>
                );
            })}
            {isGuest && <Link href="/login" className="rounded-md px-3 py-2 text-sm font-semibold text-blue-300 hover:bg-slate-800">Sign in</Link>}
        </nav>
    );
}
