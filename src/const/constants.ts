// sazman url and data ======================================================================================================
export const OSM_URL_SAZMAN = import.meta.env.VITE_OSM_URL_SAZMAN ?? "https://mapofline.ssaa.ir/ie/gCache?lyrs=m&hl=en&x={x}&y={y}&z={z}&s=Ga";
export const GOOGLE_URL_SAZMAN = import.meta.env.VITE_GOOGLE_URL_SAZMAN ?? "https://mapofline.ssaa.ir/ie/gCache?lyrs=s&hl=en&x={x}&y={y}&z={z}&s=Ga";
export const NGINX_GEOSERVER_URL_SAZMAN = import.meta.env.VITE_NGINX_GEOSERVER_URL_SAZMAN ?? "http://nginx-main-estate-cadastre.apps.lab.ocp.lan";
export const NGINX_GEOSERVER_URL_SAZMAN_NEW = import.meta.env.VITE_NGINX_GEOSERVER_URL_SAZMAN_NEW ?? "http://rpk-saja-cad-geoserver-java-bo-estate-cadastre.apps.lab.ocp.lan";
export const NGINX_URL_SAZMAN_MESH_QAZVIN_GSD2 = import.meta.env.VITE_NGINX_URL_SAZMAN_MESH_QAZVIN_GSD2 ?? "http://10.1.47.141/data/Production_5.json";
export const NGINX_URL_SAZMAN_MESH_QAZVIN_GSD07 = import.meta.env.VITE_NGINX_URL_SAZMAN_MESH_QAZVIN_GSD07 ?? "http://10.1.47.141/QazvinNew/Production_4.json";
export const NGINX_URL_SAZMAN_IRANHEIGHT = import.meta.env.VITE_NGINX_URL_IRANHEIGHT ?? "http://10.1.47.141/iranheight";

// online url and data ===================================================================================================
export const OSMURL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const GOOGLE_URL = "https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}";
export const Satellite_URL = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

// Local url and data =====================================================================================================
export const TerrainUrl = "http://192.168.16.46:42225/distribution/terrain/vi3dlzyw4cxh";
export const WMSGeoserverUrl = "http://192.168.16.46:8080/geoserver/test/wms";
export const ConstractInfoServiceUrl = "http://192.168.16.54:1025/search";
export const MeshUrlQazvin = "http://192.168.16.46:42225/distribution/model/i2sxcy50ozt3/Production_5.json";
export const qazvin2 = "http://192.168.16.46:42225/distribution/model/idphi4hjxlk9/Production_5_2.json";
export const MeshUrlQazvinlocalhost = "http://localhost:8000/Production_5.json";
export const GEOSERVER_URL = "http://192.168.16.46:8080/geoserver/gwc/service/wmts?";
export const rashtModel = "http://192.168.16.46:42225/distribution/model/jihbnyapk0sn/tileset.json";
export const GhazvinGeoserverUrl = "http://192.168.16.204:8080/geoserver/gwc/service/wmts?";

// export const NGINX_URL_OFFLINE =
//   import.meta.env.VITE_GEOSERVER_URL_OFFLINE ??
//   "http://rpk-saja-cad-geoserver-java-bo-estate-cadastre.apps.lab.ocp.lan";

// geoserver/test/gwc/service/wmts
// export const GEOSERVER_URL = "http://192.168.16.46:8080/geoserver/test/gwc/service/wmts?";

// http://192.168.16.46:8080/geoserver/test/gwc/demo/test:cat?gridSet=EPSG:4326&format=image/jpeg
// export const NGINX_URL_OFFLINE =
//   import.meta.env.VITE_NGINX_URL_OFFLINE ??
//   "http://nginx-tiles-estate-cadastre.apps.lab.ocp.lan";

export const BASEMAPS = [
  {
    id: "osm",
    name: "OpenStreetMap",
    url: OSM_URL_SAZMAN,
  },
  {
    id: "Google",
    name: "Google",
    url: GOOGLE_URL_SAZMAN,
  },
];

export const TERRAINS = [
  { id: "none", name: "خاموش", url: "" },
  {
    id: "custom",
    name: "مدل ارتفاعی",
    url: NGINX_URL_SAZMAN_IRANHEIGHT,
  },
];

export const ORTHOPHOTOS = [
  // {
  //   id: "Ghazvin",
  //   name: "قزوین ",
  //   url: GhazvinGeoserverUrl,
  //   layer: "test-qazvin:ortho_merge",
  //   workspace: "test-qazvin",
  //   opacity: 1,
  //   center: [50, 36.27481] as [number, number],
  // },
  {
    id: "abrigon",
    name: "آبریگون",
    url: NGINX_GEOSERVER_URL_SAZMAN_NEW,
    layer: "test:abrigon",
    workspace: "test",
    opacity: 1,
    center: [50.794833, 30.437481] as [number, number],
  },
  {
    id: "ABGARMO",
    name: "آبگرمو",
    url: NGINX_GEOSERVER_URL_SAZMAN_NEW,
    layer: "test:ABGARMO",
    workspace: "test",
    opacity: 1,
    center: [50.776236, 30.382067] as [number, number],
  },
  {
    id: "Abshirin",
    name: "آب شیرین",
    url: NGINX_GEOSERVER_URL_SAZMAN_NEW,
    layer: "test:Abshirin",
    workspace: "test",
    opacity: 1,
    center: [50.772207, 30.267401] as [number, number],
  },
  {
    id: "cat",
    name: "کت",
    url: NGINX_GEOSERVER_URL_SAZMAN_NEW,
    layer: "test:cat",
    workspace: "test",
    opacity: 1,
    center: [50.024202, 31.015929] as [number, number],
  },
];

export const MODELS_3D = [
  {
    id: "qazvin-mesh",
    name: "0.مدل سه بعدی قزوین",
    url: NGINX_URL_SAZMAN_MESH_QAZVIN_GSD07,
    opacity: 1.0,
  },
  {
    id: "qazvin-mesh2 ",
    name: "مدل سه بعدی قزوین 2",
    url: NGINX_URL_SAZMAN_MESH_QAZVIN_GSD2,
    opacity: 1.0,
  },
];
