// Apply the saved theme before first paint so there is no flash.
// Keep in sync with src/lib/theme.jsx. A file of its own because the server forbids inline scripts.
(function () {
  try {
    var pref = localStorage.getItem("musync_theme") || "dark";
    var dark =
      pref === "dark" ||
      (pref === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
  } catch (e) {}
})();
