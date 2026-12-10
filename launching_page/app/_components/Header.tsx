import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Menu } from "lucide-react";
import { getRepoUrl } from "../_lib/githubReleases";

interface HeaderProps {
  versionTag?: string;
}

export default function Header({ versionTag = "v6.0.0" }: HeaderProps) {
  return (
    <header className="header">
      <div className="container">
        <div className="headerInner">
          <Link href="/" className="brand">
            <Image src="/logo.png" alt="Wallpaper Sync" width={28} height={28} priority />
            <span>Wallpaper Sync</span>
            <span className="badge">{versionTag}</span>
          </Link>

          <nav className="navDesktop" aria-label="Primary">
            <a href="/#features">Features</a>
            <a href="/#workflow">Workflow</a>
            <a href="/#comparison">Architecture</a>
            <a href="/#download">Download</a>
            <Link href="/docs">Docs</Link>
            <Link href="/reviews">Reviews</Link>
            <a href={getRepoUrl()} target="_blank" rel="noreferrer">
              GitHub <ArrowUpRight size={13} />
            </a>
          </nav>

          <details className="navMobile">
            <summary className="navMobileSummary">
              <Menu size={15} />
              <span>Menu</span>
            </summary>
            <div className="navMobilePanel" role="navigation" aria-label="Primary">
              <a href="/#features">Features</a>
              <a href="/#workflow">Workflow</a>
              <a href="/#comparison">Architecture</a>
              <a href="/#download">Download</a>
              <Link href="/docs">Docs</Link>
              <Link href="/reviews">Reviews</Link>
              <a href={getRepoUrl()} target="_blank" rel="noreferrer">
                GitHub
              </a>
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}
