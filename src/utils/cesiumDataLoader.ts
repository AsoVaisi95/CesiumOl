import * as Cesium from "cesium";

/**
 * Load terrain from a Cesium World Terrain or a custom terrain server
 */
export async function loadTerrain(viewer: Cesium.Viewer, url?: string): Promise<void> {
  try {
    if (url) {
      const terrainProvider = await Cesium.CesiumTerrainProvider.fromUrl(url, {
        requestVertexNormals: true,
      });
      viewer.scene.terrainProvider = terrainProvider;
    } else {
      const terrain = await Cesium.createWorldTerrainAsync({
        requestVertexNormals: true,
      });
      viewer.scene.terrainProvider = terrain;
    }
  } catch (err) {
    console.error("Failed to load terrain:", err);
  }
}

/**
 * Load a 3D Tileset (city models, cadastre meshes, etc.)
 */
export async function load3DTileset(viewer: Cesium.Viewer, url: string): Promise<Cesium.Cesium3DTileset | null> {
  try {
    const tileset = await Cesium.Cesium3DTileset.fromUrl(url);

    viewer.scene.primitives.add(tileset);

    await (tileset as any).readyPromise; // wait until fully ready
    // await viewer.zoomTo(tileset);

    return tileset;
  } catch (err) {
    console.error("Error loading 3D Tileset:", err);
    return null;
  }
}

// export async function load3DTileset(viewer: Cesium.Viewer, url: string): Promise<Cesium.Cesium3DTileset | null> {
//   try {
//     const tileset = await Cesium.Cesium3DTileset.fromUrl(url, {
//       maximumScreenSpaceError: 3, // lower = better quality, higher = faster
//       // maximumNumberOfLoadedTiles: 1000, // limit memory usage
//       skipLevelOfDetail: false, // skip some tiles when moving camera fast
//       // skipScreenSpaceErrorFactor: 16, // helps skip tiles intelligently
//       immediatelyLoadDesiredLevelOfDetail: true, // load visible tiles first
//       dynamicScreenSpaceError: false, // dynamically adjust LOD
//       dynamicScreenSpaceErrorDensity: 0.002, // adjust based on density
//       dynamicScreenSpaceErrorFactor: 4,
//     });
//     tileset.preloadWhenHidden = true;
//     tileset.skipLevelOfDetail = false;
//     tileset.dynamicScreenSpaceError = false;
//     tileset.immediatelyLoadDesiredLevelOfDetail = true;
//     tileset.preloadFlightDestinations = true;

//     viewer.scene.globe.enableLighting = false; // if lighting isn’t needed
//     // tileset.cullWithChildrenBounds = true; // only load visible tiles
//     // tileset.skipLevels = true; // skip unnecessary LODs
//     tileset.loadProgress.addEventListener((numberOfTilesProcessing, numberOfTilesTotal) => {
//       console.log(`Loaded ${numberOfTilesProcessing}/${numberOfTilesTotal}`);
//     });
//     viewer.scene.requestRenderMode = true;
//     viewer.scene.requestRenderMode = true; // render only when needed
//     viewer.scene.maximumRenderTimeChange = Infinity; // no auto refresh
//     viewer.scene.fog.enabled = false; // turn off fog (heavy GPU cost)
//     viewer.scene.globe.showGroundAtmosphere = false; // remove atmosphere shading
//     // viewer.scene.skyAtmosphere.show = false; // remove sky glow
//     // viewer.scene.skyBox.show = false; // remove space stars background
//     viewer.scene.globe.depthTestAgainstTerrain = true; // better culling

//     viewer.scene.maximumRenderTimeChange = Infinity;

//     viewer.scene.primitives.add(tileset);

//     await (tileset as any).readyPromise; // wait until fully ready
//     // await viewer.zoomTo(tileset);

//     return tileset;
//   } catch (err) {
//     console.error("Error loading 3D Tileset:", err);
//     return null;
//   }
// }

/**
 * Load a glTF/GLB model at given coordinates
 */
export function loadModel(
  viewer: Cesium.Viewer,
  options: {
    url: string;
    longitude: number;
    latitude: number;
    height?: number;
    scale?: number;
  }
): Cesium.Model {
  const { url, longitude, latitude, height = 0, scale = 1.0 } = options;

  const modelMatrix = Cesium.Transforms.eastNorthUpToFixedFrame(Cesium.Cartesian3.fromDegrees(longitude, latitude, height));

  const model = viewer.scene.primitives.add(
    Cesium.Model.fromGltfAsync({
      url,
      modelMatrix,
      scale,
    })
  );

  return model;
}

/**
 * Add an XYZ raster basemap (e.g., OpenStreetMap, custom XYZ, or GeoServer tile layer)
 */
export function addXYZBasemap(viewer: Cesium.Viewer, url: string, attribution?: string): Cesium.ImageryLayer {
  const provider = new Cesium.UrlTemplateImageryProvider({
    url,
    credit: attribution || "",
  });

  return viewer.imageryLayers.addImageryProvider(provider);
}

/**
 * Add a WMS layer (from GeoServer, etc.)
 */
export function addWMSLayer(
  viewer: Cesium.Viewer,
  options: {
    url: string;
    layers: string;
    parameters?: Record<string, string>;
  }
): Cesium.ImageryLayer {
  const provider = new Cesium.WebMapServiceImageryProvider({
    url: options.url,
    layers: options.layers,
    parameters: {
      transparent: "true",
      format: "image/png",
      ...options.parameters,
    },
  });

  return viewer.imageryLayers.addImageryProvider(provider);
}

/**
 * Add a WMTS layer (from GeoServer, etc.)
 */
export function addWMTSLayer(
  viewer: Cesium.Viewer,
  options: {
    url: string;
    layer: string;
    style?: string;
    format?: string;
    tileMatrixSetID?: string;
    tileMatrixLabels?: string[];
    maximumLevel?: number;
    credit?: string;
  }
): Cesium.ImageryLayer {
  const levels = 21;
  const labels = Array.from({ length: levels }, (_, z) => `EPSG:4326:${z}`);
  const provider = new Cesium.WebMapTileServiceImageryProvider({
    url: options.url,
    layer: options.layer,
    style: options.style || "",
    format: options.format || "image/png",
    tileMatrixSetID: options.tileMatrixSetID || "EPSG:4326",
    tileMatrixLabels: labels,
    tilingScheme: new Cesium.GeographicTilingScheme(),
    tileWidth: 512,
    tileHeight: 512,
    credit: options.credit || "",
    maximumLevel: 21,
  });

  return viewer.imageryLayers.addImageryProvider(provider);
}
