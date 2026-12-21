import "server-only";

import { readFile } from "node:fs/promises";

// The web and speech stacks use different Docker networks. Only use the
// local Docker gateway, never a URL from a client or a public STT provider.
async function liveHost() {
  if (!process.env.SELFHOSTED_STT_URL) return null;
  const routes = await readFile("/proc/net/route","utf8");
  const gateway = routes.split("\n").map(row=>row.split(/\s+/)).find(row=>row[1]==="00000000")?.[2];
  if (!gateway || !/^[0-9A-F]{8}$/i.test(gateway)) return null;
  const ip = Buffer.from(gateway,"hex").reverse().join(".");
  if (!/^(10\.|172\.(1[6-9]|2[0-9]|3[01])\.|192\.168\.)/.test(ip)) return null;
  return "http://"+ip+":9876";
}

export async function speechReady() {
  try {
    const host = await liveHost();
    if (!host) return false;
    const r = await fetch(host+"/v1/audio/transcriptions",{
      method:"HEAD", cache:"no-store", redirect:"error", signal:AbortSignal.timeout(2000)
    });
    return r.ok || r.status === 405;
  } catch { return false; }
}

// Only accept raw mono PCM. Construct a fresh WAV rather than forwarding arbitrary files.
function wav(pcm: Buffer) {
  const h = Buffer.alloc(44);
  h.write("RIFF");
  h.writeUInt32LE(pcm.length + 36,4);
  h.write("WAVEfmt ",8);
  h.writeUInt32LE(16,16);
  h.writeUInt16LE(1,20);
  h.writeUInt16LE(1,22);
  h.writeUInt32LE(16000,24);
  h.writeUInt32LE(32000,28);
  h.writeUInt16LE(2,32);
  h.writeUInt16LE(16,34);
  h.write("data",36);
  h.writeUInt32LE(pcm.length,40);
  return new Blob([new Uint8Array(h),new Uint8Array(pcm)],{type:"audio/wav"});
}

let busy = false;
export async function recognize(pcm: Buffer) {
  const host = await liveHost();
  if (!host) throw new Error("Missing local STT");
  if (busy) return null;
  busy = true;
  try {
    const health = await fetch(new URL("/health",process.env.SELFHOSTED_STT_URL),{
      cache:"no-store",signal:AbortSignal.timeout(1500),redirect:"error"
    });
    if (!health.ok || (await health.json()).queued > 0) return null;
    const body = new FormData();
    body.append("file",wav(pcm),"audio.wav");
    body.append("language","ru");
    body.append("response_format","verbose_json");
    const result = await fetch(host+"/v1/audio/transcriptions",{
      method:"POST",body,redirect:"error",signal:AbortSignal.timeout(8000)
    });
    if (!result.ok) throw new Error("Local STT failed");
    const data: {text?:string;segments?:{text:string}[]} = await result.json();
    return (data.text || data.segments?.map(s=>s.text).join(" ") || "").trim();
  } finally { busy = false; }
}
