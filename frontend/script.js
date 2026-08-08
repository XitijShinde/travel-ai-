// ===== AI CHAT ASSISTANT =====

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function applyInlineMarkdown(escapedLine) {
  return escapedLine.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

const DAY_HEADER_RE = /^\*{0,2}\s*Day\s*(\d+)\s*[:\-]?\s*(.*?)\*{0,2}\s*$/i;
const TIPS_HEADER_RE = /^\*{0,2}\s*(Tips|Pro Tips|Travel Tips)\s*:?\s*\*{0,2}\s*$/i;
const BULLET_RE = /^[*\-]\s+(.+)$/;

// Renders consecutive "<li>" pieces as a single <ul>, leaving "<p>" pieces as-is.
function renderPieces(pieces) {
  let html = "";
  let buffer = [];
  const flush = () => {
    if (buffer.length) {
      html += `<ul class="chat-msg-list">${buffer.join("")}</ul>`;
      buffer = [];
    }
  };
  for (const piece of pieces) {
    if (piece.startsWith("<li>")) buffer.push(piece);
    else {
      flush();
      html += piece;
    }
  }
  flush();
  return html;
}

// Turns the AI's markdown-ish reply into either a rich text bubble, or —
// when it detects a "**Day N: ...**" / "**Tips:**" shaped itinerary — a
// structured planner card layout instead of a wall of raw asterisks.
function formatAssistantReply(rawText) {
  const lines = String(rawText || "").replace(/\r\n/g, "\n").split("\n");

  const introPieces = [];
  const days = [];
  const tips = [];
  let mode = "intro"; // intro | day | tips
  let currentDay = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line === "") continue;

    const dayMatch = line.match(DAY_HEADER_RE);
    if (dayMatch) {
      currentDay = { number: dayMatch[1], title: dayMatch[2].replace(/\*+$/, "").trim(), items: [] };
      days.push(currentDay);
      mode = "day";
      continue;
    }

    if (TIPS_HEADER_RE.test(line)) {
      mode = "tips";
      currentDay = null;
      continue;
    }

    const bulletMatch = line.match(BULLET_RE);
    if (bulletMatch) {
      const text = applyInlineMarkdown(escapeHtml(bulletMatch[1]));
      if (mode === "day" && currentDay) currentDay.items.push(text);
      else if (mode === "tips") tips.push(text);
      else introPieces.push(`<li>${text}</li>`);
      continue;
    }

    const text = applyInlineMarkdown(escapeHtml(line));
    if (mode === "day" && currentDay) currentDay.items.push(text);
    else if (mode === "tips") tips.push(text);
    else introPieces.push(`<p>${text}</p>`);
  }

  if (days.length === 0) {
    return { html: renderPieces(introPieces), isPlan: false };
  }

  const daysHtml = days
    .map(
      (d) => `
      <div class="chat-plan-day-card">
        <div class="chat-plan-day-header">
          <span class="chat-plan-day-num">Day ${d.number}</span>
          <span class="chat-plan-day-title">${d.title || ""}</span>
        </div>
        <ul class="chat-plan-list">${d.items.map((i) => `<li>${i}</li>`).join("")}</ul>
      </div>`
    )
    .join("");

  const tipsHtml = tips.length
    ? `<div class="chat-plan-tips">
         <h4>💡 Good to know</h4>
         <ul>${tips.map((t) => `<li>${t}</li>`).join("")}</ul>
       </div>`
    : "";

  const html = `
    <div class="chat-plan">
      ${renderPieces(introPieces)}
      <div class="chat-plan-days">${daysHtml}</div>
      ${tipsHtml}
    </div>`;

  return { html, isPlan: true };
}

function appendMessage(role, content, opts = {}) {
  const chatBox = document.getElementById("chatMessages");
  const row = document.createElement("div");
  row.className = `msg-row ${role}-row`;

  if (role === "bot") {
    const avatar = document.createElement("div");
    avatar.className = "msg-avatar";
    avatar.innerText = "🌿";
    row.appendChild(avatar);
  }

  const bubble = document.createElement("div");
  bubble.className = role === "bot" ? "bot-message" : "user-message";
  if (opts.html) bubble.innerHTML = content;
  else bubble.innerText = content;
  row.appendChild(bubble);

  chatBox.appendChild(row);
  chatBox.scrollTop = chatBox.scrollHeight;
  return { row, bubble };
}

function quickAsk(text) {
  const input = document.getElementById("userInput");
  if (!input) return;
  input.value = text;
  sendMessage();
}

