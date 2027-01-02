// Visual themes per terrain type. Purely cosmetic.

export const THEMES = {
  hills: {
    name: 'Golden Meadow',
    zenith: [0.05, 0.16, 0.48], horizon: [0.85, 0.62, 0.45], ground: [0.20, 0.16, 0.12],
    sun: [1.0, 0.78, 0.55], sunDir: [-0.75, 0.5, 0.3], sunPower: 3.2, skyPower: 0.45,
    grass: [0.06, 0.12, 0.025], grass2: [0.17, 0.17, 0.05], rock: [0.2, 0.18, 0.16], soil: [0.24, 0.15, 0.09], soil2: [0.36, 0.25, 0.15],
    snow: 0, strata: 0.4, fog: [0.62, 0.55, 0.52], fogDensity: 0.00013, clouds: 0.5, stars: 0,
    props: 'trees', exposure: 1.0, peaks: 800, rockSlope: 0.38,
  },
  mountains: {
    name: 'Alpine Dawn',
    zenith: [0.04, 0.13, 0.42], horizon: [0.55, 0.66, 0.85], ground: [0.18, 0.20, 0.24],
    sun: [1.0, 0.90, 0.82], sunDir: [0.6, 0.5, 0.4], sunPower: 3.0, skyPower: 0.5,
    grass: [0.10, 0.17, 0.09], grass2: [0.22, 0.24, 0.16], rock: [0.27, 0.28, 0.31], soil: [0.20, 0.19, 0.20], soil2: [0.32, 0.30, 0.30],
    snow: 1, strata: 0.3, fog: [0.5, 0.6, 0.78], fogDensity: 0.00013, clouds: 0.45, stars: 0,
    props: 'pines', exposure: 0.95, peaks: 1500, rockSlope: 0.25,
  },
  canyons: {
    name: 'Ember Canyon',
    zenith: [0.08, 0.10, 0.32], horizon: [0.95, 0.45, 0.22], ground: [0.25, 0.12, 0.08],
    sun: [1.0, 0.74, 0.55], sunDir: [0.7, 0.45, 0.45], sunPower: 3.0, skyPower: 0.45,
    grass: [0.36, 0.18, 0.08], grass2: [0.45, 0.27, 0.13], rock: [0.45, 0.20, 0.11], soil: [0.42, 0.17, 0.09], soil2: [0.66, 0.38, 0.20],
    snow: 0, strata: 1.0, fog: [0.7, 0.42, 0.32], fogDensity: 0.00013, clouds: 0.3, stars: 0.15,
    props: 'rocks', exposure: 1.0, peaks: 900, rockSlope: 0.2,
  },
  islands: {
    name: 'Lagoon Dusk',
    zenith: [0.05, 0.10, 0.30], horizon: [0.85, 0.50, 0.55], ground: [0.08, 0.12, 0.16],
    sun: [1.0, 0.70, 0.60], sunDir: [-0.4, 0.38, 0.55], sunPower: 2.8, skyPower: 0.5,
    grass: [0.06, 0.17, 0.05], grass2: [0.16, 0.22, 0.06], rock: [0.25, 0.24, 0.26], soil: [0.30, 0.24, 0.18], soil2: [0.45, 0.37, 0.27],
    sand: [0.72, 0.62, 0.45], snow: 0, strata: 0.3, fog: [0.5, 0.36, 0.48], fogDensity: 0.00013, clouds: 0.5, stars: 0.5,
    props: 'palms', exposure: 1.0, peaks: 700, rockSlope: 0.4,
  },
};
THEMES.flat = THEMES.hills;

export const QUALITY = {
  low: { pixelRatio: 0.75, maxPixels: 1.3e6, shadow: 1024, samples: 0, bloom: false, dof: false, particles: 0.4, lights: 1, props: 0.4, terrainStep: 3, depthSegs: 10 },
  medium: { pixelRatio: 1.25, maxPixels: 2.4e6, shadow: 2048, samples: 4, bloom: true, dof: true, particles: 0.75, lights: 3, props: 0.75, terrainStep: 2, depthSegs: 16 },
  high: { pixelRatio: 2, maxPixels: 4.2e6, shadow: 4096, samples: 4, bloom: true, dof: true, particles: 1, lights: 4, props: 1, terrainStep: 1, depthSegs: 24 },
};
