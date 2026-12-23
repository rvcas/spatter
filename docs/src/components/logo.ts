/**
 * Spatter brand mark — a Blood-inspired droplet with two satellite spatter
 * drops. Used in the header (Logo.astro) and social OG cards (og/_card.ts).
 */
export const logo = {
  width: 64,
  height: 64,
  paths: [
    // Main droplet
    "M26.5 6.8C27.4 5.2 29.6 5.2 30.5 6.8L44.2 31.2C47.8 37.6 46.8 45.7 41.6 51C36.4 56.3 28.4 57.5 21.8 54C15.2 50.5 11.8 43 13.5 35.7C14.1 33.4 15.1 31.2 16.3 29.1L26.5 6.8Z",
    // Upper-right satellite drop
    "M51.5 15.2C52 14.3 53.3 14.3 53.8 15.2L57.4 21.8C58.6 24 57.8 26.8 55.6 28C53.4 29.2 50.6 28.4 49.4 26.2C48.7 24.9 48.7 23.3 49.4 22L51.5 15.2Z",
    // Lower-right micro spatter
    "M52.5 39.5A3.6 3.6 0 1 1 52.5 46.7A3.6 3.6 0 1 1 52.5 39.5Z",
  ],
};