async function sendMessage() {
  const input = document.getElementById("userInput");
  const message = input.value.trim();
  if (message === "") return;

  const quickReplies = document.getElementById("chatQuickReplies");
  if (quickReplies) quickReplies.style.display = "none";

  appendMessage("user", message);
  input.value = "";

  const sendBtn = document.getElementById("chatSendBtn");
  if (sendBtn) sendBtn.disabled = true;

  const { bubble: typingBubble } = appendMessage("bot", "", { html: true });
  typingBubble.classList.add("typing-indicator");
  typingBubble.innerHTML = "<span></span><span></span><span></span>";

  try {
    const response = await fetch(`${API_BASE_URL}/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ message })
    });

    const data = await response.json();
    const { html, isPlan } = formatAssistantReply(data.reply || "Sorry, I couldn't generate a response.");
    typingBubble.classList.remove("typing-indicator");
    typingBubble.classList.toggle("bot-message-plan", isPlan);
    typingBubble.innerHTML = html;
  } catch (error) {
    typingBubble.classList.remove("typing-indicator");
    typingBubble.innerText = "Sorry, something went wrong. Please make sure the backend server is running.";
    console.error(error);
  } finally {
    if (sendBtn) sendBtn.disabled = false;
    const chatBox = document.getElementById("chatMessages");
    chatBox.scrollTop = chatBox.scrollHeight;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const input = document.getElementById("userInput");
  if (input) {
    input.addEventListener("keypress", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        sendMessage();
      }
    });
  }

  const fab = document.getElementById("chatFabBtn");
  const panel = document.getElementById("chatWidgetPanel");
  const closeBtn = document.getElementById("chatWidgetClose");
  const teaser = document.getElementById("chatTeaser");
  const teaserClose = document.getElementById("chatTeaserClose");

  const hideTeaser = () => teaser?.classList.remove("show");

  if (fab && panel) {
    fab.addEventListener("click", () => {
      panel.classList.toggle("open");
      fab.classList.toggle("active");
      hideTeaser();
      if (panel.classList.contains("open")) input?.focus();
    });
  }
  if (closeBtn && panel) {
    closeBtn.addEventListener("click", () => panel.classList.remove("open"));
  }

  if (teaser && fab) {
    setTimeout(() => teaser.classList.add("show"), 1400);
    // Auto-dismiss after a while so it doesn't nag forever.
    setTimeout(hideTeaser, 12000);
    teaser.addEventListener("click", () => fab.click());
  }
  if (teaserClose) {
    teaserClose.addEventListener("click", (e) => {
      e.stopPropagation();
      hideTeaser();
    });
  }

  initHomeMap();
  initScrollReveal();
});

// Fades/slides sections into view as the user scrolls to them.
function initScrollReveal() {
  const elements = document.querySelectorAll(".reveal-on-scroll");
  if (!elements.length) return;

  if (!("IntersectionObserver" in window)) {
    elements.forEach((el) => el.classList.add("revealed"));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("revealed");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.15 }
  );

  elements.forEach((el) => observer.observe(el));
}

// ===== SHARED MAP HELPERS (home page map + itinerary map) =====

const DAY_COLORS = ["#fc9c26", "#1c7ed6", "#2f9e44", "#ae3ec9", "#e64980", "#0ca678"];

// Nominatim only zooms in once the user deliberately interacts with the map,
// instead of hijacking the page's scroll the moment the cursor passes over it.
function enableClickToScrollZoom(leafletMap, container) {
  leafletMap.scrollWheelZoom.disable();
  container.addEventListener("click", () => leafletMap.scrollWheelZoom.enable());
  container.addEventListener("mouseleave", () => leafletMap.scrollWheelZoom.disable());
}

function addVoyagerTileLayer(leafletMap) {
  return L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
    subdomains: 'abcd',
    maxZoom: 19,
  }).addTo(leafletMap);
}

function createPinIcon(content, color, opts = {}) {
  const style = opts.approximate ? `background:${color};border-style:dashed;` : `background:${color};`;
  return L.divIcon({
    className: "map-pin-icon",
    html: `<div class="map-pin" style="${style}"><span>${content}</span></div>`,
    iconSize: [28, 36],
    iconAnchor: [14, 36],
    popupAnchor: [0, -32],
  });
}

// Deterministic small offset (~0.5-1.5km) so multiple "anchored to city center"
// fallback pins don't stack exactly on top of one another.
function hashJitter(str, atLat) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  const angle = (hash % 360) * (Math.PI / 180);
  const radiusKm = 0.5 + (hash % 100) / 100;
  const dLat = (radiusKm / 111) * Math.cos(angle);
  const dLng = (radiusKm / (111 * Math.cos((atLat * Math.PI) / 180))) * Math.sin(angle);
  return { dLat, dLng };
}

function createLegendControl(items, position = "bottomleft") {
  const legend = L.control({ position });
  legend.onAdd = function () {
    const div = L.DomUtil.create("div", "map-legend");
    L.DomEvent.disableClickPropagation(div);
    L.DomEvent.disableScrollPropagation(div);
    div.innerHTML = items
      .map((item) => {
        if (item.note) {
          return `<div class="map-legend-item map-legend-note">${item.icon || ""} <span>${item.label}</span></div>`;
        }
        if (item.type === "line") {
          return `<div class="map-legend-item"><span class="map-legend-line" style="background:${item.color}"></span><span>${item.label}</span></div>`;
        }
        return `<div class="map-legend-item"><span class="map-legend-swatch" style="background:${item.color}">${item.icon || ""}</span><span>${item.label}</span></div>`;
      })
      .join("");
    return div;
  };
  return legend;
}

// Real road routing via OSRM, so the line on the map follows actual roads
// instead of a straight "as the crow flies" guess. Falls back to a straight
// line only if the routing service is unreachable.
async function fetchRoadRoute(points) {
  if (points.length < 2) return points.map((p) => [p.lat, p.lng]);
  const coordStr = points.map((p) => `${p.lng},${p.lat}`).join(";");
  try {
    const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=full&geometries=geojson`);
    const data = await res.json();
    if (data.code === "Ok" && data.routes && data.routes[0]) {
      return data.routes[0].geometry.coordinates.map(([lng, lat]) => [lat, lng]);
    }
  } catch (error) {
    console.warn("Road routing failed, falling back to a straight line:", error);
  }
  return points.map((p) => [p.lat, p.lng]);
}

