// --------------------------------------------------------------------------
// 5. THEME & TYPOGRAPHY CONTROLLER
// --------------------------------------------------------------------------
const ThemeController = {
  applyTheme(themeKey) {
    document.body.classList.remove(
      "theme-light-minimal", "theme-dark-glass", "theme-tuscan-bistro",
      "theme-nordic-pine", "theme-espresso-roastery", "theme-tokyo-teahouse",
      "theme-crimson-amber", "theme-emerald-bistro", "theme-sunset-glow",
      "theme-midnight-purple"
    );
    let validTheme = themeKey || "light-minimal";
    if (validTheme === "midnight-purple") validTheme = "dark-glass";
    document.body.classList.add(`theme-${validTheme}`);
    State.settings.active_theme = validTheme;

    // Coordinate dark mode class and data-theme attributes for global contrast & selector compatibility
    const darkThemes = ["dark-glass", "nordic-pine", "espresso-roastery", "crimson-amber"];
    const isDark = darkThemes.includes(validTheme);
    document.body.classList.toggle("theme-dark", isDark);
    document.documentElement.setAttribute("data-theme-mode", isDark ? "dark" : "light");
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
    document.body.setAttribute("data-theme", isDark ? "dark" : "light");

    // Update Header Pill
    const badge = document.getElementById("headerThemeBadge");
    if (badge) {
      const names = {
        "light-minimal": "Minimal Zinc",
        "dark-glass": "Dark Glass",
        "tuscan-bistro": "Tuscan Bistro",
        "nordic-pine": "Nordic Pine",
        "espresso-roastery": "Espresso Roastery",
        "tokyo-teahouse": "Tokyo Teahouse",
        "crimson-amber": "Crimson Amber",
        "emerald-bistro": "Emerald Bistro",
        "sunset-glow": "Sunset Glow"
      };
      badge.textContent = names[validTheme] || "Zinc Theme";
    }

    // Update Admin Theme Cards active state
    document.querySelectorAll(".theme-card").forEach(card => {
      card.classList.toggle("active", card.dataset.theme === validTheme);
    });

    // Dynamically re-render dashboard if currently active so all charts/heatmaps adapt immediately
    if (typeof DashboardController !== "undefined" && typeof State !== "undefined" && State.activeTab === "dashboard") {
      DashboardController.renderDashboard();
    }
  },

  applyFont(fontKey) {
    document.body.classList.remove(
      "font-dm-sans", "font-manrope", "font-inter", "font-plus-jakarta",
      "font-urbanist", "font-outfit", "font-instrument", "font-playfair", "font-space-grotesk"
    );
    const validFont = fontKey || "dm-sans";
    document.body.classList.add(`font-${validFont}`);
    State.settings.active_font = validFont;

    const select = document.getElementById("fontSelect");
    if (select) select.value = validFont;
  }
};

// --------------------------------------------------------------------------
// 5B. NATIVE THEME-AWARE SCROLLBARS (Active via CSS rules)
// --------------------------------------------------------------------------
const OverlayScrollbarController = {
  init() {
    // Handled natively via responsive CSS scrollbar rules (overflow-y: auto)
  }
};
if (typeof window !== "undefined") {
  window.ThemeController = ThemeController;
  window.OverlayScrollbarController = OverlayScrollbarController;
}
