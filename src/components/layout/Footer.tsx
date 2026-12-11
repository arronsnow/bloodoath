import { Link } from "react-router-dom";
import { useContent } from "../../lib/content";

export default function Footer() {
  const { footer } = useContent();

  return (
    <footer>
      <div className="wrap">
        <span>{footer.notice}</span>
        <nav aria-label="Footer">
          {/* A link to a section is an anchor; a link to a page is a route.
              As a plain href, /privacy reloaded the whole app. */}
          {footer.links.map((l) =>
            l.href.startsWith("/") ? (
              <Link to={l.href} key={l.href}>
                {l.label}
              </Link>
            ) : (
              <a href={l.href} key={l.href}>
                {l.label}
              </a>
            ),
          )}
        </nav>
      </div>
    </footer>
  );
}
