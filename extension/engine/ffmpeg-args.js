// The ffmpeg command lines for one save. Pure text, so it is tested in Node.
const MP3_KBPS = 192;

/** The ffmpeg arguments for one save. inputs: [{name, role}] (the sound track, when separate, comes last). `soft` asks for the gentler fallback. */
export function buildArgs({ inputs, mode, soft = false }) {
  const args = [];
  for (const i of inputs) args.push("-i", `/in/${i.name}`);
  const two = inputs.length > 1;
  const audioMap = two ? "1:a:0" : "0:a:0";
  if (mode === "mp3") return { out: "out.mp3", args: [...args, "-map", audioMap, "-vn", "-c:a", "libmp3lame", "-b:a", `${MP3_KBPS}k`, "out.mp3"] };
  if (mode === "m4a") return { out: "out.m4a", args: [...args, "-map", audioMap, "-vn", ...(soft ? ["-c:a", "aac", "-b:a", `${MP3_KBPS}k`] : ["-c:a", "copy"]), "out.m4a"] };
  const out = mode === "mkv" ? "out.mkv" : "out.mp4";
  const maps = two ? ["-map", "0:v:0", "-map", "1:a:0?"] : ["-map", "0:v:0?", "-map", "0:a:0?"];
  const codecs = soft ? ["-c:v", "copy", "-c:a", "aac", "-b:a", `${MP3_KBPS}k`] : ["-c", "copy"];
  return { out, args: [...args, ...maps, ...codecs, ...(mode === "mkv" ? [] : ["-movflags", "+faststart"]), out] };
}
