// rKoon Browser — Minimalist SVG Icon Library (74+ icons + safe custom SVG parser, zero innerHTML)
(function () {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";

  // Helper specs: array of [tag, attrs] or plain path string (stroke default)
  const BRANDS = {
    chatgpt: ["M12 2.5a4.5 4.5 0 0 1 3.9 2.25 4.5 4.5 0 0 1 5.2 4.45 4.5 4.5 0 0 1-.8 5.2 4.5 4.5 0 0 1-3.4 6.6 4.5 4.5 0 0 1-4.9.5 4.5 4.5 0 0 1-4.9-.5 4.5 4.5 0 0 1-3.4-6.6 4.5 4.5 0 0 1-.8-5.2 4.5 4.5 0 0 1 5.2-4.45A4.5 4.5 0 0 1 12 2.5z", ["circle", { cx: 12, cy: 12, r: 2.8 }]],
    gemini: [["path", { d: "M12 2c.6 5.5 4.5 9.4 10 10-5.5.6-9.4 4.5-10 10-.6-5.5-4.5-9.4-10-10 5.5-.6 9.4-4.5 10-10z", fill: "currentColor", stroke: "none" }]],
    claude: ["M12 2v20", "M2 12h20", "M4.9 4.9l14.2 14.2", "M19.1 4.9L4.9 19.1", ["circle", { cx: 12, cy: 12, r: 2.1, fill: "currentColor", stroke: "none" }]],
    perplexity: ["M12 3v18", "M6 6l6 5 6-5", "M6 18l6-5 6 5", "M4 12h16", ["rect", { x: 6, y: 8, width: 12, height: 8, rx: 1 }]],
    copilot: [["path", { d: "M6.5 9.5a3.5 3.5 0 0 1 5.5-2.8 3.5 3.5 0 0 1 5.5 2.8L19 15a3 3 0 0 1-3 3h-1.8a2.5 2.5 0 0 1-2.2-1.3 2.5 2.5 0 0 1-2.2 1.3H8a3 3 0 0 1-3-3z" }], ["circle", { cx: 9.5, cy: 13, r: 1, fill: "currentColor", stroke: "none" }], ["circle", { cx: 14.5, cy: 13, r: 1, fill: "currentColor", stroke: "none" }]],
    github: ["M15 22v-3.5a3.5 3.5 0 0 0-1-2.6c3.3-.4 6.5-1.6 6.5-7a5.4 5.4 0 0 0-1.5-3.8 5 5 0 0 0-.1-3.7s-1.2-.4-3.9 1.5a13.4 13.4 0 0 0-7 0C5.3 1 4.1 1.4 4.1 1.4a5 5 0 0 0-.1 3.7 5.4 5.4 0 0 0-1.5 3.8c0 5.4 3.2 6.6 6.5 7a3.5 3.5 0 0 0-1 2.6V22", "M9 18c-3 .9-4-1.5-5-2"],
    gitlab: ["M12 20L3 13l2.2-8.5c.2-.6 1-.6 1.2 0L8.5 11h7l2.1-6.5c.2-.6 1-.6 1.2 0L21 13z", "M3 13l9 7 9-7"],
    vercel: [["path", { d: "M12 4L3 19h18z", fill: "currentColor", stroke: "none" }]],
    notion: [["rect", { x: 4, y: 3, width: 16, height: 18, rx: 2 }], "M9 16V8l6 8V8"],
    figma: [["circle", { cx: 14.5, cy: 12, r: 2.5 }], "M9.5 4.5h5a2.5 2.5 0 0 1 0 5h-5a2.5 2.5 0 0 1 0-5z", "M9.5 9.5H12v5H9.5a2.5 2.5 0 0 1 0-5z", "M9.5 14.5H12V17a2.5 2.5 0 0 1-2.5 2.5 2.5 2.5 0 0 1 0-5z"],
    linear: [["circle", { cx: 12, cy: 12, r: 9 }], "M4.5 14.5l5 5", "M3.8 11.2l9 9", "M5.5 7.5l11 11"],
    trello: [["rect", { x: 3.5, y: 3.5, width: 17, height: 17, rx: 3 }], ["rect", { x: 7, y: 7, width: 3.5, height: 9, rx: 0.8 }], ["rect", { x: 13.5, y: 7, width: 3.5, height: 5.5, rx: 0.8 }]],
    slack: ["M6 15a2 2 0 1 1-2-2h2v2zm1 0a2 2 0 0 1 4 0v5a2 2 0 0 1-4 0v-5z", "M9 6a2 2 0 1 1 2-2v2H9zm0 1a2 2 0 0 1 0 4H4a2 2 0 0 1 0-4h5z", "M18 9a2 2 0 1 1 2 2h-2V9zm-1 0a2 2 0 0 1-4 0V4a2 2 0 0 1 4 0v5z", "M15 18a2 2 0 1 1-2 2v-2h2zm0-1a2 2 0 0 1 0-4h5a2 2 0 0 1 0 4h-5z"],
    discord: ["M19.2 5.3A15 15 0 0 0 15.5 4l-.3.6a14 14 0 0 1 3.3 1.2 11 11 0 0 0-13 0A14 14 0 0 1 8.8 4.6L8.5 4a15 15 0 0 0-3.7 1.3C2.6 8.5 2 11.8 2.2 15a15.3 15.3 0 0 0 4.6 2.3l.9-1.4a10 10 0 0 1-1.6-.8l.4-.3a11 11 0 0 0 11 0l.4.3c-.5.3-1 .6-1.6.8l.9 1.4a15.3 15.3 0 0 0 4.6-2.3c.3-3.7-.5-6.9-2.6-9.7z", ["circle", { cx: 9.1, cy: 12.2, r: 1.3, fill: "currentColor", stroke: "none" }], ["circle", { cx: 14.9, cy: 12.2, r: 1.3, fill: "currentColor", stroke: "none" }]],
    whatsapp: ["M20.5 11.7a8.5 8.5 0 0 1-12.5 7.5L3 20.5l1.4-4.7A8.5 8.5 0 1 1 20.5 11.7z", ["path", { d: "M9 8.8c.2-.5.6-.5.9-.5h.5c.2 0 .4.1.5.4l.7 1.7c.1.2 0 .5-.1.6l-.5.6c.4.8 1.2 1.6 2 2l.6-.5c.2-.2.4-.2.7-.1l1.6.8c.2.1.4.3.4.5v.5c0 .4-.4.9-.9 1.1-1.3.4-3.2-.3-4.9-2s-2.4-3.6-2-4.9z", fill: "currentColor", stroke: "none" }]],
    telegram: ["M21 4L3 11l6.5 2.5L18 7l-6 8.5L16.5 19z", "M9.5 13.5V19l3-3"],
    instagram: [["rect", { x: 3.5, y: 3.5, width: 17, height: 17, rx: 5 }], ["circle", { cx: 12, cy: 12, r: 4 }], ["circle", { cx: 17.2, cy: 6.8, r: 1.1, fill: "currentColor", stroke: "none" }]],
    x: ["M4 4l16 16", "M20 4L4 20"],
    reddit: [["circle", { cx: 12, cy: 13.5, r: 6.5 }], "M12 7l2-3.5 3.5 1", ["circle", { cx: 18.5, cy: 5, r: 1.3 }], ["circle", { cx: 9.5, cy: 13, r: 1, fill: "currentColor", stroke: "none" }], ["circle", { cx: 14.5, cy: 13, r: 1, fill: "currentColor", stroke: "none" }], "M9.5 16.2c1.5 1.1 3.5 1.1 5 0"],
    linkedin: [["rect", { x: 3.5, y: 3.5, width: 17, height: 17, rx: 3 }], "M8 10.5v6", ["circle", { cx: 8, cy: 7.7, r: 0.9, fill: "currentColor", stroke: "none" }], "M12 16.5v-6", "M12 12.5c0-1.4 1.1-2.2 2.4-2.2 1.3 0 2.1.8 2.1 2.4v3.8"],
    youtube: [["rect", { x: 2.5, y: 5.5, width: 19, height: 13, rx: 4 }], ["path", { d: "M10 9l5.5 3L10 15V9z", fill: "currentColor", stroke: "none" }]],
    twitch: ["M4 3h16v11l-4 4h-4l-3 3v-3H4z", "M10 8v4", "M15 8v4"],
    spotify: [["circle", { cx: 12, cy: 12, r: 9 }], "M7.3 9.7c3.1-.9 6.6-.7 9.4.8", "M8 12.8c2.6-.7 5.5-.5 7.9.7", "M8.8 15.8c2-.5 4.2-.4 6 .5"],
    netflix: ["M7 4v16", "M17 4v16", "M7 4l10 16"],
    gmail: [["rect", { x: 3, y: 5, width: 18, height: 14, rx: 2 }], "M3 7l9 6 9-6"],
    gdrive: ["M12 4L4.5 17h5l7.5-13z", "M12 4l7.5 13h-15", "M9.5 17h10l-2.5 3H7z"],
    gcalendar: [["rect", { x: 3.5, y: 4.5, width: 17, height: 16, rx: 2 }], "M3.5 9.5h17", "M8.5 3v3", "M15.5 3v3", "M9 14h2.5v3.5", "M14.5 14h2v3.5h-2"],
    steam: [["circle", { cx: 12, cy: 12, r: 9 }], ["circle", { cx: 15, cy: 9.5, r: 2.3 }], ["circle", { cx: 9.5, cy: 15.5, r: 1.7 }], "M11 14.5l2.8-3.2", "M3.3 12.5l4.7 2"],
    amazon: ["M6 15.5c3.5 3 8.5 3 12.5 0", "M16.5 15l2 .5-.5 2", "M10 10.5c0-2 4-2 4 0v2.5", "M14 11.5c-2.5 0-4.5.3-4.5 1.8 0 1 1.2 1.4 2.5 1.1 1-.3 2-1.1 2-2.2"],
    mercadolivre: [["ellipse", { cx: 12, cy: 12, rx: 9, ry: 6.5 }], "M7.5 12.5c1.5-2 3-2 4.5 0s3 2 4.5 0", "M9.5 10l2.5 2 2.5-2"],
    b3: ["M4 6h5a2.5 2.5 0 0 1 0 5H4V6z", "M4 11h5.5a2.5 2.5 0 0 1 0 5H4v-5z", "M14.5 7.5a2.5 2.5 0 1 1 2.5 3.5 2.5 2.5 0 1 1-2.5 3.5"],
    mikrotik: ["M4 17V7l4.5 6L13 7v10", "M17 7v10", "M17 12l3.5-5", "M17 12l3.5 5"],
  };

  const UI_ICONS = {
    globe: [["circle", { cx: 12, cy: 12, r: 9 }], "M3 12h18", "M12 3a14 14 0 0 1 0 18", "M12 3a14 14 0 0 0 0 18"],
    terminal: ["M4 7l5 5-5 5", "M12 17h8"],
    code: ["M8 7l-5 5 5 5", "M16 7l5 5-5 5", "M14 4l-4 16"],
    database: [["ellipse", { cx: 12, cy: 6, rx: 7.5, ry: 3 }], "M4.5 6v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6", "M4.5 12v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6"],
    cloud: ["M6.5 18a4.5 4.5 0 0 1-.8-8.9 6 6 0 0 1 11.6-1.4A4 4 0 0 1 18 18z"],
    server: [["rect", { x: 4, y: 4, width: 16, height: 6, rx: 1.5 }], ["rect", { x: 4, y: 14, width: 16, height: 6, rx: 1.5 }], ["circle", { cx: 8, cy: 7, r: 0.7, fill: "currentColor", stroke: "none" }], ["circle", { cx: 8, cy: 17, r: 0.7, fill: "currentColor", stroke: "none" }]],
    chart: ["M4 19h16", "M7 16v-5", "M12 16V8", "M17 16v-8"],
    sheet: [["rect", { x: 4, y: 4, width: 16, height: 16, rx: 2 }], "M4 10h16", "M4 15h16", "M10 4v16"],
    folder: ["M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"],
    book: ["M4 19.5A2.5 2.5 0 0 1 6.5 17H20", "M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"],
    star: ["M12 3l2.6 5.3 5.9.9-4.2 4.1 1 5.9L12 16.4 6.7 19.2l1-5.9-4.2-4.1 5.9-.9L12 3z"],
    bolt: ["M13 2L4 14h7l-1 8 10-12h-7z"],
    flame: ["M12 2c2 3.5 5 5.5 5 10a5 5 0 1 1-10 0c0-2 1-4 2.5-5.5C9.5 8 10.5 9 11 9c-.5-2.5 0-5 1-7z"],
    heart: ["M12 20s-7.5-4.7-7.5-10.2A4.3 4.3 0 0 1 12 6.8a4.3 4.3 0 0 1 7.5 3c0 5.5-7.5 10.2-7.5 10.2z"],
    lock: [["rect", { x: 5, y: 11, width: 14, height: 9, rx: 2 }], "M8 11V7a4 4 0 0 1 8 0v4"],
    key: [["circle", { cx: 8, cy: 14, r: 4 }], "M11.2 11.2L20 3", "M16 7l3 3"],
    calendar: [["rect", { x: 3.5, y: 4.5, width: 17, height: 16, rx: 2 }], "M3.5 9.5h17", "M8.5 3v3", "M15.5 3v3"],
    clock: [["circle", { cx: 12, cy: 12, r: 9 }], "M12 7v5l3.5 2"],
    music: ["M9 18V6l11-2v12", ["circle", { cx: 6.5, cy: 18, r: 2.5 }], ["circle", { cx: 17.5, cy: 16, r: 2.5 }]],
    gamepad: [["rect", { x: 3, y: 7, width: 18, height: 10, rx: 4 }], "M8 10v4", "M6 12h4", ["circle", { cx: 15.5, cy: 11, r: 0.8, fill: "currentColor", stroke: "none" }], ["circle", { cx: 17.5, cy: 13, r: 0.8, fill: "currentColor", stroke: "none" }]],
    wallet: ["M4 7a2 2 0 0 1 2-2h12v4H6a2 2 0 0 1-2-2z", "M4 7v11a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1H6", ["circle", { cx: 16.5, cy: 14, r: 1, fill: "currentColor", stroke: "none" }]],
    search: [["circle", { cx: 11, cy: 11, r: 7 }], "M20 20l-4.2-4.2"],
    inbox: ["M3 13l3-8h12l3 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z", "M3 13h5l2 3h4l2-3h5"],
    rocket: ["M12 3c3.5 2.5 5 6.5 5 11l-5 3-5-3c0-4.5 1.5-8.5 5-11z", "M9.5 17l-2 4 4.5-2 4.5 2-2-4", ["circle", { cx: 12, cy: 10, r: 1.5 }]],
  };

  const EMOJIS = {
    smile: [["circle", { cx: 12, cy: 12, r: 9 }], ["circle", { cx: 9, cy: 10, r: 0.9, fill: "currentColor", stroke: "none" }], ["circle", { cx: 15, cy: 10, r: 0.9, fill: "currentColor", stroke: "none" }], "M8.5 14.5c1.1 1.6 2.3 2.2 3.5 2.2s2.4-.6 3.5-2.2"],
    cool: [["circle", { cx: 12, cy: 12, r: 9 }], ["rect", { x: 6.5, y: 9.2, width: 4.5, height: 2.8, rx: 1 }], ["rect", { x: 13, y: 9.2, width: 4.5, height: 2.8, rx: 1 }], "M11 10.5h2", "M9 15.5c1.2 1.1 4.8 1.1 6 0"],
    coffee: ["M4 9h12v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V9z", "M16 10h2a2 2 0 0 1 0 4h-2", "M8 4v2", "M12 4v2"],
    ghost: ["M6 20V11a6 6 0 0 1 12 0v9l-3-2-3 2-3-2z", ["circle", { cx: 10, cy: 11, r: 1, fill: "currentColor", stroke: "none" }], ["circle", { cx: 14, cy: 11, r: 1, fill: "currentColor", stroke: "none" }]],
    raccoon: ["M4.5 9L6 4l4 2.5h4L18 4l1.5 5c1.2 3.5-.5 8.5-7.5 11C5 17.5 3.3 12.5 4.5 9z", "M7 11.5c1.5-.8 3-.2 4 1", "M17 11.5c-1.5-.8-3-.2-4 1", ["circle", { cx: 9, cy: 12.5, r: 0.9, fill: "currentColor", stroke: "none" }], ["circle", { cx: 15, cy: 12.5, r: 0.9, fill: "currentColor", stroke: "none" }], ["circle", { cx: 12, cy: 15.5, r: 1, fill: "currentColor", stroke: "none" }]],
    robot: [["rect", { x: 5, y: 8, width: 14, height: 11, rx: 3 }], "M12 8V4", ["circle", { cx: 12, cy: 3.5, r: 1 }], ["circle", { cx: 9.5, cy: 13, r: 1, fill: "currentColor", stroke: "none" }], ["circle", { cx: 14.5, cy: 13, r: 1, fill: "currentColor", stroke: "none" }], "M9 16h6"],
    sparkles: ["M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6z", "M19 15l.7 2.3L22 18l-2.3.7L19 21l-.7-2.3L16 18l2.3-.7z", "M5 14l.5 1.5L7 16l-1.5.5L5 18l-.5-1.5L3 16l1.5-.5z"],
    moon: ["M19.5 14.5A8 8 0 1 1 9.5 4.5a6.5 6.5 0 0 0 10 10z"],
    sun: [["circle", { cx: 12, cy: 12, r: 4 }], "M12 2.5v2.5", "M12 19v2.5", "M2.5 12H5", "M19 12h2.5", "M5.3 5.3l1.8 1.8", "M16.9 16.9l1.8 1.8", "M18.7 5.3l-1.8 1.8", "M7.1 16.9l-1.8 1.8"],
    headphones: ["M4 14v-2a8 8 0 0 1 16 0v2", ["rect", { x: 3.5, y: 13, width: 3.5, height: 6, rx: 1.5 }], ["rect", { x: 17, y: 13, width: 3.5, height: 6, rx: 1.5 }]],
    crown: ["M3 18l2-11 4.5 5L12 5l2.5 7L19 7l2 11z", "M3 18h18"],
    diamond: ["M6 4h12l4 5-10 11L2 9z", "M2 9h20", "M9 4l3 16 3-16"],
    leaf: ["M5 19c0-9 6-14 15-14 0 9-5 15-14 15", "M5 19l9-9"],
    skull: ["M12 3a7 7 0 0 0-7 7c0 2.6 1.4 4.8 3.5 6v3h7v-3c2.1-1.2 3.5-3.4 3.5-6a7 7 0 0 0-7-7z", ["circle", { cx: 9.5, cy: 10.5, r: 1.2 }], ["circle", { cx: 14.5, cy: 10.5, r: 1.2 }], "M12 13v2"],
    shield: ["M12 3l8 3.5v5.5c0 4.5-3.2 8-8 9.5-4.8-1.5-8-5-8-9.5V6.5z"],
    dice: [["rect", { x: 4, y: 4, width: 16, height: 16, rx: 3 }], ["circle", { cx: 8.5, cy: 8.5, r: 0.9, fill: "currentColor", stroke: "none" }], ["circle", { cx: 15.5, cy: 8.5, r: 0.9, fill: "currentColor", stroke: "none" }], ["circle", { cx: 12, cy: 12, r: 0.9, fill: "currentColor", stroke: "none" }], ["circle", { cx: 8.5, cy: 15.5, r: 0.9, fill: "currentColor", stroke: "none" }], ["circle", { cx: 15.5, cy: 15.5, r: 0.9, fill: "currentColor", stroke: "none" }]],
    trophy: ["M7 4h10v5a5 5 0 0 1-10 0V4z", "M7 6H4v2a3 3 0 0 0 3 3", "M17 6h3v2a3 3 0 0 1-3 3", "M12 14v4", "M8 20h8", "M10 18h4"],
    paw: [["circle", { cx: 12, cy: 14.5, r: 3.5 }], ["circle", { cx: 6.5, cy: 10.5, r: 1.5 }], ["circle", { cx: 9.5, cy: 6.8, r: 1.5 }], ["circle", { cx: 14.5, cy: 6.8, r: 1.5 }], ["circle", { cx: 17.5, cy: 10.5, r: 1.5 }]],
  };

  const CORE_UI = {
    split: [["rect", { x: 3, y: 4, width: 18, height: 16, rx: 3 }], "M12 4v16"],
    reload: ["M21 12a9 9 0 1 1-2.64-6.36", "M21 3v5h-5"],
    back: ["M15 18l-6-6 6-6"],
    external: ["M14 4h6v6", "M20 4L10 14", "M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"],
    close: ["M18 6L6 18", "M6 6l12 12"],
    notes: ["M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z", "M14 3v6h6", "M8 13h8", "M8 17h5"],
    downloads: ["M12 3v12", "M7 10l5 5 5-5", "M5 20h14"],
    bookmarks: ["M12 3l2.6 5.3 5.9.9-4.2 4.1 1 5.9L12 16.4 6.7 19.2l1-5.9-4.2-4.1 5.9-.9L12 3z"],
    history: [["circle", { cx: 12, cy: 12, r: 9 }], "M12 7v5l3.5 2"],
    addons: ["M10 4a2 2 0 1 1 4 0v1h4a1 1 0 0 1 1 1v4h-1a2 2 0 1 0 0 4h1v4a1 1 0 0 1-1 1h-4v-1a2 2 0 1 0-4 0v1H6a1 1 0 0 1-1-1v-4h1a2 2 0 1 0 0-4H5V6a1 1 0 0 1 1-1h4V4z"],
    settings: [["circle", { cx: 12, cy: 12, r: 3 }], "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"],
    more: [["circle", { cx: 6, cy: 12, r: 1.5, fill: "currentColor", stroke: "none" }], ["circle", { cx: 12, cy: 12, r: 1.5, fill: "currentColor", stroke: "none" }], ["circle", { cx: 18, cy: 12, r: 1.5, fill: "currentColor", stroke: "none" }]],
    edit: ["M12 20h9", "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"],
    palette: ["M12 3a9 9 0 0 0 0 18c1.5 0 2-1 2-2 0-.6-.2-1-.5-1.4-.3-.4-.2-1 .3-1.2.4-.2 1-.4 1.7-.4H17a4 4 0 0 0 4-4c0-4.9-4-9-9-9z", ["circle", { cx: 7.5, cy: 11.5, r: 1, fill: "currentColor", stroke: "none" }], ["circle", { cx: 10.5, cy: 7.5, r: 1, fill: "currentColor", stroke: "none" }], ["circle", { cx: 15, cy: 7.5, r: 1, fill: "currentColor", stroke: "none" }]],
    plus: ["M12 5v14", "M5 12h14"],
    shield: ["M12 3l8 3.5v5.5c0 4.5-3.2 8-8 9.5-4.8-1.5-8-5-8-9.5V6.5z"],
    shieldOff: ["M12 3l8 3.5v5.5c0 2.5-.9 4.7-2.4 6.4", "M12 21.5c-4.8-1.5-8-5-8-9.5V6.5l3-1.3", "M3 3l18 18"],
    incognito: ["M4 11h16", "M6 11l1.8-5.5A2 2 0 0 1 9.7 4h4.6a2 2 0 0 1 1.9 1.5L18 11", ["circle", { cx: 8.5, cy: 16.5, r: 2.5 }], ["circle", { cx: 15.5, cy: 16.5, r: 2.5 }], "M11 16.5h2"],
    pin: ["M12 17v5", "M9 3h6l-1 6 3 3v2H7v-2l3-3z"],
    pinOff: ["M12 17v5", "M15 9l-1-6H9", "M7 14v-2l2-2", "M17 14h-4", "M3 3l18 18"],
    swap: ["M7 7h11l-3-3", "M17 17H6l3 3"],
    unsplit: ["M4 5h6v14H4z", "M14 5h6v14h-6z"],
    trash: ["M3 6h18", "M8 6V4h8v2", "M6 6l1 14h10l1-14"],
  };

  const ALL_MAP = Object.assign({}, BRANDS, UI_ICONS, EMOJIS, CORE_UI);

  function renderSpec(spec, size) {
    const s = size || 19;
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", String(s));
    svg.setAttribute("height", String(s));
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.75");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");

    const items = spec || UI_ICONS.globe;
    for (const entry of items) {
      if (typeof entry === "string") {
        const p = document.createElementNS(SVG_NS, "path");
        p.setAttribute("d", entry);
        svg.appendChild(p);
      } else if (Array.isArray(entry)) {
        const node = document.createElementNS(SVG_NS, entry[0]);
        for (const [k, v] of Object.entries(entry[1] || {})) {
          node.setAttribute(k, String(v));
        }
        svg.appendChild(node);
      }
    }
    return svg;
  }

  function render(name, size) {
    return renderSpec(ALL_MAP[name] || UI_ICONS.globe, size);
  }

  function has(name) {
    return Object.prototype.hasOwnProperty.call(ALL_MAP, name);
  }

  const DISALLOWED_TAGS = new Set(["script", "foreignobject", "iframe", "object", "embed", "style", "link"]);

  function sanitizeNode(node, monochrome) {
    if (node.nodeType !== 1) return;
    const tag = (node.localName || node.tagName || "").toLowerCase();
    if (DISALLOWED_TAGS.has(tag)) {
      node.remove();
      return;
    }
    // Strip event handlers and javascript: URIs
    const attrs = Array.from(node.attributes || []);
    for (const attr of attrs) {
      const an = attr.name.toLowerCase();
      const av = (attr.value || "").trim().toLowerCase();
      if (an.startsWith("on") || ((an === "href" || an === "xlink:href") && av.startsWith("javascript:"))) {
        node.removeAttribute(attr.name);
      } else if (monochrome && (an === "fill" || an === "stroke") && av !== "none" && av !== "transparent") {
        node.setAttribute(attr.name, "currentColor");
      }
    }
    for (const child of Array.from(node.children || [])) {
      sanitizeNode(child, monochrome);
    }
  }

  function renderCustomSvg(svgMarkup, size, monochrome) {
    try {
      const raw = (svgMarkup || "").trim();
      if (!raw || !raw.includes("<svg")) return null;
      const parser = new DOMParser();
      const doc = parser.parseFromString(raw, "image/svg+xml");
      if (doc.querySelector("parsererror")) return null;
      const root = doc.documentElement;
      if (!root || (root.localName || "").toLowerCase() !== "svg") return null;

      sanitizeNode(root, monochrome !== false);
      const s = size || 19;
      root.setAttribute("width", String(s));
      root.setAttribute("height", String(s));
      if (!root.hasAttribute("viewBox")) {
        root.setAttribute("viewBox", "0 0 24 24");
      }
      return document.importNode(root, true);
    } catch (_) {
      return null;
    }
  }

  window.rKoonIcons = {
    render,
    has,
    renderCustomSvg,
    collections: {
      brands: Object.keys(BRANDS),
      ui: Object.keys(UI_ICONS),
      emojis: Object.keys(EMOJIS),
    },
    counts: {
      brands: Object.keys(BRANDS).length,
      ui: Object.keys(UI_ICONS).length,
      emojis: Object.keys(EMOJIS).length,
    },
  };
})();
