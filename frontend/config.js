// Backend API base URL.
// - On localhost, the frontend talks to your local `node index.js` (backend/) on port 3000.
// - Everywhere else (e.g. your deployed Vercel site), it talks to your deployed Render backend.
//
// After deploying the backend on Render, replace the placeholder below with your
// actual Render service URL (Render dashboard -> your service -> the URL at the top,
// looks like https://your-service-name.onrender.com).
const API_BASE_URL =
  window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
    ? "http://localhost:3000"
    : "https://YOUR-RENDER-BACKEND-URL.onrender.com";