// ===== HOME PAGE MAP =====

const HOME_MAP_PLACES = [
  { name: "Mumbai", lat: 19.0760, lng: 72.8777, category: "City", color: "#495057", icon: "🏙️", link: "destinations.html" },
  { name: "Pune", lat: 18.5204, lng: 73.8567, category: "City", color: "#495057", icon: "🏙️", link: "destinations.html" },
  { name: "Nashik", lat: 19.9975, lng: 73.7898, category: "City", color: "#495057", icon: "🏙️", link: "destinations.html" },
  { name: "Nagpur", lat: 21.1458, lng: 79.0882, category: "City", color: "#495057", icon: "🏙️", link: "destinations.html" },
  { name: "Kolhapur", lat: 16.7028, lng: 74.2405, category: "City", color: "#495057", icon: "🏙️", link: "destinations.html" },
  { name: "Aurangabad", lat: 19.8762, lng: 75.3433, category: "City", color: "#495057", icon: "🏙️", link: "destinations.html" },

  { name: "Mahabaleshwar", lat: 17.9237, lng: 73.6586, category: "Hill Station", color: "#2f9e44", icon: "⛰️", link: "hillstationsection.html" },
  { name: "Lonavala", lat: 18.7518, lng: 73.4015, category: "Hill Station", color: "#2f9e44", icon: "⛰️", link: "hillstationsection.html" },
  { name: "Matheran", lat: 18.9871, lng: 73.2653, category: "Hill Station", color: "#2f9e44", icon: "⛰️", link: "hillstationsection.html" },
  { name: "Panchgani", lat: 17.9245, lng: 73.8047, category: "Hill Station", color: "#2f9e44", icon: "⛰️", link: "hillstationsection.html" },

  { name: "Alibaug", lat: 18.6414, lng: 72.8722, category: "Beach", color: "#1c7ed6", icon: "🏖️", link: "beachsection.html" },
  { name: "Ganpatipule", lat: 17.1447, lng: 73.2653, category: "Beach", color: "#1c7ed6", icon: "🏖️", link: "beachsection.html" },
  { name: "Tarkarli", lat: 16.0333, lng: 73.4667, category: "Beach", color: "#1c7ed6", icon: "🏖️", link: "beachsection.html" },

  { name: "Ajanta Caves", lat: 20.5519, lng: 75.7033, category: "Heritage", color: "#ae3ec9", icon: "🏛️", link: "heritagesection.html" },
  { name: "Ellora Caves", lat: 20.0258, lng: 75.1780, category: "Heritage", color: "#ae3ec9", icon: "🏛️", link: "heritagesection.html" },
  { name: "Raigad Fort", lat: 18.2406, lng: 73.4400, category: "Heritage", color: "#ae3ec9", icon: "🏛️", link: "heritagesection.html" },

  { name: "Shirdi", lat: 19.7645, lng: 74.4769, category: "Spiritual", color: "#f08c00", icon: "🕉️", link: "spiritualsection.html" },
  { name: "Trimbakeshwar", lat: 19.9319, lng: 73.5306, category: "Spiritual", color: "#f08c00", icon: "🕉️", link: "spiritualsection.html" },
  { name: "Pandharpur", lat: 17.6792, lng: 75.3316, category: "Spiritual", color: "#f08c00", icon: "🕉️", link: "spiritualsection.html" },

  { name: "Tadoba National Park", lat: 20.2136, lng: 79.3672, category: "Wildlife", color: "#e64980", icon: "🐅", link: "wildlifesection.html" },
];

