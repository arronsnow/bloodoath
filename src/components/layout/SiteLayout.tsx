import { Outlet } from "react-router-dom";
import SiteHeader from "./SiteHeader";
import Footer from "./Footer";
import { ThemeProvider } from "../../lib/theme";
import { ToastProvider } from "../../lib/toast";
import { CommandPaletteProvider } from "../ui/CommandPalette";

/**
 * Provider order matters for DOM order: the toast renders after the palette,
 * which renders after the page, matching the prototype's body.
 */
export default function SiteLayout() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <CommandPaletteProvider>
          <SiteHeader />
          <Outlet />
          <Footer />
        </CommandPaletteProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
