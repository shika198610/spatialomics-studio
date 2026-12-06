// The first ten colors follow Petroff (CC0). The remaining five extend the
// palette for light canvases, using normal and simulated color vision distances.
const clusterPalette = [
  "#3f90da", "#ffa90e", "#bd1f01", "#94a4a2", "#832db6",
  "#a96b59", "#e76300", "#b9ac70", "#717581", "#92dadd",
  "#7e1042", "#562e7e", "#475b79", "#606add", "#9c2e4c",
] as const;

// Resolve local labels for display only. A future matched view can supply its
// own resolver to the plot and both legends without remapping scientific IDs.
export type ClusterColorResolver = (clusterId: number) => string;

export const clusterColorById: ClusterColorResolver = clusterId =>
  clusterPalette[clusterId] ?? "#747481";