function initHomeMap() {
  const container = document.getElementById("home-map");
  if (!container) return;

  const homeMap = L.map('home-map', { zoomSnap: 0.5, zoomDelta: 0.5, wheelPxPerZoomLevel: 100 })
    .setView([19.5, 76.0], 6.5);
  addVoyagerTileLayer(homeMap);
  enableClickToScrollZoom(homeMap, container);

  HOME_MAP_PLACES.forEach((place) => {
    L.marker([place.lat, place.lng], { icon: createPinIcon(place.icon, place.color) })
      .addTo(homeMap)
      .bindPopup(`
        <div class="map-popup">
          <b>${place.name}</b><br>
          <span class="text-muted" style="font-size:12px;">${place.category}</span><br>
          <a href="${place.link}" class="map-popup-link">Explore ${place.category === "City" ? "Destinations" : place.category} →</a>
        </div>
      `);
  });

  createLegendControl([
    { color: "#495057", icon: "🏙️", label: "City" },
    { color: "#2f9e44", icon: "⛰️", label: "Hill Station" },
    { color: "#1c7ed6", icon: "🏖️", label: "Beach" },
    { color: "#ae3ec9", icon: "🏛️", label: "Heritage" },
    { color: "#f08c00", icon: "🕉️", label: "Spiritual" },
    { color: "#e64980", icon: "🐅", label: "Wildlife" },
  ]).addTo(homeMap);

  window.scrollToMap = function () {
    const mapSection = document.getElementById('map-section');
    if (mapSection) mapSection.scrollIntoView({ behavior: 'smooth' });
  };
}

// ===== AI ITINERARY GENERATOR =====

let itineraryMap = null;
let itineraryMapLayers = [];
let itineraryLegendControl = null;

async function getCoordinates(placeName) {
  const query = `${placeName}, Maharashtra, India`;
  // Bounding box roughly covering Maharashtra (lonMin,latMax,lonMax,latMin) —
  // strongly biases geocoding away from same-named places in other states/countries.
  const viewbox = "72.6,22.2,80.9,15.5";
  const headers = { 'User-Agent': 'MaharashtraTourGuide/1.0' };

  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=1&viewbox=${viewbox}&bounded=1&countrycodes=in`,
      { headers }
    );
    const data = await response.json();
    if (data && data.length > 0) {
      return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon), name: placeName };
    }

    // Fallback: relax the strict bounding box in case the place sits just outside it
    const retryResponse = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=1&countrycodes=in`,
      { headers }
    );
    const retryData = await retryResponse.json();
    if (retryData && retryData.length > 0) {
      return { lat: parseFloat(retryData[0].lat), lng: parseFloat(retryData[0].lon), name: placeName };
    }
  } catch (error) {
    console.warn(`Failed to geocode ${placeName}:`, error);
  }
  return null;
}

async function fetchCoordinateCached(locName, delay, cityFallback) {
  const cacheKey = `geo:${locName}`;
  const cached = localStorage.getItem(cacheKey);
  if (cached) return JSON.parse(cached);

  // Staggered delay to respect Nominatim's rate limit while still running concurrently.
  await new Promise((r) => setTimeout(r, delay));
  let coords = await getCoordinates(locName);

  // Nominatim is an address geocoder, not a POI database — smaller attractions
  // (a specific waterfall, a viewpoint) often just aren't in it. Rather than
  // silently dropping the stop, anchor it near the city center so every stop
  // in the itinerary still shows up somewhere on the map.
  if (!coords && cityFallback) {
    const { dLat, dLng } = hashJitter(locName, cityFallback.lat);
    coords = { lat: cityFallback.lat + dLat, lng: cityFallback.lng + dLng, name: locName, approximate: true };
  }

  // Don't cache approximate fallbacks — retry the real geocode next time
  // in case Nominatim's index has since improved or the request just hiccuped.
  if (coords && !coords.approximate) localStorage.setItem(cacheKey, JSON.stringify(coords));
  return coords;
}

