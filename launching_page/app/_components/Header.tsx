import Image from "next/image";
import Link from "next/link";

export default function Header() {
  return (
    <header className="header">
      <div className="container">
        <div className="headerInner">
          <Link href="/" className="brand" style={{ textDecoration: "none", color: "inherit" }}>
            <Image src="/logo.png" alt="Wallpaper Sync" width={32} height={32} priority />
            <span className="brandText">Wallpaper Sync</span>
            <span className="badge">v6.0.0</span>
          </Link>

          <nav className="nav navDesktop" aria-label="Primary">
            <a href="/#features">Features</a>
            <a href="/#comparison">Architecture</a>
            <a href="/#download">Download</a>
            <Link href="/docs">Docs</Link>
            <Link href="/reviews">Reviews</Link>
            <a
              href="https://github.com/Debanjan110d/wallpaper-sync-app"
              target="_blank"
              rel="noreferrer"
            >
              GitHub
            </a>
          </nav>

          <details className="navMobile">
            <summary className="navMobileSummary">Menu</summary>
            <div className="navMobilePanel" role="navigation" aria-label="Primary">
              <a href="/#features">Features</a>
              <a href="/#comparison">Architecture</a>
              <a href="/#download">Download</a>
              <Link href="/docs">Docs</Link>
              <Link href="/reviews">Reviews</Link>
              <a
                href="https://github.com/Debanjan110d/wallpaper-sync-app"
                target="_blank"
                rel="noreferrer"
              >
                GitHub
              </a>
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}
