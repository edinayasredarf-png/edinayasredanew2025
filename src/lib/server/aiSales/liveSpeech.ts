import "server-only";

export function liveHost() {
  return process.env.SELFHOSTED_STT_URL ? "http://gigastt:9876" : null;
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
  const host = liveHost();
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