function formatDetailsText(text) {
  const withBold = applyInlineMarkdown(escapeHtml(text || ""));
  // Blank-line-separated segments (e.g. Morning/Afternoon/Evening) become
  // their own paragraph; single newlines within a segment become <br>.
  return withBold
    .split(/\n{2,}/)
    .map((para) => `<p class="itinerary-detail-para">${para.trim().replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function isWellFormedItinerary(parsed) {
  if (!parsed || typeof parsed !== "object") return false;
  if (parsed.valid === false) return typeof parsed.error === "string";
  if (!Array.isArray(parsed.itinerary) || parsed.itinerary.length === 0) return false;
  return parsed.itinerary.every(
    (d) => typeof d.details === "string" && d.details.trim() !== "" && Array.isArray(d.stops) && d.stops.length > 0
  );
}

// Defensive fallback in case the model ignores the per-day "stops" schema and
// returns an old-style flat location list — spread it evenly across the days
// instead of losing the map entirely.
function normalizeItineraryStops(parsed) {
  if (!Array.isArray(parsed.itinerary) || parsed.itinerary.length === 0) return;
  const hasStops = parsed.itinerary.some((d) => Array.isArray(d.stops) && d.stops.length > 0);
  if (hasStops || !Array.isArray(parsed.location_names) || parsed.location_names.length === 0) return;

  const perDay = Math.ceil(parsed.location_names.length / parsed.itinerary.length);
  parsed.itinerary.forEach((day, idx) => {
    day.stops = parsed.location_names.slice(idx * perDay, (idx + 1) * perDay);
  });
}

async function requestItineraryJSON(prompt) {
  const response = await fetch(`${API_BASE_URL}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: prompt }),
  });
  if (!response.ok) throw new Error(`Server Error: ${response.status} ${response.statusText}`);

  const data = await response.json();
  let replyText = data.reply || "";

  replyText = replyText.replace(/```json/g, "").replace(/```/g, "").trim();

  const startIndex = replyText.indexOf("{");
  const endIndex = replyText.lastIndexOf("}");
  if (startIndex !== -1 && endIndex !== -1) {
    replyText = replyText.substring(startIndex, endIndex + 1);
  }

  replyText = replyText.replace(/\/\/.*$/gm, ""); // strip // comments
  replyText = replyText.replace(/\/\*[\s\S]*?\*\//g, ""); // strip /* */ comments
  replyText = replyText.replace(/,\s*([\]}])/g, "$1"); // strip trailing commas

  const sanitizedText = replyText.replace(/"([^"\\]*(?:\\.[^"\\]*)*)"/gs, (match) =>
    match.replace(/\n/g, "\\n").replace(/\r/g, "\\r")
  );

  try {
    return JSON.parse(sanitizedText);
  } catch (e) {
    return new Function("return " + replyText)();
  }
}

