import { useState, useEffect } from "react";
import axios from "axios";
import { ungzip } from "pako";

function base64ToUint8Array(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export function useImageProjects() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const response = await axios.get(import.meta.env.VITE_ORTHOPHOTO_SERVICE_URL, {
          params: {
            Layer: 2,
            RouteExtension: "38/200000/4000000/600000/5000000",
            Module: "Orthophoto",
            Method: "GetImageProjects",
          },
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "RPK-Client-Id": import.meta.env.VITE_ORTHOPHOTO_SERVICE_CLIENT_ID,
            "RPK-Client-Secret": import.meta.env.VITE_ORTHOPHOTO_SERVICE_CLIENT_SECRET,
            Authorization: "Bearer null",
          },
          responseType: "json",
        });

        // API response looks like: { status, message, data: "base64..." }
        const base64: string = response.data?.data;
        if (!base64) {
          throw new Error("No base64 data in response");
        }

        // Base64 → Uint8Array
        const uint8 = base64ToUint8Array(base64);

        // Gzip decode
        const decoded = ungzip(uint8, { to: "string" });

        // Parse JSON if possible
        let parsed: any;
        try {
          parsed = JSON.parse(decoded);
        } catch {
          parsed = decoded;
        }

        setData(parsed);
      } catch (err: any) {
        setError(err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  return { data, loading, error };
}
