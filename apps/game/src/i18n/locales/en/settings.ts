/** English source text for the `settings` namespace (Settings modal). */
const settings = {
  title: "Display & Audio Settings",
  subtitle: "Configure language, 3D rendering performance and sound settings",
  language: {
    /** Also the accessible name of the language radio group (aria-labelledby). */
    heading: "Language",
  },
  graphics: {
    heading: "Graphics Quality",
    quality: {
      low: "Low",
      medium: "Medium",
      high: "High",
    },
    description: {
      low: "Lower render resolution. Turns off dynamic shadows, bloom and road reflections to reduce GPU load.",
      medium: "Keeps dynamic shadows and road reflections at moderate detail. No extra indoor contact shading.",
      high: "Sharper outdoor shadows and road reflections, plus sharper indoor rendering and indoor contact shading where supported.",
    },
    live: "Applies immediately without restarting the game.",
    softwareFallback: "The browser is using software rendering. Low is active on this device.",
  },
  fov: {
    heading: "Field of View (FOV)",
    cinematic: "{{value}} (Cinematic)",
    default: "{{value}} (Default)",
    wide: "{{value}} (Wide)",
  },
  sound: {
    heading: "Sound & Ambience",
    enabled: "ENABLED",
    muted: "MUTED",
    musicVolume: "Background music",
    sfxVolume: "Sound effects",
  },
  voice: {
    heading: "Voice and comfort",
    volume: "Voice volume",
    captions: "Captions",
    phoneFilter: "Phone speaker effect",
    englishFallback: "Use the English voice when Vietnamese audio is missing",
  },
  comfort: {
    reducedStress: "Reduced-stress mode",
    reducedStressHint:
      "Softer sounds, no ring vibration and longer pauses before tense lines. The story does not change.",
    motion: {
      heading: "Reduce motion",
      system: "Follow the system",
      on: "On",
      off: "Off",
    },
  },
  toggle: {
    on: "On",
    off: "Off",
  },
};

export default settings;