async function renderItineraryMap(itineraryDays, cityName) {
  const mapDiv = document.getElementById("map");
  mapDiv.style.display = "block";

  if (!itineraryMap) {
    itineraryMap = L.map('map', { zoomSnap: 0.5, zoomDelta: 0.5, wheelPxPerZoomLevel: 90 });
    addVoyagerTileLayer(itineraryMap);
    enableClickToScrollZoom(itineraryMap, mapDiv);
  }
  setTimeout(() => itineraryMap.invalidateSize(), 100);

  itineraryMapLayers.forEach((layer) => itineraryMap.removeLayer(layer));
  itineraryMapLayers = [];
  if (itineraryLegendControl) {
    itineraryMap.removeControl(itineraryLegendControl);
    itineraryLegendControl = null;
  }

  // Resolve the city center first (cities always geocode reliably) so any
  // stop Nominatim can't find has somewhere sensible to fall back to.
  const cityFallback = await fetchCoordinateCached(cityName, 0);

  // Geocode every stop across every day as one globally-staggered batch
  // (keeps a single, Nominatim-rate-limit-friendly request cadence), then
  // regroup the results back by day for rendering.
  const flatStops = [];
  itineraryDays.forEach((day, dayIdx) => {
    (day.stops || []).forEach((stopName) => flatStops.push({ dayIdx, stopName }));
  });

  const geocoded = await Promise.all(
    flatStops.map((s, i) =>
      fetchCoordinateCached(s.stopName, i * 600 + 300, cityFallback).then((coords) => ({ ...s, coords }))
    )
  );

  const byDay = itineraryDays.map(() => []);
  geocoded.forEach((g) => {
    if (g.coords) byDay[g.dayIdx].push(g.coords);
  });

  const allPoints = [];
  const legendItems = [];
  let anyStopsFound = false;
  let anyApproximate = false;

  for (let dayIdx = 0; dayIdx < itineraryDays.length; dayIdx++) {
    const dayPoints = byDay[dayIdx];
    if (dayPoints.length === 0) continue;
    anyStopsFound = true;
    const color = DAY_COLORS[dayIdx % DAY_COLORS.length];
    legendItems.push({ color, label: `Day ${itineraryDays[dayIdx].day} stops` });

    dayPoints.forEach((c, i) => {
      if (c.approximate) anyApproximate = true;
      const marker = L.marker([c.lat, c.lng], { icon: createPinIcon(i + 1, color, { approximate: c.approximate }) })
        .bindPopup(
          `<b>${c.name}</b><br><small>Day ${itineraryDays[dayIdx].day} · Stop ${i + 1}${
            c.approximate ? " · approximate location" : ""
          }</small>`
        )
        .addTo(itineraryMap);
      itineraryMapLayers.push(marker);
      allPoints.push([c.lat, c.lng]);
    });

    if (dayPoints.length >= 2) {
      const routeLine = await fetchRoadRoute(dayPoints);
      const polyline = L.polyline(routeLine, { color, weight: 4, opacity: 0.8 }).addTo(itineraryMap);
      itineraryMapLayers.push(polyline);
      legendItems.push({ type: "line", color, label: `Day ${itineraryDays[dayIdx].day} route` });
    }
  }

  const mapWarning = document.getElementById("map-warning");
  if (!anyStopsFound) {
    if (!mapWarning) {
      mapDiv.insertAdjacentHTML(
        "afterend",
        `<div class="alert alert-warning mt-2" id="map-warning">Could not locate any of the suggested places on the map.</div>`
      );
    }
    return;
  }
  mapWarning?.remove();

  legendItems.push({ note: true, icon: "🔢", label: "Numbers show visiting order for that day" });
  if (anyApproximate) {
    legendItems.push({ note: true, icon: "⌀", label: "Dashed pin = exact spot not found, shown near city center" });
  }
  itineraryLegendControl = createLegendControl(legendItems);
  itineraryLegendControl.addTo(itineraryMap);

  if (allPoints.length) {
    itineraryMap.fitBounds(allPoints, { padding: [50, 50], maxZoom: 14 });
  }
}

