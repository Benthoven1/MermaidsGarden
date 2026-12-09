/**
 * Read the GPS position stored in a JPEG's EXIF block, if there is one.
 * Phone cameras record it when location is on; some browsers strip it from
 * library photos for privacy, so callers must treat it as optional.
 */
export function gpsFromJpeg(buf: ArrayBuffer): { lat: number; lon: number } | null {
  const v = new DataView(buf);
  if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;
  let off = 2;
  while (off + 4 <= v.byteLength) {
    const marker = v.getUint16(off);
    const len = v.getUint16(off + 2);
    if (marker === 0xffe1 && off + 10 <= v.byteLength && v.getUint32(off + 4) === 0x45786966 /* "Exif" */) {
      return parseTiff(v, off + 10, Math.min(v.byteLength, off + 2 + len));
    }
    if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) break; // start of image data: no EXIF
    off += 2 + len;
  }
  return null;
}

function parseTiff(v: DataView, start: number, end: number): { lat: number; lon: number } | null {
  if (start + 8 > end) return null;
  const little = v.getUint16(start) === 0x4949;
  const u16 = (o: number) => v.getUint16(start + o, little);
  const u32 = (o: number) => v.getUint32(start + o, little);
  const inRange = (o: number, n: number) => start + o + n <= end;

  const entries = (ifd: number) => {
    if (!inRange(ifd, 2)) return [];
    const n = u16(ifd);
    const out: { tag: number; type: number; count: number; valueOff: number }[] = [];
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + i * 12;
      if (!inRange(e, 12)) break;
      out.push({ tag: u16(e), type: u16(e + 2), count: u32(e + 4), valueOff: e + 8 });
    }
    return out;
  };

  const gpsPtr = entries(u32(4)).find((e) => e.tag === 0x8825);
  if (!gpsPtr) return null;
  const gps = new Map(entries(u32(gpsPtr.valueOff)).map((e) => [e.tag, e]));

  const ref = (tag: number) => {
    const e = gps.get(tag);
    return e ? String.fromCharCode(v.getUint8(start + e.valueOff)) : "";
  };
  const dms = (tag: number) => {
    const e = gps.get(tag);
    if (!e || e.type !== 5 || e.count !== 3) return null; // three RATIONALs
    const at = u32(e.valueOff);
    if (!inRange(at, 24)) return null;
    const r = (i: number) => {
      const den = u32(at + i * 8 + 4);
      return den ? u32(at + i * 8) / den : 0;
    };
    return r(0) + r(1) / 60 + r(2) / 3600;
  };

  const lat = dms(2);
  const lon = dms(4);
  if (lat == null || lon == null || (lat === 0 && lon === 0)) return null;
  return { lat: ref(1) === "S" ? -lat : lat, lon: ref(3) === "W" ? -lon : lon };
}

/** EXIF lives in the first few kilobytes; don't read a whole 10 MB photo. */
export async function photoLocation(file: Blob): Promise<{ lat: number; lon: number } | null> {
  try {
    return gpsFromJpeg(await file.slice(0, 256 * 1024).arrayBuffer());
  } catch {
    return null;
  }
}
