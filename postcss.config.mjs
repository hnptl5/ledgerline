// Used when running with webpack (local dev on this PC, where Windows
// Application Control blocks the native SWC/Turbopack binary).
const config = { plugins: { "@tailwindcss/postcss": {} } };
export default config;
