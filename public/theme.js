// Apply the saved theme before first paint to avoid a flash. (A file rather than
// an inline script so the Content-Security-Policy can forbid inline scripts.)
try {
  if (localStorage.getItem("og-chat:theme") === "dark") document.documentElement.classList.add("dark");
} catch {}