async function generateItinerary() {
  const city = document.getElementById("cityInput").value;
  const days = parseInt(document.getElementById("daysInput").value);
  const season = document.getElementById("seasonInput").value;
  const language = document.getElementById("languageInput").value;
  const resultDiv = document.getElementById("itineraryResult");
  const mapDiv = document.getElementById("map");
  const generateBtn = document.getElementById("generateItineraryBtn");

  if (!city) {
    alert("Please select a destination city");
    return;
  }

  resultDiv.style.display = "block";
  mapDiv.style.display = "none";
  document.getElementById("map-warning")?.remove();
  if (generateBtn) generateBtn.disabled = true;

  const prompt = `
    You are an expert local guide for Maharashtra, India.
    User Request: Create a ${days}-day itinerary for "${city}" in ${season} season.
    Target Language: ${language} (Strictly enforce this).

    STEP 1: VALIDATE LOCATION
    - Is "${city}" a known place in Maharashtra, India?
    - If it is a locality (e.g., "Shivajinagar", "Bandra"), assume the main city (e.g., "Pune", "Mumbai") and proceed.
    - If it is NOT in Maharashtra (e.g., "Delhi", "Paris", "Bangalore"), RETURN ERROR JSON.

    STEP 2: GENERATE ITINERARY
    - If valid, create a detailed day-by-day plan.
    - Only include real, verifiable places that actually exist in or near "${city}". Do not invent place names.
    - Each day MUST include a "stops" array: 2-4 real named places visited that day, ordered in a sensible visiting
      sequence (geographically close stops next to each other), used to plot the route on a map.
    - Each day's "details" must be genuinely informative, not a one-line summary. Write it as three segments —
      "**Morning:**", "**Afternoon:**", "**Evening:**" — separated by a blank line (\\n\\n) between segments.
      Each segment should be 1-2 sentences naming the specific stop(s) being visited at that time, roughly how
      long to spend there, and one concrete local detail (a dish to try, a viewpoint, an entry fee/timing note,
      or a short historical/cultural fact). Aim for about 100-150 words total per day. Avoid vague filler like
      "explore the scenic beauty" — name the actual place and what to do there.

    CRITICAL:
    - Return ONLY valid JSON (a single JSON object, no surrounding prose).
    - NO trailing commas.
    - NO comments (like // or /* */) inside the JSON.
    - NO markdown code fences (no \`\`\`json wrapper) around the JSON itself.
    - Inside the "details" string values, you MAY use **bold** for the Morning/Afternoon/Evening labels as shown below.

    Format for SUCCESS:
    {
      "valid": true,
      "city_name": "Pune",
      "itinerary": [
        {
          "day": 1,
          "details": "**Morning:** Start at Shaniwar Wada (1.5 hrs) to see the Maratha-era fortress gates; the ticket is ₹25 and the light-and-sound show is worth timing for.\\n\\n**Afternoon:** Walk to Raja Dinkar Kelkar Museum (1 hr) for its quirky lamp and nutcracker collection, then grab misal pav at a nearby Budhwar Peth stall.\\n\\n**Evening:** Head to Parvati Hill for sunset views over the city; the climb takes about 20 minutes.",
          "stops": ["Shaniwar Wada, Pune", "Raja Dinkar Kelkar Museum, Pune", "Parvati Hill, Pune"]
        }
      ]
    }

    Format for ERROR (Not in Maharashtra):
    {
      "valid": false,
      "error": "I can only plan trips within Maharashtra. '${city}' seems to be outside."
    }

    IMPORTANT for "stops":
    1. Use English names, and append the city/area name for map search accuracy (e.g. "Shaniwar Wada, Pune").
    2. There must be exactly ${days} entries in "itinerary", one per day, each with its own "stops".
  `;

  const MAX_ATTEMPTS = 2;
  let parsedData = null;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    resultDiv.innerHTML =
      attempt === 1
        ? "<p>Generating itinerary using AI...</p>"
        : `<p>That reply wasn't quite right — retrying (${attempt}/${MAX_ATTEMPTS})...</p>`;
    try {
      parsedData = await requestItineraryJSON(prompt);
      normalizeItineraryStops(parsedData);
    } catch (e) {
      console.warn(`Itinerary attempt ${attempt} failed:`, e);
      parsedData = null;
    }
    if (isWellFormedItinerary(parsedData)) break;
  }

  if (!isWellFormedItinerary(parsedData)) {
    resultDiv.innerHTML = `<div class='alert alert-danger'>
       <strong>Formatting Error</strong><br>
       The AI generated a plan but we couldn't format it correctly.
       Please try clicking "Generate Itinerary" again.
     </div>`;
    if (generateBtn) generateBtn.disabled = false;
    return;
  }

  if (parsedData.valid === false) {
    resultDiv.innerHTML = `<div class="alert alert-danger"><b>Location Error:</b> ${escapeHtml(parsedData.error)}</div>`;
    if (generateBtn) generateBtn.disabled = false;
    return;
  }

  resultDiv.innerHTML = "";
  parsedData.itinerary.forEach((dayPlan, idx) => {
    const color = DAY_COLORS[idx % DAY_COLORS.length];
    resultDiv.innerHTML += `
      <div class="card mb-3 shadow itinerary-day-card" style="border-left: 5px solid ${color};">
        <div class="card-body">
          <span class="itinerary-day-badge" style="background:${color}">Day ${dayPlan.day}</span>
          <div class="card-text mt-2" style="font-family: Roboto;">
            ${formatDetailsText(dayPlan.details)}
          </div>
        </div>
      </div>
    `;
  });

  const loadingId = "map-loading-msg";
  resultDiv.innerHTML += `<p id="${loadingId}" class="text-muted"><small>📍 Plotting your route on the map...</small></p>`;
  try {
    await renderItineraryMap(parsedData.itinerary, parsedData.city_name || city);
  } catch (mapErr) {
    console.error("Map rendering failed:", mapErr);
  } finally {
    document.getElementById(loadingId)?.remove();
    if (generateBtn) generateBtn.disabled = false;
  }
}


// ===== SEASONAL PLANNER =====

