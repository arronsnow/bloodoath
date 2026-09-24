import { useTheme } from "../../lib/theme";
import { useToast } from "../../lib/toast";
import { useContent } from "../../lib/content";

export default function Footer() {
  const { footer } = useContent();
  const { theme, cycleTheme } = useTheme();
  const toast = useToast();

  return (
    <footer>
      <div className="wrap">
        <span>{footer.notice}</span>
        <nav aria-label="Footer">
          {footer.links.map((l) => (
            <a href={l.href} key={l.href}>
              {l.label}
            </a>
          ))}
          <button className="theme-toggle" type="button" onClick={() => toast("Theme: " + cycleTheme())}>
            {"Theme: " + theme}
          </button>
        </nav>
      </div>
    </footer>
  );
}
