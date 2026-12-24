(() => {
  const root = document.documentElement;
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Moscow",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const themeColor = document.querySelector('meta[name="theme-color"]');
  const lightThemeColor = themeColor?.content ?? "#141210";
  const catalogLightThemeColor = "#F3EEE5";
  const catalogDarkThemeColor = "#121110";
  const previewParameter = "altamoThemePreview";
  const boundarySafetyDelayMs = 40;

  let active = false;
  let timerId = null;

  function isCatalogPath(pathname) {
    const path = pathname.replace(/\/+$/u, "") || "/";
    return path === "/catalog" || path.startsWith("/catalog/") || path.startsWith("/collections/");
  }

  function getMoscowClock(date) {
    const parts = formatter.formatToParts(date);
    const part = (type) => Number(parts.find((value) => value.type === type)?.value);
    return {
      hour: part("hour") % 24,
      minute: part("minute"),
      second: part("second"),
    };
  }

  function getScheduledTheme(date) {
    const { hour, minute } = getMoscowClock(date);
    const minuteOfDay = hour * 60 + minute;
    return minuteOfDay < 8 * 60 || minuteOfDay >= 20 * 60 ? "dark" : "light";
  }

  function getPreviewTheme() {
    const requested = new URLSearchParams(window.location.search).get(previewParameter);
    return requested === "dark" || requested === "light" ? requested : null;
  }

  function getDelayToNextBoundary(date) {
    const { hour, minute, second } = getMoscowClock(date);
    const minuteOfDay = hour * 60 + minute;
    const nextBoundary = minuteOfDay < 8 * 60
      ? 8 * 60
      : minuteOfDay < 20 * 60
        ? 20 * 60
        : 24 * 60 + 8 * 60;
    const millisecondsUntilBoundary =
      (nextBoundary - minuteOfDay) * 60_000 -
      second * 1_000 -
      date.getMilliseconds();
    return Math.max(0, millisecondsUntilBoundary + boundarySafetyDelayMs);
  }

  function applyTheme(theme, isCatalog) {
    const isDark = isCatalog && theme === "dark";
    root.classList.toggle("dark", isDark);
    root.style.colorScheme = isCatalog ? (isDark ? "dark" : "light") : "";

    if (isCatalog) {
      root.dataset.altamoTheme = theme;
      if (themeColor) {
        themeColor.content = isDark ? catalogDarkThemeColor : catalogLightThemeColor;
      }
      return;
    }

    delete root.dataset.altamoTheme;
    if (themeColor) themeColor.content = lightThemeColor;
  }

  function clearScheduledRefresh() {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
  }

  function refresh() {
    clearScheduledRefresh();

    if (!active) {
      applyTheme("light", false);
      return;
    }

    const now = new Date();
    const previewTheme = getPreviewTheme();
    const theme = previewTheme ?? getScheduledTheme(now);
    applyTheme(theme, true);

    if (!previewTheme) {
      timerId = window.setTimeout(refresh, getDelayToNextBoundary(now));
    }
  }

  function refreshWhenVisible() {
    if (active) refresh();
  }

  function setActive(nextActive) {
    active = Boolean(nextActive);
    refresh();
  }

  window.altamoCatalogTheme = Object.freeze({ setActive });
  window.addEventListener("focus", refreshWhenVisible);
  window.addEventListener("pageshow", refreshWhenVisible);
  window.addEventListener("popstate", refreshWhenVisible);
  document.addEventListener("visibilitychange", refreshWhenVisible);

  setActive(isCatalogPath(window.location.pathname));
})();