const seasonalData = {
  monsoon: {
    recommended: [
      { name: "Lonavala & Khandala", text: "Famous for waterfalls and lush greenery.", img: "https://govindaresorts.com/wp-content/uploads/june-blog2-cover.jpg" },
      { name: "Malshej Ghat", text: "Cloud-kissed peaks and migratory flamingos.", img: "https://www.tourmyindia.com/states/maharashtra/images/malshej-ghat1.jpg" },
      { name: "Bhimashankar", text: "Misty forests and ancient Jyotirlinga.", img: "https://www.revv.co.in/blogs/wp-content/uploads/2020/05/Bhimshankar-Temple-1280x720.jpg" }
    ],
    avoid: [
      { name: "Beaches (Konkan)", text: "High tides and rough seas make it unsafe.", img: "https://mediaim.expedia.com/destination/2/aa05685d4972ffb269e7a8433432695e.jpg" }
    ]
  },
  summer: {
    recommended: [
      { name: "Mahabaleshwar", text: "Cool climate and strawberry farms.", img: "https://hikerwolf.com/wp-content/uploads/2020/09/lodwick_point1.jpg" },
      { name: "Tadoba Andhari", text: "Best time for tiger sightings at waterholes.", img: "https://media.istockphoto.com/id/1129798883/photo/tigress-crossing-near-sign-board-tadoba-maharashtra-india.jpg?s=612x612&w=0&k=20&c=fEqDPAPgewG_atvN2pkS3u0nl7PYT7cj161zAl8DCPY=" },
      { name: "Alibaug", text: "Coastal breeze makes evenings pleasant.", img: "https://www.fabhotels.com/blog/wp-content/uploads/2023/05/Kulaba-Fort.jpg" }
    ],
    avoid: [
      { name: "Nagpur & Vidarbha", text: "Extremely high temperatures (45°C+).", img: "https://upload.wikimedia.org/wikipedia/commons/thumb/e/e0/Nagpur_Railway_Station.jpg/1200px-Nagpur_Railway_Station.jpg" }
    ]
  },
  winter: {
    recommended: [
      { name: "Aurangabad (Ajanta/Ellora)", text: "Pleasant weather for exploring caves.", img: "https://travelsetu.com/apps/uploads/new_destinations_photos/destination/2023/12/28/645e299540a48d37deab1dc2c14c8bad_1000x1000.jpg" },
      { name: "Nashik (Vineyards)", text: "Perfect for wine tours and tasting.", img: "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRTze2w325ty8k5xo62vQOvCsgYevTNJpsamQ&s" },
      { name: "Tarkarli", text: "Clear waters ideal for scuba diving.", img: "https://www.captureatrip.com/_next/image?url=https%3A%2F%2Fcaptureatrip-cms-storage.s3.ap-south-1.amazonaws.com%2FPlaces_to_Visit_in_Tarkarli_2e9660fa98.webp&w=3840&q=50" }
    ],
    avoid: [
      { name: "Malshej Ghat", text: "Waterfalls dry up; less scenic than monsoon.", img: "https://www.tourmyindia.com/states/maharashtra/images/malshej-ghat1.jpg" }
    ]
  }
};

function filterSeason() {
  const seasonSelect = document.getElementById("seasonSelect");
  if (!seasonSelect) return; // Guard clause if element doesn't exist

  const season = seasonSelect.value;
  const data = seasonalData[season];

  const recContainer = document.getElementById("recommendedTrips");
  const notRecContainer = document.getElementById("notRecommendedTrips");

  if (recContainer) {
    recContainer.innerHTML = data.recommended.map(place => `
      <div class="col-md-4 mb-3">
        <div class="card h-100 shadow-sm border-success" style="border-width: 0 0 0 4px;">
          <img src="${place.img}" class="card-img-top" alt="${place.name}" style="height: 150px; object-fit: cover;">
          <div class="card-body">
            <h5 class="card-title" style="font-family: 'Playfair Display', serif;">${place.name}</h5>
            <p class="card-text small text-muted">${place.text}</p>
          </div>
        </div>
      </div>
    `).join("");
  }

  if (notRecContainer) {
    notRecContainer.innerHTML = data.avoid.map(place => `
      <div class="col-md-4 mb-3">
        <div class="card h-100 shadow-sm border-danger" style="border-width: 0 0 0 4px;">
           <img src="${place.img}" class="card-img-top" alt="${place.name}" style="height: 150px; object-fit: cover;">
          <div class="card-body">
            <h5 class="card-title" style="font-family: 'Playfair Display', serif;">${place.name}</h5>
            <p class="card-text small text-muted">${place.text}</p>
          </div>
        </div>
      </div>
    `).join("");
  }

  // Reset AI box
  const aiBox = document.getElementById("aiExplanation");
  if (aiBox) aiBox.classList.add("d-none");
}


async function explainSeason() {
  const season = document.getElementById("seasonSelect").value;
  const box = document.getElementById("aiExplanation");

  box.classList.remove("d-none");
  box.innerHTML = "🤖 Generating explanation...";

  try {
    const response = await fetch(`${API_BASE_URL}/api/season-explanation`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ season })
    });

    const data = await response.json();
    box.innerHTML = `<b>AI Insight:</b><br>${data.explanation}`;

  } catch (error) {
    box.innerHTML = "⚠️ Unable to fetch AI explanation at the moment.";
    console.error(error);
  }
}

// Initial load if on the page
document.addEventListener("DOMContentLoaded", () => {
  if (document.getElementById("seasonSelect")) {
    filterSeason();
  }
});
