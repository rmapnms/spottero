import Mapbox from "@rnmapbox/maps";

/**
 * Create your custom Mapbox Studio style and add this to .env:
 *
 * EXPO_PUBLIC_MAPBOX_STYLE_URL=mapbox://styles/YOUR_USERNAME/YOUR_STYLE_ID
 *
 * If missing, the app falls back to Mapbox Light.
 */
export const MAP_STYLE_URL =
  process.env.EXPO_PUBLIC_MAPBOX_STYLE_URL || Mapbox.StyleURL.Light;
