import { ORTHOPHOTOS, WMSGeoserverUrl, ConstractInfoServiceUrl } from "../const/constants";

/**
 * 📦 Fetch contract data from service by lat/lon.
 * @param {number} lon
 * @param {number} lat
 * @returns {Promise<ContractData | null>}
 */
export async function fetchContractData(lon: number, lat: number) {
  try {
    const res = await fetch(`${ConstractInfoServiceUrl}?key=1&lat=${lat}&lon=${lon}`);
    if (!res.ok) throw new Error("Contract service failed");

    const data = await res.json();
    if (!data) return null;

    const rawFiles = data.matches.map((m: any) => m.url);
    return {
      lon,
      lat,
      layer: "",
      contractID: data.contract.contractID,
      company: data.contract.company,
      data_url: data.contract.data_url,
      ortho_url: data.contract.ortho_url,
      raw_files: rawFiles,
      matches: data.matches,
    };
  } catch (err) {
    console.error("❌ Failed to fetch contract data:", err);
    return null;
  }
}

/**
 * 🔍 Fetch feature info from orthophoto layers for Cesium (optimized)
 */
export async function fetchLayerFeatureInfo({bbox}: {bbox:any}): Promise<{ layer: string; props: object } | null> {

  const featurePromises = ORTHOPHOTOS.map(async (layerInfo) => {
    const url = new URL(WMSGeoserverUrl);
    url.searchParams.append("SERVICE", "WMS");
    url.searchParams.append("VERSION", "1.1.1");
    url.searchParams.append("REQUEST", "GetFeatureInfo");
    url.searchParams.append("LAYERS", layerInfo.layer);
    url.searchParams.append("QUERY_LAYERS", layerInfo.layer);
    url.searchParams.append("BBOX", bbox);
    url.searchParams.append("SRS", "EPSG:4326");
    url.searchParams.append("WIDTH", "1");
    url.searchParams.append("HEIGHT", "1");
    url.searchParams.append("X", "0");
    url.searchParams.append("Y", "0");
    url.searchParams.append("INFO_FORMAT", "application/json");

    try {
      const res = await fetch(url.toString());
      if (!res.ok) throw new Error("WMS GetFeatureInfo failed");
      const json = await res.json();
      if (json.features && json.features.length > 0) {
        console.log("✅ Found feature in:", layerInfo.name);
        return { layer: layerInfo.name, props: json.features[0].properties };
      }
    } catch (err) {
      console.warn("⚠️ No feature in Cesium layer:", layerInfo.name);
    }
    return null;
  });

  const results = await Promise.all(featurePromises);
  return results.find(Boolean) || null;
}
