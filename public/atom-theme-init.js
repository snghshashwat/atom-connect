// Sets the initial light/dark theme on <html> before paint so there is no
// flash. Read by ThemeProvider after hydration. Loaded from app/layout.tsx
// via <Script src="/atom-theme-init.js" strategy="beforeInteractive">.
//
// Stored in /public (not inside a React component) so React 19 does not warn
// about scripts rendered inside components.
(function () {
  try {
    var t = localStorage.getItem("atom-theme");
    if (!t) {
      t =
        window.matchMedia &&
        window.matchMedia("(prefers-color-scheme: light)").matches
          ? "light"
          : "dark";
    }
    document.documentElement.setAttribute("data-theme", t);
  } catch {
    document.documentElement.setAttribute("data-theme", "dark");
  }
})();
