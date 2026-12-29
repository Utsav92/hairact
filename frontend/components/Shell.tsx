"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Provider, useApp } from "./context";
import Stage from "./Stage";

const PAGES = [["/", "Live Studio"], ["/haircut/", "Haircut Studio"], ["/color/", "Color Studio"], ["/beard/", "Beard Studio"], ["/three/", "3D Studio"], ["/research/", "Research"], ["/gallery/", "Gallery"]];
const WITH_STAGE = ["", "haircut", "color", "beard"];

function Frame({ children }: { children: React.ReactNode }) {
  const path = usePathname(), seg = path.replaceAll("/", ""), { busy, error, setError } = useApp();
  return (
    <div className="mx-auto max-w-[1900px] p-4">
      <header className="mb-4 flex flex-wrap items-center gap-2">
        <span className="mr-4 text-xl font-semibold">Hair<span className="text-gold">Act</span></span>
        {PAGES.map(([href, name]) => (<Link key={href} href={href} className={`btn ${seg === href.replaceAll("/", "") ? "btn-on" : ""}`}>{name}</Link>))}
        <span className="note ml-auto">Local inference · photos stay on this Mac</span>
      </header>
      {busy && <p className="card mb-3 animate-pulse !py-2 text-sm text-gold">{busy}…</p>}
      {error && <p className="card mb-3 !border-red-500/60 !py-2 text-sm text-red-300" onClick={() => setError("")}>{error} (click to dismiss)</p>}
      {WITH_STAGE.includes(seg) ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]"><Stage /><aside className="space-y-4">{children}</aside></div>
      ) : children}
    </div>
  );
}

export default function Shell({ children }: { children: React.ReactNode }) {
  return <Provider><Frame>{children}</Frame></Provider>;
}
